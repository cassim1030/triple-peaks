// TRIPLE PEAKS — pure game logic (no DOM), shared by the browser game
// and the headless validator in tools/validate.mjs.
//
// Layout: 28 tableau cards in three peaks over a shared base.
//   row 0 (top):    3 cards   x = 3, 9, 15
//   row 1:          6 cards   x = 2, 4, 8, 10, 14, 16
//   row 2:          9 cards   x = 1, 3, 5, 7, 9, 11, 13, 15, 17
//   row 3 (base):  10 cards   x = 0, 2, 4, ..., 18   (face up)
// A card is covered by the two cards one row below whose x differs by 1.
// It flips face up when both coverers are removed. The other 24 cards
// form the stock; the first stock card starts the waste pile.
// Play an exposed card exactly one rank above or below the waste card
// (K wraps to A). Every deal handed to the player is verified solvable
// by the DFS solver below before it is dealt.
(function (global) {
  'use strict';

  var ROWS = [
    [3, 9, 15],
    [2, 4, 8, 10, 14, 16],
    [1, 3, 5, 7, 9, 11, 13, 15, 17],
    [0, 2, 4, 6, 8, 10, 12, 14, 16, 18]
  ];
  var POS = [];
  ROWS.forEach(function (xs, row) {
    xs.forEach(function (x) { POS.push({ row: row, x: x }); });
  });
  // COVERED_BY[i] = indices of cards covering i (empty for the base row).
  var COVERED_BY = POS.map(function (p) {
    var out = [];
    POS.forEach(function (q, j) {
      if (q.row === p.row + 1 && Math.abs(q.x - p.x) === 1) out.push(j);
    });
    return out;
  });

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Card id 0..51: rank = id % 13 (0=A .. 12=K), suit = floor(id / 13).
  function rankOf(id) { return id % 13; }
  function suitOf(id) { return Math.floor(id / 13); }
  function adjacent(a, b) {
    var d = Math.abs(rankOf(a) - rankOf(b));
    return d === 1 || d === 12; // K-A wrap
  }

  function shuffledDeck(rng) {
    var deck = [];
    for (var i = 0; i < 52; i++) deck.push(i);
    for (var j = 51; j > 0; j--) {
      var k = Math.floor(rng() * (j + 1));
      var t = deck[j]; deck[j] = deck[k]; deck[k] = t;
    }
    return deck;
  }

  // Exposed = not removed and every coverer removed.
  function exposedList(removedMask) {
    var out = [];
    for (var i = 0; i < 28; i++) {
      if (removedMask & (1 << i)) continue;
      var cov = COVERED_BY[i], free = true;
      for (var c = 0; c < cov.length; c++) {
        if (!(removedMask & (1 << cov[c]))) { free = false; break; }
      }
      if (free) out.push(i);
    }
    return out;
  }

  // DFS with memoised failures. State: removedMask (28 bits, fits a JS
  // number via >>> 0 handling below), stockIndex, waste card id.
  // Returns a solution move list (tableau index, or -1 = draw) or null.
  // nodeCap bounds the search so deal generation stays fast.
  function solve(tableau, stock, nodeCap) {
    var FULL = (1 << 28) - 1;
    var failed = new Set();
    var nodes = 0;
    var path = [];
    function dfs(mask, si, waste) {
      if (mask === FULL) return true;
      if (++nodes > nodeCap) return false;
      var key = mask + '|' + si + '|' + waste;
      if (failed.has(key)) return false;
      var exposed = exposedList(mask);
      // Try playable cards first, preferring ones that uncover new cards.
      var playable = exposed.filter(function (i) {
        return adjacent(tableau[i], waste);
      });
      playable.sort(function (a, b) {
        return uncoverScore(mask, b) - uncoverScore(mask, a);
      });
      for (var p = 0; p < playable.length; p++) {
        var i = playable[p];
        path.push(i);
        if (dfs(mask | (1 << i), si, tableau[i])) return true;
        path.pop();
        if (nodes > nodeCap) return false;
      }
      if (si < stock.length) {
        path.push(-1);
        if (dfs(mask, si + 1, stock[si])) return true;
        path.pop();
      }
      failed.add(key);
      return false;
    }
    function uncoverScore(mask, i) {
      // How many still-covered cards this removal would free.
      var score = 0;
      for (var j = 0; j < 28; j++) {
        if (mask & (1 << j)) continue;
        var cov = COVERED_BY[j];
        if (cov.indexOf(i) !== -1 &&
            cov.every(function (c) { return c === i || (mask & (1 << c)); })) {
          score++;
        }
      }
      return score;
    }
    // stock[0] is the starting waste card; draws consume stock[1..].
    var ok = dfs(0, 1, stock[0]);
    return ok ? { moves: path.slice(), nodes: nodes } : null;
  }

  // Deal a guaranteed-solvable game from a seed. Tries successive
  // shuffles from the same RNG stream until the solver proves one.
  function deal(seed) {
    var rng = mulberry32(seed);
    for (var attempt = 0; attempt < 200; attempt++) {
      var deck = shuffledDeck(rng);
      var tableau = deck.slice(0, 28);
      var stock = deck.slice(28); // 24 cards; stock[0] = first waste
      var sol = solve(tableau, stock, 60000);
      if (sol) {
        return {
          seed: seed, tableau: tableau, stock: stock,
          solution: sol.moves, attempts: attempt + 1, solverNodes: sol.nodes
        };
      }
    }
    return null; // practically unreachable; validator asserts this
  }

  var api = {
    ROWS: ROWS, POS: POS, COVERED_BY: COVERED_BY,
    mulberry32: mulberry32, rankOf: rankOf, suitOf: suitOf,
    adjacent: adjacent, exposedList: exposedList, solve: solve, deal: deal
  };
  global.TriplePeaks = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
