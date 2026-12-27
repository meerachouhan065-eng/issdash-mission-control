import React, { useEffect, useRef, useState } from 'react';
import { Cloud, Eye, Radio, Sun, Tv, Wind, Zap } from 'lucide-react';
import { ObserverLocation, ObserverWeather, PassPrediction, SpaceWeather } from '../types/iss';

export const WeatherView: React.FC<{
  observer: ObserverLocation;
  weather: ObserverWeather | null;
  spaceWeather: SpaceWeather;
  passes: PassPrediction[];
}> = ({ observer, weather, spaceWeather, passes }) => {
  const skyGo = (weather?.cloudCoverPct ?? 50) < 35;

  return (
    <div className="p-3 space-y-3">
      {/* Top Status Table (Matches Stardash Weather Matrix) */}
      <div className="bg-[#040507] border border-[#1A1C22] rounded-sm overflow-hidden">
        <div className="px-3 py-2 border-b border-[#1A1C22] flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-mono font-bold tracking-wider text-zinc-200 uppercase">
            OBSERVER SKY & SPACE WEATHER — {observer.name}
          </span>
          <span
            className={`px-2 py-0.5 text-[10px] font-mono font-bold rounded-sm ${
              skyGo ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' : 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
            }`}
          >
            SPOTTER STATUS: {skyGo ? '● GO FOR VISUAL PASS' : '▲ WATCH (CLOUDS)'}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 divide-x divide-y divide-[#1A1C22] font-mono">
          <MetricBox icon={<Cloud className="w-3.5 h-3.5 text-cyan-400" />} label="CLOUD COVER" value={`${weather?.cloudCoverPct ?? '--'}%`} sub={weather?.condition || 'SYNCING'} />
          <MetricBox icon={<Sun className="w-3.5 h-3.5 text-amber-400" />} label="SURFACE TEMP" value={`${weather?.tempC ?? '--'} °C`} sub={`HUMIDITY ${weather?.humidityPct ?? '--'}%`} />
          <MetricBox icon={<Wind className="w-3.5 h-3.5 text-blue-400" />} label="WIND SPEED" value={`${weather?.windKmh ?? '--'} KM/H`} sub={`PRESS ${weather?.pressureHpa ?? '--'} HPA`} />
          <MetricBox icon={<Eye className="w-3.5 h-3.5 text-emerald-400" />} label="VISIBILITY" value={`${weather?.visibilityKm ?? '--'} KM`} sub="OPTICAL ESTIMATE" />
          <MetricBox icon={<Zap className="w-3.5 h-3.5 text-purple-400" />} label="KP INDEX (NOAA)" value={`${spaceWeather.kpIndex.toFixed(1)}`} sub={`GEOMAG: ${spaceWeather.kpStatus}`} />
          <MetricBox icon={<Radio className="w-3.5 h-3.5 text-orange-400" />} label="SOLAR F10.7 FLUX" value={`${spaceWeather.solarFluxF107}`} sub="SFU (DRAG PROXY)" />
        </div>
      </div>

      {/* Hourly Cloud Cover Timeline + Kp Graph */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="bg-[#040507] border border-[#1A1C22] rounded-sm p-3">
          <div className="text-[11px] font-mono font-semibold text-zinc-200 uppercase mb-3">
            NEXT 12-HOUR CLOUD COVER FORECAST (OPEN-METEO)
          </div>
          <div className="grid grid-cols-6 sm:grid-cols-12 gap-1.5 items-end h-36 pt-4">
            {(weather?.hourly || []).map((h, i) => {
              const barColor = h.cloudPct < 25 ? 'bg-emerald-400' : h.cloudPct < 60 ? 'bg-amber-400' : 'bg-rose-500';
              return (
                <div key={i} className="flex flex-col items-center h-full justify-end">
                  <span className="text-[9px] font-mono text-zinc-400 mb-1">{h.cloudPct}%</span>
                  <div className="w-full bg-[#030406] rounded-t-sm flex-1 flex items-end overflow-hidden">
                    <div className={`w-full ${barColor} transition-all`} style={{ height: `${Math.max(8, h.cloudPct)}%` }} />
                  </div>
                  <span className="text-[9px] font-mono text-zinc-500 mt-1">{h.time}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-[#040507] border border-[#1A1C22] rounded-sm p-3">
          <div className="text-[11px] font-mono font-semibold text-zinc-200 uppercase mb-2">
            UPCOMING PASS VISIBILITY MATRIX ({observer.name})
          </div>
          <div className="space-y-1.5 font-mono text-xs">
            {passes.length === 0 && <div className="text-zinc-500 py-4">Calculating passes over {observer.name}...</div>}
            {passes.map((p) => (
              <div key={p.id} className="flex items-center justify-between px-2.5 py-2 bg-[#07080A] border border-[#1A1C22] rounded-sm">
                <div>
                  <div className="text-zinc-200 font-semibold">
                    {new Date(p.startTime).toLocaleString([], { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' })}
                  </div>
                  <div className="text-[10px] text-zinc-500">
                    {p.startAzimuth} → {p.endAzimuth} | DUR: {Math.floor(p.durationSec / 60)}m {p.durationSec % 60}s
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-cyan-400 font-bold">MAX {p.maxElevationDeg.toFixed(0)}°</div>
                  <div className={`text-[10px] ${p.isOpticallyVisible ? 'text-emerald-400' : 'text-zinc-500'}`}>
                    {p.isOpticallyVisible ? '● OPTICALLY VISIBLE' : '○ DAYLIGHT / RADAR'}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

const MetricBox: React.FC<{ icon: React.ReactNode; label: string; value: string; sub: string }> = ({
  icon,
  label,
  value,
  sub,
}) => (
  <div className="p-3">
    <div className="flex items-center gap-1.5 text-[10px] text-zinc-500 mb-1">
      {icon}
      <span>{label}</span>
    </div>
    <div className="text-lg font-bold text-zinc-100">{value}</div>
    <div className="text-[10px] text-zinc-400 mt-0.5">{sub}</div>
  </div>
);

type StreamCard = { id: string; name: string; embed: string; gridX?: number; gridY?: number; gridW?: number; gridH?: number };
type StreamInteraction = { id: string; kind: 'drag' | 'resize'; startX: number; startY: number; x: number; y: number; w: number; h: number };
type StreamPreview = { id: string; x: number; y: number; w: number; h: number; invalid: boolean };

const STREAM_COLS = 12;
const STREAM_ROWS = 12;
const STREAM_GAP = 6;

const normalizeStreamCards = (cards: StreamCard[]): StreamCard[] => cards.map((card, index) => {
  const w = card.gridW ?? 6;
  const h = card.gridH ?? 4;
  return {
    ...card,
    gridW: Math.max(3, Math.min(w, STREAM_COLS)),
    gridH: Math.max(3, Math.min(h, STREAM_ROWS)),
    gridX: Math.max(0, Math.min(card.gridX ?? ((index % 2) * 6), STREAM_COLS - w)),
    gridY: Math.max(0, Math.min(card.gridY ?? (Math.floor(index / 2) * 4), STREAM_ROWS - h)),
  };
});

const findOpenStreamSlot = (cards: StreamCard[]) => {
  for (let y = 0; y <= STREAM_ROWS - 4; y += 1) {
    for (let x = 0; x <= STREAM_COLS - 6; x += 1) {
      const overlap = cards.some((card) => {
        const cx = card.gridX ?? 0; const cy = card.gridY ?? 0; const cw = card.gridW ?? 6; const ch = card.gridH ?? 4;
        return x < cx + cw && x + 6 > cx && y < cy + ch && y + 4 > cy;
      });
      if (!overlap) return { gridX: x, gridY: y, gridW: 6, gridH: 4 };
    }
  }
  return { gridX: 0, gridY: 0, gridW: 6, gridH: 4 };
};

export const StreamsView: React.FC = () => {
  const [customUrl, setCustomUrl] = useState('');
  const [editMode, setEditMode] = useState(false);
  const [streams, setStreams] = useState<StreamCard[]>(() => {
    const defaults: StreamCard[] = [
      { id: 'orbital-feed-1', name: 'NASA ISS OFFICIAL LIVE STREAM (HD EARTH VIEW)', embed: 'https://www.youtube.com/embed/1NnJYU17ulc?autoplay=0&mute=1' },
      { id: 'orbital-feed-2', name: 'SEN SPACE TV — 4K ISS EARTH LIVE CAMERA', embed: 'https://www.youtube.com/embed/-7rurBIgjgw?autoplay=0&mute=1' },
    ];
    try {
      const saved = JSON.parse(window.localStorage.getItem('issdash_stream_settings') || 'null');
      return Array.isArray(saved) && saved.length ? normalizeStreamCards(saved) : normalizeStreamCards(defaults);
    } catch {
      return normalizeStreamCards(defaults);
    }
  });
  const canvasRef = useRef<HTMLDivElement>(null);
  const interactionRef = useRef<StreamInteraction | null>(null);
  const previewRef = useRef<StreamPreview | null>(null);
  const streamsRef = useRef(streams);
  const [preview, setPreview] = useState<StreamPreview | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  streamsRef.current = streams;

  useEffect(() => {
    try { window.localStorage.setItem('issdash_stream_settings', JSON.stringify(streams)); } catch { /* storage is optional */ }
  }, [streams]);

  useEffect(() => {
    const move = (event: PointerEvent) => {
      const interaction = interactionRef.current;
      const canvas = canvasRef.current;
      if (!interaction || !canvas) return;
      const rect = canvas.getBoundingClientRect();
      const cellWidth = (rect.width - (STREAM_COLS - 1) * STREAM_GAP) / STREAM_COLS;
      const dx = Math.round((event.clientX - interaction.startX) / (cellWidth + STREAM_GAP));
      const rowHeight = (rect.height - (STREAM_ROWS - 1) * STREAM_GAP) / STREAM_ROWS;
      const dy = Math.round((event.clientY - interaction.startY) / (rowHeight + STREAM_GAP));
      const card = streamsRef.current.find((item) => item.id === interaction.id);
      if (!card) return;
      const x = card.gridX ?? interaction.x; const y = card.gridY ?? interaction.y;
      const w = card.gridW ?? interaction.w; const h = card.gridH ?? interaction.h;
      const next = interaction.kind === 'drag'
        ? { x: Math.max(0, Math.min(interaction.x + dx, STREAM_COLS - w)), y: Math.max(0, Math.min(interaction.y + dy, STREAM_ROWS - h)), w, h }
        : { x, y, w: Math.max(3, Math.min(interaction.w + dx, STREAM_COLS - x)), h: Math.max(3, Math.min(interaction.h + dy, STREAM_ROWS - y)) };
      const invalid = streamsRef.current.some((other) => {
        if (other.id === interaction.id) return false;
        const ox = other.gridX ?? 0; const oy = other.gridY ?? 0; const ow = other.gridW ?? 6; const oh = other.gridH ?? 4;
        return next.x < ox + ow && next.x + next.w > ox && next.y < oy + oh && next.y + next.h > oy;
      });
      const nextPreview = { id: interaction.id, ...next, invalid };
      previewRef.current = nextPreview;
      setPreview(nextPreview);
    };
    const up = () => {
      const interaction = interactionRef.current;
      const next = previewRef.current;
      if (interaction && next && !next.invalid) {
        setStreams((previous) => previous.map((card) => card.id === interaction.id ? { ...card, gridX: next.x, gridY: next.y, gridW: next.w, gridH: next.h } : card));
      }
      interactionRef.current = null; previewRef.current = null; setPreview(null); setActiveId(null); document.body.style.userSelect = '';
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
  }, []);

  const beginInteraction = (event: React.PointerEvent, card: StreamCard, kind: 'drag' | 'resize') => {
    if (!editMode) return;
    event.preventDefault(); event.stopPropagation();
    const initial = { id: card.id, kind, startX: event.clientX, startY: event.clientY, x: card.gridX ?? 0, y: card.gridY ?? 0, w: card.gridW ?? 6, h: card.gridH ?? 4 };
    interactionRef.current = initial;
    const initialPreview = { id: card.id, x: initial.x, y: initial.y, w: initial.w, h: initial.h, invalid: false };
    previewRef.current = initialPreview; setPreview(initialPreview); setActiveId(card.id); document.body.style.userSelect = 'none';
  };

  const handleAdd = () => {
    const match = customUrl.match(/(?:youtube\.com\/(?:watch\?v=|live\/|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
    if (!match) return;
    setStreams((previous) => [...previous, { id: `custom-${Date.now()}`, name: `CUSTOM STREAM (${match[1]})`, embed: `https://www.youtube.com/embed/${match[1]}?autoplay=0&mute=1`, ...findOpenStreamSlot(previous) }]);
    setCustomUrl('');
  };

  return (
    <div className="h-full min-h-0 overflow-hidden p-3 flex flex-col gap-3">
      <div className="bg-[#040507] border border-[#1A1C22] p-2.5 rounded-sm flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-mono font-bold text-zinc-200"><Tv className="w-4 h-4 text-rose-500" />LIVE ORBITAL VIDEO FEEDS</div>
        <div className="flex items-center gap-2">
          <input type="text" value={customUrl} onChange={(e) => setCustomUrl(e.target.value)} placeholder="Paste YouTube Live URL..." className="bg-[#000000] border border-[#1A1C22] px-2.5 py-1 text-xs font-mono text-zinc-200 rounded-sm w-60 outline-none focus:border-cyan-500" />
          <button onClick={handleAdd} className="px-3 py-1 bg-cyan-500/20 border border-cyan-500/60 text-cyan-300 text-xs font-mono font-bold rounded-sm">+ ADD FEED</button>
          <button onClick={() => setEditMode((value) => !value)} className={`px-3 py-1 border text-xs font-mono font-bold rounded-sm ${editMode ? 'bg-white text-black border-white' : 'bg-[#040507] text-zinc-300 border-[#1A1C22]'}`}>{editMode ? 'DONE' : 'EDIT LAYOUT'}</button>
        </div>
      </div>

      <div ref={canvasRef} className="relative flex-1 min-h-0 overflow-hidden border border-[#1A1C22] bg-black">
        <div className="absolute inset-0 grid pointer-events-none" style={{ gridTemplateColumns: `repeat(${STREAM_COLS}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${STREAM_ROWS}, minmax(0, 1fr))`, gap: STREAM_GAP }}>
          {Array.from({ length: STREAM_COLS * STREAM_ROWS }, (_, index) => <div key={index} className="border border-dashed border-[#151820]/80" />)}
        </div>
        <div className="absolute inset-0 z-10 grid" style={{ gridTemplateColumns: `repeat(${STREAM_COLS}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${STREAM_ROWS}, minmax(0, 1fr))`, gap: STREAM_GAP }}>
          {streams.map((stream) => {
            const x = stream.gridX ?? 0; const y = stream.gridY ?? 0; const w = stream.gridW ?? 6; const h = stream.gridH ?? 4;
            return <div key={stream.id} className={`relative min-w-0 min-h-0 overflow-hidden ${activeId === stream.id ? 'opacity-20 pointer-events-none' : ''}`} style={{ gridColumn: `${x + 1} / span ${w}`, gridRow: `${y + 1} / span ${h}` }} onPointerDown={(event) => { if (!(event.target as HTMLElement).closest('iframe, input, button, a')) beginInteraction(event, stream, 'drag'); }}>
              {editMode && <button onClick={() => setStreams((previous) => previous.filter((item) => item.id !== stream.id))} className="absolute right-1 top-1 z-30 bg-rose-600/90 text-white px-1.5 py-0.5 text-[9px] font-mono">X</button>}
              {editMode && <div role="button" aria-label="Resize video" onPointerDown={(event) => beginInteraction(event, stream, 'resize')} className="absolute bottom-0.5 right-0.5 z-30 w-3 h-3 border-r-2 border-b-2 border-cyan-400 cursor-se-resize" />}
              <div className="bg-[#040507] border border-[#1A1C22] rounded-sm overflow-hidden h-full flex flex-col">
                <div className="px-3 py-2 border-b border-[#1A1C22] flex items-center justify-between text-[11px] font-mono"><span className="flex items-center gap-2 text-zinc-200 font-semibold"><span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />{stream.name}</span><span className="text-zinc-500">DOWNLINK</span></div>
                <iframe src={stream.embed} title={stream.name} className="w-full flex-1 border-0 bg-black" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen />
              </div>
            </div>;
          })}
          {preview && <div className={`z-40 border-2 border-dashed flex items-center justify-center font-mono text-[10px] uppercase tracking-wider pointer-events-none ${preview.invalid ? 'border-rose-500 bg-rose-500/25 text-rose-300' : 'border-cyan-400 bg-cyan-400/10 text-cyan-300'}`} style={{ gridColumn: `${preview.x + 1} / span ${preview.w}`, gridRow: `${preview.y + 1} / span ${preview.h}` }}>{preview.invalid ? 'OVERLAP — DROP BLOCKED' : 'DROP VIDEO'}</div>}
        </div>
      </div>
    </div>
  );
};
