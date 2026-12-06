import { KEY } from './shared.js';
const button = document.querySelector('#random');
const status = document.querySelector('#status');
let busy = false, retryAt = 0;
function tick() {
  const seconds = Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
  button.disabled = busy || seconds > 0;
  button.textContent = busy ? 'Finding a puzzle…' : seconds ? `Try another in ${seconds}s` : 'Random Daily Puzzle →';
}
button.addEventListener('click', async () => {
  if (busy || Date.now() < retryAt) return;
  busy = true; tick();
  status.hidden = false; status.textContent = 'Finding a puzzle…';
  try {
    const result = await chrome.runtime.sendMessage({ type: 'random' });
    retryAt = result?.retryAt || 0;
    status.textContent = result?.ok ? 'Puzzle opened on Chess.com.' : result?.error || 'The extension could not respond. Please reopen it.';
  } catch (error) { status.textContent = error.message; }
  finally { busy = false; tick(); }
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'session' && changes[KEY]) { retryAt = changes[KEY].newValue || 0; tick(); }
});
chrome.runtime.sendMessage({ type: 'state' }).then(result => {
  retryAt = result?.retryAt || 0;
  tick();
}).catch(() => {});
setInterval(tick, 1000);
