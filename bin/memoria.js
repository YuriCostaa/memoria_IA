#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { initVault, vaultPath, saveConversation } from '../src/vault.js';
import * as claude from '../src/importers/claude.js';
import * as generic from '../src/importers/generic.js';
import { search, list, resolve, sync } from '../src/index.js';
import { handoff } from '../src/handoff.js';
import { serve } from '../src/mcp.js';

const [cmd, ...rest] = process.argv.slice(2);
const flags = {}, pos = [];
for (let i = 0; i < rest.length; i++) {
  if (rest[i].startsWith('--')) {
    const k = rest[i].slice(2);
    if (rest[i + 1] && !rest[i + 1].startsWith('--')) flags[k] = rest[++i]; else flags[k] = true;
  } else pos.push(rest[i]);
}

const HELP = `memoria — memória de IA local-first (cofre Markdown)

  memoria init <pasta>                  cria/configura o cofre (sincronize a pasta com OneDrive/Syncthing/Git)
  memoria import claude [--path dir]    importa sessões do Claude Code (idempotente)
  memoria import file <arq> --source gemini|antigravity|chatgpt [--title t] [--project p]
  memoria import clipboard --source gemini [--title t]   (Windows: lê a área de transferência)
  memoria list [--source s] [--project p] [--limit n]
  memoria search <termos> [--source s] [--limit n]
  memoria resume <id|last|termos> [--turns 8] [--copy]   gera o pacote para continuar em qualquer IA
  memoria mcp                           servidor MCP (stdio)
  memoria mcp-config                    imprime o trecho de config MCP para colar nos clientes
`;

const row = (r) => `${r.id.slice(0, 8)}  ${String(r.updated).slice(0, 10)}  ${r.source.padEnd(12)} ${(r.project || '-').padEnd(20).slice(0, 20)} ${r.title}${r.snip ? '\n          ' + r.snip.replace(/\s+/g, ' ') : ''}`;

try {
  switch (cmd) {
    case 'init': {
      if (!pos[0]) throw new Error('Informe a pasta: memoria init <pasta>');
      console.log('Cofre pronto em', initVault(pos[0]));
      break;
    }
    case 'import': {
      const v = vaultPath(flags.vault);
      const what = pos[0];
      if (what === 'claude') {
        const stats = { novo: 0, atualizado: 0, inalterado: 0, vazio: 0 };
        for (const f of claude.findSessions(flags.path)) {
          const conv = claude.parseSession(f);
          if (!conv) { stats.vazio++; continue; }
          stats[saveConversation(v, conv).status]++;
        }
        console.log('Claude Code:', stats);
      } else if (what === 'file' || what === 'clipboard') {
        let conv;
        if (what === 'file') {
          if (!pos[1]) throw new Error('Informe o arquivo.');
          conv = generic.fromFile(pos[1], flags);
        } else {
          const r = spawnSync('powershell', ['-NoProfile', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-Clipboard -Raw'], { encoding: 'utf8' });
          conv = generic.fromText(r.stdout, flags);
        }
        const r = saveConversation(v, conv);
        console.log(`${r.status}: ${r.file}`);
      } else throw new Error('Use: import claude | import file <arq> | import clipboard');
      console.log('Índice:', sync(v).changed, 'alterações');
      break;
    }
    case 'list': console.log(list(vaultPath(flags.vault), { limit: +flags.limit || 20, source: flags.source, project: flags.project }).map(row).join('\n') || 'Vazio.'); break;
    case 'search': console.log(search(vaultPath(flags.vault), pos.join(' '), { limit: +flags.limit || 10, source: flags.source }).map(row).join('\n') || 'Nada encontrado.'); break;
    case 'resume': {
      const v = vaultPath(flags.vault);
      const f = resolve(v, pos.join(' ') || 'last');
      if (!f) throw new Error('Conversa não encontrada.');
      const out = handoff(f, { turns: +flags.turns || 8 });
      if (flags.copy) { spawnSync('clip', { input: out, encoding: 'utf8' }); console.error('Copiado para a área de transferência. Cole na outra IA.'); }
      else console.log(out);
      break;
    }
    case 'mcp': serve(); break;
    case 'mcp-config': {
      const bin = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'memoria.js');
      console.log(JSON.stringify({ mcpServers: { memoria: { command: 'node', args: [bin, 'mcp'] } } }, null, 2));
      break;
    }
    default: console.log(HELP);
  }
} catch (e) {
  console.error('Erro:', e.message);
  process.exit(1);
}
