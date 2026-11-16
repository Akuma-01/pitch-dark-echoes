export function SignalMark() {
  return (
    <svg
      className="signal-mark"
      viewBox="0 0 100 100"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M50 10a40 40 0 0 1 40 40M50 90A40 40 0 0 1 10 50"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path
        d="M26 50a24 24 0 0 1 24-24M74 50a24 24 0 0 1-24 24"
        stroke="currentColor"
        strokeWidth="2"
      />
      <path d="m50 43 7 7-7 7-7-7Z" fill="currentColor" />
    </svg>
  );
}
