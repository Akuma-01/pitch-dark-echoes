import { gameConfig, gameplayRules } from '../config/gameConfig';
import { cellId } from '../maze/mazeIds';
import type { Maze } from '../maze/compactMaze';
import { mirrorMountAt, type MirrorMount } from '../maze/mirrorMount';
import { simulateMove } from '../movement/simulateMove';
import { traceSonar } from '../sonar/traceSonar';
import { applyImprintPulse, emptyImprintHistory } from '../imprint/echoImprint';
import { ActionError, expand, validateActions } from './actions';
import type { CellPosition } from '../types/maze';

export function pulseReplayCost(
  maze: Pick<Maze, 'width' | 'height' | 'difficulty' | 'rulesVersion'>
): number {
  const edges = maze.width * (maze.height + 1) + maze.height * (maze.width + 1);
  return 4 * (gameplayRules(maze).sonarRangeCells + 1) * 16 + edges * 2;
}
export function replay(
  maze: Maze,
  log: unknown,
  options: { stopAtExit?: boolean } = {}
) {
  const stopAtExit = options.stopAtExit ?? true;
  const checked = validateActions(log);
  const rules = gameplayRules(maze);
  const operations = checked.count + checked.pulses * pulseReplayCost(maze);
  if (operations > gameConfig.run.maxReplayOperations)
    throw new ActionError('Replay budget exceeded.');
  let position = maze.start,
    collisions = 0,
    steps = 0,
    pulses = 0,
    time = 0,
    lastMove = -Infinity,
    lastPulse = -Infinity;
  let history = emptyImprintHistory();
  const walked = new Set([cellId(position)]);
  const mirrors = new Map<
    string,
    { position: CellPosition; mount: MirrorMount; arrivedAtMs: number }
  >();
  for (const action of expand(checked.actions)) {
    if (stopAtExit && position.x === maze.exit.x && position.y === maze.exit.y)
      throw new ActionError('Actions after completion.');
    if (action.type === 'move') {
      const slow = Math.ceil(
        (gameConfig.moveCooldownMs * 100) / gameConfig.sonarMovementPercent
      );
      const expandingEnd =
        lastPulse + rules.sonarRangeCells * gameConfig.sonarStepMs;
      // Both feasible branches are monotone in prior action times: earliest scheduling is safe.
      time = Math.min(
        Math.max(time, lastMove + slow),
        Math.max(time, lastMove + gameConfig.moveCooldownMs, expandingEnd)
      );
      lastMove = time;
      const moved = simulateMove(maze, position, action.direction);
      position = moved.position;
      if (moved.collision) collisions++;
      else steps++;
      walked.add(cellId(position));
    } else {
      time = Math.max(time, lastPulse + gameConfig.sonarCooldownMs);
      lastPulse = time;
      pulses++;
      const result = traceSonar(maze, position, rules.sonarRangeCells);
      history = applyImprintPulse(
        history,
        pulses,
        result,
        maze.rulesVersion,
        rules.imprintMaxRadiusCells
      ).history;
      for (const cell of [
        position,
        ...result.reflectedSegments.map((s) => s.cell),
      ]) {
        const mount = mirrorMountAt(maze, cell);
        if (mount)
          mirrors.set(cellId(cell), {
            position: cell,
            mount,
            arrivedAtMs: 0,
          });
      }
    }
  }
  return {
    position,
    collisions,
    steps,
    sonarPulses: pulses,
    minimumTimeMs: time,
    lastMoveAtMs: lastMove,
    lastPulseAtMs: lastPulse,
    completed:
      stopAtExit && position.x === maze.exit.x && position.y === maze.exit.y,
    effectiveEchoCost:
      pulses + Math.ceil(collisions / gameConfig.run.collisionsPerEcho),
    imprintedWallIds: [...history.walls]
      .filter(([, h]) => h.imprinted)
      .map(([id]) => id)
      .sort(),
    walkedCellIds: [...walked].sort(),
    history,
    mirrors: [...mirrors.values()],
  };
}
