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

## Phase 2 checklist

- [x] Device check on the 3120 (Chrome 158, WebGL2 hardware accelerated)
- [x] TypeScript + Vite + Three.js project; `client/`, `shared/`, `tests/`
- [x] CI: typecheck, tests, build on every push/PR
- [x] Test scene: 600 instanced ruins in 16 culled chunks, fog, dynamic lights
- [x] Perf overlay: FPS, 1% low, frame time, CPU, draw calls, triangles, JS heap, resolution, budgets
- [x] Potato/Low/Medium/High presets switch live; render distance, FPS cap, dynamic resolution
- [x] Input: rebindable keys (saved), pointer lock, sensitivity, invert Y, keyboard turning
- [x] Benchmark mode with copyable results
- [ ] **Benchmark recorded on the Dell 3100** (Potato and Low) — the remaining gate for Phase 2
- [ ] `server/` scaffold (moved to the start of Phase 3, where it's first needed)
