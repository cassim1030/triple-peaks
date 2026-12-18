// TRIPLE PEAKS — browser UI. Pure rules live in logic.js; this file
// renders the board, handles taps, scoring, sound and sharing.
(function () {
  'use strict';
  var L = window.TriplePeaks;
  var RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  var SUITS = ['♠', '♥', '♦', '♣'];

  var I18N = {
    en: {
      score: 'Score', combo: 'Combo', left: 'Cards left', time: 'Time', best: 'Best',
      stock: 'Stock', waste: 'Play ±1', newGame: '↻ New game', undo: '↩ Undo',
      hint: '💡 Hint', share: '📋 Share score', play: '▶ PLAY', again: '▶ Play again',
      howto: 'Tap a face-up card that is <b>one rank higher or lower</b> than the waste card (K wraps to A). Chain cards for combo points, clear all three peaks before the stock runs out!',
      fair: 'Every deal is solver-verified winnable — losing is on you. 😏',
      bestLine: 'Best score saved on this device',
      noMove: 'No move — draw from the stock 👈',
      stuck: 'Stuck! Undo or start a new game.',
      winTitle: '🏆 PEAKS CLEARED!',
      loseTitle: '🌧️ OUT OF CARDS',
      winText: function (s, t, stock) {
        return 'Score <b>' + s + '</b> in ' + t + ' with ' + stock + ' stock cards to spare!';
      },
      loseText: function (left, s) {
        return left + ' cards still on the peaks. Score <b>' + s + '</b>. Every deal is winnable — run it back!';
      },
      copied: '📋 Score copied — paste it anywhere to challenge a friend!',
      copyFail: 'Copy failed — your score is in the HUD above.',
      seed: function (seed) { return 'Deal #' + seed + ' · solver-verified winnable · same seed, same deal'; },
      shareText: function (s, left, seed) {
        return '🏔️ TRIPLE PEAKS — score ' + s + (left === 0 ? ', peaks cleared! 🏆' : ', ' + left + ' cards left') +
          ' (deal #' + seed + '). Can you beat it?';
      }
    },
    zh: {
      score: '分數', combo: '連鎖', left: '剩餘牌', time: '時間', best: '最佳',
      stock: '牌堆', waste: '出 ±1', newGame: '↻ 新局', undo: '↩ 悔棋',
      hint: '💡 提示', share: '📋 分享成績', play: '▶ 開始玩', again: '▶ 再來一局',
      howto: '點一張比廢牌堆<b>大一點或小一點</b>的明牌（K 和 A 相連）。連續出牌累積連鎖分，在牌堆抽完前清掉三座峰！',
      fair: '每一局都經求解器驗證必有解——輸了怪自己 😏',
      bestLine: '最佳分數保存在這台裝置',
      noMove: '沒牌可出——點牌堆抽牌 👈',
      stuck: '卡住了！悔棋或開新局。',
      winTitle: '🏆 三峰全清！',
      loseTitle: '🌧️ 沒牌了',
      winText: function (s, t, stock) {
        return '得分 <b>' + s + '</b>，用時 ' + t + '，牌堆還剩 ' + stock + ' 張！';
      },
      loseText: function (left, s) {
        return '峰上還剩 ' + left + ' 張牌，得分 <b>' + s + '</b>。每局都有解——再挑戰一次！';
      },
      copied: '📋 成績已複製——貼給朋友挑戰！',
      copyFail: '複製失敗——分數在上方 HUD。',
      seed: function (seed) { return '牌局 #' + seed + ' · 求解器驗證必有解 · 同種子同牌局'; },
      shareText: function (s, left, seed) {
        return '🏔️ 三峰紙牌 TRIPLE PEAKS — 得分 ' + s + (left === 0 ? '，三峰全清！🏆' : '，剩 ' + left + ' 張') +
          '（牌局 #' + seed + '）。你能贏我嗎？';
      }
    }
  };

  // localStorage may throw in sandboxed iframes — never let it break play.
  var store = {
    get: function (k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { window.localStorage.setItem(k, v); } catch (e) { /* ignore */ } }
  };

  var params = new URLSearchParams(window.location.search);
  var lang = params.get('lang') || store.get('tp-lang') || 'en';
  if (!I18N[lang]) lang = 'en';
  var soundOn = store.get('tp-sound') !== 'off';
  var best = parseInt(store.get('tp-best') || '0', 10) || 0;

  var els = {};
  ['board', 'stockSlot', 'wasteSlot', 'stockCount', 'scoreVal', 'comboVal',
   'leftVal', 'timeVal', 'bestVal', 'msg', 'seedLine', 'titleOverlay',
   'endOverlay', 'endTitle', 'endStars', 'endText', 'endSub', 'undoBtn',
   'langBtn', 'soundBtn'].forEach(function (id) { els[id] = document.getElementById(id); });

  var game = null;      // {seed, tableau, stock, solution}
  var removed = null;   // boolean[28]
  var faceUp = null;    // boolean[28]
  var stockIdx = 1;     // next stock card to draw (stock[0] starts waste)
  var waste = null;     // card id
  var score = 0, combo = 0, bestCombo = 0, startedAt = 0, elapsed = 0, timer = null;
  var history = [];     // snapshots for undo
  var busy = false, over = false;
  var cardEls = [];

  function t() { return I18N[lang]; }
  function fmtTime(sec) {
    var m = Math.floor(sec / 60), s = sec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  // --- sound (WebAudio, synthesized, no assets) ---
  var audioCtx = null;
  function beep(freq, dur, type, gain) {
    if (!soundOn) return;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      var o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = type || 'sine'; o.frequency.value = freq;
      g.gain.setValueAtTime(gain || 0.08, audioCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dur);
      o.connect(g); g.connect(audioCtx.destination);
      o.start(); o.stop(audioCtx.currentTime + dur);
    } catch (e) { /* no audio, no problem */ }
  }
  function sndPlay() { beep(520 + combo * 60, 0.14, 'triangle', 0.1); }
  function sndDraw() { beep(300, 0.09, 'sine', 0.06); }
  function sndBad() { beep(160, 0.16, 'square', 0.04); }
  function sndWin() { [523, 659, 784, 1047].forEach(function (f, i) {
    setTimeout(function () { beep(f, 0.28, 'triangle', 0.1); }, i * 130);
  }); }

  function cardHTML(id) {
    var r = RANKS[L.rankOf(id)], s = SUITS[L.suitOf(id)];
    var cls = (L.suitOf(id) === 1 || L.suitOf(id) === 2) ? 'red' : 'black';
    return '<div class="face ' + cls + '">' +
      '<div class="corner tl"><span class="r">' + r + '</span><span class="s">' + s + '</span></div>' +
      '<div class="pip">' + s + '</div>' +
      '<div class="corner br"><span class="r">' + r + '</span><span class="s">' + s + '</span></div></div>';
  }

  function removedMask() {
    var m = 0;
    for (var i = 0; i < 28; i++) if (removed[i]) m |= (1 << i);
    return m;
  }
  function exposedSet() {
    var s = {};
    L.exposedList(removedMask()).forEach(function (i) { s[i] = true; });
    return s;
  }
  function playableNow() {
    return L.exposedList(removedMask()).filter(function (i) {
      return L.adjacent(game.tableau[i], waste);
    });
  }
  function cardsLeft() { return removed.filter(function (r) { return !r; }).length; }

  function snapshot() {
    history.push({
      removed: removed.slice(), faceUp: faceUp.slice(), stockIdx: stockIdx,
      waste: waste, score: score, combo: combo, bestCombo: bestCombo
    });
    if (history.length > 200) history.shift();
  }

  function render() {
    var exposed = exposedSet();
    for (var i = 0; i < 28; i++) {
      var el = cardEls[i];
      if (!el) continue;
      el.classList.toggle('gone', removed[i]);
      var canPlay = !removed[i] && exposed[i] && L.adjacent(game.tableau[i], waste) && !over;
      el.classList.toggle('playable', !!canPlay);
      var wantFace = faceUp[i];
      if (el.dataset.face !== String(wantFace)) {
        el.dataset.face = String(wantFace);
        el.innerHTML = wantFace ? cardHTML(game.tableau[i]) : '<div class="back"></div>';
        if (wantFace && startedAt) {
          el.classList.remove('flipIn'); void el.offsetWidth; el.classList.add('flipIn');
        }
      }
    }
    // stock pile
    var stockLeft = game.stock.length - stockIdx;
    els.stockSlot.classList.toggle('empty', stockLeft === 0);
    els.stockSlot.innerHTML = stockLeft > 0
      ? '<div class="card"><div class="back"></div></div>' : '';
    els.stockCount.textContent = stockLeft;
    // waste pile
    els.wasteSlot.innerHTML = '<div class="card">' + cardHTML(waste) + '</div>';
    // HUD
    els.scoreVal.textContent = score;
    els.comboVal.textContent = '×' + combo;
    els.comboVal.classList.toggle('hot', combo >= 4);
    els.leftVal.textContent = cardsLeft();
    els.bestVal.textContent = Math.max(best, score);
    els.undoBtn.disabled = history.length === 0 || busy;
    els.seedLine.textContent = t().seed(game.seed);
    if (!over && startedAt) {
      if (playableNow().length === 0) {
        els.msg.textContent = stockLeft > 0 ? t().noMove : t().stuck;
      } else if (els.msg.dataset.sticky !== '1') {
        els.msg.textContent = '';
      }
    }
  }

  function buildBoard() {
    els.board.innerHTML = '';
    cardEls = [];
    L.POS.forEach(function (p, i) {
      var el = document.createElement('div');
      el.className = 'card';
      el.style.left = (p.x * 5 + 0.3) + '%';
      el.style.top = (p.row * 20.5) + '%';
      el.style.zIndex = String(10 + p.row * 10 + p.x);
      el.dataset.face = '';
      el.addEventListener('click', function () { onCard(i); });
      els.board.appendChild(el);
      cardEls.push(el);
    });
  }

  function newGame(seed) {
    game = L.deal(seed);
    removed = new Array(28).fill(false);
    faceUp = L.POS.map(function (p) { return p.row === 3; });
    stockIdx = 1;
    waste = game.stock[0];
    score = 0; combo = 0; bestCombo = 0; elapsed = 0;
    history = []; busy = false; over = false;
    els.msg.textContent = ''; els.msg.dataset.sticky = '';
    els.endOverlay.classList.add('hidden');
    buildBoard();
    render();
  }

  function startTimer() {
    if (timer) clearInterval(timer);
    startedAt = Date.now() - elapsed * 1000;
    timer = setInterval(function () {
      if (!over) {
        elapsed = Math.floor((Date.now() - startedAt) / 1000);
        els.timeVal.textContent = fmtTime(elapsed);
      }
    }, 500);
    els.timeVal.textContent = fmtTime(elapsed);
  }

  function refreshFaceUp() {
    var exposed = exposedSet();
    for (var i = 0; i < 28; i++) if (exposed[i]) faceUp[i] = true;
  }

  function onCard(i) {
    if (busy || over || !startedAt) return;
    if (removed[i] || !faceUp[i]) return;
    var exposed = exposedSet();
    if (!exposed[i]) return;
    if (!L.adjacent(game.tableau[i], waste)) {
      sndBad();
      var el = cardEls[i];
      el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
      return;
    }
    snapshot();
    busy = true;
    combo += 1;
    bestCombo = Math.max(bestCombo, combo);
    score += 10 * combo;
    sndPlay();
    // fly the card onto the waste pile
    var el2 = cardEls[i];
    var from = el2.getBoundingClientRect();
    var to = els.wasteSlot.getBoundingClientRect();
    el2.classList.add('fly');
    el2.style.transform = 'translate(' + (to.left - from.left) + 'px,' +
      (to.top - from.top) + 'px) scale(' + (to.width / from.width) + ')';
    setTimeout(function () {
      removed[i] = true;
      waste = game.tableau[i];
      refreshFaceUp();
      el2.classList.remove('fly');
      el2.style.transform = '';
      busy = false;
      els.wasteSlot.classList.remove('glow'); void els.wasteSlot.offsetWidth;
      els.wasteSlot.classList.add('glow');
      render();
      checkEnd();
    }, 300);
  }

  function onStock() {
    if (busy || over || !startedAt) return;
    if (stockIdx >= game.stock.length) return;
    snapshot();
    waste = game.stock[stockIdx];
    stockIdx += 1;
    combo = 0;
    sndDraw();
    render();
    checkEnd();
  }

  function checkEnd() {
    var left = cardsLeft();
    var stockLeft = game.stock.length - stockIdx;
    if (left === 0) {
      over = true;
      var bonus = stockLeft * 25 + Math.max(0, 300 - elapsed);
      score += bonus;
      if (score > best) { best = score; store.set('tp-best', String(best)); }
      render();
      sndWin();
      confetti();
      els.endTitle.textContent = t().winTitle;
      els.endStars.textContent = stockLeft >= 8 ? '★★★' : (stockLeft >= 3 ? '★★☆' : '★☆☆');
      els.endText.innerHTML = t().winText(score, fmtTime(elapsed), stockLeft);
      els.endSub.textContent = t().seed(game.seed);
      setTimeout(function () { els.endOverlay.classList.remove('hidden'); }, 650);
    } else if (stockLeft === 0 && playableNow().length === 0) {
      over = true;
      if (score > best) { best = score; store.set('tp-best', String(best)); }
      render();
      els.endTitle.textContent = t().loseTitle;
      els.endStars.textContent = left <= 3 ? '★★☆' : (left <= 8 ? '★☆☆' : '☆☆☆');
      els.endText.innerHTML = t().loseText(left, score);
      els.endSub.textContent = t().seed(game.seed);
      setTimeout(function () { els.endOverlay.classList.remove('hidden'); }, 650);
    }
  }

  function confetti() {
    var colors = ['#ffd75e', '#ff5e7a', '#4ade80', '#60a5fa', '#ffffff'];
    for (var i = 0; i < 70; i++) {
      var d = document.createElement('div');
      d.className = 'confetti';
      var size = 6 + Math.random() * 7;
      d.style.width = size + 'px'; d.style.height = size * 0.6 + 'px';
      d.style.left = Math.random() * 100 + 'vw';
      d.style.background = colors[i % colors.length];
      document.body.appendChild(d);
      (function (el) {
        var fall = 1600 + Math.random() * 1400;
        el.animate([
          { transform: 'translateY(0) rotate(0deg)', opacity: 1 },
          { transform: 'translateY(105vh) rotate(' + (360 + Math.random() * 540) + 'deg)', opacity: 0.85 }
        ], { duration: fall, easing: 'cubic-bezier(.2,.6,.4,1)' })
          .onfinish = function () { el.remove(); };
      })(d);
    }
  }

  function applyLang() {
    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      var key = el.getAttribute('data-i18n');
      if (typeof t()[key] === 'string') el.innerHTML = t()[key];
    });
    els.langBtn.textContent = lang === 'en' ? '中文' : 'EN';
    document.documentElement.lang = lang === 'zh' ? 'zh-Hant' : 'en';
    if (game) render();
  }

  // --- wiring ---
  document.getElementById('playBtn').addEventListener('click', function () {
    els.titleOverlay.classList.add('hidden');
    startTimer();
    render();
  });
  document.getElementById('againBtn').addEventListener('click', function () {
    newGame((Math.random() * 900000 + 100000) | 0);
    startTimer();
  });
  document.getElementById('newBtn').addEventListener('click', function () {
    newGame((Math.random() * 900000 + 100000) | 0);
    if (!els.titleOverlay.classList.contains('hidden')) {
      els.titleOverlay.classList.add('hidden');
    }
    startTimer();
  });
  els.undoBtn.addEventListener('click', function () {
    if (busy || history.length === 0) return;
    var s = history.pop();
    removed = s.removed; faceUp = s.faceUp; stockIdx = s.stockIdx;
    waste = s.waste; score = s.score; combo = s.combo; bestCombo = s.bestCombo;
    over = false;
    els.endOverlay.classList.add('hidden');
    cardEls.forEach(function (el) { el.dataset.face = ''; });
    render();
  });
  document.getElementById('hintBtn').addEventListener('click', function () {
    if (over || !startedAt) return;
    var moves = playableNow();
    if (moves.length === 0) {
      els.stockSlot.animate(
        [{ transform: 'scale(1)' }, { transform: 'scale(1.12)' }, { transform: 'scale(1)' }],
        { duration: 450, iterations: 3 });
      return;
    }
    // Prefer a move that uncovers a face-down card.
    moves.sort(function (a, b) {
      function unc(i) {
        var n = 0;
        for (var j = 0; j < 28; j++) {
          if (!removed[j] && L.COVERED_BY[j].indexOf(i) !== -1 &&
              L.COVERED_BY[j].every(function (c) { return c === i || removed[c]; })) n++;
        }
        return n;
      }
      return unc(b) - unc(a);
    });
    var el = cardEls[moves[0]];
    el.classList.remove('hinted'); void el.offsetWidth; el.classList.add('hinted');
    score = Math.max(0, score - 5);
    render();
  });
  document.getElementById('shareBtn').addEventListener('click', function () {
    var text = t().shareText(score, cardsLeft(), game.seed);
    function done(ok) {
      els.msg.textContent = ok ? t().copied : t().copyFail;
      els.msg.dataset.sticky = '1';
      setTimeout(function () { els.msg.dataset.sticky = ''; render(); }, 3500);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, function () { fallback(); });
    } else fallback();
    function fallback() {
      try {
        var ta = document.createElement('textarea');
        ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        var ok = document.execCommand('copy');
        ta.remove(); done(ok);
      } catch (e) { done(false); }
    }
  });
  els.stockSlot.addEventListener('click', onStock);
  els.langBtn.addEventListener('click', function () {
    lang = lang === 'en' ? 'zh' : 'en';
    store.set('tp-lang', lang);
    applyLang();
  });
  els.soundBtn.addEventListener('click', function () {
    soundOn = !soundOn;
    store.set('tp-sound', soundOn ? 'on' : 'off');
    els.soundBtn.textContent = soundOn ? '🔊' : '🔇';
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === ' ' || e.key === 'Enter') {
      if (!els.titleOverlay.classList.contains('hidden')) {
        document.getElementById('playBtn').click();
      } else if (!els.endOverlay.classList.contains('hidden')) {
        document.getElementById('againBtn').click();
      } else { e.preventDefault(); onStock(); }
    } else if (e.key === 'u' || e.key === 'U') { els.undoBtn.click(); }
    else if (e.key === 'h' || e.key === 'H') { document.getElementById('hintBtn').click(); }
  });

  // --- boot (with deterministic screenshot modes for the dossier) ---
  els.soundBtn.textContent = soundOn ? '🔊' : '🔇';
  var seed = parseInt(params.get('seed') || '', 10);
  if (!seed) seed = (Math.random() * 900000 + 100000) | 0;
  newGame(seed);
  applyLang();

  var shot = params.get('shot');
  if (shot === 'play' || shot === 'win' || shot === 'lose') {
    els.titleOverlay.classList.add('hidden');
    startedAt = Date.now();
    elapsed = shot === 'win' ? 96 : 41;
    els.timeVal.textContent = fmtTime(elapsed);
    // Replay the solver's own solution: part-way for "play", all for "win".
    var moves = game.solution;
    var n = shot === 'win' ? moves.length
      : shot === 'lose' ? Math.min(22, moves.length)
      : Math.min(14, moves.length);
    for (var k = 0; k < n; k++) {
      var mv = moves[k];
      if (mv === -1) { waste = game.stock[stockIdx]; stockIdx += 1; combo = 0; }
      else {
        removed[mv] = true; waste = game.tableau[mv];
        combo += 1; score += 10 * combo;
      }
      refreshFaceUp();
    }
    if (shot === 'win') {
      score += (game.stock.length - stockIdx) * 25 + Math.max(0, 300 - elapsed);
      over = true;
      els.endTitle.textContent = t().winTitle;
      els.endStars.textContent = '★★★';
      els.endText.innerHTML = t().winText(score, fmtTime(elapsed), game.stock.length - stockIdx);
      els.endSub.textContent = t().seed(game.seed);
      els.endOverlay.classList.remove('hidden');
    }
    if (shot === 'lose') {
      // Stock exhausted with cards still standing: the loss screen.
      stockIdx = game.stock.length;
      over = true;
      els.endTitle.textContent = t().loseTitle;
      els.endStars.textContent = '★☆☆';
      els.endText.innerHTML = t().loseText(cardsLeft(), score);
      els.endSub.textContent = t().seed(game.seed);
      els.endOverlay.classList.remove('hidden');
    }
    render();
  }
})();
