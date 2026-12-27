const configuredHosts = (import.meta.env.VITE_MAP_KEY_HOSTS || 'localhost,127.0.0.1')
  .split(',')
  .map((host) => host.trim().toLowerCase())
  .filter(Boolean);

function isAllowedHost(): boolean {
  if (typeof window === 'undefined') return false;
  const hostname = window.location.hostname.toLowerCase();
  return configuredHosts.some((host) => hostname === host || hostname.endsWith(`.${host}`));
}

const mapKeysAllowed = isAllowedHost();
const cartoKey = mapKeysAllowed ? import.meta.env.VITE_CARTO_API_KEY?.trim() : undefined;
const openWeatherKey = mapKeysAllowed ? import.meta.env.VITE_OPENWEATHER_API_KEY?.trim() : undefined;

export function getVoyagerTileUrl(): string {
  const base = 'https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png';
  return cartoKey ? `${base}?key=${encodeURIComponent(cartoKey)}` : base;
}

export function getOpenWeatherTileUrl(layer: 'clouds_new' | 'precipitation_new'): string | null {
  if (!openWeatherKey) return null;
  return `https://tile.openweathermap.org/map/${layer}/{z}/{x}/{y}.png?appid=${encodeURIComponent(openWeatherKey)}`;
}

