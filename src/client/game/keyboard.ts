import type { Direction } from '../../shared/types/maze';

const bindings: Readonly<Record<string, Direction>> = {
  ArrowUp: 'N',
  ArrowRight: 'E',
  ArrowDown: 'S',
  ArrowLeft: 'W',
  w: 'N',
  d: 'E',
  s: 'S',
  a: 'W',
};
export function movementKey(
  event: Pick<
    KeyboardEvent,
    'key' | 'repeat' | 'altKey' | 'ctrlKey' | 'metaKey'
  >,
  editing: boolean
): Direction | undefined {
  if (editing || event.repeat || event.altKey || event.ctrlKey || event.metaKey)
    return undefined;
  return bindings[event.key.length === 1 ? event.key.toLowerCase() : event.key];
}
