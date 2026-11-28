import { CommunitySignal, CommunityResults } from '../community/Community';
import type {
  DailyChallenge,
  SerializedMaze,
} from '../../shared/challenge/dailyChallenge';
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
import { CharacterPicker, Reunion } from '../components/Characters';
import { CopyResult } from './CopyResult';
import { GameScreen } from './GameScreen';
import { SignalMark } from '../components/SignalMark';
import { RunRequestError, RunSession, runRequest } from '../game/RunSession';

import { RunClock } from '../game/RunClock';
import { validateActions } from '../../shared/runs/actions';
import {
  difficulties,
  gameConfig,
  gameplayRules,
  type Difficulty,
} from '../../shared/config/gameConfig';

export function DailyGame() {
  const [day, setDay] = useState<string>();
  const [daily, setDaily] = useState<DailyChallenge>();
  const [practice, setPractice] = useState<Difficulty>();
  const preferences = usePreferences();
  const pendingMapReveal = useRef(false);
  // Restored terminal results arrive through /active, independently of this callback.
  function finishSession(next: PublicRun) {
    pendingMapReveal.current =
      next.mode === 'ranked' && next.status === 'verified';
    setError('');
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
    const clock = new RunClock();
    void runRequest<ActiveResponse>('active', undefined, clock)
      .then(async (data) => {
        if (!active) return;
        const saved =
          data.run?.status === 'active' ||
          (data.run?.status === 'expired' &&
            data.run.firstActionAtMs !== undefined)
            ? new RunSession(data.run, finishSession, setError, clock)
            : undefined;
        const restored =
          saved?.run.status === 'expired'
            ? await saved.restoreTimeout().catch(() => saved.run)
            : data.run;
        if (!active) return;
        setRun(restored);
        setAvailable(data.rankedAvailable);
        if (saved?.run.status === 'active') setSession(saved);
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
  useEffect(() => {
    if (!run || run.status === 'active' || !session) return;
    let current = true;
    // A run begun before UTC midnight can end on the following challenge day.
    void runRequest<ActiveResponse>('active')
      .then((data) => {
        if (current && data.run?.runId === run.runId)
          setAvailable(data.rankedAvailable);
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [run, session]);
  useEffect(() => {
    if (!ready || !available || run?.status === 'active') return;
    let current = true;
    const abort = new AbortController();
    const timeout = setTimeout(
      () => abort.abort(),
      gameConfig.run.requestTimeoutMs
    );
    void fetch('/api/challenge?view=summary', { signal: abort.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const summary: DailyChallenge = await response.json();
        if (current) setDaily(summary);
      })
      .catch(() => {
        if (current) setError(copy.dailyUnavailable);
      })
      .finally(() => clearTimeout(timeout));
    return () => {
      current = false;
      abort.abort();
    };
  }, [ready, available, run?.status, attempt]);
  useEffect(() => () => session?.dispose(), [session]);
  async function start(mode: RunMode) {
    if (starting) return;
    setStarting(true);
    try {
      const clock = new RunClock();
      const next = await runRequest<PublicRun>(
        'start',
        {
          mode,
          requestId: startId,
          ...(mode === 'ranked' && daily ? { expectedDailyId: daily.id } : {}),
          ...(mode === 'practice' && practice ? { difficulty: practice } : {}),
        },
        clock
      );
      pendingMapReveal.current = false;
      setRun(next);
      setSession(new RunSession(next, finishSession, setError, clock));
      setAvailable(false);
      setError('');
      setStartId(crypto.randomUUID());
    } catch (err) {
      if (err instanceof RunRequestError && err.status === 409) {
        setDaily(undefined);
        setAttempt((n) => n + 1);
      }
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
      <GameScreen
        key={run.runId}
        preferences={preferences}
        maze={decodeMaze(run.challenge.maze)}
        label={run.mode === 'ranked' ? copy.rankedLabel : copy.practiceLabel}
        session={session}
        extraControl={signal}
        runError={error}
        retryVerification={() => {
          setError('');
          void session.submit();
        }}
      />
    );
  const timedOut =
    run?.status === 'expired' && run.firstActionAtMs !== undefined;
  const saved = timedOut ? validateActions(run.actions) : undefined;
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
            : timedOut
              ? copy.timeUp
              : copy.runEnded
          : copy.titleMain}
        {run?.status === 'verified' && (
          <Reunion
            characters={preferences.characters}
            animate={
              !preferences.reducedMotion && session?.run.runId === run.runId
            }
          />
        )}
      </h1>
      {!run && <p>{copy.objective}</p>}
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
              {run.status === 'verified' && (
                <p>{copy.victoryLine(run.runId)}</p>
              )}
              {timedOut && saved ? (
                <>
                  <p>{copy.timeoutLine(run.runId)}</p>
                  <p>
                    {copy.timeoutSummary(
                      gameplayRules(run.challenge.maze).challengeDurationMs,
                      saved.pulses,
                      saved.count - saved.pulses
                    )}
                  </p>
                </>
              ) : (
                run.status === 'expired' && <p>{copy.expiredRun}</p>
              )}
              {run.status === 'rejected' && <p>{copy.rejectedRun}</p>}
            </section>
          )}
          {available && (
            <>
              <p>
                {daily
                  ? copy.datedTitle(daily.title, daily.utcDate)
                  : day
                    ? copy.datedTitle(copy.dailyTitle, day)
                    : copy.dailyTitle}
              </p>
              {daily?.difficulty && (
                <p>
                  {copy.difficultyLabels[daily.difficulty]} —{' '}
                  {copy.difficultyDescriptions[daily.difficulty]}
                </p>
              )}
              <p>{copy.rankedRules}</p>
            </>
          )}
          <div className="result-actions">
            {run?.status === 'verified' && run.result && (
              <CopyResult key={run.runId} result={run.result} mode={run.mode} />
            )}
            <button
              className={available || timedOut ? 'primary' : undefined}
              disabled={starting || (available && !daily)}
              onClick={() => void start(available ? 'ranked' : 'practice')}
            >
              {available ? copy.startRanked : copy.startPractice}
            </button>
            <CharacterPicker
              characters={preferences.characters}
              select={preferences.selectCharacter}
              label={available ? copy.characters : copy.practiceSetup}
            >
              {!available && (
                <label className="practice-difficulty">
                  {copy.practiceDifficulty}
                  <select
                    disabled={starting}
                    value={practice ?? ''}
                    onChange={(event) => {
                      setPractice(
                        difficulties.find(
                          (value) => value === event.target.value
                        )
                      );
                      setStartId(crypto.randomUUID());
                    }}
                  >
                    <option value="">{copy.dailyLayout}</option>
                    {difficulties.map((value) => (
                      <option key={value} value={value}>
                        {copy.difficultyLabels[value]}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </CharacterPicker>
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
