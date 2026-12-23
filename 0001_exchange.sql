CREATE TABLE accounts (
  id TEXT PRIMARY KEY NOT NULL,
  balance INTEGER NOT NULL DEFAULT 1000 CHECK(balance >= 0),
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE listings (
  id TEXT PRIMARY KEY NOT NULL,
  creator TEXT NOT NULL REFERENCES accounts(id),
  name TEXT NOT NULL,
  story TEXT NOT NULL,
  category TEXT NOT NULL,
  color TEXT NOT NULL,
  shape INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','listed','sold','rejected','removed')),
  submitted_at INTEGER NOT NULL,
  approved_at INTEGER,
  auto_acquired INTEGER NOT NULL DEFAULT 0,
  sold_at INTEGER
);
--> statement-breakpoint
CREATE INDEX listings_state ON listings(status, approved_at);
--> statement-breakpoint
CREATE INDEX listings_creator ON listings(creator, submitted_at);
--> statement-breakpoint
CREATE TABLE holdings (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES accounts(id),
  listing_id TEXT UNIQUE REFERENCES listings(id),
  emotion_json TEXT NOT NULL,
  category TEXT NOT NULL,
  name TEXT NOT NULL,
  color TEXT NOT NULL,
  paid INTEGER NOT NULL CHECK(paid >= 0),
  acquired_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','used','sold','mixed')),
  purchase_id TEXT
);
--> statement-breakpoint
CREATE INDEX holdings_user ON holdings(user_id, status);
--> statement-breakpoint
CREATE TABLE actions (
  id TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('buy','mix')),
  user_id TEXT NOT NULL REFERENCES accounts(id),
  total INTEGER NOT NULL CHECK(total >= 0),
  created_at INTEGER NOT NULL,
  receipt TEXT
);
--> statement-breakpoint
CREATE TABLE consumption (
  holding_id TEXT PRIMARY KEY NOT NULL REFERENCES holdings(id),
  user_id TEXT NOT NULL REFERENCES accounts(id),
  kind TEXT NOT NULL CHECK(kind IN ('used','sold','mixed')),
  amount INTEGER NOT NULL DEFAULT 0 CHECK(amount >= 0),
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES accounts(id),
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  amount INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX ledger_user ON ledger(user_id, created_at);
--> statement-breakpoint
CREATE TABLE events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('buy','list','sell')),
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX events_window ON events(created_at, category);
--> statement-breakpoint
CREATE TABLE reports (
  id TEXT PRIMARY KEY NOT NULL,
  listing_id TEXT NOT NULL REFERENCES listings(id),
  buyer TEXT NOT NULL REFERENCES accounts(id),
  reason TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  resolved INTEGER NOT NULL DEFAULT 0,
  UNIQUE(listing_id, buyer)
);
--> statement-breakpoint
CREATE TRIGGER listing_cap BEFORE INSERT ON listings
WHEN (SELECT count(*) FROM listings WHERE creator=NEW.creator AND submitted_at >= (CAST((NEW.submitted_at+32400000)/86400000 AS INTEGER)*86400000-32400000)) >= 3
BEGIN
  SELECT RAISE(ABORT,'daily_limit');
END;
--> statement-breakpoint
CREATE TRIGGER listing_approve AFTER UPDATE OF status ON listings
WHEN OLD.status='pending' AND NEW.status='listed'
BEGIN
  UPDATE accounts SET balance=balance+30 WHERE id=NEW.creator;
  INSERT INTO ledger(user_id,kind,name,amount,created_at) VALUES(NEW.creator,'등록 보상',NEW.name,30,NEW.approved_at);
  INSERT INTO events(category,kind,created_at) VALUES(NEW.category,'list',NEW.approved_at);
END;
--> statement-breakpoint
CREATE TRIGGER listing_auto AFTER UPDATE OF auto_acquired ON listings
WHEN OLD.auto_acquired=0 AND NEW.auto_acquired=1 AND NEW.status='listed'
BEGIN
  UPDATE accounts SET balance=balance+30 WHERE id=NEW.creator;
  INSERT INTO ledger(user_id,kind,name,amount,created_at) VALUES(NEW.creator,'자동 매입',NEW.name,30,NEW.approved_at+259200000);
END;
--> statement-breakpoint
CREATE TRIGGER before_community_buy BEFORE INSERT ON holdings
WHEN NEW.listing_id IS NOT NULL
BEGIN
  SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM listings WHERE id=NEW.listing_id AND status='listed' AND creator<>NEW.user_id) THEN RAISE(ABORT,'unavailable') END;
END;
--> statement-breakpoint
CREATE TRIGGER after_community_buy AFTER INSERT ON holdings
WHEN NEW.listing_id IS NOT NULL
BEGIN
  UPDATE accounts SET balance=balance+CAST(NEW.paid*7/10 AS INTEGER) WHERE id=(SELECT creator FROM listings WHERE id=NEW.listing_id AND auto_acquired=0);
  INSERT INTO ledger(user_id,kind,name,amount,created_at)
    SELECT creator,'판매 보상',name,CAST(NEW.paid*7/10 AS INTEGER),NEW.acquired_at FROM listings WHERE id=NEW.listing_id AND auto_acquired=0;
  UPDATE listings SET status='sold',sold_at=NEW.acquired_at WHERE id=NEW.listing_id;
END;
--> statement-breakpoint
CREATE TRIGGER purchase_debit AFTER INSERT ON actions
WHEN NEW.kind='buy'
BEGIN
  UPDATE accounts SET balance=balance-NEW.total WHERE id=NEW.user_id;
END;
--> statement-breakpoint
CREATE TRIGGER before_consume BEFORE INSERT ON consumption
BEGIN
  SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM holdings WHERE id=NEW.holding_id AND user_id=NEW.user_id AND status='active') THEN RAISE(ABORT,'not_active') END;
END;
--> statement-breakpoint
CREATE TRIGGER after_consume AFTER INSERT ON consumption
BEGIN
  UPDATE holdings SET status=NEW.kind WHERE id=NEW.holding_id;
  UPDATE accounts SET balance=balance+NEW.amount WHERE id=NEW.user_id AND NEW.kind='sold';
  INSERT INTO ledger(user_id,kind,name,amount,created_at)
    SELECT NEW.user_id,CASE NEW.kind WHEN 'used' THEN '사용' WHEN 'sold' THEN '매도' ELSE '조제 원료' END,name,NEW.amount,NEW.created_at FROM holdings WHERE id=NEW.holding_id;
  INSERT INTO events(category,kind,created_at)
    SELECT category,'sell',NEW.created_at FROM holdings WHERE id=NEW.holding_id AND NEW.kind='sold';
END;
