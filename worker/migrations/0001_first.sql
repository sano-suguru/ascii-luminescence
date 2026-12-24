-- オンラインの記録（D1）。who は、遊ぶ人の番号を SHA-256 で縮めた物（元の番号には戻せない）。IP・名前・自由な文章は、どの表にも入れない。
-- 期限：week の付いた物は、その次の週まで。people は、最後に受け取ってから26週まで（worker/index.ts の sweep）。
-- 索引は書き込みの数に入る（無料の枠）ので、要る物だけにする。UNIQUE の week が先頭なので、週ごとの読み出しと片付けにも使える。
CREATE TABLE embers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  week INTEGER NOT NULL,
  place TEXT NOT NULL,
  who TEXT NOT NULL,
  h INTEGER NOT NULL,
  cell INTEGER NOT NULL,
  killer TEXT NOT NULL,
  gift TEXT NOT NULL,
  lv INTEGER NOT NULL,
  avenged INTEGER NOT NULL DEFAULT 0,
  made INTEGER NOT NULL,
  trace TEXT,
  UNIQUE (week, place, who)
);
CREATE TABLE notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  week INTEGER NOT NULL,
  place TEXT NOT NULL,
  who TEXT NOT NULL,
  h INTEGER NOT NULL,
  cell INTEGER NOT NULL,
  t INTEGER NOT NULL,
  w INTEGER NOT NULL,
  thanks INTEGER NOT NULL DEFAULT 0,
  made INTEGER NOT NULL,
  UNIQUE (week, place, who)
);
-- 「助かった」と敵討ちの印（同じ人が、同じ物に1回だけ付けられるように）
CREATE TABLE marks (
  week INTEGER NOT NULL,
  kind TEXT NOT NULL,
  id INTEGER NOT NULL,
  who TEXT NOT NULL,
  PRIMARY KEY (week, kind, id, who)
) WITHOUT ROWID;
-- 受け取った数の合計（書き置きや残り火が期限で消えた後も、タイトルに出すため）
CREATE TABLE people (
  who TEXT PRIMARY KEY,
  thanks INTEGER NOT NULL DEFAULT 0,
  avenged INTEGER NOT NULL DEFAULT 0,
  week INTEGER NOT NULL
) WITHOUT ROWID;
