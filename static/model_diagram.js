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
  var NS = "http://www.w3.org/2000/svg";

  /* ---------- component descriptions (order = reading order of the pipeline) ---------- */
  var PARTS = [
    { id: "overview", label: "Overview", title: "The whole pipeline",
      groups: "all",
      body: "(A) A day-adaptive encoder maps the spike counts of whatever neurons were recorded that day, one time bin at a time, into latent tokens in a space shared across days. An autoregressive predictor, also shared across days, predicts each latent from the ones before it. Training minimises the latent-prediction error plus a SIGReg term that prevents collapse. (B&ndash;C) Inside the encoder, each neuron's identity comes from calibration-trial signatures rather than a fixed ID, so the same cross-attention encoder adapts to populations it has never seen. For multi-unit Utah-array channels (the two options in panel B) the encoder is instead an MLP whose layers are re-scaled and shifted each day by a FiLM adapter generated from calibration statistics." },
    { id: "input", label: "Neural activity", title: "Neural activity",
      groups: ["input"],
      body: "Spike counts <i>x<sub>t</sub></i> of the <i>N<sub>d</sub></i> neurons recorded on day <i>d</i>, binned at about 16.7&nbsp;ms. The population is different every day: neurons appear, disappear and drift, so both <i>N<sub>d</sub></i> and the identities behind the rows change. Each time bin is encoded on its own, which rules out temporal leakage in the encoder and leaves all temporal modelling to the predictor." },
    { id: "calib", label: "Calibration signatures", title: "Calibration-based neuron signatures",
      groups: ["calib"],
      film: { label: "Channel statistics", title: "Calibration-based channel statistics",
        body: "Utah-array channels record mixtures of nearby units, so a per-unit signature is unreliable. Instead, on each day a fixed set of calibration trials yields five summary statistics per channel, averaged over trials. For spike counts these are the firing-rate statistics (mean, standard deviation, Fano factor, coefficient of variation, fraction of active bins); for spiking-band power, which is not count-valued, they describe the distribution's location, spread, skewness, tail weight and magnitude. Each statistic is normalised with constants from the training days so none dominates by scale." },
      body: "Cross-attention is permutation-invariant, so spike counts alone do not say which neuron is which. From <i>K</i> calibration trials sampled on each day, every neuron receives a signature <i>s<sub>n</sub></i>: five firing-rate statistics, a 20-lag autocorrelogram, and 16 lags of population coupling (its correlation with the rest of the population). These are physiological fingerprints rather than learned per-neuron IDs, so they exist for neurons the model has never seen." },
    { id: "identity", label: "Neuron identity", title: "Identity network and region embedding",
      groups: ["identity"],
      film: { label: "FiLM hypernetwork", title: "Day context vector and FiLM hypernetwork",
        body: "A shared MLP maps each channel's five statistics to a channel embedding; the embeddings are averaged within each modality (spike counts, SBP), so the result does not depend on channel order, then concatenated and projected into one day context vector <i>c</i><sup>(d)</sup>. A hypernetwork <i>h</i><sub>ℓ</sub>, shared across days, reads <i>c</i><sup>(d)</sup> and emits a scale <i>γ</i><sub>ℓ</sub> and shift <i>β</i><sub>ℓ</sub> for every encoder layer ℓ: a nonlinear generalisation of the per-day affine recalibration used in prior speech-BCI work. On an unseen day the calibration trials are used only to compute <i>c</i><sup>(d)</sup>; no weights change." },
      body: "A two-layer identity network <i>h<sub>id</sub></i> maps each signature to a neuron embedding <i>e<sub>n</sub></i>. It is concatenated with a learnable embedding <i>r<sub>n</sub></i> of the neuron's brain region, fused by <i>f<sub>fuse</sub></i> into token space, and added to that neuron's spike token. This is how the model tells neurons apart on any day, including days it was never trained on." },
    { id: "encoder", label: "Day-adaptive encoder", title: "Day-adaptive cross-attention encoder",
      groups: ["encoder"],
      film: { label: "FiLM-modulated encoder", title: "MLP encoder with per-day FiLM",
        body: "For multi-unit channels the cross-attention encoder is replaced by an MLP that maps the channel features of each time bin to the latent space. After each linear layer a feature-wise linear modulation applies the day's parameters, <i>h̃</i><sub>ℓ</sub> = (1 + <i>γ</i><sub>ℓ</sub>) ⊙ <i>h</i><sub>ℓ</sub> + <i>β</i><sub>ℓ</sub>, so a day-specific affine correction is inferred for every layer while the layer weights stay shared. This compensates for channel drift rather than re-identifying units, which is what the drift in chronic array recordings looks like." },
      body: "An MLP projector <i>f<sub>proj</sub></i> turns each neuron's spike count into a token <i>u<sub>t,n</sub></i>; adding the per-neuron embedding gives <i>ũ<sub>t,n</sub></i>. <i>M</i> learned query tokens <i>Q</i> cross-attend over the <i>N<sub>d</sub></i> neuron tokens (the keys and values), and a linear projection <i>g</i> yields a fixed-length latent <i>z<sub>t</sub></i>. Because attention pools over a variable-length set, a population of any size maps into the same latent space." },
    { id: "latents", label: "Latent tokens", title: "Neural latent tokens",
      groups: ["latents"],
      body: "One latent <i>z<sub>t</sub></i> per time bin, in a space shared across days: the common coordinates in which each day's population is expressed. These latents are both the targets the predictor learns to forecast and, read out by a linear decoder, the representation used for every downstream task (choice, movement, phonemes, sentence meaning)." },
    { id: "predictor", label: "AR predictor", title: "Shared autoregressive predictor",
      groups: ["predictor"],
      body: "A causal transformer shared across all days adds learned temporal position embeddings to the past context <i>z<sub>1</sub>&hellip;z<sub>t−1</sub></i> and predicts the next latent <i>ẑ<sub>t</sub></i> through a two-layer head <i>f<sub>pred</sub></i>. Each prediction uses only preceding latents. Because one predictor serves every day, it keeps the dynamics that are predictable across days, forming a stable subspace that changing populations are mapped onto." },
    { id: "losses", label: "Training objectives", title: "Latent prediction loss + SIGReg",
      groups: ["losses"],
      body: "<i>L</i> = <i>L<sub>pred</sub></i> + <i>λ</i>&thinsp;<i>L<sub>sigreg</sub></i>. The prediction loss is the mean-squared error between the predicted <i>ẑ<sub>t</sub></i> and the target <i>z<sub>t</sub></i>, so the model predicts in latent space rather than reconstructing spikes and need not model low-level detail. SIGReg (from LeJEPA) matches random one-dimensional projections of the latents to an isotropic Gaussian, which rules out the trivial constant-latent solution (representation collapse)." },
    { id: "adapt", label: "New day", title: "An unseen day, with or without gradients",
      groups: ["calib", "identity", "encoder"],
      film: { label: "New day", title: "An unseen day with drifted channels",
        body: "On a new recording day the model computes the channel statistics from a few calibration trials, forms the day context vector, and lets the frozen hypernetwork generate that day's FiLM parameters: the drifted channels are re-centred and re-scaled into the latent space the predictor already knows, with no parameter updates. For tasks where few-shot adaptation is not enough, such as speech decoding, the whole model including the decoder head is fine-tuned on the new session." },
      body: "On a new recording day the model samples a few calibration trials, computes the signatures, and runs the frozen identity network and encoder: the new population lands in the learned latent space with no parameter updates (gradient-free adaptation). With a little more data, only the read-in layers <i>f<sub>proj</sub></i>, <i>h<sub>id</sub></i> and <i>f<sub>fuse</sub></i> are updated while the cross-attention, region embeddings and predictor stay frozen. Decoding is then a linear readout of the predictor latents." }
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
    pills.forEach(function (b, k) { b.querySelector(".model-step-txt").textContent = txt(PARTS[k], "label"); });
    // hidden-mode groups keep stale hover state otherwise
    groups.forEach(function (g) { g.classList.remove("is-hover"); });
    if (current >= 0) select(current);
  }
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
