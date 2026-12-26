# Deploying the Nightfall Chess website

The site is plain static HTML, CSS and JavaScript. There is no server runtime, database, build toolchain beyond Python's standard library, or third-party CDN. Everything it needs ships in this folder.

## 1. Preview locally

```bash
python3 -m http.server 8765
# open http://127.0.0.1:8765/
```

Use a local server rather than `file://` so that relative `fetch`/module rules and clipboard behaviour behave the way they will in production. Any static server works (`npx serve`, `caddy file-server`, nginx, GitHub Pages).

## 2. Set your real site URL before publishing

The built pages currently use the placeholder origin `https://nightfallchess.example` in:

- `<link rel="canonical">`, `og:url` and `twitter:image` on every page
- the Open Graph / Twitter image URLs (`/assets/images/og-cover.jpg`)
- the `SoftwareApplication` JSON-LD block on the home page
- `sitemap.xml` and `robots.txt`

Rebuild once with your real origin (no trailing slash needed):

```bash
python3 tools/build.py --site-url https://your-domain.example
```

Verify nothing placeholder-shaped is left:

```bash
grep -rn "nightfallchess.example" index.html 404.html pages sitemap.xml robots.txt
# expected: no output
```

> The only intentional exceptions are the example URL inside documentation files. `docs/` is part of the repository, not of the deployed site.

If you host the site under a sub-path (for example `https://user.github.io/nightfall-site/`), pass that full path as `--site-url`. All internal links are relative, so only canonical/OG/sitemap URLs are affected.

## 3. How the site is generated

```
src/layout/      base shell, header, icon sprite, mobile menu, footer, CTA band, lightbox
src/pages/       page bodies (index, features, ai, puzzles, analysis, download, updates, about, faq, 404)
tools/build.py   wraps src/pages/* with src/layout/* and writes the site root
tools/qa.py      Playwright browser QA (see docs/QA-REPORT.md)
css/             global.css, components.css, home.css, responsive.css
js/              navigation, main, animations, download, board, board-data, chart-data, charts
assets/          fonts (WOFF2), icons, images, data fixtures, piece WebPs
```

Rebuild after editing anything under `src/`:

```bash
python3 tools/build.py
```

`tools/build.py` fails loudly if any `{{token}}` survives, so an unresolved placeholder cannot reach production. It regenerates `index.html`, the nine pages in `pages/`, `404.html`, `sitemap.xml`, `robots.txt` and `site.webmanifest`.

The built HTML at the repository root and in `pages/` is the deployable output. You can commit it (simplest for GitHub Pages) or generate it in CI.

### If you edit built HTML directly

Don't. The next `tools/build.py` run overwrites it. Change `src/pages/*.html`, `src/layout/*.html`, `tools/build.py` or the CSS/JS, then rebuild.

## 4. What to upload

Upload everything except the development-only paths:

| Path | Deploy? | Why |
| --- | --- | --- |
| `index.html`, `404.html`, `favicon.ico`, `robots.txt`, `sitemap.xml`, `site.webmanifest` | Yes | Root files |
| `pages/` | Yes | The eight inner pages |
| `css/`, `js/`, `assets/` | Yes | Styles, scripts, fonts, icons, images, data fixtures, piece art |
| `src/`, `tools/`, `docs/` | No | Sources, QA tooling, documentation |

`assets/data/*.json` are intentionally public: the Opera Game replay, the Lichess puzzle and the evaluation trace are loaded by `board-data.js` and `chart-data.js`.

### Platform notes

- **GitHub Pages**: publish from the repository root (or point Pages at the folder containing `index.html`). `404.html` is picked up automatically. If you serve from a project sub-path, remember step 2.
- **Netlify / Cloudflare Pages / Vercel**: no build command is required; set the publish directory to this folder. They serve `404.html` for unknown paths automatically.
- **nginx**: `error_page 404 /404.html;` and make sure `.webp`, `.woff2` and `.json` have correct MIME types (defaults in current nginx are fine).
- **S3 + CloudFront**: set `index.html` as the default root object and map 404 responses to `/404.html` with response code 404.
- HTTPS is recommended; clipboard copy falls back to `execCommand` on plain HTTP, which still shows a toast.

## 5. Facts that must stay in sync

Some verified facts live in more than one place. When the upstream app cuts a new release, update all of them together, then rebuild.

| Fact | Where it lives |
| --- | --- |
| APK download URL, repo URL, release URL, checksum, page metadata, sitemap priority | `tools/build.py` (`APK_URL`, `REPO_URL`, `RELEASES_URL`, `APK_SHA256`, `PAGES`) |
| Release constants + platform hint copy | `js/download.js` (`RELEASE`) |
| Does-NOT-include / browser demo FAQ answers | `src/pages/faq.html` |
| Roadmap, limitations, upstream QA snapshot | `src/pages/updates.html` |
| Version labels (1.3.0 / 1.0.0 / 3.0.0) | `src/pages/download.html#versions`, `faq.html#versions`, `updates.html`, `about.html` |
| Checksum (appears multiple times) | `download.html`, `updates.html` — search for `d4b8a96b` before editing |
| AI roster count | `index.html`, `features.html`, `ai.html`, `faq.html`, `updates.html`, `header.html`, `tools/build.py` |
| Homepage structured data (`image`, `fileSize`, `softwareVersion`, `datePublished`) | `tools/build.py` → `jsonld_for()` |
| Screenshot fixtures | `index.html` gallery + lightbox attributes; `tools/qa.py` asserts 3 artwork + 7 pending tiles |

### Known upstream discrepancies (documented on the site, not bugs here)

- **Release tag `1.3.0` vs APK manifest `1.0.0` vs source tree `3.0.0`.** The GitHub release is tagged `1.3.0`; the published `nightfall-chess.apk` manifest declares `versionName 1.0.0`, `versionCode 1`; the Android source at the same commit declares `3.0.0` / `versionCode 3`. The site discloses all three and never uses the README's local-build SHA-256 (`394c4254…`).
- **AI count 113 vs README 109.** The tag `1.3.0` source enumerates 31 original bots (including Stockfish 17.1) + 10 Pro specialists + 72 anime-pack bots = **113**. The README's "109" (27 + 10 + 72) is stale. The site reports 113 and says so in the AI page, FAQ and `index.html`.
- **No runtime screenshots.** The repository ships three 512×512 WebP artworks and zero committed device screenshots. The site labels the three artworks as artwork and the seven remaining gallery cards as `Screenshot pending`. Do not replace them with mockups of app UI.

## 6. Replacing the pending screenshots later

Only do this when genuine, captured screenshots exist in the upstream repository.

1. Save images under `assets/images/screens/` as WebP (target ~1080 px on the long edge, under ~150 KB each).
2. In `src/pages/index.html`, for each `<button class="shot-card" ... data-lb-kind="pending">` you can replace:
   - set `data-lb-kind="image"`
   - add `data-lb-src="assets/images/screens/<file>.webp"` and `data-lb-alt="…"`
   - replace the inner `<span class="shot-card__visual">` placeholder with `<img src="…" alt="…" width="…" height="…" loading="lazy" decoding="async">`
   - update the copy that says "Screenshot pending" and adjust the block heading/aggregate counts ("7 pending captures", "Device screen placeholders").
3. Update the matching claim in `src/pages/faq.html`, `src/pages/about.html`, `src/pages/updates.html` and `tools/qa.py` (which asserts the 3 + 7 split).
4. Rebuild and rerun QA (`python3 tools/qa.py --shots`).

## 7. Optional smaller payload (`dist/`)

No `dist/` folder is shipped: the deployable files are the built HTML plus `css/`, `js/`, `assets/`. Total first-party CSS is ~105 KB and JS ~200 KB (of which `board-data.js` + `chart-data.js` are data, and only loaded on pages that use them). Fonts are already subset WOFF2.

If you want a minified bundle for a strict CDN budget:

```bash
# example with esbuild (JS) and lightningcss (CSS), or any minifier you trust
esbuild js/*.js --minify --outdir=dist/js --allow-overwrite
lightningcss --minify css/*.css --out-dir=dist/css
cp -r index.html 404.html favicon.ico robots.txt sitemap.xml site.webmanifest pages assets dist/
```

Then rerun the browser QA against `dist/` before deploying it. Don't commit a `dist/` you have not tested; the unminified root is the tested deliverable.

## 8. Post-deploy checklist

1. `python3 tools/build.py --site-url https://your-domain.example` (no leftover placeholder origin).
2. `python3 tools/qa.py` passes against the local server.
3. Visit `/` and each `/pages/*.html` once over HTTPS; check the mobile menu, gallery lightbox, Board Studio, puzzle demo, FAQ accordion and download toast.
4. Open `/this-page-does-not-exist` and confirm your host serves `404.html` with a 404 status.
5. Confirm the download button resolves to
   `https://github.com/lexxyxyforger/NIGHTFALL-CHESS/releases/download/1.3.0/nightfall-chess.apk`
   and, if you have network access at release time, that the file still hashes to the published SHA-256.
6. Submit `sitemap.xml` to search consoles once the real domain is live.
