// "1 · The problem": two small DREDge-style depth-vs-time spike plots scrolling across days.
//  - neuron lane (spike-sorted Neuropixels): units occupy depth bands that end (lost) or begin (new) between days
//  - film lane (unsorted Utah array): the same channels persist but the activity drifts up and down the array,
//    with the motion estimate drawn as a dashed line
// Everything is deterministic in (row, day), so the picture is a fixed world the camera scrolls through.
(function () {
  var root = document.getElementById("problem-anim");
  if (!root) return;
  var canvases = Array.prototype.slice.call(root.querySelectorAll("canvas.model-lane-canvas"));
  if (!canvases.length || !canvases[0].getContext) return;
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var dpr = Math.min(2, window.devicePixelRatio || 1);

  var SPEED = 0.16;                       // days per second
  var DAYW = 84, GAP = 12, PITCH = DAYW + GAP;
  var PADL = 16, TOP = 15, BOT = 11;      // plot margins (css px); PADL leaves room for the y-axis label
  var ROWS = 7;                           // depth / channel bands
  var KEPT = "230,233,240", LOST = "232,112,122", NEW = "126,216,164", DRIFT_LO = [98, 118, 170], DRIFT_HI = [236, 241, 255];

  function hash(a, b, c) {
    var h = (Math.imul(a + 1, 73856093) ^ Math.imul(b + 7, 19349663) ^ Math.imul(c + 3, 83492791)) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function rng(seed) { var s = (seed * 4294967295) >>> 0 || 1; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
  function mix(a, b, t) { return "rgb(" + Math.round(a[0] + (b[0] - a[0]) * t) + "," + Math.round(a[1] + (b[1] - a[1]) * t) + "," + Math.round(a[2] + (b[2] - a[2]) * t) + ")"; }

  // ---- neuron lane: a unit occupies its row for a run of 2–4 days, then may vanish; a new one may take the slot at a new depth
  function runOf(row, day) { var len = 2 + Math.floor(hash(row, 1, 0) * 3), ph = Math.floor(hash(row, 2, 0) * len); return Math.floor((day + ph) / len); }
  function alive(row, day) { return hash(row, runOf(row, day), 5) < 0.7; }
  function status(row, day) { return !alive(row, day) ? null : !alive(row, day - 1) ? "n" : !alive(row, day + 1) ? "l" : "k"; }
  function depthOffset(row, day, rowH) { return (hash(row, runOf(row, day), 9) - 0.5) * rowH * 0.9; }
  // ---- film lane: smooth up/down motion in units of rows, as a function of absolute time (days)
  function drift(t) { return 0.5 * Math.sin(t * 0.45 + 2.0) + 0.9 * Math.sin(t * 1.05) + 0.55 * Math.sin(t * 2.3 + 1.2) + 0.35 * Math.sin(t * 4.1 + 0.4); }

  var lanes = canvases.map(function (cv) { return { cv: cv, ctx: cv.getContext("2d"), kind: cv.getAttribute("data-lane"), W: 0, H: 0 }; });

  function size(L) {
    var w = L.cv.clientWidth, h = L.cv.clientHeight;
    if (!w || !h) return false;
    if (w !== L.W || h !== L.H) { L.W = w; L.H = h; L.cv.width = Math.round(w * dpr); L.cv.height = Math.round(h * dpr); }
    return true;
  }

  function draw(L, t) {
    var ctx = L.ctx, W = L.W, H = L.H, film = L.kind === "film";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    var plotH = H - TOP - BOT, rowH = plotH / ROWS;
    var x0 = PADL - t * PITCH;                       // css x of day 0's left edge
    var first = Math.max(0, Math.floor((PADL - x0) / PITCH) - 1), last = Math.floor((W - x0) / PITCH) + 1;

    // axis labels
    ctx.font = "600 8px " + getComputedStyle(L.cv).fontFamily;
    ctx.fillStyle = "#7d818f";
    ctx.save(); ctx.translate(7, TOP + plotH / 2); ctx.rotate(-Math.PI / 2); ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(film ? "channels" : "neurons", 0, 0); ctx.restore();
    ctx.textAlign = "right"; ctx.textBaseline = "alphabetic"; ctx.fillText("time \u2192", W - 6, H - 3);

    ctx.save(); ctx.beginPath(); ctx.rect(PADL, 0, W - PADL, H); ctx.clip();
    // channels persist in the Utah lane: a faint fixed grid
    if (film) {
      ctx.strokeStyle = "rgba(255,255,255,0.055)"; ctx.lineWidth = 1;
      for (var c = 0; c <= ROWS; c++) { var yy = Math.round(TOP + c * rowH) + 0.5; ctx.beginPath(); ctx.moveTo(PADL, yy); ctx.lineTo(W, yy); ctx.stroke(); }
    }
    for (var d = first; d <= last; d++) {
      var sx = x0 + d * PITCH;
      if (sx > W || sx + DAYW < PADL) continue;
      // session block + label
      ctx.fillStyle = "rgba(255,255,255,0.035)";
      ctx.fillRect(sx, TOP - 2, DAYW, plotH + 4);
      ctx.fillStyle = "#c7cad4"; ctx.font = "600 8.5px " + getComputedStyle(L.cv).fontFamily; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
      ctx.fillText("Day " + (d + 1), sx + DAYW / 2, 9.5);
      // spikes
      for (var r = 0; r < ROWS; r++) {
        var st = film ? "k" : status(r, d);
        if (!st) continue;
        var gen = rng(hash(r, d, film ? 21 : 13));
        var rate = (film ? 0.3 : 0.26) + gen() * 0.3, base = TOP + (r + 0.5) * rowH + (film ? 0 : depthOffset(r, d, rowH));
        var rgb = st === "l" ? LOST : st === "n" ? NEW : KEPT;
        for (var px = 1.5; px < DAYW - 1; px += 1.1) {
          if (gen() > rate) continue;
          var amp = gen(), jit = (gen() - 0.5) * rowH * 0.34;
          var y = base + jit + (film ? drift(d + px / DAYW) * rowH : 0);
          if (y < TOP - 1 || y > TOP + plotH + 1) continue;
          var rad = 0.55 + amp * 0.95;
          ctx.fillStyle = film ? mix(DRIFT_LO, DRIFT_HI, amp) : "rgba(" + rgb + "," + (0.35 + amp * 0.6).toFixed(2) + ")";
          if (film) ctx.globalAlpha = 0.45 + amp * 0.55;
          ctx.beginPath(); ctx.arc(sx + px, y, rad, 0, 6.2832); ctx.fill();
          ctx.globalAlpha = 1;
        }
      }
      // DREDge-style motion estimate, drawn along the centre of the array
      if (film) {
        ctx.strokeStyle = "#f0b36a"; ctx.lineWidth = 1.3; ctx.setLineDash([3, 2.2]); ctx.beginPath();
        for (var qx = 0; qx <= DAYW; qx += 2) { var my = TOP + plotH / 2 + drift(d + qx / DAYW) * rowH; if (qx) ctx.lineTo(sx + qx, my); else ctx.moveTo(sx + qx, my); }
        ctx.stroke(); ctx.setLineDash([]);
      }
    }
    ctx.restore();
  }

  var tAnim = 0.35, lastT = null, rafId = null, running = false;
  function drawAll() { lanes.forEach(function (L) { if (size(L)) draw(L, tAnim); }); }
  function frame(now) {
    if (!running) return;
    if (lastT !== null) tAnim += Math.min(0.1, (now - lastT) / 1000) * SPEED;
    lastT = now;
    drawAll();
    rafId = window.requestAnimationFrame(frame);
  }
  function start() { if (running || reduce) return; running = true; lastT = null; rafId = window.requestAnimationFrame(frame); }
  function stop() { running = false; if (rafId) window.cancelAnimationFrame(rafId); rafId = null; }

  drawAll();
  if ("ResizeObserver" in window) new ResizeObserver(drawAll).observe(root); else window.addEventListener("resize", drawAll);
  if (reduce) return;
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (entries) { entries.forEach(function (e) { if (e.isIntersecting) start(); else stop(); }); }, { rootMargin: "80px" }).observe(root);
  } else start();
  document.addEventListener("visibilitychange", function () { if (document.hidden) stop(); else start(); });
})();
