import { randomPuzzleURL } from './shared.js';

export function createService({ tabs, now = Date.now, random = Math.random }) {
  let busy = false;
  let lastURL; // Only in memory: avoid immediately reopening the last popup result.
  return async function dispatch(message, sender = {}) {
    const trustedPage = sender.url?.startsWith(chrome.runtime.getURL(''));
    const dailyPage = /^https:\/\/www\.chess\.com\/(?:[a-z]{2}(?:-[A-Z]{2})?\/)?(?:daily(?:\/\d{4}-\d{2}-\d{2})?|puzzles\/daily)\/?(?:[?#].*)?$/.test(sender.url || '');
    const tabId = dailyPage && Number.isInteger(sender.tab?.id) ? sender.tab.id : undefined;
    if (!trustedPage && tabId === undefined) return { ok: false, error: 'Open a Daily Puzzle page first.' };
    if (message?.type !== 'random') return { ok: false, error: 'Unknown extension action.' };
    if (busy) return { ok: false, error: 'A puzzle is already opening.' };
    busy = true;
    try {
      const url = randomPuzzleURL({ now: now(), random, currentURL: tabId !== undefined ? sender.url : lastURL });
      if (tabId !== undefined) await tabs.update(tabId, { url });
      else await tabs.create({ url });
      lastURL = url;
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error.message || 'The browser could not open the puzzle. Please try again.' };
    } finally { busy = false; }
  };
}
