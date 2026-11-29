import { expect, it } from 'vitest';
import { GameController } from '../../src/client/game/GameController';
import { SonarVisuals } from '../../src/client/game/SonarVisuals';
import { visibleWalls } from '../../src/client/game/sonarVisibility';
import { generateReunionRound } from '../../src/server/reunion/reunionService';
import {
  distancesFromCell,
  validateReunionMaze,
} from '../../src/shared/challenge/generateMaze';
import { decodeMaze } from '../../src/shared/challenge/dailyChallenge';
import { gameConfig, gameplayRules } from '../../src/shared/config/gameConfig';
import {
  applyImprintPulse,
  emptyImprintHistory,
} from '../../src/shared/imprint/echoImprint';
import { mirrorAt } from '../../src/shared/maze/compactMaze';
import { directions, offsets } from '../../src/shared/maze/mazeIds';
import { familyMemberIds } from '../../src/shared/reunion/family';
import { compress } from '../../src/shared/runs/actions';
import { replay } from '../../src/shared/runs/replay';
import type { CellPosition, Direction } from '../../src/shared/types/maze';

const secret = 'reunion-unit-secret-v1';

function shortestPath(
  maze: ReturnType<typeof decodeMaze>,
  target: CellPosition
): Direction[] {
  const distances = distancesFromCell(maze, target);
  const path: Direction[] = [];
  let cur = { ...maze.start };
  while (cur.x !== target.x || cur.y !== target.y) {
    const currentDist = distances[cur.y * maze.width + cur.x]!;
    const dir = directions.find((d) => {
      const next = { x: cur.x + offsets[d].x, y: cur.y + offsets[d].y };
      if (
        next.x < 0 ||
        next.y < 0 ||
        next.x >= maze.width ||
        next.y >= maze.height
      )
        return false;
      const bit = { N: 1, E: 2, S: 4, W: 8 }[d];
      if (maze.cells[cur.y * maze.width + cur.x]! & bit) return false;
      return distances[next.y * maze.width + next.x] === currentDist - 1;
    })!;
    path.push(dir);
    cur = { x: cur.x + offsets[dir].x, y: cur.y + offsets[dir].y };
  }
  return path;
}

it('generates deterministic, solvable, well-separated Reunion puzzles across 40 rounds', () => {
  for (let i = 1; i <= 40; i++) {
    const roundId = `reunion:${i}`;
    const first = generateReunionRound(roundId, i, 1000, secret);
    const second = generateReunionRound(roundId, i, 1000, secret);
    expect(first).toEqual(second);

    const maze = decodeMaze(first.maze);
    const stats = validateReunionMaze(maze, first.targets);
    expect(maze.width).toBe(gameConfig.reunionV1.width);
    expect(maze.height).toBe(gameConfig.reunionV1.height);
    expect(stats.mirrors).toBe(gameConfig.reunionV1.mirrorCount);

    const seen = new Set<string>();
    for (const id of familyMemberIds) {
      const pos = first.targets[id];
      expect(mirrorAt(maze, pos)).toBeUndefined();
      const key = `${pos.x}:${pos.y}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
    }
  }
});

it('supports exploration past maze.exit in replay and GameController while keeping 3-hit imprinting', () => {
  const round = generateReunionRound('reunion:1', 1, 1000, secret);
  const maze = decodeMaze(round.maze);
  const rules = gameplayRules(maze);
  expect(rules.sonarRangeCells).toBe(gameConfig.reunionV1.sonarRangeCells);
  expect(rules.imprintMaxRadiusCells).toBe(
    gameConfig.reunionV1.imprintMaxRadiusCells
  );

  // Build an action path that visits maze.exit and continues onward to a family member.
  const toExit = shortestPath(maze, maze.exit);
  const backFromExit = toExit
    .slice()
    .reverse()
    .map((d) => ({ N: 'S', S: 'N', E: 'W', W: 'E' })[d] as Direction);
  const toMother = shortestPath(maze, round.targets.mother);
  const actions = compress([
    { type: 'sonar' },
    ...[...toExit, ...backFromExit, ...toMother].map((direction) => ({
      type: 'move' as const,
      direction,
    })),
  ]);

  // Standard exit mode would reject actions after reaching maze.exit; exploration mode allows continuing.
  expect(() => replay(maze, actions)).toThrow('Actions after completion.');
  const explored = replay(maze, actions, { stopAtExit: false });
  expect(explored.completed).toBe(false);
  expect(explored.walkedCellIds).toContain(
    `C:${round.targets.mother.x}:${round.targets.mother.y}`
  );

  let now = 0;
  const controller = new GameController(maze, () => now, { stopAtExit: false });
  for (const dir of [...toExit, ...backFromExit]) {
    controller.move(dir, now);
    now += gameConfig.moveCooldownMs;
  }
  expect(controller.getSnapshot().phase).toBe('playing');

  // Verify 3-hit imprint + reveal timing for rulesVersion 5.
  expect(controller.sendEcho()).toBe(true);
  const pulse = controller.getSnapshot().pulses[0]!;
  const visuals = new SonarVisuals(maze.width, maze.height, undefined, rules);
  const hit = pulse.result.wallArrivalData.find((h) => h.arrivalStep === 0)!;
  const idx = visuals.walls.findIndex((w) => w.id === hit.wallId);
  const duration = rules.revealHoldMs + gameConfig.revealFadeMs;
  visuals.update([pulse], pulse.startedAtMs + duration - 1, false);
  expect(visuals.strengths[idx]! > 0).toBe(true);
  visuals.update([pulse], pulse.startedAtMs + duration, false);
  expect(visuals.strengths[idx]).toBe(
    visibleWalls([pulse], pulse.startedAtMs + duration, false, rules).get(
      hit.wallId
    ) ?? 0
  );

  let history = emptyImprintHistory();
  for (let i = 0; i < 3; i++) {
    history = applyImprintPulse(
      history,
      i + 1,
      {
        wallArrivalData: [{ wallId: 'H:0:0', arrivalStep: 1, distanceUnits: 1 }],
        reflectedSegments: [],
      },
      5,
      rules.imprintMaxRadiusCells
    ).history;
    expect(history.walls.get('H:0:0')?.imprinted).toBe(i === 2);
  }
});
