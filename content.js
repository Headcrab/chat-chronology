'use strict';

(() => {
  const C = globalThis.ChatChronology;
  const sectionSelector = '[data-app-action-sidebar-section-heading="Recents"]';
  const slotSelector = '[data-sidebar-project-container-id="chats"]';
  const navSelector = 'nav[aria-label="Chat history"], nav[aria-label="История чатов"]';
  const chatAnchors = 'a[href*="/c/"]';
  const refreshInterval = 15 * 60_000;
  const fullRefreshInterval = 24 * 60 * 60_000;
  const retryInterval = 2 * 60_000;
  const overlap = 10 * 60_000;
  const sessionInterval = 20_000;
  const sessionDebounce = 3_000;
  let section;
  let nativeList;
  let scope;
  let host;
  let view;
  let stylesheet;
  let scheduleHandle;
  let scanRunning = false;
  let scanAgain = false;
  let observedRoute = C.workspaceRoute();
  let account;
  let probe;
  let lastProbe = -Infinity;

  async function send(kind, fields = {}) {
    const result = await chrome.runtime.sendMessage({ kind: `chronology:${kind}`, ...fields });
    if (!result || result.error) throw C.uiError('historyError', result?.error ?? 'Расширение недоступно.');
    return result.value;
  }

  async function cache(kind, key, snapshot) {
    if (!key) return null;
    try {
      return await send(kind, { key, snapshot });
    } catch {
      return null;
    }
  }

  function isCurrent(context) {
    return account === context && C.workspaceRoute() === context.route;
  }

  function clearAccount() {
    account?.controller.abort();
    account = null;
    view?.resetAccount();
  }

  function verifyAccount(force = false) {
    const route = C.workspaceRoute();
    if (route !== observedRoute) {
      observedRoute = route;
      probe?.controller.abort();
      probe = null;
      lastProbe = -Infinity;
      clearAccount();
    }
    if (probe) return probe.result;
    if (!force && Date.now() - lastProbe < sessionDebounce) return Promise.resolve(account);

    lastProbe = Date.now();
    const check = { controller: new AbortController() };
    probe = check;
    check.result = (async () => {
      try {
        const session = await C.readSession(check.controller.signal);
        if (probe !== check || C.workspaceRoute() !== route) return null;
        const identity = session.key ?? session.headers.Authorization;
        if (account?.identity === identity) {
          account.session = session;
          return account;
        }

        clearAccount();
        const context = {
          identity, route, session, controller: new AbortController(),
          nextCheck: 0, loading: false, settingsWrites: Promise.resolve()
        };
        account = context;
        const settings = await cache('settings-read', session.key);
        if (!isCurrent(context)) return null;
        view.applyAccountSettings(settings, Boolean(session.key));
        return context;
      } catch (error) {
        if (probe !== check || C.workspaceRoute() !== route) return null;
        if (error.status === 401 || error.status === 403) clearAccount();
        if (view.isOpen() && !account) view.setError(error);
        return null;
      } finally {
        if (probe === check) probe = null;
      }
    })();
    return check.result;
  }

  async function refresh(force = false, verify = force) {
    const requestedAt = Date.now();
    const context = await verifyAccount(verify);
    if (!context || !isCurrent(context) || context.loading || (!force && requestedAt < context.nextCheck)) return;

    context.loading = true;
    const { session, controller } = context;
    view.setLoading();
    try {
      const cached = await cache('cache-read', session.key);
      if (!isCurrent(context)) return;

      function show(snapshot, fromCache) {
        view.setRecords(snapshot.records, snapshot.incomplete, fromCache);
        context.nextCheck = snapshot.checkedAt + (snapshot.incomplete.length ? retryInterval : refreshInterval);
      }

      function needsSync(snapshot) {
        if (!snapshot) return true;
        if (force) return snapshot.checkedAt < requestedAt;
        return Date.now() >= snapshot.checkedAt + (snapshot.incomplete.length ? retryInterval : refreshInterval);
      }

      if (cached) show(cached, true);
      if (!needsSync(cached)) return;

      const sync = async () => {
        if (!isCurrent(context)) return;
        const latest = await cache('cache-read', session.key) ?? cached;
        if (!isCurrent(context)) return;
        if (!needsSync(latest)) {
          show(latest, true);
          return;
        }
        const startedAt = Date.now();
        const full = force || !latest?.lastFullAt || startedAt - latest.lastFullAt >= fullRefreshInterval;
        view.setLoading();
        const result = await C.loadHistory(records => {
          if (isCurrent(context)) view.setProgress(records);
        }, {
          session: context.session, previous: latest?.records,
          cutoff: full ? null : Math.max(0, latest.lastSyncAt - overlap), signal: controller.signal
        });
        if (!isCurrent(context)) return;
        const complete = result.incomplete.length === 0;
        const snapshot = {
          ...result,
          startedAt,
          checkedAt: Date.now(),
          lastSyncAt: complete ? startedAt : latest?.lastSyncAt ?? 0,
          lastFullAt: complete && full ? startedAt : latest?.lastFullAt ?? 0
        };
        await cache('cache-write', session.key, snapshot);
        if (isCurrent(context)) show(snapshot, false);
      };

      if (session.key && navigator.locks) {
        await navigator.locks.request(`chat-chronology:${chrome.runtime.id}:${session.key}`,
          { signal: controller.signal }, sync);
      } else {
        await sync();
      }
    } catch (error) {
      if (!isCurrent(context)) return;
      context.nextCheck = Date.now() + retryInterval;
      if (error.status === 401) clearAccount();
      view.setError(error, error.status === 401 || error.status === 403);
    } finally {
      context.loading = false;
    }
  }

  async function reviewAccount(force = false) {
    if (!view || document.hidden) return;
    if (view.isOpen()) await refresh(false, force);
    else await verifyAccount(force);
  }

  function saveSettings(settings) {
    const context = account;
    if (!context?.session.key) return Promise.reject(new Error('Account unavailable'));
    const write = context.settingsWrites.then(async () => {
      if (await verifyAccount(true) !== context || !isCurrent(context)) {
        throw new Error('Account changed');
      }
      await send('settings-write', { key: context.session.key, settings });
    });
    context.settingsWrites = write.catch(() => {});
    return write;
  }

  function setCalendarVisible(visible) {
    nativeList?.toggleAttribute('data-chat-chronology-hidden', visible);
  }

  function liveAnchors() {
    return scope ? [...scope.querySelectorAll(chatAnchors)] : [];
  }

  function openChat(chat, event) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = liveAnchors().find(node => C.link(node.getAttribute('href'))?.id === chat.id);
    if (anchor) {
      event.preventDefault();
      anchor.click();
    }
  }

  function locateSection() {
    const slot = document.querySelector(slotSelector);
    const nativeSection = slot?.querySelector(sectionSelector) ?? slot?.querySelector('section') ??
      document.querySelector(sectionSelector);
    if (nativeSection) return nativeSection;
    const nav = document.querySelector(navSelector);
    if (!nav) return null;
    return [...nav.querySelectorAll('section')].find(node =>
      /^(?:Recent(?:s| chats)?|Your chats|Недавние(?: чаты)?|Ваши чаты)$/iu.test(
        node.querySelector('h2,h3,[data-app-action-sidebar-section-toggle]')?.textContent.trim() ?? ''
      )
    ) ?? null;
  }

  function locateNativeList(target) {
    const toggle = target.querySelector('[data-app-action-sidebar-section-toggle]');
    for (let child = toggle; child && child.parentElement !== target; child = child.parentElement) {
      const sibling = child.nextElementSibling;
      const list = sibling === host ? host.nextElementSibling : sibling;
      if (list?.classList.contains('[--nav-section-chevron-opacity:initial]') ||
          list?.querySelector('[role="list"], a[href*="/c/"]')) {
        return list;
      }
    }
    return target;
  }

  async function attach(target) {
    if (!view) {
      stylesheet ??= await send('style');
      host = document.createElement('div');
      host.className = 'chat-chronology';
      view = C.mountView(host, stylesheet, { setCalendarVisible, refresh, openChat, saveSettings, reviewAccount });
      view.resetAccount();
      void reviewAccount();
    }
    if (!target.isConnected) return;
    section = target;
    const list = locateNativeList(target);
    if (nativeList !== list) nativeList?.removeAttribute('data-chat-chronology-hidden');
    nativeList = list;
    if (list.previousElementSibling !== host) list.before(host);
    setCalendarVisible(view.isOpen());
  }

  async function scan() {
    if (scanRunning) {
      scanAgain = true;
      return;
    }
    scanRunning = true;
    try {
      const target = locateSection();
      scope = target?.closest('nav') ?? document.querySelector(navSelector);
      if (target) await attach(target);
    } catch (error) {
      if (view?.isOpen()) view.setError(error);
    } finally {
      scanRunning = false;
      if (scanAgain) {
        scanAgain = false;
        schedule();
      }
    }
  }

  function schedule() {
    if (scheduleHandle !== undefined) return;
    scheduleHandle = setTimeout(() => {
      scheduleHandle = undefined;
      void scan();
    }, 120);
  }

  new MutationObserver(changes => {
    if (!section?.isConnected || !host?.isConnected || changes.some(change =>
      scope?.contains(change.target) && (change.type !== 'childList' ||
        [...change.addedNodes, ...change.removedNodes].some(node => node !== host))
    )) schedule();
  }).observe(document.body, { childList: true, subtree: true, characterData: true,
    attributes: true, attributeFilter: ['href', 'aria-label'] });
  new MutationObserver(() => view?.syncLanguage()).observe(document.documentElement, {
    attributes: true, attributeFilter: ['lang']
  });

  function onNavigation() {
    schedule();
    void reviewAccount();
  }

  window.navigation?.addEventListener('currententrychange', onNavigation);
  window.addEventListener('popstate', onNavigation);
  window.addEventListener('focus', () => void reviewAccount(true));
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      schedule();
      void reviewAccount(true);
    }
  });
  window.cookieStore?.addEventListener('change', event => {
    if ([...event.changed, ...event.deleted].some(cookie => cookie.name === '_account')) {
      void reviewAccount(true);
    }
  });
  setInterval(() => void reviewAccount(), sessionInterval);
  schedule();
})();
