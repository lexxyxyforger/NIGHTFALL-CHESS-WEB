/* Nightfall Chess: main.js
   Shared page interactions: gallery lightbox, copy buttons, FAQ exclusivity,
   opponent roster filter, footer year and small progressive enhancements. */
(function () {
  'use strict';

  var NF = window.NF;

  /* ---------- Clipboard ---------- */
  function copyWithFallback(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).catch(function () {
        return legacyCopy(text);
      });
    }
    return legacyCopy(text);
  }

  function legacyCopy(text) {
    return new Promise(function (resolve, reject) {
      var area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.top = '-1000px';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      area.setSelectionRange(0, text.length);
      var ok = false;
      try {
        ok = document.execCommand('copy');
      } catch (error) {
        ok = false;
      }
      document.body.removeChild(area);
      if (ok) resolve();
      else reject(new Error('copy failed'));
    });
  }

  function initCopyButtons() {
    var buttons = document.querySelectorAll('[data-copy]');
    Array.prototype.forEach.call(buttons, function (button) {
      button.addEventListener('click', function () {
        var value = button.getAttribute('data-copy') || '';
        var label = button.querySelector('span');
        var use = button.querySelector('use');
        copyWithFallback(value)
          .then(function () {
            button.classList.add('is-copied');
            if (label) label.textContent = 'Copied';
            if (use) use.setAttribute('href', '#i-check');
            NF.toast(button.getAttribute('data-copy-toast') || 'Copied to clipboard.');
          })
          .catch(function () {
            NF.toast('Copy did not work in this browser. Select the text and copy it manually.');
          })
          .then(function () {
            window.setTimeout(function () {
              button.classList.remove('is-copied');
              if (label) label.textContent = button.getAttribute('data-copy-label') || 'Copy';
              if (use) use.setAttribute('href', '#i-copy');
            }, 2200);
          });
      });
    });
  }

  /* ---------- Gallery lightbox ---------- */
  function initLightbox() {
    var dialog = document.getElementById('lightbox');
    if (!dialog) return;

    var triggers = Array.prototype.slice.call(document.querySelectorAll('[data-lightbox]'));
    NF.refreshLightbox = function () {
      triggers = Array.prototype.slice.call(document.querySelectorAll('[data-lightbox]'));
    };

    var stage = dialog.querySelector('[data-lb-stage]');
    var counter = dialog.querySelector('[data-lb-counter]');
    var titleEl = dialog.querySelector('[data-lb-title]');
    var descEl = dialog.querySelector('[data-lb-desc]');
    var prevBtn = dialog.querySelector('[data-lb-prev]');
    var nextBtn = dialog.querySelector('[data-lb-next]');
    var closeBtn = dialog.querySelector('[data-lb-close]');
    var currentIndex = 0;
    var lastTrigger = null;
    var hasModal = typeof dialog.showModal === 'function';

    function svgIcon(id, extraClass) {
      var ns = 'http://www.w3.org/2000/svg';
      var svg = document.createElementNS(ns, 'svg');
      svg.setAttribute('class', 'icon ' + (extraClass || ''));
      svg.setAttribute('aria-hidden', 'true');
      var use = document.createElementNS(ns, 'use');
      use.setAttribute('href', '#' + id);
      svg.appendChild(use);
      return svg;
    }

    function render(index) {
      currentIndex = index;
      var trigger = triggers[currentIndex];
      var kind = trigger.getAttribute('data-lb-kind') || 'image';
      var title = trigger.getAttribute('data-lb-title') || '';
      var desc = trigger.getAttribute('data-lb-desc') || '';
      var meta = trigger.getAttribute('data-lb-meta') || '';
      var capture = trigger.getAttribute('data-lb-capture') || '';

      stage.innerHTML = '';
      if (kind === 'pending') {
        var box = document.createElement('div');
        box.className = 'lb-pending';
        var iconWrap = document.createElement('span');
        iconWrap.className = 'lb-pending__icon';
        iconWrap.appendChild(svgIcon('i-image'));
        box.appendChild(iconWrap);

        var heading = document.createElement('strong');
        heading.textContent = 'Screenshot pending';
        box.appendChild(heading);

        var note = document.createElement('p');
        note.textContent =
          'No runtime device screenshot is committed to the repository yet, so this slot is a labelled placeholder rather than a mock app screen.';
        box.appendChild(note);

        if (meta) {
          var code = document.createElement('code');
          code.textContent = meta;
          box.appendChild(code);
        }

        if (capture) {
          var captureNote = document.createElement('p');
          captureNote.textContent = capture;
          box.appendChild(captureNote);
        }
        stage.appendChild(box);
      } else {
        var img = document.createElement('img');
        img.src = trigger.getAttribute('data-lb-src') || '';
        img.alt = trigger.getAttribute('data-lb-alt') || title;
        img.decoding = 'async';
        stage.appendChild(img);
      }

      if (titleEl) titleEl.textContent = title;
      if (descEl) descEl.textContent = desc;
      if (counter) counter.textContent = currentIndex + 1 + ' / ' + triggers.length;

      var multiple = triggers.length > 1;
      if (prevBtn) prevBtn.hidden = !multiple;
      if (nextBtn) nextBtn.hidden = !multiple;
      [prevBtn, nextBtn].forEach(function (btn) {
        if (!btn) return;
        btn.disabled = !multiple;
      });
    }

    function step(direction) {
      if (triggers.length < 2) return;
      var next = (currentIndex + direction + triggers.length) % triggers.length;
      render(next);
    }

    function closeLightbox() {
      if (hasModal) {
        if (dialog.open) dialog.close();
      } else {
        dialog.removeAttribute('open');
        dialog.classList.remove('is-fallback');
        document.body.classList.remove('no-scroll');
        restoreFocus();
      }
    }

    function restoreFocus() {
      if (lastTrigger && typeof lastTrigger.focus === 'function') {
        lastTrigger.focus({ preventScroll: true });
      }
      lastTrigger = null;
    }

    function openLightbox(index, trigger) {
      lastTrigger = trigger;
      render(index);
      if (hasModal) {
        if (!dialog.open) dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
        dialog.classList.add('is-fallback');
      }
      document.body.classList.add('no-scroll');
      if (closeBtn) closeBtn.focus({ preventScroll: true });
    }

    document.addEventListener('click', function (event) {
      var trigger = event.target.closest('[data-lightbox]');
      if (!trigger) return;
      NF.refreshLightbox();
      var idx = triggers.indexOf(trigger);
      if (idx !== -1) openLightbox(idx, trigger);
    });

    if (prevBtn) prevBtn.addEventListener('click', function () { step(-1); });
    if (nextBtn) nextBtn.addEventListener('click', function () { step(1); });
    if (closeBtn) closeBtn.addEventListener('click', closeLightbox);

    dialog.addEventListener('click', function (event) {
      if (event.target === dialog) closeLightbox();
    });

    dialog.addEventListener('close', function () {
      document.body.classList.remove('no-scroll');
      dialog.classList.remove('is-fallback');
      restoreFocus();
    });

    dialog.addEventListener('cancel', function (event) {
      if (!hasModal) {
        event.preventDefault();
        closeLightbox();
      }
    });

    document.addEventListener('keydown', function (event) {
      var isOpen = dialog.hasAttribute('open');
      if (!isOpen) return;
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        step(-1);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        step(1);
      } else if (event.key === 'Escape' && !hasModal) {
        closeLightbox();
      }
    });
  }

  /* ---------- FAQ: native details plus one-open-at-a-time fallback ---------- */
  function initFaq() {
    var groups = document.querySelectorAll('[data-faq-group]');
    Array.prototype.forEach.call(groups, function (group) {
      var items = Array.prototype.slice.call(group.querySelectorAll('details.faq'));
      items.forEach(function (item) {
        item.addEventListener('toggle', function () {
          if (!item.open) return;
          items.forEach(function (other) {
            if (other !== item && other.open) other.open = false;
          });
        });
      });
    });
  }

  /* ---------- Opponent roster filter ---------- */
  function initBotFilter() {
    var bar = document.querySelector('[data-bot-filter]');
    var grid = document.querySelector('[data-bot-grid]');
    if (!bar || !grid) return;

    var buttons = Array.prototype.slice.call(bar.querySelectorAll('[data-filter]'));
    var cards = Array.prototype.slice.call(grid.querySelectorAll('[data-bot-group]'));
    var status = document.querySelector('[data-bot-status]');

    function countFor(filter) {
      if (filter === 'all') return cards.length;
      return cards.filter(function (card) {
        return card.getAttribute('data-bot-group') === filter;
      }).length;
    }

    buttons.forEach(function (button) {
      var count = button.querySelector('.filter-btn__count');
      if (count) count.textContent = String(countFor(button.getAttribute('data-filter')));
    });

    function apply(filter) {
      var shown = 0;
      buttons.forEach(function (button) {
        button.setAttribute('aria-pressed', button.getAttribute('data-filter') === filter ? 'true' : 'false');
      });
      cards.forEach(function (card) {
        var match = filter === 'all' || card.getAttribute('data-bot-group') === filter;
        card.hidden = !match;
        if (match) shown += 1;
      });
      if (status) {
        status.textContent = 'Showing ' + shown + ' of ' + cards.length + ' sampled opponents.';
      }
    }

    buttons.forEach(function (button) {
      button.addEventListener('click', function () {
        apply(button.getAttribute('data-filter'));
      });
    });

    apply('all');
  }

  function initYear() {
    var year = String(new Date().getFullYear());
    Array.prototype.forEach.call(document.querySelectorAll('[data-year]'), function (el) {
      el.textContent = year;
    });
  }

  NF.ready(function () {
    initCopyButtons();
    initLightbox();
    initFaq();
    initBotFilter();
    initYear();
  });
})();
