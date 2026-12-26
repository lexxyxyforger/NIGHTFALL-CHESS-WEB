/* Nightfall Chess: animations.js
   Scroll reveals and factual number counters. Everything resolves to the
   final visible state when motion is reduced or IntersectionObserver is absent. */
(function () {
  'use strict';

  var NF = window.NF;

  function finalText(el) {
    var target = Number(el.getAttribute('data-count'));
    var suffix = el.getAttribute('data-count-suffix') || '';
    return (isFinite(target) ? NF.formatNumber(target) : el.textContent) + suffix;
  }

  function animateCounter(el) {
    if (el.getAttribute('data-count-done') === 'true') return;
    el.setAttribute('data-count-done', 'true');

    var target = Number(el.getAttribute('data-count'));
    if (!isFinite(target)) return;
    var suffix = el.getAttribute('data-count-suffix') || '';
    var reduce = NF.prefersReducedMotion();
    var start = null;
    var duration = 950;

    if (reduce) {
      el.textContent = finalText(el);
      return;
    }

    function tick(now) {
      if (start === null) start = now;
      var progress = Math.min(1, (now - start) / duration);
      var eased = 1 - Math.pow(1 - progress, 3);
      el.textContent = NF.formatNumber(Math.round(target * eased)) + suffix;
      if (progress < 1) {
        window.requestAnimationFrame(tick);
      } else {
        el.textContent = finalText(el);
      }
    }

    el.textContent = NF.formatNumber(0) + suffix;
    window.requestAnimationFrame(tick);
  }

  NF.ready(function () {
    var reveals = Array.prototype.slice.call(document.querySelectorAll('[data-reveal]'));
    var counters = Array.prototype.slice.call(document.querySelectorAll('[data-count]'));
    var canObserve = 'IntersectionObserver' in window && !NF.prefersReducedMotion();

    if (!canObserve) {
      reveals.forEach(function (el) { el.classList.add('is-visible'); });
      counters.forEach(function (el) {
        el.textContent = finalText(el);
        el.setAttribute('data-count-done', 'true');
      });
      return;
    }

    var revealObserver = new IntersectionObserver(
      function (entries, observer) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.08, rootMargin: '0px 0px -6% 0px' }
    );

    reveals.forEach(function (el) { revealObserver.observe(el); });

    /* Safety net: anything already on screen or taller than the viewport
       must never remain hidden if an observer callback is delayed. */
    window.setTimeout(function () {
      reveals.forEach(function (el) {
        var rect = el.getBoundingClientRect();
        if (rect.top < window.innerHeight * 0.96 && rect.bottom > 0) {
          el.classList.add('is-visible');
          revealObserver.unobserve(el);
        }
      });
    }, 450);

    var counterObserver = new IntersectionObserver(
      function (entries, observer) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          animateCounter(entry.target);
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.35 }
    );

    counters.forEach(function (el) { counterObserver.observe(el); });
  });
})();
