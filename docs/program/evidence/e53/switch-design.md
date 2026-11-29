# E53: how the address switches (design, written before the renames)

## /shop.html after the switch

`site/shop.html` becomes a page of a few lines that sends the visitor to `/`, keeping what they had:

```html
<!doctype html>
<meta charset="utf-8">
<title>Open Subsurface Data</title>
<link rel="canonical" href="./">
<meta name="robots" content="noindex">
<script>location.replace('./' + location.search + location.hash)</script>
<noscript><meta http-equiv="refresh" content="0; url=./"></noscript>
<p><a href="./">Open Subsurface Data</a></p>
```

- `location.replace`: the old address does not stay in the history, so Back does not bounce.
- Search and hash both kept: `/shop.html#x` lands on `/#x`, `/shop.html?measure=1#x` on `/?measure=1#x`.
- Relative `./`: the same file works on the Pages project path and on opensubsurfacedata.org.
- Without JavaScript the hash cannot be read; the refresh still lands on the front page (the page
  itself needs JavaScript, so nothing is lost).
- GitHub Pages has no server redirects; a page is the only way, and it answers 200.

Test: open `/shop.html#q=volve&map=...` and `/shop.html?measure=1#...`, assert the address after
load is `/#…` / `/?measure=1#…` exactly, and the history length did not grow.

## A browser that saw the old front page

The old front page (index.html, app.js, style.css, MapLibre 4.7.1) registered no worker; the shop
registered `sw.js` with scope `/`, which caches only `data/*.json|txt|pmtiles` (never HTML, JS, CSS,
never `build.json` or `changes.json`). So what such a browser holds is:

| held | risk at the first visit after the switch | answer |
|---|---|---|
| `index.html` in the HTTP cache (Pages: `max-age=600`) | within ten minutes of the last visit the old page shows, whole | nothing a static host can do; it is whole and working, and the next load after ten minutes is the new page |
| `app.js`, `style.css` in the HTTP cache | the NEW index.html with the OLD app.js / style.css: a broken page | the new index.html asks for `app.js?v=e53` and `style.css?v=e53`: URLs no cache holds |
| the shop's worker and its data caches | none: it never answers HTML/JS/CSS; data files are checked per visit | unchanged; `sw.js` is registered from `/` as it was from `/shop.html` (same scope) |

A later change that must not meet a cached older app.js or style.css bumps the `?v=`; a comment
beside the two lines in index.html says so.

Test: one persistent Chromium profile visits the old page (main before the switch, served from a
copy) with the server sending `cache-control: max-age=600` and the validators Pages sends, and
the shop's worker installed; the server then serves the new tree; the next navigation to `/` after
the cache entry has aged (the test clock moves past `max-age`) shows the new page: `#count` holds
"in this view", no page error, `navigator.serviceWorker.controller` still answers data files.

## Kept working at `/`

- `?measure=1`: app.js loads `measure.js` from its first lines as shop.js does now; `measure.js`
  names the page `index.html` where it named `shop.html` for `/`.
- `data/build.json`, `data/changes.json`: the worker's `OURS` already excludes them; a test asks
  for each twice at `/` and finds neither in the worker's caches (E50's test, run at `/`).
- First load under 1 MB: E47's budget test, run at `/`.
