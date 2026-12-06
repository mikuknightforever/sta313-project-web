(() => {
  "use strict";
  const bands = [
    {key: "moa19", label: "19+ months", color: "var(--q3-duration-19)"},
    {key: "moa1318", label: "13–18 months", color: "var(--q3-duration-1318)"},
    {key: "moa512", label: "5–12 months", color: "var(--q3-duration-512)"},
    {key: "moa04", label: "0–4 months", color: "var(--q3-duration-04)"}
  ];
  const periods = [["2009 Q2", "2019 Q4"], ["2019 Q4", "2022 Q1"], ["2022 Q1", "2026 Q1"], null];
  const state = {mode: "count", band: null, period: 0, index: 92};
  const bridge = window.ChapterBridge;
  const embedded = Boolean(bridge?.embedded);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const format = d3.format(",.0f"), percent = value => d3.format(".1f")(value) + "%";
  const $ = selector => document.querySelector(selector);
  const chrome = ".chapter-heading, .chart-tools, .chart-figure figcaption, .reading-note";
  let rows = [], charts = [], animation = 0, generation = 0;
  let stage = "window";
  let openingTime = 0, openingTick = 0, filmOpening = false;
  let tooltipPointer = null, tooltipScrollUntil = 0;
  const clamp = value => Math.max(0, Math.min(1, value));
  const ease = value => { const t = clamp(value); return t * t * (3 - 2 * t); };
  const date = (year, month) => new Date(Date.UTC(year, month - 1, 1));
  const covid = [date(2020, 3), new Date(Date.UTC(2023, 4, 31))];

  async function load() {
    $("#load-error").hidden = true;
    try {
      rows = await d3.csv("data/ont-sa-characteristic-ow-ont.csv", d => {
        const row = {date: date(+d.year, +d.month), label: d.year + " Q" + d.quarter, cases: +d.cases};
        bands.forEach(b => row[b.key] = +d[b.key]);
        row.share = row.moa19 / row.cases * 100;
        return row;
      });
      rows.sort((a, b) => a.date - b.date);
      if (!rows.length || rows.some(r => !Number.isFinite(r.share))) throw new Error("Invalid duration data");
      state.index = rows.length - 1;

      render();
      document.body.dataset.ready = "true";
      document.dispatchEvent(new Event("q3:storyready"));
    } catch (error) {
      $("#load-error").hidden = false;

      console.error(error);
    }
  }

  function draw(host, height, domain, tickFormat, label) {
    const width = host.clientWidth, m = {top: 24, right: host.clientWidth < 600 ? 12 : 100, bottom: 28, left: 48};
    const iw = width - m.left - m.right, ih = height - m.top - m.bottom;
    const x = d3.scaleUtc().domain(d3.extent(rows, r => r.date)).range([0, iw]);
    const y = d3.scaleLinear().domain(domain).nice().range([ih, 0]);
    const svg = d3.select(host).append("svg").attr("width", width).attr("height", height)
      .attr("role", "img").attr("aria-label", label);
    const g = svg.append("g").attr("transform", "translate(" + m.left + "," + m.top + ")");
    g.append("rect").attr("x", x(covid[0])).attr("width", x(covid[1]) - x(covid[0])).attr("height", ih).attr("fill", "#6a507d1a");
    if (host.id === "area") g.append("text").attr("x", x(covid[0]) + 4).attr("y", -8).attr("fill", "var(--muted)").attr("font-size", 10).text("Pandemic");
    if (periods[state.period]) {
      const [a, b] = periods[state.period].map(label => rows.find(r => r.label === label));
      g.append("rect").attr("x", x(a.date)).attr("width", x(b.date) - x(a.date)).attr("height", ih)
        .attr("fill", "#6a507d0b").attr("stroke", "#6a507d65");
    }
    g.append("g").attr("class", "grid").call(d3.axisLeft(y).ticks(4).tickSize(-iw).tickFormat(""));
    g.append("g").attr("class", "axis").call(d3.axisLeft(y).ticks(4).tickFormat(tickFormat).tickSizeOuter(0));
    g.append("g").attr("class", "axis time-axis").attr("transform", "translate(0," + ih + ")")
      .call(d3.axisBottom(x).ticks(d3.utcYear.every(width < 600 ? 5 : 2)).tickFormat(d3.utcFormat("%Y")).tickSizeOuter(0));
    const marks = g.append("g").attr("class", "data-marks");
    const cursor = g.append("g").attr("class", "cursor").attr("pointer-events", "none");
    cursor.append("line").attr("y1", 0).attr("y2", ih).attr("stroke", "var(--ink)").attr("stroke-width", 1).attr("stroke-dasharray", "3 3");
    cursor.append("circle").attr("r", 4).attr("fill", "var(--ink)").attr("stroke", "var(--bg)").attr("stroke-width", 2);
    const overlay = g.append("rect").attr("width", iw).attr("height", ih).attr("fill", "transparent")
      .attr("tabindex", 0).attr("role", "slider").attr("aria-label", "Explore quarter, use left and right arrow keys")
      .attr("aria-valuemin", 0).attr("aria-valuemax", rows.length - 1);
    overlay.on("pointermove pointerdown", event => {
      const moved = !tooltipPointer || tooltipPointer.x !== event.clientX || tooltipPointer.y !== event.clientY;
      tooltipPointer = {x: event.clientX, y: event.clientY};
      // Scrolling can move a new SVG beneath a stationary pointer. Only a fresh
      // inspection gesture should reopen a readout dismissed by navigation.
      if (event.type === "pointermove" && (!moved || performance.now() < tooltipScrollUntil)) return;
      const [px] = d3.pointer(event, overlay.node());
      state.index = d3.bisector(r => r.date).center(rows, x.invert(px));
      updateReadout();
      showTooltip(event.clientX, event.clientY);
    });
    overlay.on("pointerleave blur", hideTooltip);
    overlay.on("keydown", event => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      state.index = event.key === "Home" ? 0 : event.key === "End" ? rows.length - 1 :
        Math.max(0, Math.min(rows.length - 1, state.index + (event.key === "ArrowRight" ? 1 : -1)));
      updateReadout();
      const bounds = host.getBoundingClientRect();
      showTooltip(bounds.left + m.left + x(rows[state.index].date), bounds.top + 30);
    });
    return {svg, g, marks, x, y, cursor, ih, iw, m};
  }

  function render(animateMode = false) {
    if (!rows.length) return;
    hideTooltip();
    // Capture the currently drawn geometry, including an interrupted transition.
    // Both modes have the same quarterly vertices, so every boundary moves together.
    const previous = new Map();
    if (animateMode && !reduced.matches) {
      d3.select("#area").selectAll(".duration-area").each(function(layer) {
        previous.set(layer.key, this.getAttribute("d"));
      });
    }
    const previousLabels = Array.from(document.querySelectorAll("#area .band-label"), el => el.getAttribute("y"));
    const previousCursor = document.querySelector("#area .cursor circle")?.getAttribute("cy");
    d3.select("#area").selectAll("*").interrupt();
    $("#area").replaceChildren(); $("#line").replaceChildren();
    const share = state.mode === "share";
    const area = draw($("#area"), innerWidth < 700 ? 245 : 280,
      [0, share ? 100 : d3.max(rows, r => r.cases)],
      share ? v => v + "%" : v => v === 0 ? "0" : v / 1000 + "k",
      "Ontario open OW cases by duration, 2003 to 2026");
    const keys = state.band ? [state.band] : bands.map(b => b.key);
    const stacked = d3.stack().keys(keys).value((r, key) => share ? r[key] / r.cases * 100 : r[key])(rows);
    area.marks.selectAll("path").data(stacked).join("path").attr("class", "duration-area")
      .attr("fill", s => bands.find(b => b.key === s.key).color).attr("stroke", "var(--bg)").attr("stroke-width", .6)
      .attr("d", d3.area().x(d => area.x(d.data.date)).y0(d => area.y(d[0])).y1(d => area.y(d[1])));
    if (previous.size) {
      area.marks.selectAll(".duration-area").each(function(layer) {
        const path = d3.select(this), target = path.attr("d");
        if (previous.has(layer.key)) path.attr("d", previous.get(layer.key))
          .transition().duration(950).ease(d3.easeCubicInOut).attr("d", target);
      });
    }
    if (innerWidth >= 700) {
      stacked.forEach((layer, i) => {
        const last = layer.at(-1);
        const label = area.marks.append("text").attr("class", "band-label").attr("x", area.iw + 8)
          .attr("y", area.y((last[0] + last[1]) / 2)).attr("dy", ".35em")
          .attr("fill", "var(--ink)").attr("font-size", 10)
          .text(bands.find(b => b.key === layer.key).label);
        if (previous.size && previousLabels[i] != null) {
          const target = label.attr("y");
          label.attr("y", previousLabels[i]).transition().duration(950)
            .ease(d3.easeCubicInOut).attr("y", target);
        }
      });
    }
    $("#area-title").textContent = share ? "Share of OW cases by duration" : "OW cases by duration";
    const line = draw($("#line"), innerWidth < 700 ? 175 : 185, [0, 80], v => v + "%", "Share of Ontario OW cases open for 19 months or more");
    line.marks.append("path").datum(rows).attr("class", "share-line").attr("fill", "none").attr("stroke", "var(--accent)").attr("stroke-width", 2.5)
      .attr("d", d3.line().x(r => line.x(r.date)).y(r => line.y(r.share)));
    const points = periods[state.period] ? periods[state.period].map(label => rows.find(r => r.label === label)) : [d3.greatest(rows, r => r.share), rows.at(-1)];
    points.forEach((r, i) => {
      const px = line.x(r.date), py = line.y(r.share), right = px > line.iw * .7;
      line.marks.append("circle").attr("cx", px).attr("cy", py).attr("r", 4).attr("fill", "var(--accent)");
      line.marks.append("text").attr("x", px + (right ? -6 : 6)).attr("y", py - 12 - (i === 0 ? 2 : 0))
        .attr("text-anchor", right ? "end" : "start").attr("fill", "var(--ink)").attr("font-size", 11)
        .text(percent(r.share) + " · " + r.label);
    });
    charts = [area, line];
    updateReadout();
    if (previous.size && previousCursor != null) {
      const dot = area.cursor.select("circle"), target = dot.attr("cy");
      dot.attr("cy", previousCursor).transition().duration(950)
        .ease(d3.easeCubicInOut).attr("cy", target);
    }
  }

  function updateReadout() {
    const row = rows[state.index];
    if (!row) return;

    $("#readout").innerHTML = "<strong>" + row.label + "</strong>" +
      bands.map(b => '<div class="row"><span><i style="background:' + b.color + '"></i>' + b.label +
        '</span><span>' + format(row[b.key]) + " (" + percent(row[b.key] / row.cases * 100) + ")</span></div>").join("") +
      '<div class="row total"><span>All OW cases</span><span>' + format(row.cases) +
      '</span></div><small>Long-term share = 19+ months ÷ all OW cases</small>';
    document.querySelectorAll('[role="slider"]').forEach(el => {
      el.setAttribute("aria-valuenow", state.index);
      el.setAttribute("aria-valuetext", row.label + ", long-term share " + percent(row.share));
    });
    charts.forEach((chart, i) => {
      const value = i === 1 ? row.share : state.mode === "share" ? (state.band ? row[state.band] / row.cases * 100 : 100) : (state.band ? row[state.band] : row.cases);
      chart.cursor.attr("transform", "translate(" + chart.x(row.date) + ",0)");
      chart.cursor.select("circle").attr("cy", chart.y(value));
    });
  }

  function hideTooltip() {
    $("#readout").hidden = true;
  }

  function dismissScrollingTooltip() {
    tooltipScrollUntil = performance.now() + 150;
    hideTooltip();
  }

  function showTooltip(x, y) {
    if (stage !== "charts" || $("#analysis").inert || $("#analysis > .chapter").hidden ||
        document.body.dataset.q3View !== "charts" || (embedded && !bridge.active)) return;
    const tip = $("#readout");
    tip.hidden = false;
    const bounds = tip.getBoundingClientRect();
    tip.style.left = Math.max(8, Math.min(innerWidth - bounds.width - 8, x + 16)) + "px";
    tip.style.top = Math.max(8, Math.min(innerHeight - bounds.height - 8, y + 16)) + "px";
  }

  // Wheel-driven scene changes may prevent native scrolling and never fire
  // pointerleave. Capture intent as well as scroll (keyboard/touch/scrollbar).
  ["wheel", "touchmove", "scroll"].forEach(type =>
    addEventListener(type, dismissScrollingTooltip, {capture: true, passive: true}));
  addEventListener("blur", hideTooltip);
  document.addEventListener("visibilitychange", hideTooltip);

  bands.forEach(b => {
    const button = document.createElement("button");
    button.innerHTML = '<i style="--swatch:' + b.color + '"></i>' + b.label;
    button.setAttribute("aria-pressed", "false");
    button.addEventListener("click", () => {
      state.band = state.band === b.key ? null : b.key;
      document.querySelectorAll("#legend button").forEach((el, i) => el.setAttribute("aria-pressed", String(bands[i].key === state.band)));
      render();
    });
    $("#legend").append(button);
  });
  document.querySelectorAll("[data-mode]").forEach(button => button.addEventListener("click", () => {
    if (state.mode === button.dataset.mode) return;
    state.mode = button.dataset.mode;
    document.querySelectorAll("[data-mode]").forEach(el => el.setAttribute("aria-pressed", String(el === button)));
    render(true);
  }));
  $("#show-all").addEventListener("click", () => {
    state.band = null;
    document.querySelectorAll("#legend button").forEach(el => el.setAttribute("aria-pressed", "false"));
    render();
  });
  $("#retry").addEventListener("click", load);
  new ResizeObserver(() => render()).observe($("#area"));

  function setStage(next) {
    hideTooltip();
    stage = next;
    $("#intro").dataset.stage = next;
  }

  function finish(options = {}) {
    cancelAnimationFrame(animation);
    generation++;
    setStage("charts");
    $("#intro").hidden = true;
    $("#analysis").inert = false;
    $("#analysis").style.opacity = "1";
    document.body.classList.add("entered");
    document.querySelectorAll(".data-marks").forEach(el => el.style.clipPath = "");
    document.querySelectorAll(chrome).forEach(el => el.style.opacity = "");
    if (options.resetScroll !== false) scrollTo({top: 0, behavior: "instant"});
    if (options.focus !== false && (!embedded || bridge.active)) $("#chapter-title").focus({preventScroll: true});
  }

  function drawOrbit(morph = 0) {
    const rect = $("#area").getBoundingClientRect(), chart = charts[0];
    const y = chart ? rect.top + chart.m.top + chart.ih : innerHeight * .75;
    const x = rect.left + (chart ? chart.m.left : 48);
    const width = chart ? chart.iw : Math.max(1, rect.width - 60);
    const points = d3.range(61).map(i => {
      const u = i / 60;
      return [(1 - morph) * innerWidth * (.08 + .84 * u) + morph * (x + width * u),
        (1 - morph) * innerHeight * (.62 - .53 * Math.sin(u * Math.PI)) + morph * y];
    });
    $("#orbit").setAttribute("d", d3.line()(points));
  }

  function showQuestion(options = {}) {
    cancelAnimationFrame(animation);
    openingTime = 4400; openingTick = 0;
    setStage("question");
    $(".room").style.opacity = "0";
    $(".sky").style.background = "#101417";
    $(".city").style.filter = "brightness(.55)";
    $(".city").style.opacity = "1";
    $("#scene").style.transform = "translate(-50%,-50%) scale(1.45)";
    $(".sun").style.opacity = "0";
    $(".moon").style.opacity = "0";
    $(".question").style.opacity = "1";
    $(".question").style.transform = "none";
    $(".sky-track").style.opacity = "1";
    drawOrbit();
    $("#enter").hidden = true;
    $("#continue").hidden = false;
    if (options.focus !== false && (!embedded || bridge.active)) $("#continue").focus({preventScroll: true});
  }

  function returnToQuestion() {
    returnToWindow();
    showQuestion({focus: false});
  }

  function drawOpening() {
    const t = openingTime / 1000, entry = ease(t / 1.2);
    // The host holds the actual film frame over this entrance. Do not blend
    // the differently cropped standalone window into that shared shot.
    $(".room").style.opacity = filmOpening ? 0 : 1 - entry;
    $(".city").style.opacity = filmOpening ? ease((t - 1) / .2) : 1;
    $("#scene").style.transform = "translate(-50%,-50%) scale(" + (1 + entry * .45) + ")";
    const dusk = ease((t - 2.1) / 1.1), night = ease((t - 3) / .6);
    $(".sky").style.background = d3.interpolateRgb(d3.interpolateRgb("#f6cfbc", "#be7950")(dusk), "#101417")(night);
    $(".city").style.filter = "brightness(" + (1 - night * .55) + ")";
    const rise = (selector, phase) => {
      const u = clamp(phase), el = $(selector);
      el.style.left = (8 + 84 * u) + "%";
      el.style.top = (62 - 53 * Math.sin(u * Math.PI)) + "%";
      el.style.opacity = phase >= 0 && phase <= 1 ? Math.min(1, u * 12, (1 - u) * 12) : 0;
    };
    rise(".sun", (t - 1.2) / 1.6);
    rise(".moon", (t - 2.8) / 1.6);
    $(".question").style.opacity = ease((t - 3.1) / .7);
    $(".question").style.transform = "translateY(" + (20 * (1 - ease((t - 3.1) / .7))) + "px)";
    drawOrbit();
    $(".sky-track").style.opacity = ease((t - 3.6) / .6);
  }

  function animateOpening() {
    const token = ++generation;
    openingTick = performance.now();
    function frame(now) {
      if (token !== generation || stage !== "opening" || (embedded && !bridge.active)) return;
      if (filmOpening && window.frameElement?.dataset.filmEntry === "true" && !$(".city").complete) {
        openingTick = now;
        animation = requestAnimationFrame(frame);
        return;
      }
      openingTime = Math.min(4400, openingTime + Math.max(0, now - openingTick));
      openingTick = now;
      drawOpening();
      if (openingTime >= 4400) showQuestion({focus: false});
      else animation = requestAnimationFrame(frame);
    }
    animation = requestAnimationFrame(frame);
  }

  function play() {
    if (embedded && !bridge.active) return;
    if (stage !== "window") return;
    filmOpening = embedded && window.frameElement?.dataset.filmEntry === "true";
    if (filmOpening) window.frameElement.dataset.filmEntryReady = "true";
    $("#enter").hidden = true;
    if (reduced.matches) { showQuestion({focus: false}); return; }
    setStage("opening");
    // Start moving immediately, while retaining the window-to-sky expansion.
    // Jumping straight to sunrise would cut to the already enlarged scene.
    openingTime = 0;
    drawOpening();
    animateOpening();
  }

  function enterFromFilm() {
    returnToWindow();
    play();
  }

  function continueToCharts() {
    if (embedded && !bridge.active) return;
    if (stage !== "question") return;
    $("#continue").hidden = true;
    if (reduced.matches) { finish(); return; }
    setStage("transition");
    const start = performance.now(), token = ++generation;
    const palette = getComputedStyle(document.documentElement);
    const night = palette.getPropertyValue("--q3-night").trim();
    const mist = palette.getPropertyValue("--q3-mist").trim();
    const paper = palette.getPropertyValue("--q3-paper").trim();
    const plum = palette.getPropertyValue("--q3-plum").trim();
    $("#intro").style.background = "transparent";
    scrollTo({top: 0, behavior: "instant"});
    function frame(now) {
      if (token !== generation) return;
      const t = (now - start) / 1000;
      $("#scene").style.opacity = 1 - ease(t / .85);
      $(".question").style.opacity = 1 - ease(t / .75);
      const wash = ease((t - .22) / .98);
      $(".sky").style.background = wash < .75
        ? d3.interpolateRgb(night, mist)(wash / .75)
        : d3.interpolateRgb(mist, paper)((wash - .75) / .25);
      $(".sky").style.opacity = 1 - ease((t - .88) / .56);
      $(".sky-track").style.setProperty("--orbit-ink", d3.interpolateRgb("#bcd7ee", plum)(wash));
      $(".sky-track").style.opacity = 1 - ease((t - 1.1) / .7);
      drawOrbit(ease(t / 1.3));
      $("#analysis").style.opacity = ease((t - .35) / 1.3);
      document.querySelectorAll(chrome).forEach(el => el.style.opacity = ease((t - 1.05) / .65));
      document.querySelectorAll(".data-marks").forEach(el => el.style.clipPath = "inset(" + ((1 - ease((t - .65) / 1.1)) * 100) + "% 0 0 0)");
      if (t >= 1.8) finish();
      else animation = requestAnimationFrame(frame);
    }
    animation = requestAnimationFrame(frame);
  }

  function returnToWindow({focus = false} = {}) {
    cancelAnimationFrame(animation); generation++;
    openingTime = 0; openingTick = 0;
    setStage("window");
    scrollTo({top: 0, behavior: "instant"});
    document.body.classList.remove("entered");
    $("#readout").hidden = true;
    $("#analysis").inert = true; $("#analysis").style.opacity = "0";
    $("#intro").hidden = false; $("#intro").removeAttribute("style");
    ["#scene", ".room", ".city", ".sky", ".sun", ".moon", ".question", ".sky-track"].forEach(selector => $(selector).removeAttribute("style"));
    $("#orbit").setAttribute("d", "");
    $("#continue").hidden = true;
    $("#enter").hidden = false;
    if (focus && (!embedded || bridge.active)) $("#enter").focus({preventScroll: true});
  }
  function replay() {
    if (embedded) enterFromFilm();
    else returnToWindow({focus: true});
  }
  $("#enter").addEventListener("click", play);
  $("#continue").addEventListener("click", continueToCharts);
  $("#skip").addEventListener("click", finish);
  $("#replay").addEventListener("click", replay);
  // The whole-chapter scroll controller uses the same opening and chart
  // transitions as the optional keyboard/click controls.
  window.q3StoryFlow = {
    play, replay, enterFromFilm, continueToCharts, returnToQuestion, returnToWindow,
    finish: () => finish({focus: false}),
    getState: () => ({stage, ready: rows.length > 0, openingTime, filmOpening}),
  };
  reduced.addEventListener("change", () => {
    if (!reduced.matches) return;
    if (stage === "opening") showQuestion();
    if (stage === "transition") finish();
  });
  addEventListener("resize", () => { if (stage === "question") drawOrbit(); });
  if (embedded) {
    // Arrival at the film's window starts this chapter's own day-to-night
    // sequence; it is not a substitute for that sequence's sun and moon.
    $("#replay").textContent = "Revisit opening";
    $("#replay").setAttribute("aria-label", "Revisit the opening scene");
    bridge.onActiveChange(active => {
      if (!active) {
        if (stage === "opening") {
          cancelAnimationFrame(animation); animation = 0; openingTick = 0;
        }
        else if (stage === "transition") finish({focus: false, resetScroll: false});
        d3.selectAll("#area *").interrupt();
        $("#readout").hidden = true;
      } else if (stage === "opening") animateOpening();
      else if (rows.length && stage === "charts" && !$("#analysis > .chapter").hidden && $("#area").clientWidth > 0) render();
    });
  }
  load();
})();
