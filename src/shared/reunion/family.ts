export const familyMemberIds = [
  'mother',
  'father',
  'sibling',
  'grandparent',
  'pet',
] as const;

export type FamilyMemberId = (typeof familyMemberIds)[number];

/**
 * Extensible behavior contract for future Reunion updates (e.g. hints,
 * bounded patrols, distinct sonar signatures, or wandering pets).
 * Initial implementation keeps all members stationary for deterministic
 * server validation.
 */
export type FamilyBehavior = 'stationary';

export type FamilyMemberSpec = Readonly<{
  id: FamilyMemberId;
  behavior: FamilyBehavior;
}>;

export const familyRoster: readonly FamilyMemberSpec[] = familyMemberIds.map(
  (id) => ({ id, behavior: 'stationary' as const })
);

export function isFamilyMemberId(value: unknown): value is FamilyMemberId {
  return familyMemberIds.some((id) => id === value);
}
