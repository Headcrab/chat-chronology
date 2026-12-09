process.env.TZ = 'Asia/Qostanay';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const { JSDOM } = await import(process.env.CHRONOLOGY_JSDOM || 'jsdom');
const root = new URL('../', import.meta.url);
const css = await readFile(new URL('view.css', root), 'utf8');
const dom = new JSDOM('<html lang="ru-RU" data-theme="dark"><main></main></html>', {
  url: 'https://chatgpt.com/',
  runScripts: 'outside-only',
  pretendToBeVisual: true
});
const w = dom.window;
try {
  if (!w.CSSStyleSheet?.prototype.replaceSync) {
    w.CSSStyleSheet = class CSSStyleSheet { replaceSync() {} };
  }
  for (const source of ['model.js', 'i18n.js', 'view.js']) {
    w.eval(await readFile(new URL(source, root), 'utf8'));
  }
  const C = w.ChatChronology;
  const original = w.Element.prototype.attachShadow;
  const roots = new WeakMap();
  w.Element.prototype.attachShadow = function (options) {
    const shadow = original.call(this, options);
    roots.set(this, shadow);
    return shadow;
  };
  let saved;
  const handlers = {
    setCalendarVisible() {}, refresh() {}, openChat() {},
    async saveSettings(settings) { saved = { ...settings }; }
  };

  function mount(prefs) {
    const host = w.document.createElement('div');
    w.document.querySelector('main').append(host);
    const view = C.mountView(host, css, handlers, prefs);
    return { host, view, get: selector => roots.get(host).querySelector(selector) };
  }

  const first = mount();
  const y = new w.Date().getFullYear();
  const record = (base, offset, year, day) => {
    const id = `01234567-1234-8000-9000-${String(base + offset).padStart(12, '0')}`;
    return { id, path: `/c/${id}`, title: 'Чат', createdAt: C.date(year, 0, day).getTime() };
  };
  const history = [
    ...Array.from({ length: 5 }, (_, i) => record(100, i, y, 3)),
    ...Array.from({ length: 15 }, (_, i) => record(200, i, y, 5)),
    ...Array.from({ length: 40 }, (_, i) => record(300, i, y - 1, 3))
  ];

  first.view.setRecords(history, []);
  first.get('.mode:nth-child(4)').click();
  const heat = (year, day) => first.get(`.heat[data-focus="${C.dayKey(C.date(year, 0, day))}"]`);
  const strength = node => Number.parseInt(node.style.getPropertyValue('--heat-strength'), 10);
  assert.equal(heat(y, 1).dataset.active, undefined);
  assert.equal(strength(heat(y, 5)), 100);
  assert.ok(strength(heat(y, 5)) - strength(heat(y, 3)) >= 30);
  assert.match(first.get('.legend').getAttribute('aria-label'), /15$/);
  assert.match(heat(y, 3).title, /чатов: 5$/);
  assert.match(heat(y, 5).title, /чатов: 15$/);
  first.get('[data-focus=previous]').click();
  assert.match(first.get('.legend').getAttribute('aria-label'), /40$/);
  assert.equal(strength(heat(y - 1, 3)), 100);
  first.get('[data-focus=next]').click();
  assert.equal(strength(heat(y, 5)), 100);

  const choose = (field, value) => {
    const select = first.get(`select[name=${field}]`);
    select.value = value;
    select.dispatchEvent(new w.Event('change', { bubbles: true }));
  };
  assert.equal(first.host.lang, 'ru-RU');
  assert.equal(first.get('.settings').hidden, true);
  first.get('.settings-button').click();
  assert.equal(first.get('.settings').hidden, false);
  assert.equal(first.get('.settings-button').getAttribute('aria-expanded'), 'true');
  choose('palette', 'ocean');
  choose('appearance', 'light');
  choose('language', 'en');
  assert.equal(first.host.dataset.palette, 'ocean');
  assert.equal(first.host.dataset.appearance, 'light');
  assert.equal(first.get('.settings-button').textContent, 'Settings');
  assert.equal(first.get('.mode:nth-child(4)').textContent, 'Year');
  assert.match(heat(y, 3).title, /chats: 5$/);
  assert.equal(first.get('.settings').hidden, false);
  first.view.setRecords(history, ['архивные']);
  assert.match(first.get('.surface [role=status]').textContent, /Unavailable: archived chats/);

  w.document.documentElement.lang = 'fr-FR';
  first.view.syncLanguage();
  assert.equal(first.host.lang, 'en-US');
  const reopened = mount(saved);
  assert.equal(reopened.host.dataset.palette, 'ocean');
  assert.equal(reopened.host.dataset.appearance, 'light');
  assert.equal(reopened.host.lang, 'en-US');
  choose('language', 'auto');
  assert.equal(first.host.lang, 'fr-FR');
  assert.equal(first.get('.mode:nth-child(4)').textContent, 'Année');
  w.document.documentElement.lang = 'kk-KZ';
  first.view.syncLanguage();
  assert.equal(first.get('.mode:nth-child(4)').textContent, 'Жыл');
  first.get('.tools button:last-child').click();
  assert.equal(first.host.querySelector('input').placeholder, 'Чат атауын енгізіңіз');
  assert.equal(first.get('.search-caption').textContent, 'Чаттарды атауы бойынша іздеу');
  assert.match(css, /min-height: 34px;\s*padding: 6px 8px;\s*border: 1px solid var\(--accent\);/);
  assert.match(css, /background: var\(--search-surface\);\s*box-shadow: 0 0 0 2px var\(--accent-bg\);/);
  assert.equal(C.localeFor('auto', 'en-US').firstDay, 0);
  console.log('Passed: distinct heat intensities for 5 and 15 chats, independent yearly maxima, theme persistence, automatic/manual locale, and search treatment.');
} finally {
  w.close();
}
