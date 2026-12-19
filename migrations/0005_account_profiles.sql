-- Preserve existing offline identifiers. A new registration gets a fresh one,
-- even if the Google subject was previously used and then deleted.
CREATE TABLE IF NOT EXISTS account_profiles (
 subject TEXT PRIMARY KEY,
 profile TEXT
);
INSERT OR IGNORE INTO account_profiles(subject)
 SELECT subject FROM sessions UNION SELECT owner FROM entries UNION SELECT subject FROM owner_identity;
CREATE TABLE IF NOT EXISTS deletion_checks (
 session TEXT PRIMARY KEY REFERENCES sessions(digest) ON DELETE CASCADE,
 challenge TEXT NOT NULL UNIQUE,
 expires INTEGER NOT NULL,
 verified INTEGER NOT NULL DEFAULT 0
);
