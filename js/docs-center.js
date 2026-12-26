/* Nightfall Chess: docs-center.js
   GitHub-powered Documentation Center:
   - Auto-discovers Markdown docs from NF.sync's GitHub tree index
   - Builds categorized sidebar navigation, live search, mobile sidebar drawer,
     breadcrumbs, table of contents, prev/next links, and safe Markdown rendering
   - Resolves relative .md links and relative images on the active branch */
(function () {
  'use strict';

  var NF = (window.NF = window.NF || {});

  function queryDocParam() {
    try {
      var params = new URLSearchParams(window.location.search);
      return params.get('doc') || '';
    } catch (e) {
      return '';
    }
  }

  function formatBytes(bytes) {
    var n = Number(bytes);
    if (!isFinite(n) || n <= 0) return '';
    if (n < 1024) return n + ' B';
    return (n / 1024).toFixed(1) + ' KB';
  }

  function initDocsCenter() {
    var rootEl = document.querySelector('[data-docs-center]');
    if (!rootEl) return;

    var navHost = rootEl.querySelector('[data-docs-nav]');
    var searchInput = rootEl.querySelector('[data-docs-search]');
    var countEl = rootEl.querySelector('[data-docs-count]');
    var sidebar = rootEl.querySelector('[data-docs-sidebar]');
    var sidebarToggle = rootEl.querySelector('[data-docs-sidebar-toggle]');
    var breadcrumbEl = rootEl.querySelector('[data-docs-breadcrumb]');
    var titleEl = rootEl.querySelector('[data-docs-title]');
    var metaEl = rootEl.querySelector('[data-docs-meta]');
    var ghLinkEl = rootEl.querySelector('[data-docs-gh-link]');
    var tocHost = rootEl.querySelector('[data-docs-toc]');
    var bodyHost = rootEl.querySelector('[data-docs-body]');
    var pagerHost = rootEl.querySelector('[data-docs-pager]');

    var docs = [];
    var docIndex = {};
    var imageMap = {};
    var branch = 'main';
    var activeDocPath = queryDocParam() || 'README.md';
    var searchQuery = '';

    function setSidebarOpen(open) {
      if (!sidebar || !sidebarToggle) return;
      sidebar.classList.toggle('is-open', open);
      sidebarToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

    if (sidebarToggle && sidebar) {
      sidebarToggle.addEventListener('click', function () {
        setSidebarOpen(!sidebar.classList.contains('is-open'));
      });
    }

    function renderSidebar() {
      if (!navHost) return;
      var q = searchQuery.trim().toLowerCase();
      var filtered = docs.filter(function (d) {
        if (!q) return true;
        return d.title.toLowerCase().indexOf(q) !== -1 ||
          d.path.toLowerCase().indexOf(q) !== -1 ||
          d.category.toLowerCase().indexOf(q) !== -1;
      });

      if (countEl) {
        countEl.textContent = filtered.length + ' of ' + docs.length + ' documents';
      }

      navHost.innerHTML = '';
      if (!filtered.length) {
        var empty = document.createElement('p');
        empty.className = 'muted';
        empty.textContent = 'No matching documentation files found.';
        navHost.appendChild(empty);
        return;
      }

      var groups = {};
      var groupOrder = [];
      filtered.forEach(function (doc) {
        if (!groups[doc.category]) {
          groups[doc.category] = [];
          groupOrder.push(doc.category);
        }
        groups[doc.category].push(doc);
      });

      groupOrder.forEach(function (cat) {
        var sec = document.createElement('div');
        sec.className = 'docs-nav__group';

        var heading = document.createElement('p');
        heading.className = 'docs-nav__group-title';
        heading.textContent = cat;
        sec.appendChild(heading);

        var ul = document.createElement('ul');
        ul.className = 'docs-nav__list';
        groups[cat].forEach(function (doc) {
          var li = document.createElement('li');
          var a = document.createElement('a');
          a.className = 'docs-nav__link' + (doc.path === activeDocPath ? ' is-active' : '');
          a.href = '?doc=' + encodeURIComponent(doc.path);
          a.setAttribute('data-doc-select', doc.path);
          if (doc.path === activeDocPath) a.setAttribute('aria-current', 'page');
          a.innerHTML =
            '<span class="docs-nav__name">' + NF.markdown.escapeHtml(doc.title) + '</span>' +
            '<small class="docs-nav__path">' + NF.markdown.escapeHtml(doc.path) + '</small>';
          li.appendChild(a);
          ul.appendChild(li);
        });
        sec.appendChild(ul);
        navHost.appendChild(sec);
      });
    }

    function renderPager(currentPath) {
      if (!pagerHost) return;
      var idx = docs.findIndex(function (d) { return d.path === currentPath; });
      if (idx === -1) {
        pagerHost.innerHTML = '';
        return;
      }
      var prev = idx > 0 ? docs[idx - 1] : null;
      var next = idx < docs.length - 1 ? docs[idx + 1] : null;
      pagerHost.innerHTML = '';

      if (prev) {
        var prevA = document.createElement('a');
        prevA.className = 'docs-pager__btn docs-pager__btn--prev';
        prevA.href = '?doc=' + encodeURIComponent(prev.path);
        prevA.setAttribute('data-doc-select', prev.path);
        prevA.innerHTML =
          '<small>Previous</small>' +
          '<strong><svg class="icon icon--sm" aria-hidden="true"><use href="#i-arrow-left"></use></svg> ' +
          NF.markdown.escapeHtml(prev.title) + '</strong>';
        pagerHost.appendChild(prevA);
      }
      if (next) {
        var nextA = document.createElement('a');
        nextA.className = 'docs-pager__btn docs-pager__btn--next';
        nextA.href = '?doc=' + encodeURIComponent(next.path);
        nextA.setAttribute('data-doc-select', next.path);
        nextA.innerHTML =
          '<small>Next</small>' +
          '<strong>' + NF.markdown.escapeHtml(next.title) +
          ' <svg class="icon icon--sm" aria-hidden="true"><use href="#i-arrow-right"></use></svg></strong>';
        pagerHost.appendChild(nextA);
      }
    }

    function renderToc(headings) {
      if (!tocHost) return;
      var items = (headings || []).filter(function (h) { return h.level >= 2 && h.level <= 3; });
      if (!items.length) {
        tocHost.hidden = true;
        tocHost.innerHTML = '';
        return;
      }
      tocHost.hidden = false;
      tocHost.innerHTML = '<p class="docs-toc__title">On this page</p>';
      var ul = document.createElement('ul');
      ul.className = 'docs-toc__list';
      items.slice(0, 18).forEach(function (h) {
        var li = document.createElement('li');
        li.className = h.level === 3 ? 'is-nested' : '';
        var a = document.createElement('a');
        a.href = '#' + h.id;
        a.textContent = h.text;
        li.appendChild(a);
        ul.appendChild(li);
      });
      tocHost.appendChild(ul);
    }

    function openDocument(docPath, anchor, pushHistory) {
      var target = docIndex[docPath] || docIndex['README.md'] || docs[0];
      if (!target) return;
      activeDocPath = target.path;

      if (pushHistory && window.history && window.history.pushState) {
        var nextUrl = '?doc=' + encodeURIComponent(activeDocPath) + (anchor ? '#' + encodeURIComponent(anchor) : '');
        window.history.pushState({ doc: activeDocPath }, '', nextUrl);
      }

      renderSidebar();
      renderPager(activeDocPath);
      setSidebarOpen(false);

      if (breadcrumbEl) {
        breadcrumbEl.textContent = target.category + ' · ' + target.path;
      }
      if (titleEl) titleEl.textContent = target.title;
      if (metaEl) {
        metaEl.textContent = 'Branch: ' + branch + (target.size ? ' · ' + formatBytes(target.size) : '') + ' · Live from GitHub';
      }
      if (ghLinkEl) {
        ghLinkEl.href = target.blobUrl;
      }
      if (bodyHost) {
        bodyHost.innerHTML = '<p class="muted">Loading <code>' + NF.markdown.escapeHtml(target.path) + '</code> from GitHub…</p>';
      }

      NF.github.fetchRawFile(branch, target.path).then(function (res) {
        var rendered = NF.markdown.render(res.data, {
          docPath: target.path,
          branch: branch,
          docIndex: docIndex,
          imageMap: imageMap
        });
        if (rendered.title && titleEl) {
          titleEl.textContent = rendered.title;
        }
        if (bodyHost) {
          bodyHost.innerHTML = rendered.html || '<p class="muted">This document is empty.</p>';
          NF.markdown.wireImageFallbacks(bodyHost);
          /* Make markdown figures clickable in lightbox if present */
          Array.prototype.forEach.call(bodyHost.querySelectorAll('img[data-md-img]'), function (img) {
            img.classList.add('is-zoomable');
            img.setAttribute('data-lightbox', '');
            img.setAttribute('data-lb-kind', 'image');
            img.setAttribute('data-lb-src', img.getAttribute('src'));
            img.setAttribute('data-lb-alt', img.getAttribute('alt') || 'Documentation image');
            img.setAttribute('data-lb-title', img.getAttribute('alt') || target.title);
            img.setAttribute('data-lb-desc', 'Referenced in ' + target.path + ' on branch ' + branch);
          });
          if (NF.refreshLightbox) NF.refreshLightbox();
        }
        renderToc(rendered.headings);

        if (anchor) {
          var el = document.getElementById(anchor);
          if (el) el.scrollIntoView({ behavior: NF.prefersReducedMotion() ? 'auto' : 'smooth' });
        }
      }).catch(function () {
        if (bodyHost) {
          bodyHost.innerHTML =
            '<div class="callout callout--warn"><svg class="icon" aria-hidden="true"><use href="#i-alert"></use></svg>' +
            '<div><p>Could not load <code>' + NF.markdown.escapeHtml(target.path) + '</code> right now. ' +
            '<a href="' + NF.markdown.escapeHtml(target.blobUrl) + '" target="_blank" rel="noopener noreferrer">Open directly on GitHub</a>.</p></div></div>';
        }
      });
    }

    rootEl.addEventListener('click', function (event) {
      var navLink = event.target.closest('[data-doc-select], [data-doc-link]');
      if (!navLink) return;
      event.preventDefault();
      var path = navLink.getAttribute('data-doc-select') || navLink.getAttribute('data-doc-link');
      var anchor = navLink.getAttribute('data-doc-anchor') || '';
      openDocument(path, anchor, true);
    });

    if (searchInput) {
      searchInput.addEventListener('input', function () {
        searchQuery = searchInput.value || '';
        renderSidebar();
      });
    }

    window.addEventListener('popstate', function () {
      var p = queryDocParam() || 'README.md';
      var hash = window.location.hash ? window.location.hash.slice(1) : '';
      if (docs.length) openDocument(p, hash, false);
    });

    function hydrateFromState(syncState) {
      if (!syncState || !syncState.assetIndex || !syncState.assetIndex.docs.length) {
        /* Fallback baseline if tree API was rate-limited on cold browser */
        docs = [
          { path: 'README.md', title: 'README Overview', category: 'Core Documentation', size: 0, blobUrl: NF.github.REPO_URL + '/blob/main/README.md' },
          { path: 'docs/FEATURES.md', title: 'Features', category: 'Core Reference', size: 0, blobUrl: NF.github.REPO_URL + '/blob/main/docs/FEATURES.md' },
          { path: 'docs/INSTALLATION.md', title: 'Installation', category: 'Architecture & Setup', size: 0, blobUrl: NF.github.REPO_URL + '/blob/main/docs/INSTALLATION.md' },
          { path: 'docs/SCREENSHOTS.md', title: 'Screenshots', category: 'Core Reference', size: 0, blobUrl: NF.github.REPO_URL + '/blob/main/docs/SCREENSHOTS.md' },
          { path: 'docs/ARCHITECTURE.md', title: 'Architecture', category: 'Architecture & Setup', size: 0, blobUrl: NF.github.REPO_URL + '/blob/main/docs/ARCHITECTURE.md' },
          { path: 'docs/RELEASE_HISTORY.md', title: 'Release History', category: 'Releases & Changelogs', size: 0, blobUrl: NF.github.REPO_URL + '/blob/main/docs/RELEASE_HISTORY.md' }
        ];
        docIndex = {};
        docs.forEach(function (d) { docIndex[d.path] = d; });
        if (!syncState.syncing) openDocument(activeDocPath, window.location.hash.slice(1), false);
        return;
      }

      branch = syncState.assetIndex.branch || 'main';
      docs = syncState.assetIndex.docs;
      imageMap = syncState.assetIndex.imageMap || {};
      docIndex = {};
      docs.forEach(function (d) { docIndex[d.path] = d; });
      openDocument(activeDocPath, window.location.hash.slice(1), false);
    }

    document.addEventListener('nf:github-synced', function (e) {
      hydrateFromState(e.detail);
    });

    if (NF.sync && NF.sync.getState) {
      var initial = NF.sync.getState();
      if (initial && (initial.assetIndex || !initial.syncing)) {
        hydrateFromState(initial);
      }
    }
  }

  NF.ready(initDocsCenter);
})();
