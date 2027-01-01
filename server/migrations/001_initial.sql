CREATE TABLE IF NOT EXISTS guest_profiles (
  id TEXT PRIMARY KEY,
  display_name VARCHAR(18) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS guest_sessions (
  id TEXT PRIMARY KEY REFERENCES guest_profiles(id) ON DELETE CASCADE,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS guest_sessions_expiry_idx ON guest_sessions(expires_at);

CREATE TABLE IF NOT EXISTS game_rooms (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('waiting', 'playing', 'finished', 'closed')),
  snapshot JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS game_rooms_status_idx ON game_rooms(status);

CREATE TABLE IF NOT EXISTS game_invites (
  id TEXT PRIMARY KEY,
  from_player_id TEXT NOT NULL REFERENCES guest_profiles(id) ON DELETE CASCADE,
  to_player_id TEXT REFERENCES guest_profiles(id) ON DELETE CASCADE,
  room_id TEXT NOT NULL REFERENCES game_rooms(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled', 'expired')),
  token_hash CHAR(64) UNIQUE,
  invite_data JSONB NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS game_invites_target_idx ON game_invites(to_player_id, status, expires_at);