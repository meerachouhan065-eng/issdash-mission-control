import React, { useEffect, useRef, useState } from 'react';
import {
  Compass,
  Crosshair,
  Globe2,
  Info,
  Keyboard,
  Map as MapIcon,
  Cloud,
  Maximize2,
  Minimize2,
  PlaySquare,
  RotateCcw,
  Satellite,
  Target,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { GlobeAndMap } from './GlobeAndMap';
import { MissionToolButton } from './MissionToolButton';
import {
  ObserverGeometry,
  ObserverLocation,
  OrbitalState,
  TelemetryPoint,
  ThermosphereData,
  TrackPoint,
} from '../types/iss';

interface TrajectoryViewProps {
  now: Date;
  orbital: OrbitalState | null;
  geometry: ObserverGeometry | null;
  thermo: ThermosphereData | null;
  latest: TelemetryPoint | undefined;
  track: TrackPoint[];
  observer: ObserverLocation;
}

const TRAJECTORY_PREFERENCES_KEY = 'issdash_trajectory_settings';
type TrajectoryPreferences = {
  mode?: '2D' | '3D';
  followIss?: boolean;
  showOverlay?: boolean;
  showWeatherOverlay?: boolean;
  showPip?: boolean;
  mapZoom?: number;
  mapStyle?: 'voyager' | 'satellite';
};

function readTrajectoryPreferences(): TrajectoryPreferences {
  if (typeof window === 'undefined') return {};
  try {
    return JSON.parse(window.localStorage.getItem(TRAJECTORY_PREFERENCES_KEY) || '{}') as TrajectoryPreferences;
  } catch {
    return {};
  }
}

export const TrajectoryView: React.FC<TrajectoryViewProps> = ({
  now,
  orbital,
  geometry,
  thermo,
  latest,
  track,
  observer,
}) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const initialTrajectoryPreferences = readTrajectoryPreferences();
  const [mode, setMode] = useState<'2D' | '3D'>(initialTrajectoryPreferences.mode || '2D');
  const [followIss, setFollowIss] = useState(initialTrajectoryPreferences.followIss || false);
  const [showOverlay, setShowOverlay] = useState(initialTrajectoryPreferences.showOverlay || false);
  const [showWeatherOverlay, setShowWeatherOverlay] = useState(initialTrajectoryPreferences.showWeatherOverlay || false);
  const [showPip, setShowPip] = useState(initialTrajectoryPreferences.showPip || false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [mapZoom, setMapZoom] = useState(initialTrajectoryPreferences.mapZoom || 2);
  const [resetToken, setResetToken] = useState(0);
  const [mapStyle, setMapStyle] = useState<'voyager' | 'satellite'>(initialTrajectoryPreferences.mapStyle || 'satellite');

  useEffect(() => {
    try {
      window.localStorage.setItem(TRAJECTORY_PREFERENCES_KEY, JSON.stringify({
        mode,
        followIss,
        showOverlay,
        showWeatherOverlay,
        showPip,
        mapZoom,
        mapStyle,
      } satisfies TrajectoryPreferences));
    } catch {
      // Keep trajectory controls functional when storage is unavailable.
    }
  }, [mode, followIss, showOverlay, showWeatherOverlay, showPip, mapZoom, mapStyle]);

  const resetView = () => {
    setMapZoom(2);
    setFollowIss(false);
    setResetToken((value) => value + 1);
  };

  const focusIss = () => {
    if (mode === '2D') {
      setMapZoom(4);
      setFollowIss(true);
      setResetToken((value) => value + 1);
    } else {
      setFollowIss((value) => !value);
    }
  };

  const toggleFullscreen = async () => {
    if (!rootRef.current) return;
    if (!document.fullscreenElement) {
      await rootRef.current.requestFullscreen?.();
      setIsFullscreen(true);
    } else {
      await document.exitFullscreen?.();
      setIsFullscreen(false);
    }
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === '2') setMode('2D');
      if (event.key === '3') setMode('3D');
      if (event.key === ' ') { event.preventDefault(); setFollowIss((value) => !value); }
      if (event.key.toLowerCase() === 'r') setMapZoom(2);
      if (event.key.toLowerCase() === 'v') setShowOverlay((value) => !value);
      if (event.key.toLowerCase() === 'o') setShowPip((value) => !value);
      if (event.key.toLowerCase() === 'f') void toggleFullscreen();
      if (event.key === '?') setShowShortcuts((value) => !value);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const progress = Math.max(0, Math.min(100, orbital?.orbitProgressPct ?? 45));
  const phase = thermo?.regime === 'ECLIPSED' ? 'ORBIT (ECLIPSE)' : 'ORBIT (SUNLIT)';

  return (
    <div ref={rootRef} className="relative isolate h-full min-h-0 flex flex-col bg-black">
      <div className="relative flex-1 min-h-0 overflow-hidden">
        <GlobeAndMap
          lat={geometry?.subpointLat ?? 0}
          lon={geometry?.subpointLon ?? 0}
          altKm={latest?.altitudeKm ?? 418}
          footprintKm={geometry?.footprintRadiusKm ?? 1000}
          track={track}
          observer={observer}
          defaultMode="2D"
          controlledMode={mode}
          onModeChange={setMode}
          controlledLockIss={followIss}
          onLockIssChange={setFollowIss}
          showToolbar={false}
          showOverlay={showOverlay}
          mapZoom={mapZoom}
          mapStyle={mapStyle}
          resetToken={resetToken}
          headingDeg={latest?.headingDeg ?? 0}
          showWeatherOverlay={showWeatherOverlay}
          heightClass="h-full"
        />

        <div className="absolute right-3 top-3 z-[1000] w-56 bg-[#040507]/95 border border-[#1A1C22] p-2.5 font-mono text-[10px] tabular-nums shadow-2xl">
          <div className="flex items-center justify-between border-b border-[#111317] pb-1.5 mb-1.5">
            <span className="font-display text-[12px] tracking-wider text-white">TRAJECTORY</span>
            <span className="text-emerald-400">LIVE</span>
          </div>
          <div className="flex justify-between py-1 border-b border-[#111317]"><span className="text-zinc-500">PHASE</span><span className="text-emerald-400">{phase}</span></div>
          <div className="flex justify-between py-1 border-b border-[#111317]"><span className="text-zinc-500">SPEED</span><span className="text-zinc-100">{Math.round(latest?.speedKmh ?? 27580).toLocaleString()} km/h</span></div>
          <div className="flex justify-between py-1 border-b border-[#111317]"><span className="text-zinc-500">ALTITUDE</span><span className="text-zinc-100">{(latest?.altitudeKm ?? 418).toFixed(1)} km</span></div>
          <div className="flex justify-between py-1 border-b border-[#111317]"><span className="text-zinc-500">INCLINATION</span><span className="text-zinc-100">{(orbital?.inclinationDeg ?? 51.64).toFixed(2)} deg</span></div>
          <div className="flex justify-between py-1 border-b border-[#111317]"><span className="text-zinc-500">DOWNRANGE</span><span className="text-zinc-100">{Math.round(latest?.downrangeM ?? 417000).toLocaleString()} m</span></div>
          <div className="flex justify-between pt-1"><span className="text-zinc-500">TO OBSERVER</span><span className="text-cyan-300">{(geometry?.slantRangeKm ?? 0).toFixed(0)} km</span></div>
        </div>

        {showPip && (
          <div className="absolute left-3 bottom-3 z-[1000] w-64 h-36 bg-black border border-[#1A1C22] shadow-2xl">
            <div className="h-6 px-2 flex items-center justify-between border-b border-[#1A1C22] text-[9px] font-mono text-zinc-300"><span>NASA ISS LIVE</span><button onClick={() => setShowPip(false)}><X className="w-3 h-3" /></button></div>
            <iframe className="w-full h-[calc(100%-24px)]" title="NASA ISS live video" src="https://www.youtube.com/embed/1NnJYU17ulc?autoplay=0&mute=1" allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen />
          </div>
        )}

        {showShortcuts && (
          <div className="absolute inset-0 z-30 bg-black/70 flex items-center justify-center">
            <div className="w-72 bg-[#040507] border border-[#1A1C22] p-4 font-mono text-[10px]">
              <div className="flex items-center justify-between mb-3 text-white"><span className="font-display text-sm tracking-wider">KEYBOARD SHORTCUTS</span><button onClick={() => setShowShortcuts(false)}><X className="w-4 h-4" /></button></div>
              <div className="grid grid-cols-2 gap-y-2 text-zinc-400"><span>2 / 3</span><span>Switch 2D / 3D</span><span>SPACE</span><span>Follow ISS</span><span>R</span><span>Reset view</span><span>V</span><span>SAA / stations</span><span>O</span><span>NASA picture-in-picture</span><span>F</span><span>Fullscreen</span><span>?</span><span>Show this panel</span></div>
            </div>
          </div>
        )}
      </div>

      <div className="h-10 shrink-0 bg-black border-t border-[#1A1C22] flex items-center justify-between px-2 font-mono tabular-nums">
        <div className="flex items-center gap-3 min-w-[300px]">
          <span className="text-[20px] leading-none font-semibold text-white">{now.toISOString().substring(11, 19)}Z</span>
          <div className="w-44"><div className="flex justify-between text-[9px] text-zinc-500"><span>◂ ORBIT #{orbital?.orbitNumber ?? 48912}</span><span>{progress}% · {(orbital?.periodMin ?? 92.9).toFixed(1)}m</span></div><div className="h-[2px] bg-[#1A1C22] mt-1"><div className="h-full bg-white" style={{ width: `${progress}%` }} /></div></div>
        </div>
        <div className="flex items-center h-full border-l border-[#1A1C22]">
          <MissionToolButton active={followIss} onClick={focusIss} title={mode === '2D' ? 'Zoom and focus ISS' : 'Focus / track ISS'}><Crosshair className="w-4 h-4" /></MissionToolButton>
          <MissionToolButton onClick={resetView} title="Reset to default map/globe view"><Globe2 className="w-4 h-4" /></MissionToolButton>
          {mode === '2D' ? <><MissionToolButton onClick={() => setMapZoom((value) => Math.max(2, value - 1))} title="Zoom out"><ZoomOut className="w-4 h-4" /></MissionToolButton><MissionToolButton onClick={() => setMapZoom((value) => Math.min(8, value + 1))} title="Zoom in"><ZoomIn className="w-4 h-4" /></MissionToolButton></> : <><MissionToolButton active={showOverlay} onClick={() => setShowOverlay((value) => !value)} title="Visibility footprint"><Target className="w-4 h-4" /></MissionToolButton><MissionToolButton title="Sunlight"><Compass className="w-4 h-4" /></MissionToolButton></>}
          <MissionToolButton active={mode === '2D'} onClick={() => setMode('2D')}>2D</MissionToolButton><MissionToolButton active={mode === '3D'} onClick={() => setMode('3D')}>3D</MissionToolButton>
          {mode === '2D' && <MissionToolButton active={mapStyle === 'satellite'} onClick={() => setMapStyle((value) => value === 'satellite' ? 'voyager' : 'satellite')} title="Toggle satellite map"><Satellite className="w-4 h-4" /></MissionToolButton>}
          <MissionToolButton active={showPip} onClick={() => setShowPip((value) => !value)} title="NASA ISS video"><PlaySquare className="w-4 h-4" /></MissionToolButton>
          <MissionToolButton active={showOverlay} onClick={() => setShowOverlay((value) => !value)} title="SAA and ground stations"><MapIcon className="w-4 h-4" /></MissionToolButton>
          <MissionToolButton active={showWeatherOverlay} onClick={() => setShowWeatherOverlay((value) => !value)} title="OpenWeather clouds and precipitation"><Cloud className="w-4 h-4" /></MissionToolButton>
          <MissionToolButton onClick={() => setShowShortcuts(true)} title="Keyboard shortcuts"><Keyboard className="w-4 h-4" /></MissionToolButton>
          <MissionToolButton onClick={resetView} title="Reset"><RotateCcw className="w-4 h-4" /></MissionToolButton>
          <MissionToolButton onClick={() => void toggleFullscreen()} title="Fullscreen">{isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}</MissionToolButton>
        </div>
      </div>
    </div>
  );
};
