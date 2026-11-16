import { useEffect, useState } from 'react';

export function readPreference(key: string): boolean | null {
  try {
    const value = localStorage.getItem(`pitch-dark:${key}`);
    return value === 'true' ? true : value === 'false' ? false : null;
  } catch {
    return null;
  }
}
function save(key: string, value: boolean): void {
  try {
    localStorage.setItem(`pitch-dark:${key}`, String(value));
  } catch {
    /* Settings still work for this visit. */
  }
}
export function usePreferences() {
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
  return {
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
