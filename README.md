# Wickfall

An original co-op 3D multiplayer browser game, built to run on low-end Chromebooks.

2–6 players descend from a raft into a procedurally generated sunken city. Every player carries a lantern that burns oil: light is your health, your map and your currency. You can split your flame to relight a teammate, at a cost to your own. Salvage relics, get back to the raft before the dark takes you.

## Status

- **Phase 1 — Concept:** done (Wickfall chosen).
- **Phase 2/3 — Playable multiplayer prototype:** the core loop works end to end: rooms, a full dive, results. Art, sound and balance are first-pass. The benchmark tool was dropped; the in-game stats overlay (`` ` ``) remains.

| Doc | What's in it |
|---|---|
| [docs/phase1-proposal.md](docs/phase1-proposal.md) | Hardware analysis, all 10 concepts, ranking, tech stack, performance budgets, hosting, risks |
| [docs/roadmap.md](docs/roadmap.md) | Phases with measurable "done when" criteria |
| [docs/test-devices.md](docs/test-devices.md) | Recorded device info |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Git workflow and conventions |

## How to play

A dive lasts 8 minutes. Your lantern burns oil: if it runs dry you collapse.

- Find golden relics in the dark ruins and carry them back to the raft. Relics further out are worth more. Carrying slows you down.
- Hold **F** next to a teammate to pour your oil into their lantern. That is how you revive a collapsed friend.
- Drink red oil cans with **E**. Standing on the raft slowly refills your lantern.
- Glooms (shadows with glowing eyes) keep away from well-fed lanterns. Below a threshold of oil (25 at the start, rising to 60 near the end) they charge and drain 25 oil on contact.
- Ring the bell on the raft (**E** in the middle) once everyone still standing is aboard: you escape with the whole haul.
- If the tide comes in, you keep the haul only if someone standing is on the raft. If everyone collapses, the haul is lost.

## Setup

Needs [Node.js](https://nodejs.org/) 20 or newer (developed on 24) and Git.

```sh
git clone https://github.com/devvmonks-glitch/wickfall.git
cd wickfall
npm install
npm run dev
```

`npm run dev` starts both the game server (port 2567) and the client (port 5173). Open the `Local:` URL it prints (http://localhost:5173), enter a name and press **Quick play** or **Create room**. Friends join with the room code or from the public room list.

Playing alone? Run `npm run bot -- <room code>` in a second terminal to add a test crewmate that fetches relics.

### Playing on a Chromebook / other computers on your Wi-Fi

`npm run dev` also prints a `Network:` URL like `http://192.168.1.20:5173`. Open it on any device on the **same Wi-Fi**. The client automatically connects to the game server on the same computer (port 2567). Windows may ask to allow Node.js through the firewall the first time: allow it on private networks. Some school networks block device-to-device traffic; use home Wi-Fi.

Playing over the internet needs the server hosted somewhere (see Hosting in the Phase 1 proposal). Build the client with `VITE_SERVER_URL=https://your-server npm run build`.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Game server + client with hot reload |
| `npm run dev:server` / `npm run dev:client` | Just one of them |
| `npm start` | Game server only, no file watching (production-style) |
| `npm run bot -- <code>` | Add a test bot to a room |
| `npm test` | Unit tests (Vitest) |
| `npm run typecheck` | TypeScript check |
| `npm run build` | Production client build into `dist/` |
| `npm run preview` | Serve the production client build |

CI runs typecheck, tests and build on every push and pull request.

## Controls

| | |
|---|---|
| Capture mouse / resume | Click the game, or **Resume** |
| Pause, crew menu, settings | Esc |
| Move | W A S D |
| Sprint / jump | Left Shift / Space (sprinting burns oil faster) |
| Interact: pick up / drop relic, drink oil, ring bell | E |
| Share your flame (hold) | F |
| Turn without a mouse (trackpad-friendly) | Arrow keys |
| Toggle performance stats | `` ` `` (backquote). Not F3: Chromebook top-row keys are browser keys |

All keys can be rebound in Settings. Settings, name and lantern color are saved in the browser.

## How it works

- **Server-authoritative.** The server (`server/`, Colyseus) runs the whole game at 30 ticks/s: movement, oil, relics, glooms, win/lose. Clients only send inputs (move direction, facing, sprint, jump, share) and "interact". The server validates every input, applies at most one per tick per player (so sending more doesn't make you faster) and clamps movement. Scores, oil and positions can't be faked by a modified client.
- **Prediction and reconciliation.** Your own movement runs immediately on your computer with the exact same code the server uses (`shared/sim/`). When the server's answer arrives, the client rewinds to it, replays inputs the server hasn't processed yet, and smooths out any difference.
- **Interpolation.** Other players and glooms are drawn about 110 ms in the past, blending between server snapshots (20 per second).
- **Seeded world.** The map is generated from a seed by `shared/sim/world.ts`; the server only sends the seed, and client and server build identical ruins and colliders.
- **Reconnection.** If your connection drops, the server holds your place for 30 seconds and the client reconnects automatically. Reloading the tab also rejoins the same room.
- **Performance.** Ruins are instanced and split into culled chunks; the fog closes in with your lantern, which also hides (and skips drawing) distant chunks. Real lights for other players are limited by preset (0 on Potato). Sounds are synthesized with Web Audio, so there are no audio files.

## Project layout

```
client/              browser game (Vite root)
  src/
    App.ts           ties everything together: screens, game loop, input → network
    net/             Colyseus connection, prediction, interpolation
    render/          renderer, world (ruins/raft), entities (players, relics, glooms)
    input/           key bindings, keyboard + pointer-lock mouse
    audio/           synthesized sound effects
    ui/              menus, lobby, HUD, settings, styles
    debug/           perf overlay, frame stats
    settings/        persisted user settings
server/              game server (Node.js + Colyseus)
  index.ts           HTTP + WebSocket server, /health and /rooms endpoints
  WickfallRoom.ts    room lifecycle, messages, reconnection
  game.ts            all game rules
  state.ts           synchronized state schema
shared/              code used by both
  sim/               rules and tuning numbers, terrain, world generation, movement
  protocol.ts        message types, limits, name sanitizing
  stateTypes.ts      client view of the state schema
scripts/             dev runner, test bot
tests/               Vitest unit tests
docs/                design and planning docs
```

Tuning numbers (oil drain, speeds, run length, gloom behaviour) are all in `shared/sim/rules.ts`.

## Open action items

- [x] Dell 3120 (2023 model): Chrome 158, WebGL2 hardware accelerated
- [ ] Dell 3100: `chrome://version` and `chrome://gpu`, and how the game plays on Potato/Low
- [ ] Decide who owns client vs server
- [ ] Play a full dive together and adjust `shared/sim/rules.ts`
- [ ] Choose a license (until one is added, the code is "all rights reserved" even though the repo is public)
