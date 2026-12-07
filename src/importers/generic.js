// Importador genérico: serve para Gemini, Antigravity, ChatGPT etc. enquanto não há
// importador dedicado. Aceita texto/markdown colado ("Usuário:" / "Assistente:", "User:" / "Model:")
// ou um JSON [{role, content}] / {messages:[...]}.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROLE = /^\s*(?:#{1,3}\s*)?\**\s*(usu[aá]rio|user|eu|voc[eê]|human|assistente|assistant|model|modelo|gemini|claude|muse|meta ai|antigravity|ia|ai)\s*\**\s*[:：]?\s*\**\s*$/i;
const ROLE_INLINE = /^\s*\**(usu[aá]rio|user|eu|voc[eê]|human|assistente|assistant|model|modelo|gemini|claude|muse|meta ai|antigravity|ia|ai)\**\s*[:：]\s*(.*)$/i;
const isUser = (r) => /^(usu|user|eu|voc|human)/i.test(r);

export function parseText(text) {
  const messages = [];
  let cur = null;
  for (const line of text.split(/\r?\n/)) {
    const a = line.match(ROLE), b = !a && line.match(ROLE_INLINE);
    if (a || b) {
      cur = { role: isUser((a || b)[1]) ? 'user' : 'assistant', text: b ? b[2] : '' };
      messages.push(cur);
    } else if (cur) cur.text += '\n' + line;
  }
  const out = messages.map((m) => ({ ...m, text: m.text.trim() })).filter((m) => m.text);
  // Sem marcadores de papel: guarda tudo como uma única mensagem de contexto.
  return out.length ? out : [{ role: 'user', text: text.trim() }];
}

export function parseJson(raw) {
  const data = JSON.parse(raw);
  const arr = Array.isArray(data) ? data : data.messages || data.conversation || [];
  return arr.map((m) => {
    const role = m.role || m.author || m.sender || 'user';
    let t = m.content ?? m.text ?? m.message ?? '';
    if (Array.isArray(t)) t = t.map((p) => (typeof p === 'string' ? p : p.text || '')).join('\n');
    if (Array.isArray(m.parts)) t = m.parts.map((p) => p.text || '').join('\n');
    return { role: isUser(String(role)) ? 'user' : 'assistant', text: String(t).trim(), ts: m.timestamp || m.created_at };
  }).filter((m) => m.text);
}

export function fromFile(file, { source, title, project } = {}) {
  const raw = fs.readFileSync(file, 'utf8');
  const messages = file.toLowerCase().endsWith('.json') ? parseJson(raw) : parseText(raw);
  return build(messages, { source, title: title || path.basename(file, path.extname(file)), project, seed: raw });
}

export function fromText(text, opts = {}) {
  return build(parseText(text), { ...opts, seed: text });
}

function build(messages, { source = 'manual', title, project, seed }) {
  const now = new Date().toISOString();
  return {
    id: crypto.createHash('sha1').update(source + seed).digest('hex'),
    source, title: (title || messages[0].text).replace(/\s+/g, ' ').slice(0, 80), project,
    started: messages.find((m) => m.ts)?.ts || now, updated: now, messages,
  };
}
