import { io, type Socket } from 'socket.io-client';
import type { InviteNotice, PublicPlayer, RoomSettings, RoomSnapshot, SessionProfile } from './online-types.js';

type ServerEvents = {
  'session:ready': (profile: Pick<SessionProfile, 'id' | 'name'>) => void;
  'session:restored': (payload: { room: RoomSnapshot }) => void;
  'presence:list': (players: PublicPlayer[]) => void;
  'invite:received': (invite: InviteNotice) => void;
  'invite:updated': (payload: { inviteId: string; status: string; expiresAt?: number; toPlayerId?: string; toName?: string }) => void;
  'invite:link-created': (payload: { token: string; expiresAt: number; roomId: string }) => void;
  'matchmaking:status': (payload: { status: 'idle' | 'searching'; queuedAt?: number }) => void;
  'matchmaking:matched': (payload: { roomId: string }) => void;
  'room:state': (room: RoomSnapshot) => void;
  'room:joined': (payload: { roomId: string }) => void;
  'room:left': (payload: { roomId: string }) => void;
  'room:closed': (payload: { roomId: string; message: string }) => void;
  'room:error': (payload: { message: string }) => void;
};

type ClientEvents = {
  'presence:set': (payload: { available: boolean }) => void;
  'matchmaking:join': (payload: { settings: RoomSettings }) => void;
  'matchmaking:leave': () => void;
  'invite:send': (payload: { toPlayerId: string; settings: RoomSettings }) => void;
  'invite:accept': (payload: { inviteId: string }) => void;
  'invite:decline': (payload: { inviteId: string }) => void;
  'invite:cancel': (payload: { inviteId: string }) => void;
  'invite:create-link': (payload: { settings: RoomSettings }) => void;
  'invite:join-link': (payload: { token: string }) => void;
  'room:resume': (payload: { roomId: string }) => void;
  'room:settings': (payload: { roomId: string; settings: RoomSettings }) => void;
  'room:ready': (payload: { roomId: string; ready: boolean }) => void;
  'room:start': (payload: { roomId: string }) => void;
  'room:leave': (payload: { roomId: string }) => void;
  'game:move': (payload: { roomId: string; moveId: string; row: number; col: number; letter: 'S' | 'O'; stroke?: Array<{ x: number; y: number }> }) => void;
};

export type OnlineSocket = Socket<ServerEvents, ClientEvents>;

export class OnlineClient {
  readonly socket: OnlineSocket;
  private readonly baseUrl: string;

  constructor() {
    this.baseUrl = (import.meta.env.VITE_ONLINE_SERVER_URL ?? '').replace(/\/$/u, '');
    this.socket = io(this.baseUrl || undefined, {
      path: '/socket.io',
      withCredentials: true,
      autoConnect: false,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 500,
      reconnectionDelayMax: 5000,
    });
  }

  async loadSession(): Promise<Pick<SessionProfile, 'id' | 'name'> | null> {
    const response = await fetch(`${this.baseUrl}/api/session`, { credentials: 'include' });
    if (response.status === 401) return null;
    if (!response.ok) throw new Error('Çevrim içi oturum bilgisi alınamadı.');
    return await response.json() as Pick<SessionProfile, 'id' | 'name'>;
  }

  async createSession(name: string): Promise<Pick<SessionProfile, 'id' | 'name'>> {
    const response = await fetch(`${this.baseUrl}/api/session`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    const result = await response.json() as { id?: string; name?: string; error?: string };
    if (!response.ok || !result.id || !result.name) throw new Error(result.error ?? 'Çevrim içi oturum oluşturulamadı.');
    return { id: result.id, name: result.name };
  }

  connect(): void {
    this.socket.connect();
  }

  disconnect(): void {
    this.socket.disconnect();
  }
}
