import { useEffect, useState } from 'react';
import { decodeMaze } from '../../shared/challenge/dailyChallenge';
import { copy } from '../../shared/copy';
import { familyMemberIds } from '../../shared/reunion/family';
import type {
  PublicReunionAttempt,
  PublicReunionRound,
  ReunionDiscovery,
  ReunionStateResponse,
} from '../../shared/reunion/types';
import { validateActions } from '../../shared/runs/actions';
import { gameplayRules } from '../../shared/config/gameConfig';
import { MapCanvas } from '../community/Community';
import { FamilyFigure } from '../components/Characters';
import { SignalMark } from '../components/SignalMark';
import { ReunionSession, reunionRequest } from '../game/ReunionSession';
import { RunClock } from '../game/RunClock';
import { RunRequestError } from '../game/RunSession';
import type { usePreferences } from '../game/usePreferences';
import { CopyTextButton } from './CopyResult';
import { GameScreen } from './GameScreen';

export function ReunionGame({
  initialRoundId,
  preferences,
  onClose,
}: {
  initialRoundId?: string | undefined;
  preferences: ReturnType<typeof usePreferences>;
  onClose: () => void;
}) {
  const [roundId, setRoundId] = useState<string | undefined>(initialRoundId);
  const [state, setState] = useState<ReunionStateResponse>();
  const [session, setSession] = useState<ReunionSession>();
  const [playing, setPlaying] = useState(false);
  const [starting, setStarting] = useState(false);
  const [startId, setStartId] = useState(() => crypto.randomUUID());
  const [error, setError] = useState('');
  const [banner, setBanner] = useState('');
  const [reloadCount, setReloadCount] = useState(0);

  const handleSessionUpdate = (
    attempt: PublicReunionAttempt,
    round: PublicReunionRound,
    newlyDiscovered: ReunionDiscovery[]
  ) => {
    setError('');
    setState((prev) =>
      prev
        ? {
            ...prev,
            round,
            attempt,
            unlocked: round.status === 'active' ? prev.unlocked : false,
          }
        : prev
    );
    if (newlyDiscovered.length) {
      const latest = newlyDiscovered[newlyDiscovered.length - 1]!;
      setBanner(
        copy.familyDiscoveredLine(
          latest.memberId,
          copy.familyMemberNames,
          copy.familyMemberQuotes
        )
      );
    }
    if (attempt.status !== 'active' || round.status !== 'active') {
      setPlaying(false);
      setSession(undefined);
      if (round.status === 'completed') {
        setReloadCount((n) => n + 1);
      }
    }
  };

  useEffect(() => {
    let active = true;
    const clock = new RunClock();
    const path = roundId ? `?roundId=${encodeURIComponent(roundId)}` : '';
    void reunionRequest<ReunionStateResponse>(path, undefined, clock)
      .then((data) => {
        if (!active) return;
        setState(data);
        setError('');
        if (
          data.round &&
          data.round.status === 'active' &&
          data.attempt?.status === 'active'
        ) {
          const restored = new ReunionSession(
            data.attempt,
            data.round,
            handleSessionUpdate,
            setError,
            clock
          );
          setSession(restored);
        } else {
          setSession(undefined);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof RunRequestError ? err.message : copy.runRequestFailed
        );
      });
    return () => {
      active = false;
    };
  }, [roundId, reloadCount]);

  useEffect(() => () => session?.dispose(), [session]);

  async function startExploration() {
    if (starting) return;
    if (session && session.attempt.status === 'active') {
      setPlaying(true);
      return;
    }
    setStarting(true);
    try {
      const clock = new RunClock();
      const result = await reunionRequest<{
        round: PublicReunionRound;
        attempt: PublicReunionAttempt;
      }>('start', { requestId: startId }, clock);
      const nextSession = new ReunionSession(
        result.attempt,
        result.round,
        handleSessionUpdate,
        setError,
        clock
      );
      setState((prev) =>
        prev
          ? { ...prev, round: result.round, attempt: result.attempt }
          : {
              unlocked: true,
              round: result.round,
              attempt: result.attempt,
              points: 0,
              target: 100,
              completedReunions: 0,
            }
      );
      setSession(nextSession);
      setPlaying(true);
      setBanner('');
      setError('');
      setStartId(crypto.randomUUID());
    } catch (err) {
      if (err instanceof RunRequestError && err.status === 409) {
        setReloadCount((n) => n + 1);
      }
      setError(
        err instanceof RunRequestError ? err.message : copy.runRequestFailed
      );
    } finally {
      setStarting(false);
    }
  }

  const round = state?.round ?? null;
  const attempt = state?.attempt ?? null;
  const discoveries = round
    ? familyMemberIds
        .map((id) => round.discoveries[id])
        .filter((d): d is ReunionDiscovery => Boolean(d))
    : [];

  if (
    playing &&
    session &&
    round &&
    round.status === 'active' &&
    attempt?.status === 'active'
  ) {
    return (
      <GameScreen
        key={attempt.attemptId}
        preferences={preferences}
        maze={decodeMaze(round.maze)}
        label={copy.reunionTimedSubtitle}
        runError={error}
        reunion={{
          session,
          discoveries,
          discoveryBanner: banner || undefined,
          clearBanner: () => setBanner(''),
          back: () => setPlaying(false),
        }}
      />
    );
  }

  const timedOut =
    attempt?.status === 'expired' && attempt.firstActionAtMs !== undefined;
  const saved = timedOut ? validateActions(attempt.actions) : undefined;
  const completed = round?.status === 'completed';

  return (
    <main className="screen status-screen reunion-screen">
      {!round && <SignalMark />}
      <h1>
        {completed ? copy.reunionCompleteHeading : copy.reunionTitle}
      </h1>
      {!state && !error && <p role="status">{copy.loading}</p>}
      {error && (
        <>
          <p role="alert">{error}</p>
          <button
            onClick={() => {
              setError('');
              setReloadCount((n) => n + 1);
            }}
          >
            {copy.retry}
          </button>
        </>
      )}
      {round && (
        <>
          <p>
            {completed
              ? `${copy.reunionCompleteLine1} ${copy.reunionCompleteLine2}`
              : `${copy.reunionUnlockIntro} ${copy.reunionObjective}`}
          </p>
          {!completed && (
            <p className="muted small">{copy.reunionUnlockDetail}</p>
          )}
          <p className="reunion-stats">
            {copy.familyFound(round.familyFound, round.totalMembers)} ·{' '}
            {copy.communityExplorers(round.explorersCount)} ·{' '}
            {copy.mazeDiscovered(round.mazeDiscoveredPercent)}
          </p>

          {timedOut && saved && (
            <section className="reunion-outcome">
              <p>{copy.reunionTimeoutLine}</p>
              <p className="muted small">
                {copy.timeoutSummary(
                  gameplayRules(round.maze).challengeDurationMs,
                  saved.pulses,
                  saved.count - saved.pulses
                )}
              </p>
            </section>
          )}
          {attempt?.status === 'ended' && (
            <p className="muted small">{copy.reunionEnded}</p>
          )}

          <ul className="family-roster">
            {familyMemberIds.map((memberId) => {
              const found = round.discoveries[memberId];
              return (
                <li
                  key={memberId}
                  className={found ? 'family-found' : 'family-missing'}
                >
                  <FamilyFigure member={memberId} discovered={Boolean(found)} />
                  <div>
                    <strong>{copy.familyMemberNames[memberId]}</strong>
                    {found ? (
                      <>
                        <p>{copy.familyMemberQuotes[memberId]}</p>
                        <p className="muted small">
                          {copy.foundBy(found.discoveredBy)}
                        </p>
                      </>
                    ) : (
                      <p className="muted small">{copy.missingInMaze}</p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>

          {completed && (
            <section className="reunion-map">
              <MapCanvas
                map={{
                  date: round.roundId,
                  fallback: false,
                  width: round.width,
                  height: round.height,
                  walls: round.walls,
                  cells: round.cells,
                  ownWalls: [],
                  updatedAtMs: round.updatedAtMs,
                }}
                takeReveal={() => false}
                reducedMotion={preferences.reducedMotion}
              />
              {state && (
                <p className="muted small">
                  {copy.reunionPointsProgress(state.points, state.target)}
                </p>
              )}
            </section>
          )}

          <div className="result-actions">
            {!completed && (
              <button
                className="primary"
                disabled={starting}
                onClick={() => void startExploration()}
              >
                {attempt?.status === 'active'
                  ? copy.resumeExploration
                  : timedOut || attempt?.status === 'ended'
                    ? copy.exploreAgain
                    : copy.startExploration}
              </button>
            )}
            {completed && state?.unlocked && (
              <button
                className="primary"
                onClick={() => {
                  setRoundId(undefined);
                  setReloadCount((n) => n + 1);
                }}
              >
                {copy.enterNextReunion}
              </button>
            )}
            <CopyTextButton
              primary={false}
              label={copy.copyStatus}
              text={copy.shareReunionStatus(
                round.familyFound,
                round.totalMembers,
                completed
              )}
            />
            <button onClick={onClose}>{copy.returnDaily}</button>
          </div>
        </>
      )}
      {!round && state && (
        <>
          <p>{copy.reunionPointsProgress(state.points, state.target)}</p>
          <p className="muted small">{copy.reunionUnlockHint}</p>
          <button onClick={onClose}>{copy.returnDaily}</button>
        </>
      )}
    </main>
  );
}
