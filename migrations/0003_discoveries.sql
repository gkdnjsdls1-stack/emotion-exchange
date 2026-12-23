-- Discoveries contain only pre-authored recipe identifiers, never public user stories.
CREATE TABLE discoveries (
  name TEXT PRIMARY KEY NOT NULL,
  discoverer TEXT NOT NULL REFERENCES accounts(id),
  first_holding_id TEXT NOT NULL UNIQUE REFERENCES holdings(id),
  discovered_at INTEGER NOT NULL
);
CREATE TRIGGER discovery_reward AFTER INSERT ON discoveries
BEGIN
  UPDATE accounts SET balance=balance+30 WHERE id=NEW.discoverer;
  INSERT INTO ledger(user_id,kind,name,amount,created_at)
    VALUES(NEW.discoverer,'최초 발견',NEW.name,30,NEW.discovered_at);
END;

-- Recognize previously formed named recipes using only known recipe names and
-- ingredient pairs; publish the system's definition, never a user's bottle data.
WITH recipes(name,a,b) AS (
 VALUES
 ('애틋함','기쁨','슬픔'),
 ('다정한 작별','그리움','안도'),
 ('충만함','기쁨','평온'),
 ('억울함','분노','슬픔'),
 ('고요한 체념','슬픔','평온'),
 ('따뜻한 향수','그리움','기쁨'),
 ('벅찬 결의','설렘','용기'),
 ('경이','호기심','경외감'),
 ('통쾌함','기쁨','분노'),
 ('조용한 결심','용기','슬픔'),
 ('희망','설렘','슬픔'),
 ('고백 직전','설렘','불안'),
 ('떠나보내기 어려운 마음','그리움','불안'),
 ('결의','용기','분노'),
 ('꾸준함','평온','의욕')
), eligible AS (
 SELECT r.name,h.user_id,h.id,h.acquired_at,
 ROW_NUMBER() OVER(PARTITION BY r.name ORDER BY h.acquired_at,h.id) AS ordinal
 FROM recipes r JOIN holdings h ON h.name=r.name
 WHERE json_extract(h.emotion_json,'$.kind')='mixed'
 AND CAST(trim(substr(json_extract(h.emotion_json,'$.property'),instr(json_extract(h.emotion_json,'$.property'),'·')+1)) AS INTEGER) BETWEEN 35 AND 65
 AND (
  (json_extract(h.emotion_json,'$.components[0]')=r.a AND json_extract(h.emotion_json,'$.components[1]')=r.b)
  OR
  (json_extract(h.emotion_json,'$.components[0]')=r.b AND json_extract(h.emotion_json,'$.components[1]')=r.a)
 )
)
INSERT OR IGNORE INTO discoveries(name,discoverer,first_holding_id,discovered_at)
SELECT name,user_id,id,acquired_at FROM eligible WHERE ordinal=1;
