import { mulberry32 } from '../util/random';
import { RULES } from './rules';
import { WORLD_RADIUS, groundHeight } from './terrain';

/**
 * Deterministic district layout from a seed. The server sends only the seed; both sides build
 * the same ruins, colliders and item spots from it.
 */

export const PropKind = {
  Pillar: 0,
  Block: 1,
  FallenColumn: 2,
} as const;
export type PropKind = (typeof PropKind)[keyof typeof PropKind];

export interface Prop {
  kind: PropKind;
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale: number;
  /** Extra vertical scale for pillars (broken heights). */
  height: number;
  tiltX: number;
  tiltZ: number;
  /** 0..1, picks a stone color. */
  shade: number;
}

export interface Collider {
  x: number;
  z: number;
  r: number;
}

export interface Spot {
  x: number;
  z: number;
}

export interface RelicSpot extends Spot {
  value: number;
}

export interface WorldLayout {
  seed: number;
  props: Prop[];
  colliders: Collider[];
  relics: RelicSpot[];
  oilCans: Spot[];
  /** Spatial hash: cell key -> collider indices. */
  grid: Map<number, number[]>;
}

const CELL = 4;
const MAX_COLLIDER_RADIUS = 1.2;
const LOT_SPACING = 12;
const RELIC_COUNT = 24;
const OIL_CAN_COUNT = 16;

export function cellKey(cx: number, cz: number): number {
  return (cx + 512) * 1024 + (cz + 512);
}

export function generateWorld(seed: number): WorldLayout {
  const rand = mulberry32(seed);
  const props: Prop[] = [];
  const colliders: Collider[] = [];

  // City lots on a jittered grid; the gaps between lots read as streets.
  const lots = Math.ceil(WORLD_RADIUS / LOT_SPACING);
  for (let i = -lots; i <= lots; i++) {
    for (let j = -lots; j <= lots; j++) {
      const lx = i * LOT_SPACING + (rand() - 0.5) * 3;
      const lz = j * LOT_SPACING + (rand() - 0.5) * 3;
      const d = Math.hypot(lx, lz);
      if (d < 12 || d > WORLD_RADIUS - 4) continue; // keep the raft clear and stay inside
      if (rand() < 0.15) continue; // open plaza
      const count = 3 + Math.floor(rand() * 6);
      for (let k = 0; k < count; k++) {
        const x = lx + (rand() - 0.5) * 8;
        const z = lz + (rand() - 0.5) * 8;
        const roll = rand();
        const kind = roll < 0.45 ? PropKind.Pillar : roll < 0.8 ? PropKind.Block : PropKind.FallenColumn;
        const scale = 0.7 + rand() * 0.7;
        const prop: Prop = {
          kind,
          x,
          y: groundHeight(x, z) - 0.1,
          z,
          rotY: rand() * Math.PI * 2,
          scale,
          height: kind === PropKind.Pillar ? 0.6 + rand() * 0.8 : 1,
          tiltX: kind === PropKind.Pillar ? (rand() - 0.5) * 0.15 : 0,
          tiltZ: kind === PropKind.Pillar ? (rand() - 0.5) * 0.15 : 0,
          shade: rand(),
        };
        props.push(prop);
        addColliders(prop, colliders);
      }
    }
  }

  const grid = buildGrid(colliders);
  const layout: WorldLayout = { seed, props, colliders, relics: [], oilCans: [], grid };

  // Relics: further from the raft = more valuable (risk vs reward).
  for (let tries = 0; layout.relics.length < RELIC_COUNT && tries < 5000; tries++) {
    const angle = rand() * Math.PI * 2;
    const dist = 15 + Math.sqrt(rand()) * (WORLD_RADIUS - 20);
    const x = Math.cos(angle) * dist;
    const z = Math.sin(angle) * dist;
    if (!isClear(layout, x, z, 1)) continue;
    if (layout.relics.some((r) => Math.hypot(r.x - x, r.z - z) < 6)) continue;
    const value = Math.round(10 + (dist / WORLD_RADIUS) * 40 + rand() * 10);
    layout.relics.push({ x, z, value });
  }

  for (let tries = 0; layout.oilCans.length < OIL_CAN_COUNT && tries < 5000; tries++) {
    const angle = rand() * Math.PI * 2;
    const dist = 10 + rand() * (WORLD_RADIUS - 14);
    const x = Math.cos(angle) * dist;
    const z = Math.sin(angle) * dist;
    if (!isClear(layout, x, z, 0.8)) continue;
    if (layout.oilCans.some((o) => Math.hypot(o.x - x, o.z - z) < 8)) continue;
    layout.oilCans.push({ x, z });
  }

  return layout;
}

function addColliders(p: Prop, out: Collider[]): void {
  const s = p.scale;
  const cos = Math.cos(p.rotY);
  const sin = Math.sin(p.rotY);
  // Offsets along the prop's local X axis, rotated into the world.
  const along = (offset: number, r: number) =>
    out.push({ x: p.x + cos * offset, z: p.z - sin * offset, r });
  switch (p.kind) {
    case PropKind.Pillar:
      out.push({ x: p.x, z: p.z, r: 0.55 * s });
      break;
    case PropKind.Block:
      along(-0.5 * s, 0.7 * s);
      along(0.5 * s, 0.7 * s);
      break;
    case PropKind.FallenColumn:
      along(-1.4 * s, 0.5 * s);
      along(0, 0.5 * s);
      along(1.4 * s, 0.5 * s);
      break;
  }
}

function buildGrid(colliders: Collider[]): Map<number, number[]> {
  const grid = new Map<number, number[]>();
  colliders.forEach((c, index) => {
    const minX = Math.floor((c.x - c.r) / CELL);
    const maxX = Math.floor((c.x + c.r) / CELL);
    const minZ = Math.floor((c.z - c.r) / CELL);
    const maxZ = Math.floor((c.z + c.r) / CELL);
    for (let cx = minX; cx <= maxX; cx++) {
      for (let cz = minZ; cz <= maxZ; cz++) {
        const key = cellKey(cx, cz);
        let list = grid.get(key);
        if (!list) grid.set(key, (list = []));
        list.push(index);
      }
    }
  });
  return grid;
}

/** True when a circle at (x, z) with `radius` overlaps no collider and lies inside the district. */
export function isClear(world: WorldLayout, x: number, z: number, radius: number): boolean {
  if (Math.hypot(x, z) > WORLD_RADIUS - radius) return false;
  let clear = true;
  forEachNearbyCollider(world, x, z, radius, (c) => {
    if (Math.hypot(c.x - x, c.z - z) < c.r + radius) clear = false;
  });
  return clear;
}

export function forEachNearbyCollider(
  world: WorldLayout,
  x: number,
  z: number,
  radius: number,
  fn: (c: Collider) => void,
): void {
  const reach = radius + MAX_COLLIDER_RADIUS;
  const minX = Math.floor((x - reach) / CELL);
  const maxX = Math.floor((x + reach) / CELL);
  const minZ = Math.floor((z - reach) / CELL);
  const maxZ = Math.floor((z + reach) / CELL);
  for (let cx = minX; cx <= maxX; cx++) {
    for (let cz = minZ; cz <= maxZ; cz++) {
      const list = world.grid.get(cellKey(cx, cz));
      if (!list) continue;
      for (const index of list) fn(world.colliders[index]);
    }
  }
}

export interface Position2 {
  x: number;
  z: number;
}

/**
 * Pushes a circle out of colliders and back inside the district. Mutates `pos`.
 * A collider spanning several cells may be visited twice; pushing twice is harmless.
 */
export function resolveCollisions(world: WorldLayout, pos: Position2, radius: number): void {
  for (let iteration = 0; iteration < 2; iteration++) {
    forEachNearbyCollider(world, pos.x, pos.z, radius, (c) => {
      const dx = pos.x - c.x;
      const dz = pos.z - c.z;
      const min = c.r + radius;
      const d2 = dx * dx + dz * dz;
      if (d2 >= min * min) return;
      const d = Math.sqrt(d2);
      if (d < 1e-6) {
        pos.x += min;
        return;
      }
      const push = (min - d) / d;
      pos.x += dx * push;
      pos.z += dz * push;
    });
  }
  const limit = WORLD_RADIUS - 1;
  const d = Math.hypot(pos.x, pos.z);
  if (d > limit) {
    pos.x *= limit / d;
    pos.z *= limit / d;
  }
}

/** Spawn points in a ring on the raft. */
export function raftSpawn(index: number): Spot {
  const angle = (index / 6) * Math.PI * 2;
  const r = RULES.raftRadius * 0.55;
  return { x: Math.cos(angle) * r, z: Math.sin(angle) * r };
}
