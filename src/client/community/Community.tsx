import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CommunityDialog } from '../components/CommunityDialog';
import { ProgressTrack, ReunionMazeTeaser } from '../components/ProgressTrack';
import type { ReactNode } from 'react';
import { copy } from '../../shared/copy';
import type {
  CommunityMap,
  CommunityPreview,
  Leaderboard,
  Streak,
} from '../../shared/community/types';
import { makeMapLayer, drawMap } from './mapLayer';

async function load<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch('/api/' + path, { signal: signal ?? null });
  if (!response.ok) throw Error(String(response.status));
  return response.json();
}
function useResource<T>(path: string) {
  const [data, setData] = useState<{
    path: string;
    value?: T;
    error?: string;
  }>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    void load<T>(path, abort.signal)
      .then((value) => {
        if (!abort.signal.aborted) setData({ path, value });
      })
      .catch((e: Error) => {
        if (!abort.signal.aborted) setData({ path, error: e.message });
      });
    return () => abort.abort();
  }, [path, attempt]);
  return {
    ...(data?.path === path ? data : {}),
    retry: () => retry((n) => n + 1),
  };
}
function SignalGauge({
  value,
  max,
  label,
  role,
}: {
  value: number;
  max: number;
  label: string;
  role: 'progressbar' | 'meter';
}) {
  return (
    <span
      className="signal-gauge"
      role={role}
      aria-label={label}
      aria-valuemin={0}
      aria-valuenow={value}
      aria-valuemax={max}
    >
      <span style={{ width: `${(100 * value) / max}%` }} />
    </span>
  );
}
export function CommunitySignal({
  open,
  onDay,
  onPreview,
  inDialog = false,
  compact = false,
}: {
  inDialog?: boolean;
  compact?: boolean;
  onDay?: (date: string) => void;
  onPreview?: (data: CommunityPreview) => void;
  open?: (roundId?: string) => void;
}) {
  const {
    value: data,
    error,
    retry,
  } = useResource<CommunityPreview>('community/preview');
  const today = data?.today;
  useEffect(() => {
    if (today) onDay?.(today);
  }, [onDay, today]);
  useEffect(() => {
    if (data) onPreview?.(data);
  }, [onPreview, data]);
  if (!data)
    return (
      <p role="status" className="community-loading">
        {error ? (
          <button onClick={retry}>{copy.retryCommunity}</button>
        ) : (
          copy.listening
        )}
      </p>
    );
  const summary = data.reunionSummary;
  const remaining = Math.max(0, data.target - data.points);

  if (compact) {
    return (
      <section className="community-panel compact">
        <div className="reunion-compact-head">
          <span className="reunion-compact-title">{copy.reunionTitle}</span>
          <span className="reunion-compact-pts">
            {data.points} / {data.target}
          </span>
        </div>
        <ProgressTrack
          compact
          unlocked={data.unlocked}
          label={copy.reunionProgressLabel}
          value={data.points}
          max={data.target}
        />
        <p className="muted small">
          {data.unlocked
            ? copy.reunionOpen
            : copy.reunionPointsRemaining(remaining)}
        </p>
      </section>
    );
  }

  return (
    <section
      className={
        inDialog
          ? 'community-panel'
          : 'community-panel reunion-quest-card'
      }
      data-unlocked={data.unlocked ? 'true' : undefined}
    >
      <div className="reunion-quest-header">
        <ReunionMazeTeaser
          unlocked={data.unlocked}
          points={data.points}
          target={data.target}
        />
        <div className="reunion-quest-heading">
          <div className="reunion-title-row">
            {!inDialog && <h2>{copy.reunionTitle}</h2>}
            <span
              className={
                data.unlocked ? 'status-badge open' : 'status-badge locked'
              }
            >
              {data.unlocked
                ? copy.reunionUnlockedBadge
                : `${data.points} / ${data.target}`}
            </span>
          </div>
          <p className="reunion-quest-subtitle">
            {data.unlocked
              ? copy.reunionOpen
              : copy.reunionPointsRemaining(remaining)}
          </p>
          <p className="muted small">{copy.reunionTagline}</p>
        </div>
      </div>

      <ProgressTrack
        unlocked={data.unlocked}
        label={copy.reunionProgressLabel}
        value={data.points}
        max={data.target}
      />

      <div className="reunion-meta-chips">
        <span className="sr-only">
          {copy.reunionPointsProgress(data.points, data.target)}
        </span>
        {data.ownPoints !== undefined && data.ownPoints > 0 ? (
          <span className="reunion-chip accent">
            {copy.yourContribution(data.ownPoints)}
          </span>
        ) : (
          <span className="reunion-chip">{copy.reunionContribInvite}</span>
        )}
        <span className="reunion-chip">
          {copy.echoProgress(data.total, data.target, data.daysPlayed)}
        </span>
      </div>

      <p className="muted small reunion-day-note">
        {data.fallback && <strong>{copy.latest} · </strong>}
        {data.completions
          ? copy.daySignal(data.date, data.completions, data.discoveries)
          : copy.silentDay(data.date)}
      </p>

      <div className="reunion-quest-actions">
        {data.unlocked && (
          <>
            {summary && (
              <p className="small reunion-live-summary">
                {copy.familyFound(summary.familyFound, summary.totalMembers)} ·{' '}
                {copy.communityExplorers(summary.explorersCount)} ·{' '}
                {copy.mazeDiscovered(summary.mazeDiscoveredPercent)}
              </p>
            )}
            {open ? (
              <button
                type="button"
                className="primary reunion-enter-btn"
                onClick={() => open(data.activeReunionId)}
              >
                {copy.enterReunion}
              </button>
            ) : (
              <p>{copy.reunionOpen}</p>
            )}
          </>
        )}
        {!data.unlocked && data.lastCompletedReunionId && open && (
          <button
            type="button"
            onClick={() => open(data.lastCompletedReunionId)}
          >
            {copy.viewReunionSummary}
          </button>
        )}
        <button type="button" className="refresh-signal-btn" onClick={retry}>
          {copy.refresh}
        </button>
      </div>
    </section>
  );
}
type MapReveal = { takeReveal: () => boolean; reducedMotion: boolean };
export function MapCanvas({
  map,
  takeReveal,
  reducedMotion,
}: { map: CommunityMap } & MapReveal) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const canvas = ref.current,
      ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const layer = makeMapLayer(512);
    if (!layer) return;
    const css = getComputedStyle(canvas);
    drawMap(layer.ctx, map, 512, {
      community: css.getPropertyValue('--community'),
      personal: css.getPropertyValue('--phosphor'),
    });
    function composite() {
      if (!canvas || !ctx || !layer) return;
      const width = Math.max(
        1,
        Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 2))
      );
      canvas.width = canvas.height = width;
      ctx.drawImage(layer.canvas, 0, 0, width, width);
    }
    composite();
    if (reducedMotion) canvas.classList.remove('map-unlock');
    if (takeReveal() && !reducedMotion) canvas.classList.add('map-unlock');
    const observer = new ResizeObserver(composite);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [map, takeReveal, reducedMotion]);
  return (
    <canvas
      ref={ref}
      width={512}
      height={512}
      role="img"
      aria-label={copy.mapCounts(
        Object.keys(map.walls).length,
        Object.keys(map.cells).length
      )}
    />
  );
}
export function CommunityResults({
  signal,
  ...reveal
}: MapReveal & { signal: ReactNode }) {
  const [choice, setChoice] = useState<'latest' | 'today'>('latest');
  const map = useResource<CommunityMap>('community/map?day=' + choice);
  const board = useResource<Leaderboard>('leaderboard?day=' + choice);
  const streak = useResource<Streak>('player/streak');
  const data = map.value;
  const ranks =
    data && board.value?.date === data.date ? board.value : undefined;
  const mapLocked = map.error === '401' || map.error === '403';
  return (
    <section className={data ? 'community-panel result-map' : undefined}>
      {data && (
        <>
          <header className="map-heading">
            <h2>{copy.mapTitle}</h2>
            <p>{copy.mapDay(data.date, data.fallback)}</p>
          </header>
          <div className="day-buttons">
            {(['today', 'latest'] as const).map((k) => (
              <button
                key={k}
                aria-pressed={choice === k}
                onClick={() => setChoice(k)}
              >
                {copy[k]}
              </button>
            ))}
          </div>
          <div className="map-figure">
            <MapCanvas map={data} {...reveal} />
            <div className="map-notes">
              <p>{copy.mapLegend}</p>
              {streak.value && <p>{copy.streak(streak.value.current)}</p>}
            </div>
          </div>
          {ranks?.top.length === 1 && ranks.ownRank === 1 && (
            <p>{copy.firstFinisher}</p>
          )}
        </>
      )}
      <div className="community-actions">
        {map.error && !mapLocked && (
          <button onClick={map.retry}>{copy.retryCommunity}</button>
        )}
        {ranks && (
          <CommunityDialog label={copy.compareRuns}>
            <div className="comparison">
              <h3>{copy.echoDistribution}</h3>
              <ul>
                {Object.entries(ranks.histogram).map(([cost, count]) => (
                  <li key={cost}>
                    <SignalGauge
                      role="meter"
                      max={Math.max(1, ...Object.values(ranks.histogram))}
                      value={count}
                      label={copy.costCount(cost, count)}
                    />{' '}
                    {copy.costCount(cost, count)}{' '}
                    {ranks.ownCost === Number(cost) ? copy.player : ''}
                  </li>
                ))}
              </ul>
              <h3>{copy.leaderboard}</h3>
              <ol>
                {ranks.top.map((p) => (
                  <li key={p.userId}>
                    {copy.rankRow(
                      p.userId,
                      p.effectiveEchoCost,
                      p.sonarPulses,
                      p.completionTimeMs
                    )}
                  </li>
                ))}
              </ol>
              {ranks.top.length > 1 && ranks.ownRank !== null && (
                <p>{copy.yourRank(ranks.ownRank, ranks.percentile!)}</p>
              )}
            </div>
          </CommunityDialog>
        )}
        {signal}
      </div>
      {data && board.error && (
        <button onClick={board.retry}>{copy.retryCommunity}</button>
      )}
      {data && streak.error && (
        <button onClick={streak.retry}>{copy.retryCommunity}</button>
      )}
    </section>
  );
}
