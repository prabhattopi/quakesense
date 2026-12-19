'use client';

import { useEffect, useState } from 'react';
import { Sparkles, X, Copy, Check, Shield, Cpu, Loader2 } from 'lucide-react';
import { useSeismicStore } from '@/store/useSeismicStore';

interface AiAnalystModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface AnalysisResult {
  analysis: string;
  source: 'gemini' | 'physics-fallback';
  modelUsed: string;
  note?: string;
}

function cleanInlineMath(text: string): string {
  return text
    .replace(/\$([^$]+)\$/g, '$1')
    .replace(/\\text\{([^}]*)\}/g, '$1')
    .replace(/f_\{eq\}|f_eq/g, 'fₑq')
    .replace(/f_\{n\}|f_n/g, 'fₙ')
    .replace(/T_\{n\}|T_n/g, 'Tₙ')
    .replace(/\\mu/g, 'μ');
}

function renderBoldText(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-white">
          {cleanInlineMath(part.slice(2, -2))}
        </strong>
      );
    }
    return <span key={idx}>{cleanInlineMath(part)}</span>;
  });
}

function SafeReportView({ markdown }: { markdown: string }) {
  const lines = markdown.split('\n');
  return (
    <div className="space-y-2 text-[13px] leading-relaxed text-slate-300">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) return <div key={idx} className="h-1" />;

        if (line.startsWith('## ') || line.startsWith('### ')) {
          const title = line.replace(/^#{2,3}\s+/, '');
          return (
            <h3
              key={idx}
              className="mt-3 border-b border-slate-800 pb-1 text-xs font-bold tracking-wide text-cyan-300 uppercase first:mt-0"
            >
              {title}
            </h3>
          );
        }

        if (line.startsWith('- ') || line.startsWith('* ')) {
          return (
            <div key={idx} className="flex gap-2 pl-1">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-400" />
              <p>{renderBoldText(line.slice(2))}</p>
            </div>
          );
        }

        return (
          <p key={idx} className={line.startsWith('*(') ? 'pt-2 text-[11px] italic text-slate-500' : ''}>
            {renderBoldText(line)}
          </p>
        );
      })}
    </div>
  );
}

export default function AiAnalystModal({ isOpen, onClose }: AiAnalystModalProps) {
  const buildingConfig = useSeismicStore((s) => s.buildingConfig);
  const selectedQuake = useSeismicStore((s) => s.selectedQuake);
  const waveMode = useSeismicStore((s) => s.waveMode);
  const naturalFreqHz = useSeismicStore((s) => s.naturalFreqHz);
  const latestFrame = useSeismicStore((s) => s.latestFrame);
  const peakRecordedDriftPct = useSeismicStore((s) => s.peakRecordedDriftPct);
  const updateBuildingConfig = useSeismicStore((s) => s.updateBuildingConfig);

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [copied, setCopied] = useState(false);

  const runAnalysis = async () => {
    setIsLoading(true);
    setError(null);
    setResult(null);

    const worstFloorObj = latestFrame?.floors.reduce(
      (worst, curr) => (curr.interStoryDriftRatio > worst.interStoryDriftRatio ? curr : worst),
      latestFrame.floors[0]
    );

    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          buildingConfig,
          quake: {
            title: selectedQuake.title,
            magnitude: selectedQuake.magnitude,
            depthKm: selectedQuake.depthKm,
            distanceKm: selectedQuake.distanceKm,
            dominantFreqHz: selectedQuake.dominantFreqHz,
            pgaG: selectedQuake.pgaG,
            place: selectedQuake.place,
            isLive: selectedQuake.isLive,
          },
          waveMode,
          telemetry: {
            naturalFreqHz,
            effectiveEqFreqHz: latestFrame?.effectiveEqFreqHz ?? selectedQuake.dominantFreqHz,
            resonanceRatio: latestFrame?.resonanceRatio ?? selectedQuake.dominantFreqHz / naturalFreqHz,
            currentDriftPct: (latestFrame?.peakDriftRatio ?? 0) * 100,
            peakRecordedDriftPct,
            maxStressNormalized: latestFrame?.maxStressNormalized ?? 0,
            worstFloor: worstFloorObj?.floor ?? 1,
            currentStatus: latestFrame?.structuralStatus ?? 'SAFE',
            simTimeSec: latestFrame?.timeSec ?? 0,
          },
        }),
      });

      const data = (await res.json()) as AnalysisResult & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate structural analysis.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    void runAnalysis();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  const handleCopy = async () => {
    if (!result) return;
    await navigator.clipboard.writeText(result.analysis);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleEnableTmd = () => {
    updateBuildingConfig({ tmdEnabled: true }, true);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-950 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/20 text-cyan-300">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">AI Structural Failure Analyst</h2>
              <p className="text-[11px] text-slate-400">
                {buildingConfig.stories}F {buildingConfig.material} · Peak Drift {peakRecordedDriftPct.toFixed(2)}%
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {isLoading && (
            <div className="flex flex-col items-center justify-center gap-3 py-12 text-slate-400">
              <Loader2 className="h-6 w-6 animate-spin text-cyan-400" />
              <p className="text-xs font-medium">Analyzing modal dynamics & drift demand...</p>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-300">
              {error}
            </div>
          )}

          {result && !isLoading && (
            <>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                    result.source === 'gemini'
                      ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300'
                      : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                  }`}
                >
                  <Cpu className="h-3 w-3" />
                  {result.source === 'gemini' ? `Gemini (${result.modelUsed})` : 'Physics Engine Fallback'}
                </span>
                {result.note && <span className="text-[10px] text-slate-500">{result.note}</span>}
              </div>

              <SafeReportView markdown={result.analysis} />
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 px-5 py-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              disabled={!result}
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
            <button
              type="button"
              onClick={() => void runAnalysis()}
              disabled={isLoading}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40"
            >
              Re-analyze
            </button>
          </div>

          {!buildingConfig.tmdEnabled && (
            <button
              type="button"
              onClick={handleEnableTmd}
              className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-amber-400"
            >
              <Shield className="h-3.5 w-3.5" /> Test with TMD Enabled
            </button>
          )}
        </div>
      </div>
    </div>
  );
}