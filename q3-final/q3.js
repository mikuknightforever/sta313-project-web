/* Q3 prototype v3 — OW assistance duration, Ontario and 15 CMAs.
   v3 = v2 (../archive/q3-prototype_2026-11-28_v2/) merged with extra version A (relief tiles, ../blocks-tiles/) for
   Figure 2a and the unemployment extra version (../unemployment-prototype/) for Figure 5, then the group's review
   changes: card wording, Figure 3 coloured by the Figure 2a classes, Figure 4 removed, Figure 5 re-laid out,
   Step 3 wording. Search "UR:" for the unemployment additions and "V3:" for the review changes.
   Reads the course CSVs and the 2021 CMA boundaries directly; every number in the text is computed here. */
(() => {
  "use strict";
  const STORY = document.body.dataset.story === "regions";
  let reliefProgress = 1, storyMapWidth = null, storyMapLayout = null;
  let storyScene = "map", storyActive = true;
  const DATA = "data/";
  const GEO = "data/";
  // UR: Statistics Canada Table 14-10-0459-01 (three-month moving average, seasonally adjusted), see README.md.
  const UR_FILE = "data/1410045901_databaseLoadingData.csv";
  // OW reports the Ontario side of Ottawa–Gatineau, so Ottawa uses the "Ontario part" series; the others match by CMA code.
  const UR_DGUID = code => (code === "505" ? "2021S050535505" : "2021S0503" + code);
  // Stack order bottom → top: the long-term band sits on the baseline (L3: only the
  // baseline layer of a stack is read on a common scale).
  const BANDS = [
    { key: "moa19", label: "19+ months", css: "var(--d19)" },
    { key: "moa1318", label: "13–18 months", css: "var(--d1318)" },
    { key: "moa512", label: "5–12 months", css: "var(--d512)" },
    { key: "moa04", label: "0–4 months", css: "var(--d04)" },
  ];
  const COVID = [new Date(2020, 2, 1), new Date(2023, 4, 31)]; // dataset definition
  // Map colour: CMA long-term share minus Ontario's, 5 classes (pp). ±2 = neutral band; ±6 ≈ 80th
  // percentile of |difference| across the five preset periods (see Q3_DESIGN.md §4).
  const DIV_VARS = ["--dv0", "--dv1", "--dv2", "--dv3", "--dv4"];
  const DIV_LABELS = ["6+ pp lower", "2–6 pp lower", "Within 2 pp", "2–6 pp higher", "6+ pp higher"];
  const DIV_WORDS = ["much lower than", "lower than", "close to", "higher than", "much higher than"];
  const divIdx = v => { const r = Math.round(v * 10) / 10; return r <= -6 ? 0 : r < -2 ? 1 : r <= 2 ? 2 : r < 6 ? 3 : 4; };
  const SHORT = { "505": "Ottawa", "539": "Niagara", "541": "Kitchener–Waterloo", "580": "Sudbury" };
  const SIZE_REF = [2000, 10000, 100000];
  const PERIOD3 = [["pre", "Before"], ["during", "During"], ["post", "After"]];

  const f1 = d3.format(".1f");
  const pct = v => `${f1(v)}%`;
  const int = v => d3.format(",.0f")(v);
  const pp = v => `${v > 0 ? "+" : v < 0 ? "−" : "±"}${f1(Math.abs(v))} pp`;
  const tip = document.getElementById("tip");
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const cssVar = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const divColor = v => cssVar(DIV_VARS[divIdx(v)]);

  const S = { step: 1, mode: "count", iso: null, period: null, cma: null, sort: "share", hover: null, view: "iso", turn: 0, shape: "boxes" };
  let ONT, CMA, DATES, BY_CMA, NAMES, PERIODS, Q, GEOJ, OUTLINE, FILLED_CELLS, MAP = null;
  let UR, URQ, UR_DATES, UR_QDATES; // UR: monthly series per CMA code, quarter lookup, month list, OW quarters with UR for all CMAs

  // ---------- load ----------
  const row = d => {
    const r = { year: +d.year, month: +d.month, quarter: +d.quarter, covid: d.covid_period, cases: +d.cases };
    BANDS.forEach(b => (r[b.key] = +d[b.key]));
    r.date = new Date(r.year, r.month - 1, 1);
    r.label = `${r.year} Q${r.quarter}`;
    r.share = (r.moa19 / r.cases) * 100;
    if (d.cma) {
      r.cma = d.cma;
      const m = d.cma.match(/^(\d+)\s*-\s*(.+)$/);
      r.code = m[1];
      r.name = m[2].replace(/--/g, "–");
    }
    return r;
  };

  Promise.all([
    d3.csv(DATA + "ont-sa-characteristic-ow-ont.csv", row),
    d3.csv(DATA + "ont-sa-characteristic-ow-cma.csv", row),
    d3.json(GEO + "ont-cma-boundaries.geojson"),
    d3.json(GEO + "ont-province-outline.geojson"),
    d3.csv(UR_FILE),
    d3.json("filled-map.geojson"),
  ]).then(([ont, cma, geo, outline, urRows, filledCells]) => {
    ONT = ont.sort((a, b) => a.date - b.date);
    DATES = ONT.map(d => d.date);
    Q = new Map(ONT.map(d => [d.label, d]));
    const ontBy = new Map(ONT.map(d => [+d.date, d]));
    cma.forEach(d => { d.ont = ontBy.get(+d.date).share; d.dev = d.share - d.ont; });
    CMA = cma;
    BY_CMA = d3.group(cma, d => d.code);
    NAMES = new Map(cma.map(d => [d.code, d.name]));
    // The files follow RFC 7946 (counter-clockwise outer rings); d3-geo is spherical and reads that
    // winding as "everything except the polygon". Rewind each polygon on its own (some MultiPolygons mix
    // windings), reversing any polygon larger than a hemisphere.
    const fix = poly => (d3.geoArea({ type: "Polygon", coordinates: poly }) > 2 * Math.PI ? poly.map(ring => ring.slice().reverse()) : poly);
    const rewind = fc => { fc.features.forEach(f => {
      const g = f.geometry; g.coordinates = g.type === "Polygon" ? fix(g.coordinates) : g.coordinates.map(fix);
    }); return fc; };
    GEOJ = rewind(geo); OUTLINE = rewind(outline);
    FILLED_CELLS = filledCells;
    const missing = [...BY_CMA.keys()].filter(c => !geo.features.some(f => f.properties.cma_code === c));
    if (missing.length) console.error("CMAs without a boundary:", missing);
    // UR: keep only the estimate, seasonally adjusted unemployment rate of the 15 OW CMAs.
    const byDguid = d3.group(urRows.filter(d => d["Labour force characteristics"] === "Unemployment rate" &&
      d.Statistics === "Estimate" && d["Data type"] === "Seasonally adjusted" && d.VALUE !== ""), d => d.DGUID);
    UR = new Map([...BY_CMA.keys()].map(code => [code, (byDguid.get(UR_DGUID(code)) || []).map(d => {
      const [y, m] = d.REF_DATE.split("-").map(Number);
      return { date: new Date(y, m - 1, 1), v: +d.VALUE };
    }).sort((a, b) => a.date - b.date)]));
    const noUR = [...UR].filter(([, s]) => !s.length).map(([c]) => c);
    if (noUR.length) console.error("CMAs without an unemployment series:", noUR);
    // An OW quarter is dated by its last month; that month's three-month moving average covers the same quarter.
    URQ = new Map([...UR].map(([c, s]) => [c, new Map(s.map(d => [+d.date, d.v]))]));
    UR_DATES = UR.get([...UR.keys()][0]).map(d => d.date);
    UR_QDATES = DATES.filter(d => [...URQ.values()].every(m => m.has(+d)));
    const span = id => { const r = ONT.filter(d => d.covid === id); return [r[0].date, r[r.length - 1].date]; };
    const last = DATES[DATES.length - 1];
    PERIODS = [
      { id: "latest", label: "Latest quarter", range: [last, last] },
      { id: "post", label: "After pandemic", range: span("post") },
      { id: "during", label: "Pandemic", range: span("during") },
      { id: "pre", label: "Before pandemic", range: span("pre") },
      { id: "all", label: "All years", range: [DATES[0], last] },
    ];
    S.period = PERIODS[1];
    const topOf = range => periodStats(range).sort((a, b) => b.share - a.share)[0].code;
    S.cma = topOf(S.period.range);
    // Optional URL state (shareable views; also used for screenshots):
    // ?theme=dark&step=2&mode=share&iso=moa19&period=during&cma=535&sort=cases&from=2015Q1&to=2019Q4
    const U = new URLSearchParams(location.search);
    if (U.get("theme")) document.documentElement.dataset.theme = U.get("theme");
    if (U.has("step")) S.step = +U.get("step");
    if (["count", "share"].includes(U.get("mode"))) S.mode = U.get("mode");
    if (BANDS.some(b => b.key === U.get("iso"))) S.iso = U.get("iso");
    const up = PERIODS.find(p => p.id === U.get("period")); if (up) S.period = up;
    const qOf = s => s && Q.get(s.replace(/^(\d{4})\s*Q(\d)$/i, "$1 Q$2"));
    const fq = qOf(U.get("from")), tq = qOf(U.get("to"));
    if (fq && tq && fq.date <= tq.date) S.period = { id: "custom", label: "Custom", range: [fq.date, tq.date] };
    if ((up || (fq && tq)) && !U.has("cma")) S.cma = topOf(S.period.range);
    if (BY_CMA.has(U.get("cma"))) S.cma = U.get("cma");
    if (["share", "cases", "name"].includes(U.get("sort"))) { S.sort = U.get("sort"); document.getElementById("sortSel").value = S.sort; }
    if (U.get("view") === "top") S.view = "top";
    if (/^[0-3]$/.test(U.get("turn") || "")) S.turn = +U.get("turn");
    if (["map", "filled"].includes(U.get("shape"))) S.shape = U.get("shape");
    if (STORY) { S.shape = "filled"; S.view = "iso"; S.cma = null; reliefProgress = 0; }
    buildControls();
    renderAll();
    if (STORY) {
      window.regionStory = {
        relief(value) { reliefProgress = Math.max(0, Math.min(1, value)); renderMap(); applyHighlight(); },
        reset() { S.cma = null; S.hover = null; document.body.classList.remove("has-selection"); hideTip(); applyHighlight(); storyChanged("selection"); },
        getState: storyState,
        setScene(scene) {
          if (!["map", "ranking", "context"].includes(scene) || scene === storyScene) return;
          storyScene = scene; S.hover = null; hideTip(); renderCard(); applyHighlight(); storyChanged("scene");
        },
        setActive(active) {
          active = Boolean(active);
          if (active === storyActive) return;
          storyActive = active;
          if (!active) { S.hover = null; hideTip(); renderCard(); applyHighlight(); }
          storyChanged("active");
        },
        refresh() {
          if (!storyActive) return;
          renderContinuation(); applyHighlight(); storyChanged("geometry");
        },
      };
      document.querySelector("#close-region").onclick = () => window.regionStory.reset();
      let mapWidth = 0;
      new ResizeObserver(debounce(() => {
        const width = document.querySelector(".map-column").clientWidth;
        if (Math.abs(width-mapWidth) < 1) return;
        // The existing SVG scales with its container; rebuilding its geometry here
        // would change the projection and callout layout after the slide finishes.
        mapWidth = width; renderCard();
      }, 120)).observe(document.querySelector(".map-column"));
    }
    document.body.dataset.ready = "1";
    document.dispatchEvent(new Event("q3:ready"));
    let lastW = document.querySelector(".page").clientWidth;
    new ResizeObserver(debounce(() => {
      const w = document.querySelector(".page").clientWidth;
      if (w !== lastW) { lastW = w; renderAll(); }
    }, 120)).observe(document.querySelector(".page"));
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => renderAll());
  }).catch(err => {
    document.getElementById("lead").textContent =
      "Could not load the data files. Serve the repository root over HTTP (see README) and reopen this page.";
    console.error(err);
  });

  // ---------- derived data ----------
  const qLabel = d => ONT.find(o => +o.date === +d).label;
  const PHRASE = { latest: "in the latest quarter", post: "after the pandemic", during: "during the pandemic",
    pre: "before the pandemic", all: "across all years", custom: "in the selected period" };
  const periodText = p => {
    const a = qLabel(p.range[0]), b = qLabel(p.range[1]);
    return a === b ? a : `${a} – ${b}`;
  };
  const periodPhrase = p => `${PHRASE[p.id]} (${periodText(p)})`;
  const periodById = id => PERIODS.find(p => p.id === id);
  // Pooled share for a period: Σ long-term ÷ Σ cases over its quarters (weights quarters by caseload).
  function periodStats([a, b]) {
    const inR = d => d.date >= a && d.date <= b;
    return Array.from(BY_CMA, ([code, rows]) => {
      const r = rows.filter(inR);
      const lt = d3.sum(r, d => d.moa19), all = d3.sum(r, d => d.cases);
      return { code, name: NAMES.get(code), share: (lt / all) * 100, min: d3.min(r, d => d.share),
        max: d3.max(r, d => d.share), avgCases: all / r.length, n: r.length };
    });
  }
  function ontPeriod([a, b]) {
    const r = ONT.filter(d => d.date >= a && d.date <= b);
    return (d3.sum(r, d => d.moa19) / d3.sum(r, d => d.cases)) * 100;
  }
  // Period stats with difference from Ontario and rank (1 = highest share).
  function rankedStats(range) {
    const ont = ontPeriod(range);
    const st = periodStats(range).sort((a, b) => b.share - a.share);
    st.forEach((d, i) => { d.rank = i + 1; d.diff = d.share - ont; d.ont = ont; });
    return st;
  }
  const sorted = st => st.slice().sort(
    S.sort === "name" ? (a, b) => d3.ascending(a.name, b.name)
      : S.sort === "cases" ? (a, b) => b.avgCases - a.avgCases
        : (a, b) => b.share - a.share);
  const shortName = code => SHORT[code] || NAMES.get(code);
  const quartersAbove = code => BY_CMA.get(code).filter(d => d.dev > 0).length;
  function persistence() {
    const sets = PERIOD3.map(([id]) => new Set(rankedStats(periodById(id).range).filter(d => d.diff > 0).map(d => d.code)));
    const aboveAll = [...sets[0]].filter(c => sets[1].has(c) && sets[2].has(c))
      .map(c => ({ code: c, margin: d3.min(PERIOD3, ([id]) => rankedStats(periodById(id).range).find(x => x.code === c).diff) }));
    const below90 = [...BY_CMA.keys()].map(c => ({ code: c, below: DATES.length - quartersAbove(c) }))
      .filter(d => d.below / DATES.length >= 0.9).sort((a, b) => b.below - a.below);
    return { aboveAll, below90 };
  }

  // ---------- UR: unemployment rate, aligned to OW quarters ----------
  const f2 = d3.format(".2f");
  const sgn2 = v => `${v > 0 ? "+" : v < 0 ? "−" : ""}${f2(Math.abs(v))}`;
  const monthFmt = d3.timeFormat("%b %Y");
  // Quarters of a period that have unemployment data (the series starts in 2011 Q1).
  function urOverlap([a, b]) {
    const qs = UR_QDATES.filter(d => d >= a && d <= b);
    const total = DATES.filter(d => d >= a && d <= b).length;
    return qs.length ? { range: [qs[0], qs[qs.length - 1]], n: qs.length, total } : { range: null, n: 0, total };
  }
  function avgRanks(v) { // 1 = smallest; ties share their average rank
    const idx = v.map((_, i) => i).sort((i, j) => v[i] - v[j]), r = new Array(v.length);
    for (let i = 0; i < idx.length;) {
      let j = i; while (j + 1 < idx.length && v[idx[j + 1]] === v[idx[i]]) j++;
      for (let k = i; k <= j; k++) r[idx[k]] = (i + j) / 2 + 1;
      i = j + 1;
    }
    return r;
  }
  function pearson(a, b) {
    const ma = d3.mean(a), mb = d3.mean(b); let s = 0, sa = 0, sb = 0;
    a.forEach((x, i) => { const dx = x - ma, dy = b[i] - mb; s += dx * dy; sa += dx * dx; sb += dy * dy; });
    return s / Math.sqrt(sa * sb);
  }
  const spearman = (a, b) => pearson(avgRanks(a), avgRanks(b));
  // Both measures over the same quarters: average unemployment rate (mean of the quarterly values) and the
  // pooled long-term share; urRank 1 = highest unemployment (ties share the best rank).
  const UR_MEMO = new Map();
  function urStats(range) {
    const key = `${+range[0]}-${+range[1]}`;
    if (UR_MEMO.has(key)) return UR_MEMO.get(key);
    const ov = urOverlap(range);
    let out = { ov, st: null, ont: null, rho: null };
    if (ov.range) {
      const [a, b] = ov.range;
      const st = periodStats(ov.range).map(d => ({ ...d,
        ur: d3.mean(UR_QDATES.filter(q => q >= a && q <= b), q => URQ.get(d.code).get(+q)) }));
      st.forEach(d => { d.urRank = 1 + st.filter(o => o.ur > d.ur).length; d.urTie = st.some(o => o !== d && o.ur === d.ur); });
      out = { ov, st, ont: ontPeriod(ov.range), rho: spearman(st.map(d => d.ur), st.map(d => d.share)) };
    }
    UR_MEMO.set(key, out);
    return out;
  }
  const ovText = ov => periodText({ range: ov.range });
  const ottawaNote = code => (code === "505" ? " Ottawa: Ontario part of Ottawa–Gatineau." : "");

  // ---------- controls ----------
  function buildControls() {
    const steps = [
      { id: 1, label: "1 · 2009–2019", range: ["2009 Q2", "2019 Q4"] },
      { id: 2, label: "2 · 2019–2021", range: ["2019 Q4", "2021 Q3"] },
      { id: 3, label: "3 · 2021–2026", range: ["2021 Q3", ONT[ONT.length - 1].label] },
      { id: 0, label: "Explore all" },
    ];
    S.steps = steps;
    seg("#stepSeg", steps, s => s.label, s => { S.step = s.id; renderStory(); renderF1(); });
    d3.selectAll("#modeSeg button").on("click", function () { S.mode = this.dataset.mode; renderF1(); syncPressed(); });
    seg("#periodSeg", PERIODS, p => p.label, p => { S.period = p; renderRegions(true); });
    d3.select("#sortSel").on("change", function () { S.sort = this.value; renderF3(); applyHighlight(); storyChanged("sort"); });
    d3.select("#tableBtn").on("click", function () {
      const w = document.getElementById("tableWrap"); w.hidden = !w.hidden;
      this.setAttribute("aria-expanded", String(!w.hidden)); this.textContent = w.hidden ? "Show as table" : "Hide table";
      storyChanged("geometry");
    });
    const tb = document.getElementById("themeBtn");
    const dark = () => (document.documentElement.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")) === "dark";
    const lab = () => (tb.textContent = dark() ? "Light theme" : "Dark theme");
    tb.onclick = () => { document.documentElement.dataset.theme = dark() ? "light" : "dark"; lab(); renderAll(); };
    lab();
    // band legend = filter (isolate one band on the baseline)
    const lg = d3.select("#bandLegend");
    lg.selectAll("button.b").data(BANDS.slice().reverse()).join("button").attr("class", "b").attr("type", "button")
      .html(b => `<i style="background:${b.css}"></i>${b.label}`)
      .on("click", (e, b) => { S.iso = S.iso === b.key ? null : b.key; renderF1(); syncPressed(); });
    lg.append("button").attr("class", "reset").attr("type", "button").text("Show all").on("click", () => { S.iso = null; renderF1(); syncPressed(); });
    syncPressed();
  }
  function seg(sel, data, label, click) {
    d3.select(sel).selectAll("button").data(data).join("button").attr("type", "button").text(label)
      .on("click", (e, d) => { click(d); syncPressed(); });
    syncPressed();
  }
  function syncPressed() {
    d3.selectAll("#stepSeg button").attr("aria-pressed", s => String(S.step === s.id));
    d3.selectAll("#modeSeg button").attr("aria-pressed", function () { return String(this.dataset.mode === S.mode); });
    d3.selectAll("#periodSeg button").attr("aria-pressed", p => String(S.period && S.period.id === p.id));
    d3.selectAll("#bandLegend button.b").attr("aria-pressed", b => String(!S.iso || S.iso === b.key));
  }

  // ---------- render orchestration ----------
  function storyState() {
    return { scene: storyScene, active: storyActive,
      period: { id: S.period.id, from: qLabel(S.period.range[0]), to: qLabel(S.period.range[1]) },
      cma: S.cma, hover: S.hover, sort: S.sort, turn: S.turn };
  }
  function storyChanged(reason) {
    if (STORY && window.regionStory) document.dispatchEvent(new CustomEvent("q3:statechange", { detail: { ...storyState(), reason } }));
  }
  function renderContinuation() {
    renderF3(); renderF5(); renderF5Stability();
  }
  function renderAll() {
    if (!ONT) return;
    MAP = null; // rebuild map geometry at the new size / theme
    if (STORY) { renderRegions(false); return; }
    renderLead(); renderStory(); renderF1(); renderRegions(false); renderCards();
  }
  // Period changed (or first render): every Step 2 view follows S.period.
  function renderRegions(animate) {
    syncPressed();
    renderPeriodStrip(); renderMap(animate); renderTakeaway(); renderCard();
    if (!STORY || storyActive) renderContinuation();
    if (!STORY) renderCards();
    applyHighlight();
    storyChanged("period");
  }
  function selectCMA(code) {
    S.cma = code;
    if (STORY) document.body.classList.add("has-selection");
    // UR: Figure 5 is restyled in applyHighlight, not redrawn, so a focused dot keeps keyboard focus.
    if (!STORY) renderF3();
    renderCard(); applyHighlight();
    storyChanged("selection");
  }
  function setHover(code) {
    if (STORY && (storyScene === "map" || !storyActive)) return;
    if (S.hover === code) return;
    S.hover = code;
    renderCard(); applyHighlight();
    storyChanged("hover");
  }
  // Linked highlighting across the blocks, Figure 3 and Figure 5 (classes only; no re-render).
  function applyHighlight() {
    const h = S.hover, s = S.cma;
    if (STORY) d3.selectAll("#f2map .blk").style("opacity", 1);
    d3.selectAll("#f2map .sym").classed("hl", d => d.code === h && h !== s).classed("sel", d => d.code === s);
    d3.selectAll("#f2map .maplbl").classed("hl", d => d.code === h).classed("sel", d => d.code === s);
    d3.selectAll("#f2map .hit").attr("aria-pressed", d => String(d.code === s));
    // outlines of the hovered and selected blocks, drawn above every block (a block in front cannot hide them)
    const ol = new Map(); d3.selectAll("#f2map g.blk").each(function (d) { ol.set(d.code, this.dataset.outline); });
    d3.select("#f2map path.outl.hl").attr("d", h && h !== s && ol.get(h) ? ol.get(h) : null);
    d3.select("#f2map path.outl.sel").attr("d", ol.get(s) || null);
    const rankingRows = d3.selectAll("#f3 g.r").classed("hl", d => d.code === h && h !== s).classed("sel", d => d.code === s)
      .attr("aria-pressed", d => String(d.code === s));
    // Restyle in place so selecting a ranking row keeps its keyboard focus and CMA identity.
    rankingRows.select("line").style("stroke", d => d.code === s ? "var(--sel)" : "var(--other)");
    rankingRows.selectAll("text").attr("class", d => d.code === s ? "lbl-strong" : "lbl");
    rankingRows.select(".f3dot").attr("r", d => d.code === s ? 7.5 : 5.5)
      .style("stroke", d => d.code === s ? "var(--ink)" : "var(--ink2)").style("stroke-width", d => d.code === s ? 2.5 : 1);
    // UR: Figure 5 dots and labels (hit targets live in their own group, so tab order is kept)
    d3.selectAll("#f5a .f5dot").classed("hl", d => d.code === h && h !== s).classed("sel", d => d.code === s)
      .attr("r", d => (d.code === s ? 7 : 5.5)).filter(d => d.code === h || d.code === s).raise();
    d3.selectAll("#f5a .f5lbl").classed("hl", d => d.code === h && h !== s).classed("sel", d => d.code === s);
    d3.selectAll("#f5a .f5hit").attr("aria-pressed", d => String(d.code === s));
  }

  function renderLead() {
    const last = ONT[ONT.length - 1], peak = d3.greatest(ONT, d => d.share);
    const lastC = CMA.filter(d => +d.date === +last.date).sort((a, b) => b.share - a.share);
    document.getElementById("lead").innerHTML =
      `In ${last.label}, <b>${pct(last.share)}</b> of Ontario's OW cases had been open for 19 months or more. ` +
      `The share peaked at <b>${pct(peak.share)}</b> in ${peak.label}. Across the 15 CMAs it ranged from ` +
      `${pct(lastC[lastC.length - 1].share)} (${lastC[lastC.length - 1].name}) to ${pct(lastC[0].share)} (${lastC[0].name}) in ${last.label}; ` +
      `Step 2 checks whether that ranking holds in other periods.`;
  }

  function renderStory() {
    const s = S.steps.find(x => x.id === S.step);
    const el = document.getElementById("stepText");
    if (!s.range) { el.innerHTML = "Explore freely: hover either chart for exact values, switch Figure 1a to shares, or click a duration band to put it on the baseline."; return; }
    const a = Q.get(s.range[0]), b = Q.get(s.range[1]);
    const seg = ONT.filter(d => d.date >= a.date && d.date <= b.date);
    const peak = d3.greatest(ONT, d => d.share), maxLt = d3.greatest(ONT, d => d.moa19);
    if (s.id === 1) {
      el.innerHTML = `<b>${a.label} → ${b.label}: the long-term share rose from ${pct(a.share)} to ${pct(b.share)}</b> (${f1(b.share / a.share)} times as high). ` +
        `Long-term cases went from ${int(a.moa19)} to ${int(b.moa19)}, while the total caseload stayed between ${int(d3.min(seg, d => d.cases))} and ${int(d3.max(seg, d => d.cases))}.`;
    } else if (s.id === 2) {
      el.innerHTML = `<b>${a.label} → ${b.label}: about the same number of long-term cases inside a smaller total.</b> ` +
        `Long-term cases: ${int(a.moa19)} → ${int(b.moa19)}. All OW cases: ${int(a.cases)} → ${int(b.cases)}. ` +
        `So the share rose to <b>${pct(b.share)}</b>${+b.date === +peak.date ? ", the highest in the series" : ""}. These data do not show why the total fell.`;
    } else {
      const lo = d3.least(ONT.filter(d => d.date > a.date), d => d.share);
      el.innerHTML = `<b>${a.label} → ${b.label}: the share fell to ${pct(lo.share)} (${lo.label}), then rose to ${pct(b.share)}.</b> ` +
        `The total grew to ${int(b.cases)} cases and long-term cases reached ${int(b.moa19)}${+b.date === +maxLt.date ? ", the most in the series" : ""}.`;
    }
  }

  // ---------- shared chart helpers ----------
  const W = id => document.getElementById(id).clientWidth;
  const narrow = () => window.innerWidth < 640;
  function svgIn(id, w, h, label) {
    const host = d3.select("#" + id); host.selectAll("*").remove();
    return host.append("svg").attr("width", w).attr("height", h).attr("role", "img").attr("aria-label", label);
  }
  function covidBand(g, x, h, withLabel) {
    g.append("rect").attr("x", x(COVID[0])).attr("width", x(COVID[1]) - x(COVID[0])).attr("y", 0).attr("height", h)
      .style("fill", "var(--covid)");
    if (withLabel) g.append("text").attr("class", "lbl").attr("x", x(COVID[0]) + 4).attr("y", 11).style("font-size", "11px").text("Pandemic");
  }
  function periodBand(g, x, h) { // the same enclosure marks the selected period in every Step 2 view (L4-1)
    g.append("rect").attr("x", x(S.period.range[0])).attr("width", Math.max(2, x(S.period.range[1]) - x(S.period.range[0])))
      .attr("height", h).style("fill", "var(--sel)").style("fill-opacity", .12).style("stroke", "var(--sel)").style("stroke-opacity", .8);
  }
  function timeAxis(g, x, h, every) {
    g.append("g").attr("class", "axis").attr("transform", `translate(0,${h})`)
      .call(d3.axisBottom(x).ticks(d3.timeYear.every(every || (narrow() ? 5 : 2))).tickFormat(d3.timeFormat("%Y")).tickSizeOuter(0));
  }
  function showTip(e, html) {
    tip.innerHTML = html; tip.hidden = false;
    const r = tip.getBoundingClientRect(), pad = 14;
    let x = e.clientX + pad, y = e.clientY + pad;
    if (x + r.width > innerWidth - 8) x = e.clientX - r.width - pad;
    if (y + r.height > innerHeight - 8) y = e.clientY - r.height - pad;
    tip.style.left = Math.max(8, x) + "px"; tip.style.top = Math.max(8, y) + "px";
  }
  const hideTip = () => (tip.hidden = true);
  const tr = (k, v, sw) => `<div class="r"><span>${sw ? `<i style="background:${sw}"></i>` : ""}${k}</span><span>${v}</span></div>`;
  const inCovid = d => d.date >= COVID[0] && d.date <= COVID[1];
  function stepRange() {
    const s = S.steps.find(x => x.id === S.step);
    return s && s.range ? [Q.get(s.range[0]), Q.get(s.range[1])] : null;
  }
  function endLabels(g, items, x0, minGap) {
    items.sort((a, b) => a.y - b.y);
    for (let i = 1; i < items.length; i++) if (items[i].y - items[i - 1].y < minGap) items[i].y = items[i - 1].y + minGap;
    items.forEach(it => g.append("text").attr("class", it.strong ? "lbl-strong" : "lbl").attr("x", x0).attr("y", it.y).attr("dy", "0.32em").text(it.t));
  }

  // ---------- Figure 1a / 1b (Ontario) ----------
  function renderF1() {
    const w = W("f1a"), n = narrow();
    const m = { t: 10, r: n ? 12 : 100, b: 22, l: 52 };
    const iw = w - m.l - m.r;
    const x = d3.scaleTime().domain(d3.extent(DATES)).range([0, iw]);
    const keys = S.iso ? [S.iso] : BANDS.map(b => b.key);
    const val = (d, k) => (S.mode === "share" ? (d[k] / d.cases) * 100 : d[k]);
    const stack = d3.stack().keys(keys).value(val)(ONT);
    const top = S.mode === "share" ? 100 : d3.max(ONT, d => d.cases);
    const h1 = n ? 200 : 230, ih1 = h1 - m.t - m.b;
    const y1 = d3.scaleLinear().domain([0, top]).nice().range([ih1, 0]);
    document.getElementById("f1aTitle").textContent = S.mode === "share"
      ? "Share of OW cases by time on assistance, Ontario (each quarter sums to 100%)"
      : "Number of OW cases by time on assistance, Ontario";

    const svg1 = svgIn("f1a", w, h1, "Stacked area chart of Ontario OW cases by duration band, 2003 to 2026");
    const g1 = svg1.append("g").attr("transform", `translate(${m.l},${m.t})`);
    covidBand(g1, x, ih1, true);
    g1.append("g").attr("class", "grid").call(d3.axisLeft(y1).ticks(5).tickSize(-iw).tickFormat(""));
    const sr = stepRange();
    if (sr) g1.append("rect").attr("x", x(sr[0].date)).attr("width", x(sr[1].date) - x(sr[0].date)).attr("height", ih1)
      .style("fill", "var(--sel)").style("fill-opacity", 0.12).style("stroke", "var(--sel)").style("stroke-opacity", .8);
    const area = d3.area().x(d => x(d.data.date)).y0(d => y1(d[0])).y1(d => y1(d[1]));
    g1.append("g").selectAll("path").data(stack).join("path").attr("d", area)
      .style("fill", s => BANDS.find(b => b.key === s.key).css).style("stroke", "var(--surface)").style("stroke-width", 1);
    g1.append("g").attr("class", "axis").call(d3.axisLeft(y1).ticks(5)
      .tickFormat(S.mode === "share" ? d => d + "%" : d => d === 0 ? "0" : d3.format(",")(d / 1000) + "k").tickSizeOuter(0));
    timeAxis(g1, x, ih1);
    if (!n) {
      const lastI = stack[0].length - 1;
      endLabels(g1, stack.map(s => ({ y: y1((s[lastI][0] + s[lastI][1]) / 2), t: BANDS.find(b => b.key === s.key).label, strong: s.key === "moa19" })), iw + 8, 14);
    }

    // 1b: long-term share line
    const h2 = n ? 150 : 170, ih2 = h2 - m.t - m.b;
    const y2 = d3.scaleLinear().domain([0, 80]).range([ih2, 0]);
    const svg2 = svgIn("f1b", w, h2, "Line chart of the Ontario long-term OW share, 2003 to 2026");
    const g2 = svg2.append("g").attr("transform", `translate(${m.l},${m.t})`);
    covidBand(g2, x, ih2, false);
    g2.append("g").attr("class", "grid").call(d3.axisLeft(y2).ticks(4).tickSize(-iw).tickFormat(""));
    if (sr) g2.append("rect").attr("x", x(sr[0].date)).attr("width", x(sr[1].date) - x(sr[0].date)).attr("height", ih2)
      .style("fill", "var(--sel)").style("fill-opacity", 0.12).style("stroke", "var(--sel)").style("stroke-opacity", .8);
    g2.append("path").datum(ONT).attr("d", d3.line().x(d => x(d.date)).y(d => y2(d.share)))
      .style("fill", "none").style("stroke", "var(--d19)").style("stroke-width", 2);
    g2.append("g").attr("class", "axis").call(d3.axisLeft(y2).ticks(4).tickFormat(d => d + "%").tickSizeOuter(0));
    timeAxis(g2, x, ih2);
    // selective direct labels: step endpoints, or peak + latest when exploring
    const peak = d3.greatest(ONT, d => d.share), last = ONT[ONT.length - 1];
    const pts = sr ? sr : [peak, last];
    pts.forEach((d, i) => {
      g2.append("circle").attr("cx", x(d.date)).attr("cy", y2(d.share)).attr("r", 4)
        .style("fill", "var(--d19)").style("stroke", "var(--surface)").style("stroke-width", 2);
      const right = x(d.date) > iw - 60;
      g2.append("text").attr("class", "ann").attr("x", x(d.date) + (right ? -6 : 6)).attr("y", y2(d.share) - 8)
        .attr("text-anchor", right ? "end" : (i === 0 && sr ? "end" : "start")).text(`${pct(d.share)} · ${d.label}`);
    });

    // linked crosshair across 1a and 1b
    const rule1 = g1.append("line").attr("y1", 0).attr("y2", ih1).style("stroke", "var(--ink2)").style("display", "none");
    const rule2 = g2.append("line").attr("y1", 0).attr("y2", ih2).style("stroke", "var(--ink2)").style("display", "none");
    const dot2 = g2.append("circle").attr("r", 4).style("fill", "var(--d19)").style("stroke", "var(--surface)").style("stroke-width", 2).style("display", "none");
    const bis = d3.bisector(d => d.date).center;
    const move = function (e) {
      const d = ONT[bis(ONT, x.invert(d3.pointer(e, this)[0]))];
      const xp = x(d.date);
      rule1.attr("x1", xp).attr("x2", xp).style("display", null);
      rule2.attr("x1", xp).attr("x2", xp).style("display", null);
      dot2.attr("cx", xp).attr("cy", y2(d.share)).style("display", null);
      showTip(e, `<div class="t">${d.label}${inCovid(d) ? " · pandemic period" : ""}</div>` +
        BANDS.map(b => tr(b.label, `${int(d[b.key])} (${pct(d[b.key] / d.cases * 100)})`, b.css)).join("") +
        tr("All OW cases", int(d.cases)) + `<div class="m">Long-term share = 19+ months ÷ all cases</div>`);
    };
    const leave = () => { rule1.style("display", "none"); rule2.style("display", "none"); dot2.style("display", "none"); hideTip(); };
    [[g1, ih1], [g2, ih2]].forEach(([g, ih]) => g.append("rect").attr("width", iw).attr("height", ih)
      .style("fill", "transparent").on("pointermove", move).on("pointerleave", leave));
  }

  // ---------- Step 2 period selector (presets + brushable Ontario strip) ----------
  function renderPeriodStrip() {
    const n = S.period.range ? DATES.filter(d => d >= S.period.range[0] && d <= S.period.range[1]).length : 0;
    document.getElementById("periodNow").textContent = `Selected: ${periodText(S.period)} · ${n} quarter${n === 1 ? "" : "s"}`;
    const w = W("periodStrip"), m = { t: 14, r: 8, b: 20, l: 8 }, h = 70, ih = h - m.t - m.b, iw = w - m.l - m.r;
    const x = d3.scaleBand().domain(DATES.map(d => +d)).range([0, iw]).paddingInner(0);
    const xc = d => x(+d) + x.bandwidth() / 2;
    const y = d3.scaleLinear().domain([0, 80]).range([ih, 0]);
    const svg = svgIn("periodStrip", w, h, "Ontario long-term share timeline; drag to choose a period");
    const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
    const c0 = x(+DATES.find(d => d >= COVID[0])), c1 = x(+DATES.filter(d => d <= COVID[1]).pop()) + x.bandwidth();
    g.append("rect").attr("x", c0).attr("width", c1 - c0).attr("height", ih).style("fill", "var(--covid)");
    g.append("text").attr("class", "lbl").attr("x", c0 + 3).attr("y", -3).style("font-size", "11px").text("Pandemic");
    g.append("path").datum(ONT).attr("d", d3.area().x(d => xc(d.date)).y0(y(0)).y1(d => y(d.share))).style("fill", "var(--d19)").style("opacity", .2);
    g.append("path").datum(ONT).attr("d", d3.line().x(d => xc(d.date)).y(d => y(d.share))).style("fill", "none").style("stroke", "var(--d19)").style("stroke-width", 1.4);
    const every = w < 520 ? 5 : 2;
    g.append("g").attr("class", "axis").attr("transform", `translate(0,${ih})`)
      .call(d3.axisBottom(x).tickValues(DATES.filter(d => d.getMonth() === 2 && (d.getFullYear() - 2003) % every === 0).map(d => +d))
        .tickFormat(d => new Date(d).getFullYear()).tickSizeOuter(0));
    const snap = ([p0, p1]) => { const c = DATES.filter(d => xc(d) >= p0 && xc(d) <= p1); return c.length ? [c[0], c[c.length - 1]] : null; };
    const brush = d3.brushX().extent([[0, 0], [iw, ih]]).on("end", e => {
      if (!e.sourceEvent || !e.selection) return;
      const r = snap(e.selection);
      if (!r) return;
      const preset = PERIODS.find(p => +p.range[0] === +r[0] && +p.range[1] === +r[1]);
      S.period = preset || { id: "custom", label: "Custom", range: r };
      renderRegions(true);
    });
    const bg = g.append("g").attr("class", "brush").call(brush);
    bg.call(brush.move, [x(+S.period.range[0]), x(+S.period.range[1]) + x.bandwidth()]);
    bg.selectAll(".selection").style("fill", "var(--sel)").style("fill-opacity", .14).style("stroke", "var(--sel)");
  }

  // ---------- Figure 2a: isometric blocks (block versions; geometry in assets/iso-blocks.js) ----------
  // A · relief tiles  (body[data-layout="tiles"]): equal tiles in rough map positions; the plate is Ontario's level;
  //     height = long-term share minus Ontario's (raised = higher, sunk into the plate = lower); top colour = the same
  //     difference in the five map classes (redundant, so the colour key of v2 still applies).
  // B · block treemap (body[data-layout="treemap"]): footprint = average OW cases in the period (area-true, as v2's
  //     circles); height = long-term share from 0; dashed line on each block = Ontario's share; top colour = difference.
  //     Footprint × height = average cases × share = average number of long-term cases (Σ long-term ÷ quarters).
  // Shape switch (both): "Map" draws each CMA as its 2021 Census boundary instead, on a north-up tilted view (as Part 2's
  //     version K / N), with the same height and colour; the footprint then shows location only.
  const LAYOUT = document.body.dataset.layout === "treemap" ? "treemap" : "tiles", REL = LAYOUT === "tiles";
  const VIEWS = [{ id: "iso", label: "3D" }, { id: "top", label: "Top view" }];
  const SHAPES = [{ id: "boxes", label: REL ? "Tiles" : "Treemap" }, { id: "map", label: "Map" }, { id: "filled", label: "Filled map" }];
  const grounds = new Map();                  // map geometry, cached by shape
  const DIFF_MAX = 20;                         // relief scale: ±20 pp (largest single-quarter difference: 16.3 pp)
  let SHARE_MAX = null;                        // treemap scale: 0 – highest quarterly CMA share, rounded up to 10
  const SLAB = 5;                              // base slab (px) under each location group (treemap)
  function blockControls() {
    if (document.querySelector("#viewSeg button")) return;
    d3.select("#viewSeg").selectAll("button").data(VIEWS).join("button").attr("type", "button").text(d => d.label)
      .on("click", (e, d) => { S.view = d.id; syncView(); renderMap(); renderMapLegend(); applyHighlight(); });
    d3.select("#turnBtn").on("click", () => { S.turn = (S.turn + 1) % 4; renderMap(); applyHighlight(); storyChanged("turn"); });
    d3.select("#shapeSeg").selectAll("button").data(SHAPES).join("button").attr("type", "button").text(d => d.label)
      .on("click", (e, d) => { S.shape = d.id; syncView(); renderMap(); applyHighlight(); });
    syncView();
  }
  const syncView = () => { d3.selectAll("#viewSeg button").attr("aria-pressed", d => String(d.id === S.view)); d3.selectAll("#shapeSeg button").attr("aria-pressed", d => String(d.id === S.shape)); };
  function declutter(nodes, pad = 1) {
    const kept = [];
    nodes.forEach(n => { const b = n.getBBox(), box = { x0: b.x - pad, x1: b.x + b.width + pad, y0: b.y - pad, y1: b.y + b.height + pad };
      if (kept.some(k => box.x0 < k.x1 && box.x1 > k.x0 && box.y0 < k.y1 && box.y1 > k.y0)) n.style.display = "none"; else kept.push(box); });
  }
  const poly = pts => "M" + pts.map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("L") + "Z";

  function renderMap() {
    document.querySelector("#fig2 .map-grid").classList.toggle("filled-layout", S.shape === "filled");
    blockControls();
    if (S.shape !== "boxes") return renderMapShapes();
    const w = W("f2map"), n = w < 560, top = S.view === "top", pad = 10;
    if (SHARE_MAX === null) SHARE_MAX = Math.ceil(d3.max(CMA, d => d.share) / 10) * 10;
    const st = rankedStats(S.period.range), by = new Map(st.map(d => [d.code, d])), ids = st.map(d => d.code);
    const base = REL ? Iso.tiles(ids) : Iso.treemap(id => by.get(id).avgCases, 1.6, 1);
    if (REL) {
      const ottawa = base.boxes.find(b => b.id === "505");
      ottawa.u0 -= 1;
      ottawa.u1 -= 1;
      base.W = Math.ceil(d3.max(base.boxes, b => b.u1));
    }
    const T = Iso.turn(base.boxes, S.turn, base.W, base.H), TG = base.groups ? Iso.turn(base.groups, S.turn, base.W, base.H).list : [];
    const k0 = (w - 2 * pad) / ((T.W + T.H) * Iso.C30), zfull = top ? 0 : (REL ? 0.9 : 0.24) * k0, RB = REL || top ? 0 : 74; // RB: scale band above a treemap
    const kz = zfull / (REL ? DIFF_MAX : SHARE_MAX), z0 = !REL && !top ? SLAB : 0;
    const F = Iso.fit(T.W, T.H, w, zfull + 18 + RB, pad, top), P = F.P;
    const host = d3.select("#f2map"); host.selectAll("*").remove();
    const per = periodPhrase(S.period);
    const svg = host.append("svg").attr("width", w).attr("height", F.h).attr("role", "group").attr("aria-label", REL
      ? "Relief tiles: one block per CMA in rough map positions. The plate is Ontario's long-term share; blocks rise above it or sink into it by the CMA's difference from Ontario."
      : "Block treemap of the 15 CMAs: footprint = average OW cases, height = long-term share, dashed line = Ontario's share, colour = difference from Ontario.");
    const plate = top ? [P(0, 0), P(T.W, 0), P(T.W, T.H), P(0, T.H)] : [P(0, 0, 0), P(T.W, 0, 0), P(T.W, T.H, 0), P(0, T.H, 0)];
    svg.append("path").attr("class", "plate").attr("d", poly(plate));
    const slabs = svg.append("g").attr("class", "slabs");
    Iso.order(TG).forEach(g => { const f = Iso.faces(g, 0, z0, F), s = slabs.append("g").attr("class", "slab");
      if (f.left) s.append("path").attr("class", "slab-l").attr("d", f.left); if (f.right) s.append("path").attr("class", "slab-r").attr("d", f.right); s.append("path").attr("class", "slab-t").attr("d", f.top); });
    // relief: pits (lower than Ontario) first, each clipped to its opening in the plate; then raised blocks back to front
    const nodes = T.list.map(b => ({ ...b, code: b.id, ...by.get(b.id) }));
    const pits = REL && !top ? nodes.filter(d => d.diff < 0) : [], raised = Iso.order(nodes.filter(d => !pits.includes(d)));
    const defs = svg.append("defs"), gb = svg.append("g").attr("class", "blocks");
    const draw = (sel, d) => {
      const g = sel.append("g").attr("class", "blk hit").datum(d).attr("data-code", d.code).attr("data-name", d.name), col = divColor(d.diff);
      const zTop = REL ? (top ? 0 : d.diff * kz) : z0 + d.share * kz, hpx = REL ? d.diff * kz : d.share * kz;
      let outline;
      if (REL && !top && d.diff < 0) {           // a pit: floor at −depth, the two far walls, clipped to the opening
        const b = d, dz = -zTop, open = poly([P(b.u0, b.v0, 0), P(b.u1, b.v0, 0), P(b.u1, b.v1, 0), P(b.u0, b.v1, 0)]), cid = `pit${d.code}`;
        defs.append("clipPath").attr("id", cid).append("path").attr("d", open);
        const pg = g.append("g").attr("clip-path", `url(#${cid})`);
        pg.append("path").attr("class", "sym").attr("d", poly([P(b.u0, b.v0, -dz), P(b.u1, b.v0, -dz), P(b.u1, b.v1, -dz), P(b.u0, b.v1, -dz)])).style("fill", col);
        pg.append("path").attr("class", "wall").attr("d", poly([P(b.u0, b.v0, -dz), P(b.u0, b.v1, -dz), P(b.u0, b.v1, 0), P(b.u0, b.v0, 0)])).style("fill", Iso.shade(col, 0.45));
        pg.append("path").attr("class", "wall").attr("d", poly([P(b.u0, b.v0, -dz), P(b.u1, b.v0, -dz), P(b.u1, b.v0, 0), P(b.u0, b.v0, 0)])).style("fill", Iso.shade(col, 0.9));
        g.append("path").attr("class", "rim").attr("d", open);
        outline = open;
      } else {
        const f = Iso.faces(d, z0, zTop, F);
        if (f.left) g.append("path").attr("class", "wall").attr("d", f.left).style("fill", Iso.shade(col, 0.9));
        if (f.right) g.append("path").attr("class", "wall").attr("d", f.right).style("fill", Iso.shade(col, 0.45));
        g.append("path").attr("class", "sym").attr("d", f.top).style("fill", col);
        outline = f.top;
        if (!REL && !top) {                      // Ontario's share as a dashed line around the block (or a lid above it)
          const zo = z0 + d.ont * kz;
          g.append("path").attr("class", "ring").attr("d", d.share >= d.ont ? Iso.ring(d, zo, F) : Iso.faces(d, zo, zo, F).top);
        }
      }
      g.attr("data-outline", outline);
      g.select("path.sym").attr("data-code", d.code).attr("data-share", f1(d.share)).attr("data-diff", pp(d.diff)).attr("data-c", divIdx(d.diff))
        .attr("data-z", hpx.toFixed(2)).attr("data-a", Iso.area(d).toFixed(6)).attr("data-w", Math.round(d.avgCases)).attr("data-ont", f1(d.ont))
        .attr("data-pit", REL && !top && d.diff < 0 ? 1 : 0);
      d.lx = Iso.centre(d, REL ? Math.max(0, zTop) : zTop, F);
    };
    pits.forEach(d => draw(gb, d)); raised.forEach(d => draw(gb, d));
    svg.append("path").attr("class", "outl hl"); svg.append("path").attr("class", "outl sel");
    // group names (treemap): outside the front edge each strip reaches
    const glab = svg.append("g").attr("class", "glabels").selectAll("text").data(TG).join("text").attr("class", "glbl").each(function (g) {
      const fullV = g.v1 - g.v0 > 0.8 * T.H, len = (fullV ? g.u1 - g.u0 : g.v1 - g.v0) * F.k;
      const [x, y] = top ? P((g.u0 + g.u1) / 2, g.v1) : fullV ? P((g.u0 + g.u1) / 2, g.v1, 0) : P(g.u1, (g.v0 + g.v1) / 2, 0);
      d3.select(this).attr("x", top ? x : x + (fullV ? -8 : 8)).attr("y", y + (top ? 14 : 17)).attr("text-anchor", top ? "middle" : fullV ? "end" : "start").text(len > 190 && !n ? g.label : g.short);
      const bb = this.getBBox(), dx = bb.x < 2 ? 2 - bb.x : bb.x + bb.width > w - 2 ? w - 2 - bb.x - bb.width : 0;
      if (dx) d3.select(this).attr("x", +d3.select(this).attr("x") + dx); });
    declutter(glab.nodes().sort((p, q) => { const a = d3.select(p).datum(), b = d3.select(q).datum(); return (b.u1 - b.u0 + b.v1 - b.v0) - (a.u1 - a.u0 + a.v1 - a.v0); }), 2);
    // scale (isometric only), in the empty corner at the top left, and a north arrow
    if (!top) {
      const rg = svg.append("g").attr("class", "ruler"), x0 = pad + 4, rs = REL ? 0.26 : 0.06;
      const mini = (cx, yb) => ({ P: (u, v, z = 0) => [cx + (u - v) * Iso.C30 * k0 + rs * Iso.C30 * k0, yb + (u + v) * Iso.S30 * k0 - z], top: false });
      rg.append("text").attr("class", "lbl").attr("x", x0).attr("y", pad + 10).style("font-size", "11px").text(REL ? "Height = difference from Ontario" : "Height = long-term share");
      const refs = REL ? [10, -10] : [20, 40], yb = REL ? pad + 0.5 * zfull + 26 : pad + 26 + 40 * kz, step = rs * k0 * 2 * Iso.C30 + 18;
      refs.forEach((v, i) => {
        const R = mini(x0 + i * step, yb), b = { u0: 0, u1: rs, v0: 0, v1: rs };
        if (v >= 0) { const f = Iso.faces(b, 0, v * kz, R); rg.append("path").attr("class", "rwall-l").attr("d", f.left); rg.append("path").attr("class", "rwall-r").attr("d", f.right); rg.append("path").attr("class", "rtop").attr("d", f.top);
          const [tx, ty] = Iso.centre(b, v * kz, R); rg.append("text").attr("class", "lbl").attr("x", tx).attr("y", ty - 5).attr("text-anchor", "middle").style("font-size", "10.5px").text(REL ? `+${v} pp` : `${v}%`); }
        else { const d = -v * kz, RP = R.P, open = poly([RP(0, 0), RP(rs, 0), RP(rs, rs), RP(0, rs)]), cid = "rpit";
          rg.append("path").attr("class", "rplate").attr("d", poly([RP(-0.08, -0.08), RP(rs + 0.08, -0.08), RP(rs + 0.08, rs + 0.08), RP(-0.08, rs + 0.08)]));
          defs.append("clipPath").attr("id", cid).append("path").attr("d", open);
          const pg = rg.append("g").attr("clip-path", `url(#${cid})`);
          pg.append("path").attr("class", "rtop").attr("d", poly([RP(0, 0, -d), RP(rs, 0, -d), RP(rs, rs, -d), RP(0, rs, -d)]));
          pg.append("path").attr("class", "rwall-r").attr("d", poly([RP(0, 0, -d), RP(0, rs, -d), RP(0, rs, 0), RP(0, 0, 0)]));
          pg.append("path").attr("class", "rwall-l").attr("d", poly([RP(0, 0, -d), RP(rs, 0, -d), RP(rs, 0, 0), RP(0, 0, 0)]));
          const [tx, ty] = RP(rs / 2, rs / 2, 0); rg.append("text").attr("class", "lbl").attr("x", tx).attr("y", ty + rs * k0 * 0.5 + 14).attr("text-anchor", "middle").style("font-size", "10.5px").text(`−${-v} pp`); }
      });
      if (!REL) rg.append("text").attr("class", "lbl").attr("x", x0 + 2 * step + 6).attr("y", yb - 6).style("font-size", "10.5px").text("- - - Ontario's share, on every block");
      const [nx, ny] = Iso.north(S.turn, base.W, base.H, F), cxn = REL ? x0 + 14 : x0 + 2 * step + 240, cyn = REL ? yb + rs * k0 + 52 : pad + RB / 2;
      const ng = svg.append("g").attr("class", "northa");
      ng.append("line").attr("x1", cxn - nx * 10).attr("y1", cyn - ny * 10).attr("x2", cxn + nx * 12).attr("y2", cyn + ny * 12);
      ng.append("path").attr("d", `M${cxn + nx * 16},${cyn + ny * 16}L${cxn + nx * 8 - ny * 4},${cyn + ny * 8 + nx * 4}L${cxn + nx * 8 + ny * 4},${cyn + ny * 8 - nx * 4}Z`);
      ng.append("text").attr("class", "lbl").attr("x", cxn + nx * 24).attr("y", cyn + ny * 24).attr("dy", "0.35em").attr("text-anchor", "middle").style("font-size", "11px").text("N");
    }
    // labels: name + value on each top; selected and hovered first, then larger tops
    const lab = svg.append("g").attr("class", "labels").selectAll("text").data(nodes.slice().sort((a, b) => (b.code === S.cma) - (a.code === S.cma) || Iso.area(b) - Iso.area(a) || a.code.localeCompare(b.code)))
      .join("text").attr("class", "maplbl").attr("text-anchor", "middle").attr("x", d => d.lx[0]).attr("y", d => d.lx[1]).style("font-size", (n ? 10.5 : 11) + "px");
    lab.append("tspan").attr("x", d => d.lx[0]).attr("dy", "-0.2em").text(d => shortName(d.code));
    lab.append("tspan").attr("class", "v").attr("x", d => d.lx[0]).attr("dy", "1.15em").text(d => (REL ? pp(d.diff) : pct(d.share)));
    declutter([...svg.selectAll(".ruler text, .northa text").nodes(), ...lab.nodes()], 1); // scale and arrow labels win
    wire(gb, per);
    document.getElementById("f2Period").textContent = per;
    renderMapLegend();
  }
  // interaction (as v2's circles): hover / focus previews in Figure 2b, click / Enter selects
  function wire(gb, per) {
    gb.selectAll("g.blk").attr("tabindex", 0).attr("role", "button")
      .on("pointerenter", (e, d) => setHover(d.code)).on("pointerleave", () => setHover(null))
      .on("focus", (e, d) => setHover(d.code)).on("blur", () => setHover(null))
      .on("click", (e, d) => selectCMA(d.code))
      .on("keydown", (e, d) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); selectCMA(d.code); } })
      .attr("aria-label", d => `${d.name}: long-term share ${pct(d.share)}, ${pp(d.diff)} ${d.diff >= 0 ? "above" : "below"} Ontario ${per}; rank ${d.rank} of 15; average ${int(d.avgCases)} OW cases.`);
  }

  // ---- Shape = Map: the CMAs' own boundaries, north up, tilted (parallel view) ----
  function cube(g, cx, yb, s, z, c) {         // reference block in the same tilted view
    const yf = yb + s * c;
    g.append("path").attr("class", "rwall-l").attr("d", poly([[cx, yf], [cx + s, yf], [cx + s, yf - z], [cx, yf - z]]));
    g.append("path").attr("class", "rtop").attr("d", poly([[cx, yb - z], [cx + s, yb - z], [cx + s, yf - z], [cx, yf - z]]));
    return [cx + s / 2, yb - z - 5];
  }
  function pitCube(g, defs, cx, yb, s, d, c) { // reference hole (a lower value) in a small plate
    const yf = yb + s * c;
    g.append("path").attr("class", "rplate").attr("d", poly([[cx - 6, yb - 4], [cx + s + 6, yb - 4], [cx + s + 6, yf + 4], [cx - 6, yf + 4]]));
    defs.append("clipPath").attr("id", "rpitm").append("path").attr("d", poly([[cx, yb], [cx + s, yb], [cx + s, yf], [cx, yf]]));
    const pg = g.append("g").attr("clip-path", "url(#rpitm)");
    pg.append("path").attr("class", "rtop").attr("d", poly([[cx, yb + d], [cx + s, yb + d], [cx + s, yf + d], [cx, yf + d]]));
    pg.append("path").attr("class", "rwall-l").attr("d", poly([[cx, yb], [cx + s, yb], [cx + s, yb + d], [cx, yb + d]]));
    return [cx + s / 2, yf + 17];
  }
  function renderMapShapes() {
    if (STORY && storyMapWidth === null) storyMapWidth = W("f2map");
    const w = STORY ? storyMapWidth : W("f2map"), n = w < 560, top = S.view === "top", pad = 10;
    if (SHARE_MAX === null) SHARE_MAX = Math.ceil(d3.max(CMA, d => d.share) / 10) * 10;
    const st = rankedStats(S.period.range), by = new Map(st.map(d => [d.code, d]));
    const filled = S.shape === "filled";
    if (!grounds.has(S.shape)) {
      grounds.set(S.shape, Iso.mapGround(GEOJ.features, st.map(d => d.code), 1000,
        filled ? { cells: FILLED_CELLS } : null));
    }
    const GM = grounds.get(S.shape);
    const T = Iso.turnShapes(GM, S.turn), zfull = top ? 0 : (REL ? 0.11 : 0.15) * (w - 2 * pad), kz = zfull / (REL ? DIFF_MAX : SHARE_MAX);
    const RB = top ? 0 : 48 + (REL ? 10 : 40) * kz;
    const F = Iso.oblique(T.W, T.H, w, zfull + 18 + RB, pad, filled ? 0.9 : 0.62, top);
    if (STORY && reliefProgress < 1) {
      const flat = Iso.oblique(T.W, T.H, w, 0, pad, 1, true), project = F.P, t = reliefProgress;
      F.P = (x, y, z = 0) => { const a = flat.P(x, y), b = project(x, y, z); return [a[0] + (b[0]-a[0])*t, a[1] + (b[1]-a[1])*t]; };
      F.h = flat.h + (F.h-flat.h)*t;
    }
    const P = F.P, per = periodPhrase(S.period);
    const host = d3.select("#f2map"); host.selectAll("*").remove();
    const svg = host.append("svg").attr("width", w).attr("height", F.h).attr("role", "group").attr("aria-label", filled
      ? "Ontario land divided into 14 illustrative areas labelled by CMA, with a separate Thunder Bay inset. Values describe the named CMAs only."
      : REL
      ? "Relief map of the 15 CMAs, tilted, north up: each CMA rises above or sinks into the land by its difference from Ontario's long-term share."
      : "Map of the 15 CMAs, tilted, north up: each CMA raised to its long-term share, a dashed line at Ontario's share, colour = difference from Ontario.");
    const defs = svg.append("defs");
    if (!filled) {
      defs.append("clipPath").attr("id", "mclip").append("rect").attr("width", w).attr("height", F.h);
      svg.append("path").attr("class", "plate").attr("clip-path", "url(#mclip)").attr("d", Iso.landPath(OUTLINE, GM, S.turn, F));
    }
    const b = T.tbBox; svg.append("path").attr("class", "tbbox").attr("d", poly([P(b.x, b.y), P(b.x + b.w, b.y), P(b.x + b.w, b.y + b.h), P(b.x, b.y + b.h)]));
    const [tlx, tly] = P(b.x + 4, b.y + b.h); svg.append("text").attr("class", "lbl tblbl").attr("x", tlx).attr("y", tly - 4).style("font-size", "10px").text("Thunder Bay (not to position)");
    const nodes = T.shapes.map(s => ({ ...s, code: s.id, ...by.get(s.id) }));
    if (filled && !top) {
      // Fill the visible ground between displaced surfaces in the tilted view.
      svg.append("g").attr("class", "map-ground").attr("pointer-events", "none").attr("aria-hidden", "true")
        .selectAll("path").data(nodes.filter(d => !d.tb)).join("path")
        .attr("d", d => Iso.lid(d, 0, F)).attr("fill", d => Iso.shade(divColor(d.diff), 0.55));
    }
    const pits = REL && !top ? nodes.filter(d => d.diff < 0) : [], raised = nodes.filter(d => !pits.includes(d));
    const gb = svg.append("g").attr("class", "blocks");
    const draw = d => {
      const g = gb.append("g").attr("class", "blk hit").datum(d).attr("data-code", d.code).attr("data-name", d.name), col = divColor(d.diff), hpx = REL ? d.diff * kz : d.share * kz;
      let outline, ztop = 0;
      if (pits.includes(d)) {
        const f = Iso.pit(d, -hpx, F), cid = `mpit${d.code}`;
        defs.append("clipPath").attr("id", cid).append("path").attr("d", f.open);
        const pg = g.append("g").attr("clip-path", `url(#${cid})`);
        pg.append("path").attr("class", "sym").attr("d", f.floor).style("fill", col);
        f.walls.forEach(e => pg.append("path").attr("class", "wall").attr("d", e.d).style("fill", Iso.shade(col, e.shade)));
        g.append("path").attr("class", "rim").attr("d", f.open);
        outline = f.open;
      } else {
        ztop = hpx; const f = Iso.prism(d, 0, ztop, F);
        f.walls.forEach(e => g.append("path").attr("class", "wall").attr("d", e.d).style("fill", Iso.shade(col, e.shade)));
        g.append("path").attr("class", "sym").attr("d", f.top).style("fill", col);
        outline = f.top;
        if (!REL && !top) { const zo = d.ont * kz; g.append("path").attr("class", "ring").attr("d", d.share >= d.ont ? Iso.ringFront(d, zo, F) : Iso.lid(d, zo, F)); }
      }
      g.attr("data-outline", outline);
      g.select("path.sym").attr("data-code", d.code).attr("data-share", f1(d.share)).attr("data-diff", pp(d.diff)).attr("data-c", divIdx(d.diff))
        .attr("data-z", hpx.toFixed(2)).attr("data-a", d.area.toFixed(1)).attr("data-w", Math.round(d.avgCases)).attr("data-ont", f1(d.ont)).attr("data-pit", pits.includes(d) ? 1 : 0);
      d.lx = Iso.shapeCentre(d, Math.max(0, ztop), F);
    };
    pits.forEach(draw); raised.forEach(draw);
    svg.append("path").attr("class", "outl hl"); svg.append("path").attr("class", "outl sel");
    if (!top) { // scale band above the map, and a north arrow
      const rg = svg.append("g").attr("class", "ruler"), x0 = pad + 4, s = 16, yb = pad + 34 + (REL ? 10 : 40) * kz;
      rg.append("text").attr("class", "lbl").attr("x", x0).attr("y", pad + 10).style("font-size", "11px").text(REL ? "Height = difference from Ontario" : "Height = long-term share");
      if (REL) {
        const [tx, ty] = cube(rg, x0, yb, s, 10 * kz, F.c); rg.append("text").attr("class", "lbl").attr("x", tx).attr("y", ty).attr("text-anchor", "middle").style("font-size", "10.5px").text("+10 pp");
        const [px, py] = pitCube(rg, defs, x0 + 64, yb, s, 10 * kz, F.c); rg.append("text").attr("class", "lbl").attr("x", px).attr("y", py).attr("text-anchor", "middle").style("font-size", "10.5px").text("−10 pp");
      } else {
        [20, 40].forEach((v, i) => { const [tx, ty] = cube(rg, x0 + i * (s + 26), yb, s, v * kz, F.c); rg.append("text").attr("class", "lbl").attr("x", tx).attr("y", ty).attr("text-anchor", "middle").style("font-size", "10.5px").text(`${v}%`); });
        rg.append("text").attr("class", "lbl").attr("x", x0 + 2 * (s + 26) + 4).attr("y", yb - 6).style("font-size", "10.5px").text("- - - Ontario's share, on every block");
      }
      const [nx, ny] = Iso.northMap(S.turn, GM, F), cxn = REL ? x0 + 150 : x0 + 2 * (s + 26) + 250, cyn = pad + RB / 2;
      const ng = svg.append("g").attr("class", "northa");
      ng.append("line").attr("x1", cxn - nx * 10).attr("y1", cyn - ny * 10).attr("x2", cxn + nx * 12).attr("y2", cyn + ny * 12);
      ng.append("path").attr("d", `M${cxn + nx * 16},${cyn + ny * 16}L${cxn + nx * 8 - ny * 4},${cyn + ny * 8 + nx * 4}L${cxn + nx * 8 + ny * 4},${cyn + ny * 8 - nx * 4}Z`);
      ng.append("text").attr("class", "lbl").attr("x", cxn + nx * 24).attr("y", cyn + ny * 24).attr("dy", "0.35em").attr("text-anchor", "middle").style("font-size", "11px").text("N");
    }
    const lab = svg.append("g").attr("class", "labels").selectAll("text").data(nodes.slice().sort((a, c) => (c.code === S.cma) - (a.code === S.cma) || c.area - a.area || a.code.localeCompare(c.code)))
      .join("text").attr("class", "maplbl").attr("text-anchor", "middle").attr("x", d => d.lx[0]).attr("y", d => d.lx[1] - 4).style("font-size", (n ? 10.5 : 11) + "px");
    lab.append("tspan").attr("x", d => d.lx[0]).attr("dy", "-0.2em").text(d => shortName(d.code));
    lab.append("tspan").attr("class", "v").attr("x", d => d.lx[0]).attr("dy", "1.15em").text(d => (REL ? pp(d.diff) : pct(d.share)));
    declutter([...svg.selectAll(".ruler text, .northa text, text.tblbl").nodes(), ...lab.nodes()], 1);
    if (filled) {
      // Keep Thunder Bay beside the main map's upper-left edge, below the height key.
      const inset = svg.append("g").attr("class", "tb-inset");
      const tbLabel = lab.filter(d => d.tb).style("display", null);
      for (const node of [
        svg.select(".tbbox").node(), gb.select('g.blk[data-code="595"]').node(),
        tbLabel.node(), svg.select(".tblbl").node(),
      ]) inset.node().appendChild(node);
      // Once the introduction settles, reserve the same canvas and inset space
      // for every period. Data heights must not change the geographic framing.
      const stable = STORY && reliefProgress === 1 ? storyMapLayout : null;
      const measuredBox = inset.node().getBBox();
      const box = stable ? stable.box : measuredBox;
      const mainTop = stable ? stable.mainTop : d3.min(gb.selectAll("g.blk").nodes(), node => node.getBBox().y);
      if (STORY && reliefProgress === 1 && !storyMapLayout) {
        storyMapLayout = {box: {x:box.x, y:box.y, width:box.width, height:box.height}, mainTop, tbLabelY: nodes.find(d => d.tb).lx[1]};
      }
      const keyBottom = top ? 0 : d3.max(svg.selectAll(".ruler, .northa").nodes(),
        node => { const b = node.getBBox(); return b.y + b.height; });
      const insetTop = Math.max(pad + keyBottom, mainTop - box.height - 12);
      const dx = pad - box.x, dy = insetTop - box.y;
      inset.attr("transform", `translate(${dx},${dy})`);
      const mainParts = svg.selectAll(".map-ground, .blocks, .labels, .outl");
      const shift = Math.max(0, insetTop + box.height + 12 - mainTop);
      if (shift) {
        const main = svg.insert("g", ".tb-inset").attr("transform", `translate(0,${shift})`);
        mainParts.each(function () { main.node().appendChild(this); });
        svg.attr("height", F.h + shift);
      }
      // Both main-map and inset highlights are drawn inside the main-map group.
      const tb = nodes.find(d => d.tb);
      inset.select("g.blk").attr("data-outline", Iso.lid(tb, Math.max(0, tb.diff * kz), {
        P: (x, y, z) => { const p = P(x, y, z); return [p[0] + dx, p[1] + dy - shift]; },
      }));
      // Reserve side gutters for every main-map label, ordered vertically on each side.
      lab.filter(d => !d.tb).remove();
      const gutter = n ? 85 : 105;
      const rail = gutter * w / (w - 2 * gutter), height = +svg.attr("height");
      const scale = w / (w + 2 * rail);
      const labelSize = parseFloat(getComputedStyle(document.querySelector(".map-column .note")).fontSize) / scale;
      const callouts = svg.append("g").attr("class", "map-callouts");
      const ordered = nodes.filter(d => !d.tb).sort((a, b) => a.lx[0] - b.lx[0]);
      const firstY = mainTop + shift + 12;
      const lastY = Math.max(height - 20, firstY + 6 * labelSize * 3.4);
      [ordered.slice(0, 7), ordered.slice(7)].forEach((side, sideIndex) => {
        side.sort((a, b) => STORY ? Iso.shapeCentre(a, 0, F)[1] - Iso.shapeCentre(b, 0, F)[1] : a.lx[1] - b.lx[1]);
        side.forEach((d, i) => {
          const left = sideIndex === 0, x = left ? -12 : w + 12;
          const y = firstY + i * (lastY - firstY) / (side.length - 1);
          const anchor = [d.lx[0], d.lx[1] + shift];
          callouts.append("path").attr("d", `M${anchor}L${left ? 0 : w},${y}L${x},${y}`)
            .attr("fill", "none").attr("stroke", "var(--ink2)").attr("stroke-width", 0.8)
            .attr("pointer-events", "none");
          callouts.append("circle").attr("cx", anchor[0]).attr("cy", anchor[1]).attr("r", 2)
            .attr("fill", "var(--ink2)").attr("pointer-events", "none");
          const label = callouts.append("text").attr("x", x).attr("y", y - 3)
            .attr("text-anchor", left ? "end" : "start").attr("fill", "var(--ink)")
            .style("font-size", labelSize + "px").style("cursor", "pointer")
            .on("pointerenter", () => setHover(d.code)).on("pointerleave", () => setHover(null))
            .on("click", () => selectCMA(d.code));
          const name = shortName(d.code);
          const names = d.code === "541" ? ["Kitchener–", "Waterloo"] : [name];
          names.forEach((part, index) => label.append("tspan").attr("x", x)
            .attr("dy", index ? "1.15em" : 0).text(part));
          label.append("tspan").attr("x", x).attr("dy", "1.2em").text(pp(d.diff));
        });
      });
      // The inset label sits beside its block as well.
      const tx = box.x + box.width + 14, ty = STORY && reliefProgress === 1 ? storyMapLayout.tbLabelY : tb.lx[1];
      tbLabel.attr("x", tx).attr("y", ty).attr("text-anchor", "start").style("font-size", labelSize + "px");
      tbLabel.selectAll("tspan").attr("x", tx);
      inset.insert("path", ".maplbl").attr("d", `M${tb.lx}L${tx - 4},${ty}`)
        .attr("stroke", "var(--ink2)").attr("fill", "none").attr("pointer-events", "none");
      const canvasHeight = Math.max(height, lastY + labelSize * 2.5);
      svg.attr("viewBox", `${-rail} 0 ${w + 2 * rail} ${canvasHeight}`)
        .attr("height", canvasHeight * w / (w + 2 * rail));
    }
    if (STORY) {
      d3.select("#mapLegend").style("opacity", reliefProgress);
      svg.selectAll(".map-ground").style("opacity", reliefProgress);
      svg.selectAll(".map-callouts, .maplbl, .tblbl, .ruler, .northa").style("opacity", reliefProgress);
      svg.selectAll(".sym, .wall").each(function() {
        const el = d3.select(this), target = el.style("fill");
        el.style("fill", d3.interpolateRgb("#76abe2", target)(reliefProgress));
      });
    }
    wire(svg, per);
    document.getElementById("f2Period").textContent = per;
    renderMapLegend();
  }

  function renderMapLegend() {
    const lg = d3.select("#mapLegend"); lg.selectAll("*").remove();
    lg.append("span").attr("class", "ttl").text("Top colour: long-term share minus Ontario's");
    DIV_VARS.forEach((v, i) => lg.append("span").attr("class", "k").html(`<i style="background:var(${v})"></i>${DIV_LABELS[i]}`));
    lg.append("span").text(S.view === "top" ? "· Top view: heights not drawn" : REL ? "· Height: the same difference (raised = higher, sunk = lower than Ontario)"
      : "· Height: long-term share · dashed line: Ontario's share");
    if (!REL && S.view !== "top" && S.shape !== "filled") lg.append("span").text(S.shape === "map"
      ? "· Shapes: CMA boundaries (location only)" : "· Footprint: average OW cases in the period");
    if (S.shape === "filled") lg.append("span").text("· Illustrative regions; values describe the named CMAs only. Use Map for census boundaries.");
  }

  // Greedy label placement: 12 directions × 6 distances; the closest position that collides with
  // nothing (circles in the same frame, placed labels, inset, legend, map edge) wins.
  function placeLabels(nodes, obstacles, bnd, fs) {
    const th = fs * 1.2, placed = [];
    const hitsCircle = b => nodes.some(n => rectCircle(b, n.x, n.y, n.r + 1.5));
    const hitsRect = b => placed.some(p => overlap(b, p)) || obstacles.some(o => overlap(b, o));
    const angles = [0, 180, -90, 90, -30, 30, -150, 150, -60, 60, -120, 120], steps = [3, 10, 20, 32, 46, 62];
    nodes.slice().sort((a, b) => b.r - a.r).forEach(n => {
      let best = null;
      outer: for (const s of steps) for (const a of angles) {
        const rad = (a * Math.PI) / 180, d = n.r + s, c = Math.cos(rad), sn = Math.sin(rad);
        const ax = n.x + c * d, ay = n.y + sn * d;
        const anchor = c > 0.35 ? "start" : c < -0.35 ? "end" : "middle";
        const x0 = anchor === "start" ? ax : anchor === "end" ? ax - n.tw : ax - n.tw / 2;
        const y0 = sn < -0.8 ? ay - th : sn > 0.8 ? ay : ay - th / 2;
        const b = { x: x0 - 1, y: y0, w: n.tw + 2, h: th };
        if (b.x < bnd.x0 || b.y < bnd.y0 || b.x + b.w > bnd.x1 || b.y + b.h > bnd.y1) continue;
        const cost = (hitsCircle(b) ? 2 : 0) + (hitsRect(b) ? 2 : 0) + s / 100;
        if (!best || cost < best.cost) best = { b, anchor, ax, ay, s, rad, cost };
        if (cost < 1) break outer;
      }
      if (!best) best = { b: { x: n.x + n.r + 3, y: n.y - th / 2, w: n.tw, h: th }, anchor: "start", ax: n.x + n.r + 3, ay: n.y, s: 3, rad: 0 };
      placed.push(best.b);
      const far = best.s >= 20;
      n.L = { anchor: best.anchor, tx: best.anchor === "start" ? best.b.x + 1 : best.anchor === "end" ? best.b.x + best.b.w - 1 : best.b.x + best.b.w / 2,
        ty: best.b.y + th / 2, box: best.b, far,
        lx1: n.x + Math.cos(best.rad) * (n.r + 1), ly1: n.y + Math.sin(best.rad) * (n.r + 1),
        lx2: n.x + Math.cos(best.rad) * (n.r + best.s - 2), ly2: n.y + Math.sin(best.rad) * (n.r + best.s - 2) };
    });
  }
  const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  function rectCircle(b, cx, cy, r) {
    const nx = Math.max(b.x, Math.min(cx, b.x + b.w)), ny = Math.max(b.y, Math.min(cy, b.y + b.h));
    return (nx - cx) ** 2 + (ny - cy) ** 2 < r * r;
  }
  function countOverlaps(nodes, obstacles) { // QA: labels vs labels, circles, inset and legend; circles vs circles
    let k = 0;
    const south = nodes.filter(n => !n.tb);
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) if (overlap(nodes[i].L.box, nodes[j].L.box)) k++;
    for (const a of nodes) for (const n of (a.tb ? [a] : south)) if (rectCircle(a.L.box, n.x, n.y, n.r)) k++;
    for (const a of south) for (const o of obstacles) if (overlap(a.L.box, o)) k++;
    for (let i = 0; i < south.length; i++) for (let j = i + 1; j < south.length; j++)
      if (Math.hypot(south[i].x - south[j].x, south[i].y - south[j].y) < south[i].r + south[j].r) k++;
    return k;
  }

  // ---------- Figure 2b: analysis card (hovered CMA, otherwise the selected one) ----------
  function renderCard() {
    if (STORY && !S.cma) return;
    const code = S.hover || S.cma, preview = !!S.hover && S.hover !== S.cma;
    const st = rankedStats(S.period.range), d = st.find(x => x.code === code);
    const p3 = PERIOD3.map(([id, lab]) => { const s = rankedStats(periodById(id).range).find(x => x.code === code); return { id, lab, diff: s.diff, rank: s.rank }; });
    const above = quartersAbove(code), sw = `background:${divColor(d.diff)}`;
    const el = d3.select("#card"); el.selectAll("*").remove();
    el.append("p").attr("class", "mode").text(preview ? "Figure 2b · Preview · click the block to select" : "Figure 2b · Selected CMA");
    el.append("h3").text(d.name);
    el.append("p").attr("class", "per").text(`Long-term share ${periodPhrase(S.period)}`);
    el.append("dl").attr("class", "stats").html(
      `<dt>Long-term share</dt><dd>${pct(d.share)}</dd>` +
      `<dt>Ontario, same period</dt><dd>${pct(d.ont)}</dd>` +
      `<dt>Difference</dt><dd><i style="${sw}"></i>${pp(d.diff)}</dd>` +
      `<dt>Rank among 15 CMAs</dt><dd>${d.rank} of 15</dd>` +
      `<dt>Average OW cases</dt><dd>${int(d.avgCases)}</dd>`);
    // V3: wording from the group review
    if (d.avgCases < 3000) el.append("p").attr("class", "warn").text("Smaller CMAs may experience greater quarter-to-quarter fluctuations, so single-quarter rankings should be interpreted with caution.");
    el.append("h4").text("Difference from Ontario, every quarter (pp)");
    cardSpark(el.append("div").attr("class", "chart spark"), code);
    el.append("h4").text("Difference by pandemic period (pp) and rank · grey = within 2 pp");
    cardPeriods(el.append("div").attr("class", "chart"), p3);
    el.append("p").attr("class", "sum").html(`<b>${summary(d, p3)}</b> Above Ontario in ${above} of ${DATES.length} quarters.`);
    // UR: background block for the same CMA and period
    const U = urStats(S.period.range), ub = el.append("div").attr("class", "ur");
    ub.append("h4").text("Local unemployment rate · background");
    if (!U.st) {
      ub.append("p").attr("class", "hint2").text(`No unemployment data for ${periodText(S.period)}: the series starts in ${monthFmt(UR_DATES[0])}.`);
      return;
    }
    const u = U.st.find(x => x.code === code), partial = U.ov.n < U.ov.total;
    ub.append("dl").attr("class", "stats").html(
      `<dt>Average unemployment rate${partial ? `, ${ovText(U.ov)}` : ""}</dt><dd>${pct(u.ur)}</dd>` +
      `<dt>Rank among 15 CMAs (1 = highest)</dt><dd>${u.urRank}${u.urTie ? " (tied)" : ""} of 15</dd>` +
      (partial ? `<dt>Long-term share, same quarters</dt><dd>${pct(u.share)}</dd>` : ""));
    ub.append("p").attr("class", "hint2").text(
      (partial ? `Unemployment data start in ${monthFmt(UR_DATES[0])}, so this uses ${U.ov.n} of the period's ${U.ov.total} quarters. ` : "") +
      `People unemployed ÷ labour force; not OW cases. Figure 5 compares all 15 CMAs.${ottawaNote(code)}`);
  }
  const joinP = arr => arr.length === 1 ? arr[0] : arr.length === 2 ? `${arr[0]} and ${arr[1]}` : `${arr.slice(0, -1).join(", ")} and ${arr[arr.length - 1]}`;
  // Same three groups as the colour scale (classes 0–1 below, 2 close, 3–4 above) so words match colours.
  function summary(d, p3) {
    const w = { pre: "before", during: "during", post: "after" };
    const cat = v => { const i = divIdx(v); return i < 2 ? "below" : i > 2 ? "above" : "close to"; };
    const groups = [];
    p3.forEach(p => { const c = cat(p.diff), g = groups.find(x => x.c === c); g ? g.p.push(w[p.id]) : groups.push({ c, p: [w[p.id]] }); });
    const a = groups.length === 1 ? `${groups[0].c[0].toUpperCase() + groups[0].c.slice(1)} Ontario before, during and after the pandemic`
      : groups.map((g, i) => (i === 0 ? `${g.c[0].toUpperCase() + g.c.slice(1)} Ontario ${joinP(g.p)} the pandemic` : `${g.c} it ${joinP(g.p)}`)).join(", ");
    const ph = PHRASE[S.period.id];
    const r = d.rank === 1 ? `highest of the 15 CMAs ${ph}` : d.rank === 15 ? `lowest of the 15 CMAs ${ph}`
      : d.rank <= 3 ? `among the three highest ${ph}` : d.rank >= 13 ? `among the three lowest ${ph}` : `ranked ${d.rank} of 15 ${ph}`;
    return `${a}; ${r}.`;
  }
  const SPARK_MAX = () => Math.ceil(d3.max(CMA, d => Math.abs(d.dev)) / 5) * 5; // shared scale across CMAs
  function cardSpark(host, code) {
    const rows = BY_CMA.get(code), w = host.node().clientWidth || 300, h = 112, m = { t: 6, r: 8, b: 18, l: 30 };
    const iw = w - m.l - m.r, ih = h - m.t - m.b, M = SPARK_MAX();
    const x = d3.scaleTime().domain(d3.extent(DATES)).range([0, iw]);
    const y = d3.scaleLinear().domain([-M, M]).range([ih, 0]);
    const svg = host.append("svg").attr("width", w).attr("height", h).attr("role", "img")
      .attr("aria-label", `${NAMES.get(code)}: long-term share minus Ontario's for every quarter, 2003 to 2026`);
    const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
    covidBand(g, x, ih, false);
    periodBand(g, x, ih);
    g.append("g").attr("class", "grid").call(d3.axisLeft(y).tickValues([-10, 10].filter(v => Math.abs(v) < M)).tickSize(-iw).tickFormat(""));
    const id = `sp${code}`;
    g.append("clipPath").attr("id", id + "a").append("rect").attr("width", iw).attr("height", y(0));
    g.append("clipPath").attr("id", id + "b").append("rect").attr("y", y(0)).attr("width", iw).attr("height", ih - y(0));
    const ar = d3.area().x(d => x(d.date)).y0(y(0)).y1(d => y(d.dev));
    g.append("path").datum(rows).attr("d", ar).attr("clip-path", `url(#${id}a)`).style("fill", "var(--dv3)").style("opacity", .65);
    g.append("path").datum(rows).attr("d", ar).attr("clip-path", `url(#${id}b)`).style("fill", "var(--dv1)").style("opacity", .65);
    g.append("path").datum(rows).attr("d", d3.line().x(d => x(d.date)).y(d => y(d.dev))).style("fill", "none").style("stroke", "var(--ink2)").style("stroke-width", 1.2);
    g.append("line").attr("x1", 0).attr("x2", iw).attr("y1", y(0)).attr("y2", y(0)).style("stroke", "var(--ink)").style("stroke-width", 1);
    g.append("g").attr("class", "axis").call(d3.axisLeft(y).tickValues([-10, 0, 10].filter(v => Math.abs(v) < M)).tickFormat(v => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v)).tickSizeOuter(0))
      .call(a => a.select(".domain").remove());
    timeAxis(g, x, ih, 5);
    g.append("text").attr("class", "lbl").attr("x", 3).attr("y", 9).style("font-size", "10.5px").text("above Ontario");
    g.append("text").attr("class", "lbl").attr("x", 3).attr("y", ih - 4).style("font-size", "10.5px").text("below Ontario");
  }
  function cardPeriods(host, p3) {
    const w = host.node().clientWidth || 300, rh = 22, m = { t: 4, r: 8, b: 4, l: 56 };
    const h = p3.length * rh + m.t + m.b, iw = w - m.l - m.r, lblW = 92;
    const M = Math.ceil(d3.max(PERIOD3.flatMap(([id]) => rankedStats(periodById(id).range).map(d => Math.abs(d.diff)))) / 2) * 2;
    const x = d3.scaleLinear().domain([-M, M]).range([0, iw - lblW]);
    const svg = host.append("svg").attr("width", w).attr("height", h).attr("role", "img")
      .attr("aria-label", p3.map(p => `${p.lab} the pandemic: ${pp(p.diff)}, rank ${p.rank}`).join("; "));
    const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
    p3.forEach((p, i) => {
      const yy = i * rh, on = S.period.id === p.id;
      if (on) g.append("rect").attr("x", -m.l + 2).attr("y", yy).attr("width", w - 4).attr("height", rh - 2).attr("rx", 3).style("fill", "var(--sel)").style("fill-opacity", .12).style("stroke", "var(--sel)").style("stroke-opacity", .8);
      g.append("text").attr("class", on ? "lbl-strong" : "lbl").attr("x", -6).attr("y", yy + rh / 2 - 1).attr("dy", "0.32em").attr("text-anchor", "end").text(p.lab);
      const x0 = x(Math.min(0, p.diff)), bw = Math.max(1.5, Math.abs(x(p.diff) - x(0)));
      g.append("rect").attr("class", "sym").attr("x", x0).attr("y", yy + 4).attr("width", bw).attr("height", rh - 10).attr("rx", 2).attr("fill", divColor(p.diff));
      g.append("text").attr("class", on ? "lbl-strong" : "lbl").attr("x", iw - lblW + 6).attr("y", yy + rh / 2 - 1).attr("dy", "0.32em").text(`${pp(p.diff)} · #${p.rank}`);
    });
    g.append("line").attr("x1", x(0)).attr("x2", x(0)).attr("y1", 0).attr("y2", p3.length * rh - 2).style("stroke", "var(--ink)");
  }

  // Annotated takeaway under the map (does not need hovering).
  function renderTakeaway() {
    const { aboveAll, below90 } = persistence();
    const st = rankedStats(S.period.range), nUp = st.filter(d => d.diff > 0).length;
    const btn = c => `<button type="button" data-cma="${c}">${NAMES.get(c)}</button>`;
    const el = document.getElementById("mapTakeaway");
    el.innerHTML =
      `<b>Above Ontario in all three periods:</b> ${aboveAll.length ? joinP(aboveAll.map(d => `${btn(d.code)} (smallest margin ${pp(d.margin)})`)) : "none"}; a margin under 2 pp is within the grey band, so this is a weak pattern. ` +
      `<b>Below Ontario in at least 90% of quarters:</b> ${joinP(below90.map(d => `${btn(d.code)} (${d.below} of ${DATES.length})`))}. ` +
      `${PHRASE[S.period.id][0].toUpperCase() + PHRASE[S.period.id].slice(1)}, ${nUp} of 15 CMAs were above Ontario.`;
    d3.select(el).selectAll("button")
      .on("pointerenter focus", function () { setHover(this.dataset.cma); })
      .on("pointerleave blur", () => setHover(null))
      .on("click", function () { selectCMA(this.dataset.cma); });
  }

  // ---------- Figure 3: ranked dot plot for the period ----------
  function renderF3() {
    if (W("f3") <= 0) return;
    const st = sorted(periodStats(S.period.range)), ont = ontPeriod(S.period.range);
    document.getElementById("f3Period").textContent = periodPhrase(S.period);
    const w = W("f3"), m = { t: 40, r: 96, b: 8, l: Math.min(200, Math.max(120, w * 0.36)) }, rh = 22;
    const ih = st.length * rh, iw = w - m.l - m.r;
    // Domain follows the selected period (min of quarterly lows → max of highs) so 15 close values stay discriminable.
    const x = d3.scaleLinear().domain([Math.floor(Math.min(d3.min(st, d => d.min), ont) / 5) * 5, Math.ceil(d3.max(st, d => d.max) / 5) * 5]).range([0, iw]);
    const y = d3.scaleBand().domain(st.map(d => d.code)).range([0, ih]).padding(0.2);
    const svg = svgIn("f3", w, ih + m.t + m.b, "Dot plot of long-term share by CMA for the selected period")
      .attr("viewBox", `0 0 ${w} ${ih + m.t + m.b}`).attr("role", "group");
    const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
    g.append("g").attr("class", "grid").call(d3.axisTop(x).ticks(w < 520 ? 4 : 6).tickSize(-ih).tickFormat(""));
    g.append("g").attr("class", "axis").call(d3.axisTop(x).ticks(w < 520 ? 4 : 6).tickFormat(d => d + "%").tickSizeOuter(0)).call(a => a.select(".domain").remove());
    g.append("line").attr("x1", x(ont)).attr("x2", x(ont)).attr("y1", 0).attr("y2", ih).style("stroke", "var(--ont)").style("stroke-width", 1.5).style("stroke-dasharray", "4 3");
    g.append("text").attr("class", "ann").attr("x", x(ont) + 4).attr("y", ih - 4).text(`Ontario ${pct(ont)}`);
    g.append("text").attr("class", "lbl").attr("x", iw + 16).attr("y", -26).style("font-size", "11px").text("Share ·");
    g.append("text").attr("class", "lbl").attr("x", iw + 16).attr("y", -13).style("font-size", "11px").text("avg cases");
    const sel = d => d.code === S.cma;
    const r = g.selectAll("g.r").data(st, d => d.code).join("g").attr("class", "r")
      .attr("data-code", d => d.code).attr("data-name", d => d.name)
      .attr("tabindex", 0).attr("role", "button").attr("aria-pressed", d => String(sel(d)))
      .attr("aria-label", d => `${d.name}: long-term share ${pct(d.share)}; lowest–highest quarterly share ${pct(d.min)}–${pct(d.max)}; ${pp(d.share - ont)} versus Ontario; average ${int(d.avgCases)} OW cases; ${periodText(S.period)}. Select this CMA.`)
      .attr("transform", d => `translate(0,${y(d.code)})`)
      .style("cursor", "pointer").on("click", (e, d) => selectCMA(d.code))
      .on("pointerenter", (e, d) => setHover(d.code))
      .on("focus", (e, d) => setHover(d.code)).on("blur", () => setHover(null))
      .on("keydown", (e, d) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); selectCMA(d.code); } })
      .on("pointermove", (e, d) => showTip(e, `<div class="t">${d.name} · ${periodText(S.period)}</div>` +
        tr("Long-term share", pct(d.share)) + tr("Lowest–highest quarter", `${pct(d.min)} – ${pct(d.max)}`) +
        tr("vs Ontario", pp(d.share - ont)) + tr("Average OW cases", int(d.avgCases)) + tr("Quarters", d.n)))
      .on("pointerleave", () => { hideTip(); setHover(null); });
    r.append("rect").attr("class", "bg").attr("x", -m.l).attr("width", w).attr("y", -y.step() * 0.1).attr("height", y.step());
    r.append("text").attr("class", d => sel(d) ? "lbl-strong" : "lbl").attr("x", -10).attr("y", y.bandwidth() / 2).attr("dy", "0.32em").attr("text-anchor", "end").text(d => d.name).each(function () { trim(this, m.l - 14); });
    r.append("line").attr("x1", d => x(d.min)).attr("x2", d => x(d.max)).attr("y1", y.bandwidth() / 2).attr("y2", y.bandwidth() / 2)
      .style("stroke", d => sel(d) ? "var(--sel)" : "var(--other)").style("stroke-width", 2).style("stroke-linecap", "round");
    // V3: dot colour = the Figure 2a top colour (same five classes of share minus Ontario's); the selected CMA gets a
    // larger dot with a dark ring instead of the selection colour, so its class colour stays visible.
    r.append("circle").attr("class", "f3dot").attr("cx", d => x(d.share)).attr("cy", y.bandwidth() / 2).attr("r", d => sel(d) ? 7.5 : 5.5)
      .attr("data-c", d => divIdx(d.share - ont))
      .style("fill", d => divColor(d.share - ont)).style("stroke", d => sel(d) ? "var(--ink)" : "var(--ink2)").style("stroke-width", d => sel(d) ? 2.5 : 1);
    r.append("text").attr("class", d => sel(d) ? "lbl-strong" : "lbl").attr("x", iw + 8).attr("y", y.bandwidth() / 2).attr("dy", "0.32em")
      .text(d => `${f1(d.share)}% · ${d3.format(",.0f")(d.avgCases)}`);

    // table view (accessibility / exact values)
    const tw = d3.select("#tableWrap"); tw.selectAll("*").remove();
    const t = tw.append("table");
    t.append("caption").style("text-align", "left").style("font-size", "12px").text(`Long-term share by CMA, ${periodText(S.period)}`);
    t.append("thead").append("tr").selectAll("th").data(["CMA", "Long-term share", "Lowest quarter", "Highest quarter", "vs Ontario", "Avg OW cases"]).join("th").text(d => d);
    t.append("tbody").selectAll("tr").data(st).join("tr").selectAll("td")
      .data(d => [d.name, pct(d.share), pct(d.min), pct(d.max), pp(d.share - ont), int(d.avgCases)]).join("td").text(d => d);
  }

  // ---------- UR: Figure 5, unemployment rate × long-term share (same hover / select logic as the blocks) ----------
  function renderF5() {
    if (W("f5a") <= 0) return;
    document.getElementById("f5aPeriod").textContent = periodPhrase(S.period);
    const U = urStats(S.period.range), host = d3.select("#f5a");
    const note = document.getElementById("f5aNote");
    if (!U.st) {
      host.selectAll("*").remove();
      host.append("p").attr("class", "nodata").text(`No unemployment data for ${periodText(S.period)}: the series starts in ${monthFmt(UR_DATES[0])}. Choose a period that reaches 2011 or later.`);
      note.textContent = ""; return;
    }
    const st = U.st, w = W("f5a"), n = narrow(), partial = U.ov.n < U.ov.total;
    const per = ovText(U.ov);
    if (STORY) {
      // Set the Kunjing caption before measuring the remaining chart space.
      note.textContent = `Each dot is one CMA, using the same ${U.ov.n} quarter${U.ov.n === 1 ? "" : "s"} (${per}) for both measures. Line: Ontario’s long-term share (${pct(U.ont)}). Axes rescale; association is not causation.` +
        (partial ? ` Earlier quarters are excluded: unemployment data start in ${monthFmt(UR_DATES[0])}.` : "");
    }
    const m = { t: 28, r: 14, b: 40, l: 46 }, h = n ? 300 : STORY ? Math.max(210, Math.round(host.node().clientHeight)) : 340, iw = w - m.l - m.r, ih = h - m.t - m.b;
    const xe = d3.extent(st, d => d.ur), xp = Math.max(0.3, (xe[1] - xe[0]) * 0.08);
    const x = d3.scaleLinear().domain([xe[0] - xp, xe[1] + xp]).nice().range([0, iw]);
    const ylo = Math.floor(Math.min(d3.min(st, d => d.share), U.ont) / 5) * 5;
    const yhi = Math.ceil(Math.max(d3.max(st, d => d.share), U.ont) / 5) * 5;
    const y = d3.scaleLinear().domain([ylo, Math.max(yhi, ylo + 10)]).range([ih, 0]);
    const svg = svgIn("f5a", w, h, "").attr("viewBox", `0 0 ${w} ${h}`).attr("role", "group")
      .attr("aria-label", `Scatter plot of the 15 CMAs: average unemployment rate against long-term OW share, ${ovText(U.ov)}. Each dot is a button.`);
    const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
    const tx = w < 520 ? 4 : 6;
    g.append("g").attr("class", "grid").call(d3.axisLeft(y).ticks(5).tickSize(-iw).tickFormat(""));
    g.append("g").attr("class", "grid").attr("transform", `translate(0,${ih})`).call(d3.axisBottom(x).ticks(tx).tickSize(-ih).tickFormat(""));
    // the lowest y label is left out so it cannot collide with the first x label in the corner
    g.append("g").attr("class", "axis").call(d3.axisLeft(y).tickValues(y.ticks(5).filter(v => v > y.domain()[0])).tickFormat(v => v + "%").tickSizeOuter(0));
    g.append("g").attr("class", "axis").attr("transform", `translate(0,${ih})`).call(d3.axisBottom(x).ticks(tx).tickFormat(v => v + "%").tickSizeOuter(0));
    g.append("text").attr("class", "axis-title").attr("x", iw).attr("y", ih + 32).attr("text-anchor", "end").text("Average unemployment rate →");
    g.append("text").attr("class", "axis-title").attr("x", -m.l + 2).attr("y", -16).text("↑ Long-term share (19+ months)");
    // Ontario long-term share over the same quarters (no Ontario unemployment rate in this table, so no vertical reference)
    g.append("line").attr("x1", 0).attr("x2", iw).attr("y1", y(U.ont)).attr("y2", y(U.ont)).style("stroke", "var(--ont)").style("stroke-width", 1.5);
    const ontLbl = g.append("text").attr("class", "ann").attr("x", 4).attr("y", y(U.ont) - 6).text(`Ontario ${pct(U.ont)}`);
    const ob = ontLbl.node().getBBox();
    g.append("g").selectAll("circle").data(st, d => d.code).join("circle").attr("class", "f5dot")
      .attr("data-code", d => d.code).attr("data-name", d => d.name)
      .attr("cx", d => x(d.ur)).attr("cy", d => y(d.share)).attr("r", 5.5);
    // Labels appear for the selected and the hovered CMA. Each takes the first of eight positions that stays in
    // the plot and covers no other dot and not the Ontario label.
    const fs = n ? 11 : 12, th = fs * 1.2, meas = g.append("text").attr("class", "maplbl").style("font-size", fs + "px");
    // Phones: name only (the card and the tooltip give the values) so the label fits between dots.
    const lbl = d => (n ? shortName(d.code) : `${shortName(d.code)} · ${pct(d.ur)}, ${pct(d.share)}`);
    st.forEach(d => { meas.text(lbl(d)); d.lw = meas.node().getComputedTextLength(); });
    meas.remove();
    const SPOTS = [["start", 10, 0], ["end", -10, 0], ["start", 6, -15], ["end", -6, -15], ["start", 6, 15], ["end", -6, 15],
      ["middle", 0, -17], ["middle", 0, 17], ["middle", 0, -28], ["middle", 0, 28], ["start", 6, -28], ["end", -6, -28], ["start", 6, 28], ["end", -6, 28]];
    const hitsDot = (b, self) => st.some(o => o !== self && rectCircle(b, x(o.ur), y(o.share), 7));
    const hitsOnt = b => overlap(b, { x: ob.x, y: ob.y, w: ob.width, h: ob.height });
    st.forEach(d => {
      const cx = x(d.ur), cy = y(d.share);
      const boxes = SPOTS.map(([a, dx, dy]) => {
        const ax = cx + dx, x0 = a === "start" ? ax : a === "end" ? ax - d.lw : ax - d.lw / 2;
        return { a, ax, ay: cy + dy, b: { x: x0 - 1, y: cy + dy - th / 2, w: d.lw + 2, h: th } };
      }).filter(c => c.b.x >= 2 && c.b.x + c.b.w <= iw + m.r - 2 && c.b.y >= -8 && c.b.y + c.b.h <= ih - 2);
      d.L = boxes.find(c => !hitsDot(c.b, d) && !hitsOnt(c.b)) || boxes.find(c => !hitsDot(c.b, d)) || boxes[0] ||
        { a: "start", ax: cx + 10, ay: cy };
    });
    g.append("g").selectAll("text").data(st, d => d.code).join("text").attr("class", "f5lbl maplbl")
      .style("font-size", fs + "px").attr("dy", "0.32em").text(lbl)
      .attr("text-anchor", d => d.L.a).attr("x", d => d.L.ax).attr("y", d => d.L.ay);
    // hit targets: ≥ 22 px, focusable, low → high unemployment tab order
    g.append("g").selectAll("circle").data(st.slice().sort((a, b) => a.ur - b.ur || d3.ascending(a.name, b.name)), d => d.code).join("circle")
      .attr("class", "f5hit").attr("tabindex", 0).attr("role", "button")
      .attr("data-code", d => d.code).attr("data-name", d => d.name)
      .attr("cx", d => x(d.ur)).attr("cy", d => y(d.share)).attr("r", 11)
      .attr("aria-label", d => `${d.name}: average unemployment rate ${pct(d.ur)}, rank ${d.urRank} of 15; long-term share ${pct(d.share)}; ${per}.`)
      .on("pointerenter", (e, d) => setHover(d.code))
      .on("pointermove", (e, d) => showTip(e, `<div class="t">${d.name} · ${per}</div>` +
        tr("Unemployment rate", `${pct(d.ur)} · rank ${d.urRank} of 15`) + tr("Long-term share", pct(d.share)) +
        tr("Ontario long-term share", pct(U.ont)) + tr("Quarters", d.n) + `<div class="m">Click to select.${ottawaNote(d.code)}</div>`))
      .on("pointerleave", () => { hideTip(); setHover(null); })
      .on("focus", (e, d) => setHover(d.code)).on("blur", () => setHover(null))
      .on("click", (e, d) => selectCMA(d.code))
      .on("keydown", (e, d) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); selectCMA(d.code); } });
    // V3: caption wording after the group's mock-up
    if (!STORY) note.textContent = `Each dot is one CMA. The x-axis shows the average unemployment rate over the selected quarters; the y-axis shows the long-term OW case share over the same quarters (${per}, ${U.ov.n} quarter${U.ov.n === 1 ? "" : "s"}` +
      (partial ? `; unemployment data start in ${monthFmt(UR_DATES[0])}, so the period's ${U.ov.total - U.ov.n} earlier quarters are left out` : "") +
      `). The horizontal line marks Ontario's long-term share (${pct(U.ont)}) for this period. Both axes rescale with the period.`;
  }

  // ---------- V3: "How stable is the relationship?" Spearman rank correlation per pandemic period + takeaway ----------
  function urPeriods() {
    return PERIOD3.map(([id, lab]) => ({ id, lab, U: urStats(periodById(id).range) }));
  }
  // The three periods disagree in direction (signs of ρ rounded to two decimals) → not a consistent indicator.
  const urDirectionChanges = p3 => new Set(p3.map(p => Math.sign(Math.round(p.U.rho * 100)))).size > 1;
  function renderF5Stability() {
    const p3 = urPeriods(), host = d3.select("#f5stab"); host.selectAll("*").remove();
    const rows = host.append("div").attr("class", "rho-rows").attr("role", "list");
    p3.forEach(p => {
      const on = p.id === S.period.id, v = p.U.rho;
      const row = rows.append("div").attr("class", "rho-row" + (on ? " on" : "")).attr("role", "listitem")
        .attr("aria-label", `${p.lab} the pandemic, ${ovText(p.U.ov)}: Spearman ${sgn2(v)}`);
      row.append("div").attr("class", "rho-lab").html(`${p.lab} the pandemic<span>${ovText(p.U.ov)}</span>`);
      row.append("div").attr("class", "rho-val").text(sgn2(v));
            // The bar starts at zero. Position and colour indicate the sign.
      const bar = row.append("div").attr("class", "rho-track").attr("aria-hidden", "true");
      bar.append("i")
        .attr("class", "rho-bar")
        .style("left", `${50 + Math.min(0, v) * 50}%`)
        .style("width", `${Math.abs(v) * 50}%`)
        .style("background-color", v < 0 ? "#c27e52" : "#70b5dd");
      bar.append("b").attr("class", "rho-zero");
    });
    const ax = host.append("div").attr("class", "rho-axis").attr("aria-hidden", "true");
    ["−1", "0", "+1"].forEach(t => ax.append("span").text(t));
        host.append("p").attr("class", "rho-note").text(
      "+1 = matching ranks; 0 = no rank correlation; −1 = reversed ranks. The three periods are fixed, independent of the selected period above. Unemployment data begin in 2011 Q1."
    );
    const sel = urStats(S.period.range);
    if (!PERIOD3.some(([id]) => id === S.period.id) && sel.st)
      host.append("p").attr("class", "rho-note").html(`Selected period (${ovText(sel.ov)}): <b>${sgn2(sel.rho)}</b>.`);
    document.getElementById("f5take").innerHTML = urDirectionChanges(p3)
      ? "The association changes across periods, so local unemployment alone is not a consistent indicator of which CMAs have higher long-term OW case shares."
      : "The direction is the same in all three periods, but with 15 CMAs this is a loose pattern, not an explanation of which CMAs have higher long-term OW case shares.";
  }

  // ---------- Step 3 cards (all computed) ----------
  function renderCards() {
    const peak = d3.greatest(ONT, d => d.share), ref = Q.get("2019 Q4");
    const st = periodStats(S.period.range).sort((a, b) => b.share - a.share), ont = ontPeriod(S.period.range);
    const names = a => a.map(d => d.name).join(", ");
    const pre = periodStats(periodById("pre").range).sort((a, b) => b.share - a.share);
    const post = periodStats(periodById("post").range).sort((a, b) => b.share - a.share);
    const rank = (arr, c) => arr.findIndex(d => d.code === c) + 1;
    const mover = d3.greatest(pre, d => Math.abs(rank(pre, d.code) - rank(post, d.code)));
    const { aboveAll, below90 } = persistence();
    const per = periodPhrase(S.period);
    // UR: rank correlations by pandemic period
    const p3 = urPeriods(), urP = p3.map(p => p.U), changes = urDirectionChanges(p3);
    // V3: after the pandemic, CMAs at least 2 pp above Ontario (Figure 2a's two "higher" classes) whose unemployment
    // rate is in the lowest third of the 15 (rank 11–15, 1 = highest); the example is the one with the highest share.
    const postU = urP[2], hiLow = postU.st.filter(d => divIdx(d.share - postU.ont) >= 3 && d.urRank >= 11).sort((a, b) => b.share - a.share);
    const shareRank = c => 1 + postU.st.filter(o => o.share > postU.st.find(d => d.code === c).share).length;
    const ordinalLow = d => { const k = 16 - d.urRank; return k === 1 ? "lowest" : `${k === 2 ? "2nd" : k === 3 ? "3rd" : k + "th"}-lowest`; };
    const cards = [
      { h: "The data support", li: [
        `Ontario's long-term share peaked at ${pct(peak.share)} in ${peak.label} with about as many long-term cases as in ${ref.label} (${int(ref.moa19)} vs ${int(peak.moa19)}) but fewer cases overall.`,
        `${per[0].toUpperCase() + per.slice(1)}, the highest shares were in ${names(st.slice(0, 3))}; the lowest in ${names(st.slice(-2))} (Ontario: ${pct(ont)}).`,
        `${joinP(below90.map(d => NAMES.get(d.code)))} had a lower long-term share than Ontario in at least 90% of quarters.`,
        `Rankings shift: ${mover.name} ranked ${rank(pre, mover.code)} of 15 before the pandemic and ${rank(post, mover.code)} of 15 after it.`,
        // V3: review wording; the numbers in brackets are the evidence (Figure 5)
        (changes ? "The association between local unemployment and long-term OW case shares varies across periods. Unemployment alone is not a consistent indicator of regional long-term OW patterns"
          : "The association between local unemployment and long-term OW case shares has the same direction in all three periods, but with 15 CMAs it is a loose pattern") +
          ` (Spearman rank correlation ${sgn2(urP[0].rho)} before, ${sgn2(urP[1].rho)} during and ${sgn2(urP[2].rho)} after the pandemic` +
          (urP[0].ov.n < urP[0].ov.total ? `; before = ${ovText(urP[0].ov)}, when unemployment data exist; Figure 5).` : "; Figure 5).")] },
      { h: "The data do not show", li: [
        "Why the total caseload fell in 2020–2021, or why it grew afterwards.",
        "How long a new case will last, or how likely any person is to stay on assistance.",
        "That a CMA's local services or policies caused its higher or lower share.",
        "Whether local unemployment causes changes in long-term OW case shares.",
        "Regional differences in need: a share of the caseload is not a rate per population."] },
      { h: "Priorities for further policy investigation", li: [
        aboveAll.length ? `Above Ontario before, during and after the pandemic: ${joinP(aboveAll.map(d => NAMES.get(d.code)))}${aboveAll.some(d => d.margin < 2) ? " (in at least one period by under 2 pp)" : ""}.` : "No CMA stayed above Ontario before, during and after the pandemic.",
        `Large rank changes, such as ${mover.name}, before reading any single quarter's ranking as stable.`,
        `Why the Ontario long-term share has risen again since ${d3.least(ONT.filter(d => d.date > peak.date), d => d.share).label} (compare with case counts in Figure 1a).`,
        hiLow.length
          ? `Why some CMAs, such as ${hiLow[0].name}, have high long-term OW case shares despite relatively low unemployment rates ` +
            `(after the pandemic: ${pct(hiLow[0].share)}, ${shareRank(hiLow[0].code) === 1 ? "the highest of the 15" : `rank ${shareRank(hiLow[0].code)} of 15`}, ` +
            `with the ${ordinalLow(hiLow[0])} unemployment rate, ${pct(hiLow[0].ur)}${hiLow[0].urTie ? ", tied" : ""}; Figure 5).`
          : "Which CMAs combine a high long-term share with a low unemployment rate after the pandemic (none is at least 2 pp above Ontario with an unemployment rate in the lowest third; Figure 5)."] },
    ];
    d3.select("#cards").selectAll("div.card").data(cards).join("div").attr("class", "card")
      .html(c => `<h3>${c.h}</h3><ul>${c.li.map(l => `<li>${l}</li>`).join("")}</ul>`);
  }

  function trim(el, max) {
    const full = el.textContent;
    if (el.getComputedTextLength() <= max) return;
    let t = full; while (t.length > 3 && el.getComputedTextLength() > max) { t = t.slice(0, -1); el.textContent = t + "…"; }
    d3.select(el).append("title").text(full);
  }
  function debounce(f, ms) { let t; return () => { clearTimeout(t); t = setTimeout(f, ms); }; }
})();
