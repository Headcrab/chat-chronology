process.env.TZ = 'Asia/Qostanay';
import assert from 'node:assert/strict';
import '../model.js';
import '../i18n.js';
import '../history.js';

const C = globalThis.ChatChronology;
const id = n => `01234567-1234-8000-9000-${String(n).padStart(12, '0')}`;
const row = (n, extra) => ({
  id: id(n), title: `Чат ${n}`, create_time: '2025-01-02T21:00:01.100001Z',
  update_time: '2025-01-06T14:30:00Z', ...extra
});
const projects = ['g-p-abcd1234', 'g-p-123abcd', 'g-p-0000'];
globalThis.document = {
  cookie: `other=irrelevant; _account=${id(90)}; oai-did=${id(91)}`,
  querySelectorAll: () => [{ getAttribute: () => `/g/${projects[2]}/project` }]
};
let calls = [];
let failProjects = false;
let wrongOffset = false;
let signedOut = false;

globalThis.fetch = async (input, options) => {
  const { origin, pathname: path, searchParams: qs } = new URL(input);
  assert.equal(origin, 'https://chatgpt.com');
  assert.equal(options.redirect, 'error');
  assert.equal(options.mode, 'same-origin');
  assert.equal(options.credentials, 'same-origin');
  calls.push([path, Object.fromEntries(qs)]);
  if (path === '/api/auth/session') {
    assert.equal(options.headers.Authorization, undefined);
    return Response.json(signedOut ? {} : { accessToken: 'fixture-token', account: { id: id(92) } });
  }

  assert.equal(options.headers.Authorization, 'Bearer fixture-token');
  assert.equal(options.headers['ChatGPT-Account-Id'], id(90));
  assert.equal(options.headers['oai-device-id'], id(91));
  if (path === '/backend-api/conversations') {
    const offset = Number(qs.get('offset'));
    if (qs.get('is_starred') === 'true') return Response.json({ items: [row(1)], offset, total: 1 });
    if (qs.get('is_archived') === 'true') return Response.json({ items: [
      row(4, { create_time: null }), row(5, { create_time: null, update_time: null })
    ], offset, total: 2 });
    const items = offset === 0 ? [
      row(1), row(2, { title: 'Позже', update_time: '2026-02-01T10:00:00Z', mapping: 'discard me' })
    ] : [row(3), row(6, { is_temporary_chat: true })];
    return Response.json({ items, limit: 2, total: 4, offset: wrongOffset ? 0 : offset });
  }
  if (path === '/backend-api/gizmos/snorlax/sidebar') {
    assert.equal(qs.get('owned_only'), 'false');
    if (qs.get('cursor') === 'project-next') {
      return Response.json({ items: [{ gizmo: { id: projects[1] } }], cursor: null });
    }
    return Response.json({ items: [{ gizmo: { gizmo: { id: projects[0] } } }], cursor: 'project-next' });
  }
  if (path === `/backend-api/gizmos/${projects[0]}/conversations`) {
    if (failProjects) return new Response(null, { status: 403 });
    if (qs.get('cursor') === '0') {
      return Response.json({ items: [row(2, { title: 'Старое название' })], cursor: 'chat-next' });
    }
    assert.equal(qs.get('cursor'), 'chat-next');
    return Response.json({ items: [row(7)], cursor: null });
  }
  if (path === `/backend-api/gizmos/${projects[1]}/conversations`) {
    return Response.json({ items: [row(8)], cursor: null });
  }
  if (path === `/backend-api/gizmos/${projects[2]}/conversations`) {
    return Response.json({ items: [row(9)], cursor: null });
  }
  assert.fail(`Unexpected request: ${path}`);
};

let result = await C.loadHistory(() => {});
assert.deepEqual(result.incomplete, []);
assert.equal(result.records.length, 8);
const byId = new Map(result.records.map(chat => [chat.id, chat]));
assert.equal(byId.get(id(2)).title, 'Позже');
assert.equal(byId.get(id(2)).path, `/g/${projects[0]}/c/${id(2)}`);
assert.deepEqual(Object.keys(byId.get(id(2))).sort(), ['createdAt', 'id', 'path', 'title', 'updatedAt']);
assert.equal(byId.get(id(2)).createdAt, Date.parse('2025-01-02T21:00:01.100Z'));
assert.equal(C.dayKey(new Date(byId.get(id(2)).createdAt)), '2025-01-03');
assert.equal(C.dayKey(C.startOfWeek(C.date(2025, 0, 5))), '2024-12-30');
assert.equal(C.monthDays(C.date(2024, 1, 15)).length, 29);
assert.equal(C.indexChats(result.records).undated[0].id, id(5));
assert.equal(C.indexChats(result.records).entries.find(x => x.id === id(4)).displayDate, Date.parse('2025-01-06T14:30:00Z'));
assert.equal(C.link(`https://example.com/c/${id(2)}`), null);
assert.equal(calls.filter(([path, qs]) => path.endsWith('/conversations') && qs.offset === '2').length, 1);
assert.ok(calls.every(([path]) => !/^\/backend-api\/conversation\//.test(path)));

calls = [];
failProjects = true;
wrongOffset = true;
result = await C.loadHistory(() => {});
assert.deepEqual(new Set(result.incomplete), new Set(['regular', 'projects']));
assert.ok(result.records.some(chat => chat.id === id(8)));
assert.ok(result.records.some(chat => chat.id === id(9)));

calls = [];
failProjects = false;
wrongOffset = false;
const previous = [{ id: id(23), path: `/c/${id(23)}`, title: 'Из кэша', createdAt: 1, updatedAt: 1 }];
result = await C.loadHistory(() => {}, { previous, cutoff: Date.parse('2027-01-01T00:00:00Z') });
assert.ok(result.records.some(chat => chat.id === id(23)));
assert.ok(!result.records.some(chat => chat.id === id(3)));
assert.ok(calls.every(([, qs]) => qs.offset !== '2' && qs.cursor !== 'chat-next'));
result = await C.loadHistory(() => {}, { previous });
assert.ok(!result.records.some(chat => chat.id === id(23)));
assert.ok(result.records.some(chat => chat.id === id(3)));

calls = [];
signedOut = true;
await assert.rejects(C.loadHistory(() => {}), /Войдите в ChatGPT/);
assert.equal(calls.length, 1);
console.log('Passed: same-origin requests, auth, active + archived + pinned pagination, project cursors, deduplication, dates and partial failures.');
