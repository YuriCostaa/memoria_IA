// Índice de busca local (SQLite FTS5 via node:sqlite). Descartável: reconstruído a partir do cofre.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { walkConversations, loadConversation } from './vault.js';

export function openIndex(vault) {
  fs.mkdirSync(path.join(vault, '.memoria'), { recursive: true });
  const db = new DatabaseSync(path.join(vault, '.memoria', 'index.db'));
  db.exec(`
    CREATE TABLE IF NOT EXISTS docs(path TEXT PRIMARY KEY, mtime REAL, id TEXT, source TEXT, title TEXT, project TEXT, updated TEXT, machine TEXT);
    CREATE VIRTUAL TABLE IF NOT EXISTS fts USING fts5(path UNINDEXED, title, body, tokenize='unicode61 remove_diacritics 2');
  `);
  return db;
}

export function sync(vault) {
  const db = openIndex(vault);
  const seen = new Set();
  let changed = 0;
  const get = db.prepare('SELECT mtime FROM docs WHERE path=?');
  for (const file of walkConversations(vault)) {
    seen.add(file);
    const mtime = fs.statSync(file).mtimeMs;
    const row = get.get(file);
    if (row && row.mtime === mtime) continue;
    const { meta, body } = loadConversation(file);
    db.prepare('DELETE FROM fts WHERE path=?').run(file);
    db.prepare('INSERT OR REPLACE INTO docs VALUES(?,?,?,?,?,?,?,?)')
      .run(file, mtime, meta.id ?? '', meta.source ?? '', meta.title ?? '', meta.project ?? '', meta.updated ?? '', meta.machine ?? '');
    db.prepare('INSERT INTO fts(path,title,body) VALUES(?,?,?)').run(file, meta.title ?? '', body);
    changed++;
  }
  for (const { path: p } of db.prepare('SELECT path FROM docs').all()) {
    if (!seen.has(p)) { db.prepare('DELETE FROM docs WHERE path=?').run(p); db.prepare('DELETE FROM fts WHERE path=?').run(p); changed++; }
  }
  return { db, changed };
}

const ftsQuery = (q) => q.split(/\s+/).filter(Boolean).map((t) => `"${t.replace(/"/g, '')}"`).join(' ');

export function search(vault, query, { limit = 10, source } = {}) {
  const { db } = sync(vault);
  const sql = `SELECT d.path, d.id, d.source, d.title, d.project, d.updated, d.machine,
      snippet(fts, 2, '«', '»', ' … ', 24) AS snip
    FROM fts JOIN docs d ON d.path = fts.path
    WHERE fts MATCH ? ${source ? 'AND d.source = ?' : ''} ORDER BY rank LIMIT ?`;
  const args = source ? [ftsQuery(query), source, limit] : [ftsQuery(query), limit];
  return db.prepare(sql).all(...args);
}

export function list(vault, { limit = 20, source, project } = {}) {
  const { db } = sync(vault);
  const where = [], args = [];
  if (source) { where.push('source=?'); args.push(source); }
  if (project) { where.push('project=?'); args.push(project); }
  return db.prepare(`SELECT path,id,source,title,project,updated,machine FROM docs ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY updated DESC LIMIT ?`).all(...args, limit);
}

// Resolve por id (prefixo) ou, se não achar, pela melhor correspondência de busca.
export function resolve(vault, ref) {
  const { db } = sync(vault);
  const byId = db.prepare('SELECT path FROM docs WHERE id LIKE ? ORDER BY updated DESC LIMIT 1').get(ref + '%');
  if (byId) return byId.path;
  if (ref === 'last' || ref === 'ultima') return list(vault, { limit: 1 })[0]?.path;
  return search(vault, ref, { limit: 1 })[0]?.path;
}
