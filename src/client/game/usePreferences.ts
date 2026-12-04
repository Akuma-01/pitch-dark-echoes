import { useEffect, useState } from 'react';

import {
  appearances,
  type Appearance,
  type CharacterRole,
  type Characters,
} from './characters';

function readAppearance(role: CharacterRole): Appearance {
  try {
    const value = localStorage.getItem(`pitch-dark:${role}-appearance`);
    return appearances.find((item) => item === value) ?? 'neutral';
  } catch {
    return 'neutral';
  }
}

export function readPreference(key: string): boolean | null {
  try {
    const value = localStorage.getItem(`pitch-dark:${key}`);
    return value === 'true' ? true : value === 'false' ? false : null;
  } catch {
    return null;
  }
}
function save(key: string, value: boolean | Appearance): void {
  try {
    localStorage.setItem(`pitch-dark:${key}`, String(value));
  } catch {
    /* Settings still work for this visit. */
  }
}
export function usePreferences() {
  const [characters, setCharacters] = useState<Characters>(() => ({
    player: readAppearance('player'),
    partner: readAppearance('partner'),
  }));
  function selectCharacter(role: CharacterRole, value: Appearance) {
    setCharacters((previous) => ({ ...previous, [role]: value }));
    save(`${role}-appearance`, value);
  }
  const [muted, setMuted] = useState(() => readPreference('muted') ?? false);
  const [motionOverride, setMotionOverride] = useState(() =>
    readPreference('reduced-motion')
  );
  const [systemMotion, setSystemMotion] = useState(
    () => matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => setSystemMotion(media.matches);
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);
  const reducedMotion = motionOverride ?? systemMotion;
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.reducedMotion = String(reducedMotion);
    }
  }, [reducedMotion]);
  return {
    characters,
    selectCharacter,
    muted,
    reducedMotion,
    toggleMuted: () => {
      save('muted', !muted);
      setMuted(!muted);
    },
    toggleMotion: () => {
      save('reduced-motion', !reducedMotion);
      setMotionOverride(!reducedMotion);
    },
  };
}
