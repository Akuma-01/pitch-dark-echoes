import { useRef, useState } from 'react';
import { copy } from '../../shared/copy';
import type { RunSession } from '../game/RunSession';

export function EndRankedAttempt({
  session,
  onOpenChange,
  compact = false,
}: {
  session: RunSession;
  onOpenChange?: ((open: boolean) => void) | undefined;
  compact?: boolean | undefined;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const [ending, setEnding] = useState(false);
  const [failed, setFailed] = useState(false);
  async function confirm() {
    setEnding(true);
    setFailed(false);
    await session.abandon(() => setFailed(true));
    setEnding(false);
  }
  return (
    <>
      <button
        type="button"
        className={compact ? 'header-tool-btn end-tool-btn' : undefined}
        aria-label={copy.endAttempt}
        aria-haspopup="dialog"
        onClick={() => {
          setFailed(false);
          onOpenChange?.(true);
          dialog.current?.showModal();
          keep.current?.focus();
        }}
      >
        {compact && (
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H4"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
        <span className={compact ? 'tool-label-short' : undefined}>
          {copy.endAttempt}
        </span>
      </button>
      <dialog
        ref={dialog}
        className="end-dialog"
        aria-labelledby="end-heading"
        aria-describedby="end-detail"
        onClose={() => onOpenChange?.(false)}
        onCancel={(event) => {
          if (ending) event.preventDefault();
        }}
      >
        <h2 id="end-heading">{copy.endHeading}</h2>
        <p id="end-detail">{copy.endDetail}</p>
        {failed && <p role="alert">{copy.endFailed}</p>}
        <div>
          <button
            className="primary"
            ref={keep}
            disabled={ending}
            onClick={() => dialog.current?.close()}
          >
            {copy.keepPlaying}
          </button>
          <button disabled={ending} onClick={() => void confirm()}>
            {ending ? copy.ending : copy.endAttempt}
          </button>
        </div>
      </dialog>
    </>
  );
}
