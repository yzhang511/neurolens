/* FALCON M2 task panel. The monkey / rig drawing is a schematic; the spike raster and finger
   traces replay a REAL 12-s clip (static/falcon_m2_clip.json) from the public FALCON M2 dataset
   (DANDI:000953, Monkey N, held-out calibration session 2020-11-24 Run 1): 96 channels of
   threshold crossings and the measured index / middle-ring-small finger positions (0 = extended,
   1 = flexed). The virtual hand, the monkey's fingers, the manipulandum levers and the electrode
   flashes in the array inset are all driven by that same recorded clip. */
(function () {
  "use strict";
  var fig = document.getElementById("falcon-task");
  if (!fig) return;
  var svg = fig.querySelector("svg.task-scene") || fig.querySelector("svg");
  var raster = fig.querySelector("canvas.task-raster");
  var rwrap = fig.querySelector(".task-raster-wrap") || raster;
  var traces = fig.querySelector("canvas.task-traces");
  if (!svg || !raster || !traces) return;
  var rctx = raster.getContext && raster.getContext("2d");
  var tctx = traces.getContext && traces.getContext("2d");
  if (!rctx || !tctx) return;

  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var COL = { idx: "#7c9cff", mrs: "#f47230", bg: "#07080b", grid: "#1c1e26", ink: "#d6d9e2", muted: "#6c707c", cursor: "#2c2f3a", head: "#ececf1" };
  var FLASH = 0.25;   // s a spike stays lit after the playhead passes it (matches the explainer video)
  function cursorGlow(ctx, H) {
    // the playhead sits at the right edge: a soft glow leading into it, then a bright line
    var g = ctx.createLinearGradient(W - 28, 0, W, 0);
    g.addColorStop(0, "rgba(236,236,241,0)"); g.addColorStop(1, "rgba(236,236,241,0.10)");
    ctx.fillStyle = g; ctx.fillRect(W - 28, 0, 28, H);
    ctx.fillStyle = COL.head; ctx.globalAlpha = 0.9; ctx.fillRect(W - 1.5, 0, 1.5, H); ctx.globalAlpha = 1;
  }
  function glowDot(ctx, x, y, col, r) {
    var g = ctx.createRadialGradient(x, y, 0, x, y, r * 3);
    g.addColorStop(0, col); g.addColorStop(0.35, col); g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.globalAlpha = 0.35; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 3, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = COL.head; ctx.beginPath(); ctx.arc(x, y, r * 0.45, 0, Math.PI * 2); ctx.fill();
  }
  var WINDOW = 4;          // seconds visible in the raster / traces

  /* ---------- SVG parts ---------- */
  function q(id) { return svg.querySelector("#" + id); }
  var F = {
    idx: [q("f-index"), q("f-index2"), q("f-index3")],
    mrs: [q("f-mrs"), q("f-mrs2"), q("f-mrs3")]
  };
  var R = { idx: [q("r-index"), q("r-index2")], mrs: [q("r-mrs"), q("r-mrs2")] };
  var lever = { idx: q("l-index"), mrs: q("l-mrs") };
  var tgtDot = { idx: q("t-index"), mrs: q("t-mrs") };
  var hand = q("hand"), torso = q("torso"), head = q("head"), eye = q("eye"), tail = q("tail");
  var tips = q("tips") ? Array.prototype.slice.call(q("tips").children) : [];
  var vhand = q("vhand");
  var HAND = { x: 214, y: 86 };
  (function () {
    var m = /translate\(([-\d.]+),([-\d.]+)\)/.exec(vhand && vhand.getAttribute("transform") || "");
    if (m) { HAND.x = +m[1]; HAND.y = +m[2]; }
  })();
  // knuckle offsets and phalanx lengths, matching the SVG geometry
  var K = { idx: { kx: 27, ky: -11, L: [13, 10, 8] }, mrs: { kx: 27, ky: 6, L: [12, 9, 8] } };
  function angles(p) { return [p * 38, p * 48, p * 34]; }   // MCP, PIP, DIP flexion (deg)
  function tip(k, p) {
    var a = angles(p), x = HAND.x + k.kx, y = HAND.y + k.ky, cum = 0;
    for (var i = 0; i < 3; i++) { cum += a[i] * Math.PI / 180; x += k.L[i] * Math.cos(cum); y += k.L[i] * Math.sin(cum); }
    return { x: x, y: y };
  }
  function poseFinger(parts, k, p) {
    var a = angles(p);
    parts[0].setAttribute("transform", "translate(" + k.kx + "," + k.ky + ") rotate(" + a[0].toFixed(2) + ")");
    parts[1].setAttribute("transform", "translate(" + k.L[0] + ",0) rotate(" + a[1].toFixed(2) + ")");
    parts[2].setAttribute("transform", "translate(" + k.L[1] + ",0) rotate(" + a[2].toFixed(2) + ")");
  }
  function pose(pi, pm, tgt, t) {
    poseFinger(F.idx, K.idx, pi);
    poseFinger(F.mrs, K.mrs, pm);
    // the monkey's own fingers curl on the levers, which depress with flexion
    if (R.idx[0]) { R.idx[0].setAttribute("transform", "rotate(" + (pi * 28).toFixed(2) + ")"); R.idx[1].setAttribute("transform", "translate(8,0) rotate(" + (pi * 30).toFixed(2) + ")"); }
    if (R.mrs[0]) { R.mrs[0].setAttribute("transform", "rotate(" + (pm * 28).toFixed(2) + ")"); R.mrs[1].setAttribute("transform", "translate(9,0) rotate(" + (pm * 30).toFixed(2) + ")"); }
    if (lever.idx) lever.idx.setAttribute("transform", "rotate(" + (pi * 10).toFixed(2) + " 170 111)");
    if (lever.mrs) lever.mrs.setAttribute("transform", "rotate(" + (pm * 10).toFixed(2) + " 170 118)");
    // wrist follows the mean flexion a little
    if (hand) hand.setAttribute("transform", "rotate(" + (((pi + pm) / 2 - 0.5) * 8).toFixed(2) + " 152 118)");
    // targets drawn where the fingertip would sit at the cued position
    ["idx", "mrs"].forEach(function (f, i) {
      var dot = tgtDot[f]; if (!dot) return;
      if (!tgt) { dot.style.opacity = "0"; return; }
      var tp = tip(K[f], tgt[i]), p = i === 0 ? pi : pm;
      dot.setAttribute("cx", tp.x.toFixed(1)); dot.setAttribute("cy", tp.y.toFixed(1));
      dot.setAttribute("fill", Math.abs(p - tgt[i]) < 0.075 ? COL[f] : "none");
      dot.style.opacity = "1";
    });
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

  // past activity fades with age: fully opaque at the playhead (right edge), down to FADE_MIN at the left edge
  var FADE_MIN = 0.12;
  function fadeAt(x) { var u = x / W; return FADE_MIN + (1 - FADE_MIN) * u * u; }
  function fadeStroke(ctx, hex) {
    var g = ctx.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, hex + "1f"); g.addColorStop(0.6, hex + "8c"); g.addColorStop(1, hex + "ff");
    return g;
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
    var lit = [];
    rctx.fillStyle = COL.ink;
    for (var c = 0; c < nCh; c++) {
      var sp = clip.spike_ms[c], y = c * rowH + (rowH - tick) / 2;
      for (var i = 0; i < sp.length; i++) {
        var s = sp[i] / 1000, x = xOf(s);
        if (x < 0 || x > W) { x = xOf(s - D); if (x < 0 || x > W) { x = xOf(s + D); if (x < 0 || x > W) continue; } }
        var age = (W - x) / pxs;                           // s since the playhead passed this spike
        if (age <= FLASH) lit.push([x, y, (1 - age / FLASH) * (1 - age / FLASH)]);
        else { rctx.globalAlpha = fadeAt(x); rctx.fillRect(x, y, 1.25, tick); }
      }
    }
    rctx.globalAlpha = 1;
    // recently-passed spikes flash: a wide soft halo plus a bright core, both fading with age
    for (var k = 0; k < lit.length; k++) {
      var lx = lit[k][0], ly = lit[k][1], w = lit[k][2];
      rctx.globalAlpha = 0.45 * w; rctx.fillStyle = COL.head;
      rctx.fillRect(lx - 1.5 - 2 * w, ly - 1, 3 + 4 * w, tick + 2);
      rctx.globalAlpha = 1; rctx.fillStyle = COL.head;
      rctx.fillRect(lx - 0.5 * w, ly, 1.25 + 1.5 * w, tick);
    }
    rctx.fillStyle = COL.ink;
    cursorGlow(rctx, RH);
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
      tctx.strokeStyle = fadeStroke(tctx, col === 0 ? COL.idx : COL.mrs);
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
    cursorGlow(tctx, TH);
    // ---- figure
    var tw = wrap(t), p = posAt(tw), tr = trialAt(tw);
    // glowing heads where each finger trace meets the playhead
    glowDot(tctx, W - 1, yOf(p[0]), COL.idx, 3);
    glowDot(tctx, W - 1, yOf(p[1]), COL.mrs, 3);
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
