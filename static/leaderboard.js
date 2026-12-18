/* FALCON M2 leaderboard — data from Table 1 of arXiv:2610.02864 (NeuroLens).
   Held-out R² (mean ± std over the 4 held-out days); latency = wall-clock decoding
   time / recording duration. All methods calibrate on 10% of each held-out session,
   (the ensemble and oracle rows of the paper table are omitted). */
(function () {
  "use strict";

  var SETTINGS = [
    { key: "zs",  short: "Zero-shot",             long: "Zero-shot (ZS)",             desc: "The decoder is trained on the held-in days and applied to each held-out day as is. Its calibration slice is not used.",                        calib: { neural: false, beh: false } },
    { key: "fsu", short: "Few-shot unsupervised", long: "Few-shot unsupervised (FSU)", desc: "The decoder adapts to each held-out day from the calibration slice's neural activity only. Its finger-position labels stay hidden.",      calib: { neural: true,  beh: false } },
    { key: "fss", short: "Few-shot supervised",   long: "Few-shot supervised (FSS)",   desc: "The decoder adapts to each held-out day from the calibration slice's neural activity together with its finger-position labels.", calib: { neural: true,  beh: true  } }
  ];
  // Data partition (after Fig. 1 of the FALCON paper, Karpowicz et al., 2024): the recording days split into
  // held-in days, whose data trains the decoder, and later held-out days, each of which releases a small
  // calibration slice (10%) and keeps the rest for evaluation. The three settings differ only in which part
  // of the held-out calibration slice the decoder may use.
  var PARTITION = { heldInDays: "days 1–4", heldOutDays: "days 5–8", calibFrac: 10 };

  // All rows: 10% calibration. (The paper's ensemble and 60%-label oracle entries are omitted.)
  // gf: adaptation is gradient-free (per setting list); ref: { cite, title, venue, url } or null = no associated publication (†).
  var ROWS = [
    { name: "RNN",            group: "main", ref: null,                       zs: [-0.07, 0.23], fsu: null,         fss: null,         lat: "0.01" },
    { name: "Wiener filter",  group: "main", ref: null,                       zs: [0.06, 0.04],  fsu: null,         fss: null,         lat: "0.08" },
    { name: "NoMAD + WF",     group: "main", ref: { cite: "Karpowicz et al., 2025", title: "Stabilizing brain-computer interfaces through alignment of latent dynamics", venue: "Nature Communications", url: "https://www.nature.com/articles/s41467-025-59652-y" },   zs: null,          fsu: [0.20, 0.10], fss: null,         lat: "0.91" },
    { name: "CycleGAN + WF",  group: "main", ref: { cite: "Ma et al., 2023", title: "Using adversarial networks to extend brain computer interface decoding accuracy over time", venue: "eLife", url: "https://elifesciences.org/articles/84296" },          zs: null,          fsu: [0.22, 0.06], fss: null,         lat: "0.09" },
    { name: "SPINT",          group: "main", ref: { cite: "Le et al., 2026", title: "SPINT: Spatial Permutation-Invariant Neural Transformer for Consistent Intracortical Motor Decoding", venue: "NeurIPS 2025", url: "https://arxiv.org/abs/2507.08402" },          zs: null,          fsu: [0.26, 0.13], fss: null,         lat: "0.13", gf: ["fsu"] },
    { name: "PRISM",          group: "main", ref: null,                       zs: null,          fsu: [0.27, 0.13], fss: null,         lat: "0.03" },
    { name: "OMEN",           group: "main", ref: null,                       zs: null,          fsu: null,         fss: [0.41, 0.08], lat: "0.04" },
    { name: "S5 SSM",         group: "main", ref: null,                       zs: null,          fsu: null,         fss: [0.41, 0.11], lat: "0.02" },
    { name: "NDT2 Multi",     group: "main", ref: { cite: "Ye et al., 2023", title: "Neural Data Transformer 2: Multi-context Pretraining for Neural Spiking Activity", venue: "NeurIPS 2023", url: "https://proceedings.neurips.cc/paper_files/paper/2023/hash/fe51de4e7baf52e743b679e3bdba7905-Abstract-Conference.html" },          zs: null,          fsu: null,         fss: [0.43, 0.08], lat: "0.10" },
    { name: "NDT3",           group: "main", ref: { cite: "Ye et al., 2026", title: "A Generalist Intracortical Motor Decoder", venue: "NeurIPS 2025", url: "https://www.biorxiv.org/content/10.1101/2025.02.02.634313v1" },          zs: null,          fsu: null,         fss: [0.48, 0.06], lat: "0.07" },
    { name: "TaskFuse",       group: "main", ref: null,                       zs: null,          fsu: null,         fss: [0.50, 0.11], lat: "0.03" },
    { name: "PAR",            group: "main", ref: null,                       zs: null,          fsu: null,         fss: [0.53, 0.10], lat: "0.32" },
    { name: "NeuroLens",      group: "main", ref: { cite: "ours", title: "NeuroLens: Learning Latent Embeddings of Neural Semantics from Chronic Recordings", venue: "arXiv:2610.02864", url: "https://arxiv.org/abs/2610.02864" },                     zs: [0.16, 0.16],  fsu: [0.44, 0.10], fss: [0.53, 0.08], lat: "0.26–0.30", gf: ["fsu"], ours: true }
  ];

    var DOMAIN = { min: -0.15, max: 0.70 };      // shared across settings so bars are comparable between tabs
  var TICKS = [-0.1, 0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6];

  var root = document.getElementById("falcon-leaderboard");
  if (!root) return;

  var state = { view: "fss" };

  function pct(v) { return ((v - DOMAIN.min) / (DOMAIN.max - DOMAIN.min)) * 100; }
  function fmt(v) { return (v < 0 ? "−" : "") + Math.abs(v).toFixed(2); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function visible(r) { return true; }
  function isGF(r, key) { return !!(r.gf && r.gf.indexOf(key) >= 0); }

  /* ---------- controls ---------- */
  var controls = el("div", "lb-controls");
  var seg = el("div", "lb-seg");
  seg.setAttribute("role", "tablist");
  seg.setAttribute("aria-label", "Adaptation setting");
  var tabs = SETTINGS.map(function (s) { return { key: s.key, label: s.short }; });
  tabs.forEach(function (t) {
    var b = el("button", "lb-tab", t.label);
    b.type = "button";
    b.setAttribute("role", "tab");
    b.dataset.view = t.key;
    b.addEventListener("click", function () { state.view = t.key; render(); });
    seg.appendChild(b);
  });
  controls.appendChild(seg);

  root.appendChild(controls);

  var body = el("div", "lb-body");
  root.appendChild(body);

  /* ---------- tooltip: only for rows with a paper; the title is a link ---------- */
  var tip = el("div", "lb-tip");
  tip.setAttribute("role", "tooltip");
  tip.hidden = true;
  root.appendChild(tip);
  var hideTimer = null, tipRow = null;
  function showTip(target, ref) {
    if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }
    if (tipRow === target && !tip.hidden) return;
    tipRow = target;
    tip.innerHTML = "";
    var a = document.createElement("a");
    a.href = ref.url; a.target = "_blank"; a.rel = "noopener"; a.className = "lb-tip-link"; a.textContent = ref.title;
    tip.appendChild(a);
    tip.appendChild(el("div", "lb-tip-line", ref.venue + (ref.cite === "ours" ? "" : " · " + ref.cite)));
    tip.hidden = false;
    var rr = root.getBoundingClientRect(), tr = target.getBoundingClientRect();
    var left = tr.left - rr.left + 40, top = tr.bottom - rr.top + 2;
    tip.style.left = "0px"; tip.style.top = "0px";
    var tw = tip.offsetWidth;
    if (left + tw > rr.width - 8) left = Math.max(8, rr.width - tw - 8);
    tip.style.left = left + "px";
    tip.style.top = top + "px";
  }
  function scheduleHide() { if (hideTimer) clearTimeout(hideTimer); hideTimer = setTimeout(function () { tip.hidden = true; tipRow = null; }, 180); }
  function hideTip() { if (hideTimer) clearTimeout(hideTimer); hideTimer = null; tip.hidden = true; tipRow = null; }
  tip.addEventListener("mouseenter", function () { if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; } });
  tip.addEventListener("mouseleave", scheduleHide);

  /* ---------- data-partition diagram (one per setting) ---------- */
  function strip(kind, state, text) {
    // kind: neural | beh ; state: on | off | input | scored
    var d = el("div", "lb-pt-strip is-" + kind + " is-" + state);
    if (text) d.appendChild(el("span", "lb-pt-strip-text", text));
    return d;
  }
  function segment(cls, flex, strips) {
    var sg = el("div", "lb-pt-seg " + cls);
    sg.style.flex = flex + " 1 0";
    strips.forEach(function (x) { sg.appendChild(x); });
    return sg;
  }
  function renderPartition(setting) {
    var c = setting.calib, f = PARTITION.calibFrac;
    var wrap = el("div", "lb-pt");
    wrap.setAttribute("role", "img");
    wrap.setAttribute("aria-label", setting.long + ". " + setting.desc + " Held-in " + PARTITION.heldInDays +
      ": neural activity and finger position both train the decoder. Held-out " + PARTITION.heldOutDays + ": the first " + f +
      "% of each day is calibration (" + (c.neural ? (c.beh ? "neural activity and labels used" : "neural activity used, labels hidden") : "not used") +
      "); the remaining " + (100 - f) + "% is evaluation, where neural activity is the input and finger position is scored by R².");

    var head = el("div", "lb-pt-head");
    head.appendChild(el("b", null, setting.long));
    head.appendChild(el("span", null, setting.desc));
    wrap.appendChild(head);

    var grid = el("div", "lb-pt-grid");

    // held-in days: everything trains the decoder, in every setting
    var l1 = el("div", "lb-pt-label");
    l1.appendChild(el("b", null, "Held-in"));
    l1.appendChild(el("small", null, PARTITION.heldInDays));
    grid.appendChild(l1);
    var bar1 = el("div", "lb-pt-bar is-heldin");
    bar1.appendChild(segment("is-train", 100, [strip("neural", "on", "neural activity"), strip("beh", "on", "finger position")]));
    grid.appendChild(bar1);
    var cap1 = el("div", "lb-pt-caps");
    cap1.appendChild(el("span", "lb-pt-cap", "train decoder"));
    grid.appendChild(el("div")); grid.appendChild(cap1);

    // held-out days: calibration slice (setting-dependent) + evaluation
    var l2 = el("div", "lb-pt-label");
    l2.appendChild(el("b", null, "Held-out"));
    l2.appendChild(el("small", null, PARTITION.heldOutDays));
    grid.appendChild(l2);
    var bar2 = el("div", "lb-pt-bar is-heldout");
    bar2.appendChild(segment("is-calib", f, [strip("neural", c.neural ? "on" : "off"), strip("beh", c.beh ? "on" : "off")]));
    bar2.appendChild(segment("is-eval", 100 - f, [strip("neural", "input", "neural activity → decoder"), strip("beh", "scored", "finger position · scored (R²)")]));
    grid.appendChild(bar2);
    var cap2 = el("div", "lb-pt-caps");
    var cc = el("span", "lb-pt-cap is-calib", f + "% calibration · " + (c.neural ? (c.beh ? "adapt with labels" : "adapt, no labels") : "not used"));
    cc.style.left = "0";
    cap2.appendChild(cc);
    var ce = el("span", "lb-pt-cap is-eval", (100 - f) + "% evaluation");
    cap2.appendChild(ce);
    grid.appendChild(el("div")); grid.appendChild(cap2);

    wrap.appendChild(grid);

    var leg = el("div", "lb-pt-legend");
    [["is-neural is-on", "neural activity"], ["is-beh is-on", "finger-position labels"], ["is-neural is-off", "available, not used"], ["is-beh is-scored", "hidden, scored"]].forEach(function (it) {
      var li = el("span", "lb-pt-leg");
      li.appendChild(el("i", "lb-pt-strip " + it[0]));
      li.appendChild(document.createTextNode(it[1]));
      leg.appendChild(li);
    });
    var axis = el("span", "lb-pt-leg is-axis", "time within a day →");
    leg.appendChild(axis);
    wrap.appendChild(leg);
    return wrap;
  }

  /* ---------- ranked bars ---------- */
  function renderBars(key) {
    var setting = SETTINGS.filter(function (s) { return s.key === key; })[0];
    var part = renderPartition(setting);
    body.appendChild(part);

    var rows = ROWS.filter(function (r) { return r[key] && visible(r); })
      .sort(function (a, b) { return (b[key][0] - a[key][0]) || (a[key][1] - b[key][1]); });

    var chart = el("div", "lb-chart");
    chart.setAttribute("role", "list");
    var pending = [];
    var baselines = rows.filter(function (r) { return r.group === "main" && !r.ours; }).map(function (r) { return r[key][0]; });
    var bestBaseline = baselines.length ? Math.max.apply(null, baselines) : null;

    // rank among main-group rows: competition ranking (ties share a rank)
    var rank = 0, seen = 0, prev = null;
    rows.forEach(function (r) {
      var row = el("div", "lb-row" + (r.ours ? " is-ours" : "") + (r.group !== "main" ? " is-ref" : ""));
      row.setAttribute("role", "listitem");
      row.tabIndex = 0;

      var rk = el("div", "lb-rank");
      if (r.group === "main") {
        seen += 1;
        if (prev === null || r[key][0] !== prev) rank = seen;
        prev = r[key][0];
        rk.textContent = String(rank);
      } else {
        rk.textContent = "—";
        rk.classList.add("is-muted");
      }
      row.appendChild(rk);

      var nm = el("div", "lb-name");
      var strong = el("span", "lb-name-text", r.name);
      nm.appendChild(strong);
      if (r.ours) nm.appendChild(el("span", "lb-chip lb-chip-ours", "ours"));
      if (isGF(r, key)) nm.appendChild(el("span", "lb-chip", "gradient-free"));
      row.appendChild(nm);

      var track = el("div", "lb-track");
      TICKS.forEach(function (t) {
        var g = el("div", "lb-grid" + (t === 0 ? " is-zero" : ""));
        g.style.left = pct(t) + "%";
        track.appendChild(g);
      });
      var m = r[key][0], s = r[key][1];
      var band = el("div", "lb-band");
      var b0 = Math.max(0, pct(m - s)), b1 = Math.min(100, pct(m + s));
      band.style.left = b0 + "%";
      band.style.width = (b1 - b0) + "%";
      if (pct(m - s) < 0) band.style.borderRadius = "0 7px 7px 0";
      if (pct(m + s) > 100) band.style.borderRadius = "7px 0 0 7px";
      track.appendChild(band);

      var bar = el("div", "lb-bar");
      var x0 = pct(Math.min(0, m)), x1 = pct(Math.max(0, m));
      if (m < 0) { bar.classList.add("is-neg"); bar.style.right = (100 - x1) + "%"; }
      else bar.style.left = x0 + "%";
      bar.style.width = "0%";
      track.appendChild(bar);
      pending.push({ bar: bar, width: (x1 - x0) + "%" });

      var lab = el("div", "lb-val");
      var bb = el("b", null, fmt(m));
      lab.appendChild(bb);
      lab.appendChild(el("span", "sd", " ± " + s.toFixed(2)));
      if (r.ours && bestBaseline !== null && m - bestBaseline > 0.005) {
        lab.appendChild(el("span", "delta", "+" + (m - bestBaseline).toFixed(2) + " vs. best baseline"));
      }
      row.appendChild(track);
      row.appendChild(lab);
      pending.push({ val: lab });

      row.setAttribute("aria-label", r.name + (r.ours ? " (ours)" : "") + ". " + setting.long + ": R² " + fmt(m) + " ± " + s.toFixed(2) + ". Normalized latency " + r.lat + "." + (r.ref ? " Paper: " + r.ref.title + "." : ""));
      if (r.ref && !r.ours) {
        row.classList.add("has-ref");
        row.addEventListener("mouseenter", function () { showTip(row, r.ref); });
        row.addEventListener("mouseleave", scheduleHide);
        row.addEventListener("focus", function () { showTip(row, r.ref); });
        row.addEventListener("blur", scheduleHide);
        row.addEventListener("click", function (e) { if (e.target.closest && e.target.closest("a")) return; if (tip.hidden || tipRow !== row) showTip(row, r.ref); else hideTip(); });
      }
      chart.appendChild(row);
    });

    // axis
    var axis = el("div", "lb-axis");
    axis.appendChild(el("div", "lb-rank"));
    axis.appendChild(el("div", "lb-name"));
    var at = el("div", "lb-axis-track");
    TICKS.forEach(function (t) {
      var tk = el("span", "lb-tick", fmt(t).replace("0.00", "0"));
      tk.style.left = pct(t) + "%";
      at.appendChild(tk);
    });
    axis.appendChild(at);
    axis.appendChild(el("div", "lb-val"));
    chart.appendChild(axis);
    body.appendChild(chart);
    window.requestAnimationFrame(function () {
      // spread rows a little when the panel is taller than they need (matched-height layout), capped
      var extra = body.clientHeight - chart.offsetHeight - part.offsetHeight - 16;
      if (extra > 0 && rows.length > 1) chart.style.rowGap = Math.min(14, extra / rows.length) + "px";
      window.requestAnimationFrame(function () {
        pending.forEach(function (p, i) {
          if (p.bar) { p.bar.style.transitionDelay = (i * 18) + "ms"; p.bar.style.width = p.width; }
          if (p.val) p.val.classList.add("is-in");
        });
      });
    });
  }

  function render() {
    hideTip();
    body.innerHTML = "";
    Array.prototype.forEach.call(seg.children, function (b) {
      var on = b.dataset.view === state.view;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
    renderBars(state.view);
  }

  render();
})();
