export type TopTab = 'DATA' | 'TRAJECTORY' | 'WEATHER' | 'STREAMS';

export type DataSubTab =
  | 'TRAJECTORY'
  | 'ORBITAL'
  | 'THERMAL'
  | 'PROFILES'
  | 'GROUND TRACK'
  | 'CREW'
  | 'SYSTEMS'
  | 'CUSTOM';

export interface ObserverLocation {
  name: string;
  lat: number;
  lon: number;
  altKm: number;
  timeZone?: string;
}

export interface OrbitalState {
  perigeeKm: number;
  apogeeKm: number;
  smaKm: number;
  eccentricity: number;
  inclinationDeg: number;
  periodMin: number;
  specificEnergyMJ: number;
  angularMomentum: number;
  orbitNumber: number;
  orbitProgressPct: number;
  solarBetaDeg: number;
}

export interface StateVectorECEF {
  xKm: number;
  yKm: number;
  zKm: number;
  vxMs: number;
  vyMs: number;
  vzMs: number;
  rMagKm: number;
  vRelMs: number;
  vInertialMs: number;
  vRadMs: number;
  vHorizMs: number;
}

export interface ObserverGeometry {
  headingDeg: number;
  groundSpeedMs: number;
  crossRangeKm: number;
  slantRangeKm: number;
  azimuthDeg: number;
  elevationDeg: number;
  subpointLat: number;
  subpointLon: number;
  footprintRadiusKm: number;
  isVisibleToObserver: boolean;
}

export interface ThermosphereData {
  dynPressPa: number;
  densityKgM3: number;
  staticPressPa: number;
  tempK: number;
  soundProxyMs: number;
  solarHeatWm2: number;
  thermalLoadKJm2: number;
  regime: 'SUNLIT' | 'ECLIPSED';
  hullSurfaceTempC: number;
}

export interface TelemetryPoint {
  timestamp: number;
  label: string;
  altitudeKm: number;
  speedKmh: number;
  speedMs: number;
  mach: number;
  verticalSpeedMs: number;
  accelG: number;
  downrangeM: number;
  sunlit: boolean;
  apogeeKm: number;
  perigeeKm: number;
  fpaDeg: number;
  headingDeg: number;
  slantRangeKm: number;
  elevationDeg: number;
  dynPressKpa: number;
  solarHeatWm2: number;
  hullTempC: number;
  crossRangeKm: number;
  specificEnergy: number;
}

export interface TrackPoint {
  lat: number;
  lon: number;
  altKm: number;
  sunlit: boolean;
  minutesOffset: number;
}

/** A state vector from NASA's ISS CCSDS OEM ephemeris (J2000/EME2000 frame). */
export interface ISSOemState {
  timestamp: number;
  positionKm: { x: number; y: number; z: number };
  velocityKmS: { x: number; y: number; z: number };
}

export interface ISSOemData {
  source: string;
  states: ISSOemState[];
  startTime: number;
  stopTime: number;
}

export interface PassPrediction {
  id: string;
  startTime: number;
  peakTime: number;
  endTime: number;
  durationSec: number;
  maxElevationDeg: number;
  startAzimuth: string;
  endAzimuth: string;
  isOpticallyVisible: boolean;
}

export interface CrewMember {
  id: string | number;
  name: string;
  agency: string;
  nationality: string;
  craft: string;
  role?: string;
}

export interface WeatherSnapshot {
  label: string;
  timeLabel: string;
  status: 'GO' | 'WATCH';
  windKmh: number;
  gustKmh: number;
  wind80mKmh: number;
  windDirDeg: number;
  cloudTotalPct: number;
  cloudLowPct: number;
  cloudMidPct: number;
  cloudHighPct: number;
  rainMm: number;
  rainProbPct: number;
  cape: number;
  tempC: number;
  dewPointC: number;
  visibilityKm: number;
}

export interface ObserverWeather {
  tempC: number;
  apparentTempC: number;
  tempMaxC: number;
  tempMinC: number;
  dewPointC: number;
  windKmh: number;
  gustKmh: number;
  windDirDeg: number;
  humidityPct: number;
  cloudCoverPct: number;
  cloudLowPct: number;
  cloudMidPct: number;
  cloudHighPct: number;
  visibilityKm: number;
  pressureHpa: number;
  uvIndex: number;
  rainProbPct: number;
  capeJkg: number;
  sunrise: string;
  sunset: string;
  condition: string;
  aqi: { usAqi: number; category: string; pm25: number; pm10: number; ozone: number };
  hourly: {
    time: string;
    cloudPct: number;
    tempC: number;
    windKmh: number;
  }[];
  snapshots: WeatherSnapshot[];
  timeline48h: { timeLabel: string; dayLabel: string; cloudPct: number; tempC: number; rainProbPct: number; status: 'GO' | 'WATCH' | 'NOGO' }[];
  windProfile: { altKm: number; speedKmh: number; dirDeg: number; label: string }[];
}

export interface SpaceWeather {
  kpIndex: number;
  kpStatus: 'QUIET' | 'UNSETTLED' | 'STORM';
  solarFluxF107: number;
  kpHistory: { time: string; kp: number }[];
}

export type WidgetType =
  | 'globe'
  | 'stream'
  | 'chart_altitude'
  | 'chart_speed'
  | 'chart_vertical_accel'
  | 'chart_downrange'
  | 'chart_dyn_pressure'
  | 'chart_apogee_perigee'
  | 'chart_heating'
  | 'chart_fpa_heading'
  | 'chart_observer_range';

export interface CustomWidget {
  id: string;
  type: WidgetType;
  title: string;
  subtitle?: string;
  streamUrl?: string;
  colSpan?: 1 | 2;
  gridX?: number;
  gridY?: number;
  gridW?: number;
  gridH?: number;
}
