'use client';

import { useEffect, useState } from 'react';
import { Sparkles, SlidersHorizontal, PanelRightClose } from 'lucide-react';
import ShakeTableViewport from '@/components/canvas/ShakeTableViewport';
import ControlPanel from '@/components/hud/ControlPanel';
import SeismicOscilloscope from '@/components/hud/SeismicOscilloscope';
import AiAnalystModal from '@/components/hud/AiAnalystModal';
import { MATERIAL_SPECS } from '@/lib/physics/seismicEngine';
import { useSeismicStore } from '@/store/useSeismicStore';

const STATUS_BADGE: Record<string, string> = {
  SAFE: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
  YIELDING: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  CRITICAL: 'border-orange-500/40 bg-orange-500/15 text-orange-300',
  COLLAPSE: 'border-rose-500/50 bg-rose-500/20 text-rose-300',
};

export default function HomePage() {
  const buildingConfig = useSeismicStore((s) => s.buildingConfig);
  const naturalFreqHz = useSeismicStore((s) => s.naturalFreqHz);
  const selectedQuake = useSeismicStore((s) => s.selectedQuake);
  const latestFrame = useSeismicStore((s) => s.latestFrame);
  const peakRecordedDriftPct = useSeismicStore((s) => s.peakRecordedDriftPct);
  const loadEarthquakes = useSeismicStore((s) => s.loadEarthquakes);

  const [panelOpen, setPanelOpen] = useState(true);
  const [analystOpen, setAnalystOpen] = useState(false);

  // Pull live M5.0+ USGS earthquakes once on initial mount (graceful fallback built in)
  useEffect(() => {
    void loadEarthquakes();
  }, [loadEarthquakes]);

  const liveStatus = latestFrame?.structuralStatus ?? 'SAFE';
  const liveDriftPct = (latestFrame?.peakDriftRatio ?? 0) * 100;
  const matSpec = MATERIAL_SPECS[buildingConfig.material];

  // Clear peak severity tag so users can distinguish decayed SAFE frame vs peak damage
  const peakStatus =
    peakRecordedDriftPct >= matSpec.collapseDriftRatio * 100
      ? 'COLLAPSE'
      : peakRecordedDriftPct >= matSpec.yieldDriftRatio * 100
        ? 'EXCEEDED YIELD'
        : 'ELASTIC';

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#080d16] text-slate-100">
      {/* Fullscreen 3D Shake-Table Canvas */}
      <ShakeTableViewport />

      {/* Top-Left Live Engineering Telemetry HUD */}
      <div className="pointer-events-none absolute top-4 left-4 z-10 w-[340px] max-w-[calc(100vw-2rem)]">
        <div className="rounded-2xl border border-slate-700/70 bg-slate-950/80 px-4 py-3 shadow-2xl backdrop-blur-md">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold tracking-tight text-white">QuakeSense</h1>
              <span
                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${STATUS_BADGE[liveStatus]}`}
                title="Instantaneous status of the current simulation frame"
              >
                {liveStatus}
              </span>
            </div>
            <span className="font-mono text-[10px] text-slate-400">
              t = {(latestFrame?.timeSec ?? 0).toFixed(1)} s
            </span>
          </div>

          <p className="mt-0.5 truncate text-[11px] text-slate-400">{selectedQuake.title}</p>

          <div className="mt-2.5 grid grid-cols-4 gap-2 border-t border-slate-800 pt-2 text-[10px]">
            <div>
              <div className="text-slate-500">Natural fₙ</div>
              <div className="font-mono text-xs font-semibold text-cyan-300">
                {naturalFreqHz.toFixed(2)} Hz
              </div>
            </div>
            <div>
              <div className="text-slate-500">fₑq / fₙ</div>
              <div className="font-mono text-xs font-semibold text-amber-300">
                {latestFrame ? latestFrame.resonanceRatio.toFixed(2) : '—'}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Live Drift</div>
              <div className="font-mono text-xs font-semibold text-white">
                {liveDriftPct.toFixed(2)}%
              </div>
            </div>
            <div>
              <div className="text-slate-500">Peak Drift</div>
              <div className="font-mono text-xs font-semibold text-white">
                {peakRecordedDriftPct.toFixed(2)}%
              </div>
            </div>
          </div>

          <div className="mt-1.5 flex items-center justify-between text-[9.5px] text-slate-500">
            <span>
              Peak history: <strong className="text-slate-300">{peakStatus}</strong>
            </span>
            <span>
              Yield {(matSpec.yieldDriftRatio * 100).toFixed(1)}% · Fail{' '}
              {(matSpec.collapseDriftRatio * 100).toFixed(1)}%
            </span>
          </div>
        </div>
      </div>

      {/* Top-Right Quick Actions */}
      <div className="absolute top-4 right-4 z-20 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setAnalystOpen(true)}
          className="flex items-center gap-1.5 rounded-xl border border-cyan-500/50 bg-cyan-600/90 px-3.5 py-2 text-xs font-semibold text-white shadow-lg backdrop-blur-md transition hover:bg-cyan-500"
        >
          <Sparkles className="h-3.5 w-3.5" />
          AI Analyst
        </button>

        <button
          type="button"
          onClick={() => setPanelOpen((prev) => !prev)}
          className="flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-950/85 px-3 py-2 text-xs font-semibold text-slate-200 shadow-lg backdrop-blur-md transition hover:bg-slate-800"
          title={panelOpen ? 'Hide Controls for Demo View' : 'Show Engineering Controls'}
        >
          {panelOpen ? (
            <PanelRightClose className="h-3.5 w-3.5" />
          ) : (
            <SlidersHorizontal className="h-3.5 w-3.5" />
          )}
          <span className="hidden sm:inline">{panelOpen ? 'Hide Lab' : 'Controls'}</span>
        </button>
      </div>

      {/* Right Collapsible Control Panel */}
      {panelOpen && (
        <div className="absolute top-16 right-4 z-20">
          <ControlPanel />
        </div>
      )}

      {/* Bottom-Left Live P/S Seismograph & Resonance Gauge (offset past Next.js dev badge) */}
      <div className="absolute bottom-4 left-14 z-10 hidden md:block">
        <SeismicOscilloscope />
      </div>

      {/* Gemini AI Structural Analyst Modal */}
      <AiAnalystModal isOpen={analystOpen} onClose={() => setAnalystOpen(false)} />
    </main>
  );
}