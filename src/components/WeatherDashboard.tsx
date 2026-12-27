import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Cloud, Droplets, Eye, Gauge, Map as MapIcon, Moon, Play, Sun, Sunrise, Wind, Zap } from 'lucide-react';
import { ObserverLocation, ObserverWeather, PassPrediction, SpaceWeather } from '../types/iss';
import { getOpenWeatherTileUrl } from '../services/mapConfig';

const card = 'bg-[#040507] border border-[#1A1C22]';
const statusColor = (status: string) => status === 'GO' ? 'text-emerald-400' : status === 'NOGO' ? 'text-rose-400' : 'text-amber-400';
const WEATHER_PREFERENCES_KEY = 'issdash_weather_settings';

function readWeatherPreferences(): { radarLoop?: boolean } {
  if (typeof window === 'undefined') return {};
  try {
    return JSON.parse(window.localStorage.getItem(WEATHER_PREFERENCES_KEY) || '{}');
  } catch {
    return {};
  }
}

export const WeatherView: React.FC<{ observer: ObserverLocation; weather: ObserverWeather | null; spaceWeather: SpaceWeather; passes: PassPrediction[] }> = ({ observer, weather, spaceWeather, passes }) => {
  const [radarLoop, setRadarLoop] = useState(readWeatherPreferences().radarLoop || false);
  useEffect(() => {
    try {
      window.localStorage.setItem(WEATHER_PREFERENCES_KEY, JSON.stringify({ radarLoop }));
    } catch {
      // Weather remains usable if browser storage is unavailable.
    }
  }, [radarLoop]);
  const cloud = weather?.cloudCoverPct ?? 50;
  const skyGo = cloud < 35 && (weather?.rainProbPct ?? 0) < 25;
  const snapshots = weather?.snapshots ?? [];
  const timeline = weather?.timeline48h ?? [];
  const safe = (value: number | undefined, suffix = '') => `${value ?? '--'}${suffix}`;

  return (
    <div className="h-full overflow-y-auto p-3 space-y-3 font-mono tabular-nums text-zinc-200">
      <div className="flex items-center justify-between border-b border-[#1A1C22] pb-2">
        <div><div className="font-display text-lg tracking-wider text-white">WEATHER / OBSERVER MISSION CONTROL</div><div className="text-[10px] text-zinc-500">{observer.name} · OPEN-METEO + AIR QUALITY + NOAA SWPC</div></div>
        <div className={`px-2 py-1 border text-[10px] font-bold ${skyGo ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-400' : 'border-amber-500/50 bg-amber-500/10 text-amber-400'}`}>{skyGo ? '■ GO FOR VISUAL PASS' : '◆ WATCH CLOUD / RAIN'}</div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-2">
        <div className={`${card} p-3 min-h-[190px]`}>
          <div className="flex justify-between text-[10px] text-zinc-500"><span>{observer.name.toUpperCase()}</span><span className="text-cyan-400">LOCAL SKY</span></div>
          <div className="flex items-end gap-3 mt-3"><div className="text-5xl font-display text-white">{safe(weather?.tempC, '°')}</div><div className="pb-1 text-zinc-400">{weather?.condition || 'SYNCING'}<br />FEELS {safe(weather?.apparentTempC, '°')}</div></div>
          <div className="grid grid-cols-3 gap-2 mt-4 text-[10px]"><Mini label="CLOUD" value={safe(weather?.cloudCoverPct, '%')} /><Mini label="HIGH / LOW" value={`${safe(weather?.tempMaxC, '°')} / ${safe(weather?.tempMinC, '°')}`} /><Mini label="RAIN" value={safe(weather?.rainProbPct, '%')} /></div>
        </div>
        <div className={`${card} p-3 min-h-[190px] flex items-center gap-4`}>
          <AqiRing value={weather?.aqi.usAqi ?? 35} />
          <div className="text-[10px] space-y-2"><div className="text-[13px] text-white">AIR QUALITY <span className="text-emerald-400">{weather?.aqi.category || 'Good'}</span></div><div className="text-zinc-400">PM2.5 <b className="text-zinc-100">{safe(weather?.aqi.pm25, ' µg/m³')}</b></div><div className="text-zinc-400">PM10 <b className="text-zinc-100">{safe(weather?.aqi.pm10, ' µg/m³')}</b></div><div className="pt-2 border-t border-[#111317] text-zinc-500">KP {spaceWeather.kpIndex.toFixed(1)} · F10.7 {spaceWeather.solarFluxF107} SFU</div></div>
        </div>
        <div className={`${card} p-3 min-h-[190px]`}><div className="text-[11px] text-zinc-400 mb-2">SURFACE & SKY SPECS</div><div className="grid grid-cols-2 gap-x-4"> <Spec icon={<Wind />} label="WIND" value={`${safe(weather?.windKmh, ' km/h')} · ${safe(weather?.windDirDeg, '°')}`} /><Spec icon={<Droplets />} label="HUMIDITY" value={safe(weather?.humidityPct, '%')} /><Spec icon={<Gauge />} label="PRESSURE" value={safe(weather?.pressureHpa, ' hPa')} /><Spec icon={<Eye />} label="VISIBILITY" value={safe(weather?.visibilityKm, ' km')} /><Spec icon={<Cloud />} label="CLOUD L/M/H" value={`${weather?.cloudLowPct ?? '--'} / ${weather?.cloudMidPct ?? '--'} / ${weather?.cloudHighPct ?? '--'}%`} /><Spec icon={<Zap />} label="UV / CAPE" value={`${weather?.uvIndex ?? '--'} / ${weather?.capeJkg ?? '--'}`} /><Spec icon={<Sunrise />} label="SUNRISE" value={weather?.sunrise?.substring(11, 16) || '--'} /><Spec icon={<Moon />} label="SUNSET" value={weather?.sunset?.substring(11, 16) || '--'} /></div></div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[1.5fr_1fr] gap-2">
        <div className={`${card} p-3`}><div className="flex justify-between items-center mb-2"><span className="text-[11px] text-zinc-300">RANGE WEATHER</span><span className="text-[9px] text-zinc-600">THRESHOLD: CLOUD & RAIN</span></div><div className="grid grid-cols-5 gap-1">{snapshots.map((s) => <div key={s.label} className="bg-[#07080A] border border-[#111317] p-2"><div className="flex justify-between text-[10px]"><span>{s.label}</span><span className={statusColor(s.status)}>■ {s.status}</span></div><div className="text-lg text-white mt-2">{s.tempC.toFixed(0)}°</div><div className="text-[9px] text-zinc-500">CLD {s.cloudTotalPct}% · RAIN {s.rainProbPct}%</div><div className="h-1 bg-[#1A1C22] mt-2"><div className={`h-full ${s.status === 'GO' ? 'bg-emerald-400' : s.status === 'WATCH' ? 'bg-amber-400' : 'bg-rose-400'}`} style={{ width: `${Math.max(8, 100 - s.cloudTotalPct)}%` }} /></div></div>)}</div></div>
        <div className={`${card} p-3`}><div className="text-[11px] text-zinc-300 mb-2">PASS WEATHER OUTLOOK</div><div className="space-y-1.5">{passes.slice(0, 5).map((p) => { const passStatus = p.isOpticallyVisible && skyGo ? 'GO' : p.isOpticallyVisible ? 'WATCH' : 'RADAR'; return <div key={p.id} className="flex justify-between border-b border-[#111317] py-1 text-[10px]"><span>{new Date(p.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · MAX {p.maxElevationDeg.toFixed(0)}°</span><span className={statusColor(passStatus)}>{passStatus}</span></div>; })}</div></div>
      </div>

      <div className={`${card} p-3`}><div className="flex justify-between text-[11px] text-zinc-300 mb-2"><span>48-HOUR SKY CONDITION TIMELINE</span><span className="text-[9px] text-zinc-600">GO / WATCH / NOGO</span></div><div className="flex h-7 gap-px">{timeline.map((t, i) => <div key={i} title={`${t.dayLabel} ${t.timeLabel} · ${t.status}`} className={`flex-1 ${t.status === 'GO' ? 'bg-emerald-400' : t.status === 'WATCH' ? 'bg-amber-400' : 'bg-rose-500'} opacity-80 hover:opacity-100`} />)}</div><div className="flex justify-between text-[9px] text-zinc-600 mt-1"><span>NOW</span><span>+12 H</span><span>+24 H</span><span>+36 H</span><span>+48 H</span></div></div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-2">
        <RadarCard observer={observer} loop={radarLoop} onToggle={() => setRadarLoop((value) => !value)} />
        <div className={`${card} p-3`}><div className="text-[11px] text-zinc-300 mb-2">WIND ABOVE OBSERVER (0–18 KM)</div><WindProfile weather={weather} /></div>
      </div>
    </div>
  );
};

const Mini: React.FC<{ label: string; value: string }> = ({ label, value }) => <div><div className="text-[9px] text-zinc-600">{label}</div><div className="text-zinc-200">{value}</div></div>;
const Spec: React.FC<{ icon: React.ReactNode; label: string; value: string }> = ({ icon, label, value }) => <div className="flex items-center justify-between border-b border-[#111317] py-1 text-[10px]"><span className="text-zinc-500 flex items-center gap-1">{React.cloneElement(icon as React.ReactElement, { className: 'w-3 h-3 text-cyan-400' })}{label}</span><span className="text-zinc-200">{value}</span></div>;
const AqiRing: React.FC<{ value: number }> = ({ value }) => { const pct = Math.min(100, Math.max(0, value)); const r = 32; const c = 2 * Math.PI * r; return <div className="relative w-20 h-20 shrink-0"><svg viewBox="0 0 80 80" className="w-full h-full -rotate-90"><circle cx="40" cy="40" r={r} fill="none" stroke="#1A1C22" strokeWidth="6" /><circle cx="40" cy="40" r={r} fill="none" stroke={value <= 50 ? '#00E676' : value <= 100 ? '#FACC15' : '#F43F5E'} strokeWidth="6" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 300)} strokeLinecap="round" /></svg><div className="absolute inset-0 flex flex-col items-center justify-center"><span className="text-xl text-white">{value}</span><span className="text-[8px] text-zinc-500">US AQI</span></div></div>; };

const RadarCard: React.FC<{ observer: ObserverLocation; loop: boolean; onToggle: () => void }> = ({ observer, loop, onToggle }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [weatherOverlay, setWeatherOverlay] = useState(() => {
    if (typeof window === 'undefined') return true;
    return window.localStorage.getItem('issdash_weather_overlay') !== 'false';
  });
  useEffect(() => {
    try {
      window.localStorage.setItem('issdash_weather_overlay', String(weatherOverlay));
    } catch {
      // Radar overlay remains usable if browser storage is unavailable.
    }
  }, [weatherOverlay]);
  useEffect(() => {
    if (!ref.current) return;
    const map = L.map(ref.current, { center: [observer.lat, observer.lon], zoom: 4, zoomControl: false, attributionControl: false });
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 12 }).addTo(map);
    L.circleMarker([observer.lat, observer.lon], { radius: 5, color: '#00E5FF', fillColor: '#00E5FF', fillOpacity: 1 }).addTo(map);
    const cloudsUrl = getOpenWeatherTileUrl('clouds_new');
    const precipitationUrl = getOpenWeatherTileUrl('precipitation_new');
    if (weatherOverlay && cloudsUrl && precipitationUrl) {
      L.tileLayer(cloudsUrl, { opacity: 0.28, maxZoom: 12, attribution: '© OpenWeather' }).addTo(map);
      L.tileLayer(precipitationUrl, { opacity: 0.42, maxZoom: 12, attribution: '© OpenWeather' }).addTo(map);
    }
    fetch('https://api.rainviewer.com/public/weather-maps.json').then((res) => res.json()).then((json) => { const frame = json?.radar?.nowcast?.at(-1) || json?.radar?.past?.at(-1); if (frame) L.tileLayer(`https://tilecache.rainviewer.com${frame.path}/256/{z}/{x}/{y}/2/1_1.png`, { opacity: 0.55, maxZoom: 12 }).addTo(map); }).catch(() => undefined);
    return () => { map.remove(); };
  }, [observer.lat, observer.lon, weatherOverlay]);
  return <div className={`${card} overflow-hidden h-[300px] relative`}>
    <div className="absolute z-10 top-2 left-2 right-2 flex justify-between text-[10px] text-white">
      <span className="bg-black/80 px-2 py-1">LIVE RAINVIEWER RADAR · {observer.name}</span>
      <div className="flex gap-1"><button onClick={() => setWeatherOverlay((value) => !value)} className={`bg-black/80 border px-2 py-1 ${weatherOverlay ? 'border-cyan-400 text-cyan-300' : 'border-[#1A1C22] text-zinc-400'}`}>{weatherOverlay ? '● OWM ON' : '○ OWM'}</button><button onClick={onToggle} className="bg-black/80 border border-[#1A1C22] px-2 py-1 text-zinc-300">{loop ? '■ LOOP ON' : '▶ LOOP'}</button></div>
    </div>
    <div ref={ref} className="w-full h-full" />
  </div>;
};
const WindProfile: React.FC<{ weather: ObserverWeather | null }> = ({ weather }) => { const profile = weather?.windProfile ?? []; const max = Math.max(40, ...profile.map((p) => p.speedKmh)); return <div className="h-[250px] relative bg-[#010203] border border-[#111317]"><svg viewBox="0 0 600 250" className="w-full h-full"><line x1="45" y1="15" x2="45" y2="225" stroke="#363A45" /><line x1="45" y1="225" x2="580" y2="225" stroke="#363A45" />{[0, 5, 10, 15, 18].map((alt) => <g key={alt}><line x1="45" y1={225 - alt * 11} x2="580" y2={225 - alt * 11} stroke="#0F1116" /><text x="8" y={229 - alt * 11} fill="#71717a" fontSize="10">{alt} km</text></g>)}<polyline fill="none" stroke="#00E5FF" strokeWidth="2" points={profile.map((p) => `${55 + (p.speedKmh / max) * 500},${225 - p.altKm * 11}`).join(' ')} />{profile.map((p) => <circle key={p.label} cx={55 + (p.speedKmh / max) * 500} cy={225 - p.altKm * 11} r="3" fill="#FACC15" />)}</svg><span className="absolute right-2 top-2 text-[9px] text-zinc-500">km/h →</span></div>; };
