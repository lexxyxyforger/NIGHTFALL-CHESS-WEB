/* Nightfall Chess: markdown-renderer.js
   XSS-safe Markdown renderer with support for headings (anchor IDs & TOC),
   tables, fenced code blocks with lightweight syntax tokens, blockquotes,
   lists, safe inline formatting, relative GitHub image & Markdown link
   resolution, and safe handling of repository HTML blocks (centered header,
   HTML tables with screenshots, <details>). Never injects raw HTML. */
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

  function slugifyHeading(text, used) {
    var base = String(text || '')
      .toLowerCase()
      .replace(/`[^`]*`/g, '')
      .replace(/[^a-z0-9\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-') || 'section';
    var slug = base;
    var n = 2;
    while (used && used[slug]) {
      slug = base + '-' + n;
      n += 1;
    }
    if (used) used[slug] = true;
    return slug;
  }

  function resolveLink(href, ctx) {
    var raw = String(href || '').trim();
    if (!raw) return null;
    if (raw.charAt(0) === '#') {
      return { href: raw, external: false, anchor: raw.slice(1), isDocLink: false };
    }
    if (/^https?:\/\//i.test(raw)) {
      var safe = NF.github.safeUrl(raw, '');
      if (!safe) return null;
      return { href: safe, external: true, isDocLink: false };
    }
    if (/^(javascript|data|vbscript):/i.test(raw)) return null;

    var resolved = NF.assets.resolveRelativePath(ctx.docPath || 'README.md', raw);
    var parts = resolved.split('#');
    var targetPath = parts[0];
    var hash = parts[1] ? '#' + parts[1] : '';

    if (/\.(md|markdown)$/i.test(targetPath) && ctx.docIndex && ctx.docIndex[targetPath]) {
      return {
        href: '?doc=' + encodeURIComponent(targetPath) + hash,
        docPath: targetPath,
        anchor: parts[1] || '',
        external: false,
        isDocLink: true
      };
    }

    var blobUrl = NF.github.blobPageUrl(ctx.branch || 'main', targetPath) + hash;
    return { href: blobUrl, external: true, isDocLink: false };
  }

  function renderInline(text, ctx) {
    var clean = String(text || '').replace(/\u0000/g, '');
    return renderInlinePass(clean, ctx, [], true);
  }

  function renderInlinePass(src, ctx, tokens, isRoot) {
    function stash(html) {
      var id = '\u0000TOK' + tokens.length + '\u0000';
      tokens.push(html);
      return id;
    }

    /* 1. Inline code spans */
    src = src.replace(/`([^`]+)`/g, function (_, code) {
      return stash('<code class="inline">' + escapeHtml(code) + '</code>');
    });

    /* 2. Safe inline HTML <img> tags sometimes used in README/docs */
    src = src.replace(/<img\s+([^>]*?)\/?\s*>/gi, function (_, attrs) {
      var srcM = attrs.match(/\bsrc=["']([^"']+)["']/i);
      var altM = attrs.match(/\balt=["']([^"']*)["']/i);
      if (!srcM) return '';
      var imgUrl = NF.assets.resolveMarkdownImageUrl(ctx.docPath, srcM[1], ctx.branch, ctx.imageMap);
      if (!imgUrl) return '';
      var alt = escapeHtml(altM ? altM[1] : 'Repository image');
      return stash(
        '<span class="md-inline-img"><img src="' + escapeHtml(imgUrl) +
        '" alt="' + alt + '" loading="lazy" decoding="async" data-md-img data-lb-title="' + alt + '"></span>'
      );
    });

    /* 3. Markdown images: ![alt](src) (including linked images [![alt](img)](href)) */
    src = src.replace(/\[!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)\]\(([^)\s]+)\)/g, function (_, alt, imgSrc, title, linkHref) {
      var imgUrl = NF.assets.resolveMarkdownImageUrl(ctx.docPath, imgSrc, ctx.branch, ctx.imageMap);
      var link = resolveLink(linkHref, ctx);
      if (!imgUrl) return escapeHtml(alt || '');
      var imgHtml = '<img src="' + escapeHtml(imgUrl) + '" alt="' + escapeHtml(alt || 'Documentation graphic') +
        '" loading="lazy" decoding="async" data-md-img>';
      if (!link) return stash(imgHtml);
      return stash('<a href="' + escapeHtml(link.href) + '"' + (link.external ? ' target="_blank" rel="noopener noreferrer"' : '') + '>' + imgHtml + '</a>');
    });

    src = src.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g, function (_, alt, imgSrc, title) {
      var imgUrl = NF.assets.resolveMarkdownImageUrl(ctx.docPath, imgSrc, ctx.branch, ctx.imageMap);
      if (!imgUrl) return escapeHtml(alt || '');
      var safeAlt = escapeHtml(alt || title || NF.assets.humanTitleFromFilename(imgSrc));
      return stash(
        '<figure class="md-figure"><img src="' + escapeHtml(imgUrl) + '" alt="' + safeAlt +
        '" loading="lazy" decoding="async" data-md-img data-lb-title="' + safeAlt + '">' +
        (alt ? '<figcaption>' + escapeHtml(alt) + '</figcaption>' : '') +
        '</figure>'
      );
    });

    /* 4. Markdown links: [label](href) */
    src = src.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, function (_, label, href) {
      var link = resolveLink(href, ctx);
      var inner = renderInlinePass(label, ctx, tokens, false);
      if (!link) return inner;
      var attrs = link.external
        ? ' target="_blank" rel="noopener noreferrer"'
        : (link.isDocLink ? ' data-doc-link="' + escapeHtml(link.docPath) + '"' + (link.anchor ? ' data-doc-anchor="' + escapeHtml(link.anchor) + '"' : '') : '');
      return stash('<a href="' + escapeHtml(link.href) + '"' + attrs + '>' + inner + '</a>');
    });

    /* 5. Escape remaining plain text and strip harmless inline tags like <br>, <b>, <sub> */
    src = src.replace(/<br\s*\/?>/gi, '\n');
    src = src.replace(/<\/?(?:b|strong|em|i|sub|sup|p|div|span|center)[^>]*>/gi, '');
    src = escapeHtml(src);

    /* 6. Bold / italic */
    src = src.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    src = src.replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,;:!?]|$)/g, '$1<em>$2</em>');
    src = src.replace(/\n/g, '<br>');

    /* 7. Restore stashed safe HTML tokens only at root (supports nested inline code inside links) */
    if (isRoot) {
      for (var pass = 0; pass < 4 && /\u0000TOK\d+\u0000/.test(src); pass++) {
        src = src.replace(/\u0000TOK(\d+)\u0000/g, function (_, idx) {
          return tokens[Number(idx)] || '';
        });
      }
    }
    return src;
  }

  function highlightCode(code, lang) {
    var escaped = escapeHtml(code);
    var lower = String(lang || '').toLowerCase();
    if (!lower || lower === 'text' || lower === 'plaintext') return escaped;
    if (/^(bash|sh|shell|zsh)$/.test(lower)) {
      return escaped
        .replace(/(^|\n)(#[^\n]*)/g, '$1<span class="tok-com">$2</span>')
        .replace(/\b(git|gradle|adb|sha256sum|export|cd)\b/g, '<span class="tok-kw">$1</span>');
    }
    if (/^(kt|kotlin|java|js|javascript|ts|json)$/.test(lower)) {
      return escaped
        .replace(/(\/\/[^\n]*)/g, '<span class="tok-com">$1</span>')
        .replace(/(&quot;[^&]*?&quot;)/g, '<span class="tok-str">$1</span>')
        .replace(/\b(fun|val|var|class|object|interface|return|if|else|when|import|package|const|let|function|true|false|null)\b/g, '<span class="tok-kw">$1</span>');
    }
    return escaped;
  }

  function isTableSeparator(line) {
    return /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?$/.test(line.trim());
  }

  function splitTableRow(line) {
    var t = line.trim();
    if (t.charAt(0) === '|') t = t.slice(1);
    if (t.charAt(t.length - 1) === '|') t = t.slice(0, -1);
    return t.split('|').map(function (c) { return c.trim(); });
  }

  function parseHtmlTableBlock(htmlBlock, ctx) {
    /* Safely extract rows from GitHub HTML <table> blocks (e.g. README hero art table) */
    var rows = [];
    var trRx = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
    var trMatch;
    while ((trMatch = trRx.exec(htmlBlock)) !== null) {
      var cells = [];
      var tdRx = /<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi;
      var tdMatch;
      while ((tdMatch = tdRx.exec(trMatch[1])) !== null) {
        cells.push(renderInline(tdMatch[1].replace(/\s+/g, ' ').trim(), ctx));
      }
      if (cells.length) rows.push(cells);
    }
    if (!rows.length) return '';
    var out = '<div class="table-wrap"><table class="data-table"><tbody>';
    rows.forEach(function (r) {
      out += '<tr>' + r.map(function (c) { return '<td>' + c + '</td>'; }).join('') + '</tr>';
    });
    out += '</tbody></table></div>';
    return out;
  }

  function renderMarkdown(markdown, options) {
    var ctx = options || {};
    var lines = String(markdown || '').replace(/\r\n/g, '\n').split('\n');
    var html = [];
    var headings = [];
    var usedSlugs = {};
    var firstH1 = '';
    var i = 0;

    while (i < lines.length) {
      var raw = lines[i];
      var trimmed = raw.trim();

      if (!trimmed) {
        i += 1;
        continue;
      }

      /* Fenced code blocks */
      var fenceMatch = trimmed.match(/^```([A-Za-z0-9_-]*)/);
      if (fenceMatch) {
        var lang = fenceMatch[1] || '';
        var codeLines = [];
        i += 1;
        while (i < lines.length && !lines[i].trim().startsWith('```')) {
          codeLines.push(lines[i]);
          i += 1;
        }
        if (i < lines.length) i += 1;
        html.push(
          '<div class="md-code">' +
          (lang ? '<span class="md-code__lang">' + escapeHtml(lang) + '</span>' : '') +
          '<pre class="cmd"><code>' + highlightCode(codeLines.join('\n'), lang) + '</code></pre></div>'
        );
        continue;
      }

      /* Safe handling for <details> / </details> wrappers */
      if (/^<\/?details>/i.test(trimmed)) {
        html.push(trimmed.toLowerCase() === '<details>' ? '<details class="md-details">' : '</details>');
        i += 1;
        continue;
      }
      var summaryMatch = trimmed.match(/^<summary>([\s\S]*?)<\/summary>$/i);
      if (summaryMatch) {
        html.push('<summary>' + renderInline(summaryMatch[1], ctx) + '</summary>');
        i += 1;
        continue;
      }

      /* Safe handling for HTML <table> blocks */
      if (/^<table\b/i.test(trimmed)) {
        var tblLines = [raw];
        while (i + 1 < lines.length && !/<\/table>/i.test(tblLines[tblLines.length - 1])) {
          i += 1;
          tblLines.push(lines[i]);
        }
        i += 1;
        var parsedTbl = parseHtmlTableBlock(tblLines.join('\n'), ctx);
        if (parsedTbl) html.push(parsedTbl);
        continue;
      }

      /* Strip wrapper <div> / </div> lines while keeping inner content safe */
      if (/^<\/?div\b[^>]*>$/i.test(trimmed)) {
        i += 1;
        continue;
      }
      /* Convert standalone <h1>..</h1> or <p>..</p> tags inside README HTML header */
      var htmlHeadM = trimmed.match(/^<h([1-6])[^>]*>([\s\S]*?)<\/h\1>$/i);
      if (htmlHeadM) {
        var hlvl = Number(htmlHeadM[1]);
        var htext = htmlHeadM[2].trim();
        var hslug = slugifyHeading(htext, usedSlugs);
        if (hlvl === 1 && !firstH1) firstH1 = htext.replace(/<[^>]+>/g, '');
        headings.push({ level: hlvl, text: htext.replace(/<[^>]+>/g, ''), id: hslug });
        html.push('<h' + hlvl + ' id="' + escapeHtml(hslug) + '">' + renderInline(htext, ctx) + '</h' + hlvl + '>');
        i += 1;
        continue;
      }

      /* Horizontal rule */
      if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
        html.push('<hr class="md-hr">');
        i += 1;
        continue;
      }

      /* ATX Headings */
      var headingMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
      if (headingMatch) {
        var level = headingMatch[1].length;
        var text = headingMatch[2].replace(/\s+#*$/, '').trim();
        var plain = text.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/`([^`]+)`/g, '$1').replace(/\*\*/g, '');
        var id = slugifyHeading(plain, usedSlugs);
        if (level === 1 && !firstH1) firstH1 = plain;
        headings.push({ level: level, text: plain, id: id });
        html.push('<h' + level + ' id="' + escapeHtml(id) + '">' + renderInline(text, ctx) + '</h' + level + '>');
        i += 1;
        continue;
      }

      /* Markdown Tables */
      if (trimmed.indexOf('|') !== -1 && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
        var headers = splitTableRow(trimmed);
        i += 2;
        var bodyRows = [];
        while (i < lines.length && lines[i].trim().indexOf('|') !== -1 && lines[i].trim() !== '') {
          bodyRows.push(splitTableRow(lines[i]));
          i += 1;
        }
        var tbl = '<div class="table-wrap"><table class="data-table"><thead><tr>' +
          headers.map(function (h) { return '<th scope="col">' + renderInline(h, ctx) + '</th>'; }).join('') +
          '</tr></thead><tbody>';
        bodyRows.forEach(function (row) {
          tbl += '<tr>' + headers.map(function (_, idx) {
            return '<td>' + renderInline(row[idx] || '', ctx) + '</td>';
          }).join('') + '</tr>';
        });
        tbl += '</tbody></table></div>';
        html.push(tbl);
        continue;
      }

      /* Blockquotes */
      if (trimmed.charAt(0) === '>') {
        var quoteLines = [];
        while (i < lines.length && lines[i].trim().charAt(0) === '>') {
          quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
          i += 1;
        }
        html.push('<blockquote class="md-quote"><p>' + renderInline(quoteLines.join(' '), ctx) + '</p></blockquote>');
        continue;
      }

      /* Lists (unordered & ordered) */
      var ulMatch = raw.match(/^(\s*)([-*+])\s+(.+)$/);
      var olMatch = raw.match(/^(\s*)(\d+)\.\s+(.+)$/);
      if (ulMatch || olMatch) {
        var isOrdered = Boolean(olMatch);
        var tag = isOrdered ? 'ol' : 'ul';
        var cls = isOrdered ? 'steps md-ol' : 'dot-list md-ul';
        var items = [];
        while (i < lines.length) {
          var l = lines[i];
          var m = isOrdered ? l.match(/^\s*\d+\.\s+(.+)$/) : l.match(/^\s*[-*+]\s+(.+)$/);
          if (!m) break;
          items.push('<li>' + renderInline(m[1], ctx) + '</li>');
          i += 1;
        }
        html.push('<' + tag + ' class="' + cls + '">' + items.join('') + '</' + tag + '>');
        continue;
      }

      /* Paragraph */
      var paraLines = [];
      while (i < lines.length) {
        var pl = lines[i].trim();
        if (
          !pl ||
          pl.startsWith('```') ||
          /^#{1,6}\s+/.test(pl) ||
          pl.charAt(0) === '>' ||
          /^(-{3,}|\*{3,}|_{3,})$/.test(pl) ||
          /^(\s*)([-*+]|\d+\.)\s+/.test(lines[i]) ||
          /^<\/?(details|summary|table|div)/i.test(pl)
        ) {
          break;
        }
        paraLines.push(pl);
        i += 1;
      }
      if (paraLines.length) {
        html.push('<p>' + renderInline(paraLines.join(' '), ctx) + '</p>');
      } else {
        i += 1;
      }
    }

    return {
      html: html.join('\n'),
      headings: headings,
      title: firstH1 || ''
    };
  }

  function wireImageFallbacks(rootEl) {
    if (!rootEl) return;
    var imgs = rootEl.querySelectorAll('img[data-md-img], img[data-gh-img]');
    Array.prototype.forEach.call(imgs, function (img) {
      img.addEventListener('error', function () {
        if (img.getAttribute('data-fallback-done')) return;
        img.setAttribute('data-fallback-done', '1');
        var note = document.createElement('span');
        note.className = 'md-img-fallback';
        note.textContent = 'Image unavailable: ' + (img.getAttribute('alt') || 'GitHub asset');
        if (img.parentNode) img.parentNode.replaceChild(note, img);
      });
    });
  }

  NF.markdown = {
    escapeHtml: escapeHtml,
    render: renderMarkdown,
    renderInline: renderInline,
    wireImageFallbacks: wireImageFallbacks
  };
})();
