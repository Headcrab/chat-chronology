'use strict';

globalThis.ChatChronology = (() => {
  const origin = 'https://chatgpt.com';
  const chatId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  const chatPath = /^\/(?:g\/g-[\w-]+\/)?c\/([\da-f-]+)\/?$/i;

  function link(value) {
    if (typeof value !== 'string' || !value) return null;
    try {
      const url = new URL(value, origin);
      const match = url.pathname.match(chatPath);
      if (url.origin !== origin || !match || !chatId.test(match[1])) return null;
      return { id: match[1].toLowerCase(), path: url.pathname.replace(/\/$/, '') };
    } catch {
      return null;
    }
  }

  function title(value) {
    return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, 500) : '';
  }

  function timestamp(value) {
    if (typeof value !== 'string' && typeof value !== 'number') return null;
    if (typeof value === 'string' && !value.trim()) return null;
    const numeric = Number(value);
    const milliseconds = Number.isFinite(numeric)
      ? (Math.abs(numeric) < 100_000_000_000 ? numeric * 1000 : numeric)
      : Date.parse(value);
    const year = new Date(milliseconds).getFullYear();
    return year >= 1970 && year <= 9999 ? Math.trunc(milliseconds) : null;
  }

  function date(year, month, day) {
    return new Date(year, month, day, 12);
  }

  function dayKey(value) {
    const dt = value instanceof Date ? value : new Date(value);
    return [
      dt.getFullYear(),
      String(dt.getMonth() + 1).padStart(2, '0'),
      String(dt.getDate()).padStart(2, '0')
    ].join('-');
  }

  function addDays(value, count) {
    return date(value.getFullYear(), value.getMonth(), value.getDate() + count);
  }

  function weekday(value, firstDay = 1) {
    return (value.getDay() - firstDay + 7) % 7;
  }

  function startOfWeek(value, firstDay = 1) {
    return addDays(value, -weekday(value, firstDay));
  }

  function monthDays(value) {
    const first = date(value.getFullYear(), value.getMonth(), 1);
    const size = date(value.getFullYear(), value.getMonth() + 1, 0).getDate();
    return Array.from({ length: size }, (_, index) => addDays(first, index));
  }

  function heatIntensity(count, max) {
    if (count <= 0 || max <= 0) return 0;
    return Math.round(100 * Math.log1p(count) / Math.log1p(max));
  }

  function indexChats(records, locale = 'ru', untitled = 'Чат без названия') {
    const entries = Array.from(records, record => ({
      ...record,
      displayDate: record.createdAt ?? record.updatedAt ?? null,
      title: record.title || untitled
    }));
    entries.sort((a, b) => (b.displayDate ?? -1) - (a.displayDate ?? -1) || a.title.localeCompare(b.title, locale));
    const dated = new Map();
    const undated = [];
    for (const record of entries) {
      if (record.displayDate == null) {
        undated.push(record);
        continue;
      }
      const key = dayKey(record.displayDate);
      if (!dated.has(key)) dated.set(key, []);
      dated.get(key).push(record);
    }
    return { entries, dated, undated, newest: entries[0]?.displayDate ?? null };
  }

  return { origin, chatId, link, title, timestamp, dayKey, date,
    addDays, weekday, startOfWeek, monthDays, heatIntensity, indexChats };
})();
