/* FALCON M2 task schematic: animated finger flexion, a streaming spike raster and finger-position
   traces. Everything here is SIMULATED to illustrate the task (labelled "schematic" on the figure);
   the leaderboard numbers come from the paper. */
(function () {
  "use strict";
  var fig = document.getElementById("falcon-task");
  if (!fig) return;
  var svg = fig.querySelector("svg");
  var raster = fig.querySelector("canvas.task-raster");
  var traces = fig.querySelector("canvas.task-traces");
  if (!svg || !raster || !traces) return;
  var rctx = raster.getContext && raster.getContext("2d");
  var tctx = traces.getContext && traces.getContext("2d");
  if (!rctx || !tctx) return;

  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var COL = { idx: "#7c9cff", mrs: "#f47230", grid: "#1a1b21", zero: "#3a3d48", ink: "#c9ccd6", muted: "#6c707c" };

  /* ---------- deterministic RNG so the raster looks the same every visit ---------- */
  var seed = 20240915;
  function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
  function gauss() { var u = rnd() || 1e-9, v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

  /* ---------- behavior: trials of cued finger movements ---------- */
  var TRIAL = 1.7, MOVE = 0.55, HOLD = 0.45, RETURN = 0.5;   // seconds
  function minjerk(u) { u = Math.max(0, Math.min(1, u)); return u * u * u * (10 + u * (-15 + 6 * u)); }
  var trialIdx = -1, tgt = { idx: 0.5, mrs: 0.5 };
  function pickTargets(n) {
    seed = (n * 2654435761) >>> 0; rnd();
    var which = rnd();
    var mag = 0.25 + rnd() * 0.22;
    var sIdx = rnd() < 0.5 ? -1 : 1, sMrs = rnd() < 0.5 ? -1 : 1;
    return {
      idx: which < 0.4 || which >= 0.7 ? 0.5 + sIdx * mag : 0.5,
      mrs: which >= 0.4 ? 0.5 + sMrs * mag : 0.5
    };
  }
  function posAt(t) {
    var n = Math.floor(t / TRIAL), u = t - n * TRIAL;
    if (n !== trialIdx) { trialIdx = n; tgt = pickTargets(n); }
    var a;
    if (u < MOVE) a = minjerk(u / MOVE);
    else if (u < MOVE + HOLD) a = 1;
    else a = 1 - minjerk((u - MOVE - HOLD) / RETURN);
    return { idx: 0.5 + (tgt.idx - 0.5) * a, mrs: 0.5 + (tgt.mrs - 0.5) * a, tgt: tgt, phase: u };
  }

  /* ---------- virtual hand kinematics (matches the SVG geometry) ---------- */
  var fIndex = svg.querySelector("#f-index"), fIndex2 = svg.querySelector("#f-index2");
  var fMrs = svg.querySelector("#f-mrs"), fMrs2 = svg.querySelector("#f-mrs2");
  var tIndex = svg.querySelector("#t-index"), tMrs = svg.querySelector("#t-mrs");
  var realIdx = svg.querySelector("#r-index"), realMrs = svg.querySelector("#r-mrs");
  var HAND = { x: 214, y: 78 };
  var K = { idx: { kx: 26, ky: -11, l1: 18, l2: 14 }, mrs: { kx: 26, ky: 6, l1: 17, l2: 12 } };
  function angles(p) { return { a1: p * 55, a2: p * 70 }; }
  function tip(k, p) {
    var a = angles(p), r1 = a.a1 * Math.PI / 180, r2 = (a.a1 + a.a2) * Math.PI / 180;
    return { x: HAND.x + k.kx + k.l1 * Math.cos(r1) + k.l2 * Math.cos(r2), y: HAND.y + k.ky + k.l1 * Math.sin(r1) + k.l2 * Math.sin(r2) };
  }
  function poseHand(p) {
    var ai = angles(p.idx), am = angles(p.mrs);
    fIndex.setAttribute("transform", "translate(" + K.idx.kx + "," + K.idx.ky + ") rotate(" + ai.a1 + ")");
    fIndex2.setAttribute("transform", "translate(" + K.idx.l1 + ",0) rotate(" + ai.a2 + ")");
    fMrs.setAttribute("transform", "translate(" + K.mrs.kx + "," + K.mrs.ky + ") rotate(" + am.a1 + ")");
    fMrs2.setAttribute("transform", "translate(" + K.mrs.l1 + ",0) rotate(" + am.a2 + ")");
    var ti = tip(K.idx, p.tgt.idx), tm = tip(K.mrs, p.tgt.mrs);
    tIndex.setAttribute("cx", ti.x.toFixed(1)); tIndex.setAttribute("cy", ti.y.toFixed(1));
    tMrs.setAttribute("cx", tm.x.toFixed(1)); tMrs.setAttribute("cy", tm.y.toFixed(1));
    var onI = Math.abs(p.idx - p.tgt.idx) < 0.04, onM = Math.abs(p.mrs - p.tgt.mrs) < 0.04;
    tIndex.setAttribute("fill", onI ? COL.idx : "none"); tMrs.setAttribute("fill", onM ? COL.mrs : "none");
    // the monkey's own fingers on the manipulandum curl with the same signal
    if (realIdx) realIdx.setAttribute("transform", "rotate(" + (p.idx * 40) + " 0 0)");
    if (realMrs) realMrs.setAttribute("transform", "rotate(" + (p.mrs * 40) + " 0 0)");
  }

  /* ---------- neural population: tuned to finger velocity + position ---------- */
  var NCH = 64;
  var cells = [];
  seed = 777;
  for (var c = 0; c < NCH; c++) {
    cells.push({ b: 3 + rnd() * 9, vi: gauss() * 9, vm: gauss() * 9, pi: gauss() * 6, pm: gauss() * 6 });
  }

  /* ---------- canvases ---------- */
  var dpr = Math.min(2, window.devicePixelRatio || 1);
  var W = 0, RH = 0, TH = 0;
  var SECONDS = 4;        // visible window
  function size() {
    var w = fig.clientWidth || 300;
    if (w === W) return;
    W = w; RH = 112; TH = 72;
    [raster, traces].forEach(function (cv, i) {
      var h = i === 0 ? RH : TH;
      cv.width = Math.round(W * dpr); cv.height = Math.round(h * dpr);
      cv.style.width = W + "px"; cv.style.height = h + "px";
    });
    rctx.setTransform(dpr, 0, 0, dpr, 0, 0); tctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    rctx.fillStyle = "#07080b"; rctx.fillRect(0, 0, W, RH);
    tctx.fillStyle = "#07080b"; tctx.fillRect(0, 0, W, TH);
    prevPos = null; acc = 0;
  }

  var acc = 0, prevPos = null, lastT = null, simT = 0;
  var PX_PER_S = 0;
  function step(dt) {
    PX_PER_S = W / SECONDS;
    var shiftF = acc + dt * PX_PER_S;
    var shift = Math.floor(shiftF); acc = shiftF - shift;
    if (shift <= 0) { simT += dt; return; }
    var p0 = prevPos || posAt(simT);
    simT += dt;
    var p1 = posAt(simT);
    poseHand(p1);
    var vi = (p1.idx - p0.idx) / dt, vm = (p1.mrs - p0.mrs) / dt;   // units/s
    prevPos = p1;

    // scroll both canvases left
    rctx.globalCompositeOperation = "copy";
    rctx.drawImage(raster, -shift * dpr, 0, raster.width, raster.height, 0, 0, W, RH);
    rctx.globalCompositeOperation = "source-over";
    rctx.fillStyle = "#07080b"; rctx.fillRect(W - shift, 0, shift, RH);
    tctx.globalCompositeOperation = "copy";
    tctx.drawImage(traces, -shift * dpr, 0, traces.width, traces.height, 0, 0, W, TH);
    tctx.globalCompositeOperation = "source-over";
    tctx.fillStyle = "#07080b"; tctx.fillRect(W - shift, 0, shift, TH);

    // raster: Poisson spikes in this dt per channel
    var rowH = RH / NCH;
    rctx.fillStyle = COL.ink;
    for (var c = 0; c < NCH; c++) {
      var k = cells[c];
      var rate = k.b + k.vi * vi + k.vm * vm + k.pi * (p1.idx - 0.5) * 2 + k.pm * (p1.mrs - 0.5) * 2;
      if (rate < 0.5) rate = 0.5;
      var lam = rate * dt, n = 0;
      // sample Poisson count (small lambda)
      var L = Math.exp(-lam), q = rnd(); while (q > L) { n++; q *= rnd(); }
      for (var s = 0; s < n; s++) {
        var x = W - shift + Math.floor(rnd() * shift);
        rctx.fillRect(x, c * rowH + 0.4, 1, Math.max(1, rowH - 0.8));
      }
    }

    // traces: finger position, 0 (extended) at the bottom, 1 (flexed) at the top
    function yOf(p) { return 6 + (1 - p) * (TH - 12); }
    tctx.strokeStyle = COL.grid; tctx.lineWidth = 1;
    tctx.beginPath(); tctx.moveTo(W - shift, yOf(0.5) + 0.5); tctx.lineTo(W, yOf(0.5) + 0.5); tctx.stroke();
    // trial boundary tick
    if (p1.phase < p0.phase) { tctx.strokeStyle = COL.zero; tctx.beginPath(); tctx.moveTo(W - 0.5, 0); tctx.lineTo(W - 0.5, TH); tctx.stroke(); }
    tctx.lineWidth = 2; tctx.lineCap = "round";
    tctx.strokeStyle = COL.idx; tctx.beginPath(); tctx.moveTo(W - shift - 1, yOf(p0.idx)); tctx.lineTo(W, yOf(p1.idx)); tctx.stroke();
    tctx.strokeStyle = COL.mrs; tctx.beginPath(); tctx.moveTo(W - shift - 1, yOf(p0.mrs)); tctx.lineTo(W, yOf(p1.mrs)); tctx.stroke();
  }

  /* ---------- run loop (paused when off-screen) ---------- */
  var running = false, rafId = null;
  function frame(now) {
    if (!running) return;
    if (lastT === null) lastT = now;
    var dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
    size();
    step(dt);
    rafId = window.requestAnimationFrame(frame);
  }
  function start() { if (running) return; running = true; lastT = null; rafId = window.requestAnimationFrame(frame); }
  function stop() { running = false; if (rafId) window.cancelAnimationFrame(rafId); rafId = null; }

  size();
  if (reduce) {
    // static frame: pre-roll the simulation once so the panels are filled, then stop
    for (var i = 0; i < SECONDS * 60; i++) step(1 / 60);
  } else {
    for (var j = 0; j < SECONDS * 60; j++) step(1 / 60);   // fill the window before the first paint
    if ("IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) { if (e.isIntersecting) start(); else stop(); });
      }, { threshold: 0.05 });
      io.observe(fig);
    } else start();
    document.addEventListener("visibilitychange", function () { if (document.hidden) stop(); else start(); });
  }
  window.addEventListener("resize", size);
})();
