# Google Search Console & SEO Monitoring Guide

Production property: `https://nightfall-chess-smoky.vercel.app/`
Google verification file: `google0170b12044168340.html`

## 1. Property Verification

1. Deploy the latest commit containing `google0170b12044168340.html` at the domain root so `https://nightfall-chess-smoky.vercel.app/google0170b12044168340.html` returns HTTP `200` with body `google-site-verification: google0170b12044168340.html`.
2. Open [Google Search Console](https://search.google.com/search-console) and add a **URL prefix** property for `https://nightfall-chess-smoky.vercel.app/`.
3. Select the **HTML file** verification method and click **Verify**.
4. Keep `google0170b12044168340.html` untouched in the repository root and avoid adding `noindex` rules to it.

## 2. Submitting `sitemap.xml`

1. Verify `https://nightfall-chess-smoky.vercel.app/sitemap.xml` returns HTTP `200` and `application/xml` or `text/xml`.
2. In Search Console, open **Indexing -> Sitemaps**.
3. Enter `sitemap.xml` in the **Add a new sitemap** field and click **Submit**.
4. Confirm status reads **Success** and matches the number of canonical indexable pages built by `tools/build.py`.

## 3. URL Inspection & Indexing Requests

1. Paste each priority URL into the top **Inspect any URL** bar:
   - `https://nightfall-chess-smoky.vercel.app/`
   - `https://nightfall-chess-smoky.vercel.app/pages/download.html`
   - `https://nightfall-chess-smoky.vercel.app/pages/features.html`
   - `https://nightfall-chess-smoky.vercel.app/pages/ai.html`
   - `https://nightfall-chess-smoky.vercel.app/pages/puzzles.html`
   - `https://nightfall-chess-smoky.vercel.app/pages/analysis.html`
   - `https://nightfall-chess-smoky.vercel.app/pages/docs.html`
2. Run **Test Live URL** to verify:
   - Page is available to Google (`200 OK`)
   - Google-selected canonical matches the declared `<link rel="canonical">`
   - Rendered screenshot and HTML show pre-rendered content and screenshots
   - Rich results parse cleanly (`SoftwareApplication`, `Organization`, `WebSite`, `BreadcrumbList`, `Article`)
3. Click **Request Indexing** after major releases or content updates.

## 4. Monitoring & Diagnosing Errors

Track only verified Search Console metrics from your authenticated account (do not estimate or fabricate figures):

| Metric | Where in Search Console | What to Check |
| :--- | :--- | :--- |
| Total Clicks | Performance -> Search results | Query & page growth around branded (`Nightfall Chess`) and offline chess queries |
| Total Impressions | Performance -> Search results | Discovery breadth across Android chess & Stockfish terms |
| Average CTR | Performance -> Search results | Title & meta description clarity for high-impression, low-CTR URLs |
| Average Position | Performance -> Search results | Ranking trend per target page and guide |
| Indexed Pages | Indexing -> Pages | Canonical pages in `sitemap.xml` marked **Indexed** |
| Excluded Pages | Indexing -> Pages -> Why pages aren't indexed | Check expected exclusions (`/404.html` via `noindex`) vs unintended duplicates or crawl anomalies |
| Sitemap Status | Indexing -> Sitemaps | Last read date and discovered URL count match `sitemap.xml` |
| Mobile Usability / Enhancements | Core Web Vitals & Breadcrumbs / Review checks | Tap target sizing, viewport width, zero horizontal scroll, valid structured data |
| Core Web Vitals | Experience -> Core Web Vitals | Target `LCP <= 2.5s`, `INP <= 200ms`, `CLS <= 0.1` |

## 5. Regenerating Sitemap & Pre-Rendered Pages After GitHub Updates

Run from the repository root before committing updates:

```bash
python3 tools/build.py --sync-github
```

This refreshes `assets/data/github-snapshot.json`, `assets/data/release.json`, all built HTML pages (including pre-rendered screenshots and GitHub `README.md` overview), `sitemap.xml`, and `robots.txt` for `https://nightfall-chess-smoky.vercel.app`.
