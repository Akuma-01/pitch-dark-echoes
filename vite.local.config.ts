import { communityRoutes } from './src/server/community/routes';
import {
  indexKey,
  dayKey,
  userKey,
  emptyDay,
  emptyIndex,
  contribute,
} from './src/server/community/community';
import { createRunRoutes } from './src/server/runs/runRoutes';
import { RunService } from './src/server/runs/runService';
import type { RunStore, UserRuns } from './src/server/runs/runStore';
import {
  getDailyChallenge,
  type ChallengeStore,
} from './src/server/challenge/challengeRepository';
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
        const summary = emptyIndex();
        const days = new Map<string, ReturnType<typeof emptyDay>>();
        const users = new Map<string, UserRuns>();
        const runStore: RunStore = {
          async change(user, operation) {
            const state = structuredClone(users.get(user) ?? { ranked: {} });
            const result = operation(state);
            for (const entry of Object.values(state.ranked)) {
              if (
                entry.result &&
                entry.status === 'verified' &&
                !entry.contributed
              ) {
                const key = dayKey(entry.result.challengeId.split(':')[0]!);
                const day = days.get(key) ?? emptyDay();
                contribute(summary, day, entry.result);
                days.set(key, day);
                entry.contributed = true;
              }
            }
            users.set(user, state);
            return result;
          },
        };
        // Keep local browser tests stable when this host's wall clock is adjusted.
        const runTime = () =>
          Math.floor(performance.timeOrigin + performance.now());
        const runRoutes = createRunRoutes(
          () =>
            new RunService(
              runStore,
              () =>
                getDailyChallenge(
                  store,
                  async () => 'pitch-dark-local-only-fixture-v1',
                  new Date()
                ),
              runTime
            ),
          () => 'local-preview-user',
          runTime
        );
        const community = communityRoutes(
          () => ({
            async get(key) {
              if (key === indexKey) return JSON.stringify(summary);
              if (key === userKey('local-preview-user'))
                return JSON.stringify(users.get('local-preview-user'));
              return JSON.stringify(days.get(key));
            },
          }),
          () => 'local-preview-user'
        );
        server.middlewares.use((request, response, next) => {
          if (
            request.url &&
            /^\/api\/(community\/|leaderboard|player\/streak)/.test(request.url)
          ) {
            void Promise.resolve(
              community.request('http://local' + request.url.slice(4), {
                method: request.method ?? 'GET',
              })
            )
              .then(async (result) => {
                response.writeHead(
                  result.status,
                  Object.fromEntries(result.headers)
                );
                response.end(await result.text());
              })
              .catch(() => {
                response.writeHead(503);
                response.end();
              });
            return;
          }
          if (request.url?.startsWith('/api/runs/')) {
            void (async () => {
              const chunks: Buffer[] = [];
              let size = 0;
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
              const result = await runRoutes.request(
                'http://local' + request.url!.slice('/api/runs'.length),
                {
                  method: request.method ?? 'GET',
                  ...(request.method === 'GET'
                    ? {}
                    : { body: Buffer.concat(chunks) }),
                }
              );
              response.writeHead(
                result.status,
                Object.fromEntries(result.headers)
              );
              response.end(await result.text());
            })().catch(() => {
              response.writeHead(503);
              response.end();
            });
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
