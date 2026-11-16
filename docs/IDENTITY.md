# Pitch Dark: Echoes — identity

The screen is a listening instrument: oscilloscope phosphor on black. A small
cyan signal searches for an amber doorway. The board is the focal point;
surrounding controls stay quiet and practical.

## Tokens

| Token     | Value     | Role                                                           |
| --------- | --------- | -------------------------------------------------------------- |
| ink       | `#080F12` | Screen and Canvas background                                   |
| panel     | `#122126` | Controls and instrument surface                                |
| text      | `#E3F0EC` | Primary text                                                   |
| muted     | `#A7BEBB` | Instructions and supporting text                               |
| phosphor  | `#75E3E1` | Player, focus, primary action, future temporary reveal         |
| imprint   | `#689E9A` | Visible prototype walls, future permanent walls and boundaries |
| amber     | `#F3C477` | Exit and collision text                                        |
| community | `#9AD8AD` | Reserved for verified community discoveries                    |
| mirror    | `#B8CDDF` | Reserved patterned reflective surfaces                         |

Text uses text/muted/phosphor/amber on ink or panel; primary buttons use ink on
phosphor. Walls and control boundaries use imprint. Never communicate state
with colour alone: a diamond is the player, an open doorway is the exit, and
collision/completion have visible text. Future mirrors also need hatching.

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
Invitation                     You ◇       Exit doorway
Enter the maze                 [      square maze      ]
Prototype note                 Feedback       Steps
Community empty state          Instructions   direction pad
```

## Motion, sound, and voice

Phase 1 is deliberately still: draw only on input or resize, no looping glow,
screen shake, or idle animation. Motion tokens for later phases: 120 ms feedback,
240 ms transition, easing `cubic-bezier(0.2, 0, 0, 1)`; reduced motion resolves
transitions immediately. Sonar propagation and phosphor fade need separately
tuned Phase 2 timings, not CSS effects added now.

Sound will be synthesized: a dry ping, a soft wall tick, and a distinct exit
chime, after explicit interaction. Phase 1 is silent. All information remains
visible without sound.

Voice is short and operator-like: “Passage clear.”, “Wall. Try another direction.”,
“You’re out.” Errors explain the next action. Loading, connection failure, empty
community state, and success are authored states. All interface copy lives in
`src/shared/copy.ts`. No emoji, marketing filler, or invented community activity.

Owner screenshot review and the full Phase 7 contrast/copy audit remain pending.
