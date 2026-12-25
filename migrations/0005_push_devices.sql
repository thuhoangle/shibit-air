-- One row per phone that wants notifications. The *_sent_on dates keep each kind to once a day.
CREATE TABLE push_devices (
  endpoint TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  origin TEXT NOT NULL,
  time_zone TEXT NOT NULL,
  bedtime INTEGER NOT NULL CHECK (bedtime IN (0, 1)),
  body INTEGER NOT NULL CHECK (body IN (0, 1)),
  bedtime_sent_on TEXT,
  body_sent_on TEXT
) WITHOUT ROWID;
