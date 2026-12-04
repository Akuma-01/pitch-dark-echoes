import { CommunitySignal } from '../community/Community';
import { useEffect, useState } from 'react';
import { requestExpandedMode } from '@devvit/web/client';
import { copy } from '../../shared/copy';
import { HeroScene } from '../components/HeroScene';
import { defaultCharacters } from '../game/characters';
import { readPreference } from '../game/usePreferences';
import { reportReady } from '../telemetry/ready';

export function InlineApp() {
  const [day, setDay] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [reducedMotion] = useState(
    () =>
      readPreference('reduced-motion') ??
      (typeof matchMedia !== 'undefined' &&
        matchMedia('(prefers-reduced-motion: reduce)').matches)
  );
  useEffect(reportReady, []);

  return (
    <main className="screen inline">
      <div className="inline-hero">
        <header className="inline-header">
          <div className="inline-brand">
            <span className="brand-eyebrow">{copy.gameTitle}</span>
            <h1>{copy.searchTitle}</h1>
          </div>
          <span className="inline-date-pill">{copy.searchDate(day)}</span>
        </header>
        <HeroScene
          compact
          characters={defaultCharacters}
          reducedMotion={reducedMotion}
        />
        <div className="entry">
          <p className="inline-hook">
            <strong>{copy.objective}</strong>{' '}
            <span className="muted">{copy.searchIntro}</span>
          </p>
          <button
            type="button"
            className="primary inline-cta"
            onClick={(event) => {
              try {
                setFailed(false);
                requestExpandedMode(event.nativeEvent, 'game');
              } catch {
                setFailed(true);
              }
            }}
          >
            {copy.play}
          </button>
          {failed && <p role="alert">{copy.expandError}</p>}
        </div>
      </div>
      <footer className="inline-footer">
        <CommunitySignal compact onDay={setDay} />
      </footer>
    </main>
  );
}
