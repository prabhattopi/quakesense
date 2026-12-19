'use client';

import {
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  RefreshCw,
  Shield,
  ShieldOff,
  Activity,
} from 'lucide-react';
import { MATERIAL_SPECS, SOIL_SPECS } from '@/lib/physics/seismicEngine';
import { seismicAudio } from '@/lib/audio/seismicAudio';
import { useSeismicStore } from '@/store/useSeismicStore';
import type { MaterialType, SoilType, WaveMode } from '@/types/seismic';

const SPEEDS = [0.5, 1, 1.5];

export default function ControlPanel() {
  const buildingConfig = useSeismicStore((s) => s.buildingConfig);
  const waveMode = useSeismicStore((s) => s.waveMode);
  const quakes = useSeismicStore((s) => s.quakes);
  const selectedQuake = useSeismicStore((s) => s.selectedQuake);
  const dataSource = useSeismicStore((s) => s.dataSource);
  const isLoadingQuakes = useSeismicStore((s) => s.isLoadingQuakes);
  const usgsError = useSeismicStore((s) => s.usgsError);
  const isRunning = useSeismicStore((s) => s.isRunning);
  const isMuted = useSeismicStore((s) => s.isMuted);
  const playbackSpeed = useSeismicStore((s) => s.playbackSpeed);

  const updateBuildingConfig = useSeismicStore((s) => s.updateBuildingConfig);
  const setWaveMode = useSeismicStore((s) => s.setWaveMode);
  const selectQuake = useSeismicStore((s) => s.selectQuake);
  const loadEarthquakes = useSeismicStore((s) => s.loadEarthquakes);
  const setIsRunning = useSeismicStore((s) => s.setIsRunning);
  const setIsMuted = useSeismicStore((s) => s.setIsMuted);
  const setPlaybackSpeed = useSeismicStore((s) => s.setPlaybackSpeed);
  const restartSimulation = useSeismicStore((s) => s.restartSimulation);

  const liveQuakes = quakes.filter((q) => q.isLive);
  const benchmarkQuakes = quakes.filter((q) => !q.isLive);
  const matSpec = MATERIAL_SPECS[buildingConfig.material];
  const soilSpec = SOIL_SPECS[buildingConfig.soil];

  const handleToggleAudio = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    seismicAudio.setMuted(nextMuted);
  };

  return (
    <aside className="flex max-h-[calc(100vh-5.5rem)] w-80 flex-col overflow-y-auto rounded-2xl border border-slate-700/70 bg-slate-950/85 p-4 text-xs text-slate-200 shadow-2xl backdrop-blur-md">
      {/* Section 1: Playback & Sonification */}
      <div className="border-b border-slate-800 pb-3.5">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
            Shake-Table Control
          </span>
          <div className="flex items-center gap-1">
            {SPEEDS.map((spd) => (
              <button
                key={spd}
                type="button"
                onClick={() => setPlaybackSpeed(spd)}
                className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold transition ${
                  playbackSpeed === spd
                    ? 'bg-cyan-500/25 text-cyan-300'
                    : 'text-slate-500 hover:text-slate-300'
                }`}
              >
                {spd}x
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsRunning(!isRunning)}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-cyan-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-cyan-500"
          >
            {isRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {isRunning ? 'Pause' : 'Resume'}
          </button>
          <button
            type="button"
            onClick={restartSimulation}
            className="rounded-lg border border-slate-700 bg-slate-800 p-2 text-slate-200 transition hover:bg-slate-700"
            title="Restart from t = 0 s"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleToggleAudio}
            className={`rounded-lg border p-2 transition ${
              isMuted
                ? 'border-slate-700 bg-slate-800 text-slate-400 hover:bg-slate-700'
                : 'border-cyan-500/50 bg-cyan-500/15 text-cyan-300'
            }`}
            title={isMuted ? 'Enable Web Audio Sonification' : 'Mute Audio'}
          >
            {isMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Section 2: Earthquake Source (Live USGS + Benchmarks) */}
      <div className="border-b border-slate-800 py-3.5">
        <div className="mb-2 flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
            <Activity className="h-3 w-3 text-cyan-400" /> Seismic Event
          </span>
          <div className="flex items-center gap-1.5">
            <span
              className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase ${
                dataSource === 'live'
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-amber-500/15 text-amber-300'
              }`}
              title={usgsError ?? 'Connected to USGS GeoJSON feed'}
            >
              {dataSource === 'live' ? 'USGS Live' : 'Fallback'}
            </span>
            <button
              type="button"
              onClick={() => void loadEarthquakes()}
              disabled={isLoadingQuakes}
              className="rounded border border-slate-700 bg-slate-800 p-1 text-slate-300 hover:bg-slate-700 disabled:opacity-50"
              title="Refresh Live USGS Feed"
            >
              <RefreshCw className={`h-3 w-3 ${isLoadingQuakes ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <select
          value={selectedQuake.id}
          onChange={(e) => selectQuake(e.target.value)}
          className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-[11px] text-slate-100 focus:border-cyan-500 focus:outline-none"
        >
          {liveQuakes.length > 0 && (
            <optgroup label={`Live USGS M5.0+ (${liveQuakes.length})`}>
              {liveQuakes.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.title}
                </option>
              ))}
            </optgroup>
          )}
          <optgroup label="Historical & Lab Benchmarks">
            {benchmarkQuakes.map((q) => (
              <option key={q.id} value={q.id}>
                {q.title}
              </option>
            ))}
          </optgroup>
        </select>

        <div className="mt-2 grid grid-cols-3 gap-1.5 rounded-lg bg-slate-900/80 p-2 text-center font-mono text-[10px]">
          <div>
            <div className="text-[9px] text-slate-500">MAG</div>
            <div className="font-semibold text-white">M {selectedQuake.magnitude.toFixed(1)}</div>
          </div>
          <div>
            <div className="text-[9px] text-slate-500">PGA</div>
            <div className="font-semibold text-amber-300">{selectedQuake.pgaG.toFixed(2)} g</div>
          </div>
          <div>
            <div className="text-[9px] text-slate-500">BASE f</div>
            <div className="font-semibold text-cyan-300">{selectedQuake.dominantFreqHz.toFixed(2)} Hz</div>
          </div>
        </div>

        {usgsError && (
          <p className="mt-1.5 text-[10px] leading-snug text-amber-300/90">{usgsError}</p>
        )}
      </div>

      {/* Section 3: Structure & Soil Parameters */}
      <div className="space-y-3 border-b border-slate-800 py-3.5">
        <span className="block text-[10px] font-bold tracking-wider text-slate-400 uppercase">
          Structural Design
        </span>

        {/* Stories Slider */}
        <div>
          <div className="mb-1 flex items-center justify-between text-[11px]">
            <span className="text-slate-300">Building Height</span>
            <span className="font-mono font-semibold text-white">
              {buildingConfig.stories} Floors ({(buildingConfig.stories * 3.5).toFixed(1)} m)
            </span>
          </div>
          <input
            type="range"
            min={3}
            max={20}
            value={buildingConfig.stories}
            onChange={(e) => updateBuildingConfig({ stories: Number(e.target.value) })}
            className="w-full accent-cyan-500"
          />
        </div>

        {/* Material */}
        <div>
          <label className="mb-1 block text-[11px] text-slate-300">Structural Material</label>
          <select
            value={buildingConfig.material}
            onChange={(e) => updateBuildingConfig({ material: e.target.value as MaterialType }, true)}
            className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] text-slate-100 focus:border-cyan-500 focus:outline-none"
          >
            {(Object.keys(MATERIAL_SPECS) as MaterialType[]).map((key) => (
              <option key={key} value={key}>
                {MATERIAL_SPECS[key].label}
              </option>
            ))}
          </select>
          <p className="mt-1 text-[10px] text-slate-400">
            E = {matSpec.youngsModulusGPa} GPa · ζ = {(matSpec.dampingRatio * 100).toFixed(1)}% · Yield {(matSpec.yieldDriftRatio * 100).toFixed(1)}%
          </p>
        </div>

        {/* Soil Type */}
        <div>
          <label className="mb-1 block text-[11px] text-slate-300">Soil Foundation Stratum</label>
          <select
            value={buildingConfig.soil}
            onChange={(e) => updateBuildingConfig({ soil: e.target.value as SoilType }, true)}
            className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] text-slate-100 focus:border-cyan-500 focus:outline-none"
          >
            {(Object.keys(SOIL_SPECS) as SoilType[]).map((key) => (
              <option key={key} value={key}>
                {SOIL_SPECS[key].label}
              </option>
            ))}
          </select>
          <p className="mt-1 text-[10px] text-slate-400">
            Amp {soilSpec.amplificationFactor.toFixed(2)}× · Basin ~{soilSpec.basinResonanceHz.toFixed(2)} Hz
          </p>
        </div>

        {/* Wave Isolation Pills */}
        <div>
          <span className="mb-1 block text-[11px] text-slate-300">Wave Isolation</span>
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                ['combined', 'P + S'],
                ['p_wave', 'P-Wave'],
                ['s_wave', 'S-Wave'],
              ] as ReadonlyArray<[WaveMode, string]>
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setWaveMode(mode)}
                className={`rounded-lg border py-1.5 text-[10px] font-semibold transition ${
                  waveMode === mode
                    ? 'border-cyan-500/60 bg-cyan-500/20 text-cyan-200'
                    : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Section 4: Tuned Mass Damper (TMD) */}
      <div className="pt-3.5">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
            Tuned Mass Damper (TMD)
          </span>
        </div>

        <button
          type="button"
          onClick={() => updateBuildingConfig({ tmdEnabled: !buildingConfig.tmdEnabled }, true)}
          className={`flex w-full items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
            buildingConfig.tmdEnabled
              ? 'border-amber-500/60 bg-amber-500/20 text-amber-300'
              : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
          }`}
        >
          {buildingConfig.tmdEnabled ? <Shield className="h-3.5 w-3.5" /> : <ShieldOff className="h-3.5 w-3.5" />}
          Roof Pendulum: {buildingConfig.tmdEnabled ? 'ENABLED' : 'DISABLED'}
        </button>

        {buildingConfig.tmdEnabled && (
          <div className="mt-2.5">
            <div className="mb-1 flex items-center justify-between text-[11px]">
              <span className="text-slate-300">Mass Ratio (μ)</span>
              <span className="font-mono font-semibold text-amber-300">
                {(buildingConfig.tmdMassRatio * 100).toFixed(1)}%
              </span>
            </div>
            <input
              type="range"
              min={0.01}
              max={0.08}
              step={0.005}
              value={buildingConfig.tmdMassRatio}
              onChange={(e) => updateBuildingConfig({ tmdMassRatio: Number(e.target.value) }, false)}
              className="w-full accent-amber-500"
            />
            <p className="mt-1 text-[10px] text-slate-400">
              Auto-tuned via Den Hartog optimal anti-phase frequency & damping.
            </p>
          </div>
        )}
      </div>
    </aside>
  );
}