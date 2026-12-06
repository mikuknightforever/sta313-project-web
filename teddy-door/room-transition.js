"use strict";

(() => {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const scene = document.getElementById("stage");
  const media = document.getElementById("media-frame");
  const controls = [...scene.querySelectorAll(".topbar, .navigation")];

  // Normalized coordinates on the original Toronto film stills.
  const sceneProfiles = {
    q2: {
      sceneId: "q2", sourceScene: "regional-caseloads", targetScene: "tabletop-map",
      anchorElement: [113 / 960, 110 / 540, 698 / 960, 378 / 540],
      artwork: "media/toronto-map.jpg",
      transitionType: ["object-zoom", "shared-element", "paper-reveal"],
      cameraScale: 1.025, cameraPosition: "anchor", duration: 2600, easing: "linear",
      timing: { uiEnd: 400, mapStart: 1600, mapEnd: 2400, navStart: 2300, fallbackDuration: 1320,
        motionEasing: "cubic-bezier(.39,.13,.22,1)" },
      backgroundColor: "#c6b194", neutralPaper: "#eee7da", maskShape: "inset(1% 1% round 1.2%)",
      lightingOverlay: "linear-gradient(140deg,#fff4d13d,transparent 45%,#62432026)",
      // Art coordinates on toronto-map.jpg at 960 × 540; these paths are
      // illustrations, independent of chart values and geographic data.
      // Route sourceColor can override the live marks; end colors sample the still.
      pathMorph: {
        artWidth: 960, artHeight: 540,
        proxyStart: 100, proxyEnd: 300, gatherStart: 300, gatherEnd: 1300, stagger: 90,
        traceStart: 800, traceEnd: 1900, mergeStart: 1250, colorStart: 300, colorEnd: 2100,
        settleStart: 2020, settleEnd: 2400,
        routes: [
          { selector: ".scd.ow:not(.g), .sc-a.ow, .sc-z.ow", color: [160, 166, 147], edgeColor: [130, 149, 137], edgeWidth: 10, width: 7,
            path: "M133 347 C176 369 204 370 244 352 S285 320 317 334 S385 360 431 348 S475 305 516 295 S571 300 609 300 S659 282 702 280 S735 267 753 248 S780 233 797 232" },
          { selector: ".scd.od:not(.g), .sc-a.od, .sc-z.od", color: [146, 73, 50], width: 3, dash: [8, 6],
            path: "M240 309 C272 298 286 287 318 302 S358 283 390 286 S425 309 434 330 S465 352 491 329 S531 308 572 323 S617 307 650 311 S679 320 704 302" },
        ],
      },
      contentExitSequence: [
        { selector: ".scplot .axis, .scplot .grid, .sc-ann, .sc-ln, .sc-band, .sc-med, .sc-gaps, .sc-covid, .sc-covid-q, .zip, #scCap, #scSteps, #scCard, #scTools, .map-key, .map-year-controls, .card-panel, .map-toolbar, .chart-tools", endMs: 400 },
        { selector: "#fig1 figcaption, .q-head, .note", endMs: 400 },
      ],
      contentEnterSequence: [{ selector: "#fig1 svg", end: .72 }],
      reverseTransition: true,
    },
    q1: {
      sceneId: "q1", sourceScene: "crisis-and-support", targetScene: "family-portrait",
      anchorElement: [208 / 960, 55 / 540, 542 / 960, 431 / 540],
      artwork: "media/toronto-portrait.jpg",
      transitionType: ["object-zoom", "shared-element", "portrait-reveal"],
      cameraScale: 1.12, cameraPosition: "anchor", duration: 1160, easing: "cubic-bezier(.39,.13,.22,1)",
      backgroundColor: "#c39d6a", maskShape: "inset(.8% .8% round .5%)",
      lightingOverlay: "linear-gradient(135deg,#ffd99c4a,transparent 50%,#51281222)",
      ribbonMorph: {
        duration: 2600, artWidth: 960, artHeight: 540, picture: [231, 79, 496, 384],
        titleSelector: "#q1-conclusion", bodySelector: ".report-conclusion p:not(.report-eyebrow)",
        bodyStart: 140, titleStart: 410, compress: 225, flowStart: 300, mergeStart: 720,
        gatherEnd: 1300, foldStart: 900, foldEnd: 1820, colorStart: 300, colorEnd: 2100,
        artStart: 1730, artEnd: 2090, revealStart: 1600, revealEnd: 2180, settleEnd: 2400,
        paperColor: "#a3947d", neutralPaper: "#e5d5c0",
        timing: { uiEnd: 400, mapStart: 1600, mapEnd: 2400, navStart: 2300,
          motionEasing: "cubic-bezier(.39,.13,.22,1)" },
        // Both strand and handoff silhouette are in original still coordinates.
        bows: [
          { x: 381, y: 277, width: 9, span: 53, delay: 0, color: [103, 102, 107],
            shade: [90, 86, 87], light: [109, 108, 113],
            path: "M354 315 C360 301 372 281 381 278 C351 264 337 263 337 278 C335 294 362 282 381 278 C402 264 419 263 420 277 C422 292 400 283 381 278 Q389 301 406 314",
            outline: "M332 265 Q348 258 373 267 Q383 263 392 266 Q413 258 433 266 L432 289 L414 290 L433 307 L403 325 Q393 313 386 287 L376 287 Q368 314 357 325 L329 310 L345 291 Q331 294 328 284Z" },
          { x: 578, y: 280, width: 9, span: 52, delay: 36, color: [106, 106, 112],
            shade: [88, 86, 89], light: [125, 126, 131],
            path: "M550 317 C558 296 569 285 578 280 C559 267 536 268 537 282 C538 292 558 288 578 280 C602 269 622 265 621 281 C621 295 598 286 578 280 Q584 299 604 316",
            outline: "M531 266 Q551 263 569 270 Q578 266 590 270 Q611 264 625 268 L629 287 Q626 299 610 294 L628 313 L596 326 Q588 313 584 292 L573 290 Q569 313 561 326 L529 311 L545 294 Q532 294 529 286Z" },
          { x: 480, y: 333, width: 5.2, span: 31, delay: 78, color: [111, 110, 116],
            shade: [90, 89, 95], light: [123, 124, 129],
            path: "M463 355 Q468 340 480 333 C468 325 452 324 454 337 C458 343 471 336 480 333 C493 325 507 323 507 335 C505 342 494 337 480 333 Q486 347 497 354",
            outline: "M453 326 Q466 322 475 326 Q481 323 487 326 Q502 321 509 325 L511 337 Q509 344 501 342 L511 354 L493 360 Q486 351 485 342 L475 341 Q471 353 466 359 L449 353 L458 343 Q450 344 450 336Z" },
        ],
      },
      contentExitSequence: [
        { selector: ".report-conclusion p, .report-conclusion a, .report-sources, .report-header, .annual-details", end: .38 },
        { selector: "#q1-conclusion", start: .31, end: .82 },
      ],
      contentEnterSequence: [
        // Forward entry opens on the chart; reverse entry can show the conclusion.
        { selector: "#q1-comparison .context-lead, #trend-title, #q1-conclusion", end: .75 },
        { selector: "#q1-comparison .context-copy, #q1-comparison .figure-top p, .report-header, .report-conclusion p, .report-conclusion a", end: .38 },
      ],
      reverseTransition: true,
    },
  };

  // Profiles combine a spatial transform with an optional material treatment.
  // A new type can supply material styling without changing the reader or gates.
  const materialStyles = {
    "paper-reveal": {
      border: "#eee0bf", shadow: "inset 0 0 1px 1px #72563866",
      texture: "repeating-linear-gradient(11deg,#82572a0a 0px 1px,transparent 1px 4px)",
    },
    "portrait-reveal": {
      border: "#a57944", shadow: "inset 0 0 0 3px #66411e99,inset 0 0 14px #63361285",
      texture: "repeating-linear-gradient(93deg,#7347191c 0px 1px,transparent 1px 7px)",
    },
    "page-turn": { border: "#ead7b8", shadow: "inset -12px 0 18px #51371535" },
    "light-reveal": { border: "#f8dfab", shadow: "inset 0 0 18px #fff0caa8" },
    "path-reveal": { border: "#ad7256", shadow: "inset 0 0 0 1px #955e4e70" },
  };
  const supportsSpatial = () => CSS.supports("clip-path", "inset(0 round 1px)") && CSS.supports("transform", "perspective(1000px)");
  const loaded = new Map();
  for (const { artwork } of Object.values(sceneProfiles)) {
    const image = new Image();
    image.src = artwork;
    loaded.set(artwork, image);
  }

  function filmGeometry(profile, dialog) {
    const [left, top, width, height] = profile.anchorElement;
    const bounds = media.getBoundingClientRect(), viewport = dialog.getBoundingClientRect();
    return {
      x: bounds.left + bounds.width * left - viewport.left,
      y: bounds.top + bounds.height * top - viewport.top,
      sx: bounds.width * width / viewport.width,
      sy: bounds.height * height / viewport.height,
      width: viewport.width,
      height: viewport.height,
    };
  }

  function materialLayer(dialog, profile, layered) {
    const material = profile.transitionType.map(type => materialStyles[type]).find(Boolean);
    if (!material) return null;
    const layer = document.createElement("div");
    layer.className = "reader-object-material";
    layer.setAttribute("aria-hidden", "true");
    const [x, y, width, height] = profile.anchorElement;
    layer.style.setProperty("--object-border", material.border);
    layer.style.setProperty("--object-shadow", material.shadow);
    layer.style.backgroundColor = profile.backgroundColor;
    const layers = [
      [profile.lightingOverlay, "auto", "center"],
      [material.texture, "auto", "center"],
      [loaded.get(profile.artwork)?.naturalWidth ? `url("${profile.artwork}")` : null,
        `${100 / width}% ${100 / height}%`, `${100 * x / (1 - width)}% ${100 * y / (1 - height)}%`],
    ].filter(([image]) => image);
    const surface = layered ? document.createElement("div") : layer;
    if (surface !== layer) {
      surface.style.cssText = "position:absolute;inset:0;background-repeat:no-repeat";
      layer.append(surface);
    }
    [surface.style.backgroundImage, surface.style.backgroundSize, surface.style.backgroundPosition] =
      [0, 1, 2].map(index => layers.map(l => l[index]).join(", "));
    dialog.append(layer);
    return layer;
  }

  function tracePath(layer, profile, options) {
    if (!layer || !profile.path || !profile.transitionType.includes("path-reveal")) return null;
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    const path = document.createElementNS(ns, "path");
    svg.setAttribute("viewBox", profile.path.viewBox);
    svg.style.cssText = "width:100%;height:100%;display:block";
    path.setAttribute("d", profile.path.d);
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", profile.path.stroke);
    path.setAttribute("stroke-width", profile.path.width);
    path.setAttribute("pathLength", "1");
    path.style.strokeDasharray = "1";
    svg.append(path);
    layer.append(svg);
    return path.animate([
      { strokeDashoffset: 1, offset: 0 }, { strokeDashoffset: 1, offset: .3 }, { strokeDashoffset: 0 },
    ], options);
  }

  function sequence(reader, steps, options) {
    const doc = reader?.contentDocument;
    return steps.flatMap(({ selector, start = 0, end, endMs }) =>
      [...(doc?.querySelectorAll(selector) || [])].map(node => {
        const opacity = Number(doc.defaultView.getComputedStyle(node).opacity);
        return node.animate([
          { opacity, offset: 0 }, { opacity, offset: start },
          { opacity: 0, offset: endMs ? endMs / options.duration : end }, { opacity: 0, offset: 1 },
        ], options);
      }),
    );
  }

  function enterWindow(dialog, reader, ready, complete, unavailable) {
    const source = [...media.querySelectorAll("video, img")]
      .find(node => !node.hidden && (node.videoWidth || node.naturalWidth));
    if (!source || !reader) return null;
    const snapshot = document.createElement("canvas"), layer = document.createElement("canvas");
    const sourceContext = snapshot.getContext("2d"), context = layer.getContext("2d");
    if (!sourceContext || !context) return null;
    snapshot.width = source.videoWidth || source.naturalWidth;
    snapshot.height = source.videoHeight || source.naturalHeight;
    try { sourceContext.drawImage(source, 0, 0); }
    catch (_) { return null; }
    layer.id = "q3-window-entry";
    layer.setAttribute("aria-hidden", "true");
    layer.style.cssText = "position:absolute;inset:0;z-index:6;width:100%;height:100%;pointer-events:none";
    dialog.append(layer);
    reader.dataset.filmEntry = "true";
    delete reader.dataset.filmEntryReady;
    dialog.dataset.narrativeTransition = "q3-window";
    const background = getComputedStyle(document.body).backgroundColor;
    const started = performance.now();
    let request = 0, finished = false, waiting = 0, previous = started;
    const loadingChrome = [];
    const ease = value => { const t = Math.max(0, Math.min(1, value)); return t * t * (3 - 2 * t); };
    const mix = (a, b, t) => a + (b - a) * t;
    function cleanup() {
      if (finished) return false;
      finished = true;
      cancelAnimationFrame(request);
      dialog.removeEventListener("close", cancel);
      reduced.removeEventListener("change", onMotion);
      layer.remove();
      loadingChrome.forEach(({node, position, zIndex, animation}) => {
        animation.cancel(); node.style.position = position; node.style.zIndex = zIndex;
      });
      delete reader.dataset.filmEntry;
      delete reader.dataset.filmEntryReady;
      delete dialog.dataset.narrativeTransition;
      return true;
    }
    function cancel() {
      if (!cleanup()) return;
      const flow = reader.contentWindow?.q3StoryFlow, state = flow?.getState();
      // A cancelled shared shot has no standalone background to resume from.
      // Restart just this short lead-in; preserve later sun/moon/chart progress.
      if (state?.filmOpening && state.stage === "opening" && state.openingTime < 1200) flow.returnToWindow();
    }
    function finish() { if (cleanup()) complete(false); }
    function onMotion() { if (reduced.matches) finish(); }
    function draw(now) {
      if (!dialog.open) { cancel(); return; }
      const viewport = dialog.getBoundingClientRect(), bounds = media.getBoundingClientRect();
      const ratio = Math.min(devicePixelRatio, 2);
      const width = Math.round(viewport.width * ratio), height = Math.round(viewport.height * ratio);
      if (layer.width !== width || layer.height !== height) { layer.width = width; layer.height = height; }
      const child = reader.contentWindow, doc = reader.contentDocument;
      const state = child?.q3StoryFlow?.getState();
      const city = doc?.querySelector(".city");
      const accepted = ready() && reader.dataset.filmEntryReady === "true";
      const startedOpening = accepted && state?.stage === "opening";
      const time = startedOpening ? state.openingTime : 0;
      const waitingForAssets = !accepted || !city?.complete;
      if (!document.hidden && waitingForAssets) waiting += Math.min(250, now - previous);
      previous = now;
      if (waiting > 1500 && !loadingChrome.length) {
        // Slow loads retain the current film, but keep a visible way back.
        for (const node of dialog.querySelectorAll(".chapter-reader-header, #chapter-reader-status")) {
          const position = node.style.position, zIndex = node.style.zIndex;
          if (getComputedStyle(node).position === "static") node.style.position = "relative";
          node.style.zIndex = "7";
          loadingChrome.push({node, position, zIndex,
            animation: node.animate([{opacity: 0}, {opacity: 1}], {duration: 300, fill: "both"})});
        }
      }
      if (waiting > 20000 || !dialog.querySelector("#retry-chapter")?.hidden) {
        if (cleanup()) { complete(false); unavailable?.(); }
        return;
      }
      if ((accepted && state && ["question", "charts", "transition"].includes(state.stage)) || time >= 1200) {
        finish(); return;
      }
      const fit = Math.min(bounds.width / snapshot.width, bounds.height / snapshot.height);
      const film = { x: bounds.left - viewport.left + (bounds.width - snapshot.width * fit) / 2,
        y: bounds.top - viewport.top + (bounds.height - snapshot.height * fit) / 2, scale: fit };
      let landing = film;
      if (city?.naturalWidth) {
        const frame = reader.getBoundingClientRect(), box = city.getBoundingClientRect();
        const cityFit = Math.min(box.width / city.naturalWidth, box.height / city.naturalHeight);
        const scene = doc.querySelector("#scene"), sceneBox = scene.getBoundingClientRect();
        const finalScale = 1.45 / new DOMMatrixReadOnly(child.getComputedStyle(scene).transform).a;
        const originX = sceneBox.left + sceneBox.width * .5;
        const originY = sceneBox.top + sceneBox.height * .65;
        const cityX = box.left + (box.width - city.naturalWidth * cityFit) / 2;
        const cityY = box.bottom - city.naturalHeight * cityFit;
        const x = frame.left - viewport.left + originX + (cityX - originX) * finalScale;
        const y = frame.top - viewport.top + originY + (cityY - originY) * finalScale;
        // Approximate the skyline anchor in the 1920×1080 film for the camera
        // approach. The sequential dissolve does not assume matching artwork.
        const filmScale = cityFit * finalScale / .65;
        landing = { x: x - 307 * filmScale, y: y - 228 * filmScale,
          scale: filmScale * 1920 / snapshot.width };
      }
      // These assets have different silhouettes. Dissolve into the existing sky
      // before revealing the cutout, so two CN Towers never overlap.
      const grow = ease(time / 1000), fade = ease((time - 650) / 350);
      const scale = mix(film.scale, landing.scale, grow);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, viewport.width, viewport.height);
      context.fillStyle = background;
      context.fillRect(0, 0, viewport.width, viewport.height);
      context.drawImage(snapshot, mix(film.x, landing.x, grow), mix(film.y, landing.y, grow),
        snapshot.width * scale, snapshot.height * scale);
      layer.style.opacity = String(1 - fade);
      layer.dataset.openingTime = String(time);
      layer.dataset.scale = String(scale / fit);
      request = requestAnimationFrame(draw);
    }
    dialog.addEventListener("close", cancel);
    reduced.addEventListener("change", onMotion);
    draw(started);
    return { cancel, advance() {}, reverse: cancel };
  }

  window.startRoomTransition = (dialog, entering, complete, { reader, ready = () => true, entryEdge, unavailable } = {}) => {
    if (!dialog.animate || (reduced.matches && !["q1", "q2"].includes(dialog.dataset.chapter))) return null;
    const freshWindow = entryEdge === "start" || entryEdge === "resume" &&
      (!reader?.contentWindow?.q3StoryFlow || reader.contentWindow.q3StoryFlow.getState().stage === "window");
    if (entering && !reduced.matches && dialog.dataset.chapter === "q3" && freshWindow) {
      const windowEntry = enterWindow(dialog, reader, ready, complete, unavailable);
      if (windowEntry) return windowEntry;
    }
    const simple = reduced.matches;
    const profile = sceneProfiles[dialog.dataset.chapter];
    const spatial = !simple && profile && profile.transitionType.some(type => ["object-zoom", "shared-element", "paper-reveal", "portrait-reveal", "page-turn", "light-reveal", "path-reveal"].includes(type)) && supportsSpatial() && (!entering || profile.reverseTransition);
    const ribbon = spatial ? profile.ribbonMorph : null;
    let morph = ribbon && window.createSceneRibbonMorph?.(reader, media, ribbon, ribbon.duration, loaded.get(profile.artwork));
    const ribbonActive = Boolean(morph);
    const timing = spatial ? profile.timing || (ribbonActive ? ribbon.timing : null) : null;
    const style = getComputedStyle(dialog);
    const duration = simple ? 180 : spatial ? (ribbonActive ? ribbon.duration : profile.duration) : Number(style.getPropertyValue("--room-transition-duration")) || 1050;
    const easing = simple ? "ease-out" : spatial ? (ribbonActive ? "linear" : profile.easing) : style.getPropertyValue("--room-transition-easing").trim() || "ease-in-out";
    const options = { duration, easing, fill: "both", direction: entering ? "reverse" : "normal" };
    const material = spatial ? materialLayer(dialog, profile, Boolean(timing)) : null;
    const offset = ms => ms / duration;
    const motion = timing?.motionEasing;
    const animations = [];
    const transformOrigin = media.style.transformOrigin;
    dialog.dataset.narrativeTransition = spatial ? profile.sceneId : "crossfade";

    if (spatial) {
      const { x, y, sx, sy, width, height } = filmGeometry(profile, dialog);
      const move = `translate(${x}px,${y}px) scale(${sx},${sy})`;
      const fold = profile.transitionType.includes("page-turn") ? "rotateY(-14deg)" : "rotateX(2deg)";
      const approach = `perspective(1200px) translate(${x * .22}px,${y * .22}px) scale(${.78 + sx * .22},${.78 + sy * .22}) ${fold}`;
      if (profile.cameraPosition === "anchor") {
        const bounds = media.getBoundingClientRect();
        media.style.transformOrigin = `${x - bounds.left + width * sx / 2}px ${y - bounds.top + height * sy / 2}px`;
      }
      const full = { opacity: 1, transform: "none", transformOrigin: "0 0", clipPath: "inset(0)" };
      const anchored = { transform: move, transformOrigin: "0 0", clipPath: profile.maskShape };
      animations.push(dialog.animate(timing ? [
        full,
        { ...full, transform: "scale(.98)", transformOrigin: "50% 50%", offset: offset(timing.mapStart), easing: motion },
        { ...anchored, opacity: 0, offset: offset(timing.mapEnd) },
        { ...anchored, opacity: 0 },
      ] : [
        full,
        { ...anchored, opacity: .98, transform: approach, offset: .44 },
        { ...anchored, opacity: .78, offset: .76 },
        { ...anchored, opacity: 0 },
      ], options));
      if (material) {
        const reveal = profile.transitionType.includes("light-reveal") ? .17 : .30;
        if (timing) {
          animations.push(material.animate([
            { opacity: 0 }, { opacity: 0, offset: offset(timing.uiEnd - 100) },
            { opacity: 1, offset: offset((ribbonActive ? ribbon : profile.pathMorph).gatherEnd) }, { opacity: 1 },
          ], options));
          if (ribbonActive) {
            material.style.borderColor = "transparent";
            material.style.boxShadow = "none";
            material.firstElementChild.style.visibility = "hidden";
          } else animations.push(material.firstElementChild.animate([
            { opacity: 0 }, { opacity: 0, offset: offset(timing.mapStart), easing: motion },
            { opacity: 1, offset: offset(timing.mapEnd) }, { opacity: 1 },
          ], options));
        } else animations.push(material.animate([
          { opacity: 0, offset: 0 }, { opacity: 0, offset: reveal }, { opacity: .15, offset: .49 },
          { opacity: 1, offset: .82 }, { opacity: 1, offset: 1 },
        ], options));
        const trace = tracePath(material, profile, options);
        if (trace) animations.push(trace);
      }
    } else {
      animations.push(dialog.animate(simple
        ? [{ opacity: 1 }, { opacity: 0 }]
        : [{ opacity: 1, scale: 1 }, { opacity: 0, scale: .98 }], options));
    }
    if (!simple) {
      const closeScale = { scale: spatial ? profile.cameraScale : 1.025 };
      animations.push(media.animate(timing ? [
        closeScale, { ...closeScale, offset: offset(timing.mapStart), easing: motion },
        { scale: 1, offset: offset(timing.mapEnd) }, { scale: 1 },
      ] : [closeScale, { scale: 1 }], options));
    }
    animations.push(...controls.map(node => node.animate([
      { opacity: 0 }, { opacity: 0, offset: timing ? offset(timing.navStart) : .66 }, { opacity: 1 },
    ], options)));

    let reversed = false, finished = false, waitFrame = 0, morphFrame = 0;
    function cleanUp() {
      if (finished) return false;
      finished = true;
      cancelAnimationFrame(waitFrame);
      cancelAnimationFrame(morphFrame);
      reduced.removeEventListener("change", onMotion);
      dialog.removeEventListener("close", cancel);
      return true;
    }
    function release() {
      animations.forEach(animation => animation.cancel());
      media.style.transformOrigin = transformOrigin;
      material?.remove();
      morph?.remove();
      delete dialog.dataset.narrativeTransition;
    }
    function cancel() { if (cleanUp()) release(); }
    function finish() {
      if (!cleanUp()) return;
      try { complete(reversed); }
      finally { release(); }
    }
    function onMotion() { if (reduced.matches) finish(); }
    function play() {
      if (timing && material) {
        const doc = reader?.contentDocument;
        const chart = doc?.querySelector(ribbonActive ? ".report-conclusion" : "#scG");
        const start = [chart, doc?.body, dialog].filter(Boolean)
          .map(node => node.ownerDocument.defaultView.getComputedStyle(node).backgroundColor)
          .find(color => !["transparent", "rgba(0, 0, 0, 0)"].includes(color));
        const color = value => CSS.supports("color", "oklab(from white l a b)") ? `oklab(from ${value} l a b)` : value;
        const { colorStart, colorEnd } = ribbonActive ? ribbon : profile.pathMorph;
        const neutralPaper = ribbonActive ? ribbon.neutralPaper : profile.neutralPaper;
        const paperColor = ribbonActive ? ribbon.paperColor : profile.backgroundColor;
        animations.push(material.animate([
          { backgroundColor: color(start || neutralPaper) },
          { backgroundColor: color(start || neutralPaper), offset: offset(colorStart), easing: motion },
          { backgroundColor: color(neutralPaper), offset: offset((colorStart + colorEnd) / 2) },
          { backgroundColor: color(paperColor), offset: offset(colorEnd) },
          { backgroundColor: color(paperColor) },
        ], options));
      }
      if (spatial) {
        const sequenceSteps = ribbonActive ? [
          { selector: ".report-conclusion .report-eyebrow, .report-conclusion a, .report-sources, .report-header, .annual-details", endMs: timing.uiEnd },
          { selector: ribbon.bodySelector, start: offset(ribbon.bodyStart), endMs: ribbon.bodyStart + 100 },
          { selector: ribbon.titleSelector, start: offset(ribbon.titleStart), endMs: ribbon.titleStart + 100 },
        ] : entering ? profile.contentEnterSequence : profile.contentExitSequence;
        animations.push(...sequence(reader, sequenceSteps, options));
        if (profile.pathMorph) morph = window.createScenePathMorph?.(reader, media, profile.pathMorph, duration);
        if (morph) {
          if (profile.pathMorph) animations.push(...sequence(reader, [{ selector: ".sc-dots, .sc-ont", start: offset(profile.pathMorph.proxyStart), end: offset(profile.pathMorph.proxyEnd) }], options));
          animations.push(dialog.querySelector(".chapter-reader-header").animate([
            { opacity: 1, offset: 0 }, { opacity: 0, offset: offset(timing.uiEnd) }, { opacity: 0, offset: 1 },
          ], options));
        }
      }
      function drawMorph() {
        if (finished) return;
        morph.draw(animations[0].effect.getComputedTiming().progress);
        morphFrame = requestAnimationFrame(drawMorph);
      }
      animations.forEach(animation => {
        if (timing && !entering && !morph) animation.updatePlaybackRate(duration / timing.fallbackDuration);
        animation.play();
      });
      if (morph) morphFrame = requestAnimationFrame(drawMorph);
      Promise.allSettled(animations.map(animation => animation.finished)).then(finish);
    }

    reduced.addEventListener("change", onMotion);
    dialog.addEventListener("close", cancel);
    if (entering && spatial && !ready()) {
      animations.forEach(animation => { animation.pause(); animation.currentTime = 0; });
      const start = performance.now();
      const wait = now => {
        if (ready() || now - start > 550) play();
        else waitFrame = requestAnimationFrame(wait);
      };
      waitFrame = requestAnimationFrame(wait);
    } else play();

    return {
      advance(delta) {
        // Scroll bursts must not seek past a morph in progress.
        if (finished || reversed || entering || morph) return;
        const next = Math.min(duration - 60, Number(animations[0].currentTime) + Math.min(140, Math.abs(delta) * .7));
        if (next > animations[0].currentTime) animations.forEach(animation => { animation.currentTime = next; });
      },
      reverse() {
        if (finished || reversed) return;
        reversed = true;
        animations.forEach(animation => animation.reverse());
      },
      cancel,
    };
  };
})();
