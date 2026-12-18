import { create } from 'zustand';
import { computeModalProperties } from '@/lib/physics/seismicEngine';
import { fetchLiveEarthquakes, HISTORICAL_QUAKES } from '@/lib/usgs/usgsService';
import type {
  BuildingConfig,
  EarthquakeSource,
  SimulationFrame,
  WaveMode,
} from '@/types/seismic';

export interface TelemetrySample {
  timeSec: number;
  accelP: number;
  accelS: number;
  topDispM: number;
  peakDriftPct: number;
}

const MAX_HISTORY_POINTS = 160;

interface SeismicStoreState {
  // Structural setup
  buildingConfig: BuildingConfig;
  naturalFreqHz: number;
  waveMode: WaveMode;

  // Earthquake source state
  quakes: EarthquakeSource[];
  selectedQuake: EarthquakeSource;
  dataSource: 'live' | 'fallback';
  isLoadingQuakes: boolean;
  usgsError: string | null;

  // Playback & audio controls
  isRunning: boolean;
  isMuted: boolean;
  playbackSpeed: number;
  resetToken: number;

  // Throttled live telemetry for HUD & oscilloscope
  latestFrame: SimulationFrame | null;
  peakRecordedDriftPct: number;
  telemetryHistory: TelemetrySample[];

  // Actions
  updateBuildingConfig: (patch: Partial<BuildingConfig>, resetSim?: boolean) => void;
  setWaveMode: (mode: WaveMode) => void;
  selectQuake: (quakeId: string) => void;
  loadEarthquakes: () => Promise<void>;
  setIsRunning: (running: boolean) => void;
  setIsMuted: (muted: boolean) => void;
  setPlaybackSpeed: (speed: number) => void;
  restartSimulation: () => void;
  pushTelemetryFrame: (frame: SimulationFrame) => void;
}

const DEFAULT_CONFIG: BuildingConfig = {
  stories: 10,
  material: 'steel',
  soil: 'soft_basin',
  tmdEnabled: false,
  tmdMassRatio: 0.04,
};

const DEFAULT_QUAKE = HISTORICAL_QUAKES[0];

export const useSeismicStore = create<SeismicStoreState>((set, get) => ({
  buildingConfig: DEFAULT_CONFIG,
  naturalFreqHz: computeModalProperties(DEFAULT_CONFIG).naturalFreqHz,
  waveMode: 'combined',

  quakes: HISTORICAL_QUAKES,
  selectedQuake: DEFAULT_QUAKE,
  dataSource: 'fallback',
  isLoadingQuakes: false,
  usgsError: null,

  isRunning: true,
  isMuted: true,
  playbackSpeed: 1,
  resetToken: 0,

  latestFrame: null,
  peakRecordedDriftPct: 0,
  telemetryHistory: [],

  updateBuildingConfig: (patch, resetSim = false) => {
    const nextConfig: BuildingConfig = {
      ...get().buildingConfig,
      ...patch,
    };
    const nextNaturalFreq = computeModalProperties(nextConfig).naturalFreqHz;
    const storiesChanged = patch.stories !== undefined && patch.stories !== get().buildingConfig.stories;

    set((state) => ({
      buildingConfig: nextConfig,
      naturalFreqHz: nextNaturalFreq,
      resetToken: resetSim || storiesChanged ? state.resetToken + 1 : state.resetToken,
      peakRecordedDriftPct: resetSim || storiesChanged ? 0 : state.peakRecordedDriftPct,
      telemetryHistory: resetSim || storiesChanged ? [] : state.telemetryHistory,
    }));
  },

  setWaveMode: (waveMode) => set({ waveMode }),

  selectQuake: (quakeId) => {
    const match = get().quakes.find((q) => q.id === quakeId);
    if (!match) return;
    set((state) => ({
      selectedQuake: match,
      isRunning: true,
      resetToken: state.resetToken + 1,
      latestFrame: null,
      peakRecordedDriftPct: 0,
      telemetryHistory: [],
    }));
  },

  loadEarthquakes: async () => {
    set({ isLoadingQuakes: true, usgsError: null });
    const result = await fetchLiveEarthquakes({ minMagnitude: 5.0, limit: 20, timeoutMs: 8000 });
    set({
      quakes: result.quakes,
      dataSource: result.source,
      isLoadingQuakes: false,
      usgsError: result.errorMessage ?? null,
    });
  },

  setIsRunning: (isRunning) => set({ isRunning }),

  setIsMuted: (isMuted) => set({ isMuted }),

  setPlaybackSpeed: (playbackSpeed) => set({ playbackSpeed }),

  restartSimulation: () =>
    set((state) => ({
      isRunning: true,
      resetToken: state.resetToken + 1,
      latestFrame: null,
      peakRecordedDriftPct: 0,
      telemetryHistory: [],
    })),

  pushTelemetryFrame: (frame) => {
    const topFloor = frame.floors[frame.floors.length - 1];
    const driftPct = frame.peakDriftRatio * 100;
    const sample: TelemetrySample = {
      timeSec: frame.timeSec,
      accelP: frame.groundAccelP,
      accelS: frame.groundAccelS,
      topDispM: topFloor ? topFloor.displacementM : 0,
      peakDriftPct: driftPct,
    };

    set((state) => {
      const nextHistory =
        state.telemetryHistory.length >= MAX_HISTORY_POINTS
          ? [...state.telemetryHistory.slice(1), sample]
          : [...state.telemetryHistory, sample];

      return {
        latestFrame: frame,
        peakRecordedDriftPct: Math.max(state.peakRecordedDriftPct, driftPct),
        telemetryHistory: nextHistory,
      };
    });
  },
}));