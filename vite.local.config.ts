import { communityRoutes } from './src/server/community/routes';
import { createReunionRoutes } from './src/server/reunion/reunionRoutes';
import { ReunionService } from './src/server/reunion/reunionService';
import { createRunRoutes } from './src/server/runs/runRoutes';
import { RunService } from './src/server/runs/runService';
import { redisRunStore, type RedisRuns } from './src/server/runs/runStore';
import {
  getDailyChallenge,
  type ChallengeStore,
} from './src/server/challenge/challengeRepository';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { BootstrapResponse } from './src/shared/types/api.js';

function createLocalRedis(): RedisRuns {
  const values = new Map<string, string>();
  const versions = new Map<string, number>();
  return {
    async get(key) {
      return values.get(key);
    },
    async watch(key) {
      const watched = new Map([[key, versions.get(key) ?? 0]]);
      let queued: Record<string, string> | undefined;
      return {
        async watch(...keys) {
          for (const k of keys) watched.set(k, versions.get(k) ?? 0);
        },
        async mSet(entries) {
          queued = entries;
        },
        async multi() {},
        async set(k, v) {
          queued = { [k]: v };
        },
        async exec() {
          if ([...watched].some(([k, v]) => (versions.get(k) ?? 0) !== v))
            return [];
          if (!queued) return ['OK'];
          for (const [k, v] of Object.entries(queued)) {
            values.set(k, v);
            versions.set(k, (versions.get(k) ?? 0) + 1);
          }
          return ['OK'];
        },
        async unwatch() {},
        async discard() {
          queued = undefined;
        },
      };
    },
  };
}

// Explicit local-only adapter: production continues to use the Devvit Vite plugin.
export default defineConfig({
  root: 'src/client',
  plugins: [
    react(),
    {
      name: 'local-prototype-api',
      configureServer(server) {
        const records = new Map<string, string>();
        const store: ChallengeStore = {
          async hGet(key, field) {
            return records.get(`${key}:${field}`);
          },
          async hSetNX(key, field, value) {
            const id = `${key}:${field}`;
            if (records.has(id)) return 0;
            records.set(id, value);
            return 1;
          },
        };
        const localRedis = createLocalRedis();
        const runStore = redisRunStore(localRedis);
        // Keep local browser tests stable when this host's wall clock is adjusted.
        const runTime = () =>
          Math.floor(performance.timeOrigin + performance.now());
        const localSecret = async () => 'pitch-dark-local-only-fixture-v1';
        const runRoutes = createRunRoutes(
          () =>
            new RunService(
              runStore,
              () => getDailyChallenge(store, localSecret, new Date()),
              runTime
            ),
          () => 'local-preview-user',
          runTime
        );
        const reunionRoutes = createReunionRoutes(
          () => new ReunionService(localRedis, localSecret, runTime),
          () => 'local-preview-user',
          runTime
        );
        const community = communityRoutes(
          () => localRedis,
          () => 'local-preview-user'
        );
        const forwardHono = (
          request: IncomingMessage,
          response: ServerResponse,
          app: { request: (input: string, init?: RequestInit) => Response | Promise<Response> },
          prefix: string
        ) => {
          void (async () => {
            const chunks: Buffer[] = [];
            let size = 0;
            if (request.method !== 'GET' && request.method !== 'HEAD') {
              for await (const chunk of request) {
                const value = Buffer.from(chunk);
                size += value.length;
                if (size > 128 * 1024) {
                  response.writeHead(413);
                  response.end();
                  return;
                }
                chunks.push(value);
              }
            }
            const subPath = request.url!.slice(prefix.length) || '/';
            const result = await app.request('http://local' + subPath, {
              method: request.method ?? 'GET',
              ...(request.method === 'GET' || request.method === 'HEAD'
                ? {}
                : { body: Buffer.concat(chunks) }),
            });
            response.writeHead(
              result.status,
              Object.fromEntries(result.headers)
            );
            response.end(await result.text());
          })().catch(() => {
            response.writeHead(503);
            response.end();
          });
        };
        server.middlewares.use((request, response, next) => {
          if (request.url?.startsWith('/api/community/reunion')) {
            forwardHono(
              request,
              response,
              reunionRoutes,
              '/api/community/reunion'
            );
            return;
          }
          if (
            request.url &&
            /^\/api\/(community\/|leaderboard|player\/streak)/.test(request.url)
          ) {
            forwardHono(request, response, community, '/api');
            return;
          }
          if (request.url?.startsWith('/api/runs/')) {
            forwardHono(request, response, runRoutes, '/api/runs');
            return;
          }
          if (request.method === 'GET' && request.url === '/') {
            response.writeHead(302, { Location: '/splash.html' });
            response.end();
            return;
          }
          if (
            request.method === 'GET' &&
            request.url?.split('?')[0] === '/api/challenge'
          ) {
            // This public fixture key and in-memory store exist only in local tooling.
            void getDailyChallenge(
              store,
              async () => 'pitch-dark-local-only-fixture-v1',
              new Date()
            )
              .then((data) => {
                response.writeHead(200, {
                  'Content-Type': 'application/json',
                  'Cache-Control': 'no-store',
                });
                response.end(
                  JSON.stringify(
                    new URL(request.url!, 'http://local').searchParams.get(
                      'view'
                    ) === 'summary'
                      ? data.challenge
                      : data
                  )
                );
              })
              .catch(() => {
                response.writeHead(503);
                response.end();
              });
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
            ? { mode: 'sonar-prototype' }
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
