CREATE TABLE media (
  site_id TEXT NOT NULL REFERENCES sites(id),
  id TEXT NOT NULL CHECK (id <> ''),
  content_type TEXT NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
  bytes INTEGER NOT NULL CHECK (bytes > 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  PRIMARY KEY (site_id, id)
);
