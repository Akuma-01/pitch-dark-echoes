import { Hono } from 'hono';
import { gameConfig } from '../../shared/config/gameConfig';
import type { ReunionSyncRequest } from '../../shared/reunion/types';
import { ActionError } from '../../shared/runs/actions';
import { ChallengeConfigurationError } from '../challenge/generateChallenge';
import { RunError } from '../runs/runService';
import type { ReunionService } from './reunionService';

async function parseJsonObject(
  rawBody: ReadableStream<Uint8Array> | null
): Promise<Record<string, unknown>> {
  const reader = rawBody?.getReader();
  let bytes = 0;
  const chunks: Uint8Array[] = [];
  if (reader) {
    try {
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        bytes += part.value.byteLength;
        if (bytes > gameConfig.run.maxPayloadBytes) {
          await reader.cancel();
          throw new RunError('Payload too large.', 413);
        }
        chunks.push(part.value);
      }
    } finally {
      reader.releaseLock();
    }
  }
  const buffer = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) {
    buffer.set(chunk, offset);
    offset += chunk.length;
  }
  let body: unknown;
  try {
    body = JSON.parse(new TextDecoder().decode(buffer));
  } catch {
    throw new RunError('Invalid JSON.');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body))
    throw new RunError('Invalid request.');
  return body as Record<string, unknown>;
}

const token = (v: unknown) =>
  typeof v === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(v);

export function createReunionRoutes(
  service: () => ReunionService,
  identity: () => string | undefined,
  now: () => number = Date.now
) {
  const app = new Hono();
  app.use('*', async (c, next) => {
    c.header('Cache-Control', 'no-store');
    await next();
    c.header('X-Run-Time', String(now()));
  });
  app.onError((error, c) => {
    if (error instanceof RunError)
      return c.json({ error: error.message }, error.status);
    if (error instanceof ChallengeConfigurationError)
      console.error(error.message);
    return c.json({ error: 'Reunion request failed. Retry safely.' }, 503);
  });

  app.get('/', async (c) => {
    const roundId = c.req.query('roundId');
    if (roundId !== undefined && !/^reunion:[1-9]\d{0,5}$/.test(roundId))
      throw new RunError('Invalid round identifier.');
    return c.json(await service().getState(identity(), roundId));
  });

  for (const operation of ['start', 'sync', 'timeout', 'abandon'] as const) {
    app.post('/' + operation, async (c) => {
      const user = identity();
      if (!user)
        return c.json({ error: 'Sign in to explore The Reunion.' }, 401);
      const body = await parseJsonObject(c.req.raw.body);
      const allowed =
        operation === 'start'
          ? ['requestId']
          : operation === 'sync'
            ? ['attemptId', 'sequence', 'batchId', 'actions']
            : operation === 'timeout'
              ? ['attemptId', 'actions']
              : ['attemptId'];
      if (Object.keys(body).some((k) => !allowed.includes(k)))
        throw new RunError('Unexpected request fields.');

      const s = service();
      if (operation === 'start') {
        if (!token(body.requestId))
          throw new RunError('Invalid start request.');
        return c.json(await s.start(user, body.requestId as string));
      }
      if (!token(body.attemptId))
        throw new RunError('Invalid attempt identifier.');
      if (operation === 'sync') {
        if (
          !token(body.batchId) ||
          !Number.isSafeInteger(body.sequence) ||
          (body.sequence as number) < 1
        )
          throw new RunError('Invalid checkpoint.');
        try {
          return c.json(await s.sync(user, body as ReunionSyncRequest));
        } catch (error) {
          if (error instanceof RunError) throw error;
          if (error instanceof ActionError)
            throw new RunError('Invalid checkpoint actions.');
          throw error;
        }
      }
      if (operation === 'timeout')
        return c.json(
          await s.timeout(user, body.attemptId as string, body.actions)
        );
      return c.json(await s.abandon(user, body.attemptId as string));
    });
  }

  return app;
}
