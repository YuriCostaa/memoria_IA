// Gera o "pacote de continuação": cole em qualquer IA para ela retomar de onde parou.
import { loadConversation } from './vault.js';

export function handoff(file, { turns = 8, maxChars = 12000 } = {}) {
  const { meta, body } = loadConversation(file);
  const blocks = body.split(/\n(?=## (?:Usuário|Assistente))/);
  let tail = blocks.slice(-turns * 2);
  let text = tail.join('\n\n');
  while (text.length > maxChars && tail.length > 2) { tail = tail.slice(1); text = tail.join('\n\n'); }
  const omitted = blocks.length - tail.length;
  return [
    `# Continuação de conversa anterior`,
    ``,
    `Você está retomando uma conversa que começou em outra IA/PC. Leia o contexto abaixo e continue de onde parou, sem recomeçar.`,
    ``,
    `- Origem: ${meta.source} · máquina: ${meta.machine || '?'}`,
    `- Projeto: ${meta.project || '-'}`,
    `- Título: ${meta.title}`,
    `- Período: ${meta.started || '?'} → ${meta.updated || '?'}`,
    omitted > 0 ? `- (${omitted} mensagens anteriores omitidas; use a busca da memória se precisar delas)` : ``,
    ``,
    `---`,
    ``,
    text,
    ``,
    `---`,
    `Resuma em 3 linhas onde estávamos e proponha o próximo passo.`,
  ].filter((l) => l !== undefined).join('\n');
}
