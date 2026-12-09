process.env.TZ = 'Asia/Qostanay';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const { JSDOM } = await import(process.env.CHRONOLOGY_JSDOM || 'jsdom');
const extension = new URL('../', import.meta.url);
const id = '01234567-1234-8000-9000-000000000002';
const unknown = '01234567-1234-8000-9000-000000000005';
const old = '01234567-1234-8000-9000-000000000001';
const html = `<!doctype html><html lang="ru"><body>
  <nav aria-label="История чатов">
    <section id="pinned">Закреплённые</section>
    <div data-sidebar-project-container-id="chats">
      <section id="recent" data-app-action-sidebar-section-heading="Recents">
        <div><div><div><button data-app-action-sidebar-section-toggle>Недавние</button></div></div>
          <div id="chat-rows" class="[--nav-section-chevron-opacity:initial]"><div role="list">
            <a href="/c/${id}" aria-label="Текущий чат">Текущий чат</a>
            <a href="/c/${unknown}">Без даты</a>
          </div></div>
        </div>
      </section>
    </div>
    <section id="projects">Проекты</section>
  </nav>
  <textarea id="composer"></textarea>
</body></html>`;

const dom = new JSDOM(html, {
  url: `https://chatgpt.com/c/${id}`,
  runScripts: 'outside-only',
  pretendToBeVisual: true
});
const { window } = dom;
try {
  const capturedShadows = new WeakMap();
  const realAttach = window.Element.prototype.attachShadow;
  window.Element.prototype.attachShadow = function (options) {
    const root = realAttach.call(this, options);
    capturedShadows.set(this, root);
    return root;
  };
  if (!window.CSSStyleSheet?.prototype.replaceSync) {
    window.CSSStyleSheet = class CSSStyleSheet { replaceSync() {} };
  }
  let sessions = 0;
  let signedOut = false;
  let secondPageRequested = false;
  let sendSecondPage;
  const secondPage = new Promise(resolve => { sendSecondPage = resolve; });
  const date = new Date().toISOString();
  window.chrome = { runtime: { sendMessage: async ({ kind }) => {
    assert.equal(kind, 'chronology:style');
    return { value: await readFile(new URL('view.css', extension), 'utf8') };
  } } };
  window.fetch = async input => {
    const url = new URL(input);
    if (url.pathname === '/api/auth/session') {
      sessions++;
      return Response.json(signedOut ? {} : { accessToken: 'fixture-token' });
    }
    if (url.pathname === '/backend-api/gizmos/snorlax/sidebar') return Response.json({ items: [], cursor: null });
    assert.equal(url.pathname, '/backend-api/conversations');
    const archived = url.searchParams.get('is_archived') === 'true';
    const starred = url.searchParams.get('is_starred') === 'true';
    if (!archived && !starred && url.searchParams.get('offset') === '2') {
      secondPageRequested = true;
      await secondPage;
      return Response.json({ items: [
        { id: '01234567-1234-8000-9000-000000000008', title: 'Чат со второй страницы', create_time: date },
        { id: '01234567-1234-8000-9000-000000000009', title: '<img src=x onerror=alert(1)>', create_time: date }
      ], total: 4, offset: 2 });
    }
    const items = archived ? [
      { id: old, title: 'Старый чат из архива', create_time: '2025-01-02T12:30:00Z' }
    ] : [
      { id, title: 'Текущий чат', create_time: date },
      { id: unknown, title: 'Без даты онлайн' }
    ];
    if (!archived && !starred) return Response.json({ items, total: 4, offset: 0 });
    return Response.json({ items: starred ? [] : items });
  };
  for (const script of ['model.js', 'i18n.js', 'history.js', 'view.js', 'content.js']) {
    window.eval(await readFile(new URL(script, extension), 'utf8'));
  }

  const doc = window.document;
  const sidebar = () => doc.querySelector('.chat-chronology');
  const query = selector => capturedShadows.get(sidebar()).querySelector(selector);
  const click = selector => query(selector).click();
  const text = selector => query(selector).textContent;
  const isHidden = selector => doc.querySelector(selector).hasAttribute('data-chat-chronology-hidden');
  async function until(check) {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      if (check()) return;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    assert.fail('expected DOM state did not materialize: ' + query('[role=status]').textContent);
  }

  await until(() => sidebar() && sessions === 1);
  assert.equal(sidebar().nextElementSibling.id, 'chat-rows');
  assert.equal(sidebar().closest('section').id, 'recent');
  assert.equal(isHidden('#chat-rows'), false);

  async function assertStableMount() {
    const mounted = sidebar();
    const parent = mounted.parentElement;
    let removals = 0;
    const observer = new window.MutationObserver(changes => {
      for (const change of changes) {
        if ([...change.removedNodes].includes(mounted)) removals++;
      }
    });
    observer.observe(parent, { childList: true });
    window.dispatchEvent(new window.PopStateEvent('popstate'));
    await new Promise(resolve => setTimeout(resolve, 400));
    observer.disconnect();
    assert.equal(removals, 0, 'refreshes must not detach the injected controls');
    assert.equal(sidebar(), mounted);
    assert.equal(mounted.nextElementSibling.id, 'chat-rows');
  }

  await assertStableMount();
  click('.mode:nth-child(4)');
  await until(() => secondPageRequested && query('.heat[data-active="true"]'));
  assert.match(text('.surface [role=status]'), /^Загружаю историю/);
  const today = window.ChatChronology.dayKey(new window.Date(date));
  const month = new Date(date).getMonth() + 1;
  const day = new Date(date).getDate();
  const rawDay = `.mini:nth-child(${month}) .heat:nth-child(${day})`;
  assert.equal(query(rawDay).style.getPropertyValue('--heat-strength'), '100%');
  click(rawDay);
  await until(() => text('.results').includes('Текущий чат'));
  assert.equal(query(`[data-focus="${today}"]`).getAttribute('aria-pressed'), 'true');
  assert.match(text('.surface [role=status]'), /^Загружаю историю/);
  click('.tools button:last-child');
  const found = '.surface > div:last-child .results';
  assert.match(text(found), /Текущий чат/);
  assert.match(text(found), /Старый чат из архива/);
  assert.doesNotMatch(text(found), /Чат со второй страницы/);
  click('.mode:nth-child(3)');
  query(`[data-focus="${today}"]`).focus();
  sendSecondPage();
  await until(() => text('.results').includes('Чат со второй страницы'));
  assert.equal(query(`[data-focus="${today}"]`).getAttribute('aria-pressed'), 'true');
  assert.equal(capturedShadows.get(sidebar()).activeElement?.dataset.focus, today);
  await assertStableMount();
  assert.equal(isHidden('#chat-rows'), true);
  assert.equal(isHidden('#recent'), false);
  assert.equal(isHidden('#pinned'), false);
  assert.equal(isHidden('#projects'), false);
  assert.equal(isHidden('#recent button'), false);
  assert.equal(text('.surface [role=status]'), 'Чатов: 5');

  click('.mode:nth-child(2)');
  const currentWeek = text('.period-label');
  click('.arrow:first-child');
  assert.notEqual(text('.period-label'), currentWeek);
  click('.jump button');
  assert.equal(text('.period-label'), currentWeek);
  click('.mode:nth-child(4)');
  assert.equal(query('.year').children.length, 12);
  click('.mini:first-child .mini-title');
  assert.match(text('.period-label'), /январь/i);
  click('.mode:first-child');
  assert.equal(isHidden('#chat-rows'), false);

  click('.tools button:last-child');
  await until(() => text(found).includes('Без даты онлайн'));
  assert.equal(sessions, 1);
  assert.match(text(found), /Старый чат из архива/);
  assert.match(text(found), /Дата неизвестна/);
  assert.equal(query(found).querySelectorAll('img').length, 0);
  assert.equal(query('input[type=file]'), null);

  const search = doc.querySelector('input.chat-chronology-search');
  const composer = doc.querySelector('#composer');
  let siteKeyTarget;
  let bubbledToSite = false;
  doc.addEventListener('keydown', event => {
    siteKeyTarget = event.target;
    if (!event.target.matches('input, textarea, [contenteditable=true]')) composer.focus();
  }, { capture: true, once: true });
  doc.addEventListener('keydown', () => { bubbledToSite = true; }, { once: true });
  search.focus();
  const textKey = new window.KeyboardEvent('keydown', { key: 'с', bubbles: true, composed: true, cancelable: true });
  search.dispatchEvent(textKey);
  assert.equal(siteKeyTarget, search);
  assert.equal(doc.activeElement, search);
  assert.equal(bubbledToSite, false);
  assert.equal(textKey.defaultPrevented, false);
  search.value = 'СТАРЫЙ';
  search.dispatchEvent(new window.Event('input'));
  assert.match(text(found), /Старый чат/);
  assert.doesNotMatch(text(found), /Текущий чат/);
  assert.equal(query(found + ' .chat').href, `https://chatgpt.com/c/${old}`);
  search.value = 'текущий';
  search.dispatchEvent(new window.Event('input'));
  let openCount = 0;
  doc.querySelector(`a[href="/c/${id}"]`).addEventListener('click', event => {
    event.preventDefault();
    openCount++;
  });
  click(found + ' .chat');
  assert.equal(openCount, 1);

  const nav = doc.querySelector('nav');
  const replacement = nav.cloneNode(true);
  replacement.querySelector('.chat-chronology').remove();
  nav.replaceWith(replacement);
  await until(() => sidebar()?.closest('#recent'));
  assert.equal(isHidden('#chat-rows'), true);
  signedOut = true;
  click('.tools button:first-child');
  await until(() => /Войдите в ChatGPT/.test(text('.surface [role=status]')));
  assert.equal(sessions, 2);
  assert.doesNotMatch(text(found), /Текущий чат/);
  click('.mode:first-child');
  assert.equal(isHidden('#chat-rows'), false);
  console.log('Passed: calendar and search populated before page two, selected date and focus preserved, online history, stable mount and access errors.');
} finally {
  dom.window.close();
}
