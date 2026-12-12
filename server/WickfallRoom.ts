import { Room, type Client } from '@colyseus/core';
import {
  MAX_PLAYERS,
  Msg,
  RECONNECT_SECONDS,
  sanitizeColorIndex,
  sanitizeName,
  type JoinOptions,
  type RoomMetadata,
} from '../shared/protocol';
import { RULES } from '../shared/sim/rules';
import { Game } from './game';
import { GameState } from './state';

function randomSeed(): number {
  return (Math.random() * 0xffffffff) >>> 0;
}

/**
 * One co-op crew. The room is a thin adapter: it validates who may do what and forwards to Game,
 * which owns the rules. State is authoritative here; clients only send inputs.
 */
export class WickfallRoom extends Room<{ state: GameState; metadata: RoomMetadata }> {
  maxClients = MAX_PLAYERS;
  // Inputs arrive at 30/s plus a few one-off messages; anything far above that is abuse.
  maxMessagesPerSecond = 60;
  private game!: Game;

  onCreate(options: Partial<JoinOptions> = {}): void {
    this.setState(new GameState());
    this.setPatchRate(50); // 20 state updates per second
    this.game = new Game(
      this.state,
      randomSeed(),
      (event) => this.broadcast(Msg.Event, event),
      (sessionId, text) => this.clients.get(sessionId)?.send(Msg.Notice, text),
    );
    if (options.private === true) void this.setPrivate(true);

    this.onMessage(Msg.Input, (client: Client, message: unknown) => {
      this.game.queueInput(client.sessionId, message);
    });
    this.onMessage(Msg.Interact, (client: Client) => {
      this.game.interact(client.sessionId);
    });
    this.onMessage(Msg.Start, (client: Client) => {
      if (client.sessionId !== this.state.hostId || this.state.phase === 'run') return;
      this.game.startRun(randomSeed());
      this.updateMetadata();
    });

    let lastPhase = this.state.phase;
    this.setSimulationInterval((deltaMs: number) => {
      this.game.tick(Math.min(deltaMs, 100) / 1000);
      if (this.state.phase !== lastPhase) {
        lastPhase = this.state.phase;
        this.updateMetadata();
      }
    }, 1000 / RULES.tickHz);
    this.updateMetadata();
  }

  onJoin(client: Client, options: Partial<JoinOptions> = {}): void {
    this.game.addPlayer(client.sessionId, sanitizeName(options.name), sanitizeColorIndex(options.colorIndex));
    this.updateMetadata();
  }

  onDrop(client: Client): void {
    this.game.setConnected(client.sessionId, false);
    this.allowReconnection(client, RECONNECT_SECONDS);
  }

  onReconnect(client: Client): void {
    this.game.setConnected(client.sessionId, true);
  }

  onLeave(client: Client): void {
    this.game.removePlayer(client.sessionId);
    this.updateMetadata();
  }

  private updateMetadata(): void {
    const host = this.state.players.get(this.state.hostId);
    void this.setMetadata({ hostName: host?.name ?? '', phase: this.state.phase as RoomMetadata['phase'] });
  }
}
