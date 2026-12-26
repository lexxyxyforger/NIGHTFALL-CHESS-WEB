/* Nightfall Chess: board.js
   Renders chess positions from FEN and powers two demos:
   1. Board Studio: the Opera Game (Paris, 1858) with real piece sets/themes.
   2. Puzzle widget: Lichess puzzle "Hiwsz" (mate in 2) with click-to-move.
   All piece artwork comes from the product's bundled piece sets. */
(function () {
  'use strict';

  var NF = window.NF;
  var FILES = 'abcdefgh';

  function root() {
    return NF.root();
  }

  function pieceSrc(set, code) {
    return root() + 'assets/pieces/' + set + '/' + code + '.webp';
  }

  function codeFromFenChar(ch) {
    var lower = ch.toLowerCase();
    return (ch === lower ? 'b' : 'w') + lower;
  }

  function xyToSquare(x, y) {
    return FILES.charAt(x) + String(8 - y);
  }

  function squareToXY(square) {
    return { x: FILES.indexOf(square.charAt(0)), y: 8 - Number(square.charAt(1)) };
  }

  function setXY(el, x, y) {
    el.style.setProperty('--x', String(x));
    el.style.setProperty('--y', String(y));
  }

  function ensureBoard(boardEl) {
    if (boardEl._nfParts) return boardEl._nfParts;

    var squares = document.createElement('div');
    squares.className = 'board__squares';
    squares.setAttribute('aria-hidden', 'true');

    for (var y = 0; y < 8; y += 1) {
      for (var x = 0; x < 8; x += 1) {
        var sq = document.createElement('span');
        sq.className = 'sq ' + ((x + y) % 2 === 0 ? 'sq--light' : 'sq--dark');
        sq.setAttribute('data-square', xyToSquare(x, y));
        if (y === 7) {
          var file = document.createElement('span');
          file.className = 'sq__coord sq__coord--file';
          file.textContent = FILES.charAt(x);
          sq.appendChild(file);
        }
        if (x === 0) {
          var rank = document.createElement('span');
          rank.className = 'sq__coord sq__coord--rank';
          rank.textContent = String(8 - y);
          sq.appendChild(rank);
        }
        squares.appendChild(sq);
      }
    }

    var marks = document.createElement('div');
    marks.className = 'board__marks';
    marks.setAttribute('aria-hidden', 'true');

    var pieces = document.createElement('div');
    pieces.className = 'board__pieces';
    pieces.setAttribute('aria-hidden', 'true');

    boardEl.innerHTML = '';
    boardEl.appendChild(squares);
    boardEl.appendChild(marks);
    boardEl.appendChild(pieces);

    var parts = { squares: squares, marks: marks, pieces: pieces };
    boardEl._nfParts = parts;
    return parts;
  }

  function addMark(marksEl, x, y, kind) {
    var mark = document.createElement('span');
    var modifier = '';
    if (kind === 'check') modifier = ' board__mark--check';
    else if (kind === 'select') modifier = ' board-mark--select';
    else if (kind === 'cursor') modifier = ' board-mark--cursor';
    mark.className = 'board__mark' + modifier;
    setXY(mark, x, y);
    marksEl.appendChild(mark);
  }

  function createPieceImage(code, set) {
    var img = document.createElement('img');
    img.src = pieceSrc(set, code);
    img.alt = '';
    img.width = 96;
    img.height = 96;
    img.draggable = false;
    img.decoding = 'async';
    return img;
  }

  function pieceElement(piece, set) {
    var el = document.createElement('div');
    el.className = 'piece';
    var code = codeFromFenChar(piece.c);
    el.setAttribute('data-code', code);
    setXY(el, piece.x, piece.y);
    el.appendChild(createPieceImage(code, set));
    return el;
  }

  /**
   * Replace a board's pieces and marks.
   * pieces: [{ c: FEN letter (uppercase white / lowercase black), x, y }]
   * options: { set, marks: [{ x, y, kind }], ariaLabel }
   */
  function renderPieces(boardEl, pieces, options) {
    if (!boardEl) return;
    var opts = options || {};
    var set = opts.set || boardEl.getAttribute('data-set') || 'classic';
    var parts = ensureBoard(boardEl);
    parts.pieces.innerHTML = '';
    parts.marks.innerHTML = '';

    (opts.marks || []).forEach(function (mark) {
      addMark(parts.marks, mark.x, mark.y, mark.kind || 'last');
    });

    var fragment = document.createDocumentFragment();
    pieces.forEach(function (piece) {
      fragment.appendChild(pieceElement(piece, set));
    });
    parts.pieces.appendChild(fragment);

    boardEl.setAttribute('data-set', set);
    if (opts.ariaLabel) boardEl.setAttribute('aria-label', opts.ariaLabel);
  }

  function parseFen(fen) {
    var placement = (fen || '').split(' ')[0];
    var rows = placement.split('/');
    var pieces = [];
    rows.forEach(function (row, y) {
      var x = 0;
      for (var i = 0; i < row.length; i += 1) {
        var ch = row.charAt(i);
        if (/[1-8]/.test(ch)) {
          x += parseInt(ch, 10);
        } else if (/[prnbqkPRNBQK]/.test(ch)) {
          pieces.push({ c: ch, x: x, y: y });
          x += 1;
        }
      }
    });
    return pieces;
  }

  function initStaticBoards() {
    var boards = document.querySelectorAll('[data-board][data-fen]');
    Array.prototype.forEach.call(boards, function (boardEl) {
      var fen = boardEl.getAttribute('data-fen');
      if (!fen || !fen.trim()) return;
      var set = boardEl.getAttribute('data-set') || 'classic';
      renderPieces(boardEl, parseFen(fen), {
        set: set,
        ariaLabel: boardEl.getAttribute('aria-label') || 'Illustrative chess position preview.'
      });
    });
  }

  /* ======================================================================
     Board Studio: Opera Game (Morphy vs. Duke of Brunswick & Count Isouard)
     ====================================================================== */
  var STUDIO_NOTES = {
    0: 'Morphy, playing White, gives up material to drag the Black king into the open. Step through all 33 plies, or press Play.',
    2: '1... e5: Black takes the centre too. The game becomes a Philidor Defence.',
    4: '2... d6: the Philidor Defence is solid, but it leaves Black a little cramped.',
    17: '9. Bg5: the bishop pins the knight on f6 to the queen on e7.',
    18: '8... b5?!: Black attacks the bishop on c4 but loosens the queenside.',
    19: '10. Nxb5!: Morphy sacrifices a knight to tear open lines toward the black king.',
    23: '12. O-O-O: White castles queenside and plants a rook on the d-file.',
    25: '13. Rxd7!: the exchange sacrifice removes the knight on d7 and opens the d-file.',
    27: '14. Rd1: the second rook joins the attack. Black is already lost.',
    29: '15. Bxd7+: the bishop removes the rook with check, forcing the knight to recapture.',
    31: '16. Qb8+!: a queen sacrifice to deflect the knight and strip the back rank.',
    32: '16... Nxb8: forced. The knight must capture the queen.',
    33: '17. Rd8#: checkmate. The rook delivers the classic back-rank mate.'
  };

  function moveLabel(ply, san) {
    if (ply <= 0) return 'Start position';
    var number = Math.ceil(ply / 2);
    return (ply % 2 === 1 ? number + '. ' : number + '... ') + san;
  }

  function initStudio() {
    var rootEl = document.querySelector('[data-studio]');
    var data = window.NF_OPERA;
    if (!rootEl || !data || !data.frames || !data.frames.length) return;

    var boardEl = rootEl.querySelector('[data-studio-board]');
    var movesEl = rootEl.querySelector('[data-studio-moves]');
    var countEl = rootEl.querySelector('[data-studio-count]');
    var sanEl = rootEl.querySelector('[data-studio-san]');
    var noteEl = rootEl.querySelector('[data-studio-note]');
    var prevBtn = rootEl.querySelector('[data-studio-prev]');
    var nextBtn = rootEl.querySelector('[data-studio-next]');
    var playBtn = rootEl.querySelector('[data-studio-play]');
    var resetBtn = rootEl.querySelector('[data-studio-reset]');
    var setSelect = rootEl.querySelector('[data-studio-set]');
    var themeSelect = rootEl.querySelector('[data-studio-theme]');
    var playLabel = playBtn ? playBtn.querySelector('[data-play-label]') : null;
    var playUse = playBtn ? playBtn.querySelector('use') : null;

    var frames = data.frames;
    var lastPly = frames.length - 1;
    var parts = ensureBoard(boardEl);
    var pieceEls = {};
    var moveButtons = {};
    var state = {
      ply: 0,
      playing: false,
      timer: null,
      set: (setSelect && setSelect.value) || 'classic',
      theme: (themeSelect && themeSelect.value) || 'classic-green'
    };

    /* Create one persistent element per piece so transforms animate. */
    var seen = {};
    frames.forEach(function (frame) {
      frame.pieces.forEach(function (piece) {
        if (seen[piece.id]) return;
        seen[piece.id] = true;
        var el = pieceElement({ c: piece.c, x: piece.x, y: piece.y }, state.set);
        el.classList.add('is-captured');
        parts.pieces.appendChild(el);
        pieceEls[piece.id] = el;
      });
    });

    /* Build the move list from the real frame data. */
    if (movesEl) {
      movesEl.innerHTML = '';
      var totalMoves = Math.ceil(lastPly / 2);
      for (var n = 1; n <= totalMoves; n += 1) {
        var row = document.createElement('li');
        row.className = 'move-row';

        var num = document.createElement('span');
        num.className = 'move-row__num';
        num.textContent = n + '.';
        row.appendChild(num);

        [0, 1].forEach(function (side) {
          var ply = (n - 1) * 2 + 1 + side;
          if (ply > lastPly) {
            var empty = document.createElement('span');
            empty.setAttribute('aria-hidden', 'true');
            row.appendChild(empty);
            return;
          }
          var frame = frames[ply];
          var button = document.createElement('button');
          button.type = 'button';
          button.className = 'move-btn';
          button.textContent = frame.san;
          button.setAttribute('data-ply', String(ply));
          button.setAttribute('aria-label', 'Jump to ' + moveLabel(ply, frame.san));
          button.addEventListener('click', function () {
            stopPlayback();
            render(ply);
          });
          row.appendChild(button);
          moveButtons[ply] = button;
        });

        movesEl.appendChild(row);
      }
    }

    function updatePlayButton() {
      if (!playBtn) return;
      var label = 'Play';
      var icon = '#i-play';
      if (state.playing) {
        label = 'Pause';
        icon = '#i-pause';
      } else if (state.ply >= lastPly) {
        label = 'Replay';
        icon = '#i-rotate';
      }
      if (playLabel) playLabel.textContent = label;
      if (playUse) playUse.setAttribute('href', icon);
      playBtn.setAttribute('aria-label', label + ' Opera Game replay');
    }

    function render(ply) {
      state.ply = Math.max(0, Math.min(lastPly, ply));
      var frame = frames[state.ply];

      var present = {};
      frame.pieces.forEach(function (piece) { present[piece.id] = true; });

      Object.keys(pieceEls).forEach(function (id) {
        var el = pieceEls[id];
        if (!present[id]) el.classList.add('is-captured');
      });

      frame.pieces.forEach(function (piece) {
        var el = pieceEls[piece.id];
        if (!el) return;
        var wasCaptured = el.classList.contains('is-captured');
        if (wasCaptured) {
          /* Rewinding into a position where a captured piece is back:
             place it instantly, then fade it in. */
          el.style.transition = 'none';
          setXY(el, piece.x, piece.y);
          el.classList.remove('is-captured');
          void el.offsetWidth;
          el.style.transition = '';
        } else {
          setXY(el, piece.x, piece.y);
        }
      });

      parts.marks.innerHTML = '';
      if (frame.last) {
        addMark(parts.marks, frame.last.from[0], frame.last.from[1], 'last');
        addMark(parts.marks, frame.last.to[0], frame.last.to[1], 'last');
      }
      if (frame.check && frame.check.length === 2) {
        addMark(parts.marks, frame.check[0], frame.check[1], 'check');
      }

      var label = state.ply === 0 ? 'starting position' : 'move ' + state.ply + ', ' + frame.san;
      boardEl.setAttribute('aria-label', 'Opera Game replay board, ' + label + '.');

      if (countEl) {
        countEl.textContent =
          state.ply === 0 ? 'Starting position' : 'Move ' + Math.ceil(state.ply / 2) + ' of ' + Math.ceil(lastPly / 2);
      }
      if (sanEl) sanEl.textContent = state.ply === 0 ? 'Start position' : moveLabel(state.ply, frame.san);
      if (noteEl) {
        noteEl.textContent =
          STUDIO_NOTES[state.ply] ||
          'Position after ' + moveLabel(state.ply, frame.san) + '. Use Previous and Next, or pick another move from the list.';
      }

      Object.keys(moveButtons).forEach(function (key) {
        var plyNum = Number(key);
        var button = moveButtons[key];
        button.classList.toggle('is-current', plyNum === state.ply);
        button.classList.toggle('is-past', plyNum < state.ply);
        if (plyNum === state.ply) button.setAttribute('aria-current', 'step');
        else button.removeAttribute('aria-current');
      });

      if (prevBtn) prevBtn.disabled = state.ply <= 0;
      if (nextBtn) nextBtn.disabled = state.ply >= lastPly;
      updatePlayButton();
    }

    function stopPlayback() {
      state.playing = false;
      if (state.timer) {
        window.clearTimeout(state.timer);
        state.timer = null;
      }
      updatePlayButton();
    }

    function tick() {
      if (!state.playing) return;
      if (state.ply >= lastPly) {
        stopPlayback();
        return;
      }
      render(state.ply + 1);
      if (state.ply >= lastPly) {
        stopPlayback();
      } else {
        state.timer = window.setTimeout(tick, 1080);
      }
    }

    function startPlayback() {
      if (state.ply >= lastPly) render(0);
      state.playing = true;
      updatePlayButton();
      state.timer = window.setTimeout(tick, 900);
    }

    if (prevBtn) {
      prevBtn.addEventListener('click', function () {
        stopPlayback();
        render(state.ply - 1);
      });
    }
    if (nextBtn) {
      nextBtn.addEventListener('click', function () {
        stopPlayback();
        render(state.ply + 1);
      });
    }
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        stopPlayback();
        render(0);
      });
    }
    if (playBtn) {
      playBtn.addEventListener('click', function () {
        if (state.playing) stopPlayback();
        else startPlayback();
      });
    }

    if (setSelect) {
      state.set = setSelect.value || 'classic';
      setSelect.addEventListener('change', function () {
        state.set = setSelect.value || 'classic';
        Object.keys(pieceEls).forEach(function (id) {
          var el = pieceEls[id];
          var img = el.querySelector('img');
          if (img) img.src = pieceSrc(state.set, el.getAttribute('data-code'));
        });
        boardEl.setAttribute('data-set', state.set);
      });
    }

    if (themeSelect) {
      state.theme = themeSelect.value || 'classic-green';
      boardEl.setAttribute('data-board-theme', state.theme);
      themeSelect.addEventListener('change', function () {
        state.theme = themeSelect.value || 'classic-green';
        boardEl.setAttribute('data-board-theme', state.theme);
      });
    }

    rootEl.addEventListener('keydown', function (event) {
      if (event.target && event.target.tagName === 'SELECT') return;
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        stopPlayback();
        render(state.ply - 1);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        stopPlayback();
        render(state.ply + 1);
      } else if (event.key === 'Home') {
        event.preventDefault();
        stopPlayback();
        render(0);
      } else if (event.key === 'End') {
        event.preventDefault();
        stopPlayback();
        render(lastPly);
      }
    });

    render(0);
  }

  /* ======================================================================
     Puzzle widget: Hiwsz, Lichess puzzle database (CC0), mate in 2
     ====================================================================== */
  var PUZZLE = {
    id: 'Hiwsz',
    rating: 1051,
    startFen: '1k1r1b1r/1ppb1ppp/3p4/1q6/Q7/4B3/PPP2PPP/R3R1K1 w - - 0 20',
    userMoves: ['a4a7', 'a7a8'],
    solution: [
      { uci: 'a4a7', label: '20. Qa7+' },
      { uci: 'b8c8', label: '20... Kc8' },
      { uci: 'a7a8', label: '21. Qa8#' }
    ],
    initialStatus: 'White to move and mate in 2. Tap a white piece, then its destination square.'
  };

  function initPuzzle() {
    var cards = document.querySelectorAll('[data-puzzle]');
    Array.prototype.forEach.call(cards, function (card) {
      var boardEl = card.querySelector('[data-puzzle-board]');
      if (!boardEl) return;

      var statusWrap = card.querySelector('[data-puzzle-status]');
      var statusText = card.querySelector('[data-puzzle-status-text]');
      var statusUse = statusWrap ? statusWrap.querySelector('use') : null;
      var movesList = card.querySelector('[data-puzzle-moves]');
      var showBtn = card.querySelector('[data-puzzle-show]');
      var resetBtn = card.querySelector('[data-puzzle-reset]');

      var state = {
        grid: [],
        selected: null,
        last: null,
        check: null,
        step: 0,
        solved: false,
        waiting: false,
        timer: null,
        ariaLabel: 'Puzzle position. White to move and mate in 2.'
      };

      function loadGrid() {
        state.grid = new Array(64).fill(null);
        parseFen(PUZZLE.startFen).forEach(function (piece) {
          state.grid[piece.y * 8 + piece.x] = piece.c;
        });
      }

      function isWhite(ch) {
        return Boolean(ch) && ch === ch.toUpperCase();
      }

      function sqIndex(square) {
        var xy = squareToXY(square);
        return xy.y * 8 + xy.x;
      }

      function applyUci(uci) {
        var from = uci.slice(0, 2);
        var to = uci.slice(2, 4);
        state.grid[sqIndex(to)] = state.grid[sqIndex(from)];
        state.grid[sqIndex(from)] = null;
      }

      function setStatus(text, icon) {
        if (statusText) statusText.textContent = text;
        if (statusUse && icon) statusUse.setAttribute('href', '#' + icon);
      }

      function marksForState() {
        var marks = [];
        if (state.last) {
          marks.push({ x: state.last.from.x, y: state.last.from.y, kind: 'last' });
          marks.push({ x: state.last.to.x, y: state.last.to.y, kind: 'last' });
        }
        if (state.selected) {
          var sel = squareToXY(state.selected);
          marks.push({ x: sel.x, y: sel.y, kind: 'select' });
        }
        if (state.check) {
          var chk = squareToXY(state.check);
          marks.push({ x: chk.x, y: chk.y, kind: 'check' });
        }
        return marks;
      }

      function render() {
        var pieces = [];
        for (var i = 0; i < 64; i += 1) {
          if (state.grid[i]) {
            pieces.push({ c: state.grid[i], x: i % 8, y: Math.floor(i / 8) });
          }
        }
        renderPieces(boardEl, pieces, {
          set: 'classic',
          marks: marksForState(),
          ariaLabel: state.ariaLabel
        });
      }

      function writeSolutionList() {
        if (!movesList) return;
        movesList.innerHTML = '';
        PUZZLE.solution.forEach(function (move) {
          var li = document.createElement('li');
          li.textContent = move.label;
          movesList.appendChild(li);
        });
        movesList.hidden = false;
      }

      function markSolved(statusMessage, icon) {
        state.solved = true;
        state.waiting = false;
        state.selected = null;
        card.classList.add('is-solved');
        writeSolutionList();
        setStatus(statusMessage, icon || 'i-check');
        if (showBtn) showBtn.disabled = true;
        render();
      }

      function resetPuzzle() {
        if (state.timer) {
          window.clearTimeout(state.timer);
          state.timer = null;
        }
        state.selected = null;
        state.last = null;
        state.check = null;
        state.step = 0;
        state.solved = false;
        state.waiting = false;
        state.ariaLabel = 'Puzzle position. White to move and mate in 2.';
        loadGrid();
        card.classList.remove('is-solved');
        boardEl.classList.remove('is-wrong');
        if (showBtn) showBtn.disabled = false;
        if (movesList) {
          movesList.hidden = true;
          movesList.innerHTML = '';
        }
        setStatus(PUZZLE.initialStatus, 'i-target');
        render();
      }

      function rejectMove() {
        state.selected = null;
        state.ariaLabel = 'Puzzle position. Try another move.';
        render();
        boardEl.classList.remove('is-wrong');
        void boardEl.offsetWidth;
        boardEl.classList.add('is-wrong');
        window.setTimeout(function () {
          boardEl.classList.remove('is-wrong');
        }, 430);
        var hint =
          state.step === 0
            ? 'Not quite. Look for a forcing check with the queen.'
            : 'Not quite. White has checkmate in one: look for a queen move.';
        setStatus(hint, 'i-info');
      }

      function handleSquare(square) {
        if (state.solved) return;
        if (state.waiting) {
          setStatus('Black is replying…', 'i-clock');
          return;
        }

        var index = sqIndex(square);
        var piece = state.grid[index];

        if (!state.selected) {
          if (!piece || !isWhite(piece)) {
            setStatus('Only White moves in this puzzle. Pick one of the white pieces first.', 'i-info');
            return;
          }
          state.selected = square;
          state.ariaLabel = 'Puzzle position. ' + square + ' selected. Choose a destination square.';
          render();
          setStatus('Selected ' + square + '. Now choose where it should move.', 'i-target');
          return;
        }

        if (square === state.selected) {
          state.selected = null;
          state.ariaLabel = 'Puzzle position. White to move and mate in 2.';
          render();
          setStatus('Selection cleared. Pick a white piece.', 'i-target');
          return;
        }

        if (piece && isWhite(piece)) {
          state.selected = square;
          state.ariaLabel = 'Puzzle position. ' + square + ' selected. Choose a destination square.';
          render();
          setStatus('Selected ' + square + '. Now choose where it should move.', 'i-target');
          return;
        }

        var uci = state.selected + square;
        if (uci !== PUZZLE.userMoves[state.step]) {
          rejectMove();
          return;
        }

        var from = state.selected;
        state.selected = null;
        applyUci(uci);
        state.last = { from: squareToXY(from), to: squareToXY(square) };
        state.step += 1;

        if (state.step === 1) {
          state.check = 'b8';
          state.ariaLabel = 'Puzzle position after Qa7 check. Black to move.';
          render();
          setStatus('Qa7+ is correct. Black has only one legal reply.', 'i-check');
          state.waiting = true;
          state.timer = window.setTimeout(function () {
            state.timer = null;
            if (state.solved) return;
            applyUci('b8c8');
            state.last = { from: squareToXY('b8'), to: squareToXY('c8') };
            state.check = null;
            state.waiting = false;
            state.ariaLabel = 'Puzzle position after Kc8. White to move and mate in one.';
            render();
            setStatus('Kc8 is forced. White to move: find the mate.', 'i-target');
          }, 760);
        } else {
          state.check = 'c8';
          state.ariaLabel = 'Puzzle solved. Qa7 check, Kc8, Qa8 checkmate.';
          markSolved('Qa8# is checkmate! Puzzle solved. Reset to try it again.', 'i-check');
        }
      }

      function showSolution() {
        if (state.solved) return;
        if (state.timer) {
          window.clearTimeout(state.timer);
          state.timer = null;
        }
        state.waiting = false;
        state.selected = null;
        loadGrid();
        PUZZLE.solution.forEach(function (move) { applyUci(move.uci); });
        state.last = { from: squareToXY('a7'), to: squareToXY('a8') };
        state.check = 'c8';
        state.step = 2;
        state.ariaLabel = 'Puzzle solved. Qa7 check, Kc8, Qa8 checkmate.';
        markSolved('Solution: 20. Qa7+ Kc8 21. Qa8#. Press Reset to solve it yourself.', 'i-check');
      }

      boardEl.classList.add('is-interactive');
      boardEl.addEventListener('click', function (event) {
        var sq = event.target.closest('.sq');
        if (!sq) return;
        handleSquare(sq.getAttribute('data-square'));
      });

      if (showBtn) showBtn.addEventListener('click', showSolution);
      if (resetBtn) resetBtn.addEventListener('click', resetPuzzle);

      resetPuzzle();
    });
  }

  NF.renderPieces = renderPieces;
  NF.parseFen = parseFen;

  NF.ready(function () {
    initStaticBoards();
    initStudio();
    initPuzzle();
  });
})();
