import { useState } from 'react';
import type { DailyChallenge } from '../../shared/challenge/dailyChallenge';
import type { CommunityPreview } from '../../shared/community/types';
import { copy } from '../../shared/copy';
import { CommunitySignal } from '../community/Community';
import { CharacterPicker } from '../components/Characters';
import { StartScene } from '../components/StartScene';
import type { usePreferences } from '../game/usePreferences';

export function SearchStartScreen({
  daily,
  day,
  ready,
  starting,
  error,
  preferences,
  onStart,
  onRetry,
  onOpenReunion,
  onDay,
}: {
  daily?: DailyChallenge | undefined;
  day?: string | undefined;
  ready: boolean;
  starting: boolean;
  error: string;
  preferences: ReturnType<typeof usePreferences>;
  onStart: () => void;
  onRetry: () => void;
  onOpenReunion: (roundId?: string) => void;
  onDay: (date: string) => void;
}) {
  const [preview, setPreview] = useState<CommunityPreview>();
  const displayDay = daily?.utcDate ?? day;
  const hasTodayStats =
    preview !== undefined &&
    (preview.todayCompletions ?? 0) > 0 &&
    preview.todayAvgCompletionMs !== undefined;

  return (
    <main className="screen start-screen">
      <header className="start-header">
        {daily?.difficulty && (
          <p className="difficulty-pill" data-difficulty={daily.difficulty}>
            <span className="difficulty-dot" aria-hidden="true" />
            <span>
              {copy.difficultyLabels[daily.difficulty]} —{' '}
              {copy.difficultyDescriptions[daily.difficulty]}
            </span>
          </p>
        )}
        <p className="brand-eyebrow">{copy.gameTitle}</p>
        <h1>{copy.searchTitle}</h1>
        <p className="start-tagline">{copy.objective}</p>
        <p className="muted small">{copy.searchSubtitle}</p>
      </header>

      <StartScene
        characters={preferences.characters}
        reducedMotion={preferences.reducedMotion}
      />

      <section className="start-daily">
        <p className="daily-eyebrow">{copy.dailyChallengeLabel(displayDay)}</p>
        <p className="muted small">
          {copy.dailyWaiting} {copy.clockHint}
        </p>
      </section>

      {!ready && !error && <p role="status">{copy.loading}</p>}
      {error && (
        <div className="start-error">
          <p role="alert">{error}</p>
          <button onClick={onRetry}>{copy.retry}</button>
        </div>
      )}

      {ready && (
        <>
          <div className="start-actions">
            <button
              className="primary play-cta"
              disabled={starting || !daily}
              onClick={onStart}
            >
              {copy.startRanked}
            </button>
            <CharacterPicker
              characters={preferences.characters}
              select={preferences.selectCharacter}
            />
          </div>
          <p className="muted small start-rules">{copy.rankedRules}</p>
        </>
      )}

      <section className="start-stats">
        <div className="stat-card">
          <strong>
            {hasTodayStats ? String(preview.total) : copy.statTimeLimitValue}
          </strong>
          <span className="muted small">
            {hasTodayStats ? copy.statVerifiedReunions : copy.statTimeLimitLabel}
          </span>
        </div>
        <div className="stat-card">
          <strong>
            {hasTodayStats
              ? copy.duration(preview.todayAvgCompletionMs!)
              : copy.statImprintValue}
          </strong>
          <span className="muted small">
            {hasTodayStats ? copy.statAvgClearTime : copy.statImprintLabel}
          </span>
        </div>
      </section>

      <section className="start-reunion">
        <CommunitySignal
          open={onOpenReunion}
          onDay={onDay}
          onPreview={setPreview}
        />
      </section>
    </main>
  );
}
