-- One-off personal reset requested by the current owner, 2026-12-24.
-- Keep all market records and their foreign keys intact. Move only the unique
-- administrator's login and existing sessions to a fresh 1,000 E account.
-- A durable marker prevents repeated resets, even if this SQL is run again.
CREATE TABLE IF NOT EXISTS owner_personal_reset_20261224 (
  id INTEGER PRIMARY KEY CHECK(id=1),
  old_id TEXT,
  new_id TEXT,
  recovery_hash TEXT
);

-- The entire account transfer happens as one atomic INSERT with a trigger.
-- The keyed recovery digest is held transiently and cleared before commit.
CREATE TRIGGER IF NOT EXISTS owner_personal_reset_20261224_apply
AFTER INSERT ON owner_personal_reset_20261224
WHEN NEW.old_id IS NOT NULL
BEGIN
  INSERT INTO accounts(id,balance,created_at)
    VALUES(NEW.new_id,1000,CAST(strftime('%s','now') AS INTEGER)*1000);
  UPDATE identities
    SET recovery_hash='archived:'||lower(hex(randomblob(32))),is_admin=0
    WHERE id=NEW.old_id AND is_admin=1 AND recovery_hash=NEW.recovery_hash;
  SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'admin_reset_target_changed') END;
  INSERT INTO identities(id,recovery_hash,is_admin,created_at)
    VALUES(NEW.new_id,NEW.recovery_hash,1,CAST(strftime('%s','now') AS INTEGER)*1000);
  UPDATE sessions SET user_id=NEW.new_id WHERE user_id=NEW.old_id;
  DELETE FROM identities WHERE id=NEW.old_id;
  UPDATE owner_personal_reset_20261224 SET recovery_hash=NULL WHERE id=NEW.id;
END;

INSERT INTO owner_personal_reset_20261224(id,old_id,new_id,recovery_hash)
  SELECT 1,id,lower(hex(randomblob(16))),recovery_hash
  FROM identities
  WHERE is_admin=1 AND NOT EXISTS(SELECT 1 FROM owner_personal_reset_20261224);

DROP TRIGGER IF EXISTS owner_personal_reset_20261224_apply;

-- A fresh installation without an administrator must never reset its future
-- owner, even if the migration is re-run later.
INSERT INTO owner_personal_reset_20261224(id)
  SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM owner_personal_reset_20261224);
