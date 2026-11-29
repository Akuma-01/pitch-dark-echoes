import { useEffect, useState } from 'react';
import { copy } from '../../shared/copy';
import type { ActiveSession } from '../game/RunSession';

export function RunCountdown({
  session,
  stopped,
}: {
  session: Pick<ActiveSession, 'remainingMs' | 'checkTimeout'>;
  stopped: boolean;
}) {
  const [seconds, setSeconds] = useState(() =>
    Math.ceil(session.remainingMs() / 1000)
  );
  useEffect(() => {
    if (stopped) return;
    let requested = false;
    const tick = () => {
      const remaining = session.remainingMs();
      setSeconds(Math.ceil(remaining / 1000));
      if (remaining > 0) requested = false;
      else if (!requested) {
        requested = true;
        void session.checkTimeout().then((stillActive) => {
          if (stillActive) requested = false;
        });
      }
    };
    tick();
    const timer = window.setInterval(tick, 250);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('pageshow', tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('pageshow', tick);
    };
  }, [session, stopped]);
  return (
    <span
      role="timer"
      aria-label={copy.timeLeft}
      className="run-clock"
      data-warning={seconds < 15 ? 'urgent' : seconds < 60 ? 'low' : undefined}
    >
      {copy.duration(seconds * 1000)}
    </span>
  );
}
