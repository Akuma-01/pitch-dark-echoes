import { useId, useRef, type ReactNode } from 'react';
import { copy } from '../../shared/copy';

export function CommunityDialog({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  return (
    <>
      <button
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
      >
        {label}
      </button>
      <dialog
        ref={dialog}
        className="community-dialog"
        aria-labelledby={heading}
      >
        <header>
          <h2 id={heading}>{label}</h2>
          <button onClick={() => dialog.current?.close()}>{copy.close}</button>
        </header>
        {children}
      </dialog>
    </>
  );
}
