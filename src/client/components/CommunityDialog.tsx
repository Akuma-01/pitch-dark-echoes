import { useId, useRef, type ReactNode } from 'react';
import { copy } from '../../shared/copy';

export function CommunityDialog({
  label,
  buttonClassName,
  icon,
  hint,
  onOpenChange,
  children,
}: {
  label: string;
  buttonClassName?: string | undefined;
  icon?: ReactNode | undefined;
  hint?: string | undefined;
  onOpenChange?: ((open: boolean) => void) | undefined;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  return (
    <>
      <button
        type="button"
        className={buttonClassName}
        title={hint}
        aria-haspopup="dialog"
        onClick={() => {
          onOpenChange?.(true);
          dialog.current?.showModal();
        }}
      >
        {icon}
        <span>{label}</span>
      </button>
      <dialog
        ref={dialog}
        className="community-dialog"
        aria-labelledby={heading}
        onClose={() => onOpenChange?.(false)}
      >
        <header>
          <h2 id={heading}>{label}</h2>
          <button type="button" onClick={() => dialog.current?.close()}>
            {copy.close}
          </button>
        </header>
        {children}
      </dialog>
    </>
  );
}
