import type { FamilyMemberId } from '../../shared/reunion/family';
import { copy } from '../../shared/copy';
import {
  appearances,
  familySilhouettes,
  limbs,
  torso,
  type Appearance,
  type CharacterRole,
  type Characters,
} from '../game/characters';
import { CommunityDialog } from './CommunityDialog';

export function Figure({
  role,
  appearance,
}: {
  role: CharacterRole;
  appearance: Appearance;
}) {
  return (
    <svg
      viewBox="-9 -9 18 18"
      aria-hidden="true"
      className={role === 'player' ? 'player-icon' : 'exit-icon'}
    >
      <circle cy="-5.7" r="1.85" fill="currentColor" />
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={torso[appearance]} />
        <path d={limbs.leftArm} />
        <path d={role === 'partner' ? limbs.wave : limbs.rightArm} />
        <path d={limbs.leftLeg} />
        <path d={limbs.rightLeg} />
      </g>
    </svg>
  );
}

export function FamilyFigure({
  member,
  discovered = true,
}: {
  member: FamilyMemberId;
  discovered?: boolean;
}) {
  const spec = familySilhouettes[member];
  return (
    <svg
      viewBox="-9 -9 18 18"
      aria-hidden="true"
      className={discovered ? 'family-icon' : 'family-icon missing'}
    >
      {spec.head && (
        <circle
          cx={spec.head.cx}
          cy={spec.head.cy}
          r={spec.head.r}
          fill="currentColor"
        />
      )}
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {spec.paths.map((d, i) => (
          <path key={i} d={d} />
        ))}
      </g>
    </svg>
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
