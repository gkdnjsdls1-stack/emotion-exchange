CREATE TABLE identities (
  id TEXT PRIMARY KEY NOT NULL,
  recovery_hash TEXT UNIQUE NOT NULL,
  is_admin INTEGER NOT NULL DEFAULT 0 CHECK(is_admin IN (0,1)),
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX one_admin ON identities(is_admin) WHERE is_admin=1;
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES identities(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX session_user ON sessions(user_id,expires_at);
CREATE TABLE auth_limits (
  k TEXT PRIMARY KEY NOT NULL,
  count INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
