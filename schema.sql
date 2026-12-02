CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT NOT NULL, created BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS challenges (id TEXT PRIMARY KEY, name TEXT NOT NULL, expires BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS pairs (hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS cosmetics (id TEXT PRIMARY KEY, name TEXT NOT NULL, type TEXT NOT NULL CHECK(type IN ('cape','badge','icon','wing')), texture TEXT NOT NULL, created BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS equipped (user_id TEXT NOT NULL, type TEXT NOT NULL, cosmetic_id TEXT NOT NULL, PRIMARY KEY(user_id,type));
CREATE TABLE IF NOT EXISTS friends (a TEXT NOT NULL, b TEXT NOT NULL, sender TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('pending','accepted')), PRIMARY KEY(a,b));
CREATE INDEX IF NOT EXISTS friends_b ON friends(b);
CREATE INDEX IF NOT EXISTS sessions_expires ON sessions(expires);
CREATE INDEX IF NOT EXISTS challenges_expires ON challenges(expires);
CREATE INDEX IF NOT EXISTS pairs_expires ON pairs(expires);

CREATE UNIQUE INDEX IF NOT EXISTS users_name_lower ON users (lower(name));
