/* FALCON M2 leaderboard — data from Table 1 of arXiv:2610.02864 (NeuroLens).
   Held-out R² (mean ± std over the 4 held-out days); latency = wall-clock decoding
   time / recording duration. All methods calibrate on 10% of each held-out session,
   except the oracle reference (60% private labels). */
(function () {
  "use strict";

  var SETTINGS = [
    { key: "zs",  short: "Zero-shot",             long: "Zero-shot (ZS)",             desc: "No held-out calibration data." },
    { key: "fsu", short: "Few-shot unsupervised", long: "Few-shot unsupervised (FSU)", desc: "Calibration neural activity only, no behavioral labels." },
    { key: "fss", short: "Few-shot supervised",   long: "Few-shot supervised (FSS)",   desc: "Calibration neural activity and behavioral labels." }
  ];

  // group: "main" = non-ensemble, 10% calibration; "ensemble"; "oracle" = 60% private labels.
  // gf: adaptation is gradient-free (per setting list); ref: publication, null = no associated publication (†).
  var ROWS = [
    { name: "RNN",            group: "main", ref: null,                       zs: [-0.07, 0.23], fsu: null,         fss: null,         lat: "0.01" },
    { name: "Wiener filter",  group: "main", ref: null,                       zs: [0.06, 0.04],  fsu: null,         fss: null,         lat: "0.08" },
    { name: "NoMAD + WF",     group: "main", ref: "Karpowicz et al., 2025",   zs: null,          fsu: [0.20, 0.10], fss: null,         lat: "0.91" },
    { name: "CycleGAN + WF",  group: "main", ref: "Ma et al., 2023",          zs: null,          fsu: [0.22, 0.06], fss: null,         lat: "0.09" },
    { name: "SPINT",          group: "main", ref: "Le et al., 2026",          zs: null,          fsu: [0.26, 0.13], fss: null,         lat: "0.13", gf: ["fsu"] },
    { name: "PRISM",          group: "main", ref: null,                       zs: null,          fsu: [0.27, 0.13], fss: null,         lat: "0.03" },
    { name: "OMEN",           group: "main", ref: null,                       zs: null,          fsu: null,         fss: [0.41, 0.08], lat: "0.04" },
    { name: "S5 SSM",         group: "main", ref: null,                       zs: null,          fsu: null,         fss: [0.41, 0.11], lat: "0.02" },
    { name: "NDT2 Multi",     group: "main", ref: "Ye et al., 2023",          zs: null,          fsu: null,         fss: [0.43, 0.08], lat: "0.10" },
    { name: "NDT3",           group: "main", ref: "Ye et al., 2026",          zs: null,          fsu: null,         fss: [0.48, 0.06], lat: "0.07" },
    { name: "TaskFuse",       group: "main", ref: null,                       zs: null,          fsu: null,         fss: [0.50, 0.11], lat: "0.03" },
    { name: "PAR",            group: "main", ref: null,                       zs: null,          fsu: null,         fss: [0.53, 0.10], lat: "0.32" },
    { name: "NeuroLens",      group: "main", ref: "ours",                     zs: [0.16, 0.16],  fsu: [0.44, 0.10], fss: [0.53, 0.08], lat: "0.26–0.30", gf: ["fsu"], ours: true },
    { name: "TCN + GRU ensemble", group: "ensemble", ref: null,               zs: null,          fsu: null,         fss: [0.60, 0.07], lat: "0.38" },
    { name: "NDT2 Multi (oracle)", group: "oracle", ref: "Ye et al., 2023",   zs: null,          fsu: null,         fss: [0.58, 0.04], lat: "0.10" }
  ];

  var GROUP_LABEL = { ensemble: "ensemble", oracle: "60% private labels" };
  var DOMAIN = { min: -0.15, max: 0.70 };      // shared across settings so bars are comparable between tabs
  var TICKS = [-0.1, 0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6];

  var root = document.getElementById("falcon-leaderboard");
  if (!root) return;

  var state = { view: "fss", showEnsemble: true, showOracle: true, sortKey: "fss", sortDir: -1 };

  function pct(v) { return ((v - DOMAIN.min) / (DOMAIN.max - DOMAIN.min)) * 100; }
  function fmt(v) { return (v < 0 ? "−" : "") + Math.abs(v).toFixed(2); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function visible(r) {
    if (r.group === "ensemble" && !state.showEnsemble) return false;
    if (r.group === "oracle" && !state.showOracle) return false;
    return true;
  }
  function isGF(r, key) { return !!(r.gf && r.gf.indexOf(key) >= 0); }
  function adaptText(r, key) {
    if (key === "zs") return "no adaptation";
    return isGF(r, key) ? "gradient-free update" : "gradient update on calibration data";
  }
  function calibText(r) {
    return r.group === "oracle" ? "60% of each held-out session (private labels)" : "10% of each held-out session";
  }
  function refText(r) {
    if (r.ours) return "This paper";
    return r.ref ? r.ref : "no associated publication";
  }

  /* ---------- controls ---------- */
  var controls = el("div", "lb-controls");
  var seg = el("div", "lb-seg");
  seg.setAttribute("role", "tablist");
  seg.setAttribute("aria-label", "Adaptation setting");
  var tabs = SETTINGS.map(function (s) { return { key: s.key, label: s.short }; });
  tabs.push({ key: "table", label: "Full table" });
  tabs.forEach(function (t) {
    var b = el("button", "lb-tab", t.label);
    b.type = "button";
    b.setAttribute("role", "tab");
    b.dataset.view = t.key;
    b.addEventListener("click", function () { state.view = t.key; render(); });
    seg.appendChild(b);
  });
  controls.appendChild(seg);

  var toggles = el("div", "lb-toggles");
  function toggle(label, prop) {
    var lab = el("label", "lb-check");
    var cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = state[prop];
    cb.addEventListener("change", function () { state[prop] = cb.checked; render(); });
    lab.appendChild(cb);
    lab.appendChild(document.createTextNode(label));
    return lab;
  }
  toggles.appendChild(toggle("Show ensemble baseline", "showEnsemble"));
  toggles.appendChild(toggle("Show 60%-label oracle", "showOracle"));
  controls.appendChild(toggles);
  root.appendChild(controls);

  var caption = el("p", "lb-caption");
  root.appendChild(caption);

  var body = el("div", "lb-body");
  root.appendChild(body);

  /* ---------- tooltip ---------- */
  var tip = el("div", "lb-tip");
  tip.setAttribute("role", "tooltip");
  tip.hidden = true;
  root.appendChild(tip);
  function showTip(target, lines) {
    tip.innerHTML = "";
    lines.forEach(function (ln, i) {
      var d = el("div", i === 0 ? "lb-tip-title" : "lb-tip-line", ln);
      tip.appendChild(d);
    });
    tip.hidden = false;
    var rr = root.getBoundingClientRect(), tr = target.getBoundingClientRect();
    var left = tr.left - rr.left + 12, top = tr.bottom - rr.top + 6;
    tip.style.left = "0px"; tip.style.top = "0px";
    var tw = tip.offsetWidth;
    if (left + tw > rr.width - 8) left = Math.max(8, rr.width - tw - 8);
    tip.style.left = left + "px";
    tip.style.top = top + "px";
  }
  function hideTip() { tip.hidden = true; }

  /* ---------- ranked bars ---------- */
  function renderBars(key) {
    var setting = SETTINGS.filter(function (s) { return s.key === key; })[0];
    caption.textContent = setting.long + " — " + setting.desc + " Bars show held-out R², whiskers ± std over the 4 held-out days. Rank is among non-ensemble methods with 10% calibration.";

    var rows = ROWS.filter(function (r) { return r[key] && visible(r); })
      .sort(function (a, b) { return (b[key][0] - a[key][0]) || (a[key][1] - b[key][1]); });

    var chart = el("div", "lb-chart");
    chart.setAttribute("role", "list");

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
      if (r.group !== "main") nm.appendChild(el("span", "lb-chip", GROUP_LABEL[r.group]));
      row.appendChild(nm);

      var track = el("div", "lb-track");
      TICKS.forEach(function (t) {
        var g = el("div", "lb-grid" + (t === 0 ? " is-zero" : ""));
        g.style.left = pct(t) + "%";
        track.appendChild(g);
      });
      var m = r[key][0], s = r[key][1];
      var bar = el("div", "lb-bar");
      var x0 = pct(Math.min(0, m)), x1 = pct(Math.max(0, m));
      bar.style.left = x0 + "%";
      bar.style.width = (x1 - x0) + "%";
      if (m < 0) bar.classList.add("is-neg");
      track.appendChild(bar);

      var wh = el("div", "lb-whisker");
      wh.style.left = pct(m - s) + "%";
      wh.style.width = (pct(m + s) - pct(m - s)) + "%";
      track.appendChild(wh);

      var lab = el("div", "lb-val", fmt(m) + " ± " + s.toFixed(2));
      lab.style.left = pct(Math.max(m + s, m)) + "%";
      track.appendChild(lab);
      row.appendChild(track);

      var lines = [
        r.name + (r.ours ? " (ours)" : ""),
        setting.long + ": R² " + fmt(m) + " ± " + s.toFixed(2),
        "Adaptation: " + adaptText(r, key),
        "Calibration: " + calibText(r),
        "Normalized latency: " + r.lat,
        "Reference: " + refText(r)
      ];
      row.setAttribute("aria-label", lines.join(". "));
      row.addEventListener("mouseenter", function () { showTip(row, lines); });
      row.addEventListener("mouseleave", hideTip);
      row.addEventListener("focus", function () { showTip(row, lines); });
      row.addEventListener("blur", hideTip);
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
    var title = el("span", "lb-axis-title", "held-out R²");
    at.appendChild(title);
    axis.appendChild(at);
    chart.appendChild(axis);
    body.appendChild(chart);
  }

  /* ---------- full table ---------- */
  function renderTable() {
    caption.textContent = "All three settings and normalized decoding latency (lower is better; below 1 means faster than real time). Click a column header to sort. “–” means the method was not evaluated in that setting.";
    var cols = [
      { key: "name", label: "Method", num: false },
      { key: "zs",  label: "Zero-shot", num: true },
      { key: "fsu", label: "Few-shot unsup.", num: true },
      { key: "fss", label: "Few-shot sup.", num: true },
      { key: "lat", label: "Latency", num: true }
    ];
    var rows = ROWS.filter(visible).slice();
    var k = state.sortKey, dir = state.sortDir;
    function val(r) {
      if (k === "name") return r.name.toLowerCase();
      if (k === "lat") return parseFloat(r.lat);
      return r[k] ? r[k][0] : null;
    }
    rows.sort(function (a, b) {
      var va = val(a), vb = val(b);
      if (va === null && vb === null) return 0;
      if (va === null) return 1;           // missing values always sink
      if (vb === null) return -1;
      if (va < vb) return -1 * dir;
      if (va > vb) return 1 * dir;
      if (k !== "name" && k !== "lat") return (a[k][1] - b[k][1]); // tie-break: lower std first
      return 0;
    });

    var wrap = el("div", "lb-table-wrap");
    var table = el("table", "lb-table");
    var thead = document.createElement("thead");
    var trh = document.createElement("tr");
    cols.forEach(function (c) {
      var th = document.createElement("th");
      th.scope = "col";
      if (c.num) th.className = "num";
      var b = el("button", "lb-sort", c.label);
      b.type = "button";
      var active = state.sortKey === c.key;
      b.setAttribute("aria-sort", active ? (dir === -1 ? "descending" : "ascending") : "none");
      if (active) b.appendChild(el("span", "lb-sort-arrow", dir === -1 ? "▾" : "▴"));
      b.addEventListener("click", function () {
        if (state.sortKey === c.key) state.sortDir = -state.sortDir;
        else { state.sortKey = c.key; state.sortDir = c.key === "name" || c.key === "lat" ? 1 : -1; }
        render();
      });
      th.appendChild(b);
      trh.appendChild(th);
    });
    thead.appendChild(trh);
    table.appendChild(thead);

    var tbody = document.createElement("tbody");
    rows.forEach(function (r) {
      var tr = document.createElement("tr");
      if (r.ours) tr.className = "is-ours";
      if (r.group !== "main") tr.className += " is-ref";
      var td = document.createElement("td");
      var nm = el("span", "lb-name-text", r.name);
      td.appendChild(nm);
      if (r.ours) td.appendChild(el("span", "lb-chip lb-chip-ours", "ours"));
      if (r.group !== "main") td.appendChild(el("span", "lb-chip", GROUP_LABEL[r.group]));
      td.appendChild(el("span", "lb-ref", r.ours ? "" : (r.ref ? r.ref : "no associated publication")));
      tr.appendChild(td);
      SETTINGS.forEach(function (s) {
        var c = document.createElement("td");
        c.className = "num";
        if (r[s.key]) {
          c.textContent = fmt(r[s.key][0]) + " ± " + r[s.key][1].toFixed(2);
          if (isGF(r, s.key)) c.appendChild(el("span", "lb-gf", "GF"));
        } else {
          c.textContent = "–";
          c.classList.add("is-muted");
        }
        tr.appendChild(c);
      });
      var lt = document.createElement("td");
      lt.className = "num";
      lt.textContent = r.lat;
      tr.appendChild(lt);
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    body.appendChild(wrap);
    body.appendChild(el("p", "lb-foot", "GF = gradient-free update from calibration data; every other adapted entry uses gradient updates. The oracle row calibrates on 60% of each held-out session with private labels; all other rows use 10%."));
  }

  function render() {
    hideTip();
    body.innerHTML = "";
    Array.prototype.forEach.call(seg.children, function (b) {
      var on = b.dataset.view === state.view;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
    if (state.view === "table") renderTable();
    else renderBars(state.view);
  }

  render();
})();
