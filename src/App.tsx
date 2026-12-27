import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as satellite from 'satellite.js';
import {
  Clock,
  Cloud,
  Check,
  Info,
  LocateFixed,
  Radio,
  Satellite,
  Users,
  Wind,
} from 'lucide-react';
import {
  CrewMember,
  DataSubTab,
  ObserverGeometry,
  ObserverLocation,
  ObserverWeather,
  OrbitalState,
  PassPrediction,
  SpaceWeather,
  StateVectorECEF,
  TelemetryPoint,
  ThermosphereData,
  TopTab,
  TrackPoint,
} from './types/iss';
import {
  azToCompass,
  fetchCrewInSpace,
  fetchISSOem,
  fetchISSTle,
  fetchLiveIssRest,
  fetchObserverWeather,
  fetchSpaceWeather,
  generateGroundTrack,
  generateSeedTelemetry,
  predictPasses,
  PRESET_LOCATIONS,
  propagateISSMoment,
  predictSunlightTransitions,
} from './services/issService';
import { TelemetryChart } from './components/TelemetryCharts';
import { GlobeAndMap } from './components/GlobeAndMap';
import { CustomGridWorkspace } from './components/CustomGridWorkspace';
import { StreamsView } from './components/WeatherAndStreams';
import { WeatherView } from './components/WeatherDashboard';
import { TrajectoryView } from './components/TrajectoryView';
import { GroundTrackView } from './components/GroundTrackView';

const DOCKED_VEHICLES = [
  { name: 'SpaceX Crew Dragon', port: 'Harmony Forward (IDA-2)', status: 'DOCKED' },
  { name: 'Soyuz MS', port: 'Prichal Nadir', status: 'DOCKED' },
  { name: 'Progress MS', port: 'Zvezda Aft', status: 'DOCKED' },
  { name: 'Cygnus NG', port: 'Unity Nadir', status: 'BERTHED' },
];

const APP_PREFERENCES_KEY = 'issdash_preferences';
type AppPreferences = {
  topTab?: TopTab;
  subTab?: DataSubTab;
  observer?: ObserverLocation;
};

function readAppPreferences(): AppPreferences {
  if (typeof window === 'undefined') return {};
  try {
    const parsed = JSON.parse(window.localStorage.getItem(APP_PREFERENCES_KEY) || '{}') as AppPreferences;
    const observer = parsed.observer;
    if (observer && typeof observer.name === 'string' && Number.isFinite(observer.lat) && Number.isFinite(observer.lon)) {
      return { ...parsed, observer };
    }
    return { topTab: parsed.topTab, subTab: parsed.subTab };
  } catch {
    return {};
  }
}

const INITIAL_APP_PREFERENCES = readAppPreferences();

export default function App() {
  const [topTab, setTopTab] = useState<TopTab>(INITIAL_APP_PREFERENCES.topTab || 'DATA');
  const [subTab, setSubTab] = useState<DataSubTab>(INITIAL_APP_PREFERENCES.subTab || 'TRAJECTORY');
  const [observer, setObserver] = useState<ObserverLocation>(INITIAL_APP_PREFERENCES.observer || PRESET_LOCATIONS[0]);
  const [tleSource, setTleSource] = useState('INITIALIZING');
  const satrecRef = useRef<satellite.SatRec | null>(null);
  const oemRef = useRef<Awaited<ReturnType<typeof fetchISSOem>>>(null);

  const [now, setNow] = useState(() => new Date());
  const [orbital, setOrbital] = useState<OrbitalState | null>(null);
  const [vector, setVector] = useState<StateVectorECEF | null>(null);
  const [geometry, setGeometry] = useState<ObserverGeometry | null>(null);
  const [thermo, setThermo] = useState<ThermosphereData | null>(null);
  const [telemetry, setTelemetry] = useState<TelemetryPoint[]>([]);
  const [track, setTrack] = useState<TrackPoint[]>([]);
  const [passes, setPasses] = useState<PassPrediction[]>([]);
  const [sunlightForecast, setSunlightForecast] = useState<{ type: 'SUNRISE' | 'SUNSET'; timestamp: number }[]>([]);
  const [crew, setCrew] = useState<CrewMember[]>([]);
  const [weather, setWeather] = useState<ObserverWeather | null>(null);
  const [spaceWeather, setSpaceWeather] = useState<SpaceWeather>({
    kpIndex: 2.3,
    kpStatus: 'QUIET',
    solarFluxF107: 150,
    kpHistory: [],
  });

  const downrangeRef = useRef(413640);
  const restOverrideRef = useRef<Awaited<ReturnType<typeof fetchLiveIssRest>>>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(APP_PREFERENCES_KEY, JSON.stringify({ topTab, subTab, observer } satisfies AppPreferences));
    } catch {
      // Private browsing/storage restrictions should never stop telemetry.
    }
  }, [topTab, subTab, observer]);

  // 1. Initialize TLE, Crew, Space Weather
  useEffect(() => {
    (async () => {
      const [tle, oem] = await Promise.all([fetchISSTle(), fetchISSOem()]);
      oemRef.current = oem;
      setTleSource(oem ? 'NASA OEM + CelesTrak SGP4' : tle.source);
      const satrec = satellite.twoline2satrec(tle.line1, tle.line2);
      satrecRef.current = satrec;

      const currentNow = new Date();
      setTelemetry(generateSeedTelemetry(satrec, currentNow, observer, oem));
      setTrack(generateGroundTrack(satrec, currentNow, oem));
      setPasses(predictPasses(satrec, currentNow, observer));
      setSunlightForecast(predictSunlightTransitions(satrec, currentNow, 32, oem));

      const [c, sw] = await Promise.all([fetchCrewInSpace(), fetchSpaceWeather()]);
      setCrew(c);
      setSpaceWeather(sw);
    })();
  }, []);

  // 2. Refresh Passes & Weather when Observer changes
  useEffect(() => {
    fetchObserverWeather(observer).then((w) => w && setWeather(w));
    if (satrecRef.current) {
      setPasses(predictPasses(satrecRef.current, new Date(), observer));
    }
  }, [observer]);

  // 3. Poll wheretheiss.at every 3 seconds for real-world position calibration
  useEffect(() => {
    const syncRest = async () => {
      const data = await fetchLiveIssRest();
      if (data) restOverrideRef.current = data;
    };
    syncRest();
    const id = setInterval(syncRest, 3000);
    return () => clearInterval(id);
  }, []);

  // 4. Live SGP4 telemetry: update the current point every second, but commit
  // a new permanent history sample only every 30 seconds (24 hours total).
  useEffect(() => {
    const id = setInterval(() => {
      const satrec = satrecRef.current;
      if (!satrec) return;

      const current = new Date();
      setNow(current);
      // Keep the dashboard's established downrange baseline in metres.
      downrangeRef.current += 7.66;

      const state = propagateISSMoment(
        satrec,
        current,
        observer,
        downrangeRef.current,
        null,
        oemRef.current
      );

      if (state) {
        setOrbital(state.orbital);
        setVector(state.vector);
        setGeometry(state.geometry);
        setThermo(state.thermo);
        setTelemetry((prev) => {
          const last = prev[prev.length - 1];
          const shouldCommit = !last || state.point.timestamp - last.timestamp >= 30_000;
          if (!shouldCommit && prev.length) return [...prev.slice(0, -1), state.point];
          return [...prev.slice(-2878), state.point];
        });
      }

      if (current.getUTCSeconds() === 0) {
        setTrack(generateGroundTrack(satrec, current, oemRef.current));
        setSunlightForecast(predictSunlightTransitions(satrec, current, 32, oemRef.current));
      }
    }, 1000);

    return () => clearInterval(id);
  }, [observer]);

  const handleUseGps = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      setObserver({
        name: `GPS (${pos.coords.latitude.toFixed(2)}, ${pos.coords.longitude.toFixed(2)})`,
        lat: pos.coords.latitude,
        lon: pos.coords.longitude,
        altKm: (pos.coords.altitude || 50) / 1000,
      });
    });
  };

  // Next Pass Countdown
  const nextPassCountdown = useMemo(() => {
    if (geometry?.isVisibleToObserver) return 'OVERHEAD NOW';
    const next = passes[0];
    if (!next) return '--:--:--';
    const diff = Math.max(0, Math.floor((next.startTime - now.getTime()) / 1000));
    const h = String(Math.floor(diff / 3600)).padStart(2, '0');
    const m = String(Math.floor((diff % 3600) / 60)).padStart(2, '0');
    const s = String(diff % 60).padStart(2, '0');
    return `${h}:${m}:${s}`;
  }, [passes, now, geometry]);

  const latest = telemetry[telemetry.length - 1];
  const selectedTimeZone = observer.timeZone || 'UTC';
  const formatObserverTime = (timestamp: number) =>
    new Intl.DateTimeFormat('en-GB', {
      timeZone: selectedTimeZone,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(new Date(timestamp));
  const sunlightEvents = useMemo(() => {
    const events: { id: string; label: string; timestamp: number; detail: string; completed: boolean }[] = [];
    for (let index = 1; index < telemetry.length; index += 1) {
      const previous = telemetry[index - 1];
      const current = telemetry[index];
      if (!previous.sunlit && current.sunlit) {
        events.push({
          id: `sunrise-${current.timestamp}`,
          label: 'SUNRISE',
          timestamp: current.timestamp,
          detail: 'ECLIPSE → SUNLIT',
          completed: true,
        });
      } else if (previous.sunlit && !current.sunlit) {
        events.push({
          id: `sunset-${current.timestamp}`,
          label: 'SUNSET',
          timestamp: current.timestamp,
          detail: 'SUNLIT → ECLIPSE',
          completed: true,
        });
      }
    }
    const numberedCompleted = events.map((event, index) => ({
      ...event,
      label: `${event.label} ${Math.floor(index / 2) + 1}`,
    }));
    const lastCompleted = numberedCompleted.slice(-32);
    let sequenceIndex = events.length;
    const upcoming = sunlightForecast.map((event, index) => {
      const number = Math.floor(sequenceIndex / 2) + 1;
      sequenceIndex += 1;
      return {
        id: `forecast-${event.type}-${event.timestamp}-${index}`,
        label: `${event.type} ${number}`,
        timestamp: event.timestamp,
        detail: event.type === 'SUNRISE' ? 'ECLIPSE → SUNLIT' : 'SUNLIT → ECLIPSE',
        completed: false,
      };
    });
    return [...lastCompleted, ...upcoming];
  }, [telemetry, sunlightForecast]);

  return (
    <div className="h-screen w-screen overflow-hidden bg-black text-zinc-200 flex flex-col">
      {/* ================= TOP HEADER BAR ================= */}
      <header className="h-11 shrink-0 border-b border-[#1A1C22] bg-black px-3 flex items-center justify-between gap-3 overflow-hidden">
  <div className="hidden lg:flex shrink-0 items-center gap-2 text-white text-[13px] font-semibold tracking-[0.16em] whitespace-nowrap">
    <Satellite className="w-3.5 h-3.5 text-cyan-400" />
    <span>ISSDASH</span><span className="text-zinc-600">*</span><span>ISS ORBIT 25544</span>
  </div>
  <div className="flex flex-1 justify-start items-center gap-2 min-w-0 overflow-hidden font-mono text-[10px] tabular-nums">
    <div className="flex-[1.45] min-w-0 -skew-x-[14deg] border border-[#23262F] bg-[#050608] px-2.5 py-1">
      <div className="skew-x-[14deg] flex items-center justify-center gap-2.5 text-zinc-400 whitespace-nowrap">
        <span className="inline-block w-1.5 h-1.5 rounded-full bg-amber-400"></span><span>STALE</span><span className="text-zinc-700">|</span>
        <span>{new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' }).format(now).toUpperCase()} {now.toISOString().substring(11, 16)}Z</span><span className="text-zinc-700">|</span><span>2D</span><span className="text-zinc-700">|</span>
        <span>{Math.round(latest?.speedKmh ?? 107585).toLocaleString()}</span><span className="text-zinc-700">|</span><span>{Math.round(latest?.downrangeM ?? 417000).toLocaleString()} m</span><span className="text-zinc-700">|</span><span>{now.toISOString().substring(11, 19)}Z</span>
      </div>
    </div>
    <div className="flex-1 min-w-0 -skew-x-[14deg] border border-[#23262F] bg-[#050608] px-2.5 py-1">
      <div className="skew-x-[14deg] flex items-center justify-center gap-2.5 text-zinc-400 whitespace-nowrap">
        <span>TEMP {weather?.tempC ?? 13}&deg;C</span><span className="text-zinc-700">|</span><span>{weather?.windKmh ?? 29} KM/H</span><span className="text-zinc-700">|</span><span>{weather?.humidityPct ?? 61}%</span><span className="text-zinc-700">|</span><span>{nextPassCountdown}</span>
      </div>
    </div>
  </div>
  <div className="hidden xl:flex shrink-0 items-center gap-1">
    <div className="flex items-center gap-1 border border-[#1A1C22] bg-[#050608] h-7 px-1">
      <select value={observer.name} onChange={(e) => { const found = PRESET_LOCATIONS.find((l) => l.name === e.target.value); if (found) setObserver(found); }} className="bg-transparent text-[10px] font-mono text-zinc-300 outline-none cursor-pointer max-w-[120px]">
        {!PRESET_LOCATIONS.some((l) => l.name === observer.name) && <option value={observer.name} className="bg-black">{observer.name}</option>}
        {PRESET_LOCATIONS.map((loc) => <option key={loc.name} value={loc.name} className="bg-black">OBS: {loc.name}</option>)}
      </select>
      <button onClick={handleUseGps} title="Use My GPS" className="text-cyan-400 hover:text-cyan-300 p-0.5"><LocateFixed className="w-3 h-3" /></button>
    </div>
    <nav className="flex border border-[#1A1C22] overflow-hidden text-[11px] font-display -ml-[1px]">
      {(['DATA', 'TRAJECTORY', 'WEATHER', 'STREAMS'] as TopTab[]).map((tab) => <button key={tab} onClick={() => setTopTab(tab)} className={`h-7 px-3 transition-colors border-r border-[#1A1C22] last:border-r-0 ${topTab === tab ? 'bg-white text-black font-bold' : 'bg-[#050608] text-zinc-400 hover:text-white'}`}>{tab}</button>)}
    </nav>
    <button title="Mission info" className="h-7 w-7 border border-[#1A1C22] bg-[#050608] text-zinc-400 hover:text-white flex items-center justify-center"><Info className="w-3.5 h-3.5" /></button>
  </div>
</header>

      {topTab === 'DATA' && <>
      {/* ================= KPI TELEMETRY RIBBON ================= */}
<div className="shrink-0 bg-black p-1.5 flex gap-1.5 font-mono tabular-nums overflow-hidden">
  <div className="min-w-[265px] border border-[#1A1C22] bg-[#040507] px-2.5 py-1 flex items-center justify-between">
    <div><div className="text-[8.5px] text-zinc-500 uppercase">NEXT PASS · {observer.name.split(',')[0]}</div><div className="text-[26px] leading-none font-semibold text-white tracking-tight">T-{nextPassCountdown}</div><div className="text-[8.5px] text-zinc-600 uppercase">NOMINAL LEO · {thermo?.regime || 'SYNC'}</div></div>
    <div className="text-right text-xl text-zinc-600">{'\u2014'}</div>
  </div>
  <KpiCard label="ALTITUDE" value={`${(latest?.altitudeKm ?? 418.2).toFixed(2)} km`} sub="MEAN 418 KM" color="text-cyan-400" />
  <KpiCard label="SPEED" value={`${Math.round(latest?.speedKmh ?? 27580).toLocaleString()} km/h`} sub={`${((latest?.speedMs ?? 7660) / 1000).toFixed(2)} KM/S`} color="text-orange-400" />
  <KpiCard label="MACH" value={`${(latest?.mach ?? 22.51).toFixed(2)} M`} sub="SEA-LEVEL REF" color="text-purple-400" />
  <KpiCard label="VERTICAL SPD" value={`${(latest?.verticalSpeedMs ?? 0).toFixed(1)} m/s`} sub={`FPA ${(latest?.fpaDeg ?? 0).toFixed(2)}°`} color="text-emerald-400" />
  <KpiCard label="INCLINATION" value={`${(orbital?.inclinationDeg ?? 51.64).toFixed(2)}°`} sub={`ORBIT #${orbital?.orbitNumber ?? 48912}`} color="text-zinc-100" />
  <KpiCard label="SOLAR BETA" value={`${(orbital?.solarBetaDeg ?? 12.4).toFixed(1)}°`} sub={thermo?.regime || 'SUNLIT'} color="text-amber-400" />
  <KpiCard label="APOGEE / PER" value={`${(orbital?.apogeeKm ?? 421).toFixed(0)}/${(orbital?.perigeeKm ?? 415).toFixed(0)}`} sub={`PER ${(orbital?.periodMin ?? 92.9).toFixed(1)}m`} color="text-blue-400" />
  <KpiCard label="CREW / RATE" value={`${crew.length || 7} ONBOARD`} sub="1.0s SGP4" color="text-emerald-400" />
</div>
      </>}

{/* ================= MAIN CONTENT ROUTER ================= */}
      {topTab === 'TRAJECTORY' && (
        <div className="flex-1 min-h-0 overflow-hidden">
          <TrajectoryView
            now={now}
            orbital={orbital}
            geometry={geometry}
            thermo={thermo}
            latest={latest}
            track={track}
            observer={observer}
          />
        </div>
      )}

      {topTab === 'WEATHER' && (
        <div className="flex-1 min-h-0 overflow-y-auto">
          <WeatherView observer={observer} weather={weather} spaceWeather={spaceWeather} passes={passes} />
        </div>
      )}

      {topTab === 'STREAMS' && (
        <div className="flex-1 min-h-0 overflow-y-auto">
          <StreamsView />
        </div>
      )}

      {topTab === 'DATA' && (
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* -------- LEFT SIDEBAR (Matches Stardash Exact Panels) -------- */}
          <aside className="w-full lg:w-[235px] h-full shrink-0 border-r border-[#1A1C22] bg-[#040406] overflow-y-auto p-2 space-y-2 font-mono tabular-nums">
            {/* ORBITAL STATE */}
            <SidebarPanel title="ORBITAL STATE" tag="SGP4">
              <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-center py-0.5 text-[10px] font-bold mb-1.5">
                ORBITING EARTH • {orbital?.orbitProgressPct ?? 45}%
              </div>
              <Row k="PERIGEE" v={`${orbital?.perigeeKm.toFixed(1) ?? '--'} km`} />
              <Row k="APOGEE" v={`${orbital?.apogeeKm.toFixed(1) ?? '--'} km`} />
              <Row k="SMA" v={`${orbital?.smaKm.toFixed(1) ?? '--'} km`} />
              <Row k="ECC" v={`${orbital?.eccentricity.toFixed(5) ?? '--'}`} />
              <Row k="INC" v={`${orbital?.inclinationDeg.toFixed(2) ?? '--'} deg`} />
              <Row k="PERIOD" v={`${orbital?.periodMin.toFixed(2) ?? '--'} min`} />
              <Row k="ENERGY" v={`${orbital?.specificEnergyMJ.toFixed(2) ?? '--'} MJ/kg`} />
              <Row k="ANG MOM" v={`${orbital?.angularMomentum.toFixed(2) ?? '--'} Gm²/s`} />
            </SidebarPanel>

            {/* STATE VECTOR */}
            <SidebarPanel title="STATE VECTOR" tag="ECEF / WGS84">
              <Row k="X" v={`${vector?.xKm.toFixed(2) ?? '--'} km`} />
              <Row k="Y" v={`${vector?.yKm.toFixed(2) ?? '--'} km`} />
              <Row k="Z" v={`${vector?.zKm.toFixed(2) ?? '--'} km`} />
              <Row k="VX" v={`${vector?.vxMs.toFixed(1) ?? '--'} m/s`} />
              <Row k="VY" v={`${vector?.vyMs.toFixed(1) ?? '--'} m/s`} />
              <Row k="VZ" v={`${vector?.vzMs.toFixed(1) ?? '--'} m/s`} />
              <Row k="|R|" v={`${vector?.rMagKm.toFixed(2) ?? '--'} km`} />
              <Row k="|V| REL" v={`${vector?.vRelMs.toFixed(1) ?? '--'} m/s`} />
              <Row k="|V| INRT" v={`${vector?.vInertialMs.toFixed(1) ?? '--'} m/s`} />
              <Row k="V RAD" v={`${vector?.vRadMs.toFixed(1) ?? '--'} m/s`} />
              <Row k="V HORIZ" v={`${vector?.vHorizMs.toFixed(1) ?? '--'} m/s`} />
            </SidebarPanel>

            {/* GEOMETRY */}
            <SidebarPanel title="GEOMETRY" tag="DERIVED">
              <Row k="HEADING" v={`${geometry?.headingDeg.toFixed(1) ?? '--'} deg`} />
              <Row k="GND SPD" v={`${geometry?.groundSpeedMs.toFixed(0) ?? '--'} m/s`} />
              <Row k="XRANGE" v={`${geometry?.crossRangeKm.toFixed(0) ?? '--'} km`} />
              <Row k="SLANT" v={`${geometry?.slantRangeKm.toFixed(0) ?? '--'} km`} />
              <Row k="AZ / EL" v={`${geometry?.azimuthDeg.toFixed(0) ?? '--'}° / ${geometry?.elevationDeg.toFixed(1) ?? '--'}°`} />
              <Row
                k="SUBPOINT"
                v={`${Math.abs(geometry?.subpointLat ?? 0).toFixed(2)}${(geometry?.subpointLat ?? 0) >= 0 ? 'N' : 'S'} ${Math.abs(geometry?.subpointLon ?? 0).toFixed(2)}${(geometry?.subpointLon ?? 0) >= 0 ? 'E' : 'W'}`}
              />
              <Row k="FOOTPRINT" v={`${geometry?.footprintRadiusKm.toFixed(0) ?? '--'} km`} />
            </SidebarPanel>

            {/* TIME */}
            <SidebarPanel title="TIME" tag="LIVE CLOCK">
              <Row k="OBSERVER" v={now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })} />
              <Row k="UTC" v={now.toISOString().substring(11, 19) + ' Z'} />
              <Row k="OBS SITE" v={observer.name.split(',')[0]} />
            </SidebarPanel>

            {/* AIR / THERMOSPHERE DATA (Matches Stardash Rainbow Bar) */}
            <SidebarPanel title="THERMOSPHERE" tag="MODELLED">
              <Row k="DYN PRESS" v={`${thermo?.dynPressPa.toExponential(2) ?? '--'} Pa`} />
              <Row k="DENSITY" v={`${thermo?.densityKgM3.toExponential(2) ?? '--'} kg/m³`} />
              <Row k="THERM T" v={`${thermo?.tempK ?? '--'} K`} />
              <Row k="SOLAR HEAT" v={`${thermo?.solarHeatWm2.toFixed(0) ?? '--'} W/m²`} />
              <Row k="REGIME" v={thermo?.regime ?? '--'} />
              <div className="mt-1.5">
                <div className="flex justify-between text-[9px] text-zinc-400 mb-0.5">
                  <span>HULL SURFACE TEMP</span>
                  <span className="text-white">{thermo?.hullSurfaceTempC.toFixed(0) ?? '--'} °C</span>
                </div>
                <div className="h-1.5 w-full rounded-sm bg-gradient-to-r from-blue-600 via-purple-500 via-orange-500 to-amber-300 relative">
                  <div
                    className="w-1 h-2.5 bg-white -top-0.5 absolute"
                    style={{
                      left: `${Math.max(0, Math.min(98, (((thermo?.hullSurfaceTempC ?? 0) + 150) / 280) * 100))}%`,
                    }}
                  />
                </div>
                <div className="flex justify-between text-[8px] text-zinc-500 mt-0.5">
                  <span>-150</span>
                  <span>0</span>
                  <span>+130°C</span>
                </div>
              </div>
            </SidebarPanel>

            {/* PASS / VISIBILITY CONE */}
            <SidebarPanel title="PASS CONE" tag="OBSERVER">
              <Row k="DIRECTION" v={azToCompass(geometry?.azimuthDeg ?? 0)} />
              <Row k="LINE OF SIGHT" v={geometry?.isVisibleToObserver ? 'YES (ABOVE HORIZON)' : 'BELOW HORIZON'} />
              <Row k="NEXT PASS" v={nextPassCountdown} />
            </SidebarPanel>
          </aside>

          {/* -------- CENTER WORKSPACE -------- */}
          <main className="flex-1 min-w-0 h-full flex flex-col overflow-hidden bg-[#000000]">
            <div className={`flex-1 min-h-0 p-2.5 ${['CUSTOM', 'CREW', 'SYSTEMS', 'THERMAL', 'PROFILES'].includes(subTab) ? 'overflow-y-auto' : 'overflow-hidden'}`}>
              {subTab === 'TRAJECTORY' && (
                <div className="h-full grid grid-cols-1 xl:grid-cols-2 xl:grid-rows-2 gap-2">
                  <TelemetryChart title="ALTITUDE VS TIME" variant="altitude" data={telemetry} height="full" />
                  <TelemetryChart title="SPEED VS TIME" subtitle="SPEED (INERTIAL)" variant="speed" data={telemetry} height="full" />
                  <TelemetryChart title="VERTICAL SPEED & ACCEL VS TIME" variant="vertical_accel" data={telemetry} height="full" />
                  <TelemetryChart title="DOWNRANGE DISTANCE VS TIME" subtitle="GREAT-CIRCLE TRACK" variant="downrange" data={telemetry} height="full" />
                </div>
              )}

              {subTab === 'ORBITAL' && (
                <div className="h-full grid grid-cols-1 xl:grid-cols-2 xl:grid-rows-2 gap-2">
                  <TelemetryChart title="SPECIFIC ORBITAL ENERGY VS TIME" subtitle="FLAT = COASTING" variant="energy" data={telemetry} height="full" />
                  <TelemetryChart title="APOGEE & PERIGEE ALTITUDE VS TIME" subtitle="SGP4 ENVELOPE" variant="apogee_perigee" data={telemetry} height="full" />
                  <TelemetryChart title="FLIGHT PATH ANGLE & HEADING VS TIME" subtitle="VELOCITY VECTOR" variant="fpa_heading" data={telemetry} height="full" />
                  <TelemetryChart title="CROSS-RANGE & SLANT RANGE VS TIME" subtitle="TO OBSERVER SITE" variant="cross_slant" data={telemetry} height="full" />
                </div>
              )}

              {subTab === 'THERMAL' && (
                <div className="grid grid-cols-1 gap-2.5">
                  <TelemetryChart title="THERMOSPHERE DRAG PRESSURE & MACH VS TIME" subtitle="MODELLED ATMOSPHERE" variant="dyn_pressure" data={telemetry} height={250} />
                  <TelemetryChart title="SOLAR HEATING & HULL SURFACE TEMP" subtitle="SUNLIT / ECLIPSE CYCLE" variant="heating" data={telemetry} height={250} />
                </div>
              )}

              {subTab === 'PROFILES' && (
                <div className="grid grid-cols-1 gap-2.5">
                  <TelemetryChart title="DOWNRANGE DISTANCE VS ALTITUDE" subtitle="ORBITAL FLIGHT PROFILE" variant="profile_alt_speed" data={telemetry} height={250} />
                  <TelemetryChart title="OBSERVER SLANT RANGE & ELEVATION" subtitle={`RELATIVE TO ${observer.name.toUpperCase()}`} variant="observer_range" data={telemetry} height={250} />
                </div>
              )}

              {subTab === 'GROUND TRACK' && (
                <GroundTrackView
                  lat={geometry?.subpointLat ?? 0}
                  lon={geometry?.subpointLon ?? 0}
                  altKm={latest?.altitudeKm ?? 418}
                  footprintKm={geometry?.footprintRadiusKm ?? 1000}
                  track={track}
                  observer={observer}
                  latest={latest}
                />
              )}

              {subTab === 'CREW' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 font-mono">
                  <div className="bg-[#040507] border border-[#1A1C22] p-3 rounded-sm">
                    <div className="flex items-center gap-2 text-xs font-bold text-zinc-200 mb-3">
                      <Users className="w-4 h-4 text-cyan-400" />
                      ACTIVE CREW IN SPACE ({crew.length})
                    </div>
                    <div className="space-y-1.5">
                      {crew.map((c) => (
                        <div key={c.id} className="flex items-center justify-between px-2.5 py-2 bg-[#07080A] border border-[#1A1C22] text-xs">
                          <div>
                            <div className="text-zinc-100 font-semibold">{c.name}</div>
                            <div className="text-[10px] text-zinc-500">{c.nationality}</div>
                          </div>
                          <span className="px-2 py-0.5 bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 text-[10px]">
                            {c.agency}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="bg-[#040507] border border-[#1A1C22] p-3 rounded-sm">
                    <div className="flex items-center gap-2 text-xs font-bold text-zinc-200 mb-3">
                      <Radio className="w-4 h-4 text-emerald-400" />
                      DOCKED VISITING VEHICLES
                    </div>
                    <div className="space-y-1.5">
                      {DOCKED_VEHICLES.map((v, idx) => (
                        <div key={idx} className="flex items-center justify-between px-2.5 py-2 bg-[#07080A] border border-[#1A1C22] text-xs">
                          <div>
                            <div className="text-zinc-100 font-semibold">{v.name}</div>
                            <div className="text-[10px] text-zinc-500">{v.port}</div>
                          </div>
                          <span className="px-2 py-0.5 bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[10px]">
                            ● {v.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {subTab === 'SYSTEMS' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 font-mono">
                  <SystemCard title="ECLSS CABIN PRESSURE" value="101.3 kPa" status="NOMINAL" detail="14.7 PSI • N₂/O₂ MIX" />
                  <SystemCard title="CABIN TEMPERATURE" value="22.4 °C" status="NOMINAL" detail="HUMIDITY 42%" />
                  <SystemCard title="SOLAR ARRAY POWER" value="112.4 kW" status={thermo?.regime === 'SUNLIT' ? 'CHARGING' : 'BATTERY'} detail="8 SAW + 6 iROSA WINGS" />
                  <SystemCard title="CO₂ PARTIAL PRESSURE" value="2.1 mmHg" status="NOMINAL" detail="CDRA SCRUBBER ACTIVE" />
                  <SystemCard title="ATTITUDE MODE" value="LVLH (+XVV)" status="LOCKED" detail="CMG MOMENTUM 38%" />
                  <SystemCard title="KU-BAND DOWNLINK" value="600 Mbps" status="TDRS LOCK" detail="TELEMETRY + HD VIDEO" />
                </div>
              )}

              {subTab === 'CUSTOM' && (
                <CustomGridWorkspace
                  telemetry={telemetry}
                  lat={geometry?.subpointLat ?? 0}
                  lon={geometry?.subpointLon ?? 0}
                  altKm={latest?.altitudeKm ?? 418}
                  footprintKm={geometry?.footprintRadiusKm ?? 1000}
                  track={track}
                  observer={observer}
                />
              )}
            </div>

            {/* -------- BOTTOM SUB-TAB BAR (Matches Stardash Screenshot) -------- */}
            <footer className="shrink-0 border-t border-[#1A1C22] bg-[#040406] px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap border border-[#1A1C22] rounded-sm overflow-hidden text-[10px] font-mono">
                {(['TRAJECTORY', 'ORBITAL', 'THERMAL', 'PROFILES', 'GROUND TRACK', 'CREW', 'SYSTEMS', 'CUSTOM'] as DataSubTab[]).map(
                  (tab) => (
                    <button
                      key={tab}
                      onClick={() => setSubTab(tab)}
                      className={`px-2.5 py-1 transition-colors ${
                        subTab === tab
                          ? 'bg-white text-black font-bold'
                          : 'bg-[#040507] text-zinc-400 hover:text-white'
                      }`}
                    >
                      {tab}
                    </button>
                  )
                )}
              </div>

              <div className="text-[10px] font-mono text-zinc-500">
                Source: <span className="text-zinc-300">{tleSource}</span> + wheretheiss.at + Open-Meteo + NOAA SWPC
              </div>
            </footer>
          </main>

          {/* -------- RIGHT SIDEBAR (Upcoming Passes & Mission Events) -------- */}
          <aside className="w-full lg:w-[245px] h-full shrink-0 border-l border-[#1A1C22] bg-[#040406] overflow-y-auto p-2.5 font-mono">
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#1A1C22]">
              <span className="font-display text-[13px] font-semibold tracking-wider text-zinc-200 uppercase">SUNLIGHT EVENTS</span>
              <span className="text-[9px] text-zinc-500">24H / NEXT 72H</span>
            </div>

            {/* Green-check sunlight event timeline. New rows are appended only
                when the live telemetry crosses an actual sunlight boundary. */}
            <div className="space-y-2 relative pl-4 border-l-2 border-[#00E676] ml-1.5 mb-4">
              {sunlightEvents.length === 0 && <div className="text-[10px] text-zinc-500">Waiting for sunlight transitions...</div>}
              {sunlightEvents.map((event) => (
                <div key={event.id} className="relative">
                  <span
                    className={`absolute -left-[21px] top-[3px] w-[9px] h-[9px] rounded-full border-2 bg-[#040406] shadow-[0_0_0_2px_#040406] flex items-center justify-center ${
                      event.completed ? 'border-[#00E676]' : 'border-[#39414D]'
                    }`}
                  >
                    {event.completed && <Check className="w-[6px] h-[6px] text-[#00E676] stroke-[3]" />}
                  </span>
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="font-bold text-zinc-200 truncate">{event.label}</span>
                    <span className="text-zinc-400 tabular-nums shrink-0">
                      {formatObserverTime(event.timestamp)}
                    </span>
                  </div>
                  <div className={`text-[9px] mt-0.5 ${event.completed ? 'text-zinc-500' : 'text-zinc-700'}`}>
                    {event.detail} · {event.completed ? 'COMPLETED' : 'UPCOMING'}
                  </div>
                </div>
              ))}
            </div>

            {/* Expedition Status */}
            <div className="pt-2 border-t border-[#1A1C22]">
              <div className="text-[10px] font-bold text-zinc-300 mb-2">EXPEDITION TELEMETRY</div>
              <Row k="KP INDEX" v={`${spaceWeather.kpIndex.toFixed(1)} (${spaceWeather.kpStatus})`} />
              <Row k="SOLAR FLUX" v={`${spaceWeather.solarFluxF107} SFU`} />
              <Row k="CREW ONBOARD" v={`${crew.length || 7} HUMANS`} />
              <Row k="DOCKED CRAFT" v={`${DOCKED_VEHICLES.length} VEHICLES`} />
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

// ---------------- SMALL UI HELPERS ----------------
const KpiCard: React.FC<{ label: string; value: string; sub: string; color: string }> = ({
  label,
  value,
  sub,
  color,
}) => (
  <div className="flex-1 min-w-[92px] border border-[#1A1C22] bg-[#040507] px-2 py-1 flex flex-col justify-center">
    <div className="text-[8.5px] text-zinc-500 uppercase truncate">{label}</div>
    <div className={`font-display text-[15px] font-semibold leading-tight truncate ${color}`}>{value}</div>
    <div className="text-[8.5px] text-zinc-600 truncate">{sub}</div>
  </div>
);

const SidebarPanel: React.FC<{ title: string; tag: string; children: React.ReactNode }> = ({
  title,
  tag,
  children,
}) => (
  <div className="bg-[#040507] border border-[#1A1C22] rounded-sm p-2">
    <div className="flex items-center justify-between text-[10px] mb-1">
      <span className="font-display font-bold text-zinc-200">{title}</span>
      <span className="text-zinc-500">{tag}</span>
    </div>
  <div>{children}</div>
  </div>
);

const Row: React.FC<{ k: string; v: string }> = ({ k, v }) => (
  <div className="flex items-center justify-between text-[10px] leading-relaxed border-b border-[#111317] py-[2.5px] last:border-b-0">
    <span className="text-[#6B7280]">{k}</span>
    <span className="text-[#E4E4E7] font-medium text-right">{v}</span>
  </div>
);

const SystemCard: React.FC<{ title: string; value: string; status: string; detail: string }> = ({
  title,
  value,
  status,
  detail,
}) => (
  <div className="bg-[#040507] border border-[#1A1C22] p-3 rounded-sm">
    <div className="flex items-center justify-between text-[10px] mb-1">
      <span className="text-zinc-500">{title}</span>
      <span className="text-emerald-400 font-bold">● {status}</span>
    </div>
    <div className="text-lg font-bold text-zinc-100">{value}</div>
    <div className="text-[10px] text-zinc-400 mt-1">{detail}</div>
  </div>
);
