<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/banner-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="./assets/banner-light.svg">
  <img alt="memoria-ia" src="./assets/banner-dark.svg" width="100%">
</picture>

Memória **local-first e open source** para suas conversas com IAs. Pense num Obsidian para chats:
tudo vira Markdown numa pasta sua, com busca full-text, e qualquer IA (Claude, Gemini, Antigravity...)
em qualquer PC pode retomar de onde você parou.

## Como funciona

- **Cofre = pasta de `.md`** (fonte da verdade). Sincronize entre PCs com OneDrive, Syncthing, Dropbox ou Git — o projeto não precisa de servidor.
- **Importação idempotente**: a mesma conversa cai sempre no mesmo arquivo, então importar em dois PCs não duplica.
- **Índice SQLite FTS5 local** (`.memoria/`, ignorado na sincronização), reconstruído sozinho.
- **`resume`** gera um pacote de contexto para colar em qualquer IA continuar.
- **Servidor MCP**: as próprias IAs buscam, lêem e salvam na memória.

## Uso (Node >= 22.5, sem dependências)

```powershell
node bin/memoria.js init D:\OneDrive\memoria        # uma vez por PC, apontando para a pasta sincronizada
node bin/memoria.js import claude                    # traz suas sessões do Claude Code
node bin/memoria.js import file gemini.txt --source gemini --title "Ideia X"
node bin/memoria.js import clipboard --source antigravity   # cole o chat e importe
node bin/memoria.js search pentaho
node bin/memoria.js resume last --copy               # copia o pacote; cole na IA que vai continuar
node bin/memoria.js mcp-config                       # config MCP para os clientes
```

IAs suportadas hoje: Claude Code (importador automático) e, por texto colado/arquivo, Gemini, Antigravity,
Muse (Meta) e qualquer outra (`--source muse`). Não encontrei exportação de conversas nem MCP no Muse, então ele entra por colagem.

Para o texto colado, marque os turnos com `Usuário:` / `Assistente:` (ou `User:` / `Model:` / `Gemini:` / `Muse:` / `Meta AI:`).
Aceita também JSON `[{role, content}]`.

### Sincronizar entre PCs sem OneDrive (git)

O cofre pode ser um repositório git próprio (`memoria sync` cria e commita). Para levar a outro PC:
crie um repositório **privado** vazio no GitHub, rode `git -C <cofre> remote add origin <url>` e depois
`memoria sync` em cada PC (faz commit, pull e push). Mantenha o remoto privado: as conversas podem ter dados sensíveis.

### MCP

`memoria mcp-config` imprime o bloco `mcpServers` para colar no Claude (Code/Desktop), Gemini CLI,
Antigravity etc. Ferramentas: `memoria_buscar`, `memoria_listar`, `memoria_continuar`, `memoria_salvar`.
Assim, quando o Claude atingir o limite, você diz ao Gemini: *"use memoria_continuar com 'last'"*.

## Roadmap

- Importadores dedicados: Gemini CLI, Antigravity, ChatGPT (export), Cursor
- Resumo automático por conversa (via LLM) para handoffs mais curtos
- Links `[[wikilink]]` e grafo, app web local, depois app desktop
- Resolução de conflitos de sincronização por arquivo `.sync-conflict`

Licença MIT.
