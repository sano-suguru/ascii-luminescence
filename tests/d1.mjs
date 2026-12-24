// D1（worker/ のデータベース）の代わり。Node の SQLite を、API が使う分だけ D1 と同じ形で呼べるようにする（単体テスト用。本物に近い確かめは tests/online.mjs の workerd）。
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DIR = join(import.meta.dirname, '../worker/migrations');
export function fakeD1() {
  const db = new DatabaseSync(':memory:');
  for (const f of readdirSync(DIR).sort()) db.exec(readFileSync(join(DIR, f), 'utf8'));
  const stmt = (sql, args = []) => ({
    sql,
    bind: (...a) => stmt(sql, a),
    run: async () => go(sql, args),
    first: async () => go(sql, args).results[0] ?? null,
  });
  // 読む文は行を、書く文は変わった行の数を返す
  const go = (sql, args) => {
    const s = db.prepare(sql);
    if (sql.startsWith('SELECT')) return { results: s.all(...args).map((r) => ({ ...r })), meta: { changes: 0 } };
    return { results: [], meta: { changes: Number(s.run(...args).changes) } };
  };
  let line = Promise.resolve();
  const all = async (list) => {
    db.exec('BEGIN');
    try {
      const out = [];
      for (const s of list) out.push(await s.run());
      db.exec('COMMIT');
      return out;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  };
  return {
    prepare: (sql) => {
      db.prepare(sql); // 書き方の間違いは、ここで投げる
      return stmt(sql);
    },
    // 本物と同じく、1つずつ順に、全部できるか全部やめるか
    batch: (list) => (line = line.catch(() => {}).then(() => all(list))),
    /** テストが中を見るため */
    rows: (sql, ...a) => db.prepare(sql).all(...a),
  };
}
