// Lê o chat do Muse na página e manda ao background (que entrega ao servidor local).
// Observa mudanças, espera o chat "assentar" e só envia quando o conteúdo muda.
const LOG = '[role="log"][aria-label="Mensagens em conversas"]';
const EMOJI_ONLY = /^[\p{Extended_Pictographic}\p{Emoji_Presentation}️‍\s]+$/u;

function clean(t) {
  return t
    .replace(/\[\[hatch_widget:[^\]]*\]\]/g, '[widget]')
    .split('\n').filter((l, i, a) => !(i === a.length - 1 && EMOJI_ONLY.test(l))) // reação (👋) no fim
    .join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function extract() {
  const log = document.querySelector(LOG);
  if (!log) return null;
  // Chat principal: "/". Conversa paralela: "/thread/<uuid>" — o id da URL é a identidade estável.
  const th = location.pathname.match(/\/thread\/([0-9a-f-]{36})/i);
  const chat = th ? `thread-${th[1]}` : 'principal';
  // Título vem da linha ativa na lista lateral (se o painel estiver aberto); senão o servidor mantém o título já salvo.
  const row = document.querySelector('[data-testid="hatch-thread-row"][aria-current="page"]');
  const rowTitle = row ? row.innerText.trim().split('\n')[0] : '';
  const messages = [];
  let day = '';
  for (const el of log.children) {
    const raw = el.innerText.trim();
    if (!raw) continue;
    if (el.className.toString().includes('text-center')) { day = raw; continue; }
    let role = 'assistant', text = raw;
    if (/^Você:/.test(raw)) { role = 'user'; text = raw.replace(/^Você:\s*/, ''); }
    else if (/^Mensagem do usuário:/i.test(raw)) { role = 'user'; text = raw.replace(/^Mensagem do usuário:\s*/i, ''); }
    else text = raw.replace(/^Mensagem do Assistant:\s*/i, '');
    text = clean(text);
    if (text) messages.push({ role, text, ts: day });
  }
  return { source: 'muse', chat, title: rowTitle ? `Muse - ${rowTitle}` : '', messages };
}

let timer, last = '';
function send() {
  const d = extract();
  if (!d || !d.messages.length) return;
  const h = JSON.stringify(d.messages);
  if (h === last) return;
  last = h;
  chrome.runtime.sendMessage({ type: 'ingest', payload: d });
}
const schedule = () => { clearTimeout(timer); timer = setTimeout(send, 4000); };
new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
schedule();
