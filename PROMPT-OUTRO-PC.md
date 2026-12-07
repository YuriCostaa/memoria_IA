# Prompt para a IA do outro PC (cole inteiro)

As URLs já estão preenchidas (repositórios **privados** de YuriCostaa). O clone vai pedir login no GitHub:
quem digita é o usuário. Alternativa: copiar as pastas por pendrive e ignorar o clone.

---

Você vai configurar o **memoria-ia** neste PC Windows: uma memória local de conversas que liga Claude Code,
Antigravity (agy) e Muse num cofre de arquivos Markdown versionado em git. Trabalhe sozinho até terminar,
sem pedir confirmação para o que está listado aqui. **Primeiro verifique o que já existe; só instale o que faltar.**

## Regras
- Nunca digite senhas, tokens ou códigos de verificação. Login do Claude e do Antigravity (conta Google) é feito pelo usuário: quando chegar a hora, pare e peça.
- Não crie contas nem repositórios no GitHub. Os repositórios já existem; use só as URLs fornecidas.
- Não envie o conteúdo das conversas para nenhum serviço externo. Tudo fica no PC e no git privado do usuário.
- Não use LLM para sincronizar: a sincronização é feita pelos scripts abaixo, sem gastar token.

## Passos
1. **Verificar** (rode e anote o resultado de cada um): `git --version`, `node -v` (precisa >= 22.5), `claude --version`, `agy --version`.
2. **Baixar o código** (se ainda não existir `Documents\memoria_IA`):
   `git clone https://github.com/YuriCostaa/memoria_IA "$env:USERPROFILE\Documents\memoria_IA"`
3. **Rodar o instalador**, que instala o que faltar (Git, Node, Claude Code), registra o MCP no Claude e no Antigravity,
   cria as duas tarefas agendadas e importa as conversas locais:
   `powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\Documents\memoria_IA\scripts\setup-windows.ps1" -VaultRemote https://github.com/YuriCostaa/memoria_vault`
4. **Se o resumo disser FALTA** em `agy` ou `claude`: instale pelo método oficial de cada um
   (Claude Code: `npm install -g @anthropic-ai/claude-code`; Antigravity CLI: `winget search antigravity`, senão site oficial),
   abra um terminal novo e rode o passo 3 de novo.
5. **Pedir ao usuário** (e esperar): login do `claude` e do `agy` (conta Google) e carregar a extensão do Muse:
   `chrome://extensions` → Modo do desenvolvedor → Carregar sem compactação → pasta `Documents\memoria_IA\extension`.
   O Muse não tem app para Windows; ele é capturado pelo navegador em `muse.ai`.
6. **Sincronizar o cofre** com o do outro PC: `node "$env:USERPROFILE\Documents\memoria_IA\bin\memoria.js" sync`
   (faz commit, pull e push). Se o pull falhar por conflito, pare e mostre o erro ao usuário.

## Conferência final (mostre uma tabela com OK / FALTA)
- `git`, `node >= 22.5`, `claude`, `agy` instalados e com versão.
- `claude mcp list` e `agy mcp list` mostram `memoria` conectado/enabled.
- `Get-ScheduledTask memoria-ia-sync, memoria-ia-bridge` existem e estão Ready/Running.
- `Invoke-RestMethod http://127.0.0.1:47831/ping` responde `ok`.
- `node ...\bin\memoria.js list --limit 5` mostra conversas; `... list --source muse` mostra as do Muse (depois da extensão).
- `git -C <cofre> remote -v` aponta para `https://github.com/YuriCostaa/memoria_vault` e `git -C <cofre> status` está limpo.
- Teste de ponta a ponta: `node ...\bin\memoria.js resume last` imprime um pacote de contexto.

Termine listando só o que ainda depende do usuário.
