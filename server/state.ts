import { schema, t, type SchemaType } from '@colyseus/schema';

/**
 * Synchronized room state. Colyseus sends only changed fields (binary deltas) at the patch rate.
 * Client-side types live in shared/stateTypes.ts and must keep the same field names.
 */

export const Player = schema(
  {
    name: t.string().default('Diver'),
    colorIndex: t.uint8().default(0),
    x: t.float32().default(0),
    y: t.float32().default(0),
    z: t.float32().default(0),
    vy: t.float32().default(0),
    grounded: t.boolean().default(true),
    yaw: t.float32().default(0),
    oil: t.float32().default(100),
    downed: t.boolean().default(false),
    /** Relic id, or '' when empty-handed. */
    carrying: t.string().default(''),
    /** Session id of the teammate receiving this player's flame, or ''. */
    sharingWith: t.string().default(''),
    /** Last input sequence number the server applied (for client reconciliation). */
    lastSeq: t.uint32().default(0),
    connected: t.boolean().default(true),
    delivered: t.uint16().default(0),
  },
  'Player',
);
export type Player = SchemaType<typeof Player>;

export const Relic = schema(
  {
    x: t.float32().default(0),
    z: t.float32().default(0),
    value: t.uint8().default(10),
    carriedBy: t.string().default(''),
    delivered: t.boolean().default(false),
  },
  'Relic',
);
export type Relic = SchemaType<typeof Relic>;

export const OilCan = schema(
  {
    x: t.float32().default(0),
    z: t.float32().default(0),
    taken: t.boolean().default(false),
  },
  'OilCan',
);
export type OilCan = SchemaType<typeof OilCan>;

export const Gloom = schema(
  {
    x: t.float32().default(0),
    z: t.float32().default(0),
    fleeing: t.boolean().default(false),
  },
  'Gloom',
);
export type Gloom = SchemaType<typeof Gloom>;

export const GameState = schema(
  {
    phase: t.string().default('lobby'),
    seed: t.uint32().default(1),
    hostId: t.string().default(''),
    timeLeft: t.float32().default(0),
    haul: t.uint16().default(0),
    relicsDelivered: t.uint8().default(0),
    outcome: t.string().default(''),
    players: t.map(Player),
    relics: t.map(Relic),
    oilCans: t.map(OilCan),
    glooms: t.map(Gloom),
  },
  'GameState',
);
export type GameState = SchemaType<typeof GameState>;
