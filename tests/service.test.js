import test from 'node:test';
import assert from 'node:assert/strict';
import { createService } from '../service.js';
import { parsePuzzle, canonicalURL, cacheDelay, KEY } from '../shared.js';

globalThis.chrome = { runtime: { getURL: path => 'chrome-extension://test/' + path } };
const sender = { url: 'chrome-extension://test/popup.html' };
const fixture = { title: 'Tactical Opportunity', url: 'https://www.chess.com/daily/2009-02-20', publish_time: 1235116800 };
function setup(fetcher) {
  let clock = Date.now(), calls = 0;
  const data = {}, opened = [];
  const deps = {
    storage: { get: async () => structuredClone(data), set: async values => Object.assign(data, structuredClone(values)) },
    tabs: { create: async args => opened.push(args), update: async (id, args) => opened.push({ id, ...args }) },
    now: () => clock,
    fetcher: async (...args) => { calls++; return fetcher ? fetcher(...args) : new Response(JSON.stringify(fixture)); }
  };
  return { dispatch: createService(deps), deps, data, opened, advance: ms => { clock += ms; }, calls: () => calls };
}
test('parses API response and validates daily puzzle URLs', () => {
  assert.equal(parsePuzzle({ ...fixture, url: fixture.url + '?x=1#foo' }).url, fixture.url);
  for (const url of ['javascript:alert(1)', 'https://www.chess.com.evil.test/daily/2009-02-20', 'http://www.chess.com/daily/2009-02-20', 'https://www.chess.com/play', 'https://user@www.chess.com/daily/2009-02-20', 'https://www.chess.com/daily/2024-02-30', 'https://www.chess.com:444/daily/2009-02-20']) assert.throws(() => canonicalURL(url));
  for (const data of [null, {}, { ...fixture, publish_time: '123' }]) assert.throws(() => parsePuzzle(data));
});
test('regression: old visited history cannot block opening the same random puzzle repeatedly', async () => {
  const s = setup();
  s.data.dailyShuffleV1 = { history: [{ ...fixture, id: fixture.url, completed: true }], api: { nextAt: Date.now() + 9999999, puzzle: fixture } };
  for (let i = 0; i < 3; i++) {
    const result = await s.dispatch({ type: 'random' }, sender);
    assert.equal(result.ok, true); assert.equal(result.repeat, undefined);
    assert.equal(s.opened[i].url, fixture.url);
    s.advance(17000);
  }
  assert.equal(s.calls(), 3);
  assert.equal(typeof s.data[KEY], 'number');
  assert.deepEqual(Object.keys(s.data).sort(), ['dailyShuffleV1', KEY].sort());
});
test('cooldown prevents cached navigation and another request, then resets', async () => {
  const s = setup();
  const first = await s.dispatch({ type: 'random' }, sender);
  assert.equal(first.ok, true); assert.ok(first.retryAt > Date.now());
  const second = await s.dispatch({ type: 'random' }, sender);
  assert.equal(second.ok, false); assert.equal(second.retryAt, first.retryAt);
  assert.equal(s.calls(), 1); assert.equal(s.opened.length, 1);
  s.advance(17000);
  assert.equal((await s.dispatch({ type: 'random' }, sender)).ok, true);
  assert.equal(s.calls(), 2); assert.equal(s.opened.length, 2);
});
test('cooldown survives worker recreation and is available to new popup/page', async () => {
  const s = setup(); const first = await s.dispatch({ type: 'random' }, sender);
  const restarted = createService(s.deps);
  assert.deepEqual(await restarted({ type: 'state' }, sender), { ok: true, retryAt: first.retryAt });
  assert.equal((await restarted({ type: 'random' }, sender)).ok, false);
  assert.equal(s.calls(), 1);
});
test('after expiry each click fetches and opens the API result without keeping puzzle data', async () => {
  let data = fixture;
  const s = setup(() => new Response(JSON.stringify(data)));
  await s.dispatch({ type: 'random' }, sender); s.advance(17000);
  data = { ...fixture, url: 'https://www.chess.com/daily/2009-02-21' };
  await s.dispatch({ type: 'random' }, sender);
  assert.equal(s.opened[1].url, data.url);
  assert.deepEqual(Object.keys(s.data), [KEY]);
  assert.equal(typeof s.data[KEY], 'number');
});
test('network, HTTP, JSON and malformed URL failures recover after cooldown', async () => {
  for (const fail of [() => { throw new Error('offline'); }, () => new Response('', { status: 503 }), () => new Response('bad json'), () => new Response(JSON.stringify({ ...fixture, url: 'https://evil.test' }))]) {
    let failed = true;
    const s = setup(() => failed ? fail() : new Response(JSON.stringify(fixture)));
    const result = await s.dispatch({ type: 'random' }, sender);
    assert.equal(result.ok, false); assert.ok(result.retryAt > Date.now());
    assert.equal(s.opened.length, 0);
    await s.dispatch({ type: 'random' }, sender); assert.equal(s.calls(), 1);
    failed = false; s.advance(17000);
    assert.equal((await s.dispatch({ type: 'random' }, sender)).ok, true);
  }
});
test('honors Cache-Control, Age, numeric and HTTP-date Retry-After', () => {
  const now = Date.now();
  assert.equal(cacheDelay(new Headers(), now), 16000);
  assert.equal(cacheDelay(new Headers({ 'cache-control': 'public, max-age=120', age: '30' }), now), 90000);
  assert.equal(cacheDelay(new Headers({ 'retry-after': '120' }), now), 120000);
  assert.ok(cacheDelay(new Headers({ 'retry-after': new Date(now + 180000).toUTCString() }), now) > 178000);
});
test('429 backoff and in-flight guard prevent simultaneous requests', async () => {
  let release;
  const s = setup(() => new Promise(resolve => { release = () => resolve(new Response('', { status: 429, headers: { 'retry-after': '120' } })); }));
  const first = s.dispatch({ type: 'random' }, sender);
  assert.match((await s.dispatch({ type: 'random' }, sender)).error, /already/);
  while (!release) await new Promise(resolve => setImmediate(resolve));
  release(); assert.match((await first).error, /busy/);
  const result = await s.dispatch({ type: 'random' }, sender);
  assert.ok(result.retryAt > Date.now() + 110000); assert.equal(s.calls(), 1);
});
test('content button updates its own tab, restricts senders and rejects retired actions', async () => {
  const s = setup(); const page = { url: fixture.url, tab: { id: 42 } };
  assert.equal((await s.dispatch({ type: 'random' }, page)).ok, true);
  assert.equal(s.opened[0].id, 42);
  assert.equal((await s.dispatch({ type: 'state' }, page)).ok, true);
  assert.equal((await s.dispatch({ type: 'clear' }, sender)).ok, false);
  for (const url of ['https://www.chess.com/play', fixture.url + '/evil', 'https://evil.test/daily']) {
    assert.equal((await s.dispatch({ type: 'random' }, { url, tab: { id: 42 } })).ok, false);
  }
});
test('browser and storage failures produce errors without a stuck busy lock', async () => {
  const s = setup(); s.deps.tabs.create = async () => { throw new Error('closed'); };
  assert.match((await s.dispatch({ type: 'random' }, sender)).error, /could not open/);
  s.deps.tabs.create = async args => s.opened.push(args); s.advance(17000);
  assert.equal((await s.dispatch({ type: 'random' }, sender)).ok, true);
  const t = setup(); t.deps.storage.set = async () => { throw new Error('quota'); };
  assert.equal((await t.dispatch({ type: 'random' }, sender)).ok, false);
  assert.equal(t.opened.length, 0);
});
