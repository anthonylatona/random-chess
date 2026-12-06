import { API, KEY, parsePuzzle, cacheDelay, canonicalURL } from './shared.js';

export function createService({ storage, tabs, fetcher = fetch, now = Date.now }) {
  let busy = false;
  async function nextRequestAt() {
    const value = (await storage.get(KEY))[KEY];
    return Number.isFinite(value) ? value : 0;
  }
  return async function dispatch(message, sender = {}) {
    const trustedPage = sender.url?.startsWith(chrome.runtime.getURL(''));
    const dailyPage = /^https:\/\/www\.chess\.com\/(?:[a-z]{2}(?:-[A-Z]{2})?\/)?(?:daily(?:\/\d{4}-\d{2}-\d{2})?|puzzles\/daily)\/?(?:[?#].*)?$/.test(sender.url || '');
    const tabId = dailyPage && Number.isInteger(sender.tab?.id) ? sender.tab.id : undefined;
    if (!trustedPage && tabId === undefined) return { ok: false, error: 'Open a Daily Puzzle page first.' };
    if (!message || !['random', 'state'].includes(message.type)) return { ok: false, error: 'Unknown extension action.' };
    if (message.type === 'state') {
      try { return { ok: true, retryAt: await nextRequestAt() }; }
      catch { return { ok: false, error: 'Could not read the API cooldown. Please reload the extension.' }; }
    }
    if (busy) return { ok: false, error: 'A puzzle request is already in progress.' };
    busy = true;
    let retryAt = 0;
    try {
      retryAt = await nextRequestAt();
      if (now() < retryAt) {
        return { ok: false, retryAt, error: 'The random API is refreshing. Try again when the countdown finishes.' };
      }
      // Persist only a cooldown, never puzzle URLs or visit history.
      retryAt = now() + 16000;
      await storage.set({ [KEY]: retryAt });
      let response;
      try {
        response = await fetcher(API, { credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(12000) });
      } catch {
        throw new Error('Could not reach the puzzle API. Check your connection and try again.');
      }
      retryAt = now() + cacheDelay(response.headers, now());
      await storage.set({ [KEY]: retryAt });
      if (!response.ok) {
        throw new Error(response.status === 429 ? 'The API is busy. Try again after the countdown.' : `Puzzle API unavailable (HTTP ${response.status}). Try again later.`);
      }
      let puzzle;
      try { puzzle = parsePuzzle(await response.json(), now()); }
      catch (error) { throw new Error(error instanceof SyntaxError ? 'The API returned unreadable data. Try again later.' : error.message); }
      const url = canonicalURL(puzzle.url);
      try {
        if (tabId !== undefined) await tabs.update(tabId, { url });
        else await tabs.create({ url });
      } catch { throw new Error('The browser could not open the puzzle. Please try again.'); }
      // Every valid random result opens, even if it has been opened before.
      return { ok: true, retryAt };
    } catch (error) {
      return { ok: false, retryAt, error: error.message || 'Something went wrong. Please try again.' };
    } finally { busy = false; }
  };
}
