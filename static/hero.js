// Hero = the explainer video's end card, live: faint neurons drift and flash behind the title, a sketched
// NeuroLens magnifier with neurons flashing behind its glass floats in first, then the wordmark, paper title,
// authors and affiliations rise one after another (the .cr elements, staggered by --d in style.css).
// Ported from LATTE/analysis/neurolens_video/render_video.py (draw_credits, draw_bg_neurons, draw_lens).
(function () {
  var hero = document.querySelector("header.hero");
  if (!hero) return;
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function siteColor(i) {                               // golden-ratio hues, s 0.62, v 1 (render_video.site_color)
    var h = (i * 0.618034) % 1, s = 0.62, v = 1, k = function (n) { var q = (n + h * 6) % 6; return v - v * s * Math.max(0, Math.min(q, 4 - q, 1)); };
    return [k(5), k(3), k(1)];
  }
  function rnd(a, b) { return a + (b - a) * Math.random(); }
  function gauss() { return Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random()); }

  // one neuron "appearance": appears, flashes periodically, drifts a little, leaves; then respawns
  function spawn(e, t, inDisc, cx, cy) {
    if (inDisc) { var r = 0.92 * Math.sqrt(Math.random()), th = 2 * Math.PI * Math.random(); e.x = r * Math.cos(th); e.y = r * Math.sin(th); }
    else if (Math.random() < 0.6) { e.x = cx + 0.20 * gauss(); e.y = cy + 0.12 + 0.20 * gauss(); }
    else { e.x = rnd(0.02, 0.98); e.y = rnd(0.02, 0.98); }
    var va = 2 * Math.PI * Math.random(), vm = inDisc ? rnd(0.015, 0.05) : rnd(0.002, 0.008);
    e.vx = vm * Math.cos(va); e.vy = vm * Math.sin(va);
    e.col = siteColor(Math.floor(Math.random() * 60));
    e.t0 = t + rnd(0, inDisc ? 1.5 : 3.0); e.dur = inDisc ? rnd(1.2, 3.2) : rnd(1.5, 4.0);
    e.per = inDisc ? rnd(0.45, 1.2) : rnd(0.6, 1.6); e.ph = Math.random(); e.size = rnd(1.6, 3.4);
    return e;
  }
  function life(e, t, fin, fout) {                       // envelope and flash of an appearance at time t
    var age = t - e.t0;
    var env = Math.max(0, Math.min(1, age / fin)) * Math.max(0, Math.min(1, (e.dur - age) / fout));
    var ph = ((age / e.per) + e.ph) % 1; if (ph < 0) ph += 1;
    return { age: age, env: env, flash: Math.exp(-ph / 0.2) };
  }
  function rgba(c, a) { return "rgba(" + Math.round(c[0] * 255) + "," + Math.round(c[1] * 255) + "," + Math.round(c[2] * 255) + "," + a.toFixed(3) + ")"; }

  // ---------------- background neurons over the whole hero ----------------
  var bg = document.createElement("canvas"); bg.className = "hero-bg"; bg.setAttribute("aria-hidden", "true");
  hero.insertBefore(bg, hero.firstChild);
  var lensCv = hero.querySelector(".hero-lens canvas");
  var bctx = bg.getContext("2d"), lctx = lensCv ? lensCv.getContext("2d") : null;
  var W = 0, H = 0, dpr = 1, bgE = [], lensE = [], LCX = 0.5, LCY = 0.16;
  function size() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = hero.clientWidth; H = hero.clientHeight;
    bg.width = W * dpr; bg.height = H * dpr; bg.style.width = W + "px"; bg.style.height = H + "px";
    if (lensCv) {
      var r = lensCv.getBoundingClientRect(), hr = hero.getBoundingClientRect();
      LCX = (r.left + r.width * 0.55 - hr.left) / W; LCY = (r.top + r.height * 0.45 - hr.top) / H;
      lensCv.width = r.width * dpr; lensCv.height = r.height * dpr;
    }
    var n = Math.round(Math.min(360, W * H / 4000));      // the video's density (520 over 1920x1080)
    while (bgE.length < n) bgE.push(spawn({}, now() - rnd(0, 3), false, LCX, LCY));
    bgE.length = n;
  }
  for (var i = 0; i < 70; i++) lensE.push(spawn({}, -rnd(0, 3), true));
  var T0 = performance.now();
  function now() { return (performance.now() - T0) / 1000; }

  function drawBg(t, fadeIn) {
    bctx.setTransform(dpr, 0, 0, dpr, 0, 0); bctx.clearRect(0, 0, W, H);
    for (var k = 0; k < bgE.length; k++) {
      var e = bgE[k], L = life(e, t, 0.5, 0.7);
      if (L.age > e.dur) { spawn(e, t, false, LCX, LCY); continue; }
      if (L.env <= 0.01) continue;
      var x = (e.x + e.vx * L.age) * W, y = (e.y + e.vy * L.age) * H, a = L.env * fadeIn, f = L.flash;
      bctx.fillStyle = rgba(e.col, a * 0.08 * (0.3 + f));
      bctx.beginPath(); bctx.arc(x, y, e.size * 2.2 * Math.sqrt(0.6 + f), 0, 6.283); bctx.fill();
      var c = [Math.min(1, e.col[0] * 0.7 + 0.3 * f), Math.min(1, e.col[1] * 0.7 + 0.3 * f), Math.min(1, e.col[2] * 0.7 + 0.3 * f)];
      bctx.fillStyle = rgba(c, a * (0.16 + 0.34 * f));
      bctx.beginPath(); bctx.arc(x, y, e.size * 0.5 * Math.sqrt(0.7 + 0.6 * f), 0, 6.283); bctx.fill();
    }
  }

  // ---------------- the sketched lens: rim gone over twice, handle, glints; neurons behind the glass ----------------
  var wob = [];                                           // fixed wobble per stroke so the sketch does not jitter
  function wobbleFor(id, n, amp) {
    if (!wob[id]) { var w = [], p = Math.random() * 6.283, q = Math.random() * 6.283; for (var j = 0; j < n; j++) w.push(amp * (Math.sin(j / n * 6.283 * 3 + p) * 0.6 + Math.sin(j / n * 6.283 * 7 + q) * 0.4)); wob[id] = w; }
    return wob[id];
  }
  function stroke(ctx, pts, id, amp, lw, col) {
    var w = wobbleFor(id, pts.length, amp);
    ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.beginPath();
    for (var j = 0; j < pts.length; j++) { var p = pts[j], r = Math.hypot(p[0], p[1]) || 1, s = 1 + w[j] / r;
      var X = p[0] * (id.indexOf("h") === 0 ? 1 : s) + (id.indexOf("h") === 0 ? w[j] * 0.7 : 0), Y = p[1] * (id.indexOf("h") === 0 ? 1 : s);
      if (j) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); }
    ctx.stroke();
  }
  function arcPts(r, a0, a1, n) { var o = []; for (var j = 0; j < n; j++) { var a = a0 + (a1 - a0) * j / (n - 1); o.push([r * Math.cos(a), -r * Math.sin(a)]); } return o; }
  function drawLens(t) {
    if (!lctx) return;
    var cw = lensCv.width, s = cw / 3.2;                  // unit = lens radius; the drawing spans [-1.6, 1.6]
    lctx.setTransform(s, 0, 0, s, cw / 2 + 0.25 * s, cw / 2 - 0.25 * s);   // centre the magnifier + handle in the box
    lctx.clearRect(-3, -3, 6, 6);
    var k = Math.max(0.45, Math.min(1, cw / dpr / 170));   // dots and strokes scale with the icon (designed at 170 px)
    var ink = "#C4B4FF", px = 1 / s * dpr, dpx = px * k, spx = px * Math.max(0.65, k);
    lctx.save();
    lctx.beginPath(); lctx.arc(0, 0, 0.97, 0, 6.283); lctx.fillStyle = "rgba(16,15,32,0.9)"; lctx.fill(); lctx.clip();
    for (var k = 0; k < lensE.length; k++) {
      var e = lensE[k], L = life(e, t, 0.35, 0.5);
      if (L.age > e.dur) { spawn(e, t, true); continue; }
      if (L.env <= 0.01) continue;
      var f = Math.exp(-(((L.age / e.per) + e.ph) % 1) / 0.18), x = e.x + e.vx * L.age, y = e.y + e.vy * L.age;
      var c = [e.col[0] * 0.6 + 0.4 * f, e.col[1] * 0.6 + 0.4 * f, e.col[2] * 0.6 + 0.4 * f];
      lctx.fillStyle = rgba(c, L.env * (0.45 + 0.55 * f));
      lctx.beginPath(); lctx.arc(x, y, (2.2 + 2.2 * f) * dpx, 0, 6.283); lctx.fill();
      if (f > 0.45) {                                     // a flashing neuron gets a quick pen circle
        lctx.strokeStyle = rgba(e.col, L.env * f * 0.8); lctx.lineWidth = 1.3 * dpx;
        lctx.beginPath(); lctx.arc(x, y, 8 * f * dpx, 0, 6.283); lctx.stroke();
      }
    }
    lctx.restore();
    var th0 = -0.4, th1 = -0.4 + 2 * Math.PI * 1.04;      // slightly over-closed, as a hand-drawn circle is
    stroke(lctx, arcPts(1.0, th0, th1, 140), "r1", 0.025, 4.2 * spx, ink);
    stroke(lctx, arcPts(1.0, th0, th1, 140), "r2", 0.025, 2.5 * spx, "rgba(196,180,255,0.55)");
    stroke(lctx, arcPts(0.86, th0, th0 + 4.8, 100), "r3", 0.02, 1.3 * spx, "rgba(196,180,255,0.45)");
    var ang = 225 * Math.PI / 180, d = [Math.cos(ang), -Math.sin(ang)], nr = [Math.sin(ang), Math.cos(ang)];
    [-1, 1].forEach(function (sd, k) {
      var p0 = [1.0 * d[0] + sd * 0.11 * nr[0], 1.0 * d[1] + sd * 0.11 * nr[1]], p1 = [1.72 * d[0] + sd * 0.13 * nr[0], 1.72 * d[1] + sd * 0.13 * nr[1]];
      var pts = []; for (var j = 0; j < 30; j++) pts.push([p0[0] + (p1[0] - p0[0]) * j / 29, p0[1] + (p1[1] - p0[1]) * j / 29]);
      stroke(lctx, pts, "h" + k, 0.006, 3.6 * spx, ink);
    });
    lctx.strokeStyle = ink; lctx.lineWidth = 3.6 * spx; lctx.beginPath();   // rounded end cap
    var ca = Math.atan2(d[1], d[0]); lctx.arc(1.72 * d[0], 1.72 * d[1], 0.13, ca - Math.PI / 2, ca + Math.PI / 2); lctx.stroke();
    stroke(lctx, arcPts(0.74, 2.05, 2.55, 20), "g0", 0.01, 2.6 * spx, "rgba(255,255,255,0.55)");
    stroke(lctx, arcPts(0.74, 2.68, 2.82, 10), "g1", 0.01, 2.6 * spx, "rgba(255,255,255,0.55)");
  }

  var running = false, visible = true, raf = null;
  function frame() {
    if (!running) return;
    var t = now();
    drawBg(t, reduce ? 1 : Math.min(1, t / 2));
    drawLens(t);
    raf = requestAnimationFrame(frame);
  }
  function start() { if (running || !visible || document.hidden) return; running = true; raf = requestAnimationFrame(frame); }
  function stop() { running = false; if (raf) cancelAnimationFrame(raf); raf = null; }
  size();
  if (reduce) { drawBg(2, 1); drawLens(2); return; }      // reduced motion: one still frame
  window.addEventListener("resize", size);
  document.addEventListener("visibilitychange", function () { if (document.hidden) stop(); else start(); });
  if ("IntersectionObserver" in window) new IntersectionObserver(function (es) { visible = es[0].isIntersecting; if (visible) start(); else stop(); }).observe(hero);
  start();
})();
