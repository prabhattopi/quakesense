import { NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import {
  computeModalProperties,
  MATERIAL_SPECS,
  SOIL_SPECS,
} from '@/lib/physics/seismicEngine';
import type {
  BuildingConfig,
  MaterialType,
  SoilType,
  StructuralStatus,
  WaveMode,
} from '@/types/seismic';

interface AnalyzeRequestPayload {
  buildingConfig: BuildingConfig;
  quake: {
    title: string;
    magnitude: number;
    depthKm: number;
    distanceKm: number;
    dominantFreqHz: number;
    pgaG: number;
    place: string;
    isLive: boolean;
  };
  waveMode: WaveMode;
  telemetry: {
    naturalFreqHz: number;
    effectiveEqFreqHz: number;
    resonanceRatio: number;
    currentDriftPct: number;
    peakRecordedDriftPct: number;
    maxStressNormalized: number;
    worstFloor: number;
    currentStatus: StructuralStatus;
    simTimeSec: number;
  };
}

const VALID_MATERIALS: ReadonlyArray<MaterialType> = ['concrete', 'steel', 'bamboo', 'masonry'];
const VALID_SOILS: ReadonlyArray<SoilType> = ['bedrock', 'stiff_clay', 'soft_basin'];
const VALID_WAVES: ReadonlyArray<WaveMode> = ['combined', 'p_wave', 's_wave'];
const VALID_STATUSES: ReadonlyArray<StructuralStatus> = ['SAFE', 'YIELDING', 'CRITICAL', 'COLLAPSE'];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function validatePayload(raw: unknown): AnalyzeRequestPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;

  const cfg = data.buildingConfig as Record<string, unknown> | undefined;
  const quake = data.quake as Record<string, unknown> | undefined;
  const tel = data.telemetry as Record<string, unknown> | undefined;

  if (!cfg || !quake || !tel) return null;

  const material = cfg.material as MaterialType;
  const soil = cfg.soil as SoilType;
  const waveMode = data.waveMode as WaveMode;
  const currentStatus = tel.currentStatus as StructuralStatus;

  if (!VALID_MATERIALS.includes(material)) return null;
  if (!VALID_SOILS.includes(soil)) return null;
  if (!VALID_WAVES.includes(waveMode)) return null;
  if (!VALID_STATUSES.includes(currentStatus)) return null;

  if (!isFiniteNumber(cfg.stories) || !isFiniteNumber(cfg.tmdMassRatio)) return null;
  if (!isFiniteNumber(quake.magnitude) || !isFiniteNumber(quake.pgaG) || !isFiniteNumber(quake.dominantFreqHz)) {
    return null;
  }
  if (
    !isFiniteNumber(tel.naturalFreqHz) ||
    !isFiniteNumber(tel.effectiveEqFreqHz) ||
    !isFiniteNumber(tel.resonanceRatio) ||
    !isFiniteNumber(tel.peakRecordedDriftPct)
  ) {
    return null;
  }

  return {
    buildingConfig: {
      stories: Math.round(clamp(cfg.stories, 3, 20)),
      material,
      soil,
      tmdEnabled: Boolean(cfg.tmdEnabled),
      tmdMassRatio: clamp(cfg.tmdMassRatio, 0.01, 0.08),
    },
    quake: {
      title: typeof quake.title === 'string' ? quake.title.slice(0, 140) : 'Seismic Event',
      magnitude: clamp(quake.magnitude, 0, 10),
      depthKm: isFiniteNumber(quake.depthKm) ? clamp(quake.depthKm, 0, 700) : 15,
      distanceKm: isFiniteNumber(quake.distanceKm) ? clamp(quake.distanceKm, 1, 1000) : 25,
      dominantFreqHz: clamp(quake.dominantFreqHz, 0.1, 15),
      pgaG: clamp(quake.pgaG, 0.01, 5),
      place: typeof quake.place === 'string' ? quake.place.slice(0, 120) : 'Unknown',
      isLive: Boolean(quake.isLive),
    },
    waveMode,
    telemetry: {
      naturalFreqHz: clamp(tel.naturalFreqHz, 0.1, 20),
      effectiveEqFreqHz: clamp(tel.effectiveEqFreqHz, 0.1, 20),
      resonanceRatio: clamp(tel.resonanceRatio, 0, 30),
      currentDriftPct: isFiniteNumber(tel.currentDriftPct) ? clamp(tel.currentDriftPct, 0, 100) : 0,
      peakRecordedDriftPct: clamp(tel.peakRecordedDriftPct, 0, 100),
      maxStressNormalized: isFiniteNumber(tel.maxStressNormalized) ? clamp(tel.maxStressNormalized, 0, 50) : 0,
      worstFloor: isFiniteNumber(tel.worstFloor) ? Math.round(clamp(tel.worstFloor, 1, 20)) : 1,
      currentStatus,
      simTimeSec: isFiniteNumber(tel.simTimeSec) ? clamp(tel.simTimeSec, 0, 1000) : 0,
    },
  };
}

function buildDeterministicFallback(payload: AnalyzeRequestPayload): string {
  const { buildingConfig, quake, telemetry } = payload;
  const mat = MATERIAL_SPECS[buildingConfig.material];
  const soil = SOIL_SPECS[buildingConfig.soil];
  const modal = computeModalProperties(buildingConfig);

  const periodSec = 1 / Math.max(0.1, modal.naturalFreqHz);
  const yieldPct = mat.yieldDriftRatio * 100;
  const collapsePct = mat.collapseDriftRatio * 100;
  const inResonanceBand = telemetry.resonanceRatio >= 0.85 && telemetry.resonanceRatio <= 1.15;

  const driftAssessment =
    telemetry.peakRecordedDriftPct >= collapsePct
      ? `SEVERE — Peak drift (${telemetry.peakRecordedDriftPct.toFixed(2)}%) exceeded the ${mat.label} collapse threshold (${collapsePct.toFixed(2)}%).`
      : telemetry.peakRecordedDriftPct >= yieldPct
        ? `YIELDING — Peak drift (${telemetry.peakRecordedDriftPct.toFixed(2)}%) crossed the elastic yield limit (${yieldPct.toFixed(2)}%) but remained below collapse (${collapsePct.toFixed(2)}%).`
        : `ELASTIC / SAFE — Peak drift (${telemetry.peakRecordedDriftPct.toFixed(2)}%) stayed below the yield threshold (${yieldPct.toFixed(2)}%).`;

  const tmdLine = buildingConfig.tmdEnabled
    ? `Active roof Tuned Mass Damper (mass ratio ${(buildingConfig.tmdMassRatio * 100).toFixed(1)}%, ~${(modal.tmdMassKg / 1000).toFixed(1)} metric tons) is tuned to Den Hartog anti-phase damping to pull energy out of the fundamental mode.`
    : `No roof Tuned Mass Damper is installed; seismic shear demand is resisted solely by the structure's inherent damping ratio (${(mat.dampingRatio * 100).toFixed(1)}%).`;

  return [
    `## 1. Structural Response Verdict`,
    `- **Outcome:** ${driftAssessment}`,
    `- **Critical Zone:** Peak inter-story demand concentrated near **Floor ${telemetry.worstFloor}** under **${quake.title}**.`,
    `- **Fundamental Period:** Tₙ ≈ **${periodSec.toFixed(2)} s** (fₙ = **${modal.naturalFreqHz.toFixed(2)} Hz**).`,
    ``,
    `## 2. Resonance & Site Amplification`,
    `- **Frequency Ratio (fₑq / fₙ):** **${telemetry.resonanceRatio.toFixed(2)}** (${inResonanceBand ? 'Inside the dangerous near-resonance band 0.85–1.15' : 'Outside the primary fundamental resonance band'}).`,
    `- **Soil Effect:** ${soil.label} amplifies incoming ground motion by **${soil.amplificationFactor.toFixed(2)}x** with a basin resonance around **${soil.basinResonanceHz.toFixed(2)} Hz**.`,
    `- **Damper State:** ${tmdLine}`,
    ``,
    `## 3. Recommended Engineering Retrofits`,
    buildingConfig.tmdEnabled
      ? `- Increase TMD mass ratio (μ) slightly if peak drift remains above ${yieldPct.toFixed(2)}%, or add base-isolation bearings to shift the building period away from ${telemetry.effectiveEqFreqHz.toFixed(2)} Hz.`
      : `- **Enable the Roof Tuned Mass Damper** (start around 3%–5% mass ratio) and re-run from t = 0 s to compare peak inter-story drift attenuation.`,
    buildingConfig.material === 'masonry'
      ? `- Replace brittle unreinforced brick masonry with ductile steel or reinforced concrete shear walls and confining ties.`
      : `- Add supplemental viscous dampers or concentric diagonal bracing at Floors 1–${Math.max(2, Math.ceil(buildingConfig.stories * 0.4))} to control lower-story shear drift.`,
    `- Pair soft-basin sites with deep pile foundations reaching stiffer strata to lower local wave amplification.`,
    ``,
    `*(Generated by QuakeSense deterministic modal physics analyzer — educational simulation only, not certified structural engineering advice.)*`,
  ].join('\n');
}

function buildGeminiPrompt(payload: AnalyzeRequestPayload): string {
  const { buildingConfig, quake, waveMode, telemetry } = payload;
  const mat = MATERIAL_SPECS[buildingConfig.material];
  const soil = SOIL_SPECS[buildingConfig.soil];
  const modal = computeModalProperties(buildingConfig);

  return `Analyze this simulated seismic shake-table run and provide a concise, quantitative structural engineering report.

STRUCTURE:
- Stories: ${buildingConfig.stories} (story height 3.5 m, total height ${(buildingConfig.stories * 3.5).toFixed(1)} m)
- Material: ${mat.label} (E = ${mat.youngsModulusGPa} GPa, damping = ${(mat.dampingRatio * 100).toFixed(1)}%, yield drift = ${(mat.yieldDriftRatio * 100).toFixed(2)}%, collapse drift = ${(mat.collapseDriftRatio * 100).toFixed(2)}%)
- Soil Stratum: ${soil.label} (amplification = ${soil.amplificationFactor}x, basin resonance = ${soil.basinResonanceHz} Hz)
- Tuned Mass Damper (TMD): ${buildingConfig.tmdEnabled ? `ENABLED (mass ratio ${(buildingConfig.tmdMassRatio * 100).toFixed(1)}%, damper mass ${(modal.tmdMassKg / 1000).toFixed(1)} tons)` : 'DISABLED'}

EARTHQUAKE INPUT:
- Event: ${quake.title} (${quake.isLive ? 'Live USGS feed' : 'Historical/Lab benchmark'})
- Magnitude: M ${quake.magnitude.toFixed(1)} | Depth: ${quake.depthKm} km | Simulated Station Dist: ${quake.distanceKm} km
- Base PGA: ${quake.pgaG.toFixed(3)} g | Base Dominant Freq: ${quake.dominantFreqHz.toFixed(2)} Hz
- Wave Mode: ${waveMode}

OBSERVED TELEMETRY (at t = ${telemetry.simTimeSec.toFixed(1)} s):
- Building Natural Frequency (f_n): ${telemetry.naturalFreqHz.toFixed(3)} Hz
- Soil-Modified Quake Frequency (f_eq): ${telemetry.effectiveEqFreqHz.toFixed(3)} Hz
- Resonance Ratio (f_eq / f_n): ${telemetry.resonanceRatio.toFixed(2)}
- Peak Recorded Inter-Story Drift: ${telemetry.peakRecordedDriftPct.toFixed(2)}% (live drift: ${telemetry.currentDriftPct.toFixed(2)}%)
- Critical Floor: Floor ${telemetry.worstFloor} | Live Status: ${telemetry.currentStatus}

Format your response strictly with these 3 Markdown headings and short, high-signal bullets (under 220 words total):
## 1. Structural Response Verdict
## 2. Resonance & Failure Mechanics
## 3. Recommended Engineering Retrofits

Keep it technically accurate, reference the exact numbers above, and note briefly that this is an educational simulation (not certified design advice).
Write plain text only: do not use LaTeX commands, backslashes, curly braces, or $ delimiters. Use clean Unicode symbols like fₙ, fₑq, Tₙ, μ, GPa, km, and m.`;
}

async function generateWithTimeout(
  ai: GoogleGenAI,
  model: string,
  prompt: string,
  timeoutMs: number
): Promise<string> {
  let timerId: ReturnType<typeof setTimeout> | undefined;
  try {
    const responsePromise = ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        systemInstruction:
          'You are a concise structural earthquake engineer explaining shake-table simulations to STEM students and hackathon judges. Stick strictly to the supplied physics numbers.',
        temperature: 0.3,
      },
    });

    const timeoutPromise = new Promise<never>((_, reject) => {
      timerId = setTimeout(() => reject(new Error(`Gemini timeout after ${timeoutMs}ms`)), timeoutMs);
    });

    const response = await Promise.race([responsePromise, timeoutPromise]);
    const text = response.text?.trim();
    if (!text) {
      throw new Error(`Empty response from ${model}`);
    }
    return text;
  } finally {
    if (timerId !== undefined) clearTimeout(timerId);
  }
}

export async function POST(request: Request) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const payload = validatePayload(rawBody);
  if (!payload) {
    return NextResponse.json({ error: 'Missing or invalid simulation telemetry fields.' }, { status: 400 });
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const hasRealKey = Boolean(apiKey && apiKey !== 'your_gemini_api_key_here' && apiKey.length > 15);

  if (!hasRealKey || !apiKey) {
    return NextResponse.json({
      analysis: buildDeterministicFallback(payload),
      source: 'physics-fallback',
      modelUsed: 'deterministic-modal-engine',
      note: 'Set GEMINI_API_KEY in .env.local for live Gemini AI commentary.',
    });
  }

  const primaryModel = process.env.GEMINI_MODEL?.trim() || 'gemini-3.8-flash';
  const candidateModels =
    primaryModel === 'gemini-3.5-flash-lite'
      ? [primaryModel]
      : [primaryModel, 'gemini-3.5-flash-lite'];

  const ai = new GoogleGenAI({ apiKey });
  const prompt = buildGeminiPrompt(payload);

  for (const model of candidateModels) {
    try {
      const analysis = await generateWithTimeout(ai, model, prompt, 14000);
      return NextResponse.json({
        analysis,
        source: 'gemini',
        modelUsed: model,
      });
    } catch (err) {
      console.warn(
        `[QuakeSense /api/analyze] Model ${model} failed:`,
        err instanceof Error ? err.message : err
      );
    }
  }

  return NextResponse.json({
    analysis: buildDeterministicFallback(payload),
    source: 'physics-fallback',
    modelUsed: 'deterministic-modal-engine',
    note: 'Gemini API unavailable or rate-limited; showing deterministic physics analysis.',
  });
}