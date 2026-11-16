import { cellId, directions, wallId } from '../../src/shared/maze/mazeIds';
import type {
  Direction,
  MazeDefinition,
  WallSegment,
} from '../../src/shared/types/maze';

export function testMaze(
  width: number,
  height: number,
  blocked: readonly string[] = [],
  mirrorCells: MazeDefinition['mirrorCells'] = {}
): MazeDefinition {
  const walls: Record<string, WallSegment> = {};
  const cellEdges: Record<string, Record<Direction, string | null>> = {};
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const edges = {} as Record<Direction, string | null>;
      for (const direction of directions) {
        const id = wallId({ x, y }, direction);
        const boundary =
          (direction === 'N' && y === 0) ||
          (direction === 'S' && y === height - 1) ||
          (direction === 'W' && x === 0) ||
          (direction === 'E' && x === width - 1);
        edges[direction] = boundary || blocked.includes(id) ? id : null;
        if (edges[direction]) walls[id] = { id, material: 'solid' };
      }
      cellEdges[cellId({ x, y })] = edges;
    }
  return {
    challengeId: 'test',
    generatorVersion: 0,
    width,
    height,
    start: { x: 0, y: 0 },
    exit: { x: width - 1, y: height - 1 },
    walls,
    cellEdges,
    mirrorCells,
  };
}
