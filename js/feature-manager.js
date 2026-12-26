/* Nightfall Chess: feature-manager.js
   Safe Markdown delegation + structured extraction from live GitHub README.md
   (supporting both v3 and v4 README layouts) with fallback to site-data.json. */
(function () {
  'use strict';

  var NF = (window.NF = window.NF || {});

  function escapeHtml(str) {
    return NF.markdown ? NF.markdown.escapeHtml(str) : String(str || '');
  }

  function renderSafeMarkdownToElement(container, markdown, opts) {
    if (!container) return;
    if (NF.markdown) {
      var res = NF.markdown.render(markdown, opts || {});
      container.innerHTML = res.html;
      NF.markdown.wireImageFallbacks(container);
      return res;
    }
    container.textContent = String(markdown || '');
    return { html: '', headings: [], title: '' };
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
      rows.push(line.slice(1, -1).split('|').map(function (c) { return c.trim(); }));
    }
    return rows;
  }

  function extractSection(markdown, headingTitle) {
    var escaped = headingTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    var rx = new RegExp('(?:^|\\n)##\\s+' + escaped + '\\s*\\n([\\s\\S]*?)(?=\\n##\\s+|$)', 'i');
    var m = markdown.match(rx);
    return m ? m[1].trim() : '';
  }

  function extractBullets(block) {
    if (!block) return [];
    return String(block)
      .split('\n')
      .map(function (l) { return l.trim(); })
      .filter(function (l) { return /^[-*]\s+/.test(l); })
      .map(function (l) { return stripMarkdown(l.replace(/^[-*]\s+/, '')); });
  }

  function slugify(str) {
    return String(str || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }

  function stripLeadingEmoji(str) {
    return String(str || '').replace(/^[^\w\sA-Za-z0-9]+/, '').trim();
  }

  function parseBulletSectionToGroup(md, heading, id, status) {
    var sec = extractSection(md, heading);
    if (!sec) return null;
    var items = [];
    sec.split('\n').forEach(function (line) {
      var t = line.trim();
      if (!/^[-*]\s+/.test(t)) return;
      var body = t.replace(/^[-*]\s+/, '');
      var kv = body.match(/^\*\*([^*]+)\*\*\s*(?:[—-]|[:])\s*(.+)$/);
      if (kv) {
        items.push({ name: stripMarkdown(kv[1]), status: status || 'Implemented', details: stripMarkdown(kv[2]) });
      } else {
        var boldOnly = body.match(/^\*\*([^*]+)\*\*\s*(.*)$/);
        if (boldOnly) {
          items.push({
            name: stripMarkdown(boldOnly[1]),
            status: status || 'Implemented',
            details: stripMarkdown(boldOnly[2] || boldOnly[1])
          });
        } else {
          items.push({ name: heading, status: status || 'Implemented', details: stripMarkdown(body) });
        }
      }
    });
    if (!items.length) return null;
    return { id: id, title: heading, status: status || 'Implemented', items: items };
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

    /* Extract Version & Package ID from Version Information table or inline text */
    var verTableSec = extractSection(md, 'Version Information');
    if (verTableSec) {
      parseMarkdownTable(verTableSec).slice(1).forEach(function (row) {
        if (row.length < 2) return;
        var k = stripMarkdown(row[0]);
        var v = stripMarkdown(row[1]);
        if (/Application ID/i.test(k)) result.packageId = v;
        if (/Source Version/i.test(k)) result.sourceVersion = v;
        if (/Target.*Min SDK/i.test(k)) {
          var nums = v.match(/(\d+)/g);
          if (nums && nums.length >= 3) {
            result.requirements.targetSdk = Number(nums[0]);
            if (nums[2] === '26') result.requirements.minAndroid = 'Android 8.0+ (API 26)';
          }
        }
      });
    } else {
      var verM = md.match(/Version\s+`([^`]+)`/i);
      if (verM) result.sourceVersion = verM[1].trim();
      var pkgM = md.match(/Package ID:\s*`([^`]+)`/i);
      if (pkgM) result.packageId = pkgM[1].trim();
    }

    /* Dynamic stats extracted safely from documented README text */
    var puzzlesM = md.match(/([\d,]+)\s+(?:Offline|tactical|offline\s+tactics?)\s+Puzzles/i);
    if (puzzlesM) {
      var pv = Number(puzzlesM[1].replace(/,/g, ''));
      if (isFinite(pv) && pv > 0) result.stats.puzzles = pv;
    }
    var botsM = md.match(/(\d+)\s+(?:AI\s+personalities|Built-In\s+AI\s+Opponents|AI\s+opponents)/i);
    if (botsM) {
      var bv = Number(botsM[1]);
      if (isFinite(bv) && bv > 0) result.stats.aiOpponents = bv;
    }
    var variantsM = md.match(/(\d+)\s+(?:Playable\s+)?[Cc]hess\s+[Vv]ariants/);
    if (variantsM) {
      var vv = Number(variantsM[1]);
      if (isFinite(vv) && vv > 0) result.stats.variants = vv;
    }
    var tiersM = md.match(/(\d+)-Tier\s+(?:Local\s+League|Competitive\s+League|Ranked\s+League)/i);
    if (tiersM) {
      var tv = Number(tiersM[1]);
      if (isFinite(tv) && tv > 0) result.stats.leagueTiers = tv;
    }
    var openingsM = md.match(/([\d,]+)\s+(?:CC0\s+ECO\s+opening\s+lines|lines,\s*CC0)/i);
    if (openingsM) {
      var ov = Number(openingsM[1].replace(/,/g, ''));
      if (isFinite(ov) && ov > 0) result.stats.openings = ov;
    }

    /* Hero / About summary + Key Features pillars */
    var heroDescM = md.match(/<p>(An offline-first Android chess platform[^<]+)<\/p>/i);
    if (heroDescM) result.about.summary = heroDescM[1].trim();

    var keyFeatGroup = parseBulletSectionToGroup(md, 'Key Features', 'key-features', 'Implemented');
    if (keyFeatGroup) {
      result.about.pillars = keyFeatGroup.items.map(function (it) {
        return { title: it.name, text: it.details };
      });
    }

    /* v3 About fallback */
    var aboutSec = extractSection(md, 'About the Project');
    if (aboutSec) {
      var paras = [];
      var pillars = [];
      aboutSec.split('\n').forEach(function (line) {
        var t = line.trim();
        var b = t.match(/^-\s+\*\*([^*]+)\*\*:\s*(.+)$/);
        if (b) pillars.push({ title: stripMarkdown(b[1]), text: stripMarkdown(b[2]) });
        else if (t && !t.startsWith('-') && !t.startsWith('#') && !t.startsWith('---')) paras.push(stripMarkdown(t));
      });
      if (paras.length) result.about.summary = paras[0];
      if (pillars.length) result.about.pillars = pillars;
    }

    /* Feature Groups: first check v3 <details> tables, else parse v4 modular sections */
    var featuresSec = extractSection(md, 'Features');
    var parsedGroups = [];
    if (featuresSec) {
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
          parsedGroups.push({ id: slugify(groupTitle), title: groupTitle, status: groupStatus, items: items });
        }
      }
    }

    if (!parsedGroups.length) {
      [
        ['Key Features', 'key-features'],
        ['Gameplay Modes', 'gameplay-modes'],
        ['AI Opponents', 'ai-opponents'],
        ['Ranked & Elo', 'ranked-elo'],
        ['Puzzles & Training', 'puzzles-training'],
        ['Game Analysis & Review', 'game-analysis'],
        ['Events, Chess Pass & Customization', 'events-customization'],
        ['Architecture Highlights', 'architecture-highlights']
      ].forEach(function (pair) {
        var g = parseBulletSectionToGroup(md, pair[0], pair[1], 'Implemented');
        if (g) parsedGroups.push(g);
      });
    }
    if (parsedGroups.length) result.featureGroups = parsedGroups;

    /* Technology Stack table (2 or 3 columns) */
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
        } else if (techRows[t].length === 2) {
          parsedStack.push({
            layer: stripMarkdown(techRows[t][0]),
            technology: stripMarkdown(techRows[t][1]),
            details: 'Verified in README.md'
          });
        }
      }
      if (parsedStack.length) result.techStack = parsedStack;
    }

    /* Roadmap (supports both v4 flat ## Roadmap and v3 ### Planned / Currently In Progress) */
    var roadmapSec = extractSection(md, 'Roadmap') || extractSection(md, 'Development Roadmap');
    if (roadmapSec) {
      var inProgMatch = roadmapSec.match(/###\s+Currently In Progress\s*\n([\s\S]*?)(?=\n###|$)/i);
      var plannedMatch = roadmapSec.match(/###\s+Planned\s*\n([\s\S]*?)(?=\n###|$)/i);
      var inProg = extractBullets(inProgMatch && inProgMatch[1]);
      var planned = extractBullets(plannedMatch && plannedMatch[1]);
      if (!inProg.length && !planned.length) {
        planned = extractBullets(roadmapSec);
      }
      if (inProg.length) result.roadmap.inProgress = inProg;
      if (planned.length) result.roadmap.planned = planned;
    }

    /* Installation requirements */
    var installSec = extractSection(md, 'Installation');
    if (installSec) {
      var reqLine = installSec.match(/\*\*Requirements\*\*:\s*(.+)/i);
      if (reqLine) {
        var cleanReq = stripMarkdown(reqLine[1]);
        if (/Android\s+8\.0/i.test(cleanReq)) result.requirements.minAndroid = 'Android 8.0+ (API 26)';
        if (/arm64-v8a/i.test(cleanReq)) result.requirements.abi = 'arm64-v8a';
      }
    }

    /* Known Issues and Limitations */
    var limSec = extractSection(md, 'Known Issues and Limitations');
    if (limSec) {
      var parsedLims = [];
      limSec.split('\n').forEach(function (line) {
        var m = line.trim().match(/^-\s+\*\*([^*]+)\*\*:\s*(.+)$/);
        if (m) parsedLims.push({ title: stripMarkdown(m[1]), details: stripMarkdown(m[2]) });
      });
      if (parsedLims.length) result.limitations = parsedLims;
    }

    return result;
  }

  NF.features = {
    escapeHtml: escapeHtml,
    renderSafeMarkdownToElement: renderSafeMarkdownToElement,
    parseReadme: parseReadme
  };
})();
