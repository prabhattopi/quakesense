import type {
  BuildingConfig,
  EarthquakeSource,
  FloorTelemetry,
  MaterialSpec,
  MaterialType,
  SimulationFrame,
  SoilSpec,
  SoilType,
  SolverState,
  StructuralStatus,
  WaveMode,
} from '@/types/seismic';

export const GRAVITY = 9.81; // m/s^2
export const STORY_HEIGHT_M = 3.5; // standard floor-to-floor height (meters)
export const FLOOR_AREA_M2 = 400; // 20m x 20m footprint

export const MATERIAL_SPECS: Record<MaterialType, MaterialSpec> = {
  concrete: {
    id: 'concrete',
    label: 'Reinforced Concrete (RCC)',
    youngsModulusGPa: 30,
    densityKgM3: 2400,
    dampingRatio: 0.05,
    yieldDriftRatio: 0.008,
    collapseDriftRatio: 0.025,
    description: 'High mass, moderate stiffness; vulnerable if unreinforced or resonant.',
  },
  steel: {
    id: 'steel',
    label: 'Ductile Structural Steel',
    youngsModulusGPa: 200,
    densityKgM3: 7850,
    dampingRatio: 0.02,
    yieldDriftRatio: 0.015,
    collapseDriftRatio: 0.045,
    description: 'High elasticity and ductility, low inherent damping—ideal with TMD.',
  },
  bamboo: {
    id: 'bamboo',
    label: 'Engineered Bamboo-Composite',
    youngsModulusGPa: 18,
    densityKgM3: 750,
    dampingRatio: 0.07,
    yieldDriftRatio: 0.018,
    collapseDriftRatio: 0.05,
    description: 'Ultra-lightweight sustainable bio-composite with high energy dissipation.',
  },
  masonry: {
    id: 'masonry',
    label: 'Unreinforced Brick Masonry',
    youngsModulusGPa: 12,
    densityKgM3: 1900,
    dampingRatio: 0.04,
    yieldDriftRatio: 0.003,
    collapseDriftRatio: 0.01,
    description: 'Brittle shear behavior; fails rapidly under lateral S-wave loading.',
  },
};

export const SOIL_SPECS: Record<SoilType, SoilSpec> = {
  bedrock: {
    id: 'bedrock',
    label: 'Hard Granite Bedrock',
    amplificationFactor: 1.0,
    basinResonanceHz: 4.5,
    description: 'Minimal wave amplification; passes high-frequency energy.',
  },
  stiff_clay: {
    id: 'stiff_clay',
    label: 'Alluvial Stiff Clay',
    amplificationFactor: 1.45,
    basinResonanceHz: 2.0,
    description: 'Moderate ground motion amplification around 1.5–2.5 Hz.',
  },
  soft_basin: {
    id: 'soft_basin',
    label: 'Soft Lakebed Basin (Mexico City Effect)',
    amplificationFactor: 2.35,
    basinResonanceHz: 0.85,
    description: 'Traps seismic shear waves, amplifying low-frequency tall-building resonance.',
  },
};

export interface ModalProperties {
  floorMassKg: number;
  storyStiffnessNm: number;
  storyDampingNsm: number;
  naturalFreqHz: number;
  tmdMassKg: number;
  tmdStiffnessNm: number;
  tmdDampingNsm: number;
}

/**
 * Computes structural mass, lateral column stiffness, fundamental natural frequency (f_n),
 * and Den Hartog optimal Tuned Mass Damper (TMD) parameters.
 */
export function computeModalProperties(config: BuildingConfig): ModalProperties {
  const mat = MATERIAL_SPECS[config.material];
  const n = config.stories;

  // Effective seismic mass per story (slab + columns + live load)
  const slabThickness = config.material === 'bamboo' ? 0.16 : 0.24;
  const floorMassKg = FLOOR_AREA_M2 * slabThickness * mat.densityKgM3 * 0.45;

  // Lateral shear stiffness per story k = (12 * E * I_total) / h^3
  // Column cross-section scales mildly with building height for realistic engineering design
// Realistic frame flexibility factor (hollow I-beams / cracked RCC / joint rotation vs rigid solid square)
  const SECTION_STIFFNESS_FACTOR: Record<MaterialType, number> = {
    steel: 0.08,    // Hollow W-section steel moment frames (~1.03 Hz for 10 stories)
    concrete: 0.16, // Cracked RC section per structural design conventions (~1.02 Hz for 10 stories)
    bamboo: 0.08,   // Flexible lightweight bio-composite frame (~1.22 Hz for 10 stories)
    masonry: 0.45,  // Stiffer brittle shear walls (~1.21 Hz for 10 stories; higher for low-rise)
  };

  // Lateral shear stiffness per story k = factor * (12 * E * I_total) / h^3
  const colWidth = 0.42 + n * 0.015;
  const numColumns = 16;
  const momentOfInertia = numColumns * (Math.pow(colWidth, 4) / 12);
  const youngsPa = mat.youngsModulusGPa * 1e9;
  const storyStiffnessNm =
    SECTION_STIFFNESS_FACTOR[config.material] *
    ((12 * youngsPa * momentOfInertia) / Math.pow(STORY_HEIGHT_M, 3));

  // Fundamental angular frequency approximation for uniform shear building:
  // omega_1 ≈ 2 * sqrt(k / m) * sin(pi / (2 * (2n + 1)))
  const omega1 = 2 * Math.sqrt(storyStiffnessNm / floorMassKg) * Math.sin(Math.PI / (2 * (2 * n + 1)));
  const naturalFreqHz = omega1 / (2 * Math.PI);

  // Rayleigh mass-stiffness proportional damping for fundamental mode
  const storyDampingNsm = 2 * mat.dampingRatio * Math.sqrt(storyStiffnessNm * floorMassKg);

  // Den Hartog optimal Tuned Mass Damper (TMD) tuning
  const totalBuildingMass = floorMassKg * n;
  const mu = config.tmdMassRatio; // mass ratio
  const tmdMassKg = totalBuildingMass * mu;
  const optimalFreqRatio = 1 / (1 + mu);
  const omegaTmd = omega1 * optimalFreqRatio;
  const tmdStiffnessNm = tmdMassKg * omegaTmd * omegaTmd;
  const zetaOpt = Math.sqrt((3 * mu) / (8 * (1 + mu)));
  const tmdDampingNsm = 2 * zetaOpt * tmdMassKg * omegaTmd;

  return {
    floorMassKg,
    storyStiffnessNm,
    storyDampingNsm,
    naturalFreqHz,
    tmdMassKg,
    tmdStiffnessNm,
    tmdDampingNsm,
  };
}

/**
 * Generates realistic P-wave (compressional, fast arrival, high-freq) and
 * S-wave (shear, delayed arrival t_S - t_P, high-energy) ground acceleration (m/s^2).
 */
export function computeGroundMotion(
  timeSec: number,
  quake: EarthquakeSource,
  soilType: SoilType,
  waveMode: WaveMode
): { accelP: number; accelS: number; totalAccel: number; effectiveEqFreqHz: number } {
  const soil = SOIL_SPECS[soilType];
  const peakAccelMs2 = quake.pgaG * GRAVITY * soil.amplificationFactor;

  // P-wave velocity ~ 6.0 km/s, S-wave velocity ~ 3.5 km/s
  // Compressed laboratory timescale so user observes P-to-S arrival gap clearly within 2-4s
  const rawArrivalGap = Math.max(0, quake.distanceKm * (1 / 3.5 - 1 / 6.0));
  const simArrivalGapSec = Math.min(3.5, Math.max(0.8, rawArrivalGap * 0.15));

  // Effective dominant shear frequency shifted toward local soil basin resonance
  const effectiveEqFreqHz = 0.65 * quake.dominantFreqHz + 0.35 * soil.basinResonanceHz;

  // Smooth seismic envelope (rise -> sustained shaking -> exponential coda decay)
  const duration = Math.max(8, quake.durationSec);
  const tNorm = timeSec / duration;
  const envelope =
    timeSec <= 0
      ? 0
      : Math.pow(Math.min(1, timeSec / 1.2), 1.5) * Math.exp(-1.8 * Math.max(0, tNorm - 0.35));

  // P-Wave: ~35% amplitude of S-wave, higher frequency (2.8x S-wave freq)
  const pFreq = Math.max(3.5, effectiveEqFreqHz * 2.8);
  const rawP =
    0.32 *
    peakAccelMs2 *
    envelope *
    (0.7 * Math.sin(2 * Math.PI * pFreq * timeSec) +
      0.3 * Math.sin(2 * Math.PI * (pFreq * 1.43) * timeSec + 0.7));

  // S-Wave: Arrives after simArrivalGapSec, carries primary destructive lateral shear energy
  const sTime = Math.max(0, timeSec - simArrivalGapSec);
  const sEnvelope =
    sTime <= 0
      ? 0
      : Math.pow(Math.min(1, sTime / 1.5), 1.4) * Math.exp(-1.6 * Math.max(0, sTime / duration - 0.3));

  const rawS =
    peakAccelMs2 *
    sEnvelope *
    (0.75 * Math.sin(2 * Math.PI * effectiveEqFreqHz * sTime) +
      0.25 * Math.sin(2 * Math.PI * (effectiveEqFreqHz * 0.72) * sTime + 1.1));

  const accelP = waveMode === 's_wave' ? 0 : rawP;
  const accelS = waveMode === 'p_wave' ? 0 : rawS;

  return {
    accelP,
    accelS,
    totalAccel: accelP + accelS,
    effectiveEqFreqHz,
  };
}

export function createInitialSolverState(stories: number): SolverState {
  return {
    timeSec: 0,
    displacements: new Array(stories).fill(0),
    velocities: new Array(stories).fill(0),
    tmdDisp: 0,
    tmdVel: 0,
  };
}

/**
 * Evaluates derivatives (dx/dt, dv/dt) for the N-story building + roof TMD system.
 */
function computeDerivatives(
  disp: number[],
  vel: number[],
  tmdDisp: number,
  tmdVel: number,
  groundAccel: number,
  modal: ModalProperties,
  tmdEnabled: boolean
) {
  const n = disp.length;
  const dDisp = [...vel];
  const dVel = new Array(n).fill(0);

  const { floorMassKg: m, storyStiffnessNm: k, storyDampingNsm: c } = modal;

  for (let i = 0; i < n; i++) {
    const xCurr = disp[i];
    const vCurr = vel[i];

    const xBelow = i === 0 ? 0 : disp[i - 1];
    const vBelow = i === 0 ? 0 : vel[i - 1];

    // Restoring and damping forces from story below
    let force = -k * (xCurr - xBelow) - c * (vCurr - vBelow);

    // Restoring and damping forces from story above
    if (i < n - 1) {
      const xAbove = disp[i + 1];
      const vAbove = vel[i + 1];
      force += k * (xAbove - xCurr) + c * (vAbove - vCurr);
    }

    // Reaction force from roof-mounted Tuned Mass Damper on top floor
    if (i === n - 1 && tmdEnabled) {
      force += modal.tmdStiffnessNm * tmdDisp + modal.tmdDampingNsm * tmdVel;
    }

    // D'Alembert inertial ground excitation: m * x_ddot = F - m * u_g_ddot
    dVel[i] = force / m - groundAccel;
  }

  // TMD equation of motion relative to top floor (index n - 1)
  let dTmdDisp = 0;
  let dTmdVel = 0;
  if (tmdEnabled) {
    const topFloorTotalAccel = dVel[n - 1] + groundAccel;
    dTmdDisp = tmdVel;
    dTmdVel =
      -(modal.tmdStiffnessNm * tmdDisp + modal.tmdDampingNsm * tmdVel) / modal.tmdMassKg -
      topFloorTotalAccel;
  }

  return { dDisp, dVel, dTmdDisp, dTmdVel };
}

/**
 * Advances the structural physics simulation by dt seconds using 4th-Order Runge-Kutta (RK4).
 */
export function stepSeismicSimulation(
  prevState: SolverState,
  config: BuildingConfig,
  quake: EarthquakeSource,
  waveMode: WaveMode,
  dt: number
): { nextState: SolverState; frame: SimulationFrame } {
  const n = config.stories;
  const modal = computeModalProperties(config);
  const mat = MATERIAL_SPECS[config.material];

  // Clamp dt and subdivide into 4 RK4 sub-steps for rock-solid numerical stability
  const safeDt = Math.min(dt, 0.033);
  const subSteps = 4;
  const h = safeDt / subSteps;

  let t = prevState.timeSec;
  let x = prevState.displacements.length === n ? [...prevState.displacements] : new Array(n).fill(0);
  let v = prevState.velocities.length === n ? [...prevState.velocities] : new Array(n).fill(0);
  let td = prevState.tmdDisp;
  let tv = prevState.tmdVel;

  for (let step = 0; step < subSteps; step++) {
    const g1 = computeGroundMotion(t, quake, config.soil, waveMode).totalAccel;
    const k1 = computeDerivatives(x, v, td, tv, g1, modal, config.tmdEnabled);

    const g2 = computeGroundMotion(t + 0.5 * h, quake, config.soil, waveMode).totalAccel;
    const x2 = x.map((val, idx) => val + 0.5 * h * k1.dDisp[idx]);
    const v2 = v.map((val, idx) => val + 0.5 * h * k1.dVel[idx]);
    const k2 = computeDerivatives(
      x2,
      v2,
      td + 0.5 * h * k1.dTmdDisp,
      tv + 0.5 * h * k1.dTmdVel,
      g2,
      modal,
      config.tmdEnabled
    );

    const x3 = x.map((val, idx) => val + 0.5 * h * k2.dDisp[idx]);
    const v3 = v.map((val, idx) => val + 0.5 * h * k2.dVel[idx]);
    const k3 = computeDerivatives(
      x3,
      v3,
      td + 0.5 * h * k2.dTmdDisp,
      tv + 0.5 * h * k2.dTmdVel,
      g2,
      modal,
      config.tmdEnabled
    );

    const g4 = computeGroundMotion(t + h, quake, config.soil, waveMode).totalAccel;
    const x4 = x.map((val, idx) => val + h * k3.dDisp[idx]);
    const v4 = v.map((val, idx) => val + h * k3.dVel[idx]);
    const k4 = computeDerivatives(
      x4,
      v4,
      td + h * k3.dTmdDisp,
      tv + h * k3.dTmdVel,
      g4,
      modal,
      config.tmdEnabled
    );

    for (let i = 0; i < n; i++) {
      x[i] += (h / 6) * (k1.dDisp[i] + 2 * k2.dDisp[i] + 2 * k3.dDisp[i] + k4.dDisp[i]);
      v[i] += (h / 6) * (k1.dVel[i] + 2 * k2.dVel[i] + 2 * k3.dVel[i] + k4.dVel[i]);
    }
    td += (h / 6) * (k1.dTmdDisp + 2 * k2.dTmdDisp + 2 * k3.dTmdDisp + k4.dTmdDisp);
    tv += (h / 6) * (k1.dTmdVel + 2 * k2.dTmdVel + 2 * k3.dTmdVel + k4.dTmdVel);
    t += h;
  }

  const groundNow = computeGroundMotion(t, quake, config.soil, waveMode);

  // Build per-floor engineering telemetry
  let peakDriftRatio = 0;
  let maxStressNormalized = 0;
  const floors: FloorTelemetry[] = [];

  for (let i = 0; i < n; i++) {
    const xBelow = i === 0 ? 0 : x[i - 1];
    const interStoryDrift = Math.abs(x[i] - xBelow);
    const driftRatio = interStoryDrift / STORY_HEIGHT_M;
    const stressNormalized = driftRatio / mat.yieldDriftRatio;

    if (driftRatio > peakDriftRatio) peakDriftRatio = driftRatio;
    if (stressNormalized > maxStressNormalized) maxStressNormalized = stressNormalized;

    let status: StructuralStatus = 'SAFE';
    if (driftRatio >= mat.collapseDriftRatio) status = 'COLLAPSE';
    else if (stressNormalized >= 1.0) status = 'CRITICAL';
    else if (stressNormalized >= 0.65) status = 'YIELDING';

    floors.push({
      floor: i + 1,
      displacementM: x[i],
      velocityMps: v[i],
      interStoryDriftRatio: driftRatio,
      stressNormalized,
      status,
    });
  }

  let structuralStatus: StructuralStatus = 'SAFE';
  if (peakDriftRatio >= mat.collapseDriftRatio) structuralStatus = 'COLLAPSE';
  else if (maxStressNormalized >= 1.0) structuralStatus = 'CRITICAL';
  else if (maxStressNormalized >= 0.65) structuralStatus = 'YIELDING';

  // Visual ground displacement derived from harmonic wave phase
  const groundDispM =
    -groundNow.totalAccel / Math.pow(2 * Math.PI * Math.max(0.8, groundNow.effectiveEqFreqHz), 2);

  return {
    nextState: {
      timeSec: t,
      displacements: x,
      velocities: v,
      tmdDisp: td,
      tmdVel: tv,
    },
    frame: {
      timeSec: t,
      groundAccelP: groundNow.accelP,
      groundAccelS: groundNow.accelS,
      groundDispM,
      floors,
      tmdDisplacementM: td,
      naturalFreqHz: modal.naturalFreqHz,
      effectiveEqFreqHz: groundNow.effectiveEqFreqHz,
      resonanceRatio: groundNow.effectiveEqFreqHz / modal.naturalFreqHz,
      peakDriftRatio,
      maxStressNormalized,
      structuralStatus,
    },
  };
}