import { Client, type Room } from '@colyseus/sdk';
import {
  DEFAULT_SERVER_PORT,
  Msg,
  ROOM_NAME,
  type GameEvent,
  type InputMessage,
  type JoinOptions,
  type RoomListing,
} from '@shared/protocol';
import type { GameStateView } from '@shared/stateTypes';

export type ConnectionStatus = 'offline' | 'connecting' | 'connected' | 'reconnecting';

/**
 * Server address. Set VITE_SERVER_URL at build time for production (e.g. https://wickfall-server.example.com).
 * In development it defaults to the same host as the page on port 2567, so a Chromebook opening
 * the dev server over Wi-Fi reaches the game server on the same computer.
 */
export function serverHttpUrl(): string {
  const configured = import.meta.env.VITE_SERVER_URL as string | undefined;
  if (configured) return configured.replace(/\/$/, '');
  const protocol = location.protocol === 'https:' ? 'https:' : 'http:';
  return `${protocol}//${location.hostname}:${DEFAULT_SERVER_PORT}`;
}

const RECONNECT_TOKEN_KEY = 'wickfall.reconnect';

export interface NetworkListeners {
  onStatus(status: ConnectionStatus): void;
  onEvent(event: GameEvent): void;
  onNotice(text: string): void;
  /** Room ended for good (left, kicked, reconnection failed). */
  onLeft(reason: string): void;
  /** A state patch arrived. */
  onState(): void;
}

/** Owns the Colyseus client and the current room. */
export class Network {
  private readonly client = new Client(serverHttpUrl());
  room: Room<any, GameStateView> | null = null;
  status: ConnectionStatus = 'offline';
  pingMs = 0;
  private pingTimer = 0;
  private leaving = false;

  constructor(private readonly listeners: NetworkListeners) {}

  get state(): GameStateView | null {
    return this.room ? this.room.state : null;
  }

  get sessionId(): string {
    return this.room?.sessionId ?? '';
  }

  quickPlay(options: JoinOptions): Promise<void> {
    return this.connect(() => this.client.joinOrCreate<GameStateView>(ROOM_NAME, options));
  }

  createRoom(options: JoinOptions): Promise<void> {
    return this.connect(() => this.client.create<GameStateView>(ROOM_NAME, options));
  }

  joinByCode(code: string, options: JoinOptions): Promise<void> {
    return this.connect(() => this.client.joinById<GameStateView>(code.trim(), options));
  }

  /** Rejoins the room this tab was in before a reload, if the server still holds the seat. */
  async resumeIfPossible(): Promise<boolean> {
    const token = sessionStorage.getItem(RECONNECT_TOKEN_KEY);
    if (!token) return false;
    try {
      await this.connect(() => this.client.reconnect<GameStateView>(token));
      return true;
    } catch {
      sessionStorage.removeItem(RECONNECT_TOKEN_KEY);
      return false;
    }
  }

  async listRooms(): Promise<RoomListing[]> {
    const response = await fetch(`${serverHttpUrl()}/rooms`);
    if (!response.ok) throw new Error(`Server answered ${response.status}`);
    return (await response.json()) as RoomListing[];
  }

  sendInput(input: InputMessage): void {
    if (this.status === 'connected') this.room?.send(Msg.Input, input);
  }

  sendInteract(): void {
    if (this.status === 'connected') this.room?.send(Msg.Interact);
  }

  sendStart(): void {
    this.room?.send(Msg.Start);
  }

  async leave(): Promise<void> {
    if (!this.room) return;
    this.leaving = true;
    sessionStorage.removeItem(RECONNECT_TOKEN_KEY);
    try {
      await this.room.leave(true);
    } catch {
      // Already gone; onLeave cleanup below still runs.
    }
  }

  private async connect(join: () => Promise<Room<any, GameStateView>>): Promise<void> {
    if (this.room) await this.leave();
    this.setStatus('connecting');
    let room: Room<any, GameStateView>;
    try {
      room = await join();
    } catch (error) {
      this.setStatus('offline');
      throw new Error(friendlyError(error));
    }
    this.room = room;
    this.leaving = false;
    sessionStorage.setItem(RECONNECT_TOKEN_KEY, room.reconnectionToken);

    room.onStateChange(() => this.listeners.onState());
    room.onMessage(Msg.Event, (event: GameEvent) => this.listeners.onEvent(event));
    room.onMessage(Msg.Notice, (text: string) => this.listeners.onNotice(text));
    room.onDrop(() => this.setStatus('reconnecting'));
    room.onReconnect(() => {
      sessionStorage.setItem(RECONNECT_TOKEN_KEY, room.reconnectionToken);
      this.setStatus('connected');
    });
    room.onLeave((code: number) => {
      const wasLeaving = this.leaving;
      this.room = null;
      this.leaving = false;
      window.clearInterval(this.pingTimer);
      sessionStorage.removeItem(RECONNECT_TOKEN_KEY);
      this.setStatus('offline');
      this.listeners.onLeft(wasLeaving ? '' : `Disconnected from the room (code ${code}).`);
    });
    room.onError((code: number, message?: string) => {
      this.listeners.onNotice(`Server error ${code}${message ? `: ${message}` : ''}`);
    });

    window.clearInterval(this.pingTimer);
    this.pingTimer = window.setInterval(() => {
      if (this.status === 'connected') this.room?.ping((ms) => (this.pingMs = ms));
    }, 2000);
    this.setStatus('connected');
  }

  private setStatus(status: ConnectionStatus): void {
    this.status = status;
    this.listeners.onStatus(status);
  }
}

function friendlyError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (/failed to fetch|networkerror|ECONNREFUSED/i.test(message)) {
    return `Can't reach the game server at ${serverHttpUrl()}. Is it running?`;
  }
  if (/not found|invalid/i.test(message)) return 'No room with that code. Check it and try again.';
  if (/full|locked/i.test(message)) return 'That room is full.';
  return message || 'Could not join.';
}
