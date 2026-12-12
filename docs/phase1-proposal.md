# Phase 1 Proposal

Status: **Wickfall selected.** Nothing below has been benchmarked yet; all performance numbers are targets, not results. Hardware details marked *(verify)* need confirming on the real devices.

## 1. Target hardware

> **Correction (2026-12-11):** the original version of this section assumed the "3120" was the 2015 Dell Chromebook 11 3120 (Bay Trail, frozen Chrome). The real device reports board `nissa` and Chrome 158, which points to the **2023 Dell Chromebook 3120** (Intel Alder Lake-N). See `test-devices.md`. The WebGL 1 / old-Chrome worries no longer apply to it.

| | Dell Chromebook 3100 (2019) | Dell Chromebook 3120 (2023) *(model to verify)* |
|---|---|---|
| CPU | Celeron N4000/N4020, dual-core (Gemini Lake) | Intel N100/N200 class (Alder Lake-N) |
| GPU | Intel UHD Graphics 600 (12 EUs) | Intel UHD Graphics (Alder Lake-N), clearly stronger |
| RAM | 4 GB (some 8 GB) | 4 GB or 8 GB *(verify)* |
| Chrome | Not recorded yet | 158 (current) |

Implications:

- **The 3100 is now the weakest device and the real minimum target (30 FPS on Potato/Low).** Its Chrome version and WebGL 2 status still need recording.
- **Current Three.js is fine** on any Chromebook still receiving updates; WebGL 2 is required.
- **4 GB RAM** leaves roughly 500 MB–1 GB for the tab; keep budgets below anyway.
- **Fanless CPUs throttle** after minutes of load; benchmark for 10+ minutes.
- **Fill rate is the bottleneck**: render resolution and cheap materials matter more than triangle counts.
- **No WebGPU.** WebGL only.
- **Managed (school) devices** may block the site or WebSockets; outside our control.

## 2. Concepts (summary)

| Concept | Pitch | Networking | Est. time* |
|---|---|---|---|
| **Wickfall** ✅ | Co-op delve; lantern light is shared health/currency; split your flame to relight teammates | Low–med | 6–8 mo |
| Postmark | Social deduction delivery town; catch Forgers by auditing receipts and postmarks | Low | 5–7 mo |
| Hush Line | Co-op horror vs blind creature; communicating makes noise | Low–med | 6–9 mo |
| Driftmap | Unmapped terrain reshuffles; mapping a tile locks it | Medium | 8–10 mo |
| Rootbound | Hex territory control via spreading vines | Low–med | 5–6 mo |
| Tidebound | Shove arena with a tide cycle | Med–high | 3–5 mo |
| Updraft | Glider race/tag on thermals; your trail lifts followers | Medium | 4–6 mo |
| Tether Trials | Pairs joined by elastic rope | High | 7–9 mo |
| Relay | Teams build/cut radio tower chains | Medium | 6–8 mo |
| Rampart Rush | Build-then-siege voxel forts | Med–high | 8–10 mo |

*At 10–15 h/week each. At 5–10 h/week, see `roadmap.md`.

### Ranking (Fun 30%, Originality 20%, Performance 20%, Replayability 15%, Feasibility 15%)

| Rank | Concept | Fun | Orig | Perf | Replay | Feas | Score |
|---|---|---|---|---|---|---|---|
| 1 | Wickfall | 5 | 4 | 5 | 5 | 3 | 4.50 |
| 2 | Postmark | 4 | 5 | 5 | 4 | 4 | 4.40 |
| 3 | Hush Line | 5 | 5 | 5 | 4 | 2 | 4.40 |
| 4 | Driftmap | 4 | 5 | 4 | 5 | 2 | 4.05 |
| 5 | Rootbound | 3 | 4 | 5 | 4 | 4 | 3.90 |
| 6 | Tidebound | 4 | 3 | 4 | 3 | 5 | 3.80 |
| 7 | Updraft | 4 | 4 | 3 | 3 | 4 | 3.65 |
| 8 | Tether Trials | 5 | 3 | 4 | 3 | 2 | 3.65 |
| 9 | Relay | 3 | 4 | 4 | 4 | 3 | 3.55 |
| 10 | Rampart Rush | 4 | 3 | 3 | 4 | 2 | 3.30 |

Why Wickfall: darkness is both the mechanic and the performance trick; co-op avoids competitive lag-fairness problems; run-based structure makes content updates easy. Hush Line's noise mechanic can be added later as a Wickfall system.

## 3. Technology stack

| Layer | Choice | Reason |
|---|---|---|
| Language | TypeScript (client + server) | Shared simulation code, fewer bugs |
| Rendering | Three.js (current, WebGL 2) | Small, full control, large community |
| Build | Vite | Fast dev; default browser target is fine for updated Chromebooks |
| Server | Node.js + Colyseus | Rooms, private rooms/codes, matchmaking, reconnection, compact state sync built in |
| Movement data | Custom binary input messages over Colyseus | Schema sync isn't built for client prediction |
| Physics | Custom kinematic capsule vs simple colliders, shared client/server | Full engine is unnecessary CPU and download |
| Audio | Web Audio API | No library needed |
| Testing | Vitest, headless bot clients, in-game perf overlay | |

Rejected: Socket.IO (overhead, no game features), PlayCanvas (editor/platform lock-in), raw WebGL (too slow to develop), WebTransport/WebRTC (unreliable on old ChromeOS, more ops).

Known limitation: WebSockets are TCP, so packet loss causes head-of-line stalls. Mitigated with small frequent messages, a 100–150 ms interpolation buffer, and lag-tolerant co-op design.

Planned layout:
```
client/   render/ input/ audio/ ui/ net/ debug/
shared/   sim/ protocol/ config/
server/   rooms/ validation/ ratelimit/
assets/   models/ textures/ audio/
tests/    docs/
```

## 4. Performance budgets (targets)

| Budget | Potato | Low | Medium | High |
|---|---|---|---|---|
| Target FPS | 30 | 30–60 | 60 | 60 |
| Render scale | 0.5–0.6 | 0.75 | 1.0 | 1.0 (DPR cap 1.5) |
| Draw calls | ≤ 50 | ≤ 100 | ≤ 150 | ≤ 250 |
| Visible triangles | ≤ 30k | ≤ 75k | ≤ 150k | ≤ 300k |
| Texture memory | ≤ 16 MB | ≤ 32 MB | ≤ 64 MB | ≤ 96 MB |
| Dynamic lights | 1 | 2 | 4 | 6 |
| Shadows | none | blob | blob | 1 low-res map |
| Draw distance | 20 m | 35 m | 50 m | 70 m |

Global: game logic ≤ 5 ms/frame and render submit ≤ 8 ms at 30 FPS; JS heap ≤ 120 MB steady, tab ≤ 350 MB; no per-frame allocations; ≤ 3 MB gzipped to menu, ≤ 10 MB total; menu in ≤ 5 s on the 3100 at 10 Mbps; client upload ≤ 3 KB/s, download ≤ 16 KB/s (6–8 players, 20 Hz snapshots); p99 frame time ≤ 1.5× target.

Art direction: low-poly, one shared 256×256 palette texture + vertex colors (batches well), baked lighting/AO in vertex colors, heavy colored fog, warm lantern light vs cold blue-green dark, strong silhouettes. Optional cheap PS1-style dither shader.

## 5. Hosting (prices approximate — verify before buying)

- Frontend: Cloudflare Pages / Netlify / GitHub Pages — free, HTTPS.
- Backend: static hosting **cannot** run the game server; it needs a persistent process holding WebSockets. Free tiers that sleep break live rooms.

| Stage | Setup | ~Monthly |
|---|---|---|
| Dev | Local server + tunnel | $0 |
| Beta | 1 small VPS (Hetzner, DigitalOcean, Railway) | $5–10 |
| Launch | 1–2 × 2 vCPU VPS + domain | $15–40 |

16 KB/s per player ≈ 58 MB per player-hour; 100 player-hours/day ≈ 175 GB/month — within typical VPS allowances. Serve `wss://` on port 443. Secrets only in server environment variables.

## 6. Risks

| Risk | Mitigation |
|---|---|
| 3100 underperforms or lacks WebGL 2 | Record `chrome://gpu`; benchmark the Phase 2 test scene on it first |
| Managed devices block site/WebSockets | wss on 443, same domain |
| Thermal throttling | Long benchmarks; frame-time-driven resolution scaling |
| TCP lag spikes | Interpolation buffer, small messages |
| Background tabs pause rAF | Server keeps simulating; resync on return |
| Audio autoplay policy | Unlock audio on first menu click |
| Trackpad aiming | Pointer Lock, separate sensitivity, keyboard-turn option |
| Cheating | Server-authoritative; input-only clients; speed/position checks; rate limits |
| Scope creep | Phase gates; backlog for ideas |
| Art time sink | Palette texture, Blender low-poly kit, style guide |

## 7. Responsibilities

To be decided. Suggested split: one owns client (rendering, art pipeline, UI, audio, input, perf overlay, Chromebook testing), the other owns server and simulation (Colyseus rooms, protocol, validation, rate limiting, `shared/sim`, bot load tests, deployment). `shared/sim` has one owner; the other reviews.
