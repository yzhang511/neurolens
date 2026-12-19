// "Tracking learning": two linked interactive panels built from static/learning_data.json, which is
// exported by LATTE/analysis/behavior_states/make_learning_figure.py --export_web (the same arrays the
// paper's learning figure draws in panels A-E; mouse MM008, 40 sessions, 4 learning stages).
//  - similarity: day x day cross-day similarity of task geometry (normalized by within-day split-half
//    reliability), neural activity vs NeuroLens latents. Grey = unreliable day (split-half ceiling < 0.3).
//  - timeline: learning stage, wheel-strategy mix (CPD fractions per half session), P(stimulus on left),
//    P(correct) on easy trials, and the share of each contrast level per session.
// Hovering a cell highlights its two days in the timeline; hovering a day highlights its row/column.
(function () {
  var root = document.getElementById("learning-fig");
  if (!root || !root.querySelector("canvas").getContext) return;
  var simCv = Array.prototype.slice.call(root.querySelectorAll("canvas.ln-sim-cv"));
  var behCv = root.querySelector("canvas.ln-beh-cv");
  var readout = root.querySelector(".ln-readout");
  var dpr = Math.min(2, window.devicePixelRatio || 1);
  var STAGE_COL = ["#c2a8dd", "#eab26b", "#90bca8", "#e8a6b4"];
  var CON_COL = { "1": "#eb6834", "0.5": "#7a6af0", "0.25": "#3aa655" };
  var INK = "#c7cad4", MUTED = "#7d818f", GRID = "#1d2029";
  var data = null, hover = null;            // hover: {a: dayIdx, b: dayIdx|null}
  var font = getComputedStyle(root).fontFamily;

  // viridis, 9 stops
  var VIR = [[68, 1, 84], [71, 44, 122], [59, 81, 139], [44, 113, 142], [33, 144, 141], [39, 173, 129],
             [92, 200, 99], [170, 220, 50], [253, 231, 37]];
  function viridis(t) {
    t = Math.max(0, Math.min(1, t)) * (VIR.length - 1);
    var k = Math.min(VIR.length - 2, Math.floor(t)), u = t - k, a = VIR[k], b = VIR[k + 1];
    return "rgb(" + Math.round(a[0] + (b[0] - a[0]) * u) + "," + Math.round(a[1] + (b[1] - a[1]) * u) + "," +
      Math.round(a[2] + (b[2] - a[2]) * u) + ")";
  }
  function md(s) { return s.slice(5); }                 // 2023-04-12 -> 04-12
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function nice(s) { return MON[+s.slice(5, 7) - 1] + " " + (+s.slice(8, 10)); }
  function fmt(v) { return v === null || v === undefined ? "n/a" : v.toFixed(2); }

  function fit(cv) {
    var w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return null;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    var ctx = cv.getContext("2d"); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
    return { ctx: ctx, W: w, H: h };
  }

  // ---------------- similarity heatmaps ----------------
  var SIM_PAD = { l: 40, t: 6, r: 4, b: 34 };
  function simGeom(W, H, n) {
    SIM_PAD.l = W < 230 ? 36 : 40; SIM_PAD.b = W < 230 ? 28 : 34;
    var side = Math.min(W - SIM_PAD.l - SIM_PAD.r, H - SIM_PAD.t - SIM_PAD.b);
    return { x0: SIM_PAD.l, y0: SIM_PAD.t, side: side, c: side / n };
  }
  function drawSim(cv, key) {
    var f = fit(cv); if (!f) return;
    var ctx = f.ctx, S = data.sim, M = S[key], n = S.days.length, g = simGeom(f.W, f.H, n);
    for (var i = 0; i < n; i++) for (var j = 0; j < n; j++) {
      var v = M[i][j];
      ctx.fillStyle = v === null ? "#2a2c35" : v < S.vmin ? "#2a0b3a" : viridis((v - S.vmin) / (1 - S.vmin));
      ctx.fillRect(g.x0 + j * g.c, g.y0 + i * g.c, g.c + 0.4, g.c + 0.4);
    }
    // stage strips: left of the rows, under the columns
    for (var k = 0; k < n; k++) {
      ctx.fillStyle = STAGE_COL[data.days[k].stage - 1];
      ctx.fillRect(g.x0 - 6, g.y0 + k * g.c, 4, g.c + 0.4);
      ctx.fillRect(g.x0 + k * g.c, g.y0 + g.side + 2, g.c + 0.4, 4);
    }
    ctx.font = "500 " + (f.W < 230 ? 7.5 : 9.5) + "px " + font; ctx.fillStyle = MUTED;
    for (var t = 0; t < n; t += 8) {
      ctx.textAlign = "right"; ctx.textBaseline = "middle"; ctx.fillText(md(S.days[t]), g.x0 - 9, g.y0 + (t + 0.5) * g.c);
      ctx.save(); ctx.translate(g.x0 + (t + 0.5) * g.c, g.y0 + g.side + 10); ctx.rotate(-Math.PI / 4);
      ctx.textAlign = "right"; ctx.fillText(md(S.days[t]), 0, 0); ctx.restore();
    }
    if (hover) {                                           // crosshair on the hovered day(s)
      ctx.strokeStyle = "rgba(255,255,255,0.9)"; ctx.lineWidth = 1.2;
      var a = hover.a, b = hover.b === null ? hover.a : hover.b;
      ctx.strokeRect(g.x0 + 0.5, g.y0 + a * g.c, g.side - 1, g.c);
      ctx.strokeRect(g.x0 + b * g.c, g.y0 + 0.5, g.c, g.side - 1);
      if (hover.b !== null) { ctx.lineWidth = 2; ctx.strokeRect(g.x0 + b * g.c - 1, g.y0 + a * g.c - 1, g.c + 2, g.c + 2); }
    }
    cv._g = g;
  }

  // ---------------- behaviour timeline ----------------
  var BEH_PAD = { l: 112, r: 10, t: 22, b: 26 };
  var ROWS = [                         // [key, label, relative height]
    ["cpd", "Wheel strategy", 1.15],
    ["p_stimL", "Stimulus on left", 0.9],
    ["acc_c1", "Correct (easy trials)", 0.9],
    ["contrast", "Contrast levels", 0.8]];
  function behGeom(W, H, n) {
    BEH_PAD.l = W < 520 ? 92 : 112;
    var inner = H - BEH_PAD.t - BEH_PAD.b, gap = 12, tot = ROWS.reduce(function (s, r) { return s + r[2]; }, 0);
    var unit = (inner - gap * (ROWS.length - 1)) / tot, y = BEH_PAD.t, rows = {};
    ROWS.forEach(function (r) { rows[r[0]] = { y: y, h: unit * r[2] }; y += unit * r[2] + gap; });
    var cw = (W - BEH_PAD.l - BEH_PAD.r) / n;
    return { x0: BEH_PAD.l, cw: cw, rows: rows, n: n };
  }
  function drawBeh() {
    var f = fit(behCv); if (!f) return;
    var ctx = f.ctx, D = data.days, n = D.length, g = behGeom(f.W, f.H, n), x0 = g.x0, cw = g.cw;
    function X(i) { return x0 + (i + 0.5) * cw; }
    // stage names over their spans
    ctx.font = "600 10.5px " + font; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    var s0 = 0;
    for (var i = 1; i <= n; i++) if (i === n || D[i].stage !== D[s0].stage) {
      ctx.fillStyle = STAGE_COL[D[s0].stage - 1];
      var nm = data.stages[D[s0].stage - 1];
      if (ctx.measureText(nm).width < (i - s0) * cw - 4) ctx.fillText(nm, x0 + (s0 + i) / 2 * cw, 13);   // only if it fits its span
      if (i < n) { ctx.strokeStyle = "#3a3d48"; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(x0 + i * cw, BEH_PAD.t - 4); ctx.lineTo(x0 + i * cw, f.H - BEH_PAD.b + 2); ctx.stroke(); ctx.setLineDash([]); }
      s0 = i;
    }
    // hovered day column(s), under everything
    if (hover) [hover.a, hover.b].forEach(function (k) {
      if (k === null || k === undefined) return;
      ctx.fillStyle = "rgba(124,156,255,0.16)"; ctx.fillRect(x0 + k * cw, BEH_PAD.t - 4, cw, f.H - BEH_PAD.t - BEH_PAD.b + 6);
    });
    ctx.font = "500 " + (f.W < 520 ? 9 : 10.5) + "px " + font;
    ROWS.forEach(function (r) {
      var R = g.rows[r[0]];
      ctx.fillStyle = INK; ctx.textAlign = "right"; ctx.textBaseline = "middle";
      ctx.fillText(r[1], x0 - 10, R.y + R.h / 2);
      ctx.strokeStyle = GRID; ctx.lineWidth = 1; ctx.strokeRect(x0 + 0.5, R.y + 0.5, n * cw - 1, R.h - 1);
    });
    // CPD: two half-session stacked bars per day
    var C = g.rows.cpd;
    data.cpd.forEach(function (c) {
      var bx = x0 + c.day * cw + (c.half ? cw / 2 : 0) + 0.5, bw = cw / 2 - 1, y = C.y + C.h;
      c.frac.forEach(function (v, s) { if (!v) return; var h = v * C.h; ctx.fillStyle = STAGE_COL[s]; ctx.fillRect(bx, y - h, bw, h); y -= h; });
    });
    // line rows
    [["p_stimL", 0.15, 0.7, 0.5, "balanced"], ["acc_c1", 0.2, 1.0, 0.8, "expert criterion"]].forEach(function (q) {
      var R = g.rows[q[0]], lo = q[1], hi = q[2];
      function Y(v) { return R.y + R.h - (v - lo) / (hi - lo) * R.h; }
      ctx.strokeStyle = "#5a5e6c"; ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.moveTo(x0, Y(q[3])); ctx.lineTo(x0 + n * cw, Y(q[3])); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = MUTED; ctx.font = "500 9px " + font; ctx.textAlign = "left"; ctx.textBaseline = "bottom";
      ctx.fillText(q[4] + " " + q[3], x0 + 4, Y(q[3]) - 2);
      ctx.strokeStyle = INK; ctx.lineWidth = 1.4; ctx.beginPath();
      D.forEach(function (d, k) { var v = d[q[0]]; if (v === null) return; if (k === 0) ctx.moveTo(X(k), Y(v)); else ctx.lineTo(X(k), Y(v)); });
      ctx.stroke();
      D.forEach(function (d, k) {
        var v = d[q[0]]; if (v === null) return;
        var on = hover && (hover.a === k || hover.b === k);
        ctx.fillStyle = on ? "#ffffff" : STAGE_COL[d.stage - 1];
        ctx.beginPath(); ctx.arc(X(k), Y(v), on ? 3.6 : 2.4, 0, 2 * Math.PI); ctx.fill();
      });
    });
    // contrast share per session
    if (data.contrast) {
      var Q = g.rows.contrast, L = data.contrast.levels;
      data.contrast.share.forEach(function (row, k) {
        var y = Q.y + Q.h;
        for (var c = L.length - 1; c >= 0; c--) { var v = row[c]; if (!v) continue; var h = v * Q.h; ctx.fillStyle = CON_COL[String(L[c])] || MUTED; ctx.fillRect(x0 + k * cw + 0.5, y - h, cw - 1, h); y -= h; }
      });
    }
    // month ticks
    ctx.fillStyle = MUTED; ctx.font = "500 9.5px " + font; ctx.textAlign = "center"; ctx.textBaseline = "top";
    var lastM = "";
    D.forEach(function (d, k) { var m = d.date.slice(5, 7); if (m !== lastM) { ctx.fillText(nice(d.date), X(k) + 8, f.H - BEH_PAD.b + 8); lastM = m; } });
    behCv._g = g;
  }

  function drawAll() { if (!data) return; drawSim(simCv[0], "neural"); drawSim(simCv[1], "latent"); drawBeh(); }

  function say() {
    if (!hover) { readout.innerHTML = readout.getAttribute("data-idle"); return; }
    var D = data.days, a = D[hover.a];
    if (hover.b === null) {
      readout.innerHTML = "<b>" + nice(a.date) + "</b> &middot; " + data.stages[a.stage - 1] +
        " &middot; stimulus on left " + fmt(a.p_stimL) + " &middot; correct on easy trials " + fmt(a.acc_c1);
      return;
    }
    var b = D[hover.b], S = data.sim;
    readout.innerHTML = "<b>" + nice(a.date) + "</b> vs <b>" + nice(b.date) + "</b> &middot; similarity: neural activity " +
      fmt(S.neural[hover.a][hover.b]) + ", NeuroLens latents " + fmt(S.latent[hover.a][hover.b]);
  }
  function setHover(h) {
    if (h && hover && h.a === hover.a && h.b === hover.b) return;
    hover = h; drawAll(); say();
  }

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
    setHover(k >= 0 && k < g.n ? { a: k, b: null } : null);
  });
  behCv.addEventListener("mouseleave", function () { setHover(null); });
  // touch: tap to inspect
  [behCv].concat(simCv).forEach(function (cv) {
    cv.addEventListener("touchstart", function (e) {
      var t = e.touches[0]; cv.dispatchEvent(new MouseEvent("mousemove", { clientX: t.clientX, clientY: t.clientY }));
    }, { passive: true });
  });

  fetch(root.getAttribute("data-src")).then(function (r) { return r.json(); }).then(function (d) {
    data = d;
    data.stages = data.stages.map(function (s) { return s.charAt(0) + s.slice(1).toLowerCase(); });   // "New Contrast" -> "New contrast"
    drawAll(); say();
    if ("ResizeObserver" in window) new ResizeObserver(drawAll).observe(root); else window.addEventListener("resize", drawAll);
  });
})();
