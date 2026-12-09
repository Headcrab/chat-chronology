'use strict';

(() => {
  const C = globalThis.ChatChronology;
  const languages = {
    en: ['en-US', 'English'],
    ru: ['ru-RU', 'Русский'],
    kk: ['kk-KZ', 'Қазақша'],
    de: ['de-DE', 'Deutsch'],
    fr: ['fr-FR', 'Français'],
    es: ['es-ES', 'Español']
  };

  const messages = {
    en: {
      region: 'ChatGPT chat history', modes: 'History view', list: 'List', week: 'Week', month: 'Month', year: 'Year',
      allChats: 'All chats', refresh: 'Refresh', settings: 'Settings', palette: 'Colors', appearance: 'Appearance',
      language: 'Language', auto: 'Match ChatGPT', light: 'Light', dark: 'Dark',
      forest: 'Forest', ocean: 'Ocean', plum: 'Plum', amber: 'Amber',
      searchLabel: 'Search chats', searchHint: 'Enter a chat title', previous: 'Previous period', next: 'Next period',
      today: 'Today', chats: 'Chats: {count}', dateCount: '{date}, chats: {count}',
      heatScale: 'Chats per day, from zero to {max}', created: 'Created', updated: 'Last updated',
      selectDay: 'Select a day.', noDay: 'No chats on this date.', noPeriod: 'No chats in this period.',
      noMatches: 'No chats match this search.', noHistory: 'No chats yet.', undated: 'Unknown date',
      untitled: 'Untitled chat', more: 'Show more ({count})', loading: 'Loading history…',
      loadingCount: 'Loading history… Chats: {count}', incomplete: 'Chats: {count}. Unavailable: {sections}.',
      cache: 'cache', regular: 'regular chats', pinned: 'pinned chats', archived: 'archived chats', projects: 'projects',
      signIn: 'Sign in to ChatGPT and refresh history.', forbidden: 'ChatGPT restricted access to the chat list.',
      connection: 'Could not connect to ChatGPT.', invalidData: 'ChatGPT returned an unexpected response.',
      http: 'ChatGPT returned HTTP {status}.', historyError: 'Could not load chat history.',
      settingsError: 'Could not save settings.'
    },
    ru: {
      region: 'Хронология чатов ChatGPT', modes: 'Режим истории', list: 'Список', week: 'Неделя', month: 'Месяц', year: 'Год',
      allChats: 'Все чаты', refresh: 'Обновить', settings: 'Настройки', palette: 'Цвета', appearance: 'Оформление',
      language: 'Язык', auto: 'Как в ChatGPT', light: 'Светлое', dark: 'Тёмное',
      forest: 'Лес', ocean: 'Океан', plum: 'Слива', amber: 'Янтарь',
      searchLabel: 'Поиск по названиям чатов', searchHint: 'Введите название чата', previous: 'Предыдущий период', next: 'Следующий период',
      today: 'Сегодня', chats: 'Чатов: {count}', dateCount: '{date}, чатов: {count}',
      heatScale: 'Чатов за день, от нуля до {max}', created: 'Время создания', updated: 'Последнее изменение',
      selectDay: 'Выберите день.', noDay: 'На эту дату чатов нет.', noPeriod: 'За этот период чатов нет.',
      noMatches: 'Чаты с таким названием не найдены.', noHistory: 'В истории пока нет чатов.', undated: 'Дата неизвестна',
      untitled: 'Чат без названия', more: 'Показать ещё ({count})', loading: 'Загружаю историю…',
      loadingCount: 'Загружаю историю… Чатов: {count}', incomplete: 'Чатов: {count}. Недоступные разделы: {sections}.',
      cache: 'кэш', regular: 'обычные', pinned: 'закреплённые', archived: 'архивные', projects: 'проекты',
      signIn: 'Войдите в ChatGPT и обновите историю.', forbidden: 'ChatGPT ограничил доступ к списку чатов.',
      connection: 'Не удалось подключиться к ChatGPT.', invalidData: 'ChatGPT вернул неожиданный ответ.',
      http: 'ChatGPT вернул ошибку HTTP {status}.', historyError: 'Не удалось загрузить историю.',
      settingsError: 'Не удалось сохранить настройки.'
    },
    kk: {
      region: 'ChatGPT чаттарының тарихы', modes: 'Тарих көрінісі', list: 'Тізім', week: 'Апта', month: 'Ай', year: 'Жыл',
      allChats: 'Барлық чат', refresh: 'Жаңарту', settings: 'Баптаулар', palette: 'Түстер', appearance: 'Көрініс',
      language: 'Тіл', auto: 'ChatGPT сияқты', light: 'Ашық', dark: 'Қараңғы',
      forest: 'Орман', ocean: 'Мұхит', plum: 'Алхоры', amber: 'Кәріптас',
      searchLabel: 'Чаттарды атауы бойынша іздеу', searchHint: 'Чат атауын енгізіңіз', previous: 'Алдыңғы кезең', next: 'Келесі кезең',
      today: 'Бүгін', chats: 'Чат саны: {count}', dateCount: '{date}, чат саны: {count}',
      heatScale: 'Күніне чат саны, нөлден {max} дейін', created: 'Жасалған уақыты', updated: 'Соңғы өзгеріс',
      selectDay: 'Күнді таңдаңыз.', noDay: 'Бұл күні чат жоқ.', noPeriod: 'Бұл кезеңде чат жоқ.',
      noMatches: 'Мұндай атауы бар чат табылмады.', noHistory: 'Тарихта әлі чат жоқ.', undated: 'Күні белгісіз',
      untitled: 'Атаусыз чат', more: 'Тағы көрсету ({count})', loading: 'Тарих жүктелуде…',
      loadingCount: 'Тарих жүктелуде… Чат саны: {count}', incomplete: 'Чат саны: {count}. Қолжетімсіз бөлімдер: {sections}.',
      cache: 'кэш', regular: 'әдеттегі', pinned: 'бекітілген', archived: 'мұрағаттағы', projects: 'жобалар',
      signIn: 'ChatGPT жүйесіне кіріп, тарихты жаңартыңыз.', forbidden: 'ChatGPT чаттар тізіміне кіруді шектеді.',
      connection: 'ChatGPT жүйесіне қосылу мүмкін болмады.', invalidData: 'ChatGPT күтпеген жауап қайтарды.',
      http: 'ChatGPT HTTP {status} қатесін қайтарды.', historyError: 'Тарихты жүктеу мүмкін болмады.',
      settingsError: 'Баптауларды сақтау мүмкін болмады.'
    },
    de: {
      region: 'Chatverlauf von ChatGPT', modes: 'Verlaufsansicht', list: 'Liste', week: 'Woche', month: 'Monat', year: 'Jahr',
      allChats: 'Alle Chats', refresh: 'Aktualisieren', settings: 'Einstellungen', palette: 'Farben', appearance: 'Darstellung',
      language: 'Sprache', auto: 'Wie in ChatGPT', light: 'Hell', dark: 'Dunkel',
      forest: 'Wald', ocean: 'Ozean', plum: 'Pflaume', amber: 'Bernstein',
      searchLabel: 'Chats nach Titel suchen', searchHint: 'Chattitel eingeben', previous: 'Vorheriger Zeitraum', next: 'Nächster Zeitraum',
      today: 'Heute', chats: 'Chats: {count}', dateCount: '{date}, Chats: {count}',
      heatScale: 'Chats pro Tag, von null bis {max}', created: 'Erstellt', updated: 'Zuletzt geändert',
      selectDay: 'Wähle einen Tag.', noDay: 'Keine Chats an diesem Tag.', noPeriod: 'Keine Chats in diesem Zeitraum.',
      noMatches: 'Keine passenden Chats gefunden.', noHistory: 'Noch keine Chats.', undated: 'Unbekanntes Datum',
      untitled: 'Chat ohne Titel', more: 'Mehr anzeigen ({count})', loading: 'Verlauf wird geladen…',
      loadingCount: 'Verlauf wird geladen… Chats: {count}', incomplete: 'Chats: {count}. Nicht verfügbar: {sections}.',
      cache: 'Cache', regular: 'normale Chats', pinned: 'angeheftete Chats', archived: 'archivierte Chats', projects: 'Projekte',
      signIn: 'Melde dich bei ChatGPT an und aktualisiere den Verlauf.', forbidden: 'ChatGPT hat den Zugriff auf die Chatliste eingeschränkt.',
      connection: 'Keine Verbindung zu ChatGPT.', invalidData: 'ChatGPT hat eine unerwartete Antwort geliefert.',
      http: 'ChatGPT meldet HTTP {status}.', historyError: 'Der Verlauf konnte nicht geladen werden.',
      settingsError: 'Die Einstellungen konnten nicht gespeichert werden.'
    },
    fr: {
      region: 'Historique des chats ChatGPT', modes: 'Vue de l’historique', list: 'Liste', week: 'Semaine', month: 'Mois', year: 'Année',
      allChats: 'Tous les chats', refresh: 'Actualiser', settings: 'Réglages', palette: 'Couleurs', appearance: 'Apparence',
      language: 'Langue', auto: 'Comme dans ChatGPT', light: 'Clair', dark: 'Sombre',
      forest: 'Forêt', ocean: 'Océan', plum: 'Prune', amber: 'Ambre',
      searchLabel: 'Rechercher par titre', searchHint: 'Saisir un titre', previous: 'Période précédente', next: 'Période suivante',
      today: 'Aujourd’hui', chats: 'Chats : {count}', dateCount: '{date}, chats : {count}',
      heatScale: 'Chats par jour, de zéro à {max}', created: 'Création', updated: 'Dernière modification',
      selectDay: 'Sélectionnez un jour.', noDay: 'Aucun chat à cette date.', noPeriod: 'Aucun chat sur cette période.',
      noMatches: 'Aucun chat ne correspond à la recherche.', noHistory: 'Aucun chat pour le moment.', undated: 'Date inconnue',
      untitled: 'Chat sans titre', more: 'Afficher plus ({count})', loading: 'Chargement de l’historique…',
      loadingCount: 'Chargement de l’historique… Chats : {count}', incomplete: 'Chats : {count}. Indisponibles : {sections}.',
      cache: 'cache', regular: 'chats ordinaires', pinned: 'chats épinglés', archived: 'chats archivés', projects: 'projets',
      signIn: 'Connectez-vous à ChatGPT et actualisez l’historique.', forbidden: 'ChatGPT a restreint l’accès à la liste des chats.',
      connection: 'Impossible de se connecter à ChatGPT.', invalidData: 'ChatGPT a renvoyé une réponse inattendue.',
      http: 'ChatGPT a renvoyé une erreur HTTP {status}.', historyError: 'Impossible de charger l’historique.',
      settingsError: 'Impossible d’enregistrer les réglages.'
    },
    es: {
      region: 'Historial de chats de ChatGPT', modes: 'Vista del historial', list: 'Lista', week: 'Semana', month: 'Mes', year: 'Año',
      allChats: 'Todos los chats', refresh: 'Actualizar', settings: 'Ajustes', palette: 'Colores', appearance: 'Apariencia',
      language: 'Idioma', auto: 'Como en ChatGPT', light: 'Claro', dark: 'Oscuro',
      forest: 'Bosque', ocean: 'Océano', plum: 'Ciruela', amber: 'Ámbar',
      searchLabel: 'Buscar chats por título', searchHint: 'Escribe un título', previous: 'Periodo anterior', next: 'Periodo siguiente',
      today: 'Hoy', chats: 'Chats: {count}', dateCount: '{date}, chats: {count}',
      heatScale: 'Chats por día, de cero a {max}', created: 'Fecha de creación', updated: 'Último cambio',
      selectDay: 'Selecciona un día.', noDay: 'No hay chats en esa fecha.', noPeriod: 'No hay chats en este periodo.',
      noMatches: 'No se encontraron chats con ese título.', noHistory: 'Aún no hay chats.', undated: 'Fecha desconocida',
      untitled: 'Chat sin título', more: 'Mostrar más ({count})', loading: 'Cargando el historial…',
      loadingCount: 'Cargando el historial… Chats: {count}', incomplete: 'Chats: {count}. No disponibles: {sections}.',
      cache: 'caché', regular: 'chats normales', pinned: 'chats fijados', archived: 'chats archivados', projects: 'proyectos',
      signIn: 'Inicia sesión en ChatGPT y actualiza el historial.', forbidden: 'ChatGPT restringió el acceso a la lista de chats.',
      connection: 'No se pudo conectar con ChatGPT.', invalidData: 'ChatGPT devolvió una respuesta inesperada.',
      http: 'ChatGPT devolvió un error HTTP {status}.', historyError: 'No se pudo cargar el historial.',
      settingsError: 'No se pudieron guardar los ajustes.'
    }
  };

  const palettes = ['forest', 'ocean', 'plum', 'amber'];
  const appearances = ['auto', 'light', 'dark'];

  function normalizeSettings(value) {
    return {
      palette: palettes.includes(value?.palette) ? value.palette : 'forest',
      appearance: appearances.includes(value?.appearance) ? value.appearance : 'auto',
      language: Object.hasOwn(languages, value?.language) ? value.language : 'auto'
    };
  }

  function localeFor(language, pageLanguage) {
    const preferred = languages[language]?.[0] ?? pageLanguage ?? 'en-US';
    let locale;
    try {
      locale = new Intl.Locale(preferred || 'en-US');
    } catch {
      locale = new Intl.Locale('en-US');
    }
    const dictionary = messages[locale.language] ?? messages.en;
    const format = options => new Intl.DateTimeFormat(locale, { calendar: 'gregory', ...options });
    const weekdayFormat = format({ weekday: 'short' });
    const numberFormat = new Intl.NumberFormat(locale);
    const firstDay = (locale.getWeekInfo?.()?.firstDay ?? locale.weekInfo?.firstDay ?? 1) % 7;
    return {
      id: locale.baseName,
      text: (key, values = {}) => (dictionary[key] ?? messages.en[key] ?? key)
        .replace(/\{(\w+)\}/g, (placeholder, name) => values[name] ?? placeholder),
      firstDay,
      weekdays: Array.from({ length: 7 }, (_, offset) => {
        const day = firstDay + offset;
        return weekdayFormat.format(new Date(2024, 0, 7 + day, 12));
      }),
      number: value => numberFormat.format(value),
      date: format({ day: 'numeric', month: 'long', weekday: 'long' }),
      month: format({ month: 'long', year: 'numeric' }),
      shortMonth: format({ month: 'short' }),
      week: format({ day: 'numeric', month: 'short' }),
      year: format({ year: 'numeric' }),
      time: format({ hour: '2-digit', minute: '2-digit' })
    };
  }

  function uiError(key, message, status) {
    return Object.assign(new Error(message), { uiKey: key, status });
  }

  Object.assign(C, { languages, palettes, appearances, normalizeSettings, localeFor, uiError });
})();
