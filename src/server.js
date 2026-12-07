// Servidor local de ingestão (127.0.0.1) — recebe conversas da extensão do navegador (ponte).
// Só escuta em loopback, exige token e só aceita JSON. Não usa LLM nem rede externa.
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { readConfig, writeConfig, vaultPath, saveConversation, CONFIG_DIR } from './vault.js';

export const PORT = 47831;
const MAX = 8 * 1024 * 1024;

export function getToken() {
  const cfg = readConfig();
  if (cfg.bridgeToken) return cfg.bridgeToken;
  const t = crypto.randomBytes(24).toString('hex');
  writeConfig({ ...cfg, bridgeToken: t });
  return t;
}

const ok = (m) => typeof m?.text === 'string' && m.text.trim() && (m.role === 'user' || m.role === 'assistant');

export function toConversation(p) {
  const messages = (p.messages || []).filter(ok).map((m) => ({ role: m.role, text: m.text.trim(), ts: m.ts }));
  if (!p.source || !p.chat || !messages.length) throw new Error('payload inválido');
  const now = new Date().toISOString();
  return {
    id: crypto.createHash('sha1').update(`${p.source}:${p.chat}`).digest('hex'),
    source: String(p.source).slice(0, 30).replace(/[^a-z0-9-]/gi, ''),
    title: String(p.title || `${p.source} - ${p.chat === 'principal' ? 'principal' : 'paralela ' + String(p.chat).replace('thread-', '').slice(0, 8)}`).slice(0, 80),
    keepTitle: !p.title, // sem título novo: mantém o já salvo
    project: p.project ? String(p.project).slice(0, 60) : undefined,
    started: now, updated: now, messages, noShrink: true, keepStarted: true,
  };
}

export function serveBridge({ port = PORT } = {}) {
  const token = getToken();
  const vault = vaultPath();
  const srv = http.createServer((req, res) => {
    const send = (code, obj) => {
      try { fs.appendFileSync(path.join(CONFIG_DIR, 'bridge.log'), `${new Date().toISOString()} ${req.method} ${req.url} origin=${req.headers.origin || '-'} -> ${code} ${obj.status || obj.error || ''}\n`); } catch {}
      res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj));
    };
    if (req.method === 'OPTIONS') return send(204, {});
    if (req.method === 'GET' && req.url === '/ping') return send(200, { ok: true, app: 'memoria-ia' });
    if (req.method !== 'POST' || req.url !== '/ingest') return send(404, { error: 'não encontrado' });
    if (req.headers['x-memoria-token'] !== token) return send(401, { error: 'token inválido' });
    if (!String(req.headers['content-type'] || '').startsWith('application/json')) return send(415, { error: 'use JSON' });
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > MAX) { send(413, { error: 'grande demais' }); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      try {
        const r = saveConversation(vault, toConversation(JSON.parse(Buffer.concat(chunks).toString('utf8'))));
        send(200, { status: r.status });
      } catch (e) { send(400, { error: String(e.message) }); }
    });
  });
  srv.listen(port, '127.0.0.1', () => console.log(`memoria bridge em http://127.0.0.1:${port}`));
  return srv;
}
