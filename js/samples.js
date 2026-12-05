/*
 * HRM Comparator — built-in example sessions.
 * Generated locally in JS (no file downloads), so the "Load example" button
 * also works when the page is opened directly from disk (file://).
 */
(function () {
  'use strict';

  const NS = (window.HRMComparator = window.HRMComparator || {});

  const LAT0 = 30.2669;
  const LON0 = -97.7729; // near Zilker Park, Austin, Texas
  const DEG_LAT_M = 111320;
  const DEG_LON_M = 111320 * Math.cos((LAT0 * Math.PI) / 180);

  function mulberry32(seed) {
    return function () {
      seed |= 0;
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeLoop(n, scale, rotation, seed) {
    const rnd = mulberry32(seed);
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = (2 * Math.PI * i) / n + rotation;
      const rx = scale * (1 + 0.18 * Math.sin(3 * a));
      const ry = scale * 0.62 * (1 + 0.14 * Math.cos(2 * a));
      const x = rx * Math.cos(a) + (rnd() - 0.5) * 0.3;
      const y = ry * Math.sin(a) + (rnd() - 0.5) * 0.3;
      pts.push([LAT0 + y / DEG_LAT_M, LON0 + x / DEG_LON_M]);
    }
    return pts;
  }

  function hrAt(t, duration, kind) {
    const f = t / duration;
    if (kind === 'easy') {
      return 132 + 16 * Math.sin(2 * Math.PI * f - 1.2) + 3 * Math.sin(2 * Math.PI * 4 * f);
    }
    if (kind === 'intervals') {
      const warm = Math.min(1, t / 420);
      const base = 140 + 34 * (0.5 + 0.5 * Math.sin(2 * Math.PI * f * 6 - 1.5));
      return 120 * (1 - warm) + base * warm;
    }
    return 148 + 12 * Math.sin(2 * Math.PI * f * 1.5) + 4 * Math.sin(2 * Math.PI * 9 * f);
  }

  function gpx(name, duration, kind, scale, rotation, seed) {
    const step = 5; // seconds
    const n = Math.floor(duration / step);
    const coords = makeLoop(Math.max(n, 40), scale, rotation, seed);
    const rnd = mulberry32(seed + 7);
    const start = Date.UTC(2026, 0, 1, 12, 0, 0);

    const lines = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<gpx version="1.1" creator="HRM Comparator sample" ' +
        'xmlns="http://www.topografix.com/GPX/1/1" ' +
        'xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1">',
      `<metadata><name>${name}</name></metadata>`,
      `<trk><name>${name}</name><trkseg>`,
    ];

    for (let i = 0; i < n; i++) {
      const t = i * step;
      const [lat, lon] = coords[i % coords.length];
      const hr = Math.round(hrAt(t, duration, kind));
      const ele = (108 + 6 * Math.sin(2 * Math.PI * (i / 60)) + (rnd() - 0.5) * 1.6).toFixed(1);
      const ts = new Date(start + t * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z');
      lines.push(
        `<trkpt lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}"><ele>${ele}</ele>` +
          `<time>${ts}</time><extensions><gpxtpx:TrackPointExtension>` +
          `<gpxtpx:hr>${hr}</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions></trkpt>`
      );
    }

    lines.push('</trkseg></trk></gpx>');
    return lines.join('\n');
  }

  function build() {
    const t = NS.i18n.t;
    const easy = t('sampleEasy');
    const intervals = t('sampleIntervals');
    const long = t('sampleLong');
    return [
      { name: `${easy}.gpx`, text: gpx(easy, 32 * 60, 'easy', 1700, 0, 11) },
      { name: `${intervals}.gpx`, text: gpx(intervals, 40 * 60, 'intervals', 1850, 0.7, 22) },
      { name: `${long}.gpx`, text: gpx(long, 55 * 60, 'long', 2000, 1.4, 33) },
    ];
  }

  NS.samples = { build };
})();
