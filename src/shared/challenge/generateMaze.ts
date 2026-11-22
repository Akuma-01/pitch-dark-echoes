import { gameConfig } from '../config/gameConfig';
import {
  type CompactMaze,
  setWall,
  wallBits,
  MIRROR_FORWARD,
  MIRROR_BACKWARD,
  validateCompactMaze,
} from '../maze/compactMaze';
import { directions, offsets } from '../maze/mazeIds';

export function seededRandom(seed: number): () => number {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
    throw new Error('Invalid seed.');
  let state = seed || 0x6d2b79f5;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return state >>> 0;
  };
}
export function distancesFromStart(maze: CompactMaze): Int32Array {
  const distances = new Int32Array(maze.cells.length).fill(-1);
  const queue = new Int32Array(maze.cells.length);
  let head = 0,
    tail = 0;
  const start = maze.start.y * maze.width + maze.start.x;
  distances[start] = 0;
  queue[tail++] = start;
  while (head < tail) {
    const index = queue[head++]!,
      x = index % maze.width,
      y = Math.floor(index / maze.width);
    for (const direction of directions) {
      if (maze.cells[index]! & wallBits[direction]) continue;
      const delta = offsets[direction],
        nx = x + delta.x,
        ny = y + delta.y;
      if (nx < 0 || ny < 0 || nx >= maze.width || ny >= maze.height) continue;
      const next = ny * maze.width + nx;
      if (distances[next] !== -1) continue;
      distances[next] = distances[index]! + 1;
      queue[tail++] = next;
    }
  }
  return distances;
}
export function validateGeneratedMaze(maze: CompactMaze): {
  routeLength: number;
  deadEnds: number;
  mirrors: number;
} {
  validateCompactMaze(maze);
  const config = gameConfig.dailyV1;
  if (maze.width !== config.width || maze.height !== config.height)
    throw new Error('Invalid daily dimensions.');
  const distances = distancesFromStart(maze);
  if (distances.some((distance) => distance < 0))
    throw new Error('Disconnected maze.');
  const routeLength = distances[maze.exit.y * maze.width + maze.exit.x]!;
  if (routeLength < config.minRouteCells || routeLength > config.maxRouteCells)
    throw new Error('Invalid route length.');
  let deadEnds = 0,
    mirrors = 0;
  for (let i = 0; i < maze.cells.length; i++) {
    const value = maze.cells[i]!;
    const open = ~value & 15;
    let count = 0;
    for (const direction of directions) if (open & wallBits[direction]) count++;
    if (count === 1) deadEnds++;
    if (value & (MIRROR_FORWARD | MIRROR_BACKWARD)) {
      const start = i === maze.start.y * maze.width + maze.start.x,
        exit = i === maze.exit.y * maze.width + maze.exit.x;
      const forward = open === 9 || open === 6,
        backward = open === 3 || open === 12;
      if (
        start ||
        exit ||
        (!forward && !backward) ||
        Boolean(value & MIRROR_FORWARD) !== forward
      )
        throw new Error('Invalid mirror placement.');
      mirrors++;
    }
  }
  if (
    deadEnds * 100 < config.minDeadEndPercent * maze.cells.length ||
    deadEnds * 100 > config.maxDeadEndPercent * maze.cells.length
  )
    throw new Error('Invalid dead-end density.');
  if (mirrors !== config.mirrorCount) throw new Error('Invalid mirror count.');
  return { routeLength, deadEnds, mirrors };
}

// Version 1 is frozen: any algorithm/balance change requires a new generator version.
export function generateMazeV1(seed: number, challengeId: string): CompactMaze {
  const maze = carveMaze(seed, challengeId, gameConfig.dailyV1);
  validateGeneratedMaze(maze);
  return maze;
}
export function generateChamber() {
  return carveMaze(
    gameConfig.chamberV1.seed,
    'chamber:v1',
    gameConfig.chamberV1
  );
}
function carveMaze(
  seed: number,
  challengeId: string,
  {
    width,
    height,
    mirrorCount,
  }: { width: number; height: number; mirrorCount: number }
): CompactMaze {
  const maze: CompactMaze = {
    challengeId,
    generatorVersion: 1,
    width,
    height,
    start: { x: 0, y: 0 },
    exit: { x: 0, y: 0 },
    cells: new Uint8Array(width * height).fill(15),
  };
  const random = seededRandom(seed),
    seen = new Uint8Array(width * height),
    stack = [0];
  seen[0] = 1;
  while (stack.length) {
    const index = stack[stack.length - 1]!,
      x = index % width,
      y = Math.floor(index / width);
    const options = directions.filter((direction) => {
      const d = offsets[direction],
        nx = x + d.x,
        ny = y + d.y;
      return (
        nx >= 0 &&
        ny >= 0 &&
        nx < width &&
        ny < height &&
        !seen[ny * width + nx]
      );
    });
    if (!options.length) {
      stack.pop();
      continue;
    }
    const direction = options[random() % options.length]!;
    setWall(maze, { x, y }, direction, false);
    const d = offsets[direction],
      next = (y + d.y) * width + x + d.x;
    seen[next] = 1;
    stack.push(next);
  }
  const distances = distancesFromStart(maze);
  let farthest = 0;
  for (let i = 1; i < distances.length; i++)
    if (distances[i]! > distances[farthest]!) farthest = i;
  const placed: CompactMaze = {
    ...maze,
    exit: { x: farthest % width, y: Math.floor(farthest / width) },
  };
  const candidates: number[] = [];
  for (let i = 1; i < maze.cells.length; i++) {
    const open = ~maze.cells[i]! & 15;
    if (i !== farthest && [3, 6, 9, 12].includes(open)) candidates.push(i);
  }
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = random() % (i + 1);
    [candidates[i], candidates[j]] = [candidates[j]!, candidates[i]!];
  }
  for (const index of candidates.slice(0, mirrorCount)) {
    const open = ~maze.cells[index]! & 15;
    maze.cells[index]! |=
      open === 9 || open === 6 ? MIRROR_FORWARD : MIRROR_BACKWARD;
  }
  validateCompactMaze(placed);
  return placed;
}
