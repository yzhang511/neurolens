// "Tracking learning": two linked, animated panels built from static/learning_data.json, which is
// exported by LATTE/analysis/behavior_states/make_learning_figure.py --export_web (the same arrays the
// paper's learning figure draws in panels A-E; mouse MM008, 40 sessions, 4 learning stages).
//  - similarity: day x day cross-day similarity of task geometry (normalized by within-day split-half
//    reliability), neural activity vs NeuroLens latents. Grey = unreliable day (split-half ceiling < 0.3).
//  - timeline: wheel-strategy mix (CPD fractions per half session), P(stimulus on left), P(correct) on easy
//    trials, and the share of each contrast level per session.
// Playback: once the figure is on screen a playhead sweeps the sessions; the timeline draws in and each
// heatmap fills in up to the current day, then holds and loops. Hover pauses it and inspects (a cell
// highlights its two days; a day highlights its row and column). Reduced motion shows the finished figure.
(function () {
  var root = document.getElementById("learning-fig");
  if (!root || !root.querySelector("canvas").getContext) return;
  var simCv = Array.prototype.slice.call(root.querySelectorAll("canvas.ln-sim-cv"));
  var behCv = root.querySelector("canvas.ln-beh-cv");
  var readout = root.querySelector(".ln-readout");
  var dpr = Math.min(2, window.devicePixelRatio || 1);
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var STAGE_COL = ["#c2a8dd", "#eab26b", "#90bca8", "#e8a6b4"];
  var CON_COL = { "1": "#eb6834", "0.5": "#7a6af0", "0.25": "#3aa655" };
  var INK = "#c7cad4", MUTED = "#7d818f", GRID = "#1d2029";
  var DAY_S = 0.32, HOLD_S = 3.2;           // seconds per session, pause on the finished figure
  var data = null, hover = null, K = 0, n = 0, cols = {};   // K = playhead position in sessions (float)
  var font = getComputedStyle(root).fontFamily;

  var VIR = [[68, 1, 84], [71, 44, 122], [59, 81, 139], [44, 113, 142], [33, 144, 141], [39, 173, 129],
             [92, 200, 99], [170, 220, 50], [253, 231, 37]];
  function viridis(t) {
    t = Math.max(0, Math.min(1, t)) * (VIR.length - 1);
    var k = Math.min(VIR.length - 2, Math.floor(t)), u = t - k, a = VIR[k], b = VIR[k + 1];
    return "rgb(" + Math.round(a[0] + (b[0] - a[0]) * u) + "," + Math.round(a[1] + (b[1] - a[1]) * u) + "," +
      Math.round(a[2] + (b[2] - a[2]) * u) + ")";
  }
  function md(s) { return s.slice(5); }
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function nice(s) { return MON[+s.slice(5, 7) - 1] + " " + (+s.slice(8, 10)); }
  function fmt(v) { return v === null || v === undefined ? "n/a" : v.toFixed(2); }
  function shown(k) { return hover ? 1 : Math.max(0, Math.min(1, K - k + 1)); }   // 0..1 reveal of session k

  function fit(cv) {
    var w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return null;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    var ctx = cv.getContext("2d"); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
    return { ctx: ctx, W: w, H: h };
  }

  // ---------------- similarity heatmaps ----------------
  function simGeom(W, H) {
    var small = W < 200, l = small ? 30 : 36, b = small ? 24 : 28;
    var side = Math.min(W - l - 3, H - 4 - b);
    return { x0: l, y0: 4, side: side, c: side / n, small: small };
  }
  function drawSim(cv, key) {
    var f = fit(cv); if (!f) return;
    var ctx = f.ctx, S = data.sim, C = cols[key], g = simGeom(f.W, f.H);
    for (var i = 0; i < n; i++) for (var j = 0; j < n; j++) {
      var a = Math.min(shown(i), shown(j));
      ctx.globalAlpha = 0.07 + 0.93 * a;
      ctx.fillStyle = C[i][j];
      ctx.fillRect(g.x0 + j * g.c, g.y0 + i * g.c, g.c + 0.4, g.c + 0.4);
    }
    for (var k = 0; k < n; k++) {                       // stage strips
      ctx.globalAlpha = 0.25 + 0.75 * shown(k);
      ctx.fillStyle = STAGE_COL[data.days[k].stage - 1];
      ctx.fillRect(g.x0 - 5, g.y0 + k * g.c, 3, g.c + 0.4);
      ctx.fillRect(g.x0 + k * g.c, g.y0 + g.side + 2, g.c + 0.4, 3);
    }
    ctx.globalAlpha = 1;
    ctx.font = "500 " + (g.small ? 7 : 8.5) + "px " + font; ctx.fillStyle = MUTED;
    for (var t = 0; t < n; t += 13) {
      ctx.textAlign = "right"; ctx.textBaseline = "middle"; ctx.fillText(md(S.days[t]), g.x0 - 8, g.y0 + (t + 0.5) * g.c);
      ctx.save(); ctx.translate(g.x0 + (t + 0.5) * g.c + 3, g.y0 + g.side + 9); ctx.rotate(-Math.PI / 4);
      ctx.textAlign = "right"; ctx.fillText(md(S.days[t]), 0, 0); ctx.restore();
    }
    var hl = hover ? hover : (K < n ? { a: Math.min(n - 1, Math.floor(K)), b: null } : null);
    if (hl) {
      var a0 = hl.a, b0 = hl.b === null ? hl.a : hl.b;
      ctx.strokeStyle = hover ? "rgba(255,255,255,0.9)" : "rgba(255,255,255,0.55)"; ctx.lineWidth = 1;
      var span = hover ? g.side : (a0 + 1) * g.c;          // during playback: only the revealed part
      ctx.strokeRect(g.x0 + 0.5, g.y0 + a0 * g.c, span - 1, g.c);
      ctx.strokeRect(g.x0 + b0 * g.c, g.y0 + 0.5, g.c, (hover ? g.side : (b0 + 1) * g.c) - 1);
      if (hover && hover.b !== null) { ctx.lineWidth = 2; ctx.strokeRect(g.x0 + b0 * g.c - 1, g.y0 + a0 * g.c - 1, g.c + 2, g.c + 2); }
    }
    cv._g = g;
  }

  // ---------------- behaviour timeline ----------------
  var ROWS = [["cpd", "Wheel strategy", 1.15], ["p_stimL", "Stimulus on left", 0.9],
              ["acc_c1", "Correct, easy trials", 0.9], ["contrast", "Contrast levels", 0.75]];
  function behGeom(W, H) {
    var l = W < 420 ? 84 : 104, t = 16, b = 16, gap = 6;
    var tot = ROWS.reduce(function (s, r) { return s + r[2]; }, 0);
    var unit = (H - t - b - gap * (ROWS.length - 1)) / tot, y = t, rows = {};
    ROWS.forEach(function (r) { rows[r[0]] = { y: y, h: unit * r[2] }; y += unit * r[2] + gap; });
    return { x0: l, cw: (W - l - 6) / n, rows: rows, t: t, b: b };
  }
  function drawBeh() {
    var f = fit(behCv); if (!f) return;
    var ctx = f.ctx, D = data.days, g = behGeom(f.W, f.H), x0 = g.x0, cw = g.cw, bot = f.H - g.b;
    function X(i) { return x0 + (i + 0.5) * cw; }
    ctx.font = "600 9.5px " + font; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    var s0 = 0;
    for (var i = 1; i <= n; i++) if (i === n || D[i].stage !== D[s0].stage) {
      var nm = data.stages[D[s0].stage - 1];
      ctx.globalAlpha = 0.3 + 0.7 * shown(s0); ctx.fillStyle = STAGE_COL[D[s0].stage - 1];
      if (ctx.measureText(nm).width < (i - s0) * cw - 4) ctx.fillText(nm, x0 + (s0 + i) / 2 * cw, 10);
      ctx.globalAlpha = 1;
      if (i < n) { ctx.strokeStyle = "#30333f"; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(x0 + i * cw, g.t - 2); ctx.lineTo(x0 + i * cw, bot); ctx.stroke(); ctx.setLineDash([]); }
      s0 = i;
    }
    if (hover) [hover.a, hover.b].forEach(function (k) {
      if (k === null || k === undefined) return;
      ctx.fillStyle = "rgba(124,156,255,0.16)"; ctx.fillRect(x0 + k * cw, g.t - 2, cw, bot - g.t + 2);
    });
    ctx.font = "500 " + (f.W < 420 ? 8.5 : 9.5) + "px " + font;
    ROWS.forEach(function (r) {
      var R = g.rows[r[0]];
      ctx.fillStyle = INK; ctx.textAlign = "right"; ctx.textBaseline = "middle"; ctx.fillText(r[1], x0 - 8, R.y + R.h / 2);
      ctx.strokeStyle = GRID; ctx.lineWidth = 1; ctx.strokeRect(x0 + 0.5, R.y + 0.5, n * cw - 1, R.h - 1);
    });
    var C = g.rows.cpd;
    data.cpd.forEach(function (c) {
      var a = shown(c.day + (c.half ? 0.5 : 0)); if (a <= 0) return;
      var bx = x0 + c.day * cw + (c.half ? cw / 2 : 0) + 0.5, bw = cw / 2 - 1, y = C.y + C.h;
      ctx.globalAlpha = a;
      c.frac.forEach(function (v, s) { if (!v) return; var h = v * C.h * a; ctx.fillStyle = STAGE_COL[s]; ctx.fillRect(bx, y - h, bw, h); y -= h; });
    });
    ctx.globalAlpha = 1;
    [["p_stimL", 0.15, 0.7, 0.5, "balanced"], ["acc_c1", 0.2, 1.0, 0.8, "expert"]].forEach(function (q) {
      var R = g.rows[q[0]], lo = q[1], hi = q[2];
      function Y(v) { return R.y + R.h - (v - lo) / (hi - lo) * R.h; }
      ctx.strokeStyle = "#4a4e5c"; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(x0, Y(q[3])); ctx.lineTo(x0 + n * cw, Y(q[3])); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = MUTED; ctx.font = "500 8.5px " + font; ctx.textAlign = "right"; ctx.textBaseline = "bottom";
      ctx.fillText(q[4] + " " + q[3], x0 + n * cw - 3, Y(q[3]) - 1);
      var end = hover ? n - 1 : Math.min(n - 1, K);        // line grows with the playhead
      ctx.strokeStyle = INK; ctx.lineWidth = 1.3; ctx.beginPath();
      var started = false;
      for (var k = 0; k <= Math.floor(end); k++) { var v = D[k][q[0]]; if (v === null) continue; if (!started) { ctx.moveTo(X(k), Y(v)); started = true; } else ctx.lineTo(X(k), Y(v)); }
      var kf = Math.floor(end);
      if (kf < n - 1 && end > kf && D[kf][q[0]] !== null && D[kf + 1][q[0]] !== null) {
        var u = end - kf; ctx.lineTo(X(kf) + u * cw, Y(D[kf][q[0]] + u * (D[kf + 1][q[0]] - D[kf][q[0]])));
      }
      ctx.stroke();
      D.forEach(function (d, k) {
        var v = d[q[0]], a = shown(k); if (v === null || a <= 0) return;
        var on = hover ? (hover.a === k || hover.b === k) : (Math.floor(K) === k && K < n);
        ctx.globalAlpha = a; ctx.fillStyle = on ? "#ffffff" : STAGE_COL[d.stage - 1];
        ctx.beginPath(); ctx.arc(X(k), Y(v), on ? 3.4 : 2.2, 0, 2 * Math.PI); ctx.fill();
      });
      ctx.globalAlpha = 1;
    });
    if (data.contrast) {
      var Q = g.rows.contrast, L = data.contrast.levels;
      data.contrast.share.forEach(function (row, k) {
        var a = shown(k); if (a <= 0) return;
        var y = Q.y + Q.h; ctx.globalAlpha = a;
        for (var c = L.length - 1; c >= 0; c--) { var v = row[c]; if (!v) continue; var h = v * Q.h * a; ctx.fillStyle = CON_COL[String(L[c])] || MUTED; ctx.fillRect(x0 + k * cw + 0.5, y - h, cw - 1, h); y -= h; }
      });
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = MUTED; ctx.font = "500 8.5px " + font; ctx.textAlign = "left"; ctx.textBaseline = "top";
    var lastM = "";
    D.forEach(function (d, k) { var m = d.date.slice(5, 7); if (m !== lastM) { ctx.fillText(nice(d.date), x0 + k * cw, bot + 4); lastM = m; } });
    if (!hover && K < n) {                                // playhead
      var px = x0 + Math.min(n, K + 1) * cw;
      var gr = ctx.createLinearGradient(px - 14, 0, px, 0); gr.addColorStop(0, "rgba(124,156,255,0)"); gr.addColorStop(1, "rgba(124,156,255,0.22)");
      ctx.fillStyle = gr; ctx.fillRect(px - 14, g.t - 2, 14, bot - g.t + 2);
      ctx.strokeStyle = "rgba(180,198,255,0.9)"; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(px, g.t - 2); ctx.lineTo(px, bot); ctx.stroke();
    }
    behCv._g = g;
  }

  function drawAll() { if (!data) return; drawSim(simCv[0], "neural"); drawSim(simCv[1], "latent"); drawBeh(); }

  var lastSaid = "";
  function say() {
    var html;
    if (hover) {
      var D = data.days, a = D[hover.a];
      if (hover.b === null) html = "<b>" + nice(a.date) + "</b> &middot; <span style=\"color:" + STAGE_COL[a.stage - 1] + "\">" + data.stages[a.stage - 1] +
        "</span> &middot; stimulus on left " + fmt(a.p_stimL) + " &middot; correct on easy trials " + fmt(a.acc_c1);
      else html = "<b>" + nice(a.date) + "</b> vs <b>" + nice(D[hover.b].date) + "</b> &middot; similarity: neural activity " +
        fmt(data.sim.neural[hover.a][hover.b]) + ", NeuroLens latents " + fmt(data.sim.latent[hover.a][hover.b]);
    } else if (K < n) {
      var d = data.days[Math.min(n - 1, Math.floor(K))];
      html = "<b>" + nice(d.date) + "</b> &middot; <span style=\"color:" + STAGE_COL[d.stage - 1] + "\">" + data.stages[d.stage - 1] + "</span>";
    } else html = readout.getAttribute("data-idle");
    if (html !== lastSaid) { readout.innerHTML = html; lastSaid = html; }
  }
  function setHover(h) {
    if (h && hover && h.a === hover.a && h.b === hover.b) return;
    hover = h; drawAll(); say();
  }

  // ---------------- playback ----------------
  var running = false, visible = false, last = null, holdT = 0, raf = null;
  function tick(now) {
    if (!running) return;
    var dt = last === null ? 0 : Math.min(0.1, (now - last) / 1000); last = now;
    if (!hover) {
      if (K < n) K = Math.min(n, K + dt / DAY_S);
      else if ((holdT += dt) > HOLD_S) { K = 0; holdT = 0; }
      drawAll(); say();
    }
    raf = requestAnimationFrame(tick);
  }
  function start() { if (running || reduce || !data || !visible) return; running = true; last = null; raf = requestAnimationFrame(tick); }
  function stop() { running = false; if (raf) cancelAnimationFrame(raf); raf = null; }

  simCv.forEach(function (cv) {
    cv.addEventListener("mousemove", function (e) {
      var g = cv._g; if (!g) return;
      var r = cv.getBoundingClientRect(), x = e.clientX - r.left - g.x0, y = e.clientY - r.top - g.y0;
      if (x < 0 || y < 0 || x >= g.side || y >= g.side) { setHover(null); return; }
      setHover({ a: Math.floor(y / g.c), b: Math.floor(x / g.c) });
    });
    cv.addEventListener("mouseleave", function () { setHover(null); });
  });
  behCv.addEventListener("mousemove", function (e) {
    var g = behCv._g; if (!g) return;
    var r = behCv.getBoundingClientRect(), k = Math.floor((e.clientX - r.left - g.x0) / g.cw);
    setHover(k >= 0 && k < n ? { a: k, b: null } : null);
  });
  behCv.addEventListener("mouseleave", function () { setHover(null); });
  [behCv].concat(simCv).forEach(function (cv) {
    cv.addEventListener("touchstart", function (e) {
      var t = e.touches[0]; cv.dispatchEvent(new MouseEvent("mousemove", { clientX: t.clientX, clientY: t.clientY }));
    }, { passive: true });
  });

  fetch(root.getAttribute("data-src")).then(function (r) { return r.json(); }).then(function (d) {
    data = d; n = d.days.length;
    data.stages = data.stages.map(function (s) { return s.charAt(0) + s.slice(1).toLowerCase(); });   // "New Contrast" -> "New contrast"
    ["neural", "latent"].forEach(function (key) {          // colours once, not per frame
      cols[key] = d.sim[key].map(function (row) { return row.map(function (v) {
        return v === null ? "#2a2c35" : v < d.sim.vmin ? "#2a0b3a" : viridis((v - d.sim.vmin) / (1 - d.sim.vmin)); }); });
    });
    K = reduce ? n : 0;
    drawAll(); say();
    if ("ResizeObserver" in window) new ResizeObserver(drawAll).observe(root); else window.addEventListener("resize", drawAll);
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (es) { visible = es[0].isIntersecting; if (visible) start(); else stop(); }, { threshold: 0.35 }).observe(root);
    } else { visible = true; start(); }
  });
})();
