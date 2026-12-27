# ISSDash

### Open-source mission control dashboard for NORAD 25544

![ISSDash mission-control dashboard](docs/screenshots/issdash-dashboard-hero.png)

ISSDash is a dark, data-first web dashboard for exploring the International Space Station in real time. It combines live orbital telemetry, SGP4 propagation, a Cesium 3D globe, a Leaflet 2D ground track, local weather, orbital graphs, mission events, and live video feeds in one responsive mission-control workspace.

## Mission-control gallery

The dashboard is designed to stay information-dense while keeping each mode readable:

<table>
  <tr>
    <td align="center"><strong>Data telemetry</strong><br><img src="docs/screenshots/data-telemetry.png" alt="ISSDash data telemetry" width="100%"></td>
    <td align="center"><strong>3D trajectory</strong><br><img src="docs/screenshots/trajectory-3d.png" alt="ISSDash 3D trajectory" width="100%"></td>
  </tr>
  <tr>
    <td align="center"><strong>Ground track</strong><br><img src="docs/screenshots/ground-track.png" alt="ISSDash ground track" width="100%"></td>
    <td align="center"><strong>Custom mission layout</strong><br><img src="docs/screenshots/custom-layout.png" alt="ISSDash custom layout" width="100%"></td>
  </tr>
  <tr>
    <td align="center"><strong>2D trajectory map</strong><br><img src="docs/screenshots/trajectory-map.png" alt="ISSDash trajectory map" width="100%"></td>
    <td align="center"><strong>Live streams</strong><br><img src="docs/screenshots/streams.png" alt="ISSDash live streams" width="100%"></td>
  </tr>
</table>

## What is inside

- **Live telemetry:** altitude, velocity, attitude, orbital elements, state vectors, visibility, and sunrise/sunset events.
- **Orbit views:** independent 2D and 3D exploration with ISS path, observer footprint, day/night shading, and ground stations.
- **Data workspace:** Stardash-inspired telemetry charts with MET/UTC and range controls.
- **Weather:** observer weather, air quality, forecast windows, radar, and upper-air wind profile.
- **Streams:** YouTube Live cards with an add/remove layout workspace.
- **Custom mission layout:** drag, resize, snap-to-grid, and overlap feedback for a personalized dashboard.
- **Persistence:** selected tabs, graph ranges, stream layout, and other UI preferences survive navigation in the browser.

## Quick start

Requirements: Node.js 20+ and npm.

```powershell
git clone https://github.com/meerachouhan065-eng/ISSDash.git
cd ISSDash
npm install
Copy-Item .env.example .env
npm run dev
```

Open the local URL printed by Vite. For a production check:

```powershell
npm run build
npm run preview
```

## Deploy to Vercel

Import `meerachouhan065-eng/ISSDash` in [Vercel](https://vercel.com/new). The included `vercel.json` already sets the Vite build command and `dist` output directory. Add `VITE_MAP_KEY_HOSTS` with the final Vercel hostname if you enable browser map keys; add the optional `VITE_CARTO_API_KEY` and `VITE_OPENWEATHER_API_KEY` only through Vercel's Environment Variables settings.

The optional `VITE_OPENWEATHER_API_KEY` and `VITE_CARTO_API_KEY` values are only needed for their map overlays. Never commit a real `.env` file or any API key. Set `VITE_MAP_KEY_HOSTS` to a comma-separated allowlist containing `localhost` and your real deployment hostname; keys are disabled automatically on other hosts. This is a client-side safety guard, not a replacement for provider-side domain restrictions and rate limits.

## Architecture

```text
src/
├─ App.tsx                         application shell and navigation
├─ components/
│  ├─ TelemetryCharts.tsx          mission-control chart system
│  ├─ TrajectoryView.tsx           2D/3D trajectory workspace
│  ├─ GroundTrackView.tsx          ground-track mode
│  ├─ Cesium3DGlobe.tsx            optimized Cesium globe
│  ├─ GlobeAndMap.tsx              Leaflet map and map overlays
│  ├─ WeatherAndStreams.tsx        weather and live video views
│  └─ CustomGridWorkspace.tsx      draggable custom layout
├─ services/                       public telemetry and weather clients
└─ types/                          shared TypeScript contracts
```

## Public data and technology

ISSDash is built with [React](https://react.dev/), [TypeScript](https://www.typescriptlang.org/docs/), [Vite](https://vite.dev/guide/), [CesiumJS](https://cesium.com/learn/cesiumjs-learn/), [Leaflet](https://leafletjs.com/reference.html), and [satellite.js](https://github.com/shashwatak/satellite-js).

The dashboard is designed around public sources including [CelesTrak GP data](https://celestrak.org/), [NASA Open APIs](https://api.nasa.gov/), [Open-Meteo](https://open-meteo.com/en/docs), [Open-Meteo Air Quality](https://open-meteo.com/en/docs/air-quality-api), [NOAA SWPC](https://www.swpc.noaa.gov/products/real-time-solar-wind), and public Leaflet-compatible map tiles. Providers can change availability and rate limits; the UI keeps graceful fallbacks for development.

## Project docs

- [Contributing](CONTRIBUTING.md)
- [Security policy](SECURITY.md)
- [Code of Conduct](CODE_OF_CONDUCT.md)
- [MIT License](LICENSE)
- [Latest project notes](NEXT_SESSION.md)

## Roadmap

- Optional provider selector for NASA, Chinese, and additional public mission sources.
- More lightweight globe textures and mobile-friendly controls.
- Exportable telemetry snapshots and shareable layout presets.
- Stronger automated tests for propagation, visibility radius, and chart continuity.

## License

ISSDash is released under the [MIT License](LICENSE). External data, maps, textures, and video providers remain subject to their own terms.

