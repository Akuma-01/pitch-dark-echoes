import { useRef, useState } from 'react';
import { copy } from '../../shared/copy';
import type { RunMode, VerifiedResult } from '../../shared/runs/types';

export function CopyResult({
  result,
  mode,
}: {
  result: VerifiedResult;
  mode: RunMode;
}) {
  const [copied, setCopied] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const text = copy.shareResult(
    result.challengeId.split(':')[0]!,
    mode,
    result.sonarPulses,
    result.collisions,
    result.effectiveEchoCost,
    result.completionTimeMs
  );
  async function copyText() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
      dialog.current?.showModal();
      field.current?.focus();
      field.current?.select();
    }
  }
  return (
    <div className="copy-result">
      <button className="primary" onClick={() => void copyText()}>
        {copy.copyResult}
      </button>
      {copied && <p role="status">{copy.copied}</p>}
      <dialog
        ref={dialog}
        className="community-dialog"
        aria-label={copy.copyResult}
      >
        <header>
          <h2>{copy.copyResult}</h2>
          <button onClick={() => dialog.current?.close()}>{copy.close}</button>
        </header>
        <label>
          {copy.manualCopy}
          <textarea ref={field} rows={5} value={text} readOnly />
        </label>
      </dialog>
    </div>
  );
}
