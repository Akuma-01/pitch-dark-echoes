export function requestExpandedMode(event: MouseEvent, entry: string): void {
  if (!event.isTrusted || entry !== 'game')
    throw new Error('Expected a user click on the game entry.');
  window.location.assign('/game.html');
}
