import type { Outcome, Phase } from './protocol';

/**
 * Read-only shape of the synchronized room state, as the client sees it.
 * Must match the schema in server/state.ts (a test checks the field names).
 */

export interface PlayerView {
  name: string;
  colorIndex: number;
  x: number;
  y: number;
  z: number;
  vy: number;
  grounded: boolean;
  yaw: number;
  oil: number;
  downed: boolean;
  carrying: string;
  sharingWith: string;
  lastSeq: number;
  connected: boolean;
  delivered: number;
}

export interface RelicView {
  x: number;
  z: number;
  value: number;
  carriedBy: string;
  delivered: boolean;
}

export interface OilCanView {
  x: number;
  z: number;
  taken: boolean;
}

export interface GloomView {
  x: number;
  z: number;
  fleeing: boolean;
}

export interface MapLike<V> {
  get(key: string): V | undefined;
  forEach(fn: (value: V, key: string) => void): void;
  readonly size: number;
}

export interface GameStateView {
  phase: Phase;
  seed: number;
  hostId: string;
  timeLeft: number;
  haul: number;
  relicsDelivered: number;
  outcome: Outcome;
  players: MapLike<PlayerView>;
  relics: MapLike<RelicView>;
  oilCans: MapLike<OilCanView>;
  glooms: MapLike<GloomView>;
}
