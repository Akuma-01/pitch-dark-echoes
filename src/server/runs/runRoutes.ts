import { randomUUID } from 'node:crypto';
import { ChallengeConfigurationError } from '../challenge/generateChallenge';
import { copy } from '../../shared/copy';
import { ActionError } from '../../shared/runs/actions';
import { Hono } from 'hono';
import { gameConfig } from '../../shared/config/gameConfig';
import { RunError, type RunService, type RunStartStage } from './runService';
import type { SyncRequest, VerificationReasonCode } from '../../shared/runs/types';

function reasonForStatus(status: number): VerificationReasonCode {
  if (status === 401) return 'AUTH_REQUIRED';
  if (status === 404) return 'RUN_NOT_FOUND';
  if (status === 409) return 'RUN_CONFLICT';
  if (status === 413) return 'PAYLOAD_TOO_LARGE';
  if (status === 422) return 'INVALID_ACTIONS';
  return 'INVALID_ACTIONS';
}
export function createRunRoutes(
  service: () => RunService,
  identity: () => string | undefined,
  now: () => number = Date.now
) {
  const app = new Hono<{
    Variables: { startStage?: 'request' | RunStartStage };
  }>();
  app.use('/start', async (c, next) => {
    c.set('startStage', 'request');
    await next();
  });
  app.use('*', async (c, next) => {
    c.header('Cache-Control', 'no-store');
    if (!identity())
      return c.json(
        {
          error: 'Sign in to play a ranked run.',
          code: 'AUTH_REQUIRED',
          reasonCode: 'AUTH_REQUIRED',
          verificationState: 'pending',
        },
        401
      );
    await next();
    c.header('X-Run-Time', String(now()));
  });
  app.onError((error, c) => {
    if (error instanceof RunError) {
      if (c.req.path === '/start' || c.req.path.endsWith('/start')) {
        return c.json({ error: error.message }, error.status);
      }
      const reasonCode = error.code ?? reasonForStatus(error.status);
      const verificationState =
        error.status === 400 || error.status === 413 || error.status === 422
          ? 'rejected'
          : 'pending';
      return c.json(
        {
          error: error.message,
          code: reasonCode,
          reasonCode,
          verificationState,
        },
        error.status
      );
    }
    const stage = c.get('startStage');
    const requestId = randomUUID();
    if (!stage) {
      console.error('Run request failed', {
        path: c.req.path,
        requestId,
        code: 'SERVER_UNAVAILABLE',
        message: error instanceof Error ? error.message : String(error),
      });
      c.header('X-Request-ID', requestId);
      return c.json(
        {
          error: 'Run request failed. Retry safely.',
          code: 'SERVER_UNAVAILABLE',
          reasonCode: 'SERVER_UNAVAILABLE',
          verificationState: 'pending',
          requestId,
        },
        503
      );
    }

    const missingSeed = error instanceof ChallengeConfigurationError;
    const code = missingSeed
      ? 'DAILY_CHALLENGE_NOT_CONFIGURED'
      : stage === 'challenge.resolve'
        ? 'DAILY_CHALLENGE_UNAVAILABLE'
        : 'RUN_START_UNAVAILABLE';
    // Use a server-generated incident ID. Client idempotency keys are arbitrary input.
    console.error('Run start failed', {
      operation: 'start',
      stage: missingSeed ? 'challenge.seed' : stage,
      requestId,
      code,
    });
    c.header('X-Request-ID', requestId);
    return c.json(
      {
        error:
          stage === 'challenge.resolve'
            ? copy.dailyUnavailable
            : copy.runRequestFailed,
        code,
        requestId,
      },
      503
    );
  });
  app.get('/active', async (c) => c.json(await service().active(identity()!)));
  for (const operation of [
    'start',
    'sync',
    'submit',
    'timeout',
    'abandon',
  ] as const)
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
          ? ['mode', 'requestId', 'expectedDailyId']
          : operation === 'sync'
            ? ['runId', 'sequence', 'batchId', 'actions']
            : operation === 'submit' || operation === 'timeout'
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
          (body.expectedDailyId !== undefined &&
            (typeof body.expectedDailyId !== 'string' ||
              !/^\d{4}-\d{2}-\d{2}:v[1-9]\d{0,3}$/.test(
                body.expectedDailyId
              ))) ||
          (body.mode !== 'ranked' && body.mode !== 'practice')
        )
          throw new RunError('Invalid start request.');
        return c.json(
          await s.start(
            user,
            body.mode,
            body.requestId as string,
            (stage) => c.set('startStage', stage),
            body.expectedDailyId as string | undefined
          )
        );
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
      if (operation === 'timeout')
        return c.json(
          await s.timeout(user, body.runId as string, body.actions)
        );
      if (operation === 'submit')
        return c.json(await s.submit(user, body.runId as string, body.actions));
      return c.json(await s.abandon(user, body.runId as string));
    });
  return app;
}
