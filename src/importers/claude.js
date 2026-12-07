// Importa sessões do Claude Code (~/.claude/projects/<proj>/<sessao>.jsonl).
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

export const defaultRoot = () => path.join(os.homedir(), '.claude', 'projects');

function clean(text) {
  return text
    .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '')
    .replace(/<local-command-caveat>[\s\S]*?<\/local-command-caveat>/g, '')
    .replace(/<local-command-stdout>[\s\S]*?<\/local-command-stdout>/g, '')
    .replace(/<command-(?:message|name|args)>[\s\S]*?<\/command-(?:message|name|args)>/g, '')
    .trim();
}

function textOf(content) {
  if (typeof content === 'string') return clean(content);
  if (!Array.isArray(content)) return '';
  const parts = [];
  for (const b of content) {
    if (b.type === 'text' && b.text) parts.push(clean(b.text));
    else if (b.type === 'tool_use') parts.push(`> ferramenta: \`${b.name}\``);
  }
  return parts.filter(Boolean).join('\n\n');
}

export function parseSession(file) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  const messages = [];
  let cwd, sessionId = path.basename(file, '.jsonl');
  for (const line of lines) {
    if (!line.trim()) continue;
    let o; try { o = JSON.parse(line); } catch { continue; }
    if (o.sessionId) sessionId = o.sessionId;
    if (o.cwd) cwd = o.cwd;
    if ((o.type !== 'user' && o.type !== 'assistant') || o.isMeta || o.isSidechain) continue;
    const text = textOf(o.message?.content);
    if (!text || /^> ferramenta: `[^`]+`$/.test(text)) { continue; } // só chamada de ferramenta, sem texto
    const prev = messages[messages.length - 1];
    if (prev && prev.role === o.type) { prev.text += '\n\n' + text; continue; } // junta turnos consecutivos
    messages.push({ role: o.type, text, ts: o.timestamp });
  }
  if (!messages.length) return null;
  const firstUser = messages.find((m) => m.role === 'user' && !/^Base directory for this skill/.test(m.text))?.text
    || messages.find((m) => m.role === 'user')?.text || 'sessão';
  return {
    id: sessionId,
    source: 'claude-code',
    title: firstUser.replace(/\s+/g, ' ').slice(0, 80),
    project: cwd ? path.basename(cwd) : undefined,
    started: messages[0].ts,
    updated: messages[messages.length - 1].ts,
    messages,
  };
}

export function* findSessions(root = defaultRoot()) {
  if (!fs.existsSync(root)) return;
  for (const proj of fs.readdirSync(root, { withFileTypes: true })) {
    if (!proj.isDirectory()) continue;
    const dir = path.join(root, proj.name);
    for (const f of fs.readdirSync(dir)) if (f.endsWith('.jsonl')) yield path.join(dir, f);
  }
}
