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
import { CommunityDialog } from '../components/CommunityDialog';
import { CopyResult } from './CopyResult';
import { GameScreen } from './GameScreen';
import { SignalMark } from '../components/SignalMark';
import { RunRequestError, RunSession, runRequest } from '../game/RunSession';

export function DailyGame() {
  const [day, setDay] = useState<string>();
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
  const signal = (
    <CommunityDialog label={copy.communityEcho}>
      <CommunitySignal inDialog open={setChamber} onDay={setDay} />
    </CommunityDialog>
  );
  if (chamber)
    return (
      <GameScreen
        preferences={preferences}
        maze={decodeMaze(chamber)}
        label={copy.chamberLabel}
        wonNote={copy.chamberWon}
        extraControl={
          <button onClick={() => setChamber(undefined)}>
            {copy.returnDaily}
          </button>
        }
      />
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
          extraControl={signal}
          verificationFailed={error === copy.submitFailed}
          retryVerification={() => {
            setError('');
            void session.submit();
          }}
        />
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
    <main
      className={
        run ? 'screen status-screen run-result' : 'screen status-screen'
      }
    >
      {!run && <SignalMark />}
      <h1>
        {run
          ? run.status === 'verified'
            ? copy.won
            : copy.runEnded
          : copy.titleMain}
      </h1>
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
              <p className="muted">
                {copy.datedTitle(
                  run.challenge.challenge.title,
                  run.challenge.challenge.utcDate
                )}
              </p>
              <p>
                {run.mode === 'practice'
                  ? copy.practiceLabel
                  : copy.rankedLabel}
              </p>
              {run.status === 'verified' && run.result && (
                <p className="result-score">
                  {copy.resultSummary(
                    run.result.effectiveEchoCost,
                    run.result.collisions,
                    run.result.completionTimeMs
                  )}
                </p>
              )}
              {run.status === 'expired' && <p>{copy.expiredRun}</p>}
              {run.status === 'rejected' && <p>{copy.rejectedRun}</p>}
            </section>
          )}
          {available && (
            <>
              <p>
                {day ? copy.datedTitle(copy.dailyTitle, day) : copy.dailyTitle}
              </p>
              <p>{copy.rankedRules}</p>
            </>
          )}
          <div className="result-actions">
            {run?.status === 'verified' && run.result && (
              <CopyResult key={run.runId} result={run.result} mode={run.mode} />
            )}
            <button
              className={available ? 'primary' : undefined}
              disabled={starting}
              onClick={() => void start(available ? 'ranked' : 'practice')}
            >
              {available ? copy.startRanked : copy.startPractice}
            </button>
          </div>
          {run && (
            <CommunityResults
              signal={signal}
              takeReveal={takeMapReveal}
              reducedMotion={preferences.reducedMotion}
            />
          )}
        </>
      )}
      {!run && <CommunitySignal open={setChamber} onDay={setDay} />}
    </main>
  );
}
