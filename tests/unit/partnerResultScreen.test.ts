import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PartnerFoundCard } from '../../src/client/components/PartnerFoundCard';
import { StatusStrip } from '../../src/client/components/StatusStrip';
import { copy } from '../../src/shared/copy';

const characters = { player: 'neutral', partner: 'neutral' } as const;

describe('P2 partner-found result components', () => {
  it('renders StatusStrip with aria-live polite across all tones and states', () => {
    for (const tone of ['info', 'success', 'warning', 'danger'] as const) {
      const html = renderToStaticMarkup(
        createElement(StatusStrip, {
          tone,
          title: `Status ${tone}`,
          detail: 'Details',
          loading: tone === 'info',
        })
      );
      expect(html).toContain('aria-live="polite"');
      expect(html).toContain(`data-tone="${tone}"`);
      if (tone === 'info') expect(html).toContain('status-spinner');
      else expect(html).toContain('status-dot');
    }
  });

  it('renders Partner found! once and switches hero, sparks, stats, and status per verification state', () => {
    const submittingHtml = renderToStaticMarkup(
      createElement(PartnerFoundCard, {
        heading: copy.exitReached,
        characters,
        reducedMotion: false,
        celebrate: false,
        stats: [{ label: copy.statEchoes, value: 3 }],
        verification: { state: 'submitting' },
      })
    );
    expect(submittingHtml.match(/Partner found!/g)?.length).toBe(1);
    expect(submittingHtml).toContain(copy.verifying);
    expect(submittingHtml).toContain('aria-live="polite"');
    expect(submittingHtml).not.toContain('reunion-sparks');

    const pendingHtml = renderToStaticMarkup(
      createElement(PartnerFoundCard, {
        heading: copy.exitReached,
        characters,
        reducedMotion: false,
        celebrate: false,
        stats: [{ label: copy.statEchoes, value: 3 }],
        verification: {
          state: 'pending',
          message: copy.verificationPendingNetwork,
        },
        statusAction: createElement(
          'button',
          { type: 'button' },
          copy.retrySubmit
        ),
      })
    );
    expect(pendingHtml.match(/Partner found!/g)?.length).toBe(1);
    expect(pendingHtml).toContain(copy.verificationPending);
    expect(pendingHtml).toContain(copy.retrySubmit);
    expect(pendingHtml).not.toContain(copy.copyResult);
    expect(pendingHtml).not.toContain(copy.communityEcho);

    const rejectedHtml = renderToStaticMarkup(
      createElement(PartnerFoundCard, {
        heading: copy.exitReached,
        characters,
        reducedMotion: false,
        celebrate: false,
        stats: [],
        verification: {
          state: 'rejected',
          message: 'Replay mismatch',
        },
      })
    );
    expect(rejectedHtml).toContain(copy.verificationRejected);
    expect(rejectedHtml).toContain('Replay mismatch');
    expect(rejectedHtml).not.toContain(copy.verificationPending);

    const verifiedHtml = renderToStaticMarkup(
      createElement(PartnerFoundCard, {
        heading: copy.exitReached,
        headingLevel: 'h1',
        characters,
        reducedMotion: false,
        celebrate: true,
        stats: [
          { label: copy.statEchoCost, value: 5 },
          { label: copy.statCollisions, value: 1 },
          { label: copy.statTime, value: '00:42' },
        ],
        verification: { state: 'verified', message: copy.verificationVerified },
        actions: createElement('button', { type: 'button' }, copy.copyResult),
      })
    );
    expect(verifiedHtml.match(/Partner found!/g)?.length).toBe(1);
    expect(verifiedHtml).toContain('reunion-sparks');
    expect(verifiedHtml).toContain(copy.verificationVerified);
    expect(verifiedHtml).toContain(copy.statEchoCost);
    expect(verifiedHtml).toContain(copy.copyResult);
  });

  it('keeps glow static without spark animation particles when reducedMotion is enabled', () => {
    const html = renderToStaticMarkup(
      createElement(PartnerFoundCard, {
        heading: copy.exitReached,
        characters,
        reducedMotion: true,
        celebrate: true,
        stats: [],
        verification: { state: 'verified', message: copy.verificationVerified },
      })
    );
    expect(html).toContain('data-reduced="true"');
    expect(html).toContain('reunion-halo');
    expect(html).not.toContain('reunion-sparks');
    expect(html).not.toContain('reunion arriving');
  });
});
