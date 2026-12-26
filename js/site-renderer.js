/* Nightfall Chess: site-renderer.js
   Central GitHub synchronization orchestrator:
   - Fetches repo metadata, recursive tree (docs + media), releases, and README
   - Hydrates Home, Features, Download, Updates, About, and real Screenshot Gallery
   - Broadcasts sync state via `nf:github-synced` for Documentation Center */
(function () {
  'use strict';

  var NF = (window.NF = window.NF || {});
  var PERIODIC_CHECK_MS = 15 * 60 * 1000;
  var state = {
    syncing: false,
    repo: null,
    releases: null,
    assetIndex: null,
    siteData: null,
    parsedReadme: null,
    sourceLabel: 'cached',
    lastSyncedAt: null,
    error: null
  };

  function formatRelativeSync(ts) {
    if (!ts) return 'Not yet synced';
    var d = new Date(ts);
    if (isNaN(d.getTime())) return 'Recently synced';
    return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) + ' · ' +
      d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }

  function setTextAll(selector, value) {
    if (value === undefined || value === null || value === '') return;
    Array.prototype.forEach.call(document.querySelectorAll(selector), function (el) {
      el.textContent = String(value);
    });
  }

  function updateSyncBars() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-gh-sync-bar]'), function (bar) {
      var dot = bar.querySelector('[data-gh-sync-dot]');
      var label = bar.querySelector('[data-gh-sync-status]');
      var timeEl = bar.querySelector('[data-gh-sync-time]');
      var btn = bar.querySelector('[data-gh-refresh]');

      bar.setAttribute('data-sync-state', state.syncing ? 'loading' : (state.error ? 'fallback' : 'ready'));
      if (dot) {
        dot.classList.toggle('is-syncing', state.syncing);
        dot.classList.toggle('is-error', Boolean(state.error));
      }
      if (btn) {
        btn.disabled = state.syncing;
        btn.setAttribute('aria-busy', state.syncing ? 'true' : 'false');
      }
      if (label) {
        if (state.syncing) label.textContent = 'Syncing with GitHub…';
        else if (state.error) label.textContent = 'Offline fallback (' + state.error + ')';
        else if (state.sourceLabel === 'live') label.textContent = 'Synced live from GitHub';
        else if (state.sourceLabel === 'not-modified') label.textContent = 'GitHub up to date (304)';
        else if (state.sourceLabel === 'stale-cache') label.textContent = 'Cached data (GitHub unavailable)';
        else label.textContent = 'Cached GitHub data';
      }
      if (timeEl) {
        timeEl.textContent = state.lastSyncedAt ? 'Last synced: ' + formatRelativeSync(state.lastSyncedAt) : '';
      }
    });
  }

  function updateApkLinks(latest) {
    var links = document.querySelectorAll('[data-apk-link]');
    var hasApk = Boolean(latest && latest.hasApk && latest.apk && latest.apk.downloadUrl);
    var releasePage = (latest && latest.htmlUrl) || NF.github.RELEASES_URL;

    if (latest) {
      NF.release = Object.assign({}, NF.release || {}, {
        tag: latest.tagName,
        title: latest.name,
        publishedAt: latest.publishedAt,
        fileName: hasApk ? latest.apk.name : '',
        sizeBytes: hasApk ? latest.apk.sizeBytes : 0,
        sizeLabel: hasApk ? latest.apk.sizeFull : 'Unavailable',
        sha256: (hasApk && latest.apk.sha256) || (NF.release && NF.release.sha256) || '',
        downloadUrl: hasApk ? latest.apk.downloadUrl : '',
        releasePageUrl: releasePage,
        hasApk: hasApk
      });
    }

    Array.prototype.forEach.call(links, function (link) {
      if (hasApk) {
        link.setAttribute('href', latest.apk.downloadUrl);
        link.removeAttribute('aria-disabled');
        link.classList.remove('is-disabled');
        link.title = 'Download ' + latest.apk.name + ' (' + latest.apk.sizeShort + ')';
        var labelSpan = link.querySelector('[data-apk-btn-label]');
        if (labelSpan) {
          var prefix = labelSpan.getAttribute('data-prefix') || 'Download APK';
          labelSpan.textContent = prefix + ' (' + latest.apk.sizeShort + ')';
        }
      } else if (latest) {
        link.setAttribute('href', releasePage);
        link.setAttribute('aria-disabled', 'true');
        link.classList.add('is-disabled');
        link.title = 'No APK asset attached to this release';
        var lbl = link.querySelector('[data-apk-btn-label]');
        if (lbl) lbl.textContent = 'APK Unavailable - View Releases';
      }
    });

    Array.prototype.forEach.call(document.querySelectorAll('[data-gh-apk-availability]'), function (note) {
      if (latest && !hasApk) {
        note.hidden = false;
        note.innerHTML =
          'No APK asset is attached to release <strong>' +
          NF.features.escapeHtml(latest.tagName || latest.name) +
          '</strong>. <a href="' +
          NF.features.escapeHtml(releasePage) +
          '" target="_blank" rel="noopener noreferrer">Open official GitHub Releases</a>.';
      } else {
        note.hidden = true;
      }
    });

    Array.prototype.forEach.call(document.querySelectorAll('[data-gh-release-link]'), function (a) {
      a.setAttribute('href', releasePage);
    });
  }

  function renderScreenshotGallery(assetIndex) {
    var host = document.querySelector('[data-gh-screenshots-gallery]');
    var countBadge = document.querySelector('[data-gh-screenshots-count]');
    if (!host) return;
    if (!assetIndex) {
      if (host.querySelector('.gh-shot-card')) return;
      return;
    }

    var screenshots = Array.isArray(assetIndex.screenshots) ? assetIndex.screenshots : [];
    if (countBadge) {
      countBadge.textContent = screenshots.length
        ? screenshots.length + ' official captures'
        : 'Awaiting captures';
    }

    host.innerHTML = '';
    if (!screenshots.length) {
      var empty = document.createElement('div');
      empty.className = 'callout';
      empty.innerHTML =
        '<svg class="icon" aria-hidden="true"><use href="#i-info"></use></svg>' +
        '<div><p><strong>Official Android captures unavailable right now.</strong> Browse <a href="' +
        NF.root() + 'pages/docs.html?doc=docs%2FSCREENSHOTS.md">SCREENSHOTS.md in Documentation</a> or view the <a href="' +
        NF.github.REPO_URL + '" target="_blank" rel="noopener noreferrer">GitHub repository</a>.</p></div>';
      host.appendChild(empty);
      return;
    }

    var grid = document.createElement('div');
    grid.className = 'gh-shot-grid';
    grid.setAttribute('role', 'group');
    grid.setAttribute('aria-label', 'Official Android application screenshots from GitHub');

    screenshots.forEach(function (shot) {
      var card = document.createElement('button');
      card.type = 'button';
      card.className = 'gh-shot-card';
      card.setAttribute('data-lightbox', '');
      card.setAttribute('data-lb-kind', 'image');
      card.setAttribute('data-lb-src', shot.rawUrl);
      card.setAttribute('data-lb-alt', shot.title + ': ' + shot.desc);
      card.setAttribute('data-lb-title', shot.title);
      card.setAttribute('data-lb-desc', shot.desc + ' (' + shot.path + ')');

      var media = document.createElement('span');
      media.className = 'gh-shot-card__media';
      var img = document.createElement('img');
      img.src = shot.rawUrl;
      img.alt = shot.title + ' - Nightfall Chess Android screenshot';
      img.width = 270;
      img.height = 600;
      img.loading = 'lazy';
      img.decoding = 'async';
      img.setAttribute('data-gh-img', '');
      media.appendChild(img);

      var meta = document.createElement('span');
      meta.className = 'gh-shot-card__meta';
      meta.innerHTML =
        '<span class="gh-shot-card__title">' + NF.features.escapeHtml(shot.title) + '</span>' +
        '<span class="gh-shot-card__desc">' + NF.features.escapeHtml(shot.desc) + '</span>';

      card.appendChild(media);
      card.appendChild(meta);
      grid.appendChild(card);
    });

    host.appendChild(grid);
    if (NF.markdown) NF.markdown.wireImageFallbacks(host);
    if (NF.refreshLightbox) NF.refreshLightbox();
  }

  function renderHomeFeatures(parsed) {
    var host = document.querySelector('[data-gh-home-features]');
    if (!host || !parsed || !Array.isArray(parsed.featureGroups) || !parsed.featureGroups.length) return;

    var iconIds = ['i-zap', 'i-grid', 'i-bot', 'i-trophy', 'i-puzzle', 'i-cpu', 'i-layers', 'i-shield'];
    host.innerHTML = '';
    parsed.featureGroups.slice(0, 6).forEach(function (group, idx) {
      var card = document.createElement('article');
      card.className = 'card card--hover feature-card';

      var iconWrap = document.createElement('span');
      iconWrap.className = 'card__icon' + (idx % 3 === 2 ? ' card__icon--violet' : idx % 3 === 1 ? ' card__icon--amber' : '');
      iconWrap.setAttribute('aria-hidden', 'true');
      iconWrap.innerHTML = '<svg class="icon"><use href="#' + (iconIds[idx] || 'i-layers') + '"></use></svg>';
      card.appendChild(iconWrap);

      var h3 = document.createElement('h3');
      h3.className = 'card__title';
      h3.textContent = group.title;
      card.appendChild(h3);

      var list = document.createElement('ul');
      list.className = 'dot-list card__text';
      group.items.slice(0, 3).forEach(function (item) {
        var li = document.createElement('li');
        var label = item.name && item.name !== group.title ? '<strong>' + NF.features.escapeHtml(item.name) + ':</strong> ' : '';
        li.innerHTML = label + NF.features.escapeHtml(item.details.slice(0, 115) + (item.details.length > 115 ? '…' : ''));
        list.appendChild(li);
      });
      card.appendChild(list);

      var meta = document.createElement('p');
      meta.className = 'card__meta';
      meta.textContent = group.items.length + ' documented items · ' + group.status;
      card.appendChild(meta);

      var link = document.createElement('a');
      link.className = 'card__link';
      link.href = NF.root() + 'pages/features.html#' + encodeURIComponent(group.id);
      link.innerHTML = 'Explore ' + NF.features.escapeHtml(group.title) +
        ' <svg class="icon" aria-hidden="true"><use href="#i-arrow-right"></use></svg>';
      card.appendChild(link);

      host.appendChild(card);
    });
  }

  function renderFeaturesPage(parsed) {
    var groupsHost = document.querySelector('[data-gh-readme-features]');
    if (groupsHost && parsed && Array.isArray(parsed.featureGroups) && parsed.featureGroups.length) {
      groupsHost.innerHTML = '';
      parsed.featureGroups.forEach(function (group) {
        var panel = document.createElement('article');
        panel.className = 'panel gh-feature-group';
        panel.id = group.id;

        var head = document.createElement('div');
        head.className = 'panel__head';
        head.innerHTML =
          '<h3 class="panel__title">' + NF.features.escapeHtml(group.title) + '</h3>' +
          '<span class="pill pill--green">' + NF.features.escapeHtml(group.status) + '</span>';
        panel.appendChild(head);

        var wrap = document.createElement('div');
        wrap.className = 'table-wrap';
        var table = document.createElement('table');
        table.className = 'data-table';
        table.innerHTML = '<thead><tr><th scope="col">Feature</th><th scope="col">Status</th><th scope="col">Details</th></tr></thead><tbody></tbody>';
        var tbody = table.querySelector('tbody');
        group.items.forEach(function (item) {
          var tr = document.createElement('tr');
          tr.innerHTML =
            '<td><strong>' + NF.features.escapeHtml(item.name) + '</strong></td>' +
            '<td><span class="pill pill--green">' + NF.features.escapeHtml(item.status) + '</span></td>' +
            '<td>' + NF.features.escapeHtml(item.details) + '</td>';
          tbody.appendChild(tr);
        });
        wrap.appendChild(table);
        panel.appendChild(wrap);
        groupsHost.appendChild(panel);
      });
    }

    var techHost = document.querySelector('[data-gh-tech-stack]');
    if (techHost && parsed && Array.isArray(parsed.techStack) && parsed.techStack.length) {
      techHost.innerHTML = '';
      parsed.techStack.forEach(function (row) {
        var tr = document.createElement('tr');
        tr.innerHTML =
          '<td><strong>' + NF.features.escapeHtml(row.layer) + '</strong></td>' +
          '<td>' + NF.features.escapeHtml(row.technology) + '</td>' +
          '<td>' + NF.features.escapeHtml(row.details) + '</td>';
        techHost.appendChild(tr);
      });
    }
  }

  function buildReleaseCard(rel, isLatestStable) {
    var article = document.createElement('article');
    article.className = 'release';

    var head = document.createElement('div');
    head.className = 'release__head';

    var left = document.createElement('div');
    var eyebrow = document.createElement('div');
    eyebrow.className = 'release__eyebrow';
    if (isLatestStable) eyebrow.innerHTML += '<span class="pill pill--green">Latest stable</span>';
    if (rel.prerelease) eyebrow.innerHTML += '<span class="pill pill--amber">Pre-release</span>';
    if (rel.tagName) eyebrow.innerHTML += '<span class="pill">Tag ' + NF.features.escapeHtml(rel.tagName) + '</span>';
    left.appendChild(eyebrow);

    var h3 = document.createElement('h3');
    h3.className = 'release__version';
    h3.textContent = rel.name;
    left.appendChild(h3);
    head.appendChild(left);

    var dateSpan = document.createElement('span');
    dateSpan.className = 'release__date';
    dateSpan.textContent = 'Published ' + rel.publishedLabel;
    head.appendChild(dateSpan);
    article.appendChild(head);

    var body = document.createElement('div');
    body.className = 'release__body';

    var notesWrap = document.createElement('div');
    NF.features.renderSafeMarkdownToElement(notesWrap, rel.body);
    body.appendChild(notesWrap);

    if (rel.hasApk) {
      var metaDl = document.createElement('dl');
      metaDl.className = 'meta-list';
      metaDl.innerHTML =
        '<div><dt>APK asset</dt><dd><code>' + NF.features.escapeHtml(rel.apk.name) + '</code></dd></div>' +
        '<div><dt>Size</dt><dd>' + NF.features.escapeHtml(rel.apk.sizeFull) + '</dd></div>' +
        (rel.apk.sha256 ? '<div><dt>SHA-256</dt><dd><code>' + NF.features.escapeHtml(rel.apk.sha256) + '</code></dd></div>' : '');
      body.appendChild(metaDl);
    } else {
      var noApk = document.createElement('p');
      noApk.className = 'muted';
      noApk.textContent = 'No APK asset attached to this release.';
      body.appendChild(noApk);
    }

    var actions = document.createElement('div');
    actions.className = 'release__actions';
    if (rel.hasApk) {
      var dlBtn = document.createElement('a');
      dlBtn.className = 'btn btn--primary btn--sm';
      dlBtn.href = rel.apk.downloadUrl;
      dlBtn.innerHTML = '<svg class="icon icon--sm" aria-hidden="true"><use href="#i-download"></use></svg> Download APK (' +
        NF.features.escapeHtml(rel.apk.sizeShort) + ')';
      actions.appendChild(dlBtn);
    }
    var ghBtn = document.createElement('a');
    ghBtn.className = 'btn btn--outline btn--sm';
    ghBtn.href = rel.htmlUrl;
    ghBtn.target = '_blank';
    ghBtn.rel = 'noopener noreferrer';
    ghBtn.innerHTML = 'View on GitHub <svg class="icon icon--xs" aria-hidden="true"><use href="#i-external"></use></svg>';
    actions.appendChild(ghBtn);

    body.appendChild(actions);
    article.appendChild(body);
    return article;
  }

  function renderReleaseLists(relModel) {
    if (!relModel) return;

    var allHost = document.querySelector('[data-gh-releases-list]');
    if (allHost) {
      allHost.innerHTML = '';
      if (!relModel.stable.length) {
        allHost.innerHTML = '<div class="callout"><svg class="icon" aria-hidden="true"><use href="#i-info"></use></svg><div><p>No published stable releases found on GitHub yet. <a href="' +
          NF.features.escapeHtml(NF.github.RELEASES_URL) + '" target="_blank" rel="noopener noreferrer">Check GitHub Releases</a>.</p></div></div>';
      } else {
        relModel.stable.forEach(function (rel, idx) {
          allHost.appendChild(buildReleaseCard(rel, idx === 0));
        });
      }
    }

    var preSection = document.querySelector('[data-gh-prereleases-section]');
    var preHost = document.querySelector('[data-gh-prereleases-list]');
    if (preHost) {
      preHost.innerHTML = '';
      if (relModel.prereleases.length) {
        if (preSection) preSection.hidden = false;
        relModel.prereleases.forEach(function (rel) {
          preHost.appendChild(buildReleaseCard(rel, false));
        });
      } else if (preSection) {
        preSection.hidden = true;
      }
    }

    var prevHost = document.querySelector('[data-gh-prev-releases]');
    if (prevHost) {
      prevHost.innerHTML = '';
      if (!relModel.previousStable.length && !relModel.prereleases.length) {
        prevHost.innerHTML = '<p class="muted">No earlier public releases yet. <strong>' +
          NF.features.escapeHtml((relModel.latestStable && relModel.latestStable.name) || '1.3.0') +
          '</strong> is the initial public release on GitHub.</p>';
      } else {
        relModel.previousStable.concat(relModel.prereleases).forEach(function (rel) {
          prevHost.appendChild(buildReleaseCard(rel, false));
        });
      }
    }
  }

  function renderAboutAndSpecs(repoData, parsed) {
    if (repoData && repoData.description) {
      setTextAll('[data-gh-repo-desc]', repoData.description);
    }
    if (parsed && parsed.about) {
      setTextAll('[data-gh-about-summary]', parsed.about.summary);
      var pillarsHost = document.querySelector('[data-gh-about-pillars]');
      if (pillarsHost && Array.isArray(parsed.about.pillars) && parsed.about.pillars.length) {
        pillarsHost.innerHTML = '';
        parsed.about.pillars.forEach(function (p) {
          var li = document.createElement('li');
          li.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-check-circle"></use></svg><span><strong>' +
            NF.features.escapeHtml(p.title) + ':</strong> ' + NF.features.escapeHtml(p.text) + '</span>';
          pillarsHost.appendChild(li);
        });
      }
    }
    var specsHost = document.querySelector('[data-gh-tech-specs]');
    if (specsHost && parsed && parsed.requirements) {
      specsHost.innerHTML =
        '<li><strong>Repository:</strong> <code>' + NF.features.escapeHtml((repoData && repoData.full_name) || 'lexxyxyforger/NIGHTFALL-CHESS') + '</code></li>' +
        '<li><strong>Source Version:</strong> ' + NF.features.escapeHtml(parsed.sourceVersion || '4.0.0') + '</li>' +
        '<li><strong>License:</strong> ' + NF.features.escapeHtml((repoData && repoData.license && repoData.license.spdx_id) || 'GPL-3.0') + '</li>' +
        '<li><strong>Android minimum:</strong> ' + NF.features.escapeHtml(parsed.requirements.minAndroid || 'Android 8.0+ (API 26)') + '</li>' +
        '<li><strong>Native ABI:</strong> ' + NF.features.escapeHtml(parsed.requirements.abi || 'arm64-v8a') + '</li>' +
        '<li><strong>Engine:</strong> ' + NF.features.escapeHtml(parsed.requirements.engine || 'Stockfish 17.1') + '</li>' +
        '<li><strong>Network permissions:</strong> ' + NF.features.escapeHtml(parsed.requirements.permissions || 'Zero INTERNET permission') + '</li>';
    }
  }

  function renderRoadmapAndLimitations(parsed) {
    if (!parsed) return;
    var inProgHost = document.querySelector('[data-gh-roadmap-progress]');
    if (inProgHost && parsed.roadmap && Array.isArray(parsed.roadmap.inProgress)) {
      inProgHost.innerHTML = '';
      parsed.roadmap.inProgress.forEach(function (txt) {
        var li = document.createElement('li');
        li.textContent = txt;
        inProgHost.appendChild(li);
      });
    }
    var plannedHost = document.querySelector('[data-gh-roadmap-planned]');
    if (plannedHost && parsed.roadmap && Array.isArray(parsed.roadmap.planned)) {
      plannedHost.innerHTML = '';
      parsed.roadmap.planned.forEach(function (txt) {
        var li = document.createElement('li');
        li.textContent = txt;
        plannedHost.appendChild(li);
      });
    }
    var limHost = document.querySelector('[data-gh-limitations]');
    if (limHost && Array.isArray(parsed.limitations) && parsed.limitations.length) {
      limHost.innerHTML = '';
      parsed.limitations.forEach(function (lim) {
        var card = document.createElement('div');
        card.className = 'limit-card';
        card.innerHTML =
          '<span class="limit-card__mark" aria-hidden="true"><svg class="icon"><use href="#i-alert"></use></svg></span>' +
          '<div><h3>' + NF.features.escapeHtml(lim.title) + '</h3><p>' + NF.features.escapeHtml(lim.details) + '</p></div>';
        limHost.appendChild(card);
      });
    }
  }

  function applyAll() {
    var latest = state.releases && state.releases.latestStable;
    var parsed = state.parsedReadme;

    updateApkLinks(latest);

    if (latest) {
      setTextAll('[data-gh-version]', latest.versionLabel);
      setTextAll('[data-gh-tag]', latest.tagName);
      setTextAll('[data-gh-release-title]', latest.name);
      setTextAll('[data-gh-release-date]', latest.publishedLabel);
      if (latest.hasApk) {
        setTextAll('[data-gh-apk-name]', latest.apk.name);
        setTextAll('[data-gh-apk-size]', latest.apk.sizeShort);
        setTextAll('[data-gh-apk-size-full]', latest.apk.sizeFull);
        if (latest.apk.sha256) {
          setTextAll('[data-gh-sha256]', latest.apk.sha256);
          Array.prototype.forEach.call(document.querySelectorAll('[data-gh-copy-sha]'), function (b) {
            b.setAttribute('data-copy', latest.apk.sha256);
          });
        }
        setTextAll(
          '[data-gh-cta-meta]',
          'Release ' + latest.tagName + ' · ' + latest.apk.sizeShort + ' · Published ' + latest.publishedLabel + ' · Synced from GitHub'
        );
      }
    }

    if (parsed) {
      if (parsed.stats) {
        Object.keys(parsed.stats).forEach(function (k) {
          var val = parsed.stats[k];
          Array.prototype.forEach.call(document.querySelectorAll('[data-gh-stat="' + k + '"]'), function (el) {
            if (!el.hasAttribute('data-count') || el.getAttribute('data-count-done') === 'true') {
              el.textContent = NF.formatNumber(val);
            }
            el.setAttribute('data-count', String(val));
          });
        });
      }
      if (parsed.requirements) {
        setTextAll('[data-gh-min-android]', parsed.requirements.minAndroid);
        setTextAll('[data-gh-abi]', parsed.requirements.abi);
      }
    }

    renderScreenshotGallery(state.assetIndex);
    renderHomeFeatures(parsed);
    renderFeaturesPage(parsed);
    renderReleaseLists(state.releases);
    renderAboutAndSpecs(state.repo, parsed);
    renderRoadmapAndLimitations(parsed);
    updateSyncBars();

    document.dispatchEvent(new CustomEvent('nf:github-synced', { detail: Object.assign({}, state) }));
  }

  function syncFromGitHub(options) {
    var opts = options || {};
    var force = Boolean(opts.force);
    if (state.syncing) return Promise.resolve();

    state.syncing = true;
    state.error = null;
    updateSyncBars();

    var siteDataPromise = state.siteData
      ? Promise.resolve(state.siteData)
      : NF.github.fetchLocalSiteData().catch(function () { return {}; });

    return siteDataPromise.then(function (localData) {
      state.siteData = localData || {};
      if (!state.parsedReadme) {
        state.parsedReadme = NF.features.parseReadme('', state.siteData);
        applyAll();
      }

      return Promise.all([
        NF.github.fetchRepo({ force: force }),
        NF.github.fetchReleases({ force: force })
      ]).then(function (results) {
        var repoRes = results[0];
        var allRes = results[1];
        state.repo = repoRes.data;
        var branch = (state.repo && state.repo.default_branch) || 'main';
        state.releases = NF.releases.buildReleaseModel(null, allRes.data);

        var sources = [repoRes.source, allRes.source];
        if (sources.indexOf('stale-cache') !== -1) state.sourceLabel = 'stale-cache';
        else if (sources.indexOf('live') !== -1) state.sourceLabel = 'live';
        else if (sources.indexOf('not-modified') !== -1) state.sourceLabel = 'not-modified';
        else state.sourceLabel = 'cache';

        state.lastSyncedAt = Math.max(repoRes.fetchedAt || 0, allRes.fetchedAt || 0) || Date.now();
        NF.cache.writeMeta({ lastSyncedAt: state.lastSyncedAt });

        return Promise.all([
          NF.github.fetchTree(branch, { force: force }).catch(function () { return null; }),
          NF.github.fetchReadme(branch, { force: force }).catch(function () { return null; })
        ]).then(function (subResults) {
          var treeRes = subResults[0];
          var readmeRes = subResults[1];
          if (readmeRes && readmeRes.data) {
            state.parsedReadme = NF.features.parseReadme(readmeRes.data, state.siteData);
          }
          if (treeRes && treeRes.data && NF.assets) {
            state.assetIndex = NF.assets.indexTree(treeRes.data, branch);
          } else if (!state.assetIndex && NF.github.fetchLocalSnapshot && NF.assets) {
            return NF.github.fetchLocalSnapshot().then(function (snapJson) {
              if (snapJson && Array.isArray(snapJson.treePaths)) {
                var nodes = snapJson.treePaths.map(function (p) { return { path: p, type: 'blob' }; });
                state.assetIndex = NF.assets.indexTree({ tree: nodes }, snapJson.branch || branch);
              }
            }).catch(function () {});
          }
        });
      });
    }).catch(function (err) {
      state.error = (err && err.message) || 'GitHub unreachable';
      if (!state.parsedReadme && state.siteData) {
        state.parsedReadme = NF.features.parseReadme('', state.siteData);
      }
      /* Always try live raw README + bundled snapshot even if REST API is rate-limited */
      return Promise.all([
        NF.github.fetchReadme('main', { force: false }).catch(function () { return null; }),
        NF.github.fetchLocalReleaseData().catch(function () { return null; }),
        NF.github.fetchLocalSnapshot ? NF.github.fetchLocalSnapshot().catch(function () { return null; }) : Promise.resolve(null)
      ]).then(function (fbResults) {
        var readmeRes = fbResults[0];
        var relJson = fbResults[1];
        var snapJson = fbResults[2];
        if (readmeRes && readmeRes.data) {
          state.parsedReadme = NF.features.parseReadme(readmeRes.data, state.siteData);
        } else if (snapJson && snapJson.readme) {
          state.parsedReadme = NF.features.parseReadme(snapJson.readme, state.siteData);
        }
        if (!state.assetIndex && snapJson && Array.isArray(snapJson.treePaths) && NF.assets) {
          var treeNodes = snapJson.treePaths.map(function (p) { return { path: p, type: 'blob' }; });
          state.assetIndex = NF.assets.indexTree({ tree: treeNodes }, snapJson.branch || 'main');
        }
        if (!state.releases && relJson && relJson.release) {
          var rel = relJson.release;
          var fakeRaw = {
            id: rel.tag,
            tag_name: rel.tag,
            name: rel.name,
            published_at: rel.publishedAt,
            prerelease: false,
            draft: false,
            html_url: rel.pageUrl,
            body: rel.notes || '',
            assets: [{
              name: rel.assetName,
              size: rel.sizeBytes,
              browser_download_url: rel.downloadUrl,
              content_type: 'application/vnd.android.package-archive',
              digest: rel.sha256 ? ('sha256:' + rel.sha256) : ''
            }]
          };
          state.releases = NF.releases.buildReleaseModel(fakeRaw, [fakeRaw]);
        }
      });
    }).then(function () {
      state.syncing = false;
      applyAll();
      if (force && !state.error && NF.toast) {
        NF.toast('Synchronized repository tree, releases & docs from GitHub.');
      }
    });
  }

  function initRefreshButtons() {
    document.addEventListener('click', function (event) {
      var btn = event.target.closest('[data-gh-refresh]');
      if (!btn) return;
      syncFromGitHub({ force: true });
    });
  }

  NF.sync = {
    refresh: function () { return syncFromGitHub({ force: true }); },
    getState: function () { return Object.assign({}, state); }
  };

  NF.ready(function () {
    var meta = NF.cache.readMeta();
    if (meta && meta.lastSyncedAt) state.lastSyncedAt = meta.lastSyncedAt;
    initRefreshButtons();
    syncFromGitHub({ force: false });
    window.setInterval(function () {
      syncFromGitHub({ force: false });
    }, PERIODIC_CHECK_MS);
  });
})();
