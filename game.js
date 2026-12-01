// ================================================================
//  BALL SORT — PewPlay
//  @bg #1b2433
//  @accent #6fd3ff
//  @files art.js
//  Provette di vetro con biglie colorate: sposta la biglia in cima in
//  una provetta vuota o sopra lo stesso colore. Una provetta, un colore.
// ================================================================
(function () {
  'use strict';
  const { clamp, sfx, store, lerp, easeInOut } = PP;
  const A = PP.art;

  const GAME_ID = 'ball-sort';
  const CAP = 4;
  const COLORS = ['#e8463c', '#2f7fe0', '#f2c43a', '#3cbf63', '#a65ee0', '#f08a2e', '#3fd0d8', '#ff7ab8', '#8b5a2b', '#9aa4b0', '#1d2b6b', '#b7e35a'];

  let tubes, level, sel, anim, history, moves, extraUsed, done, time;
  let geo = {}, btns = {};

  function colorsFor(lv) { return Math.min(12, 3 + Math.floor((lv - 1) / 3)); }
  function load(lv) {
    level = lv;
    const k = colorsFor(lv), r = A.rng(lv * 104729 + 7);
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
  }
  function start() { load(store.get('level', 1)); store.set('played', store.get('played', 0) + 1); }

  const topRun = t => { const tb = tubes[t]; if (!tb.length) return 0; let n = 1; while (n < tb.length && tb[tb.length - 1 - n] === tb[tb.length - 1]) n++; return n; };
  const canMove = (a, b) => a !== b && tubes[a].length && tubes[b].length < CAP && (!tubes[b].length || tubes[b][tubes[b].length - 1] === tubes[a][tubes[a].length - 1]);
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
  function checkWin() {
    if (tubes.every(t => !t.length || (t.length === CAP && t.every(v => v === t[0])))) {
      done = true;
      store.set('level', Math.max(store.get('level', 1), level + 1));
      const best = store.get(`m-${level}`, null); if (best === null || moves < best) store.set(`m-${level}`, moves);
      sfx.win(); PP.burst(PP.W / 2, PP.H / 2, COLORS.slice(0, 6), 60, 420, 5, 1.4, 300);
      PP.game.overDelay = 1100;
      PP.result({ title: `Level ${level} sorted!`, score: moves, label: 'moves', record: false, stats: [{ label: 'Time', value: `${Math.floor(time / 60)}:${String(Math.floor(time % 60)).padStart(2, '0')}` }],
        buttons: [{ label: 'Next level', onClick: () => { PP.hideMenu(); PP.state = 'playing'; load(level + 1); } }] });
    }
  }
  const tubeDone = t => tubes[t].length === CAP && tubes[t].every(v => v === tubes[t][0]);

  // ── GEOMETRIA ───────────────────────────────────
  function layout() {
    const W = PP.W, H = PP.H, top = 62, n = tubes ? tubes.length : 5;
    const perRow = n > 7 && W / H < 1.4 ? Math.ceil(n / 2) : n;
    const rowsN = Math.ceil(n / perRow);
    const availH = H - top - 90;
    const tw = Math.min((W - 30) / perRow * 0.62, availH / rowsN / (CAP * 1.18 + 0.9) , 70);
    const th = tw * (CAP * 1.18 + 0.55), gap = tw * 0.6;
    geo = { W, H, tw, th, gap, perRow, rowsN, top, rowH: th + tw * 1.4 };
  }
  function tubePos(i) {
    const { W, tw, gap, perRow, rowsN, rowH, top } = geo;
    const row = Math.floor(i / perRow), inRow = Math.min(perRow, tubes.length - row * perRow), col = i % perRow;
    const total = inRow * tw + (inRow - 1) * gap;
    const y0 = top + tw * 1.3 + (PP.H - top - 90 - rowsN * rowH) / 2;
    return { x: W / 2 - total / 2 + col * (tw + gap), y: y0 + row * rowH };
  }
  const ballXY = (i, k) => { const p = tubePos(i), r = geo.tw * 0.42; return { x: p.x + geo.tw / 2, y: p.y + geo.th - r - geo.tw * 0.12 - k * r * 2.32 }; };

  function draw(ctx, W, H) {
    // laboratorio: banco di legno e muro di piastrelle
    ctx.fillStyle = '#1b2433'; ctx.fillRect(0, 0, W, H);
    const ts = 56;
    for (let y = 0; y < H * 0.72; y += ts) for (let x = (y / ts) % 2 ? -ts / 2 : 0; x < W; x += ts) { ctx.fillStyle = ((x / ts + y / ts) | 0) % 3 ? '#223047' : '#24344d'; ctx.fillRect(x + 1, y + 1, ts - 2, ts - 2); }
    A.fillTex(ctx, 'wood', { color: '#6b4426', rings: 10, seed: 81, warp: 0.7 }, 0, H * 0.72, W, H * 0.28);
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(0, H * 0.72, W, 6);
    A.glow(ctx, W / 2, 0, Math.max(W, H) * 0.7, '#9fd8ff', 0.18);
    A.vignette(ctx, W, H, 0.55);
    if (!tubes) return;
    layout();
    const { tw, th } = geo, r = tw * 0.42;
    tubes.forEach((tb, i) => {
      const p = tubePos(i), lift = i === sel ? -tw * 0.5 : 0;
      // ombra sul banco
      A.shadow(ctx, p.x + tw / 2, p.y + th + 4, tw * 0.8, tw * 0.2, 0.45);
      // vetro (dietro)
      ctx.save();
      const glass = () => { ctx.beginPath(); ctx.moveTo(p.x, p.y + lift); ctx.lineTo(p.x, p.y + th - tw / 2 + lift); ctx.arc(p.x + tw / 2, p.y + th - tw / 2 + lift, tw / 2, Math.PI, 0, true); ctx.lineTo(p.x + tw, p.y + lift); };
      glass(); ctx.fillStyle = 'rgba(190,225,255,.10)'; ctx.fill();
      // biglie
      const hide = anim && anim.b === i ? anim.n : 0;
      tb.forEach((c, k) => {
        if (k >= tb.length - hide) return;
        const q = ballXY(i, k);
        const up = i === sel && k >= tb.length - topRun(i) ? -tw * 0.5 : 0;
        A.ball(ctx, q.x, q.y + (i === sel ? up : 0), r, COLORS[c]);
      });
      // vetro (davanti): riflessi e bordo
      glass(); ctx.strokeStyle = tubeDone(i) ? 'rgba(140,255,180,.75)' : 'rgba(210,235,255,.55)'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.22)'; ctx.fillRect(p.x + tw * 0.14, p.y + tw * 0.25 + lift, tw * 0.1, th * 0.7);
      ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fillRect(p.x + tw * 0.7, p.y + tw * 0.4 + lift, tw * 0.06, th * 0.5);
      // bordo superiore
      ctx.fillStyle = 'rgba(220,240,255,.5)'; ctx.beginPath(); ctx.ellipse(p.x + tw / 2, p.y + lift, tw / 2 + 2, tw * 0.1, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      if (tubeDone(i)) { const q = tubePos(i); A.glow(ctx, q.x + tw / 2, q.y - tw * 0.4, tw, '#7cf0a4', 0.3); PP.text('✓', q.x + tw / 2, q.y - tw * 0.45, tw * 0.45, '#7cf0a4', 'center', 900); }
    });
    // biglie in volo
    if (anim) {
      const t = clamp(anim.t, 0, 1);
      for (let k = 0; k < anim.n; k++) {
        const from = ballXY(anim.a, anim.fromLen - 1 - k), to = ballXY(anim.b, anim.toLen + k);
        const pa = tubePos(anim.a), pb = tubePos(anim.b);
        const topA = pa.y - tw * 0.9, topB = pb.y - tw * 0.9;
        // tre tratti: su, di lato, giù
        let x, y;
        const tt = clamp(t * 1.1 - k * 0.05, 0, 1);
        if (tt < 0.3) { const f = easeInOut(tt / 0.3); x = from.x; y = lerp(from.y - tw * 0.5, topA, f); }
        else if (tt < 0.6) { const f = easeInOut((tt - 0.3) / 0.3); x = lerp(from.x, to.x, f); y = lerp(topA, topB, f) - Math.sin(f * Math.PI) * tw * 0.4; }
        else { const f = easeInOut((tt - 0.6) / 0.4); x = to.x; y = lerp(topB, to.y, f); }
        A.ball(ctx, x, y, r, COLORS[anim.color]);
      }
    }
    PP.drawFx();
    PP.text(`Level ${level}`, 14, 24, 17, '#fff', 'left', 850);
    PP.text(`${moves} moves · ${colorsFor(level)} colours`, 14, 44, 11.5, 'rgba(255,255,255,.7)', 'left', 650);
    const by = H - 64;
    btns.undo = A.button(ctx, W / 2 - 170, by, 104, 44, 'Undo', { disabled: !history.length || done });
    btns.extra = A.button(ctx, W / 2 - 52, by, 104, 44, '+ Tube', { disabled: extraUsed || done });
    btns.restart = A.button(ctx, W / 2 + 66, by, 104, 44, 'Restart', { disabled: !moves || done });
    A.grain(ctx, W, H, 0.035);
  }

  function pointerDown(p) {
    if (!tubes || done) return;
    if (A.hit(p, btns.undo)) { const h = history.pop(); if (h) { tubes = h; anim = null; sel = -1; } return; }
    if (A.hit(p, btns.extra)) { tubes.push([]); extraUsed = true; sfx.tone(700, 0.08, 'sine', 0.07); return; }
    if (A.hit(p, btns.restart)) { const e = extraUsed; load(level); if (e) { tubes.push([]); extraUsed = true; } return; }
    if (anim) return;
    const { tw, th } = geo;
    let hit = -1;
    tubes.forEach((_, i) => { const q = tubePos(i); if (p.x >= q.x - tw * 0.3 && p.x <= q.x + tw * 1.3 && p.y >= q.y - tw && p.y <= q.y + th + tw * 0.3) hit = i; });
    if (hit < 0) { sel = -1; return; }
    if (sel < 0) { if (tubes[hit].length && !tubeDone(hit)) { sel = hit; sfx.tone(600, 0.03, 'sine', 0.05); } return; }
    if (hit === sel) { sel = -1; return; }
    if (canMove(sel, hit)) move(sel, hit);
    else { sfx.tone(170, 0.06, 'square', 0.04); if (tubes[hit].length && !tubeDone(hit)) sel = hit; else sel = -1; }
  }
  function keyDown(code) {
    if (code === 'KeyZ' && history.length) { tubes = history.pop(); anim = null; sel = -1; }
    if (/^Digit[0-9]$/.test(code)) { const i = (+code.slice(5) + 9) % 10; if (i < tubes.length) { const q = tubePos(i); pointerDown({ x: q.x + geo.tw / 2, y: q.y + geo.th / 2 }); } }
  }
  function update(dt) {
    if (!tubes) return;
    if (!done) time += dt;
    if (anim) { anim.t += dt * 2.2; if (anim.t >= 1.15) { anim = null; checkWin(); } }
  }

  function demo(n) {
    load([1, 4, 13, 2][n]);
    const steps = [0, 4, 6, 1][n];
    for (let k = 0; k < steps; k++) {
      outer: for (let a = 0; a < tubes.length; a++) for (let b = 0; b < tubes.length; b++) if (canMove(a, b) && tubes[b].length && topRun(a) < tubes[a].length) { move(a, b); anim = null; break outer; }
    }
    if (n === 3) sel = 0;
  }

  function icon(c, S) {
    c.fillStyle = '#223047'; c.fillRect(0, 0, S, S);
    A.glow(c, S / 2, 0, S, '#9fd8ff', 0.25);
    const tw = S * 0.2, th = tw * 4.2;
    [[0, 0, 2, 1], [1, 1, 1, 1], [3, 2, 3, 3]].forEach((balls, i) => {
      const x = S * 0.14 + i * S * 0.27, y = S * 0.12;
      c.fillStyle = 'rgba(190,225,255,.12)'; c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + th - tw / 2); c.arc(x + tw / 2, y + th - tw / 2, tw / 2, Math.PI, 0, true); c.lineTo(x + tw, y); c.fill();
      balls.forEach((b, k) => A.ball(c, x + tw / 2, y + th - tw * 0.55 - k * tw * 0.98, tw * 0.42, COLORS[b]));
      c.strokeStyle = 'rgba(210,235,255,.6)'; c.lineWidth = S * 0.008; c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + th - tw / 2); c.arc(x + tw / 2, y + th - tw / 2, tw / 2, Math.PI, 0, true); c.lineTo(x + tw, y); c.stroke();
    });
  }

  PP.run({
    id: GAME_ID,
    title: 'Ball Sort',
    intro: 'Sort the coloured balls so each glass tube holds a single colour.\nMove the top ball onto the same colour or into an empty tube.',
    stats: () => [{ label: 'Level', value: store.get('level', 1), hi: true }, { label: 'Games', value: store.get('played', 0) }],
    menuButtons: () => (store.get('level', 1) > 1 ? [{ label: 'Restart from level 1', onClick: () => { store.set('level', 1); PP.showMain(); } }] : []),
    pauseText: () => `Level ${level} · ${moves} moves`,
    start, update, draw, pointerDown, keyDown, demo, icon,
  });
})();
