// "1 · The problem": two small spike plots in the DREDge style (position vs time), scrolling across days.
// Every dot is a real spike, loaded from static/problem_data.json (built by
// LATTE/analysis/neurolens_video/build_problem_data.py):
//  - neuron lane: IBL mouse MM008, Neuropixels 1.0, pykilosort; 8 consecutive recording days, 3 s each.
//    Spikes of good units are coloured kept / lost / new (unit matched on the neighbouring day by depth
//    and amplitude); other spikes are faint.
//  - film lane: FALCON M2 (Monkey N), Utah array, 96 threshold-crossing channels; 8 sessions over 37 days.
//    Each day is a FIRING-RATE heatmap (40 s from the session start, 1 s bins, smoothed, colour saturates at 2x), coloured by each channel's rate relative to
//    its own Day-1 session mean (blue lower, amber higher); the strip is the whole-session mean on the same scale.
//    A "Day 1 · later" control panel (another 40 s of Day 1) shows how much a channel varies within a day.
(function () {
  var root = document.getElementById("problem-anim");
  if (!root) return;
  var canvases = Array.prototype.slice.call(root.querySelectorAll("canvas.model-lane-canvas"));
  if (!canvases.length || !canvases[0].getContext) return;
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var dpr = Math.min(2, window.devicePixelRatio || 1);

  var SPEED = 1.12;                       // days per second (~0.9 s per day)
  var DAYW = 84, GAP = 12, PITCH = DAYW + GAP, STRIP = 9;
  var PADL = 16, TOP = 15, BOT = 11;
  var COL = ["230,233,240", "232,112,122", "126,216,164", "120,126,145"];   // kept, lost, new, other
  var data = null;

  function lerp(a, b, t) { return Math.round(a + (b - a) * t); }

  function mix(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
  var DOWN = [110, 150, 255], MID = [58, 62, 82], UP = [255, 176, 72];
  function dvg(x, cap) {    // diverging: log2 rate ratio vs Day 1, clipped at `cap`x either way (default 3; blue = lower, amber = higher)
    var u = Math.max(-1, Math.min(1, x / Math.log2(cap || 3)));
    return u < 0 ? mix(MID, DOWN, -u) : mix(MID, UP, u);
  }

  var lanes = canvases.map(function (cv) { return { cv: cv, ctx: cv.getContext("2d"), kind: cv.getAttribute("data-lane"), W: 0, H: 0 }; });
  function size(L) {
    var w = L.cv.clientWidth, h = L.cv.clientHeight;
    if (!w || !h) return false;
    if (w !== L.W || h !== L.H) { L.W = w; L.H = h; L.cv.width = Math.round(w * dpr); L.cv.height = Math.round(h * dpr); }
    return true;
  }

  function prep(d) {
    // Utah drift: each channel's rate on each day relative to Day 1 (log2 ratio). Absolute rates differ ~10x across
    // channels, which swamps the day-to-day change, so the strip and the spikes show the change instead.
    var ref = d.utah.days[0].rate, sc = d.utah.fr_scale || 20;
    d.utah.days.forEach(function (day) {
      day.col = day.rate.map(function (r, c) { return dvg(Math.log2((r + 0.1) / (ref[c] + 0.1))); });
      day.frc = day.fr ? day.fr.map(function (row) { return row.map(function (q) { return "rgb(" + dvg(q / sc, 2) + ")"; }); }) : null;
    });
    // one fixed channel order for every day: sorted by Day-1 rate, so later days show up as departures from it
    var r0 = d.utah.days[0].rate, order = r0.map(function (_, c) { return c; }).sort(function (a, b) { return r0[b] - r0[a]; });
    d.utah.row = []; order.forEach(function (c, i) { d.utah.row[c] = i; });
    // depth axis cropped to where the units are (all days pooled)
    var lo = 1e9, hi = -1e9;
    d.np.days.forEach(function (day) { for (var j = 0; j < day.s.length; j += 4) if (day.s[j + 3] !== 3) { lo = Math.min(lo, day.s[j + 1]); hi = Math.max(hi, day.s[j + 1]); } });
    d.np.lo = Math.max(0, lo - 60); d.np.hi = hi + 60;
    return d;
  }

  function draw(L, t) {
    var ctx = L.ctx, W = L.W, H = L.H, film = L.kind === "film";
    var lane = film ? data.utah : data.np, days = lane.days, n = days.length, win = data.win_ms;
    var font = getComputedStyle(L.cv).fontFamily;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    var plotH = H - TOP - BOT;

    ctx.font = "600 8px " + font; ctx.fillStyle = "#7d818f";
    ctx.save(); ctx.translate(7, TOP + plotH / 2); ctx.rotate(-Math.PI / 2); ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(film ? "channels" : "neurons", 0, 0); ctx.restore();
    ctx.textAlign = "right"; ctx.textBaseline = "alphabetic"; ctx.fillText((film ? data.utah.fr_win_s + " s" : "3 s") + " per day \u2192", W - 6, H - 3);

    ctx.save(); ctx.beginPath(); ctx.rect(PADL, 0, W - PADL, H); ctx.clip();
    var x0 = PADL - t * PITCH, first = Math.floor((PADL - x0) / PITCH) - 1, last = Math.floor((W - x0) / PITCH) + 1;
    for (var k = first; k <= last; k++) {
      var sx = x0 + k * PITCH;
      if (sx > W || sx + DAYW < PADL) continue;
      var day = days[((k % n) + n) % n], s = day.s;
      ctx.fillStyle = "rgba(255,255,255,0.035)"; ctx.fillRect(sx, TOP - 2, DAYW, plotH + 4);
      ctx.fillStyle = "#c7cad4"; ctx.font = "600 8.5px " + font; ctx.textAlign = "center";
      ctx.fillText("Day " + day.day + (day.ctrl ? " \u00b7 later" : ""), sx + DAYW / 2, 9.5);
      if (film) {
        var nc = data.utah.n_ch, rh = plotH / nc, px0 = sx + STRIP + 2, pw = DAYW - STRIP - 3;
        for (var c = 0; c < nc; c++) { var q = day.col[c]; ctx.fillStyle = "rgb(" + q + ")"; ctx.fillRect(sx, TOP + data.utah.row[c] * rh, STRIP, rh + 0.3); }
        var fr = day.frc, nt = fr[0].length, cw = pw / nt;   // firing-rate heatmap, one cell per channel per second
        for (var c2 = 0; c2 < nc; c2++) {
          var y0 = TOP + data.utah.row[c2] * rh, rowc = fr[c2];
          for (var b = 0; b < nt; b++) { ctx.fillStyle = rowc[b]; ctx.fillRect(px0 + b * cw, y0, cw + 0.3, rh + 0.3); }
        }
      } else {
        var lo = data.np.lo, span = data.np.hi - data.np.lo;
        for (var pass = 0; pass < 2; pass++) {          // faint background spikes first, unit spikes on top
          for (var j = 0; j < s.length; j += 4) {
            var st = s[j + 3];
            if ((pass === 0) !== (st === 3)) continue;
            if (s[j + 1] < lo || s[j + 1] > lo + span) continue;
            var amp = s[j + 2] / 9, y = TOP + (1 - (s[j + 1] - lo) / span) * plotH;   // tip (depth 0) at the bottom
            ctx.fillStyle = "rgba(" + COL[st] + "," + (st === 3 ? 0.22 + amp * 0.25 : 0.5 + amp * 0.5).toFixed(2) + ")";
            var r = st === 3 ? 0.45 : 0.5 + amp * 0.75;
            ctx.fillRect(sx + 1 + s[j] / win * (DAYW - 2) - r, y - r, 2 * r, 2 * r);
          }
        }
      }
    }
    ctx.restore();
  }

  var tAnim = 0.35, lastT = null, rafId = null, running = false;
  function drawAll() { if (data) lanes.forEach(function (L) { if (size(L)) draw(L, tAnim); }); }
  function frame(now) {
    if (!running) return;
    if (lastT !== null) tAnim += Math.min(0.1, (now - lastT) / 1000) * SPEED;
    lastT = now; drawAll();
    rafId = window.requestAnimationFrame(frame);
  }
  function start() { if (running || reduce || !data) return; running = true; lastT = null; rafId = window.requestAnimationFrame(frame); }
  function stop() { running = false; if (rafId) window.cancelAnimationFrame(rafId); rafId = null; }

  function init(d) {
    data = prep(d); drawAll();
    if ("ResizeObserver" in window) new ResizeObserver(drawAll).observe(root); else window.addEventListener("resize", drawAll);
    if (reduce) return;
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) start(); else stop(); }); }, { rootMargin: "80px" }).observe(root);
    } else start();
    document.addEventListener("visibilitychange", function () { if (document.hidden) stop(); else start(); });
  }
  var src = root.getAttribute("data-src");
  fetch(src).then(function (r) { return r.json(); }).then(init).catch(function (e) { if (window.console) console.warn("problem data failed to load:", e); });
})();
