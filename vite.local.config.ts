import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import type { BootstrapResponse } from './src/shared/types/api.js';

// Explicit local-only adapter: production continues to use the Devvit Vite plugin.
export default defineConfig({
  root: 'src/client',
  plugins: [
    react(),
    {
      name: 'local-prototype-api',
      configureServer(server) {
        server.middlewares.use((request, response, next) => {
          if (request.method === 'GET' && request.url === '/') {
            response.writeHead(302, { Location: '/splash.html' });
            response.end();
            return;
          }
          const bootstrap =
            request.method === 'GET' && request.url === '/api/bootstrap';
          const ready =
            request.method === 'POST' &&
            request.url === '/api/telemetry/journey/app-ready';
          if (!bootstrap && !ready) {
            next();
            return;
          }
          const data:
            | BootstrapResponse
            | { receipt: { status: string; message: string } } = bootstrap
            ? { mode: 'movement-prototype' }
            : {
                receipt: {
                  status: 'JOURNEY_RECEIPT_DROPPED',
                  message: 'Local preview does not send telemetry.',
                },
              };
          response.writeHead(200, {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store',
          });
          response.end(JSON.stringify(data));
        });
      },
    },
  ],
  resolve: {
    alias: {
      '@devvit/web/client': fileURLToPath(
        new URL('./tools/local/devvit-client.ts', import.meta.url)
      ),
    },
  },
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
});
