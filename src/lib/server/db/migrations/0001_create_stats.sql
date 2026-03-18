CREATE TABLE IF NOT EXISTS stats (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  embed_count INTEGER NOT NULL DEFAULT 0,
  detect_count INTEGER NOT NULL DEFAULT 0
);

INSERT OR IGNORE INTO stats (id, embed_count, detect_count) VALUES (1, 0, 0);
