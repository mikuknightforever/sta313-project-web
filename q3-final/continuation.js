/* Regional continuation adapted from Kunjing Tian's scroll-story.js,
   sta313-project-docs 057dfc5. The existing map remains the first scene;
   shared CMA outlines travel into the ranking and unemployment comparison. */
"use strict";
(() => {
  const journey = document.getElementById("regional-journey");
  const stage = document.getElementById("regional-stage");
  const stack = document.getElementById("regional-scene-stack");
  const scenes = [...stack.querySelectorAll(".regional-scene")];
  const contents = scenes.map(scene => scene.querySelector(".scene-content"));
  const names = scenes.map(scene => scene.dataset.scene);
  const heading = document.getElementById("regional-scene-title");
  const headings = [
    "Where is the long-term share higher, and does it last?",
    "Where is the long-term share higher, and does it last?",
    "Does unemployment align with long-term OW patterns?",
  ];
  const next = document.getElementById("next-scene");
  const previous = document.getElementById("previous-scene");
  const hint = document.getElementById("regional-scroll-hint");
  const overlay = document.getElementById("entity-transition");
  const host = document.getElementById("entity-glyphs");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const NS = "http://www.w3.org/2000/svg", samples = 40;
  const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
  const smooth = value => value * value * (3 - 2 * value);
  const mix = (a, b, value) => a + (b - a) * value;
  const phase = (value, from, to) => smooth(clamp((value - from) / (to - from)));
  const span = () => Math.max(1, (journey.offsetHeight - innerHeight) / (scenes.length - 1));
  function scrollPosition() {
    const distance = span();
    const value = clamp((scrollY - journey.offsetTop) / distance, 0, names.length - 1);
    const nearest = Math.round(value);
    // Browsers can round scrollTo() to a nearby pixel on fractional scene boundaries.
    return Math.abs(value - nearest) * distance <= 1 ? nearest : value;
  }
  const hosted = parent !== window && window.frameElement?.id === "regional-frame";
  let parentActive = !hosted, bridgeActive = window.ChapterBridge?.active ?? true;
  let enabled = false, ready = false, active = 0, position = 0;
  let raf = 0, navAnimation = 0, transition = null, settleTimer = 0;
  let dirty = true, cache = [[], []], glyphBoundary = -1, glyphs = [];
  let periodChanging = false;
  let wheelAt = 0, wheelTotal = 0, gestureUsed = false, readDuringGesture = false, touch = null;
  let settledUntil = 0, settledDirection = 0;
  let pickerWheelAt = 0, pickerDelta = 0;
  const animated = ".ranking-topline,.rho-row,.rho-axis,.rho-note,.take-box,#f2map g.blk,#f3 .f3dot,#f5a .f5dot";

  function resetTransforms() {
    stack.querySelectorAll(animated).forEach(node => { node.style.opacity = ""; node.style.transform = ""; });
    scenes.forEach(scene => {
      scene.style.transform = "none";
      scene.style.clipPath = "none";
      scene.querySelector(".scene-content").style.transform = "none";
    });
  }
  const point = (matrix, x, y, origin) => ({
    x: matrix.a * x + matrix.c * y + matrix.e - origin.left,
    y: matrix.b * x + matrix.d * y + matrix.f - origin.top,
  });
  function circle(node, origin) {
    const matrix = node.getScreenCTM();
    if (!matrix) return null;
    const row = node.closest("g.r"), code = node.dataset.code || row?.dataset.code;
    const center = point(matrix, +node.getAttribute("cx"), +node.getAttribute("cy"), origin);
    const radius = +node.getAttribute("r") * Math.hypot(matrix.a, matrix.b);
    if (!code || !Number.isFinite(center.x + center.y + radius) || radius <= 0) return null;
    return { code, name: node.dataset.name || row?.dataset.name || code,
      center, kind: "point", node, fill: getComputedStyle(node).fill,
      selected: node.classList.contains("sel") || row?.classList.contains("sel"),
      points: Array.from({ length: samples }, (_, i) => ({
        x: center.x + Math.cos(i / samples * Math.PI * 2) * radius,
        y: center.y + Math.sin(i / samples * Math.PI * 2) * radius,
      })),
    };
  }
  function block(group, origin) {
    const path = group.querySelector(".rim") || group.querySelector(".sym");
    const top = group.querySelector(".sym");
    if (!path || !top) return null;
    const matrix = path.getScreenCTM(), length = path.getTotalLength(), bounds = path.getBBox();
    if (!matrix || !Number.isFinite(length) || length <= 0) return null;
    return { code: group.dataset.code, name: group.dataset.name || group.dataset.code,
      center: point(matrix, bounds.x + bounds.width / 2, bounds.y + bounds.height / 2, origin),
      kind: "block", node: top, fill: getComputedStyle(top).fill,
      selected: group.getAttribute("aria-pressed") === "true",
      points: Array.from({ length: samples }, (_, i) => {
        const value = path.getPointAtLength(length * i / samples);
        return point(matrix, value.x, value.y, origin);
      }),
    };
  }
  function anchors(index, origin) {
    if (index === 0) return [...document.querySelectorAll("#f2map g.blk[data-code]")].map(node => block(node, origin)).filter(Boolean);
    if (index === 1 && !document.getElementById("tableWrap").hidden) return [];
    return [...document.querySelectorAll(index === 1 ? "#f3 .f3dot" : "#f5a .f5dot")].map(node => circle(node, origin)).filter(Boolean);
  }
  function measure() {
    resetTransforms();
    const origin = stage.getBoundingClientRect(), bounds = stack.getBoundingClientRect();
    overlay.setAttribute("viewBox", `0 0 ${stage.clientWidth} ${stage.clientHeight}`);
    const clip = document.getElementById("entity-clip-rect");
    Object.entries({ x: bounds.left - origin.left, y: bounds.top - origin.top, width: bounds.width, height: bounds.height })
      .forEach(([key, value]) => clip.setAttribute(key, value));
    const all = scenes.map((_, index) => anchors(index, origin));
    cache = [0, 1].map(index => {
      const targets = new Map(all[index + 1].map(item => [item.code, item]));
      return all[index].filter(item => targets.has(item.code))
        .map(source => ({ source, target: targets.get(source.code) }))
        .sort((a, b) => a.source.code.localeCompare(b.source.code));
    });
    glyphBoundary = -1;
    dirty = false;
  }
  function prepareGlyphs(boundary, pairs) {
    if (glyphBoundary === boundary && glyphs.length === pairs.length) return;
    host.replaceChildren();
    glyphs = [];
    glyphBoundary = boundary;
    pairs.forEach(({ source }) => {
      const group = document.createElementNS(NS, "g"), path = document.createElementNS(NS, "path"), label = document.createElementNS(NS, "text");
      group.dataset.code = source.code;
      path.setAttribute("class", "travelling-cma");
      label.setAttribute("class", "travelling-label");
      label.textContent = source.name;
      group.append(path, label); host.append(group); glyphs.push({ group, path, label });
    });
  }
  function morph(boundary, value, from, to, progress) {
    const pairs = cache[boundary];
    // Empty periods have no unemployment points. Keep the real no-data panel.
    if (!pairs.length) { host.replaceChildren(); glyphs = []; glyphBoundary = -1; return false; }
    prepareGlyphs(boundary, pairs);
    overlay.style.visibility = "visible";
    Object.assign(overlay.dataset, { from: names[from], to: names[to], progress: progress.toFixed(3), morphProgress: value.toFixed(3) });
    pairs.forEach(({ source, target }, index) => {
      const local = clamp((value - .055 - index / Math.max(1, pairs.length - 1) * .12) / .765);
      const eased = smooth(local), shape = source.kind === "block" ? phase(local, 0, .43) : eased;
      const cx = mix(source.center.x, target.center.x, eased);
      const cy = mix(source.center.y, target.center.y, eased) + Math.sin(eased * Math.PI) * (index % 2 ? 1 : -1) * (12 + index % 4 * 7);
      const points = source.points.map((value, i) => ({
        x: cx + mix(value.x - source.center.x, target.points[i].x - target.center.x, shape),
        y: cy + mix(value.y - source.center.y, target.points[i].y - target.center.y, shape),
      }));
      const glyph = glyphs[index], start = from < to ? source : target, end = from < to ? target : source;
      Object.assign(glyph.group.dataset, { fromX: String(start.center.x), fromY: String(start.center.y), toX: String(end.center.x), toY: String(end.center.y), x: String(cx), y: String(cy) });
      glyph.path.setAttribute("d", "M" + points.map(value => `${value.x.toFixed(2)},${value.y.toFixed(2)}`).join("L") + "Z");
      glyph.path.setAttribute("fill", d3.interpolateRgb(source.fill, target.fill)(eased));
      glyph.path.setAttribute("stroke", source.selected || target.selected ? "#294e49" : "#fffdf5");
      glyph.path.setAttribute("stroke-width", source.selected || target.selected ? "2" : "1");
      glyph.group.style.opacity = phase(value, 0, .11) * (1 - phase(local, .93, 1));
      glyph.label.setAttribute("x", cx + 12); glyph.label.setAttribute("y", cy - 10);
      glyph.label.style.opacity = source.selected || target.selected ? phase(local, .08, .25) * (1 - phase(local, .8, 1)) : 0;
      target.node.style.opacity = phase(local, .91, 1);
    });
    return true;
  }
  function update() {
    raf = 0;
    position = transition ? mix(transition.from, transition.to, transition.t) : scrollPosition();
    const from = transition ? transition.from : Math.min(1, Math.floor(position));
    const to = transition ? transition.to : from + 1;
    const raw = transition ? transition.t : position >= 2 ? 1 : position - from;
    const t = reduced.matches ? (raw >= .5 ? 1 : 0) : raw;
    const index = t >= .5 ? to : from, moving = t > 0 && t < 1, direction = to > from ? 1 : -1;
    if (index !== active || stage.dataset.scene !== names[index]) {
      active = index;
      stage.dataset.scene = names[index];
      window.regionStory?.setScene(names[index]);
      heading.textContent = headings[index];
      document.getElementById("regional-question-number").textContent = index === 2 ? "3" : "2";
      document.getElementById("tip").hidden = true;
    }
    const periods = window.regionStory?.periodIds;
    const periodIndex = periods?.indexOf(window.regionStory.getState().period.id) ?? 0;
    const lastPeriod = periodIndex === periods?.length - 1;
    next.textContent = index === 0 ? "Compare regional ranks" : index === 1 ? "Explore unemployment context"
      : lastPeriod ? "Back to the map" : "Next period";
    previous.disabled = moving || periodChanging || (index === 0 && periodIndex === 0 && !hosted);
    next.disabled = !ready || moving || periodChanging;
    hint.textContent = index === 2 && lastPeriod && window.ChapterBridge?.embedded
      ? "Scroll down to return to the room" : index === 2 && lastPeriod ? "Scroll back to compare" : "Scroll to continue";
    const sameHeading = headings[from] === headings[to];
    heading.style.opacity = !moving || sameHeading ? 1 : t < .5 ? 1 - phase(t, .08, .43) : phase(t, .55, .92);
    resetTransforms();
    if (moving && dirty) measure();
    const shared = moving && Math.abs(to - from) === 1 && !reduced.matches && morph(Math.min(from, to), direction > 0 ? t : 1 - t, from, to, t);
    if (!shared) overlay.style.visibility = "hidden";
    scenes.forEach((scene, i) => {
      const isFrom = i === from, isTo = i === to, visible = (isFrom && t < 1) || (isTo && t > 0);
      let opacity = visible ? 1 : 0;
      if (shared && isFrom) opacity = 1 - phase(t, 0, .35);
      if (shared && isTo) opacity = phase(t, .48, .98);
      scene.style.opacity = opacity;
      scene.style.visibility = visible ? "visible" : "hidden";
      scene.style.zIndex = isTo ? "2" : "1";
      scene.style.pointerEvents = i === index && !moving ? "auto" : "none";
      scene.inert = i !== index || moving;
      scene.setAttribute("aria-hidden", String(i !== index || moving));
      if (moving && visible) {
        const offset = (isFrom ? -direction * t : direction * (1 - t)) * stack.clientHeight;
        scene.style.clipPath = "inset(0)";
        scene.style.transform = `translate3d(0,${offset}px,0)`;
        scene.querySelector(".scene-content").style.transform = `translate3d(0,${-offset * .78}px,0)`;
      }
    });
    if (moving && !reduced.matches && to === 2) {
      scenes[2].querySelectorAll(".rho-row").forEach((node, index) => {
        const value = phase(t, .6 + index * .06, .82 + index * .06);
        node.style.opacity = value; node.style.transform = `translateX(${(1 - value) * 20}px)`;
      });
      scenes[2].querySelectorAll(".rho-axis,.rho-note,.take-box").forEach(node => { node.style.opacity = phase(t, .79, 1); });
    }
    Object.assign(stage.dataset, { transition: moving ? "moving" : "settled", position: position.toFixed(3), paused: String(!enabled) });
    document.getElementById("reading-progress").style.transform = `scaleX(${position / 2})`;
  }
  function requestUpdate() { if (!raf) raf = requestAnimationFrame(update); }
  function stopAnimation(discard = false) {
    cancelAnimationFrame(navAnimation); navAnimation = 0;
    clearTimeout(settleTimer);
    if (discard) transition = null;
  }
  function markSettled(direction) {
    // Give each newly arrived view a reading stop without locking reversal.
    settledDirection = direction;
    wheelAt = performance.now(); settledUntil = wheelAt + 220;
    wheelTotal = direction * 24; gestureUsed = true; readDuringGesture = false;
  }
  function animate() {
    if (!enabled || !transition || navAnimation) return;
    const initial = transition.t, started = performance.now(), duration = Math.max(180, 1450 * (1 - initial));
    function tick(time) {
      if (!enabled || !transition) { navAnimation = 0; return; }
      const value = clamp((time - started) / duration);
      const eased = value * value * value * (value * (value * 6 - 15) + 10);
      transition.t = mix(initial, 1, eased);
      scrollTo({ top: journey.offsetTop + mix(transition.from, transition.to, transition.t) * span(), behavior: "instant" });
      update();
      if (value < 1) navAnimation = requestAnimationFrame(tick);
      else {
        markSettled(Math.sign(transition.to - transition.from));
        navAnimation = 0; transition = null; dirty = true; requestUpdate();
        if (document.activeElement === document.body) focusScene(); }
    }
    navAnimation = requestAnimationFrame(tick);
  }
  function showScene(scene, { instant = false } = {}) {
    const index = names.indexOf(scene);
    if (index < 0) return;
    if (instant || reduced.matches) {
      stopAnimation(true);
      position = index;
      scrollTo({ top: journey.offsetTop + index * span(), behavior: "instant" });
      dirty = true; update();
      if (document.activeElement === document.body && enabled) focusScene();
      return;
    }
    if (!enabled || !ready || transition || periodChanging || index === active) return;
    transition = { from: active, to: index, t: 0 };
    dirty = true; animate();
  }
  function applyActive() {
    const value = parentActive && bridgeActive && !document.hidden;
    if (enabled === value) return;
    enabled = value;
    stage.dataset.active = String(enabled);
    window.regionStory?.setActive(enabled);
    wheelTotal = 0; gestureUsed = false; readDuringGesture = false; touch = null;
    if (!enabled) { stopAnimation(); if (raf) cancelAnimationFrame(raf); raf = 0; stage.dataset.paused = "true"; }
    else {
      window.regionStory?.refresh(); dirty = true; update(); animate();
    }
  }
  function canScroll(target, delta) {
    for (let node = target; node && node !== stage; node = node.parentElement) {
      if (node.scrollHeight <= node.clientHeight + 2 || !/(auto|scroll)/.test(getComputedStyle(node).overflowY)) continue;
      if (delta > 0 && node.scrollTop + node.clientHeight < node.scrollHeight - 2) return true;
      if (delta < 0 && node.scrollTop > 2) return true;
    }
    return false;
  }
  function focusScene() {
    contents[active].focus({ preventScroll: true });
  }
  function placeScene(index, bottom = false) {
    const hadSceneFocus = stack.contains(document.activeElement);
    contents[index].scrollTop = bottom ? contents[index].scrollHeight : 0;
    contents[index].querySelectorAll('.stab-panel').forEach(node => { node.scrollTop = bottom ? node.scrollHeight : 0; });
    showScene(names[index], { instant: true });
    if (hadSceneFocus || document.activeElement === document.body) focusScene();
  }
  async function changePeriod(id, index = 0, bottom = false, instant = false) {
    if (!enabled || !ready || periodChanging || transition) return;
    periodChanging = true;
    gestureUsed = true;
    const animatePeriod = !reduced.matches && (active !== index || id !== window.regionStory.getState().period.id);
    let fade;
    try {
      update();
      if (animatePeriod && !instant) {
        fade = stack.animate([{ opacity: 1 }, { opacity: .2 }], { duration: 160, fill: "forwards", easing: "ease-in" });
        await fade.finished;
      }
      if (!enabled) return;
      window.regionStory.setPeriod(id);
      if (!instant) placeScene(index, bottom);
      fade?.cancel();
      if (animatePeriod) {
        fade = stack.animate([
          { opacity: .2, transform: `translateY(${bottom ? -12 : 12}px)` },
          { opacity: 1, transform: "translateY(0)" },
        ], { duration: 260, easing: "ease-out" });
        await fade.finished;
      }
    } finally {
      fade?.cancel();
      periodChanging = false;
      if (enabled) {
        if (!instant && animatePeriod) markSettled(bottom ? -1 : 1);
        update();
      }
    }
  }
  function step(direction) {
    if (!enabled || !ready || transition || periodChanging) return;
    const story = window.regionStory;
    const index = story.periodIds.indexOf(story.getState().period.id);
    if (direction > 0 && active === 2 && index < story.periodIds.length - 1) {
      changePeriod(story.periodIds[index + 1]);
    } else if (direction < 0 && active === 0) {
      if (index > 0) changePeriod(story.periodIds[index - 1], 2, true);
      else if (hosted) parent.postMessage({type:"q3:regional-boundary", direction}, location.origin);
    } else {
      const target = active + direction;
      if (!names[target]) {
        // Only the last preset's context exits Q3; earlier contexts advance
        // to the next preset, keeping every map/ranking/context stop intact.
        if (hosted) parent.postMessage({type:"q3:regional-boundary", direction}, location.origin);
        return;
      }
      contents[target].scrollTop = direction < 0 ? contents[target].scrollHeight : 0;
      contents[target].querySelectorAll('.stab-panel').forEach(node => { node.scrollTop = direction < 0 ? node.scrollHeight : 0; });
      showScene(names[target]);
    }
  }
  function scrollRoom(target, delta) {
    return canScroll(target, delta) || Boolean(readingPanel(delta));
  }
  function readingPanel(delta) {
    // Short desktop windows can overflow the conclusion independently of
    // the scatterplot. Read that column before advancing a scene or preset.
    return [contents[active], contents[active].querySelector('.stab-panel')]
      .find(node => node && canScroll(node, delta));
  }
  const nativeControls = "input,select,textarea,button,summary,a";
  const interactive = nativeControls + ",[role=button]";
  function scrollIntent(delta, target = null) {
    if (!enabled || !ready || !delta) return false;
    const now = performance.now(), direction = Math.sign(delta);
    if (now - wheelAt > 190 || (wheelTotal && Math.sign(wheelTotal) !== direction)) {
      wheelTotal = 0; gestureUsed = false; readDuringGesture = false;
    }
    wheelAt = now;
    if (!transition && !periodChanging && !gestureUsed && scrollRoom(target, delta)) {
      readDuringGesture = true;
      if (target && canScroll(target, delta)) return false;
      readingPanel(delta).scrollBy({top:delta, behavior:'instant'});
      return true;
    }
    if (direction === settledDirection && now < settledUntil) { gestureUsed = true; return true; }
    if (transition || periodChanging || gestureUsed || readDuringGesture) return true;
    if (Math.sign(delta) !== Math.sign(wheelTotal)) wheelTotal = 0;
    wheelTotal += delta;
    if (Math.abs(wheelTotal) >= 24) { gestureUsed = true; step(Math.sign(wheelTotal)); }
    return true;
  }
  function scrollPeriodPicker(delta) {
    const now = performance.now();
    if (now - pickerWheelAt > 180 || Math.sign(delta) !== Math.sign(pickerDelta)) pickerDelta = 0;
    pickerWheelAt = now;
    pickerDelta += delta;
    if (Math.abs(pickerDelta) < 24) return;
    const direction = Math.sign(pickerDelta);
    pickerDelta = 0;
    const story = window.regionStory;
    const current = story.periodIds.indexOf(story.getState().period.id);
    const next = story.periodIds[current + direction];
    if (next) window.regionContinuation.selectPeriod(next);
  }
  addEventListener("wheel", event => {
    if (!enabled || !ready || event.ctrlKey || !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY) || event.target.closest("input,select,textarea,.brush")) return;
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1);
    if (event.target.closest(".period-nav")) {
      if (event.cancelable) event.preventDefault();
      scrollPeriodPicker(delta);
      return;
    }
    if (scrollIntent(delta, event.target) && event.cancelable) event.preventDefault();
  }, { passive: false });
  addEventListener("touchstart", event => {
    if (!enabled || !ready || event.touches.length !== 1 || transition || periodChanging || event.target.closest(nativeControls)) { touch = null; return; }
    touch = { x: event.touches[0].clientX, y: event.touches[0].clientY, target: event.target, inner: false };
  }, { passive: true });
  addEventListener("touchmove", event => {
    if (!touch || event.touches.length !== 1) return;
    const value = event.touches[0];
    const delta = touch.y - value.clientY;
    if (Math.abs(delta) <= 8 || Math.abs(value.clientX - touch.x) >= Math.abs(delta)) return;
    if (touch.inner || canScroll(touch.target, delta)) { touch.inner = true; return; }
    if (event.cancelable) event.preventDefault();
    const panel = readingPanel(delta);
    if (panel) {
      panel.scrollTop += delta;
      touch.inner = true;
    }
  }, { passive: false });
  addEventListener("touchend", event => {
    if (!touch) return;
    const value = event.changedTouches[0], dy = touch.y - value.clientY, dx = touch.x - value.clientX;
    if (!touch.inner && !scrollRoom(touch.target, dy) && Math.abs(dy) > 44 && Math.abs(dy) > Math.abs(dx)) step(Math.sign(dy));
    touch = null;
  }, { passive: true });
  addEventListener("touchcancel", () => { touch = null; });
  addEventListener("keydown", event => {
    if (!enabled || !ready || event.defaultPrevented || event.target.closest(interactive) || event.altKey || event.ctrlKey || event.metaKey) return;
    if (!["ArrowRight", "ArrowDown", "PageDown", " ", "ArrowLeft", "ArrowUp", "PageUp", "Home", "End"].includes(event.key)) return;
    const backwards = ["ArrowLeft", "ArrowUp", "PageUp", "Home"].includes(event.key) || event.shiftKey;
    const direction = backwards ? -1 : 1;
    if (!transition && !periodChanging && canScroll(event.target, direction) && !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    if (transition || periodChanging) return;
    const panel = readingPanel(direction);
    if (panel) {
      const distance = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key) ? 48 : panel.clientHeight * .9;
      panel.scrollTop += direction * distance;
    } else if (!event.repeat) step(direction);
  });
  previous.addEventListener("click", () => step(-1));
  next.addEventListener("click", () => {
    const story = window.regionStory;
    if (active === 2 && story.getState().period.id === story.periodIds.at(-1)) placeScene(0);
    else if (active > 0 && canScroll(contents[active], 1)) {
      contents[active].scrollTo({ top: contents[active].scrollHeight, behavior: reduced.matches ? "instant" : "smooth" });
    }
    else step(1);
  });
  addEventListener("scroll", () => {
    if (!enabled || transition) return;
    requestUpdate(); clearTimeout(settleTimer);
    settleTimer = setTimeout(() => {
      const value = scrollPosition(), target = Math.round(value);
      if (!enabled || value === target) return;
      const from = value < target ? Math.floor(value) : Math.ceil(value);
      transition = { from, to: target, t: clamp((value - from) / (target - from)) };
      dirty = true; animate();
    }, 180);
  }, { passive: true });
  addEventListener("resize", () => {
    // Preserve the exact transition fraction, including a paused reader.
    scrollTo({ top: journey.offsetTop + position * span(), behavior: "instant" });
    dirty = true;
    if (enabled) window.regionStory?.refresh();
    requestUpdate();
  });
  new MutationObserver(() => { dirty = true; if (enabled) requestUpdate(); }).observe(stack, { childList: true, subtree: true });
  const geometryObserver = new ResizeObserver(() => { dirty = true; if (enabled) requestUpdate(); });
  geometryObserver.observe(stack);
  // Opening the existing CMA card changes the map column without resizing
  // the scene stack; its travelling outlines must follow that actual layout.
  geometryObserver.observe(document.querySelector(".map-column"));
  // A wrapped scene heading or period note can change the remaining chart
  // height after a viewport resize. Remeasure only when that host really changes;
  // the absolutely positioned SVG cannot feed its size back into the host.
  const scatterHost = document.getElementById("f5a");
  let scatterSize = "", layoutFrame = 0;
  new ResizeObserver(() => {
    const size = `${scatterHost.clientWidth}:${scatterHost.clientHeight}`;
    if (size === scatterSize) return;
    scatterSize = size;
    if (!enabled || !ready || layoutFrame) return;
    layoutFrame = requestAnimationFrame(() => {
      layoutFrame = 0;
      if (!enabled || !ready) return;
      window.regionStory.refresh();
      dirty = true; requestUpdate();
    });
  }).observe(scatterHost);
  stack.addEventListener("scroll", () => { dirty = true; if (enabled) requestUpdate(); }, { capture: true, passive: true });
  document.addEventListener("q3:statechange", () => { dirty = true; if (enabled) requestUpdate(); });
  reduced.addEventListener("change", () => showScene(names[active], { instant: true }));
  document.addEventListener("visibilitychange", applyActive);
  window.ChapterBridge?.onActiveChange(value => { bridgeActive = value; applyActive(); });
  window.regionContinuation = {
    showScene, scrollIntent,
    focusScene,
    selectPeriod(id) {
      if (!enabled || !ready || periodChanging) return;
      if (transition || stage.dataset.transition === "moving") showScene(names[active], { instant: true });
      changePeriod(id, active, false, true);
    },
    setActive(value) { parentActive = Boolean(value); applyActive(); },
    getState() { return { ...window.regionStory?.getState(), position, transition: transition ? { ...transition } : null, periodChanging, enabled }; },
  };
  function onReady() {
    ready = true;
    document.getElementById("regional-load-status").hidden = true;
    window.regionStory.setActive(enabled);
    if (!hosted) window.regionStory.relief(1);
    if (enabled) window.regionStory.refresh();
    dirty = true; update();
  }
  document.addEventListener("q3:ready", onReady, { once: true });
  applyActive();
  if (document.body.dataset.ready === "1") onReady();
  else update();
})();
