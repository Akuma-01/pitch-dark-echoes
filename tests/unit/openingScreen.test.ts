import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { HeroScene } from '../../src/client/components/HeroScene';
import {
  ProgressTrack,
  ReunionMazeTeaser,
} from '../../src/client/components/ProgressTrack';
import { SearchStartScreen } from '../../src/client/expanded/SearchStartScreen';
import { InlineApp } from '../../src/client/inline/InlineApp';
import { defaultCharacters } from '../../src/client/game/characters';
import { copy } from '../../src/shared/copy';
import type { DailyChallenge } from '../../src/shared/challenge/dailyChallenge';

const sampleDaily = {
  id: '2026-12-04:v1',
  utcDate: '2026-12-04',
  difficulty: 'easy',
  width: 9,
  height: 9,
  maze: {
    challengeId: '2026-12-04:v1',
    generatorVersion: 1,
    difficulty: 'easy',
    rulesVersion: 2,
    width: 9,
    height: 9,
    start: [0, 0],
    exit: [8, 8],
    vertical: [],
    horizontal: [],
    mirrors: [],
  },
} as unknown as DailyChallenge;

const preferences = {
  characters: defaultCharacters,
  selectCharacter: () => {},
  muted: false,
  reducedMotion: false,
  toggleMuted: () => {},
  toggleMotion: () => {},
};

describe('opening screen and Reunion visual components', () => {
  it('renders layered SVG HeroScene with player and partner mascots', () => {
    const html = renderToStaticMarkup(
      createElement(HeroScene, {
        characters: defaultCharacters,
        reducedMotion: false,
      })
    );
    expect(html).toContain('hero-scene-svg');
    expect(html).toContain('player-icon');
    expect(html).toContain('exit-icon');
    expect(html).toContain('hero-waves');
  });

  it('renders ProgressTrack milestones and ReunionMazeTeaser lock states accurately', () => {
    const lockedTrack = renderToStaticMarkup(
      createElement(ProgressTrack, {
        value: 42,
        max: 100,
        label: copy.reunionProgressLabel,
        unlocked: false,
      })
    );
    expect(lockedTrack).toContain('role="progressbar"');
    expect(lockedTrack).toContain('aria-valuenow="42"');
    expect(lockedTrack).toContain('width:42%');
    expect(lockedTrack.match(/progress-node/g)?.length).toBe(4);

    const compactTrack = renderToStaticMarkup(
      createElement(ProgressTrack, {
        value: 150,
        max: 100,
        label: copy.reunionProgressLabel,
        unlocked: true,
        compact: true,
      })
    );
    expect(compactTrack).toContain('aria-valuenow="100"');
    expect(compactTrack).not.toContain('progress-node');

    const lockedTeaser = renderToStaticMarkup(
      createElement(ReunionMazeTeaser, {
        unlocked: false,
        points: 30,
        target: 100,
      })
    );
    const unlockedTeaser = renderToStaticMarkup(
      createElement(ReunionMazeTeaser, {
        unlocked: true,
        points: 100,
        target: 100,
      })
    );
    expect(lockedTeaser).toContain('reunion-teaser-svg');
    expect(unlockedTeaser).toContain('data-unlocked="true"');
  });

  it('renders SearchStartScreen hierarchy with hero art, Play CTA, metadata pills, and Reunion section', () => {
    const html = renderToStaticMarkup(
      createElement(SearchStartScreen, {
        daily: sampleDaily,
        day: '2026-12-04',
        ready: true,
        starting: false,
        error: '',
        preferences,
        onStart: () => {},
        onRetry: () => {},
        onOpenReunion: () => {},
        onDay: () => {},
      })
    );
    expect(html).toContain('PITCH DARK');
    expect(html).toContain('hero-scene-svg');
    expect(html).toContain(copy.objective);
    expect(html).toContain(copy.searchIntro);
    expect(html).toContain(copy.startRanked);
    expect(html).toContain('start-meta-strip');
    expect(html).toContain('start-reunion-column');
  });

  it('renders compact InlineApp entry screen with HeroScene and Enter the maze CTA', () => {
    const html = renderToStaticMarkup(createElement(InlineApp));
    expect(html).toContain('hero-scene compact');
    expect(html).toContain(copy.play);
    expect(html).toContain('inline-footer');
  });
});
