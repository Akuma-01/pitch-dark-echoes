import { useEffect, useState } from 'react';
import {
  decodeMaze,
  type ChallengeResponse,
} from '../../shared/challenge/dailyChallenge';
import type { CompactMaze } from '../../shared/maze/compactMaze';
import { copy } from '../../shared/copy';
import { GameScreen } from './GameScreen';
import { SignalMark } from '../components/SignalMark';

export function DailyGame() {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<
    { maze: CompactMaze; date: string } | undefined
  >();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    let active = true;
    const timer = window.setTimeout(() => abort.abort(), 8000);
    async function load() {
      try {
        const response = await fetch('/api/challenge', {
          signal: abort.signal,
          cache: 'no-store',
        });
        if (!response.ok) throw new Error('Daily challenge unavailable.');
        const data = (await response.json()) as ChallengeResponse;
        const maze = decodeMaze(data.maze);
        if (maze.challengeId !== data.challenge.id)
          throw new Error('Challenge mismatch.');
        if (active) setLoaded({ maze, date: data.challenge.utcDate });
      } catch {
        if (active) setFailed(true);
      } finally {
        window.clearTimeout(timer);
      }
    }
    void load();
    return () => {
      active = false;
      abort.abort();
      window.clearTimeout(timer);
    };
  }, [attempt]);
  if (loaded)
    return (
      <GameScreen
        key={loaded.maze.challengeId}
        maze={loaded.maze}
        label={`${loaded.date} · ${copy.dailyPreview}`}
      />
    );
  return (
    <main className="screen status-screen">
      <SignalMark />
      <h1>{copy.titleMain}</h1>
      <p role={failed ? 'alert' : 'status'}>
        {failed ? copy.dailyUnavailable : copy.loading}
      </p>
      {failed && (
        <button
          className="primary"
          onClick={() => {
            setFailed(false);
            setAttempt((n) => n + 1);
          }}
        >
          {copy.retry}
        </button>
      )}
    </main>
  );
}
