import type { GameState, PaperStyle, PenColor } from './game.js';

export type RoomStatus = 'waiting' | 'playing' | 'finished' | 'closed';
export type PresenceStatus = 'available' | 'in-room' | 'in-queue' | 'offline';

export interface PublicPlayer {
  id: string;
  name: string;
  status: PresenceStatus;
}

export interface LobbyStats {
  connectedPlayers: number;
  readyPlayers: number;
}

export interface RoomMember {
  id: string;
  name: string;
  inkColor?: PenColor;
  ready: boolean;
  connected: boolean;
}

export interface RoomSettings {
  rows: number;
  cols: number;
  paperStyle: PaperStyle;
}

export interface RoomSnapshot {
  id: string;
  hostId: string;
  status: RoomStatus;
  settings: RoomSettings;
  members: RoomMember[];
  game: GameState | null;
  revision: number;
  processedMoveIds?: string[];
  updatedAt: number;
}

export interface InviteRecord {
  id: string;
  fromPlayerId: string;
  fromName: string;
  toPlayerId: string | null;
  toName?: string;
  roomId: string;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled' | 'expired';
  expiresAt: number;
  tokenHash: string | null;
}

export interface InviteNotice {
  id: string;
  fromPlayerId: string;
  fromName: string;
  roomId: string;
  expiresAt: number;
}

export interface SessionProfile {
  id: string;
  name: string;
  tokenHash: string;
  expiresAt: number;
}