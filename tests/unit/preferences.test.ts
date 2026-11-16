import { afterEach, expect, it, vi } from 'vitest';
import { readPreference } from '../../src/client/game/usePreferences';

afterEach(() => vi.unstubAllGlobals());
it('loads only explicit persisted booleans', () => {
  const getItem = vi.fn();
  vi.stubGlobal('localStorage', { getItem });
  getItem.mockReturnValue('true');
  expect(readPreference('muted')).toBe(true);
  expect(getItem).toHaveBeenCalledWith('pitch-dark:muted');
  getItem.mockReturnValue('false');
  expect(readPreference('muted')).toBe(false);
  getItem.mockReturnValue('garbage');
  expect(readPreference('muted')).toBeNull();
});
it('keeps play available when storage is denied', () => {
  vi.stubGlobal('localStorage', {
    getItem: () => {
      throw new Error('blocked');
    },
  });
  expect(readPreference('muted')).toBeNull();
});
