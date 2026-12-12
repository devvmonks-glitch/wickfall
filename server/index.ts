import { Server, matchMaker } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { DEFAULT_SERVER_PORT, ROOM_NAME, type RoomListing } from '../shared/protocol';
import { WickfallRoom } from './WickfallRoom';

const port = Number(process.env.PORT ?? DEFAULT_SERVER_PORT);

const server = new Server({
  transport: new WebSocketTransport({}),
  greet: false,
  express: (app) => {
    app.get('/health', (_req: unknown, res: { json(body: unknown): void }) => {
      res.json({ ok: true });
    });
    // Public room browser. Private rooms are never listed; they're joined by code.
    app.get('/rooms', async (_req: unknown, res: { setHeader(k: string, v: string): void; json(body: unknown): void }) => {
      res.setHeader('Access-Control-Allow-Origin', '*');
      const rooms = await matchMaker.query({ name: ROOM_NAME, private: false });
      const listing: RoomListing[] = rooms
        .filter((r) => !r.locked)
        .map((r) => ({
          roomId: r.roomId,
          clients: r.clients,
          maxClients: r.maxClients,
          metadata: (r.metadata as RoomListing['metadata']) ?? null,
        }));
      res.json(listing);
    });
  },
});

server.define(ROOM_NAME, WickfallRoom);

await server.listen(port);
console.log(`Wickfall server listening on port ${port}`);
