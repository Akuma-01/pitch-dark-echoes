import { useId, useRef, type ReactNode } from 'react';
import { copy } from '../../shared/copy';

export function CommunityDialog({
  label,
  buttonClassName,
  icon,
  hint,
  compactLabel = false,
  onOpenChange,
  children,
}: {
  label: string;
  buttonClassName?: string | undefined;
  icon?: ReactNode | undefined;
  hint?: string | undefined;
  compactLabel?: boolean | undefined;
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
        title={hint ?? label}
        aria-label={compactLabel ? label : undefined}
        aria-haspopup="dialog"
        onClick={() => {
          onOpenChange?.(true);
          dialog.current?.showModal();
        }}
      >
        {icon}
        <span className={compactLabel ? 'tool-label-wide' : undefined}>
          {label}
        </span>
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
