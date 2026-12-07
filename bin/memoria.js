#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { initVault, vaultPath, saveConversation } from '../src/vault.js';
import * as claude from '../src/importers/claude.js';
import * as generic from '../src/importers/generic.js';
import * as antigravity from '../src/importers/antigravity.js';
import { search, list, resolve, sync } from '../src/index.js';
import { handoff } from '../src/handoff.js';
import { serve } from '../src/mcp.js';
import { serveBridge, getToken, PORT } from '../src/server.js';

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
  memoria import antigravity            importa conversas do Antigravity (agy/IDE)
  memoria import file <arq> --source gemini|antigravity|chatgpt [--title t] [--project p]
  memoria import clipboard --source gemini [--title t]   (Windows: lê a área de transferência)
  memoria list [--source s] [--project p] [--limit n]
  memoria search <termos> [--source s] [--limit n]
  memoria resume <id|last|termos> [--turns 8] [--copy]   gera o pacote para continuar em qualquer IA
  memoria sync-all                      importa Claude+Antigravity e sincroniza o git (sem LLM; use agendado)
  memoria sync                          commit do cofre no git (+ pull/push se houver remoto)
  memoria serve                         servidor local (127.0.0.1) que recebe conversas da extensão do navegador
  memoria bridge-install                gera a config da extensão (extension/) e mostra como carregar no Chrome
  memoria mcp                           servidor MCP (stdio)
  memoria mcp-config                    imprime o trecho de config MCP para colar nos clientes
`;

function importAll(v) {
  const out = {};
  for (const [nome, mod, finder, parser] of [
    ['claude-code', claude, 'findSessions', 'parseSession'],
    ['antigravity', antigravity, 'findTranscripts', 'parseTranscript'],
  ]) {
    const s = { novo: 0, atualizado: 0, inalterado: 0, erro: 0 };
    try {
      for (const f of mod[finder]()) {
        try { const c = mod[parser](f); if (c) s[saveConversation(v, c).status]++; } catch { s.erro++; }
      }
    } catch { s.erro++; }
    out[nome] = s;
  }
  return out;
}

function gitSync(v) {
  const gitBin = ['git', 'C:\\Program Files\\Git\\bin\\git.exe'].find((g) => spawnSync(g, ['--version']).status === 0);
  if (!gitBin) throw new Error('git não encontrado.');
  const git = (...a) => spawnSync(gitBin, ['-C', v, ...a], { encoding: 'utf8' });
  const log = [];
  if (!fs.existsSync(path.join(v, '.git'))) { git('init', '-b', 'main'); log.push('repositório git criado'); }
  git('add', '-A');
  const c = git('-c', 'user.name=memoria-ia', '-c', 'user.email=memoria-ia@users.noreply.github.com', 'commit', '-q', '-m', `sync ${new Date().toISOString()}`);
  log.push(c.status === 0 ? 'commit feito' : 'sem mudanças');
  if (git('remote').stdout.trim()) {
    const pl = git('pull', '--rebase', '--autostash'); log.push(pl.status === 0 ? 'pull ok' : 'pull FALHOU: ' + pl.stderr.trim().split('\n').pop());
    const ps = git('push', '-u', 'origin', 'HEAD'); log.push(ps.status === 0 ? 'push ok' : 'push FALHOU: ' + ps.stderr.trim().split('\n').pop());
  } else log.push('sem remoto (só local)');
  return log.join(' · ');
}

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
      } else if (what === 'antigravity') {
        const stats = { novo: 0, atualizado: 0, inalterado: 0, vazio: 0 };
        for (const f of antigravity.findTranscripts(flags.path)) {
          const conv = antigravity.parseTranscript(f);
          if (!conv) { stats.vazio++; continue; }
          stats[saveConversation(v, conv).status]++;
        }
        console.log('Antigravity:', stats);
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
      } else throw new Error('Use: import claude | import antigravity | import file <arq> | import clipboard');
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
    case 'sync': console.log(gitSync(vaultPath(flags.vault))); break;
    case 'sync-all': {
      // Sem LLM, sem rede (exceto push se houver remoto): importa tudo e sincroniza o git. Feito para rodar agendado.
      const v = vaultPath(flags.vault);
      const lock = path.join(v, '.memoria', 'sync.lock');
      fs.mkdirSync(path.dirname(lock), { recursive: true });
      try { if (Date.now() - fs.statSync(lock).mtimeMs < 10 * 60e3) { console.log('já em execução'); break; } } catch {}
      fs.writeFileSync(lock, String(process.pid));
      try {
        const res = importAll(v);
        const line = `${new Date().toISOString()} ${JSON.stringify(res)} · ${gitSync(v)}`;
        fs.appendFileSync(path.join(path.dirname(lock), 'sync.log'), line + '\n');
        console.log(line);
      } finally { fs.rmSync(lock, { force: true }); }
      break;
    }
    case 'serve': serveBridge(); break;
    case 'bridge-install': {
      // Gera extension/config.js com o token (fora do git) e mostra como carregar no Chrome.
      const ext = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'extension');
      fs.writeFileSync(path.join(ext, 'config.js'), `self.MEMORIA = ${JSON.stringify({ port: PORT, token: getToken() })};\n`);
      console.log(`Extensão pronta em: ${ext}\nChrome -> chrome://extensions -> ativar "Modo do desenvolvedor" -> "Carregar sem compactação" -> escolha essa pasta.`);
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
