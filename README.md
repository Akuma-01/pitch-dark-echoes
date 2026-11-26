# Pitch Dark: Echoes

A daily sonar-maze game for Reddit: explore in darkness, use echoes to discover
walls, and contribute verified discoveries to a community map.

Built with Devvit Web, React, TypeScript, Hono, and Canvas. React owns the screens
and controls; Canvas draws the maze. Movement rules are pure shared TypeScript
and run on both the client and the server.

## Current milestone

Each UTC day has one mirrored maze and one ranked attempt per player. Send
sonar to trace the corridors. In new daily puzzles, detect the same wall on
three separate echoes to remember it. The first two can reach it from any
distance the signal travels. The third or a later echo must hit it within
the current imprint radius. Previously published puzzles keep their two-hit rule. A
verified escape adds your imprints and walked cells to the installation's
Community Map. Practice opens after your ranked attempt ends.

The owner has registered `pitch-dark-echoes` and installed version `v0.0.2`
for playtesting in `r/pitch_dark_echoes_dev`. Local development still works
without an account or subreddit. See [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md)
for validation results and remaining platform checks.

## Run locally

Use Node **24.18.0** (`.nvmrc`) and npm 11 or newer. With nvm installed:

```sh
nvm install
nvm use
npm ci
npm run dev:local
```

Open **http://127.0.0.1:5173/** and select **Enter the maze**. Use arrow keys,
WASD, or the direction buttons to walk the cyan figure to the amber partner with a raised hand.
Tap for one step or hold to walk. Releasing finishes the current step. With
reduced motion enabled, the marker moves directly to each accepted cell.
Press **Send echo** (or Space when a control is not focused) to see nearby walls.
Sonar has a 300 ms cooldown. Ranked replay also enforces per-run limits. Movement uses
150 ms between steps normally, and 273 ms while any echo expands (55% speed,
never stacked). Walls appear when reached, hold for 1.4 seconds, then fade for
0.7 seconds. Reloading resumes an active run from its checkpoint and any saved local actions.

New daily ranked and practice puzzles give you five minutes from your first move
or echo. Reloading or leaving the webview keeps the same deadline. Reaching the
exit requires a submission received before that deadline. A ranked timeout
unlocks practice for the same challenge. Previously published puzzles keep their
original timing rules, and the Forgotten Chamber remains untimed.

Open **Settings** during play for instructions, **Mute sound**, and **Reduce motion**. Both preferences persist between visits. Reduced motion
initially follows your system preference and replaces ring/fade animation with
steady reveals using the same arrival and expiry times. The audio context starts
only after a user-triggered echo; audio failures never block play.

The local Vite configuration serves an explicit prototype bootstrap response,
turns expansion into navigation, and drops telemetry. It performs no Reddit
writes and uses no credentials. Production builds use `vite.config.ts`, the
real Devvit SDK, and the real Hono server; the local adapter is not bundled.

## Checks

```sh
npm run test:types
npm run lint
npm run test:unit
npm run build
```

`test:unit` runs Vitest unit tests and mocked API integration tests. Production
output is `dist/client` and `dist/server`. The Devvit build plugin supports
build/watch rather than a standalone Vite dev server, which is why local
preview has its own configuration.

## Reddit playtesting

Registered app: `pitch-dark-echoes`. Test subreddit: `r/pitch_dark_echoes_dev`.
Owner-reported installed version: `v0.0.2`.
[Open the playtest](https://www.reddit.com/r/pitch_dark_echoes_dev/?playtest=pitch-dark-echoes).

Run `npm run login` if needed, then `npm run dev`; the test subreddit is already
configured in `devvit.json`. Reuse the existing post. If a post is needed, use
**Create Pitch Dark: Echoes post** from the moderator menu. Each use creates a
post, and the route verifies moderator identity from Devvit context.

Daily generation on Reddit requires the global `MAZE_SEED_SECRET` setting.
On first setup, open a private terminal in the project and run
`npx devvit settings set MAZE_SEED_SECRET`. Enter a stable private random
value at the prompt and retain it in your password manager. If a value already
exists for this app, reuse it. The local Vite adapter uses a fixture key.
[Devvit settings and secrets](https://developers.reddit.com/docs/capabilities/server/settings-and-secrets)

To check the installation without spending a ranked attempt, open the existing
post while signed in. Select the expanded game's webview in the browser console
and run the following. With ranked still available, the expected result is
challenge HTTP 200, practice HTTP 409 with “Finish the ranked attempt before
practice.”, and ranked still available afterward. The practice guard runs after
challenge resolution and the Redis user-state read.

```js
const activeState = async () => (await fetch('/api/runs/active')).json();
const before = await activeState();
console.log('challenge', (await fetch('/api/challenge')).status);
if (before.run === null && before.rankedAvailable === true) {
  const response = await fetch('/api/runs/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'practice', requestId: crypto.randomUUID() }),
  });
  console.log('practice', response.status, await response.text());
  console.log('ranked available', (await activeState()).rankedAvailable);
}
```

Live desktop/mobile gameplay, inline fit, and user-initiated expansion still
need verification; successful installation alone does not establish these checks.
No additional upload or publication was performed in this follow-up.

### Journeys — disabled pending approval

Access has not been requested. Both the client and server skip telemetry while
`journeysEnabled` is `false` in `src/shared/config/telemetryConfig.ts`.
The Devvit `permissions.journeys` setting is also `false`.

After access is granted, set both values to `true`, rebuild, and upload the
updated app. `App.Ready` will then be sent once per loaded document; telemetry
failures do not block gameplay. The local preview always drops telemetry.

## Decisions and limits

Sonar traces cardinal grid steps. A mirror turns the signal at a cell, so the
client and server can reproduce a reflection using the same integer operations.
The inline preview shows counts; the exact Community Map opens after a verified
ranked finish. See [the visual identity](docs/IDENTITY.md) for how temporary
reveals, permanent imprints and mirrors look and sound.

Server replay derives collisions, imprints, the walked route and echo cost from
the action log. A player can inspect the maze in the client or automate a legal
sequence of inputs. Replay verifies what the moves could accomplish; it cannot
establish who chose them.

The scaffold comes from Reddit's [React template](https://github.com/reddit/devvit-template-react)
at `97a03bbe8ebf84b79e2e4fc1a3f84cb17aab8bd9`; its BSD license is retained.
Devvit packages remain pinned to `0.15.3`. See the status report for inherited
CLI/lint dependency audit findings and unverified platform behavior.

Owner-maintained `AGENTS.md` and `ARCHITECTURE.md` remain local and excluded
from Git and formatting. Nothing is automatically committed.
