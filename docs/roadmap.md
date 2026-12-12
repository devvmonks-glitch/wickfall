# Roadmap

Assumes **5–10 hours per week each** (two developers). Total: roughly **12–14 months**. Dates slip; the "done when" gates don't.

| Phase | Est. duration | Done when… |
|---|---|---|
| 1. Concept | done | Wickfall chosen; proposal written |
| 2. Foundation | 5 weeks | Repo with CI; Vite build runs on the Dell 3100; test scene with 100 instanced objects; perf overlay shows FPS, draw calls, triangles, JS heap; Potato/Low/Medium/High presets switch live; input system with rebindable keys and pointer lock |
| 3. Multiplayer prototype | 7 weeks | 6 players on separate machines join a room by code; client prediction + interpolation; disconnect and 30 s reconnect work; 20 minutes at 150 ms simulated lag without desync errors |
| 4. Core gameplay | 10 weeks | Full loop playable: descend, explore, salvage, share flame, return, score; 5 outside testers finish a run and want another |
| 5. Content | 13 weeks | 3 district themes, 3 hazard types, 10 relics, audio, character animation; all within the performance budgets |
| 6. Polish | 6 weeks | Main/play/settings/pause menus, room browser, HUD, connection indicator, error messages, accessibility options, onboarding; new player starts a run in under 2 minutes |
| 7. Optimization | 5 weeks | **Measured** 1%-low ≥ 30 FPS on Potato on the Dell 3100 over a 15-minute session; all budgets met |
| 8. Test & release | 5 weeks | 8-player public test, ≥ 98% crash-free sessions; verified on ChromeOS, Windows, macOS, Linux (Chrome and Firefox) |

## Phase 2 first tasks

1. Record `chrome://version` and `chrome://gpu` for both Chromebooks in `docs/test-devices.md` — decides Three.js current vs. a WebGL 1 fallback.
2. Scaffold `client/`, `server/`, `shared/` with TypeScript + Vite + Colyseus.
3. Build the perf overlay before any gameplay.
