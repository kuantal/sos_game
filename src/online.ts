import { io, type Socket } from 'socket.io-client';
import type { PenColor } from './game.js';
import type { InviteNotice, LobbyStats, PublicPlayer, RoomSettings, RoomSnapshot, SessionProfile } from './online-types.js';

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
  'matchmaking:join': (payload: { settings: RoomSettings; inkColor: PenColor }) => void;
  'matchmaking:leave': () => void;
  'invite:send': (payload: { toPlayerId: string; settings: RoomSettings; inkColor: PenColor }) => void;
  'invite:accept': (payload: { inviteId: string }) => void;
  'invite:decline': (payload: { inviteId: string }) => void;
  'invite:cancel': (payload: { inviteId: string }) => void;
  'invite:create-link': (payload: { settings: RoomSettings; inkColor: PenColor }) => void;
  'invite:join-link': (payload: { token: string }) => void;
  'room:resume': (payload: { roomId: string }) => void;
  'room:settings': (payload: { roomId: string; settings: RoomSettings }) => void;
  'room:ready': (payload: { roomId: string; ready: boolean }) => void;
  'room:ink-color': (payload: { roomId: string; inkColor: PenColor }) => void;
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

  private ensureServerConfigured(): void {
    const isLocalDevelopment = ['localhost', '127.0.0.1', '::1'].includes(window.location.hostname);
    if (!this.baseUrl && !isLocalDevelopment) {
      throw new Error('Çevrim içi sunucu yapılandırılmamış. GitHub Pages yalnızca oyun arayüzünü barındırır; çevrim içi oyun için API sunucusu kurulup VITE_ONLINE_SERVER_URL ayarlanmalıdır.');
    }
  }

  async loadSession(): Promise<Pick<SessionProfile, 'id' | 'name'> | null> {
    this.ensureServerConfigured();
    const response = await fetch(`${this.baseUrl}/api/session`, { credentials: 'include' });
    if (response.status === 401) return null;
    if (!response.ok) throw new Error('Çevrim içi oturum bilgisi alınamadı.');
    const session = await response.json().catch(() => null) as Pick<SessionProfile, 'id' | 'name'> | null;
    if (!session?.id || !session.name) throw new Error('Sunucudan geçerli bir oturum yanıtı alınamadı. API adresini kontrol edin.');
    return session;
  }

  async loadLobbyStats(): Promise<LobbyStats> {
    this.ensureServerConfigured();
    const response = await fetch(`${this.baseUrl}/api/lobby-stats`, { credentials: 'include' });
    if (!response.ok) throw new Error('Çevrim içi oyuncu istatistikleri alınamadı.');
    const stats = await response.json().catch(() => null) as LobbyStats | null;
    if (!stats || !Number.isInteger(stats.connectedPlayers) || !Number.isInteger(stats.readyPlayers)) {
      throw new Error('Sunucudan geçerli oyuncu istatistiği alınamadı.');
    }
    return stats;
  }

  async createSession(name: string): Promise<Pick<SessionProfile, 'id' | 'name'>> {
    this.ensureServerConfigured();
    const response = await fetch(`${this.baseUrl}/api/session`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    const result = await response.json().catch(() => null) as { id?: string; name?: string; error?: string } | null;
    if (!response.ok || !result?.id || !result.name) throw new Error(result?.error ?? 'Çevrim içi oturum oluşturulamadı.');
    return { id: result.id, name: result.name };
  }

  connect(): void {
    this.socket.connect();
  }

  disconnect(): void {
    this.socket.disconnect();
  }
}
