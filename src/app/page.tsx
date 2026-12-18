'use client';

import { Play, Pause, RotateCcw, Volume2, VolumeX, Shield, ShieldOff } from 'lucide-react';
import ShakeTableViewport from '@/components/canvas/ShakeTableViewport';
import { seismicAudio } from '@/lib/audio/seismicAudio';
import { useSeismicStore } from '@/store/useSeismicStore';
import type { MaterialType, SoilType, WaveMode } from '@/types/seismic';

const STATUS_BADGE: Record<string, string> = {
  SAFE: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
  YIELDING: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  CRITICAL: 'border-orange-500/40 bg-orange-500/15 text-orange-300',
  COLLAPSE: 'border-rose-500/50 bg-rose-500/20 text-rose-300',
};

export default function HomePage() {
  const buildingConfig = useSeismicStore((s) => s.buildingConfig);
  const naturalFreqHz = useSeismicStore((s) => s.naturalFreqHz);
  const waveMode = useSeismicStore((s) => s.waveMode);
  const selectedQuake = useSeismicStore((s) => s.selectedQuake);
  const isRunning = useSeismicStore((s) => s.isRunning);
  const isMuted = useSeismicStore((s) => s.isMuted);
  const latestFrame = useSeismicStore((s) => s.latestFrame);
  const peakRecordedDriftPct = useSeismicStore((s) => s.peakRecordedDriftPct);

  const updateBuildingConfig = useSeismicStore((s) => s.updateBuildingConfig);
  const setWaveMode = useSeismicStore((s) => s.setWaveMode);
  const setIsRunning = useSeismicStore((s) => s.setIsRunning);
  const setIsMuted = useSeismicStore((s) => s.setIsMuted);
  const restartSimulation = useSeismicStore((s) => s.restartSimulation);

  const status = latestFrame?.structuralStatus ?? 'SAFE';

  const handleToggleAudio = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    seismicAudio.setMuted(nextMuted);
  };

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#080d16] text-slate-100">
      <ShakeTableViewport />

      {/* Top-Left Live Physics Readout */}
      <div className="pointer-events-none absolute top-4 left-4 flex flex-col gap-2">
        <div className="rounded-xl border border-slate-700/70 bg-slate-950/75 px-4 py-3 backdrop-blur-md">
          <div className="flex items-center gap-2.5">
            <h1 className="text-base font-bold tracking-tight text-white">QuakeSense</h1>
            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${STATUS_BADGE[status]}`}>
              {status}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-slate-400">{selectedQuake.title}</p>

          <div className="mt-2.5 grid grid-cols-3 gap-3 border-t border-slate-800 pt-2 text-[11px]">
            <div>
              <div className="text-slate-500">Natural fₙ</div>
              <div className="font-mono font-semibold text-cyan-300">{naturalFreqHz.toFixed(2)} Hz</div>
            </div>
            <div>
              <div className="text-slate-500">Resonance</div>
              <div className="font-mono font-semibold text-amber-300">
                {latestFrame ? latestFrame.resonanceRatio.toFixed(2) : '—'}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Peak Drift</div>
              <div className="font-mono font-semibold text-white">{peakRecordedDriftPct.toFixed(2)}%</div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Compact Interactive Control Dock (Phase 3 Test Bar) */}
      <div className="absolute right-4 bottom-4 left-4 mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-700/70 bg-slate-950/85 px-4 py-3 backdrop-blur-md">
        {/* Playback & Audio */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setIsRunning(!isRunning)}
            className="flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500"
          >
            {isRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {isRunning ? 'Pause' : 'Play'}
          </button>
          <button
            type="button"
            onClick={restartSimulation}
            className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-200 hover:bg-slate-700"
            title="Restart Quake"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleToggleAudio}
            className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-200 hover:bg-slate-700"
            title={isMuted ? 'Enable Seismic Audio' : 'Mute Seismic Audio'}
          >
            {isMuted ? <VolumeX className="h-3.5 w-3.5 text-slate-400" /> : <Volume2 className="h-3.5 w-3.5 text-cyan-400" />}
          </button>
        </div>

        {/* Stories Slider */}
        <label className="flex items-center gap-2 text-xs text-slate-300">
          <span>Floors: <strong className="font-mono text-white">{buildingConfig.stories}</strong></span>
          <input
            type="range"
            min={3}
            max={20}
            value={buildingConfig.stories}
            onChange={(e) => updateBuildingConfig({ stories: Number(e.target.value) })}
            className="w-24 accent-cyan-500"
          />
        </label>

        {/* Material */}
        <select
          value={buildingConfig.material}
          onChange={(e) => updateBuildingConfig({ material: e.target.value as MaterialType }, true)}
          className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200"
        >
          <option value="steel">Steel Frame</option>
          <option value="concrete">Concrete (RCC)</option>
          <option value="bamboo">Bamboo Composite</option>
          <option value="masonry">Brick Masonry</option>
        </select>

        {/* Soil */}
        <select
          value={buildingConfig.soil}
          onChange={(e) => updateBuildingConfig({ soil: e.target.value as SoilType }, true)}
          className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200"
        >
          <option value="bedrock">Bedrock</option>
          <option value="stiff_clay">Stiff Clay</option>
          <option value="soft_basin">Soft Basin</option>
        </select>

        {/* Wave Mode */}
        <select
          value={waveMode}
          onChange={(e) => setWaveMode(e.target.value as WaveMode)}
          className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200"
        >
          <option value="combined">P + S Waves</option>
          <option value="p_wave">P-Wave Only</option>
          <option value="s_wave">S-Wave Only</option>
        </select>

        {/* TMD Toggle */}
        <button
          type="button"
          onClick={() => updateBuildingConfig({ tmdEnabled: !buildingConfig.tmdEnabled }, true)}
          className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
            buildingConfig.tmdEnabled
              ? 'border-amber-500/60 bg-amber-500/20 text-amber-300'
              : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
          }`}
        >
          {buildingConfig.tmdEnabled ? <Shield className="h-3.5 w-3.5" /> : <ShieldOff className="h-3.5 w-3.5" />}
          TMD {buildingConfig.tmdEnabled ? 'ON' : 'OFF'}
        </button>
      </div>
    </main>
  );
}