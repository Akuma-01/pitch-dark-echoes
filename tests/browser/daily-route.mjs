export function keysToExit({ start, exit, cells, width }) {
  const goal = exit.y * width + exit.x,
    queue = [[start.y * width + start.x, []]],
    seen = new Set();
  for (const [cell, keys] of queue) {
    if (cell === goal) return keys;
    if (seen.has(cell)) continue;
    seen.add(cell);
    for (const [wall, offset, key] of [
      [1, -width, 'ArrowUp'],
      [2, 1, 'ArrowRight'],
      [4, width, 'ArrowDown'],
      [8, -1, 'ArrowLeft'],
    ]) {
      if (!(cells[cell] & wall)) queue.push([cell + offset, [...keys, key]]);
    }
  }
  throw Error('Unreachable test maze exit');
}
