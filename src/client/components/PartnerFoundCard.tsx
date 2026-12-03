import type { ReactNode, RefObject } from 'react';
import type { VerificationStatus } from '../../shared/runs/types';
import { copy } from '../../shared/copy';
import type { Characters } from '../game/characters';
import { Reunion } from './Characters';
import { StatusStrip, type StatusTone } from './StatusStrip';

export type ResultStat = {
  label: string;
  value: string | number;
};

const SPARK_COUNT = 8;

export function PartnerFoundCard({
  heading,
  headingLevel = 'h2',
  headingRef,
  subtitle,
  storyLine,
  characters,
  reducedMotion,
  celebrate = false,
  stats,
  verification,
  statusTitle,
  statusDetail,
  statusTone,
  statusLoading = false,
  statusAction,
  actions,
}: {
  heading: string;
  headingLevel?: 'h1' | 'h2' | undefined;
  headingRef?: RefObject<HTMLHeadingElement | null> | undefined;
  subtitle?: string | undefined;
  storyLine?: string | undefined;
  characters: Characters;
  reducedMotion: boolean;
  celebrate?: boolean | undefined;
  stats: readonly ResultStat[];
  verification?: VerificationStatus | undefined;
  statusTitle?: string | undefined;
  statusDetail?: string | undefined;
  statusTone?: StatusTone | undefined;
  statusLoading?: boolean | undefined;
  statusAction?: ReactNode | undefined;
  actions?: ReactNode | undefined;
}) {
  let resolvedTone: StatusTone = statusTone ?? 'info';
  let resolvedTitle = statusTitle ?? '';
  let resolvedDetail = statusDetail;
  let resolvedLoading = statusLoading;

  if (verification) {
    if (verification.state === 'verified' || verification.state === 'already_recorded') {
      resolvedTone = 'success';
      resolvedTitle = copy.verificationVerified;
      resolvedDetail = statusDetail ?? subtitle;
      resolvedLoading = false;
    } else if (verification.state === 'pending') {
      resolvedTone = 'warning';
      resolvedTitle = copy.verificationPending;
      resolvedDetail =
        verification.message && verification.message !== copy.verificationPending
          ? verification.message
          : undefined;
      resolvedLoading = false;
    } else if (verification.state === 'rejected') {
      resolvedTone = 'danger';
      resolvedTitle = copy.verificationRejected;
      resolvedDetail = verification.message ?? copy.rejectedRun;
      resolvedLoading = false;
    } else {
      resolvedTone = 'info';
      resolvedTitle = copy.verifying;
      resolvedDetail = undefined;
      resolvedLoading = true;
    }
  }

  const showSparks = celebrate && !reducedMotion;

  return (
    <div className="partner-result-card">
      <div className="reunion-hero">
        <div
          className="reunion-hero-stage"
          data-celebrate={showSparks ? 'true' : undefined}
          data-reduced={reducedMotion ? 'true' : undefined}
        >
          <span className="reunion-halo" aria-hidden="true" />
          {showSparks && (
            <span className="reunion-sparks" aria-hidden="true">
              {Array.from({ length: SPARK_COUNT }, (_, idx) => (
                <span key={idx} className={`spark spark-${idx}`} />
              ))}
            </span>
          )}
          <Reunion characters={characters} animate={celebrate && !reducedMotion} />
        </div>
        {headingLevel === 'h1' ? (
          <h1 ref={headingRef} tabIndex={headingRef ? -1 : undefined}>
            {heading}
          </h1>
        ) : (
          <h2 ref={headingRef} tabIndex={headingRef ? -1 : undefined}>
            {heading}
          </h2>
        )}
        {subtitle && <p className="result-subtitle">{subtitle}</p>}
        {storyLine && <p className="result-story">{storyLine}</p>}
      </div>

      {stats.length > 0 && (
        <dl className="result-stats">
          {stats.map((item) => (
            <div key={item.label} className="result-stat">
              <dt>{item.label}</dt>
              <dd>{item.value}</dd>
            </div>
          ))}
        </dl>
      )}

      {resolvedTitle && (
        <StatusStrip
          tone={resolvedTone}
          title={resolvedTitle}
          detail={resolvedDetail}
          loading={resolvedLoading}
          action={statusAction}
        />
      )}

      {actions && <div className="result-actions">{actions}</div>}
    </div>
  );
}
