import { CommunitySignal, CommunityResults } from '../community/Community';
import type { SerializedMaze } from '../../shared/challenge/dailyChallenge';
import { useCallback, useEffect, useRef, useState } from 'react';
import { decodeMaze } from '../../shared/challenge/dailyChallenge';
import type {
  ActiveResponse,
  PublicRun,
  RunMode,
} from '../../shared/runs/types';
import { copy } from '../../shared/copy';
import { usePreferences } from '../game/usePreferences';
import { GameScreen } from './GameScreen';
import { SignalMark } from '../components/SignalMark';
import { RunRequestError, RunSession, runRequest } from '../game/RunSession';

export function DailyGame() {
  const preferences = usePreferences();
  const pendingMapReveal = useRef(false);
  // Restored terminal results arrive through /active, independently of this callback.
  function finishSession(next: PublicRun) {
    pendingMapReveal.current =
      next.mode === 'ranked' && next.status === 'verified';
    setRun(next);
  }
  const takeMapReveal = useCallback(() => {
    const pending = pendingMapReveal.current;
    pendingMapReveal.current = false;
    return pending;
  }, []);
  const [chamber, setChamber] = useState<SerializedMaze>();
  const [ready, setReady] = useState(false),
    [attempt, setAttempt] = useState(0),
    [error, setError] = useState('');
  const [run, setRun] = useState<PublicRun | null>(null),
    [available, setAvailable] = useState(true);
  const [session, setSession] = useState<RunSession>();
  const [starting, setStarting] = useState(false);
  const [startId, setStartId] = useState(() => crypto.randomUUID());
  useEffect(() => {
    let active = true;
    void runRequest<ActiveResponse>('active')
      .then((data) => {
        if (!active) return;
        setRun(data.run);
        setAvailable(data.rankedAvailable);
        if (data.run?.status === 'active')
          setSession(new RunSession(data.run, finishSession, setError));
        setReady(true);
        setError('');
      })
      .catch((error) => {
        if (active)
          setError(
            error instanceof RunRequestError
              ? error.message
              : copy.runRequestFailed
          );
      });
    return () => {
      active = false;
    };
  }, [attempt]);
  useEffect(() => () => session?.dispose(), [session]);
  async function start(mode: RunMode) {
    if (starting) return;
    setStarting(true);
    try {
      const next = await runRequest<PublicRun>('start', {
        mode,
        requestId: startId,
      });
      pendingMapReveal.current = false;
      setRun(next);
      setSession(new RunSession(next, finishSession, setError));
      setAvailable(false);
      setError('');
      setStartId(crypto.randomUUID());
    } catch {
      setError(copy.runRequestFailed);
    } finally {
      setStarting(false);
    }
  }
  if (chamber)
    return (
      <>
        <GameScreen
          preferences={preferences}
          maze={decodeMaze(chamber)}
          label={copy.chamberLabel}
          wonNote={copy.chamberWon}
        />
        <div className="screen">
          <button onClick={() => setChamber(undefined)}>
            {copy.returnDaily}
          </button>
        </div>
      </>
    );
  if (run?.status === 'active' && session)
    return (
      <>
        <GameScreen
          key={run.runId}
          preferences={preferences}
          maze={decodeMaze(run.challenge.maze)}
          label={run.mode === 'ranked' ? copy.rankedLabel : copy.practiceLabel}
          session={session}
          verificationFailed={error === copy.submitFailed}
          retryVerification={() => {
            setError('');
            void session.submit();
          }}
        />
        <div className="screen">
          <CommunitySignal open={setChamber} />
        </div>
        {error && error !== copy.submitFailed && (
          <div className="screen" role="alert">
            <p>{error}</p>
            {error === copy.runConflict ? (
              <button onClick={() => window.location.reload()}>
                {copy.reloadRun}
              </button>
            ) : (
              <button onClick={() => void session.flush(true)}>
                {copy.retrySave}
              </button>
            )}
          </div>
        )}
      </>
    );
  return (
    <main className="screen status-screen">
      <SignalMark />
      <h1>{copy.titleMain}</h1>
      {!ready && !error && <p role="status">{copy.loading}</p>}
      {error && (
        <>
          <p role="alert">{error}</p>
          <button
            onClick={() => {
              setError('');
              setAttempt((n) => n + 1);
            }}
          >
            {copy.retry}
          </button>
        </>
      )}
      {ready && (
        <>
          {run && (
            <section>
              <p>
                {run.mode === 'practice'
                  ? copy.practiceLabel
                  : copy.rankedLabel}
              </p>
              <h2>
                {run.status === 'verified' ? copy.verified : copy.runEnded}
              </h2>
              {run.result && (
                <p>
                  {copy.resultSummary(
                    run.result.effectiveEchoCost,
                    run.result.collisions,
                    run.result.completionTimeMs
                  )}
                </p>
              )}
              <p>
                {run.status === 'expired'
                  ? copy.expiredRun
                  : run.status === 'rejected'
                    ? copy.rejectedRun
                    : ''}
              </p>
            </section>
          )}
          {run && (
            <CommunityResults
              takeReveal={takeMapReveal}
              reducedMotion={preferences.reducedMotion}
            />
          )}
          <p>{copy.rankedRules}</p>
          <button
            className="primary"
            disabled={starting}
            onClick={() => void start(available ? 'ranked' : 'practice')}
          >
            {available ? copy.startRanked : copy.startPractice}
          </button>
        </>
      )}
      <CommunitySignal open={setChamber} />
    </main>
  );
}
