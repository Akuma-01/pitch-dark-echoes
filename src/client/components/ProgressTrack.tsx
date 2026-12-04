import { copy } from '../../shared/copy';

const MILESTONES = [25, 50, 75, 100] as const;

export function ProgressTrack({
  value,
  max,
  label,
  unlocked = false,
  compact = false,
}: {
  value: number;
  max: number;
  label: string;
  unlocked?: boolean | undefined;
  compact?: boolean | undefined;
}) {
  const safeMax = Math.max(1, max);
  const clamped = Math.max(0, Math.min(value, safeMax));
  const percent = (100 * clamped) / safeMax;

  return (
    <div
      className={compact ? 'progress-track compact' : 'progress-track'}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuenow={clamped}
      aria-valuemax={safeMax}
    >
      <div className="progress-rail">
        <div className="progress-fill" style={{ width: `${percent}%` }} />
        {!compact &&
          MILESTONES.map((step) => {
            const threshold = (safeMax * step) / 100;
            const reached = clamped >= threshold;
            return (
              <span
                key={step}
                className={
                  step === 100
                    ? `progress-node gate${reached || unlocked ? ' reached' : ''}`
                    : `progress-node${reached ? ' reached' : ''}`
                }
                style={{ left: `${step}%` }}
                aria-hidden="true"
              />
            );
          })}
      </div>
      {!compact && (
        <div className="progress-scale" aria-hidden="true">
          <span>0</span>
          <span>25</span>
          <span>50</span>
          <span>75</span>
          <span>{safeMax}</span>
        </div>
      )}
    </div>
  );
}

export function ReunionMazeTeaser({
  unlocked,
  points,
  target,
}: {
  unlocked: boolean;
  points: number;
  target: number;
}) {
  const ratio = Math.max(0, Math.min(1, points / Math.max(1, target)));
  const memberAngles = [
    { x: 24, y: 22, lit: unlocked || ratio >= 0.2 },
    { x: 52, y: 22, lit: unlocked || ratio >= 0.4 },
    { x: 20, y: 46, lit: unlocked || ratio >= 0.6 },
    { x: 56, y: 46, lit: unlocked || ratio >= 0.8 },
    { x: 38, y: 55, lit: unlocked || ratio >= 0.95 },
  ];

  return (
    <div
      className="reunion-teaser"
      data-unlocked={unlocked ? 'true' : undefined}
      title={unlocked ? copy.reunionUnlockedBadge : copy.reunionLockedBadge}
      aria-hidden="true"
    >
      <svg viewBox="0 0 76 76" className="reunion-teaser-svg">
        <rect
          x="3"
          y="3"
          width="70"
          height="70"
          rx="14"
          fill="var(--ink)"
          stroke={unlocked ? 'var(--phosphor)' : 'var(--pd-border-community)'}
          strokeWidth="1.5"
        />
        {/* Miniature labyrinth corridors around the 5 family alcoves */}
        <g
          fill="none"
          stroke={unlocked ? 'var(--phosphor)' : 'var(--imprint)'}
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={unlocked ? 0.9 : 0.65}
        >
          <path d="M13 13h20v14H13z" />
          <path d="M43 13h20v14H43z" />
          <path d="M13 37v26h18" />
          <path d="M63 37v26H45" />
          <path d="M26 32h24" />
        </g>

        {/* Five glowing family silhouettes waiting inside the maze */}
        {memberAngles.map((node, idx) => (
          <g key={idx}>
            <circle
              cx={node.x}
              cy={node.y}
              r={node.lit ? 5 : 4}
              fill={
                unlocked
                  ? 'var(--phosphor)'
                  : node.lit
                    ? 'var(--community)'
                    : 'var(--muted)'
              }
              opacity={unlocked ? 0.25 : node.lit ? 0.28 : 0.14}
            />
            <circle
              cx={node.x}
              cy={node.y}
              r="2.6"
              fill={
                unlocked
                  ? 'var(--pd-wave-core)'
                  : node.lit
                    ? 'var(--community)'
                    : 'var(--pd-text-dim)'
              }
            />
          </g>
        ))}

        {/* Central lock or open lantern crest */}
        <circle
          cx="38"
          cy="36"
          r="9"
          fill="var(--panel)"
          stroke={unlocked ? 'var(--amber)' : 'var(--community)'}
          strokeWidth="1.6"
        />
        {unlocked ? (
          <path
            d="M38 29l2 4l4 2l-4 2l-2 4l-2-4l-4-2l4-2z"
            fill="var(--amber)"
          />
        ) : (
          <g fill="none" stroke="var(--community)" strokeWidth="1.5">
            <path d="M35 35v-2a3 3 0 0 1 6 0v2" />
            <rect x="33.5" y="35" width="9" height="6.5" rx="1.5" />
          </g>
        )}
      </svg>
    </div>
  );
}
