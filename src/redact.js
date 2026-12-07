// Mascara segredos antes de gravar no cofre (que pode ir para um repositório git remoto).
// Heurístico: cobre formatos conhecidos de chave/token e pares "senha: valor". Não substitui revisão humana.
const MASK = '[OCULTO]';

const RULES = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /sk-ant-[A-Za-z0-9_-]{20,}/g,
  /\bsk-[A-Za-z0-9]{32,}\b/g,
  /\bgh[pousr]_[A-Za-z0-9]{30,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{30,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{30,}\b/g,
  /\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}\b/g, // JWT
];

// "Senha: xyz", "password=xyz", "token: xyz" (valor com 6+ caracteres, sem espaços)
// Também pega variáveis compostas: MYSQL_PASSWORD="x", DB_PASS=..., API_TOKEN: ..., clientSecret=...
const PAIR = /\b([A-Za-z0-9_]*(?:senha|password|passwd|pwd|secret|token|api[_-]?key)[A-Za-z0-9_]*)(\s*[:=]\s*)(?!\[OCULTO\])(["']?)[^\s"']{6,}\3/gi;

export function redact(text) {
  if (!text) return text;
  let out = text;
  for (const r of RULES) out = out.replace(r, MASK);
  return out.replace(PAIR, (_m, k, sep, q) => `${k}${sep}${q}${MASK}${q}`);
}
