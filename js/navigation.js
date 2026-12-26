/* Nightfall Chess: navigation.js
   Sticky header state, scroll progress, Explore dropdown, mobile menu and
   back-to-top. Shared namespace and DOM-ready helper live here. */
(function () {
  'use strict';

  var NF = (window.NF = window.NF || {});

  NF.root = function () {
    return (document.body && document.body.getAttribute('data-root')) || '';
  };

  NF.ready = function (fn) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', fn, { once: true });
    } else {
      fn();
    }
  };

  NF.prefersReducedMotion = function () {
    return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  };

  NF.formatNumber = function (value) {
    var n = Number(value);
    if (!isFinite(n)) return String(value);
    return n.toLocaleString('en-US');
  };

  NF.toast = function (message) {
    var toast = document.getElementById('nf-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'nf-toast';
      toast.className = 'toast';
      toast.setAttribute('role', 'status');
      toast.setAttribute('aria-live', 'polite');
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add('is-visible');
    window.clearTimeout(toast._nfTimer);
    toast._nfTimer = window.setTimeout(function () {
      toast.classList.remove('is-visible');
    }, 3200);
  };

  function initNavigation() {
    var header = document.querySelector('.site-header');
    var progress = document.querySelector('.scroll-progress span');
    var navToggle = document.querySelector('.nav-toggle');
    var mobileMenu = document.getElementById('mobile-menu');
    var backdrop = document.getElementById('mobile-menu-backdrop');
    var backToTop = document.querySelector('.back-to-top');
    var dropdown = document.querySelector('.nav-dropdown');
    var dropdownToggle = dropdown ? dropdown.querySelector('.nav-dropdown__toggle') : null;
    var dropdownPanel = dropdown ? dropdown.querySelector('.nav-dropdown__panel') : null;
    var desktopQuery = window.matchMedia('(min-width: 961px)');
    var ticking = false;

    function updateScrollState() {
      var y = window.scrollY || window.pageYOffset || 0;
      var doc = document.documentElement;
      var scrollable = Math.max(1, doc.scrollHeight - window.innerHeight);
      if (header) header.classList.toggle('is-scrolled', y > 4);
      if (progress) progress.style.transform = 'scaleX(' + Math.min(1, Math.max(0, y / scrollable)) + ')';
      if (backToTop) {
        var show = y > 620;
        backToTop.classList.toggle('is-visible', show);
        backToTop.setAttribute('tabindex', show ? '0' : '-1');
        backToTop.setAttribute('aria-hidden', show ? 'false' : 'true');
      }
      ticking = false;
    }

    function onScroll() {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(updateScrollState);
      }
    }

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    updateScrollState();

    if (backToTop) {
      backToTop.addEventListener('click', function () {
        window.scrollTo({ top: 0, behavior: NF.prefersReducedMotion() ? 'auto' : 'smooth' });
        header && header.querySelector('.brand') && header.querySelector('.brand').focus({ preventScroll: true });
      });
    }

    /* ---------- Explore dropdown (desktop) ---------- */
    function setDropdown(open, focusFirst) {
      if (!dropdown || !dropdownToggle || !dropdownPanel) return;
      dropdownToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      dropdownPanel.hidden = !open;
      if (open && focusFirst) {
        var first = dropdownPanel.querySelector('a');
        if (first) first.focus();
      }
    }

    if (dropdown && dropdownToggle && dropdownPanel) {
      dropdownToggle.addEventListener('click', function () {
        var open = dropdownToggle.getAttribute('aria-expanded') !== 'true';
        setDropdown(open, false);
      });

      dropdownToggle.addEventListener('keydown', function (event) {
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          setDropdown(true, true);
        } else if (event.key === 'Escape') {
          setDropdown(false, false);
          dropdownToggle.focus();
        }
      });

      document.addEventListener('click', function (event) {
        if (dropdownToggle.getAttribute('aria-expanded') === 'true' && !dropdown.contains(event.target)) {
          setDropdown(false, false);
        }
      });

      dropdown.addEventListener('focusout', function () {
        window.setTimeout(function () {
          if (!dropdown.contains(document.activeElement)) setDropdown(false, false);
        }, 0);
      });

      dropdown.addEventListener('keydown', function (event) {
        if (event.key === 'Escape') {
          setDropdown(false, false);
          dropdownToggle.focus();
        }
      });
    }

    /* ---------- Mobile menu ---------- */
    function focusableInMenu() {
      if (!mobileMenu) return [];
      return Array.prototype.slice.call(
        mobileMenu.querySelectorAll('a[href], button:not([disabled])')
      );
    }

    function setMenu(open, restoreFocus) {
      if (!navToggle || !mobileMenu) return;
      mobileMenu.hidden = !open;
      if (backdrop) backdrop.hidden = !open;
      navToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      navToggle.setAttribute('aria-label', open ? 'Close navigation menu' : 'Open navigation menu');
      document.body.classList.toggle('no-scroll', open);
      if (open) {
        var first = focusableInMenu()[0];
        if (first) first.focus({ preventScroll: true });
      } else if (restoreFocus) {
        navToggle.focus({ preventScroll: true });
      }
    }

    if (navToggle && mobileMenu) {
      setMenu(false, false);

      navToggle.addEventListener('click', function () {
        setMenu(mobileMenu.hidden, false);
      });

      mobileMenu.addEventListener('click', function (event) {
        var link = event.target.closest('a');
        if (link) setMenu(false, false);
      });

      if (backdrop) {
        backdrop.addEventListener('click', function () {
          setMenu(false, true);
        });
      }

      document.addEventListener('keydown', function (event) {
        if (mobileMenu.hidden) return;
        if (event.key === 'Escape') {
          setMenu(false, true);
          return;
        }
        if (event.key !== 'Tab') return;
        var items = [navToggle].concat(focusableInMenu());
        if (!items.length) return;
        var first = items[0];
        var last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      });

      var onBreakpoint = function (event) {
        if (event.matches && !mobileMenu.hidden) setMenu(false, false);
      };

      if (desktopQuery.addEventListener) desktopQuery.addEventListener('change', onBreakpoint);
      else if (desktopQuery.addListener) desktopQuery.addListener(onBreakpoint);
    }
  }

  NF.ready(initNavigation);
})();
