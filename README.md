# Pitch Dark: Echoes

A daily sonar-maze game for Reddit: explore in darkness, use echoes to discover
walls, and contribute verified discoveries to a community map.

Built with Devvit Web, React, TypeScript, Hono, and Canvas. React owns the screens
and controls; Canvas draws the maze. Movement rules are pure shared TypeScript
so they can later be replayed on the server.

## Current milestone

Phase 1 implements a **fixed, visible movement prototype**: an inline entry
screen, an expanded maze, keyboard and touch controls, collision feedback,
restart, and exit detection. It does not issue ranked attempts, save results,
generate daily mazes, send sonar, or collect community activity yet.

The owner has registered `pitch-dark-echoes` and installed version `v0.0.1.2`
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
WASD, or the direction buttons. Each press attempts one cell move. The cyan
diamond is you; the amber doorway is the exit. A 150 ms cooldown prevents
input bursts. Restart clears this local prototype run.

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
Owner-reported installed version: `v0.0.1.2`.
[Open the playtest](https://www.reddit.com/r/pitch_dark_echoes_dev/?playtest=pitch-dark-echoes).

Run `npm run login` if needed, then `npm run dev`; the test subreddit is already
configured in `devvit.json`. Reuse the existing post. If a post is needed, use
**Create Pitch Dark: Echoes post** from the moderator menu. Each use creates a
post, and the route verifies moderator identity from Devvit context.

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

No global maze secret is needed for this fixed prototype; that belongs to Phase 4.

## Decisions and limits

The visible maze makes movement and wall topology inspectable before Phase 2
adds darkness and sonar. The inline screen contains no maze geometry. No fake
leaderboard or community data is used. The visual contract is in
[docs/IDENTITY.md](docs/IDENTITY.md).

Client-side exit detection is only prototype feedback. It is not a trusted
score. Later ranked results must be reconstructed by server replay. Even then,
responsive local movement requires the active maze on the client, so replay
and timing checks provide practical integrity controls, not perfect anti-cheat.

The scaffold comes from Reddit's [React template](https://github.com/reddit/devvit-template-react)
at `97a03bbe8ebf84b79e2e4fc1a3f84cb17aab8bd9`; its BSD license is retained.
Devvit packages remain pinned to `0.15.3`. See the status report for inherited
CLI/lint dependency audit findings and unverified platform behavior.

Owner-maintained `AGENTS.md` and `ARCHITECTURE.md` remain local and excluded
from Git and formatting. Nothing is automatically committed.
