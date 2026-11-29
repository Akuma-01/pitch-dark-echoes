import { useRef, useState } from 'react';
import { copy } from '../../shared/copy';
import type { RunMode, VerifiedResult } from '../../shared/runs/types';

export function CopyTextButton({
  text,
  label = copy.copyResult,
  primary = true,
}: {
  text: string;
  label?: string;
  primary?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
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
      <button
        className={primary ? 'primary' : undefined}
        onClick={() => void copyText()}
      >
        {label}
      </button>
      {copied && <p role="status">{copy.copied}</p>}
      <dialog
        ref={dialog}
        className="community-dialog"
        aria-label={label}
      >
        <header>
          <h2>{label}</h2>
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

export function CopyResult({
  result,
  mode,
}: {
  result: VerifiedResult;
  mode: RunMode;
}) {
  return <CopyTextButton text={copy.shareResult(result, mode)} />;
}
