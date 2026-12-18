/* FALCON M2 task panel. The monkey / rig drawing is a schematic; the spike raster and finger
   traces replay a REAL 12-s clip (static/falcon_m2_clip.json) from the public FALCON M2 dataset
   (DANDI:000953, Monkey N, held-out calibration session 2020-11-24 Run 1): 96 channels of
   threshold crossings and the measured index / middle-ring-small finger positions (0 = extended,
   1 = flexed). The on-screen target display (disc = measured finger position, ring = cued target),
   the monkey's fingers, the manipulandum levers and the electrode flashes in the array inset are
   all driven by that same recorded clip. */
(function () {
  "use strict";
  var fig = document.getElementById("falcon-task");
  if (!fig) return;
  var svg = fig.querySelector("svg");
  var raster = fig.querySelector("canvas.task-raster");
  var rwrap = fig.querySelector(".task-raster-wrap") || raster;
  var traces = fig.querySelector("canvas.task-traces");
  if (!svg || !raster || !traces) return;
  var rctx = raster.getContext && raster.getContext("2d");
  var tctx = traces.getContext && traces.getContext("2d");
  if (!rctx || !tctx) return;

  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var COL = { idx: "#7c9cff", mrs: "#f47230", bg: "#07080b", grid: "#1c1e26", ink: "#d6d9e2", muted: "#6c707c", cursor: "#2c2f3a" };
  var WINDOW = 4;          // seconds visible in the raster / traces

  /* ---------- SVG parts ---------- */
  function q(id) { return svg.querySelector("#" + id); }
  var disc = { idx: q("d-index"), mrs: q("d-mrs") }, ring = { idx: q("t-index"), mrs: q("t-mrs") }, guide = { idx: q("g-index"), mrs: q("g-mrs") };
  var hf = { idx: q("hf-index"), mrs: q("hf-mrs") };
  var R = { idx: [q("r-index"), q("r-index2")], mrs: [q("r-mrs"), q("r-mrs2")] };
  var lever = { idx: q("l-index"), mrs: q("l-mrs") };
  var hand = q("hand"), torso = q("torso"), head = q("head"), eye = q("eye"), tail = q("tail");
  var tips = q("tips") ? Array.prototype.slice.call(q("tips").children) : [];
  var TRACK = { top: 56, bottom: 100 };           // screen-space y of full flexion / full extension
  var TOL = 0.075;                                 // "on target" tolerance in position units
  function yOfPos(p) { return TRACK.bottom - Math.max(0, Math.min(1, p)) * (TRACK.bottom - TRACK.top); }
  function pose(pi, pm, tgt, t) {
    var pos = { idx: pi, mrs: pm };
    ["idx", "mrs"].forEach(function (f, i) {
      var p = pos[f], y = yOfPos(p);
      if (disc[f]) disc[f].setAttribute("cy", y.toFixed(2));
      if (ring[f]) {
        if (tgt) {
          var ty = yOfPos(tgt[i]), on = Math.abs(p - tgt[i]) < TOL;
          ring[f].setAttribute("cy", ty.toFixed(2));
          ring[f].setAttribute("opacity", "1");
          ring[f].setAttribute("fill", on ? COL[f] : "none");
          ring[f].setAttribute("fill-opacity", on ? "0.35" : "0");
          ring[f].setAttribute("r", on ? "5.6" : "4.8");
          if (guide[f]) { guide[f].setAttribute("y1", y.toFixed(2)); guide[f].setAttribute("y2", ty.toFixed(2)); guide[f].setAttribute("opacity", on ? "0" : "0.6"); }
        } else {
          ring[f].setAttribute("opacity", "0");
          if (guide[f]) guide[f].setAttribute("opacity", "0");
        }
      }
      // the front-view fingers under the tracks shorten as they flex
      if (hf[f]) hf[f].setAttribute("transform", "translate(0," + (118 * (1 - (1 - 0.45 * p))).toFixed(2) + ") scale(1," + (1 - 0.45 * p).toFixed(3) + ")");
    });
    // the monkey's own fingers curl on the levers, which depress with flexion
    if (R.idx[0]) { R.idx[0].setAttribute("transform", "rotate(" + (pi * 28).toFixed(2) + ")"); R.idx[1].setAttribute("transform", "translate(8,0) rotate(" + (pi * 30).toFixed(2) + ")"); }
    if (R.mrs[0]) { R.mrs[0].setAttribute("transform", "rotate(" + (pm * 28).toFixed(2) + ")"); R.mrs[1].setAttribute("transform", "translate(9,0) rotate(" + (pm * 30).toFixed(2) + ")"); }
    if (lever.idx) lever.idx.setAttribute("transform", "rotate(" + (pi * 10).toFixed(2) + " 170 111)");
    if (lever.mrs) lever.mrs.setAttribute("transform", "rotate(" + (pm * 10).toFixed(2) + " 170 118)");
    if (hand) hand.setAttribute("transform", "rotate(" + (((pi + pm) / 2 - 0.5) * 8).toFixed(2) + " 152 118)");
    // idle life: breathing, a slow head nod, a swaying tail, and a blink every few seconds
    if (torso) torso.setAttribute("transform", "translate(86,162) scale(1," + (1 + 0.012 * Math.sin(t * 2.1)).toFixed(4) + ") translate(-86,-162)");
    if (head) head.setAttribute("transform", "translate(96,94) rotate(" + (1.2 * Math.sin(t * 0.9)).toFixed(2) + ")");
    if (tail) tail.setAttribute("transform", "rotate(" + (4 * Math.sin(t * 1.3)).toFixed(2) + " 66 160)");
    if (eye) { var ph = t % 4.3; var blink = ph > 4.0 && ph < 4.15 ? 0.1 : 1; eye.setAttribute("transform", "translate(14,-2) scale(1," + blink + ") translate(-14,2)"); }
  }

  /* ---------- canvases ---------- */
  var dpr = Math.min(2, window.devicePixelRatio || 1), W = 0, RH = 0, TH = 84;
  function size() {
    var w = fig.clientWidth || 250, rh = rwrap.clientHeight || 120;
    if (w === W && rh === RH) return false;
    W = w; RH = rh;
    raster.width = Math.round(W * dpr); raster.height = Math.round(RH * dpr);
    traces.width = Math.round(W * dpr); traces.height = Math.round(TH * dpr);
    traces.style.height = TH + "px";
    return true;
  }

  var clip = null, N = 0, D = 0;
  function wrap(t) { return ((t % D) + D) % D; }
  function posAt(t) {
    var x = t / clip.dt_s, i = Math.floor(x), f = x - i;
    var a = clip.pos[Math.max(0, Math.min(N - 1, i))], b = clip.pos[Math.max(0, Math.min(N - 1, i + 1))];
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  }
  function trialAt(t) {
    for (var i = 0; i < clip.trials.length; i++) { var tr = clip.trials[i]; if (t >= tr.start && t < tr.stop) return tr; }
    return null;
  }
  // electrode-tip flashes: each of the 96 wired needles shows one recorded channel; glow decays after a spike
  var tipGlow = [], lastTipT = null;
  var tipCh = tips.map(function (c, i) { var a = c.getAttribute("data-ch"); return a === null ? i : +a; });
  function updateTips(t) {
    if (!tips.length) return;
    var now = wrap(t), prev = lastTipT === null ? now - 0.03 : lastTipT;
    lastTipT = now;
    for (var g = 0; g < tips.length; g++) {
      var sp = clip.spike_ms[tipCh[g] % clip.spike_ms.length], hit = false;
      for (var i = 0; i < sp.length; i++) { var s = sp[i] / 1000; if (s > prev && s <= now) { hit = true; break; } if (s > now) break; }
      tipGlow[g] = hit ? 1 : (tipGlow[g] || 0) * 0.8;
      if (tipGlow[g] < 0.02) { if (tips[g].getAttribute("opacity") !== "0") tips[g].setAttribute("opacity", "0"); continue; }
      tips[g].setAttribute("opacity", tipGlow[g].toFixed(2));
      tips[g].setAttribute("r", (0.6 + 1.6 * tipGlow[g]).toFixed(2));
    }
  }

  function draw(t) {
    var t0 = t - WINDOW, pxs = W / WINDOW;
    function xOf(s) { return (s - t0) * pxs; }
    // ---- raster
    rctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    rctx.fillStyle = COL.bg; rctx.fillRect(0, 0, W, RH);
    var nCh = clip.spike_ms.length, rowH = RH / nCh, tick = Math.max(1, rowH - 0.5);
    rctx.fillStyle = "rgba(255,255,255,0.025)";
    clip.trials.forEach(function (tr) {
      [0, -D, D].forEach(function (off) {
        var a = xOf(tr.start + off), b = xOf(tr.stop + off);
        if (b > 0 && a < W) rctx.fillRect(Math.max(0, a), 0, Math.min(W, b) - Math.max(0, a), RH);
      });
    });
    rctx.fillStyle = COL.ink;
    for (var c = 0; c < nCh; c++) {
      var sp = clip.spike_ms[c], y = c * rowH + (rowH - tick) / 2;
      for (var i = 0; i < sp.length; i++) {
        var s = sp[i] / 1000, x = xOf(s);
        if (x < 0 || x > W) { x = xOf(s - D); if (x < 0 || x > W) { x = xOf(s + D); if (x < 0 || x > W) continue; } }
        rctx.fillRect(x, y, 1.25, tick);
      }
    }
    rctx.fillStyle = COL.cursor; rctx.fillRect(W - 2, 0, 2, RH);
    // ---- traces
    tctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    tctx.fillStyle = COL.bg; tctx.fillRect(0, 0, W, TH);
    function yOf(p) { return 8 + (1 - p) * (TH - 16); }
    tctx.strokeStyle = COL.grid; tctx.lineWidth = 1;
    [0, 0.5, 1].forEach(function (lvl) { tctx.beginPath(); tctx.moveTo(0, Math.round(yOf(lvl)) + 0.5); tctx.lineTo(W, Math.round(yOf(lvl)) + 0.5); tctx.stroke(); });
    tctx.fillStyle = COL.muted; tctx.font = "9px Inter, sans-serif"; tctx.textBaseline = "middle";
    tctx.fillText("flex", 4, yOf(1)); tctx.fillText("ext", 4, yOf(0));
    tctx.setLineDash([3, 3]); tctx.lineWidth = 1; tctx.globalAlpha = 0.45;
    clip.trials.forEach(function (tr) {
      [0, -D, D].forEach(function (off) {
        var a = Math.max(0, xOf(tr.start + off)), b = Math.min(W, xOf(tr.stop + off));
        if (b <= a) return;
        tctx.strokeStyle = COL.idx; tctx.beginPath(); tctx.moveTo(a, yOf(tr.tgt[0])); tctx.lineTo(b, yOf(tr.tgt[0])); tctx.stroke();
        tctx.strokeStyle = COL.mrs; tctx.beginPath(); tctx.moveTo(a, yOf(tr.tgt[1])); tctx.lineTo(b, yOf(tr.tgt[1])); tctx.stroke();
      });
    });
    tctx.globalAlpha = 1; tctx.setLineDash([]);
    tctx.lineWidth = 2; tctx.lineJoin = "round"; tctx.lineCap = "round";
    [0, 1].forEach(function (col) {
      tctx.strokeStyle = col === 0 ? COL.idx : COL.mrs;
      tctx.beginPath();
      var started = false, prevS = null;
      for (var px = 0; px <= W; px += 2) {
        var s = wrap(t0 + px / pxs), p = posAt(s)[col];
        var restart = prevS !== null && s < prevS;        // loop boundary: lift the pen
        if (!started || restart) { tctx.moveTo(px, yOf(p)); started = true; } else tctx.lineTo(px, yOf(p));
        prevS = s;
      }
      tctx.stroke();
    });
    tctx.fillStyle = COL.cursor; tctx.fillRect(W - 2, 0, 2, TH);
    // ---- figure
    var tw = wrap(t), p = posAt(tw), tr = trialAt(tw);
    pose(p[0], p[1], tr ? tr.tgt : null, t);
    updateTips(t);
  }

  /* ---------- run loop ---------- */
  var running = false, rafId = null, lastT = null, clipT = WINDOW;
  function frame(now) {
    if (!running) return;
    if (lastT === null) lastT = now;
    var dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
    clipT += dt; if (clipT > D + WINDOW) clipT -= D;
    size(); draw(clipT);
    rafId = window.requestAnimationFrame(frame);
  }
  function start() { if (running || !clip) return; running = true; lastT = null; rafId = window.requestAnimationFrame(frame); }
  function stop() { running = false; if (rafId) window.cancelAnimationFrame(rafId); rafId = null; }

  function init(data) {
    clip = data; N = clip.pos.length; D = clip.duration_s;
    size(); draw(clipT);
    var redraw = function () { if (size()) draw(clipT); };
    if ("ResizeObserver" in window) new ResizeObserver(redraw).observe(fig); else window.addEventListener("resize", redraw);
    if (reduce) return;
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        entries.forEach(function (e) { if (e.isIntersecting) start(); else stop(); });
      }, { threshold: 0.05 }).observe(fig);
    } else start();
    document.addEventListener("visibilitychange", function () { if (document.hidden) stop(); else start(); });
  }

  var src = fig.getAttribute("data-clip") || "static/falcon_m2_clip.json";
  if (window.fetch) {
    fetch(src).then(function (r) { return r.json(); }).then(init).catch(function (e) { if (window.console) console.warn("FALCON clip failed to load:", e); });
  } else {
    var xhr = new XMLHttpRequest(); xhr.open("GET", src); xhr.onload = function () { init(JSON.parse(xhr.responseText)); }; xhr.send();
  }
})();
