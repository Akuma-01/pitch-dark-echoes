import { dailyV2, gameConfig, type Difficulty } from '../config/gameConfig';
import {
  type CompactMaze,
  hasCell,
  mirrorAt,
  setWall,
  wallBits,
  MIRROR_FORWARD,
  MIRROR_BACKWARD,
  validateCompactMaze,
} from '../maze/compactMaze';
import { directions, offsets } from '../maze/mazeIds';
import { cornerMirror } from '../maze/mirrorMount';
import { familyMemberIds, type FamilyMemberId } from '../reunion/family';
import type { CellPosition } from '../types/maze';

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
export function distancesFromCell(
  maze: CompactMaze,
  origin: CellPosition
): Int32Array {
  const distances = new Int32Array(maze.cells.length).fill(-1);
  const queue = new Int32Array(maze.cells.length);
  let head = 0,
    tail = 0;
  const start = origin.y * maze.width + origin.x;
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
export function distancesFromStart(maze: CompactMaze): Int32Array {
  return distancesFromCell(maze, maze.start);
}
export function validateGeneratedMaze(maze: CompactMaze): {
  routeLength: number;
  deadEnds: number;
  mirrors: number;
} {
  validateCompactMaze(maze);
  const profile = maze.difficulty && dailyV2.profiles[maze.difficulty];
  const config = profile || gameConfig.dailyV1;
  if (maze.width !== config.width || maze.height !== config.height)
    throw new Error('Invalid daily dimensions.');
  const distances = distancesFromStart(maze);
  if (distances.some((distance) => distance < 0))
    throw new Error('Disconnected maze.');
  const routeLength = distances[maze.exit.y * maze.width + maze.exit.x]!;
  if (routeLength < config.minRouteCells || routeLength > config.maxRouteCells)
    throw new Error('Invalid route length.');
  let deadEnds = 0,
    mirrors = 0,
    branches = 0;
  for (let i = 0; i < maze.cells.length; i++) {
    const value = maze.cells[i]!;
    const open = ~value & 15;
    let count = 0;
    for (const direction of directions) if (open & wallBits[direction]) count++;
    if (count >= 3) branches++;
    if (count === 1) deadEnds++;
    if (value & (MIRROR_FORWARD | MIRROR_BACKWARD)) {
      const start = i === maze.start.y * maze.width + maze.start.x,
        exit = i === maze.exit.y * maze.width + maze.exit.x;
      const mount = cornerMirror(value);
      if (
        start ||
        exit ||
        !mount ||
        Boolean(value & MIRROR_FORWARD) !== (mount.orientation === '/')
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
  if (profile) {
    let turns = 0;
    let index = maze.exit.y * maze.width + maze.exit.x;
    let previous;
    while (distances[index]! > 0) {
      const direction = directions.find(
        (dir) =>
          !(maze.cells[index]! & wallBits[dir]) &&
          distances[index + offsets[dir].y * maze.width + offsets[dir].x] ===
            distances[index]! - 1
      )!;
      if (previous && previous !== direction) turns++;
      previous = direction;
      index += offsets[direction].y * maze.width + offsets[direction].x;
    }
    if (branches < profile.minBranches || turns < profile.minTurns)
      throw new Error('Insufficient route complexity.');
  }
  return { routeLength, deadEnds, mirrors };
}

// Version 1 is frozen: any algorithm/balance change requires a new generator version.
export function generateMazeV1(seed: number, challengeId: string): CompactMaze {
  const maze = carveMaze(seed, challengeId, gameConfig.dailyV1);
  validateGeneratedMaze(maze);
  return maze;
}
export function generateMazeV2(
  seed: number,
  id: string,
  difficulty: Difficulty
): CompactMaze {
  const maze = {
    ...carveMaze(seed, id, dailyV2.profiles[difficulty]),
    generatorVersion: 2,
    rulesVersion: 4 as const,
    difficulty,
  };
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
function mazeStats(maze: CompactMaze) {
  const distances = distancesFromStart(maze);
  if (distances.some((distance) => distance < 0))
    throw new Error('Disconnected maze.');
  let deadEnds = 0,
    mirrors = 0,
    branches = 0;
  for (let i = 0; i < maze.cells.length; i++) {
    const value = maze.cells[i]!;
    const open = ~value & 15;
    let count = 0;
    for (const direction of directions) if (open & wallBits[direction]) count++;
    if (count >= 3) branches++;
    if (count === 1) deadEnds++;
    if (value & (MIRROR_FORWARD | MIRROR_BACKWARD)) {
      const start = i === maze.start.y * maze.width + maze.start.x,
        exit = i === maze.exit.y * maze.width + maze.exit.x;
      const mount = cornerMirror(value);
      if (
        start ||
        exit ||
        !mount ||
        Boolean(value & MIRROR_FORWARD) !== (mount.orientation === '/')
      )
        throw new Error('Invalid mirror placement.');
      mirrors++;
    }
  }
  let turns = 0;
  let index = maze.exit.y * maze.width + maze.exit.x;
  let previous;
  while (distances[index]! > 0) {
    const direction = directions.find(
      (dir) =>
        !(maze.cells[index]! & wallBits[dir]) &&
        distances[index + offsets[dir].y * maze.width + offsets[dir].x] ===
          distances[index]! - 1
    )!;
    if (previous && previous !== direction) turns++;
    previous = direction;
    index += offsets[direction].y * maze.width + offsets[direction].x;
  }
  return { distances, deadEnds, mirrors, branches, turns };
}
function placeFamilyTargets(
  maze: CompactMaze,
  seed: number,
  distances: Int32Array
): Record<FamilyMemberId, CellPosition> {
  const config = gameConfig.reunionV1;
  const random = seededRandom((seed ^ 0x9e3779b9) >>> 0);
  const deadEndIndices: number[] = [];
  const otherIndices: number[] = [];
  for (let i = 1; i < maze.cells.length; i++) {
    const pos = { x: i % maze.width, y: Math.floor(i / maze.width) };
    if (
      distances[i]! < config.minTargetDistanceFromStart ||
      mirrorAt(maze, pos)
    )
      continue;
    const open = ~maze.cells[i]! & 15;
    let openCount = 0;
    for (const d of directions) if (open & wallBits[d]) openCount++;
    if (openCount === 1) deadEndIndices.push(i);
    else otherIndices.push(i);
  }
  const shuffle = (list: number[]) => {
    for (let i = list.length - 1; i > 0; i--) {
      const j = random() % (i + 1);
      [list[i], list[j]] = [list[j]!, list[i]!];
    }
  };
  shuffle(deadEndIndices);
  shuffle(otherIndices);
  const candidates = [...deadEndIndices, ...otherIndices];
  for (const minSep of [12, 9, config.minTargetSeparation]) {
    const chosen: { pos: CellPosition; dists: Int32Array }[] = [];
    for (const idx of candidates) {
      const pos = { x: idx % maze.width, y: Math.floor(idx / maze.width) };
      if (chosen.every((c) => c.dists[idx]! >= minSep)) {
        chosen.push({ pos, dists: distancesFromCell(maze, pos) });
        if (chosen.length === familyMemberIds.length) {
          const targets = {} as Record<FamilyMemberId, CellPosition>;
          familyMemberIds.forEach((id, k) => {
            targets[id] = chosen[k]!.pos;
          });
          return targets;
        }
      }
    }
  }
  throw new Error('Could not place separated family members.');
}
export function validateReunionMaze(
  maze: CompactMaze,
  targets: Record<FamilyMemberId, CellPosition>
): { deadEnds: number; mirrors: number; branches: number; turns: number } {
  validateCompactMaze(maze);
  if (maze.rulesVersion !== 5) throw new Error('Invalid reunion rules version.');
  const config = gameConfig.reunionV1;
  const stats = mazeStats(maze);
  if (
    stats.deadEnds * 100 < config.minDeadEndPercent * maze.cells.length ||
    stats.deadEnds * 100 > config.maxDeadEndPercent * maze.cells.length
  )
    throw new Error('Invalid reunion dead-end density.');
  if (stats.mirrors !== config.mirrorCount)
    throw new Error('Invalid reunion mirror count.');
  if (stats.branches < config.minBranches || stats.turns < config.minTurns)
    throw new Error('Insufficient reunion complexity.');
  const placed: { pos: CellPosition; dists: Int32Array }[] = [];
  for (const id of familyMemberIds) {
    const pos = targets[id];
    if (!pos || !hasCell(maze, pos))
      throw new Error('Invalid family member position.');
    if (pos.x === maze.start.x && pos.y === maze.start.y)
      throw new Error('Family member cannot start on origin.');
    if (mirrorAt(maze, pos))
      throw new Error('Family member cannot occupy mirror cell.');
    const index = pos.y * maze.width + pos.x;
    if (stats.distances[index]! < config.minTargetDistanceFromStart)
      throw new Error('Family member too close to start.');
    for (const prev of placed) {
      if (prev.dists[index]! < config.minTargetSeparation)
        throw new Error('Family members too close together.');
    }
    placed.push({ pos, dists: distancesFromCell(maze, pos) });
  }
  return {
    deadEnds: stats.deadEnds,
    mirrors: stats.mirrors,
    branches: stats.branches,
    turns: stats.turns,
  };
}
export function generateReunionMaze(
  seed: number,
  roundId: string
): { maze: CompactMaze; targets: Record<FamilyMemberId, CellPosition> } {
  const carved = carveMaze(seed, roundId, gameConfig.reunionV1);
  const maze: CompactMaze = {
    ...carved,
    rulesVersion: 5,
  };
  const stats = mazeStats(maze);
  const targets = placeFamilyTargets(maze, seed, stats.distances);
  validateReunionMaze(maze, targets);
  return { maze, targets };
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
    if (i !== farthest && cornerMirror(maze.cells[i]!)) candidates.push(i);
  }
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = random() % (i + 1);
    [candidates[i], candidates[j]] = [candidates[j]!, candidates[i]!];
  }
  for (const index of candidates.slice(0, mirrorCount)) {
    const mount = cornerMirror(maze.cells[index]!)!;
    maze.cells[index]! |=
      mount.orientation === '/' ? MIRROR_FORWARD : MIRROR_BACKWARD;
  }
  validateCompactMaze(placed);
  return placed;
}
