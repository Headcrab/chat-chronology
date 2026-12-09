'use strict';

(() => {
  const C = globalThis.ChatChronology;
  const chatPageSize = 100;
  const projectPageSize = 20;
  const projectIdPattern = /^g-p-[a-z0-9]+$/i;
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

  async function getJSON(path, params, headers = {}, signal) {
    const url = new URL(path, C.origin);
    url.search = new URLSearchParams(params);
    for (let attempt = 0; ; attempt += 1) {
      signal?.throwIfAborted();
      let response;
      try {
        const timeout = AbortSignal.timeout(15_000);
        response = await fetch(url, {
          credentials: 'same-origin',
          mode: 'same-origin',
          redirect: 'error',
          cache: 'no-store',
          headers: { Accept: 'application/json', ...headers },
          signal: signal ? AbortSignal.any([signal, timeout]) : timeout
        });
      } catch {
        signal?.throwIfAborted();
        if (attempt >= 1) throw C.uiError('connection', 'Не удалось подключиться к ChatGPT.');
        await pause(500);
        continue;
      }
      if (response.ok) {
        try {
          return await response.json();
        } catch {
          throw C.uiError('invalidData', 'ChatGPT вернул неожиданный формат данных.');
        }
      }
      if (response.status === 401) throw C.uiError('signIn', 'Войдите в ChatGPT и обновите историю.', 401);
      if (response.status === 403) throw C.uiError('forbidden', 'ChatGPT ограничил доступ к списку чатов.', 403);
      if (response.status === 429 || response.status >= 500) {
        const retryAfter = response.headers.get('Retry-After');
        const retrySeconds = retryAfter && /^\d+$/.test(retryAfter)
          ? Number(retryAfter)
          : (Date.parse(retryAfter) - Date.now()) / 1000;
        const delay = Number.isFinite(retrySeconds) ? Math.max(500, retrySeconds * 1000) : 1000;
        if (attempt < 1 && delay < 15_000) {
          await pause(delay);
          continue;
        }
      }
      throw C.uiError('http', `ChatGPT вернул ошибку HTTP ${response.status}.`, response.status);
    }
  }

  function routingCookie(name) {
    const entry = document.cookie.split(/;\s*/).find(cookie => cookie.startsWith(name + '='));
    const value = entry?.slice(name.length + 1);
    if (!value) return '';
    try {
      return decodeURIComponent(value);
    } catch {
      return '';
    }
  }

  C.workspaceRoute = () => routingCookie('_account');

  C.readSession = async function readSession(signal) {
    const session = await getJSON('/api/auth/session', undefined, undefined, signal);
    const token = session?.accessToken;
    if (typeof token !== 'string' || !token || /\s/.test(token)) {
      throw C.uiError('signIn', 'Войдите в ChatGPT и обновите историю.', 401);
    }
    const headers = { Authorization: `Bearer ${token}` };
    const account = [C.workspaceRoute(), session.account?.id].find(value => typeof value === 'string' && C.chatId.test(value));
    if (account) headers['ChatGPT-Account-Id'] = account;
    const device = routingCookie('oai-did');
    if (C.chatId.test(device)) headers['oai-device-id'] = device;
    const user = session.user?.id || session.user?.email;
    let key = null;
    if (typeof user === 'string' && user && globalThis.crypto?.subtle) {
      const identity = new TextEncoder().encode(JSON.stringify([user, account ?? '']));
      const digest = await crypto.subtle.digest('SHA-256', identity);
      key = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    }
    return { headers, key };
  };

  function itemsOf(payload) {
    if (!Array.isArray(payload?.items)) throw new Error('ChatGPT изменил формат списка.');
    return payload.items;
  }

  function olderThan(items, cutoff) {
    return cutoff != null && items.length > 0 && items.every(item => {
      const updatedAt = C.timestamp(item?.update_time);
      return updatedAt != null && updatedAt < cutoff;
    });
  }

  async function listChats(fetchPage, filters, collect, cutoff) {
    let offset = 0;
    const pages = new Set();
    while (true) {
      const payload = await fetchPage('/backend-api/conversations', {
        ...filters, limit: chatPageSize, offset, order: 'updated'
      });
      const items = itemsOf(payload);
      const total = Number.isSafeInteger(payload.total) && payload.total >= 0 ? payload.total : null;
      if (Number.isSafeInteger(payload.offset) && payload.offset !== offset) {
        throw new Error('ChatGPT повторил страницу истории.');
      }
      if (!items.length) {
        if (total != null && offset < total) throw new Error('ChatGPT остановил выдачу истории.');
        return;
      }
      const pageKey = JSON.stringify(items.map(row => row?.id ?? row?.conversation_id));
      if (pages.has(pageKey)) throw new Error('ChatGPT повторил страницу истории.');
      pages.add(pageKey);
      collect(items);
      if (olderThan(items, cutoff)) return;
      offset += items.length;
      const limit = Number.isSafeInteger(payload.limit) && payload.limit > 0 ? payload.limit : chatPageSize;
      if (total != null ? offset >= total : items.length < limit) return;
    }
  }

  async function byCursor(fetchPage, path, params, firstCursor, collect) {
    let cursor = firstCursor;
    const used = new Set();
    do {
      if (used.has(cursor)) throw new Error('ChatGPT повторил страницу проектов.');
      used.add(cursor);
      const payload = await fetchPage(path, cursor == null ? params : { ...params, cursor });
      if (collect(itemsOf(payload)) === false) return;
      if (payload.cursor != null && typeof payload.cursor !== 'string') {
        throw new Error('ChatGPT изменил формат списка проектов.');
      }
      cursor = payload.cursor || null;
    } while (cursor !== null);
  }

  async function listProjects(fetchPage, collect, failedProject, cutoff) {
    const projects = new Set();
    for (const link of document.querySelectorAll('a[href^="/g/g-p-"]')) {
      const id = link.getAttribute('href')?.split('/')[2]?.split('?')[0];
      if (projectIdPattern.test(id ?? '')) projects.add(id);
    }

    try {
      await byCursor(fetchPage, '/backend-api/gizmos/snorlax/sidebar',
        { conversations_per_gizmo: 0, limit: projectPageSize, owned_only: false }, null, entries => {
          for (const entry of entries) {
            const id = entry?.gizmo?.gizmo?.id ?? entry?.gizmo?.id ?? entry?.id;
            if (projectIdPattern.test(id ?? '')) projects.add(id);
          }
        });
    } catch (error) {
      if (error.status === 401 || !projects.size) throw error;
      failedProject(error);
    }

    for (const id of projects) {
      try {
        await byCursor(fetchPage, `/backend-api/gizmos/${id}/conversations`, {}, '0', items => {
          collect(items, id);
          return !olderThan(items, cutoff);
        });
      } catch (error) {
        if (error.status === 401) throw error;
        failedProject(error);
      }
    }
  }

  C.loadHistory = async function loadHistory(onPage, { session, previous = [], cutoff = null, signal } = {}) {
    const { headers } = session ?? await C.readSession(signal);
    const fetchPage = (path, params) => getJSON(path, params, headers, signal);
    const records = new Map();
    const preview = new Map(previous.map(chat => [chat.id, chat]));
    const issues = new Map();

    function collect(items, fromProject) {
      signal?.throwIfAborted();
      for (const item of items) {
        const id = [item?.id, item?.conversation_id].find(value => typeof value === 'string' && C.chatId.test(value));
        if (!id || item.is_temporary_chat === true) continue;
        const project = [fromProject, item.gizmo_id, item.conversation_template_id].find(value =>
          typeof value === 'string' && projectIdPattern.test(value));
        const chat = C.link(project ? `/g/${project}/c/${id}` : `/c/${id}`);
        const existing = records.get(chat.id) ?? (cutoff == null ? undefined : preview.get(chat.id));
        const updatedAt = C.timestamp(item.update_time);
        const itemIsNewer = (updatedAt ?? -1) >= (existing?.updatedAt ?? -1);
        const title = C.title(item.title);
        const record = {
          ...chat,
          path: project ? chat.path : existing?.path ?? chat.path,
          title: (itemIsNewer ? title || existing?.title : existing?.title || title) ?? '',
          createdAt: C.timestamp(item.create_time) ?? existing?.createdAt ?? null,
          updatedAt: itemIsNewer ? updatedAt : existing.updatedAt
        };
        records.set(chat.id, record);
        preview.set(chat.id, record);
      }
      onPage(preview);
    }

    const sections = [
      ['regular', () => listChats(fetchPage, { is_archived: false, is_starred: false }, collect, cutoff)],
      ['pinned', () => listChats(fetchPage, { is_archived: false, is_starred: true }, collect, cutoff)],
      ['archived', async () => {
        await listChats(fetchPage, { is_archived: true, is_starred: false }, collect, cutoff);
        await listChats(fetchPage, { is_archived: true, is_starred: true }, collect, cutoff);
      }],
      ['projects', () => listProjects(fetchPage, collect, error => issues.set('projects', error), cutoff)]
    ];
    const outcomes = await Promise.allSettled(sections.map(([, load]) => load()));
    signal?.throwIfAborted();
    for (const [index, outcome] of outcomes.entries()) {
      if (outcome.status !== 'rejected') continue;
      if (outcome.reason.status === 401) throw outcome.reason;
      issues.set(sections[index][0], outcome.reason);
    }
    if (!records.size && issues.size === sections.length) throw issues.values().next().value;
    const finalRecords = cutoff == null && !issues.size ? records : preview;
    return { records: [...finalRecords.values()], incomplete: [...issues.keys()] };
  };
})();
