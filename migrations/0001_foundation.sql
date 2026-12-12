CREATE TABLE users (
  id TEXT PRIMARY KEY NOT NULL,
  display_name TEXT NOT NULL
);

CREATE TABLE provider_identities (
  provider TEXT NOT NULL CHECK (provider IN ('google', 'facebook', 'instagram')),
  subject TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  PRIMARY KEY (provider, subject)
);

CREATE TABLE site_requests (
  id TEXT PRIMARY KEY NOT NULL,
  requesting_user_id TEXT NOT NULL REFERENCES users(id),
  desired_slug TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined')),
  decision_reason TEXT,
  UNIQUE (id, requesting_user_id, desired_slug)
);

CREATE TABLE sites (
  id TEXT PRIMARY KEY NOT NULL,
  request_id TEXT NOT NULL UNIQUE,
  owner_id TEXT NOT NULL REFERENCES users(id),
  slug TEXT NOT NULL UNIQUE,
  FOREIGN KEY (request_id, owner_id, slug)
    REFERENCES site_requests(id, requesting_user_id, desired_slug)
);

CREATE INDEX sites_by_owner ON sites(owner_id);

CREATE TABLE hostnames (
  hostname TEXT PRIMARY KEY NOT NULL CHECK (hostname <> '' AND hostname = lower(hostname)),
  site_id TEXT NOT NULL UNIQUE REFERENCES sites(id),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'ready', 'failed')),
  failure_reason TEXT
);

CREATE TABLE drafts (
  site_id TEXT PRIMARY KEY NOT NULL REFERENCES sites(id),
  revision INTEGER NOT NULL CHECK (revision > 0),
  content TEXT NOT NULL CHECK (json_valid(content))
);

CREATE TABLE publications (
  site_id TEXT PRIMARY KEY NOT NULL REFERENCES sites(id),
  revision INTEGER NOT NULL CHECK (revision > 0),
  content TEXT NOT NULL CHECK (json_valid(content))
);
