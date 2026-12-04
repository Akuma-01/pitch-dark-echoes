import { useState } from 'react';
import type { DailyChallenge } from '../../shared/challenge/dailyChallenge';
import type { CommunityPreview } from '../../shared/community/types';
import { copy } from '../../shared/copy';
import { CommunitySignal } from '../community/Community';
import { CharacterPicker } from '../components/Characters';
import { HeroScene } from '../components/HeroScene';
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
      <div className="start-main-column">
        <section className="hero-card">
          <div className="hero-top-bar">
            <span className="daily-eyebrow">
              {copy.dailyChallengeLabel(displayDay)}
            </span>
            {daily?.difficulty && (
              <span
                className="difficulty-pill"
                data-difficulty={daily.difficulty}
                title={copy.difficultyDescriptions[daily.difficulty]}
              >
                <span className="difficulty-dot" aria-hidden="true" />
                <span>{copy.difficultyLabels[daily.difficulty]}</span>
              </span>
            )}
          </div>

          <header className="start-header">
            <p className="brand-eyebrow">PITCH DARK</p>
            <h1>
              <span>ECH</span>
              <span className="title-sonar-o" aria-hidden="true" />
              <span className="sr-only">O</span>
              <span>ES</span>
            </h1>
            <p className="search-mode-label">
              {copy.searchTitle}
              {daily?.difficulty && (
                <> · {copy.difficultyDescriptions[daily.difficulty]}</>
              )}
            </p>
          </header>

          <HeroScene
            characters={preferences.characters}
            reducedMotion={preferences.reducedMotion}
          />

          <div className="hero-copy-block">
            <p className="start-tagline">{copy.objective}</p>
            <p className="start-subhook">{copy.searchIntro}</p>
          </div>

          {!ready && !error && (
            <p role="status" className="start-status">
              {copy.loading}
            </p>
          )}
          {error && (
            <div className="start-error">
              <p role="alert">{error}</p>
              <button type="button" onClick={onRetry}>
                {copy.retry}
              </button>
            </div>
          )}

          {ready && (
            <div className="start-cta-block">
              <div className="start-actions">
                <button
                  type="button"
                  className="primary play-cta"
                  disabled={starting || !daily}
                  onClick={onStart}
                >
                  <span className="play-cta-title">{copy.startRanked}</span>
                  <span className="play-cta-sub">
                    {copy.play} · {copy.statTimeLimitValue}
                  </span>
                </button>
                <CharacterPicker
                  characters={preferences.characters}
                  select={preferences.selectCharacter}
                />
              </div>
              <p className="muted small start-rules">
                {copy.clockHint} {copy.rankedRules}
              </p>
            </div>
          )}
        </section>

        <section className="start-meta-strip" aria-label={copy.statTimeLimitLabel}>
          <span className="meta-pill">
            <strong>{copy.statTimeLimitValue}</strong> {copy.statTimeLimitLabel}
          </span>
          <span className="meta-pill">
            <strong>{copy.statImprintValue}</strong> {copy.statImprintLabel}
          </span>
          {hasTodayStats && (
            <span className="meta-pill accent">
              <strong>{preview.total}</strong> {copy.statVerifiedReunions} ·{' '}
              <strong>{copy.duration(preview.todayAvgCompletionMs!)}</strong>{' '}
              {copy.statAvgClearTime}
            </span>
          )}
        </section>
      </div>

      <aside className="start-reunion-column">
        <CommunitySignal
          open={onOpenReunion}
          onDay={onDay}
          onPreview={setPreview}
        />
      </aside>
    </main>
  );
}
