# Pitch Dark: Echoes — Architecture & Redesign Audit (Phase 0)

Baseline workspace: commit `a5673bb` plus local working-tree additions (`VirtualJoystick`, `StartScene`, `SearchStartScreen`, Snoo mascots, and weighted community preview stats). Client bundle baseline measured via `npm run build`: `111,539` bytes gzip across `dist/client/{LoadBoundary.js,default.js,game.js,LoadBoundary.css,assets/sonar.worker-C26su8qn.js}` (`dist/server/index.cjs` unminified `2.1 MB`, not shipped to client).

---

## 1. Project Structure & Entry Points

- **`src/shared/`** — Pure TypeScript game rules, maze generation/decoding, sonar raytracing, imprint state, cardinal movement simulation, action-log RLE validation/replay, Reunion family metadata, tuning constants (`src/shared/config/gameConfig.ts`), and centralized UI copy (`src/shared/copy.ts`). Zero React, DOM, Devvit, Redis, or audio imports.
- **`src/server/`** — Hono HTTP routes under `/api/` and `/internal/menu/post-create` (`src/server/app.ts`) running inside `@devvit/web/server`, backed by Devvit `redis`, `context.userId`, `reddit`, and `settings.get('MAZE_SEED_SECRET')`.
- **`src/client/`** — React 19 + TypeScript UI (`LoadBoundary`, screens, dialogs) and HTML5 Canvas renderers (`GameCanvas`, `StartScene`, `mapLayer`) plus Web Worker sonar precomputation (`sonar.worker.ts`).
- **Devvit entry points (`devvit.json`)**:
  - `default` (`inline: true`): `src/client/splash.html` -> `src/client/splash.tsx` -> `src/client/inline/InlineApp.tsx` (compact feed card inside Reddit post, launches `'game'` via `requestExpandedMode(event.nativeEvent, 'game')`).
  - `game`: `src/client/game.html` -> `src/client/game.tsx` -> `src/client/expanded/DailyGame.tsx` (expanded webview hosting The Search lobby/start screen, active daily ranked/practice maze, result screen, Community Map/leaderboard dialogs, and The Reunion flow).

---

## 2. Exact File Map by Responsibility

- **Screens**:
  - Inline splash: `src/client/inline/InlineApp.tsx`, `src/client/components/LoadBoundary.tsx`
  - Daily lobby / router / result screen: `src/client/expanded/DailyGame.tsx`, `src/client/expanded/SearchStartScreen.tsx`, `src/client/expanded/CopyResult.tsx`
  - Active maze gameplay: `src/client/expanded/GameScreen.tsx`, `src/client/components/RunCountdown.tsx`, `src/client/components/EndRankedAttempt.tsx`, `src/client/components/CommunityDialog.tsx`
  - Reunion lobby & summary: `src/client/expanded/ReunionGame.tsx`
- **Maze rendering & art**:
  - `src/client/game/GameCanvas.ts` (2D Canvas scene, permanent offscreen `imprintCanvas` cache, rings, mirrors, partner/family/player draw pass)
  - `src/client/game/corridorWalls.ts` (`drawPermanentWalls`, `drawCorridorWalls`, `wallFadeColors`)
  - `src/client/game/characters.ts` & `src/client/components/Characters.tsx` (Snoo mascot painter, SVG icons, `Figure`, `FamilyFigure`, `CharacterPicker`, `Reunion`)
  - `src/client/components/StartScene.tsx` & `src/client/components/SignalMark.tsx`
- **Movement loop & keyboard**:
  - `src/client/game/GameController.ts` (authoritative grid actions, cooldown scheduling, smooth delta-time visual queue `advanceVisual`, held input map, `useSyncExternalStore` snapshot)
  - `src/shared/movement/simulateMove.ts` (orthogonal edge collision and exit check)
  - `src/client/game/keyboard.ts` (`Arrow*` / `WASD` / `Space`)
- **Joystick**:
  - `src/client/components/VirtualJoystick.tsx`, `src/client/game/joystick.ts`
- **Sonar & wall reveal/imprint logic**:
  - `src/shared/sonar/traceSonar.ts` (integer orthogonal + mirror raycast)
  - `src/shared/imprint/echoImprint.ts` (threshold `gameConfig.imprintDetections[rulesVersion]`: `3` for v2–v5, `2` for v1; radius schedule `imprintRadiiCells`)
  - `src/client/game/SonarComputer.ts`, `src/client/game/sonar.worker.ts`, `src/client/game/sonarWorkerProtocol.ts`
  - `src/client/game/SonarVisuals.ts`, `src/client/game/sonarVisibility.ts`, `src/client/game/ObjectPool.ts`
- **Community Echo & Reunion**:
  - `src/client/community/Community.tsx`, `src/client/community/mapLayer.ts`
  - `src/server/community/community.ts`, `src/server/community/routes.ts`
  - `src/client/game/ReunionSession.ts`, `src/server/reunion/reunionService.ts`, `src/server/reunion/reunionRoutes.ts`
- **Result screen, run submission, verification, & storage**:
  - `src/client/expanded/DailyGame.tsx`, `src/client/expanded/GameScreen.tsx`, `src/client/expanded/CopyResult.tsx`
  - `src/client/game/RunSession.ts`, `src/client/game/RunClock.ts`
  - `src/shared/runs/actions.ts`, `src/shared/runs/replay.ts`, `src/shared/runs/types.ts`
  - `src/server/runs/runRoutes.ts`, `src/server/runs/runService.ts`, `src/server/runs/runStore.ts`
  - `src/client/game/usePreferences.ts`, `src/client/audio/AudioEngine.ts`

---

## 3. Desktop vs Mobile Sharing

- All game logic (`GameController`, `RunSession`, `ReunionSession`, `SonarComputer`, `GameCanvas`, `Replay`, copy, API endpoints) is **100% shared** across desktop and mobile.
- Layout adapts purely via CSS in `src/client/styles/global.css` (e.g., portrait column on `<740px`, two-column grid on `>=740px` or landscape `>=480px`, `.board-area` aspect-fit `ResizeObserver` in `GameScreen.tsx`).
- Pointer controls (`VirtualJoystick`) and keyboard (`Arrow*`/`WASD`/`Space`) both feed `GameController` through a single `advance(now)` loop and `sendEcho()`.

---

## 4. Existing Tests & How to Run Them

- **Type check**: `npm run test:types` (`tsc --build`)
- **Lint**: `npm run lint` (`eslint 'src/**/*.{ts,tsx}'`)
- **Production build & copy audit**: `npm run build` (`vite build`, runs `tools/local/auditCopy.ts`)
- **Unit & integration suite**: `npm run test:unit` (`vitest run` — 32 files, 191 tests in Node environment; includes `tests/unit/identity.test.ts` WCAG contrast checks against `src/client/styles/tokens.css`, `tests/unit/runService.test.ts`, `tests/unit/runSession.test.ts`, `tests/integration/runsApi.test.ts`, `tests/integration/community.test.ts`, etc.)
- **Browser suites**: `tests/browser/*.mjs` (authored for Playwright + Chromium against `npm run dev:local`; in this environment `playwright` package is not installed, while headless Google Chrome is available for CDP verification via Vite dev server).

---

## 5. Devvit Web Constraints

- **Webview sizing**: `splash.html` (`inline: true`) renders inside a constrained Reddit feed card (`~320–400px` wide, `>=320px` min height without scroll); `game.html` opens full-screen expanded portrait/desktop webview and must respect `env(safe-area-inset-*)` and avoid page-level scroll/pull-to-refresh interference during touch drags.
- **Request limits**: `gameConfig.run.maxPayloadBytes = 128 * 1024` bytes enforced via byte stream reader in `runRoutes.ts`; client `apiJsonRequest` aborts after `gameConfig.run.requestTimeoutMs = 10000` ms (`RunSession.ts`). Keep action logs RLE-compressed (`compress` / `RleAction[]`).
- **CSP**: Zero external font CDNs, external images, or remote scripts; inline SVG, Canvas 2D, Web Audio oscillator, and system fonts only (or bundled asset).
- **Storage**: Authoritative persistence uses Devvit `redis` per installation (`runs:user:1:<user>`, `community:1:*`, `challenges:daily:1`). On the client, `localStorage` is wrapped in `try/catch` (`RunSession`, `ReunionSession`, `usePreferences`) and may be unavailable/ephemeral in embedded WebViews, so in-memory state (`RunSession`, React state) must hold pending completed payloads for in-session retry, with `localStorage` acting as best-effort cross-reload persistence when available.

---

## 6. Key Audit Findings & Conflict Resolutions

### P0 Verification Bug Findings
1. **Duplicate `"Partner found."`**: When `session` reaches exit (`snapshot.phase === 'won'`), `GameScreen.tsx` sets `feedback = copy.exitReached` (`"Partner found."`) inside `.feedback` **and** renders `<section className="result"><h2>{copy.exitReached}</h2>` (`"Partner found."`) directly underneath, then renders `copy.submitFailed` (`"Verification could not finish. Retry with this same run."`) below both.
2. **Root causes in submission/verification flow**:
   - **No verification state machine / collapsed error handling**: `RunSession.submit()` (`RunSession.ts:298-300`) catches *every* failure (10s abort timeout, offline/network drop, HTTP 503 transaction conflict, HTTP 401/413/400, checkpoint failure) into `this.failed(copy.submitFailed)` and keeps the user inside `GameScreen` with no structured `submitting` / `verified` / `pending` / `rejected` / `already_recorded` state.
   - **Transaction conflicts & missing completion idempotency**: `redisRunStore.change` (`runStore.ts:55-93`) performs a single-shot optimistic `WATCH` over `userKey`, `indexKey`, and `dayKey` with **no retry loop on conflict** (`exec()` returning empty array throws unhandled `Error` -> 503). Furthermore, `runService.submit()` (`runService.ts:260-263`) relies only on `run.submissionDigest === hash` and throws `409 Run has ended.` if a completed run (`verified`/`rejected`) is retried or raced concurrently with different/re-serialized actions or without atomic completion locking (`runService.test.ts` even currently expects 1 of 2 concurrent identical `submit` calls to reject!).
   - **Concurrent / double-fire hazards & incomplete pending persistence**: `<StrictMode>` (`game.tsx`) plus `GameScreen`'s `useEffect` (`[session, snapshot.phase]`), unguarded Retry clicks (`DailyGame.tsx:183`), and `this.awaitingFirstCheckpoint` gating can race; once a run transitions client-side to won while submission is pending, reload recovery (`localStorage` + `RunSession`) only handles `run.status === 'active'` and discards local storage immediately on `end()`, with no explicit pending-submission cache if reload occurs before confirmation.

### Mechanics vs Prompt Conflicts (Rule 11 Resolutions)
- **Diagonal joystick drag vs 4-way RLE server replay**: Server replay (`replay.ts`, `simulateMove.ts`, `actions.ts`) operates on integer grid coordinates with `'N' | 'E' | 'S' | 'W'` steps and `150ms` minimum cooldown per cardinal step (preserving seed compatibility and anti-cheat replay bounds). Instead of altering persistence formats or breaking server replay, the combined gesture classifier emits a normalized 2D unit direction vector `(vx, vy)` (diagonal `hypot(vx, vy) === 1`), while `GameController` consumes vector steering during `advance(now)`—gliding around blocked perpendicular walls on corners and proportionally alternating passable cardinal steps along open diagonals while driving smooth vector visual interpolation at constant speed (`1 / moveCooldownMs` cells/ms), emitting 100% valid RLE `'N'|'E'|'S'|'W'` actions.
- **Difficulty & mode controls vs fixed daily rules**: Today's ranked difficulty is server-seeded (`chooseDifficulty` in `generateChallenge.ts`) and practice unlocks only after the ranked attempt ends (`runService.ts:177`), replaying that same daily maze. `SearchStartScreen` displays the Ranked/Practice segmented control reflecting server eligibility (`rankedAvailable` / locked state with explanation) plus the three difficulty cards (`Easy` mint, `Medium` orange, `Hard` magenta) highlighting today's active server-assigned difficulty without exposing unauthorized overrides.
- **Palette tokens vs `tests/unit/identity.test.ts`**: `tokens.css` defines legacy `--ink`/`--panel`/`--phosphor`/etc. tokens enforced for >=4.5:1 (`>=3:1` graphic) contrast by `identity.test.ts`. We will define `--pd-*` tokens cleanly and map legacy token aliases to WCAG-verified values in the Midnight Purple + Coral/Mint/Violet/Magenta system so both tests and design roles stay aligned.
- **Reunion thresholds**: Existing code has one unlock target (`gameConfig.community.reunionTarget = 100`). Progress track uses start (`0`) and unlock (`100`) only.

---

## 7. Phased Implementation Plan

1. **P0 — Verification Bug Fix**: Introduce shared `VerificationState` (`submitting`, `verified`, `pending`, `rejected`, `already_recorded`) + structured server reason codes; make `redisRunStore.change` retry transient `WATCH` conflicts cleanly; enforce atomic/idempotent per-`runId` completion in `runService.submit()` (concurrent or duplicate submissions return `already_recorded` without double-counting community/streak); separate transport/timeout/5xx (`pending`) from deterministic replay/validation failures (`rejected`); fix `GameScreen`/`DailyGame` duplicate `"Partner found."` and preserve completed action log for retry; add unit + integration tests.
2. **P1 — Combined Joystick + Sonar Control & Community Echo**: Create pure tested `gesture.ts` classifier (`TAP_SLOP_PX`, `TAP_MAX_MS`, `DRAG_DEADZONE`, `MAX_TRAVEL`); replace `VirtualJoystick` + `Send echo` with centered `CombinedControl` (`clamp(132px, 38vw, 176px)`, concentric grooves, diagonal ticks, directional chevrons, ripple/mint/slow tint feedback, transient dismissal hint); integrate normalized vector steering into `GameController`; move Community Echo to secondary control dock slot with existing eligibility/dialog rules; add unit + locomotion tests.
3. **P2 — Partner-Found Result Screen**: Dedicated result hero with single `"Partner found!"` heading + Reunion character sprite pose + CSS-only one-shot celebration burst (static glow on reduced motion), compact stats row, `aria-live="polite"` `StatusStrip` per verification state (with guarded in-flight `Retry verification`), and state-based actions.
4. **P3 — Design System & Gameplay Layout**: Implement `--pd-*` tokens + root `data-reduced-motion` flag in `tokens.css` & `global.css`; build shared UI primitives (`Button`, `Card`, `Chip`, `StatusStrip`, `ProgressTrack`, `IconButton`, `Dialog`); restyle slim 48px header with overflow menu (`Settings` + destructive confirmation `End Attempt`), night-sky gradient maze frame with dot grid & vignette, and safe-area glass control dock (`Mute` toggle left, `CombinedControl` center, `Community Echo` right).
5. **P4 — Opening Screen & Reunion Redesign**: Keep `InlineApp` (`splash.html`) ultra-focused (SVG hero art, title with sonar-ring glyph, tagline, CTA); upgrade `SearchStartScreen` (`game.html`) with inline SVG hero separation scene + dust/fog layers, CTA `"Enter the Maze"`, mode segmented display, 3 difficulty cards, compact stats disclosure, and Reunion lantern-path track + 4-step quantized teaser illustration.
6. **P5 — Maze Polish & Verification Pass**: Double-stroke glowing walls without `shadowBlur`, hit-progress wall intensity + lock cue (`imprintDetections[rulesVersion]`), magenta mirror glow, cream-core sonar wavefront + trailing echo + wall impact sparks, offscreen-cached warm player lantern glow, distinct Player/Partner Snoo silhouettes + idle blink/bob, 400ms discovery burst before result transition; run full `test:types`, `lint`, `build`, `test:unit`, bundle-size comparison, and headless Chromium screenshot review across all required viewports.
