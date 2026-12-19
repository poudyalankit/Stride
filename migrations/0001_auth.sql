CREATE TABLE IF NOT EXISTS owner_identity (
  singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
  subject TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  digest TEXT PRIMARY KEY,
  subject TEXT NOT NULL,
  expires INTEGER NOT NULL
);
