CREATE TABLE dashboard_sessions (
  digest TEXT PRIMARY KEY NOT NULL,
  provider TEXT NOT NULL,
  subject TEXT NOT NULL,
  expires INTEGER NOT NULL,
  FOREIGN KEY (provider, subject) REFERENCES provider_identities(provider, subject)
);
CREATE INDEX session_expiry ON dashboard_sessions(expires);

CREATE TABLE oauth_flows (
  state TEXT PRIMARY KEY NOT NULL,
  browser_digest TEXT NOT NULL,
  provider TEXT NOT NULL,
  linking_session TEXT REFERENCES dashboard_sessions(digest) ON DELETE CASCADE,
  verifier TEXT NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX flow_expiry ON oauth_flows(expires);
CREATE INDEX requests_by_owner ON site_requests(requesting_user_id);
CREATE INDEX requests_by_status ON site_requests(status, desired_slug);
CREATE INDEX identities_by_owner ON provider_identities(user_id);
