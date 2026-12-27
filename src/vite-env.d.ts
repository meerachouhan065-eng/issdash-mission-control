interface ImportMetaEnv {
  readonly VITE_CARTO_API_KEY?: string;
  readonly VITE_MAP_KEY_HOSTS?: string;
  readonly VITE_OPENWEATHER_API_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
