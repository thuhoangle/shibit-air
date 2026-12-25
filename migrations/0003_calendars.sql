-- busy_times is the last successful read: a JSON list of [start, end] in milliseconds.
CREATE TABLE calendars (
  user_id TEXT NOT NULL,
  id TEXT NOT NULL,
  label TEXT NOT NULL CHECK (label IN ('personal', 'work')),
  is_on INTEGER NOT NULL DEFAULT 1 CHECK (is_on IN (0, 1)),
  sealed_token TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ok', 'failing', 'sign-in-expired', 'blocked')),
  last_sync_at INTEGER,
  busy_times TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(busy_times)),
  PRIMARY KEY (user_id, id)
) WITHOUT ROWID;

-- Sign-ins last ten minutes, so the old table is replaced and not copied.
DROP TABLE sign_ins;

-- One sign-in at a time per person. A calendar has either a label (new) or an id (reconnect).
CREATE TABLE sign_ins (
  user_id TEXT PRIMARY KEY,
  provider TEXT NOT NULL CHECK (provider IN ('health', 'calendar')),
  label TEXT CHECK (label IN ('personal', 'work')),
  calendar_id TEXT,
  state TEXT NOT NULL,
  verifier TEXT NOT NULL,
  expires_at INTEGER NOT NULL
) WITHOUT ROWID;
