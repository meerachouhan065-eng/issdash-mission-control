import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import cesium from 'vite-plugin-cesium';

export default defineConfig({
  plugins: [react(), cesium()],
  // NASA's public S3 bucket does not expose a browser CORS header. This keeps
  // the development dashboard same-origin while preserving direct/fallback
  // behavior for a static deployment.
  server: {
    proxy: {
      '/nasa-oem': {
        target: 'https://nasa-public-data.s3.amazonaws.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/nasa-oem/, '/iss-coords/current/ISS_OEM'),
      },
    },
  },
});
