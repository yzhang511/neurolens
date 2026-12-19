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
  // Data partition (FALCON, Karpowicz et al., 2024, §2.1 + appendix A.3.3): M2 has 4 held-in and 4 held-out sessions.
  // Held-in: the released 60% of each session pretrains the decoder (FALCON's held-in evaluation fold is not scored
  // on this page, so it is not drawn). Held-out: first 10% released as calibration, middle 50% private (redacted), last 40%
  // evaluation — the R² in the bars. The three settings differ only in which part of the calibration slice is used.
  var PARTITION = { nHeldIn: 4, nHeldOut: 4, inCalib: 60, outCalib: 10, evalFrac: 40 };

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

  var state = { view: "fsu" };   // few-shot unsupervised is the landing tab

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

  /* ---------- data-partition diagram: the 8 days to scale, two lanes (neural / labels) per day ---------- */
  function lane(kind, state) { return el("i", "lb-pt-lane is-" + kind + " is-" + state); }
  function dayLabel(n) {
    var sp = el("span", "lb-pt-dayname");
    sp.appendChild(el("span", "is-long", "day " + n));
    sp.appendChild(el("span", "is-short", "d" + n));
    return sp;
  }
  // state: on = hatched (pretraining data) · calib = solid (few-shot calibration data) · off = grey hatch (not used)
  function lanes(cls, width, neuralState, behState) {
    var d = el("div", "lb-pt-lanes " + cls);
    d.style.flex = width + " 1 0";
    d.appendChild(lane("neural", neuralState));
    d.appendChild(lane("beh", behState));
    return d;
  }
  function box(cls, width) { var d = el("div", cls); d.style.flex = width + " 1 0"; return d; }
  function renderPartition(setting) {
    var c = setting.calib, P = PARTITION, outRedacted = 100 - P.outCalib - P.evalFrac;
    var wrap = el("div", "lb-pt");
    wrap.setAttribute("role", "img");
    wrap.title = setting.desc;
    wrap.setAttribute("aria-label", setting.long + ". " + setting.desc + " " + P.nHeldIn + " pretraining days: neural activity and behavior train the decoder. " +
      P.nHeldOut + " held-out days: the first " + P.outCalib + "% of each is calibration (" +
      (c.neural ? (c.beh ? "neural activity and behavior used" : "neural activity used, behavior hidden") : "not used") +
      "), the middle " + outRedacted + "% is private, the last " + P.evalFrac + "% is the test span scored by R².");

    var days = el("div", "lb-pt-days");
    var i;
    for (i = 0; i < P.nHeldIn; i++) {
      var d = el("div", "lb-pt-day is-in");
      d.title = "pretraining day " + (i + 1) + " · the released " + P.inCalib + "% of the session trains the decoder";
      d.appendChild(dayLabel(i + 1));
      d.appendChild(lanes("is-pretrain", 100, "on", "on"));
      days.appendChild(d);
    }
    for (i = 0; i < P.nHeldOut; i++) {
      var o = el("div", "lb-pt-day is-out");
      o.title = "held-out day " + (P.nHeldIn + i + 1) + " · first " + P.outCalib + "% calibration · middle " + outRedacted + "% private · last " + P.evalFrac + "% test";
      o.appendChild(dayLabel(P.nHeldIn + i + 1));
      o.appendChild(lanes("is-calib" + ((c.neural || c.beh) ? " is-used" : ""), P.outCalib, c.neural ? "calib" : "off", c.beh ? "calib" : "off"));
      if (i === 0) o.appendChild(el("span", "lb-pt-pct", P.outCalib + "% calibration"));
      o.appendChild(box("lb-pt-redacted", outRedacted));
      o.appendChild(box("lb-pt-eval", P.evalFrac));
      days.appendChild(o);
    }
    wrap.appendChild(days);

    var groups = el("div", "lb-pt-groups");
    var gIn = el("div", "lb-pt-group", "pretrain"); gIn.style.flex = P.nHeldIn + " 1 0";
    var gOut = el("div", "lb-pt-group", "held-out"); gOut.style.flex = P.nHeldOut + " 1 0";
    groups.appendChild(gIn); groups.appendChild(gOut);
    wrap.appendChild(groups);

    var leg = el("div", "lb-pt-legend");
    [["lb-pt-lane is-neural is-on", "neural activity"], ["lb-pt-lane is-beh is-on", "behavior"], ["lb-pt-lane is-pretrain-swatch", "pretraining"], ["lb-pt-lane is-calib-swatch", "calibration"], ["lb-pt-redacted", "private"], ["lb-pt-eval", "test set"]].forEach(function (it) {
      var li = el("span", "lb-pt-leg");
      li.appendChild(el("i", it[0]));
      li.appendChild(document.createTextNode(it[1]));
      leg.appendChild(li);
    });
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
