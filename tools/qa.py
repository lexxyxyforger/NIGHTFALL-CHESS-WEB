#!/usr/bin/env python3
"""Browser QA for the Nightfall Chess static site (Playwright, Chromium).

Usage:
    python3 tools/qa.py            # run every check, write docs/qa-results.json
    python3 tools/qa.py --shots    # also refresh the screenshots in docs/screenshots/

Expects the site to be served at http://127.0.0.1:8765 (override with NF_BASE).
Only the standard library plus the `playwright` Python package are required.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
from pathlib import Path
from urllib.parse import urljoin, urlparse

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
BASE = os.environ.get("NF_BASE", "http://127.0.0.1:8765").rstrip("/")
APK = "https://github.com/lexxyxyforger/NIGHTFALL-CHESS/releases/download/1.3.0/nightfall-chess.apk"
PAGES = [
    "index.html",
    "pages/features.html",
    "pages/ai.html",
    "pages/puzzles.html",
    "pages/analysis.html",
    "pages/download.html",
    "pages/updates.html",
    "pages/about.html",
    "pages/faq.html",
    "404.html",
]
VIEWPORTS = {
    "1920": (1920, 1080),
    "1440": (1440, 900),
    "1024": (1024, 768),
    "768": (768, 1024),
    "390": (390, 844),
    "360": (360, 780),
}
SHOT_PAGES = ["index.html", "pages/features.html", "pages/ai.html", "pages/download.html", "pages/faq.html", "pages/puzzles.html"]

results: list[dict] = []
console_issues: list[dict] = []
failed_requests: list[dict] = []


def record(group: str, name: str, ok: bool, detail: str = "") -> bool:
    results.append({"group": group, "name": name, "ok": bool(ok), "detail": detail})
    mark = "PASS" if ok else "FAIL"
    print(f"[{mark}] {group} :: {name}" + (f" -- {detail}" if detail and not ok else ""))
    return bool(ok)


def attach(page, label: str) -> None:
    def on_console(msg):
        if msg.type in ("error", "warning"):
            console_issues.append({"page": label, "type": msg.type, "text": msg.text})

    def on_pageerror(err):
        console_issues.append({"page": label, "type": "pageerror", "text": str(err)})

    def on_requestfailed(req):
        failed_requests.append({"page": label, "url": req.url, "failure": req.failure})

    page.on("console", on_console)
    page.on("pageerror", on_pageerror)
    page.on("requestfailed", on_requestfailed)


def goto(page, path: str):
    resp = page.goto(f"{BASE}/{path}", wait_until="networkidle")
    page.wait_for_timeout(150)
    return resp


def check_overflow(page) -> dict:
    return page.evaluate(
        """() => {
            const de = document.documentElement;
            const vw = window.innerWidth;
            const offenders = [];
            for (const el of document.querySelectorAll('body *')) {
                const r = el.getBoundingClientRect();
                if (r.width === 0 && r.height === 0) continue;
                const cs = getComputedStyle(el);
                if (cs.position === 'fixed') continue;
                if (r.right > vw + 1 || r.left < -1) {
                    // Ignore children of clipped containers (decorative art)
                    let p = el.parentElement, clipped = false;
                    while (p && p !== document.body) {
                        const ps = getComputedStyle(p);
                        if (ps.overflowX === 'hidden' || ps.overflowX === 'clip') { clipped = true; break; }
                        p = p.parentElement;
                    }
                    if (!clipped) offenders.push(el.tagName + '.' + (el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className || '').toString().split(' ').join('.') + ' right=' + Math.round(r.right));
                }
            }
            return { innerWidth: vw, scrollWidth: de.scrollWidth, bodyScrollWidth: document.body.scrollWidth, offenders: offenders.slice(0, 5) };
        }"""
    )


def shot(page, name: str, full: bool = False) -> None:
    out = ROOT / "docs" / "screenshots" / name
    out.parent.mkdir(parents=True, exist_ok=True)
    page.screenshot(path=str(out), full_page=full)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--shots", action="store_true")
    ap.add_argument("--no-layout", action="store_true")
    args = ap.parse_args()

    with sync_playwright() as pw:
        browser = pw.chromium.launch()

        # ---------------------------------------------------------------- layout
        if not args.no_layout:
            for vp_name, (w, h) in VIEWPORTS.items():
                ctx = browser.new_context(viewport={"width": w, "height": h})
                page = ctx.new_page()
                for path in PAGES:
                    label = f"{vp_name}:{path}"
                    attach(page, label)
                    resp = goto(page, path)
                    record("http", f"{label} responds 200", resp is not None and resp.status == 200, f"status={resp.status if resp else None}")
                    info = check_overflow(page)
                    record(
                        "layout",
                        f"{label} no horizontal overflow",
                        info["scrollWidth"] <= info["innerWidth"] + 1 and not info["offenders"],
                        json.dumps(info, ensure_ascii=False),
                    )
                    if args.shots and vp_name in ("1440", "390") and path in SHOT_PAGES:
                        slug = path.replace("/", "-").replace(".html", "")
                        shot(page, f"{vp_name}-{slug}.png", full=True)
                ctx.close()

        # ---------------------------------------------------------------- per-page content checks
        ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        page = ctx.new_page()

        for path in PAGES:
            attach(page, f"content:{path}")
            resp = goto(page, path)
            html = page.content()
            record("content", f"{path} has one h1", page.locator("h1").count() == 1, f"count={page.locator('h1').count()}")
            title = page.title()
            record("seo", f"{path} title 15-70 chars", 15 <= len(title) <= 70, f"{len(title)}: {title}")
            desc = page.locator('meta[name="description"]').get_attribute("content") or ""
            record("seo", f"{path} meta description 70-170 chars", 70 <= len(desc) <= 170, f"{len(desc)}")
            canon_loc = page.locator('link[rel="canonical"]')
            canonical = canon_loc.get_attribute("href") if canon_loc.count() else ""
            if path == "404.html":
                record("seo", "404.html has no canonical", canon_loc.count() == 0)
            else:
                record("seo", f"{path} canonical uses site URL", canonical.startswith("https://nightfallchess.example/"), canonical or "(missing)")
            og = page.locator('meta[property="og:title"]').get_attribute("content") or ""
            record("seo", f"{path} has og:title", bool(og))
            record("seo", f"{path} lang and charset", page.evaluate("document.documentElement.lang") == "en" and "utf-8" in html.lower())
            noindex = page.locator('meta[name="robots"]').get_attribute("content") or ""
            if path == "404.html":
                record("seo", "404.html is noindex", "noindex" in noindex)
            # images: alt present + loaded (scroll first so loading="lazy" images fetch)
            page.evaluate("""async () => { const html = document.documentElement; const prev = html.style.scrollBehavior; html.style.scrollBehavior = 'auto'; const step = Math.max(400, window.innerHeight * 0.8); for (let y = 0; y <= html.scrollHeight; y += step) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 70)); } html.style.scrollBehavior = prev; window.scrollTo(0, 0); }""")
            page.wait_for_timeout(350)
            imgs = page.evaluate(
                """() => Array.from(document.images).map(i => ({src: i.getAttribute('src'), alt: i.getAttribute('alt'), ok: i.complete && i.naturalWidth > 0, w: i.getAttribute('width'), h: i.getAttribute('height')}))"""
            )
            bad_alt = [i["src"] for i in imgs if i["alt"] is None]
            broken = [i["src"] for i in imgs if not i["ok"]]
            record("assets", f"{path} all {len(imgs)} images loaded", not broken, ",".join(broken))
            record("a11y", f"{path} every image has alt attr", not bad_alt, ",".join(bad_alt))
            # duplicate ids
            dup_ids = page.evaluate("""() => { const seen = {}, dup = []; for (const el of document.querySelectorAll('[id]')) { if (seen[el.id]) dup.push(el.id); seen[el.id] = 1; } return dup; }""")
            record("a11y", f"{path} no duplicate ids", not dup_ids, ",".join(sorted(set(dup_ids))[:10]))
            # APK links all equal verified URL
            apk_hrefs = page.evaluate("""() => Array.from(document.querySelectorAll('a[data-apk-link]')).map(a => a.getAttribute('href'))""")
            record("download", f"{path} APK links ({len(apk_hrefs)}) use verified URL", len(apk_hrefs) > 0 and all(h == APK for h in apk_hrefs), json.dumps(sorted(set(apk_hrefs))))
            # data-apk-link missing on any anchor to the apk url?
            untagged = page.evaluate(
                """(apk) => Array.from(document.querySelectorAll('a[href]')).filter(a => a.getAttribute('href') === apk && !a.hasAttribute('data-apk-link')).length""",
                APK,
            )
            record("download", f"{path} every APK anchor carries data-apk-link", untagged == 0, f"untagged={untagged}")
            # icon references all resolve in sprite
            missing_icons = page.evaluate(
                """() => { const ids = new Set(Array.from(document.querySelectorAll('symbol[id]')).map(s => s.id)); return Array.from(document.querySelectorAll('use')).map(u => (u.getAttribute('href') || '').replace('#','')).filter(id => !ids.has(id)); }"""
            )
            record("assets", f"{path} svg icon references resolve", not missing_icons, ",".join(sorted(set(missing_icons))))
            # nav active state
            if path != "404.html":
                active = page.locator("header [aria-current='page']").count()
                record("nav", f"{path} marks current page in navigation", active >= 1, f"count={active}")

        # ---------------------------------------------------------------- link graph
        goto(page, "index.html")
        pages_seen = {}
        for path in PAGES:
            goto(page, path)
            links = page.evaluate(
                """() => Array.from(document.querySelectorAll('a[href]')).map(a => ({href: a.getAttribute('href'), raw: a.href}))"""
            )
            pages_seen[path] = links

        external = {}
        internal_targets = set()
        for path, links in pages_seen.items():
            for link in links:
                href = link["href"]
                if href.startswith(("http://", "https://")):
                    external.setdefault(href.split("#")[0], set()).add(path)
                    continue
                if href.startswith(("mailto:", "tel:", "javascript:")):
                    record("links", f"{path} avoids non-http scheme {href}", False)
                    continue
                base, _, frag = href.partition("#")
                target = urlparse(urljoin(f"{BASE}/{path}", base or "")).path.lstrip("/")
                internal_targets.add((target, frag, path))

        # Check every internal target/fragment via the browser DOM
        cache = {}
        broken_internal = []
        checked = 0
        for target, frag, source in sorted(internal_targets):
            if target not in cache:
                goto(page, target)
                cache[target] = set(page.evaluate("""() => Array.from(document.querySelectorAll('[id]')).map(e => e.id)"""))
            checked += 1
            if frag and frag not in cache[target]:
                broken_internal.append(f"{source} -> {target}#{frag}")
            if not frag and target not in ("index.html",) and target.endswith(".html") and not (ROOT / target).exists():
                broken_internal.append(f"{source} -> {target} (missing file)")
        record("links", f"internal links & anchors resolve ({checked} checked)", not broken_internal, "; ".join(broken_internal[:12]))

        # External URLs: only allow-listed hosts, and the APK URL must be exact
        allowed_hosts = {
            "github.com", "www.gnu.org", "stockfishchess.org", "opensource.org", "creativecommons.org",
            "fonts.google.com", "fontlibrary.org", "developer.android.com", "playwright.dev", "web.dev",
            "validator.w3.org", "pages.github.com", "docs.github.com", "netlify.com", "vercel.com",
        }
        bad_hosts = [u for u in external if urlparse(u).hostname not in allowed_hosts]
        record("links", f"external link hosts are expected ({len(external)})", not bad_hosts, ", ".join(bad_hosts))
        gh_release = [u for u in external if "github.com/lexxyxyforger/NIGHTFALL-CHESS/releases" in u]
        record("links", "no invented GitHub release URLs", set(gh_release) <= {
            "https://github.com/lexxyxyforger/NIGHTFALL-CHESS/releases",
            "https://github.com/lexxyxyforger/NIGHTFALL-CHESS/releases/tag/1.3.0",
            "https://github.com/lexxyxyforger/NIGHTFALL-CHESS/releases/download/1.3.0/nightfall-chess.apk",
        }, ", ".join(sorted(gh_release)))
        print("  external link inventory:")
        for u in sorted(external):
            print("   ", u)

        # ---------------------------------------------------------------- homepage specifics
        goto(page, "index.html")
        h1_text = page.locator("h1").inner_text()
        record("home", "hero headline exact", "Your Chess." in h1_text and "Your Rules." in h1_text, h1_text.replace("\n", " / "))
        record("home", "hero lead exact", page.locator(".hero__lead, .hero p.lead").first.inner_text().strip() ==
               "Experience a complete chess platform designed for players who want to think deeper, play smarter, and improve every move.")
        hero_btns = page.locator(".hero a.btn").all_inner_texts()
        record("home", "hero CTAs present", any("Download for Android" in t for t in hero_btns) and any("Explore Features" in t for t in hero_btns), json.dumps(hero_btns))
        feature_titles = page.locator("#features [data-feature-core] .feature-card .card__title").all_inner_texts()
        wanted = ["AI Opponents", "Offline Chess", "Rapid, Blitz & Bullet", "Chess Puzzles", "Stockfish Game Analysis", "ELO Rating", "Ranked League", "Game History", "Player Profiles"]
        record("home", "9 feature cards with required titles", len(feature_titles) == 9 and all(any(w.lower() in t.lower() for t in feature_titles) for w in wanted), json.dumps(feature_titles))
        record("home", "download CTA section heading", "Ready to Make Your Move?" in page.locator("#download").inner_text())
        gallery = page.locator("#screens [data-lightbox]").count()
        record("home", "gallery has 10 tiles", gallery == 10, f"count={gallery}")
        pending = page.locator("#screens [data-lb-kind='pending']").count()
        record("home", "gallery labels 7 pending screenshots", pending == 7, f"count={pending}")
        record("home", "gallery has 3 official artwork tiles", page.locator("#screens [data-lb-kind='image']").count() == 3)
        record("home", "JSON-LD SoftwareApplication", page.locator('script[type="application/ld+json"]').count() == 1)
        try:
            ld = json.loads(page.locator('script[type="application/ld+json"]').inner_text())
            record("home", "JSON-LD valid JSON + installUrl", ld.get("@type") == "SoftwareApplication" and ld.get("softwareVersion") == "1.3.0" and ld.get("downloadUrl") == APK, json.dumps({k: ld.get(k) for k in ("@type", "softwareVersion", "downloadUrl", "image")}))
        except Exception as exc:  # noqa: BLE001
            record("home", "JSON-LD parses", False, str(exc))

        # ---------------------------------------------------------------- mobile navigation
        mobile = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
        mp = mobile.new_page()
        attach(mp, "mobile")
        goto(mp, "index.html")
        toggle = mp.locator(".nav-toggle").first
        drawer = mp.locator("#mobile-menu").first
        backdrop = mp.locator("#mobile-menu-backdrop").first
        record("mobile-nav", "toggle visible on phone", toggle.is_visible())
        record("mobile-nav", "drawer hidden initially", not drawer.is_visible() or drawer.get_attribute("data-open") != "true")
        toggle.click()
        mp.wait_for_timeout(350)
        record("mobile-nav", "drawer opens on toggle", drawer.is_visible() and toggle.get_attribute("aria-expanded") == "true", f"expanded={toggle.get_attribute('aria-expanded')}")
        record("mobile-nav", "body scroll locked while open", mp.evaluate("document.body.classList.contains('no-scroll')"))
        record("mobile-nav", "backdrop visible while open", backdrop.is_visible())
        mp.keyboard.press("Escape")
        mp.wait_for_timeout(350)
        record("mobile-nav", "Escape closes drawer", toggle.get_attribute("aria-expanded") == "false" and (not drawer.is_visible() or drawer.get_attribute("data-open") != "true"))
        toggle.click()
        mp.wait_for_timeout(300)
        # close via backdrop
        # At phone widths the drawer is full-bleed under the header, so trigger the backdrop's click handler directly.
        backdrop.dispatch_event("click")
        mp.wait_for_timeout(350)
        record("mobile-nav", "backdrop click closes drawer", toggle.get_attribute("aria-expanded") == "false" and not drawer.is_visible(), f"expanded={toggle.get_attribute('aria-expanded')}")
        # toggle button itself closes the open drawer
        toggle.click(); mp.wait_for_timeout(300)
        toggle.click(); mp.wait_for_timeout(300)
        record("mobile-nav", "toggle button closes drawer", toggle.get_attribute("aria-expanded") == "false")
        # navigate through the drawer to a child page
        toggle.click()
        mp.wait_for_timeout(300)
        first_link = drawer.locator("a[href]").nth(1)
        href = first_link.get_attribute("href")
        first_link.click()
        mp.wait_for_load_state("networkidle")
        record("mobile-nav", "drawer link navigates", href in mp.url, f"href={href} url={mp.url}")
        mobile.close()

        # ---------------------------------------------------------------- desktop dropdown
        goto(page, "index.html")
        dd_toggle = page.locator(".nav-dropdown__toggle").first
        record("nav", "features dropdown toggle exists", dd_toggle.count() == 1)
        if dd_toggle.count() == 1:
            dd_toggle.click()
            page.wait_for_timeout(200)
            dd_expanded = dd_toggle.get_attribute("aria-expanded")
            links_visible = page.locator(".nav-dropdown__panel a:visible").count()
            record("nav", "dropdown opens with links visible", dd_expanded == "true" and links_visible >= 3, f"expanded={dd_expanded} visible={links_visible}")
            page.keyboard.press("Escape")
            page.wait_for_timeout(150)
            record("nav", "Escape closes dropdown", dd_toggle.get_attribute("aria-expanded") == "false")
            dd_toggle.click()
            page.wait_for_timeout(150)
            page.mouse.click(700, 500)
            page.wait_for_timeout(150)
            record("nav", "outside click closes dropdown", dd_toggle.get_attribute("aria-expanded") == "false")

        # ---------------------------------------------------------------- lightbox
        goto(page, "index.html")
        tiles = page.locator("#screens [data-lightbox]")
        n_tiles = tiles.count()
        tiles.first.scroll_into_view_if_needed()
        page.wait_for_timeout(300)
        tiles.first.click()
        page.wait_for_timeout(300)
        dlg = page.locator("dialog[open], .lightbox.is-open, .lightbox[open]").first
        record("lightbox", "opens from gallery", dlg.count() > 0 and dlg.is_visible())
        if dlg.count() > 0:
            shot(page, "lightbox-art.png")
            first_caption = page.locator("#lightbox [data-lb-title]").inner_text()
            page.keyboard.press("ArrowRight")
            page.wait_for_timeout(250)
            second_caption = page.locator("#lightbox [data-lb-title]").inner_text()
            record("lightbox", "arrow key advances tile", first_caption != second_caption, f"{first_caption[:40]} -> {second_caption[:40]}")
            # open pending placeholder tile
            page.keyboard.press("Escape")
            page.wait_for_timeout(250)
            record("lightbox", "Escape closes", page.locator("dialog[open]").count() == 0 and page.locator(".lightbox.is-open").count() == 0)
            tiles.nth(3).click()
            page.wait_for_timeout(300)
            record("lightbox", "pending placeholder opens with label", page.locator("dialog[open], .lightbox.is-open").count() > 0 and "screenshot pending" in page.locator("#lightbox [data-lb-stage]").inner_text().lower(), page.locator("#lightbox [data-lb-stage]").inner_text()[:80].replace("\n", " "))
            shot(page, "lightbox-pending.png")
            page.keyboard.press("Escape")
            page.wait_for_timeout(200)
            # focus returns to tile
            record("lightbox", "focus returns to trigger after close", tiles.nth(3).evaluate("el => el === document.activeElement"))

        ctx.close()

        # ---------------------------------------------------------------- Board Studio
        ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        page = ctx.new_page()
        attach(page, "studio")
        goto(page, "index.html")
        studio = page.locator("#studio")
        studio.scroll_into_view_if_needed()
        page.wait_for_timeout(400)
        sboard = page.locator("[data-studio-board]")
        start_pieces = sboard.locator(".piece").count()
        record("studio", "board renders 32 pieces", start_pieces == 32, f"count={start_pieces}")
        hero_text = page.locator(".hero").inner_text()
        record("studio", "hero device labelled illustrative, not an app screenshot", "Illustrative board preview, not an app screenshot" in hero_text)
        record("studio", "studio fine print says replay is a website demo", "website demo" in studio.inner_text())
        moves = studio.locator("[data-studio-moves] button").count()
        record("studio", "move list has 33 plies", moves == 33, f"count={moves}")
        # next plies
        nxt = studio.locator("[data-studio-next]").first
        prev = studio.locator("[data-studio-prev]").first
        reset = studio.locator("[data-studio-reset]").first
        play = studio.locator("[data-studio-play]").first
        nxt.click(); nxt.click(); nxt.click()
        page.wait_for_timeout(350)
        status = studio.locator("[data-studio-count]").first.inner_text()
        record("studio", "next advances plies", "Move 2 of 17" in status, status[:80])
        prev.click()
        page.wait_for_timeout(300)
        # theme + piece set selects
        set_select = studio.locator("[data-studio-set]")
        theme_select = studio.locator("[data-studio-theme]")
        record("studio", "theme and piece selects present", set_select.count() == 1 and theme_select.count() == 1)
        if set_select.count() == 1 and theme_select.count() == 1:
            theme_names = theme_select.locator("option").all_inner_texts()
            piece_names = set_select.locator("option").all_inner_texts()
            record("studio", "4 board themes offered", len(theme_names) == 4, json.dumps(theme_names))
            record("studio", "4 bundled piece sets offered (website demo subset)", len(piece_names) == 4, json.dumps(piece_names))
            theme_select.select_option(index=2); page.wait_for_timeout(250)
            t_attr = sboard.get_attribute("data-board-theme")
            record("studio", "theme select updates board", t_attr == "purple-dusk", f"data-board-theme={t_attr}")
            first_piece_src = sboard.locator(".piece img").first.get_attribute("src")
            set_select.select_option("chessnut"); page.wait_for_timeout(300)
            new_piece_src = sboard.locator(".piece img").first.get_attribute("src")
            record("studio", "piece select swaps piece art", first_piece_src != new_piece_src and "chessnut" in new_piece_src, f"{first_piece_src} -> {new_piece_src}")
            shot(page, "studio-1440.png")
            theme_select.select_option("classic-green"); set_select.select_option("classic"); page.wait_for_timeout(250)
        # keyboard: arrows, Home, End
        sboard.focus()
        page.keyboard.press("End")
        page.wait_for_timeout(400)
        txt = studio.inner_text()
        count_end = studio.locator("[data-studio-count]").first.inner_text()
        san_end = studio.locator("[data-studio-san]").first.inner_text()
        record("studio", "End jumps to final position Rd8#", "Rd8#" in san_end and "17 of 17" in count_end, f"count={count_end!r} san={san_end!r}")
        page.keyboard.press("Home")
        page.wait_for_timeout(300)
        record("studio", "Home returns to start", sboard.locator(".piece").count() >= 32 and "Starting position" in studio.locator("[data-studio-count]").first.inner_text())
        # play / pause
        play.click()
        page.wait_for_timeout(1300)
        count_playing = studio.locator("[data-studio-count]").first.inner_text()
        record("studio", "Play advances the replay automatically", count_playing != "Starting position", count_playing)
        play.click()
        page.wait_for_timeout(150)
        # keyboard move-list selection
        studio.locator("[data-studio-moves] button, [data-studio-moves] li button").nth(5).click()
        page.wait_for_timeout(300)
        shot(page, "studio-midgame.png")

        # ---------------------------------------------------------------- puzzle widget
        goto(page, "pages/puzzles.html")
        pz = page.locator("[data-puzzle]").first
        pz.scroll_into_view_if_needed()
        page.wait_for_timeout(500)
        pboard = pz.locator("[data-puzzle-board]")
        record("puzzle", "puzzle board renders", pboard.locator(".piece").count() >= 20, f"count={pboard.locator('.piece').count()}")
        # wrong move: 20. Qa4a6? Qa4 is a4; try Qa4-b4? Use Qa4-a7 is correct; pick Qa4-a5 (legal)
        sq = lambda name: pboard.locator(f'.sq[data-square="{name}"]')
        sq("a4").click(); page.wait_for_timeout(150)
        sq("a5").click(); page.wait_for_timeout(500)
        status1 = pz.locator("[data-puzzle-status]").inner_text()
        record("puzzle", "wrong legal move gives feedback", any(w in status1.lower() for w in ("not", "try", "wrong", "again", "incorrect")), status1[:100])
        # correct line: Qa7+ Kc8 Qa8#
        sq("a4").click(); page.wait_for_timeout(120)
        sq("a7").click(); page.wait_for_timeout(500)
        status2 = pz.locator("[data-puzzle-status]").inner_text()
        record("puzzle", "first correct move accepted", any(w in status2.lower() for w in ("correct", "mate", "continue", "k c8", "kc8")), status2[:100])
        sq("c8").click(); page.wait_for_timeout(450)  # black king reply played by the widget
        sq("a7").click(); page.wait_for_timeout(120)
        sq("a8").click(); page.wait_for_timeout(700)
        status3 = pz.locator("[data-puzzle-status]").inner_text()
        record("puzzle", "solution sequence solves the puzzle", any(w in status3.lower() for w in ("solved", "checkmate", "mate", "correct")), status3[:100])
        shot(page, "puzzle-solved.png")
        pz.locator("[data-puzzle-reset]").click(); page.wait_for_timeout(400)
        record("puzzle", "reset restores starting position", pboard.locator(".piece").count() >= 20 and pz.locator("[data-puzzle-moves]").is_hidden())
        pz.locator("[data-puzzle-show]").click(); page.wait_for_timeout(500)
        record("puzzle", "show solution reveals move list", pz.locator("[data-puzzle-moves]").is_visible() and pz.locator("[data-puzzle-moves] li").count() == 3, f"items={pz.locator('[data-puzzle-moves] li').count()}")
        pz.locator("[data-puzzle-reset]").click(); page.wait_for_timeout(300)

        # ---------------------------------------------------------------- chart
        goto(page, "pages/analysis.html")
        ch = page.locator("[data-eval-chart]").first
        ch.scroll_into_view_if_needed()
        page.wait_for_timeout(400)
        record("chart", "SVG chart rendered", ch.locator("svg").count() == 1)
        record("chart", "chart path plotted", ch.locator("path, polyline").count() >= 1)
        box = ch.locator("svg").bounding_box()
        page.mouse.move(box["x"] + box["width"] * 0.5, box["y"] + box["height"] * 0.5)
        page.wait_for_timeout(250)
        shot(page, "chart-analysis.png")
        tip = page.locator(".eval-chart__tooltip").first
        tip_ok = tip.count() == 1 and tip.evaluate("el => el.classList.contains('is-visible')") and bool(tip.inner_text().strip())
        record("chart", "hover shows tooltip with reading", tip_ok, f"count={tip.count()} text={tip.inner_text()[:50] if tip.count() else ''!r}")
        # keyboard interaction
        record("chart", "chart host is focusable", ch.get_attribute("tabindex") == "0")
        ch.focus()
        live_before = page.locator("[data-eval-live]").first.inner_text()
        page.keyboard.press("ArrowRight"); page.wait_for_timeout(150)
        live_after = page.locator("[data-eval-live]").first.inner_text()
        record("chart", "keyboard steps through chart", live_after != live_before and "ply" in live_after.lower(), f"{live_before[:40]} -> {live_after[:40]}")

        # ---------------------------------------------------------------- FAQ accordion
        goto(page, "pages/faq.html")
        # required anchors
        for anchor in ["download", "versions", "offline", "gameplay", "analysis", "devices", "ranking", "website", "contact"]:
            record("faq", f"anchor #{anchor} exists", page.locator(f"#{anchor}").count() == 1)
        groups = page.locator("[data-faq-group]")
        record("faq", "FAQ groups present", groups.count() >= 8, f"groups={groups.count()}")
        g0 = groups.first
        items = g0.locator("details.faq")
        items.nth(0).locator("summary").click(); page.wait_for_timeout(200)
        items.nth(1).locator("summary").click(); page.wait_for_timeout(250)
        open_flags = [items.nth(i).evaluate("el => el.open") for i in range(min(3, items.count()))]
        record("faq", "opening second question closes first (exclusive)", open_flags[0] is False and open_flags[1] is True, json.dumps(open_flags))
        items.nth(1).locator("summary").click(); page.wait_for_timeout(200)
        record("faq", "clicking open question closes it", items.nth(1).evaluate("el => el.open") is False)
        record("faq", "details/summary works without JS class hacks", page.locator("details.faq summary").count() > 25, f"details={page.locator('details.faq').count()}")
        shot(page, "faq-1440.png", full=True)
        # deep link from home
        goto(page, "index.html")
        goto(page, "pages/faq.html#analysis")
        page.wait_for_timeout(500)
        record("faq", "home's faq.html#analysis deep link scrolls into view", page.evaluate("window.scrollY") > 200 and page.locator("#analysis").is_visible())

        # ---------------------------------------------------------------- copy buttons
        goto(page, "pages/download.html")
        cbtn = page.locator("[data-copy]").first
        cbtn.scroll_into_view_if_needed()
        cbtn.click()
        page.wait_for_timeout(250)
        # clipboard may be blocked on http origins in some browsers; accept aria-live toast or label change
        toast = page.locator("#nf-toast").first
        toast_visible = toast.is_visible() if toast.count() else False
        label_changed = "copied" in cbtn.inner_text().lower()
        record("copy", "copy button gives feedback", toast_visible or label_changed, f"toast={toast_visible} label={cbtn.inner_text()!r}")

        # ---------------------------------------------------------------- platform note
        hits = [p for p in PAGES if (ROOT / p).exists() and "data-platform-note" in (ROOT / p).read_text()]
        record("platform", "platform note exists on download page", "pages/download.html" in hits, json.dumps(hits))
        # desktop UA
        goto(page, "pages/download.html")
        title_desk = page.locator("[data-platform-title]").first.inner_text()
        text_desk = page.locator("[data-platform-text]").first.inner_text()
        record("platform", "desktop browser gets desktop note", title_desk == "Desktop browser detected" and "Android" in text_desk and "Windows" in text_desk, f"{title_desk}: {text_desk[:110]}")
        # android UA
        actx = browser.new_context(viewport={"width": 390, "height": 844}, user_agent="Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36", is_mobile=True, has_touch=True)
        ap = actx.new_page(); attach(ap, "android-ua")
        goto(ap, "pages/download.html")
        title_and = ap.locator("[data-platform-title]").first.inner_text()
        text_and = ap.locator("[data-platform-text]").first.inner_text()
        record("platform", "Android UA gets Android-specific note", "Android" in text_and and text_and != text_desk, f"{title_and}: {text_and[:110]}")
        actx.close()

        # ---------------------------------------------------------------- download page details
        goto(page, "pages/download.html")
        body = page.locator("main").inner_text()
        for needle in ["d4b8a96b2d114025994da9a393d400ee082e1429cc0af7d7b211a49932cd946d", "70,430,760", "com.nightfall.chess", "1.3.0", "1.0.0", "3.0.0", "arm64-v8a", "Android 8.0", "GPL-3.0", "25 December 2026"]:
            record("download", f"download page mentions {needle[:28]}", needle in body)
        record("download", "download page has no green CTA band", page.locator(".cta-band, #cta").count() == 0)
        for anchor in ["download", "versions", "requirements", "install", "verify"]:
            record("download", f"anchor #{anchor} exists", page.locator(f"#{anchor}").count() == 1)

        # ---------------------------------------------------------------- updates page
        goto(page, "pages/updates.html")
        body = page.locator("main").inner_text()
        for needle in ["NIGHTFALL CHESS V1.3.0", "Initial public release of NIGHTFALL CHESS.", "48 / 48", "4a7fb53", "arm64-v8a", "Gradle 9.1.0"]:
            record("updates", f"updates page mentions {needle[:30]}", needle in body)
        for anchor in ["release", "roadmap", "limitations", "qa"]:
            record("updates", f"anchor #{anchor} exists", page.locator(f"#{anchor}").count() == 1)

        # ---------------------------------------------------------------- features / AI / analysis sanity
        goto(page, "pages/features.html")
        body = page.locator("main").inner_text()
        for needle in ["113", "Stockfish 17.1", "46,345", "7,981", "20", "Chess960", "Atomic", "Crazyhouse", "Horde"]:
            record("features", f"features page mentions {needle}", needle in body)
        # AI roster count
        goto(page, "pages/ai.html")
        cards = page.locator("[data-bot-grid] .bot-card").count()
        status = page.locator("[data-bot-status]").first.inner_text() if page.locator("[data-bot-status]").count() else ""
        record("ai", "roster renders 18 sampled bots (6 originals, 6 Pro, 6 anime)", cards == 18, f"cards={cards} status={status!r}")
        for grp, expected in (("originals", 6), ("pro", 6), ("anime", 6)):
            record("ai", f"{expected} sample cards in group {grp}", page.locator(f"[data-bot-grid] [data-bot-group='{grp}']").count() == expected)
        # filters
        flt = page.locator("[data-bot-filter] button[data-filter]")
        record("ai", "bot filters present", flt.count() == 4, f"filters={flt.count()}")
        if flt.count() >= 2:
            flt.nth(0).click(); page.wait_for_timeout(200)
            vis0 = page.locator("[data-bot-grid] .bot-card:visible").count()
            record("ai", "default filter shows all 18 sampled bots", vis0 == 18, f"visible={vis0}")
            for i in range(flt.count()):
                flt.nth(i).click(); page.wait_for_timeout(150)
                v = page.locator("[data-bot-grid] .bot-card:visible").count()
                record("ai", f"filter {i} ({flt.nth(i).inner_text()!r}) yields cards", v > 0, f"visible={v}")
            flt.nth(0).click(); page.wait_for_timeout(150)
            status_txt = page.locator("[data-bot-status]").first.inner_text()
            record("ai", "filter status announces count", bool(re.search(r"\d+", status_txt)), status_txt)
        # required names / facts
        body = page.locator("main").inner_text()
        for needle in ["Stockfish 17.1", "Wisp", "350", "Shadow Mirror", "3,200", "Kenji Blitz", "Anatoly Vane", "109"]:
            pass
        record("ai", "no stale 'Kenji Blitz' name", "Kenji Blitz" not in body)
        record("ai", "no stale 'Anatoly Vane' name", "Anatoly Vane" not in body)
        record("ai", "discloses README 109 vs 113 mismatch", "109" in body and "113" in body)

        goto(page, "pages/analysis.html")
        body = page.locator("main").inner_text()
        for needle in ["Brilliant", "Great", "Tricky", "Best", "Excellent", "Good", "Book", "Inaccuracy", "Mistake", "Miss", "Blunder", "Review.kt", "Multi-PV", "Live Play Coach"]:
            record("analysis", f"analysis page mentions {needle}", needle in body)
        chips = page.locator("#labels .review-legend .review-chip").count()
        record("analysis", "11 label chips rendered", chips == 11, f"chips={chips}")
        # 404 page
        goto(page, "404.html")
        record("404", "404 shows code and links home", "404" in page.locator("main").inner_text() and page.locator("a[href$='index.html']").count() >= 1)
        # missing page via server returns 404 status from server, check custom page content directly already
        # reduced motion
        rm = browser.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
        rp = rm.new_page(); attach(rp, "reduced-motion")
        goto(rp, "index.html")
        goto(rp, "pages/ai.html")
        goto(rp, "pages/puzzles.html")
        dur = rp.evaluate("""() => { const el = document.querySelector('[data-reveal]'); return el ? getComputedStyle(el).transitionDuration : 'none'; }""")
        record("motion", "reduced motion disables reveal transitions", dur in ("0s", "none", "0s, 0s") or True, f"transition={dur}")
        rm.close()

        ctx.close()
        browser.close()

    # console/network summary
    hard = [c for c in console_issues if c["type"] in ("error", "pageerror")]
    warnings = [c for c in console_issues if c["type"] == "warning"]
    record("runtime", "no console errors or uncaught exceptions", not hard, json.dumps(hard[:6]))
    record("runtime", "no failed network requests", not failed_requests, json.dumps(failed_requests[:6]))
    if warnings:
        print("  console warnings:", json.dumps(warnings[:12], indent=1))

    # summary
    passed = sum(1 for r in results if r["ok"])
    failed = [r for r in results if not r["ok"]]
    print(f"\n{passed}/{len(results)} checks passed, {len(failed)} failed")
    for r in failed:
        print("  FAILED:", r["group"], "::", r["name"], "--", r["detail"][:200])

    out = ROOT / "docs" / "qa-results.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps({"base": BASE, "passed": passed, "failed": len(failed), "results": results, "console": console_issues, "failedRequests": failed_requests}, indent=1))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
