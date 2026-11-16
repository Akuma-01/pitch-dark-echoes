import { expect, it } from 'vitest';
import { cellId, offsets } from '../../src/shared/maze/mazeIds';
import { traceSonar } from '../../src/shared/sonar/traceSonar';
import type { Direction, MazeDefinition } from '../../src/shared/types/maze';
import { testMaze } from '../helpers/maze';

// Offline candidate: a cardinal ray reflects normally off a flat wall once.
function wallBounce(maze: MazeDefinition, range: number): Set<string> {
  let cell = { x: 0, y: 0 };
  let direction: Direction = 'E';
  let bounced = false;
  const hits = new Set<string>();
  for (let step = 0; step <= range; step++) {
    const edges = maze.cellEdges[cellId(cell)]!;
    for (const side of ['N', 'S'] as const)
      if (edges[side]) hits.add(edges[side]);
    const ahead = edges[direction];
    if (ahead) {
      hits.add(ahead);
      if (bounced) break;
      direction = 'W';
      bounced = true;
    } else {
      cell = { x: cell.x + offsets[direction].x, y: cell.y };
    }
  }
  return hits;
}

it('flat-wall reflection retraces a narrow corridor without adding wall discoveries', () => {
  const maze = testMaze(3, 1);
  const direct = new Set(
    traceSonar(maze, maze.start, 8).wallArrivalData.map((hit) => hit.wallId)
  );
  const reflected = wallBounce(maze, 8);
  expect(reflected.has('V:3:0')).toBe(true);
  expect([...reflected].filter((id) => !direct.has(id))).toEqual([]);
});
