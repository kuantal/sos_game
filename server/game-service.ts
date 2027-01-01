import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import { createGame, defaultPenColor, isValidGameState, playMove, type GameState, type PenColor } from '../src/game.js';
import type { InviteNotice, InviteRecord, LobbyStats, PresenceStatus, PublicPlayer, RoomSettings, RoomSnapshot, SessionProfile } from '../src/online-types.js';
import type { GameStore } from './store.js';
import { ZodError } from 'zod';
import {
  inviteIdSchema,
  inviteLinkSchema,
  inviteSendSchema,
  inviteTokenSchema,
  matchmakingRequestSchema,
  moveRequestSchema,
  parsePayload,
  presenceSchema,
  readySchema,
  roomInkColorSchema,
  roomIdSchema,
  roomSettingsUpdateSchema,
} from './validation.js';

const INVITE_TTL_MS = 2 * 60 * 1000;
const RECONNECT_GRACE_MS = 60 * 1000;

class GameActionError extends Error {}
export function hashSecret(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function validateMoveForPlayer(
  state: GameState,
  memberIds: string[],
  playerId: string,
  value: unknown,
): ReturnType<typeof playMove> {
  const request = parsePayload(moveRequestSchema, value);
  if (state.phase !== 'playing') throw new GameActionError('Oyun hamle kabul etmiyor.');
  if (memberIds[state.currentPlayerIndex] !== playerId) throw new GameActionError('Şu anda sıra sizde değil.');
  if (request.row >= state.rows || request.col >= state.cols) throw new GameActionError('Hamle tahtanın dışında.');
  try {
    return playMove(state, request.row, request.col, request.letter, request.stroke);
  } catch (error) {
    if (error instanceof Error) throw new GameActionError(error.message);
    throw error;
  }
}

type SocketWithProfile = Socket & { data: { profile?: SessionProfile } };
type Action = (payload: unknown) => Promise<void> | void;

export class GameService {
  private readonly rooms = new Map<string, RoomSnapshot>();
  private readonly roomByPlayer = new Map<string, string>();
  private readonly sockets = new Map<string, SocketWithProfile>();
  private readonly profiles = new Map<string, SessionProfile>();
  private readonly availablePlayers = new Set<string>();
  private readonly matchmakingQueue: Array<{ playerId: string; settings: RoomSettings; inkColor: PenColor }> = [];
  private readonly invites = new Map<string, InviteRecord>();
  private readonly disconnectTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly eventTimes = new Map<string, number[]>();
  private readonly roomLocks = new Map<string, Promise<void>>();
  private readonly playerLocks = new Map<string, Promise<void>>();

  constructor(private readonly io: Server, private readonly store: GameStore) {}

  async initialize(): Promise<void> {
    for (const room of await this.store.loadRooms()) {
      if (room.status === 'closed' || (room.game && !isValidGameState(room.game))) continue;
      const restored = { ...room, members: room.members.map((member) => ({ ...member, connected: false })) };
      this.rooms.set(restored.id, restored);
      for (const member of restored.members) {
        this.roomByPlayer.set(member.id, restored.id);
        this.scheduleDisconnectExpiry(restored, member.id);
      }
    }
  }

  attach(socket: SocketWithProfile): void {
    const profile = socket.data.profile;
    if (!profile) {
      socket.disconnect(true);
      return;
    }

    const previous = this.sockets.get(profile.id);
    this.sockets.set(profile.id, socket);
    this.profiles.set(profile.id, profile);
    if (previous && previous.id !== socket.id) previous.disconnect(true);

    socket.emit('session:ready', { id: profile.id, name: profile.name });
    socket.emit('presence:list', this.getAvailablePlayers());
    void this.store.loadPendingInvitesFor(profile.id).then((pending) => {
      for (const invite of pending) {
        if (invite.toPlayerId === profile.id) socket.emit('invite:received', this.toInviteNotice(invite));
        else if (invite.fromPlayerId === profile.id && invite.toPlayerId) {
          socket.emit('invite:updated', {
            inviteId: invite.id,
            status: invite.status,
            expiresAt: invite.expiresAt,
            toPlayerId: invite.toPlayerId,
            toName: invite.toName ?? 'Oyuncu',
          });
        }
      }
    });

    socket.on('presence:set', this.guard(socket, 'presence:set', (value) => this.setPresence(socket, value)));
    socket.on('matchmaking:join', this.guard(socket, 'matchmaking:join', (value) => this.joinMatchmaking(socket, value)));
    socket.on('matchmaking:leave', this.guard(socket, 'matchmaking:leave', () => this.leaveMatchmaking(profile.id)));
    socket.on('invite:send', this.guard(socket, 'invite:send', (value) => this.sendInvite(socket, value)));
    socket.on('invite:accept', this.guard(socket, 'invite:accept', (value) => this.acceptInvite(socket, value)));
    socket.on('invite:decline', this.guard(socket, 'invite:decline', (value) => this.finishInvite(socket, value, 'declined')));
    socket.on('invite:cancel', this.guard(socket, 'invite:cancel', (value) => this.finishInvite(socket, value, 'cancelled')));
    socket.on('invite:create-link', this.guard(socket, 'invite:create-link', (value) => this.createInviteLink(socket, value)));
    socket.on('invite:join-link', this.guard(socket, 'invite:join-link', (value) => this.joinByInviteLink(socket, value)));
    socket.on('room:resume', this.guard(socket, 'room:resume', (value) => this.resumeRoom(socket, value)));
    socket.on('room:settings', this.guard(socket, 'room:settings', (value) => this.updateRoomSettings(socket, value)));
    socket.on('room:ready', this.guard(socket, 'room:ready', (value) => this.setReady(socket, value)));
    socket.on('room:ink-color', this.guard(socket, 'room:ink-color', (value) => this.setRoomInkColor(socket, value)));
    socket.on('room:start', this.guard(socket, 'room:start', (value) => this.startRoom(socket, value)));
    socket.on('room:leave', this.guard(socket, 'room:leave', (value) => this.leaveRoom(socket, value)));
    socket.on('game:move', this.guard(socket, 'game:move', (value) => this.makeMove(socket, value)));
    socket.on('disconnect', () => this.onDisconnect(socket));
  }

  revokePlayer(playerId: string): void {
    this.sockets.get(playerId)?.disconnect(true);
  }

  private guard(socket: SocketWithProfile, event: string, action: Action): (value?: unknown) => void {
    return (value) => {
      if (!this.allowEvent(socket.id, event)) {
        socket.emit('room:error', { message: 'İstek sınırına ulaşıldı. Biraz bekleyip yeniden dene.' });
        return;
      }
      void Promise.resolve(action(value)).catch((error: unknown) => {
        const message = error instanceof GameActionError ? error.message
          : error instanceof ZodError ? 'İstek biçimi geçersiz.'
            : 'İstek tamamlanamadı.';
        socket.emit('room:error', { message });
      });
    };
  }

  private allowEvent(socketId: string, event: string): boolean {
    const now = Date.now();
    const key = `${socketId}:${event}`;
    const windowMs = event.startsWith('invite:') ? 60_000 : 10_000;
    const limit = event.startsWith('invite:') ? 8 : 45;
    const recent = (this.eventTimes.get(key) ?? []).filter((time) => now - time < windowMs);
    if (recent.length >= limit) {
      this.eventTimes.set(key, recent);
      return false;
    }
    recent.push(now);
    this.eventTimes.set(key, recent);
    return true;
  }

  private profile(socket: SocketWithProfile): SessionProfile {
    const profile = socket.data.profile;
    if (!profile || this.sockets.get(profile.id)?.id !== socket.id) throw new GameActionError('Oturum artık etkin değil. Yeniden bağlan.');
    if (profile.expiresAt <= Date.now()) {
      socket.disconnect(true);
      throw new GameActionError('Oturumun süresi doldu. Yeniden bağlan.');
    }
    return profile;
  }

  private setPresence(socket: SocketWithProfile, value: unknown): void {
    const profile = this.profile(socket);
    const { available } = parsePayload(presenceSchema, value);
    if (available && (this.roomByPlayer.has(profile.id) || this.matchmakingQueue.some((entry) => entry.playerId === profile.id))) {
      throw new GameActionError('Bir oda veya eşleşme kuyruğundayken bekleyen listesine açılamazsın.');
    }
    if (available) this.availablePlayers.add(profile.id);
    else this.availablePlayers.delete(profile.id);
    this.broadcastPresence();
  }

  private getAvailablePlayers(): PublicPlayer[] {
    return [...this.availablePlayers]
      .filter((id) => this.profiles.has(id) && this.sockets.has(id))
      .map((id) => ({ id, name: this.profiles.get(id)!.name, status: 'available' as PresenceStatus }));
  }

  getLobbyStats(): LobbyStats {
    const readyPlayers = [...this.rooms.values()]
      .filter((room) => room.status === 'waiting')
      .reduce((count, room) => count + room.members.filter((member) => member.ready && member.connected).length, 0);
    return { connectedPlayers: this.sockets.size, readyPlayers };
  }

  private broadcastPresence(): void {
    this.io.emit('presence:list', this.getAvailablePlayers());
  }

  private async joinMatchmaking(socket: SocketWithProfile, value: unknown): Promise<void> {
    const profile = this.profile(socket);
    const { settings, inkColor = defaultPenColor(0) } = parsePayload(matchmakingRequestSchema, value);
    this.ensureNotInRoomOrQueue(profile.id);
    this.availablePlayers.delete(profile.id);

    const opponentIndex = this.matchmakingQueue.findIndex((entry) => entry.playerId !== profile.id
      && entry.settings.rows === settings.rows
      && entry.settings.cols === settings.cols
      && entry.settings.paperStyle === settings.paperStyle);
    if (opponentIndex < 0) {
      this.matchmakingQueue.push({ playerId: profile.id, settings, inkColor });
      socket.emit('matchmaking:status', { status: 'searching', queuedAt: Date.now() });
      this.broadcastPresence();
      return;
    }

    const [opponent] = this.matchmakingQueue.splice(opponentIndex, 1);
    if (!opponent || !this.sockets.has(opponent.playerId)) {
      this.matchmakingQueue.push({ playerId: profile.id, settings, inkColor });
      socket.emit('matchmaking:status', { status: 'searching', queuedAt: Date.now() });
      return;
    }

    const opponentProfile = this.profiles.get(opponent.playerId);
    if (!opponentProfile) throw new GameActionError('Eşleşme oyuncusu artık çevrim içi değil.');
    const room = this.makeRoom(opponentProfile, opponent.settings, [opponentProfile, profile], [opponent.inkColor, inkColor]);
    room.status = 'playing';
    room.members = room.members.map((member) => ({ ...member, ready: true }));
    room.game = this.makeInitialGame(room);
    for (const member of room.members) this.sockets.get(member.id)?.join(room.id);
    await this.persistRoom(room);
    this.emitRoom(room);
    for (const member of room.members) this.sockets.get(member.id)?.emit('matchmaking:matched', { roomId: room.id });
    this.broadcastPresence();
  }

  private leaveMatchmaking(playerId: string): void {
    const index = this.matchmakingQueue.findIndex((entry) => entry.playerId === playerId);
    if (index >= 0) this.matchmakingQueue.splice(index, 1);
    this.sockets.get(playerId)?.emit('matchmaking:status', { status: 'idle' });
    this.broadcastPresence();
  }

  private ensureNotInRoomOrQueue(playerId: string): void {
    if (this.roomByPlayer.has(playerId)) throw new GameActionError('Önce mevcut odadan çık.');
    if (this.matchmakingQueue.some((entry) => entry.playerId === playerId)) throw new GameActionError('Zaten eşleşme aranıyor.');
  }

  private makeRoom(host: SessionProfile, settings: RoomSettings, profiles: SessionProfile[] = [host], inkColors: PenColor[] = []): RoomSnapshot {
    const roomId = randomUUID();
    const room: RoomSnapshot = {
      id: roomId,
      hostId: host.id,
      status: 'waiting',
      settings,
      members: profiles.map((profile, index) => ({ id: profile.id, name: profile.name, inkColor: inkColors[index] ?? defaultPenColor(index), ready: profile.id === host.id, connected: true })),
      game: null,
      revision: 0,
      updatedAt: Date.now(),
    };
    this.rooms.set(roomId, room);
    for (const member of room.members) this.roomByPlayer.set(member.id, roomId);
    this.availablePlayers.delete(host.id);
    return room;
  }

  private async getOrCreateWaitingRoom(host: SessionProfile, settings: RoomSettings, inkColor: PenColor): Promise<RoomSnapshot> {
    return this.withPlayerLock(host.id, async () => {
      const existingId = this.roomByPlayer.get(host.id);
      const existing = existingId ? this.rooms.get(existingId) : undefined;
      if (existing?.status === 'waiting' && existing.hostId === host.id) return existing;
      this.ensureNotInRoomOrQueue(host.id);
      const room = this.makeRoom(host, settings, [host], [inkColor]);
      await this.persistRoom(room);
      this.sockets.get(host.id)?.join(room.id);
      this.emitRoom(room);
      this.broadcastPresence();
      return room;
    });
  }

  private async sendInvite(socket: SocketWithProfile, value: unknown): Promise<void> {
    const profile = this.profile(socket);
    const { toPlayerId, settings, inkColor = defaultPenColor(0) } = parsePayload(inviteSendSchema, value);
    if (toPlayerId === profile.id) throw new GameActionError('Kendine davet gönderemezsin.');
    if (!this.availablePlayers.has(toPlayerId) || !this.sockets.has(toPlayerId)) throw new GameActionError('Bu oyuncu şu anda davet almaya açık değil.');
    const room = await this.getOrCreateWaitingRoom(profile, settings, inkColor);
    if (room.members.length >= 4) throw new GameActionError('Oda dolu.');
    const invite: InviteRecord = {
      id: randomUUID(), fromPlayerId: profile.id, fromName: profile.name, toPlayerId, toName: this.profiles.get(toPlayerId)?.name,
      roomId: room.id, status: 'pending', expiresAt: Date.now() + INVITE_TTL_MS, tokenHash: null,
    };
    this.invites.set(invite.id, invite);
    await this.store.saveInvite(invite);
    this.sockets.get(toPlayerId)?.emit('invite:received', this.toInviteNotice(invite));
    socket.emit('invite:updated', {
      inviteId: invite.id,
      status: invite.status,
      expiresAt: invite.expiresAt,
      toPlayerId,
      toName: invite.toName ?? 'Oyuncu',
    });
  }

  private toInviteNotice(invite: InviteRecord): InviteNotice {
    return { id: invite.id, fromPlayerId: invite.fromPlayerId, fromName: invite.fromName, roomId: invite.roomId, expiresAt: invite.expiresAt };
  }

  private async acceptInvite(socket: SocketWithProfile, value: unknown): Promise<void> {
    const profile = this.profile(socket);
    const { inviteId } = parsePayload(inviteIdSchema, value);
    const invite = this.invites.get(inviteId) ?? await this.store.findInviteById(inviteId);
    if (!invite || invite.toPlayerId !== profile.id || invite.status !== 'pending') throw new GameActionError('Davet artık geçerli değil.');
    if (invite.expiresAt <= Date.now()) {
      invite.status = 'expired';
      await this.store.saveInvite(invite);
      throw new GameActionError('Davetin süresi doldu.');
    }
    this.ensureNotInRoomOrQueue(profile.id);
    const room = this.rooms.get(invite.roomId);
    if (!room || room.status !== 'waiting' || room.members.length >= 4) throw new GameActionError('Oda artık katılım kabul etmiyor.');
    await this.addMemberToRoom(room, profile);
    invite.status = 'accepted';
    await this.store.saveInvite(invite);
    this.invites.set(invite.id, invite);
    this.notifyInviteStatus(invite, 'accepted');
  }

  private async finishInvite(socket: SocketWithProfile, value: unknown, status: 'declined' | 'cancelled'): Promise<void> {
    const profile = this.profile(socket);
    const { inviteId } = parsePayload(inviteIdSchema, value);
    const invite = this.invites.get(inviteId) ?? await this.store.findInviteById(inviteId);
    if (!invite || invite.status !== 'pending') return;
    const authorized = status === 'declined' ? invite.toPlayerId === profile.id : invite.fromPlayerId === profile.id;
    if (!authorized) throw new GameActionError('Bu daveti değiştirme yetkin yok.');
    invite.status = status;
    await this.store.saveInvite(invite);
    this.invites.set(invite.id, invite);
    this.notifyInviteStatus(invite, status);
  }

  private async createInviteLink(socket: SocketWithProfile, value: unknown): Promise<void> {
    const profile = this.profile(socket);
    const { settings, inkColor = defaultPenColor(0) } = parsePayload(inviteLinkSchema, value);
    const room = await this.getOrCreateWaitingRoom(profile, settings, inkColor);
    if (room.members.length >= 4) throw new GameActionError('Oda dolu.');
    const token = randomBytes(32).toString('base64url');
    const invite: InviteRecord = {
      id: randomUUID(), fromPlayerId: profile.id, fromName: profile.name, toPlayerId: null,
      roomId: room.id, status: 'pending', expiresAt: Date.now() + INVITE_TTL_MS, tokenHash: hashSecret(token),
    };
    this.invites.set(invite.id, invite);
    await this.store.saveInvite(invite);
    socket.emit('invite:link-created', { token, expiresAt: invite.expiresAt, roomId: room.id });
  }

  private async joinByInviteLink(socket: SocketWithProfile, value: unknown): Promise<void> {
    const profile = this.profile(socket);
    const { token } = parsePayload(inviteTokenSchema, value);
    const tokenHash = hashSecret(token);
    const invite = [...this.invites.values()].find((item) => item.tokenHash === tokenHash)
      ?? await this.store.findInviteByTokenHash(tokenHash);
    if (!invite || invite.status !== 'pending' || invite.expiresAt <= Date.now()) throw new GameActionError('Davet bağlantısı geçersiz veya süresi dolmuş.');
    if (invite.fromPlayerId === profile.id) throw new GameActionError('Kendi davet bağlantına katılamazsın.');
    this.ensureNotInRoomOrQueue(profile.id);
    const room = this.rooms.get(invite.roomId);
    if (!room || room.status !== 'waiting' || room.members.length >= 4) throw new GameActionError('Oda dolu veya artık açık değil.');
    await this.addMemberToRoom(room, profile);
    invite.status = 'accepted';
    await this.store.saveInvite(invite);
    this.invites.set(invite.id, invite);
    this.notifyInviteStatus(invite, 'accepted');
  }

  private notifyInviteStatus(invite: InviteRecord, status: string): void {
    const recipients = new Set([invite.fromPlayerId, invite.toPlayerId].filter((id): id is string => Boolean(id)));
    for (const playerId of recipients) this.sockets.get(playerId)?.emit('invite:updated', { inviteId: invite.id, status });
  }

  private async addMemberToRoom(room: RoomSnapshot, profile: SessionProfile): Promise<void> {
    await this.withPlayerLock(profile.id, async () => {
      const currentRoomId = this.roomByPlayer.get(profile.id);
      if (currentRoomId && currentRoomId !== room.id) throw new GameActionError('Önce mevcut odadan çık.');
      await this.withRoomLock(room.id, async () => {
        const current = this.rooms.get(room.id);
        if (!current || current.status !== 'waiting' || current.members.length >= 4) throw new GameActionError('Oda artık katılım kabul etmiyor.');
        if (current.members.some((member) => member.id === profile.id)) throw new GameActionError('Oyuncu zaten bu odada.');
        current.members.push({ id: profile.id, name: profile.name, inkColor: defaultPenColor(current.members.length), ready: false, connected: true });
        current.updatedAt = Date.now();
        this.roomByPlayer.set(profile.id, current.id);
        this.availablePlayers.delete(profile.id);
        this.sockets.get(profile.id)?.join(current.id);
        await this.persistRoom(current);
        this.emitRoom(current);
        this.sockets.get(profile.id)?.emit('room:joined', { roomId: current.id });
        this.broadcastPresence();
      });
    });
  }

  private async resumeRoom(socket: SocketWithProfile, value: unknown): Promise<void> {
    const profile = this.profile(socket);
    const { roomId } = parsePayload(roomIdSchema, value);
    await this.withRoomLock(roomId, async () => {
      const room = this.rooms.get(roomId);
      if (!room || !room.members.some((member) => member.id === profile.id)) throw new GameActionError('Devam edilecek oda bulunamadı.');
      const timer = this.disconnectTimers.get(profile.id);
      if (timer) clearTimeout(timer);
      this.disconnectTimers.delete(profile.id);
      room.members = room.members.map((member) => member.id === profile.id ? { ...member, connected: true } : member);
      this.roomByPlayer.set(profile.id, room.id);
      socket.join(room.id);
      await this.persistRoom(room);
      socket.emit('session:restored', { room });
      this.emitRoom(room);
    });
  }

  private async updateRoomSettings(socket: SocketWithProfile, value: unknown): Promise<void> {
    const profile = this.profile(socket);
    const { roomId, settings } = parsePayload(roomSettingsUpdateSchema, value);
    await this.withRoomLock(roomId, async () => {
      const room = this.getMemberRoom(roomId, profile.id);
      if (room.hostId !== profile.id || room.status !== 'waiting') throw new GameActionError('Oda ayarlarını yalnızca oda sahibi değiştirebilir.');
      room.settings = settings;
      room.updatedAt = Date.now();
      await this.persistRoom(room);
      this.emitRoom(room);
    });
  }

  private async setReady(socket: SocketWithProfile, value: unknown): Promise<void> {
    const profile = this.profile(socket);
    const { roomId, ready } = parsePayload(readySchema, value);
    await this.withRoomLock(roomId, async () => {
      const room = this.getMemberRoom(roomId, profile.id);
      if (room.status !== 'waiting') throw new GameActionError('Oyun başladıktan sonra hazır durumu değiştirilemez.');
      room.members = room.members.map((member) => member.id === profile.id ? { ...member, ready } : member);
      room.updatedAt = Date.now();
      await this.persistRoom(room);
      this.emitRoom(room);
    });
  }

  private async setRoomInkColor(socket: SocketWithProfile, value: unknown): Promise<void> {
    const profile = this.profile(socket);
    const { roomId, inkColor } = parsePayload(roomInkColorSchema, value);
    await this.withRoomLock(roomId, async () => {
      const room = this.getMemberRoom(roomId, profile.id);
      if (room.status !== 'waiting') throw new GameActionError('Oyun başladıktan sonra kalem rengi değiştirilemez.');
      room.members = room.members.map((member) => member.id === profile.id ? { ...member, inkColor } : member);
      room.updatedAt = Date.now();
      await this.persistRoom(room);
      this.emitRoom(room);
    });
  }

  private async startRoom(socket: SocketWithProfile, value: unknown): Promise<void> {
    const profile = this.profile(socket);
    const { roomId } = parsePayload(roomIdSchema, value);
    await this.withRoomLock(roomId, async () => {
      const room = this.getMemberRoom(roomId, profile.id);
      if (room.hostId !== profile.id) throw new GameActionError('Oyunu yalnızca oda sahibi başlatabilir.');
      if (room.status !== 'waiting' || room.members.length < 2 || room.members.some((member) => !member.ready || !member.connected)) {
        throw new GameActionError('Oyuncular hazır olmadan oyun başlatılamaz.');
      }
      room.status = 'playing';
      room.game = this.makeInitialGame(room);
      room.revision += 1;
      room.updatedAt = Date.now();
      await this.persistRoom(room);
      this.emitRoom(room);
    });
  }

  private makeInitialGame(room: RoomSnapshot): GameState {
    const state = createGame(room.settings.rows, room.settings.cols, room.members.map((member) => member.name), [], 'medium', room.settings.paperStyle,
      room.members.map((member, index) => member.inkColor ?? defaultPenColor(index)));
    return { ...state, players: state.players.map((player, index) => ({ ...player, id: room.members[index]!.id })) };
  }

  private async makeMove(socket: SocketWithProfile, value: unknown): Promise<void> {
    const profile = this.profile(socket);
    const request = parsePayload(moveRequestSchema, value);
    await this.withRoomLock(request.roomId, async () => {
      const room = this.getMemberRoom(request.roomId, profile.id);
      if (room.status !== 'playing' || !room.game) throw new GameActionError('Oyun hamle kabul etmiyor.');
      if (room.members.some((member) => member.id === profile.id && !member.connected)) throw new GameActionError('Bağlantın yeniden kurulana kadar hamle yapamazsın.');
      room.processedMoveIds ??= [];
      if (room.processedMoveIds.includes(request.moveId)) {
        socket.emit('room:state', structuredClone(room));
        return;
      }
      room.game = validateMoveForPlayer(room.game, room.members.map((member) => member.id), profile.id, request);
      room.processedMoveIds.push(request.moveId);
      room.revision += 1;
      room.updatedAt = Date.now();
      if (room.game.phase === 'finished') room.status = 'finished';
      await this.persistRoom(room);
      this.emitRoom(room);
    });
  }

  private async leaveRoom(socket: SocketWithProfile, value: unknown): Promise<void> {
    const profile = this.profile(socket);
    const { roomId } = parsePayload(roomIdSchema, value);
    const room = this.getMemberRoom(roomId, profile.id);
    if (room.hostId === profile.id) {
      await this.closeRoom(room, 'Oyuncu odadan ayrıldı.');
      return;
    }
    if (room.status === 'waiting' || room.status === 'finished') {
      await this.removeMemberFromRoom(room, profile.id);
      socket.leave(room.id);
      return;
    }
    await this.closeRoom(room, 'Bir oyuncu odadan ayrıldı; oyun sona erdi.');
  }

  private getMemberRoom(roomId: string, playerId: string): RoomSnapshot {
    const room = this.rooms.get(roomId);
    if (!room || room.status === 'closed' || !room.members.some((member) => member.id === playerId)) throw new GameActionError('Oda bulunamadı veya erişim iznin yok.');
    return room;
  }

  private emitRoom(room: RoomSnapshot): void {
    this.io.to(room.id).emit('room:state', structuredClone(room));
  }

  private async persistRoom(room: RoomSnapshot): Promise<void> {
    room.updatedAt = Date.now();
    await this.store.saveRoom(room);
  }

  private async closeRoom(room: RoomSnapshot, message: string): Promise<void> {
    await this.withRoomLock(room.id, async () => {
      const current = this.rooms.get(room.id);
      if (!current) return;
      current.status = 'closed';
      current.updatedAt = Date.now();
      for (const member of current.members) {
        const timer = this.disconnectTimers.get(member.id);
        if (timer) clearTimeout(timer);
        this.disconnectTimers.delete(member.id);
        this.roomByPlayer.delete(member.id);
        this.sockets.get(member.id)?.emit('room:closed', { roomId: current.id, message });
        this.sockets.get(member.id)?.leave(current.id);
      }
      const cancelledInvites = await this.store.cancelPendingInvitesForRoom(current.id);
      for (const invite of cancelledInvites) {
        const cached = this.invites.get(invite.id);
        if (cached) cached.status = 'cancelled';
        this.notifyInviteStatus(invite, 'cancelled');
      }
      this.rooms.delete(current.id);
      await this.store.deleteRoom(current.id);
      this.broadcastPresence();
    });
  }

  private async removeMemberFromRoom(room: RoomSnapshot, playerId: string): Promise<void> {
    await this.withRoomLock(room.id, async () => {
      const current = this.rooms.get(room.id);
      if (!current || current.hostId === playerId) return;
      current.members = current.members.filter((member) => member.id !== playerId);
      current.updatedAt = Date.now();
      this.roomByPlayer.delete(playerId);
      const timer = this.disconnectTimers.get(playerId);
      if (timer) clearTimeout(timer);
      this.disconnectTimers.delete(playerId);
      await this.persistRoom(current);
      this.emitRoom(current);
      this.sockets.get(playerId)?.emit('room:left', { roomId: current.id });
      this.broadcastPresence();
    });
  }

  private async markDisconnected(room: RoomSnapshot, playerId: string): Promise<void> {
    await this.withRoomLock(room.id, async () => {
      const current = this.rooms.get(room.id);
      if (!current || !current.members.some((member) => member.id === playerId)) return;
      current.members = current.members.map((member) => member.id === playerId ? { ...member, connected: false } : member);
      current.updatedAt = Date.now();
      await this.persistRoom(current);
      this.emitRoom(current);
      this.scheduleDisconnectExpiry(current, playerId);
    });
  }

  private scheduleDisconnectExpiry(room: RoomSnapshot, playerId: string): void {
    const previous = this.disconnectTimers.get(playerId);
    if (previous) clearTimeout(previous);
    const timer = setTimeout(() => {
      const current = this.rooms.get(room.id);
      if (!current || current.members.some((member) => member.id === playerId && member.connected)) return;
      if (current.hostId === playerId || current.status !== 'waiting') {
        void this.closeRoom(current, 'Oyuncu yeniden bağlanamadı; oda kapatıldı.');
      } else {
        void this.removeMemberFromRoom(current, playerId);
      }
    }, RECONNECT_GRACE_MS);
    timer.unref?.();
    this.disconnectTimers.set(playerId, timer);
  }

  private onDisconnect(socket: SocketWithProfile): void {
    const profile = socket.data.profile;
    if (!profile || this.sockets.get(profile.id)?.id !== socket.id) return;
    this.sockets.delete(profile.id);
    this.profiles.delete(profile.id);
    for (const key of this.eventTimes.keys()) if (key.startsWith(`${socket.id}:`)) this.eventTimes.delete(key);
    this.availablePlayers.delete(profile.id);
    this.leaveMatchmaking(profile.id);
    const roomId = this.roomByPlayer.get(profile.id);
    const room = roomId ? this.rooms.get(roomId) : undefined;
    if (room) void this.markDisconnected(room, profile.id);
    this.broadcastPresence();
  }

  private async withRoomLock<T>(roomId: string, operation: () => Promise<T>): Promise<T> {
    const previous = this.roomLocks.get(roomId) ?? Promise.resolve();
    const task = previous.catch(() => undefined).then(operation);
    const tail = task.then(() => undefined, () => undefined);
    this.roomLocks.set(roomId, tail);
    try {
      return await task;
    } finally {
      if (this.roomLocks.get(roomId) === tail) this.roomLocks.delete(roomId);
    }
  }

  private async withPlayerLock<T>(playerId: string, operation: () => Promise<T>): Promise<T> {
    const previous = this.playerLocks.get(playerId) ?? Promise.resolve();
    const task = previous.catch(() => undefined).then(operation);
    const tail = task.then(() => undefined, () => undefined);
    this.playerLocks.set(playerId, tail);
    try {
      return await task;
    } finally {
      if (this.playerLocks.get(playerId) === tail) this.playerLocks.delete(playerId);
    }
  }
}