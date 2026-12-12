// A test crewmate. Joins a room through the real client SDK and protocol, then fetches relics:
// walk to the nearest one, pick it up, carry it to the raft, repeat. Shares flame with a
// collapsed teammate it passes. Handy for testing alone.
//
//   npm run bot                 joins (or creates) a public room
//   npm run bot -- <room code>  joins that room
//   SERVER_URL=http://host:2567 npm run bot -- <code>
import { Client } from '@colyseus/sdk';
import { DEFAULT_SERVER_PORT, Msg, ROOM_NAME, type InputMessage } from '../shared/protocol';
import { RULES } from '../shared/sim/rules';
import type { GameStateView } from '../shared/stateTypes';

const code = process.argv[2];
const url = process.env.SERVER_URL ?? `http://localhost:${DEFAULT_SERVER_PORT}`;
const client = new Client(url);
const options = { name: `Bot ${Math.floor(Math.random() * 90 + 10)}`, colorIndex: Math.floor(Math.random() * 6) };
const room = code
  ? await client.joinById<GameStateView>(code, options)
  : await client.joinOrCreate<GameStateView>(ROOM_NAME, options);
console.log(`${options.name} joined room ${room.roomId} on ${url}`);

let seq = 0;
let interactCooldown = 0;
let lastPhase = '';
let stuckTicks = 0;
let lastPos = { x: 0, z: 0 };
let detour = 0;

room.onMessage(Msg.Event, (e: { type: string }) => {
  if (e.type === 'runEnd' || e.type === 'deposit') console.log('event', JSON.stringify(e));
});
room.onMessage(Msg.Notice, (text: string) => console.log('notice', text));
room.onLeave((c: number) => {
  console.log('left', c);
  process.exit(0);
});

setInterval(() => {
  const s = room.state;
  const me = s?.players?.get(room.sessionId);
  if (!s || !me) return;
  if (s.phase !== lastPhase) {
    lastPhase = s.phase;
    console.log(`phase ${s.phase} haul ${s.haul}`);
  }
  const input: InputMessage = { seq: ++seq, mx: 0, mz: 0, yaw: me.yaw, sprint: false, jump: false, share: false };
  if (s.phase === 'run' && !me.downed) {
    let tx = 0;
    let tz = 0;
    let wantInteract = false;
    let downedMate = '';
    s.players.forEach((p, id) => {
      if (id !== room.sessionId && p.downed && Math.hypot(p.x - me.x, p.z - me.z) < 12) downedMate = id;
    });
    if (downedMate) {
      const p = s.players.get(downedMate)!;
      tx = p.x;
      tz = p.z;
      input.share = Math.hypot(p.x - me.x, p.z - me.z) < RULES.shareRange * 0.8;
    } else if (!me.carrying) {
      let best = Infinity;
      s.relics.forEach((r) => {
        if (r.delivered || r.carriedBy) return;
        const d = Math.hypot(r.x - me.x, r.z - me.z);
        if (d < best) {
          best = d;
          tx = r.x;
          tz = r.z;
        }
      });
      wantInteract = best < RULES.interactRange * 0.8;
    }
    const dx = tx - me.x;
    const dz = tz - me.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.6 && !input.share) {
      input.yaw = Math.atan2(-dx, -dz) + (detour > 0 ? 1.2 : 0);
      input.mz = 1;
    }
    // Crude unsticking: if we haven't moved, sidestep for a moment.
    stuckTicks = Math.hypot(me.x - lastPos.x, me.z - lastPos.z) < 0.02 && input.mz ? stuckTicks + 1 : 0;
    if (stuckTicks > 10) detour = 25;
    if (detour > 0) detour--;
    lastPos = { x: me.x, z: me.z };
    if (wantInteract && interactCooldown <= 0) {
      room.send(Msg.Interact);
      interactCooldown = 15;
    }
  }
  interactCooldown--;
  room.send(Msg.Input, input);
}, 1000 / 30);
