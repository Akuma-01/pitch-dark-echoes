import { gameConfig } from '../config/gameConfig';
import type { Direction } from '../types/maze';
import type { VerificationReasonCode } from './types';
export class ActionError extends Error {
  constructor(
    message: string,
    readonly code: VerificationReasonCode = 'INVALID_ACTIONS'
  ) {
    super(message);
  }
}
export type Action = { type: 'move'; direction: Direction } | { type: 'sonar' };
export type RleAction =
  { type: 'move'; direction: Direction; steps: number } | { type: 'sonar' };
export function validateActions(value: unknown): {
  actions: RleAction[];
  count: number;
  pulses: number;
} {
  if (!Array.isArray(value) || value.length > gameConfig.run.maxEntries)
    throw new ActionError('Invalid action count.');
  let count = 0,
    pulses = 0;
  const actions: RleAction[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object')
      throw new ActionError('Invalid action.');
    if (item.type === 'sonar' && Object.keys(item).length === 1) {
      pulses++;
      count++;
      actions.push({ type: 'sonar' });
    } else if (
      item.type === 'move' &&
      Object.keys(item).length === 3 &&
      ['N', 'E', 'S', 'W'].includes(item.direction) &&
      Number.isSafeInteger(item.steps) &&
      item.steps > 0 &&
      item.steps <= gameConfig.run.maxRleSteps
    ) {
      count += item.steps;
      actions.push({
        type: 'move',
        direction: item.direction,
        steps: item.steps,
      });
    } else throw new ActionError('Malformed action.');
    if (count > gameConfig.run.maxActions || pulses > gameConfig.run.maxPulses)
      throw new ActionError('Action budget exceeded.');
  }
  return { actions, count, pulses };
}
export function appendAction(log: RleAction[], action: Action): void {
  const last = log.at(-1);
  if (
    action.type === 'move' &&
    last?.type === 'move' &&
    last.direction === action.direction &&
    last.steps < gameConfig.run.maxRleSteps
  )
    last.steps++;
  else
    log.push(action.type === 'move' ? { ...action, steps: 1 } : { ...action });
}
export function compress(actions: readonly Action[]): RleAction[] {
  const result: RleAction[] = [];
  for (const a of actions) appendAction(result, a);
  return result;
}
export function expand(value: unknown): Action[] {
  const { actions } = validateActions(value);
  const result: Action[] = [];
  for (const a of actions)
    if (a.type === 'sonar') result.push(a);
    else
      for (let i = 0; i < a.steps; i++)
        result.push({ type: 'move', direction: a.direction });
  return result;
}
export function isPrefix(
  prefix: readonly Action[],
  full: readonly Action[]
): boolean {
  return (
    prefix.length <= full.length &&
    prefix.every(
      (a, i) =>
        a.type === full[i]!.type &&
        (a.type === 'sonar' ||
          a.direction === (full[i] as { direction: Direction }).direction)
    )
  );
}
