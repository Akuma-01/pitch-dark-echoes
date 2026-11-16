import type { CellPosition, Direction } from '../types/maze';

export const directions: readonly Direction[] = ['N', 'E', 'S', 'W'];
export const offsets: Readonly<Record<Direction, CellPosition>> = {
  N: { x: 0, y: -1 },
  E: { x: 1, y: 0 },
  S: { x: 0, y: 1 },
  W: { x: -1, y: 0 },
};
export const cellId = ({ x, y }: CellPosition): string => `C:${x}:${y}`;
export function wallId({ x, y }: CellPosition, direction: Direction): string {
  switch (direction) {
    case 'N':
      return `H:${x}:${y}`;
    case 'S':
      return `H:${x}:${y + 1}`;
    case 'W':
      return `V:${x}:${y}`;
    case 'E':
      return `V:${x + 1}:${y}`;
  }
}
