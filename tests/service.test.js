import test from 'node:test';
import assert from 'node:assert/strict';
import { createService } from '../service.js';
import { canonicalURL, randomPuzzleURL, ARCHIVE_START } from '../shared.js';

globalThis.chrome = { runtime: { getURL: path => 'chrome-extension://test/' + path } };
const sender = { url: 'chrome-extension://test/popup.html' };
const now = Date.parse('2026-12-06T12:00:00Z');
const day = 86400000;
function setup(random = Math.random) {
  const opened = [];
  const tabs = { create: async args => opened.push(args), update: async (id, args) => opened.push({ id, ...args }) };
  return { dispatch: createService({ tabs, now: () => now, random }), tabs, opened };
}
test('selects only dated HTTPS puzzle URLs between the archive start and yesterday', () => {
  assert.equal(randomPuzzleURL({ now, random: () => 0 }), 'https://www.chess.com/daily/' + ARCHIVE_START);
  assert.equal(randomPuzzleURL({ now, random: () => 1 - Number.EPSILON }), 'https://www.chess.com/daily/2026-12-05');
  for (let i = 0; i < 10000; i++) {
    const url = randomPuzzleURL({ now });
    assert.equal(canonicalURL(url), url);
    assert.ok(url.slice(-10) >= ARCHIVE_START && url.slice(-10) < '2026-12-06');
  }
});
test('every archive date has one slot, including leap days', () => {
  const count = (Date.parse('2026-12-06T00:00:00Z') - Date.parse(ARCHIVE_START + 'T00:00:00Z')) / day;
  const urls = new Set();
  for (let i = 0; i < count; i++) urls.add(randomPuzzleURL({ now, random: () => (i + 0.5) / count }));
  assert.equal(urls.size, count);
  assert.ok(urls.has('https://www.chess.com/daily/2024-02-29'));
});
test('excludes the current puzzle at the start, middle and end without retries', () => {
  for (const date of [ARCHIVE_START, '2020-07-04', '2026-12-05']) {
    const currentURL = `https://www.chess.com/daily/${date}`;
    for (let i = 0; i < 1000; i++) {
      assert.notEqual(randomPuzzleURL({ now, currentURL, random: () => i / 1000 }), currentURL);
    }
  }
});
test('invalid or undated current URLs do not affect the random selection', () => {
  for (const currentURL of [undefined, 'https://www.chess.com/daily', 'https://evil.test/daily/2020-01-01', 'https://www.chess.com/daily/2026-12-06']) {
    assert.equal(randomPuzzleURL({ now, currentURL, random: () => 0 }), 'https://www.chess.com/daily/' + ARCHIVE_START);
  }
});
test('rejects unsafe navigation URLs and invalid dates', () => {
  for (const url of ['javascript:alert(1)', 'https://www.chess.com.evil.test/daily/2009-02-20', 'http://www.chess.com/daily/2009-02-20', 'https://www.chess.com/play', 'https://user@www.chess.com/daily/2009-02-20', 'https://www.chess.com/daily/2024-02-30', 'https://www.chess.com:444/daily/2009-02-20']) assert.throws(() => canonicalURL(url));
  for (const random of [() => 1, () => -1, () => NaN]) assert.throws(() => randomPuzzleURL({ now, random }));
  assert.throws(() => randomPuzzleURL({ now: NaN }));
});
test('repeated clicks open immediately, without an API, storage or cooldown', async () => {
  let step = 0;
  const s = setup(() => (step++ % 100) / 100);
  for (let i = 0; i < 100; i++) assert.equal((await s.dispatch({ type: 'random' }, sender)).ok, true);
  assert.equal(s.opened.length, 100);
  assert.equal(new Set(s.opened.map(item => item.url)).size, 100);
});
test('popup avoids its immediately preceding result even when RNG draws the same slot', async () => {
  const s = setup(() => 0);
  await s.dispatch({ type: 'random' }, sender);
  await s.dispatch({ type: 'random' }, sender);
  assert.notEqual(s.opened[0].url, s.opened[1].url);
});
test('page button changes its own tab and excludes the currently displayed date', async () => {
  const s = setup(() => 0);
  const url = `https://www.chess.com/daily/${ARCHIVE_START}`;
  assert.equal((await s.dispatch({ type: 'random' }, { url, tab: { id: 42 } })).ok, true);
  assert.equal(s.opened[0].id, 42); assert.notEqual(s.opened[0].url, url);
});
test('rejects unrelated pages, missing messages and retired actions', async () => {
  const s = setup();
  for (const url of ['https://www.chess.com/play', 'https://www.chess.com/daily/2020-01-01/evil', 'https://evil.test/daily']) {
    assert.equal((await s.dispatch({ type: 'random' }, { url, tab: { id: 42 } })).ok, false);
  }
  for (const message of [null, {}, { type: 'clear' }, { type: 'state' }]) assert.equal((await s.dispatch(message, sender)).ok, false);
});
test('concurrent clicks cannot start two navigations', async () => {
  let release;
  const s = setup(); s.tabs.create = () => new Promise(resolve => { release = resolve; });
  const first = s.dispatch({ type: 'random' }, sender);
  assert.equal((await s.dispatch({ type: 'random' }, sender)).ok, false);
  release(); assert.equal((await first).ok, true);
});
test('navigation failure releases the busy lock for immediate retry', async () => {
  const s = setup(); s.tabs.create = async () => { throw new Error('Tab closed'); };
  assert.equal((await s.dispatch({ type: 'random' }, sender)).ok, false);
  s.tabs.create = async args => s.opened.push(args);
  assert.equal((await s.dispatch({ type: 'random' }, sender)).ok, true);
});
