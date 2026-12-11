// ================================================================
//  BALL SORT — PewPlay
//  @bg #0a0a0f
//  @accent #7c5cfc
//  Provette con palline colorate: sposta la pallina in cima in una
//  provetta vuota o sopra lo stesso colore. Una provetta, un colore.
//  Ogni colore ha anche un simbolo, così si distinguono senza colori.
// ================================================================
(function () {
  'use strict';
  const { clamp, sfx, store, lerp, easeInOut } = PP;

  const GAME_ID = 'ball-sort';
  const CAP = 4;
  // palette piatta propria + simbolo per ogni colore
  const COLORS = ['#ef5b4c', '#3b82f6', '#f5c542', '#34c06a', '#a35ee8', '#f58a3a', '#2ed1cf', '#ff86bd', '#a0703f', '#c9ced6', '#3346b8', '#b5e04f'];
  const SHAPES = ['dot', 'square', 'triangle', 'diamond', 'plus', 'cross', 'star', 'ring', 'bar', 'hex', 'tri-down', 'bars'];
  const UI = { panel: '#14141d', btn: '#1c1c27', border: '#252532', text: '#f2f2f7', text2: '#a1a1b3', label: '#8e8ea3', accent: '#7c5cfc', ok: '#34c06a' };

  let tubes, level, sel, anim, history, moves, extraUsed, done, time, cursor = -1;
  let geo = {}, btns = {};

  // generatore pseudo-casuale con seme: ogni livello è sempre lo stesso
  function rng(seed) {
    let s = seed >>> 0;
    return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function lum(hex) {
    const n = parseInt(hex.slice(1), 16), c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  const INK = COLORS.map(c => (lum(c) > 0.3 ? 'rgba(10,10,15,.72)' : 'rgba(255,255,255,.92)'));

  function colorsFor(lv) { return Math.min(12, 3 + Math.floor((lv - 1) / 3)); }
  function load(lv) {
    level = lv;
    const k = colorsFor(lv), r = rng(lv * 104729 + 7);
    let balls;
    do {
      balls = [];
      for (let c = 0; c < k; c++) for (let j = 0; j < CAP; j++) balls.push(c);
      for (let i = balls.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [balls[i], balls[j]] = [balls[j], balls[i]]; }
      tubes = [];
      for (let t = 0; t < k; t++) tubes.push(balls.slice(t * CAP, t * CAP + CAP));
    } while (tubes.some(t => t.every(v => v === t[0])));
    tubes.push([], []);
    sel = -1; anim = null; history = []; moves = 0; extraUsed = false; done = false; time = 0;
    if (cursor >= tubes.length) cursor = tubes.length - 1;
  }
  // dal menu di pausa Restart rigioca il livello in corso; dal menu principale si riparte dal livello raggiunto
  let inGame = false;
  function start() { cursor = -1; load(inGame && level ? level : store.get('level', 1)); inGame = false; store.set('played', store.get('played', 0) + 1); }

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
    sfx.tone(520, 0.05, 'sine', 0.07);
    setTimeout(() => sfx.tone(380 + toLen * 60, 0.05, 'triangle', 0.08), 260);
  }
  function undo() {
    if (done || !history.length) return;
    tubes = history.pop(); anim = null; sel = -1; moves = Math.max(0, moves - 1);
    sfx.tone(300, 0.05, 'sine', 0.05);
  }
  function addTube() {
    if (done || extraUsed) return;
    tubes.push([]); extraUsed = true;
    history.forEach(h => h.push([])); // l'annullamento non toglie la provetta in più
    sfx.tone(700, 0.08, 'sine', 0.07);
  }
  function restart() {
    if (done || !moves) return;
    const e = extraUsed; load(level); if (e) { tubes.push([]); extraUsed = true; }
  }
  function checkWin() {
    if (tubes.every(t => !t.length || (t.length === CAP && t.every(v => v === t[0])))) {
      done = true;
      store.set('level', Math.max(store.get('level', 1), level + 1));
      const best = store.get(`m-${level}`, null); if (best === null || moves < best) store.set(`m-${level}`, moves);
      sfx.win(); PP.burst(PP.W / 2, PP.H / 2, COLORS.slice(0, 6), 50, 380, 5, 1.2, 300);
      PP.state = 'over';
      const t = `${Math.floor(time / 60)}:${String(Math.floor(time % 60)).padStart(2, '0')}`, lv = level;
      setTimeout(() => {
        if (PP.state !== 'over') return;
        // "Next level" è l'azione principale; "Replay level" rigioca lo stesso livello
        PP.menu({
          kind: 'over', title: `Level ${lv} sorted!`, text: '',
          score: { value: moves, label: 'moves', record: false },
          stats: [{ label: 'Time', value: t }, { label: 'Best', value: store.get(`m-${lv}`, moves) }],
          buttons: [
            { label: 'Next level', primary: true, onClick: () => { PP.hideMenu(); PP.state = 'playing'; load(lv + 1); } },
            { label: 'Replay level', onClick: () => { PP.hideMenu(); PP.state = 'playing'; load(lv); } },
            { label: 'Menu', onClick: PP.showMain },
          ],
        });
      }, 900);
    }
  }

  // ── GEOMETRIA ───────────────────────────────────
  // sceglie il numero di righe che dà le provette più grandi
  function layout() {
    const W = PP.W, H = PP.H, top = 62, bottom = 84, n = tubes ? tubes.length : 5;
    const availH = H - top - bottom;
    let best = null;
    for (let rows = 1; rows <= 4; rows++) {
      const perRow = Math.ceil(n / rows);
      if (rows > 1 && Math.ceil(n / (rows - 1)) === perRow) continue;
      const tw = Math.min((W - 24) / perRow / 1.6, availH / rows / (CAP * 1.18 + 1.5), 64);
      if (!best || tw > best.tw + 0.5) best = { tw, perRow, rowsN: rows };
    }
    const { tw, perRow, rowsN } = best;
    const th = tw * (CAP * 1.18 + 0.35), gap = tw * 0.6;
    geo = { W, H, tw, th, gap, perRow, rowsN, top, bottom, rowH: th + tw * 1.15 };
  }
  function tubePos(i) {
    const { W, H, tw, gap, perRow, rowsN, rowH, top, bottom } = geo;
    const row = Math.floor(i / perRow), inRow = Math.min(perRow, tubes.length - row * perRow), col = i % perRow;
    const total = inRow * tw + (inRow - 1) * gap;
    const y0 = top + tw * 0.75 + Math.max(0, (H - top - bottom - rowsN * rowH) / 2);
    return { x: W / 2 - total / 2 + col * (tw + gap), y: y0 + row * rowH };
  }
  const ballR = () => geo.tw * 0.4;
  const ballXY = (i, k) => { const p = tubePos(i), r = ballR(); return { x: p.x + geo.tw / 2, y: p.y + geo.th - r - geo.tw * 0.1 - k * r * 2.3 }; };

  // ── DISEGNO ─────────────────────────────────────
  function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  function tubePath(c, x, y, w, h) {
    c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + h - w / 2); c.arc(x + w / 2, y + h - w / 2, w / 2, Math.PI, 0, true); c.lineTo(x + w, y);
  }
  function glyph(c, shape, x, y, s, ink) {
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
        for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr2 = i % 2 ? s * 0.27 : s * 0.62; c.lineTo(x + Math.cos(a) * rr2, y + Math.sin(a) * rr2); }
        c.closePath(); c.fill(); break;
      case 'ring': c.lineWidth = s * 0.24; c.arc(x, y, s * 0.42, 0, Math.PI * 2); c.stroke(); break;
      case 'bar': c.moveTo(x - s * 0.55, y); c.lineTo(x + s * 0.55, y); c.stroke(); break;
      case 'bars': c.lineWidth = s * 0.24; c.moveTo(x - s * 0.25, y - s * 0.5); c.lineTo(x - s * 0.25, y + s * 0.5); c.moveTo(x + s * 0.25, y - s * 0.5); c.lineTo(x + s * 0.25, y + s * 0.5); c.stroke(); break;
      case 'hex':
        for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3; c.lineTo(x + Math.cos(a) * s * 0.52, y + Math.sin(a) * s * 0.52); }
        c.closePath(); c.fill(); break;
    }
  }
  function ball(c, x, y, r, ci) {
    c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fillStyle = COLORS[ci]; c.fill();
    if (r > 7) glyph(c, SHAPES[ci], x, y, r * 0.62, INK[ci]);
  }
  function button(c, x, y, w, h, label, disabled) {
    rr(c, x, y, w, h, 12);
    c.fillStyle = UI.btn; c.fill();
    c.lineWidth = 1; c.strokeStyle = UI.border; c.stroke();
    PP.text(label, x + w / 2, y + h / 2 + 1, 15, disabled ? '#5c5c70' : UI.text, 'center', 700);
    return { x, y, w, h, disabled };
  }
  const hit = (p, b) => b && !b.disabled && p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;

  function drawField(ctx, W, H) {
    ctx.fillStyle = '#0a0a0f'; ctx.fillRect(0, 0, W, H);
    // mensole: una striscia piatta sotto ogni fila di provette
    if (!tubes) return;
    const { tw, th, perRow, rowsN } = geo;
    for (let row = 0; row < rowsN; row++) {
      const i0 = row * perRow, i1 = Math.min(tubes.length, i0 + perRow) - 1;
      const a = tubePos(i0), b = tubePos(i1);
      rr(ctx, a.x - tw * 0.45, a.y + th + tw * 0.12, b.x - a.x + tw * 1.9, Math.max(6, tw * 0.16), 4);
      ctx.fillStyle = '#1c1c27'; ctx.fill();
    }
  }

  function draw(ctx, W, H) {
    if (tubes) layout();
    drawField(ctx, W, H);
    if (!tubes) return;
    const { tw, th } = geo, r = ballR();
    tubes.forEach((tb, i) => {
      const p = tubePos(i), lift = 0;
      const ok = tubeDone(i);
      tubePath(ctx, p.x, p.y + lift, tw, th);
      ctx.fillStyle = '#14141d'; ctx.fill();
      const hide = anim && anim.b === i ? anim.n : 0;
      tb.forEach((c, k) => {
        if (k >= tb.length - hide) return;
        const q = ballXY(i, k);
        const up = i === sel && k >= tb.length - topRun(i) ? -tw * 0.55 : 0;
        ball(ctx, q.x, q.y + up, r, c);
      });
      tubePath(ctx, p.x, p.y + lift, tw, th);
      ctx.lineWidth = i === sel ? 2.5 : 2;
      ctx.strokeStyle = ok ? UI.ok : i === sel ? UI.accent : '#3a3a4e';
      ctx.stroke();
      if (ok) PP.text('✓', p.x + tw / 2, p.y - tw * 0.38, Math.max(14, tw * 0.42), UI.ok, 'center', 900);
      if (i === cursor && !done) {
        // indicatore della tastiera: piccolo triangolo sotto la provetta
        const cx = p.x + tw / 2, cy = p.y + th + tw * 0.12 + Math.max(6, tw * 0.16) + 6;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + 7, cy + 9); ctx.lineTo(cx - 7, cy + 9); ctx.closePath();
        ctx.fillStyle = UI.accent; ctx.fill();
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
        if (tt < 0.3) { const f = easeInOut(tt / 0.3); x = from.x; y = lerp(from.y - tw * 0.55, topA, f); }
        else if (tt < 0.6) { const f = easeInOut((tt - 0.3) / 0.3); x = lerp(from.x, to.x, f); y = lerp(topA, topB, f) - Math.sin(f * Math.PI) * tw * 0.4; }
        else { const f = easeInOut((tt - 0.6) / 0.4); x = to.x; y = lerp(topB, to.y, f); }
        ball(ctx, x, y, r, anim.color);
      }
    }
    PP.drawFx();
    PP.text(`Level ${level}`, 16, 26, 18, UI.text, 'left', 800);
    PP.text(`${moves} moves · ${colorsFor(level)} colours`, 16, 47, 12, UI.text2, 'left', 600);
    const bw = Math.min(110, (W - 48) / 3), by = H - 62, bx = W / 2 - (bw * 3 + 16) / 2;
    btns.undo = button(ctx, bx, by, bw, 46, 'Undo', !history.length || done);
    btns.extra = button(ctx, bx + bw + 8, by, bw, 46, '+ Tube', extraUsed || done);
    btns.restart = button(ctx, bx + 2 * (bw + 8), by, bw, 46, 'Restart', !moves || done);
  }

  function pick(i) {
    if (done || anim || i < 0 || i >= tubes.length) return;
    if (sel < 0) { if (tubes[i].length && !tubeDone(i)) { sel = i; sfx.tone(600, 0.03, 'sine', 0.05); } else sfx.tone(170, 0.05, 'square', 0.03); return; }
    if (i === sel) { sel = -1; return; }
    if (canMove(sel, i)) move(sel, i);
    else { sfx.tone(170, 0.06, 'square', 0.04); sel = tubes[i].length && !tubeDone(i) ? i : -1; }
  }
  function pointerDown(p) {
    if (!tubes || done) return;
    if (hit(p, btns.undo)) return undo();
    if (hit(p, btns.extra)) return addTube();
    if (hit(p, btns.restart)) return restart();
    if (anim) return;
    const { tw, th, gap } = geo;
    let h = -1;
    tubes.forEach((_, i) => {
      const q = tubePos(i), pad = Math.max(gap / 2, (44 - tw) / 2);
      if (p.x >= q.x - pad && p.x <= q.x + tw + pad && p.y >= q.y - tw * 1.1 && p.y <= q.y + th + tw * 0.4) h = i;
    });
    cursor = -1;
    if (h < 0) { sel = -1; return; }
    pick(h);
  }
  function keyDown(code) {
    if (!tubes) return;
    if (code === 'KeyZ' || code === 'KeyU' || code === 'Backspace') return undo();
    if (code === 'KeyT') return addTube();
    if (code === 'KeyR') return restart();
    const n = tubes.length;
    if (code === 'ArrowRight' || code === 'KeyD') { cursor = cursor < 0 ? (sel >= 0 ? sel : 0) : (cursor + 1) % n; return; }
    if (code === 'ArrowLeft' || code === 'KeyA') { cursor = cursor < 0 ? (sel >= 0 ? sel : 0) : (cursor - 1 + n) % n; return; }
    if (code === 'ArrowDown' || code === 'ArrowUp' || code === 'KeyS' || code === 'KeyW') {
      const pr = geo.perRow || n; if (cursor < 0) { cursor = 0; return; }
      const nx = cursor + (code === 'ArrowDown' || code === 'KeyS' ? pr : -pr);
      if (nx >= 0 && nx < n) cursor = nx; return;
    }
    if (code === 'Space' || code === 'Enter' || code === 'NumpadEnter') { if (cursor < 0) cursor = 0; else pick(cursor); return; }
    if (/^Digit[0-9]$/.test(code)) { const i = (+code.slice(5) + 9) % 10; if (i < n) { cursor = i; pick(i); } }
  }
  function update(dt) {
    if (!tubes) return;
    if (!done) time += dt;
    if (anim) { anim.t += dt * 2.4; if (anim.t >= 1.15) { anim = null; checkWin(); } }
  }

  function demo(n) {
    load([1, 4, 13, 22][n]);
    const steps = [0, 4, 6, 3][n];
    for (let k = 0; k < steps; k++) {
      outer: for (let a = 0; a < tubes.length; a++) for (let b = 0; b < tubes.length; b++) if (canMove(a, b) && tubes[b].length && topRun(a) < tubes[a].length) { move(a, b); anim = null; break outer; }
    }
    if (n === 1) sel = tubes.findIndex(t => t.length && !t.every(v => v === t[0]));
  }

  function icon(c, S) {
    c.fillStyle = '#14141d'; c.fillRect(0, 0, S, S);
    const tw = S * 0.2, th = tw * 3.7;
    [[0, 2, 0], [1, 1, 1], [2, 0, 3]].forEach((bs, i) => {
      const x = S * 0.15 + i * S * 0.25, y = S * 0.14;
      tubePath(c, x, y, tw, th); c.fillStyle = '#0a0a0f'; c.fill();
      bs.forEach((b, k) => ball(c, x + tw / 2, y + th - tw * 0.52 - k * tw * 0.95, tw * 0.4, b));
      tubePath(c, x, y, tw, th); c.strokeStyle = i === 1 ? UI.ok : '#4a4a60'; c.lineWidth = S * 0.018; c.stroke();
    });
  }

  PP.run({
    id: GAME_ID,
    title: 'Ball Sort',
    intro: 'Sort the coloured balls so each tube holds a single colour.\nMove the top ball onto the same colour or into an empty tube.',
    stats: () => { inGame = false; return [{ label: 'Level', value: store.get('level', 1), hi: true }, { label: 'Games', value: store.get('played', 0) }]; },
    menuButtons: () => (store.get('level', 1) > 1 ? [{ label: 'Restart from level 1', onClick: () => { store.set('level', 1); PP.showMain(); } }] : []),
    pauseText: () => { inGame = true; return `Level ${level} · ${moves} moves`; },
    start, update, draw, pointerDown, keyDown, demo, icon,
  });
})();
