CREATE TABLE IF NOT EXISTS reminder_slots (
 session TEXT PRIMARY KEY REFERENCES reminder_keys(session) ON DELETE CASCADE,
 day TEXT NOT NULL,
 afternoon INTEGER NOT NULL,
 evening INTEGER NOT NULL
);
