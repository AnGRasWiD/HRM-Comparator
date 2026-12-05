/*
 * HRM Comparator — translations and language selection (EN / PL).
 * Defaults to English; Polish is picked automatically when the browser language starts with "pl".
 */
(function () {
  'use strict';

  const NS = (window.HRMComparator = window.HRMComparator || {});

  const dict = {
    pl: {
      pageTitle: 'HRM Comparator — porównywarka sesji treningowych',
      tagline: 'Porównaj tętno i trasy GPS z wielu sesji treningowych.',
      loadSample: 'Wczytaj przykład',
      clearAll: 'Wyczyść wszystko',
      dropzoneAria: 'Dodaj pliki z danymi sesji',
      dropTitleHtml: 'Przeciągnij i upuść pliki <strong>.gpx</strong>, <strong>.tcx</strong> lub <strong>.fit</strong>',
      dropSub: 'albo kliknij, aby wybrać je z dysku',
      sessionsTitle: 'Sesje',
      noSessions: 'Nie dodano jeszcze żadnej sesji.',
      hrTitle: 'Porównanie tętna',
      hrSubtitle: 'Wspólny przebieg tętna w czasie lub w funkcji dystansu.',
      alignLabel: 'Wyrównanie',
      alignAuto: 'Auto',
      alignRelative: 'Od startu',
      alignMatch: 'Wg tętna',
      alignHint: 'Auto: wyrównuje sesje wg czasu rozpoczęcia, gdy mają znaczniki czasu; w przeciwnym razie każda startuje od zera. „Wg tętna” dopasowuje przebieg tętna metodą korelacji (działa też bez znaczników czasu).',
      modeTime: 'Czas',
      modeDistance: 'Dystans',
      chartByTime: 'Tętno w czasie',
      chartByDistance: 'Tętno wg dystansu',
      resetZoom: 'Reset zbliżenia',
      cancel: 'Anuluj',
      replace: 'Zastąp',
      confirmReplace: 'Masz wczytane własne sesje. Wczytanie przykładu zastąpi je. Kontynuować?',
      sampleEasy: 'spokojny-trucht',
      sampleIntervals: 'interwaly',
      sampleLong: 'dlugi-trening',
      gpsTitle: 'Porównanie tras GPS',
      chartEmpty: 'Dodaj sesje z danymi tętna, aby zobaczyć wykres.',
      chartEmptyNoData: 'Brak danych tętna (lub dystansu) w widocznych sesjach.',
      chartEmptyLib: 'Nie udało się wczytać biblioteki wykresów (brak połączenia z internetem?).',
      mapEmptyHidden: 'Wszystkie trasy są wyłączone — włącz „Trasa” przy sesji, aby je pokazać.',
      mapEmptyNoGps: 'Dodaj pliki z danymi GPS, aby zobaczyć trasy na mapie.',
      mapEmptyLib: 'Nie udało się wczytać biblioteki map (brak połączenia z internetem?).',
      footer: 'Dane są przetwarzane wyłącznie lokalnie w Twojej przeglądarce — nic nie jest wysyłane na żaden serwer.',
      sessionCount: (p) => `${p.n} · tętno: ${p.hr} · GPS: ${p.gps}`,
      avgHr: (p) => `śr. ${p.v} bpm`,
      dataHr: 'Tętno',
      dataGps: 'GPS',
      dataDistance: 'Dyst.',
      dataTime: 'Czas',
      dataElev: 'Wys.',
      dataOn: 'obecne',
      dataOff: 'brak',
      renameTitle: 'Zmień nazwę sesji',
      toggleHr: 'Tętno',
      toggleRoute: 'Trasa',
      removeTitle: 'Usuń sesję',
      noHrData: 'Brak danych tętna',
      noGpsData: 'Brak danych GPS',
      axisTime: 'Czas trwania',
      axisDistance: 'Dystans',
      axisHr: 'Tętno [bpm]',
      tooltipTime: 'Czas',
      tooltipDistance: 'Dystans',
      startLabel: 'start',
      endLabel: 'koniec',
      sampleError: (p) => `Nie udało się wczytać przykładów (${p.msg}).`,
      errUnsupportedFormat: 'Nieobsługiwany format pliku. Obsługiwane są pliki .gpx, .tcx i .fit.',
      errBrokenXml: 'Plik wygląda na uszkodzony (błąd składni XML).',
      errBrokenFit: 'Nie udało się odczytać pliku FIT (uszkodzone lub nieobsługiwane dane).',
      errNoPoints: 'W pliku nie znaleziono żadnych punktów trasy.',
    },
    en: {
      pageTitle: 'HRM Comparator — training session comparator',
      tagline: 'Compare heart rate and GPS routes across multiple training sessions.',
      loadSample: 'Load example',
      clearAll: 'Clear all',
      dropzoneAria: 'Add session data files',
      dropTitleHtml: 'Drag and drop <strong>.gpx</strong>, <strong>.tcx</strong> or <strong>.fit</strong> files',
      dropSub: 'or click to choose them from your disk',
      sessionsTitle: 'Sessions',
      noSessions: 'No sessions added yet.',
      hrTitle: 'Heart rate comparison',
      hrSubtitle: 'Heart rate over time or distance, overlaid.',
      alignLabel: 'Alignment',
      alignAuto: 'Auto',
      alignRelative: 'From start',
      alignMatch: 'By HR',
      alignHint: 'Auto: aligns sessions by their start time when they have timestamps; otherwise each starts at zero. “By HR” matches the heart-rate patterns by correlation (also works without timestamps).',
      modeTime: 'Time',
      modeDistance: 'Distance',
      chartByTime: 'Heart rate over time',
      chartByDistance: 'Heart rate over distance',
      resetZoom: 'Reset zoom',
      cancel: 'Cancel',
      replace: 'Replace',
      confirmReplace: 'You have your own sessions loaded. Loading the example will replace them. Continue?',
      sampleEasy: 'easy-jog',
      sampleIntervals: 'intervals',
      sampleLong: 'long-run',
      gpsTitle: 'GPS route comparison',
      chartEmpty: 'Add sessions with heart rate data to see the chart.',
      chartEmptyNoData: 'No heart rate (or distance) data in the visible sessions.',
      chartEmptyLib: 'Failed to load the chart library (no internet connection?).',
      mapEmptyHidden: 'All routes are hidden — turn on “Route” for a session to show them.',
      mapEmptyNoGps: 'Add files with GPS data to see the routes on the map.',
      mapEmptyLib: 'Failed to load the map library (no internet connection?).',
      footer: 'Data is processed entirely locally in your browser — nothing is sent to any server.',
      sessionCount: (p) => `${p.n} · HR: ${p.hr} · GPS: ${p.gps}`,
      avgHr: (p) => `avg ${p.v} bpm`,
      dataHr: 'HR',
      dataGps: 'GPS',
      dataDistance: 'Dist',
      dataTime: 'Time',
      dataElev: 'Elev',
      dataOn: 'present',
      dataOff: 'none',
      renameTitle: 'Rename session',
      toggleHr: 'Heart',
      toggleRoute: 'Route',
      removeTitle: 'Remove session',
      noHrData: 'No heart rate data',
      noGpsData: 'No GPS data',
      axisTime: 'Duration',
      axisDistance: 'Distance',
      axisHr: 'Heart rate [bpm]',
      tooltipTime: 'Time',
      tooltipDistance: 'Distance',
      startLabel: 'start',
      endLabel: 'end',
      sampleError: (p) => `Failed to load the examples (${p.msg}).`,
      errUnsupportedFormat: 'Unsupported file format. Only .gpx, .tcx and .fit files are supported.',
      errBrokenXml: 'The file looks corrupted (XML syntax error).',
      errBrokenFit: 'Could not read the FIT file (corrupted or unsupported data).',
      errNoPoints: 'No track points found in the file.',
    },
  };

  const STORAGE_KEY = 'hrmcomparator-lang';
  let current = 'en';

  function t(key, params) {
    const table = dict[current] || dict.en;
    let value = table[key];
    if (value === undefined) value = dict.en[key];
    if (value === undefined) return key;
    if (typeof value === 'function') return value(params || {});
    if (params) {
      for (const k of Object.keys(params)) {
        value = value.split(`{${k}}`).join(params[k]);
      }
    }
    return value;
  }

  function detect() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'pl' || saved === 'en') return saved;
    } catch (e) { /* brak dostępu do localStorage */ }

    const langs = navigator.languages && navigator.languages.length
      ? navigator.languages
      : [navigator.language || 'en'];
    return /^pl\b/i.test(langs[0]) ? 'pl' : 'en';
  }

  function set(lang) {
    current = lang === 'pl' ? 'pl' : 'en';
    try { localStorage.setItem(STORAGE_KEY, current); } catch (e) { /* ignoruj */ }
  }

  function get() { return current; }

  NS.i18n = { t, detect, set, get, dict };
})();
