export type MaterialType = 'concrete' | 'steel' | 'bamboo' | 'masonry';
export type SoilType = 'bedrock' | 'stiff_clay' | 'soft_basin';
export type WaveMode = 'combined' | 'p_wave' | 's_wave';
export type StructuralStatus = 'SAFE' | 'YIELDING' | 'CRITICAL' | 'COLLAPSE';

export interface MaterialSpec {
  id: MaterialType;
  label: string;
  youngsModulusGPa: number;
  densityKgM3: number;
  dampingRatio: number;
  yieldDriftRatio: number;
  collapseDriftRatio: number;
  description: string;
}

export interface SoilSpec {
  id: SoilType;
  label: string;
  amplificationFactor: number;
  basinResonanceHz: number;
  description: string;
}

export interface BuildingConfig {
  stories: number;          // 3 to 20 floors
  material: MaterialType;
  soil: SoilType;
  tmdEnabled: boolean;      // Roof Tuned Mass Damper toggle
  tmdMassRatio: number;     // 0.01 to 0.08 (1% to 8% of total mass)
}

export interface EarthquakeSource {
  id: string;
  title: string;
  magnitude: number;
  depthKm: number;
  distanceKm: number;
  dominantFreqHz: number;
  durationSec: number;
  pgaG: number;             // Peak Ground Acceleration in units of g (9.81 m/s^2)
  place: string;
  time: number;
  coordinates: [number, number, number]; // [lon, lat, depth]
  isLive: boolean;
}

export interface FloorTelemetry {
  floor: number;            // 1-indexed floor number
  displacementM: number;    // Lateral displacement relative to ground (meters)
  velocityMps: number;      // Lateral velocity (m/s)
  interStoryDriftRatio: number; // |x_i - x_{i-1}| / storyHeight
  stressNormalized: number; // 0.0 (safe) -> 1.0 (yield) -> 1.5+ (collapse)
  status: StructuralStatus;
}

export interface SolverState {
  timeSec: number;
  displacements: number[];  // length = stories
  velocities: number[];     // length = stories
  tmdDisp: number;          // TMD relative displacement to top floor (m)
  tmdVel: number;           // TMD relative velocity (m/s)
}

export interface SimulationFrame {
  timeSec: number;
  groundAccelP: number;     // m/s^2 (compressional P-wave)
  groundAccelS: number;     // m/s^2 (shear S-wave)
  groundDispM: number;      // visual ground offset (m)
  floors: FloorTelemetry[];
  tmdDisplacementM: number;
  naturalFreqHz: number;    // Fundamental building natural frequency f_n
  effectiveEqFreqHz: number;// Soil-modified dominant earthquake frequency
  resonanceRatio: number;   // f_eq / f_n (1.0 = dangerous resonance!)
  peakDriftRatio: number;
  maxStressNormalized: number;
  structuralStatus: StructuralStatus;
}