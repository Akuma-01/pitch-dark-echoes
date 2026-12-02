import { useRef, useState } from 'react';
import { copy } from '../../shared/copy';
import type { RunSession } from '../game/RunSession';

export function EndRankedAttempt({
  session,
  onOpenChange,
}: {
  session: RunSession;
  onOpenChange?: (open: boolean) => void;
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
        aria-haspopup="dialog"
        onClick={() => {
          setFailed(false);
          onOpenChange?.(true);
          dialog.current?.showModal();
          keep.current?.focus();
        }}
      >
        {copy.endAttempt}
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
