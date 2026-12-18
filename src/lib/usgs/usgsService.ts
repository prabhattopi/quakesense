import type { EarthquakeSource } from '@/types/seismic';

interface UsgsGeoJsonFeature {
  id: string;
  properties: {
    mag: number | null;
    place: string | null;
    time: number;
    title: string | null;
  };
  geometry: {
    coordinates: [number, number, number]; // [lon, lat, depthKm]
  };
}

interface UsgsGeoJsonResponse {
  type: 'FeatureCollection';
  features: UsgsGeoJsonFeature[];
}

export interface UsgsFetchResult {
  quakes: EarthquakeSource[];
  source: 'live' | 'fallback';
  errorMessage?: string;
}

/**
 * Iconic historical benchmark earthquakes (approximate seismological parameters
 * for interactive structural lab demonstration).
 */
export const HISTORICAL_QUAKES: EarthquakeSource[] = [
  {
    id: 'bench-resonance-sweep',
    title: 'M 7.4 — Lab Resonance Stress Test (~1.05 Hz)',
    magnitude: 7.4,
    depthKm: 15,
    distanceKm: 25,
    dominantFreqHz: 1.05,
    durationSec: 18,
    pgaG: 0.42,
    place: 'Synthetic Shake-Table Calibration',
    time: Date.now(),
    coordinates: [0, 0, 15],
    isLive: false,
  },
  {
    id: 'bench-mexico-1985',
    title: 'M 8.0 — 1985 Mexico City (Soft Basin Benchmark)',
    magnitude: 8.0,
    depthKm: 20,
    distanceKm: 60,
    dominantFreqHz: 0.55,
    durationSec: 32,
    pgaG: 0.24,
    place: 'Michoacán / Mexico City Lakebed',
    time: Date.UTC(1985, 8, 19, 13, 17, 47),
    coordinates: [-102.53, 18.19, 20],
    isLive: false,
  },
  {
    id: 'bench-kobe-1995',
    title: 'M 6.9 — 1995 Kobe Near-Fault Pulse',
    magnitude: 6.9,
    depthKm: 16,
    distanceKm: 20,
    dominantFreqHz: 1.35,
    durationSec: 20,
    pgaG: 0.62,
    place: 'Hyogo Prefecture, Japan',
    time: Date.UTC(1995, 0, 16, 20, 46, 52),
    coordinates: [135.02, 34.58, 16],
    isLive: false,
  },
  {
    id: 'bench-tohoku-2011',
    title: 'M 9.1 — 2011 Tohoku Megathrust',
    magnitude: 9.1,
    depthKm: 29,
    distanceKm: 70,
    dominantFreqHz: 0.72,
    durationSec: 35,
    pgaG: 0.55,
    place: 'Off Pacific Coast of Tohoku, Japan',
    time: Date.UTC(2011, 2, 11, 5, 46, 24),
    coordinates: [142.37, 38.3, 29],
    isLive: false,
  },
  {
    id: 'bench-gorkha-2015',
    title: 'M 7.8 — 2015 Gorkha Himalayan Basin',
    magnitude: 7.8,
    depthKm: 15,
    distanceKm: 60,
    dominantFreqHz: 0.95,
    durationSec: 28,
    pgaG: 0.35,
    place: 'Barpak / Kathmandu Valley, Nepal',
    time: Date.UTC(2015, 3, 25, 6, 11, 26),
    coordinates: [84.73, 28.23, 15],
    isLive: false,
  },
  {
    id: 'bench-kahramanmaras-2023',
    title: 'M 7.8 — 2023 Turkey-Syria Doublet Mainshock',
    magnitude: 7.8,
    depthKm: 10,
    distanceKm: 30,
    dominantFreqHz: 1.08,
    durationSec: 30,
    pgaG: 0.68,
    place: 'Pazarcık, Kahramanmaraş, Turkey',
    time: Date.UTC(2023, 1, 6, 1, 17, 34),
    coordinates: [37.01, 37.23, 10],
    isLive: false,
  },
];

/**
 * Simplified educational empirical conversion from USGS event metadata
 * to simulated regional monitoring-station parameters (~25-60 km from epicenter).
 * Not intended for real-world structural hazard certification.
 */
function deriveSeismicParameters(magnitude: number, depthKm: number): {
  distanceKm: number;
  dominantFreqHz: number;
  durationSec: number;
  pgaG: number;
} {
  const safeMag = Math.max(4.0, Math.min(9.5, magnitude));
  const safeDepth = Math.max(5, Math.min(300, depthKm));

  // Simulated near-regional monitoring station distance (scaled slightly by depth)
  const distanceKm = Math.round(Math.min(75, Math.max(20, 22 + safeDepth * 0.35)));

  // Larger magnitude ruptures radiate lower-frequency (longer-period) seismic waves
  const rawFreq = 3.2 * Math.pow(10, -0.14 * (safeMag - 4.5));
  const dominantFreqHz = Number(Math.min(3.8, Math.max(0.55, rawFreq)).toFixed(2));

  // Hypocentral attenuation heuristic with 10 km finite-fault saturation term
  const hypocentralDist = Math.sqrt(distanceKm * distanceKm + safeDepth * safeDepth + 100);
  const log10Pga = -1.52 + 0.42 * safeMag - 1.15 * Math.log10(hypocentralDist);
  const pgaG = Number(Math.min(0.95, Math.max(0.06, Math.pow(10, log10Pga))).toFixed(3));

  // Rupture duration increases strongly with magnitude
  const durationSec = Math.min(
    35,
    Math.max(10, Math.round(6 + Math.pow(Math.max(0, safeMag - 4.0), 1.8) * 2.2))
  );

  return { distanceKm, dominantFreqHz, durationSec, pgaG };
}

function mapUsgsFeature(feature: UsgsGeoJsonFeature): EarthquakeSource | null {
  const { mag, place, time, title } = feature.properties;
  if (mag === null || !Number.isFinite(mag) || mag < 4.5) return null;

  const coords = feature.geometry?.coordinates;
  if (!coords || coords.length < 3) return null;

  const [lon, lat, depthRaw] = coords;
  const depthKm = Number.isFinite(depthRaw) ? Math.max(1, Number(depthRaw.toFixed(1))) : 15;
  const params = deriveSeismicParameters(mag, depthKm);
  const safePlace = place?.trim() || 'Unknown Seismic Region';

  return {
    id: feature.id,
    title: title?.trim() || `M ${mag.toFixed(1)} — ${safePlace}`,
    magnitude: Number(mag.toFixed(1)),
    depthKm,
    distanceKm: params.distanceKm,
    dominantFreqHz: params.dominantFreqHz,
    durationSec: params.durationSec,
    pgaG: params.pgaG,
    place: safePlace,
    time,
    coordinates: [lon, lat, depthKm],
    isLive: true,
  };
}

/**
 * Fetches recent significant earthquakes (M5.0+ over the past 30 days) from the
 * public USGS Earthquake Hazards GeoJSON API with timeout and fallback presets.
 */
export async function fetchLiveEarthquakes(options?: {
  minMagnitude?: number;
  limit?: number;
  timeoutMs?: number;
}): Promise<UsgsFetchResult> {
  const minMagnitude = options?.minMagnitude ?? 5.0;
  const limit = options?.limit ?? 20;
  const timeoutMs = options?.timeoutMs ?? 8000;

  const startDate = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
  const url =
    `https://earthquake.usgs.gov/fdsnws/event/1/query` +
    `?format=geojson&starttime=${startDate}&minmagnitude=${minMagnitude}` +
    `&limit=${limit}&orderby=time`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });

    if (!response.ok) {
      throw new Error(`USGS API returned HTTP ${response.status}`);
    }

    const data = (await response.json()) as UsgsGeoJsonResponse;
    if (!Array.isArray(data.features)) {
      throw new Error('Unexpected USGS GeoJSON payload shape');
    }

    const liveQuakes = data.features
      .map(mapUsgsFeature)
      .filter((item): item is EarthquakeSource => item !== null);

    if (liveQuakes.length === 0) {
      return {
        quakes: HISTORICAL_QUAKES,
        source: 'fallback',
        errorMessage: 'No recent M5.0+ events returned; loaded historical benchmarks.',
      };
    }

    return {
      quakes: [...liveQuakes, ...HISTORICAL_QUAKES],
      source: 'live',
    };
  } catch (err) {
    const message =
      err instanceof Error
        ? err.name === 'AbortError'
          ? 'USGS request timed out; using curated historical benchmarks.'
          : err.message
        : 'Unable to reach USGS API.';

    return {
      quakes: HISTORICAL_QUAKES,
      source: 'fallback',
      errorMessage: message,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}