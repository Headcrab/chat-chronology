process.env.TZ = 'Asia/Qostanay';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const { JSDOM } = await import(process.env.CHRONOLOGY_JSDOM || 'jsdom');
const directory = new URL('../', import.meta.url);
const files = await Promise.all(['model.js', 'i18n.js', 'history.js', 'view.js', 'content.js']
  .map(file => readFile(new URL(file, directory), 'utf8')));
const stylesheet = await readFile(new URL('view.css', directory), 'utf8');
const users = ['user-A', 'user-B'];
const workspace = '01234567-1234-8000-9000-000000000099';
const id = '01234567-1234-8000-9000-000000000001';
const snapshots = new Map();
const requests = [];
const tabs = [];
const queued = new Map();
const locks = { request(name, { signal }, callback) {
  const operation = (queued.get(name) ?? Promise.resolve()).catch(() => {}).then(() => {
    signal.throwIfAborted();
    return callback();
  });
  queued.set(name, operation);
  return operation;
} };
let clock = Date.now();
let unblockHistory;
const holdHistory = new Promise(resolve => { unblockHistory = resolve; });
let delayFirst = true;

async function until(test) {
  for (let attempt = 0; attempt < 120; attempt++) {
    if (test()) return;
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  throw new Error('Не дождались состояния в тестовой вкладке');
}

function tabFor(user, account = '') {
  const tab = new JSDOM('<html lang="ru-RU"><nav aria-label="Chat history"><section data-app-action-sidebar-section-heading="Recents">Recent</section></nav></html>', {
    url: 'https://chatgpt.com/',
    runScripts: 'outside-only',
    pretendToBeVisual: true
  });
  tabs.push(tab);
  const w = tab.window;
  w.Date.now = () => clock;
  w.TextEncoder = TextEncoder;
  Object.defineProperty(w.crypto, 'subtle', { value: globalThis.crypto.subtle });
  Object.defineProperty(w.navigator, 'locks', { value: locks });
  if (account) w.document.cookie = `_account=${account}`;
  let shadow;
  const attachShadow = w.Element.prototype.attachShadow;
  w.Element.prototype.attachShadow = function (options) {
    shadow = attachShadow.call(this, options);
    return shadow;
  };
  if (!w.CSSStyleSheet?.prototype.replaceSync) {
    w.CSSStyleSheet = class CSSStyleSheet { replaceSync() {} };
  }
  w.chrome = { runtime: { id: 'test-extension', async sendMessage(message) {
    const { kind, key, snapshot } = message;
    if (kind === 'chronology:style') return { value: stylesheet };
    if (kind === 'chronology:settings-read') return { value: null };
    assert.match(key, /^[0-9a-f]{64}$/);
    if (kind === 'chronology:cache-read') return { value: snapshots.get(key) ?? null };
    assert.equal(kind, 'chronology:cache-write');
    assert.equal(JSON.stringify(snapshot).includes('example-session-token'), false);
    snapshots.set(key, structuredClone(snapshot));
    return { value: null };
  } } };
  w.fetch = async input => {
    const url = new URL(input);
    requests.push({ user, account, path: url.pathname });
    if (url.pathname === '/api/auth/session') {
      return Response.json({ accessToken: 'example-session-token', user: { id: user } });
    }
    if (url.pathname === '/backend-api/gizmos/snorlax/sidebar') return Response.json({ items: [] });
    assert.equal(url.pathname, '/backend-api/conversations');
    const regular = url.searchParams.get('is_archived') === 'false' && url.searchParams.get('is_starred') === 'false';
    if (regular && delayFirst) await holdHistory;
    return Response.json({ items: regular ? [
      { id, title: `Название ${user} ${account ? 'рабочее' : 'личное'}`,
        create_time: new Date(clock).toISOString(), update_time: new Date(clock).toISOString() }
    ] : [] });
  };
  for (const file of files) w.eval(file);
  return {
    status: () => shadow?.querySelector('.surface [role=status]')?.textContent ?? '',
    results: () => shadow?.querySelector('.results')?.textContent ?? '',
    async openHistory() {
      await until(() => shadow?.querySelector('.tools button:last-child'));
      shadow.querySelector('.tools button:last-child').click();
    }
  };
}

const historyCount = () => requests.filter(request => request.path === '/backend-api/conversations').length;
try {
  const first = tabFor(users[0]);
  const second = tabFor(users[0]);
  await Promise.all([first.openHistory(), second.openHistory()]);
  await until(() => requests.filter(request => request.path === '/api/auth/session').length === 2 && historyCount() >= 3);
  assert.ok(historyCount() <= 4);
  delayFirst = false;
  unblockHistory();
  await until(() => first.status().startsWith('Чатов:') && second.status().startsWith('Чатов:'));
  assert.equal(historyCount(), 4);
  assert.equal(snapshots.size, 1);

  const reopened = tabFor(users[0]);
  await reopened.openHistory();
  await until(() => reopened.status().includes('кэш'));
  assert.match(reopened.results(), /Название user-A личное/);
  assert.equal(historyCount(), 4);

  const otherUser = tabFor(users[1]);
  await otherUser.openHistory();
  await until(() => otherUser.status().startsWith('Чатов:'));
  assert.match(otherUser.results(), /Название user-B личное/);
  assert.doesNotMatch(otherUser.results(), /user-A/);
  assert.equal(historyCount(), 8);

  const otherWorkspace = tabFor(users[0], workspace);
  await otherWorkspace.openHistory();
  await until(() => otherWorkspace.status().startsWith('Чатов:'));
  assert.match(otherWorkspace.results(), /Название user-A рабочее/);
  assert.doesNotMatch(otherWorkspace.results(), /личное/);
  assert.equal(historyCount(), 12);
  assert.equal(snapshots.size, 3);

  clock += 16 * 60_000;
  const stale = tabFor(users[0]);
  await stale.openHistory();
  await until(() => historyCount() === 16 && stale.status() === 'Чатов: 1');
  assert.match(stale.results(), /Название user-A личное/);
  console.log('Passed: one refresh across concurrent tabs, warm reopen without history requests, account/workspace isolation, and background refresh.');
} finally {
  for (const tab of tabs) tab.window.close();
}
