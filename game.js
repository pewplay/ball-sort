// Ball Sort — PewPlay
// Provette con palline colorate: sposta la pallina in cima in una provetta vuota o sopra lo
// stesso colore. Una provetta, un colore. Ogni colore ha anche un simbolo (daltonici).
// Modi: Levels (livelli con seme fisso, progresso salvato) e Quick puzzle (casuale, 3 misure).
// Script classico (niente moduli): funziona anche aprendo index.html.
(function () {
  'use strict';

  const GAME_ID = 'ball-sort';
  const CAP = 4;
  const COLORS = ['#ef5b4c', '#3b82f6', '#f5c542', '#34c06a', '#a35ee8', '#f58a3a', '#2ed1cf', '#ff86bd', '#a0703f', '#c9ced6', '#3346b8', '#b5e04f'];
  const SHAPES = ['dot', 'square', 'triangle', 'diamond', 'plus', 'cross', 'star', 'ring', 'bar', 'hex', 'tri-down', 'bars'];
  const SIZES = [{ name: 'Small', colors: 5 }, { name: 'Medium', colors: 8 }, { name: 'Large', colors: 11 }];

  // palette del canvas per i due temi del sito
  const THEMES = {
    dark: { bg: '#0a0a0f', tube: '#14141d', edge: '#4a4a60', shelf: '#1c1c27', text: '#f2f2f7', text2: '#a1a1b3', accent: '#8b70ff', ok: '#3fcf78', ballEdge: 'rgba(0,0,0,0)' },
    light: { bg: '#f7f7fa', tube: '#ffffff', edge: '#a9a8bc', shelf: '#e2e1e8', text: '#161622', text2: '#5f5f73', accent: '#6a4af0', ok: '#1d8049', ballEdge: 'rgba(20,20,40,.22)' },
  };
  let COL = THEMES.dark;
  function applyTheme() { COL = THEMES[(window.PewPlayTheme && window.PewPlayTheme.get()) || 'dark'] || THEMES.dark; }
  applyTheme();
  window.addEventListener('pewplay-theme', applyTheme);

  const store = {
    get(k, d) { try { const v = localStorage.getItem(GAME_ID + ':' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(GAME_ID + ':' + k, JSON.stringify(v)); } catch (e) { /* bloccato */ } },
  };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = t => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

  // ── DOM ───────────────────────────────────────────
  const $ = id => document.getElementById(id);
  const canvas = $('game'), ctx = canvas.getContext('2d');
  const startEl = $('start'), overlay = $('overlay'), ovTitle = $('ov-title'), ovText = $('ov-text'), actionsEl = $('actions');
  const toolsEl = $('tools'), btnUndo = $('btn-undo'), btnTube = $('btn-tube'), btnRestart = $('btn-restart');
  const btnPause = $('btn-pause'), btnSound = $('btn-sound'), recordEl = $('record');
  const segBtns = Array.from(document.querySelectorAll('.seg-btn'));

  // ── stato ─────────────────────────────────────────
  let W = 0, H = 0, dpr = 1, geo = {};
  let state = 'menu';            // menu | playing | paused | over
  let mode = 'levels';           // levels | quick
  let size = clamp(store.get('size', 1), 0, 2);
  let soundOn = store.get('sound', true);
  let tubes = null, level = 1, sel = -1, anim = null, history = [], moves = 0, extraUsed = false, done = false, time = 0, cursor = -1;
  let ovPrimary = null;

  // ── suono ─────────────────────────────────────────
  let actx = null;
  function audio() {
    if (!soundOn) return null;
    if (!actx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; try { actx = new AC(); } catch (e) { return null; } }
    if (actx.state === 'suspended') actx.resume();
    return actx;
  }
  function tone(f, dur, type, vol, delay) {
    const a = audio(); if (!a) return;
    const t = a.currentTime + (delay || 0);
    const o = a.createOscillator(), g = a.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.08, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  const sfx = {
    pick() { tone(600, 0.04, 'sine', 0.06); },
    drop(h) { tone(380 + h * 60, 0.06, 'triangle', 0.08, 0.25); },
    no() { tone(170, 0.06, 'square', 0.035); },
    undo() { tone(300, 0.06, 'sine', 0.05); },
    tube() { tone(700, 0.08, 'sine', 0.07); },
    win() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.22, 'triangle', 0.1, i * 0.09)); },
    click() { tone(660, 0.04, 'sine', 0.045); },
  };

  // ── livelli ───────────────────────────────────────
  // generatore con seme: ogni livello è sempre lo stesso
  function rng(seed) {
    let s = seed >>> 0;
    return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function lum(hex) {
    const n = parseInt(hex.slice(1), 16), c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  const INK = COLORS.map(c => (lum(c) > 0.3 ? 'rgba(10,10,15,.75)' : 'rgba(255,255,255,.95)'));
  const colorsFor = lv => Math.min(12, 3 + Math.floor((lv - 1) / 3));

  let quickSeed = 1;
  function load() {
    const k = mode === 'levels' ? colorsFor(level) : SIZES[size].colors;
    const r = rng(mode === 'levels' ? level * 104729 + 7 : quickSeed);
    let balls;
    do {
      balls = [];
      for (let c = 0; c < k; c++) for (let j = 0; j < CAP; j++) balls.push(c);
      for (let i = balls.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = balls[i]; balls[i] = balls[j]; balls[j] = t; }
      tubes = [];
      for (let t = 0; t < k; t++) tubes.push(balls.slice(t * CAP, t * CAP + CAP));
    } while (tubes.some(t => t.every(v => v === t[0])));
    tubes.push([], []);
    sel = -1; anim = null; history = []; moves = 0; extraUsed = false; done = false; time = 0;
    if (cursor >= tubes.length) cursor = tubes.length - 1;
    layout(); refreshTools();
  }

  const topRun = t => { const tb = tubes[t]; if (!tb.length) return 0; let n = 1; while (n < tb.length && tb[tb.length - 1 - n] === tb[tb.length - 1]) n++; return n; };
  const canMove = (a, b) => a !== b && tubes[a].length && tubes[b].length < CAP && (!tubes[b].length || tubes[b][tubes[b].length - 1] === tubes[a][tubes[a].length - 1]);
  const tubeDone = t => tubes[t].length === CAP && tubes[t].every(v => v === tubes[t][0]);

  function move(a, b) {
    history.push(tubes.map(t => t.slice()));
    const n = Math.min(topRun(a), CAP - tubes[b].length);
    const color = tubes[a][tubes[a].length - 1];
    const fromLen = tubes[a].length, toLen = tubes[b].length;
    tubes[a].splice(-n, n);
    anim = { a, b, n, color, fromLen, toLen, t: 0 };
    for (let k = 0; k < n; k++) tubes[b].push(color);
    moves++; sel = -1;
    sfx.pick(); sfx.drop(toLen);
    refreshTools();
  }
  function undo() {
    if (state !== 'playing' || done || !history.length) return;
    tubes = history.pop(); anim = null; sel = -1; moves = Math.max(0, moves - 1);
    sfx.undo(); refreshTools();
  }
  function addTube() {
    if (state !== 'playing' || done || extraUsed) return;
    tubes.push([]); extraUsed = true;
    history.forEach(h => h.push([]));   // annullare non toglie la provetta in più
    sfx.tube(); layout(); refreshTools();
  }
  function restartLevel() {
    const e = extraUsed;
    load();
    if (e) { tubes.push([]); extraUsed = true; layout(); refreshTools(); }
  }
  function refreshTools() {
    if (!tubes) return;
    btnUndo.disabled = !history.length || done;
    btnTube.disabled = extraUsed || done;
    btnRestart.disabled = !moves || done;
  }
  const clock = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');

  function checkWin() {
    if (!tubes.every(t => !t.length || (t.length === CAP && t.every(v => v === t[0])))) return;
    done = true; refreshTools();
    sfx.win();
    const t = clock(time);
    setTimeout(() => {
      if (!done || state !== 'playing') return;
      state = 'over';
      if (mode === 'levels') {
        const lv = level;
        store.set('level', Math.max(store.get('level', 1), lv + 1));
        const best = store.get('m-' + lv, null);
        if (best === null || moves < best) store.set('m-' + lv, moves);
        show('Level ' + lv + ' sorted', moves + ' moves · ' + t + '\nBest for this level: ' + store.get('m-' + lv, moves) + ' moves', [
          ['Next level', () => { level = lv + 1; play(); }, true],
          ['Replay level', () => { level = lv; play(); }],
          ['Main menu', openMenu],
        ]);
      } else {
        const key = 'q-' + size, best = store.get(key, null);
        if (best === null || moves < best) store.set(key, moves);
        show('Puzzle sorted', SIZES[size].name + ' · ' + moves + ' moves · ' + t + '\nBest ' + SIZES[size].name.toLowerCase() + ' puzzle: ' + store.get(key, moves) + ' moves', [
          ['New puzzle', () => { quickSeed = (Math.random() * 1e9) | 0; play(); }, true],
          ['Main menu', openMenu],
        ]);
      }
    }, 700);
  }

  // ── geometria ─────────────────────────────────────
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    layout();
  }
  // Margini dal bordo (in px CSS, come snake/blast-maze): provette e scritte a EDGE dai bordi, pulsanti
  // Undo/+ Tube/Restart a CTRL_SIDE dai lati e CTRL_BOTTOM dal fondo, GAP tra pulsanti e provette;
  // riga in alto a HEAD_X dai lati e HEAD_Y dall'alto (angoli arrotondati del telefono). In più la zona
  // sicura del telefono, letta da un div nascosto con padding env(safe-area-inset-*).
  const EDGE = 16, CTRL_SIDE = 24, CTRL_BOTTOM = 26, GAP = 14, HEAD_X = 24, HEAD_Y = 16;
  const TOOLS_H = 46, TOOLS_COL_W = 120;   // riga dei pulsanti sotto, o colonna a destra (telefono in orizzontale)
  let SAFE = { t: 0, r: 0, b: 0, l: 0 }, safeEl = null;
  function readSafe() {
    if (!safeEl) {
      safeEl = document.createElement('div');
      safeEl.style.cssText = 'position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
      document.body.appendChild(safeEl);
    }
    const cs = getComputedStyle(safeEl);
    SAFE = { t: parseFloat(cs.paddingTop) || 0, r: parseFloat(cs.paddingRight) || 0, b: parseFloat(cs.paddingBottom) || 0, l: parseFloat(cs.paddingLeft) || 0 };
  }
  // dimensione delle provette in un'area: sceglie il numero di righe che le fa più grandi
  function fit(area) {
    const n = tubes.length;
    let best = null;
    for (let rows = 1; rows <= 4; rows++) {
      const perRow = Math.ceil(n / rows);
      if (rows > 1 && Math.ceil(n / (rows - 1)) === perRow) continue;
      // larghezza di una fila: provette + spazi + mensola che sporge di 0.45 provette per lato
      const tw = Math.min(area.w / (perRow * 1.6 + 0.3), area.h / rows / (CAP * 1.18 + 1.5), 64);
      if (!best || tw > best.tw + 0.5) best = { tw, perRow, rowsN: rows };
    }
    return best;
  }
  // prova i pulsanti sotto e (in orizzontale) in colonna a destra: tiene la disposizione con le provette più grandi
  function layout() {
    if (!tubes) return;
    readSafe();
    const top = SAFE.t + HEAD_Y + 54;                    // sotto la riga con livello, mosse e tempo
    const x0 = SAFE.l + EDGE, fullW = W - SAFE.l - SAFE.r - EDGE * 2;
    const cands = [{ side: false, area: { x: x0, y: top, w: fullW, h: H - top - SAFE.b - CTRL_BOTTOM - TOOLS_H - GAP } }];
    if (W > H) cands.push({ side: true, area: { x: x0, y: top, w: W - x0 - SAFE.r - CTRL_SIDE - TOOLS_COL_W - GAP, h: H - top - SAFE.b - EDGE } });
    let best = null;
    for (const c of cands) { const f = fit(c.area); if (!best || f.tw > best.f.tw + 0.5) best = { c, f }; }
    const { tw, perRow, rowsN } = best.f;
    const th = tw * (CAP * 1.18 + 0.35), gap = tw * 0.6;
    toolsEl.classList.toggle('side', best.c.side);
    geo = { tw, th, gap, perRow, rowsN, area: best.c.area, rowH: th + tw * 1.15 };
  }
  function tubePos(i) {
    const { tw, gap, perRow, rowsN, rowH, area } = geo;
    const row = Math.floor(i / perRow), inRow = Math.min(perRow, tubes.length - row * perRow), col = i % perRow;
    const total = inRow * tw + (inRow - 1) * gap;
    const y0 = area.y + tw * 0.75 + Math.max(0, (area.h - rowsN * rowH) / 2);
    return { x: area.x + area.w / 2 - total / 2 + col * (tw + gap), y: y0 + row * rowH };
  }
  const ballR = () => geo.tw * 0.4;
  const ballXY = (i, k) => { const p = tubePos(i), r = ballR(); return { x: p.x + geo.tw / 2, y: p.y + geo.th - r - geo.tw * 0.1 - k * r * 2.3 }; };

  // ── disegno ───────────────────────────────────────
  function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function tubePath(x, y, w, h) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + h - w / 2); ctx.arc(x + w / 2, y + h - w / 2, w / 2, Math.PI, 0, true); ctx.lineTo(x + w, y); }
  function glyph(shape, x, y, s, ink) {
    const c = ctx;
    c.fillStyle = ink; c.strokeStyle = ink; c.lineWidth = s * 0.32; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath();
    switch (shape) {
      case 'dot': c.arc(x, y, s * 0.42, 0, Math.PI * 2); c.fill(); break;
      case 'square': c.rect(x - s * 0.42, y - s * 0.42, s * 0.84, s * 0.84); c.fill(); break;
      case 'triangle': c.moveTo(x, y - s * 0.55); c.lineTo(x + s * 0.55, y + s * 0.42); c.lineTo(x - s * 0.55, y + s * 0.42); c.closePath(); c.fill(); break;
      case 'tri-down': c.moveTo(x, y + s * 0.55); c.lineTo(x + s * 0.55, y - s * 0.42); c.lineTo(x - s * 0.55, y - s * 0.42); c.closePath(); c.fill(); break;
      case 'diamond': c.moveTo(x, y - s * 0.6); c.lineTo(x + s * 0.5, y); c.lineTo(x, y + s * 0.6); c.lineTo(x - s * 0.5, y); c.closePath(); c.fill(); break;
      case 'plus': c.moveTo(x - s * 0.55, y); c.lineTo(x + s * 0.55, y); c.moveTo(x, y - s * 0.55); c.lineTo(x, y + s * 0.55); c.stroke(); break;
      case 'cross': c.moveTo(x - s * 0.42, y - s * 0.42); c.lineTo(x + s * 0.42, y + s * 0.42); c.moveTo(x + s * 0.42, y - s * 0.42); c.lineTo(x - s * 0.42, y + s * 0.42); c.stroke(); break;
      case 'star':
        for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? s * 0.27 : s * 0.62; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
        c.closePath(); c.fill(); break;
      case 'ring': c.lineWidth = s * 0.24; c.arc(x, y, s * 0.42, 0, Math.PI * 2); c.stroke(); break;
      case 'bar': c.moveTo(x - s * 0.55, y); c.lineTo(x + s * 0.55, y); c.stroke(); break;
      case 'bars': c.lineWidth = s * 0.24; c.moveTo(x - s * 0.25, y - s * 0.5); c.lineTo(x - s * 0.25, y + s * 0.5); c.moveTo(x + s * 0.25, y - s * 0.5); c.lineTo(x + s * 0.25, y + s * 0.5); c.stroke(); break;
      case 'hex':
        for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3; c.lineTo(x + Math.cos(a) * s * 0.52, y + Math.sin(a) * s * 0.52); }
        c.closePath(); c.fill(); break;
    }
  }
  function ball(x, y, r, ci) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = COLORS[ci]; ctx.fill();
    ctx.lineWidth = 1; ctx.strokeStyle = COL.ballEdge; ctx.stroke();
    if (r > 7) glyph(SHAPES[ci], x, y, r * 0.62, INK[ci]);
  }
  function text(s, x, y, size, color, align, weight) {
    ctx.font = (weight || 700) + ' ' + size + 'px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.fillStyle = color; ctx.textAlign = align || 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(s, x, y);
  }

  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = COL.bg; ctx.fillRect(0, 0, W, H);
    if (!tubes || state === 'menu') return;
    const { tw, th, perRow, rowsN } = geo, r = ballR();
    // mensole: una striscia piatta sotto ogni fila
    for (let row = 0; row < rowsN; row++) {
      const i0 = row * perRow, i1 = Math.min(tubes.length, i0 + perRow) - 1;
      const a = tubePos(i0), b = tubePos(i1);
      rr(a.x - tw * 0.45, a.y + th + tw * 0.12, b.x - a.x + tw * 1.9, Math.max(6, tw * 0.16), 4);
      ctx.fillStyle = COL.shelf; ctx.fill();
    }
    tubes.forEach((tb, i) => {
      const p = tubePos(i), ok = tubeDone(i);
      tubePath(p.x, p.y, tw, th);
      ctx.fillStyle = COL.tube; ctx.fill();
      const hide = anim && anim.b === i ? anim.n : 0;
      tb.forEach((c, k) => {
        if (k >= tb.length - hide) return;
        const q = ballXY(i, k);
        const up = i === sel && k >= tb.length - topRun(i) ? -tw * 0.55 : 0;
        ball(q.x, q.y + up, r, c);
      });
      tubePath(p.x, p.y, tw, th);
      ctx.lineWidth = i === sel ? 3 : 2;
      ctx.strokeStyle = ok ? COL.ok : i === sel ? COL.accent : COL.edge;
      ctx.stroke();
      if (ok) {
        // segno di spunta disegnato
        const cx = p.x + tw / 2, cy = p.y - tw * 0.4, s = Math.max(7, tw * 0.2);
        ctx.strokeStyle = COL.ok; ctx.lineWidth = Math.max(2.5, tw * 0.08); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.moveTo(cx - s, cy); ctx.lineTo(cx - s * 0.25, cy + s * 0.7); ctx.lineTo(cx + s, cy - s * 0.7); ctx.stroke();
      }
      if (i === cursor && !done) {
        // indicatore della tastiera: triangolo sotto la provetta
        const cx = p.x + tw / 2, cy = p.y + th + tw * 0.12 + Math.max(6, tw * 0.16) + 6;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + 8, cy + 10); ctx.lineTo(cx - 8, cy + 10); ctx.closePath();
        ctx.fillStyle = COL.accent; ctx.fill();
      }
    });
    if (anim) {
      const t = clamp(anim.t, 0, 1);
      for (let k = 0; k < anim.n; k++) {
        const from = ballXY(anim.a, anim.fromLen - 1 - k), to = ballXY(anim.b, anim.toLen + k);
        const pa = tubePos(anim.a), pb = tubePos(anim.b);
        const topA = pa.y - tw * 0.9, topB = pb.y - tw * 0.9;
        let x, y;
        const tt = clamp(t * 1.1 - k * 0.05, 0, 1);
        if (tt < 0.3) { const f = ease(tt / 0.3); x = from.x; y = lerp(from.y - tw * 0.55, topA, f); }
        else if (tt < 0.6) { const f = ease((tt - 0.3) / 0.3); x = lerp(from.x, to.x, f); y = lerp(topA, topB, f) - Math.sin(f * Math.PI) * tw * 0.4; }
        else { const f = ease((tt - 0.6) / 0.4); x = to.x; y = lerp(topB, to.y, f); }
        ball(x, y, r, anim.color);
      }
    }
    const left = SAFE.l + HEAD_X, hy = SAFE.t + HEAD_Y;   // riga in alto lontana dagli angoli arrotondati
    text(mode === 'levels' ? 'Level ' + level : SIZES[size].name + ' puzzle', left, hy + 11, 19, COL.text, 'left', 800);
    text(moves + (moves === 1 ? ' move · ' : ' moves · ') + clock(time) + (W > 360 ? ' · ' + (tubes.length - 2 - (extraUsed ? 1 : 0)) + ' colours' : ''), left, hy + 33, 13, COL.text2, 'left', 600);
  }

  // ── gioco ─────────────────────────────────────────
  function pick(i) {
    if (state !== 'playing' || done || anim || i < 0 || i >= tubes.length) return;
    if (sel < 0) { if (tubes[i].length && !tubeDone(i)) { sel = i; sfx.pick(); } else sfx.no(); return; }
    if (i === sel) { sel = -1; return; }
    if (canMove(sel, i)) move(sel, i);
    else { sfx.no(); sel = tubes[i].length && !tubeDone(i) ? i : -1; }
  }
  function tubeAt(x, y) {
    const { tw, th, gap } = geo;
    let h = -1;
    tubes.forEach((_, i) => {
      const q = tubePos(i), pad = Math.max(gap / 2, (44 - tw) / 2);
      if (x >= q.x - pad && x <= q.x + tw + pad && y >= q.y - tw * 1.1 && y <= q.y + th + tw * 0.5) h = i;
    });
    return h;
  }

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (state === 'playing' && tubes) {
      if (!done) time += dt;
      if (anim) { anim.t += dt * 2.4; if (anim.t >= 1.15) { anim = null; checkWin(); } }
    }
    draw();
    requestAnimationFrame(frame);
  }

  // ── flusso e pannello ─────────────────────────────
  function play() {
    if (mode === 'levels' && !level) level = store.get('level', 1);
    cursor = -1;
    load();
    state = 'playing';
    last = performance.now();
    overlay.classList.add('hidden'); startEl.classList.add('hidden');
    toolsEl.classList.remove('hidden');
  }
  function openMenu() {
    state = 'menu';
    overlay.classList.add('hidden');
    toolsEl.classList.add('hidden');
    startEl.classList.remove('hidden');
    startEl.scrollTop = 0;
    const lv = store.get('level', 1);
    $('btn-levels').textContent = lv > 1 ? 'Continue · level ' + lv : 'Play level 1';
    $('levels-text').textContent = lv > 1 ? 'Pick up where you left off. ' + colorsFor(lv) + ' colours on level ' + lv + '.' : 'Start with three colours; every few levels adds one more.';
    segBtns.forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.size) === size)));
    const best = store.get('q-' + size, null);
    recordEl.textContent = lv > 1 ? 'Highest level reached: ' + lv + (best !== null ? ' · Best ' + SIZES[size].name.toLowerCase() + ' puzzle: ' + best + ' moves' : '') : '';
  }
  // pannello unico: eyebrow (stato), testo, pulsanti impilati (il primo viola)
  function show(title, msg, buttons) {
    ovTitle.textContent = title;
    ovText.textContent = msg;
    actionsEl.textContent = '';
    ovPrimary = null;
    buttons.forEach(([label, fn, primary], i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'pp-btn' + (i === 0 ? ' primary' : '');
      b.textContent = label;
      press(b, fn);
      actionsEl.appendChild(b);
      if (i === 0) ovPrimary = fn;
    });
    overlay.classList.remove('hidden');
  }
  function pause() {
    if (state !== 'playing') return;
    state = 'paused';
    show('Paused', (mode === 'levels' ? 'Level ' + level : SIZES[size].name + ' puzzle') + ' · ' + moves + ' moves · ' + clock(time), [
      ['Resume', resume, true],
      ['Restart level', () => { state = 'playing'; overlay.classList.add('hidden'); restartLevel(); }],
      ['Main menu', openMenu],
    ]);
  }
  function resume() {
    if (state !== 'paused') return;
    state = 'playing';
    last = performance.now();
    overlay.classList.add('hidden');
  }
  function setSound(on) {
    soundOn = on; store.set('sound', on);
    btnSound.setAttribute('aria-pressed', String(on));
    btnSound.setAttribute('aria-label', on ? 'Sound on' : 'Sound off');
  }

  // ── input ─────────────────────────────────────────
  canvas.addEventListener('pointerdown', e => {
    audio();
    if (state !== 'playing' || !tubes) return;
    cursor = -1;
    const h = tubeAt(e.clientX, e.clientY);
    if (h < 0) { sel = -1; return; }
    pick(h);
  });
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  document.addEventListener('keydown', e => {
    const onButton = e.target && e.target.tagName === 'BUTTON';
    if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) {
      e.preventDefault();
      if (state === 'playing') pause(); else if (state === 'paused') resume();
      return;
    }
    if (state === 'menu') return;                                // schermata iniziale: tastiera ai pulsanti
    if (!overlay.classList.contains('hidden')) {
      if ((e.code === 'Enter' || e.code === 'Space') && !onButton) { e.preventDefault(); if (ovPrimary) ovPrimary(); }
      return;
    }
    if (state !== 'playing' || !tubes) return;
    if (onButton) e.target.blur();
    const c = e.code, n = tubes.length;
    if (c.startsWith('Arrow') || c === 'Space' || c === 'Enter' || c === 'Backspace') e.preventDefault();
    if (e.repeat && (c === 'Space' || c === 'Enter')) return;
    if (c === 'KeyZ' || c === 'KeyU' || c === 'Backspace') return undo();
    if (c === 'KeyT') return addTube();
    if (c === 'KeyR') { if (moves && !done) restartLevel(); return; }
    if (c === 'ArrowRight' || c === 'KeyD') { cursor = cursor < 0 ? (sel >= 0 ? sel : 0) : (cursor + 1) % n; return; }
    if (c === 'ArrowLeft' || c === 'KeyA') { cursor = cursor < 0 ? (sel >= 0 ? sel : 0) : (cursor - 1 + n) % n; return; }
    if (c === 'ArrowDown' || c === 'ArrowUp' || c === 'KeyS' || c === 'KeyW') {
      const pr = geo.perRow || n; if (cursor < 0) { cursor = 0; return; }
      const nx = cursor + (c === 'ArrowDown' || c === 'KeyS' ? pr : -pr);
      if (nx >= 0 && nx < n) cursor = nx;
      return;
    }
    if (c === 'Space' || c === 'Enter' || c === 'NumpadEnter') { if (cursor < 0) cursor = sel >= 0 ? sel : 0; else pick(cursor); return; }
    if (/^Digit[0-9]$/.test(c)) { const i = (+c.slice(5) + 9) % 10; if (i < n) { cursor = i; pick(i); } }
  });

  function press(btn, fn) { btn.addEventListener('click', e => { audio(); sfx.click(); btn.blur(); fn(e); }); }
  segBtns.forEach(b => press(b, () => { size = Number(b.dataset.size); store.set('size', size); openMenu(); }));
  press($('btn-levels'), () => { mode = 'levels'; level = store.get('level', 1); play(); });
  press($('btn-quick'), () => { mode = 'quick'; quickSeed = (Math.random() * 1e9) | 0; play(); });
  press(btnUndo, undo);
  press(btnTube, addTube);
  press(btnRestart, () => { if (state === 'playing' && moves && !done) restartLevel(); });
  press(btnPause, () => { if (state === 'playing') pause(); else if (state === 'paused') resume(); });
  press(btnSound, () => setSound(!soundOn));

  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  window.addEventListener('resize', resize);

  // ── avvio ─────────────────────────────────────────
  setSound(soundOn);
  resize();
  openMenu();
  requestAnimationFrame(t => { last = t; frame(t); });
})();
