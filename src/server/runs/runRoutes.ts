import { ActionError } from '../../shared/runs/actions';
import { Hono } from 'hono';
import { gameConfig } from '../../shared/config/gameConfig';
import { RunError, type RunService } from './runService';
import type { SyncRequest } from '../../shared/runs/types';
export function createRunRoutes(
  service: () => RunService,
  identity: () => string | undefined
) {
  const app = new Hono();
  app.use('*', async (c, next) => {
    c.header('Cache-Control', 'no-store');
    if (!identity())
      return c.json({ error: 'Sign in to play a ranked run.' }, 401);
    await next();
  });
  app.onError((error, c) =>
    c.json(
      {
        error:
          error instanceof RunError
            ? error.message
            : 'Run request failed. Retry safely.',
      },
      error instanceof RunError ? error.status : 503
    )
  );
  app.get('/active', async (c) => c.json(await service().active(identity()!)));
  for (const operation of ['start', 'sync', 'submit', 'abandon'] as const)
    app.post('/' + operation, async (c) => {
      const reader = c.req.raw.body?.getReader();
      let bytes = 0;
      const chunks: Uint8Array[] = [];
      if (reader)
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
      const buffer = new Uint8Array(bytes);
      let offset = 0;
      for (const chunk of chunks) {
        buffer.set(chunk, offset);
        offset += chunk.length;
      }
      let body: Record<string, unknown>;
      try {
        body = JSON.parse(new TextDecoder().decode(buffer));
      } catch {
        throw new RunError('Invalid JSON.');
      }
      if (!body || typeof body !== 'object' || Array.isArray(body))
        throw new RunError('Invalid request.');
      const allowed =
        operation === 'start'
          ? ['mode', 'requestId']
          : operation === 'sync'
            ? ['runId', 'sequence', 'batchId', 'actions']
            : operation === 'submit'
              ? ['runId', 'actions']
              : ['runId'];
      if (Object.keys(body).some((k) => !allowed.includes(k)))
        throw new RunError('Unexpected request fields.');
      const token = (v: unknown) =>
        typeof v === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(v);
      const s = service(),
        user = identity()!;
      if (operation === 'start') {
        if (
          !token(body.requestId) ||
          (body.mode !== 'ranked' && body.mode !== 'practice')
        )
          throw new RunError('Invalid start request.');
        return c.json(await s.start(user, body.mode, body.requestId as string));
      }
      if (!token(body.runId)) throw new RunError('Invalid run identifier.');
      if (operation === 'sync') {
        if (
          !token(body.batchId) ||
          !Number.isSafeInteger(body.sequence) ||
          (body.sequence as number) < 1
        )
          throw new RunError('Invalid checkpoint.');
        try {
          return c.json(await s.sync(user, body as SyncRequest));
        } catch (e) {
          if (e instanceof RunError) throw e;
          if (e instanceof ActionError)
            throw new RunError('Invalid checkpoint actions.');
          throw e;
        }
      }
      if (operation === 'submit')
        return c.json(await s.submit(user, body.runId as string, body.actions));
      return c.json(await s.abandon(user, body.runId as string));
    });
  return app;
}
