/* Nightfall Chess: github-api.js
   Public GitHub REST API + raw content client for lexxyxyforger/NIGHTFALL-CHESS.
   Supports recursive git tree discovery, conditional ETag/Last-Modified
   requests on api.github.com, zero credentials, and stale-cache fallback. */
(function () {
  'use strict';

  var NF = (window.NF = window.NF || {});
  var REPO_OWNER = 'lexxyxyforger';
  var REPO_NAME = 'NIGHTFALL-CHESS';
  var API_BASE = 'https://api.github.com/repos/' + REPO_OWNER + '/' + REPO_NAME;
  var RAW_BASE = 'https://raw.githubusercontent.com/' + REPO_OWNER + '/' + REPO_NAME;

  function safeUrl(url, fallback) {
    if (typeof url !== 'string' || !url.trim()) return fallback || '';
    try {
      var parsed = new URL(url.trim(), window.location.origin);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.href;
      }
    } catch (e) {
      return fallback || '';
    }
    return fallback || '';
  }

  function encodeRepoPath(repoPath) {
    return String(repoPath || '')
      .replace(/^\/+/, '')
      .split('/')
      .map(function (seg) { return encodeURIComponent(seg); })
      .join('/');
  }

  function rawFileUrl(branch, repoPath) {
    var cleanBranch = (typeof branch === 'string' && /^[A-Za-z0-9._/-]+$/.test(branch))
      ? branch
      : 'main';
    return RAW_BASE + '/' + encodeRepoPath(cleanBranch) + '/' + encodeRepoPath(repoPath);
  }

  function blobPageUrl(branch, repoPath) {
    var cleanBranch = (typeof branch === 'string' && /^[A-Za-z0-9._/-]+$/.test(branch))
      ? branch
      : 'main';
    return 'https://github.com/' + REPO_OWNER + '/' + REPO_NAME + '/blob/' +
      encodeRepoPath(cleanBranch) + '/' + encodeRepoPath(repoPath);
  }

  function extractHeaders(res) {
    return {
      etag: res.headers.get('ETag') || null,
      lastModified: res.headers.get('Last-Modified') || null,
      rateRemaining: res.headers.get('X-RateLimit-Remaining'),
      rateReset: res.headers.get('X-RateLimit-Reset')
    };
  }

  function fetchWithCache(cacheKey, url, options) {
    var opts = options || {};
    var force = Boolean(opts.force);
    var useConditional = opts.conditional !== false;
    var ttlMs = typeof opts.ttlMs === 'number' ? opts.ttlMs : NF.cache.DEFAULT_TTL_MS;
    var cached = NF.cache.get(cacheKey);

    if (!force && cached && NF.cache.isFresh(cached, ttlMs)) {
      return Promise.resolve({
        data: cached.data,
        source: 'cache',
        fetchedAt: cached.fetchedAt,
        rateRemaining: null
      });
    }

    var headers = {};
    if (opts.accept) headers.Accept = opts.accept;
    if (useConditional && cached) {
      if (cached.etag) headers['If-None-Match'] = cached.etag;
      else if (cached.lastModified) headers['If-Modified-Since'] = cached.lastModified;
    }

    var fetchOpts = { method: 'GET' };
    if (Object.keys(headers).length) fetchOpts.headers = headers;

    return window.fetch(url, fetchOpts)
      .then(function (res) {
        var hdrs = extractHeaders(res);
        if (hdrs.rateRemaining !== null) {
          NF.cache.writeMeta({
            rateRemaining: Number(hdrs.rateRemaining),
            rateReset: hdrs.rateReset ? Number(hdrs.rateReset) : null
          });
        }

        if (res.status === 304 && cached) {
          var renewed = NF.cache.touch(cacheKey, hdrs);
          return {
            data: renewed.data,
            source: 'not-modified',
            fetchedAt: renewed.fetchedAt,
            rateRemaining: hdrs.rateRemaining !== null ? Number(hdrs.rateRemaining) : null
          };
        }

        if (!res.ok) {
          var err = new Error('GitHub HTTP ' + res.status);
          err.status = res.status;
          throw err;
        }

        var reader = opts.rawText ? res.text() : res.json();
        return reader.then(function (payload) {
          var stored = NF.cache.set(cacheKey, payload, hdrs);
          return {
            data: payload,
            source: 'live',
            fetchedAt: stored.fetchedAt,
            rateRemaining: hdrs.rateRemaining !== null ? Number(hdrs.rateRemaining) : null
          };
        });
      })
      .catch(function (err) {
        if (cached && cached.data) {
          return {
            data: cached.data,
            source: 'stale-cache',
            fetchedAt: cached.fetchedAt,
            error: err.message
          };
        }
        throw err;
      });
  }

  function fetchRepo(opts) {
    return fetchWithCache('repo', API_BASE, Object.assign({ accept: 'application/vnd.github+json' }, opts));
  }

  function fetchTree(defaultBranch, opts) {
    var branch = (typeof defaultBranch === 'string' && /^[A-Za-z0-9._/-]+$/.test(defaultBranch))
      ? defaultBranch
      : 'main';
    var url = API_BASE + '/git/trees/' + encodeURIComponent(branch) + '?recursive=1';
    return fetchWithCache('tree_' + branch, url, Object.assign({ accept: 'application/vnd.github+json' }, opts));
  }

  function fetchLatestRelease(opts) {
    return fetchWithCache('release_latest', API_BASE + '/releases/latest', Object.assign({ accept: 'application/vnd.github+json' }, opts));
  }

  function fetchReleases(opts) {
    return fetchWithCache('releases_all', API_BASE + '/releases', Object.assign({ accept: 'application/vnd.github+json' }, opts));
  }

  function fetchRawFile(branch, repoPath, opts) {
    var url = rawFileUrl(branch, repoPath);
    var key = 'raw_' + branch + '_' + repoPath;
    /* Simple GET on raw.githubusercontent.com avoids CORS preflight and API rate quota */
    return fetchWithCache(key, url, Object.assign({
      rawText: true,
      conditional: false
    }, opts));
  }

  function fetchReadme(defaultBranch, opts) {
    var branch = (typeof defaultBranch === 'string' && /^[A-Za-z0-9._/-]+$/.test(defaultBranch))
      ? defaultBranch
      : 'main';
    return fetchRawFile(branch, 'README.md', opts).catch(function () {
      return fetchWithCache('readme_api', API_BASE + '/readme', Object.assign({
        rawText: true,
        accept: 'application/vnd.github.raw+json'
      }, opts));
    });
  }

  function fetchLocalSiteData() {
    var url = NF.root() + 'site-data.json';
    return window.fetch(url, { method: 'GET' }).then(function (res) {
      if (!res.ok) throw new Error('site-data.json HTTP ' + res.status);
      return res.json();
    });
  }

  function fetchLocalReleaseData() {
    var url = NF.root() + 'assets/data/release.json';
    return window.fetch(url, { method: 'GET' }).then(function (res) {
      if (!res.ok) throw new Error('release.json HTTP ' + res.status);
      return res.json();
    });
  }

  function fetchLocalSnapshot() {
    var url = NF.root() + 'assets/data/github-snapshot.json';
    return window.fetch(url, { method: 'GET' }).then(function (res) {
      if (!res.ok) throw new Error('github-snapshot.json HTTP ' + res.status);
      return res.json();
    });
  }

  NF.github = {
    REPO_OWNER: REPO_OWNER,
    REPO_NAME: REPO_NAME,
    REPO_URL: 'https://github.com/' + REPO_OWNER + '/' + REPO_NAME,
    RELEASES_URL: 'https://github.com/' + REPO_OWNER + '/' + REPO_NAME + '/releases',
    API_BASE: API_BASE,
    RAW_BASE: RAW_BASE,
    safeUrl: safeUrl,
    rawFileUrl: rawFileUrl,
    blobPageUrl: blobPageUrl,
    fetchRepo: fetchRepo,
    fetchTree: fetchTree,
    fetchLatestRelease: fetchLatestRelease,
    fetchReleases: fetchReleases,
    fetchRawFile: fetchRawFile,
    fetchReadme: fetchReadme,
    fetchLocalSiteData: fetchLocalSiteData,
    fetchLocalReleaseData: fetchLocalReleaseData,
    fetchLocalSnapshot: fetchLocalSnapshot
  };
})();
