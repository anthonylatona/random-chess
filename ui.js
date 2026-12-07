const button = document.querySelector('#random');
const status = document.querySelector('#status');
let busy = false;
button.addEventListener('click', async () => {
  if (busy) return;
  busy = true; button.disabled = true; button.textContent = 'Opening a puzzle…';
  status.hidden = false; status.textContent = 'Opening a puzzle…';
  try {
    const result = await chrome.runtime.sendMessage({ type: 'random' });
    status.textContent = result?.ok ? 'Puzzle opened on Chess.com.' : result?.error || 'The extension could not respond. Please reopen it.';
  } catch (error) { status.textContent = error.message; }
  finally { busy = false; button.disabled = false; button.textContent = 'Random Daily Puzzle →'; }
});
