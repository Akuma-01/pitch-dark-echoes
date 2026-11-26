# Pitch Dark: Echoes — identity

The screen is a listening instrument: oscilloscope phosphor on black. A small
cyan walker searches for an amber figure with one hand raised. The board is the focal point;
surrounding controls stay quiet and practical.

## Tokens

| Token     | Value     | Role                                              |
| --------- | --------- | ------------------------------------------------- |
| ink       | `#080F12` | Screen and Canvas background                      |
| panel     | `#122126` | Controls and instrument surface                   |
| text      | `#E3F0EC` | Primary text                                      |
| muted     | `#A7BEBB` | Instructions and supporting text                  |
| phosphor  | `#75E3E1` | Player, focus, primary action, temporary reveal   |
| imprint   | `#689E9A` | Reserved for permanent imprints and UI boundaries |
| amber     | `#F3C477` | Exit and collision text                           |
| community | `#9AD8AD` | Reserved for verified community discoveries       |
| mirror    | `#B8CDDF` | Reserved patterned reflective surfaces            |

Text uses text/muted/phosphor/amber on ink or panel; primary buttons use ink on
phosphor. Walls and control boundaries use imprint. Never communicate state
with colour alone: the walking figure is the player, the waiting figure raises a hand at the exit, and
collision/completion have visible text. Mirrors have an angled frame and an
asymmetric edge highlight.

Typography: **Trebuchet MS** for the restrained display title, **Verdana** for
UI and reading, with sans-serif fallbacks. These system families keep the first
paint independent of external font requests. Sizes: 12, 14, 16, 20, 28, 40 px;
display line height 1.05, UI 1.45. Keep instructions short and left aligned.

Spacing scale: 4, 8, 12, 16, 24, 32 px. Controls are at least 44 px; direction
buttons are 48 px. Corner radii: 4 px controls, 8 px instrument screen. Border
width 1 px, focus ring 2 px. Canvas uses proportional geometry and caps device
pixel ratio at 2. Safe-area insets add to the screen padding.

## Layout and design review

Inline: left-aligned title and short invitation beside an abstract broken-ring
signal mark; one entry button, with a plainly labelled prototype/empty state.
The mark contains no maze geometry. Expanded: compact title, legend, square
board, feedback, and a thumb-sized direction pad. On short screens the pad and
feedback sit next to the board. Do not use generic statistic cards or a neon
gradient hero. The first draft's decorative waveform was removed: the broken
ring and actual maze already establish the instrument metaphor.

```
Inline                         Expanded
Title       broken ring        Title           Restart
Invitation                     You         Partner at exit
Enter the maze                 [      square maze      ]
Prototype note                 Feedback       Steps
Community empty state          Instructions   direction pad
```

## Motion, sound, and voice

Phase 2 adds only action-driven sonar motion. An anchored, clipped cyan ring
expands over 720 ms (6 cells × 120 ms); it is cosmetic and cannot reveal walls.
Wall arrivals come from integer trace steps. Hold each reached wall for 1400 ms,
then fade over 700 ms. Ring opacity is `--echo-ring-opacity: 0.45` and stroke is
`--echo-ring-width: 1.5` CSS pixels. Characters have a soft local glow, a breathing idle, and a walking gait. Reduced
motion holds their poses still and skips the reunion transition. The Send echo control uses the game's broken-ring
mark; mute and reduced motion use labelled, pressed-state buttons.

Reduced motion hides the expanding ring and holds walls steadily until their
normal expiry. It changes no arrival times, movement penalties, or discoveries.
Follow the operating-system preference until the player chooses an override;
persist that override and mute locally, with graceful fallback if storage fails.
Other motion tokens remain 120 ms feedback, 240 ms transition and
`cubic-bezier(0.2, 0, 0, 1)` for later UI work.

Sound is a dry synthesized sine ping: 660 Hz to 220 Hz over 180 ms, with an 8 ms
attack and low gain. Create/resume audio only after an accepted echo action.
Muting, leaving the visible page, restarting, and unmounting silence active or
pending audio. Phase 2 has no reflection tone or completion chime. All information
remains visible without sound. Tuning values live in `gameConfig.ts`.

Voice is short and operator-like: “Passage clear.”, “Wall. Try another direction.”,
“You’re out.” Errors explain the next action. Loading, connection failure, empty
community state, and success are authored states. All interface copy lives in
`src/shared/copy.ts`. No emoji, marketing filler, or invented community activity.

## Phase 7 audit

Selected days and preferences use an underline as well as colour. Community
progress and histogram bars share an outlined track with a green fill and a
labelled numeric value. Map wall opacity starts at 60%, preserving at least
3:1 contrast on the brightest walked-cell shading. Sonar retains its temporary
reveal and fade timings.

Tests check the text and graphic token pairs and the contrast of composited map
walls. Production builds check literals in the UI copy module. The local
[screenshot review](../.cache/phase7/identity/index.html) includes light and
dark host preferences. See the status report for coverage and pending owner
and live Reddit checks.

## Phase 3 — remembered walls and mirrors

Visible walls have two rims around a dark centre on the exact grid edge.
Their rounded ends meet at corridor bends and branches. A permanent wall is
normally 3–5 CSS pixels across, capped at a quarter cell on very small boards.
A fresh echo widens the rims by increasing the outer width up to 25% and
lights them in `phosphor`. As it fades, remembered walls settle to narrower
`imprint` rims. Walls the player's echoes have yet to reach stay dark.
A silver-blue mirror panel spans the two closed sides of a corridor bend.
A thin cyan frame and short pale highlight mark its face. Arrowheads leave
the panel at the trace's turn point. A reflection lights its face for 240 ms.
Reduced motion holds that cue steady until expiry. Discovered mirrors remain
visible after the pulse fades and on checkpoint recovery.

The first reflection in an accepted pulse schedules a quieter, higher dry tone
(880 Hz to 440 Hz over 100 ms) at its arrival offset. It shares the existing mute,
hide, reset and disposal cancellation. The visual cue always works without sound.
These Phase 3 additions supersede the Phase 2-only sound description above;
all tuning values remain in `gameConfig.ts`.
