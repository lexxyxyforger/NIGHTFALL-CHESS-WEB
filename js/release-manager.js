/* Nightfall Chess: release-manager.js
   Normalizes GitHub /releases and /releases/latest responses.
   Filters out drafts, separates prereleases from stable releases,
   locates the .apk asset, extracts SHA-256 digest, and handles missing APKs. */
(function () {
  'use strict';

  var NF = (window.NF = window.NF || {});

  function formatBytes(bytes) {
    var n = Number(bytes);
    if (!isFinite(n) || n <= 0) return 'Unknown size';
    var mb = (n / 1000000).toFixed(1) + ' MB';
    var mib = (n / (1024 * 1024)).toFixed(1) + ' MiB';
    return {
      shortLabel: mb,
      fullLabel: n.toLocaleString('en-US') + ' bytes · ' + mb + ' (' + mib + ')'
    };
  }

  function formatDate(iso) {
    if (!iso) return 'Unknown date';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return 'Unknown date';
    return d.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC'
    });
  }

  function findApkAsset(assets) {
    if (!Array.isArray(assets)) return null;
    for (var i = 0; i < assets.length; i += 1) {
      var asset = assets[i];
      if (!asset || typeof asset !== 'object') continue;
      var name = String(asset.name || '');
      var type = String(asset.content_type || '');
      if (
        /\.apk$/i.test(name) ||
        type === 'application/vnd.android.package-archive'
      ) {
        var dl = NF.github.safeUrl(asset.browser_download_url, '');
        if (!dl) continue;
        var sizeInfo = formatBytes(asset.size);
        var sha = '';
        if (typeof asset.digest === 'string' && asset.digest.indexOf('sha256:') === 0) {
          sha = asset.digest.slice(7).trim();
        }
        return {
          name: name || 'app-release.apk',
          sizeBytes: Number(asset.size) || 0,
          sizeShort: typeof sizeInfo === 'object' ? sizeInfo.shortLabel : sizeInfo,
          sizeFull: typeof sizeInfo === 'object' ? sizeInfo.fullLabel : sizeInfo,
          downloadUrl: dl,
          sha256: /^[a-f0-9]{64}$/i.test(sha) ? sha.toLowerCase() : '',
          updatedAt: asset.updated_at || null
        };
      }
    }
    return null;
  }

  function normalizeRelease(raw) {
    if (!raw || typeof raw !== 'object' || raw.draft === true) return null;
    var tagName = String(raw.tag_name || '').trim();
    var name = String(raw.name || tagName || 'Release').trim();
    var htmlUrl = NF.github.safeUrl(raw.html_url, NF.github.RELEASES_URL);
    var apk = findApkAsset(raw.assets);
    return {
      id: raw.id || tagName || name,
      tagName: tagName,
      versionLabel: tagName ? (tagName.charAt(0).toLowerCase() === 'v' ? tagName : 'v' + tagName) : name,
      name: name,
      body: typeof raw.body === 'string' ? raw.body.trim() : '',
      publishedAt: raw.published_at || raw.created_at || null,
      publishedLabel: formatDate(raw.published_at || raw.created_at),
      prerelease: Boolean(raw.prerelease),
      draft: Boolean(raw.draft),
      htmlUrl: htmlUrl,
      apk: apk,
      hasApk: Boolean(apk && apk.downloadUrl)
    };
  }

  function buildReleaseModel(latestRaw, allRaw) {
    var list = Array.isArray(allRaw) ? allRaw : [];
    var normalized = list
      .map(normalizeRelease)
      .filter(function (item) { return Boolean(item); });

    normalized.sort(function (a, b) {
      var ta = a.publishedAt ? Date.parse(a.publishedAt) : 0;
      var tb = b.publishedAt ? Date.parse(b.publishedAt) : 0;
      return tb - ta;
    });

    var stable = normalized.filter(function (r) { return !r.prerelease; });
    var prereleases = normalized.filter(function (r) { return r.prerelease; });

    var latestFromEndpoint = normalizeRelease(latestRaw);
    var latestStable = (latestFromEndpoint && !latestFromEndpoint.prerelease)
      ? latestFromEndpoint
      : (stable[0] || null);

    var previousStable = latestStable
      ? stable.filter(function (r) { return r.tagName !== latestStable.tagName; })
      : stable.slice(1);

    return {
      latestStable: latestStable,
      stable: stable,
      previousStable: previousStable,
      prereleases: prereleases,
      allPublic: normalized,
      hasAnyRelease: normalized.length > 0
    };
  }

  NF.releases = {
    formatBytes: formatBytes,
    formatDate: formatDate,
    normalizeRelease: normalizeRelease,
    buildReleaseModel: buildReleaseModel
  };
})();
