const DAY = 86400000;
// A conservative archive boundary confirmed by the public API during investigation.
export const ARCHIVE_START = '2008-09-16';
const FIRST_DAY = Date.parse(ARCHIVE_START + 'T00:00:00Z') / DAY;

export function canonicalURL(value) {
  if (typeof value !== 'string') throw new Error('Invalid Daily Puzzle URL.');
  const url = new URL(value);
  const match = /^\/daily\/(\d{4}-\d{2}-\d{2})\/?$/.exec(url.pathname);
  if (url.protocol !== 'https:' || url.hostname !== 'www.chess.com' || url.port || url.username || url.password || !match) {
    throw new Error('Invalid Daily Puzzle URL.');
  }
  const date = match[1], time = Date.parse(date + 'T00:00:00Z');
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== date || time > Date.now()) {
    throw new Error('Invalid Daily Puzzle date.');
  }
  return `https://www.chess.com/daily/${date}`;
}

export function randomPuzzleURL({ now = Date.now(), currentURL, random = Math.random } = {}) {
  // Select a calendar day uniformly, ending at yesterday UTC to avoid unpublished puzzles.
  const count = Math.floor(now / DAY) - FIRST_DAY;
  if (!Number.isFinite(count) || count < 2) throw new Error('Check your computer date and try again.');
  let excluded = -1;
  try {
    const date = canonicalURL(currentURL).slice(-10);
    const index = Date.parse(date + 'T00:00:00Z') / DAY - FIRST_DAY;
    if (index >= 0 && index < count) excluded = index;
  } catch { /* Today's page and undated pages do not need an exclusion. */ }
  const sample = random();
  if (!Number.isFinite(sample) || sample < 0 || sample >= 1) throw new Error('Could not select a random puzzle. Try again.');
  let index = Math.floor(sample * (count - (excluded >= 0 ? 1 : 0)));
  if (excluded >= 0 && index >= excluded) index++;
  const date = new Date((FIRST_DAY + index) * DAY).toISOString().slice(0, 10);
  return canonicalURL(`https://www.chess.com/daily/${date}`);
}
