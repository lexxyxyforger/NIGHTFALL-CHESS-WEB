#!/usr/bin/env python3
"""Build the Nightfall Chess static site from src/ partials.

Usage:
    python3 tools/build.py
    python3 tools/build.py --site-url https://your-domain.example

The script reads page content from src/pages/, wraps it with the shared layout
in src/layout/, replaces {{tokens}}, writes HTML to the repository root, and
regenerates sitemap.xml, robots.txt and site.webmanifest. No third-party
packages are required.
"""
from __future__ import annotations

import argparse
import html
import json
import sys
from pathlib import Path
from xml.sax.saxutils import escape as xml_escape

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src"
LAYOUT = SRC / "layout"
PAGES_SRC = SRC / "pages"

DEFAULT_SITE_URL = "https://nightfallchess.example"
LASTMOD = "2026-12-26"

APK_URL = "https://github.com/lexxyxyforger/NIGHTFALL-CHESS/releases/download/1.3.0/nightfall-chess.apk"
REPO_URL = "https://github.com/lexxyxyforger/NIGHTFALL-CHESS"
RELEASES_URL = "https://github.com/lexxyxyforger/NIGHTFALL-CHESS/releases"
RELEASE_PAGE_URL = "https://github.com/lexxyxyforger/NIGHTFALL-CHESS/releases/tag/1.3.0"
APK_SHA256 = "d4b8a96b2d114025994da9a393d400ee082e1429cc0af7d7b211a49932cd946d"

NAV_KEYS = ["home", "features", "ai", "puzzles", "analysis", "download", "docs", "updates", "about", "faq"]
FEATURE_GROUP = {"features", "ai", "puzzles", "analysis"}

DEFAULT_CTA = {
    "cta_kicker": "Get the app",
    "cta_title": "Ready to Make Your Move?",
    "cta_lead": "Download Nightfall Chess for Android and play offline from the first move.",
    "cta_meta": "Release tag 1.3.0 (APK manifest 1.0.0) &middot; Android 8.0+ &middot; arm64-v8a &middot; 70.4 MB &middot; SHA-256 verified 26 Dec 2026.",
}

PAGES = [
    {
        "src": "index.html",
        "out": "index.html",
        "nav": "home",
        "title": "Nightfall Chess | Offline Android Chess Game & Stockfish 17.1",
        "description": "Nightfall Chess is an offline Android chess game powered by Stockfish 17.1: 113 AI opponents, 46,345 puzzles, 9 variants, 20 ranked tiers and local analysis.",
        "og_title": "Nightfall Chess | Offline Android Chess Game",
        "og_description": "Offline Android chess powered by Stockfish 17.1: 113 chess AI opponents, 46,345 tactical puzzles, 9 variants and 20 ranked league tiers.",
        "priority": "1.0",
        "changefreq": "weekly",
        "lightbox": True,
        "scripts": ["board-data", "board", "chart-data", "charts"],
        "jsonld": True,
    },
    {
        "src": "features.html",
        "out": "pages/features.html",
        "nav": "features",
        "breadcrumbs": [("Home", "/"), ("Features", "/pages/features.html")],
        "title": "Features | Nightfall Chess: Variants, Leagues & Offline Play",
        "description": "Explore Nightfall Chess features: 9 variants, Bullet/Blitz/Rapid clocks, Stockfish chess engine review, 46,345 puzzles, 20 league tiers and 7,981 openings.",
        "og_title": "Features | Nightfall Chess",
        "og_description": "9 variants, offline Stockfish 17.1 review, 46,345 puzzles, 20 league tiers, 7,981 opening lines and 12 analytics charts on Android.",
        "priority": "0.9",
        "changefreq": "monthly",
    },
    {
        "src": "ai.html",
        "out": "pages/ai.html",
        "nav": "ai",
        "breadcrumbs": [("Home", "/"), ("Features", "/pages/features.html"), ("AI Opponents", "/pages/ai.html")],
        "title": "Chess AI Opponents: 113 Offline Bots | Nightfall Chess",
        "description": "Challenge 113 offline chess AI opponents powered by the Stockfish 17.1 chess engine: 31 originals, 10 Pro specialists, 72 anime-pack bots and 300-3200 Elo.",
        "og_title": "Chess AI Opponents | Nightfall Chess",
        "og_description": "113 offline chess AI opponents with distinct ratings and styles, from Wisp at 350 to Stockfish 17.1 at 3200.",
        "priority": "0.8",
        "changefreq": "monthly",
    },
    {
        "src": "puzzles.html",
        "out": "pages/puzzles.html",
        "nav": "puzzles",
        "breadcrumbs": [("Home", "/"), ("Features", "/pages/features.html"), ("Puzzles & Training", "/pages/puzzles.html")],
        "title": "Chess Puzzle Android Trainer: 46,345 Puzzles | Nightfall Chess",
        "description": "Solve 46,345 offline chess puzzles on Android across 7 modes, try a mate-in-2 sample, and train with 7,981 opening lines, endgame drills and 10 lessons.",
        "og_title": "Chess Puzzle Android Trainer | Nightfall Chess",
        "og_description": "46,345 offline chess puzzles on Android, interactive mate-in-2 demo, 7,981 opening lines and endgame drills.",
        "priority": "0.8",
        "changefreq": "monthly",
        "scripts": ["board-data", "board"],
    },
    {
        "src": "analysis.html",
        "out": "pages/analysis.html",
        "nav": "analysis",
        "breadcrumbs": [("Home", "/"), ("Features", "/pages/features.html"), ("Game Analysis", "/pages/analysis.html")],
        "title": "Chess Game Analysis with Stockfish 17.1 | Nightfall Chess",
        "description": "Offline chess game analysis powered by Stockfish 17.1: accuracy scores, 11 move classifications, evaluation graphs, Multi-PV lines and live play coaching.",
        "og_title": "Chess Game Analysis | Nightfall Chess",
        "og_description": "Stockfish 17.1 reviews every game on Android: accuracy scores, 11 move labels, critical moments and Multi-PV lines.",
        "priority": "0.8",
        "changefreq": "monthly",
        "scripts": ["chart-data", "charts"],
    },
    {
        "src": "download.html",
        "out": "pages/download.html",
        "nav": "download",
        "breadcrumbs": [("Home", "/"), ("Download", "/pages/download.html")],
        "title": "Download Nightfall Chess APK for Android (v1.3.0 Release)",
        "description": "Download the Nightfall Chess offline Android chess APK (70.4 MB) from GitHub release 1.3.0. Verify SHA-256, Android 8.0+ arm64-v8a specs and install steps.",
        "og_title": "Download Nightfall Chess APK for Android",
        "og_description": "Verified GitHub release asset: nightfall-chess.apk, 70.4 MB, SHA-256 published. Android 8.0+, arm64-v8a, zero internet permission.",
        "priority": "0.9",
        "changefreq": "weekly",
        "cta": False,
    },
    {
        "src": "docs.html",
        "out": "pages/docs.html",
        "nav": "docs",
        "breadcrumbs": [("Home", "/"), ("Documentation", "/pages/docs.html")],
        "title": "Documentation Center: Live GitHub Guides | Nightfall Chess",
        "description": "Browse all Nightfall Chess Markdown documentation synced directly from GitHub: architecture, features, installation, screenshots, build guide and release history.",
        "og_title": "Documentation Center | Nightfall Chess",
        "og_description": "Live GitHub documentation browser for Nightfall Chess with search, categories, relative diagrams and safe Markdown rendering.",
        "priority": "0.8",
        "changefreq": "weekly",
        "lightbox": True,
        "scripts": ["docs-center"],
    },
    {
        "src": "updates.html",
        "out": "pages/updates.html",
        "nav": "updates",
        "breadcrumbs": [("Home", "/"), ("Updates", "/pages/updates.html")],
        "title": "Updates & Release Notes (v1.3.0) | Nightfall Chess",
        "description": "Nightfall Chess release notes for GitHub tag 1.3.0, version labels explained, project roadmap and documented limitations for this offline Android chess game.",
        "og_title": "Updates & Release Notes | Nightfall Chess",
        "og_description": "GitHub release 1.3.0 notes, roadmap items and known limitations for the Nightfall Chess Android app.",
        "priority": "0.6",
        "changefreq": "weekly",
    },
    {
        "src": "about.html",
        "out": "pages/about.html",
        "nav": "about",
        "breadcrumbs": [("Home", "/"), ("About", "/pages/about.html")],
        "title": "About, Credits & GPL-3.0 License | Nightfall Chess",
        "description": "Nightfall Chess is an offline-first Android chess game derived from SonderChess under GPL-3.0, bundling Stockfish 17.1 and Lichess CC0 chess datasets.",
        "og_title": "About Nightfall Chess",
        "og_description": "An independent offline-first Android chess game under GPL-3.0, built with Stockfish 17.1, Lichess CC0 data and self-hosted fonts.",
        "priority": "0.5",
        "changefreq": "monthly",
    },
    {
        "src": "faq.html",
        "out": "pages/faq.html",
        "nav": "faq",
        "breadcrumbs": [("Home", "/"), ("FAQ", "/pages/faq.html")],
        "title": "FAQ: Android Support, Offline Play & Versions | Nightfall Chess",
        "description": "Answers about Nightfall Chess APK downloads, Android arm64 support, offline chess game boundaries, permissions and 1.3.0 / 1.0.0 / 3.0.0 version labels.",
        "og_title": "FAQ | Nightfall Chess",
        "og_description": "Android device support, APK verification, version labels and offline scope for Nightfall Chess.",
        "priority": "0.5",
        "changefreq": "monthly",
    },
    {
        "src": "404.html",
        "out": "404.html",
        "nav": "none",
        "title": "Page Not Found (404) | Nightfall Chess",
        "description": "The page you requested does not exist on the Nightfall Chess website. Jump back to the homepage, explore features or download the Android APK.",
        "robots": "noindex, follow",
        "sitemap": False,
        "cta": False,
    },
]


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def fill(text: str, tokens: dict[str, str]) -> str:
    for key, value in tokens.items():
        text = text.replace("{{" + key + "}}", value)
    return text


def nav_tokens(key: str) -> dict[str, str]:
    tokens: dict[str, str] = {}
    for nav in NAV_KEYS:
        active = nav == key or (nav == "features" and key in FEATURE_GROUP)
        tokens["act_" + nav] = " is-active" if active else ""
        tokens["cur_" + nav] = ' aria-current="page"' if nav == key else ""
    tokens["cur_features_toggle"] = ""
    return tokens


def jsonld_for(page: dict, site_url: str) -> str:
    graph: list[dict] = []
    if page.get("jsonld"):
        graph.extend(
            [
                {
                    "@type": "Organization",
                    "@id": site_url + "/#organization",
                    "name": "Nightfall Chess Contributors",
                    "url": REPO_URL,
                    "logo": site_url + "/assets/icons/app-icon-512.png",
                },
                {
                    "@type": "WebSite",
                    "@id": site_url + "/#website",
                    "name": "Nightfall Chess",
                    "url": site_url + "/",
                    "inLanguage": "en",
                    "publisher": {"@id": site_url + "/#organization"},
                },
                {
                    "@type": "SoftwareApplication",
                    "@id": site_url + "/#app",
                    "name": "Nightfall Chess",
                    "url": site_url + "/",
                    "description": (
                        "Offline-first Android chess application powered by Stockfish 17.1 with "
                        "113 AI opponents, 46,345 tactical puzzles, 9 chess variants, Rapid/Blitz/Bullet "
                        "time controls, 20 ranked league tiers, local Elo tracking and on-device game analysis."
                    ),
                    "downloadUrl": APK_URL,
                    "releaseNotes": RELEASE_PAGE_URL,
                    "softwareVersion": "1.3.0",
                    "datePublished": "2026-12-25",
                    "operatingSystem": "Android",
                    "applicationPlatform": "Android",
                    "applicationCategory": "GameApplication",
                    "applicationSubCategory": "Chess",
                    "fileSize": "70.4MB",
                    "inLanguage": "en",
                    "isAccessibleForFree": True,
                    "license": "https://www.gnu.org/licenses/gpl-3.0.html",
                    "author": {"@id": site_url + "/#organization"},
                    "screenshot": site_url + "/assets/images/nf_hero_strategist.webp",
                    "image": site_url + "/assets/images/og-cover.jpg",
                },
            ]
        )

    breadcrumbs = page.get("breadcrumbs")
    if breadcrumbs:
        graph.append(
            {
                "@type": "BreadcrumbList",
                "itemListElement": [
                    {
                        "@type": "ListItem",
                        "position": idx,
                        "name": label,
                        "item": site_url + rel_url,
                    }
                    for idx, (label, rel_url) in enumerate(breadcrumbs, start=1)
                ],
            }
        )

    if not graph:
        return ""

    payload = {"@context": "https://schema.org", "@graph": graph}
    encoded = json.dumps(payload, indent=2, ensure_ascii=False).replace("</", "<\\/")
    return '<script type="application/ld+json">\n' + encoded + "\n  </script>"


def build_page(page: dict, layout: dict[str, str], site_url: str) -> str:
    out = page["out"]
    key = page["nav"]
    root = "" if "/" not in out else "../"
    url_path = "/" if out == "index.html" else "/" + out
    canonical = site_url + url_path

    ctx: dict[str, str] = {
        "root": root,
        "apk": APK_URL,
        "repo": REPO_URL,
        "releases": RELEASES_URL,
        "site_url": site_url,
        "title": html.escape(page["title"], quote=True),
        "description": html.escape(page["description"], quote=True),
        "robots": page.get("robots", "index, follow"),
        "canonical": canonical,
        "canonical_tag": "" if page.get("robots", "").startswith("noindex") else f'<link rel="canonical" href="{canonical}">',
        "og_type": page.get("og_type", "website"),
        "og_url": canonical,
        "og_image": site_url + "/assets/images/og-cover.jpg",
        "og_title": html.escape(page.get("og_title", page["title"]), quote=True),
        "og_description": html.escape(page.get("og_description", page["description"]), quote=True),
        "jsonld": jsonld_for(page, site_url),
        "body_class": page.get("body_class", ""),
    }
    ctx.update(nav_tokens(key))

    for name, value in DEFAULT_CTA.items():
        ctx[name] = page.get(name, value)

    for name in ("icons", "header", "footer", "mobile_menu"):
        ctx[name] = fill(layout[name], ctx)

    ctx["cta"] = fill(layout["cta"], ctx) if page.get("cta", True) else ""
    ctx["lightbox"] = fill(layout["lightbox"], ctx) if page.get("lightbox") else ""
    ctx["extra_scripts"] = "".join(
        '<script defer src="' + root + 'js/' + name + '.js"></script>\n  ' for name in page.get("scripts", [])
    )

    content = read(PAGES_SRC / page["src"])
    ctx["content"] = fill(content, ctx)

    rendered = fill(layout["base"], ctx)
    leftover = [part.split("}}")[0] for part in rendered.split("{{")[1:]]
    if leftover:
        raise SystemExit(f"Unresolved token(s) in {out}: {sorted(set(leftover))}")
    return rendered


def build_sitemap(site_url: str) -> str:
    lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ]
    for page in PAGES:
        if not page.get("sitemap", True):
            continue
        out = page["out"]
        loc = site_url + ("/" if out == "index.html" else "/" + out)
        lines += [
            "  <url>",
            f"    <loc>{xml_escape(loc)}</loc>",
            f"    <lastmod>{LASTMOD}</lastmod>",
            f"    <changefreq>{page.get('changefreq', 'monthly')}</changefreq>",
            f"    <priority>{page.get('priority', '0.5')}</priority>",
            "  </url>",
        ]
    lines.append("</urlset>")
    return "\n".join(lines) + "\n"


def build_robots(site_url: str) -> str:
    return (
        "User-agent: *\n"
        "Allow: /\n"
        "Disallow: /404.html\n"
        "\n"
        f"Sitemap: {site_url}/sitemap.xml\n"
    )


def build_manifest() -> str:
    manifest = {
        "name": "Nightfall Chess",
        "short_name": "Nightfall",
        "description": "Official static site for Nightfall Chess, an offline-first Android chess platform.",
        "start_url": "./index.html",
        "scope": "./",
        "display": "browser",
        "background_color": "#1b1a18",
        "theme_color": "#262522",
        "icons": [
            {"src": "assets/icons/app-icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any"},
            {"src": "assets/icons/app-icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any"},
        ],
    }
    return json.dumps(manifest, indent=2) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser(description="Build the Nightfall Chess static site.")
    parser.add_argument(
        "--site-url",
        default=DEFAULT_SITE_URL,
        help=f"Public origin used in canonical, Open Graph, JSON-LD and sitemap URLs (default: {DEFAULT_SITE_URL}).",
    )
    args = parser.parse_args()

    site_url = args.site_url.strip().rstrip("/")
    if not site_url.startswith(("http://", "https://")):
        parser.error("--site-url must start with http:// or https://")

    layout = {
        name: read(LAYOUT / (("mobile-menu" if name == "mobile_menu" else name) + ".html"))
        for name in ("base", "icons", "header", "footer", "mobile_menu", "cta", "lightbox")
    }

    for page in PAGES:
        rendered = build_page(page, layout, site_url)
        target = ROOT / page["out"]
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(rendered, encoding="utf-8")
        print(f"built {page['out']} ({len(rendered.encode('utf-8')):,} bytes)")

    (ROOT / "sitemap.xml").write_text(build_sitemap(site_url), encoding="utf-8")
    (ROOT / "robots.txt").write_text(build_robots(site_url), encoding="utf-8")
    (ROOT / "site.webmanifest").write_text(build_manifest(), encoding="utf-8")
    print(f"site URL: {site_url}")
    print("built sitemap.xml, robots.txt, site.webmanifest")
    return 0


if __name__ == "__main__":
    sys.exit(main())
