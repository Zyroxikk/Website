BEGIN;
ALTER TABLE cosmetics ADD COLUMN IF NOT EXISTS price INTEGER NOT NULL DEFAULT 0 CHECK(price BETWEEN 0 AND 1000000);
CREATE TABLE IF NOT EXISTS wallets(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, balance BIGINT NOT NULL DEFAULT 0 CHECK(balance BETWEEN 0 AND 1000000000));
CREATE TABLE IF NOT EXISTS inventory(user_id TEXT REFERENCES users(id) ON DELETE CASCADE, cosmetic_id TEXT REFERENCES cosmetics(id) ON DELETE CASCADE, acquired BIGINT NOT NULL, PRIMARY KEY(user_id,cosmetic_id));
CREATE TABLE IF NOT EXISTS coin_history(id BIGSERIAL PRIMARY KEY,user_id TEXT REFERENCES users(id) ON DELETE CASCADE, delta BIGINT NOT NULL, reason TEXT NOT NULL, created BIGINT NOT NULL);
CREATE INDEX IF NOT EXISTS coin_history_user ON coin_history(user_id,id DESC);
CREATE TABLE IF NOT EXISTS gift_codes(hash TEXT PRIMARY KEY, coins INTEGER NOT NULL CHECK(coins BETWEEN 0 AND 1000000), cosmetic_id TEXT REFERENCES cosmetics(id) ON DELETE CASCADE, expires BIGINT NOT NULL, used_by TEXT, CHECK(coins>0 OR cosmetic_id IS NOT NULL));
CREATE TABLE IF NOT EXISTS blocks(user_id TEXT REFERENCES users(id) ON DELETE CASCADE, blocked_id TEXT REFERENCES users(id) ON DELETE CASCADE, PRIMARY KEY(user_id,blocked_id), CHECK(user_id<>blocked_id));
INSERT INTO inventory SELECT DISTINCT e.user_id,e.cosmetic_id,EXTRACT(EPOCH FROM NOW())::BIGINT FROM equipped e JOIN users u ON u.id=e.user_id JOIN cosmetics c ON c.id=e.cosmetic_id ON CONFLICT DO NOTHING;
CREATE OR REPLACE FUNCTION amy_buy(p_user TEXT,p_item TEXT,p_now BIGINT,p_expected INTEGER) RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE cost INTEGER; bal BIGINT;
BEGIN
 SELECT price INTO cost FROM cosmetics WHERE id=p_item FOR SHARE;
 IF NOT FOUND THEN RETURN 'missing'; END IF;
 INSERT INTO wallets(user_id) VALUES(p_user) ON CONFLICT DO NOTHING;
 SELECT balance INTO bal FROM wallets WHERE user_id=p_user FOR UPDATE;
 IF EXISTS(SELECT 1 FROM inventory WHERE user_id=p_user AND cosmetic_id=p_item) THEN RETURN 'owned'; END IF;
 IF p_expected IS NOT NULL AND cost<>p_expected THEN RETURN 'price_changed'; END IF;
 IF bal<cost THEN RETURN 'funds'; END IF;
 UPDATE wallets SET balance=balance-cost WHERE user_id=p_user;
 INSERT INTO inventory VALUES(p_user,p_item,p_now);
 IF cost>0 THEN INSERT INTO coin_history(user_id,delta,reason,created) VALUES(p_user,-cost,'purchase',p_now); END IF;
 RETURN 'ok';
END $$;
CREATE OR REPLACE FUNCTION amy_grant(p_user TEXT,p_coins INTEGER,p_now BIGINT) RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE bal BIGINT;
BEGIN
 IF p_coins<1 OR p_coins>1000000 THEN RETURN 'invalid'; END IF;
 INSERT INTO wallets(user_id) VALUES(p_user) ON CONFLICT DO NOTHING;
 SELECT balance INTO bal FROM wallets WHERE user_id=p_user FOR UPDATE;
 IF bal+p_coins>1000000000 THEN RETURN 'limit'; END IF;
 UPDATE wallets SET balance=balance+p_coins WHERE user_id=p_user;
 INSERT INTO coin_history(user_id,delta,reason,created) VALUES(p_user,p_coins,'owner_grant',p_now);
 RETURN 'ok';
END $$;
CREATE OR REPLACE FUNCTION amy_redeem(p_user TEXT,p_hash TEXT,p_now BIGINT) RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE g gift_codes%ROWTYPE; bal BIGINT;
BEGIN
 SELECT * INTO g FROM gift_codes WHERE hash=p_hash AND expires>p_now AND used_by IS NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN 'invalid'; END IF;
 INSERT INTO wallets(user_id) VALUES(p_user) ON CONFLICT DO NOTHING;
 SELECT balance INTO bal FROM wallets WHERE user_id=p_user FOR UPDATE;
 IF bal+g.coins>1000000000 THEN RETURN 'limit'; END IF;
 UPDATE gift_codes SET used_by=p_user WHERE hash=p_hash;
 IF g.coins>0 THEN UPDATE wallets SET balance=balance+g.coins WHERE user_id=p_user;
 INSERT INTO coin_history(user_id,delta,reason,created) VALUES(p_user,g.coins,'gift',p_now); END IF;
 IF g.cosmetic_id IS NOT NULL THEN INSERT INTO inventory VALUES(p_user,g.cosmetic_id,p_now) ON CONFLICT DO NOTHING; END IF;
 RETURN 'ok';
END $$;


CREATE TABLE IF NOT EXISTS client_presence (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    share_online BOOLEAN NOT NULL DEFAULT FALSE,
    show_badge BOOLEAN NOT NULL DEFAULT TRUE,
    last_seen BIGINT NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS world_invites (
    sender TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    recipient TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    address TEXT NOT NULL,
    expires BIGINT NOT NULL,
    PRIMARY KEY(sender, recipient),
    CHECK(sender <> recipient)
);
CREATE INDEX IF NOT EXISTS world_invites_recipient ON world_invites(recipient, expires);

CREATE TABLE IF NOT EXISTS daily_rewards(
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 day BIGINT NOT NULL
);
CREATE OR REPLACE FUNCTION amy_claim_daily(p_user TEXT,p_now BIGINT) RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE bal BIGINT;
BEGIN
 INSERT INTO wallets(user_id) VALUES(p_user) ON CONFLICT DO NOTHING;
 SELECT balance INTO bal FROM wallets WHERE user_id=p_user FOR UPDATE;
 IF bal+300>1000000000 THEN RETURN 'limit'; END IF;
 INSERT INTO daily_rewards VALUES(p_user,p_now/86400) ON CONFLICT(user_id)
  DO UPDATE SET day=excluded.day WHERE daily_rewards.day<excluded.day;
 IF NOT FOUND THEN RETURN 'already'; END IF;
 UPDATE wallets SET balance=balance+300 WHERE user_id=p_user;
 INSERT INTO coin_history(user_id,delta,reason,created) VALUES(p_user,300,'daily',p_now);
 RETURN 'ok';
END $$;
COMMIT;
