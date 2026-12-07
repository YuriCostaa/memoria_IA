// Servidor MCP (stdio, JSON-RPC por linha) sem dependências. Dá a qualquer cliente MCP
// (Claude, Antigravity, Gemini CLI...) acesso de leitura/escrita à memória.
import readline from 'node:readline';
import { vaultPath, saveConversation, loadConversation } from './vault.js';
import { search, list, resolve } from './index.js';
import { handoff } from './handoff.js';
import { fromText } from './importers/generic.js';

const TOOLS = [
  { name: 'memoria_buscar', description: 'Busca full-text nas conversas de IA salvas (todas as IAs e PCs).',
    inputSchema: { type: 'object', properties: { query: { type: 'string' }, limit: { type: 'number' }, source: { type: 'string' } }, required: ['query'] } },
  { name: 'memoria_listar', description: 'Lista as conversas mais recentes.',
    inputSchema: { type: 'object', properties: { limit: { type: 'number' }, source: { type: 'string' }, project: { type: 'string' } } } },
  { name: 'memoria_continuar', description: 'Retorna o pacote de contexto para retomar uma conversa (id, prefixo de id, "last" ou termo de busca).',
    inputSchema: { type: 'object', properties: { ref: { type: 'string' }, turns: { type: 'number' } }, required: ['ref'] } },
  { name: 'memoria_salvar', description: 'Salva a conversa atual (ou um resumo dela) na memória para outras IAs/PCs retomarem.',
    inputSchema: { type: 'object', properties: { titulo: { type: 'string' }, texto: { type: 'string', description: 'Use "Usuário:" / "Assistente:" para marcar turnos' }, ia: { type: 'string' }, projeto: { type: 'string' } }, required: ['titulo', 'texto'] } },
];

const fmt = (rows) => rows.map((r) => `- [${r.id.slice(0, 8)}] ${r.title} (${r.source}${r.project ? ' · ' + r.project : ''} · ${String(r.updated).slice(0, 10)} · ${r.machine})${r.snip ? '\n    ' + r.snip.replace(/\s+/g, ' ') : ''}`).join('\n') || 'Nada encontrado.';

function call(name, a = {}) {
  const v = vaultPath();
  switch (name) {
    case 'memoria_buscar': return fmt(search(v, a.query, { limit: a.limit || 8, source: a.source }));
    case 'memoria_listar': return fmt(list(v, { limit: a.limit || 15, source: a.source, project: a.project }));
    case 'memoria_continuar': { const f = resolve(v, a.ref); return f ? handoff(f, { turns: a.turns || 8 }) : 'Conversa não encontrada.'; }
    case 'memoria_salvar': {
      const conv = fromText(a.texto, { source: a.ia || 'mcp', title: a.titulo, project: a.projeto });
      const r = saveConversation(v, conv);
      return `Salvo (${r.status}): ${r.file}`;
    }
    default: throw new Error('ferramenta desconhecida: ' + name);
  }
}

export function serve() {
  const send = (o) => process.stdout.write(JSON.stringify(o) + '\n');
  const rl = readline.createInterface({ input: process.stdin });
  rl.on('line', (line) => {
    line = line.replace(/^﻿/, '');
    if (!line.trim()) return;
    let m; try { m = JSON.parse(line); } catch { return; }
    const { id, method, params } = m;
    if (id === undefined) return; // notificações (ex.: initialized)
    try {
      if (method === 'initialize') send({ jsonrpc: '2.0', id, result: { protocolVersion: params?.protocolVersion || '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'memoria-ia', version: '0.1.0' } } });
      else if (method === 'tools/list') send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
      else if (method === 'tools/call') {
        try { send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: call(params.name, params.arguments) }] } }); }
        catch (e) { send({ jsonrpc: '2.0', id, result: { isError: true, content: [{ type: 'text', text: String(e.message) }] } }); }
      } else if (method === 'ping') send({ jsonrpc: '2.0', id, result: {} });
      else send({ jsonrpc: '2.0', id, error: { code: -32601, message: 'método não suportado: ' + method } });
    } catch (e) { send({ jsonrpc: '2.0', id, error: { code: -32603, message: String(e.message) } }); }
  });
}
