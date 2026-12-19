CREATE TABLE entries (
 seq INTEGER PRIMARY KEY AUTOINCREMENT,
 owner TEXT NOT NULL,
 id TEXT NOT NULL,
 body TEXT NOT NULL,
 UNIQUE(owner,id)
);
--> statement-breakpoint
CREATE INDEX by_owner ON entries(owner,seq);
