import { useId } from 'react';
import type { Characters } from '../game/characters';
import { Figure } from './Characters';

export function HeroScene({
  characters,
  reducedMotion,
  compact = false,
}: {
  characters: Characters;
  reducedMotion?: boolean | undefined;
  compact?: boolean | undefined;
}) {
  const uid = useId().replace(/:/g, '');
  const skyId = `pd-hero-sky-${uid}`;
  const wallId = `pd-hero-wall-${uid}`;
  const playerAuraId = `pd-hero-p-${uid}`;
  const partnerAuraId = `pd-hero-x-${uid}`;
  const mistId = `pd-hero-mist-${uid}`;
  const dotId = `pd-hero-dots-${uid}`;

  return (
    <div
      className={compact ? 'hero-scene compact' : 'hero-scene'}
      data-reduced={reducedMotion ? 'true' : undefined}
      aria-hidden="true"
    >
      <svg
        viewBox="0 16 420 168"
        className="hero-scene-svg"
        preserveAspectRatio="xMidYMid meet"
      >
        <defs>
          <linearGradient id={skyId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--pd-bg-plum)" />
            <stop offset="56%" stopColor="var(--panel)" />
            <stop offset="100%" stopColor="var(--ink)" />
          </linearGradient>
          <linearGradient id={wallId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--imprint)" />
            <stop offset="100%" stopColor="var(--pd-text-dim)" />
          </linearGradient>
          <radialGradient id={playerAuraId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="var(--phosphor)" stopOpacity="0.34" />
            <stop offset="55%" stopColor="var(--phosphor)" stopOpacity="0.09" />
            <stop offset="100%" stopColor="var(--phosphor)" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={partnerAuraId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="var(--amber)" stopOpacity="0.4" />
            <stop offset="55%" stopColor="var(--pd-coral)" stopOpacity="0.14" />
            <stop offset="100%" stopColor="var(--amber)" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={mistId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="var(--community)" stopOpacity="0.2" />
            <stop offset="100%" stopColor="var(--community)" stopOpacity="0" />
          </radialGradient>
          <pattern
            id={dotId}
            width="28"
            height="28"
            patternUnits="userSpaceOnUse"
          >
            <circle
              cx="14"
              cy="14"
              r="1.15"
              fill="var(--muted)"
              opacity="0.22"
            />
          </pattern>
        </defs>

        {/* Deep midnight-violet labyrinth ground */}
        <rect width="420" height="196" fill={`url(#${skyId})`} />
        <rect width="420" height="196" fill={`url(#${dotId})`} />

        {/* Ambient lighting blooms */}
        <circle cx="88" cy="106" r="82" fill={`url(#${playerAuraId})`} />
        <circle cx="212" cy="84" r="78" fill={`url(#${mistId})`} />
        <circle cx="332" cy="96" r="84" fill={`url(#${partnerAuraId})`} />

        {/* Subtle dust & ember particles */}
        <g opacity="0.72">
          <circle cx="48" cy="40" r="1.4" fill="var(--phosphor)" />
          <circle cx="152" cy="30" r="1.1" fill="var(--pd-wave-core)" />
          <circle cx="242" cy="158" r="1.5" fill="var(--community)" />
          <circle cx="298" cy="36" r="1.2" fill="var(--amber)" />
          <circle cx="384" cy="154" r="1.3" fill="var(--pd-coral)" />
          <circle cx="172" cy="166" r="1.1" fill="var(--muted)" />
        </g>

        {/* Left sonar wavefront arcs reaching into the central labyrinth */}
        <g
          fill="none"
          strokeLinecap="round"
          className={reducedMotion ? 'hero-waves static' : 'hero-waves'}
        >
          <path
            d="M116 74a44 44 0 0 1 0 64"
            stroke="var(--pd-wave-core)"
            strokeWidth="2.2"
            opacity="0.88"
            className="hero-arc hero-arc-1"
          />
          <path
            d="M138 56a68 68 0 0 1 0 100"
            stroke="var(--phosphor)"
            strokeWidth="2"
            opacity="0.62"
            className="hero-arc hero-arc-2"
          />
          <path
            d="M162 40a92 92 0 0 1 6 130"
            stroke="var(--phosphor)"
            strokeWidth="1.5"
            opacity="0.34"
            className="hero-arc hero-arc-3"
          />
          {/* Reflected echo bending off the coral mirror around the central wall */}
          <path
            d="M210 56l26 36l46 6"
            stroke="var(--mirror)"
            strokeWidth="1.5"
            strokeDasharray="4 4"
            opacity="0.7"
          />
          <path
            d="M262 72a40 40 0 0 1 12 46"
            stroke="var(--community)"
            strokeWidth="1.8"
            opacity="0.65"
            className="hero-arc hero-arc-2"
          />
          {/* Faint warm beacon pulse from waiting partner */}
          <path
            d="M300 72a36 36 0 0 0 0 48"
            stroke="var(--amber)"
            strokeWidth="1.7"
            opacity="0.68"
            className="hero-arc hero-arc-1"
          />
        </g>

        {/* Stylized labyrinth corridor geometry separating Player and Partner */}
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          {/* Outer shadow under walls */}
          <g stroke="var(--ink)" strokeWidth="11" opacity="0.55">
            <path d="M126 34H34v136h104" />
            <path d="M162 42v62h74" />
            <path d="M258 84v68h-84" />
            <path d="M290 34h96v136h-88" />
          </g>
          {/* Glowing violet-lavender labyrinth walls */}
          <g stroke={`url(#${wallId})`} strokeWidth="7">
            <path d="M126 34H34v136h104" />
            <path d="M162 42v62h74" />
            <path d="M258 84v68h-84" />
            <path d="M290 34h96v136h-88" />
          </g>
          {/* Recessed dark indigo inner groove */}
          <g stroke="var(--panel)" strokeWidth="2.8">
            <path d="M126 34H34v136h104" />
            <path d="M162 42v62h74" />
            <path d="M258 84v68h-84" />
            <path d="M290 34h96v136h-88" />
          </g>
          {/* Lit mint rim highlights where sonar strikes central left wall */}
          <path
            d="M162 48v50"
            stroke="var(--phosphor)"
            strokeWidth="2.5"
            opacity="0.88"
          />
          <path
            d="M258 92v42"
            stroke="var(--community)"
            strokeWidth="2.2"
            opacity="0.72"
          />
        </g>

        {/* Coral-silver mirror prism turning the echo */}
        <g transform="translate(210 52) rotate(-42)">
          <rect
            x="-13"
            y="-4"
            width="26"
            height="8"
            rx="4"
            fill="var(--phosphor)"
            opacity="0.92"
          />
          <rect
            x="-10"
            y="-2.4"
            width="20"
            height="4.8"
            rx="2.4"
            fill="var(--mirror)"
          />
          <rect
            x="-7"
            y="-1.4"
            width="9"
            height="1.8"
            rx="0.9"
            fill="var(--pd-wave-core)"
          />
        </g>

        {/* Live character mascots */}
        <svg x="58" y="76" width="60" height="60" overflow="visible">
          <Figure role="player" appearance={characters.player} />
        </svg>
        <svg x="302" y="66" width="60" height="60" overflow="visible">
          <Figure role="partner" appearance={characters.partner} />
        </svg>

        {/* Subtle beacon glint above waving partner */}
        <path
          d="M332 45l3 5l5 3l-5 3l-3 5l-3-5l-5-3l5-3z"
          fill="var(--pd-wave-core)"
          opacity="0.85"
        />
      </svg>
    </div>
  );
}
