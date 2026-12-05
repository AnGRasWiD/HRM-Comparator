/*
 * HRM Comparator — training session file parsers (GPX / TCX / FIT).
 * Everything runs locally in the browser, with no external dependencies.
 */
(function () {
  'use strict';

  const NS = (window.HRMComparator = window.HRMComparator || {});

  /** Maximum points per session after downsampling (chart and map performance). */
  const MAX_POINTS = 2500;

  /** Distance in metres below which the track is treated as having no meaningful GPS trace. */
  const MIN_GPS_DISTANCE = 50;

  const EARTH_RADIUS_M = 6371000;

  function toNumber(value) {
    if (value === null || value === undefined || value === '') return null;
    const n = parseFloat(value);
    return Number.isFinite(n) ? n : null;
  }

  /** Pierwszy potomek (w dowolnej przestrzeni nazw) o podanej nazwie lokalnej, jako liczba/tekst. */
  function descendantText(el, localName) {
    if (!el) return null;
    const nodes = el.getElementsByTagNameNS('*', localName);
    return nodes.length ? nodes[0].textContent.trim() : null;
  }

  function descendantNumber(el, localName) {
    return toNumber(descendantText(el, localName));
  }

  function haversine(lat1, lon1, lat2, lon2) {
    const toRad = Math.PI / 180;
    const dLat = (lat2 - lat1) * toRad;
    const dLon = (lon2 - lon1) * toRad;
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) ** 2;
    return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(a)));
  }

  /** GPX: <trkpt lat lon><ele><time><extensions>...<hr> */
  function readGPX(doc) {
    const nodes = doc.getElementsByTagNameNS('*', 'trkpt');
    const points = [];
    for (let i = 0; i < nodes.length; i++) {
      const tp = nodes[i];
      const time = descendantText(tp, 'time');
      points.push({
        time: time ? Date.parse(time) : null,
        lat: toNumber(tp.getAttribute('lat')),
        lon: toNumber(tp.getAttribute('lon')),
        ele: descendantNumber(tp, 'ele'),
        hr: descendantNumber(tp, 'hr'),
        providedDistance: null,
      });
    }
    return points;
  }

  /** TCX: <Trackpoint><Time><Position><AltitudeMeters><DistanceMeters><HeartRateBpm><Value> */
  function readTCX(doc) {
    const nodes = doc.getElementsByTagNameNS('*', 'Trackpoint');
    const points = [];
    for (let i = 0; i < nodes.length; i++) {
      const tp = nodes[i];
      const time = descendantText(tp, 'Time');
      const hrBpm = tp.getElementsByTagNameNS('*', 'HeartRateBpm')[0];
      points.push({
        time: time ? Date.parse(time) : null,
        lat: descendantNumber(tp, 'LatitudeDegrees'),
        lon: descendantNumber(tp, 'LongitudeDegrees'),
        ele: descendantNumber(tp, 'AltitudeMeters'),
        hr: hrBpm ? descendantNumber(hrBpm, 'Value') : null,
        providedDistance: descendantNumber(tp, 'DistanceMeters'),
      });
    }
    return points;
  }

  /** FIT (binary): decoded by js/fit.js into the same raw point shape as GPX/TCX. */
  function readFIT(buffer) {
    if (!NS.fit || !NS.fit.isFit(buffer)) throw codeError('errUnsupportedFormat');
    let points;
    try {
      points = NS.fit.decode(buffer);
    } catch (err) {
      throw codeError('errBrokenFit');
    }
    return points;
  }

  function downsample(points, max) {
    if (points.length <= max) return points;
    const step = points.length / max;
    const out = [];
    for (let i = 0; i < max - 1; i++) out.push(points[Math.floor(i * step)]);
    out.push(points[points.length - 1]);
    return out;
  }

  /**
   * Builds a coherent session from raw points: time axis, distance and statistics.
   * @returns {{name:string, format:string, points:Array, stats:Object, hasGps:boolean, hasHr:boolean, warnings:string[]}}
   */
  function buildSession(fileName, format, rawPoints) {
    const warnings = [];

    // --- Time axis ---
    const timed = rawPoints.filter((p) => Number.isFinite(p.time));
    const hasTime = timed.length >= 2;
    let ordered;
    if (hasTime) {
      ordered = timed.slice().sort((a, b) => a.time - b.time);
    } else {
      ordered = rawPoints.slice();
      warnings.push('No timestamps — using the point index as the time axis.');
    }

    const t0 = hasTime ? ordered[0].time : 0;
    // Absolute wall-clock start (ms since epoch), used to align sessions on a shared time axis.
    const startTimeMs = hasTime ? t0 : null;

    // --- Distance and elevation ---
    let gpsDistance = 0;
    let providedDistance = 0;
    let prev = null;
    const enriched = [];

    for (let i = 0; i < ordered.length; i++) {
      const p = ordered[i];
      const t = hasTime ? (p.time - t0) / 1000 : i;

      if (p.providedDistance !== null) providedDistance = p.providedDistance;

      if (prev && prev.lat !== null && p.lat !== null) {
        gpsDistance += haversine(prev.lat, prev.lon, p.lat, p.lon);
      }

      enriched.push({
        t,
        lat: p.lat,
        lon: p.lon,
        ele: p.ele,
        hr: p.hr,
        gpsDistance,
        providedDistance,
      });
      prev = p;
    }

    const hasGps =
      enriched.filter((p) => p.lat !== null && p.lon !== null).length >= 2 &&
      gpsDistance > MIN_GPS_DISTANCE;
    const distanceSource = hasGps ? 'gps' : providedDistance > 0 ? 'provided' : 'none';
    if (!hasGps && distanceSource === 'none') {
      warnings.push('No GPS data — the route will not appear on the map.');
    }

    // --- Resulting points -------------------------------------------------
    const points = enriched.map((p) => {
      const distanceM =
        distanceSource === 'gps'
          ? p.gpsDistance
          : distanceSource === 'provided'
            ? p.providedDistance
            : 0;
      return {
        t: p.t,
        distM: distanceM,
        distKm: distanceM / 1000,
        hr: p.hr,
        lat: p.lat,
        lon: p.lon,
        ele: p.ele,
      };
    });

    // --- Statistics ------------------------------------------------------
    const hrs = points.map((p) => p.hr).filter((h) => Number.isFinite(h));
    const stats = {
      durationSec: points.length ? points[points.length - 1].t : 0,
      distanceM: points.length ? points[points.length - 1].distM : 0,
      avgHr: hrs.length ? Math.round(hrs.reduce((a, b) => a + b, 0) / hrs.length) : null,
      minHr: hrs.length ? Math.round(Math.min(...hrs)) : null,
      maxHr: hrs.length ? Math.round(Math.max(...hrs)) : null,
      elevGainM: elevationGain(points),
      pointCount: points.length,
    };

    if (!hrs.length) warnings.push('No heart-rate data — the session will only appear on the map.');

    return {
      name: fileName,
      format,
      points: downsample(points, MAX_POINTS),
      stats,
      hasGps,
      hasHr: hrs.length > 0,
      startTimeMs,
      warnings,
    };
  }

  function elevationGain(points) {
    let gain = 0;
    let prev = null;
    for (const p of points) {
      if (p.ele === null) continue;
      if (prev !== null && p.ele > prev) {
        const delta = p.ele - prev;
        if (delta < 30) gain += delta; // ignore single elevation spikes
      }
      prev = p.ele;
    }
    return Math.round(gain);
  }

  function codeError(code) {
    const err = new Error(code);
    err.code = code;
    return err;
  }

  /**
   * Parses the file contents and returns a finished session.
   * @throws {Error} with a `code` field (translation key) when the format is unsupported
   *                 or the file is empty/corrupt.
   */
  function parseFile(fileName, content) {
    // Binary input is a FIT file; GPX and TCX are text.
    if (typeof content !== 'string') {
      const rawPoints = readFIT(content);
      if (!rawPoints.length) throw codeError('errNoPoints');
      return buildSession(fileName, 'fit', rawPoints);
    }

    const text = content;
    const name = (fileName || '').toLowerCase();
    let format = null;
    if (name.endsWith('.gpx') || /<gpx[\s>]/i.test(text)) format = 'gpx';
    else if (name.endsWith('.tcx') || /TrainingCenterDatabase/i.test(text)) format = 'tcx';

    if (!format) {
      throw codeError('errUnsupportedFormat');
    }

    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) {
      throw codeError('errBrokenXml');
    }

    const rawPoints = format === 'gpx' ? readGPX(doc) : readTCX(doc);
    if (!rawPoints.length) {
      throw codeError('errNoPoints');
    }

    return buildSession(fileName, format, rawPoints);
  }

  NS.parsers = { parseFile };
})();
