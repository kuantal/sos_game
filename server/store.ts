import { readFile } from 'node:fs/promises';
import { Pool } from 'pg';
import type { InviteRecord, RoomSnapshot, SessionProfile } from '../src/online-types.js';

export class GameStore {
  private readonly pool: Pool | null;
  private readonly sessions = new Map<string, SessionProfile>();
  private readonly rooms = new Map<string, RoomSnapshot>();
  private readonly invites = new Map<string, InviteRecord>();

  constructor(databaseUrl = process.env.DATABASE_URL) {
    if (!databaseUrl && process.env.NODE_ENV === 'production') {
      throw new Error('Production ortamında DATABASE_URL zorunludur.');
    }
    this.pool = databaseUrl ? new Pool({ connectionString: databaseUrl, max: 10 }) : null;
  }

  async initialize(): Promise<void> {
    if (!this.pool) {
      console.warn('DATABASE_URL ayarlı değil; oturum/oda verileri yalnızca bellekte tutulacak.');
      return;
    }
    const migration = await readFile(new URL('./migrations/001_initial.sql', import.meta.url), 'utf8');
    await this.pool.query(migration);
  }

  async close(): Promise<void> {
    await this.pool?.end();
  }

  async cleanupExpired(): Promise<void> {
    if (this.pool) {
      await this.pool.query("DELETE FROM game_invites WHERE expires_at < NOW()");
      await this.pool.query("DELETE FROM guest_sessions WHERE expires_at < NOW()");
      await this.pool.query("DELETE FROM game_rooms WHERE status IN ('closed', 'finished') AND updated_at < NOW() - INTERVAL '30 days'");
      await this.pool.query(
        `DELETE FROM guest_profiles p WHERE p.created_at < NOW() - INTERVAL '30 days'
          AND NOT EXISTS (SELECT 1 FROM guest_sessions s WHERE s.id = p.id)
          AND NOT EXISTS (SELECT 1 FROM game_invites i WHERE i.from_player_id = p.id OR i.to_player_id = p.id)
          AND NOT EXISTS (
            SELECT 1 FROM game_rooms r WHERE r.status IN ('waiting', 'playing')
              AND r.snapshot->'members' @> jsonb_build_array(jsonb_build_object('id', p.id))
          )`,
      );
      return;
    }
    const now = Date.now();
    for (const [hash, session] of this.sessions) if (session.expiresAt <= now) this.sessions.delete(hash);
    for (const [id, invite] of this.invites) if (invite.expiresAt <= now || invite.status !== 'pending') this.invites.delete(id);
    for (const [id, room] of this.rooms) if (room.status === 'closed' || room.status === 'finished') this.rooms.delete(id);
  }

  async saveSession(session: SessionProfile): Promise<void> {
    if (this.pool) {
      await this.pool.query(
        `INSERT INTO guest_profiles (id, display_name) VALUES ($1, $2)
         ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name`,
        [session.id, session.name],
      );
      await this.pool.query(
        `INSERT INTO guest_sessions (id, token_hash, expires_at) VALUES ($1, $2, to_timestamp($3 / 1000.0))
         ON CONFLICT (id) DO UPDATE SET token_hash = EXCLUDED.token_hash, expires_at = EXCLUDED.expires_at`,
        [session.id, session.tokenHash, session.expiresAt],
      );
      return;
    }
    this.sessions.set(session.tokenHash, session);
  }

  async getSession(tokenHash: string): Promise<SessionProfile | null> {
    if (this.pool) {
      const { rows } = await this.pool.query(
        `SELECT p.id, p.display_name AS name, s.token_hash, EXTRACT(EPOCH FROM s.expires_at) * 1000 AS expires_at
         FROM guest_sessions s JOIN guest_profiles p ON p.id = s.id
         WHERE s.token_hash = $1 AND s.expires_at > NOW()`,
        [tokenHash],
      );
      const row = rows[0];
      return row ? { id: row.id, name: row.name, tokenHash: row.token_hash, expiresAt: Number(row.expires_at) } : null;
    }
    const session = this.sessions.get(tokenHash);
    if (!session || session.expiresAt <= Date.now()) {
      this.sessions.delete(tokenHash);
      return null;
    }
    return session;
  }

  async deleteSession(tokenHash: string): Promise<void> {
    if (this.pool) {
      await this.pool.query('DELETE FROM guest_sessions WHERE token_hash = $1', [tokenHash]);
      return;
    }
    this.sessions.delete(tokenHash);
  }

  async saveRoom(room: RoomSnapshot): Promise<void> {
    if (this.pool) {
      await this.pool.query(
        `INSERT INTO game_rooms (id, status, snapshot) VALUES ($1, $2, $3::jsonb)
         ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, snapshot = EXCLUDED.snapshot, updated_at = NOW()`,
        [room.id, room.status, JSON.stringify(room)],
      );
      return;
    }
    this.rooms.set(room.id, structuredClone(room));
  }

  async loadRooms(): Promise<RoomSnapshot[]> {
    if (this.pool) {
      const { rows } = await this.pool.query("SELECT snapshot FROM game_rooms WHERE status IN ('waiting', 'playing')");
      return rows.map(({ snapshot }) => snapshot as RoomSnapshot);
    }
    return [...this.rooms.values()].filter((room) => room.status === 'waiting' || room.status === 'playing').map((room) => structuredClone(room));
  }

  async deleteRoom(roomId: string): Promise<void> {
    if (this.pool) {
      await this.pool.query("UPDATE game_rooms SET status = 'closed', updated_at = NOW() WHERE id = $1", [roomId]);
      return;
    }
    this.rooms.delete(roomId);
  }

  async saveInvite(invite: InviteRecord): Promise<void> {
    if (this.pool) {
      await this.pool.query(
        `INSERT INTO game_invites (id, from_player_id, to_player_id, room_id, status, token_hash, invite_data, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, to_timestamp($8 / 1000.0))
         ON CONFLICT (id) DO UPDATE SET to_player_id = EXCLUDED.to_player_id, status = EXCLUDED.status,
           token_hash = EXCLUDED.token_hash, invite_data = EXCLUDED.invite_data, expires_at = EXCLUDED.expires_at`,
        [invite.id, invite.fromPlayerId, invite.toPlayerId, invite.roomId, invite.status, invite.tokenHash, JSON.stringify(invite), invite.expiresAt],
      );
      return;
    }
    this.invites.set(invite.id, structuredClone(invite));
  }

  async cancelPendingInvitesForRoom(roomId: string): Promise<InviteRecord[]> {
    if (this.pool) {
      const { rows } = await this.pool.query(
        `UPDATE game_invites SET status = 'cancelled', invite_data = jsonb_set(invite_data, '{status}', '"cancelled"'::jsonb)
         WHERE room_id = $1 AND status = 'pending' RETURNING invite_data`,
        [roomId],
      );
      return rows.map(({ invite_data }) => invite_data as InviteRecord);
    }
    const cancelled: InviteRecord[] = [];
    for (const invite of this.invites.values()) {
      if (invite.roomId !== roomId || invite.status !== 'pending') continue;
      invite.status = 'cancelled';
      cancelled.push(structuredClone(invite));
    }
    return cancelled;
  }

  async findInviteById(inviteId: string): Promise<InviteRecord | null> {
    if (this.pool) {
      const { rows } = await this.pool.query('SELECT invite_data FROM game_invites WHERE id = $1', [inviteId]);
      return rows[0]?.invite_data as InviteRecord ?? null;
    }
    const invite = this.invites.get(inviteId);
    return invite ? structuredClone(invite) : null;
  }

  async findInviteByTokenHash(tokenHash: string): Promise<InviteRecord | null> {
    if (this.pool) {
      const { rows } = await this.pool.query('SELECT invite_data FROM game_invites WHERE token_hash = $1', [tokenHash]);
      return rows[0]?.invite_data as InviteRecord ?? null;
    }
    const invite = [...this.invites.values()].find((item) => item.tokenHash === tokenHash);
    return invite ? structuredClone(invite) : null;
  }

  async loadPendingInvitesFor(playerId: string): Promise<InviteRecord[]> {
    if (this.pool) {
      const { rows } = await this.pool.query(
        "SELECT invite_data FROM game_invites WHERE status = 'pending' AND expires_at > NOW() AND (to_player_id = $1 OR from_player_id = $1)",
        [playerId],
      );
      return rows.map(({ invite_data }) => invite_data as InviteRecord);
    }
    return [...this.invites.values()]
      .filter((invite) => invite.status === 'pending' && invite.expiresAt > Date.now()
        && (invite.toPlayerId === playerId || invite.fromPlayerId === playerId))
      .map((invite) => structuredClone(invite));
  }
}