CREATE TABLE IF NOT EXISTS reminders (
 endpoint TEXT PRIMARY KEY,
 session TEXT NOT NULL UNIQUE REFERENCES sessions(digest) ON DELETE CASCADE,
 subscription TEXT NOT NULL,
 zone TEXT NOT NULL,
 food_day TEXT,
 lift_week TEXT,
 test INTEGER NOT NULL DEFAULT 0
);
