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
    { id: "overview", label: "Overview", title: "From changing neurons to a stable latent space", groups: "all",
      body: "Each day's neurons are compressed into one shared latent space, and the model learns by predicting what comes next in that space." },
    { id: "input", label: "Neural activity", title: "Neurons drift in and out", groups: ["input"],
      body: "Each day records a somewhat different set of neurons." },
    { id: "calib", label: "Calibration signatures", title: "A fingerprint for every neuron", groups: ["calib"],
      body: "A few calibration trials show how each neuron behaves, even one the model has never seen.",
      film: { label: "Channel statistics", title: "A snapshot of every channel",
        body: "A few calibration trials summarize how each channel behaves that day." } },
    { id: "identity", label: "Neuron identity", title: "Telling neurons apart", groups: ["identity"],
      body: "Each fingerprint becomes a tag. Neurons that fire alike get similar tags, so the model can match them on any day.",
      film: { label: "FiLM hypernetwork", title: "A correction for each day",
        body: "Trained across many days, the hypernetwork learns how days drift, and turns the day's channel summary into a scale and shift that undo it." } },
    { id: "encoder", label: "Day-adaptive encoder", title: "Adaptive encoder", groups: ["encoder"],
      body: "Adapts to whichever neurons were recorded and compresses them into one latent token per time step.",
      film: { label: "FiLM-modulated encoder", title: "Adaptive encoder",
        body: "One encoder for all days; each day's scale and shift adjust it to that day's channels." } },
    { id: "latents", label: "Latent tokens", title: "One latent space for all days", groups: ["latents"],
      body: "Every day lands in the same space, so brain states can be compared across days." },
    { id: "predictor", label: "AR predictor", title: "Autoregressive predictor", groups: ["predictor"],
      body: "Predict the next latent token from past tokens." },
    { id: "losses", label: "Training objectives", title: "Learn the latents, not the neurons", groups: ["losses"],
      body: "Train by predicting future latents instead of noisy spikes, while keeping the latents from collapsing to a single point." },
    { id: "adapt", label: "New day", title: "A new day, no retraining", groups: ["calib", "identity", "encoder"],
      body: "Fingerprint the new neurons from a few calibration trials, and the trained model handles them as is.",
      film: { label: "New day", title: "A new day, no retraining",
        body: "Summarize the new day's channels, and the model computes that day's correction on its own; no weights change." } }
  ];

  /* ---------- procedural insets ---------- */
  function rng(seed) { var s = seed >>> 0 || 1; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
  function el(tag, attrs) { var e = document.createElementNS(NS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); return e; }
  function fillRaster(rect) {
    var x = +rect.getAttribute("x"), y = +rect.getAttribute("y"), w = +rect.getAttribute("width"), h = +rect.getAttribute("height");
    var r = rng(+rect.getAttribute("data-seed") || 1);
    var g = el("g", { "class": "mp-dots-g" });
    if (rect.classList.contains("mp-raster-t")) {        // same tick raster, transposed: neurons along x, time down y
      var cols = Math.max(3, Math.round(w / 3.2)), colW = w / cols;
      for (var ci = 0; ci < cols; ci++) {
        var rt = 0.05 + r() * 0.16;
        for (var py = y + 0.6; py < y + h - 0.8; py += 1.1) {
          if (r() < rt) g.appendChild(el("rect", { x: (x + ci * colW + colW * 0.2).toFixed(1), y: py.toFixed(1), width: (colW * 0.6).toFixed(1), height: 0.8, fill: "#d6d9e2", opacity: (0.55 + r() * 0.45).toFixed(2) }));
        }
      }
      rect.parentNode.insertBefore(g, rect.nextSibling);
      return;
    }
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
    sec.classList.toggle("is-film", mode === "film");     // highlights the matching intuition line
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
