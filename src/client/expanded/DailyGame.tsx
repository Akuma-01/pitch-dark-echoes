import { CommunitySignal, CommunityResults } from '../community/Community';
import type { DailyChallenge } from '../../shared/challenge/dailyChallenge';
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
import { CharacterPicker } from '../components/Characters';
import { PartnerFoundCard } from '../components/PartnerFoundCard';
import { StatusStrip } from '../components/StatusStrip';
import { CopyResult } from './CopyResult';
import { GameScreen } from './GameScreen';
import { ReunionGame } from './ReunionGame';
import { SearchStartScreen } from './SearchStartScreen';
import { RunRequestError, RunSession, runRequest } from '../game/RunSession';

import { RunClock } from '../game/RunClock';
import { validateActions } from '../../shared/runs/actions';
import { gameConfig, gameplayRules } from '../../shared/config/gameConfig';

export function DailyGame() {
  const [day, setDay] = useState<string>();
  const [daily, setDaily] = useState<DailyChallenge>();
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
  const [reunionOpen, setReunionOpen] = useState<{
    active: boolean;
    roundId?: string | undefined;
  }>({ active: false });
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
  const communityWaveIcon = (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 19c3.87 0 7-3.13 7-7s-3.13-7-7-7-7 3.13-7 7"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <path
        d="M12 15.5a3.5 3.5 0 0 0 3.5-3.5A3.5 3.5 0 0 0 12 8.5a3.5 3.5 0 0 0-3.5 3.5"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" />
    </svg>
  );
  const renderSignal = (onOpenChange?: (open: boolean) => void) => (
    <CommunityDialog
      label={copy.communityEcho}
      buttonClassName="community-echo-btn"
      icon={communityWaveIcon}
      hint={copy.communityEchoCaption}
      onOpenChange={onOpenChange}
    >
      <CommunitySignal
        inDialog
        open={(roundId) => setReunionOpen({ active: true, roundId })}
        onDay={setDay}
      />
    </CommunityDialog>
  );
  const signal = renderSignal();
  if (reunionOpen.active)
    return (
      <ReunionGame
        initialRoundId={reunionOpen.roundId}
        preferences={preferences}
        onClose={() => setReunionOpen({ active: false })}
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
        renderExtraControl={renderSignal}
        runError={error}
        retryVerification={() => {
          if (session.verification?.state === 'submitting') return;
          setError('');
          void session.submit();
        }}
      />
    );
  const timedOut =
    run?.status === 'expired' && run.firstActionAtMs !== undefined;
  const saved = timedOut ? validateActions(run.actions) : undefined;
  if (!run) {
    return (
      <SearchStartScreen
        daily={daily}
        day={day}
        ready={ready}
        starting={starting}
        error={error}
        preferences={preferences}
        onStart={() => void start(available ? 'ranked' : 'practice')}
        onRetry={() => {
          setError('');
          setAttempt((n) => n + 1);
        }}
        onOpenReunion={(roundId) => setReunionOpen({ active: true, roundId })}
        onDay={setDay}
      />
    );
  }
  const verifiedDifficulty = run.result?.difficulty
    ? ` · ${copy.difficultyLabels[run.result.difficulty]}`
    : '';
  const modeLabel =
    run.mode === 'practice' ? copy.practiceLabel : copy.rankedLabel;
  const playAgainButton = (
    <button
      type="button"
      className={
        available || timedOut || run.status === 'rejected' ? 'primary' : undefined
      }
      disabled={starting || (available && !daily)}
      onClick={() => void start(available ? 'ranked' : 'practice')}
    >
      {available ? copy.startRanked : copy.startPractice}
    </button>
  );

  return (
    <main className="screen status-screen run-result">
      {!ready && !error && <p role="status">{copy.loading}</p>}
      {error && (
        <>
          <p role="alert">{error}</p>
          <button
            type="button"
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
          {run.status === 'verified' && run.result ? (
            <PartnerFoundCard
              heading={copy.exitReached}
              headingLevel="h1"
              subtitle={`${copy.searchDate(run.challenge.challenge.utcDate)} · ${modeLabel}${verifiedDifficulty}`}
              storyLine={copy.victoryLine(run.runId)}
              characters={preferences.characters}
              reducedMotion={preferences.reducedMotion}
              celebrate={session?.run.runId === run.runId}
              stats={[
                {
                  label: copy.statEchoCost,
                  value: run.result.effectiveEchoCost,
                },
                { label: copy.statCollisions, value: run.result.collisions },
                {
                  label: copy.statTime,
                  value: copy.duration(run.result.completionTimeMs),
                },
                { label: copy.statEchoes, value: run.result.sonarPulses },
              ]}
              verification={{
                state: 'verified',
                message: copy.verificationVerified,
              }}
              actions={
                <>
                  <CopyResult
                    key={run.runId}
                    result={run.result}
                    mode={run.mode}
                  />
                  {playAgainButton}
                  <CharacterPicker
                    characters={preferences.characters}
                    select={preferences.selectCharacter}
                  />
                </>
              }
            />
          ) : (
            <div className="partner-result-card">
              <h1>{timedOut ? copy.timeUp : copy.runEnded}</h1>
              <p className="result-subtitle">
                {copy.searchDate(run.challenge.challenge.utcDate)} · {modeLabel}
              </p>
              <StatusStrip
                tone={run.status === 'rejected' ? 'danger' : 'warning'}
                title={
                  run.status === 'rejected'
                    ? copy.verificationRejected
                    : timedOut
                      ? copy.timeoutLine(run.runId)
                      : copy.runEnded
                }
                detail={
                  run.status === 'rejected'
                    ? (run.reason ?? copy.rejectedRun)
                    : timedOut && saved
                      ? copy.timeoutSummary(
                          gameplayRules(run.challenge.maze).challengeDurationMs,
                          saved.pulses,
                          saved.count - saved.pulses
                        )
                      : copy.expiredRun
                }
              />
              <div className="result-actions">
                {playAgainButton}
                <CharacterPicker
                  characters={preferences.characters}
                  select={preferences.selectCharacter}
                />
              </div>
            </div>
          )}
          {available && (
            <section className="ranked-next-note">
              <p>{copy.searchDate(daily?.utcDate ?? day)}</p>
              {daily?.difficulty && (
                <p>
                  {copy.difficultyLabels[daily.difficulty]} —{' '}
                  {copy.difficultyDescriptions[daily.difficulty]}
                </p>
              )}
              <p className="muted small">{copy.rankedRules}</p>
            </section>
          )}
          <CommunityResults
            signal={signal}
            takeReveal={takeMapReveal}
            reducedMotion={preferences.reducedMotion}
          />
        </>
      )}
    </main>
  );
}
