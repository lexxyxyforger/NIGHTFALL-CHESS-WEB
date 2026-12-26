#!/usr/bin/env python3
"""Build the Nightfall Chess static site from src/ partials + GitHub snapshot.

Usage:
    python3 tools/build.py
    python3 tools/build.py --sync-github
    python3 tools/build.py --site-url https://nightfall-chess-smoky.vercel.app

The script reads page content from src/pages/, injects pre-rendered GitHub
screenshots and repository documentation HTML from assets/data/github-snapshot.json
(optionally refreshed live via --sync-github), wraps pages with src/layout/,
replaces {{tokens}}, writes HTML to the repository root, and regenerates
sitemap.xml, robots.txt and site.webmanifest.
"""
from __future__ import annotations

import argparse
import html
import json
import re
import sys
import urllib.request
from pathlib import Path
from xml.sax.saxutils import escape as xml_escape

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src"
LAYOUT = SRC / "layout"
PAGES_SRC = SRC / "pages"
SNAPSHOT_PATH = ROOT / "assets" / "data" / "github-snapshot.json"

DEFAULT_SITE_URL = "https://nightfall-chess-smoky.vercel.app"
LASTMOD = "2026-12-27"

REPO_URL = "https://github.com/lexxyxyforger/NIGHTFALL-CHESS"
RELEASES_URL = "https://github.com/lexxyxyforger/NIGHTFALL-CHESS/releases"
API_REPO_URL = "https://api.github.com/repos/lexxyxyforger/NIGHTFALL-CHESS"

APK_URL = "https://github.com/lexxyxyforger/NIGHTFALL-CHESS/releases/download/4.0.0/app-release.apk"
RELEASE_PAGE_URL = "https://github.com/lexxyxyforger/NIGHTFALL-CHESS/releases/tag/4.0.0"
APK_SHA256 = "d1f42f8d3386be3e3eff2302d3a4183410f964ef694c6c80fd6f7d80c8b8a95f"
LATEST_VERSION = "4.0.0"
LATEST_SIZE_LABEL = "71.3 MB"
LATEST_DATE_PUBLISHED = "2026-12-26"

NAV_KEYS = ["home", "features", "ai", "puzzles", "analysis", "download", "docs", "updates", "about", "faq"]
FEATURE_GROUP = {"features", "ai", "puzzles", "analysis"}

DEFAULT_CTA = {
    "cta_kicker": "Get the app",
    "cta_title": "Ready to Make Your Move?",
    "cta_lead": "Download Nightfall Chess for Android and play offline from the first move.",
    "cta_meta": (
        "Release tag 4.0.0 &middot; Android 8.0+ &middot; arm64-v8a &middot; 71.3 MB &middot; "
        "app-release.apk synced with GitHub Releases."
    ),
}

KNOWN_SHOT_LABELS = {
    "Lobby.jpg": ("Home Dashboard", "Main hub with quick actions, Elo summary, and League tier status"),
    "Play.jpg": ("Play Chess Hub", "Time controls, 9 chess variants, and Pass & Play launcher"),
    "gameplay.jpg": ("Live Ranked Match", "Active chessboard UI with evaluation bar and timers"),
    "ranked.jpg": ("Ranked Arena", "20-tier progression from Bronze III to Legendary"),
    "matchmaking.jpg": ("Offline Matchmaking", "Local opponent matchmaking against 113 built-in bots"),
    "profile.jpg": ("Player Profile", "Local profile stats, rating pools, and achievement shelf"),
    "Events.jpg": ("Events Hub (PHANTOM ASCENSION)", "Seasonal single-player challenge events and rewards"),
    "Sidebar2.jpg": ("Navigation Drawer (Top)", "Quick navigation drawer for offline modes and analysis"),
    "Screenshot_2026-12-27-00-17-30-298_com.nightfall.chess.jpg": (
        "Navigation Drawer (Lower)",
        "Lower drawer shortcuts for backups, themes, and documentation",
    ),
}

PAGES = [
    {
        "src": "index.html",
        "out": "index.html",
        "nav": "home",
        "title": "Nightfall Chess | Offline Android Chess Game & Stockfish 17.1",
        "description": "Nightfall Chess is a free offline Android chess game powered by Stockfish 17.1: 113 AI opponents, 46,345 puzzles, 9 variants, 20 ranked tiers and local analysis.",
        "og_title": "Nightfall Chess | Offline Android Chess Game",
        "og_description": "Offline Android chess powered by Stockfish 17.1: 113 AI opponents, 46,345 tactical puzzles, 9 variants and 20 ranked league tiers.",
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
        "changefreq": "weekly",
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
        "title": "Download Nightfall Chess APK for Android (v4.0.0 Release)",
        "description": "Download the Nightfall Chess offline Android chess APK (71.3 MB) from GitHub release 4.0.0. Verify SHA-256, Android 8.0+ arm64-v8a specs and install steps.",
        "og_title": "Download Nightfall Chess APK for Android",
        "og_description": "Verified GitHub release asset: app-release.apk (v4.0.0), 71.3 MB, SHA-256 published. Android 8.0+, arm64-v8a, zero internet permission.",
        "priority": "0.9",
        "changefreq": "weekly",
        "cta": False,
    },
    {
        "src": "docs.html",
        "out": "pages/docs.html",
        "nav": "docs",
        "breadcrumbs": [("Home", "/"), ("Documentation", "/pages/docs.html")],
        "title": "Documentation Center: Architecture & Guides | Nightfall Chess",
        "description": "Browse Nightfall Chess Markdown documentation synced from GitHub: architecture, features, installation, real screenshots, build guide and release history.",
        "og_title": "Documentation Center | Nightfall Chess",
        "og_description": "GitHub documentation browser for Nightfall Chess with search, categories, relative diagrams and safe Markdown rendering.",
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
        "title": "Updates & Release Notes (v4.0.0) | Nightfall Chess",
        "description": "Nightfall Chess release history for GitHub tags 4.0.0 (PHANTOM ASCENSION) and 1.3.0, roadmap items and offline architecture boundaries.",
        "og_title": "Updates & Release Notes | Nightfall Chess",
        "og_description": "GitHub release 4.0.0 and 1.3.0 notes, roadmap items and offline boundaries for the Nightfall Chess Android app.",
        "priority": "0.7",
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
        "priority": "0.6",
        "changefreq": "monthly",
    },
    {
        "src": "faq.html",
        "out": "pages/faq.html",
        "nav": "faq",
        "breadcrumbs": [("Home", "/"), ("FAQ", "/pages/faq.html")],
        "title": "FAQ: Android Support, Offline Play & Versions | Nightfall Chess",
        "description": "Answers about Nightfall Chess APK downloads, Android arm64 support, offline chess game boundaries, permissions, Stockfish 17.1 and release versions.",
        "og_title": "FAQ | Nightfall Chess",
        "og_description": "Android device support, APK verification, version labels and offline scope for Nightfall Chess.",
        "priority": "0.6",
        "changefreq": "monthly",
    },
    {
        "src": "guide-offline-chess-android.html",
        "out": "pages/guide-offline-chess-android.html",
        "nav": "docs",
        "og_type": "article",
        "breadcrumbs": [
            ("Home", "/"),
            ("Documentation", "/pages/docs.html"),
            ("Play Chess Offline on Android", "/pages/guide-offline-chess-android.html"),
        ],
        "article": {
            "headline": "How to Play Chess Offline on Android Without an Account or Internet Permission",
            "datePublished": "2026-12-27",
            "dateModified": LASTMOD,
        },
        "title": "How to Play Chess Offline on Android | Nightfall Chess Guide",
        "description": "Learn how to play chess offline on Android using Nightfall Chess: zero INTERNET permission, arm64-v8a APK install, SHA-256 verification and PGN/JSON backups.",
        "og_title": "How to Play Chess Offline on Android",
        "og_description": "Install and play Nightfall Chess offline on Android 8.0+ without an internet connection, ads or accounts.",
        "priority": "0.7",
        "changefreq": "monthly",
    },
    {
        "src": "guide-stockfish-ai-android.html",
        "out": "pages/guide-stockfish-ai-android.html",
        "nav": "ai",
        "og_type": "article",
        "breadcrumbs": [
            ("Home", "/"),
            ("AI Opponents", "/pages/ai.html"),
            ("Stockfish 17.1 Chess AI Guide", "/pages/guide-stockfish-ai-android.html"),
        ],
        "article": {
            "headline": "How Stockfish 17.1 and 113 Offline Chess AI Opponents Work on Android",
            "datePublished": "2026-12-27",
            "dateModified": LASTMOD,
        },
        "title": "Stockfish Chess Android: How Nightfall AI Works | Nightfall Chess",
        "description": "How Nightfall Chess runs Stockfish 17.1 and 113 offline AI bots locally via libstockfish.so, scaling from 350 Elo beginners to 3200 Unrestricted play.",
        "og_title": "How Stockfish 17.1 Works in Nightfall Chess",
        "og_description": "Native arm64 UCI engine architecture, 31 originals, 10 Pro specialists and 72 anime-pack opponents offline on Android.",
        "priority": "0.7",
        "changefreq": "monthly",
    },
    {
        "src": "guide-chess-puzzles-training.html",
        "out": "pages/guide-chess-puzzles-training.html",
        "nav": "puzzles",
        "og_type": "article",
        "breadcrumbs": [
            ("Home", "/"),
            ("Puzzles & Training", "/pages/puzzles.html"),
            ("Tactical Training Guide", "/pages/guide-chess-puzzles-training.html"),
        ],
        "article": {
            "headline": "46,345 Offline Chess Puzzles, 7 Modes & 7,981 Openings on Android",
            "datePublished": "2026-12-27",
            "dateModified": LASTMOD,
        },
        "title": "Chess Puzzles & Tactical Training Offline | Nightfall Chess Guide",
        "description": "Train tactics offline on Android with 46,345 Lichess CC0 puzzles, 7 puzzle modes (Rush, Survival, Streak, Marathon), 15 theme filters and 7,981 opening lines.",
        "og_title": "Offline Chess Puzzles & Tactical Training Guide",
        "og_description": "Master forks, pins, mates and openings offline with 46,345 puzzles, 10 lessons and 11 endgame drills.",
        "priority": "0.7",
        "changefreq": "monthly",
    },
    {
        "src": "guide-elo-time-controls-analysis.html",
        "out": "pages/guide-elo-time-controls-analysis.html",
        "nav": "analysis",
        "og_type": "article",
        "breadcrumbs": [
            ("Home", "/"),
            ("Game Analysis", "/pages/analysis.html"),
            ("Elo, Time Controls & Analysis", "/pages/guide-elo-time-controls-analysis.html"),
        ],
        "article": {
            "headline": "Chess Elo Ratings, Rapid vs Blitz vs Bullet & Stockfish Game Analysis",
            "datePublished": "2026-12-27",
            "dateModified": LASTMOD,
        },
        "title": "Chess ELO Rating, Bullet/Blitz/Rapid & Analysis | Nightfall Guide",
        "description": "How Nightfall Chess calculates 7 local Elo ratings, 20 Ranked League tiers, Bullet/Blitz/Rapid clocks and 11-tier Stockfish 17.1 post-game move classifications.",
        "og_title": "Chess ELO, Time Controls & Game Analysis Guide",
        "og_description": "Local Elo math, 20 league tiers and offline Multi-PV move review on Android.",
        "priority": "0.7",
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


def sync_github_snapshot() -> dict:
    """Fetch live repo metadata, releases, tree & README into assets/data/github-snapshot.json."""
    def get_json(url: str) -> dict | list:
        req = urllib.request.Request(url, headers={"User-Agent": "nightfall-chess-build/1.0"})
        with urllib.request.urlopen(req, timeout=15) as resp:
            return json.loads(resp.read().decode("utf-8"))

    def get_text(url: str) -> str:
        req = urllib.request.Request(url, headers={"User-Agent": "nightfall-chess-build/1.0"})
        with urllib.request.urlopen(req, timeout=15) as resp:
            return resp.read().decode("utf-8")

    repo = get_json(API_REPO_URL)
    branch = repo.get("default_branch", "main")
    rels = [r for r in get_json(f"{API_REPO_URL}/releases") if not r.get("draft")]
    tree = get_json(f"{API_REPO_URL}/git/trees/{branch}?recursive=1")
    readme = get_text(f"https://raw.githubusercontent.com/lexxyxyforger/NIGHTFALL-CHESS/{branch}/README.md")
    shots_md = get_text(f"https://raw.githubusercontent.com/lexxyxyforger/NIGHTFALL-CHESS/{branch}/docs/SCREENSHOTS.md")

    latest = rels[0] if rels else {}
    snap = {
        "syncedAt": LASTMOD,
        "branch": branch,
        "repoDescription": repo.get("description", ""),
        "releasesCount": len(rels),
        "latestRelease": {
            "tag": latest.get("tag_name", LATEST_VERSION),
            "name": latest.get("name", f"NIGHTFALL CHESS v{LATEST_VERSION}"),
            "publishedAt": latest.get("published_at", LATEST_DATE_PUBLISHED),
            "htmlUrl": latest.get("html_url", RELEASE_PAGE_URL),
            "apk": latest["assets"][0] if latest.get("assets") else None,
        },
        "treePaths": [n["path"] for n in tree.get("tree", []) if n.get("type") == "blob"],
        "readme": readme,
        "screenshotsDoc": shots_md,
    }
    SNAPSHOT_PATH.parent.mkdir(parents=True, exist_ok=True)
    SNAPSHOT_PATH.write_text(json.dumps(snap, indent=2), encoding="utf-8")
    return snap


def load_snapshot() -> dict:
    if SNAPSHOT_PATH.exists():
        return json.loads(SNAPSHOT_PATH.read_text(encoding="utf-8"))
    return {"branch": "main", "treePaths": [], "readme": "", "latestRelease": {}}


def build_prerender_screenshots(snap: dict) -> tuple[str, str]:
    branch = snap.get("branch", "main")
    paths = [
        p for p in snap.get("treePaths", [])
        if p.startswith("assets/Chess/") and p.lower().endswith((".jpg", ".jpeg", ".png", ".webp"))
    ]
    if not paths:
        paths = [f"assets/Chess/{name}" for name in KNOWN_SHOT_LABELS]

    order = list(KNOWN_SHOT_LABELS.keys())
    paths.sort(key=lambda p: (order.index(p.split("/")[-1]) if p.split("/")[-1] in order else 999, p))

    cards = ['<div class="gh-shot-grid" role="group" aria-label="Official Android application screenshots from GitHub">']
    for rel_path in paths:
        fname = rel_path.split("/")[-1]
        title, desc = KNOWN_SHOT_LABELS.get(fname, (fname.rsplit(".", 1)[0], "Official Nightfall Chess Android screenshot"))
        raw_url = f"https://raw.githubusercontent.com/lexxyxyforger/NIGHTFALL-CHESS/{branch}/{rel_path}"
        alt_text = html.escape(f"{title}: {desc}", quote=True)
        e_title = html.escape(title, quote=True)
        e_desc = html.escape(f"{desc} ({rel_path})", quote=True)
        e_img_alt = html.escape(f"{title} - Nightfall Chess Android screenshot", quote=True)
        cards.append(
            f'<button type="button" class="gh-shot-card" data-lightbox data-lb-kind="image" '
            f'data-lb-src="{html.escape(raw_url, quote=True)}" data-lb-alt="{alt_text}" '
            f'data-lb-title="{e_title}" data-lb-desc="{e_desc}">'
            f'<span class="gh-shot-card__media">'
            f'<img src="{html.escape(raw_url, quote=True)}" alt="{e_img_alt}" width="270" height="600" loading="lazy" decoding="async" data-gh-img>'
            f'</span>'
            f'<span class="gh-shot-card__meta">'
            f'<span class="gh-shot-card__title">{e_title}</span>'
            f'<span class="gh-shot-card__desc">{html.escape(desc)}</span>'
            f'</span></button>'
        )
    cards.append("</div>")
    return "\n".join(cards), f"{len(paths)} official captures"


def md_inline_safe(text: str, branch: str) -> str:
    clean = html.escape(text)
    clean = re.sub(r"`([^`]+)`", r'<code class="inline">\1</code>', clean)
    clean = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", clean)
    def repl_link(m: re.Match) -> str:
        label, href = m.group(1), html.unescape(m.group(2))
        if href.lower().startswith(("javascript:", "data:")):
            return label
        if not href.startswith(("http://", "https://", "#")):
            href = f"https://github.com/lexxyxyforger/NIGHTFALL-CHESS/blob/{branch}/{href.lstrip('./')}"
        return f'<a href="{html.escape(href, quote=True)}" target="_blank" rel="noopener noreferrer">{label}</a>'
    clean = re.sub(r"\[([^\]]+)\]\(([^)\s]+)\)", repl_link, clean)
    return clean


def build_prerender_docs_readme(snap: dict) -> str:
    """Render structured, crawler-friendly initial documentation HTML from README snapshot."""
    readme = snap.get("readme", "").strip()
    branch = snap.get("branch", "main")
    if not readme:
        return (
            '<p>Nightfall Chess is an offline-first Android chess application powered by Stockfish 17.1, '
            'featuring 113 AI opponents, 46,345 offline Lichess CC0 puzzles, 9 variants, 20 league tiers '
            'and local post-game analysis.</p>'
        )
    out = []
    in_list = False
    for raw_line in readme.splitlines():
        line = raw_line.strip()
        if not line or line.startswith(("<", "```", "---", "|")):
            if in_list:
                out.append("</ul>")
                in_list = False
            continue
        if line.startswith("# "):
            out.append(f"<h2>{md_inline_safe(line[2:].strip(), branch)}</h2>")
        elif line.startswith("## "):
            out.append(f"<h3>{md_inline_safe(line[3:].strip(), branch)}</h3>")
        elif line.startswith("### "):
            out.append(f"<h4>{md_inline_safe(line[4:].strip(), branch)}</h4>")
        elif line.startswith(("- ", "* ")):
            if not in_list:
                out.append("<ul>")
                in_list = True
            out.append(f"<li>{md_inline_safe(line[2:].strip(), branch)}</li>")
        else:
            if in_list:
                out.append("</ul>")
                in_list = False
            out.append(f"<p>{md_inline_safe(line, branch)}</p>")
        if len(out) >= 75:
            break
    if in_list:
        out.append("</ul>")
    return "\n".join(out)


def nav_tokens(key: str) -> dict[str, str]:
    tokens: dict[str, str] = {}
    for nav in NAV_KEYS:
        active = nav == key or (nav == "features" and key in FEATURE_GROUP)
        tokens["act_" + nav] = " is-active" if active else ""
        tokens["cur_" + nav] = ' aria-current="page"' if nav == key else ""
    tokens["cur_features_toggle"] = ""
    return tokens


def jsonld_for(page: dict, site_url: str, snap: dict) -> str:
    latest = snap.get("latestRelease", {}) if snap else {}
    apk_obj = latest.get("apk") or {}
    version = latest.get("tag") or LATEST_VERSION
    dl_url = apk_obj.get("browser_download_url") or APK_URL
    rel_url = latest.get("htmlUrl") or RELEASE_PAGE_URL
    pub_date = (latest.get("publishedAt") or LATEST_DATE_PUBLISHED)[:10]
    size_bytes = apk_obj.get("size")
    file_size = f"{size_bytes / 1_000_000:.1f}MB" if size_bytes else "71.3MB"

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
                    "downloadUrl": dl_url,
                    "releaseNotes": rel_url,
                    "softwareVersion": version,
                    "datePublished": pub_date,
                    "operatingSystem": "Android",
                    "applicationPlatform": "Android",
                    "applicationCategory": "GameApplication",
                    "applicationSubCategory": "Chess",
                    "fileSize": file_size,
                    "inLanguage": "en",
                    "isAccessibleForFree": True,
                    "license": "https://www.gnu.org/licenses/gpl-3.0.html",
                    "author": {"@id": site_url + "/#organization"},
                    "screenshot": [
                        "https://raw.githubusercontent.com/lexxyxyforger/NIGHTFALL-CHESS/main/assets/Chess/Lobby.jpg",
                        "https://raw.githubusercontent.com/lexxyxyforger/NIGHTFALL-CHESS/main/assets/Chess/gameplay.jpg",
                        site_url + "/assets/images/nf_hero_strategist.webp",
                    ],
                    "image": site_url + "/assets/images/og-cover.jpg",
                },
            ]
        )

    article = page.get("article")
    if article:
        out = page["out"]
        canonical = site_url + "/" + out
        graph.append(
            {
                "@type": "Article",
                "headline": article["headline"],
                "description": page["description"],
                "datePublished": article["datePublished"],
                "dateModified": article["dateModified"],
                "inLanguage": "en",
                "image": site_url + "/assets/images/og-cover.jpg",
                "mainEntityOfPage": {"@type": "WebPage", "@id": canonical},
                "author": {"@type": "Organization", "name": "Nightfall Chess Contributors", "url": REPO_URL},
                "publisher": {"@type": "Organization", "name": "Nightfall Chess Contributors", "url": REPO_URL},
                "isPartOf": {"@id": site_url + "/#website"},
            }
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


def build_page(page: dict, layout: dict[str, str], site_url: str, snap: dict) -> str:
    out = page["out"]
    key = page["nav"]
    root = "" if "/" not in out else "../"
    url_path = "/" if out == "index.html" else "/" + out
    canonical = site_url + url_path

    shots_html, shots_count = build_prerender_screenshots(snap)
    docs_readme_html = build_prerender_docs_readme(snap)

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
        "jsonld": jsonld_for(page, site_url, snap),
        "body_class": page.get("body_class", ""),
        "prerender_screenshots": shots_html,
        "prerender_screenshots_count": shots_count,
        "prerender_docs_readme": docs_readme_html,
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


def build_sitemap(site_url: str, snap: dict) -> str:
    lastmod = str(snap.get("syncedAt") or LASTMOD)[:10]
    seen: set[str] = set()
    lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ]
    for page in PAGES:
        if not page.get("sitemap", True) or page.get("robots", "").startswith("noindex"):
            continue
        out = page["out"]
        if not (ROOT / out).exists() and not (PAGES_SRC / page["src"]).exists():
            continue
        loc = site_url + ("/" if out == "index.html" else "/" + out)
        if loc in seen or "localhost" in loc or "127.0.0.1" in loc:
            continue
        seen.add(loc)
        lines += [
            "  <url>",
            f"    <loc>{xml_escape(loc)}</loc>",
            f"    <lastmod>{xml_escape(lastmod)}</lastmod>",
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
    parser.add_argument(
        "--sync-github",
        action="store_true",
        help="Refresh assets/data/github-snapshot.json from the live GitHub repository before building.",
    )
    args = parser.parse_args()

    site_url = args.site_url.strip().rstrip("/")
    if not site_url.startswith(("http://", "https://")):
        parser.error("--site-url must start with http:// or https://")

    snap = sync_github_snapshot() if args.sync_github else load_snapshot()

    layout = {
        name: read(LAYOUT / (("mobile-menu" if name == "mobile_menu" else name) + ".html"))
        for name in ("base", "icons", "header", "footer", "mobile_menu", "cta", "lightbox")
    }

    for page in PAGES:
        rendered = build_page(page, layout, site_url, snap)
        target = ROOT / page["out"]
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(rendered, encoding="utf-8")
        print(f"built {page['out']} ({len(rendered.encode('utf-8')):,} bytes)")

    (ROOT / "sitemap.xml").write_text(build_sitemap(site_url, snap), encoding="utf-8")
    (ROOT / "robots.txt").write_text(build_robots(site_url), encoding="utf-8")
    (ROOT / "site.webmanifest").write_text(build_manifest(), encoding="utf-8")
    print(f"site URL: {site_url}")
    print("built sitemap.xml, robots.txt, site.webmanifest")
    return 0


if __name__ == "__main__":
    sys.exit(main())
