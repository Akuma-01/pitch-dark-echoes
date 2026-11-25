import { expect, it } from 'vitest';
import { generateChallenge } from '../../src/server/challenge/generateChallenge';
import {
  decodeMaze,
  type SerializedMaze,
} from '../../src/shared/challenge/dailyChallenge';
import { gameConfig } from '../../src/shared/config/gameConfig';
import { compress, expand, type Action } from '../../src/shared/runs/actions';
import { replay } from '../../src/shared/runs/replay';
import { traceSonar } from '../../src/shared/sonar/traceSonar';
import { keysToExit } from '../browser/daily-route.mjs';

const vectors = [
  { direction: 'N', dx: 0, dy: -1 },
  { direction: 'E', dx: 1, dy: 0 },
  { direction: 'S', dx: 0, dy: 1 },
  { direction: 'W', dx: -1, dy: 0 },
] as const;
const arrowIndex = {
  ArrowUp: 0,
  ArrowRight: 1,
  ArrowDown: 2,
  ArrowLeft: 3,
} as const;

function walls(maze: SerializedMaze, x: number, y: number) {
  const bits = maze.cells[y * maze.width + x]!;
  return [
    bits & 1 ? `H:${x}:${y}` : null,
    bits & 2 ? `V:${x + 1}:${y}` : null,
    bits & 4 ? `H:${x}:${y + 1}` : null,
    bits & 8 ? `V:${x}:${y}` : null,
  ];
}

// Read the published wall bits directly. The dot product selects the front
// and side edges, independently of the direction tables in the game tracer.
function wallDistances(maze: SerializedMaze, originX: number, originY: number) {
  const hits = new Map<string, number>();
  for (const initial of vectors) {
    let x = originX,
      y = originY;
    let dx: number = initial.dx,
      dy: number = initial.dy;
    let reflected = false;
    for (let step = 0; step <= gameConfig.sonarRangeCells; step++) {
      const tile = maze.cells[y * maze.width + x]!;
      if (step > 0 && !reflected && tile & 48) {
        [dx, dy] = tile & 16 ? [-dy, -dx] : [dy, dx];
        reflected = true;
      }
      const edges = walls(maze, x, y);
      let blocked = false;
      for (const [index, normal] of vectors.entries()) {
        const wall = edges[index];
        const facing = normal.dx * dx + normal.dy * dy;
        if (!wall || facing < 0) continue;
        hits.set(wall, Math.min(hits.get(wall) ?? step, step));
        if (facing === 1) blocked = true;
      }
      if (blocked) break;
      x += dx;
      y += dy;
    }
  }
  return hits;
}

function* dailyMazes() {
  for (let day = 0; day < 60; day++) {
    const date = new Date(Date.UTC(2027, 0, 1 + day))
      .toISOString()
      .slice(0, 10);
    yield {
      date,
      day,
      maze: generateChallenge(date, 'local-output-measurement-1').maze,
    };
  }
}

it('matches every wall and arrival step from every origin on 60 daily mazes', () => {
  let origins = 0,
    detections = 0;
  for (const { date, maze } of dailyMazes()) {
    const packed = decodeMaze(maze);
    for (let y = 0; y < maze.height; y++) {
      for (let x = 0; x < maze.width; x++) {
        const expected = [...wallDistances(maze, x, y)].map(
          ([wallId, step]) => ({
            wallId,
            distanceUnits: step,
            arrivalStep: step,
          })
        );
        const actual = traceSonar(packed, { x, y }, gameConfig.sonarRangeCells);
        const context = `${date} origin (${x}, ${y})`;
        const ordered = expected.sort((a, b) =>
          a.wallId < b.wallId ? -1 : a.wallId > b.wallId ? 1 : 0
        );
        expect(actual.wallArrivalData, context).toEqual(ordered);
        origins++;
        detections += expected.length;
      }
    }
  }
  expect(origins).toBe(6000);
  console.info(
    `Verified ${origins} pulse origins and ${detections} wall arrivals.`
  );
});

it('replays complete and partial routes exactly, including repeated collisions and sonar', () => {
  let runs = 0,
    rawBytes = 0,
    packedBytes = 0;
  for (const { date, day, maze } of dailyMazes()) {
    const route = keysToExit(maze);
    const packed = decodeMaze(maze);
    for (const completed of [false, true]) {
      const steps = completed ? route.length : Math.floor(route.length / 2);
      let { x, y } = maze.start;
      const walked = new Set([`C:${x}:${y}`]);
      const detected = new Map<string, number>(),
        legacyImprints = new Set<string>(),
        imprinted = new Set<string>();
      const actions: Action[] = [];
      let collisions = 0,
        sonarPulses = 0;
      for (const [index, key] of route.slice(0, steps).entries()) {
        if (index % 8 === 0) {
          actions.push({ type: 'sonar' });
          sonarPulses++;
          const radii = gameConfig.imprintRadiiCells;
          const radius = Math.min(
            gameConfig.imprintMaxRadiusCells,
            radii[Math.min(sonarPulses, radii.length) - 1]!
          );
          for (const [wall, distance] of wallDistances(maze, x, y)) {
            const count = (detected.get(wall) ?? 0) + 1;
            detected.set(wall, count);
            if (distance <= radius && count >= 2) legacyImprints.add(wall);
            if (distance <= radius && count >= 3) imprinted.add(wall);
          }
        }
        const blocked = walls(maze, x, y).findIndex(Boolean);
        if (index % 4 === 0 && blocked >= 0) {
          for (let attempt = 0; attempt < 1 + (day % 5); attempt++) {
            actions.push({
              type: 'move',
              direction: vectors[blocked]!.direction,
            });
            collisions++;
          }
        }
        const move = vectors[arrowIndex[key]];
        actions.push({ type: 'move', direction: move.direction });
        x += move.dx;
        y += move.dy;
        walked.add(`C:${x}:${y}`);
      }
      const context = `${date}, ${steps} steps`;
      const log = compress(actions);
      expect(expand(log), context).toEqual(actions);
      expect(
        replay({ ...packed, rulesVersion: 1 }, log).imprintedWallIds,
        context
      ).toEqual([...legacyImprints].sort());
      expect(replay(packed, log), context).toMatchObject({
        position: { x, y },
        steps,
        collisions,
        sonarPulses,
        completed,
        effectiveEchoCost:
          sonarPulses +
          Math.ceil(collisions / gameConfig.run.collisionsPerEcho),
        walkedCellIds: [...walked].sort(),
        imprintedWallIds: [...imprinted].sort(),
      });
      runs++;
      rawBytes += Buffer.byteLength(JSON.stringify(actions));
      packedBytes += Buffer.byteLength(JSON.stringify(log));
    }
  }
  expect(runs).toBe(120);
  console.info(
    `Verified ${runs} replays. Action JSON: ${rawBytes} bytes raw, ${packedBytes} bytes RLE.`
  );
});
