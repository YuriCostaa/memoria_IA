// Importa conversas do Antigravity (agy CLI / IDE / app 2.0):
// ~/.gemini/antigravity/brain/<id>/.system_generated/logs/transcript.jsonl
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

export const defaultRoot = () => path.join(os.homedir(), '.gemini', 'antigravity', 'brain');

const userText = (c = '') => {
  const m = c.match(/<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/);
  return (m ? m[1] : c.replace(/<ADDITIONAL_METADATA>[\s\S]*?<\/ADDITIONAL_METADATA>|<USER_SETTINGS_CHANGE>[\s\S]*?<\/USER_SETTINGS_CHANGE>/g, '')).trim();
};

export function parseTranscript(file) {
  const id = path.basename(path.dirname(path.dirname(path.dirname(file))));
  const messages = [];
  let model;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (!line.trim()) continue;
    let o; try { o = JSON.parse(line); } catch { continue; }
    if (o.type === 'USER_INPUT') {
      const text = userText(o.content);
      if (text) messages.push({ role: 'user', text, ts: o.created_at });
    } else if (o.type === 'PLANNER_RESPONSE' && o.source === 'MODEL') {
      model = o.model || model;
      const text = (o.content || '').trim();
      if (!text) continue; // só chamada de ferramenta
      const prev = messages[messages.length - 1];
      if (prev && prev.role === 'assistant') prev.text += '\n\n' + text;
      else messages.push({ role: 'assistant', text, ts: o.created_at });
    }
  }
  if (!messages.length) return null;
  const first = messages.find((m) => m.role === 'user')?.text || 'conversa';
  return {
    id, source: 'antigravity', title: first.replace(/\s+/g, ' ').slice(0, 80),
    project: model, // modelo usado (ex.: gemini-4-hydrogen-high)
    started: messages[0].ts, updated: messages[messages.length - 1].ts, messages,
  };
}

export function* findTranscripts(root = defaultRoot()) {
  if (!fs.existsSync(root)) return;
  for (const d of fs.readdirSync(root, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    const f = path.join(root, d.name, '.system_generated', 'logs', 'transcript.jsonl');
    if (fs.existsSync(f)) yield f;
  }
}
