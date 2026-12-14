-- Index pour effacer vite les défis et sessions expirés. N'enlève aucune donnée.
CREATE INDEX IF NOT EXISTS idx_challenges_expires ON challenges(expires);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires);
