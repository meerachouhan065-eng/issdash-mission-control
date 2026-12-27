import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Compass,
  Flame,
  Gauge,
  Globe2,
  LayoutGrid,
  Plus,
  Radio,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import { CustomWidget, ObserverLocation, TelemetryPoint, TrackPoint, WidgetType } from '../types/iss';
import { ChartVariant, TelemetryChart } from './TelemetryCharts';
import { GlobeAndMap } from './GlobeAndMap';

const STORAGE_KEY = 'issdash_custom_widgets_v1';
const GRID_COLUMNS = 18;
const GRID_ROWS = 10;
const GRID_ROW_HEIGHT = 46;
const GRID_GAP = 6;
const MIN_WIDGET_WIDTH = 3;
const MIN_WIDGET_HEIGHT = 3;

const DEFAULT_WIDGETS: CustomWidget[] = [
  { id: 'w-stream', type: 'stream', title: 'NASA ISS LIVE FEED', streamUrl: 'https://www.youtube.com/embed/live_stream?channel=UCUCLA_DiR1FfKNvjuUpBHmylQ', gridX: 0, gridY: 0, gridW: 6, gridH: 5 },
  { id: 'w-globe', type: 'globe', title: '3D ORBITAL GLOBE', gridX: 6, gridY: 0, gridW: 6, gridH: 5 },
  { id: 'w-speed', type: 'chart_speed', title: 'SPEED VS TIME', subtitle: 'SPEED (INERTIAL)', gridX: 12, gridY: 0, gridW: 6, gridH: 5 },
  { id: 'w-apogee', type: 'chart_apogee_perigee', title: 'APOGEE & PERIGEE ALTITUDE VS TIME', subtitle: 'SGP4 PROPAGATED', gridX: 0, gridY: 5, gridW: 6, gridH: 5 },
  { id: 'w-heat', type: 'chart_heating', title: 'SOLAR HEATING & HULL TEMP', subtitle: 'THERMOSPHERE PROXY', gridX: 6, gridY: 5, gridW: 6, gridH: 5 },
  { id: 'w-fpa', type: 'chart_fpa_heading', title: 'FLIGHT PATH ANGLE & HEADING VS TIME', subtitle: 'VELOCITY VECTOR', gridX: 12, gridY: 5, gridW: 6, gridH: 5 },
];

const CATALOG_ITEMS: { type: WidgetType; title: string; subtitle: string; icon: React.ReactNode }[] = [
  { type: 'chart_altitude', title: 'Altitude vs Time', subtitle: 'km, MET or UTC', icon: <TrendingUp className="w-4 h-4 text-cyan-400" /> },
  { type: 'chart_speed', title: 'Speed vs Time', subtitle: 'km/h, inertial', icon: <Gauge className="w-4 h-4 text-orange-400" /> },
  { type: 'chart_vertical_accel', title: 'Vertical Speed & Axial Acceleration', subtitle: 'm/s and g, twin axes', icon: <Activity className="w-4 h-4 text-emerald-400" /> },
  { type: 'chart_downrange', title: 'Downrange vs Time', subtitle: 'metres flown along the ground track', icon: <Compass className="w-4 h-4 text-blue-400" /> },
  { type: 'chart_dyn_pressure', title: 'Dynamic Pressure & Mach vs Time', subtitle: 'modelled thermosphere drag', icon: <Gauge className="w-4 h-4 text-purple-400" /> },
  { type: 'chart_apogee_perigee', title: 'Apogee & Perigee vs Time', subtitle: 'km orbital envelope', icon: <TrendingUp className="w-4 h-4 text-blue-400" /> },
  { type: 'chart_heating', title: 'Solar Heating & Hull Temp', subtitle: 'W/m² and °C', icon: <Flame className="w-4 h-4 text-rose-400" /> },
  { type: 'chart_fpa_heading', title: 'Flight Path Angle & Heading', subtitle: 'deg true', icon: <Compass className="w-4 h-4 text-purple-400" /> },
  { type: 'chart_observer_range', title: 'Observer Slant Range & Elevation', subtitle: 'km & deg from your city', icon: <Radio className="w-4 h-4 text-cyan-400" /> },
  { type: 'globe', title: '3D Globe / 2D Ground Track', subtitle: 'interactive orbit view', icon: <Globe2 className="w-4 h-4 text-cyan-400" /> },
];

export function parseStreamEmbedUrl(raw: string): { kind: 'youtube' | 'x'; embedUrl: string } {
  const trimmed = raw.trim();
  // Parse YouTube URL formats
  const ytMatch = trimmed.match(/(?:youtube\.com\/(?:watch\?v=|live\/|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  if (ytMatch) {
    return { kind: 'youtube', embedUrl: `https://www.youtube.com/embed/${ytMatch[1]}?autoplay=0&mute=1` };
  }
  if (trimmed.includes('youtube.com/embed/')) {
    return { kind: 'youtube', embedUrl: trimmed };
  }
  return { kind: 'x', embedUrl: trimmed };
}

interface CustomGridProps {
  telemetry: TelemetryPoint[];
  lat: number;
  lon: number;
  altKm: number;
  footprintKm: number;
  track: TrackPoint[];
  observer: ObserverLocation;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

function normalizeWidgets(input: CustomWidget[]): CustomWidget[] {
  return input.map((widget, index) => {
    const fallbackWidth = widget.colSpan === 2 ? 12 : 6;
    const fallbackHeight = 4;
    const gridW = clamp(widget.gridW ?? fallbackWidth, MIN_WIDGET_WIDTH, GRID_COLUMNS);
    const gridH = clamp(widget.gridH ?? fallbackHeight, MIN_WIDGET_HEIGHT, GRID_ROWS);
    const fallbackX = widget.gridX ?? ((index % 3) * 6);
    const fallbackY = widget.gridY ?? (Math.floor(index / 3) * 5);
    return {
      ...widget,
      gridW,
      gridH,
      gridX: clamp(fallbackX, 0, GRID_COLUMNS - gridW),
      gridY: clamp(fallbackY, 0, GRID_ROWS - gridH),
    };
  });
}

function findOpenGridPosition(widgets: CustomWidget[], gridW = 6, gridH = 4) {
  for (let gridY = 0; gridY <= GRID_ROWS - gridH; gridY += 1) {
    for (let gridX = 0; gridX <= GRID_COLUMNS - gridW; gridX += 1) {
      const overlaps = widgets.some((widget) => {
        const x = widget.gridX ?? 0;
        const y = widget.gridY ?? 0;
        const w = widget.gridW ?? 6;
        const h = widget.gridH ?? 4;
        return gridX < x + w && gridX + gridW > x && gridY < y + h && gridY + gridH > y;
      });
      if (!overlaps) return { gridX, gridY, gridW, gridH };
    }
  }
  return { gridX: 0, gridY: 0, gridW, gridH };
}

type GridInteraction = {
  id: string;
  kind: 'drag' | 'resize';
  startClientX: number;
  startClientY: number;
  startGridX: number;
  startGridY: number;
  startGridW: number;
  startGridH: number;
};

type GridPlacement = { gridX: number; gridY: number; gridW: number; gridH: number };
type GridPreview = GridPlacement & { id: string; invalid: boolean };

export const CustomGridWorkspace: React.FC<CustomGridProps> = ({
  telemetry,
  lat,
  lon,
  altKm,
  footprintKm,
  track,
  observer,
}) => {
  const [widgets, setWidgets] = useState<CustomWidget[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return normalizeWidgets(saved ? JSON.parse(saved) : DEFAULT_WIDGETS);
    } catch {
      return normalizeWidgets(DEFAULT_WIDGETS);
    }
  });

  const [editMode, setEditMode] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [streamInput, setStreamInput] = useState('');
  const [streamName, setStreamName] = useState('');
  const [activeWidgetId, setActiveWidgetId] = useState<string | null>(null);
  const [gridPreview, setGridPreview] = useState<GridPreview | null>(null);
  const [browserFullscreen, setBrowserFullscreen] = useState(false);
  const canvasRef = useRef<HTMLDivElement>(null);
  const interactionRef = useRef<GridInteraction | null>(null);
  const previewRef = useRef<GridPreview | null>(null);
  const widgetsRef = useRef(widgets);
  widgetsRef.current = widgets;

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(widgets));
  }, [widgets]);

  useEffect(() => {
    const detectFullscreen = () => {
      const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
      const screenHeight = window.screen.height || viewportHeight;
      setBrowserFullscreen(Boolean(document.fullscreenElement) || viewportHeight / screenHeight > 0.92);
    };
    detectFullscreen();
    window.addEventListener('resize', detectFullscreen);
    document.addEventListener('fullscreenchange', detectFullscreen);
    return () => {
      window.removeEventListener('resize', detectFullscreen);
      document.removeEventListener('fullscreenchange', detectFullscreen);
    };
  }, []);

  useEffect(() => {
    const onPointerMove = (event: PointerEvent) => {
      const interaction = interactionRef.current;
      const canvas = canvasRef.current;
      if (!interaction || !canvas) return;
      const rect = canvas.getBoundingClientRect();
      const cellWidth = (rect.width - (GRID_COLUMNS - 1) * GRID_GAP) / GRID_COLUMNS;
      const deltaX = Math.round((event.clientX - interaction.startClientX) / (cellWidth + GRID_GAP));
      const rowHeight = (rect.height - (GRID_ROWS - 1) * GRID_GAP) / GRID_ROWS;
      const deltaY = Math.round((event.clientY - interaction.startClientY) / (rowHeight + GRID_GAP));
      const currentWidget = widgetsRef.current.find((widget) => widget.id === interaction.id);
      if (!currentWidget) return;
      const currentX = currentWidget.gridX ?? interaction.startGridX;
      const currentY = currentWidget.gridY ?? interaction.startGridY;
      const currentW = currentWidget.gridW ?? interaction.startGridW;
      const currentH = currentWidget.gridH ?? interaction.startGridH;
      const placement = interaction.kind === 'drag'
        ? {
            gridX: clamp(interaction.startGridX + deltaX, 0, GRID_COLUMNS - currentW),
            gridY: clamp(interaction.startGridY + deltaY, 0, GRID_ROWS - currentH),
            gridW: currentW,
            gridH: currentH,
          }
        : {
            gridX: currentX,
            gridY: currentY,
            gridW: clamp(interaction.startGridW + deltaX, MIN_WIDGET_WIDTH, GRID_COLUMNS - currentX),
            gridH: clamp(interaction.startGridH + deltaY, MIN_WIDGET_HEIGHT, GRID_ROWS - currentY),
          };
      const invalid = widgetsRef.current.some((widget) => {
        if (widget.id === interaction.id) return false;
        const x = widget.gridX ?? 0;
        const y = widget.gridY ?? 0;
        const w = widget.gridW ?? 6;
        const h = widget.gridH ?? 4;
        return placement.gridX < x + w && placement.gridX + placement.gridW > x && placement.gridY < y + h && placement.gridY + placement.gridH > y;
      });
      const nextPreview = { id: interaction.id, ...placement, invalid };
      previewRef.current = nextPreview;
      setGridPreview(nextPreview);
    };
    const onPointerUp = () => {
      const interaction = interactionRef.current;
      const preview = previewRef.current;
      if (interaction && preview && !preview.invalid) {
        setWidgets((previous) => previous.map((widget) => widget.id === interaction.id
          ? { ...widget, gridX: preview.gridX, gridY: preview.gridY, gridW: preview.gridW, gridH: preview.gridH }
          : widget));
      }
      interactionRef.current = null;
      previewRef.current = null;
      setGridPreview(null);
      setActiveWidgetId(null);
      document.body.style.userSelect = '';
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, []);

  const beginInteraction = (event: React.PointerEvent, widget: CustomWidget, kind: 'drag' | 'resize') => {
    if (!editMode) return;
    event.preventDefault();
    event.stopPropagation();
    setActiveWidgetId(widget.id);
    interactionRef.current = {
      id: widget.id,
      kind,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startGridX: widget.gridX ?? 0,
      startGridY: widget.gridY ?? 0,
      startGridW: widget.gridW ?? 6,
      startGridH: widget.gridH ?? 4,
    };
    const initialPreview = {
      id: widget.id,
      gridX: widget.gridX ?? 0,
      gridY: widget.gridY ?? 0,
      gridW: widget.gridW ?? 6,
      gridH: widget.gridH ?? 4,
      invalid: false,
    };
    previewRef.current = initialPreview;
    setGridPreview(initialPreview);
    document.body.style.userSelect = 'none';
  };

  const addWidget = (item: { type: WidgetType; title: string; subtitle?: string }) => {
    setWidgets((prev) => {
      const position = findOpenGridPosition(prev);
      return [...prev, {
          id: `w-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          type: item.type,
          title: item.title.toUpperCase(),
          subtitle: item.subtitle?.toUpperCase(),
          ...position,
        }];
    });
    setShowAddModal(false);
  };

  const addCustomStream = () => {
    if (!streamInput.trim()) return;
    setWidgets((prev) => {
      const position = findOpenGridPosition(prev);
      return [...prev, {
          id: `w-stream-${Date.now()}`,
          type: 'stream',
          title: (streamName.trim() || 'CUSTOM LIVE STREAM').toUpperCase(),
          streamUrl: streamInput.trim(),
          ...position,
        }];
    });
    setStreamInput('');
    setStreamName('');
    setShowAddModal(false);
  };

  const removeWidget = (id: string) => {
    setWidgets((prev) => prev.filter((w) => w.id !== id));
  };

  const chartVariantMap: Record<string, ChartVariant> = {
    chart_altitude: 'altitude',
    chart_speed: 'speed',
    chart_vertical_accel: 'vertical_accel',
    chart_downrange: 'downrange',
    chart_dyn_pressure: 'dyn_pressure',
    chart_apogee_perigee: 'apogee_perigee',
    chart_heating: 'heating',
    chart_fpa_heading: 'fpa_heading',
    chart_observer_range: 'observer_range',
  };

  return (
      <div className="relative min-h-[540px] flex flex-col bg-black">
      {/* Top Action Bar (Matches Stardash: EDIT LAYOUT or + ADD / CLEAR / DONE) */}
      <div className="flex items-center justify-between mb-2">
        <div className="text-[10px] font-mono text-zinc-500 uppercase tracking-wider">
          {editMode ? 'CUSTOM GRID EDIT MODE — ADD OR REMOVE MODULES' : 'CUSTOM MISSION LAYOUT'}
        </div>
        <div className="flex items-center gap-1.5">
          {editMode ? (
            <>
              <button
                onClick={() => setShowAddModal(true)}
                className="px-2.5 py-1 bg-[#040507] border border-[#1A1C22] hover:border-cyan-500 text-zinc-200 text-[10px] font-mono flex items-center gap-1 rounded-sm"
              >
                <Plus className="w-3 h-3" /> ADD
              </button>
              <button
                onClick={() => setWidgets([])}
                className="px-2.5 py-1 bg-[#040507] border border-[#1A1C22] hover:border-rose-500 text-zinc-300 text-[10px] font-mono flex items-center gap-1 rounded-sm"
              >
                <Trash2 className="w-3 h-3" /> CLEAR
              </button>
              <button
                onClick={() => setEditMode(false)}
                className="px-3 py-1 bg-white text-black font-bold text-[10px] font-mono rounded-sm"
              >
                ✓ DONE
              </button>
            </>
          ) : (
            <button
              onClick={() => setEditMode(true)}
              className="px-2.5 py-1 bg-[#040507] border border-[#1A1C22] hover:border-zinc-500 text-zinc-300 text-[10px] font-mono flex items-center gap-1.5 rounded-sm"
            >
              <LayoutGrid className="w-3 h-3" /> EDIT LAYOUT
            </button>
          )}
        </div>
      </div>

      {/* Bounded mission canvas. Widgets snap to this 12 x 12 grid only in CUSTOM. */}
      {widgets.length === 0 ? (
        <div className="flex-1 stardash-dashed-bg border border-dashed border-[#1A1C22] flex flex-col items-center justify-center p-10 text-center">
          <p className="text-xs font-mono text-zinc-400 mb-3">CUSTOM WORKSPACE IS EMPTY</p>
          <div className="flex gap-2">
            <button
              onClick={() => setShowAddModal(true)}
              className="px-3 py-1.5 bg-cyan-500/15 border border-cyan-500 text-cyan-300 text-xs font-mono rounded-sm"
            >
              + ADD A WIDGET
            </button>
            <button
              onClick={() => setWidgets(normalizeWidgets(DEFAULT_WIDGETS))}
              className="px-3 py-1.5 bg-[#040507] border border-[#1A1C22] text-zinc-300 text-xs font-mono rounded-sm"
            >
              RESTORE DEFAULT
            </button>
          </div>
        </div>
      ) : (
        <div
          ref={canvasRef}
          className="relative overflow-hidden border border-[#1A1C22] bg-[#000000]"
          style={{ height: browserFullscreen ? 'calc(100vh - 180px)' : GRID_ROWS * GRID_ROW_HEIGHT + (GRID_ROWS - 1) * GRID_GAP }}
        >
          <div
            className="absolute inset-0 grid pointer-events-none"
            style={{
              gridTemplateColumns: `repeat(${GRID_COLUMNS}, minmax(0, 1fr))`,
              gridTemplateRows: browserFullscreen ? `repeat(${GRID_ROWS}, minmax(0, 1fr))` : `repeat(${GRID_ROWS}, ${GRID_ROW_HEIGHT}px)`,
              gap: GRID_GAP,
            }}
          >
            {Array.from({ length: GRID_COLUMNS * GRID_ROWS }, (_, index) => (
              <div key={index} className="border border-dashed border-[#151820]/80" />
            ))}
          </div>
          <div
            className="absolute inset-0 z-10 grid"
            style={{
              gridTemplateColumns: `repeat(${GRID_COLUMNS}, minmax(0, 1fr))`,
              gridTemplateRows: browserFullscreen ? `repeat(${GRID_ROWS}, minmax(0, 1fr))` : `repeat(${GRID_ROWS}, ${GRID_ROW_HEIGHT}px)`,
              gap: GRID_GAP,
            }}
          >
          {widgets.map((w) => {
            const gridX = w.gridX ?? 0;
            const gridY = w.gridY ?? 0;
            const gridW = w.gridW ?? 6;
            const gridH = w.gridH ?? 4;
            return (
          <div
            key={w.id}
            className={`relative group min-w-0 min-h-0 overflow-hidden ${editMode ? 'cursor-move' : ''} ${activeWidgetId === w.id ? 'opacity-20 pointer-events-none' : ''}`}
            style={{ gridColumn: `${gridX + 1} / span ${gridW}`, gridRow: `${gridY + 1} / span ${gridH}` }}
            onPointerDown={(event) => {
              const target = event.target as HTMLElement;
              if (target.closest('button, a, iframe, input')) return;
              beginInteraction(event, w, 'drag');
            }}
          >
            {editMode && (
              <button
                onClick={() => removeWidget(w.id)}
                className="absolute top-1.5 right-1.5 z-30 bg-rose-600/90 hover:bg-rose-500 text-white p-1 rounded-sm shadow"
                title="Remove Widget"
              >
                <X className="w-3 h-3" />
              </button>
            )}

            {editMode && (
              <div
                role="button"
                aria-label="Resize widget"
                onPointerDown={(event) => beginInteraction(event, w, 'resize')}
                className="absolute bottom-0.5 right-0.5 z-30 w-3 h-3 border-r-2 border-b-2 border-cyan-400 cursor-se-resize"
              />
            )}

            {w.type === 'globe' && (
              <GlobeAndMap
                lat={lat}
                lon={lon}
                altKm={altKm}
                footprintKm={footprintKm}
                track={track}
                observer={observer}
                defaultMode="3D"
                heightClass="h-full"
              />
            )}

            {w.type === 'stream' && (
              <div className="bg-[#040507] border border-[#1A1C22] rounded-sm overflow-hidden h-full flex flex-col">
                <div className="px-2.5 py-1.5 border-b border-[#1A1C22] flex items-center justify-between text-[11px] font-semibold tracking-wider text-zinc-200">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                    {w.title}
                  </span>
                  <span className="text-[9px] font-mono text-zinc-500">LIVE EMBED</span>
                </div>
                <div className="flex-1 bg-black relative">
                  {(() => {
                    const parsed = parseStreamEmbedUrl(w.streamUrl || '');
                    if (parsed.kind === 'youtube') {
                      return (
                        <iframe
                          src={parsed.embedUrl}
                          title={w.title}
                          className="w-full h-full border-0"
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                          allowFullScreen
                        />
                      );
                    }
                    return (
                      <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center">
                        <p className="text-xs font-mono text-zinc-300 mb-2">EXTERNAL STREAM LINK</p>
                        <a
                          href={parsed.embedUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="px-3 py-1.5 bg-white text-black text-xs font-bold rounded-full"
                        >
                          Watch on X / External ↗
                        </a>
                      </div>
                    );
                  })()}
                </div>
              </div>
            )}

            {chartVariantMap[w.type] && (
              <div className="h-full min-h-0">
                <TelemetryChart
                  title={w.title}
                  subtitle={w.subtitle}
                  variant={chartVariantMap[w.type]}
                  data={telemetry}
                  height="full"
                />
              </div>
            )}
          </div>
            );
          })}
          {gridPreview && (
            <div
              className={`z-40 border-2 border-dashed flex items-center justify-center font-mono text-[10px] uppercase tracking-wider pointer-events-none ${
                gridPreview.invalid
                  ? 'border-rose-500 bg-rose-500/25 text-rose-300'
                  : 'border-cyan-400 bg-cyan-400/10 text-cyan-300'
              }`}
              style={{
                gridColumn: `${gridPreview.gridX + 1} / span ${gridPreview.gridW}`,
                gridRow: `${gridPreview.gridY + 1} / span ${gridPreview.gridH}`,
              }}
            >
              {gridPreview.invalid ? 'OVERLAP — DROP BLOCKED' : 'DROP MODULE'}
            </div>
          )}
          </div>
        </div>
      )}

      {/* ADD A WIDGET MODAL (Matches Stardash Screenshot) */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-[#07080A] border border-[#1A1C22] shadow-2xl rounded-sm overflow-hidden">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#1A1C22]">
              <h3 className="text-xs font-mono font-bold tracking-[0.15em] text-zinc-100 uppercase">
                ADD A WIDGET
              </h3>
              <button onClick={() => setShowAddModal(false)} className="text-zinc-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Charts Catalog */}
            <div className="p-4 max-h-[60vh] overflow-y-auto">
              <div className="text-[10px] font-mono text-zinc-500 uppercase tracking-widest mb-2">
                CHARTS & MODULES
              </div>
              <div className="space-y-2">
                {CATALOG_ITEMS.map((item) => (
                  <button
                    key={item.type}
                    onClick={() => addWidget(item)}
                    className="w-full text-left px-3 py-2.5 bg-[#040507] border border-[#1A1C22] hover:border-zinc-300 transition-colors flex items-center gap-3 rounded-sm"
                  >
                    <div className="p-1.5 bg-[#030406] border border-[#1A1C22] rounded-sm">{item.icon}</div>
                    <div>
                      <div className="text-xs font-semibold text-zinc-100">{item.title}</div>
                      <div className="text-[10px] font-mono text-zinc-500">{item.subtitle}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Add Your Own Stream */}
            <div className="p-4 border-t border-[#1A1C22] bg-[#040406]">
              <div className="text-[10px] font-mono text-zinc-500 uppercase tracking-widest mb-2">
                ADD YOUR OWN STREAM
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={streamInput}
                  onChange={(e) => setStreamInput(e.target.value)}
                  placeholder="YouTube or X link"
                  className="flex-1 bg-[#000000] border border-[#1A1C22] focus:border-cyan-500 outline-none px-2.5 py-1.5 text-xs font-mono text-zinc-200 rounded-sm"
                />
                <input
                  type="text"
                  value={streamName}
                  onChange={(e) => setStreamName(e.target.value)}
                  placeholder="Name (optional)"
                  className="w-full sm:w-36 bg-[#000000] border border-[#1A1C22] focus:border-cyan-500 outline-none px-2.5 py-1.5 text-xs font-mono text-zinc-200 rounded-sm"
                />
                <button
                  onClick={addCustomStream}
                  className="px-4 py-1.5 bg-[#040507] border border-[#1A1C22] hover:border-cyan-400 text-xs font-mono font-bold text-zinc-200 rounded-sm"
                >
                  ADD
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
