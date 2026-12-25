CREATE TABLE settings (
  user_id TEXT PRIMARY KEY,
  data TEXT NOT NULL CHECK (json_valid(data))
) WITHOUT ROWID;

CREATE TABLE period_starts (
  user_id TEXT NOT NULL,
  date TEXT NOT NULL,
  PRIMARY KEY (user_id, date)
) WITHOUT ROWID;

CREATE TABLE feelings (
  user_id TEXT NOT NULL,
  date TEXT NOT NULL,
  names TEXT NOT NULL CHECK (json_valid(names)),
  PRIMARY KEY (user_id, date)
) WITHOUT ROWID;

CREATE TABLE dismissed_alerts (
  user_id TEXT NOT NULL,
  date TEXT NOT NULL,
  rule TEXT NOT NULL,
  PRIMARY KEY (user_id, date, rule)
) WITHOUT ROWID;

CREATE TABLE sample_calendars (
  user_id TEXT NOT NULL,
  id TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('on', 'off', 'removed')),
  PRIMARY KEY (user_id, id)
) WITHOUT ROWID;
