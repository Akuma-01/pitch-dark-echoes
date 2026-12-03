import type { ReactNode } from 'react';

export type StatusTone = 'info' | 'success' | 'warning' | 'danger';

export function StatusStrip({
  tone,
  title,
  detail,
  loading = false,
  action,
}: {
  tone: StatusTone;
  title: string;
  detail?: string | undefined;
  loading?: boolean | undefined;
  action?: ReactNode | undefined;
}) {
  return (
    <div
      className="status-strip"
      data-tone={tone}
      role="status"
      aria-live="polite"
    >
      <div className="status-strip-body">
        {loading ? (
          <span className="status-spinner" aria-hidden="true" />
        ) : (
          <span className="status-dot" aria-hidden="true" />
        )}
        <div className="status-strip-text">
          <p className="status-strip-title">{title}</p>
          {detail && <p className="status-strip-detail">{detail}</p>}
        </div>
      </div>
      {action && <div className="status-strip-action">{action}</div>}
    </div>
  );
}
