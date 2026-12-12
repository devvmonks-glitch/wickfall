# Wickfall

An original co-op 3D multiplayer browser game, built to run on low-end Chromebooks.

2–6 players descend from a raft into a procedurally generated sunken city. Every player carries a lantern that burns oil: light is your health, your map and your currency. You can split your flame to relight a teammate, at a cost to your own. Salvage relics, get back to the raft before the dark takes you.

## Status

**Phase 1 — Concept selection: done (Wickfall chosen).**
**Phase 2 — Technical foundation: not started.** There is no game code yet.

| Doc | What's in it |
|---|---|
| [docs/phase1-proposal.md](docs/phase1-proposal.md) | Hardware analysis, all 10 concepts, ranking, tech stack, performance budgets, hosting costs, risks |
| [docs/roadmap.md](docs/roadmap.md) | Phases with measurable "done when" criteria |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Git workflow and conventions for the two of us |

## Planned stack

TypeScript everywhere · Three.js (WebGL 2) · Vite · Node.js + Colyseus server · custom kinematic movement shared between client and server. See the proposal for why.

## Open action items

- [x] `chrome://version` for the Dell 3120 (2023 model, Chrome 158) — see [docs/test-devices.md](docs/test-devices.md)
- [x] `chrome://gpu` for the 3120: WebGL2 hardware accelerated
- [ ] `chrome://version` and `chrome://gpu` for the Dell 3100
- [ ] Decide who owns client vs server
- [ ] Choose a license (until one is added, the code is "all rights reserved" even though the repo is public)
