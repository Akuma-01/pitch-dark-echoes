import { useEffect, useRef, useState } from 'react';
import { copy } from '../../shared/copy';
import type { RunMode, VerifiedResult } from '../../shared/runs/types';

export function CopyResult({
  result,
  mode,
}: {
  result: VerifiedResult;
  mode: RunMode;
}) {
  const [status, setStatus] = useState<'ready' | 'copied' | 'manual'>('ready');
  const field = useRef<HTMLTextAreaElement>(null);
  const text = copy.shareResult(
    result.challengeId.split(':')[0]!,
    mode,
    result.sonarPulses,
    result.collisions,
    result.effectiveEchoCost,
    result.completionTimeMs
  );
  useEffect(() => {
    if (status === 'manual') {
      field.current?.focus();
      field.current?.select();
    }
  }, [status]);
  async function copyText() {
    try {
      await navigator.clipboard.writeText(text);
      setStatus('copied');
    } catch {
      setStatus('manual');
      field.current?.focus();
      field.current?.select();
    }
  }
  return (
    <div className="copy-result">
      <button className="primary" onClick={() => void copyText()}>
        {copy.copyResult}
      </button>
      {status === 'copied' && <p role="status">{copy.copied}</p>}
      {status === 'manual' && (
        <label>
          {copy.manualCopy}
          <textarea ref={field} rows={5} value={text} readOnly />
        </label>
      )}
    </div>
  );
}
