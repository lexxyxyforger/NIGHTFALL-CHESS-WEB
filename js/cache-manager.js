/* Nightfall Chess: cache-manager.js
   Persistent localStorage cache with TTL, ETag / Last-Modified tracking,
   graceful stale-cache fallback, and rate-limit bookkeeping. */
(function () {
  'use strict';

  var NF = (window.NF = window.NF || {});
  var PREFIX = 'nf_gh_cache_v1:';
  var META_KEY = 'nf_gh_sync_meta_v1';
  var DEFAULT_TTL_MS = 15 * 60 * 1000; /* 15 minutes */

  function hasStorage() {
    try {
      var testKey = PREFIX + '__probe__';
      window.localStorage.setItem(testKey, '1');
      window.localStorage.removeItem(testKey);
      return true;
    } catch (e) {
      return false;
    }
  }

  var storageOk = hasStorage();
  var memoryStore = {};

  function readRaw(key) {
    var full = PREFIX + key;
    if (storageOk) {
      try {
        var raw = window.localStorage.getItem(full);
        return raw ? JSON.parse(raw) : null;
      } catch (e) {
        return null;
      }
    }
    return memoryStore[full] || null;
  }

  function writeRaw(key, value) {
    var full = PREFIX + key;
    if (storageOk) {
      try {
        window.localStorage.setItem(full, JSON.stringify(value));
      } catch (e) {
        memoryStore[full] = value;
      }
    } else {
      memoryStore[full] = value;
    }
  }

  function get(key) {
    var entry = readRaw(key);
    if (!entry || typeof entry !== 'object') return null;
    return entry;
  }

  function isFresh(entry, ttlMs) {
    if (!entry || !entry.fetchedAt) return false;
    var limit = typeof ttlMs === 'number' ? ttlMs : DEFAULT_TTL_MS;
    return Date.now() - Number(entry.fetchedAt) < limit;
  }

  function set(key, data, headers) {
    var hdrs = headers || {};
    var now = Date.now();
    var entry = {
      data: data,
      etag: hdrs.etag || null,
      lastModified: hdrs.lastModified || null,
      fetchedAt: now
    };
    writeRaw(key, entry);
    return entry;
  }

  function touch(key, headers) {
    var existing = get(key);
    if (!existing) return null;
    var hdrs = headers || {};
    existing.fetchedAt = Date.now();
    if (hdrs.etag) existing.etag = hdrs.etag;
    if (hdrs.lastModified) existing.lastModified = hdrs.lastModified;
    writeRaw(key, existing);
    return existing;
  }

  function readMeta() {
    if (storageOk) {
      try {
        var raw = window.localStorage.getItem(META_KEY);
        return raw ? JSON.parse(raw) : {};
      } catch (e) {
        return {};
      }
    }
    return memoryStore[META_KEY] || {};
  }

  function writeMeta(patch) {
    var current = readMeta();
    var next = Object.assign({}, current, patch || {});
    if (storageOk) {
      try {
        window.localStorage.setItem(META_KEY, JSON.stringify(next));
      } catch (e) {
        memoryStore[META_KEY] = next;
      }
    } else {
      memoryStore[META_KEY] = next;
    }
    return next;
  }

  function clear() {
    if (storageOk) {
      try {
        var keys = [];
        for (var i = 0; i < window.localStorage.length; i += 1) {
          var k = window.localStorage.key(i);
          if (k && k.indexOf(PREFIX) === 0) keys.push(k);
        }
        keys.forEach(function (k) { window.localStorage.removeItem(k); });
        window.localStorage.removeItem(META_KEY);
      } catch (e) {
        /* ignore */
      }
    }
    memoryStore = {};
  }

  NF.cache = {
    DEFAULT_TTL_MS: DEFAULT_TTL_MS,
    get: get,
    set: set,
    touch: touch,
    isFresh: isFresh,
    readMeta: readMeta,
    writeMeta: writeMeta,
    clear: clear
  };
})();
