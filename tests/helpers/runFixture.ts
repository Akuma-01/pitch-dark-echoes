import { redisRunStore, type RedisRuns } from '../../src/server/runs/runStore';
import { RunService } from '../../src/server/runs/runService';
import { createMirrorMaze } from '../../src/shared/maze/mirrorMaze';
import { toCompactMaze } from '../../src/shared/maze/compactMaze';
import { serializeMaze } from '../../src/shared/challenge/dailyChallenge';
import type { RulesVersion } from '../../src/shared/types/maze';
import { layoutHash } from '../../src/server/challenge/generateChallenge';
import { compress, type Action } from '../../src/shared/runs/actions';
export class RedisRunDouble implements RedisRuns {
  values = new Map<string, string>();
  versions = new Map<string, number>();
  fault = '';
  fail(stage: string) {
    if (this.fault === stage) {
      this.fault = '';
      throw new Error('injected ' + stage);
    }
  }
  async get(key: string) {
    this.fail('get');
    return this.values.get(key);
  }
  async watch(key: string) {
    this.fail('watch');
    const watched = new Map([[key, this.versions.get(key) ?? 0]]);
    let queued: Record<string, string> | undefined;
    const self = this;
    return {
      async watch(...keys: string[]) {
        self.fail('watch-community');
        for (const k of keys) watched.set(k, self.versions.get(k) ?? 0);
      },
      async mSet(values: Record<string, string>) {
        self.fail('mset');
        queued = values;
      },
      async multi() {
        self.fail('multi');
      },
      async set(_key: string, value: string) {
        self.fail('set');
        queued = { [_key]: value };
      },
      async exec() {
        self.fail('exec-before');
        if ([...watched].some(([k, v]) => (self.versions.get(k) ?? 0) !== v))
          return [];
        if (queued === undefined) throw Error('missing write');
        for (const [k, v] of Object.entries(queued)) {
          self.values.set(k, v);
          self.versions.set(k, (self.versions.get(k) ?? 0) + 1);
        }
        self.fail('exec-after');
        return ['OK'];
      },
      async unwatch() {},
      async discard() {
        queued = undefined;
      },
    };
  }
}
export const winning = compress([
  { type: 'sonar' },
  ...['E', 'S', 'E', 'S', 'E', 'S', 'E', 'S', 'E', 'S'].map((direction) => ({
    type: 'move',
    direction,
  })),
] as Action[]);
export function fixture(rulesVersion?: RulesVersion) {
  const redis = new RedisRunDouble();
  let clock = Date.UTC(2026, 10, 18, 12),
    id = 0;
  const maze = {
    ...toCompactMaze(createMirrorMaze()),
    ...(rulesVersion === undefined ? {} : { rulesVersion }),
    challengeId: '2026-11-18:v1',
    generatorVersion: 1,
  };
  const challenge = {
    challenge: {
      id: maze.challengeId,
      utcDate: '2026-11-18',
      generatorVersion: 1,
      title: 'Daily echoes',
      modifier: 'mirrors' as const,
      width: maze.width,
      height: maze.height,
      layoutHash: layoutHash(maze),
    },
    maze: serializeMaze(maze),
  };
  const service = new RunService(
    redisRunStore(redis),
    async () => challenge,
    () => clock,
    () => `run-${++id}`
  );
  return {
    redis,
    service,
    maze,
    challenge,
    advance: (n: number) => {
      clock += n;
    },
    now: () => clock,
  };
}
