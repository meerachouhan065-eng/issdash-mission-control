import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Crosshair, Maximize2, Minimize2 } from 'lucide-react';
import { ObserverLocation, TrackPoint } from '../types/iss';
import { computeTerminatorPolygon } from '../services/issService';
import { getOpenWeatherTileUrl, getVoyagerTileUrl } from '../services/mapConfig';
const Cesium3DGlobe = React.lazy(() => import('./Cesium3DGlobe'));

interface GlobeAndMapProps {
  lat: number;
  lon: number;
  altKm: number;
  footprintKm: number;
  track: TrackPoint[];
  observer: ObserverLocation;
  defaultMode?: '2D' | '3D';
  heightClass?: string;
  controlledMode?: '2D' | '3D';
  onModeChange?: (mode: '2D' | '3D') => void;
  showToolbar?: boolean;
  showOverlay?: boolean;
  mapZoom?: number;
  controlledLockIss?: boolean;
  onLockIssChange?: (locked: boolean) => void;
  mapStyle?: 'voyager' | 'satellite';
  resetToken?: number;
  headingDeg?: number;
  showWeatherOverlay?: boolean;
}

export const GlobeAndMap: React.FC<GlobeAndMapProps> = ({
  lat,
  lon,
  altKm,
  footprintKm,
  track,
  observer,
  defaultMode = '3D',
  heightClass = 'h-[260px]',
  controlledMode,
  onModeChange,
  showToolbar = true,
  showOverlay = false,
  mapZoom = 2,
  controlledLockIss,
  onLockIssChange,
  mapStyle = 'satellite',
  resetToken = 0,
  headingDeg = 0,
  showWeatherOverlay = false,
}) => {
  const [localMode, setLocalMode] = useState<'2D' | '3D'>(defaultMode);
  const [localLockIss, setLocalLockIss] = useState(false);
  const mode = controlledMode ?? localMode;
  const lockIss = controlledLockIss ?? localLockIss;
  const changeMode = (next: '2D' | '3D') => {
    setLocalMode(next);
    onModeChange?.(next);
  };
  const changeLockIss = (next: boolean) => {
    setLocalLockIss(next);
    onLockIssChange?.(next);
  };
  const [expanded, setExpanded] = useState(false);

  return (
    <div
      className={`bg-[#040507] border border-[#1A1C22] rounded-sm flex flex-col overflow-hidden ${
        expanded ? 'fixed inset-4 z-50 h-auto' : heightClass
      }`}
    >
      {/* Toolbar (Matches Stardash Globe Header) */}
      {showToolbar && <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-[#1A1C22] bg-[#040406] z-20">
        <div className="flex items-center gap-2">
          <span className="font-display text-[11px] font-semibold tracking-wider text-zinc-200 uppercase">
            {mode === '3D' ? 'GLOBE' : 'GROUND TRACK'}
          </span>
          <button
            onClick={() => changeLockIss(!lockIss)}
            className={`px-1.5 py-0.5 text-[10px] font-mono border rounded-sm flex items-center gap-1 ${
              lockIss
                ? 'border-cyan-500/60 text-cyan-400 bg-cyan-500/10'
                : 'border-[#1A1C22] text-zinc-400 hover:text-white'
            }`}
            title="Follow ISS"
          >
            <Crosshair className="w-3 h-3" />
            TRACK
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex border border-[#1A1C22] rounded-sm overflow-hidden text-[10px] font-mono">
            <button
              onClick={() => changeMode('2D')}
              className={`px-2 py-0.5 ${mode === '2D' ? 'bg-zinc-200 text-black font-bold' : 'text-zinc-400 hover:text-white'}`}
            >
              2D
            </button>
            <button
              onClick={() => changeMode('3D')}
              className={`px-2 py-0.5 ${mode === '3D' ? 'bg-zinc-200 text-black font-bold' : 'text-zinc-400 hover:text-white'}`}
            >
              3D
            </button>
          </div>
          <button
            onClick={() => setExpanded(!expanded)}
            className="p-1 border border-[#1A1C22] rounded-sm text-zinc-400 hover:text-white"
            title="Toggle Fullscreen"
          >
            {expanded ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
          </button>
        </div>
      </div>}

      {/* Viewport */}
      <div className="relative flex-1 w-full bg-[#030406]">
        {mode === '2D' ? (
          <Leaflet2DMap
            lat={lat}
            lon={lon}
            footprintKm={footprintKm}
            track={track}
            observer={observer}
            lockIss={lockIss}
            showOverlay={showOverlay}
            mapZoom={mapZoom}
            mapStyle={mapStyle}
            resetToken={resetToken}
            headingDeg={headingDeg}
            showWeatherOverlay={showWeatherOverlay}
          />
        ) : (
          <React.Suspense fallback={<div className="w-full h-full flex items-center justify-center bg-[#030406] text-[10px] font-mono text-zinc-500">INITIALIZING 3D GLOBE...</div>}>
            <Cesium3DGlobe
              lat={lat}
              lon={lon}
              altKm={altKm}
              footprintKm={footprintKm}
              track={track}
              observer={observer}
              lockIss={lockIss}
              showOverlay={showOverlay}
              resetToken={resetToken}
              mapStyle={mapStyle}
            />
          </React.Suspense>
        )}

        {/* Bottom Corner Coords Overlay */}
        <div className="absolute bottom-1.5 left-2 z-10 pointer-events-none bg-[#000000]/80 border border-[#1A1C22] px-2 py-0.5 text-[10px] font-mono text-zinc-300">
          ISS: {lat.toFixed(2)}°, {lon.toFixed(2)}° | ALT: {altKm.toFixed(1)} KM
        </div>
      </div>
    </div>
  );
};

// ---------------- 2D LEAFLET MAP ----------------
const Leaflet2DMap: React.FC<{
  lat: number;
  lon: number;
  footprintKm: number;
  track: TrackPoint[];
  observer: ObserverLocation;
  lockIss: boolean;
  showOverlay: boolean;
  mapZoom: number;
  mapStyle: 'voyager' | 'satellite';
  resetToken: number;
  headingDeg: number;
  showWeatherOverlay: boolean;
}> = ({ lat, lon, footprintKm, track, observer, lockIss, showOverlay, mapZoom, mapStyle, resetToken, headingDeg, showWeatherOverlay }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [0, 0],
      zoom: 2,
      minZoom: 1,
      maxZoom: 8,
      worldCopyJump: true,
      zoomControl: false,
    });

    L.tileLayer(
      mapStyle === 'satellite'
        ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
        : getVoyagerTileUrl(),
      {
      attribution: '© OpenStreetMap © CARTO',
      subdomains: 'abcd',
      maxZoom: 19,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [mapStyle]);

  useEffect(() => {
    if (mapRef.current) mapRef.current.setZoom(mapZoom);
  }, [mapZoom]);

  useEffect(() => {
    if (mapRef.current) {
      const center: [number, number] = lockIss ? [lat, lon] : [0, 0];
      mapRef.current.setView(center, mapZoom, { animate: false });
    }
  }, [resetToken]);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    // Day/Night Terminator
    const terminator = computeTerminatorPolygon(new Date()) as [number, number][];
    // Leaflet repeats the raster world, but vector layers do not repeat by
    // themselves. Draw the terminator in all three visible world copies.
    [-360, 0, 360].forEach((longitudeOffset) => {
      L.polygon(
        terminator.map(([latitude, longitude]) => [latitude, longitude + longitudeOffset] as [number, number]),
        {
          color: '#1A1C22',
          weight: 1,
          fillColor: '#020408',
          fillOpacity: 0.55,
          interactive: false,
        }
      ).addTo(group);
    });

    // Split track at antimeridian jumps
    const splitTrack = (pts: TrackPoint[]) => {
      const segments: [number, number][][] = [];
      let current: [number, number][] = [];
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const previous = pts[i - 1];
        if (previous && Math.abs(p.lon - previous.lon) > 180) {
          // Insert the exact antimeridian crossing on both sides so the
          // repeated world copies connect without a visible path gap.
          const crossingLongitude = previous.lon > 0 ? 180 : -180;
          const adjustedNextLongitude = previous.lon > 0 ? p.lon + 360 : p.lon - 360;
          const fraction = (crossingLongitude - previous.lon) / (adjustedNextLongitude - previous.lon);
          const crossingLatitude = previous.lat + (p.lat - previous.lat) * fraction;
          current.push([crossingLatitude, crossingLongitude]);
          segments.push(current);
          current = [[crossingLatitude, crossingLongitude === 180 ? -180 : 180]];
        }
        current.push([p.lat, p.lon]);
      }
      if (current.length > 0) segments.push(current);
      return segments;
    };

    const pastPts = track.filter((t) => t.minutesOffset <= 0);
    const futurePts = track.filter((t) => t.minutesOffset >= 0);

    const drawWrappedTrack = (points: TrackPoint[], style: L.PolylineOptions) => {
      const segments = splitTrack(points);
      [-360, 0, 360].forEach((longitudeOffset) => {
        segments.forEach((segment) => {
          L.polyline(
            segment.map(([latitude, longitude]) => [latitude, longitude + longitudeOffset] as [number, number]),
            style
          ).addTo(group);
        });
      });
    };

    // Repeat orbit paths with the same world-wrap behavior as the raster map.
    drawWrappedTrack(pastPts, { color: '#F8FAFC', weight: 2, opacity: 0.9, dashArray: '2 4' });
    drawWrappedTrack(futurePts, { color: '#FACC15', weight: 2.2, dashArray: '2 4', opacity: 0.95 });

    // Footprint Circle
    L.circle([lat, lon], {
      radius: footprintKm * 1000,
      color: '#00E5FF',
      weight: 1,
      dashArray: '4 4',
      fillColor: '#00E5FF',
      fillOpacity: 0.06,
    }).addTo(group);

    // Observer Pin
    L.circleMarker([observer.lat, observer.lon], {
      radius: 4,
      color: '#00E676',
      fillColor: '#00E676',
      fillOpacity: 1,
    })
      .bindTooltip(`OBS: ${observer.name}`)
      .addTo(group);

    // ISS Marker
    const issIcon = L.divIcon({
      className: 'iss-live-svg-marker',
      html: `<div style="width:40px;height:40px;display:flex;align-items:center;justify-content:center;transform:rotate(${headingDeg}deg);filter:drop-shadow(0 0 8px rgba(0,229,255,.85));">
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80" width="38" height="38">
          <rect x="6" y="38" width="68" height="4" fill="#CBD5E1" stroke="#0F172A" stroke-width=".6"/>
          <rect x="35" y="36" width="10" height="8" fill="#F8FAFC" stroke="#00E5FF" stroke-width=".6"/>
          <rect x="9" y="10" width="6" height="26" fill="#0EA5E9"/><rect x="9" y="44" width="6" height="26" fill="#0EA5E9"/>
          <rect x="19" y="10" width="6" height="26" fill="#0EA5E9"/><rect x="19" y="44" width="6" height="26" fill="#0EA5E9"/>
          <rect x="55" y="10" width="6" height="26" fill="#0EA5E9"/><rect x="55" y="44" width="6" height="26" fill="#0EA5E9"/>
          <rect x="65" y="10" width="6" height="26" fill="#0EA5E9"/><rect x="65" y="44" width="6" height="26" fill="#0EA5E9"/>
          <rect x="29" y="44" width="5" height="12" fill="#F1F5F9"/><rect x="46" y="44" width="5" height="12" fill="#F1F5F9"/>
          <path d="M38 18 L40 12 L42 18 Z" fill="#FFFFFF"/>
          <rect x="37" y="18" width="6" height="42" rx="1" fill="#F8FAFC" stroke="#334155" stroke-width=".6"/>
          <rect x="28" y="24" width="9" height="5" fill="#E2E8F0"/><rect x="43" y="24" width="8" height="5" fill="#E2E8F0"/>
          <rect x="31" y="51" width="6" height="3" fill="#38BDF8"/><rect x="43" y="51" width="6" height="3" fill="#38BDF8"/>
        </svg>
      </div>`,
      iconSize: [40, 40],
      iconAnchor: [20, 20],
    });
    L.marker([lat, lon], { icon: issIcon }).addTo(group);

    if (showOverlay) {
      const saa: [number, number][] = [
        [-38, -75], [-52, -65], [-58, -35], [-42, -20], [-25, -28], [-20, -55], [-38, -75],
      ];
      L.polygon(saa, {
        color: '#F59E0B', weight: 1.5, dashArray: '5 4', fillColor: '#F59E0B', fillOpacity: 0.08,
      }).bindTooltip('SOUTH ATLANTIC ANOMALY').addTo(group);
      [
        ['Houston MCC', 29.56, -95.09],
        ['White Sands TDRS', 32.5, -106.6],
        ['ISTRAC Bengaluru', 13.02, 77.57],
        ['ESA Columbus', 49.87, 8.65],
        ['JAXA Tsukuba', 36.05, 140.13],
      ].forEach(([name, stationLat, stationLon]) => {
        L.circleMarker([stationLat as number, stationLon as number], { radius: 3, color: '#F59E0B', fillColor: '#F59E0B', fillOpacity: 1 })
          .bindTooltip(String(name)).addTo(group);
      });
    }

    const cloudsUrl = getOpenWeatherTileUrl('clouds_new');
    const precipitationUrl = getOpenWeatherTileUrl('precipitation_new');
    if (showWeatherOverlay && cloudsUrl && precipitationUrl) {
      L.tileLayer(cloudsUrl, {
        opacity: 0.32,
        maxZoom: 18,
        attribution: '© OpenWeather',
      }).addTo(group);
      L.tileLayer(precipitationUrl, {
        opacity: 0.42,
        maxZoom: 18,
        attribution: '© OpenWeather',
      }).addTo(group);
    }

    if (lockIss) {
      map.panTo([lat, lon], { animate: true, duration: 0.6 });
    }
  }, [lat, lon, headingDeg, footprintKm, track, observer, lockIss, showOverlay, showWeatherOverlay]);

  return <div ref={containerRef} className="w-full h-full" />;
};

