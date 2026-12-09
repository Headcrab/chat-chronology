import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const { JSDOM } = await import(process.env.CHRONOLOGY_JSDOM || 'jsdom');
const source = new URL('../', import.meta.url);
const scripts = ['model.js', 'i18n.js', 'history.js', 'view.js', 'content.js'];
const dom = new JSDOM('<html lang="en"><nav><section data-app-action-sidebar-section-heading="Recents">Recent</section></nav></html>', {
  url: 'https://chatgpt.com/', runScripts: 'outside-only', pretendToBeVisual: true
});
const w = dom.window;
let user = 'A';
let signedIn = true;
let holdA;
let sawBlockedA = false;
const records = new Map();
const settings = new Map();
let shadow;
try {
  w.TextEncoder = TextEncoder;
  Object.defineProperty(w.crypto, 'subtle', { value: globalThis.crypto.subtle });
  const attachShadow = w.Element.prototype.attachShadow;
  w.Element.prototype.attachShadow = function (options) {
    shadow = attachShadow.call(this, options);
    return shadow;
  };
  if (!w.CSSStyleSheet?.prototype.replaceSync) {
    w.CSSStyleSheet = class CSSStyleSheet { replaceSync() {} };
  }
  w.chrome = { runtime: { id: 'test-extension', async sendMessage(message) {
    if (message.kind === 'chronology:style') return { value: '' };
    assert.match(message.key, /^[0-9a-f]{64}$/);
    if (message.kind === 'chronology:cache-read') return { value: records.get(message.key) ?? null };
    if (message.kind === 'chronology:settings-read') return { value: settings.get(message.key) ?? null };
    if (message.kind === 'chronology:cache-write') records.set(message.key, structuredClone(message.snapshot));
    else if (message.kind === 'chronology:settings-write') settings.set(message.key, structuredClone(message.settings));
    else assert.fail('Unexpected extension message');
    return { value: null };
  } } };
  w.fetch = async (input, options) => {
    const url = new URL(input);
    if (url.pathname === '/api/auth/session') {
      return Response.json(signedIn ? { accessToken: 'account-' + user, user: { id: user } } : {});
    }
    const account = options.headers.Authorization.at(-1);
    if (url.pathname === '/backend-api/gizmos/snorlax/sidebar') return Response.json({ items: [] });
    const primary = url.searchParams.get('is_archived') === 'false' && url.searchParams.get('is_starred') === 'false';
    const held = primary && account === 'A' && holdA;
    if (held) {
      sawBlockedA = true;
      await held;
    }
    return Response.json({ items: primary ? [{
      id: account === 'A' ? '01234567-1234-8000-9000-000000000101' : '01234567-1234-8000-9000-000000000102',
      title: held ? 'Late record A' : 'History ' + account, create_time: new Date().toISOString()
    }] : [] });
  };
  for (const script of scripts) w.eval(await readFile(new URL(script, source), 'utf8'));

  const get = selector => shadow?.querySelector(selector);
  const text = selector => get(selector)?.textContent ?? '';
  const results = '.surface > div:last-child .results';
  const status = '.surface [role=status]';
  const host = () => w.document.querySelector('.chat-chronology');
  const palette = () => get('select[name=palette]');
  const choose = color => {
    palette().value = color;
    palette().dispatchEvent(new w.Event('change', { bubbles: true }));
  };
  const focus = () => w.dispatchEvent(new w.Event('focus'));
  async function until(predicate) {
    for (let i = 0; i < 140; i++) {
      if (predicate()) return;
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    assert.fail('Account switching state did not arrive: ' + text(status));
  }

  await until(() => palette() && !palette().disabled);
  get('.tools button:last-child').click();
  await until(() => text(results).includes('History A') && text(status) === 'Chats: 1');
  const aKey = [...records.keys()][0];
  get('.settings-button').click();
  choose('ocean');
  await until(() => settings.get(aKey)?.palette === 'ocean');

  let releaseA;
  holdA = new Promise(resolve => { releaseA = resolve; });
  get('.tools button:first-child').click();
  await until(() => sawBlockedA);

  user = 'B';
  focus();
  await until(() => text(results).includes('History B') && text(status) === 'Chats: 1');
  assert.doesNotMatch(text(results), /History A/);
  assert.equal(host().dataset.palette, 'forest');
  const bKey = [...records.keys()].find(key => key !== aKey);
  choose('plum');
  await until(() => settings.get(bKey)?.palette === 'plum');

  releaseA();
  await new Promise(resolve => setTimeout(resolve, 40));
  assert.doesNotMatch(text(results), /Late record A/);
  assert.equal(records.get(aKey).records[0].title, 'History A');

  user = 'A';
  focus();
  await until(() => text(results).includes('History A') && host().dataset.palette === 'ocean');
  assert.equal(settings.get(bKey).palette, 'plum');

  signedIn = false;
  focus();
  await until(() => text(status).includes('Sign in to ChatGPT'));
  assert.doesNotMatch(text(results), /History A/);
  assert.equal(palette().disabled, true);
  console.log('Passed: same-page account switch, scoped settings, stale response suppression and sign-out.');
} finally {
  w.close();
}
