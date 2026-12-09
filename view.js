'use strict';

(() => {
  const C = globalThis.ChatChronology;
  const modes = ['list', 'week', 'month', 'year'];
  const pageSize = 50;
  const legacySections = { 'обычные': 'regular', 'закреплённые': 'pinned', 'архивные': 'archived', 'проекты': 'projects' };

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function button(className, text, activate, label) {
    const node = element('button', className, text);
    node.type = 'button';
    if (label) node.setAttribute('aria-label', label);
    node.addEventListener('click', activate);
    return node;
  }

  function capitalized(text, locale) {
    return text.charAt(0).toLocaleUpperCase(locale.id) + text.slice(1);
  }

  function group(title, entries, openChat, locale) {
    const section = element('section', 'group');
    section.append(element('h3', 'group-title', title));
    const links = entries.map(chat => {
      const row = element('a', 'chat');
      row.href = C.origin + chat.path;
      row.dataset.focus = chat.id;
      const title = element('span', 'chat-title', chat.title);
      row.append(title);
      if (chat.displayDate != null) {
        const approximate = chat.createdAt == null;
        const time = element('time', 'chat-time', locale.time.format(chat.displayDate) + (approximate ? ' *' : ''));
        time.dateTime = new Date(chat.displayDate).toISOString();
        time.title = locale.text(approximate ? 'updated' : 'created');
        row.append(time);
      }
      row.addEventListener('click', event => openChat(chat, event));
      return row;
    });
    section.append(...links);
    return section;
  }

  C.mountView = function mountView(host, css, handlers, savedSettings) {
    const shadow = host.attachShadow({ mode: 'closed' });
    const stylesheet = new CSSStyleSheet();
    stylesheet.replaceSync(css);
    shadow.adoptedStyleSheets = [stylesheet];

    const toolbar = element('div', 'toolbar');
    toolbar.setAttribute('role', 'region');
    const controls = element('div', 'modes');
    controls.setAttribute('role', 'group');
    const tools = element('div', 'tools');
    const searchButton = button('text-button', '', () => switchMode(mode === 'search' ? 'list' : 'search'));
    const refreshButton = button('text-button', '', () => handlers.refresh(true));
    const settingsPanel = element('div', 'settings');
    settingsPanel.id = 'chronology-settings';
    settingsPanel.setAttribute('role', 'group');
    settingsPanel.hidden = true;
    const settingsButton = button('text-button settings-button', '', () => {
      settingsPanel.hidden = !settingsPanel.hidden;
      settingsButton.setAttribute('aria-expanded', String(!settingsPanel.hidden));
      if (!settingsPanel.hidden) handlers.reviewAccount?.(true);
    });
    settingsButton.setAttribute('aria-expanded', 'false');
    settingsButton.setAttribute('aria-controls', settingsPanel.id);
    tools.append(refreshButton, settingsButton, searchButton);
    toolbar.append(controls, tools, settingsPanel);

    const fields = [
      ['palette', C.palettes],
      ['appearance', C.appearances],
      ['language', ['auto', ...Object.keys(C.languages)]]
    ].map(([key, values]) => {
      const row = element('label', 'setting');
      const caption = element('span');
      const select = element('select');
      select.name = key;
      select.addEventListener('keydown', event => event.stopPropagation());
      const options = values.map(value => {
        const option = element('option');
        option.value = value;
        select.append(option);
        return option;
      });
      select.addEventListener('change', () => changeSetting(key, select.value));
      row.append(caption, select);
      settingsPanel.append(row);
      return { key, caption, select, options };
    });
    const settingsStatus = element('p', 'status');
    settingsStatus.setAttribute('role', 'status');
    settingsStatus.dataset.error = 'true';
    settingsStatus.hidden = true;
    settingsPanel.append(settingsStatus);

    const panel = element('div', 'surface');
    const calendar = element('div');
    const searchPanel = element('div');
    const searchResults = element('div', 'results');
    const searchCaption = element('div', 'search-caption');
    searchCaption.setAttribute('aria-hidden', 'true');
    const search = element('input', 'chat-chronology-search');
    search.type = 'search';
    search.slot = 'chat-search';
    for (const eventType of ['keydown', 'keypress', 'keyup']) {
      search.addEventListener(eventType, event => event.stopPropagation());
    }
    search.addEventListener('input', () => {
      searchLimit = pageSize;
      renderSearch();
    });

    const status = element('p', 'status');
    status.setAttribute('role', 'status');
    status.hidden = true;
    const searchSlot = element('slot');
    searchSlot.name = 'chat-search';
    host.append(search);
    searchPanel.append(searchCaption, searchSlot, searchResults);
    panel.append(status, calendar, searchPanel);
    shadow.append(toolbar, panel);

    let preferences = C.normalizeSettings(savedSettings);
    let locale = C.localeFor(preferences.language, document.documentElement.lang);
    const t = (key, values) => locale.text(key, values);
    const countText = count => locale.number(count);
    const indexed = list => C.indexChats(list, locale.id, t('untitled'));
    let shownRecords = [];
    let records = indexed(shownRecords);
    let statusMessage;
    let mode = 'list';
    let pivot = new Date();
    let selected = C.dayKey(pivot);
    let interactedWithDates = false;
    let searchLimit = pageSize;
    let loading = false;
    let progressFrame;

    const modeButtons = new Map(modes.map(value => [
      value, button('mode', '', () => switchMode(value))
    ]));
    controls.append(...modeButtons.values());

    function updateLabels() {
      host.lang = locale.id;
      host.dataset.palette = preferences.palette;
      host.dataset.appearance = preferences.appearance;
      toolbar.setAttribute('aria-label', t('region'));
      settingsPanel.setAttribute('aria-label', t('settings'));
      controls.setAttribute('aria-label', t('modes'));
      searchButton.textContent = t('allChats');
      searchButton.title = t('searchLabel');
      refreshButton.textContent = t('refresh');
      settingsButton.textContent = t('settings');
      searchCaption.textContent = t('searchLabel');
      search.placeholder = t('searchHint');
      search.setAttribute('aria-label', t('searchLabel'));
      settingsStatus.textContent = t('settingsError');
      for (const [value, node] of modeButtons) node.textContent = t(value);
      for (const { key, caption, select, options } of fields) {
        caption.textContent = t(key);
        for (const option of options) {
          option.textContent = key === 'language' && option.value !== 'auto'
            ? C.languages[option.value][1] : t(option.value);
        }
        select.value = preferences[key];
      }
      renderStatus();
    }

    function syncLanguage() {
      const next = C.localeFor(preferences.language, document.documentElement.lang);
      const changed = next.id !== locale.id;
      locale = next;
      updateLabels();
      if (changed) {
        records = indexed(shownRecords);
        renderLoadedRecords();
      }
    }

    function changeSetting(key, value) {
      const next = C.normalizeSettings({ ...preferences, [key]: value });
      preferences = next;
      settingsStatus.hidden = true;
      syncLanguage();
      handlers.saveSettings(next).catch(() => {
        if (preferences === next) settingsStatus.hidden = false;
      });
    }

    function switchMode(next) {
      if (mode === next) return;
      mode = next;
      if (mode === 'search') searchLimit = pageSize;
      render();
      handlers.setCalendarVisible(mode !== 'list');
      if (mode !== 'list') handlers.refresh();
    }

    function shift(direction) {
      const year = pivot.getFullYear();
      if (mode === 'year') pivot = C.date(year + direction, 0, 1);
      if (mode === 'month') pivot = C.date(year, pivot.getMonth() + direction, 1);
      if (mode === 'week') pivot = C.addDays(pivot, 7 * direction);
      selected = null;
      interactedWithDates = true;
      renderCalendar(direction < 0 ? 'previous' : 'next');
    }

    function selectDay(day) {
      const key = C.dayKey(day);
      selected = selected === key && mode === 'week' ? null : key;
      pivot = day;
      interactedWithDates = true;
      renderCalendar(key);
    }

    function selectMonth(day, chooseDay) {
      pivot = day;
      selected = chooseDay ? C.dayKey(day) : null;
      interactedWithDates = true;
      switchMode('month');
      calendar.querySelector(chooseDay ? `[data-focus="${selected}"]` : '[data-focus="previous"]')?.focus();
    }

    function calendarDay(day) {
      const key = C.dayKey(day);
      const quantity = records.dated.get(key)?.length ?? 0;
      const node = button('day', countText(day.getDate()), () => selectDay(day),
        t('dateCount', { date: locale.date.format(day), count: countText(quantity) }));
      node.dataset.focus = key;
      node.setAttribute('aria-pressed', String(key === selected));
      if (key === C.dayKey(new Date())) node.setAttribute('aria-current', 'date');
      if (quantity) node.classList.add('active');
      const marks = element('span', 'marks');
      marks.setAttribute('aria-hidden', 'true');
      for (let i = 0; i < Math.min(quantity, 3); i += 1) marks.append(element('span', 'mark'));
      node.append(marks);
      return node;
    }

    function yearGrid() {
      const grid = element('div', 'year');
      const months = Array.from({ length: 12 }, (_, month) =>
        C.monthDays(C.date(pivot.getFullYear(), month, 1)).map(day => {
          const key = C.dayKey(day);
          return { day, key, count: records.dated.get(key)?.length ?? 0 };
        })
      );
      const maximum = Math.max(...months.flatMap(days => days.map(({ count }) => count)));
      months.forEach((days, month) => {
        const { day: first } = days[0];
        const total = days.reduce((sum, { count }) => sum + count, 0);
        const mini = element('section', 'mini');
        const monthLabel = capitalized(locale.shortMonth.format(first), locale).replace(/\.$/, '');
        const monthButton = button('mini-title', monthLabel, () => selectMonth(first, false),
          t('dateCount', { date: locale.month.format(first), count: countText(total) }));
        monthButton.dataset.focus = `month-${month}`;
        monthButton.append(element('span', null, countText(total)));
        const map = element('div', 'mini-days');
        days.forEach(({ day, key, count }, index) => {
          const square = button('heat', null, () => selectMonth(day, true),
            t('dateCount', { date: locale.date.format(day), count: countText(count) }));
          square.dataset.focus = key;
          square.title = square.getAttribute('aria-label');
          square.tabIndex = -1;
          if (!index) square.style.gridColumnStart = C.weekday(day, locale.firstDay) + 1;
          if (count > 0) {
            square.dataset.active = 'true';
            square.style.setProperty('--heat-strength', `${C.heatIntensity(count, maximum)}%`);
          }
          map.append(square);
        });
        mini.append(monthButton, map);
        grid.append(mini);
      });
      const legend = element('div', 'legend');
      legend.setAttribute('role', 'img');
      legend.setAttribute('aria-label', t('heatScale', { max: countText(maximum) }));
      const scale = element('span', 'legend-scale');
      scale.dataset.active = String(maximum > 0);
      legend.append(element('span', null, countText(0)), scale);
      if (maximum) legend.append(element('span', null, countText(maximum)));
      return [grid, legend];
    }

    function renderCalendar(focus) {
      const previous = button('arrow', '‹', () => shift(-1), t('previous'));
      const next = button('arrow', '›', () => shift(1), t('next'));
      const weekStart = C.startOfWeek(pivot, locale.firstDay);
      const weekEnd = C.addDays(weekStart, 6);
      const periodLabel = {
        week: () => `${locale.week.format(weekStart)} - ${locale.week.format(weekEnd)} ${locale.year.format(weekEnd)}`,
        month: () => capitalized(locale.month.format(pivot), locale),
        year: () => locale.year.format(pivot)
      };
      previous.dataset.focus = 'previous';
      next.dataset.focus = 'next';
      const header = element('div', 'period');
      const caption = element('div', 'period-label', periodLabel[mode]());
      caption.setAttribute('aria-live', 'polite');
      header.append(previous, caption, next);
      const jump = element('div', 'jump');
      const today = button('text-button', t('today'), () => {
        pivot = new Date();
        selected = C.dayKey(pivot);
        interactedWithDates = true;
        renderCalendar('today');
      });
      today.dataset.focus = 'today';
      jump.append(today);
      calendar.replaceChildren(header, jump);
      if (mode === 'year') {
        calendar.append(...yearGrid());
      } else {
        const grid = element('div', 'calendar');
        grid.append(...locale.weekdays.map(name => element('div', 'weekday', name)));
        const days = mode === 'week'
          ? Array.from({ length: 7 }, (_, offset) => C.addDays(weekStart, offset))
          : C.monthDays(pivot);
        const buttons = days.map(calendarDay);
        buttons[0].style.gridColumnStart = C.weekday(days[0], locale.firstDay) + 1;
        grid.append(...buttons);
        calendar.append(grid, calendarResults(days));
      }
      if (focus) calendar.querySelector(`[data-focus="${focus}"]`)?.focus({ preventScroll: true });
    }

    function calendarResults(days) {
      const result = element('div', 'results');
      const matching = days.filter(day => !selected || C.dayKey(day) === selected).reverse();
      if (!records.entries.length && (loading || status.dataset.error === 'true')) return result;
      let showUpdated = false;
      for (const day of matching) {
        const chats = records.dated.get(C.dayKey(day));
        if (!chats?.length) continue;
        if (chats.some(chat => chat.createdAt == null)) showUpdated = true;
        result.append(group(capitalized(locale.date.format(day), locale), chats, handlers.openChat, locale));
      }
      if (!result.childElementCount && !loading) {
        const hint = selected ? 'noDay' : 'noPeriod';
        result.append(element('p', 'hint', t(matching.length ? hint : 'selectDay')));
      }
      if (showUpdated) result.append(element('p', 'hint', `* ${t('updated')}`));
      return result;
    }

    function renderSearch() {
      const terms = search.value.toLocaleLowerCase(locale.id).trim().split(/\s+/).filter(Boolean);
      const filtered = terms.length
        ? records.entries.filter(chat => terms.every(term => chat.title.toLocaleLowerCase(locale.id).includes(term)))
        : records.entries;
      searchResults.replaceChildren();
      if (!filtered.length) {
        const hint = t(terms.length ? 'noMatches' : 'noHistory');
        if (!loading && status.dataset.error !== 'true') searchResults.append(element('p', 'hint', hint));
        return;
      }
      const visible = filtered.slice(0, searchLimit);
      const dates = visible.filter(chat => chat.displayDate != null);
      const undated = visible.filter(chat => chat.displayDate == null);
      const dated = indexed(dates).dated;
      for (const chats of dated.values()) {
        searchResults.append(group(capitalized(locale.date.format(chats[0].displayDate), locale) +
          ` ${locale.year.format(chats[0].displayDate)}`, chats, handlers.openChat, locale));
      }
      if (undated.length) searchResults.append(group(t('undated'), undated, handlers.openChat, locale));
      if (dates.some(chat => chat.createdAt == null)) {
        searchResults.append(element('p', 'hint', `* ${t('updated')}`));
      }
      if (filtered.length > searchLimit) {
        const more = button('text-button more', t('more', { count: countText(filtered.length - searchLimit) }), () => {
          searchLimit += pageSize;
          renderSearch();
          searchResults.querySelector('.more')?.focus();
        });
        searchResults.append(more);
      }
    }

    function render() {
      for (const [value, node] of modeButtons) node.setAttribute('aria-pressed', String(value === mode));
      searchButton.setAttribute('aria-pressed', String(mode === 'search'));
      refreshButton.hidden = mode === 'list';
      panel.hidden = mode === 'list';
      calendar.hidden = mode === 'list' || mode === 'search';
      searchPanel.hidden = mode !== 'search';
      if (mode === 'search') renderSearch();
      else if (mode !== 'list') renderCalendar();
    }

    function renderLoadedRecords() {
      const focus = shadow.activeElement?.dataset.focus;
      if (mode === 'search') {
        renderSearch();
        if (focus) searchResults.querySelector(`[data-focus="${focus}"]`)?.focus({ preventScroll: true });
      } else if (mode !== 'list') {
        renderCalendar(focus);
      }
    }

    function stopLoading() {
      loading = false;
      refreshButton.disabled = false;
      if (progressFrame !== undefined) cancelAnimationFrame(progressFrame);
      progressFrame = undefined;
    }

    function renderStatus() {
      if (!statusMessage) return;
      const { key, count, sections, fromCache, error, code } = statusMessage;
      status.hidden = false;
      status.dataset.error = String(Boolean(error));
      status.textContent = t(key, {
        count: count == null ? undefined : countText(count),
        sections: sections?.map(section => t(legacySections[section] ?? section)).join(', '),
        status: code
      }) + (fromCache ? ` · ${t('cache')}` : '');
    }

    updateLabels();
    render();
    return {
      isOpen: () => mode !== 'list',
      resetAccount() {
        stopLoading();
        preferences = C.normalizeSettings();
        shownRecords = [];
        records = indexed(shownRecords);
        statusMessage = null;
        status.hidden = true;
        status.dataset.error = 'false';
        settingsStatus.hidden = true;
        search.value = '';
        searchLimit = pageSize;
        pivot = new Date();
        selected = C.dayKey(pivot);
        interactedWithDates = false;
        for (const { select } of fields) select.disabled = true;
        syncLanguage();
        render();
      },
      applyAccountSettings(settings, canSave) {
        preferences = C.normalizeSettings(settings);
        settingsStatus.hidden = true;
        for (const { select } of fields) select.disabled = !canSave;
        syncLanguage();
      },
      syncLanguage: () => {
        if (preferences.language === 'auto') syncLanguage();
      },
      setLoading() {
        loading = true;
        refreshButton.disabled = true;
        statusMessage = { key: 'loading' };
        renderStatus();
        if (!records.entries.length && mode === 'search') renderSearch();
        else if (!records.entries.length && mode !== 'list') renderCalendar();
      },
      setProgress(loaded) {
        if (progressFrame !== undefined) return;
        progressFrame = requestAnimationFrame(() => {
          progressFrame = undefined;
          shownRecords = [...loaded.values()];
          records = indexed(shownRecords);
          statusMessage = { key: 'loadingCount', count: loaded.size };
          renderStatus();
          renderLoadedRecords();
        });
      },
      setRecords(next, incomplete, fromCache = false) {
        stopLoading();
        shownRecords = next;
        records = indexed(shownRecords);
        statusMessage = incomplete.length
          ? { key: 'incomplete', count: next.length, sections: incomplete, error: true }
          : { key: 'chats', count: next.length, fromCache };
        renderStatus();
        if (!interactedWithDates && records.newest != null && !records.dated.has(selected)) {
          pivot = new Date(records.newest);
          selected = C.dayKey(pivot);
        }
        renderLoadedRecords();
      },
      setError(error, clear) {
        stopLoading();
        if (clear) {
          shownRecords = [];
          records = indexed(shownRecords);
        }
        statusMessage = { key: error?.uiKey ?? 'historyError', code: error?.status, error: true };
        renderStatus();
        renderLoadedRecords();
      }
    };
  };
})();
