// Entrega as conversas ao servidor local do memoria-ia (127.0.0.1). Nada sai do seu PC.
importScripts('config.js'); // gerado por: memoria bridge-install (contém o token; não vai pro git)

const badge = (text, color) => { chrome.action.setBadgeText({ text }); chrome.action.setBadgeBackgroundColor({ color }); };

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type !== 'ingest') return;
  fetch(`http://127.0.0.1:${self.MEMORIA.port}/ingest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Memoria-Token': self.MEMORIA.token },
    body: JSON.stringify(msg.payload),
  })
    .then((r) => r.json().then((j) => ({ r, j })))
    .then(({ r, j }) => (r.ok ? badge('ok', '#2e7d32') : badge('!', '#c62828')))
    .catch(() => badge('off', '#757575')); // servidor local desligado
});
