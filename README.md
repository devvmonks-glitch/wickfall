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

TypeScript everywhere · Three.js (WebGL) · Vite · Node.js + Colyseus server · custom kinematic movement shared between client and server. See the proposal for why, and for the WebGL 1 fallback question on the Dell Chromebook 3120.

## Open action items

- [ ] Run `chrome://version` and `chrome://gpu` on the Dell 3100 and 3120; record results in `docs/test-devices.md`
- [ ] Decide who owns client vs server
- [ ] Choose a license (until one is added, the code is "all rights reserved" even though the repo is public)
