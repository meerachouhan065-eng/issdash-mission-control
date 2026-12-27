# Security

Please do not publish API keys, tokens, credentials, or personal information in issues or pull requests.

For a suspected security issue, open a private GitHub security advisory when available, or contact the repository maintainers privately with a clear description and reproduction steps. Please allow time for validation before public disclosure.

## Browser map keys

The Vite application runs in a browser, so `VITE_*` values are not true server secrets. Use provider dashboards to restrict CARTO and OpenWeather keys to the deployed site origin and configure rate limits. In the app, `VITE_MAP_KEY_HOSTS` provides an additional hostname allowlist and disables those keys by default outside local development hosts.

