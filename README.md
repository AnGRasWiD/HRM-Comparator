# HRM Comparator

Compare heart rate and GPS routes from several training sessions — in a single static web page.

Drop in a few `.gpx`, `.tcx` or `.fit` files and the page overlays:

- **heart rate over time** and **heart rate over distance** charts, and
- the **GPS routes** on one map, colour-matched to the charts.

Everything runs locally in your browser. No server, no build step, no uploads, no accounts.

**▶ Live demo:** <https://angraswid.github.io/HRM-Comparator/>

> [!IMPORTANT]
> **This project was generated entirely by AI** — the model **DeepSeek 4.1 Flash**.
> It is provided **"as is", without any warranty of any kind**, express or implied. It is **not
> actively developed**, and **contributions are not accepted** (issues and discussions are
> disabled; pull requests will be ignored).

![HRM Comparator](docs/screenshot.jpg)

## Features

- **Drag & drop** (or pick) many files at once — GPX, TCX and FIT.
- **Two stacked heart-rate charts**: over time (top) and over distance (bottom).
- **Session alignment** on the time chart — three modes, in order: *By time* (default;
  align by the recorded start time when available), *By HR* (line up the heart-rate shapes
  themselves; also works without timestamps) or *From start* (each session at 0:00). This
  fixes the common case where one device started recording earlier than the other, so one
  curve is longer than the rest.
- **Map** with all routes overlaid, start/finish markers, colours matched to the charts.
- **Hover** a chart to read every session's heart rate at that moment, plus each session's
  position on the map.
- **Select a fragment with the mouse** to zoom a chart into it; scroll to zoom, `Shift`+drag to
  pan, and **Reset zoom** to go back. Zooming is limited to the data range, and to a sensible
  minimum window (roughly five data points), so you can never zoom into empty space.
- **Per-session toggles**: *Heart* (charts) and *Route* (map), both on by default.
- **Data badges**: each session shows at a glance which data it contains — heart rate, GPS,
  distance, timestamps and elevation.
- **Rename a session** by clicking its name (or focusing it and pressing Enter); the charts and
  map update to the new name.
- **Session stats**: duration, distance, average heart rate, elevation gain.
- **Load example** generates sample sessions; it replaces the current ones and asks for
  confirmation first if you have loaded your own files.
- Warns before you leave or reload the page when your own files are loaded.

## Getting started

Just open `index.html` in a browser — double-click it. There is no build step and **no server
required**; the libraries are bundled locally in `vendor/` and the example data is generated in
the browser.

Internet is only needed for the **map background tiles** (Esri, data © OpenStreetMap). Without
it, the charts and the route lines still render — only the map backdrop is missing.

If you prefer to serve it over HTTP (e.g. to test from another device), any static server works:

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

## Supported formats

- **GPX** — heart rate is read from the Garmin `gpxtpx:hr` extension (any `hr` element works).
- **TCX** — read from `Trackpoint` entries: time, position, altitude, distance and
  `HeartRateBpm/Value`.
- **FIT** — the binary Garmin/ANT format, decoded locally by `js/fit.js`. Only the
  `record` messages are read (timestamp, position, altitude, distance, heart rate),
  including compressed-timestamp records; lap/session summaries are ignored.

A session without GPS shows only on the charts; one without heart rate shows only on the map.

## Project structure

```
index.html        # the single page
css/styles.css    # styling
js/samples.js     # built-in, generated example sessions
js/fit.js         # binary FIT decoder (record messages only)
js/parsers.js     # GPX / TCX / FIT parsing and statistics
js/app.js         # charts, map and interactions
vendor/           # Chart.js, Leaflet, chartjs-plugin-zoom, Hammer (bundled locally)
samples/          # ready-made GPX files for testing drag & drop (optional)
```

## How the charts are compared

There are two heart-rate charts: **over time** (top) and **over distance** (bottom).

- The **distance** chart always starts every session at 0 km — there is no alignment.
- The **time** chart has an **Alignment** selector with three options, in this order:
  - **By time** (default) — aligns sessions by the real start time recorded in the files
    (their timestamps). This is what you want when several devices recorded the same
    activity and one started a bit earlier. It requires every visible heart-rate session
    to have timestamps and all starts to be within 6 hours of each other; otherwise it
    falls back to *From start*.
  - **By HR** — ignores clock time and lines up the heart-rate curves by their shape. Think of
    laying one heart-rate graph on transparent paper over another and sliding it left or right
    until the peaks and dips overlap as well as possible:
    1. The session with the longest heart-rate trace is the reference.
    2. Every other session is slid left and right in 5-second steps, up to 30 minutes each way.
    3. At each position the overlapping pieces are compared with Pearson correlation (sampled
       every 5 seconds). Positions with too little overlap — less than 30 seconds or less than
       half of the shorter trace — are ignored.
    4. The shift with the highest correlation wins, the leftmost curve is moved to 0:00, and
       the applied shift is shown as `Δ` in the session list.

    It uses only the heart-rate shape, so timestamps are not needed. When a file has no
    timestamps, its time axis is the point number (0, 1, 2, …) and the same sliding and
    correlation works on those indices.
  - **From start** — every session simply starts at 0:00, so the charts show elapsed time
    from the moment each recording began.

## How it works

It is a plain, dependency-free page: no framework, no bundler, no tracking. Files are read with
the File API, parsed with `DOMParser` (GPX/TCX) or by the bundled binary FIT decoder, and the
result is downsampled for smooth rendering. Charts use [Chart.js](https://www.chartjs.org/) with
[chartjs-plugin-zoom](https://github.com/chartjs/chartjs-plugin-zoom); the map uses
[Leaflet](https://leafletjs.com/).

## Privacy

Your files are parsed entirely in the browser and are **never uploaded anywhere**. The only
network requests the page makes are for the map tiles, which are fetched from the tile server
and reveal the approximate area of the routes you display. If you would rather not send that,
open the page offline — the routes still draw, just without a map backdrop.

## Status

This project was generated by the AI model **DeepSeek 4.1 Flash** and is provided **"as is"**,
without warranty. It is **finished and unmaintained**: there is no roadmap, no support and no
maintenance. **Contributions are not accepted** — issues and discussions are disabled and pull
requests will be ignored. If you want to build on it, **fork it** (the MIT license allows
that).

## License

[MIT](LICENSE).
