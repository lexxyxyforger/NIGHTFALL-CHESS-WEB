/* Nightfall Chess: feature-manager.js
   Safe Markdown escaping/formatting plus structured extraction from the live
   GitHub README.md with schema fallback to site-data.json. */
(function () {
  'use strict';

  var NF = (window.NF = window.NF || {});

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderInlineMarkdown(text) {
    var escaped = escapeHtml(text || '');
    var codeTokens = [];
    /* Preserve inline code spans first so bold/link patterns do not corrupt code */
    escaped = escaped.replace(/`([^`]+)`/g, function (_, code) {
      var idx = codeTokens.length;
      codeTokens.push('<code class="inline">' + code + '</code>');
      return '\u0000CODE' + idx + '\u0000';
    });

    /* Safe links [label](https://...) */
    escaped = escaped.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (_, label, rawHref) {
      var decodedHref = rawHref.replace(/&amp;/g, '&');
      var safe = NF.github.safeUrl(decodedHref, '');
      if (!safe) return label;
      return '<a href="' + escapeHtml(safe) + '" target="_blank" rel="noopener noreferrer">' + label + '</a>';
    });

    escaped = escaped.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    escaped = escaped.replace(/\*([^*]+)\*/g, '<em>$1</em>');

    escaped = escaped.replace(/\u0000CODE(\d+)\u0000/g, function (_, idx) {
      return codeTokens[Number(idx)] || '';
    });
    return escaped;
  }

  function renderSafeMarkdownToElement(container, markdown) {
    if (!container) return;
    container.innerHTML = '';
    var src = String(markdown || '').replace(/\r\n/g, '\n').trim();
    if (!src) {
      var emptyP = document.createElement('p');
      emptyP.className = 'muted';
      emptyP.textContent = 'No release notes provided for this version.';
      container.appendChild(emptyP);
      return;
    }

    var lines = src.split('\n');
    var listEl = null;

    function flushList() {
      if (listEl) {
        container.appendChild(listEl);
        listEl = null;
      }
    }

    lines.forEach(function (rawLine) {
      var line = rawLine.trim();
      if (!line) {
        flushList();
        return;
      }
      var bulletMatch = line.match(/^[-*]\s+(.+)$/);
      if (bulletMatch) {
        if (!listEl) {
          listEl = document.createElement('ul');
          listEl.className = 'dot-list';
        }
        var li = document.createElement('li');
        li.innerHTML = renderInlineMarkdown(bulletMatch[1]);
        listEl.appendChild(li);
        return;
      }
      flushList();
      var headingMatch = line.match(/^#{1,4}\s+(.+)$/);
      if (headingMatch) {
        var h = document.createElement('h4');
        h.className = 'gh-notes__heading';
        h.innerHTML = renderInlineMarkdown(headingMatch[1]);
        container.appendChild(h);
        return;
      }
      var p = document.createElement('p');
      p.innerHTML = renderInlineMarkdown(line);
      container.appendChild(p);
    });

    flushList();
  }

  function stripMarkdown(text) {
    return String(text || '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .trim();
  }

  function parseMarkdownTable(block) {
    var rows = [];
    var lines = String(block || '').split('\n');
    for (var i = 0; i < lines.length; i += 1) {
      var line = lines[i].trim();
      if (!line.startsWith('|') || !line.endsWith('|')) continue;
      if (/^\|[\s:|-]+\|$/.test(line)) continue;
      var cells = line
        .slice(1, -1)
        .split('|')
        .map(function (c) { return c.trim(); });
      rows.push(cells);
    }
    return rows;
  }

  function extractSection(markdown, headingTitle) {
    var escaped = headingTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    var rx = new RegExp('(?:^|\\n)##\\s+' + escaped + '\\s*\\n([\\s\\S]*?)(?=\\n##\\s+|$)', 'i');
    var m = markdown.match(rx);
    return m ? m[1].trim() : '';
  }

  function slugify(str) {
    return String(str || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  function stripLeadingEmoji(str) {
    return String(str || '').replace(/^[^\w\sA-Za-z0-9]+/, '').trim();
  }

  function parseReadme(readmeText, fallbackData) {
    var md = String(readmeText || '').replace(/\r\n/g, '\n');
    var base = fallbackData || {};
    var result = {
      sourceVersion: '',
      packageId: '',
      about: {
        summary: (base.about && base.about.summary) || '',
        pillars: (base.about && base.about.pillars) ? base.about.pillars.slice() : []
      },
      requirements: Object.assign({}, base.requirements || {}),
      stats: Object.assign({}, base.stats || {}),
      featureGroups: Array.isArray(base.featureGroups) ? base.featureGroups.slice() : [],
      techStack: Array.isArray(base.techStack) ? base.techStack.slice() : [],
      roadmap: Object.assign({}, base.roadmap || {}),
      limitations: Array.isArray(base.limitations) ? base.limitations.slice() : []
    };

    if (!md.trim()) return result;

    /* Header version & package ID */
    var verMatch = md.match(/Version\s+`([^`]+)`/i);
    if (verMatch) result.sourceVersion = verMatch[1].trim();
    var pkgMatch = md.match(/Package ID:\s*`([^`]+)`/i);
    if (pkgMatch) result.packageId = pkgMatch[1].trim();

    /* Dynamic stats extracted safely from documented text */
    var puzzlesMatch = md.match(/([\d,]+)\s+(?:tactical|offline\s+tactics?)\s+puzzles/i);
    if (puzzlesMatch) {
      var pVal = Number(puzzlesMatch[1].replace(/,/g, ''));
      if (isFinite(pVal) && pVal > 0) result.stats.puzzles = pVal;
    }
    var botsMatch = md.match(/(\d+)\s+(?:AI\s+personalities|Built-In\s+AI\s+Opponents|AI\s+opponents)/i);
    if (botsMatch) {
      var bVal = Number(botsMatch[1]);
      if (isFinite(bVal) && bVal > 0) result.stats.aiOpponents = bVal;
    }
    var variantsMatch = md.match(/(\d+)\s+(?:Playable\s+)?[Cc]hess\s+[Vv]ariants/);
    if (variantsMatch) {
      var vVal = Number(variantsMatch[1]);
      if (isFinite(vVal) && vVal > 0) result.stats.variants = vVal;
    }
    var tiersMatch = md.match(/(\d+)-Tier\s+(?:Competitive\s+League|Ranked\s+League)/i);
    if (tiersMatch) {
      var tVal = Number(tiersMatch[1]);
      if (isFinite(tVal) && tVal > 0) result.stats.leagueTiers = tVal;
    }
    var openingsMatch = md.match(/([\d,]+)\s+CC0\s+ECO\s+opening\s+lines/i);
    if (openingsMatch) {
      var oVal = Number(openingsMatch[1].replace(/,/g, ''));
      if (isFinite(oVal) && oVal > 0) result.stats.openings = oVal;
    }
    var chartsMatch = md.match(/(\d+)\s+Interactive\s+Analytics\s+Charts/i);
    if (chartsMatch) {
      var cVal = Number(chartsMatch[1]);
      if (isFinite(cVal) && cVal > 0) result.stats.analyticsCharts = cVal;
    }

    /* About section */
    var aboutSec = extractSection(md, 'About the Project');
    if (aboutSec) {
      var aboutLines = aboutSec.split('\n');
      var paras = [];
      var pillars = [];
      aboutLines.forEach(function (line) {
        var trimmed = line.trim();
        var bullet = trimmed.match(/^-\s+\*\*([^*]+)\*\*:\s*(.+)$/);
        if (bullet) {
          pillars.push({ title: stripMarkdown(bullet[1]), text: stripMarkdown(bullet[2]) });
        } else if (trimmed && !trimmed.startsWith('-') && !trimmed.startsWith('#') && !trimmed.startsWith('---')) {
          paras.push(stripMarkdown(trimmed));
        }
      });
      if (paras.length) result.about.summary = paras[0];
      if (pillars.length) result.about.pillars = pillars;
    }

    /* Features <details> tables */
    var featuresSec = extractSection(md, 'Features');
    if (featuresSec) {
      var parsedGroups = [];
      var detailsRx = /<details>\s*<summary>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/gi;
      var dm;
      while ((dm = detailsRx.exec(featuresSec)) !== null) {
        var rawSummary = stripMarkdown(dm[1].replace(/<\/?[^>]+>/g, ''));
        var parts = rawSummary.split(/\s+[—-]\s+/);
        var groupTitle = stripLeadingEmoji(parts[0] || rawSummary);
        var groupStatus = parts[1] ? parts[1].trim() : 'Implemented';
        var tableRows = parseMarkdownTable(dm[2]);
        var items = [];
        for (var r = 1; r < tableRows.length; r += 1) {
          if (tableRows[r].length >= 3) {
            items.push({
              name: stripMarkdown(tableRows[r][0]),
              status: stripMarkdown(tableRows[r][1]),
              details: stripMarkdown(tableRows[r][2])
            });
          }
        }
        if (groupTitle && items.length) {
          parsedGroups.push({
            id: slugify(groupTitle),
            title: groupTitle,
            status: groupStatus,
            items: items
          });
        }
      }
      if (parsedGroups.length) {
        result.featureGroups = parsedGroups;
      }
    }

    /* Technology Stack table */
    var techSec = extractSection(md, 'Technology Stack');
    if (techSec) {
      var techRows = parseMarkdownTable(techSec);
      var parsedStack = [];
      for (var t = 1; t < techRows.length; t += 1) {
        if (techRows[t].length >= 3) {
          parsedStack.push({
            layer: stripMarkdown(techRows[t][0]),
            technology: stripMarkdown(techRows[t][1]),
            details: stripMarkdown(techRows[t][2])
          });
        }
      }
      if (parsedStack.length) {
        result.techStack = parsedStack;
        parsedStack.forEach(function (row) {
          if (/Android SDK/i.test(row.layer)) {
            var minM = row.details.match(/minSdk\s*=\s*(\d+)/i);
            var tgtM = row.details.match(/targetSdk\s*=\s*(\d+)/i);
            if (minM && minM[1] === '26') result.requirements.minAndroid = 'Android 8.0+ (API 26)';
            else if (minM) result.requirements.minAndroid = 'Android API ' + minM[1] + '+';
            if (tgtM) result.requirements.targetSdk = Number(tgtM[1]);
          }
          if (/Chess Engine/i.test(row.layer)) {
            result.requirements.engine = row.details;
            if (/arm64-v8a/i.test(row.details)) result.requirements.abi = 'arm64-v8a';
          }
        });
      }
    }

    /* Development Roadmap */
    var roadmapSec = extractSection(md, 'Development Roadmap');
    if (roadmapSec) {
      var inProgMatch = roadmapSec.match(/###\s+Currently In Progress\s*\n([\s\S]*?)(?=\n###|$)/i);
      var plannedMatch = roadmapSec.match(/###\s+Planned\s*\n([\s\S]*?)(?=\n###|$)/i);
      function extractBullets(block) {
        if (!block) return [];
        return block
          .split('\n')
          .map(function (l) { return l.trim(); })
          .filter(function (l) { return l.startsWith('- '); })
          .map(function (l) { return stripMarkdown(l.slice(2)); });
      }
      var inProg = extractBullets(inProgMatch && inProgMatch[1]);
      var planned = extractBullets(plannedMatch && plannedMatch[1]);
      if (inProg.length) result.roadmap.inProgress = inProg;
      if (planned.length) result.roadmap.planned = planned;
    }

    /* Known Issues and Limitations */
    var limSec = extractSection(md, 'Known Issues and Limitations');
    if (limSec) {
      var parsedLims = [];
      limSec.split('\n').forEach(function (line) {
        var m = line.trim().match(/^-\s+\*\*([^*]+)\*\*:\s*(.+)$/);
        if (m) {
          parsedLims.push({
            title: stripMarkdown(m[1]),
            details: stripMarkdown(m[2])
          });
        }
      });
      if (parsedLims.length) result.limitations = parsedLims;
    }

    return result;
  }

  NF.features = {
    escapeHtml: escapeHtml,
    renderInlineMarkdown: renderInlineMarkdown,
    renderSafeMarkdownToElement: renderSafeMarkdownToElement,
    parseReadme: parseReadme
  };
})();
