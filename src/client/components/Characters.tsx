import type { FamilyMemberId } from '../../shared/reunion/family';
import { copy } from '../../shared/copy';
import {
  appearances,
  familyMascotConfig,
  mascotSvgMeta,
  playerMascotConfig,
  snooPalette,
  type Appearance,
  type CharacterRole,
  type Characters,
  type MascotConfig,
} from '../game/characters';
import { CommunityDialog } from './CommunityDialog';

function SnooSvg({
  config,
  className,
  waiting = false,
}: {
  config: MascotConfig;
  className: string;
  waiting?: boolean;
}) {
  const { antennaPath, antennaTip } = mascotSvgMeta(config);
  if (config.type === 'pet') {
    return (
      <svg viewBox="-9 -9 18 18" aria-hidden="true" className={className}>
        <circle cx="0" cy="0.2" r="7.5" fill="currentColor" opacity="0.2" />
        <g
          stroke="currentColor"
          strokeWidth="0.95"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M-3.4 2.2 Q-5.6 0.2 -5.0 -1.6" fill="none" />
          <ellipse cx="-2.1" cy="4.6" rx="0.7" ry="1.4" fill={config.bodyColor} />
          <ellipse cx="1.6" cy="4.6" rx="0.7" ry="1.4" fill={config.bodyColor} />
          <ellipse cx="-0.3" cy="2.7" rx="3.5" ry="2.0" fill={config.bodyColor} />
          <path d="M2.4 -3.5 Q2.8 -5.4 4.1 -5.6" fill="none" />
          <circle cx="4.2" cy="-5.6" r="0.9" fill={config.antennaTipColor} />
          <ellipse cx="2.2" cy="-1.3" rx="3.0" ry="2.4" fill={config.bodyColor} />
        </g>
        <circle cx="1.3" cy="-1.5" r="0.6" fill={config.outlineColor} />
        <circle cx="3.3" cy="-1.5" r="0.6" fill={config.outlineColor} />
        <circle cx="2.3" cy="-0.5" r="0.45" fill={config.outlineColor} />
      </svg>
    );
  }
  return (
    <svg viewBox="-9 -9 18 18" aria-hidden="true" className={className}>
      <circle cx="0" cy="0.2" r="7.8" fill="currentColor" opacity="0.2" />
      <g
        stroke="currentColor"
        strokeWidth="0.95"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <ellipse cx="-1.45" cy="5.5" rx="0.95" ry="1.75" fill={config.bodyColor} />
        <ellipse cx="1.45" cy="5.5" rx="0.95" ry="1.75" fill={config.bodyColor} />
        <ellipse cx="-3.0" cy="2.9" rx="0.8" ry="1.65" fill={config.bodyColor} />
        {waiting ? (
          <ellipse
            cx="4.2"
            cy="0.3"
            rx="0.8"
            ry="1.65"
            transform="rotate(-128 3.0 1.5)"
            fill={config.bodyColor}
          />
        ) : (
          <ellipse cx="3.0" cy="2.9" rx="0.8" ry="1.65" fill={config.bodyColor} />
        )}
        <ellipse cx="0" cy="3.0" rx="2.75" ry="2.35" fill={config.bodyColor} />
        {config.accessory === 'scarf' && (
          <ellipse cx="0" cy="1.4" rx="2.4" ry="0.72" fill="currentColor" />
        )}
        {config.accessory === 'bowtie' && (
          <path
            d="M-1.5 0.9 L0 1.45 L1.5 0.9 L1.5 2.0 L0 1.45 L-1.5 2.0 Z"
            fill="currentColor"
          />
        )}
        {config.hasCane && (
          <path d="M3.5 2.4 L4.0 7.4 M3.0 2.4 Q3.7 1.7 4.4 2.4" fill="none" />
        )}
        <path d={antennaPath} fill="none" />
        <circle cx={antennaTip.x} cy={antennaTip.y} r="1.05" fill={config.antennaTipColor} />
        <circle cx="-4.45" cy="-2.05" r="1.05" fill={config.bodyColor} />
        <circle cx="4.45" cy="-2.05" r="1.05" fill={config.bodyColor} />
        <ellipse cx="0" cy="-1.85" rx="4.45" ry="3.25" fill={config.bodyColor} />
        {config.accessory === 'cap' && (
          <path
            d="M-3.9 -3.8 Q0 -6.4 3.9 -3.8 L4.9 -3.4 L-3.6 -3.4 Z"
            fill="currentColor"
          />
        )}
        {config.accessory === 'ribbon' && (
          <path
            d="M-2.7 -5.5 L-1.5 -4.9 L-2.4 -4.2 Z M-0.5 -5.4 L-1.5 -4.9 L-0.7 -4.2 Z"
            fill="currentColor"
          />
        )}
      </g>
      <circle cx="-1.7" cy="-2.05" r="0.72" fill={snooPalette.ink} />
      <circle cx="1.7" cy="-2.05" r="0.72" fill={snooPalette.ink} />
      {config.accessory === 'glasses' && (
        <g fill="none" stroke={snooPalette.ink} strokeWidth="0.7">
          <rect x="-2.7" y="-2.85" width="2.0" height="1.55" />
          <rect x="0.7" y="-2.85" width="2.0" height="1.55" />
          <path d="M-0.7 -2.15 H0.7" />
        </g>
      )}
      {config.accessory === 'roundGlasses' && (
        <g fill="none" stroke={snooPalette.ink} strokeWidth="0.7">
          <circle cx="-1.7" cy="-2.05" r="1.05" />
          <circle cx="1.7" cy="-2.05" r="1.05" />
          <path d="M-0.65 -2.05 H0.65" />
        </g>
      )}
      <path
        d="M-1.35 -0.65 Q0 0.45 1.35 -0.65"
        fill="none"
        stroke={snooPalette.ink}
        strokeWidth="0.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Figure({
  role,
  appearance,
}: {
  role: CharacterRole;
  appearance: Appearance;
}) {
  return (
    <SnooSvg
      config={playerMascotConfig(appearance, role)}
      className={role === 'player' ? 'player-icon' : 'exit-icon'}
      waiting={role === 'partner'}
    />
  );
}

export function FamilyFigure({
  member,
  discovered = true,
}: {
  member: FamilyMemberId;
  discovered?: boolean;
}) {
  return (
    <SnooSvg
      config={familyMascotConfig(member)}
      className={discovered ? 'family-icon' : 'family-icon missing'}
      waiting={member === 'mother'}
    />
  );
}

export function CharacterPicker({
  characters,
  select,
}: {
  characters: Characters;
  select: (role: CharacterRole, value: Appearance) => void;
}) {
  return (
    <CommunityDialog label={copy.characters}>
      {(['player', 'partner'] as const).map((role) => (
        <fieldset key={role} className="character-choices">
          <legend>{copy[role]}</legend>
          {appearances.map((value) => (
            <button
              key={value}
              aria-pressed={characters[role] === value}
              onClick={() => select(role, value)}
            >
              <Figure role={role} appearance={value} />
              {copy.appearances[value]}
            </button>
          ))}
        </fieldset>
      ))}
    </CommunityDialog>
  );
}

export function Reunion({
  characters,
  animate,
}: {
  characters: Characters;
  animate: boolean;
}) {
  return (
    <span
      className={animate ? 'reunion arriving' : 'reunion'}
      aria-hidden="true"
    >
      <Figure role="player" appearance={characters.player} />
      <Figure role="partner" appearance={characters.partner} />
    </span>
  );
}
