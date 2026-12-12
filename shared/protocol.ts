/** Network protocol shared by client and server. */

export const ROOM_NAME = 'wickfall';
export const MAX_PLAYERS = 6;
export const DEFAULT_SERVER_PORT = 2567;
export const RECONNECT_SECONDS = 30;

export const Msg = {
  /** client -> server: InputMessage, one per fixed tick */
  Input: 'input',
  /** client -> server: no payload; context action (pick up, drop, refill, ring bell) */
  Interact: 'interact',
  /** client -> server: host starts a run */
  Start: 'start',
  /** server -> clients: GameEvent */
  Event: 'event',
  /** server -> one client: string notice */
  Notice: 'notice',
} as const;

export interface InputMessage {
  seq: number;
  mx: number;
  mz: number;
  yaw: number;
  sprint: boolean;
  jump: boolean;
  /** Holding the share-flame key. */
  share: boolean;
}

export interface JoinOptions {
  name: string;
  colorIndex: number;
  /** Only used when creating a room. */
  private?: boolean;
}

export type Phase = 'lobby' | 'run' | 'results';
export type Outcome = '' | 'escaped' | 'tide' | 'lost';

export type GameEvent =
  | { type: 'pickup'; player: string }
  | { type: 'drop'; player: string }
  | { type: 'deposit'; player: string; value: number }
  | { type: 'refill'; player: string }
  | { type: 'hit'; player: string }
  | { type: 'downed'; player: string }
  | { type: 'revived'; player: string; by: string }
  | { type: 'runStart' }
  | { type: 'runEnd'; outcome: Outcome };

export interface RoomListing {
  roomId: string;
  clients: number;
  maxClients: number;
  metadata: RoomMetadata | null;
}

export interface RoomMetadata {
  hostName: string;
  phase: Phase;
}

/** Lantern-friendly palette; players pick by index so the server can validate it. */
export const PLAYER_COLORS: readonly number[] = [
  0xffb45a, // amber
  0x7fe0d0, // seafoam
  0xff7a8a, // coral
  0xb79cff, // lilac
  0x9fe07f, // moss
  0x6fb6ff, // tide blue
];

export function sanitizeName(raw: unknown): string {
  const text = typeof raw === 'string' ? raw : '';
  // Drop control characters, collapse whitespace, cap length.
  const cleaned = text.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16);
  return cleaned || 'Diver';
}

export function sanitizeColorIndex(raw: unknown): number {
  return typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw < PLAYER_COLORS.length ? raw : 0;
}
