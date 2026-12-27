import React, { useEffect, useRef } from 'react';
import {
  Cartesian3,
  Color,
  ConstantProperty,
  ConstantPositionProperty,
  Entity,
  HeightReference,
  ImageryLayer,
  Math as CesiumMath,
  PolygonHierarchy,
  PolylineDashMaterialProperty,
  PolylineGlowMaterialProperty,
  Rectangle,
  SingleTileImageryProvider,
  UrlTemplateImageryProvider,
  Viewer,
} from 'cesium';
import 'cesium/Build/Cesium/Widgets/widgets.css';
import { ObserverLocation, TrackPoint } from '../types/iss';
import { computeTerminatorPolygon, getSunSubpoint } from '../services/issService';
import { getVoyagerTileUrl } from '../services/mapConfig';

interface Cesium3DGlobeProps {
  lat: number;
  lon: number;
  altKm: number;
  footprintKm: number;
  track: TrackPoint[];
  observer: ObserverLocation;
  lockIss: boolean;
  showOverlay: boolean;
  resetToken: number;
  mapStyle?: 'voyager' | 'satellite';
}

function toTrackPosition(point: TrackPoint): Cartesian3 {
  return Cartesian3.fromDegrees(point.lon, point.lat, Math.max(1000, point.altKm * 1000));
}

function splitTrack(track: TrackPoint[]): TrackPoint[][] {
  const segments: TrackPoint[][] = [];
  let current: TrackPoint[] = [];
  let sunlit = track[0]?.sunlit;

  track.forEach((point, index) => {
    const previous = index > 0 ? track[index - 1] : null;
    const crossesDateline = previous !== null && Math.abs(point.lon - previous.lon) > 180;
    if (current.length > 1 && (point.sunlit !== sunlit || crossesDateline)) {
      segments.push(current);
      current = [];
      sunlit = point.sunlit;
    }
    current.push(point);
  });

  if (current.length > 1) segments.push(current);
  return segments;
}

export const Cesium3DGlobe: React.FC<Cesium3DGlobeProps> = ({
  lat,
  lon,
  altKm,
  footprintKm,
  track,
  observer,
  lockIss,
  showOverlay,
  resetToken,
  mapStyle = 'satellite',
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef({ lat, lon, altKm, footprintKm, track, observer, lockIss, showOverlay, resetToken, mapStyle });
  stateRef.current = { lat, lon, altKm, footprintKm, track, observer, lockIss, showOverlay, resetToken, mapStyle };

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const viewer = new Viewer(mount, {
      animation: false,
      baseLayer: false,
      baseLayerPicker: false,
      fullscreenButton: false,
      geocoder: false,
      homeButton: false,
      infoBox: false,
      navigationHelpButton: false,
      sceneModePicker: false,
      selectionIndicator: false,
      timeline: false,
      vrButton: false,
      requestRenderMode: true,
    });

    viewer.scene.backgroundColor = Color.BLACK;
    viewer.scene.globe.enableLighting = true;
    viewer.scene.globe.showGroundAtmosphere = true;
    if (viewer.scene.skyAtmosphere) viewer.scene.skyAtmosphere.show = true;
    if (viewer.scene.skyBox) viewer.scene.skyBox.show = true;
    if (viewer.scene.sun) viewer.scene.sun.show = true;
    if (viewer.scene.moon) viewer.scene.moon.show = false;
    viewer.scene.fog.enabled = false;
    viewer.scene.globe.maximumScreenSpaceError = 8;
    viewer.scene.globe.tileCacheSize = 96;
    viewer.resolutionScale = Math.min(window.devicePixelRatio, 1.5);
    viewer.scene.globe.baseColor = Color.fromCssColorString('#06111d');

    const imagery = new UrlTemplateImageryProvider({
      url: stateRef.current.mapStyle === 'satellite'
        ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
        : getVoyagerTileUrl(),
      maximumLevel: 6,
      credit: stateRef.current.mapStyle === 'satellite' ? 'Esri / ArcGIS' : 'CARTO',
    });
    viewer.imageryLayers.addImageryProvider(imagery);

    // Lightweight night-side city-light overlay. It is generated at 256x128
    // and alpha-masked against the current solar terminator, so daytime
    // satellite imagery remains untouched.
    let nightLayer: ImageryLayer | null = null;
    let nightTexture: HTMLImageElement | null = null;
    const rebuildNightLayer = () => {
      if (!nightTexture) return;
      const width = 256;
      const height = 128;
      const sourceCanvas = document.createElement('canvas');
      sourceCanvas.width = width;
      sourceCanvas.height = height;
      const sourceContext = sourceCanvas.getContext('2d');
      if (!sourceContext) return;
      sourceContext.drawImage(nightTexture, 0, 0, width, height);
      const image = sourceContext.getImageData(0, 0, width, height);
      const sun = getSunSubpoint(new Date());
      const sunLat = sun.lat * Math.PI / 180;
      const sunLon = sun.lon * Math.PI / 180;

      for (let y = 0; y < height; y += 1) {
        const pointLat = (90 - ((y + 0.5) / height) * 180) * Math.PI / 180;
        for (let x = 0; x < width; x += 1) {
          const pointLon = (((x + 0.5) / width) * 360 - 180) * Math.PI / 180;
          const solarDot = Math.sin(pointLat) * Math.sin(sunLat)
            + Math.cos(pointLat) * Math.cos(sunLat) * Math.cos(pointLon - sunLon);
          const edge = Math.max(0, Math.min(1, (0.08 - solarDot) / 0.16));
          const index = (y * width + x) * 4;
          image.data[index + 3] = Math.round(image.data[index + 3] * edge * 0.82);
        }
      }
      sourceContext.putImageData(image, 0, 0);
      const overlayUrl = sourceCanvas.toDataURL('image/png');
      const provider = new SingleTileImageryProvider({ url: overlayUrl, rectangle: Rectangle.MAX_VALUE });
      if (nightLayer) viewer.imageryLayers.remove(nightLayer, true);
      // Put the transparent night layer above the daytime imagery. Cesium's
      // default insertion order can otherwise leave the city lights hidden.
      nightLayer = viewer.imageryLayers.addImageryProvider(provider, 0);
      nightLayer.alpha = 0.9;
      nightLayer.brightness = 1.35;
      nightLayer.contrast = 1.15;
      viewer.scene.requestRender();
    };
    const nightImage = new Image();
    nightImage.crossOrigin = 'anonymous';
    nightImage.onload = () => {
      nightTexture = nightImage;
      rebuildNightLayer();
    };
    nightImage.src = 'https://unpkg.com/three-globe/example/img/earth-night.jpg';
    const nightUpdateTimer = window.setInterval(rebuildNightLayer, 300_000);

    const issEntity = viewer.entities.add({
      id: 'ISS_MODEL_PLACEHOLDER',
      name: 'ISS model placeholder',
      point: {
        color: Color.CYAN,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        heightReference: HeightReference.NONE,
        outlineColor: Color.WHITE,
        outlineWidth: 2,
        pixelSize: 12,
      },
    });
    const observerEntity = viewer.entities.add({
      id: 'ISS_OBSERVER',
      name: 'Observer',
      point: {
        color: Color.LIME,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        heightReference: HeightReference.CLAMP_TO_GROUND,
        pixelSize: 8,
      },
    });
    const footprintEntity = viewer.entities.add({
      id: 'ISS_VISIBILITY_FOOTPRINT',
      name: 'ISS visibility footprint',
      ellipse: {
        semiMajorAxis: footprintKm * 1000,
        semiMinorAxis: footprintKm * 1000,
        height: 1000,
        material: Color.CYAN.withAlpha(0.08),
        outline: true,
        outlineColor: Color.CYAN.withAlpha(0.7),
        outlineWidth: 1,
      },
    });
    const terminatorEntity = viewer.entities.add({
      id: 'DAY_NIGHT_TERMINATOR',
      name: 'Day / night terminator',
      polygon: {
        hierarchy: new PolygonHierarchy(),
        material: Color.BLACK.withAlpha(0.3),
        outline: false,
        height: 1200,
      },
    });
    const overlayEntities: Entity[] = [footprintEntity, terminatorEntity];
    const pathEntities: Entity[] = [];
    let lastTrackKey = '';
    let lastTerminatorMinute = -1;
    let previousLock = stateRef.current.lockIss;
    let seenResetToken = stateRef.current.resetToken;

    const setGlobalView = (duration = 0) => {
      const current = stateRef.current;
      const destination = Cartesian3.fromDegrees(current.lon, current.lat, 18_000_000);
      const options = {
        destination,
        orientation: { heading: 0, pitch: -CesiumMath.PI_OVER_TWO, roll: 0 },
        duration,
      };
      if (duration > 0) viewer.camera.flyTo(options);
      else viewer.camera.setView(options);
    };

    const focusIss = () => {
      const current = stateRef.current;
      viewer.camera.flyTo({
        destination: Cartesian3.fromDegrees(current.lon, current.lat, 8_000_000),
        orientation: { heading: 0, pitch: -CesiumMath.PI_OVER_TWO, roll: 0 },
        duration: 0.75,
      });
    };

    const rebuildTrack = (currentTrack: TrackPoint[]) => {
      pathEntities.splice(0).forEach((entity) => viewer.entities.remove(entity));
      splitTrack(currentTrack).forEach((segment) => {
        const positions = segment.map(toTrackPosition);
        const material = segment[0].sunlit
          ? new PolylineGlowMaterialProperty({ color: Color.ORANGE, glowPower: 0.08 })
          : new PolylineDashMaterialProperty({ color: Color.WHITE.withAlpha(0.9), dashLength: 12 });
        pathEntities.push(viewer.entities.add({
          name: segment[0].sunlit ? 'Sunlit ISS orbit path' : 'Eclipsed ISS orbit path',
          polyline: {
            positions,
            width: 2.5,
            material,
          },
        }));
      });
    };

    const sync = () => {
      const current = stateRef.current;
      const issPosition = Cartesian3.fromDegrees(current.lon, current.lat, Math.max(1000, current.altKm * 1000));
      issEntity.position = new ConstantPositionProperty(issPosition);
      observerEntity.position = new ConstantPositionProperty(Cartesian3.fromDegrees(current.observer.lon, current.observer.lat, 0));
      footprintEntity.position = new ConstantPositionProperty(Cartesian3.fromDegrees(current.lon, current.lat, 1000));
      footprintEntity.ellipse!.semiMajorAxis = new ConstantProperty(current.footprintKm * 1000);
      footprintEntity.ellipse!.semiMinorAxis = new ConstantProperty(current.footprintKm * 1000);

      const utcMinute = Math.floor(Date.now() / 60_000);
      if (utcMinute !== lastTerminatorMinute) {
        const terminator = computeTerminatorPolygon(new Date());
        terminatorEntity.polygon!.hierarchy = new ConstantProperty(new PolygonHierarchy(
          terminator.map(([termLat, termLon]) => Cartesian3.fromDegrees(termLon, termLat, 1200)),
        ));
        lastTerminatorMinute = utcMinute;
      }
      const lastTrackPoint = current.track[current.track.length - 1];
      const trackKey = `${current.track.length}:${current.track[0]?.lat}:${current.track[0]?.lon}:${lastTrackPoint?.lat}:${lastTrackPoint?.lon}`;
      if (trackKey !== lastTrackKey) {
        rebuildTrack(current.track);
        lastTrackKey = trackKey;
      }

      overlayEntities.forEach((entity) => { entity.show = current.showOverlay; });
      if (current.resetToken !== seenResetToken) {
        setGlobalView(0.4);
        seenResetToken = current.resetToken;
      }
      if (current.lockIss !== previousLock) {
        if (current.lockIss) focusIss();
        else setGlobalView(0.6);
        previousLock = current.lockIss;
      }
      viewer.scene.requestRender();
    };

    setGlobalView();
    sync();
    const interval = window.setInterval(sync, 1000);
    const resizeObserver = new ResizeObserver(() => viewer.resize());
    resizeObserver.observe(mount);

    return () => {
      window.clearInterval(interval);
      window.clearInterval(nightUpdateTimer);
      resizeObserver.disconnect();
      if (nightLayer) viewer.imageryLayers.remove(nightLayer, true);
      viewer.destroy();
    };
  }, []);

  return <div ref={mountRef} className="cesium-globe w-full h-full" />;
};

export default Cesium3DGlobe;
