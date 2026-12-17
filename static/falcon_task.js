/* FALCON M2 task panel. The monkey / screen drawing is a schematic; the spike raster and finger
   traces replay a REAL 12-s clip (static/falcon_m2_clip.json) from the public FALCON M2 dataset
   (DANDI:000953, Monkey N, held-out calibration session 2020-11-24 Run 1): 96 channels of
   threshold crossings and the measured index / middle-ring-small finger positions (0 = extended,
   1 = flexed). The virtual hand on the screen is posed from the same measured positions. */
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
  var COL = { idx: "#7c9cff", mrs: "#f47230", bg: "#07080b", grid: "#1c1e26", zero: "#3a3d48", ink: "#d6d9e2", muted: "#6c707c", cursor: "#2c2f3a" };
  var WINDOW = 4;          // seconds visible
  var RH = 150, TH = 84;   // CSS px heights of the two canvases

  /* ---------- SVG hand kinematics ---------- */
  var fIndex = svg.querySelector("#f-index"), fIndex2 = svg.querySelector("#f-index2");
  var fMrs = svg.querySelector("#f-mrs"), fMrs2 = svg.querySelector("#f-mrs2");
  var tIndex = svg.querySelector("#t-index"), tMrs = svg.querySelector("#t-mrs");
  var realIdx = svg.querySelector("#r-index"), realMrs = svg.querySelector("#r-mrs");
  var hand = svg.querySelector("#vhand");
  var HAND = { x: 216, y: 76 };
  (function () {
    var m = /translate\(([-\d.]+),([-\d.]+)\)/.exec(hand && hand.getAttribute("transform") || "");
    if (m) { HAND.x = +m[1]; HAND.y = +m[2]; }
  })();
  var K = { idx: { kx: 26, ky: -11, l1: 18, l2: 14 }, mrs: { kx: 26, ky: 6, l1: 17, l2: 12 } };
  function angles(p) { return { a1: p * 42, a2: p * 58 }; }
  function tip(k, p) {
    var a = angles(p), r1 = a.a1 * Math.PI / 180, r2 = (a.a1 + a.a2) * Math.PI / 180;
    return { x: HAND.x + k.kx + k.l1 * Math.cos(r1) + k.l2 * Math.cos(r2), y: HAND.y + k.ky + k.l1 * Math.sin(r1) + k.l2 * Math.sin(r2) };
  }
  function poseHand(pi, pm, tgt) {
    var ai = angles(pi), am = angles(pm);
    fIndex.setAttribute("transform", "translate(" + K.idx.kx + "," + K.idx.ky + ") rotate(" + ai.a1.toFixed(2) + ")");
    fIndex2.setAttribute("transform", "translate(" + K.idx.l1 + ",0) rotate(" + ai.a2.toFixed(2) + ")");
    fMrs.setAttribute("transform", "translate(" + K.mrs.kx + "," + K.mrs.ky + ") rotate(" + am.a1.toFixed(2) + ")");
    fMrs2.setAttribute("transform", "translate(" + K.mrs.l1 + ",0) rotate(" + am.a2.toFixed(2) + ")");
    if (realIdx) realIdx.setAttribute("transform", "rotate(" + (pi * 35).toFixed(2) + ")");
    if (realMrs) realMrs.setAttribute("transform", "rotate(" + (pm * 35).toFixed(2) + ")");
    if (tgt) {
      var ti = tip(K.idx, tgt[0]), tm = tip(K.mrs, tgt[1]);
      tIndex.setAttribute("cx", ti.x.toFixed(1)); tIndex.setAttribute("cy", ti.y.toFixed(1));
      tMrs.setAttribute("cx", tm.x.toFixed(1)); tMrs.setAttribute("cy", tm.y.toFixed(1));
      tIndex.setAttribute("fill", Math.abs(pi - tgt[0]) < 0.075 ? COL.idx : "none");
      tMrs.setAttribute("fill", Math.abs(pm - tgt[1]) < 0.075 ? COL.mrs : "none");
      tIndex.style.opacity = "1"; tMrs.style.opacity = "1";
    } else { tIndex.style.opacity = "0"; tMrs.style.opacity = "0"; }
  }

  /* ---------- canvases ---------- */
  var dpr = Math.min(2, window.devicePixelRatio || 1), W = 0;
  function size() {
    var w = fig.clientWidth || 300;
    if (w === W) return;
    W = w;
    [[raster, RH], [traces, TH]].forEach(function (pair) {
      var cv = pair[0], h = pair[1];
      cv.width = Math.round(W * dpr); cv.height = Math.round(h * dpr);
      cv.style.width = W + "px"; cv.style.height = h + "px";
    });
  }

  var clip = null, N = 0;
  function posAt(t) {            // linear interpolation of the 50 Hz positions, t within the clip
    var x = t / clip.dt_s, i = Math.floor(x), f = x - i;
    var a = clip.pos[Math.max(0, Math.min(N - 1, i))], b = clip.pos[Math.max(0, Math.min(N - 1, i + 1))];
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  }
  function trialAt(t) {
    for (var i = 0; i < clip.trials.length; i++) { var tr = clip.trials[i]; if (t >= tr.start && t < tr.stop) return tr; }
    return null;
  }

  function draw(t) {            // t = current clip time in seconds; window is [t - WINDOW, t]
    var D = clip.duration_s, t0 = t - WINDOW, pxs = W / WINDOW;
    function xOf(s) { return (s - t0) * pxs; }
    // ---- raster
    rctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    rctx.fillStyle = COL.bg; rctx.fillRect(0, 0, W, RH);
    var nCh = clip.spike_ms.length, rowH = RH / nCh;
    // trial shading
    rctx.fillStyle = "rgba(255,255,255,0.025)";
    clip.trials.forEach(function (tr) {
      [0, -D, D].forEach(function (off) {
        var a = xOf(tr.start + off), b = xOf(tr.stop + off);
        if (b > 0 && a < W) rctx.fillRect(Math.max(0, a), 0, Math.min(W, b) - Math.max(0, a), RH);
      });
    });
    rctx.fillStyle = COL.ink;
    var tick = Math.max(1, rowH - 0.5);
    for (var c = 0; c < nCh; c++) {
      var sp = clip.spike_ms[c], y = c * rowH + (rowH - tick) / 2;
      for (var i = 0; i < sp.length; i++) {
        var s = sp[i] / 1000;
        // the clip loops: a spike is visible at s, and (when the window wraps) at s - D
        var x = xOf(s); if (x < 0 || x > W) { x = xOf(s - D); if (x < 0 || x > W) { x = xOf(s + D); if (x < 0 || x > W) continue; } }
        rctx.fillRect(x, y, 1.25, tick);
      }
    }
    // ---- traces
    tctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    tctx.fillStyle = COL.bg; tctx.fillRect(0, 0, W, TH);
    function yOf(p) { return 8 + (1 - p) * (TH - 16); }
    tctx.strokeStyle = COL.grid; tctx.lineWidth = 1;
    [0, 0.5, 1].forEach(function (lvl) { tctx.beginPath(); tctx.moveTo(0, Math.round(yOf(lvl)) + 0.5); tctx.lineTo(W, Math.round(yOf(lvl)) + 0.5); tctx.stroke(); });
    tctx.fillStyle = COL.muted; tctx.font = "9px Inter, sans-serif"; tctx.textBaseline = "middle";
    tctx.fillText("flex", 4, yOf(1)); tctx.fillText("ext", 4, yOf(0));
    // target levels during each trial (dashed), then the two position traces
    tctx.setLineDash([3, 3]); tctx.lineWidth = 1;
    clip.trials.forEach(function (tr) {
      [0, -D, D].forEach(function (off) {
        var a = Math.max(0, xOf(tr.start + off)), b = Math.min(W, xOf(tr.stop + off));
        if (b <= a) return;
        tctx.strokeStyle = COL.idx; tctx.globalAlpha = 0.45; tctx.beginPath(); tctx.moveTo(a, yOf(tr.tgt[0])); tctx.lineTo(b, yOf(tr.tgt[0])); tctx.stroke();
        tctx.strokeStyle = COL.mrs; tctx.beginPath(); tctx.moveTo(a, yOf(tr.tgt[1])); tctx.lineTo(b, yOf(tr.tgt[1])); tctx.stroke();
        tctx.globalAlpha = 1;
      });
    });
    tctx.setLineDash([]);
    tctx.lineWidth = 2; tctx.lineJoin = "round"; tctx.lineCap = "round";
    [0, 1].forEach(function (col) {
      tctx.strokeStyle = col === 0 ? COL.idx : COL.mrs;
      tctx.beginPath();
      var started = false;
      for (var px = 0; px <= W; px += 2) {
        var s = t0 + px / pxs;              // clip time at this pixel
        var sm = ((s % D) + D) % D;         // wrap into [0, D)
        var p = posAt(sm)[col];
        var wrap = sm < WINDOW / 1000 && px > 0; // break the line where the loop restarts
        if (!started || wrap) { tctx.moveTo(px, yOf(p)); started = true; } else tctx.lineTo(px, yOf(p));
      }
      tctx.stroke();
    });
    // "now" marker at the right edge of both panels
    rctx.fillStyle = COL.cursor; rctx.fillRect(W - 2, 0, 2, RH);
    tctx.fillStyle = COL.cursor; tctx.fillRect(W - 2, 0, 2, TH);
    // ---- hand
    var p = posAt(((t % D) + D) % D), tr = trialAt(((t % D) + D) % D);
    poseHand(p[0], p[1], tr ? tr.tgt : null);
  }

  /* ---------- run loop ---------- */
  var running = false, rafId = null, lastT = null, clipT = WINDOW;
  function frame(now) {
    if (!running) return;
    if (lastT === null) lastT = now;
    var dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
    clipT += dt; if (clipT > clip.duration_s + WINDOW) clipT -= clip.duration_s;
    size(); draw(clipT);
    rafId = window.requestAnimationFrame(frame);
  }
  function start() { if (running || !clip) return; running = true; lastT = null; rafId = window.requestAnimationFrame(frame); }
  function stop() { running = false; if (rafId) window.cancelAnimationFrame(rafId); rafId = null; }

  function init(data) {
    clip = data; N = clip.pos.length;
    size(); draw(clipT);
    if (reduce) return;
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        entries.forEach(function (e) { if (e.isIntersecting) start(); else stop(); });
      }, { threshold: 0.05 }).observe(fig);
    } else start();
    document.addEventListener("visibilitychange", function () { if (document.hidden) stop(); else start(); });
    window.addEventListener("resize", function () { size(); draw(clipT); });
  }

  var src = fig.getAttribute("data-clip") || "static/falcon_m2_clip.json";
  if (window.fetch) {
    fetch(src).then(function (r) { return r.json(); }).then(init).catch(function (e) { if (window.console) console.warn("FALCON clip failed to load:", e); });
  } else {
    var xhr = new XMLHttpRequest(); xhr.open("GET", src); xhr.onload = function () { init(JSON.parse(xhr.responseText)); }; xhr.send();
  }
})();
