/* Nightfall Chess: charts.js
   Draws the evaluation chart from window.NF_EVAL_TRACE. The trace in
   js/chart-data.js is generated from assets/data/eval-trace.json, which comes
   from the Android project's JVM test fixture (player-vs-bot.evals.json).
   The chart is interactive with a pointer or with the arrow keys. */
(function () {
  'use strict';

  var NF = window.NF;
  if (!NF) return;

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var VIEW_W = 720;
  var VIEW_H = 300;
  var PLOT = { left: 50, right: 706, top: 16, bottom: 252 };
  var Y_MIN = -1.5; /* pawns, lower bound of the plotting scale */
  var Y_MAX = 14.5; /* pawns, upper bound of the plotting scale */
  var Y_TICKS = [0, 4, 8, 12];
  var X_TICKS = [0, 20, 40, 60, 80, 100, 114];

  function svgEl(tag, attrs) {
    var el = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (key) {
        el.setAttribute(key, String(attrs[key]));
      });
    }
    return el;
  }

  function formatPawns(cp) {
    var value = cp / 100;
    var sign = value > 0 ? '+' : value < 0 ? '-' : '';
    return sign + Math.abs(value).toFixed(2);
  }

  function xFor(index, count) {
    return PLOT.left + (index / (count - 1)) * (PLOT.right - PLOT.left);
  }

  function yFor(cp) {
    return PLOT.top + ((Y_MAX - cp / 100) / (Y_MAX - Y_MIN)) * (PLOT.bottom - PLOT.top);
  }

  function describe(point) {
    if (point.kind === 'mate') {
      return {
        title: 'Mate in ' + point.mate,
        detail: 'Ply ' + point.ply + ' · plotted score ' + formatPawns(point.cp) + ', mate scores use a bounded scale'
      };
    }
    if (point.kind === 'final') {
      return {
        title: formatPawns(point.cp) + ' terminal marker',
        detail: 'Ply ' + point.ply + ' · end of the test fixture'
      };
    }
    return {
      title: formatPawns(point.cp),
      detail: 'Ply ' + point.ply + ' · centipawns, White\u2019s perspective'
    };
  }

  function buildChart(host, series) {
    var count = series.length;
    if (count < 2) return;

    var baseLabel =
      'Evaluation chart. First-line Stockfish scores from White\u2019s perspective across ' +
      count +
      ' positions in a 58-move test game. Use the left and right arrow keys to step through positions.';

    host.innerHTML = '';
    host.setAttribute('role', 'img');
    host.setAttribute('tabindex', '0');
    host.setAttribute('aria-label', baseLabel);

    var svg = svgEl('svg', {
      viewBox: '0 0 ' + VIEW_W + ' ' + VIEW_H,
      'aria-hidden': 'true',
      focusable: 'false'
    });

    /* Horizontal grid lines and y-axis labels (in pawns). */
    Y_TICKS.forEach(function (tick) {
      var y = yFor(tick * 100);
      svg.appendChild(
        svgEl('line', {
          x1: PLOT.left,
          x2: PLOT.right,
          y1: y.toFixed(2),
          y2: y.toFixed(2),
          class: tick === 0 ? 'eval-chart__zero' : 'eval-chart__grid'
        })
      );
      var label = svgEl('text', {
        x: PLOT.left - 9,
        y: (y + 4).toFixed(2),
        'text-anchor': 'end',
        class: 'eval-chart__label'
      });
      label.textContent = tick === 0 ? '0.0' : '+' + tick.toFixed(1);
      svg.appendChild(label);
    });

    /* Vertical grid lines and x-axis labels (move plies). */
    X_TICKS.forEach(function (tick) {
      if (tick >= count) return;
      var x = xFor(tick, count);
      svg.appendChild(
        svgEl('line', {
          x1: x.toFixed(2),
          x2: x.toFixed(2),
          y1: PLOT.top,
          y2: PLOT.bottom,
          class: 'eval-chart__grid'
        })
      );
      var label = svgEl('text', {
        x: x.toFixed(2),
        y: PLOT.bottom + 20,
        'text-anchor': 'middle',
        class: 'eval-chart__label'
      });
      label.textContent = String(tick);
      svg.appendChild(label);
    });

    var axisNote = svgEl('text', {
      x: PLOT.right,
      y: PLOT.bottom + 36,
      'text-anchor': 'end',
      class: 'eval-chart__label'
    });
    axisNote.textContent = 'Move ply \u00b7 scores in pawns';
    svg.appendChild(axisNote);

    /* Area between the curve and the zero line. */
    var zeroY = yFor(0);
    var areaParts = ['M ' + xFor(0, count).toFixed(2) + ' ' + zeroY.toFixed(2)];
    var lineParts = [];
    series.forEach(function (point, index) {
      var x = xFor(index, count).toFixed(2);
      var y = yFor(point.cp).toFixed(2);
      areaParts.push('L ' + x + ' ' + y);
      lineParts.push((index === 0 ? 'M ' : 'L ') + x + ' ' + y);
    });
    areaParts.push('L ' + xFor(count - 1, count).toFixed(2) + ' ' + zeroY.toFixed(2) + ' Z');

    svg.appendChild(svgEl('path', { d: areaParts.join(' '), class: 'eval-chart__area' }));
    svg.appendChild(svgEl('path', { d: lineParts.join(' '), class: 'eval-chart__line' }));

    /* Terminal marker. */
    var last = series[count - 1];
    svg.appendChild(
      svgEl('circle', {
        cx: xFor(count - 1, count).toFixed(2),
        cy: yFor(last.cp).toFixed(2),
        r: 4.5,
        class: 'eval-chart__dot'
      })
    );

    /* Hover/keyboard cursor elements, hidden until needed. */
    var hoverLine = svgEl('line', {
      x1: 0,
      x2: 0,
      y1: PLOT.top,
      y2: PLOT.bottom,
      class: 'eval-chart__hover-line',
      visibility: 'hidden'
    });
    var hoverDot = svgEl('circle', { cx: 0, cy: 0, r: 5.5, class: 'eval-chart__dot', visibility: 'hidden' });
    svg.appendChild(hoverLine);
    svg.appendChild(hoverDot);
    host.appendChild(svg);

    var tooltip = document.createElement('div');
    tooltip.className = 'eval-chart__tooltip';
    tooltip.setAttribute('aria-hidden', 'true');
    var tipValue = document.createElement('span');
    var tipDetail = document.createElement('small');
    tooltip.appendChild(tipValue);
    tooltip.appendChild(tipDetail);
    host.appendChild(tooltip);

    var live = host.parentNode.querySelector('[data-eval-live]');
    var activeIndex = -1;

    function placeTooltip(index) {
      var point = series[index];
      var info = describe(point);
      tipValue.textContent = info.title;
      tipDetail.textContent = info.detail;

      var x = xFor(index, count);
      var y = yFor(point.cp);
      hoverLine.setAttribute('x1', x.toFixed(2));
      hoverLine.setAttribute('x2', x.toFixed(2));
      hoverDot.setAttribute('cx', x.toFixed(2));
      hoverDot.setAttribute('cy', y.toFixed(2));
      hoverLine.setAttribute('visibility', 'visible');
      hoverDot.setAttribute('visibility', 'visible');
      tooltip.classList.add('is-visible');

      var hostRect = host.getBoundingClientRect();
      var svgRect = svg.getBoundingClientRect();
      var px = svgRect.left - hostRect.left + (x / VIEW_W) * svgRect.width;
      var py = svgRect.top - hostRect.top + (y / VIEW_H) * svgRect.height;
      var tipWidth = tooltip.offsetWidth || 150;
      var left = px + 14;
      if (left + tipWidth > hostRect.width - 4) left = px - tipWidth - 14;
      left = Math.max(4, left);
      var top = Math.max(4, Math.min(py - 46, hostRect.height - (tooltip.offsetHeight || 48) - 4));
      tooltip.style.left = left.toFixed(1) + 'px';
      tooltip.style.top = top.toFixed(1) + 'px';
    }

    function setActive(index, announce) {
      activeIndex = Math.max(0, Math.min(count - 1, index));
      var point = series[activeIndex];
      var info = describe(point);
      placeTooltip(activeIndex);
      host.setAttribute(
        'aria-label',
        baseLabel + ' Position ' + (activeIndex + 1) + ' of ' + count + ': ' + info.title + ', ' + info.detail + '.'
      );
      if (announce && live) {
        live.textContent = 'Position ' + (activeIndex + 1) + ' of ' + count + ': ' + info.title + ', ply ' + point.ply + '.';
      }
    }

    function clearActive() {
      activeIndex = -1;
      hoverLine.setAttribute('visibility', 'hidden');
      hoverDot.setAttribute('visibility', 'hidden');
      tooltip.classList.remove('is-visible');
      host.setAttribute('aria-label', baseLabel);
    }

    function indexFromEvent(event) {
      var svgRect = svg.getBoundingClientRect();
      if (!svgRect.width) return 0;
      var localX = ((event.clientX - svgRect.left) / svgRect.width) * VIEW_W;
      var ratio = (localX - PLOT.left) / (PLOT.right - PLOT.left);
      return Math.max(0, Math.min(count - 1, Math.round(ratio * (count - 1))));
    }

    svg.addEventListener('pointermove', function (event) {
      if (event.pointerType === 'touch' && event.buttons === 0) {
        setActive(indexFromEvent(event), false);
      } else {
        setActive(indexFromEvent(event), false);
      }
    });
    svg.addEventListener('pointerdown', function (event) {
      setActive(indexFromEvent(event), false);
    });
    svg.addEventListener('pointerleave', function () {
      if (document.activeElement !== host) clearActive();
    });

    host.addEventListener('focus', function () {
      if (activeIndex < 0) setActive(0, false);
    });
    host.addEventListener('blur', clearActive);
    host.addEventListener('keydown', function (event) {
      if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
        event.preventDefault();
        setActive(activeIndex < 0 ? 0 : activeIndex + 1, true);
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
        event.preventDefault();
        setActive(activeIndex < 0 ? count - 1 : activeIndex - 1, true);
      } else if (event.key === 'Home') {
        event.preventDefault();
        setActive(0, true);
      } else if (event.key === 'End') {
        event.preventDefault();
        setActive(count - 1, true);
      }
    });
  }

  NF.ready(function () {
    var hosts = document.querySelectorAll('[data-eval-chart]');
    if (!hosts.length) return;
    var trace = window.NF_EVAL_TRACE;
    if (!trace || !trace.series || trace.series.length < 2) return;
    Array.prototype.forEach.call(hosts, function (host) {
      buildChart(host, trace.series);
    });
  });
})();
