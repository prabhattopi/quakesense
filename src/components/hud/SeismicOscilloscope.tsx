'use client';

import { useEffect, useRef } from 'react';
import { MATERIAL_SPECS } from '@/lib/physics/seismicEngine';
import { useSeismicStore } from '@/store/useSeismicStore';

export default function SeismicOscilloscope() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const telemetryHistory = useSeismicStore((s) => s.telemetryHistory);
  const latestFrame = useSeismicStore((s) => s.latestFrame);
  const naturalFreqHz = useSeismicStore((s) => s.naturalFreqHz);
  const material = useSeismicStore((s) => s.buildingConfig.material);

  const matSpec = MATERIAL_SPECS[material];
  const yieldPct = matSpec.yieldDriftRatio * 100;
  const collapsePct = matSpec.collapseDriftRatio * 100;

  const eqFreq = latestFrame?.effectiveEqFreqHz ?? 0;
  const resRatio = latestFrame?.resonanceRatio ?? 0;
  const inDangerBand = resRatio >= 0.85 && resRatio <= 1.15;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth || 320;
    const height = canvas.clientHeight || 136;

    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    // Subtle scientific grid background
    ctx.fillStyle = 'rgba(2, 6, 23, 0.7)';
    ctx.fillRect(0, 0, width, height);

    const upperTop = 6;
    const upperHeight = height * 0.44;
    const upperMid = upperTop + upperHeight * 0.5;

    const lowerTop = upperTop + upperHeight + 14;
    const lowerHeight = height - lowerTop - 8;

    // Horizontal reference grid lines
    ctx.strokeStyle = 'rgba(51, 65, 85, 0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, upperMid);
    ctx.lineTo(width, upperMid);
    ctx.moveTo(0, lowerTop - 7);
    ctx.lineTo(width, lowerTop - 7);
    ctx.stroke();

    // Panel labels
    ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('GROUND ACCEL (m/s²)', 6, upperTop + 9);
    ctx.fillText('INTER-STORY DRIFT (%)', 6, lowerTop + 8);

    if (telemetryHistory.length < 2) {
      ctx.fillStyle = '#475569';
      ctx.fillText('Awaiting waveform samples...', 6, upperMid + 3);
      return;
    }

    const n = telemetryHistory.length;
    const stepX = width / Math.max(1, n - 1);

    // Auto-scale ground acceleration smoothly
    let maxAccel = 4.5;
    let maxDrift = Math.max(collapsePct * 1.15, 2.5);
    for (let i = 0; i < n; i++) {
      const s = telemetryHistory[i];
      const a = Math.max(Math.abs(s.accelP), Math.abs(s.accelS));
      if (a > maxAccel) maxAccel = a * 1.1;
      if (s.peakDriftPct > maxDrift) maxDrift = s.peakDriftPct * 1.12;
    }

    // Draw P-Wave trace (cyan)
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const x = i * stepX;
      const y = upperMid - (telemetryHistory[i].accelP / maxAccel) * (upperHeight * 0.44);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Draw S-Wave trace (amber)
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.65;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const x = i * stepX;
      const y = upperMid - (telemetryHistory[i].accelS / maxAccel) * (upperHeight * 0.44);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Draw Yield & Collapse dashed threshold lines on drift plot
    const drawThreshold = (pct: number, color: string, label: string) => {
      const y = lowerTop + lowerHeight - (pct / maxDrift) * lowerHeight;
      if (y < lowerTop || y > lowerTop + lowerHeight) return;
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = color;
      ctx.font = '600 8.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText(label, width - 72, Math.max(lowerTop + 8, y - 2));
    };

    drawThreshold(yieldPct, 'rgba(245, 158, 11, 0.85)', `YIELD ${yieldPct.toFixed(1)}%`);
    drawThreshold(collapsePct, 'rgba(244, 63, 94, 0.9)', `FAIL ${collapsePct.toFixed(1)}%`);

    // Draw Drift (%) filled curve
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.65;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const x = i * stepX;
      const y = lowerTop + lowerHeight - (telemetryHistory[i].peakDriftPct / maxDrift) * lowerHeight;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Soft area fill under drift curve
    ctx.lineTo((n - 1) * stepX, lowerTop + lowerHeight);
    ctx.lineTo(0, lowerTop + lowerHeight);
    ctx.closePath();
    ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.fill();
  }, [telemetryHistory, collapsePct, yieldPct]);

  // Position f_n vs f_eq markers along 0.3 Hz -> 3.8 Hz scale
  const freqToPct = (hz: number) => Math.min(96, Math.max(4, ((hz - 0.3) / 3.5) * 100));

  return (
    <div className="w-[340px] max-w-[calc(100vw-4rem)] rounded-xl border border-slate-700/70 bg-slate-950/85 p-3 shadow-2xl backdrop-blur-md">
      <div className="mb-2 flex items-center justify-between text-[10px] font-semibold tracking-wide uppercase">
        <span className="text-slate-300">Live Seismograph</span>
        <div className="flex items-center gap-2.5">
          <span className="flex items-center gap-1 text-cyan-300">
            <span className="h-1.5 w-1.5 rounded-full bg-cyan-400" /> P-Wave
          </span>
          <span className="flex items-center gap-1 text-amber-300">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-400" /> S-Wave
          </span>
        </div>
      </div>

      <canvas
        ref={canvasRef}
        className="h-[136px] w-full rounded-lg border border-slate-800/80"
      />

      {/* Resonance Spectrum Proximity Strip (f_n vs f_eq) */}
      <div className="mt-2.5">
        <div className="mb-1 flex items-center justify-between text-[10px]">
          <span className="font-mono text-slate-400">
            fₙ <strong className="text-cyan-300">{naturalFreqHz.toFixed(2)}</strong> vs fₑq{' '}
            <strong className="text-amber-300">{eqFreq > 0 ? eqFreq.toFixed(2) : '—'}</strong> Hz
          </span>
          <span
            className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
              inDangerBand
                ? 'bg-rose-500/20 text-rose-300'
                : 'bg-emerald-500/15 text-emerald-300'
            }`}
          >
            {inDangerBand ? 'Resonance Lock' : 'Off-Resonance'}
          </span>
        </div>

        <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
          {/* Danger zone band around building f_n */}
          <div
            className="absolute top-0 bottom-0 bg-rose-500/25"
            style={{
              left: `${Math.max(0, freqToPct(naturalFreqHz * 0.85))}%`,
              width: `${Math.max(6, freqToPct(naturalFreqHz * 1.15) - freqToPct(naturalFreqHz * 0.85))}%`,
            }}
          />
          {/* Building f_n marker */}
          <div
            className="absolute top-0 bottom-0 w-0.5 bg-cyan-400"
            style={{ left: `${freqToPct(naturalFreqHz)}%` }}
            title={`Building f_n: ${naturalFreqHz.toFixed(2)} Hz`}
          />
          {/* Soil-shifted quake f_eq marker */}
          {eqFreq > 0 && (
            <div
              className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-slate-950 bg-amber-400 shadow"
              style={{ left: `${freqToPct(eqFreq)}%` }}
              title={`Effective Earthquake f_eq: ${eqFreq.toFixed(2)} Hz`}
            />
          )}
        </div>
      </div>
    </div>
  );
}