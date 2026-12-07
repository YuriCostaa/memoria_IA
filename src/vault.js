// Cofre (vault): pasta de arquivos Markdown, a fonte da verdade. Sincronize a pasta
// com OneDrive/Syncthing/Dropbox/Git. O índice SQLite (.memoria/) é local e descartável.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { redact } from './redact.js';

export const CONFIG_DIR = path.join(os.homedir(), '.memoria');
const CONFIG_FILE = path.join(CONFIG_DIR, 'config.json');

export function readConfig() {
  try { return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')); } catch { return {}; }
}
export function writeConfig(cfg) {
  fs.mkdirSync(CONFIG_DIR, { recursive: true });
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2));
}

export function vaultPath(override) {
  const p = override || process.env.MEMORIA_VAULT || readConfig().vault;
  if (!p) throw new Error('Cofre não configurado. Rode: memoria init <pasta>');
  return path.resolve(p);
}

export function initVault(dir) {
  const v = path.resolve(dir);
  fs.mkdirSync(path.join(v, 'conversas'), { recursive: true });
  fs.mkdirSync(path.join(v, '.memoria'), { recursive: true });
  const gi = path.join(v, '.gitignore');
  if (!fs.existsSync(gi)) fs.writeFileSync(gi, '.memoria/\n');
  // Dica para Syncthing/OneDrive: o índice local não precisa sincronizar.
  const st = path.join(v, '.stignore');
  if (!fs.existsSync(st)) fs.writeFileSync(st, '.memoria\n');
  writeConfig({ ...readConfig(), vault: v, machine: readConfig().machine || os.hostname() });
  return v;
}

export const machineName = () => readConfig().machine || os.hostname();

// --- Frontmatter simples: "chave: valor JSON" por linha (robusto e legível) ---
export function serialize(meta, body) {
  const lines = Object.entries(meta)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${k}: ${JSON.stringify(v)}`);
  return `---\n${lines.join('\n')}\n---\n\n${body.trim()}\n`;
}

export function parse(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) return { meta: {}, body: text };
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i < 0) continue;
    const k = line.slice(0, i).trim();
    const raw = line.slice(i + 1).trim();
    try { meta[k] = JSON.parse(raw); } catch { meta[k] = raw; }
  }
  return { meta, body: m[2].trim() };
}

export function slug(s, max = 50) {
  return (s || 'sem-titulo')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, max) || 'sem-titulo';
}

export function convPath(vault, { source, id, started, title }) {
  const day = (started || new Date().toISOString()).slice(0, 10);
  return path.join(vault, 'conversas', source, `${day}-${slug(title)}-${String(id).slice(0, 8)}.md`);
}

// Idempotente: mesma (source, id) sempre cai no mesmo arquivo -> sincronizar entre PCs não duplica.
export function findById(vault, source, id) {
  const dir = path.join(vault, 'conversas', source);
  if (!fs.existsSync(dir)) return null;
  const short = String(id).slice(0, 8);
  const hit = fs.readdirSync(dir).find((f) => f.endsWith(`-${short}.md`));
  return hit ? path.join(dir, hit) : null;
}

export function saveConversation(vault, conv) {
  conv = { ...conv, title: redact(conv.title), messages: conv.messages.map((m) => ({ ...m, text: redact(m.text) })) };
  const meta = {
    id: conv.id, source: conv.source, title: conv.title, project: conv.project,
    started: conv.started, updated: conv.updated, machine: machineName(),
    messages: conv.messages.length, tags: conv.tags || [],
  };
  const body = conv.messages
    .map((m) => `## ${m.role === 'user' ? 'Usuário' : 'Assistente'}${m.ts ? ` · ${m.ts.slice(0, 19).replace('T', ' ')}` : ''}\n\n${m.text.trim()}`)
    .join('\n\n');
  const existing = findById(vault, conv.source, conv.id);
  const file = existing || convPath(vault, conv);
  if (existing) {
    const old = parse(fs.readFileSync(existing, 'utf8'));
    if (old.body === body.trim()) return { file, status: 'inalterado' };
    // Leitura parcial (ex.: página do chat sem rolar até o topo) nunca encolhe o que já foi salvo.
    if (conv.noShrink && conv.messages.length < (old.meta.messages || 0)) return { file, status: 'inalterado' };
    if (conv.keepStarted && old.meta.started) meta.started = old.meta.started;
    if (conv.keepTitle && old.meta.title) meta.title = old.meta.title;
    meta.tags = [...new Set([...(old.meta.tags || []), ...meta.tags])];
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, serialize(meta, body));
  return { file, status: existing ? 'atualizado' : 'novo' };
}

export function* walkConversations(vault) {
  const root = path.join(vault, 'conversas');
  if (!fs.existsSync(root)) return;
  const stack = [root];
  while (stack.length) {
    const d = stack.pop();
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) stack.push(p);
      else if (e.name.endsWith('.md')) yield p;
    }
  }
}

export function loadConversation(file) {
  const { meta, body } = parse(fs.readFileSync(file, 'utf8'));
  return { file, meta, body };
}
