/* Nightfall Chess: asset-manager.js
   Discovers Markdown documents and image/media assets directly from the
   GitHub recursive tree without eagerly fetching image bytes. */
(function () {
  'use strict';

  var NF = (window.NF = window.NF || {});
  var IMAGE_EXT_RX = /\.(png|jpe?g|webp|svg|gif)$/i;
  var MD_EXT_RX = /\.(md|markdown)$/i;

  function resolveRelativePath(baseFilePath, relTarget) {
    var clean = String(relTarget || '').trim();
    if (!clean) return '';
    if (/^https?:\/\//i.test(clean) || /^mailto:/i.test(clean) || clean.charAt(0) === '#') {
      return clean;
    }

    var hashIdx = clean.indexOf('#');
    var queryIdx = clean.indexOf('?');
    var cutIdx = clean.length;
    if (hashIdx !== -1) cutIdx = Math.min(cutIdx, hashIdx);
    if (queryIdx !== -1) cutIdx = Math.min(cutIdx, queryIdx);
    var suffix = clean.slice(cutIdx);
    var rawPath = clean.slice(0, cutIdx);

    if (rawPath.charAt(0) === '/') {
      rawPath = rawPath.slice(1);
    } else {
      var baseParts = String(baseFilePath || '').split('/');
      baseParts.pop(); /* remove filename to get directory */
      var relParts = rawPath.split('/');
      for (var i = 0; i < relParts.length; i += 1) {
        var seg = relParts[i];
        if (!seg || seg === '.') continue;
        if (seg === '..') {
          if (baseParts.length) baseParts.pop();
        } else {
          baseParts.push(seg);
        }
      }
      rawPath = baseParts.join('/');
    }
    return rawPath + suffix;
  }

  function humanTitleFromFilename(path) {
    var file = String(path || '').split('/').pop() || '';
    var stem = file.replace(MD_EXT_RX, '').replace(IMAGE_EXT_RX, '');
    if (stem.toUpperCase() === 'README') return 'README Overview';
    return stem
      .replace(/[_-]+/g, ' ')
      .replace(/\b\w/g, function (c) { return c.toUpperCase(); })
      .trim();
  }

  function categorizeDoc(path) {
    var lower = String(path || '').toLowerCase();
    if (lower === 'readme.md' || lower.indexOf('docs/') === 0) {
      if (/architecture|build|install/.test(lower)) return 'Architecture & Setup';
      if (/feature|asset|screenshot|third_party/.test(lower)) return 'Core Reference';
      if (/release/.test(lower)) return 'Releases & Changelogs';
      return 'Core Documentation';
    }
    if (/changelog|release|update/.test(lower)) return 'Releases & Changelogs';
    if (/design|theme|piece|event|chess_pass|settings/.test(lower)) return 'Design & Systems';
    if (/anti-slop\//.test(lower)) return 'Quality Audits';
    return 'Project Audits & Specs';
  }

  function docPriority(path) {
    var order = [
      'README.md',
      'docs/FEATURES.md',
      'docs/INSTALLATION.md',
      'docs/SCREENSHOTS.md',
      'docs/ARCHITECTURE.md',
      'docs/RELEASE_HISTORY.md',
      'docs/ASSET_CATALOG.md',
      'docs/BUILD_GUIDE.md',
      'docs/THIRD_PARTY_ASSETS.md',
      'CHANGELOG.md',
      'THIRD_PARTY_NOTICES.md'
    ];
    var idx = order.indexOf(path);
    return idx !== -1 ? idx : 100;
  }

  function categorizeImage(path) {
    var lower = String(path || '').toLowerCase();
    if (lower.indexOf('assets/chess/') === 0 || /screenshot/.test(lower)) {
      return 'screenshot';
    }
    if (/nf_crest|nf_hero|nf_emblem/.test(lower)) {
      return 'brand';
    }
    if (/piece_/.test(lower) || lower.indexOf('/pieces/') !== -1) {
      return 'piece';
    }
    if (/diagram|arch|flow/.test(lower) || /\.svg$/i.test(lower)) {
      return 'diagram';
    }
    return 'media';
  }

  function prettyScreenLabel(path) {
    var file = String(path || '').split('/').pop().replace(IMAGE_EXT_RX, '');
    var map = {
      'Lobby': { title: 'Home Dashboard', desc: 'Player summary, local ratings, quick play launch and recent match review.' },
      'Play': { title: 'Play Chess Hub', desc: 'Match setup with vs AI & Anime, 2P Local, Variants & Odds, time controls and bot packs.' },
      'gameplay': { title: 'Live Ranked Match', desc: 'In-game board, clocks, move list and live controls.' },
      'ranked': { title: 'Ranked Arena', desc: '20-tier offline league progression and daily ranked challenges.' },
      'matchmaking': { title: 'Offline Matchmaking', desc: 'Calibrated offline matchmaking search pairing local rating against AI opponents.' },
      'profile': { title: 'Player Profile', desc: 'Ratings, local progression stats, badges and customization entry points.' },
      'Events': { title: 'Events Hub (PHANTOM ASCENSION)', desc: 'Offline seasonal events, missions, rewards vault and Chess Pass.' },
      'Sidebar2': { title: 'Navigation Drawer (Top)', desc: 'Primary navigation drawer accessing Play, Puzzles, Training and Ranked screens.' }
    };
    if (map[file]) return map[file];
    if (/Screenshot_/i.test(file)) {
      return { title: 'Navigation Drawer (Lower)', desc: 'Lower navigation drawer links for Settings, Update Center and About.' };
    }
    return {
      title: humanTitleFromFilename(path),
      desc: 'Captured application screen from ' + path
    };
  }

  function indexTree(treeResponse, branch) {
    var rawTree = (treeResponse && Array.isArray(treeResponse.tree)) ? treeResponse.tree : [];
    var docs = [];
    var images = [];
    var imageMap = {};

    rawTree.forEach(function (entry) {
      if (!entry || entry.type !== 'blob' || !entry.path) return;
      var path = String(entry.path);
      if (MD_EXT_RX.test(path)) {
        docs.push({
          path: path,
          title: humanTitleFromFilename(path),
          category: categorizeDoc(path),
          priority: docPriority(path),
          size: Number(entry.size) || 0,
          rawUrl: NF.github.rawFileUrl(branch, path),
          blobUrl: NF.github.blobPageUrl(branch, path)
        });
      } else if (IMAGE_EXT_RX.test(path)) {
        var cat = categorizeImage(path);
        var info = cat === 'screenshot' ? prettyScreenLabel(path) : { title: humanTitleFromFilename(path), desc: path };
        var imgObj = {
          path: path,
          category: cat,
          title: info.title,
          desc: info.desc,
          size: Number(entry.size) || 0,
          rawUrl: NF.github.rawFileUrl(branch, path),
          blobUrl: NF.github.blobPageUrl(branch, path)
        };
        images.push(imgObj);
        imageMap[path] = imgObj;
      }
    });

    docs.sort(function (a, b) {
      if (a.priority !== b.priority) return a.priority - b.priority;
      return a.path.localeCompare(b.path);
    });

    return {
      branch: branch || 'main',
      truncated: Boolean(treeResponse && treeResponse.truncated),
      docs: docs,
      images: images,
      imageMap: imageMap,
      screenshots: images.filter(function (im) { return im.category === 'screenshot'; }),
      brandArt: images.filter(function (im) { return im.category === 'brand'; }),
      pieces: images.filter(function (im) { return im.category === 'piece'; }),
      diagrams: images.filter(function (im) { return im.category === 'diagram'; })
    };
  }

  function resolveMarkdownImageUrl(docPath, rawSrc, branch, imageMap) {
    var src = String(rawSrc || '').trim();
    if (!src) return '';
    if (/^https?:\/\//i.test(src)) {
      return NF.github.safeUrl(src, '');
    }
    if (/^(javascript|data|vbscript):/i.test(src)) return '';
    var resolved = resolveRelativePath(docPath, src).split('#')[0].split('?')[0];
    if (imageMap && imageMap[resolved]) {
      return imageMap[resolved].rawUrl;
    }
    return NF.github.rawFileUrl(branch || 'main', resolved);
  }

  NF.assets = {
    resolveRelativePath: resolveRelativePath,
    humanTitleFromFilename: humanTitleFromFilename,
    indexTree: indexTree,
    resolveMarkdownImageUrl: resolveMarkdownImageUrl
  };
})();
