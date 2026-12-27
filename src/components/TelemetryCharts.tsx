import React, { useEffect, useState } from 'react';
import { TelemetryPoint } from '../types/iss';

type TimeRange = 'ALL' | '24h' | '12h' | '6h' | '2h' | '1h' | '30m';
const TIME_RANGES: TimeRange[] = ['ALL', '24h', '12h', '6h', '2h', '1h', '30m'];
const RANGE_MINUTES: Record<TimeRange, number | null> = { ALL: null, '24h': 1440, '12h': 720, '6h': 360, '2h': 120, '1h': 60, '30m': 30 };
const CHART_PREFERENCES_KEY = 'issdash_chart_settings';

function readChartPreferences(): { timeMode?: 'MET' | 'UTC'; timeRange?: TimeRange } {
  if (typeof window === 'undefined') return {};
  try {
    return JSON.parse(window.localStorage.getItem(CHART_PREFERENCES_KEY) || '{}');
  } catch {
    return {};
  }
}

export type ChartVariant =
  | 'altitude'
  | 'speed'
  | 'vertical_accel'
  | 'downrange'
  | 'apogee_perigee'
  | 'heating'
  | 'fpa_heading'
  | 'dyn_pressure'
  | 'observer_range'
  | 'energy'
  | 'cross_slant'
  | 'profile_alt_speed';

interface TelemetryChartProps {
  title: string;
  subtitle?: string;
  variant: ChartVariant;
  data: TelemetryPoint[];
  height?: number | 'full';
}

export const TelemetryChart: React.FC<TelemetryChartProps> = ({
  title,
  subtitle,
  variant,
  data,
  height = 200,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const initialChartPreferences = readChartPreferences();
  const [timeMode, setTimeMode] = useState<'MET' | 'UTC'>(initialChartPreferences.timeMode || 'UTC');
  const [timeRange, setTimeRange] = useState<TimeRange>(initialChartPreferences.timeRange || 'ALL');

  useEffect(() => {
    try {
      window.localStorage.setItem(CHART_PREFERENCES_KEY, JSON.stringify({ timeMode, timeRange }));
    } catch {
      // Charts remain usable if browser storage is unavailable.
    }
  }, [timeMode, timeRange]);

  if (!data || data.length < 2) {
    return (
      <div className="h-full bg-[#040507] border border-[#1A1C22] rounded-sm p-3 flex items-center justify-center text-xs font-mono text-zinc-500" style={height === 'full' ? undefined : { height }}>
        BUFFERING TELEMETRY...
      </div>
    );
  }

  const width = 560;
  const padL = 44;
  const padR = 44;
  const padT = 18;
  const padB = 26;
  const plotW = width - padL - padR;
  const chartHeight = height === 'full' ? 320 : height;
  const plotH = chartHeight - padT - padB;
  const latestTimestamp = data[data.length - 1].timestamp;
  const rangeMinutes = RANGE_MINUTES[timeRange];
  const chartData = rangeMinutes === null
    ? data
    : data.filter((point) => point.timestamp >= latestTimestamp - rangeMinutes * 60_000);
  const visibleData = chartData.length >= 2 ? chartData : data.slice(-2);

  let primaryColor = '#3d8bff';
  let secondaryColor = '#ff7a29';
  let primaryLabel = '';
  let secondaryLabel = '';

  const getSeries = (): { s1: number[]; s2?: number[] } => {
    switch (variant) {
      case 'altitude':
        primaryColor = '#3d8bff';
        primaryLabel = 'ALTITUDE (KM)';
        return { s1: visibleData.map((d) => d.altitudeKm) };
      case 'speed':
        primaryColor = '#ff7a29';
        primaryLabel = 'SPEED (KM/H)';
        return { s1: visibleData.map((d) => d.speedKmh) };
      case 'vertical_accel':
        primaryColor = '#2ec46b';
        secondaryColor = '#ff4d6a';
        primaryLabel = 'V-SPEED (M/S)';
        secondaryLabel = 'ACCEL (G)';
        return { s1: visibleData.map((d) => d.verticalSpeedMs), s2: visibleData.map((d) => d.accelG) };
      case 'downrange':
        primaryColor = '#3d8bff';
        primaryLabel = 'DOWNRANGE (M)';
        return { s1: visibleData.map((d) => d.downrangeM) };
      case 'apogee_perigee':
        primaryColor = '#3d8bff';
        secondaryColor = '#ff4d6a';
        primaryLabel = 'APOGEE (KM)';
        secondaryLabel = 'PERIGEE (KM)';
        return { s1: visibleData.map((d) => d.altitudeKm), s2: visibleData.map((d) => d.perigeeKm) };
      case 'heating':
        primaryColor = '#ff4d6a';
        secondaryColor = '#2ec46b';
        primaryLabel = 'SOLAR FLUX (W/M²)';
        secondaryLabel = 'HULL TEMP (°C)';
        return { s1: visibleData.map((d) => d.solarHeatWm2), s2: visibleData.map((d) => d.hullTempC) };
      case 'fpa_heading':
        primaryColor = '#2ec46b';
        secondaryColor = '#af4dff';
        primaryLabel = 'FPA (DEG)';
        secondaryLabel = 'HEADING (TRUE)';
        return { s1: visibleData.map((d) => d.fpaDeg), s2: visibleData.map((d) => d.headingDeg) };
      case 'dyn_pressure':
        primaryColor = '#3d8bff';
        secondaryColor = '#af4dff';
        primaryLabel = 'DRAG Q (μPA)';
        secondaryLabel = 'MACH';
        return { s1: visibleData.map((d) => d.dynPressKpa * 1e6), s2: visibleData.map((d) => d.mach) };
      case 'observer_range':
        primaryColor = '#3d8bff';
        secondaryColor = '#2ec46b';
        primaryLabel = 'SLANT RANGE (KM)';
        secondaryLabel = 'ELEVATION (DEG)';
        return { s1: visibleData.map((d) => d.slantRangeKm), s2: visibleData.map((d) => d.elevationDeg) };
      case 'energy':
        primaryColor = '#ff7a29';
        primaryLabel = 'ENERGY (MJ/KG)';
        return { s1: visibleData.map((d) => d.specificEnergy) };
      case 'cross_slant':
        primaryColor = '#3d8bff';
        secondaryColor = '#ff4d6a';
        primaryLabel = 'CROSS-RANGE (KM)';
        secondaryLabel = 'SLANT (KM)';
        return { s1: visibleData.map((d) => d.crossRangeKm), s2: visibleData.map((d) => d.slantRangeKm) };
      case 'profile_alt_speed':
        primaryColor = '#3d8bff';
        primaryLabel = 'ALT (KM) VS VEL';
        return { s1: visibleData.map((d) => d.altitudeKm) };
    }
  };

  const { s1, s2 } = getSeries();

  const min1 = Math.min(...s1);
  const max1 = Math.max(...s1);
  const span1 = max1 - min1 || 1;
  const yMin1 = min1 - span1 * 0.12;
  const yMax1 = max1 + span1 * 0.12;

  const min2 = s2 ? Math.min(...s2) : 0;
  const max2 = s2 ? Math.max(...s2) : 1;
  const span2 = max2 - min2 || 1;
  const yMin2 = min2 - span2 * 0.12;
  const yMax2 = max2 + span2 * 0.12;

  const toX = (i: number) => padL + (i / (visibleData.length - 1)) * plotW;
  const toY1 = (v: number) => padT + plotH - ((v - yMin1) / (yMax1 - yMin1)) * plotH;
  const toY2 = (v: number) => padT + plotH - ((v - yMin2) / (yMax2 - yMin2)) * plotH;

  const path1 = s1.map((v, i) => `${i === 0 ? 'M' : 'L'}${toX(i).toFixed(1)},${toY1(v).toFixed(1)}`).join(' ');
  const path2 = s2
    ? s2.map((v, i) => `${i === 0 ? 'M' : 'L'}${toX(i).toFixed(1)},${toY2(v).toFixed(1)}`).join(' ')
    : '';

  const formatVal = (v: number) => {
    if (Math.abs(v) >= 1000) return `${(v / 1000).toFixed(1)}k`;
    if (Math.abs(v) < 1 && Math.abs(v) > 0) return v.toFixed(3);
    return v.toFixed(1);
  };

  const activeIdx = hoverIdx !== null ? Math.min(hoverIdx, visibleData.length - 1) : visibleData.length - 1;

  return (
    <div className="h-full bg-[#040507] border border-[#1A1C22] rounded-sm p-2.5 flex flex-col justify-between select-none">
      {/* Header */}
      <div className="flex items-start justify-between gap-2 mb-1 min-w-0">
        <div className="min-w-0 flex-1">
          <div className="font-display text-[11px] font-semibold tracking-wider text-zinc-200 uppercase flex items-center gap-2">
            <span>{title}</span>
            {subtitle && <span className="text-[9px] text-zinc-500 font-mono">{subtitle}</span>}
          </div>
          <div className="flex items-center gap-3 mt-0.5 text-[9px] font-mono">
            <span className="flex items-center gap-1" style={{ color: primaryColor }}>
              <span className="w-2 h-[2px] inline-block" style={{ backgroundColor: primaryColor }} />
              {primaryLabel}: {s1[activeIdx].toFixed(2)}
            </span>
            {s2 && (
              <span className="flex items-center gap-1" style={{ color: secondaryColor }}>
                <span className="w-2 h-[2px] inline-block" style={{ backgroundColor: secondaryColor }} />
                {secondaryLabel}: {s2[activeIdx].toFixed(2)}
              </span>
            )}
          </div>
        </div>
        <div className="shrink-0 flex items-center border border-[#1A1C22] rounded-sm overflow-hidden text-[8px] font-mono bg-[#010203]">
          {TIME_RANGES.map((range) => (
            <button key={range} onClick={() => { setTimeRange(range); setHoverIdx(null); }} className={`px-1 py-0.5 ${timeRange === range ? 'bg-zinc-200 text-black font-bold' : 'text-zinc-500 hover:text-white'}`}>
              {range}
            </button>
          ))}
        </div>
        <div className="shrink-0 flex border border-[#1A1C22] rounded-sm overflow-hidden text-[8px] font-mono bg-[#010203]">
          <button
            onClick={() => setTimeMode('MET')}
            className={`px-1.5 py-0.5 ${timeMode === 'MET' ? 'bg-zinc-200 text-black font-bold' : 'text-zinc-400 hover:text-white'}`}
          >
            MET
          </button>
          <button
            onClick={() => setTimeMode('UTC')}
            className={`px-1.5 py-0.5 ${timeMode === 'UTC' ? 'bg-zinc-200 text-black font-bold' : 'text-zinc-400 hover:text-white'}`}
          >
            UTC
          </button>
        </div>
      </div>

      {/* SVG Plot */}
      <div className="relative w-full flex-1 min-h-0 bg-[#010203]">
        <svg
          viewBox={`0 0 ${width} ${chartHeight}`}
          preserveAspectRatio="none"
          className="w-full h-full overflow-visible"
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const relX = ((e.clientX - rect.left) / rect.width) * width;
            const idx = Math.round(((relX - padL) / plotW) * (visibleData.length - 1));
            if (idx >= 0 && idx < visibleData.length) setHoverIdx(idx);
          }}
          onMouseLeave={() => setHoverIdx(null)}
        >
          <rect x="0" y="0" width={width} height={chartHeight} fill="#010203" />

          {/* Grid lines */}
          {[0, 0.25, 0.5, 0.75, 1].map((f, i) => {
            const y = padT + f * plotH;
            const val1 = yMax1 - f * (yMax1 - yMin1);
            const val2 = yMax2 - f * (yMax2 - yMin2);
            return (
              <g key={i}>
                <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#0F1116" strokeWidth="1" />
                <text x={padL - 5} y={y + 3} textAnchor="end" fill="#71717a" fontSize="9" fontFamily="JetBrains Mono">
                  {formatVal(val1)}
                </text>
                {s2 && (
                  <text x={width - padR + 5} y={y + 3} textAnchor="start" fill={secondaryColor} fontSize="9" fontFamily="JetBrains Mono" opacity="0.8">
                    {formatVal(val2)}
                  </text>
                )}
              </g>
            );
          })}

          {[0, 0.25, 0.5, 0.75, 1].map((f, i) => {
            const x = padL + f * plotW;
            const idx = Math.min(visibleData.length - 1, Math.floor(f * (visibleData.length - 1)));
            const ageMinutes = Math.round((visibleData[idx].timestamp - latestTimestamp) / 60000);
            const lbl =
              timeMode === 'UTC'
                ? `${new Date(visibleData[idx].timestamp).toISOString().substring(11, 16)}Z`
                : `T${ageMinutes >= 0 ? '+' : ''}${ageMinutes}m`;
            return (
              <g key={i}>
                <line x1={x} y1={padT} x2={x} y2={padT + plotH} stroke="#0F1116" strokeWidth="1" />
                <text x={x} y={chartHeight - 6} textAnchor="middle" fill="#71717a" fontSize="9" fontFamily="JetBrains Mono">
                  {lbl}
                </text>
              </g>
            );
          })}

          {/* Stardash orbital milestone annotations */}
          {[
            { x: padL + plotW * 0.12, label: 'ORBIT -1' },
            { x: padL + plotW * 0.38, label: 'PERIGEE PASS' },
            { x: padL + plotW * 0.67, label: 'MAX VELOCITY' },
            { x: padL + plotW * 0.94, label: 'LIVE LEO' },
          ].map((milestone) => (
            <g key={milestone.label}>
              <line x1={milestone.x} y1={padT} x2={milestone.x} y2={padT + plotH} stroke="#363A45" strokeDasharray="3 3" />
              <text x={milestone.x + 4} y={padT + 10} fill="#363A45" fontSize="8" fontFamily="JetBrains Mono">{milestone.label}</text>
            </g>
          ))}

          {/* Paths */}
          <path d={path1} fill="none" stroke={primaryColor} strokeWidth="2" />
          {s2 && <path d={path2} fill="none" stroke={secondaryColor} strokeWidth="1.6" strokeDasharray="4 2" />}

          {/* Active Cursor */}
          <line
            x1={toX(activeIdx)}
            y1={padT}
            x2={toX(activeIdx)}
            y2={padT + plotH}
            stroke="#a1a1aa"
            strokeWidth="1"
            strokeDasharray="2 2"
            opacity="0.6"
          />
          <circle cx={toX(activeIdx)} cy={toY1(s1[activeIdx])} r="3.5" fill={primaryColor} stroke="#000000" strokeWidth="1.5" />
          {s2 && (
            <circle cx={toX(activeIdx)} cy={toY2(s2[activeIdx])} r="3.5" fill={secondaryColor} stroke="#000000" strokeWidth="1.5" />
          )}
        </svg>
      </div>
    </div>
  );
};
