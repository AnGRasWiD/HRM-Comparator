/*
 * HRM Comparator — page logic: file loading, heart-rate chart and route map.
 */
(function () {
  'use strict';

  const parseFile = window.HRMComparator.parsers.parseFile;
  const i18n = window.HRMComparator.i18n;
  const t = i18n.t;

  const PALETTE = [
    '#ff5d5d', '#4ea1ff', '#37d39f', '#ffb020', '#b06bff',
    '#ff7ac6', '#57d3ff', '#a3e635', '#fb923c', '#22d3ee',
    '#f472b6', '#84cc16',
  ];

  const state = {
    sessions: [],
    nextId: 1,
    colorIndex: 0,
    alignMode: 'auto',        // 'auto' | 'relative' | 'match'
    timeOffsets: new Map(),   // session id -> seconds added to the time axis
  };

  const $ = (sel, root = document) => root.querySelector(sel);

  const el = {
    dropzone: $('#dropzone'),
    fileInput: $('#fileInput'),
    errorBox: $('#errorBox'),
    sampleBtn: $('#sampleBtn'),
    clearBtn: $('#clearBtn'),
    sessionList: $('#sessionList'),
    sessionCount: $('#sessionCount'),
    sessionEmpty: $('#sessionEmpty'),
    chartCanvasTime: $('#hrChartTime'),
    chartCanvasDistance: $('#hrChartDistance'),
    chartEmpty: $('#chartEmpty'),
    alignMode: $('#alignMode'),
    resetZoomBtn: $('#resetZoomBtn'),
    readout: $('#readout'),
    mapEl: $('#map'),
    mapEmpty: $('#mapEmpty'),
    confirmDialog: $('#confirmDialog'),
    confirmText: $('#confirmText'),
    confirmOk: $('#confirmOk'),
    confirmCancel: $('#confirmCancel'),
  };

  const charts = { time: null, distance: null };
  let map = null;
  let routeLayer = null;
  let hoverLayer = null;
  let lastRouteSignature = '';

  /* ------------------------------------------------------------------ */
  /* Formatowanie                                                        */
  /* ------------------------------------------------------------------ */

  function pad(n) { return String(n).padStart(2, '0'); }

  function fmtDuration(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '—';
    sec = Math.round(sec);
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
  }

  function fmtDurationShort(sec) {
    if (!Number.isFinite(sec)) return '';
    if (sec >= 3600) return `${Math.floor(sec / 3600)}:${pad(Math.round((sec % 3600) / 60))}:00`;
    return `${Math.floor(sec / 60)}:${pad(Math.round(sec % 60))}`;
  }

  function fmtDistance(km) {
    return `${km.toFixed(2)} km`;
  }

  /** Local wall-clock time (HH:MM:SS) for an absolute timestamp in ms. */
  function fmtClock(ms) {
    if (!Number.isFinite(ms)) return '—';
    const d = new Date(ms);
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  /** Signed time shift, e.g. "+5:00" / "−0:06". */
  function fmtSignedOffset(sec) {
    const sign = sec < 0 ? '−' : '+';
    return sign + fmtDuration(Math.abs(sec));
  }

  function hexToRgba(hex, alpha) {
    const h = hex.replace('#', '');
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function baseName(fileName) {
    return (fileName || 'sesja').replace(/\.[^.]+$/, '');
  }

  /* ------------------------------------------------------------------ */
  /* File loading */
  /* ------------------------------------------------------------------ */

  function uniqueName(name, excludeId) {
    let candidate = name;
    let i = 2;
    const taken = new Set(
      state.sessions.filter((s) => s.id !== excludeId).map((s) => s.name)
    );
    while (taken.has(candidate)) candidate = `${name} (${i++})`;
    return candidate;
  }

  /** Reads a file as text, or as a raw buffer when it carries the FIT signature. */
  async function readFileContent(file) {
    const buffer = await file.arrayBuffer();
    const fit = window.HRMComparator.fit;
    if (fit && fit.isFit(buffer)) return buffer;
    return new TextDecoder('utf-8').decode(buffer);
  }

  async function addFiles(files, source = 'user') {
    const list = Array.from(files || []);
    if (!list.length) return;
    hideError();

    for (const file of list) {
      try {
        const content = await readFileContent(file);
        const session = parseFile(file.name, content);
        session.id = state.nextId++;
        session.color = PALETTE[state.colorIndex++ % PALETTE.length];
        session.showHr = true;      // heart rate visible by default
        session.showRoute = true;   // routes visible by default
        session.source = source;    // 'user' or 'sample'
        session.name = uniqueName(baseName(file.name));
        session.routeLatLngs = session.points
          .filter((p) => p.lat !== null && p.lon !== null)
          .map((p) => [p.lat, p.lon]);
        state.sessions.push(session);
      } catch (err) {
        showError(`${file.name}: ${errorMessage(err)}`);
      }
    }

    render();
  }

  function removeSession(id) {
    state.sessions = state.sessions.filter((s) => s.id !== id);
    render();
  }

  function clearAll() {
    state.sessions = [];
    state.colorIndex = 0;
    render();
  }

  function showError(message) {
    el.errorBox.textContent = message;
    el.errorBox.hidden = false;
  }

  function errorMessage(err) {
    if (err && err.code) return t(err.code);
    return err && err.message ? err.message : String(err);
  }

  function hideError() {
    el.errorBox.hidden = true;
    el.errorBox.textContent = '';
  }

  /* ------------------------------------------------------------------ */
  /* Heart-rate chart */
  /* ------------------------------------------------------------------ */

  const crosshairPlugin = {
    id: 'hrmcomparatorCrosshair',
    afterDatasetsDraw(c) {
      const active = c.tooltip && c.tooltip.getActiveElements ? c.tooltip.getActiveElements() : [];
      if (!active.length) return;
      const x = active[0].element.x;
      const { ctx, chartArea } = c;
      ctx.save();
      ctx.beginPath();
      ctx.setLineDash([4, 4]);
      ctx.moveTo(x, chartArea.top);
      ctx.lineTo(x, chartArea.bottom);
      ctx.strokeStyle = 'rgba(232, 238, 251, 0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    },
  };

  // Full-height highlight of the selected X-axis fragment while dragging.
  const selectionPlugin = {
    id: 'hrmcomparatorSelection',
    afterDatasetsDraw(c) {
      const sel = c.$selection;
      if (!sel) return;
      const { ctx, chartArea } = c;
      const x1 = Math.max(chartArea.left, Math.min(sel.startX, sel.endX));
      const x2 = Math.min(chartArea.right, Math.max(sel.startX, sel.endX));
      if (x2 - x1 < 2) return;

      ctx.save();
      ctx.fillStyle = 'rgba(78, 161, 255, 0.20)';
      ctx.fillRect(x1, chartArea.top, x2 - x1, chartArea.bottom - chartArea.top);
      ctx.strokeStyle = 'rgba(120, 180, 255, 0.95)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x1, chartArea.top);
      ctx.lineTo(x1, chartArea.bottom);
      ctx.moveTo(x2, chartArea.top);
      ctx.lineTo(x2, chartArea.bottom);
      ctx.stroke();
      ctx.restore();
    },
  };

  // Select an X-axis fragment with the mouse (the zoom plugin performs the zoom).
  function attachSelection(chart) {
    const canvas = chart.canvas;
    let dragging = false;

    canvas.addEventListener('mousedown', (e) => {
      const area = chart.chartArea;
      if (!area || e.offsetX < area.left || e.offsetX > area.right) return;
      dragging = true;
      chart.$selection = { startX: e.offsetX, endX: e.offsetX };
    });

    window.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      const rect = canvas.getBoundingClientRect();
      chart.$selection.endX = e.clientX - rect.left;
      chart.render();
    });

    window.addEventListener('mouseup', () => {
      if (!dragging) return;
      dragging = false;
      chart.$selection = null;
      chart.render();
    });
  }

  function sessionsForMetric(metric) {
    return state.sessions.filter((s) => {
      if (!s.showHr || !s.hasHr) return false;
      if (metric === 'distance' && s.stats.distanceM < 10) return false;
      return true;
    });
  }

  /* ------------------------------------------------------------------ */
  /* Zoom limit                                                          */
  /* ------------------------------------------------------------------ */

  // Smallest visible X range that still makes sense. Below this the curve
  // either disappears (no points in view) or is a meaningless straight line.
  const MIN_ZOOM_TIME_SEC = 30;    // time axis, seconds
  const MIN_ZOOM_DIST_KM = 0.05;   // distance axis, kilometres (50 m)

  /**
   * Smallest allowed zoom window for a set of datasets: keeps roughly five data
   * points on screen, never less than `floor`, and always leaves at least 2× of
   * zoom headroom relative to the full data range.
   */
  function minVisibleRange(sets, floor) {
    let min = Infinity;
    let max = -Infinity;
    let spacing = 0;
    for (const ds of sets) {
      const pts = ds.data;
      for (const p of pts) {
        if (p.x < min) min = p.x;
        if (p.x > max) max = p.x;
      }
      if (pts.length > 1) {
        const step = (pts[pts.length - 1].x - pts[0].x) / (pts.length - 1);
        if (step > spacing) spacing = step;
      }
    }
    const span = max - min;
    if (!(span > 0)) return floor;
    return Math.min(Math.max(floor, spacing * 5), span / 2);
  }

  /* ------------------------------------------------------------------ */
  /* Time-axis alignment                                                 */
  /* ------------------------------------------------------------------ */

  // Wall-clock window within which sessions are treated as one shared recording.
  const CLOCK_WINDOW_MS = 6 * 3600 * 1000;
  const MATCH_GRID_SEC = 5;      // correlation sampling step
  const MATCH_MAX_LAG_SEC = 1800; // largest shift searched (±30 min)

  function timeSessions() {
    return sessionsForMetric('time');
  }

  /** True when every session has a timestamp and they all start close together. */
  function canAlignByClock(sessions) {
    if (sessions.length < 2) return false;
    if (sessions.some((s) => !Number.isFinite(s.startTimeMs))) return false;
    const starts = sessions.map((s) => s.startTimeMs);
    return Math.max(...starts) - Math.min(...starts) <= CLOCK_WINDOW_MS;
  }

  function hrSeries(session) {
    const t = [];
    const v = [];
    for (const p of session.points) {
      if (Number.isFinite(p.hr)) { t.push(p.t); v.push(p.hr); }
    }
    return { t, v };
  }

  function sampleSeries(series, x) {
    const { t, v } = series;
    if (!t.length || x < t[0] || x > t[t.length - 1]) return NaN;
    let lo = 0;
    let hi = t.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (t[mid] <= x) lo = mid; else hi = mid;
    }
    if (t[hi] === t[lo]) return v[lo];
    const f = (x - t[lo]) / (t[hi] - t[lo]);
    return v[lo] + f * (v[hi] - v[lo]);
  }

  /** Pearson correlation of two HR traces over a candidate shift. */
  function correlationAt(ref, series, shift) {
    let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
    const t0 = ref.t[0];
    const t1 = ref.t[ref.t.length - 1];
    for (let x = t0; x <= t1; x += MATCH_GRID_SEC) {
      const a = sampleSeries(ref, x);
      const b = sampleSeries(series, x - shift);
      if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
      n++; sx += a; sy += b; sxx += a * a; syy += b * b; sxy += a * b;
    }
    // Reject shifts whose overlap is too small: a tiny common fragment often
    // correlates by chance and would win over the true, larger-overlap shift.
    const overlap = n * MATCH_GRID_SEC;
    const minSpan = Math.min(t1 - t0, series.t[series.t.length - 1] - series.t[0]);
    if (!(overlap >= Math.max(30, 0.5 * minSpan))) return -Infinity;
    const cov = sxy - (sx * sy) / n;
    const vx = sxx - (sx * sx) / n;
    const vy = syy - (sy * sy) / n;
    if (vx <= 1e-9 || vy <= 1e-9) return -Infinity;
    return cov / Math.sqrt(vx * vy);
  }

  /** Finds the shift (seconds) that best matches `series` to `ref` by HR pattern. */
  function bestShift(ref, series) {
    let best = 0;
    let bestScore = -Infinity;
    for (let s = -MATCH_MAX_LAG_SEC; s <= MATCH_MAX_LAG_SEC; s += MATCH_GRID_SEC) {
      const score = correlationAt(ref, series, s);
      // Prefer the smallest shift when scores are close (near-ties).
      const adjusted = score - Math.abs(s) * 1e-6;
      if (adjusted > bestScore) { bestScore = adjusted; best = s; }
    }
    return best;
  }

  /**
   * Per-session time shift (seconds) for the current alignment mode.
   * - auto:     align by wall clock when possible, else by start (relative)
   * - relative: every session starts at 0
   * - match:    align HR patterns by cross-correlation (works without timestamps)
   * Offsets are normalised so the earliest visible session sits at 0.
   */
  function computeTimeOffsets() {
    const offsets = new Map();
    const sessions = timeSessions();
    if (!sessions.length) return offsets;

    let mode = state.alignMode;
    if (mode === 'auto') mode = canAlignByClock(sessions) ? 'clock' : 'relative';

    if (mode === 'clock') {
      const starts = sessions.map((s) => s.startTimeMs).filter(Number.isFinite);
      const min = starts.length ? Math.min(...starts) : 0;
      for (const s of sessions) {
        offsets.set(s.id, Number.isFinite(s.startTimeMs) ? (s.startTimeMs - min) / 1000 : 0);
      }
    } else if (mode === 'match') {
      const series = sessions.map((s) => ({ id: s.id, data: hrSeries(s) }));
      // Reference = the session with the longest HR trace.
      let ref = series[0];
      for (const item of series) {
        const len = item.data.t.length;
        const refLen = ref.data.t.length;
        if (len && (!refLen || item.data.t[len - 1] > ref.data.t[refLen - 1])) ref = item;
      }
      for (const item of series) {
        offsets.set(item.id, item === ref ? 0 : bestShift(ref.data, item.data));
      }
    } else {
      for (const s of sessions) offsets.set(s.id, 0);
    }

    // Normalise so the leftmost session starts at 0.
    const values = [...offsets.values()];
    if (values.length) {
      const min = Math.min(...values);
      if (min !== 0) for (const [id, v] of offsets) offsets.set(id, v - min);
    }
    return offsets;
  }

  function buildDatasets(metric, offsets) {
    const xKey = metric === 'time' ? 't' : 'distKm';
    return sessionsForMetric(metric).map((session) => {
      const shift = metric === 'time' && offsets ? offsets.get(session.id) || 0 : 0;
      return {
        label: session.name,
        data: session.points
          .filter((p) => Number.isFinite(p.hr))
          .map((p) => ({ x: p[xKey] + shift, y: p.hr })),
        borderColor: session.color,
        backgroundColor: hexToRgba(session.color, 0.12),
        borderWidth: 2,
        pointRadius: 0,
        pointHitRadius: 8,
        tension: 0.25,
        spanGaps: true,
        fill: false,
      };
    });
  }

  function chartOptions(metric) {
    const isTime = metric === 'time';
    return {
      responsive: true,
      maintainAspectRatio: false,
      parsing: false,
      normalized: true,
      animation: { duration: 250 },
      interaction: { mode: 'nearest', axis: 'x', intersect: false },
      plugins: {
        legend: { display: false },
        zoom: {
          limits: {
            x: { min: 'original', max: 'original', minRange: 1 },
            y: { min: 'original', max: 'original' },
          },
          zoom: {
            mode: 'x',
            wheel: { enabled: true },
            pinch: { enabled: true },
            drag: {
              enabled: true,
              backgroundColor: 'transparent',
              borderColor: 'transparent',
            },
          },
          pan: { enabled: true, mode: 'x', modifierKey: 'shift' },
        },
        tooltip: {
          backgroundColor: 'rgba(11, 18, 32, 0.94)',
          borderColor: '#253352',
          borderWidth: 1,
          padding: 10,
          titleColor: '#e8eefb',
          bodyColor: '#c7d3ea',
          displayColors: true,
          callbacks: {
            title: (items) => {
              if (!items.length) return '';
              const x = items[0].parsed.x;
              return isTime
                ? `${t('tooltipTime')}: ${fmtDuration(x)}`
                : `${t('tooltipDistance')}: ${x.toFixed(2)} km`;
            },
            label: (ctx) => `${ctx.dataset.label}: ${Math.round(ctx.parsed.y)} bpm`,
          },
        },
      },
      scales: {
        x: {
          type: 'linear',
          grid: { color: 'rgba(147, 163, 196, 0.12)' },
          ticks: {
            color: '#93a3c4',
            maxTicksLimit: 9,
            callback: isTime ? (v) => fmtDurationShort(v) : (v) => `${Number(v).toFixed(1)} km`,
          },
          title: {
            display: true,
            color: '#93a3c4',
            text: isTime ? t('axisTime') : t('axisDistance'),
          },
        },
        y: {
          grid: { color: 'rgba(147, 163, 196, 0.12)' },
          ticks: { color: '#93a3c4' },
          title: { display: true, color: '#93a3c4', text: t('axisHr') },
          grace: '8%',
        },
      },
      onHover: (event) => updateHover(event, metric),
      onLeave: () => clearHover(),
    };
  }

  function initCharts() {
    if (typeof Chart === 'undefined') {
      el.chartEmpty.textContent = t('chartEmptyLib');
      return;
    }

    if (window.ChartZoom) Chart.register(window.ChartZoom);

    charts.time = new Chart(el.chartCanvasTime, {
      type: 'line',
      data: { datasets: [] },
      plugins: [crosshairPlugin, selectionPlugin],
      options: chartOptions('time'),
    });
    charts.distance = new Chart(el.chartCanvasDistance, {
      type: 'line',
      data: { datasets: [] },
      plugins: [crosshairPlugin, selectionPlugin],
      options: chartOptions('distance'),
    });

    attachSelection(charts.time);
    attachSelection(charts.distance);
  }

  function updateCharts() {
    if (!charts.time || !charts.distance) return;

    const timeSets = buildDatasets('time', state.timeOffsets);
    const distanceSets = buildDatasets('distance');

    charts.time.data.datasets = timeSets;
    charts.distance.data.datasets = distanceSets;

    // Block zooming so far in that the curve would vanish from view.
    charts.time.options.plugins.zoom.limits.x.minRange =
      minVisibleRange(timeSets, MIN_ZOOM_TIME_SEC);
    charts.distance.options.plugins.zoom.limits.x.minRange =
      minVisibleRange(distanceSets, MIN_ZOOM_DIST_KM);

    // Axis titles depend on the language, so they are set on every refresh.
    charts.time.options.scales.x.title.text = t('axisTime');
    charts.time.options.scales.y.title.text = t('axisHr');
    charts.distance.options.scales.x.title.text = t('axisDistance');
    charts.distance.options.scales.y.title.text = t('axisHr');

    charts.time.update();
    charts.distance.update();

    const any = timeSets.length > 0 || distanceSets.length > 0;
    el.chartEmpty.hidden = any;
    if (!any) {
      el.chartEmpty.textContent = state.sessions.length ? t('chartEmptyNoData') : t('chartEmpty');
    }
    clearHover();
  }

  /* ------------------------------------------------------------------ */
  /* Hover highlight — readout and markers on the map */
  /* ------------------------------------------------------------------ */

  function nearestIndex(points, metric, value) {
    let lo = 0;
    let hi = points.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (points[mid][metric] < value) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0 && Math.abs(points[lo - 1][metric] - value) < Math.abs(points[lo][metric] - value)) {
      return lo - 1;
    }
    return lo;
  }

  function updateHover(event, metric) {
    const chart = charts[metric];
    if (!chart) return;
    const area = chart.chartArea;
    if (!area || event.x < area.left || event.x > area.right) return clearHover();

    const xKey = metric === 'time' ? 't' : 'distKm';
    const xValue = chart.scales.x.getValueForPixel(event.x);
    const sessions = sessionsForMetric(metric);

    if (hoverLayer) hoverLayer.clearLayers();

    const parts = [
      `<span class="ro-time">${metric === 'time' ? fmtDuration(xValue) : xValue.toFixed(2) + ' km'}</span>`,
    ];

    for (const session of sessions) {
      const pts = session.points;
      if (!pts.length) continue;
      const shift = metric === 'time' ? state.timeOffsets.get(session.id) || 0 : 0;
      const idx = nearestIndex(pts, xKey, xValue - shift);
      const point = pts[idx];
      if (!Number.isFinite(point.hr)) continue;

      parts.push(
        `<span class="ro-item"><span class="dot" style="--c:${session.color}"></span>` +
          `${escapeHtml(session.name)} <b>${Math.round(point.hr)} bpm</b></span>`
      );

      if (map && hoverLayer && point.lat !== null && point.lon !== null) {
        L.circleMarker([point.lat, point.lon], {
          radius: 6,
          color: '#0b1220',
          weight: 2,
          fillColor: session.color,
          fillOpacity: 1,
        })
          .bindTooltip(`${escapeHtml(session.name)} · ${Math.round(point.hr)} bpm`, { direction: 'top' })
          .addTo(hoverLayer);
      }
    }

    el.readout.innerHTML = parts.join('');
    el.readout.hidden = parts.length <= 1;
  }

  function clearHover() {
    if (hoverLayer) hoverLayer.clearLayers();
    el.readout.hidden = true;
    el.readout.innerHTML = '';
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (c) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }

  /* ------------------------------------------------------------------ */
  /* GPS route map                                                       */
  /* ------------------------------------------------------------------ */

  function initMap() {
    if (typeof L === 'undefined') {
      return;
    }

    map = L.map(el.mapEl, { zoomControl: true, attributionControl: true }).setView([30.2669, -97.7729], 11);
    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 19,
        attribution:
          'Kafelki &copy; <a href="https://www.esri.com/">Esri</a> — dane &copy; ' +
          '<a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, Esri, Maxar, Earthstar Geographics',
      }
    ).addTo(map);
    routeLayer = L.layerGroup().addTo(map);
    hoverLayer = L.layerGroup().addTo(map);
  }

  function routeSignature() {
    return state.sessions
      .filter((s) => s.showRoute && s.hasGps)
      .map((s) => s.id)
      .join(',');
  }

  function updateMap() {
    const routes = state.sessions.filter(
      (s) => s.showRoute && s.hasGps && s.routeLatLngs.length >= 2
    );

    if (!routes.length) {
      if (routeLayer) routeLayer.clearLayers();
      if (hoverLayer) hoverLayer.clearLayers();
      lastRouteSignature = '';
      el.mapEl.style.visibility = 'hidden';
      el.mapEmpty.hidden = false;
      el.mapEmpty.textContent = state.sessions.some((s) => s.hasGps)
        ? t('mapEmptyHidden')
        : t('mapEmptyNoGps');
      return;
    }

    // The Leaflet map is created lazily — only once there is something to show.
    if (!map) initMap();
    if (!map) {
      el.mapEmpty.hidden = false;
      el.mapEmpty.textContent = t('mapEmptyLib');
      return;
    }

    el.mapEl.style.visibility = '';

    routeLayer.clearLayers();
    hoverLayer.clearLayers();

    const bounds = [];
    for (const session of routes) {
      const latlngs = session.routeLatLngs;

      L.polyline(latlngs, { color: session.color, weight: 4, opacity: 0.85 }).addTo(routeLayer);
      L.circleMarker(latlngs[0], {
        radius: 6, color: '#0b1220', weight: 2, fillColor: session.color, fillOpacity: 1,
      }).bindTooltip(`${escapeHtml(session.name)} · ${t('startLabel')}`, { direction: 'top' }).addTo(routeLayer);
      L.circleMarker(latlngs[latlngs.length - 1], {
        radius: 6, color: '#0b1220', weight: 2, fillColor: '#ffffff', fillOpacity: 1,
      }).bindTooltip(`${escapeHtml(session.name)} · ${t('endLabel')}`, { direction: 'top' }).addTo(routeLayer);

      bounds.push(...latlngs);
    }

    el.mapEmpty.hidden = true;

    const signature = routeSignature();
    if (bounds.length && signature !== lastRouteSignature) {
      map.fitBounds(bounds, { padding: [26, 26] });
    }
    lastRouteSignature = signature;
  }

  /* ------------------------------------------------------------------ */
  /* Session list rendering                                              */
  /* ------------------------------------------------------------------ */

  /** Which kinds of data a session carries, for the badges under its name. */
  function sessionDataTags(session) {
    return [
      { key: 'dataHr', on: session.hasHr },
      { key: 'dataGps', on: session.hasGps },
      { key: 'dataDistance', on: session.stats.distanceM > 0 },
      { key: 'dataTime', on: Number.isFinite(session.startTimeMs) },
      { key: 'dataElev', on: session.points.some((p) => p.ele !== null) },
    ];
  }

  function renderSessions() {
    el.sessionList.innerHTML = '';
    el.sessionEmpty.hidden = state.sessions.length > 0;
    el.clearBtn.disabled = state.sessions.length === 0;

    const hrCount = state.sessions.filter((s) => s.hasHr).length;
    const gpsCount = state.sessions.filter((s) => s.hasGps).length;
    el.sessionCount.textContent = state.sessions.length
      ? t('sessionCount', { n: state.sessions.length, hr: hrCount, gps: gpsCount })
      : '';

    for (const session of state.sessions) {
      const node = document.createElement('div');
      node.className = 'session';
      node.style.setProperty('--c', session.color);
      node.dataset.id = session.id;

      const offset = state.timeOffsets.get(session.id) || 0;
      const bits = [
        fmtDuration(session.stats.durationSec),
        session.stats.distanceM > 0 ? fmtDistance(session.stats.distanceM / 1000) : null,
        session.stats.avgHr ? t('avgHr', { v: session.stats.avgHr }) : null,
        Number.isFinite(session.startTimeMs) ? fmtClock(session.startTimeMs) : null,
        Math.abs(offset) >= 1 ? `Δ ${fmtSignedOffset(offset)}` : null,
      ].filter(Boolean);

      const tags = sessionDataTags(session)
        .map((d) => {
          const label = t(d.key);
          const presence = d.on ? t('dataOn') : t('dataOff');
          return `<span class="tag${d.on ? ' on' : ''}" title="${escapeHtml(`${label}: ${presence}`)}">` +
            `${escapeHtml(label)}</span>`;
        })
        .join('');

      node.innerHTML =
        `<span class="dot"></span>` +
        `<div class="meta">` +
        `<span class="name" role="button" tabindex="0" title="${t('renameTitle')}">` +
        `${escapeHtml(session.name)}</span>` +
        `<span class="stats">${bits.join(' · ')}</span>` +
        `<div class="data-tags">${tags}</div>` +
        `<div class="toggles">` +
        `<button class="toggle toggle-hr${session.showHr ? ' on' : ''}" type="button"` +
        ` aria-pressed="${session.showHr}"` +
        (session.hasHr ? '' : ` disabled title="${t('noHrData')}"`) +
        `>${t('toggleHr')}</button>` +
        `<button class="toggle toggle-route${session.showRoute ? ' on' : ''}" type="button"` +
        ` aria-pressed="${session.showRoute}"` +
        (session.hasGps ? '' : ` disabled title="${t('noGpsData')}"`) +
        `>${t('toggleRoute')}</button>` +
        `</div>` +
        `</div>` +
        `<button class="remove" type="button" title="${t('removeTitle')}" aria-label="${t('removeTitle')}">×</button>`;

      el.sessionList.appendChild(node);
    }
  }

  function render() {
    state.timeOffsets = computeTimeOffsets();
    renderSessions();
    updateCharts();
    updateMap();
  }

  /** Turns a session's name label into an inline text input for renaming. */
  function startRename(session, nameEl) {
    if (!nameEl) return;
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'name-input';
    input.value = session.name;
    input.setAttribute('aria-label', t('renameTitle'));
    nameEl.replaceWith(input);
    input.focus();
    input.select();

    let done = false;
    const finish = (save) => {
      if (done) return;
      done = true;
      if (save) {
        const value = input.value.trim();
        if (value && value !== session.name) {
          session.name = uniqueName(value, session.id);
        }
      }
      render();
    };

    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') { ev.preventDefault(); finish(true); }
      else if (ev.key === 'Escape') { ev.preventDefault(); finish(false); }
    });
    input.addEventListener('blur', () => finish(true));
  }

  /* ------------------------------------------------------------------ */
  /* Language */
  /* ------------------------------------------------------------------ */

  function applyStaticTranslations() {
    document.title = t('pageTitle');
    document.querySelectorAll('[data-i18n]').forEach((node) => {
      node.textContent = t(node.dataset.i18n);
    });
    document.querySelectorAll('[data-i18n-html]').forEach((node) => {
      node.innerHTML = t(node.dataset.i18nHtml);
    });
    document.querySelectorAll('[data-i18n-aria]').forEach((node) => {
      node.setAttribute('aria-label', t(node.dataset.i18nAria));
    });
    document.querySelectorAll('[data-i18n-title]').forEach((node) => {
      node.setAttribute('title', t(node.dataset.i18nTitle));
    });
  }

  function updateLangButtons() {
    document.querySelectorAll('.lang-switch button').forEach((b) => {
      b.classList.toggle('active', b.dataset.lang === i18n.get());
    });
  }

  function applyLanguage(lang) {
    i18n.set(lang);
    document.documentElement.lang = lang;
    applyStaticTranslations();
    updateLangButtons();
    render();
  }

  /* ------------------------------------------------------------------ */
  /* Zdarzenia                                                           */
  /* ------------------------------------------------------------------ */

  function bindEvents() {
    el.dropzone.addEventListener('click', () => el.fileInput.click());
    el.dropzone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        el.fileInput.click();
      }
    });

    el.fileInput.addEventListener('change', (e) => {
      addFiles(e.target.files);
      e.target.value = '';
    });

    ['dragenter', 'dragover'].forEach((type) =>
      el.dropzone.addEventListener(type, (e) => {
        e.preventDefault();
        el.dropzone.classList.add('dragover');
      })
    );
    ['dragleave', 'dragend'].forEach((type) =>
      el.dropzone.addEventListener(type, () => el.dropzone.classList.remove('dragover'))
    );
    el.dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      el.dropzone.classList.remove('dragover');
      addFiles(e.dataTransfer.files);
    });

    // Prevents the browser from opening a dropped file outside the drop zone.
    window.addEventListener('dragover', (e) => e.preventDefault());
    window.addEventListener('drop', (e) => e.preventDefault());

    el.sessionList.addEventListener('click', (e) => {
      const item = e.target.closest('.session');
      if (!item) return;
      const id = Number(item.dataset.id);
      const session = state.sessions.find((s) => s.id === id);
      if (!session) return;

      if (e.target.closest('.remove')) {
        removeSession(id);
      } else if (e.target.closest('.toggle-hr')) {
        session.showHr = !session.showHr;
        render();
      } else if (e.target.closest('.toggle-route')) {
        session.showRoute = !session.showRoute;
        render();
      } else if (e.target.closest('.name')) {
        startRename(session, e.target.closest('.name'));
      }
    });

    // Keyboard access to the rename action.
    el.sessionList.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const nameEl = e.target.closest('.name');
      if (!nameEl) return;
      e.preventDefault();
      const item = nameEl.closest('.session');
      const session = state.sessions.find((s) => s.id === Number(item.dataset.id));
      if (session) startRename(session, nameEl);
    });

    el.clearBtn.addEventListener('click', clearAll);

    el.sampleBtn.addEventListener('click', loadSamples);

    if (el.alignMode) {
      el.alignMode.value = state.alignMode;
      el.alignMode.addEventListener('change', () => {
        state.alignMode = el.alignMode.value;
        render();
      });
    }

    el.resetZoomBtn.addEventListener('click', () => {
      if (charts.time) charts.time.resetZoom();
      if (charts.distance) charts.distance.resetZoom();
      clearHover();
    });

    document.querySelectorAll('.lang-switch button').forEach((btn) => {
      btn.addEventListener('click', () => applyLanguage(btn.dataset.lang));
    });

    // Warn on reload / close when the user's own files are loaded.
    window.addEventListener('beforeunload', (e) => {
      if (state.sessions.some((s) => s.source === 'user')) {
        e.preventDefault();
        e.returnValue = '';
      }
    });
  }

  async function loadSamples() {
    hideError();

    // The example replaces the current sessions. If the user has their own files, ask first.
    if (state.sessions.some((s) => s.source === 'user')) {
      const confirmed = await confirmDialog(t('confirmReplace'));
      if (!confirmed) return;
    }

    state.sessions = [];
    state.colorIndex = 0;

    try {
      const files = window.HRMComparator.samples.build().map(
        (s) => new File([s.text], s.name, { type: 'application/gpx+xml' })
      );
      await addFiles(files, 'sample');
    } catch (err) {
      showError(t('sampleError', { msg: err.message }));
    }
  }

  function confirmDialog(message) {
    return new Promise((resolve) => {
      el.confirmText.textContent = message;
      el.confirmDialog.hidden = false;

      const finish = (result) => {
        el.confirmDialog.hidden = true;
        el.confirmOk.removeEventListener('click', onOk);
        el.confirmCancel.removeEventListener('click', onCancel);
        el.confirmDialog.removeEventListener('click', onBackdrop);
        document.removeEventListener('keydown', onKey);
        resolve(result);
      };
      const onOk = () => finish(true);
      const onCancel = () => finish(false);
      const onBackdrop = (e) => { if (e.target === el.confirmDialog) finish(false); };
      const onKey = (e) => { if (e.key === 'Escape') finish(false); };

      el.confirmOk.addEventListener('click', onOk);
      el.confirmCancel.addEventListener('click', onCancel);
      el.confirmDialog.addEventListener('click', onBackdrop);
      document.addEventListener('keydown', onKey);
      el.confirmOk.focus();
    });
  }

  /* ------------------------------------------------------------------ */
  /* Start                                                               */
  /* ------------------------------------------------------------------ */

  initCharts();
  bindEvents();
  applyLanguage(i18n.detect());
})();
