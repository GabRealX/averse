-- AVERSE synchro : tout ce que le serveur stocke est soit un identifiant, soit un blob opaque (déjà chiffré).
CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  created INTEGER NOT NULL,
  used_bytes INTEGER NOT NULL DEFAULT 0,
  seq INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE invites (
  hash TEXT PRIMARY KEY,
  created INTEGER NOT NULL,
  expires INTEGER NOT NULL,
  used INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE passkeys (
  cred_id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  pubkey TEXT NOT NULL,
  counter INTEGER NOT NULL DEFAULT 0,
  transports TEXT,
  prf INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL,
  FOREIGN KEY (account_id) REFERENCES accounts(id)
);
CREATE INDEX idx_passkeys_account ON passkeys(account_id);

CREATE TABLE sessions (
  sid TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  expires INTEGER NOT NULL,
  created INTEGER NOT NULL,
  FOREIGN KEY (account_id) REFERENCES accounts(id)
);
CREATE INDEX idx_sessions_account ON sessions(account_id);

CREATE TABLE challenges (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  payload TEXT NOT NULL,
  expires INTEGER NOT NULL,
  used INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE items (
  id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  rev INTEGER NOT NULL DEFAULT 0,
  updated INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  size INTEGER NOT NULL DEFAULT 0,
  nchunks INTEGER NOT NULL DEFAULT 0,
  seq INTEGER NOT NULL DEFAULT 0,      -- ordre d'écriture côté serveur (pull incrémental), jamais l'heure du client
  PRIMARY KEY (account_id, id),
  FOREIGN KEY (account_id) REFERENCES accounts(id)
);
CREATE INDEX idx_items_seq ON items(account_id, seq);

CREATE TABLE chunks (
  account_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  n INTEGER NOT NULL,
  data BLOB NOT NULL,
  PRIMARY KEY (account_id, item_id, n),
  FOREIGN KEY (account_id, item_id) REFERENCES items(account_id, id)
);

CREATE TABLE wraps (
  account_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  lookup TEXT NOT NULL DEFAULT '',
  blob BLOB NOT NULL,
  updated INTEGER NOT NULL,
  PRIMARY KEY (account_id, kind, lookup),
  FOREIGN KEY (account_id) REFERENCES accounts(id)
);

CREATE TABLE pairings (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  created INTEGER NOT NULL,
  expires INTEGER NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  a_pub TEXT,
  b_pub TEXT,
  wrap BLOB,
  join_hash TEXT                      -- hash du secret remis au seul appareil qui a rejoint
);
