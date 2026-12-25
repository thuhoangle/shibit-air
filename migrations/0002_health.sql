CREATE TABLE days (
  user_id TEXT NOT NULL,
  date TEXT NOT NULL,
  data TEXT NOT NULL CHECK (json_valid(data)),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, date)
) WITHOUT ROWID;

CREATE TABLE health_connections (
  user_id TEXT PRIMARY KEY,
  sealed_token TEXT NOT NULL,
  -- A digest of Google's id, only to notice a sign-in with a different account.
  account TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ok', 'failing', 'sign-in-expired')),
  last_sync_at INTEGER,
  band_sync_at INTEGER
) WITHOUT ROWID;

-- One sign-in at a time per person.
CREATE TABLE sign_ins (
  user_id TEXT PRIMARY KEY,
  state TEXT NOT NULL,
  verifier TEXT NOT NULL,
  expires_at INTEGER NOT NULL
) WITHOUT ROWID;
