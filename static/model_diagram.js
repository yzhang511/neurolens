/* Interactive model diagram ("How NeuroLens works"). The SVG in index.html is a redraw of the
   paper's Figure 1; this script (1) fills the procedural insets (spike rasters, the population-
   coupling matrix, token columns), (2) wires up selection: clicking a diagram part, a step pill,
   or the prev/next arrows highlights that part and shows its description. Component text follows
   the Methods section of the paper. */
(function () {
  "use strict";
  var fig = document.getElementById("model-figure");
  if (!fig) return;
  var svg = fig.querySelector("svg.model-svg");
  var stepsEl = fig.querySelector(".model-steps");
  var card = fig.querySelector(".model-card");
  if (!svg || !stepsEl || !card) return;
  var sec = document.getElementById("model") || fig.parentNode;    // the problem tiles live in a sibling block, not in the figure
  var NS = "http://www.w3.org/2000/svg";

  /* ---------- component descriptions (order = reading order of the pipeline) ---------- */
  var PARTS = [
    { id: "overview", label: "Overview", title: "The whole pipeline", groups: "all",
      body: "An encoder maps each day's population, one time bin at a time, into a shared latent space; a predictor shared across days forecasts the next latent. Training minimises the prediction error plus SIGReg, which prevents collapse. Panel B chooses how calibration data adapts the encoder to a new day." },
    { id: "input", label: "Neural activity", title: "Neural activity", groups: ["input"],
      body: "Spike counts <i>x<sub>t</sub></i> of the neurons recorded on day <i>d</i>. The population changes from day to day, and each time bin is encoded on its own." },
    { id: "calib", label: "Calibration signatures", title: "Neuron signatures from calibration trials", groups: ["calib"],
      body: "A few calibration trials per day give every neuron a signature: firing-rate statistics, autocorrelogram and population coupling. Unlike a fixed neuron ID, these exist for neurons the model has never seen.",
      film: { label: "Channel statistics", title: "Channel statistics from calibration trials",
        body: "Utah-array channels mix several units, so per-unit signatures are unreliable. Each channel instead gets five summary statistics from the day's calibration trials." } },
    { id: "identity", label: "Neuron identity", title: "Identity network and region embedding", groups: ["identity"],
      body: "An identity network maps each signature to a neuron embedding <i>e<sub>n</sub></i>, joined with a brain-region embedding and added to that neuron's token. This is how the model tells neurons apart on any day.",
      film: { label: "FiLM hypernetwork", title: "Day context and FiLM hypernetwork",
        body: "Channel statistics are embedded and averaged into a day context vector <i>c</i><sup>(d)</sup>. A shared hypernetwork turns it into a scale <i>γ</i> and shift <i>β</i> for each encoder layer." } },
    { id: "encoder", label: "Day-adaptive encoder", title: "Cross-attention encoder", groups: ["encoder"],
      body: "Each spike count becomes a token; learned query tokens cross-attend over all neuron tokens to give a fixed-length latent <i>z<sub>t</sub></i>. Attention pools a set of any size, so any population maps into the same space.",
      film: { label: "FiLM-modulated encoder", title: "MLP encoder with per-day FiLM",
        body: "An MLP maps the channel features to the latent. After each layer, FiLM applies the day's correction <i>h̃</i> = (1 + <i>γ</i>) ⊙ <i>h</i> + <i>β</i>, while the weights stay shared across days." } },
    { id: "latents", label: "Latent tokens", title: "Neural latent tokens", groups: ["latents"],
      body: "One latent <i>z<sub>t</sub></i> per time bin, in a space shared across days. The predictor forecasts them, and a linear readout decodes behavior from them." },
    { id: "predictor", label: "AR predictor", title: "Shared autoregressive predictor", groups: ["predictor"],
      body: "A causal transformer shared across days predicts <i>ẑ<sub>t</sub></i> from the past latents. Because it is shared, it keeps the dynamics that are predictable across days." },
    { id: "losses", label: "Training objectives", title: "Prediction loss + SIGReg", groups: ["losses"],
      body: "Mean-squared error between <i>ẑ<sub>t</sub></i> and <i>z<sub>t</sub></i>, plus SIGReg (from LeJEPA), which keeps the latents spread out so the model cannot collapse to a constant." },
    { id: "adapt", label: "New day", title: "An unseen day", groups: ["calib", "identity", "encoder"],
      body: "Compute signatures from a few calibration trials and run the frozen model: the new population lands in the learned space with no gradient steps. With more data, only the read-in layers are updated.",
      film: { label: "New day", title: "An unseen day",
        body: "Compute the channel statistics and day context; the frozen hypernetwork produces that day's <i>γ</i>, <i>β</i>. No weights change. For speech decoding the whole model is fine-tuned instead." } }
  ];

  /* ---------- procedural insets ---------- */
  function rng(seed) { var s = seed >>> 0 || 1; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
  function el(tag, attrs) { var e = document.createElementNS(NS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); return e; }
  function fillRaster(rect) {
    var x = +rect.getAttribute("x"), y = +rect.getAttribute("y"), w = +rect.getAttribute("width"), h = +rect.getAttribute("height");
    var r = rng(+rect.getAttribute("data-seed") || 1);
    var g = el("g", { "class": "mp-dots-g" });
    var rows = Math.max(3, Math.round(h / 3.2)), rowH = h / rows;
    for (var i = 0; i < rows; i++) {
      var rate = 0.05 + r() * 0.16;                   // each "neuron" has its own rate
      for (var px = x + 0.6; px < x + w - 0.8; px += 1.1) {
        if (r() < rate) g.appendChild(el("rect", { x: px.toFixed(1), y: (y + i * rowH + rowH * 0.2).toFixed(1), width: 0.8, height: (rowH * 0.6).toFixed(1), fill: "#d6d9e2", opacity: (0.55 + r() * 0.45).toFixed(2) }));
      }
    }
    rect.parentNode.insertBefore(g, rect.nextSibling);
  }
  function fillCoupling(g) {
    var x = +g.getAttribute("data-x"), y = +g.getAttribute("data-y"), n = +g.getAttribute("data-n"), size = +g.getAttribute("data-size");
    var r = rng(+g.getAttribute("data-seed") || 1), c = size / n;
    for (var i = 0; i < n; i++) for (var j = 0; j < n; j++) {
      var v = i === j ? 1 : Math.max(0, Math.min(1, 0.25 + 0.6 * Math.exp(-Math.abs(i - j) / 3) * r() + (r() - 0.5) * 0.25));
      // warm ramp: dark -> orange -> cream
      var col = v < 0.5 ? mix([21, 22, 28], [244, 114, 48], v * 2) : mix([244, 114, 48], [255, 226, 180], (v - 0.5) * 2);
      g.appendChild(el("rect", { x: (x + j * c).toFixed(2), y: (y + i * c).toFixed(2), width: (c + 0.05).toFixed(2), height: (c + 0.05).toFixed(2), fill: col }));
    }
  }
  function mix(a, b, t) { return "rgb(" + Math.round(a[0] + (b[0] - a[0]) * t) + "," + Math.round(a[1] + (b[1] - a[1]) * t) + "," + Math.round(a[2] + (b[2] - a[2]) * t) + ")"; }
  function fillColumn(g) {
    var x = +g.getAttribute("data-x"), y = +g.getAttribute("data-y"), n = +g.getAttribute("data-n"), step = +g.getAttribute("data-step"), fill = g.getAttribute("data-fill");
    var sz = +g.getAttribute("data-size") || 10;
    for (var i = 0; i < n; i++) g.appendChild(el("rect", { "class": "mp-tok", x: x, y: y + i * step, width: sz, height: sz, fill: fill }));
  }
  function fillGrid(g) {
    // channels x statistics heat grid (cool ramp), one row per channel
    var x = +g.getAttribute("data-x"), y = +g.getAttribute("data-y"), rows = +g.getAttribute("data-rows"), cols = +g.getAttribute("data-cols");
    var cw = +g.getAttribute("data-cw"), ch = +g.getAttribute("data-ch"), r = rng(+g.getAttribute("data-seed") || 1);
    for (var i = 0; i < rows; i++) { var base = r(); for (var j = 0; j < cols; j++) {
      var v = Math.max(0, Math.min(1, 0.15 + 0.7 * ((base + j * 0.17) % 1) * (0.6 + 0.4 * r())));
      var col = v < 0.5 ? mix([16, 19, 34], [59, 74, 128], v * 2) : mix([59, 74, 128], [180, 198, 255], (v - 0.5) * 2);
      g.appendChild(el("rect", { x: (x + j * cw + 0.6).toFixed(2), y: (y + i * ch + 0.6).toFixed(2), width: (cw - 1.2).toFixed(2), height: (ch - 1.2).toFixed(2), rx: 0.8, fill: col }));
    } }
  }
  function fillAcgRows(rect) {
    // faint horizontal separators so the gradient reads as a neurons x lags image
    var x = +rect.getAttribute("x"), y = +rect.getAttribute("y"), w = +rect.getAttribute("width"), h = +rect.getAttribute("height");
    var g = el("g", {}), rows = 9, r = rng(5);
    for (var i = 1; i < rows; i++) g.appendChild(el("rect", { x: x, y: (y + i * h / rows).toFixed(2), width: w, height: 0.5, fill: "#0b0d14", opacity: 0.8 }));
    // a few brighter centre cells so it is not a perfect gradient
    for (var k = 0; k < 7; k++) g.appendChild(el("rect", { x: (x + w / 2 - 2.5 + (r() - 0.5) * 5).toFixed(2), y: (y + 1 + r() * (h - 4)).toFixed(2), width: 2.2, height: 2.6, fill: "#dfe6ff", opacity: (0.5 + r() * 0.5).toFixed(2) }));
    rect.parentNode.insertBefore(g, rect.nextSibling);
  }
  function fillTicks(g) {
    // spike ticks picked up from the neurons closest to the shank
    var x = +g.getAttribute("data-x"), w = +g.getAttribute("data-w") || 30, rows = g.getAttribute("data-rows").split(",").map(Number), r = rng(+g.getAttribute("data-seed") || 1);
    rows.forEach(function (y) { var rate = 0.14 + r() * 0.2; for (var px = x; px < x + w; px += 1.3) if (r() < rate) g.appendChild(el("rect", { x: px.toFixed(1), y: (y - 2.5).toFixed(1), width: 0.9, height: 5, opacity: (0.45 + r() * 0.55).toFixed(2) })); });
  }
  function fillRows(g) {
    // one raster row per unit; the row's colour says whether the unit is kept, lost (gone by the next day) or new
    var x = +g.getAttribute("data-x"), w = +g.getAttribute("data-w"), y = +g.getAttribute("data-y"), rh = +g.getAttribute("data-rowh");
    var states = g.getAttribute("data-states").split(","), r = rng(+g.getAttribute("data-seed") || 1);
    var mark = g.getAttribute("data-mark");
    states.forEach(function (st, i) {
      var cls = st === "l" ? "sc-l" : st === "n" ? "sc-n" : "sc-k", rate = 0.1 + r() * 0.2, yy = y + i * rh + rh * 0.2;
      if (mark !== null) g.appendChild(el("circle", { "class": cls, cx: mark, cy: (y + i * rh + rh / 2).toFixed(1), r: 1.7 }));
      for (var px = x; px < x + w; px += 1.2) if (r() < rate) g.appendChild(el("rect", { "class": cls, x: px.toFixed(1), y: yy.toFixed(1), width: 0.9, height: (rh * 0.6).toFixed(1), rx: 0.3, opacity: (0.55 + r() * 0.45).toFixed(2) }));
    });
  }
  function fillDredge(g) {
    // channels x time: a few active bands whose depth wanders up and down over time (the DREDge picture of drift)
    var x = +g.getAttribute("data-x"), y = +g.getAttribute("data-y"), cols = +g.getAttribute("data-cols"), rows = +g.getAttribute("data-rows");
    var cw = +g.getAttribute("data-cw"), ch = +g.getAttribute("data-ch"), r = rng(+g.getAttribute("data-seed") || 1);
    var bands = [[0.2, 1.0], [0.47, 0.7], [0.76, 0.9]], traceD = "";
    function driftAt(u) { return 2.6 * Math.sin(u * Math.PI * 2.2) + 2.2 * u; }        // rows of up/down motion plus a slow trend
    for (var t = 0; t < cols; t++) {
      var u = t / (cols - 1), drift = driftAt(u);
      for (var i = 0; i < rows; i++) {
        var v = 0.03 + 0.07 * r();
        bands.forEach(function (b) { var d = i - (b[0] * (rows - 1) + drift); v += b[1] * Math.exp(-d * d / 1.6); });
        v = Math.min(1, v + (r() - 0.5) * 0.1);
        var col = v < 0.45 ? mix([7, 8, 11], [42, 53, 112], v / 0.45) : v < 0.8 ? mix([42, 53, 112], [124, 156, 255], (v - 0.45) / 0.35) : mix([124, 156, 255], [232, 238, 255], (v - 0.8) / 0.2);
        g.appendChild(el("rect", { x: (x + t * cw).toFixed(2), y: (y + i * ch).toFixed(2), width: (cw + 0.05).toFixed(2), height: (ch + 0.05).toFixed(2), fill: col }));
      }
      // motion estimate, drawn along the middle band
      var ty = y + (bands[1][0] * (rows - 1) + drift + 0.5) * ch, tx = x + (t + 0.5) * cw;
      traceD += (t ? " L" : "M") + tx.toFixed(1) + " " + ty.toFixed(1);
    }
    g.appendChild(el("path", { "class": "sc-motion", d: traceD }));
  }
  Array.prototype.forEach.call(sec.querySelectorAll(".model-scn-svg g.sc-ticks"), fillTicks);
  Array.prototype.forEach.call(sec.querySelectorAll(".model-scn-svg g.sc-rows"), fillRows);
  Array.prototype.forEach.call(sec.querySelectorAll(".model-scn-svg g.sc-dredge"), fillDredge);
  Array.prototype.forEach.call(svg.querySelectorAll("rect.mp-raster"), fillRaster);
  Array.prototype.forEach.call(svg.querySelectorAll("g.mp-pc"), fillCoupling);
  Array.prototype.forEach.call(svg.querySelectorAll("g.mp-col"), fillColumn);
  Array.prototype.forEach.call(svg.querySelectorAll("g.mp-grid"), fillGrid);
  Array.prototype.forEach.call(svg.querySelectorAll("rect.mp-acgrows"), fillAcgRows);

  /* ---------- selection ---------- */
  var groups = Array.prototype.slice.call(svg.querySelectorAll("g.mp"));
  var byPart = {};
  groups.forEach(function (g) { var p = g.getAttribute("data-part"); (byPart[p] = byPart[p] || []).push(g); });
  var pills = [], current = -1;
  var numEl = card.querySelector(".model-card-num"), titleEl = card.querySelector(".model-card-title"), bodyEl = card.querySelector(".model-card-body");
  var prevBtn = card.querySelector(".model-prev"), nextBtn = card.querySelector(".model-next");

  var mode = "neuron";
  function txt(part, key) { return (mode === "film" && part.film && part.film[key]) || part[key]; }
  function partIndex(id) { for (var i = 0; i < PARTS.length; i++) if (PARTS[i].id === id) return i; return -1; }
  function setMode(m) {
    if (m === mode) return;
    mode = m;
    svg.classList.toggle("is-film", mode === "film");
    Array.prototype.forEach.call(svg.querySelectorAll("g.mp-opt"), function (b) {
      var on = b.getAttribute("data-mode") === mode; b.classList.toggle("is-active", on); b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    Array.prototype.forEach.call(sec.querySelectorAll(".model-scn"), function (b) {
      var on = b.getAttribute("data-mode") === mode; b.classList.toggle("is-active", on); b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    pills.forEach(function (b, k) { b.querySelector(".model-step-txt").textContent = txt(PARTS[k], "label"); });
    // hidden-mode groups keep stale hover state otherwise
    groups.forEach(function (g) { g.classList.remove("is-hover"); });
    if (current >= 0) select(current);
  }
  Array.prototype.forEach.call(sec.querySelectorAll(".model-scn"), function (b) {
    b.addEventListener("click", function () { setMode(b.getAttribute("data-mode")); });
  });
  Array.prototype.forEach.call(svg.querySelectorAll("g.mp-opt"), function (b) {
    b.addEventListener("click", function () { setMode(b.getAttribute("data-mode")); });
    b.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setMode(b.getAttribute("data-mode")); } });
  });
  function select(i, focusPill) {
    if (i < 0) i = PARTS.length - 1; if (i >= PARTS.length) i = 0;
    current = i; var part = PARTS[i];
    var all = part.groups === "all";
    svg.classList.toggle("has-sel", !all);
    groups.forEach(function (g) {
      var on = !all && part.groups.indexOf(g.getAttribute("data-part")) !== -1;
      g.classList.toggle("is-on", on);
      if (g.getAttribute("role") === "button") g.setAttribute("aria-pressed", on ? "true" : "false");
    });
    pills.forEach(function (b, k) { b.classList.toggle("is-active", k === i); b.setAttribute("aria-selected", k === i ? "true" : "false"); b.setAttribute("tabindex", k === i ? "0" : "-1"); });
    numEl.textContent = (i + 1) + " / " + PARTS.length;
    titleEl.textContent = txt(part, "title");
    bodyEl.innerHTML = txt(part, "body");
    card.classList.remove("is-fresh"); void card.offsetWidth; card.classList.add("is-fresh");
    if (focusPill) pills[i].focus();
  }

  PARTS.forEach(function (p, i) {
    var b = document.createElement("button");
    b.type = "button"; b.className = "model-step"; b.setAttribute("role", "tab");
    b.innerHTML = '<span class="model-step-n">' + (i + 1) + '</span><span class="model-step-txt">' + p.label + "</span>";
    b.addEventListener("click", function () { select(i); });
    b.addEventListener("keydown", function (e) {
      if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); select(i + 1, true); }
      else if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); select(i - 1, true); }
    });
    stepsEl.appendChild(b); pills.push(b);
  });
  prevBtn.addEventListener("click", function () { select(current - 1); });
  nextBtn.addEventListener("click", function () { select(current + 1); });

  groups.forEach(function (g) {
    var p = g.getAttribute("data-part");
    g.addEventListener("click", function () { select(partIndex(p)); });
    g.addEventListener("mouseenter", function () { (byPart[p] || []).forEach(function (h) { h.classList.add("is-hover"); }); });
    g.addEventListener("mouseleave", function () { (byPart[p] || []).forEach(function (h) { h.classList.remove("is-hover"); }); });
    if (g.getAttribute("role") === "button") g.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(partIndex(p)); }
    });
  });

  select(0);
})();
