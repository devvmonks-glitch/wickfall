# Wickfall

An original co-op 3D multiplayer browser game, built to run on low-end Chromebooks.

2–6 players descend from a raft into a procedurally generated sunken city. Every player carries a lantern that burns oil: light is your health, your map and your currency. You can split your flame to relight a teammate, at a cost to your own. Salvage relics, get back to the raft before the dark takes you.

## Status

- **Phase 1 — Concept:** done (Wickfall chosen).
- **Phase 2 — Technical foundation:** in progress. There is a test scene for measuring performance, not the game yet. No multiplayer yet (Phase 3).

| Doc | What's in it |
|---|---|
| [docs/phase1-proposal.md](docs/phase1-proposal.md) | Hardware analysis, all 10 concepts, ranking, tech stack, performance budgets, hosting, risks |
| [docs/roadmap.md](docs/roadmap.md) | Phases with measurable "done when" criteria |
| [docs/test-devices.md](docs/test-devices.md) | Recorded device info and benchmark results |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Git workflow and conventions |

## Setup

Needs [Node.js](https://nodejs.org/) 20 or newer (developed on 24) and Git.

```sh
git clone https://github.com/devvmonks-glitch/wickfall.git
cd wickfall
npm install
npm run dev
```

Open the `Local:` URL it prints (http://localhost:5173).

### Testing on a Chromebook

`npm run dev` also prints a `Network:` URL like `http://192.168.1.20:5173`. Open that on a Chromebook connected to the **same Wi-Fi** as the computer running the dev server. (Some school networks block device-to-device traffic; use home Wi-Fi.)

Then run the benchmark: open the menu → **Run 60-second benchmark**, don't touch anything, and paste the results into `docs/test-devices.md`. Run it at least on **Potato** and **Low** on the Dell 3100. Keep the Chromebook plugged in and run it twice; the second run shows thermal throttling.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Dev server with hot reload |
| `npm test` | Unit tests (Vitest) |
| `npm run typecheck` | TypeScript check |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serve the production build |

CI runs typecheck, tests and build on every push and pull request.

## Test scene controls

| | |
|---|---|
| Play / capture mouse | Click **Play** |
| Pause / settings | Esc |
| Move | W A S D |
| Sprint / jump | Left Shift / Space |
| Turn without a mouse (trackpad-friendly) | Arrow keys |
| Toggle performance stats | `` ` `` (backquote). Not F3: Chromebook top-row keys are browser keys |

All keys can be rebound in the settings menu. Settings are saved in the browser.

URL options: `?preset=potato|low|medium|high`, `?count=2000` (number of ruin objects, default 600), `?bench` or `?bench=20` (start a benchmark on load, length in seconds).

## Project layout

```
client/            browser game (Vite root)
  index.html
  src/
    render/        renderer, test scene, dynamic resolution
    input/         key bindings, keyboard + pointer-lock mouse
    game/          player controller (gameplay code grows here)
    ui/            settings / pause menu, benchmark results, styles
    debug/         perf overlay, frame stats, benchmark
    settings/      persisted user settings
shared/            code for both client and server
  config/          graphics presets and performance budgets
  util/            deterministic random
tests/             Vitest unit tests
docs/              design and planning docs
```

`server/` arrives in Phase 3 (Node.js + Colyseus).

## Open action items

- [x] Dell 3120 (2023 model): Chrome 158, WebGL2 hardware accelerated
- [ ] Dell 3100: `chrome://version`, `chrome://gpu`, and benchmark results
- [ ] Decide who owns client vs server
- [ ] Choose a license (until one is added, the code is "all rights reserved" even though the repo is public)
