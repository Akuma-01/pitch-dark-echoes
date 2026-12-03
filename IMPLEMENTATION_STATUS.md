# Implementation status

## Virtual joystick UI persistence fix (2026-11-29)

Fixed a bug where `VirtualJoystick` (`src/client/components/VirtualJoystick.tsx`) reset its visual thumb position, active ticks, and pointer tracking after the first movement step:

- **Root cause:** `GameScreen` passed an inline `onRelease` prop that changed identity on every state re-render, causing `VirtualJoystick`'s `useEffect([release])` cleanup to invoke `release()` on step 1, snapping `.joystick-thumb` back to `(0, 0)`, clearing `pointerIdRef`, and stopping continuous holds.
- **Fix:** Stored `onHold`, `onRelease`, `onMove`, and `reducedMotion` in refs inside `VirtualJoystick` so `release` has a stable `[]` identity and cleanup only runs on unmount; added window-level fallback pointer listeners for uncaptured drags, `-webkit-tap-highlight-color: transparent` in `src/client/styles/global.css`, `useCallback`-stabilized handlers in `src/client/expanded/GameScreen.tsx`, and held-thumb UI assertions in `tests/browser/ranked-controls.mjs`.

## Dedicated game start screen — The Search (2026-11-29)

Built a dedicated, responsive pre-run start screen (`src/client/expanded/SearchStartScreen.tsx`) and animated Canvas corridor vignette (`src/client/components/StartScene.tsx`) for The Search in `src/client/expanded/DailyGame.tsx`, preserving all existing rules (server-seeded UTC daily challenge with no manual difficulty override, 5-minute countdown starting on first move/echo rather than on mount, no duplicate runs on reload, and full active-run/completed/practice flows).

- **Authoritative daily metrics:** Extended `CommunityPreview` (`src/shared/community/types.ts`) and `GET /api/community/preview` (`src/server/community/routes.ts`) with `todayCompletions` and `todayAvgCompletionMs` derived from Redis daily completion stats; `CommunitySignal` (`src/client/community/Community.tsx`) passes the single fetched preview up via `onPreview` with no extra network requests.
- **Visual layout & copy:** Compact daily difficulty pill, `PITCH DARK: ECHOES` / `The Search` branding, animated Player-and-Partner Snoo separation canvas (`StartScene`, paused on `document.hidden` and static under `reducedMotion`), UTC challenge indicator, primary `"Find them"` CTA + `CharacterPicker`, two compact stat cards (verified reunions & average clear time when `todayCompletions > 0`, honest `05:00` / `3 echoes` fallback otherwise), and a secondary **The Reunion** section below (`src/shared/copy.ts`, `src/client/styles/global.css`).
- **Verification:** `npm run test:types`, `npm run lint`, `npm run build`, `npm run test:unit` (all unit & integration tests including `tests/integration/community.test.ts` fresh-day/populated-day preview assertions), plus headless Chromium CDP inspection across `320x568`, `375x667`, and `1280x800`.

## Character redesign — Reddit Snoo-inspired mascots (2026-11-29)

Replaced all stick figures with lightweight vector Snoo-inspired mascots in `src/client/game/characters.ts`, `src/client/components/Characters.tsx`, and `src/client/game/GameCanvas.ts`. Both the player and waiting partner use white rounded heads and bodies with orange-tipped antennas, friendly facial features, and distinct illumination (`phosphor` cyan for the player, `amber` for the partner). All three optional appearances (`neutral`, `masculine`, `feminine`) remain selectable via subtle collar/bowtie/ribbon and antenna variations.

All five Reunion family members (`mother`, `father`, `sibling`, `grandparent`, `pet`) share the same Snoo design language with `community` green accents and recognizable variations (scarf, rectangular glasses, cap, round glasses + cane, and Snoo-pet with ears, wagging tail, and antenna). Walking continues to advance distance-driven alternating legs, opposing arm swings, gentle body bobbing, directional gaze/lean, and antenna sway, with restrained idle breathing/blinking, partner-reunion glow/convergence, discovery ring pulse, and reduced-motion support—using zero `shadowBlur` calls.

**Verification.** `npm run test:types`, `npm run lint`, `npm run build`, and `npm run test:unit` passed (32/32 test files, 191/191 tests). Verified in headless Chromium (`Google Chrome for Testing 153.0.8010.12`) across `checkCharacters` (idle, walking, reduced motion), `320×568` mobile viewport fit (`scrollW: 320, scrollH: 568, allFit: true, board: 286`), and captured real maze screenshots of The Search, Character Picker, and The Reunion.

## Virtual joystick, continuous locomotion, and procedural walking (2026-11-29)

Replaced the four-button mobile D-pad with a fixed circular virtual joystick on the left and a circular **Send echo** control on the right, supporting independent multi-touch pointer capture, pointer cancellation/blur/visibility cleanup, and an accessible screen-reader directional fallback. Joystick math (`src/client/game/joystick.ts`) clamps the 2D thumb inside the outer circle, applies an 18% central dead zone and diagonal hysteresis (~10.3° around 45°), and snaps locomotion strictly to the four cardinal axes without diagonal movement or corner clipping.

`GameController` now maintains continuous floating-point `visualPosition` and `walkDistance` updated every animation frame using clamped delta-time (`maxVisualDtMs: 50`), advancing sequentially along corridor waypoints without restarting per-cell easing or changing React state on animation frames, while keeping authoritative grid transitions, collision detection, and server replay identical. `GameCanvas` and `CharacterPainter` drive alternating arm/leg walking cycles from `walkDistance` (naturally slowing during sonar expansion, stopping against walls, settling smoothly to idle on release, and snapping immediately under reduced motion).

**Files changed.** `src/shared/config/gameConfig.ts`, `src/shared/copy.ts`, `src/client/game/joystick.ts`, `src/client/components/VirtualJoystick.tsx` (removed `MovementPad.tsx`), `src/client/game/GameController.ts`, `src/client/game/characters.ts`, `src/client/game/GameCanvas.ts`, `src/client/expanded/GameScreen.tsx`, `src/client/styles/global.css`, `tests/unit/joystickLocomotion.test.ts`, `tests/browser/difficulty.mjs`, `tests/browser/ranked-controls.mjs`, and this status file.

**Verification.** `npm run test:types`, `npm run lint`, `npm run build`, and `npm run test:unit` passed (32/32 test files, 191/191 tests). Eliminated `ctx.shadowBlur` passes (`10,800 -> 0` on 19×19 Reunion), added O(1) wall imprint lookup and offscreen permanent-imprint canvas caching (`drawImage` on settled frames), and reused mutable locomotion state in `GameController` (zero per-frame reference churn). Visual browser checks (`tests/browser/*`) remain pending external Playwright/Chromium and physical Reddit mobile WebView testing.

## Phases D–G — Community points progression and The Reunion (2026-11-29)

Verified ranked daily completions now award configurable difficulty-weighted points (`easy: 1`, `medium: 2`, `hard: 3`, legacy v1: `1`) toward **The Reunion** (`reunionTarget: 100` in `src/shared/config/gameConfig.ts`). Existing `community:1:index` records migrate once proportionally from the 20-finish `echoTarget` (for example, 19 finishes convert to 95/100; 20 or more unlock `reunion:1` immediately while banking surplus finishes as points). At most one Reunion round is active per installation; surplus points bank across unlocks and roll over into the next round only when the active round completes. Historical `total` finish counts and `/api/community/chamber` remain intact for backward compatibility.

When unlocked, The Reunion generates a deterministic `19 × 19` exploration maze (`rulesVersion: 5`, 22 corner mirrors, Medium-equivalent 6-cell sonar range / 4-cell imprint radius / 3.5 s total temporary reveal) from `MAZE_SEED_SECRET` and places five stationary family members (`mother`, `father`, `sibling`, `grandparent`, `pet`) on well-separated, reachable non-mirror cells. Undiscovered coordinates stay private on the server (`StoredReunionRound.targets`) and are never returned to clients. Explorers start independent five-minute first-action attempts (`UserRuns.reunionAttempt`, leaving any active daily `UserRuns.current` run resumable) and sync action batches via `/api/community/reunion/sync` with `stopAtExit: false`. Optimistic Redis watch transactions commit newly found family members, discoverer credit, shared walked cells, community imprinted walls, and round completion atomically with conflict retries and idempotent batch receipts; expired attempts and late batches cannot claim new discoveries.

The UI replaces Forgotten Chamber copy with **The Reunion**, shows authoritative unlock progress and the signed-in player's contribution in `CommunitySignal`, renders five distinct family silhouettes (`FamilyFigure` and `CharacterPainter.drawFamilyMember`), shows live `Family found: X/5` and discovery quotes during play, and presents a completion celebration with discoverer credits, Reunion Community Map (`MapCanvas`), and spoiler-free status sharing. Practice mode preserves the 2026-11-28 decision to replay today's published daily challenge without manual difficulty overrides.

**Files changed.**
- Shared: `src/shared/config/gameConfig.ts`, `src/shared/types/maze.ts`, `src/shared/maze/compactMaze.ts`, `src/shared/challenge/generateMaze.ts`, `src/shared/runs/replay.ts`, `src/shared/community/types.ts`, `src/shared/reunion/family.ts`, `src/shared/reunion/types.ts`, `src/shared/copy.ts`.
- Server and local adapter: `src/server/community/community.ts`, `src/server/community/routes.ts`, `src/server/runs/runStore.ts`, `src/server/reunion/reunionService.ts`, `src/server/reunion/reunionRoutes.ts`, `src/server/app.ts`, `vite.local.config.ts`.
- Client: `src/client/game/characters.ts`, `src/client/game/GameCanvas.ts`, `src/client/game/GameController.ts`, `src/client/game/RunSession.ts`, `src/client/game/ReunionSession.ts`, `src/client/components/Characters.tsx`, `src/client/components/RunCountdown.tsx`, `src/client/community/Community.tsx`, `src/client/expanded/CopyResult.tsx`, `src/client/expanded/GameScreen.tsx`, `src/client/expanded/DailyGame.tsx`, `src/client/expanded/ReunionGame.tsx`, `src/client/styles/global.css`.
- Tests: `tests/unit/reunionMaze.test.ts`, `tests/unit/resultCopy.test.ts`, `tests/integration/reunion.test.ts`, `tests/integration/community.test.ts`, `tests/helpers/chamberReview.ts`, `tests/browser/unlocked-chamber.mjs`, and this status file.

**Verification.** `npm run test:types` (`tsc --build`), `npm run lint` (`eslint 'src/**/*.{ts,tsx}'`), `npm run build` (`vite build` including `auditCopy`), and `npm run test:unit` (`vitest run`) all passed with 30/30 test files and 182/182 tests passing. New unit and integration suites verify 40 deterministic Reunion mazes, target separation and reachability, `stopAtExit: false` replay/controller behavior, 3-hit imprint and reveal timing for `rulesVersion: 5`, proportional migration (`0`, `19`, `20`, `25`), difficulty-weighted points, surplus banking, private target hiding, concurrent discoveries, idempotent sync retries, timeout/expiry isolation, daily run preservation while visiting Reunion, 5/5 completion and rollover, and subreddit isolation.

**Remaining limitations and manual playtest.** Browser Playwright checks (`tests/browser/*`) were updated for Reunion copy/endpoints but not executed because Playwright/Chromium is not installed in this sandbox (`PLAYWRIGHT_MODULE` / `CHROMIUM_PATH` external). Physical Reddit WebView layout, live Redis contention, and `devvit playtest` behavior remain unverified in this environment. To playtest locally, run `npm run dev:local`, complete ranked runs or verify the Reunion preview/entry flow, explore in The Reunion, and check mobile viewport fit at 320×568 and 568×320.

## Phase C — The Search narrative (2026-11-28)

The Reddit entry and daily lobby introduce Pitch Dark: Echoes and The Search. The individual HUD identifies the mode, whether the run is ranked or practice, and its published difficulty when available. The lobby gives the five-minute objective for difficulty-based dailies. The verified finish names the partner; timed-out and verified runs each have five possible lines, selected by run ID so reopening a result keeps the same message.

Copy result now describes finding the fictional soulmate and includes the saved UTC challenge date, ranked or unranked status, elapsed time, echoes, collisions and effective echo cost. A result with a saved difficulty includes it. Historical results can still be shared without one. The message uses the existing clipboard button and manual-copy fallback. The published puzzle data, historical title fields and server validation are unchanged.

**Files for this phase.** `src/shared/copy.ts`, `src/client/inline/InlineApp.tsx`, `src/client/expanded/DailyGame.tsx`, `src/client/expanded/GameScreen.tsx`, `src/client/expanded/CopyResult.tsx`, `src/client/styles/global.css`, `tests/unit/resultCopy.test.ts`, `tests/browser/map-reveal.mjs`, `tests/browser/result-sharing.mjs` and this status file. The daily-practice change below is also in the working tree.

**Verification.** Type-check, lint, all 175 unit/integration tests and the production build passed. Copy tests cover both run modes, historical and difficulty-based results, singular and plural echo counts and repeatable outcome messages. Local Chromium passed the 20-state walkthrough (166 captures), plus the Community Map and sharing scenarios with normal and reduced motion. At 320 × 568 the lobby and verified result fit after applying the existing 28 px heading token.

**Manual playtest.** Open the local inline preview, enter The Search and finish a daily run. Use Copy result to compare the message with the displayed stats, then replay the maze in practice and check its unranked label. Physical Reddit WebView verification remains pending. Phase D is the difficulty-weighted Reunion unlock.


## Daily practice replay (2026-11-28)

After today’s ranked attempt ends, **Start practice** opens a fresh unranked run on the exact published ranked challenge. Each retry uses the same maze, difficulty, mirrors, echo rules and time limit. Each practice run has its own ID and checkpoints. The daily ranked receipt and community aggregates are preserved even when the player finishes faster in practice. Tomorrow’s maze becomes eligible for practice after tomorrow’s ranked attempt ends.

This supersedes the selectable practice variants described in the Phase B history below. New start requests reject difficulty overrides. Runs saved by earlier builds still resume from their stored maze. No Redis migration or new Devvit API is needed.

**Files changed.** Removed the variant generator and start parameter in `generateChallenge.ts`, `runRoutes.ts`, `runService.ts` and `runStore.ts`. Simplified `DailyGame.tsx`, `Characters.tsx`, `global.css` and the shared copy. Updated the difficulty and run-service unit tests and the difficulty and ranked-controls browser scenarios.

**Verification.** All 174 tests passed across 28 files. Lint, TypeScript and the production build passed. The local Chromium walkthrough compared the entire ranked and practice challenges, reloaded a checkpointed practice run and checked the controls on mobile. Tests used local storage fixtures. Live Reddit WebView verification remains pending.

**Manual playtest.** In the local preview, end a ranked attempt, select Start practice, send an echo and reload. Check the same maze and difficulty, a resumed practice timer and the unranked label. Phase C narrative integration is next.

## The Search and The Reunion — Phase B difficulty (2026-11-27)

New daily slots from 2026-11-27 UTC use generator v2 and rules v4. An existing publication always wins, even on or after that date. The server draws difficulty from a separate secret-keyed input, then retries layouts at that difficulty. Everyone on a published puzzle gets the same pinned profile. Independent daily draws allow sequences of three or more. Generator v1 and historical rules v1–v3 retain their layout hashes, scoring and clock behavior.

| Profile | Draw weight | Logical cells | Route length | Minimum turns / branches | Corner mirrors | Echo / max imprint range | Wall visibility including fade |
| --- | ---: | --- | --- | --- | ---: | --- | --- |
| Easy | 30% | 9 × 9 | 25–62 | 7 / 3 | 3 | 8 / 5 | 5 s |
| Medium | 45% | 13 × 13 | 63–126 | 19 / 8 | 10 | 6 / 4 | 3.5 s |
| Hard | 25% | 17 × 17 | 127–201 | 38 / 16 | 23 | 4 / 3 | 2 s |

All profiles use a five-minute first-action clock and the same movement cadence. Valid distant detections count. The third or a later detection must be nearby to imprint. The worker, synchronous fallback, controller, renderer, replay and checkpoint recovery use the published rules. The client checks the server’s replay-operation limit before accepting input.

The lobby requests metadata without maze cells and shows the ranked difficulty before reservation. A stale preview at UTC rollover gets a conflict before reserving the new attempt. Practice setup offers the published daily layout or an Easy, Medium or Hard variant after the ranked attempt ends. The chosen variant is part of the start receipt and persists on reload. Ranked results carry the authoritative profile into the day’s Community Map. Historical aggregate records use their original 10 × 10 dimensions. The new 1/2/3 point values are reserved for Phase D.

**Changed files**

- Shared rules and transport: `src/shared/config/gameConfig.ts`, `types/maze.ts`, `maze/compactMaze.ts`, `challenge/dailyChallenge.ts`, `challenge/generateMaze.ts`, `imprint/echoImprint.ts`, `runs/replay.ts`, `runs/types.ts` and `copy.ts` (paths relative to `src/shared` after the first entry).
- Server: `src/server/app.ts`, `challenge/challengeRepository.ts`, `challenge/generateChallenge.ts`, `runs/runRoutes.ts`, `runs/runService.ts`, `runs/runStore.ts`, `community/community.ts` and `community/routes.ts`. Updated the corresponding local adapter in `vite.local.config.ts`.
- Client: `expanded/DailyGame.tsx`, `expanded/GameScreen.tsx`, `components/Characters.tsx`, `game/GameCanvas.ts`, `game/GameController.ts`, `game/RunSession.ts`, `game/SonarComputer.ts`, `game/SonarVisuals.ts`, `game/sonarVisibility.ts` and `styles/global.css` under `src/client`.
- Verification: `tests/unit/difficulty.test.ts`, `tests/unit/dailyChallenge.test.ts`, `tests/unit/sonarOptimization.test.ts`, `tests/integration/challengeApi.test.ts`, `tests/integration/runStartApi.test.ts`, `tests/browser/difficulty.mjs`, `tests/browser/ranked-controls.mjs`, `tests/browser/run-countdown.mjs` and this status file.

**Verification.** On Node 24.18.0, `npm run test:unit` passed 174 tests in 28 files. `npm run test:types`, `npm run lint` and `npm run build` passed. The two-year fixture produced 193 Easy, 348 Medium and 189 Hard puzzles. Every one passed connectivity, exit-route, turn, branch, mirror and dead-end checks and regenerated identically. Solver traversal budgets exclude human decision time. The final standalone suite passed in 3.24 s. One earlier run alongside the build and browsers exceeded the existing five-second timeout on the historical 365-day fixture.

Local Chromium passed ranked controls at eight viewport sizes, all three practice profiles with first-action checkpoint recovery, the three Community Map motion scenarios and the 20-state identity walkthrough (166 captures). The result picker shares the existing setup dialog, the short-phone lobby uses a smaller signal mark, and the canvas uses the measured fractional slot dimensions on rotation. Browser fixtures used isolated storage.

**Local playtest.** Run `npm run dev:local` and open `/game.html`. Check the displayed difficulty, start the local ranked attempt, send an echo and reload. End the attempt, choose Hard under Practice setup, start and reload again. The HUD should show Hard and resume the same five-minute attempt. Compare the shorter reveal with Easy practice.

**Remaining.** Human completion rates, small-cell legibility and timing on physical Reddit WebViews still need playtesting. Devvit Journeys is disabled. Next phase is C, The Search narrative and share copy.

## The Search and The Reunion — Phase A architecture audit (2026-11-26)

**Audit baseline:** `2d5421e`. The v3 architecture is at the repository root.
This phase records the implementation plan. Runtime behavior and Redis data
stay at the verified baseline until the subsequent phases.

| Area | Implemented today | Expansion work |
| --- | --- | --- |
| Individual game | Held movement with cell interpolation, cyan walker and amber waiting partner, independent optional appearances, reunion animation, varied outcome copy, sound and reduced motion. Rules v3 starts a five-minute server clock on the first action. | Label the daily experience The Search, show its difficulty before reserving an attempt and on the HUD, and extend the existing copy and share summary. |
| Daily publication | `challengeRepository.ts` reads the immutable UTC date record before generating. `generateChallenge.ts` derives secret-keyed seeds and binds the packed layout and rules version to a hash. Generator v1 carves **10 × 10 logical cells**, validates connectivity, route length and dead-end density, and mounts six mirrors at corners. | Add versioned difficulty profiles, weighted assignment, branch/turn measurements, and a practice selector. |
| Echoes and scoring | `echoImprint.ts` counts each wall once per pulse at any detection distance. For rules v2/v3, the third or later detection must be in radius to imprint. Server replay derives collisions, walked cells, imprints and effective echo cost. Standings rank by cost and then elapsed time. | Pass the published profile to every simulation and rendering consumer. Preserve the two-detection historical rule and old timing semantics. |
| Community Echo and Map | A verified ranked completion contributes once to the installation’s lifetime finish count, day histogram, standings and explored cells/walls. A verified ranked finish today grants map access. The latest-full-day view can select an earlier date. | Track Reunion points alongside the lifetime count. The map route currently hardcodes 10 × 10. Persist dimensions and puzzle identity for each new day and read the **displayed day’s** dimensions, including on fallback. Use 10 × 10 for historical day records. |
| Forgotten Chamber | At 20 finishes a persistent flag opens `GET /api/community/chamber`. It serves a fixed 14 × 14 maze, `chamber:v1`. The client plays it without a server run and wins at one exit. | Extend this entry to The Reunion. Timed participant attempts, five stationary targets, shared discoveries, discoverer credit, archived completions and rollover all require implementation. |

### Implementation sequence and compatibility decisions

1. **B — Publish difficulty once.** Keep the UTC date slot and first-writer-wins publication. Use a new generator/rules version for newly eligible dates. Derive the 30/45/25 difficulty roll from a separate keyed input so layout retries cannot reroll it. Use a common UTC cutover for the rollout. Pin the difficulty, balance revision and effective config to the puzzle and its integrity check. Older records continue through their original decoder/hash path. Start with independent daily rolls. A streak cap based on prior installation activity would make skipped days affect the result.
2. **B — Validate the whole profile.** Start with 9/13/17 logical cells and 300 seconds. Treat the proposed 5/3.5/2 seconds as the total temporary visibility after arrival, including fade. Keep the three-detection rule, and choose imprint radii that leave genuinely distant detections on every profile. Resolve range, propagation slowdown, reveal lifetime, visual pool capacities, timebox and replay budget from the same version on client and server. Both `RunSession` and `RunService` currently check for rules v3 by exact equality. Test future timed versions explicitly. Sample seeds across years for connectivity, meaningful turns, branch and dead-end distribution, route and exploration time, useful mirrors, and bounded generation retries. Measure mobile legibility and human completion separately from solver timing.
3. **B/C — Practice and presentation.** Check practice eligibility against the actual ranked daily ID before issuing a server-generated chosen-difficulty variant. Bind the choice to start-request idempotency. Ranked start accepts no difficulty override. Keep one ranked puzzle per date, since aggregate keys are date-based. Show spoiler-safe published difficulty metadata before start. Reuse `DailyGame`, the timer, character picker, outcome copy and clipboard sharing. Keep historical puzzles unlabelled by difficulty.
4. **D — Migrate progress once.** Keep `community:1:index.total` as a count of verified finishes. Add a separately versioned points balance there. Proposed opening credit converts the old 20-finish milestone proportionally to 100 points. For example, 19 existing finishes start at 95/100. An already-unlocked installation gets its first Reunion immediately; each historical finish beyond 20 carries one point toward the next. Store the conversion marker and balance together. Going forward, previously uncounted legacy finishes earn one point, and new Easy/Medium/Hard finishes earn 1/2/3 from the pinned profile. Retain the old Chamber endpoint and existing access during rollout. Set the new threshold in config and freeze it for each milestone. Preserve old score fields and finish counts.
5. **D/E — Commit rewards and rollover atomically.** Extend `runStore.ts` and `contribute` where the user’s ranked receipt, day and index already commit in one watched transaction. Include the awarded points and milestone entitlement in that write. Maintain at most one active Reunion per installation. Bank surplus points, charge one threshold per new round, and use a stable round ID. When the fifth discovery commits, archive the completed round and advance the pointer once if enough points are banked. A retry after a lost response must return the existing receipt. The installed SDK is 0.15.3 and exposes the transaction operations already used here. Production contention remains a playtest check. [Devvit Redis documentation](https://developers.reddit.com/docs/capabilities/server/redis)
6. **E — Make discovery authoritative.** Persist the round’s immutable maze/profile once, with five privately placed, reachable targets on distinct exploration branches. Reference that round from each participant attempt. Keep the daily run resumable while the player visits The Reunion. Reuse authenticated identity, the first-action clock, compressed actions, sequence receipts and replay. Parameterize the stop-at-exit rule for an exploration objective. Since clients cannot know undiscovered coordinates, send short movement batches during exploration, flush on backgrounding and retain the unacknowledged tail for retry. The server intersects replayed visited cells with its private target positions. Commit the checkpoint, each newly found target, first finder and final completion together. Preserve acknowledged discoveries across timeout or disconnect. Late batches cannot claim new targets after expiry. Expose discovery status and verified credits; the client still receives maze geometry for local movement.
7. **F/G — Integrate and verify.** Use the existing game screen, Canvas figures, community dialog and reduced-motion handling for the family counter, discovery dialogue and celebration. Keep daily Map access and standings independent of Reunion participation. Show only server-derived statistics. Cover mixed-version publication, practice isolation, conversion at 0/19/20/above 20, duplicate awards, two installations, concurrent same/different finds, final-find versus timeout, rollover during a daily award, and lost acknowledgements. Run the existing lint, type, Vitest, build and browser checks, then verify device timing and mobile layout in a development Reddit WebView.

**Phase result.** Only this status file changed. No new tests or runtime code
were required for the audit. The preceding baseline passed 162 tests, lint,
type-check and the production build. Those suites were not rerun for this
documentation-only phase. Phase B is next after audit approval under v3 §0.1.

## Gameplay upgrade, milestone 8 — Combined local verification (2026-11-26)

At 568×320, the 268 px landscape control column wrapped the direction pad
onto a second row. Its lower edge reached 326 px. The column now reserves
296 px. The canvas also respects its slot width during a viewport resize.
On a 320×568 phone, the verified-result actions wrapped onto two rows
and the page measured 618 px tall. Narrow screens now use the compact
status-screen insets and result-button padding. The existing 44 px minimum
touch target and 48 px directional buttons are preserved.

**Local checks (Node 24.18.0).**

| Check | Result |
| --- | --- |
| `npm run lint`, `npm run test:types`, `npm run build` | Passed. Production output includes the client entry points, sonar worker and Devvit server bundle. |
| `npm run test:unit` | 162 tests across 27 files passed. |
| Sonar and replay accuracy fixture | Matched all 54,834 expected wall arrivals from 6,000 origins on 60 generated daily mazes. All 120 full/partial replays matched the expected outcomes. |
| `tests/browser/ranked-controls.mjs` | Passed at eight viewport sizes, including 320×568, 360×640, 390×844 and 568×320. Touch cancellation, sliding off a button, stable control positions and ranked cancellation/retry passed. |
| `tests/browser/map-reveal.mjs` | Passed normal, system reduced-motion and player reduced-motion scenarios. Clipboard copy, manual selection and result comparison passed at 320 px. |
| `tests/browser/identity-review.mjs` | Passed with 20 states and 166 screenshots, including deadlines, reload, practice retry, character choices, checkpoints, verification, corridor walls, mirrors and Chamber entry. Its local screenshot gallery is in `.cache/phase7/identity/index.html`. |

**Changed files.** `src/client/styles/global.css`, the browser scenarios
`identity-review.mjs`, `result-sharing.mjs`, `run-countdown.mjs`, and this
report. The timeout walkthrough uses one isolated store and identity for both
run and community endpoints, and checks that an expired ranked run leaves
the Community Map locked.

**Remaining verification.** Local tests used Chromium and isolated storage.
On the Reddit development installation, check authenticated start, first-action
latency, suspend/resume, touch cancellation and rotation on a physical phone.
Mobile frame rate, webview throttling and production Redis behavior remain
unmeasured for this build. Journeys is disabled.


## Gameplay upgrade, milestone 7 — Mobile gameplay layout (2026-11-26)

The active game puts the objective, timer and echo count above the square
board. A two-line status area keeps the echo button and direction pad steady
as messages change. Community Echo sits beneath Send echo. Settings opens a
keyboard-accessible dialog with mute, reduced motion and instructions. The
Chamber retains its own return action in the same position.

Portrait uses the height remaining after the header, HUD and controls take
their space. In landscape and on wide screens the controls sit beside the maze.
The existing resize observer fits the canvas to both dimensions of its slot.
Safe-area padding and dynamic viewport sizing follow the embedded viewport.
Exceptionally short windows and enlarged text can scroll naturally.

**Files.** Client `expanded/GameScreen.tsx`, `styles/global.css`, shared
`copy.ts`, browser scenarios `ranked-controls.mjs`, `identity-review.mjs`,
`map-reveal.mjs`, README and this report.

**Verification pending.** The browser checks cover board geometry, control
visibility, status stability and settings navigation, including 320×568,
360×640, 390×844 and short landscape viewports. Execution is deferred to
milestone 8 with lint, type-check, unit tests and the production build. On a
phone, open Settings, toggle sound, return to the board, then hold a direction
while sending an echo and rotate the device. Reddit webview verification is
pending. The timer and layout changes are in the same uncommitted worktree.


## Gameplay upgrade, milestone 6 — Five-minute daily attempts (2026-11-26)

Newly published daily puzzles use rules v3. The first move (including a blocked
move) or sonar is checkpointed immediately. One Redis transaction stores
that action and its server timestamp and sets the expiry to five minutes later.
A repeated first batch returns the original receipt. Further input waits for
confirmation. Ranked reservation still happens at start, with the previous
two-hour expiry while waiting for input. Old daily records, in-flight v1/v2
runs and their leaderboard results keep their published rules. The Chamber
remains an untimed extra.

The HUD uses server time and elapsed timestamps across reload and backgrounding.
The display warns below one minute and fifteen seconds. Timed verification uses
the first checkpoint as its origin. The server must receive the winning log
before the deadline. At the boundary expiry wins. The timeout endpoint can
replay an unsaved tail for personal statistics only. A lost device cache leaves
the last saved statistics available. A timed-out ranked attempt offers practice.
The lobby introduces the fictional-partner objective, and results have a short
victory or timeout line stable across reloads.

**Files.** Shared maze rules, compact-maze validation, config, run types and
copy; server run service, store and routes; client RunClock, RunSession,
RunCountdown, GameController, GameScreen, DailyGame, InlineApp and global CSS;
local Vite adapter; README; run fixture, daily publication/generation and new
clock tests, countdown browser scenario and identity walkthrough; this report.

**Verification pending.** Added coverage for an unsent first action, lost
acknowledgement, reload, clock expiry, clock warnings, server receipt at the
boundary, a verified finish followed by a late timeout, and a practice retry.
Lint, type-check, tests, build and browser execution are deferred to the combined
pass. Still to verify in the Reddit webview: first-checkpoint latency, device
sleep and readability of the timed HUD on small screens. Next is the responsive
gameplay layout.


## Gameplay upgrade, milestone 5 — Player and partner (2026-11-26)

The board and legend now show a cyan walking figure and an amber partner
with a raised hand at the exit. Steps animate from the existing movement
snapshot. Idle breathing uses a low-frequency redraw that sleeps while the
webview is hidden. Reduced motion shows static poses. The optional Characters
dialog saves each appearance on the device and defaults both roles to neutral.

The two figures share the exit cell on arrival. The fresh verified result
and local Chamber victory show a short reunion. A restored result uses
the resting pose. Verification still starts on the logical winning step.
The board's accessible description includes the destination coordinates.

**Files.** Client `game/characters.ts`, `game/GameCanvas.ts`,
`game/usePreferences.ts`, `components/Characters.tsx`, `expanded/DailyGame.tsx`,
`expanded/GameScreen.tsx`, `styles/global.css`; shared `copy.ts`; README,
identity guide, browser `characters.mjs` and `identity-review.mjs`, and this report.

**Verification pending.** Browser cases cover motion and static frames, separate
appearance choices surviving reload, and fresh versus restored reunions.
Lint, type-check, tests, build and browser execution are deferred to the combined
pass. Judge silhouette readability and gait at actual Reddit mobile sizes there.
Next is milestone 6, the five-minute clock, narrative and timeout/retry flow.

## Gameplay upgrade, milestone 4 — Corner mirror panels (2026-11-25)

Daily generation already selected cells with exactly two open sides forming
a turn. Generation, validation and sonar now share the four corner mounts.
Each mount locates the panel between the bend's two closed walls. The tracer
emits the exact turn point in sixteenths of a cell and carries its offset
down the outgoing leg. The client uses those coordinates for the silver
panel, reflected arrow and a 240 ms highlight. A pulse launched on a mirror
can discover it without lighting the reflection cue. Passing a second mirror
on the same ray also preserves discovery without another turn.

Candidate order, random draws, orientation bits, integer wall arrival times
and movement topology are preserved. Existing daily puzzles and the Chamber
derive their mounts directly from the stored maze. Freestanding mirrors in
hand-authored test layouts retain their centre point.

**Files.** Shared `maze/mirrorMount.ts`, `challenge/generateMaze.ts`,
`sonar/traceSonar.ts`, `runs/replay.ts`, `config/gameConfig.ts` and `copy.ts`;
client `game/GameController.ts`, `game/GameCanvas.ts` and
`expanded/GameScreen.tsx`; `docs/IDENTITY.md`; unit tests for sonar, imprint and
daily generation; browser `mirror-panel.mjs` and `identity-review.mjs`; this report.

**Verification pending.** Added cases for the four mounts, outgoing direction
and offset, later mirrors and the panel's arrival and illumination in reduced
motion. The test, lint, type-check, production build and browser runs remain
queued for combined verification. Next is player and partner character rendering.

## Gameplay upgrade, milestone 3 — Corridor walls (2026-11-25)

Revealed walls now have two illuminated rims around a dark centre on their
collision edge. Rounded ends join at corners and branches. The renderer
paints the centre across all visible segments in a single path. Fresh echoes
use wider cyan rims that fade to the board colour or the narrower teal imprint.
Each wall uses its existing arrival time, fade strength and permanent history.
The change is local to the game board. The Community Map retains its count
and ownership encoding.

**Files.** Client `game/GameCanvas.ts` and `game/corridorWalls.ts`,
`docs/IDENTITY.md`, `tests/browser/corridor-walls.mjs`,
`tests/browser/identity-review.mjs` and this report.

**Verification pending.** The local Chromium review now includes pixel checks
for both rims, a T-junction, hidden geometry, expiry and a surviving imprint.
The browser, unit, type-check, lint and build runs are queued for the combined
verification pass. For a manual check, send echoes near a corridor bend and
watch the temporary and permanent rims after the reveal fades. Next is the
corner mirror panel and its reflection cue.

## Gameplay upgrade, milestone 2 — Held movement and walking (2026-11-25)

Keyboard and directional buttons share one held-input state. The most
recent direction takes priority. Releasing it returns control to another
direction still held. Blocked attempts still consume the normal cooldown
and count toward ranked replay. Each frame can start at most one step.
Releasing all controls ends repetition and lets the current step finish.
Pointer cancellation, sliding off a button, focus loss and backgrounding
clear the affected input.

Canvas interpolates between the two accepted cells at the existing movement
cadence. Reduced motion draws the destination directly. Collision checks,
echo origins and victory use the integer grid. The change applies to both
rules versions and uses the existing replay format.

**Files.** Client `MovementPad.tsx`, `GameScreen.tsx`, `GameController.ts`,
`GameCanvas.ts`, `global.css`; shared `copy.ts`; `tests/unit/controller.test.ts`,
`tests/browser/ranked-controls.mjs`, README and this report.

**Verification pending.** Regression cases cover held steps, turns, blocked
movement, release, touch cancellation, slide-off, interpolation and reduced
motion. Test execution, type-check, lint, production build and mobile browser
checks are deferred to the combined verification pass at the owner's request.
To feel-check locally, hold a key or direction button in a corridor, turn
while echoing, then release or slide off the control. Next is wall rendering.

## Gameplay upgrade, milestone 1 — Three-hit Echo Imprint (2026-11-25)

New daily puzzles count separate pulses that detect each wall. The first two
detections can come from anywhere the signal reaches. A third or later hit
inside that pulse's imprint radius makes the wall permanent at its arrival
time. Duplicate paths in one pulse count once. A distant third hit still
counts toward the next nearby detection. The in-game hint describes the rule.

The server stamps rules version 2 into the immutable daily maze. Live play,
checkpoint recovery and ranked replay all use the version stored with the
run. Published puzzles without a version, including the original Chamber,
keep the two-hit rule. The seed, generator, scoring formula and daily Redis
keys are unchanged. New publication hashes cover the rules version so an old
server cannot verify a new run using two-hit rules. An intentional rollback
to that old server would need to wait for new-rule runs to finish and the
daily puzzle to turn over, or retain support for both rules.

**Files changed.** Shared `types/maze.ts`, `maze/compactMaze.ts`,
`config/gameConfig.ts`, `imprint/echoImprint.ts`, `runs/replay.ts` and
`copy.ts`; server `challenge/generateChallenge.ts`; client
`game/GameController.ts` and `expanded/GameScreen.tsx`; unit tests
`imprint.test.ts`, `outputAccuracy.test.ts`, `dailyChallenge.test.ts`,
`challengeRepository.test.ts` and `runService.test.ts`; README and this report.

**Verification.** On Node 24.18.0, `npm run test:unit` passed all 149 tests,
and `npm run test:types`, `npm run lint` and `npm run build` passed.
The independent replay checks cover both rules across 60 daily mazes.
Local Chromium sampled the same starting wall after each echo at 320×568,
360×640 (reduced motion) and 390×844. The wall appeared each time, faded back
to its original pixels after hits one and two, and stayed visible after hit
three. The directional controls fit the viewport in all three checks.

**Manual check.** Run `npm run dev:local`, enter a fresh daily attempt and
send three echoes from the start. Wait three seconds after each echo and
watch a wall beside the player. Real Reddit mobile verification is pending.
The next milestone is held movement and interpolation. The imprint approval
gate applies before continuing.

## Ranked start on Devvit (2026-11-24)

The owner reported an empty HTTP 503 from the installed v0.0.2 playtest.
The authenticated Devvit settings form declared `MAZE_SEED_SECRET`. The app
settings response contained no entry for that key. On an uncached UTC day,
the mounted start route reproduced a 503 when the seed was absent. The
failure occurred during challenge resolution, before the run transaction.
Start and active share the Devvit user ID and Redis key. Active can return
200 without resolving the daily challenge. The previous Hono handler returned
JSON locally. Available runtime logs did not identify which layer produced
the empty hosted response.

**Changes.** `src/server/runs/runService.ts` identifies the challenge and
persistence stages. `src/server/runs/runRoutes.ts` correlates unexpected
start failures with a server-generated request ID in the JSON, response header
and log. The log contains only the operation, stage, code and ID.
`tests/integration/runStartApi.test.ts` exercises the mounted app against
isolated SDK storage. It covers ranked and practice starts, invalid input,
authentication, recovery, duplicate starts, missing settings, generation and
Redis errors, including a lost acknowledgement after commit. A retry in that
case returns the run already stored by the first request.

**Checks.** On Node 20.20.2 and the repository's pinned 24.18.0, all 144 tests
in 26 files, type checks, lint and the production build passed. The new suite
contains 13 tests. The focused run, challenge repository and API suites passed
all 29 tests on Node 24.18.0.

**Hosted verification pending.** The owner can provision the stable global
seed and check the installed webview using the practice request documented in
the [README](README.md#reddit-playtesting). A player with an unused ranked
attempt should receive the practice guard's HTTP 409 and retain eligibility.
The live checks in this investigation read settings metadata and logs. No
ranked attempt, settings write, Redis reset, upload or publication was made.
Journeys remains disabled.

## Phase 7 milestone — Forgotten Chamber review and moderator copy (2026-11-24)

New moderator-created posts use “Pitch Dark: Echoes — Daily sonar maze”.
The menu describes the daily game. The existing post-creation integration
test checks the exact new title, default entry and navigation response.

The local gallery now exercises the unlocked inline entry, expanded lobby,
Chamber board and Chamber exit. In an isolated test store, the Chamber
endpoint returned 403 after 19 verified ranked finishes. The scoring service
accepted the twentieth run and the endpoint served the version-one Chamber.
A separate test player entered before starting ranked play, reached the exit,
returned to the daily lobby, and reloaded. The walkthrough checks that play
in the Chamber issues no run writes, leaves Community Echo progress intact,
and preserves the player's ranked attempt. The captures are labelled as QA.

At 320×568 the unlocked lobby originally measured 593 px tall. The board and
exit measured 599 and 609 px because the return button wrapped to a second
row. Tighter spacing in short lobbies and the shorter “Back to daily” label
keep all three views within the phone viewport.

**Verification.** All 131 tests in 25 files, type checks, lint, and the production
build passed on Node 24.18.0. The Chromium gallery passed all 152 captures
across 19 states at four viewport sizes with both emulated host themes.

**Files.** `devvit.json`, `src/shared/copy.ts`, `src/client/styles/global.css`,
`tests/integration/api.test.ts`, `tests/helpers/chamberReview.ts`,
`tests/browser/{identity-review,unlocked-chamber}.mjs` and this report.

**Manual review.** Open the four Chamber states at the bottom of the
[local gallery](.cache/phase7/identity/index.html). Check that the ranked
button remains distinct from the Chamber entrance and that “Back to daily”
is reachable during play and after the exit.

**Still open.** Phase 7 awaits owner visual sign-off and real Reddit mobile
checks, including load time, input latency, frame timing and audio. Live
moderator post creation, hosted persistence and reaching the unlock with
real players in the demo subreddit remain pending. Journeys stays disabled.

Suggested commit: `fix: fit the Forgotten Chamber on phones and update moderator copy`.

## Phase 7 milestone — Repeatable gameplay accuracy checks (2026-11-24)

Two tests now reproduce the local output measurements in the normal Vitest
suite. They generate 60 consecutive version-one daily mazes from 1 January
2027 with a fixed test-only fixture key. The reference tracer reads serialized
wall and mirror bits directly and uses vector reflections. The route checks
reuse the browser walkthrough's pathfinder.

| Check | Local measurement |
|---|---|
| Sonar from all 6,000 origins | All 54,834 expected wall detections matched. Zero extra or missing detections and zero arrival-step errors. |
| Ranked-style action replay | All 60 complete and 60 partial routes matched on final cell, steps, collisions, pulses, score, completion, walked cells and permanent imprints. |
| RLE action history | 120 exact round trips. Serialized action arrays fell from 358,391 to 254,005 bytes, a 29.1% reduction for these routes. |

**Verification.** All 131 tests in 25 files, type checks, lint and the
production build passed on Node 24.18.0. A temporary copy with a one-step
arrival delay and a one-point scoring error failed both new tests on the first
fixture date. To reproduce just the accuracy report, run
`npm run test:unit -- tests/unit/outputAccuracy.test.ts --reporter=verbose --silent=false`.

**Files.** `tests/unit/outputAccuracy.test.ts`, `tests/browser/daily-route.d.mts`
and this report.

**Still open.** The arrival unit is a simulation step. Real tap-to-visible-echo
latency, device frame times, hosted checkpoint reliability and first-time player
completion rates still require playtests. Phase 7 also awaits unlocked Chamber
visual coverage and owner review. Journeys stays disabled.

Suggested commit: `test: verify sonar and replay accuracy across 60 daily mazes`.

## Phase 7 milestone — Ranked run recovery on phones (2026-11-24)

Checkpoint errors now appear beside the game controls. On short portrait
screens the board gives the recovery message room. Retry saving returns keyboard
focus to the board. A checkpoint conflict offers reload, and finishing a run
clears its previous error.

The browser walkthrough plays 50 actions, lets the local server accept the
checkpoint, then drops the reply. Retrying sends the same batch ID, sequence
and actions. The saved run still has one checkpoint. After clearing that run's
local cache and reloading, the player resumes at the same cell with both echoes
on the original ranked run. The walkthrough then interrupts the first submission
before it reaches the server and retries verification with the same payload.

**Checks.** All 129 tests in 24 files, type checks, lint, and the production build
passed on Node 24.18.0. The Chromium gallery passed all 120 captures across
15 states, four viewport sizes and both host colour preferences. At 320×568,
the save retry and verification retry screens previously measured 668 and
576 px tall respectively. Both now fit within 568 px.

**Files.** `src/client/expanded/{DailyGame,GameScreen}.tsx`,
`src/client/styles/global.css`, `tests/browser/{checkpoint-recovery,identity-review}.mjs`,
and this report.

**Manual review.** Open the [local gallery](.cache/phase7/identity/index.html)
and review the save retry, resumed game and verification retry at 320 px. On a
phone, check that both the retry control and board remain visible, then continue
the run after saving.

**Still open.** This check uses the in-memory local server. Hosted Redis,
Reddit mobile reloads, device safe areas, unlocked Chamber visual coverage and
owner visual approval remain pending. Journeys stays disabled.

Suggested commit: `fix: keep ranked run recovery controls visible on phones`.

## Phase 7 milestone — Phone viewport fit (2026-11-24)

The verified result keeps the score, copy and practice actions, and unlocked
Community Map on one screen. The map legend and streak sit beside the map.
Compare runs, Community Echo, and manual copying open in native dialogs.
During play, Community Echo is available alongside the sound and motion
controls. The inline entry still shows Chamber progress directly.

**Local verification.** All 129 tests in 24 files passed under Node 24.18.0.
Type checks, lint and the production build passed. The Chromium gallery now
asserts page width and height, open dialog fit, and 44 px minimum control
sizes across 12 states at 320×568, 375×667, 430×932 and 1280×800 in both
emulated themes. All 96 captures passed. At 320×568, the full-page verified
result went from 1,129 to 568 px and the playing screen from 833 to 568 px.
The gallery includes Community Echo open during a ranked game. A separate
browser run verified clipboard success, denied and missing clipboard fallback,
keyboard focus restoration, and the one-time map reveal with default, system
reduced-motion and player-overridden settings.

**Changed files.** `src/client/community/Community.tsx`,
`src/client/components/CommunityDialog.tsx`,
`src/client/expanded/{DailyGame,GameScreen,CopyResult}.tsx`,
`src/client/styles/global.css`, `src/shared/copy.ts`,
`tests/browser/{identity-review,result-sharing}.mjs` and this report.

**Manual review.** Open the [screenshot gallery](.cache/phase7/identity/index.html).
In the local preview, start a ranked run, open Community Echo and press Escape
to return to the board. After finishing, open Compare runs, close it, copy
the result and start practice.

**Still open.** Phase 7 needs owner visual review, coverage of the unlocked
Chamber and uncommon recovery states, and a real Reddit mobile playtest.
Very long comparison lists can scroll inside their dialog. The gallery covers
a single local finisher. Device text scaling, webview safe areas and hardware
performance remain unverified. Journeys stays disabled.

Suggested commit: `fix: fit gameplay and verified results to phone viewports`.

## Phase 7 milestone — Local accessibility checks and owner review (2026-11-23)

Selected preferences and map days have a visible underline. Community Echo
and histogram values use token-styled bars with progressbar/meter semantics.
The minimum contrast for a low-count community wall over the busiest walked
cell rose from about 2.07:1 to 3.27:1. The README now describes the playable
daily game, server replay and its integrity limits.

**Verification.** All 129 tests in 24 files passed, including new checks for
4.5:1 text contrast, 3:1 graphic/border contrast, and the composited community
wall on a shaded cell. The checks cover steady-state colours; the deliberate
temporary sonar fade still ends at zero opacity. The Vite production build
checks decoded literals and template segments in the central UI copy module
for placeholder words, emoji and repeated exclamation marks. An isolated copy
of the project with “Welcome” introduced in that module failed the actual
production build with the offending line. Type checks, lint, production build
and diff checks passed on the unmodified copy strings.

**Owner review.** Open the [local gallery](.cache/phase7/identity/index.html).
Its 88 screenshots cover loading, server error, offline, empty inline entry
and locked Chamber progress, ranked lobby, end confirmation, play with
imprints, verified result, expanded comparisons, practice and unfinished run.
Each was captured at widths 320, 375, 430 and 1280 with both light and dark
Chromium host preferences. The app uses its dark instrument palette in both.
All visible buttons and disclosure controls measured at least 44×44 CSS px,
and no captured page overflowed horizontally. The browser exercised reconnect
and retry, keyboard entry, mute, dialog cancellation and a verified completion.
Screenshots are local ignored artifacts. To regenerate them with Node 24 and
the existing external Playwright tooling, run
`node tests/browser/identity-review.mjs`; `PLAYWRIGHT_MODULE` and
`CHROMIUM_PATH` can select the tooling and browser.

**Limits and next work.** Long results and below-board community content scroll
vertically on phones. Full v3 viewport-fit acceptance remains open. Host colour
emulation does not verify Reddit's embed height, chrome or real touch behavior.
Owner visual sign-off, live mobile testing, and captures of the unlocked Chamber
and less common recovery states remain pending. The moderator post title still
uses the scaffold's prototype wording covered by an existing integration test.
Phase 7 remains open; Journeys is disabled.

Files: `src/client/community/{Community.tsx,mapLayer.ts}`,
`src/client/styles/global.css`, `tools/local/auditCopy.ts`, `vite.config.ts`,
`tools/tsconfig.{tests,vite}.json`, `tests/unit/identity.test.ts`,
`tests/browser/{identity-review,daily-route,map-reveal}.mjs`, `README.md`,
`docs/IDENTITY.md` and this report.

Suggested commit: `test: enforce UI identity checks and improve map contrast`.

## Phase 7 milestone — Daily entry and copyable results (2026-11-23)

The inline card introduces sonar and the exit. The card and ranked lobby label
the daily challenge with the current UTC date from the existing spoiler-safe
preview response, independently of the community fallback date. Progress names
the Forgotten Chamber and counts verified finishes.

A verified finish shows “You’re out.”, its pinned challenge title/date, the
server score and Copy result. The share text contains only the daily date,
ranked/practice mode, echo count, collisions, echo cost and elapsed time.
Players can select and copy the same text manually when clipboard access fails.
Practice is above the Community Map. Compare runs expands the histogram and
leaderboard, and a lone finisher sees a first-finish message.

Sharing uses the v3 copyable-text option. Devvit's user-comment permission
and explicit consent rules apply to posting as a player. The implemented
button writes text to the player's clipboard. [Devvit user action requirements](https://developers.reddit.com/docs/devvit_rules)

Files changed: `src/client/inline/InlineApp.tsx`,
`src/client/expanded/{DailyGame,CopyResult}.tsx`,
`src/client/community/Community.tsx`, `src/client/styles/global.css`,
`src/shared/copy.ts`, `tests/unit/resultCopy.test.ts`,
`tests/browser/{map-reveal,result-sharing}.mjs`, and this report.

Validation: 126 Vitest tests in 23 files passed, including ranked and practice
share-format tests. Type checks, lint and production build passed. Chromium
followed the inline entry into a real local ranked finish and checked the
clipboard contents, permission-denied and missing-clipboard fallbacks, manual
selection, first-finisher copy, disclosure controls and map reveal. On the
320×568 result screen, Start practice ended at y=255 CSS px.

Manual playtest: enter from the card, finish a ranked run, copy and paste the
result, open Compare runs, then start practice. Check manual selection and
paste inside Reddit's iOS and Android webviews on the next authorized playtest.
Phase 7 accessibility, theme and identity review remain pending. Journeys is
disabled. Suggested commit: `feat: clarify daily entry and share verified results`.

## Phase 7 milestone — Community Map unlock reveal (2026-11-23)

A verified ranked finish reveals the drawn Community Map with one 240 ms CSS
opacity fade using the existing easing token. The run session marks the unlock,
and the canvas consumes it after its first successful composite. Day changes,
resizes and restored result screens display the map directly. Practice and
unfinished runs do not trigger the reveal.

The expanded app owns the player's motion preference throughout gameplay and
results. System reduced motion or the in-game Reduce motion setting displays the
map immediately, including when storage is unavailable during play.

Changed files: `src/client/expanded/{DailyGame,GameScreen}.tsx`,
`src/client/community/Community.tsx`, `src/client/styles/global.css`,
`tests/browser/map-reveal.mjs`, and this report.

Validation: 124 Vitest tests passed. Type checks, lint, production build and
diff checks passed. The new Chromium regression completed a fresh local ranked
run in each of three scenarios: normal motion (one 240 ms animation), OS reduced
motion (zero animations), and player-selected reduced motion with storage writes
blocked (zero animations). Every scenario switched days and reloaded the result,
checked for additional animation starts and confirmed final canvas opacity.

For a manual playtest, complete today's ranked maze, watch the map appear, then
switch days and reopen the result. On a fresh attempt with Reduce motion enabled,
check that the map appears immediately. The automated equivalent runs via
`node tests/browser/map-reveal.mjs` with external Playwright and Chromium as in
the preceding milestone. It starts its own local preview servers.

Live Reddit webview motion review, result sharing and the remaining Phase 7 UX
work are pending. Journeys remains disabled.
Suggested commit: `feat: reveal the community map after a verified ranked finish`.

## Phase 7 milestone — Phone board and ranked end control (2026-11-22)

The daily board now measures 268×268 CSS px on a 320×568 viewport (previously
168×168) and 343×343 on a 375×667 viewport (previously 267×267). The movement
pad retains 48 px targets. A single contextual hint covers input, propagation,
the first faded echo and discovered mirrors.

Ending a ranked attempt opens a modal with **Keep playing** focused. Canceling
restores focus and preserves the run. Confirmation submits the existing end
request, with a retry inside the dialog on failure. After reaching the exit,
the player sees verification progress and can retry a failed submission in
place. Practice still ends directly.

Files changed: `src/client/expanded/{GameScreen,DailyGame}.tsx`,
`src/client/components/EndRankedAttempt.tsx`, `src/client/game/RunSession.ts`,
`src/client/styles/global.css`, `src/shared/copy.ts`, this report and
`tests/browser/ranked-controls.mjs`.

All 124 Vitest tests, type checks, lint and production build passed. Local
Chromium checks covered five viewports, safe initial focus, Escape, explicit
cancellation, movement keys inside the dialog, failed and retried abandonment,
practice availability, and a failed then successful verification of the same
run. Screenshots are under the ignored `.cache/phase7/` directory.

Manual check: start a local ranked run, open **End attempt**, press an arrow
key, then cancel. Verify the player stays put. Reopen and confirm to end the run
and unlock practice. For the browser regression, start a fresh local preview,
then run `node tests/browser/ranked-controls.mjs` with Node 24.18+ and external
Playwright tooling; optional environment variables are `PLAYWRIGHT_MODULE`,
`CHROMIUM_PATH` and `PREVIEW_PORT`.

This completes the first Phase 7 polish milestone. Inline and result hierarchy,
sharing and live Reddit webview checks remain pending. Journeys remains disabled.
Suggested commit: `feat: enlarge the mobile maze and confirm ranked abandonment`.

## Phase 6 — Community Map and Forgotten Chamber (2026-11-22)

**Local acceptance checks pass. Ready for milestone review.** Each verified
ranked player contributes once per daily challenge. The inline preview shows
dated counts and cumulative Echo progress. A current-day ranked completion
unlocks the exact map, with wall intensity, personal imprints and a route
heatmap. Results include a cost histogram, percentile, top five with a time
tie-break, personal rank outside the top five, and a streak by UTC challenge
date. Yesterday's streak remains current until the player misses a full day.

The default view selects the most recent day with at least three completions,
or today if none qualifies. Players can select today explicitly. The cumulative
target is 20 verified completions. Crossing it permanently opens a separate
14×14 fixed-seed mirrored maze, playable without spending a ranked attempt.
Daily and Chamber gameplay reuse the existing controller, worker and renderer.

**Storage and recovery.** The installation stores a daily snapshot of unique
wall/cell counts, standings and histogram, plus a compact index of daily counts,
cumulative Echo and the permanent unlock. The user's ranked record holds the
result and its contribution marker. Streaks derive from those ranked records.
The adapter watches the user, affected daily keys and index before reading
their values. It queues a single atomic MSET covering every changed key, then
requires one successful EXEC reply. Installed Devvit Redis 0.15.3 supplies
transaction-bound WATCH and MSET. The adapter uses installation-scoped reads.
[Devvit Redis transactions](https://developers.reddit.com/docs/capabilities/server/redis)

- An interruption during reads, contribution calculation, queuing, or before
  EXEC leaves the prior state intact. A watch conflict returns a retryable
  service error. A repeated submission re-reads the committed state.
- A lost response after EXEC leaves the verified result, marker and all
  aggregates present. Retry returns the saved result and skips the contribution.
  Practice, abandonment and rejected submissions add zero.
- Verified records from Phase 5 are included on their owner's next successful
  run-store operation, including the normal expanded-view load. Until those
  players revisit, community totals can omit their historical results.
- Daily snapshots and the index have no expiry. Snapshot size grows with daily
  participation, and concurrent finishers contend on the index. Validate hosted
  transaction latency and Redis quotas before a high-traffic deployment.

**Validation.** On Node 24.18.0, `npm run test:unit` passed **124 tests in
22 files**. All 108 previous tests remain. Type checks (`npm run test:types`),
lint and the production build passed. Sixteen new tests cover failure injection,
concurrent writers and retries, unique geometry counts, practice and day gates,
legacy results, fallback, rankings, streaks, Chamber unlock and Canvas fallback.

A local Chromium playthrough at 375×667 verified two sonar pulses and a daily
completion, opened the exact map, selected today and reloaded with OffscreenCanvas
disabled. The map drew pixels on both paths, with 7 imprinted walls, 77 walked
cells, zero page errors and no horizontal overflow. A desktop microbenchmark
using this map and a pixel read per iteration took 29.1 ms for 150 direct draws
and 13.1 ms for 150 cached composites, excluding initial layer creation. The UI
caches the map for resize, then repaints when data changes. These measurements
cover repeated drawing only. Reddit mobile performance and compatibility are
pending, as are hosted Redis conflict semantics and server clock verification.

**Changed files**

- Server storage and routes in `src/server/community/{community,routes}.ts`,
  `src/server/runs/runStore.ts` and `src/server/app.ts`.
- Shared response types, configuration, Chamber generation and copy in
  `src/shared/community/types.ts`, `src/shared/config/gameConfig.ts`,
  `src/shared/challenge/generateMaze.ts` and `src/shared/copy.ts`.
- UI and map layers in `src/client/community/{Community.tsx,mapLayer.ts}`,
  `src/client/inline/InlineApp.tsx`, `src/client/expanded/{DailyGame,GameScreen}.tsx`
  and `src/client/styles/global.css`.
- Local adapter in `vite.local.config.ts`, transaction double in
  `tests/helpers/runFixture.ts`, and coverage in
  `tests/integration/community.test.ts` and `tests/unit/communityCanvas.test.ts`.

**Pending live playtest.** On the next authorized playtest build, use three
accounts on the same daily maze. Check the preview before playing, finish ranked
with different imprints, compare wall brightness and routes, reload, then finish
practice and confirm unchanged totals. Retry a submission during a concurrent
finish. Verify the day toggle after rollover, then reach the configured Chamber
threshold with real completions and confirm that both mazes remain playable.
Repeat map viewing and resizing in iOS and Android Reddit webviews.

Phase 7 UX and mobile polish is next. Journeys remains disabled and deployment
is pending. Suggested commit message: `feat: aggregate verified runs and unlock the community map`.

## Phase 5 — Ranked runs, replay and recovery (2026-11-22)

**Local milestone complete; stopped at the Phase 5 approval gate.** Phase 6 has
not started. Live Redis transaction behavior, production clock behavior and
Reddit webview verification remain pending. No commit, push, upload or publish
was performed. Journeys remains disabled. Architecture and agent planning
documents remain ignored and untracked. Earlier entries below are historical.

### Implemented

- Authenticated run issuance uses Devvit request-context identity, server UUIDs,
  server start/expiry timestamps and a pinned, hash-validated daily layout.
  One ranked attempt per challenge; practice becomes available only after the
  ranked attempt ends. Expired and abandoned runs consume the ranked attempt.
- Pure shared RLE actions merge consecutive moves of the same direction, split
  at the step limit and never merge across sonar. Replay expands every attempt,
  including wall collisions, and uses the existing movement, sonar, mirror and
  Echo Imprint implementations. It computes the route, imprints, collisions,
  pulses, completion and effective echo cost without client-supplied results.
- Replay calculates an integer minimum feasible timeline using actual movement
  cooldowns, sonar cooldowns and slowed movement during propagation, including
  the option to wait for propagation to finish. Ranked completion requires an
  exit and at least one pulse. Completion time comes from the server clock.
- Added `POST /api/runs/start`, `/sync`, `/submit`, `/abandon`, and
  `GET /api/runs/active`. Responses are not cached. Start uses a retry identifier;
  sync uses strictly increasing sequences and batch identifiers. Exact duplicate
  batches return saved state; conflicting identifiers or sequences are rejected.
  Submission cannot rewrite a checkpoint or overwrite a verified ranked result.
- The client sends incremental checkpoints targeting 50 actions, preserves a
  local action tail when storage is available, and resumes the original run ID
  after reload. Position, permanent imprints and learned mirrors are reconstructed
  by replay. Restored input cooldowns preserve the server timing lower bound.
  No client position, score or timing value is accepted as authoritative.
- Ranked/practice lobby, explicit end-attempt control, checkpoint retry, reload
  recovery and server-confirmed results reuse the existing game scene and sonar.
  Lost-response retries retain their identifiers. Visibility changes request a
  checkpoint; temporary historical rings/fades are not resurrected on reload.

### Limits and failure/recovery behavior

All limits live in `gameConfig.run`: two-hour expiry, 128 KiB actual request-body
limit, 2,000 compressed entries, 20,000 expanded actions, 500 steps per entry,
250 pulses, 300,000 estimated replay work units and 1,000 checkpoint batches.
Preflight validation rejects malformed fields, directions, unsafe integers and
over-budget logs before replay. Ownership and expiry are checked before replay.
This bounds replay work; it is not a measured wall-clock execution deadline.

Installed Devvit SDK **0.15.3** supports WATCH/MULTI/SET/EXEC. Implementation was
checked against installed declarations/source and the official
[Redis documentation](https://developers.reddit.com/docs/capabilities/server/redis).
Its transaction `get` queues a command rather than returning a value, so the
adapter reads through `redis.get` after WATCH and checks EXEC's SET acknowledgement.

- One installation-local key, `runs:user:1:<userId>`, atomically stores current
  run metadata, action history, checkpoint receipts, ranked attempt markers and
  verified results. WATCH guards the read/modify/write; a single transactional
  SET publishes the complete state. No PENDING lock or partial increment chain.
- Failure before commit leaves the prior record intact. A transaction conflict
  returns a retryable error. Cleanup attempts DISCARD/UNWATCH as appropriate.
- Lost acknowledgement after commit is recovered by retrying the same start
  identifier, checkpoint receipt or submission digest. Duplicate submissions
  preserve the first result and completion timestamp. Concurrent conflicts can
  be retried; they cannot overwrite the first ranked result.
- Invalid owned submission logs end the attempt as rejected; infrastructure or
  corrupt stored-layout errors fail without consuming an otherwise active run.
  Expiry is checked on access, not by a background worker. A rejected operation
  may leave expiry unpersisted until the next successful access, but cannot
  accept a run past its expiry.
- Only the current run retains its complete history; ranked summaries remain
  in the user record. Retention and Redis quota review remain future work.
- Community aggregates are **not implemented in this phase**. No leaderboard,
  histogram, wall/walked-cell count, Community Echo or streak increment occurs.
  Phase 6 must provide atomic or recoverable aggregation and interruption tests;
  this phase's duplicate-result tests do not establish aggregate correctness.

### Validation

Fresh checks on 2026-11-22 with Node 24.18.0:

- `npm run test:unit`: **108 tests passed in 20 files** (23 new tests). All
  pre-existing tests, including the original 50 sonar-era tests, are unchanged.
- `npm run test:types`: passed.
- `npm run lint`: passed.
- `npm run build`: passed, including production client/server and sonar worker.
- `git diff --check`: passed; planning document ignore checks passed.

New tests cover RLE round trips/limits/collision replay, timing and controller
schedule compatibility, recovery cooldowns, authoritative scoring, ownership,
expiry and midnight completion, attempt/practice rules, checkpoint ordering,
lost acknowledgements, conflicting local caches, concurrent starts/submissions,
payload limits and interrupted transaction stages. Redis tests use a WATCH/CAS
double; they do not replace a live installation check.

Saved local browser verification from **2026-11-18** (not rerun this session)
covered a 50-action server checkpoint plus local tail, same-ID reload recovery,
a verified 65-step route with 53 collisions and one pulse (cost 12), duplicate
submission, rejected second ranked start, practice and abandonment. Four
viewports (320x568, 375x667, 430x932, 667x375) had no horizontal overflow and no
page errors. Evidence: ignored `.cache/phase5/browser-results.json`,
`resumed.png`, `verified.png` and `traffic.json`.

### Known limitations and unverified behavior

- During local browser checks, wall-clock elapsed time was observed to lag the
  monotonic input timeline (20.600 seconds versus 22.233 seconds), causing a
  legitimate run to fail minimum-time validation. The **local Vite adapter only**
  now uses an epoch-based monotonic clock. The successful saved run took 22.212
  seconds. Production still uses server `Date.now`; clock adjustment or skew
  across workers could falsely reject a legitimate run. Live clock behavior must
  be checked before launch. Validation was not relaxed to hide this issue.
- SDK transaction methods and return types are verified locally; actual hosted
  WATCH conflict, lost-response and retry behavior remains unverified. Production
  secret provisioning, live authentication, Redis persistence and mobile Reddit
  reloads remain pending. No mobile performance claim is made.
- If local storage is blocked and a checkpoint has not reached the server,
  unsynchronized progress can be lost on reload (normally fewer than 50 actions,
  potentially more during an outage). Server checkpoints remain recoverable.
- Reload restores permanent gameplay state, not transient visuals. Conservative
  reconstructed cooldowns may briefly delay input even after a long absence.
- Local preview persistence is in memory and resets with Vite. It is explicitly
  tooling, not a production storage fallback. Journeys access is still pending.

### Files changed and manual playtest

- Shared: `src/shared/runs/{actions,replay,types}.ts`,
  `src/shared/config/gameConfig.ts`, `src/shared/copy.ts`.
- Server: `src/server/runs/{runRoutes,runService,runStore}.ts`, `src/server/app.ts`.
- Client: `src/client/game/RunSession.ts`, `src/client/game/GameController.ts`,
  `src/client/expanded/{DailyGame,GameScreen}.tsx`.
- Tooling/report: `vite.local.config.ts`, `IMPLEMENTATION_STATUS.md`.
- Tests: `tests/helpers/runFixture.ts`, `tests/integration/runsApi.test.ts`,
  `tests/unit/{replay,runService,runSession}.test.ts`.

Separate existing changes to `package.json` and `package-lock.json` adding Codex
were preserved; they are not part of this Phase 5 implementation.

For a local manual check, run `npm run dev:local`, open the expanded game, start
ranked, make at least 50 attempts (wall collisions count), then reload. Confirm
the same run ID and recovered position. Use sonar and finish; confirm the server
result and unavailable second ranked attempt. Start practice and end it. Check
retry/reload behavior with a temporary network interruption. The corresponding
authenticated Reddit checks must wait for an explicitly authorized deployment.

**Next:** owner review at Phase 5, then Phase 6 community aggregation/rendering.
Suggested commit message: `feat: add authoritative ranked runs and checkpoint recovery`.

## Phase 4 — Deterministic daily challenge (2026-11-18)

**Local implementation complete; stopped at a committable milestone as requested.**
Phase 4 is not an architecture approval gate; the next gate is Phase 5. Production
secret provisioning and live cross-installation verification remain pending under
the owner's local-only/deployment-pending instructions. Phase 5 has not started.

### Implemented

- Server-only HMAC-SHA256 derives an integer seed from the global secret, UTC
  date, generator version and retry counter. Shared logic uses a deterministic
  integer xorshift PRNG, iterative depth-first carving, fixed start, and BFS to
  choose the farthest exit. No browser, Devvit, Redis or crypto imports in the
  shared generator; no `Math.random()`.
- Generator v1 creates a 10x10 packed maze with a 40–80-step exit route, 5–25%
  dead ends, and six mirrors placed only on eligible corridor corners, excluding
  start/exit. Mirror orientations turn entering sonar into the other open edge.
  Validation checks reciprocal walls, boundaries, full connectivity, difficulty
  limits and mirror eligibility. Invalid candidates retry with a deterministic
  counter, up to 32 attempts. All tuning is in `gameConfig.dailyV1`.
- V1 parameters/algorithm are frozen and protected by an inline seed/layout-hash
  regression fixture. A future algorithm requires a new version; unsupported
  versions fail explicitly. IDs use `YYYY-MM-DD:vN`; layout SHA-256 covers version,
  dimensions, start, exit and every wall/mirror byte. No seed or secret is stored
  in challenge records or sent to clients.
- Declared global `MAZE_SEED_SECRET` in `devvit.json` as a secret string without
  a default, and enabled the installed SDK's Redis permission. Production reads
  `settings.get` on the server. Missing/blank secret fails new-day initialization
  with a fixed server diagnostic and safe 503 response, never a predictable
  production fallback. No production secret value was read, generated or set.
- `GET /api/challenge` serves only the server-current UTC day with `no-store`.
  Client date/version parameters cannot request future layouts. The original
  spoiler-safe bootstrap remains unchanged. The expanded game loads the packed
  daily layout and explicitly labels it an unranked preview; existing sonar,
  worker fallback, movement, imprint, audio and controls are reused.
- Existing open boards remain on their loaded challenge across midnight. A new
  load requests the new UTC day. No run recovery is claimed; Phase 5 will add it.
- Local Vite tooling uses the same service with an explicitly public local-only
  fixture key and an in-memory test store. Neither is a production fallback.
  Local restarts recreate that store; production persistence uses Redis only.

### Publication, failure and recovery semantics

`challenges:daily:1` is an installation-local Redis hash. Each UTC-date field holds
**one complete JSON record containing metadata plus serialized layout**. First
publication uses `hSetNX`; concurrent requests read back the stored winner.

- Before the atomic write: a failure leaves no record; retry can regenerate.
- After the write, including a lost acknowledgement or response: retry reads the
  stored record and does not generate or overwrite it.
- Concurrent first writers: only one field value wins; all successful callers
  return that value, even if their candidate secrets/configurations differ.
- Existing record: validate its ID, date, dimensions and layout hash and serve it
  without consulting current settings or generation parameters. Secret changes
  or a deployment cannot replace a published day in that installation.
- Corrupt record: fail closed; do not silently regenerate. There is no expiry or
  automatic deletion of published layouts in this phase.

This is a single atomic publication, not the Phase 6 multi-key community journal
or transaction implementation. Failure tests use an explicit store double; live
Devvit Redis behavior is not claimed verified. Across installations, identical
unpublished days require the same secret and frozen generator. Keep the secret
stable; future version/secret transitions must be coordinated at a UTC boundary
before new-day publication. Independent per-installation stores cannot enforce a
cross-installation rollout lock, and the implementation does not invent one.

### SDK and API verification

Inspected installed Devvit 0.15.3 settings types, Redis `hGet`/`hSetNX` declarations
and implementation, and the config schema. The schema requires no default for a
secret and defaults Redis permission to false, so it is explicitly enabled.
Current official references:
[Settings & Secrets](https://developers.reddit.com/docs/capabilities/server/settings-and-secrets),
[Redis](https://developers.reddit.com/docs/capabilities/server/redis).
No undocumented Redis command, Lua or global Redis is used. Journeys is disabled.

### Validation

- `npm run test:unit`: **85 tests / 16 files passed**; all existing 71 tests,
  including the original 50, remain unchanged. Fourteen new tests cover UTC/leap
  dates, version IDs, PRNG/seed separation, a fixed v1 hash, bounded deterministic
  retries, malformed packed payloads, endpoint failure/secret isolation, daily
  publication races, lost acknowledgements, pre-write failures and corruption.
- The offline sweep generates every date in 2026 (365), twice each: identical
  per-date outputs, 365 distinct layout hashes, connected mazes, farthest exits,
  accepted route/dead-end limits and six valid mirrors in every result. Each
  mirror's entering traces are checked against its outgoing open edge.
- Independent installation store doubles produce identical challenges. UTC
  midnight creates a new record and preserves the previous day's record.
- `npm run test:types`, `npm run lint`, `npm run build`: passed on Node 24.18.0.
  Production client assets/source maps checked for secret-setting names,
  server HMAC code and the local fixture key; none present.
- Chromium local play: completed today's 65-step route, echoed/imprinted on the
  generated maze, reloaded the same layout, recovered from a 503 via Retry, and
  checked 320x568, 375x667, 430x932 and 667x375 without horizontal overflow.
  No page errors; screenshot inspected. Evidence/harness in ignored
  `.cache/phase4/`. These are desktop browser checks, not mobile FPS measurements.
- Vite 8.3.7 starts and builds successfully. Its local-config loader emits a
  non-blocking warning about extensionless imports for a future native-loader
  default; no dependency upgrade or broad import rewrite was made.

### Changed files

- `devvit.json`, `vite.local.config.ts`, `tools/tsconfig.vite.json`.
- `src/shared/challenge/dailyChallenge.ts`, `src/shared/challenge/generateMaze.ts`,
  `src/shared/config/gameConfig.ts`, `src/shared/copy.ts`.
- `src/server/challenge/generateChallenge.ts`,
  `src/server/challenge/challengeRepository.ts`, `src/server/app.ts`.
- `src/client/expanded/DailyGame.tsx`, `src/client/expanded/GameScreen.tsx`,
  `src/client/game.tsx`.
- `tests/unit/dailyChallenge.test.ts`, `tests/unit/challengeRepository.test.ts`,
  `tests/integration/challengeApi.test.ts`, `IMPLEMENTATION_STATUS.md`.

### Manual checks and pending deployment work

Run `npm run dev:local`, open `/game.html`, verify the UTC date and unranked label,
echo twice, move, toggle mute/reduced motion, restart and reload. Compare the
`layoutHash` returned by repeated `/api/challenge` requests. The local fixture is
not the production layout because it intentionally uses a different key.

For a later authorized deployment: configure the app-global secret through the
supported CLI settings flow (`devvit settings set MAZE_SEED_SECRET`), keep its
value private, then verify settings availability and matching layout hashes on
two installations using the same version. Verify real Redis persistence across
reload/deployment, missing-secret handling on a new day, and mobile webviews.
These external actions were **not performed**. Ranked runs, RLE logs, replay
limits, checkpoints and recovery remain Phase 5; no score/community data is
fabricated. Planning documents remain ignored. No commit, push, upload or
publication was performed.

Suggested commit: `feat: add deterministic daily mazes and immutable challenge storage`.

---

## Phase 3 — Echo Imprint and mirror cells (2026-11-17)

**Local milestone complete; stopped at the Phase 3 approval gate.** The owner
approved continuing after the v4 Phase 2 milestone. Phase 4 has not started.
V3 remains authoritative, including Section 6.4.1's resolved limit of one
reflection **per cardinal trace** (not unrestricted reflective-wall physics).

### Implemented

- Pure shared, pulse-ordered Echo Imprint history keyed by canonical wall ID.
  Each wall counts at most once per pulse, even if hit repeatedly. First hits
  remain temporary; a later actual detection imprints only within that pulse's
  configured radius. Adjacent segments have independent histories. Radius
  schedule `[0, 2, 3, 4, 5, 6]` and maximum live in `gameConfig.ts`.
- The controller applies the shared history to accepted pulses only. Discovery
  decisions follow pulse order; each new permanent wall becomes visible at the
  qualifying hit's arrival timestamp, not at activation. History survives
  visual pulse expiry and clears on restart. No score or server result is
  derived from client claims; authoritative replay remains Phase 5 work.
- Canvas draws permanent walls as thin, dim imprint lines beneath temporary
  bright walls. Geometry and arrival-time caches refresh only when discovery
  state changes. No per-frame React updates were added.
- A separate fixed-maze variant adds `\` at C:3:0 and `/` at C:1:2. The original
  Phase 2 fixture and shared tracer remain unchanged. Movement topology and the
  winning route remain unchanged. Existing deterministic reflection, remaining
  range and loop protection are reused with packed maze/worker compatibility.
- Reached mirror tiles use diagonal hatch marks as well as the mirror colour;
  short directional arrows show the reflected leg at its integer arrivals.
  Reached mirrors remain learned landmarks until restart, separately from wall
  imprint history. Reduced motion keeps arrows steady until normal expiry.
- A quieter, higher reflection tone is scheduled at the first reflection offset
  of an accepted echo. Mute, hidden-page, restart and disposal cancellation cover
  both ordinary and scheduled reflection tones. Audio remains optional.
- Shared copy and the identity document describe the new visual/sound cues.

### Validation and acceptance

- `npm run test:unit`: **71 tests / 13 files passed** (all existing 62 tests,
  including the original 50, preserved unchanged; nine new tests).
- `npm run test:types`, `npm run lint`, `npm run build`: passed on Node 24.18.0.
  Existing installed Devvit 0.15.3 scaffold and worker build remain intact.
- New tests cover radius progression/cap, first/second detection, duplicate
  hits, adjacent independence, out-of-order pulse rejection, unseen/occluded
  walls, distant repeat hits, persistence, arrival scheduling, reset, all eight
  mirror transforms in legacy and packed mazes, second-mirror turn suppression,
  deterministic bounded tracing, unchanged winning route, and audio scheduling
  and cancellation. Existing reflection range and worker tests still pass.
- Chromium pixel checks in normal and reduced-motion modes verify: first hit
  returns to background after expiry, second eligible hit persists, temporary
  and permanent colours differ, distant reflected wall remains temporary until
  pulse 4, and reset clears permanent geometry. Measured wall pixel colours:
  background RGB 18/33/38; temporary 117/227/225; permanent 104/158/154.
- Browser checks pass at 320x568, 375x667, 430x932 and 667x375 without horizontal
  overflow; winning route and worker-constructor-failure fallback work. No page
  errors. Reflection and permanent-imprint screenshots were visually inspected.
  Local browser harness, JSON results and screenshots are in ignored
  `.cache/phase3/`. Browser tooling was installed only under `/tmp`, not added
  to repository dependencies.

All Phase 3 local acceptance criteria pass: first hit temporary, eligible later
hit permanent, outside-radius hit temporary, adjacent histories independent,
imprints retained for the run, deterministic bounded reflections, and a visible
width/colour/persistence distinction between temporary and permanent walls.

### Files changed

- `src/shared/imprint/echoImprint.ts`, `src/shared/maze/mirrorMaze.ts`,
  `src/shared/config/gameConfig.ts`, `src/shared/copy.ts`.
- `src/client/game/GameController.ts`, `src/client/game/GameCanvas.ts`,
  `src/client/audio/AudioEngine.ts`, `src/client/expanded/GameScreen.tsx`.
- `tests/unit/imprint.test.ts`, `tests/unit/reflectionAudio.test.ts`.
- `docs/IDENTITY.md`, `IMPLEMENTATION_STATUS.md`.

### Manual playtest and remaining limitations

Run `npm run dev:local` and open `/game.html`. From the starting cell:

1. Send one echo. At 360 ms the mirror at column 4, row 1 turns the eastward
   trace south. Its hatched tile and south-pointing arrows show the turn.
2. Let temporary walls fade, then send a second echo. Wait for fading again:
   nearby north-edge walls remain thin; the reflected H:3:2 wall at distance 4
   disappears. Adjacent H:2:0 and H:3:0 have different imprint eligibility.
3. Send pulses 3 and 4. After pulse 4, H:3:2 remains as a permanent imprint.
4. Toggle mute and reduced motion; restart during a pulse and confirm discoveries
   clear. Walk E,S repeated five times to verify the unchanged exit route.

Live Reddit worker policy, Android/iOS webviews, actual mobile frame performance,
and subjective audio-device/owner review remain pending. This is still a fixed
local prototype with no saved/ranked results. No new Devvit API was introduced.
Journeys stays disabled. Planning documents stay ignored. No commit, push,
upload or publication was performed.

Next: owner approval at Phase 3, then Phase 4 deterministic daily generation.
Suggested commit: `feat: add echo imprint history and mirror-cell gameplay`.

---

## V4 compatibility review — 2026-11-17

V3 remains the implementation contract; the owner's v4 prompt supplies the
incremental changes. No separate architecture rewrite or competing v4 document.
The original 50 tests passed before edits and their source files remain unchanged.

| Improvement | Baseline status | Integration / affected modules |
| --- | --- | --- |
| Packed maze | Missing; nested edge/wall maps | Compatibility codec and shared movement/sonar accessors; runtime fixture converted once |
| RLE and replay limits | Missing | Phase 5 action schema, replay and request validation; no run endpoints yet |
| Worker | Missing; one shared pure tracer already exists | Targeted Phase 2 worker adapter, same tracer, synchronous timing-preserving fallback |
| Checkpoint/recovery | Missing | Phase 5 Redis run repository and authenticated sync/active endpoints |
| Atomic community updates | Missing; no aggregates yet | Phase 6, verify SDK transaction failure semantics before implementation |
| Pools | Partial: history bounded, but maps/arrays/ID parsing allocate each frame | Targeted Phase 2 Canvas/visibility/controller update |
| OffscreenCanvas | Missing | Phase 6/7 static/community layers, after those layers exist; keep fallback and measure |
| Mirror/Imprint | Mirror transforms prototyped; history/rendering absent | Phase 3 remains the next gameplay milestone |

Regression risks: asymmetric cell walls; changed canonical IDs; worker latency
shifting step-zero arrivals; detached maze buffers; stale worker responses after
reset; pooled visual state leaking across pulses; replay expansion bypassing
limits; Redis crash recovery double-counting. Future-phase items are recorded,
not prematurely stubbed or claimed implemented. Live Reddit checks remain pending.

### Packed-maze migration (Phase 1 foundation, local)

Added one-byte-per-cell runtime storage with the exact requested wall/mirror
flags, row-major indexing, paired edge writes, dimension/boundary/flag validation,
and lossless v3 conversion. Movement and sonar share compatibility accessors;
their algorithms are preserved. Legacy fixtures remain usable for all original
tests. The playable fixture converts once; no nested geometry is retained by
the runtime controller. The byte array is owned by the maze instance; mutate via
paired edge writes only while authoring, not during an active run.

Added five tests comparing full movement and sonar results for all cells and
ranges 0–8 across the existing fixture, corridor, dead-end, junction, and mirror
layouts. All 55 tests, type-check, lint, and production build pass. No dependency
changes. Live acceptance carries forward the owner's local-only authorization.

### Targeted Phase 2 migration — local milestone complete

Stopped at the Phase 2 approval gate. Existing sonar rules, balance, audio,
movement slowdown, mute, and reduced-motion behavior are preserved. Phase 3
Echo Imprint and mirror gameplay have **not** started.

- **Worker:** a module worker imports the existing pure shared tracer. The maze
  is cloned once without transferring/detaching the main-thread buffer. Current
  position is prewarmed; a ready result is reused, otherwise activation traces
  synchronously without changing its timestamp or step-zero reveals. There is
  at most one outstanding request and one latest desired position; stale IDs
  are ignored. Missing/blocked workers, errors, clone errors and unresponsive
  workers retain synchronous gameplay. Cleanup terminates the worker. The
  service belongs to one immutable maze instance, including restarts.
- **Pools/rendering:** preallocated SonarRing and WallReveal pools reset on
  acquisition/release and recycle expired pulse records. Capacity derives from
  existing cooldown/range/lifetime configuration. Exhaustion uses reference wall
  visibility (cosmetic rings may be omitted). Geometry, pixel ratio, dimensions
  and theme tokens are cached outside the draw loop; resize refreshes them.
  Typed arrays hold strengths and draw order. Pulse/hit ordering is preserved
  when older reveals expire. Controller advance allocates a new pulse array
  only on expiry, and still notifies React only at lifecycle boundaries.
- **Migration boundary:** packed runtime maze and compatibility accessors are
  implemented; legacy fixtures remain supported. Worker and pools are targeted
  Phase 2 changes. RLE, replay limits and Redis recovery remain Phase 5; atomic
  aggregation remains Phase 6; OffscreenCanvas remains Phase 6/7. No future
  endpoint, SDK transaction API, or community feature is claimed implemented.

Validation on Node 24.18.0 with the installed Devvit 0.15.3 / Vite 8.3.7:

- `npm run test:unit`: **62 tests / 11 files passed**. The original 50 tests
  remain byte-for-byte unchanged. Added packed conversion/edge consistency,
  exhaustive movement/sonar compatibility, worker equivalence and fallback,
  bounded pending work, lifecycle reset/disposal, pool reuse/exhaustion,
  reference visibility/draw ordering and stable snapshot tests.
- `npm run test:types`, `npm run lint`, `npm run build`: passed.
- Production build emits `assets/sonar.worker-Bc45vKKq.js`; Chromium loaded that
  actual asset from a local static production server and returned the exact
  synchronous result, with the originating maze buffer still attached.
- Local Chromium: forced Worker-constructor failure still accepts sonar;
  no page errors; no horizontal overflow at 320x568, 375x667, 430x932 and
  667x375. Pixel comparison against the committed renderer: **zero differing
  channels** over nine sampled times, both normal and reduced-motion modes.
- Same-session synthetic draw benchmark, eight overlapping pulses, 3,000 warmup
  frames followed by five batches of 3,000: median CPU time **0.0622 -> 0.0510
  ms/frame**. CDP heap sampling (1,024-byte interval, including collected objects)
  reported **25,662,896 -> 1,775,536 bytes** over 15,000 measured frames (about
  93% less). The final sample still attributes allocations to `draw`; this is
  not a zero-allocation guarantee. These are desktop synthetic CPU/allocation
  measurements, **not** mobile FPS or end-to-end frame latency measurements.
  Temporary harness/results are in ignored `.cache/v4/` (browser dependencies
  installed only under `/tmp/pitch-dark-tooling`, no repository dependency change).

Changed files for this milestone:

- `.gitignore`, `.prettierignore`, `IMPLEMENTATION_STATUS.md`.
- `src/shared/maze/compactMaze.ts`, `src/shared/movement/simulateMove.ts`,
  `src/shared/sonar/traceSonar.ts`.
- `src/client/expanded/GameScreen.tsx`; `src/client/game/` files
  `GameController.ts`, `GameCanvas.ts`, `ObjectPool.ts`, `SonarVisuals.ts`,
  `SonarComputer.ts`, `sonarWorkerProtocol.ts`, `sonar.worker.ts`.
- `tests/unit/compactMaze.test.ts`, `tests/unit/sonarOptimization.test.ts`.

Manual playtest steps: run `npm run dev:local`, open the expanded game, send
successive echoes, move during and after propagation, and observe arrival/hold/
fade timing. Toggle reduced motion and mute; restart during an active echo and
check the board clears. Resize and hide/restore the page. Follow E,S repeated
five times to the exit. Repeat with workers blocked to check immediate fallback.

Remaining limitations / unverified: live Reddit CSP/worker loading, Android/iOS
webview compatibility and representative mobile performance remain pending.
The production worker was tested on a local origin, not inside Reddit. Geometry
and worker caches assume maze immutability during a run. Theme tokens refresh
on resize or renderer recreation; no dynamic theme switch exists. Redis SDK
transaction capabilities must be verified before the Phase 6 implementation.
Journeys remains disabled in configuration and code. Planning documents remain
ignored. No staging, commit, push, upload or publication was performed.

Next: owner approval at the Phase 2 gate, then Phase 3 Echo Imprint history and
cell-based mirrors using v3 Sections 5 and 6.4–6.6. Suggested commit message:
`perf: add packed mazes and optimize sonar execution and rendering`.

---

## Phase 2 — Sonar and temporary reveal

Local milestone implemented on 2026-11-16. **Stopped at the Phase 2 review gate.**
Continued local work under the owner's authorization; outstanding Phase 1 live
Reddit checks remain pending, not silently marked passed. No upload, publish,
staging, or commit was performed. Owner-reported installed version remains
`v0.0.1.2`; this local sonar milestone is not claimed to be deployed.

### Implemented and acceptance evidence

- Pure shared cardinal grid tracing, in fixed N/E/S/W order, with integer steps,
  side-edge checks, solid-wall occlusion, canonical wall deduplication, nearest
  arrivals, range limits, and a per-trace visited guard. No Canvas/browser/SDK
  imports or random numbers in the shared sonar module.
- Unlimited per-run echoes with a 300 ms activation interval. Each pulse stores
  its activation cell; moving never changes that origin. Old visual events are
  pruned, so unlimited total pulses do not retain unlimited history.
- Dark initial board. Only simulated wall-hit arrivals reveal walls. Collisions
  supply text feedback and never add wall geometry. The cosmetic expanding ring
  does not decide visibility or propagate discoveries through a wall.
- Six-cell range, 120 ms per arrival step, 1400 ms full visibility, 700 ms fade.
  Active echoes share one 55% movement multiplier (150 ms normal cooldown,
  integer-ceiled 273 ms during expansion). Overlapping echoes never stack speed
  penalties. Later pulses refresh reached walls without making permanent imprints.
- Send echo button, Space shortcut, pulse count, first-echo contextual hint,
  and slowdown feedback. Key repeats do not generate extra echoes; Space on a
  focused button retains native button activation.
- Synthesized user-triggered ping, persisted mute, and persisted reduced-motion
  override. Reduced motion initially follows the OS, removes the ring and fade,
  and keeps arrival/expiry times unchanged. Audio is lazy and optional; mute,
  restart, hidden documents, unmount, and pending resume cancellation are handled.
- Canvas animation is scheduled while pulses exist and stops when hidden/idle.
  React gets action and lifecycle-boundary updates, not per-frame fade updates.
- Updated copy, tokens, identity notes, prototype bootstrap label, local adapter,
  and moderator post title. No new dependency or SDK upgrade. Journeys remains
  disabled in both application config and Devvit permissions.

### Reflection experiment and Phase 3 recommendation

`tests/unit/reflectionPrototype.test.ts` contains an offline, one-bounce flat-wall
candidate on a three-cell corridor. Its return path discovers no walls beyond
those already reached by the direct pulse. This is evidence for that grid setup,
not a general claim about arbitrary reflection geometry.

The shared tracer also supports the specified mirror-cell mapping for prototype
fixtures. Tests verify all eight turns, remaining range, one turn per trace,
termination, and hidden-edge discovery: from `(0,1)`, a `/` mirror at `(1,1)`
reveals `H:1:0` at step 2, while the ordinary straight trace does not. Range 1
cannot reveal that edge. Recommend **45-degree mirror cells in Phase 3**.

The playable fixed maze has an empty `mirrorCells` map. Final mirror visuals,
reflection tone, and Echo Imprint are deliberately deferred to Phase 3. No
permanent-wall output is fabricated in this phase's sonar result.

### Checks and manual walkthrough

| Check | Result |
| --- | --- |
| `npm run test:types` | Pass |
| `npm run lint` | Pass |
| `npm run test:unit` | Pass: 50 tests in 9 files |
| `npm run build` | Pass: client and Devvit server |
| Installed SDK config schema | Pass |
| Local Chromium interaction/viewport checks | Pass |
| Compiled-client Chromium smoke | Pass with explicit bootstrap test response |
| Live Reddit / mobile-device audio | Pending owner playtest |

Added behavioral coverage for corridor/junction/dead-end occlusion, deterministic
integer hits, invalid trace inputs, mirrors, arrival/fade/expiry, overlap,
movement slowdown, anchored pulses, bounded memory, no per-frame notifications,
post-exit rejection, audio gating/cancellation, and denied preference storage.

Browser checks cover inline fit at 320/375/430 px with 320 px height; expanded
fit at 320×568, 375×667, 430×932, 1024×768, and 667×375. Verified no initial walls,
collision privacy, arrival and full fade back to the initial Canvas pixels,
user-action audio, mute after reload, reduced motion after reload and from OS,
held-Space suppression, overlapping pulses, reset, exit, and no page errors.
Short landscape overflow found on the first pass was fixed and rechecked.
Compiled-client checks additionally confirm no Journeys requests while disabled.
Temporary Playwright scripts and screenshots remain in `/tmp/pitch-dark-*`;
they are local validation artifacts, not committed browser infrastructure.

Try `npm run dev:local`: enter, send an echo, move while it expands, wait for
walls to disappear, resend from another cell, toggle mute/motion, reload, and
reach the exit. Repeat in the existing Reddit playtest after choosing to upload.
Review whether the cardinal model feels readable and useful before Phase 3.

### Files and remaining limits

- Shared: `sonar/traceSonar.ts`, maze types/fixture, game config, copy/API label.
- Client: controller, visibility scheduler, Canvas, game screen, preferences,
  audio engine, styles/tokens, and bootstrap label.
- Integration: server bootstrap, local adapter, menu description and API tests.
- Tests: maze fixture helper and sonar, lifecycle, reflection, audio, preference suites.
- Documentation: README, identity, and this report.

No ranked validation, daily generation, imprints, community data, or deployed
sonar is claimed. General mobile audio behavior and real Reddit rendering still
need manual verification. Mute/motion remain usable for a visit when browser
storage is unavailable. Existing dependency audit findings are unchanged.
Web Audio resume and media-query handling were checked against
[MDN AudioContext.resume](https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/resume)
and [MDN matchMedia](https://developer.mozilla.org/en-US/docs/Web/API/Window/matchMedia).

Next milestone after review: **Phase 3 — Echo Imprint and final mirror mechanic**.
Suggested commit: `feat: add deterministic sonar and temporary wall reveals`

---

## Phase 1 — Devvit skeleton and movement foundation

Local implementation complete on 2026-11-16. **Local milestone ready for review;
full Phase 1 acceptance is pending live Reddit verification.** Stop here per
owner request to deliver one committable milestone. No Phase 2 work started.

Owner update: registered app `pitch-dark-echoes`, test subreddit
`r/pitch_dark_echoes_dev`, successfully uploaded and installed version `v0.0.1.2`.
[Playtest](https://www.reddit.com/r/pitch_dark_echoes_dev/?playtest=pitch-dark-echoes).
This installation is owner-reported; live gameplay has not been independently
verified. Journeys access has not been requested. This follow-up makes no upload,
publication, post creation, staging, or commit and starts no new gameplay phase.

Small same-commit follow-up: Journeys is disabled by default in
`src/shared/config/telemetryConfig.ts` and `devvit.json`. Both the client helper
and server endpoint skip SDK calls while disabled. After approval, enable both
settings and rebuild/upload. Added disabled/enabled/error-path tests.

### Implemented

- Adapted the official Reddit React scaffold at
  `97a03bbe8ebf84b79e2e4fc1a3f84cb17aab8bd9`, preserving its license,
  Hono server adapter, TypeScript project references, and Devvit Vite build.
- Pinned Devvit Web/start/CLI/analytics to **0.15.3**. Retained template runtime
  dependencies and added Vitest **4.1.12** and the analytics SDK. No engine,
  state, animation, or component library was added.
- Inline and expanded HTML entries, deliberate Play-to-expand handler,
  moderator-checked custom-post creation, and spoiler-safe prototype bootstrap.
- Hand-authored 6×6 visible maze, canonical shared wall IDs, pure movement,
  boundary/internal collision handling, exit detection, restart, keyboard and
  touch controls, and a 150 ms input cooldown. Completion is local prototype
  feedback only, with no ranked attempt, persistent score, or aggregate writes.
- Canvas draws on actions/resize; React subscribes to discrete state changes.
  There is no per-frame React work, ambient motion, or audio in this phase.
- Centralized copy and design tokens, loading/error/retry/offline copy, empty
  community state, shape-coded player/exit, visible keyboard focus, safe-area
  padding, and reduced-motion tokens. `docs/IDENTITY.md` records the design.
- When enabled after approval, `App.Ready` fires once per loaded document after interaction is available.
  A narrow Hono endpoint forwards it to the SDK; failures do not block play.
  No Journey.Start is emitted from page loading.
- `npm run dev:local` provides an explicit local-only prototype adapter with
  no Reddit credentials, posts, or telemetry writes. The production build
  uses the real SDK and excludes that adapter.
- README covers local use, current limitations, setup, and pending playtesting.
  Planning documents remain unchanged, Git-ignored, and formatter-ignored.

### Platform decisions and verified signatures

- Imports resolve through installed `@devvit/web/client` and `/server`.
- Expansion uses `requestExpandedMode(event.nativeEvent, 'game')` synchronously
  from the click. Production expansion is still a live-platform check.
- Post creation uses `reddit.submitCustomPost({ title, entry: 'default' })`.
  Request context supplies identity; `getModerators(...).all()` verifies it.
- **Required architecture exception:** the installed config schema mandates
  `/internal/` for menu callbacks. The callback is `/internal/menu/post-create`;
  client-facing endpoints remain `/api/bootstrap` and
  `/api/telemetry/journey/app-ready`. `/api/menu/post-create` failed schema
  validation and was corrected. The planning documents were not edited.
- This installed template resolves `splash.html` and `game.html` under
  `src/client`; retained its working convention rather than copying a different
  generation of documentation examples.
- Analytics exports and `appReady()` were verified in installed declarations.
  The SDK router is Express-only, so Hono implements its single App.Ready
  handler directly. Server event acceptance/allowlisting remains unverified.
- `devvit.json` passes the installed SDK's JSON Schema, using Python's
  Draft202012Validator. An initial Ajv 6 check could not read the 2020-12
  schema; it was replaced with the compatible validator, not bypassed.

### Validation results

Run with Node **24.18.0** from temporary tooling, matching `.nvmrc`. System
Node 20 was not changed. npm 10 crashed resolving patched Vitest peers; npm
11.6.2 completed installation and produced the committed lockfile candidate.

| Check | Result |
| --- | --- |
| `npm run test:types` | Pass; includes client, server, shared logic, configs, and tests |
| `npm run lint` | Pass |
| `npm run test:unit` | Pass: 21 tests in 4 files |
| `npm run build` | Pass: both HTML entries and server bundle generated |
| Installed SDK config schema | Pass after the internal callback correction |
| Chromium production-artifact UI smoke | Pass with explicit test bootstrap/telemetry responses |
| Chromium local-preview entry and touch flow | Pass against the real local adapter |
| Live Reddit post/expansion | Installation confirmed by owner; live gameplay/expansion pending |
| Journeys acceptance | Pending; access not requested |

Tests cover legal movement, wall collisions from both sides, boundaries,
canonical edge identity, all-cell reachability, exit detection, cooldown,
repeat/editing/shortcut handling, reset/listener cleanup, prototype bootstrap,
moderator authorization including spoofed body fields, logged-out denial,
post-creation errors, and App.Ready forwarding/failure.

Browser checks used temporary Playwright tooling and installed Chromium, without
adding a browser-testing dependency to the app. Built artifacts were served with
`python3 -m http.server 4173 --bind 127.0.0.1 --directory dist/client`; the local
preview ran separately on port 5173. Test scripts and screenshots are in `/tmp`
(`pitch-dark-browser.mjs`, `pitch-dark-local-browser.mjs`, `pitch-dark-*.png`),
not durable repository tests. They verified:

- Expanded fit at 320×568, 375×667, 430×932, 1024×768, and 667×375.
- Inline fit at 320, 375, and 430 pixels wide with 320-pixel post height.
- Keyboard movement/repeat suppression, touch movement, wall feedback, exit,
  restart, error/retry, and no browser page errors.
- Light colour-scheme and reduced-motion emulation locally; this is not a
  claim about real Reddit theme/chrome behavior.

First browser passes exposed narrow-screen overflow in both views. Board sizing
and the inline title were adjusted; subsequent checks passed including collision
and completion states. Screenshots were visually inspected; owner review and
full Phase 7 accessibility audit remain pending.

### Known limitations and dependency audit

- Owner confirms a live installation at v0.0.1.2. Its desktop/mobile gameplay
  has not been independently exercised; app and test subreddit are configured.
- Journeys approval and real moderator context behavior need platform testing.
- The board is visible intentionally for this milestone. No sonar, imprints,
  mirrors, daily seeds, run issuance/replay, or community aggregates exist yet.
- Production client-side exit detection is not authoritative and saves nothing.
- `npm audit` after patching Vitest reports 14 inherited dependency findings
  (2 low, 10 moderate, 2 high), principally Devvit CLI/lint transitive packages.
  The high findings include `isomorphic-git` and `tmp`; the original Vitest
  critical advisory was removed by selecting 4.1.12. No broad forced upgrades
  were applied. Reassess upstream fixes before deployment.
- Font rendering varies with installed system fonts; sans-serif fallbacks work
  without external fetches. No font binaries or other third-party art were added.

### Files created or changed

- Root tooling: `.nvmrc`, `.prettierrc`, `.prettierignore`, `LICENSE`,
  `package.json`, `package-lock.json`, `devvit.json`, `eslint.config.js`,
  `tsconfig.json`, `vite.config.ts`, `vite.local.config.ts`, `vitest.config.ts`.
- `tools/`: scaffold TypeScript configs, test config, local preview adapter.
- `src/shared/`: copy, config, maze/types/IDs, fixed fixture, pure movement.
- `src/client/`: HTML entries, React screens/components/bootstrap, controller,
  keyboard handling, Canvas renderer, telemetry helper, style tokens.
- `src/server/`: Hono routes and Devvit server entry.
- `tests/`: two logic/controller suites and mocked API integration suite.
- `docs/IDENTITY.md`, `README.md`, and this status report.

### Manual acceptance remaining

With the registered app and test subreddit, run `npm run login` if needed and
`npm run dev`. Reuse the existing post; check a non-moderator cannot create one.
Open inline on Reddit desktop/mobile and confirm fit, empty state, and that Play
alone expands. Move in all directions, hit a wall, reach the exit, restart, and
repeat in light/dark themes and reduced motion. Request Journeys access and
confirm App.Ready receipts after approval. Detailed setup is in README.

Next: finish the above platform acceptance, then Phase 2 sonar
when the owner asks to continue. Do not treat this local milestone as a completed
live-Reddit acceptance gate.

Suggested commit: `feat: add Devvit scaffold and fixed-maze movement prototype`

---

## Phase 0 — Repository audit

Audit date: 2026-11-16. Audit work complete; stopped at the mandatory Phase 0
review gate. This is a documentation and repository-hygiene milestone, not a
playable application. Phase 1 has not started.

### Repository findings

- Git is initialized on `main`, with no commits and no tracked files.
- Initial files: root `AGENTS.md`, root `ARCHITECTURE.md` (v3), and their Windows
  `:Zone.Identifier` sidecars. Local tooling directories also exist.
- No `package.json`, lockfile, `devvit.json`, Vite/TypeScript configuration,
  source entry points, tests, or installed dependencies exist.
- Installed project Devvit SDK: **none**. There is no version to audit yet.
- Available project run/build/type-check/test scripts: **none**.
- Shell runtime observed: Node `v20.20.2`, npm `10.8.2`. Compatibility must be
  checked against the selected scaffold's engine requirements before install.
- The instructions refer to `docs/ARCHITECTURE.md`, but the supplied document
  is at the root. Read the root document; do not duplicate or relocate it.
- `.gitignore` now excludes both planning document names at any depth, their
  sidecars, local credentials, dependency directories, and generated output.

### Architecture review

Reviewed AGENTS.md and architecture v3 changes, Sections 0–4, 12, the Phase 0
and Phase 1 roadmap, and official references in Section 19.

The implementation should retain three boundaries: React/Canvas presentation,
pure shared deterministic rules, and Devvit request/response services backed
by installation-local Redis. Future ranked results must come from server replay.
Only verified ranked completions unlock maps or affect community aggregates.
The persistent post resolves the UTC challenge on load; it must not embed a
daily seed in post data. Phase 1 uses a fixed test maze, not daily generation.

### Platform documentation checked

These are documentation-level findings, not verification against an installed
SDK. Recheck exported types and the generated schema when Phase 1 installs it.

| Area | Finding and official reference |
| --- | --- |
| Web and server routes | [Devvit Web overview](https://developers.reddit.com/docs/capabilities/devvit-web/devvit_web_overview) documents client/server SDKs, configuration, and HTTP server endpoints. Keep application routes under `/api/`. |
| Inline and expanded views | [Entry points](https://developers.reddit.com/docs/capabilities/server/launch_screen_and_entry_points/view_modes_entry_points) documents a default inline HTML entry and a separate game entry. Its Vite plugin uses source HTML paths; older examples use output paths. Follow the selected scaffold rather than mixing conventions. |
| Post creation | [Custom posts](https://developers.reddit.com/docs/capabilities/creating_custom_post) documents `reddit.submitCustomPost` and named entries. Its example imports `@devvit/web/server`, whereas the overview names `@devvit/server`; resolve imports from actual installed exports. |
| Secrets | [Settings and secrets](https://developers.reddit.com/docs/capabilities/server/settings-and-secrets) supports global settings marked `isSecret: true`, with developer CLI configuration. An installation is needed before setting secrets. Configure `MAZE_SEED_SECRET` in Phase 4, server-side only. |
| Persistence | [Redis](https://developers.reddit.com/docs/capabilities/server/redis) documents `watch`, transaction clients with `multi`/`exec`, and sorted-set methods including `zAdd`, `zRange`, and `zRank`. Verify conflict/retry semantics in the installed SDK and real playtests before relying on atomic completion. |
| Analytics | [Journeys](https://developers.reddit.com/docs/capabilities/analytics/devvit-journeys) documents the analytics SDK and journeys permission. Start journeys on deliberate play, not page views. Owner access/review status remains unknown. |

### Conflicts, limitations, and unverified items

1. The plan assumes an existing scaffold; this checkout has none. Phase 1 must
   create one using the official React Devvit template. No existing scaffold
   needs replacement and no dependencies have been upgraded.
2. SDK version and runnable project commands cannot be supplied until that
   scaffold exists. Do not present guessed commands as validated scripts.
3. Documentation spans different import and build conventions. Exact SDK
   exports, entry configuration, expansion signature, server adapter, request
   identity, and post-creation signature need installed-type verification.
4. Real Reddit rendering, deployment authentication, app-name availability,
   test subreddit, Journeys access, and secret availability are unverified.
5. The Phase 6 manual-test wording says the next challenge changes after an
   unlock; v3 Section 2.9 instead requires a persistent separate Chamber. Use v3.
6. Historical map fallback must preserve the ranked-completion spoiler gate;
   settle which challenge's completion authorizes the historical map before
   implementing Phase 6.

### Proposed Phase 1 work

1. Inspect the official React template in a temporary directory. Record its
   provenance, dependency versions, Node requirements, and actual scripts;
   bring the scaffold into this repository without replacing local documents.
2. Install and lock compatible dependencies; verify the SDK/schema and retain
   its build conventions. Add Vitest for behavioral tests if absent.
3. Create inline and game entries, an explicit Play-to-expand interaction,
   and a moderator post-creation flow. Keep server endpoints under `/api/`.
4. Write `docs/IDENTITY.md` and implement its tokens, centralized copy,
   readable mobile layout, loading state, and retryable errors.
5. Implement the fixed maze, stable wall IDs, pure movement/collision/exit
   logic, Canvas rendering, keyboard controls, and touch controls. React owns
   screens/HUD; the animation loop must not set React state every frame.
6. Test legal/blocked moves, boundaries, shared physical wall IDs, and exit
   detection. Run the scaffold's actual type-check, tests, and production build.
7. Verify Journeys access and `App.Ready` support; record any access blocker.
8. Playtest a real post on desktop and mobile: inline fit, explicit expansion,
   all four movement directions, wall blocking, exit, and input cleanup.
9. Update this report with exact commands and results. Stop at the requested
   milestone; do not add sonar, generation, replay, or aggregates in Phase 1.

### Validation and acceptance

| Check | Result |
| --- | --- |
| Repository structure documented | Pass |
| Installed SDK version identified | None installed; version verification deferred to scaffold creation |
| Actual development/build/test commands identified | None exist; execution deferred to scaffold creation |
| Architecture/template conflicts recorded | Pass; no template yet, documentation mismatches recorded above |
| No unrelated source changed | Pass; no source exists |
| Type-check, automated tests, production build | Not run: no package or scripts exist |
| Devvit manual playtest | Not run: no app or configured installation exists |

Phase 0 inspection is complete. Executable validation is unavailable, so this
report does not claim a green build or full runtime acceptance.

Inspection commands: `pwd`, `ls -la`, `rg --files`, heading/section reads with
`rg` and `sed`, `git status --short`, `git ls-files`, `git log -1 --oneline`,
`node --version`, and `npm --version`. Git log correctly reported that the
branch has no commits. Official documentation was inspected read-only.

Final hygiene checks: `git check-ignore -v` verifies both planning documents
and sidecars are excluded; `git status --short` should list only `.gitignore`,
`README.md`, and this report. No files have been staged or committed.

### Owner checklist

- Pending: request Journeys access and record approval status.
- Pending: create/identify a public test subreddit; check Rules tab size limits.
- Pending: verify app-name format/availability; retain a short fallback.
- Before Phase 4 ends: configure the global secret and test a second installation.
- By December 1: recruit at least 15 real players across three UTC days before
  December 7; never fabricate activity.
- Before submission: verify official submission requirements, review the visual
  originality audit screenshots, and prepare README/video/public demo.

### Files created

- `.gitignore`: excludes owner planning files and generated/private local files.
- `README.md`: project introduction and accurate pre-scaffold status.
- `IMPLEMENTATION_STATUS.md`: audit, evidence, limitations, and next milestone.

Next phase: **Phase 1 — Devvit skeleton, post views, and movement foundation**,
after the Phase 0 review required by AGENTS.md and architecture Section 0.1.
