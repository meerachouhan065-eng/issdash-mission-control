import React, { useRef, useState } from 'react';
import {
  Cloud,
  Crosshair,
  Globe2,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  RotateCcw,
  Satellite,
  Target,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { GlobeAndMap } from './GlobeAndMap';
import { MissionToolButton } from './MissionToolButton';
import { ObserverLocation, TelemetryPoint, TrackPoint } from '../types/iss';

interface GroundTrackViewProps {
  lat: number;
  lon: number;
  altKm: number;
  footprintKm: number;
  track: TrackPoint[];
  observer: ObserverLocation;
  latest: TelemetryPoint | undefined;
}

export const GroundTrackView: React.FC<GroundTrackViewProps> = ({ lat, lon, altKm, footprintKm, track, observer, latest }) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<'2D' | '3D'>('2D');
  const [followIss, setFollowIss] = useState(false);
  const [showOverlay, setShowOverlay] = useState(false);
  const [showWeatherOverlay, setShowWeatherOverlay] = useState(false);
  const [mapZoom, setMapZoom] = useState(2);
  const [mapStyle, setMapStyle] = useState<'voyager' | 'satellite'>('satellite');
  const [resetToken, setResetToken] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);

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

  return (
    <div ref={rootRef} className="relative isolate h-full min-h-0 flex flex-col bg-black">
      <div className="relative flex-1 min-h-0 overflow-hidden">
        <GlobeAndMap
          lat={lat}
          lon={lon}
          altKm={altKm}
          footprintKm={footprintKm}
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
        <div className="absolute right-3 top-3 z-[1000] bg-[#040507]/95 border border-[#1A1C22] px-2 py-1.5 font-mono text-[9px] text-zinc-300">
          <span className="text-white">GROUND TRACK</span><span className="text-zinc-600"> · </span><span className="text-cyan-300">{mode}</span>
          <span className="text-zinc-600"> · </span><span>{lat.toFixed(2)}°, {lon.toFixed(2)}°</span>
        </div>
        <div className="absolute right-0 bottom-0 z-[1100] flex items-center h-10 bg-black/95 border-t border-l border-[#1A1C22] font-mono tabular-nums shadow-2xl">
          <MissionToolButton active={followIss} onClick={focusIss} title="Focus / track ISS"><Crosshair className="w-4 h-4" /></MissionToolButton>
          <MissionToolButton onClick={resetView} title="Reset map / globe view"><Globe2 className="w-4 h-4" /></MissionToolButton>
          {mode === '2D' ? <>
            <MissionToolButton onClick={() => setMapZoom((value) => Math.max(1, value - 1))} title="Zoom out"><ZoomOut className="w-4 h-4" /></MissionToolButton>
            <MissionToolButton onClick={() => setMapZoom((value) => Math.min(8, value + 1))} title="Zoom in"><ZoomIn className="w-4 h-4" /></MissionToolButton>
          </> : <MissionToolButton active={showOverlay} onClick={() => setShowOverlay((value) => !value)} title="Visibility footprint"><Target className="w-4 h-4" /></MissionToolButton>}
          <MissionToolButton active={mode === '2D'} onClick={() => setMode('2D')}>2D</MissionToolButton>
          <MissionToolButton active={mode === '3D'} onClick={() => setMode('3D')}>3D</MissionToolButton>
          {mode === '2D' && <MissionToolButton active={mapStyle === 'satellite'} onClick={() => setMapStyle((value) => value === 'satellite' ? 'voyager' : 'satellite')} title="Toggle satellite map"><Satellite className="w-4 h-4" /></MissionToolButton>}
          <MissionToolButton active={showOverlay} onClick={() => setShowOverlay((value) => !value)} title="SAA and ground stations"><MapIcon className="w-4 h-4" /></MissionToolButton>
          <MissionToolButton active={showWeatherOverlay} onClick={() => setShowWeatherOverlay((value) => !value)} title="Weather overlay"><Cloud className="w-4 h-4" /></MissionToolButton>
          <MissionToolButton onClick={resetView} title="Reset"><RotateCcw className="w-4 h-4" /></MissionToolButton>
          <MissionToolButton onClick={() => void toggleFullscreen()} title="Fullscreen">{isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}</MissionToolButton>
        </div>
      </div>
    </div>
  );
};
