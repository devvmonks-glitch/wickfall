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

## Progress

Per the decision to build the game directly instead of benchmarking first, phases 2–4 were collapsed into a playable prototype. Performance is checked by playing on the Chromebooks with the stats overlay (`` ` ``) rather than a separate benchmark tool.

Done:

- [x] Device check on the 3120 (Chrome 158, WebGL2 hardware accelerated)
- [x] TypeScript + Vite + Three.js client; CI (typecheck, tests, build)
- [x] Perf overlay; Potato/Low/Medium/High presets switch live; dynamic resolution
- [x] Input: rebindable keys (saved), pointer lock, sensitivity, invert Y, keyboard turning
- [x] Authoritative Colyseus server at 30 ticks/s; input validation and rate limiting
- [x] Rooms: quick play, public/private rooms, join by code, public room list, host starts the dive
- [x] Client prediction + reconciliation; interpolation of other players and glooms
- [x] Reconnection (automatic on drop; page reload rejoins)
- [x] Core loop: oil, relics, carrying, deposits, oil cans, flame sharing and revives, glooms, bell to escape, tide timer, results
- [x] Main menu, lobby, HUD (oil, timer, haul, compass, team, prompts, toasts, ping), pause, results, settings with volume
- [x] Synthesized sound effects
- [x] Unit tests for world generation, movement, interpolation and every game rule

Next:

- [ ] Play full dives with 2+ real people on separate machines; tune `shared/sim/rules.ts`
- [ ] Check FPS on Potato/Low on the Dell 3100 and 3120 during a real dive
- [ ] Simulated-lag test (150 ms) and a 6-player test
- [ ] Host the server so you can play outside one Wi-Fi network
- [ ] Phase 5 content: more district themes, hazards and relic types, character animation
