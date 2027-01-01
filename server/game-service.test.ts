import { describe, expect, it } from 'vitest';
import type { InviteRecord, RoomSnapshot, SessionProfile } from '../src/online-types.js';
import { createGame } from '../src/game.js';
import { GameService, validateMoveForPlayer } from './game-service.js';
import { displayNameSchema, parsePayload, roomIdSchema } from './validation.js';
import type { GameStore } from './store.js';

class FakeSocket {
  readonly data: { profile: SessionProfile };
  readonly rooms = new Set<string>();
  readonly received: Array<{ event: string; payload: unknown }> = [];
  private readonly handlers = new Map<string, (payload?: unknown) => void>();

  constructor(readonly id: string, profile: SessionProfile) {
    this.data = { profile };
  }

  on(event: string, handler: (payload?: unknown) => void): this {
    this.handlers.set(event, handler);
    return this;
  }

  emit(event: string, payload?: unknown): this {
    this.received.push({ event, payload });
    return this;
  }

  join(roomId: string): void { this.rooms.add(roomId); }
  leave(roomId: string): void { this.rooms.delete(roomId); }
  disconnect(): void {}

  trigger(event: string, payload?: unknown): void { this.handlers.get(event)?.(payload); }
  last(event: string): unknown { return this.received.filter((item) => item.event === event).at(-1)?.payload; }
}

class FakeIo {
  readonly clients: FakeSocket[] = [];

  emit(event: string, payload?: unknown): void {
    for (const client of this.clients) client.emit(event, payload);
  }

  to(roomId: string): { emit: (event: string, payload?: unknown) => void } {
    return { emit: (event, payload) => {
      for (const client of this.clients) if (client.rooms.has(roomId)) client.emit(event, payload);
    } };
  }
}

function profile(id: string, name: string): SessionProfile {
  return { id, name, tokenHash: 'a'.repeat(64), expiresAt: Date.now() + 60_000 };
}

function makeStore(): GameStore {
  const rooms = new Map<string, RoomSnapshot>();
  const invites = new Map<string, InviteRecord>();
  return {
    loadRooms: async () => [...rooms.values()],
    loadPendingInvitesFor: async (id: string) => [...invites.values()].filter((invite) => (invite.toPlayerId === id || invite.fromPlayerId === id) && invite.status === 'pending'),
    saveRoom: async (room: RoomSnapshot) => { rooms.set(room.id, structuredClone(room)); },
    deleteRoom: async (id: string) => { rooms.delete(id); },
    saveInvite: async (invite: InviteRecord) => { invites.set(invite.id, structuredClone(invite)); },
    cancelPendingInvitesForRoom: async (roomId: string) => {
      const cancelled: InviteRecord[] = [];
      for (const invite of invites.values()) {
        if (invite.roomId !== roomId || invite.status !== 'pending') continue;
        invite.status = 'cancelled';
        cancelled.push(structuredClone(invite));
      }
      return cancelled;
    },
    findInviteById: async (id: string) => invites.get(id) ?? null,
    findInviteByTokenHash: async (hash: string) => [...invites.values()].find((invite) => invite.tokenHash === hash) ?? null,
  } as unknown as GameStore;
}

function attach(io: FakeIo, service: GameService, session: SessionProfile): FakeSocket {
  const socket = new FakeSocket(`socket-${session.id}`, session);
  io.clients.push(socket);
  service.attach(socket as never);
  return socket;
}

async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('Çevrim içi oyun güvenliği', () => {
  it('sıra dışı oyuncu, geçersiz tahta hücresi ve fazla payload alanlarını reddeder', () => {
    const state = createGame(3, 3, ['Ada', 'Deniz']);
    const playerIds = ['p1', 'p2'];
    const normalized = { ...state, players: state.players.map((player, index) => ({ ...player, id: playerIds[index]! })) };
    const request = { roomId: crypto.randomUUID(), moveId: crypto.randomUUID(), row: 0, col: 0, letter: 'S' as const };

    expect(() => validateMoveForPlayer(normalized, playerIds, 'p2', request)).toThrow('sıra sizde');
    expect(() => validateMoveForPlayer(normalized, playerIds, 'p1', { ...request, row: 19 })).toThrow();
    expect(() => parsePayload(roomIdSchema, { roomId: crypto.randomUUID(), isHost: true })).toThrow();
  });

  it('takma adlarda boyut ve kontrol karakteri sınırlarını uygular', () => {
    expect(displayNameSchema.safeParse('Ada').success).toBe(true);
    expect(displayNameSchema.safeParse('A'.repeat(19)).success).toBe(false);
    expect(displayNameSchema.safeParse('Ada\n<svg>').success).toBe(false);
  });

  it('davet linkiyle odaya katılımı, sunucu otoriteli hamleyi ve tekrar hamle önlemeyi doğrular', async () => {
    const io = new FakeIo();
    const service = new GameService(io as never, makeStore());
    const host = attach(io, service, profile(crypto.randomUUID(), 'Ada'));
    const guest = attach(io, service, profile(crypto.randomUUID(), 'Deniz'));
    expect(service.getLobbyStats()).toEqual({ connectedPlayers: 2, readyPlayers: 0 });

    host.trigger('invite:create-link', { settings: { rows: 6, cols: 6, paperStyle: 'classic' } });
    await settle();
    const link = host.last('invite:link-created') as { token: string; roomId: string };
    expect(link.token).toBeTruthy();

    guest.trigger('invite:join-link', { token: link.token });
    guest.trigger('invite:join-link', { token: link.token });
    await settle();
    const waitingRoom = guest.last('room:state') as RoomSnapshot;
    expect(waitingRoom.members).toHaveLength(2);
    expect(service.getLobbyStats()).toEqual({ connectedPlayers: 2, readyPlayers: 1 });

    guest.trigger('room:ink-color', { roomId: link.roomId, inkColor: '#ffffff' });
    await settle();
    expect(guest.last('room:error')).toEqual({ message: 'İstek biçimi geçersiz.' });

    guest.trigger('room:ink-color', { roomId: link.roomId, inkColor: '#7650a4' });
    await settle();
    expect((host.last('room:state') as RoomSnapshot).members[1]?.inkColor).toBe('#7650a4');

    guest.trigger('room:ready', { roomId: link.roomId, ready: true });
    await settle();
    expect(service.getLobbyStats()).toEqual({ connectedPlayers: 2, readyPlayers: 2 });
    host.trigger('room:start', { roomId: link.roomId });
    await settle();
    expect(service.getLobbyStats()).toEqual({ connectedPlayers: 2, readyPlayers: 0 });
    const startedRoom = host.last('room:state') as RoomSnapshot;
    expect(startedRoom.game?.players.map((player) => player.inkColor)).toEqual(['#245ba8', '#7650a4']);

    const moveId = crypto.randomUUID();
    host.trigger('game:move', { roomId: link.roomId, moveId, row: 0, col: 0, letter: 'S' });
    await settle();
    const afterMove = host.last('room:state') as RoomSnapshot;
    expect(afterMove.game?.moves).toHaveLength(1);

    host.trigger('game:move', { roomId: link.roomId, moveId, row: 0, col: 0, letter: 'S' });
    await settle();
    expect((host.last('room:state') as RoomSnapshot).game?.moves).toHaveLength(1);

    guest.trigger('game:move', { roomId: link.roomId, moveId: crypto.randomUUID(), row: 0, col: 0, letter: 'O' });
    await settle();
    expect((guest.last('room:error') as { message: string }).message).toContain('zaten dolu');

    const outsider = attach(io, service, profile(crypto.randomUUID(), 'Ece'));
    outsider.trigger('game:move', { roomId: link.roomId, moveId: crypto.randomUUID(), row: 1, col: 1, letter: 'O' });
    await settle();
    expect((outsider.last('room:error') as { message: string }).message).toContain('erişim iznin yok');
  });
});
