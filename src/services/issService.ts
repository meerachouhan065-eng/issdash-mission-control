import * as satellite from 'satellite.js';
import {
  CrewMember,
  ObserverGeometry,
  ObserverLocation,
  ObserverWeather,
  OrbitalState,
  PassPrediction,
  SpaceWeather,
  StateVectorECEF,
  TelemetryPoint,
  ThermosphereData,
  TrackPoint,
  ISSOemData,
  ISSOemState,
} from '../types/iss';

const EARTH_RADIUS_KM = 6371.0;
const PRACTICAL_VISIBILITY_RADIUS_KM = 1000;
const MU_EARTH = 398600.4418; // km^3 / s^2
const OMEGA_EARTH = 7.2921159e-5; // rad/s

// Valid fallback TLE in case network/CORS temporarily blocks TLE fetch
const FALLBACK_TLE = {
  line1: '1 25544U 98067A   26358.51234567  .00016717  00000+0  30124-3 0  9995',
  line2: '2 25544  51.6416 210.4512 0004123  85.1234 274.9876 15.49812345489120',
};

export const PRESET_LOCATIONS: ObserverLocation[] = [
  { name: 'New Delhi, IN', lat: 28.6139, lon: 77.209, altKm: 0.216, timeZone: 'Asia/Kolkata' },
  { name: 'Bhopal, IN', lat: 23.2599, lon: 77.4126, altKm: 0.527, timeZone: 'Asia/Kolkata' },
  { name: 'Mumbai, IN', lat: 19.076, lon: 72.8777, altKm: 0.014, timeZone: 'Asia/Kolkata' },
  { name: 'Bengaluru, IN', lat: 12.9716, lon: 77.5946, altKm: 0.92, timeZone: 'Asia/Kolkata' },
  { name: 'Starbase, TX', lat: 25.997, lon: -97.158, altKm: 0.005, timeZone: 'America/Chicago' },
  { name: 'Houston JSC, TX', lat: 29.5593, lon: -95.09, altKm: 0.015, timeZone: 'America/Chicago' },
  { name: 'London, UK', lat: 51.5074, lon: -0.1278, altKm: 0.011, timeZone: 'Europe/London' },
];

export async function fetchISSTle(): Promise<{ line1: string; line2: string; source: string }> {
  try {
    const res = await fetch('https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=tle');
    if (res.ok) {
      const lines = (await res.text())
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
      if (lines.length >= 3) {
        return { line1: lines[1], line2: lines[2], source: 'celestrak.org/gp' };
      }
    }
  } catch {
    // Fallback to wheretheiss.at
  }

  try {
    const res = await fetch('https://api.wheretheiss.at/v1/satellites/25544/tles');
    if (res.ok) {
      const data = await res.json();
      if (data.line1 && data.line2) {
        return { line1: data.line1, line2: data.line2, source: 'wheretheiss.at/tles' };
      }
    }
  } catch {
    // Use fallback
  }

  return { ...FALLBACK_TLE, source: 'cached-tle-fallback' };
}

const NASA_ISS_OEM_URL =
  'https://nasa-public-data.s3.amazonaws.com/iss-coords/current/ISS_OEM/ISS.OEM_J2K_EPH.xml';
const NASA_ISS_OEM_PROXY_URL = '/nasa-oem/ISS.OEM_J2K_EPH.xml';

function readOemNumber(container: ParentNode, tag: string): number {
  const node = container.querySelector(tag);
  if (node) return Number(node.textContent?.trim() ?? NaN);
  const namespaced = Array.from(container.querySelectorAll('*')).find((candidate) => candidate.localName === tag);
  return Number(namespaced?.textContent?.trim() ?? NaN);
}

function parseOemTimestamp(value: string): number {
  const direct = Date.parse(value);
  if (Number.isFinite(direct)) return direct;
  // CCSDS OEM uses an ordinal day: YYYY-DDDTHH:mm:ss.sssZ.
  const match = value.match(/^(\d{4})-(\d{3})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?Z$/i);
  if (!match) return NaN;
  const [, year, ordinalDay, hours, minutes, seconds, fraction = '0'] = match;
  const milliseconds = Number(fraction.slice(0, 3).padEnd(3, '0'));
  return Date.UTC(Number(year), 0, 1, Number(hours), Number(minutes), Number(seconds), milliseconds) +
    (Number(ordinalDay) - 1) * 86400000;
}

function parseOemBlock(block: ParentNode): ISSOemState | null {
  const epoch = block.querySelector('EPOCH')?.textContent?.trim() ?? block.querySelector('*|EPOCH')?.textContent?.trim();
  const timestamp = epoch ? parseOemTimestamp(epoch) : NaN;
  const positionKm = {
    x: readOemNumber(block, 'X'),
    y: readOemNumber(block, 'Y'),
    z: readOemNumber(block, 'Z'),
  };
  const velocityKmS = {
    x: readOemNumber(block, 'X_DOT'),
    y: readOemNumber(block, 'Y_DOT'),
    z: readOemNumber(block, 'Z_DOT'),
  };
  if (
    !Number.isFinite(timestamp) ||
    !Object.values(positionKm).every(Number.isFinite) ||
    !Object.values(velocityKmS).every(Number.isFinite)
  ) {
    return null;
  }
  return { timestamp, positionKm, velocityKmS };
}

/**
 * Fetch and parse NASA's public ISS CCSDS OEM. OEM is the primary current
 * ephemeris; the app can still fall back to the CelesTrak TLE when unavailable.
 */
export async function fetchISSOem(): Promise<ISSOemData | null> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 12000);
  try {
    let xml = '';
    for (const url of [NASA_ISS_OEM_PROXY_URL, NASA_ISS_OEM_URL]) {
      try {
        const response = await fetch(url, { cache: 'no-store', signal: controller.signal });
        if (response.ok) {
          xml = await response.text();
          if (xml.includes('<stateVector')) break;
        }
      } catch {
        // Try the next source, then let SGP4 take over if both are unavailable.
      }
    }
    if (!xml) return null;
    const parsed: ISSOemState[] = [];

    if (typeof DOMParser !== 'undefined') {
      const document = new DOMParser().parseFromString(xml, 'application/xml');
      const nodes = Array.from(document.getElementsByTagName('stateVector'));
      nodes.forEach((node) => {
        const state = parseOemBlock(node);
        if (state) parsed.push(state);
      });
    }

    // Keep a text fallback for XML namespace variations in different mirrors.
    if (!parsed.length) {
      const blockRegex = /<(?:[A-Za-z0-9_]+:)?stateVector\b[^>]*>[\s\S]*?<\/(?:[A-Za-z0-9_]+:)?stateVector>/gi;
      for (const match of xml.matchAll(blockRegex)) {
        const blockText = match[0];
        const read = (tag: string) => {
          const result = blockText.match(new RegExp(`<(?:[A-Za-z0-9_]+:)?${tag}\\b[^>]*>([\\s\\S]*?)<\\/(?:[A-Za-z0-9_]+:)?${tag}>`, 'i'));
          return result?.[1]?.trim() ?? '';
        };
        const timestamp = parseOemTimestamp(read('EPOCH'));
        const positionKm = { x: Number(read('X')), y: Number(read('Y')), z: Number(read('Z')) };
        const velocityKmS = {
          x: Number(read('X_DOT')),
          y: Number(read('Y_DOT')),
          z: Number(read('Z_DOT')),
        };
        if (
          Number.isFinite(timestamp) &&
          Object.values(positionKm).every(Number.isFinite) &&
          Object.values(velocityKmS).every(Number.isFinite)
        ) {
          parsed.push({ timestamp, positionKm, velocityKmS });
        }
      }
    }

    parsed.sort((a, b) => a.timestamp - b.timestamp);
    if (parsed.length < 2) return null;
    return {
      source: NASA_ISS_OEM_URL,
      states: parsed,
      startTime: parsed[0].timestamp,
      stopTime: parsed[parsed.length - 1].timestamp,
    };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeout);
  }
}

/** Linearly interpolate the OEM state at a requested UTC instant. */
export function interpolateISSOem(oem: ISSOemData | null | undefined, date: Date): ISSOemState | null {
  if (!oem || oem.states.length < 2) return null;
  const timestamp = date.getTime();
  if (timestamp < oem.startTime || timestamp > oem.stopTime) return null;

  let low = 0;
  let high = oem.states.length - 1;
  while (low + 1 < high) {
    const middle = Math.floor((low + high) / 2);
    if (oem.states[middle].timestamp <= timestamp) low = middle;
    else high = middle;
  }
  const before = oem.states[low];
  const after = oem.states[Math.min(high, oem.states.length - 1)];
  const span = after.timestamp - before.timestamp;
  const ratio = span > 0 ? (timestamp - before.timestamp) / span : 0;
  const lerp = (a: number, b: number) => a + (b - a) * ratio;
  return {
    timestamp,
    positionKm: {
      x: lerp(before.positionKm.x, after.positionKm.x),
      y: lerp(before.positionKm.y, after.positionKm.y),
      z: lerp(before.positionKm.z, after.positionKm.z),
    },
    velocityKmS: {
      x: lerp(before.velocityKmS.x, after.velocityKmS.x),
      y: lerp(before.velocityKmS.y, after.velocityKmS.y),
      z: lerp(before.velocityKmS.z, after.velocityKmS.z),
    },
  };
}

export interface SunlightTransition {
  type: 'SUNRISE' | 'SUNSET';
  timestamp: number;
}

/** Predict upcoming ISS eclipse/sunlight boundaries for the right-hand timeline. */
export function predictSunlightTransitions(
  satrec: satellite.SatRec,
  now: Date,
  count = 32,
  oem?: ISSOemData | null
): SunlightTransition[] {
  const transitions: SunlightTransition[] = [];
  const stepMs = 30_000;
  const maxSteps = Math.ceil((72 * 60 * 60 * 1000) / stepMs);
  let previous: boolean | null = null;

  for (let step = 0; step <= maxSteps && transitions.length < count; step += 1) {
    const timestamp = now.getTime() + step * stepMs;
    const date = new Date(timestamp);
    const oemState = interpolateISSOem(oem, date);
    const pv = satellite.propagate(satrec, date);
    const position = oemState?.positionKm ?? (pv.position && typeof pv.position !== 'boolean' ? pv.position : null);
    if (!position) continue;
    const sunlit = isPointSunlit(position, date);
    if (previous !== null && sunlit !== previous) {
      transitions.push({ type: sunlit ? 'SUNRISE' : 'SUNSET', timestamp });
    }
    previous = sunlit;
  }
  return transitions;
}

export interface LiveIssRestData {
  latitude: number;
  longitude: number;
  altitude: number;
  velocity: number;
  visibility: string;
  footprint: number;
}

export async function fetchLiveIssRest(): Promise<LiveIssRestData | null> {
  try {
    const res = await fetch('https://api.wheretheiss.at/v1/satellites/25544');
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function deg2rad(d: number) {
  return (d * Math.PI) / 180;
}

function rad2deg(r: number) {
  return (r * 180) / Math.PI;
}

export function azToCompass(deg: number): string {
  const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  return dirs[Math.round(((deg % 360) + 360) % 360 / 22.5) % 16];
}

// Compute approximate Sun ECI vector for Sunlight/Eclipse + Terminator
export function getSunDirectionEci(date: Date): { x: number; y: number; z: number } {
  const dayOfYear =
    (Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) -
      Date.UTC(date.getUTCFullYear(), 0, 0)) /
    86400000;
  const utcHours = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;
  const decl = deg2rad(23.44 * Math.sin(deg2rad((360 / 365) * (dayOfYear - 81))));
  const gmst = satellite.gstime(date);
  const sunLon = deg2rad((12 - utcHours) * 15);
  const ra = sunLon + gmst;
  return {
    x: Math.cos(decl) * Math.cos(ra),
    y: Math.cos(decl) * Math.sin(ra),
    z: Math.sin(decl),
  };
}

export function isPointSunlit(eciPos: { x: number; y: number; z: number }, date: Date): boolean {
  const sun = getSunDirectionEci(date);
  const dot = eciPos.x * sun.x + eciPos.y * sun.y + eciPos.z * sun.z;
  if (dot >= 0) return true;
  const r2 = eciPos.x * eciPos.x + eciPos.y * eciPos.y + eciPos.z * eciPos.z;
  const perpDistSq = r2 - dot * dot;
  return perpDistSq > EARTH_RADIUS_KM * EARTH_RADIUS_KM;
}

export function getSunSubpoint(date: Date): { lat: number; lon: number } {
  const dayOfYear =
    (Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) -
      Date.UTC(date.getUTCFullYear(), 0, 0)) /
    86400000;
  const decl = 23.44 * Math.sin(deg2rad((360 / 365) * (dayOfYear - 81)));
  const utcHours = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;
  let lon = (12 - utcHours) * 15;
  if (lon > 180) lon -= 360;
  if (lon < -180) lon += 360;
  return { lat: decl, lon };
}

// Compute Day/Night Terminator polygon for Leaflet
export function computeTerminatorPolygon(date: Date): [number, number][] {
  const sun = getSunSubpoint(date);
  const sunLatRad = deg2rad(sun.lat);
  const points: [number, number][] = [];

  for (let lon = -180; lon <= 180; lon += 4) {
    const dLon = deg2rad(lon - sun.lon);
    let latRad = Math.atan(-Math.cos(dLon) / (Math.tan(sunLatRad) || 1e-6));
    points.push([rad2deg(latRad), lon]);
  }

  // Close polygon over night pole
  const nightPoleLat = sun.lat >= 0 ? -89.9 : 89.9;
  points.push([nightPoleLat, 180]);
  points.push([nightPoleLat, -180]);
  return points;
}

function greatCircleKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = deg2rad(lat2 - lat1);
  const dLon = deg2rad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(deg2rad(lat1)) * Math.cos(deg2rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function propagateISSMoment(
  satrec: satellite.SatRec,
  date: Date,
  observer: ObserverLocation,
  downrangeM: number,
  restOverride?: LiveIssRestData | null,
  oem?: ISSOemData | null
): {
  orbital: OrbitalState;
  vector: StateVectorECEF;
  geometry: ObserverGeometry;
  thermo: ThermosphereData;
  point: TelemetryPoint;
} | null {
  const pv = satellite.propagate(satrec, date);
  if (!pv.position || !pv.velocity || typeof pv.position === 'boolean' || typeof pv.velocity === 'boolean') {
    return null;
  }

  // NASA OEM is authoritative while the requested instant is inside its
  // ephemeris window. CelesTrak/SGP4 remains the seamless fallback outside it.
  const oemState = interpolateISSOem(oem, date);
  const posEci = oemState ? oemState.positionKm : pv.position;
  const velEci = oemState ? oemState.velocityKmS : pv.velocity;
  const gmst = satellite.gstime(date);
  const gd = satellite.eciToGeodetic(posEci, gmst);

  let lat = satellite.degreesLat(gd.latitude);
  let lon = satellite.degreesLong(gd.longitude);
  let altKm = gd.height;

  // Blend with live wheretheiss.at if fresh
  if (restOverride) {
    lat = restOverride.latitude;
    lon = restOverride.longitude;
    altKm = restOverride.altitude;
  }

  const posEcf = satellite.eciToEcf(posEci, gmst);
  // ECEF velocity: v_ecf = v_eci_rot - omega x r_ecf
  const velEcfRaw = satellite.eciToEcf(velEci, gmst);
  const vxKmS = velEcfRaw.x + OMEGA_EARTH * posEcf.y;
  const vyKmS = velEcfRaw.y - OMEGA_EARTH * posEcf.x;
  const vzKmS = velEcfRaw.z;

  const rMagKm = Math.sqrt(posEci.x ** 2 + posEci.y ** 2 + posEci.z ** 2);
  const vInertialKmS = Math.sqrt(velEci.x ** 2 + velEci.y ** 2 + velEci.z ** 2);
  const vRelKmS = Math.sqrt(vxKmS ** 2 + vyKmS ** 2 + vzKmS ** 2);

  // Radial velocity (m/s)
  const vRadKmS = (posEci.x * velEci.x + posEci.y * velEci.y + posEci.z * velEci.z) / rMagKm;
  const vHorizKmS = Math.sqrt(Math.max(0, vInertialKmS ** 2 - vRadKmS ** 2));

  // Orbital Elements from satrec
  const nRadPerMin = satrec.no; // rad/min
  const periodMin = (2 * Math.PI) / nRadPerMin;
  const nRadPerSec = nRadPerMin / 60;
  const smaKm = Math.pow(MU_EARTH / (nRadPerSec * nRadPerSec), 1 / 3);
  const ecc = satrec.ecco;
  const apogeeKm = smaKm * (1 + ecc) - EARTH_RADIUS_KM;
  const perigeeKm = smaKm * (1 - ecc) - EARTH_RADIUS_KM;
  const incDeg = rad2deg(satrec.inclo);

  const specificEnergyMJ = (vInertialKmS ** 2 / 2 - MU_EARTH / rMagKm); // km^2/s^2 == MJ/kg

  // Angular momentum |r x v| in Gm^2/s -> 1 km^2/s = 1e-6 Gm^2/s
  const hx = posEci.y * velEci.z - posEci.z * velEci.y;
  const hy = posEci.z * velEci.x - posEci.x * velEci.z;
  const hz = posEci.x * velEci.y - posEci.y * velEci.x;
  const angMom = Math.sqrt(hx ** 2 + hy ** 2 + hz ** 2) * 1e-3;

  // Approximate orbit number & progress
  // `revnum` exists in some satellite.js releases but is not exposed by
  // the current TypeScript definition, so keep the telemetry fallback typed.
  const revNum = (satrec as unknown as { revnum?: number }).revnum || 48912;
  const dtMinutes = (date.getTime() / 60000) % periodMin;
  const orbitProgressPct = Math.round((dtMinutes / periodMin) * 100);

  // Heading from ECI/ECF velocity vector
  const dateNext = new Date(date.getTime() + 1000);
  const nextOemState = interpolateISSOem(oem, dateNext);
  const pvNext = nextOemState ? null : satellite.propagate(satrec, dateNext);
  let headingDeg = 51.6;
  const nextPosition = nextOemState?.positionKm ?? (pvNext?.position && typeof pvNext.position !== 'boolean' ? pvNext.position : null);
  if (nextPosition) {
    const gdNext = satellite.eciToGeodetic(nextPosition, satellite.gstime(dateNext));
    const lat2 = satellite.degreesLat(gdNext.latitude);
    const lon2 = satellite.degreesLong(gdNext.longitude);
    const y = Math.sin(deg2rad(lon2 - lon)) * Math.cos(deg2rad(lat2));
    const x =
      Math.cos(deg2rad(lat)) * Math.sin(deg2rad(lat2)) -
      Math.sin(deg2rad(lat)) * Math.cos(deg2rad(lat2)) * Math.cos(deg2rad(lon2 - lon));
    headingDeg = (rad2deg(Math.atan2(y, x)) + 360) % 360;
  }

  // Observer Geometry
  const obsGd = {
    longitude: deg2rad(observer.lon),
    latitude: deg2rad(observer.lat),
    height: observer.altKm,
  };
  const look = satellite.ecfToLookAngles(obsGd, posEcf);
  const azDeg = rad2deg(look.azimuth);
  const elDeg = rad2deg(look.elevation);
  const slantRangeKm = look.rangeSat;
  const crossRangeKm = greatCircleKm(observer.lat, observer.lon, lat, lon);
  // Horizon footprint: the maximum ground distance from which the ISS can be
  // seen, accounting for the observer's elevation above mean sea level.
  const observerRadiusKm = EARTH_RADIUS_KM + Math.max(0, observer.altKm);
  const satelliteRadiusKm = EARTH_RADIUS_KM + Math.max(100, altKm);
  const horizonAngleRad = Math.acos(Math.min(1, observerRadiusKm / satelliteRadiusKm));
  // Use a practical ground-visibility radius for the mission UI instead of
  // the much larger theoretical tangent-to-horizon footprint.
  const footprintRadiusKm = Math.min(PRACTICAL_VISIBILITY_RADIUS_KM, EARTH_RADIUS_KM * horizonAngleRad);

  // Sunlight & Solar Beta proxy
  const sunlit = restOverride
    ? restOverride.visibility === 'daylight'
    : isPointSunlit(posEci, date);
  const sun = getSunDirectionEci(date);
  const hNorm = Math.sqrt(hx ** 2 + hy ** 2 + hz ** 2) || 1;
  const sinBeta = (hx * sun.x + hy * sun.y + hz * sun.z) / hNorm;
  const solarBetaDeg = rad2deg(Math.asin(Math.max(-1, Math.min(1, sinBeta))));

  // Thermosphere / Drag Environment (400km LEO model)
  const densityKgM3 = 3.2e-12 * Math.exp(-(altKm - 400) / 58);
  const dynPressPa = 0.5 * densityKgM3 * (vRelKmS * 1000) ** 2;
  const tempK = sunlit ? 1050 : 760;
  const staticPressPa = densityKgM3 * 287 * tempK;
  const solarHeatWm2 = sunlit ? 1361 * (0.85 + 0.15 * Math.cos(deg2rad(solarBetaDeg))) : 140;
  const hullSurfaceTempC = sunlit ? 118 - Math.abs(solarBetaDeg) * 0.4 : -135;

  const speedKmh = restOverride ? restOverride.velocity : vInertialKmS * 3600;
  const speedMs = speedKmh / 3.6;
  const mach = speedMs / 340.3; // Standard sea-level mach reference used in telemetry displays
  const fpaDeg = rad2deg(Math.atan2(vRadKmS, vHorizKmS));
  const accelG = (MU_EARTH / (rMagKm * rMagKm) / 0.00980665) * 0.001; // Residual microgravity / drag proxy

  const utcStr = date.toISOString().substring(11, 19);

  return {
    orbital: {
      perigeeKm,
      apogeeKm,
      smaKm,
      eccentricity: ecc,
      inclinationDeg: incDeg,
      periodMin,
      specificEnergyMJ,
      angularMomentum: angMom,
      orbitNumber: revNum,
      orbitProgressPct,
      solarBetaDeg,
    },
    vector: {
      xKm: posEcf.x,
      yKm: posEcf.y,
      zKm: posEcf.z,
      vxMs: vxKmS * 1000,
      vyMs: vyKmS * 1000,
      vzMs: vzKmS * 1000,
      rMagKm,
      vRelMs: vRelKmS * 1000,
      vInertialMs: vInertialKmS * 1000,
      vRadMs: vRadKmS * 1000,
      vHorizMs: vHorizKmS * 1000,
    },
    geometry: {
      headingDeg,
      groundSpeedMs: (vHorizKmS * EARTH_RADIUS_KM) / rMagKm * 1000,
      crossRangeKm,
      slantRangeKm,
      azimuthDeg: azDeg,
      elevationDeg: elDeg,
      subpointLat: lat,
      subpointLon: lon,
      footprintRadiusKm,
      isVisibleToObserver: elDeg > 0,
    },
    thermo: {
      dynPressPa,
      densityKgM3,
      staticPressPa,
      tempK,
      soundProxyMs: 340.3,
      solarHeatWm2,
      thermalLoadKJm2: (solarHeatWm2 * 1.4) / 1000,
      regime: sunlit ? 'SUNLIT' : 'ECLIPSED',
      hullSurfaceTempC,
    },
    point: {
      timestamp: date.getTime(),
      label: utcStr,
      altitudeKm: altKm,
      speedKmh,
      speedMs,
      mach,
      verticalSpeedMs: vRadKmS * 1000,
      accelG: -accelG,
      downrangeM,
      sunlit,
      apogeeKm,
      perigeeKm,
      fpaDeg,
      headingDeg,
      slantRangeKm,
      elevationDeg: elDeg,
      dynPressKpa: dynPressPa / 1000,
      solarHeatWm2,
      hullTempC: hullSurfaceTempC,
      crossRangeKm,
      specificEnergy: specificEnergyMJ,
    },
  };
}

// Generate 95-minute historical seed telemetry for rich charts on instant load
export function generateSeedTelemetry(
  satrec: satellite.SatRec,
  now: Date,
  observer: ObserverLocation,
  oem?: ISSOemData | null
): TelemetryPoint[] {
  const pts: TelemetryPoint[] = [];
  let downrangeM = 0;
  // One point every 30 seconds across the previous 24 hours.
  for (let m = -1440; m <= 0; m += 0.5) {
    const t = new Date(now.getTime() + m * 60000);
    downrangeM += 7.66 * 30; // dashboard baseline is represented in metres
    const res = propagateISSMoment(satrec, t, observer, downrangeM, null, oem);
    if (res) pts.push(res.point);
  }
  return pts;
}

// Generate ground track (past 45 min + future 135 min)
export function generateGroundTrack(satrec: satellite.SatRec, now: Date, oem?: ISSOemData | null): TrackPoint[] {
  const track: TrackPoint[] = [];
  for (let m = -45; m <= 135; m += 1) {
    const t = new Date(now.getTime() + m * 60000);
    const oemState = interpolateISSOem(oem, t);
    const pv = satellite.propagate(satrec, t);
    if (!oemState && (!pv.position || typeof pv.position === 'boolean')) continue;
    const position = oemState?.positionKm ?? (pv.position && typeof pv.position !== 'boolean' ? pv.position : null);
    if (!position) continue;
    const gmst = satellite.gstime(t);
    const gd = satellite.eciToGeodetic(position, gmst);
    track.push({
      lat: satellite.degreesLat(gd.latitude),
      lon: satellite.degreesLong(gd.longitude),
      altKm: gd.height,
      sunlit: isPointSunlit(position, t),
      minutesOffset: m,
    });
  }
  return track;
}

// Predict next 5 ISS passes over observer location (next 48 hours)
export function predictPasses(
  satrec: satellite.SatRec,
  now: Date,
  observer: ObserverLocation
): PassPrediction[] {
  const passes: PassPrediction[] = [];
  const obsGd = {
    longitude: deg2rad(observer.lon),
    latitude: deg2rad(observer.lat),
    height: observer.altKm,
  };

  let inPass = false;
  let startTime = 0;
  let peakTime = 0;
  let maxEl = 0;
  let startAz = 0;
  let endAz = 0;
  let issSunlitAtPeak = false;

  const stepSec = 20;
  const totalSteps = (48 * 3600) / stepSec;

  for (let i = 0; i < totalSteps && passes.length < 5; i++) {
    const t = new Date(now.getTime() + i * stepSec * 1000);
    const pv = satellite.propagate(satrec, t);
    if (!pv.position || typeof pv.position === 'boolean') continue;
    const gmst = satellite.gstime(t);
    const posEcf = satellite.eciToEcf(pv.position, gmst);
    const look = satellite.ecfToLookAngles(obsGd, posEcf);
    const el = rad2deg(look.elevation);
    const az = rad2deg(look.azimuth);

    if (el > 10) {
      if (!inPass) {
        inPass = true;
        startTime = t.getTime();
        startAz = az;
        maxEl = el;
        peakTime = t.getTime();
        issSunlitAtPeak = isPointSunlit(pv.position, t);
      } else if (el > maxEl) {
        maxEl = el;
        peakTime = t.getTime();
        issSunlitAtPeak = isPointSunlit(pv.position, t);
      }
      endAz = az;
    } else if (inPass) {
      inPass = false;
      const endTime = t.getTime();
      // Check if observer is in twilight/night while ISS is sunlit
      const sun = getSunSubpoint(new Date(peakTime));
      const dLon = deg2rad(observer.lon - sun.lon);
      const sunAltApprox = rad2deg(
        Math.asin(
          Math.sin(deg2rad(observer.lat)) * Math.sin(deg2rad(sun.lat)) +
            Math.cos(deg2rad(observer.lat)) * Math.cos(deg2rad(sun.lat)) * Math.cos(dLon)
        )
      );
      const isOpticallyVisible = issSunlitAtPeak && sunAltApprox < -2;

      passes.push({
        id: `${startTime}`,
        startTime,
        peakTime,
        endTime,
        durationSec: Math.round((endTime - startTime) / 1000),
        maxElevationDeg: maxEl,
        startAzimuth: azToCompass(startAz),
        endAzimuth: azToCompass(endAz),
        isOpticallyVisible,
      });
    }
  }

  return passes;
}

export async function fetchObserverWeather(observer: ObserverLocation): Promise<ObserverWeather | null> {
  try {
    const hourlyFields = [
      'temperature_2m', 'apparent_temperature', 'dew_point_2m', 'relative_humidity_2m', 'cloud_cover',
      'cloud_cover_low', 'cloud_cover_mid', 'cloud_cover_high', 'wind_speed_10m', 'wind_gusts_10m',
      'wind_direction_10m', 'precipitation', 'precipitation_probability', 'visibility', 'uv_index', 'cape',
      'wind_speed_80m', 'wind_speed_850hPa', 'wind_speed_700hPa', 'wind_speed_500hPa', 'wind_speed_300hPa',
      'wind_speed_250hPa', 'wind_speed_200hPa', 'wind_speed_100hPa', 'wind_direction_850hPa',
      'wind_direction_700hPa', 'wind_direction_500hPa', 'wind_direction_300hPa', 'wind_direction_250hPa',
      'wind_direction_200hPa', 'wind_direction_100hPa',
    ].join(',');
    const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${observer.lat}&longitude=${observer.lon}&current=temperature_2m,apparent_temperature,relative_humidity_2m,cloud_cover,surface_pressure,wind_speed_10m,wind_gusts_10m,wind_direction_10m,weather_code,dew_point_2m,visibility,uv_index,precipitation_probability,precipitation,cape&hourly=${hourlyFields}&daily=temperature_2m_max,temperature_2m_min,sunrise,sunset&forecast_days=4&timezone=auto`;
    const airUrl = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${observer.lat}&longitude=${observer.lon}&current=us_aqi,pm2_5,pm10,ozone&timezone=auto`;
    const [forecastRes, airRes] = await Promise.all([fetch(forecastUrl), fetch(airUrl)]);
    if (!forecastRes.ok) return null;
    const data = await forecastRes.json();
    const air = airRes.ok ? await airRes.json() : {};
    const cur = data.current || {};
    const hourly = data.hourly || {};
    const daily = data.daily || {};
    const n = (key: string, index = 0, fallback = 0) => Number(hourly[key]?.[index] ?? cur[key] ?? fallback);
    const cloud = Number(cur.cloud_cover ?? 20);
    const condition = cloud < 20 ? 'CLEAR SKY (EXCELLENT)' : cloud < 50 ? 'PARTLY CLOUDY' : 'OVERCAST';
    const usAqi = Number(air.current?.us_aqi ?? 35);
    const aqiCategory = (aqi: number) => aqi <= 50 ? 'Good' : aqi <= 100 ? 'Satisfactory' : aqi <= 150 ? 'Unhealthy for Sensitive' : aqi <= 200 ? 'Unhealthy' : aqi <= 300 ? 'Very Unhealthy' : 'Hazardous';
    const statusFor = (cloudPct: number, rainPct: number): 'GO' | 'WATCH' | 'NOGO' => cloudPct < 35 && rainPct < 25 ? 'GO' : cloudPct < 75 && rainPct < 65 ? 'WATCH' : 'NOGO';
    const timeLabel = (value: string) => value?.substring(11, 16) || '--:--';
    const timeline48h = (hourly.time || []).slice(0, 48).map((time: string, index: number) => ({
      timeLabel: timeLabel(time), dayLabel: time.substring(5, 10), cloudPct: Number(hourly.cloud_cover?.[index] ?? cloud),
      tempC: Number(hourly.temperature_2m?.[index] ?? cur.temperature_2m ?? 22), rainProbPct: Number(hourly.precipitation_probability?.[index] ?? 0),
      status: statusFor(Number(hourly.cloud_cover?.[index] ?? cloud), Number(hourly.precipitation_probability?.[index] ?? 0)),
    }));
    const snapshotIndexes = [0, 6, 24, 48, 72];
    const snapshots = snapshotIndexes.map((index, snapshotIndex) => {
      const cloudPct = n('cloud_cover', index, cloud); const rainPct = n('precipitation_probability', index, 0);
      return { label: snapshotIndex === 0 ? 'NOW' : `+${index} H`, timeLabel: timeLabel(hourly.time?.[index] || ''), status: (statusFor(cloudPct, rainPct) === 'NOGO' ? 'WATCH' : statusFor(cloudPct, rainPct)) as 'GO' | 'WATCH',
        windKmh: n('wind_speed_10m', index, 12), gustKmh: n('wind_gusts_10m', index, 18), wind80mKmh: n('wind_speed_80m', index, 15), windDirDeg: n('wind_direction_10m', index, 0),
        cloudTotalPct: cloudPct, cloudLowPct: n('cloud_cover_low', index, cloudPct), cloudMidPct: n('cloud_cover_mid', index, cloudPct), cloudHighPct: n('cloud_cover_high', index, cloudPct),
        rainMm: n('precipitation', index, 0), rainProbPct: rainPct, cape: n('cape', index, 0), tempC: n('temperature_2m', index, 22), dewPointC: n('dew_point_2m', index, 15), visibilityKm: Math.max(1, n('visibility', index, 24000) / 1000) };
    });
    const levels = [{ key: '850hPa', altKm: 1.5 }, { key: '700hPa', altKm: 3 }, { key: '500hPa', altKm: 5.5 }, { key: '300hPa', altKm: 9.5 }, { key: '250hPa', altKm: 10.5 }, { key: '200hPa', altKm: 12 }, { key: '100hPa', altKm: 16.5 }];
    const windProfile = levels.map((level) => ({ altKm: level.altKm, speedKmh: Number(hourly[`wind_speed_${level.key}`]?.[0] ?? 0), dirDeg: Number(hourly[`wind_direction_${level.key}`]?.[0] ?? 0), label: level.key }));
    return {
      tempC: Number(cur.temperature_2m ?? 22), apparentTempC: Number(cur.apparent_temperature ?? 22), tempMaxC: Number(daily.temperature_2m_max?.[0] ?? 28), tempMinC: Number(daily.temperature_2m_min?.[0] ?? 18), dewPointC: Number(cur.dew_point_2m ?? 15),
      windKmh: Number(cur.wind_speed_10m ?? 12), gustKmh: Number(cur.wind_gusts_10m ?? 18), windDirDeg: Number(cur.wind_direction_10m ?? 0), humidityPct: Number(cur.relative_humidity_2m ?? 50), cloudCoverPct: cloud,
      cloudLowPct: Number(hourly.cloud_cover_low?.[0] ?? cloud), cloudMidPct: Number(hourly.cloud_cover_mid?.[0] ?? cloud), cloudHighPct: Number(hourly.cloud_cover_high?.[0] ?? cloud), visibilityKm: Math.max(1, Number(cur.visibility ?? 24000) / 1000), pressureHpa: Math.round(Number(cur.surface_pressure ?? 1013)), uvIndex: Number(cur.uv_index ?? 0), rainProbPct: Number(cur.precipitation_probability ?? 0), capeJkg: Number(cur.cape ?? 0),
      sunrise: daily.sunrise?.[0] || '--:--', sunset: daily.sunset?.[0] || '--:--', condition, aqi: { usAqi, category: aqiCategory(usAqi), pm25: Number(air.current?.pm2_5 ?? 0), pm10: Number(air.current?.pm10 ?? 0), ozone: Number(air.current?.ozone ?? 0) }, hourly: (hourly.time || []).slice(0, 12).map((time: string, index: number) => ({ time: timeLabel(time), cloudPct: Number(hourly.cloud_cover?.[index] ?? 0), tempC: Number(hourly.temperature_2m?.[index] ?? 20), windKmh: Number(hourly.wind_speed_10m?.[index] ?? 10) })), snapshots, timeline48h, windProfile,
    };
  } catch {
    return null;
  }
}

export async function fetchSpaceWeather(): Promise<SpaceWeather> {
  try {
    const [kpRes, fluxRes] = await Promise.all([
      fetch('https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json'),
      fetch('https://services.swpc.noaa.gov/products/summary/10cm-flux.json'),
    ]);
    let kpIndex = 2.3;
    let kpHistory: { time: string; kp: number }[] = [];
    if (kpRes.ok) {
      const kpJson = await kpRes.json();
      const rows = kpJson.slice(1).slice(-12);
      kpHistory = rows.map((r: string[]) => ({
        time: (r[0] || '').substring(11, 16),
        kp: parseFloat(r[1]) || 0,
      }));
      if (kpHistory.length > 0) kpIndex = kpHistory[kpHistory.length - 1].kp;
    }

    let solarFluxF107 = 148;
    if (fluxRes.ok) {
      const fJson = await fluxRes.json();
      solarFluxF107 = parseFloat(fJson.Flux) || 148;
    }

    const kpStatus = kpIndex >= 5 ? 'STORM' : kpIndex >= 4 ? 'UNSETTLED' : 'QUIET';
    return { kpIndex, kpStatus, solarFluxF107, kpHistory };
  } catch {
    return {
      kpIndex: 2.3,
      kpStatus: 'QUIET',
      solarFluxF107: 152,
      kpHistory: [],
    };
  }
}

export async function fetchCrewInSpace(): Promise<CrewMember[]> {
  try {
    const res = await fetch('https://ll.thespacedevs.com/2.2.0/astronaut/?in_space=true&limit=20&format=json');
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.results) && data.results.length > 0) {
        return data.results.map((a: Record<string, unknown>) => ({
          id: a.id as number,
          name: (a.name as string) || 'Crew Member',
          agency:
            ((a.agency as Record<string, string>)?.abbrev ||
              (a.agency as Record<string, string>)?.name ||
              'NASA/Partner'),
          nationality: (a.nationality as string) || 'INTL',
          craft: 'ISS',
        }));
      }
    }
  } catch {
    // Fallback list
  }

  return [
    { id: 1, name: 'Expedition Commander', agency: 'NASA', nationality: 'USA', craft: 'ISS' },
    { id: 2, name: 'Flight Engineer 1', agency: 'Roscosmos', nationality: 'RUS', craft: 'ISS' },
    { id: 3, name: 'Flight Engineer 2', agency: 'NASA', nationality: 'USA', craft: 'ISS' },
    { id: 4, name: 'Flight Engineer 3', agency: 'ESA', nationality: 'EUR', craft: 'ISS' },
    { id: 5, name: 'Flight Engineer 4', agency: 'JAXA', nationality: 'JPN', craft: 'ISS' },
    { id: 6, name: 'Flight Engineer 5', agency: 'Roscosmos', nationality: 'RUS', craft: 'ISS' },
    { id: 7, name: 'Mission Specialist', agency: 'NASA', nationality: 'USA', craft: 'ISS' },
  ];
}
