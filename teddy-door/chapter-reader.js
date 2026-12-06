"use strict";
(() => {
  const dialog = document.getElementById("chapter-dialog");
  const title = document.getElementById("chapter-reader-title");
  const status = document.getElementById("chapter-reader-status");
  const statusText = document.getElementById("chapter-reader-status-text");
  const retry = document.getElementById("retry-chapter");
  const closeButton = document.getElementById("close-chapter");
  const journey = document.getElementById("journey");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const chapters = window.storyPlayback.readers.map(config => ({
    ...config, frame: document.getElementById(`chapter-frame-${config.id}`),
    loaded: false, ready: false, failed: false, timer: 0, entryFrame: 0,
  })).sort((a, b) => a.focus - b.focus);
  // Match story.js: the final gate must be reachable even when svh < viewport.
  const range = () => Math.max(1, journey.offsetHeight - innerHeight);
  // The closing section lives after the film's final frame. Keep that extra
  // range here so scrolling back can enter Q3 from the end of its reading.
  const currentProgress = () => Math.max(0, (scrollY - journey.offsetTop) / range());
  let active = null, pending = null, opener = null, restarting = false;
  let savedProgress = 0, lastScroll = 0, lastFrame = 0, transitionTimer = 0;
  let enteredAt = 0, exitDirection = 1;
  let roomEntry = null, roomExit = null, reverseDelta = 0;
  let backgroundState = null;
  let pendingTouch = null;
  const focusDocuments = new WeakSet();
  dialog.dataset.entryState = "armed";
  dialog.dataset.transition = "closed";

  function lockBackground() {
    if (backgroundState) return;
    backgroundState = [journey, document.querySelector(".journey-ending")]
      .filter(Boolean).map(node => [node, node.inert]);
    backgroundState.forEach(([node]) => { node.inert = true; });
  }

  function unlockBackground() {
    backgroundState?.forEach(([node, inert]) => { node.inert = inert; });
    backgroundState = null;
  }

  function frameDocument(frame) {
    try { return frame.contentDocument; }
    catch (_) { return null; }
  }

  function tabStops(root) {
    const selector = "a[href],area[href],button,input,select,textarea,iframe,[tabindex],[contenteditable],summary,audio[controls],video[controls]";
    const nodes = [...root.querySelectorAll(selector)].filter(node => {
      if (node.tabIndex < 0 || node.matches(":disabled") || node.closest("[inert],[hidden]")) return false;
      // Closed details can retain measurable child boxes. Only its first
      // summary participates in keyboard navigation until it is expanded.
      for (let details = node.closest("details:not([open])"); details;
        details = details.parentElement?.closest("details:not([open])")) {
        if (!details.querySelector(":scope > summary")?.contains(node)) return false;
      }
      const style = node.ownerDocument.defaultView.getComputedStyle(node);
      return node.getClientRects().length && style.visibility === "visible";
    });
    // Positive tabindex values precede the ordinary document order. Iframes
    // own a separate order; splice their visible controls into their slot.
    nodes.sort((a, b) => (a.tabIndex || Infinity) - (b.tabIndex || Infinity));
    return nodes.flatMap(node => {
      if (node.localName !== "iframe") return [node];
      const doc = frameDocument(node);
      const children = doc ? tabStops(doc) : [];
      return children.length ? children : [node];
    });
  }

  function focusedControl() {
    let node = document.activeElement;
    while (node?.localName === "iframe") {
      const doc = frameDocument(node), child = doc?.activeElement;
      if (!child || child === doc.body || child === doc.documentElement) break;
      node = child;
    }
    return node;
  }

  function readerKeydown(event) {
    if (!dialog.open || event.defaultPrevented) return;
    // Child documents already route Escape through ChapterBridge. A normal
    // document overlay must also handle it when its header owns keyboard focus.
    if (event.key === "Escape" && event.currentTarget === window) {
      event.preventDefault();
      close();
      return;
    }
    if (event.key !== "Tab" || event.ctrlKey || event.metaKey || event.altKey) return;
    const stops = tabStops(dialog), first = stops[0] || closeButton, last = stops.at(-1) || first;
    const focused = focusedControl();
    if (event.shiftKey ? focused === first : focused === last) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  }

  function bindFocusDocument(doc) {
    if (!doc?.defaultView || focusDocuments.has(doc)) return;
    focusDocuments.add(doc);
    doc.defaultView.addEventListener("keydown", readerKeydown);
    // Q3 can load its regional document after the outer chapter is ready.
    doc.addEventListener("load", event => {
      if (event.target.localName === "iframe") bindFocusDocument(frameDocument(event.target));
    }, true);
    doc.querySelectorAll("iframe").forEach(frame => bindFocusDocument(frameDocument(frame)));
  }
  bindFocusDocument(document);

  function send(chapter, enabled) {
    if (!chapter.loaded) return;
    chapter.frame.contentWindow.postMessage({
      type: enabled ? "chapter:activate" : "chapter:deactivate", chapter: chapter.id,
    }, location.origin);
  }

  function sendEntry(chapter) {
    if (!chapter.ready || !chapter.entryPending || chapter.entryFrame ||
        !dialog.open || active !== chapter) return;
    // A cached document must have its visible viewport back before its end
    // position and sticky charts are measured. Do not restore scroll in the
    // same task that exposes the reader and swaps its iframe surfaces.
    chapter.entryFrame = requestAnimationFrame(() => {
      chapter.entryFrame = 0;
      if (!dialog.open || active !== chapter || !chapter.ready || !chapter.entryPending) return;
      // Flush the iframe's new position without polling its dimensions: the
      // slot retains its viewport size even while parked outside the clip.
      chapter.frame.getBoundingClientRect();
      chapter.entryPending = false;
      chapter.frame.contentWindow.postMessage({type: "chapter:scroll-entry", chapter: chapter.id,
        direction: chapter.direction, edge: chapter.entryEdge}, location.origin);
      // The paper handoff releases its own input lock after the animation.
      if (chapter.frame.dataset.paperEntry !== "true") chapter.frame.inert = false;
      if (dialog.dataset.transition === "ready" &&
          [closeButton, dialog, document.body].includes(document.activeElement)) chapter.frame.focus({preventScroll:true});
    });
  }

  function showStatus(chapter) {
    if (!dialog.open || active !== chapter) return;
    status.hidden = chapter.ready;
    statusText.textContent = chapter.failed
      ? `${chapter.id.toUpperCase()} could not load. Retry or return to the room.`
      : `Opening ${chapter.id.toUpperCase()}…`;
    retry.hidden = !chapter.failed;
  }

  function fail(chapter) {
    clearTimeout(chapter.timer);
    chapter.ready = false;
    chapter.failed = true;
    chapter.frame.dataset.ready = "false";
    showStatus(chapter);
  }

  function load(chapter) {
    clearTimeout(chapter.timer);
    chapter.loaded = true;
    chapter.ready = false;
    chapter.failed = false;
    chapter.frame.dataset.ready = "false";
    chapter.timer = setTimeout(() => fail(chapter), 20000);
    chapter.frame.src = new URL(chapter.src, location.href).href;
    showStatus(chapter);
  }

  function positionAtFocus(chapter = pending) {
    if (!chapter) return;
    // Dock the document near the cue. story.js seeks the configured film
    // position independently of the browser's physical-pixel rounding.
    const top = Math.ceil(journey.offsetTop + range() * chapter.focus);
    if (Math.abs(scrollY - top) > 0.5) scrollTo({ top, behavior: "instant" });
  }

  function cancelPending(direction) {
    if (!pending || ![1, -1].includes(direction) || direction === pending.direction) return false;
    const chapter = pending;
    pending = null;
    chapter.entryPending = false;
    opener = null;
    dialog.dataset.entryState = "armed";
    // Reversing while the decoder catches up returns to the side we entered
    // from. Late frame confirmations can no longer open the cancelled reader.
    const focusTop = journey.offsetTop + range() * chapter.focus;
    scrollTo({top: direction < 0 ? Math.floor(focusTop) - 2 : Math.ceil(focusTop) + 2,
      behavior: "instant"});
    lastScroll = currentProgress();
    dispatchEvent(new Event("scroll"));
    return true;
  }

  function requestChapter(chapter, source = null, direction = 1) {
    if (dialog.open || typeof dialog.show !== "function") return;
    restarting = false;
    opener = source;
    // Shortcuts resume a cached chapter. The first Q2 shortcut follows the paper-map entrance.
    chapter.direction = direction;
    const firstMapVisit = chapter.id === "q2" && !chapter.loaded;
    chapter.entryEdge = source && !firstMapVisit ? "resume" : direction > 0 ? "start" : "end";
    chapter.entryPending = true;
    pending = chapter;
    dialog.dataset.chapter = chapter.id;
    dialog.dataset.entryState = "focusing";
    positionAtFocus();
    dispatchEvent(new Event("scroll"));
  }

  function finishTransition() {
    clearTimeout(transitionTimer);
    if (dialog.open) {
      dialog.dataset.transition = "ready";
      // Q2's paper handoff temporarily makes its iframe inert. Restore keyboard
      // reading when that handoff ends, without taking focus from chart controls.
      if ([closeButton, dialog, document.body].includes(document.activeElement)) active?.frame.focus({preventScroll: true});
    }
  }

  function openReader(progress) {
    active = pending;
    pending = null;
    savedProgress = progress;
    enteredAt = performance.now();
    lastScroll = progress;
    dialog.dataset.filmProgress = String(progress);
    dialog.dataset.entryState = "reading";
    dialog.dataset.transition = reduced.matches && !["q1", "q2"].includes(active.id) ? "ready" : "opening";
    title.textContent = active.title;
    document.documentElement.classList.add("chapter-reader-open");
    lockBackground();
    dialog.inert = false;
    dialog.removeAttribute("aria-hidden");
    for (const chapter of chapters) {
      const enabled = chapter === active;
      chapter.frame.dataset.active = String(enabled);
      chapter.frame.inert = true;
      chapter.frame.setAttribute("aria-hidden", String(!enabled));
    }
    // Keep cached iframe surfaces in the document instead of moving their
    // ancestor into and out of the browser's native modal top layer.
    dialog.show();
    closeButton.focus({preventScroll: true});
    positionAtFocus(active);
    for (const chapter of chapters) {
      const enabled = chapter === active;
      send(chapter, enabled);
    }
    if (!active.loaded || active.failed) load(active);
    sendEntry(active);
    showStatus(active);
    const chapter = active;
    const completeEntry = () => {
      roomEntry = null;
      finishTransition();
    };
    if (chapter.id === "q1" && chapter.entryEdge !== "end") {
      const conclusion = frameDocument(chapter.frame)?.querySelector(".report-conclusion")?.getBoundingClientRect();
      const resumingConclusion = chapter.entryEdge === "resume" &&
        conclusion?.top < chapter.frame.clientHeight && conclusion.bottom > 0;
      if (!resumingConclusion) {
        roomEntry = window.startQ1PortraitTransition?.(dialog, chapter.frame, chapter.entryEdge,
          () => !chapter.entryPending, completeEntry);
      }
    } else if (chapter.id === "q2" && chapter.entryEdge === "start") {
      roomEntry = window.startQ2MapTransition?.(dialog, chapter.frame, completeEntry);
    }
    if (!roomEntry && (!reduced.matches || ["q1", "q2"].includes(chapter.id))) {
      roomEntry = window.startRoomTransition?.(dialog, true, completeEntry,
        { reader: chapter.frame, entryEdge: chapter.entryEdge, ready: () => chapter.ready && !chapter.entryPending,
          unavailable: () => { chapter.entryPending = true; fail(chapter); } });
      if (!roomEntry) transitionTimer = setTimeout(finishTransition, 350);
    }
    active.frame.focus({ preventScroll: true });
  }

  function restoreFilm() {
    if (dialog.dataset.transition === "closed") return;
    clearTimeout(transitionTimer);
    roomEntry?.cancel();
    roomExit?.cancel();
    roomEntry = roomExit = null;
    const closing = active;
    pending = null;
    active = null;
    dialog.dataset.entryState = "consumed";
    dialog.dataset.transition = "closed";
    dialog.inert = true;
    dialog.setAttribute("aria-hidden", "true");
    for (const chapter of chapters) {
      cancelAnimationFrame(chapter.entryFrame);
      chapter.entryFrame = 0;
      chapter.frame.dataset.active = "false";
      chapter.frame.inert = true;
      chapter.frame.setAttribute("aria-hidden", "true");
      send(chapter, false);
    }
    document.documentElement.classList.remove("chapter-reader-open");
    unlockBackground();
    // Recalculate pixels after a viewport change while retaining the film frame.
    const focusTop = journey.offsetTop + range() * closing.focus;
    // Land on the side of the gate we just left. The next wheel gesture can
    // continue the film or reverse directly into the same cached chapter.
    const top = exitDirection < 0 ? Math.floor(focusTop) - 2 : Math.ceil(focusTop) + 2;
    scrollTo({ top, behavior: "instant" });
    lastScroll = currentProgress();
    dialog.dataset.exitDirection = String(exitDirection);
    (opener || document.querySelector(`.chapter-entry[data-open-chapter="${closing.id}"]`))?.focus({ preventScroll: true });
    dispatchEvent(new Event("scroll"));
  }

  function closeReader() {
    dialog.close();
    restoreFilm();
  }

  function close(direction = 1, animate = true, boundary = false) {
    if (!dialog.open || (animate && roomExit)) return;
    exitDirection = direction === -1 ? -1 : 1;
    if (!animate || dialog.dataset.transition !== "ready" || !active?.ready || (reduced.matches && !["q1", "q2"].includes(active.id))) {
      closeReader();
      return;
    }
    const chapter = active, previousFocus = focusedControl();
    const completeExit = reversed => {
      roomExit = null;
      if (!reversed) { closeReader(); return; }
      chapter.frame.inert = chapter.entryPending;
      dialog.dataset.transition = "ready";
      enteredAt = performance.now();
      if (previousFocus?.isConnected) previousFocus.focus({preventScroll: true});
    };
    if (boundary && chapter.id === "q3" && exitDirection === 1) {
      roomExit = window.startQ3CityExit?.(dialog, chapter.frame, completeExit);
    }
    roomExit ||= window.startRoomTransition?.(dialog, false, completeExit, { reader: chapter.frame });
    if (!roomExit) { closeReader(); return; }
    reverseDelta = 0;
    dialog.dataset.transition = "closing";
    chapter.frame.inert = true;
    closeButton.focus({preventScroll: true});
  }

  const crossed = (from, to) => to >= from
    ? chapters.find(chapter => from < chapter.focus && to >= chapter.focus)
    : [...chapters].reverse().find(chapter => from > chapter.focus && to <= chapter.focus);
  document.querySelectorAll("[data-open-chapter]").forEach(link => link.addEventListener("click", event => {
    const chapter = chapters.find(item => item.id === link.dataset.openChapter);
    if (!chapter || typeof dialog.show !== "function") return;
    event.preventDefault();
    requestChapter(chapter, link);
  }));
  closeButton.addEventListener("click", () => close());
  retry.addEventListener("click", () => { if (active) load(active); });
  // Native close events are queued; an old event must not reset a new opening.
  dialog.addEventListener("close", () => { if (!dialog.open) restoreFilm(); });
  dialog.addEventListener("cancel", event => { event.preventDefault(); close(); });

  addEventListener("scroll", () => {
    // Native PageDown/touch momentum can outlive the frame that opened the
    // reader. Keep that film scroll at its gate while the iframe owns input.
    if (dialog.open) { positionAtFocus(active); return; }
    if (restarting) { lastScroll = currentProgress(); return; }
    if (pending) { positionAtFocus(); return; }
    // Catch large forward jumps before the film's queued RAF reads scrollY.
    const chapter = crossed(lastScroll, currentProgress());
    if (chapter) requestChapter(chapter, null, currentProgress() >= lastScroll ? 1 : -1);
    lastScroll = currentProgress();
  }, { passive: true });

  // Some trackpad gestures stay targeted at the outer document after a reader
  // appears. Child wheel events do not bubble here, so handing these back does
  // not duplicate normal iframe input. The receiving bridge dispatches to the
  // real chart target before supplying any missing document scroll.
  addEventListener("wheel", event => {
    if (!event.defaultPrevented && !event.ctrlKey && !event.shiftKey &&
        Math.abs(event.deltaY) > Math.abs(event.deltaX)) cancelPending(Math.sign(event.deltaY));
    if (roomExit && !event.defaultPrevented && !event.ctrlKey && !event.shiftKey &&
        Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
      if (event.cancelable) event.preventDefault();
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1);
      reverseDelta = Math.sign(delta) === -exitDirection ? reverseDelta + Math.abs(delta) : 0;
      if (reverseDelta >= 24) roomExit.reverse();
      else if (Math.sign(delta) === exitDirection) roomExit.advance(delta);
      return;
    }
    if (!dialog.open || !active?.ready || active.frame.inert ||
        (dialog.dataset.transition !== "ready" && dialog.dataset.narrativeTransition !== "q3-window") ||
        !event.cancelable || event.defaultPrevented || event.ctrlKey || event.shiftKey ||
        !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    if (document.elementFromPoint(event.clientX, event.clientY) !== active.frame) return;
    const bounds = active.frame.getBoundingClientRect();
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? bounds.height : 1);
    active.frame.contentWindow.postMessage({type: "chapter:wheel", chapter: active.id, delta,
      x: event.clientX - bounds.left, y: event.clientY - bounds.top}, location.origin);
    event.preventDefault();
  }, {passive: false});

  // Waiting for a film frame must never trap a reader who changes direction.
  // These handlers leave native scrolling intact, just like the wheel path.
  addEventListener("touchstart", event => {
    const touch = event.touches.length === 1 ? event.touches[0] : null;
    pendingTouch = touch ? {x: touch.clientX, y: touch.clientY} : null;
  }, {passive: true});
  addEventListener("touchmove", event => {
    const touch = event.touches.length === 1 ? event.touches[0] : null;
    if (touch && pendingTouch && !event.defaultPrevented) {
      const dx = pendingTouch.x - touch.clientX, dy = pendingTouch.y - touch.clientY;
      if (Math.abs(dy) > Math.abs(dx)) cancelPending(Math.sign(dy));
    }
    pendingTouch = touch ? {x: touch.clientX, y: touch.clientY} : null;
  }, {passive: true});
  for (const type of ["touchend", "touchcancel"]) addEventListener(type, () => { pendingTouch = null; }, {passive: true});
  addEventListener("keydown", event => {
    if (!pending || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey ||
        event.target.closest?.('input,select,textarea,[contenteditable="true"]')) return;
    if (event.key === "Escape") {
      cancelPending(-pending.direction);
      event.preventDefault();
      return;
    }
    if (event.key === " " && event.target.closest?.('button,a[href],summary')) return;
    const direction = {ArrowUp: -1, PageUp: -1, Home: -1, ArrowDown: 1, PageDown: 1, End: 1,
      " ": event.shiftKey ? -1 : 1}[event.key];
    if (direction) cancelPending(direction);
  });

  addEventListener("story:frame", event => {
    const { progress, chapter: scene } = event.detail;
    lastFrame = progress;
    if (dialog.open) return;
    if (restarting) {
      // An old seek may finish during the smooth return to the opening.
      // Neither that frame nor the reverse journey should reopen a chapter.
      if (progress < chapters[0].rearmBefore && currentProgress() < chapters[0].rearmBefore) restarting = false;
      return;
    }
    // Gate crossing follows scroll direction; decoded frames only confirm the
    // requested camera focus. Late frames must never reopen a closed chapter.
    const tolerance = Math.max(0.00001, 1.5 / range());
    if (pending && scene === pending.scene && progress >= pending.focus - 0.00001 && progress <= pending.focus + tolerance) {
      openReader(progress);
    }
  });

  addEventListener("resize", () => {
    if (pending) { positionAtFocus(); dispatchEvent(new Event("scroll")); }
    else if (dialog.open) positionAtFocus(active);
    // story.js has already retained the film/end-section position. A layout
    // correction is not a new reading gesture and must not cross a gate.
    else lastScroll = currentProgress();
  });
  addEventListener("story:restart", () => {
    if (dialog.open) close(1, false);
    const waitingForOpening = pending || restarting || currentProgress() >= chapters[0].rearmBefore || lastFrame >= chapters[0].rearmBefore;
    pending = null;
    // Restart at an already displayed opening emits no scroll/frame event.
    // Leave its gates armed immediately rather than waiting for such an event.
    restarting = Boolean(waitingForOpening);
    dialog.dataset.entryState = "armed";
  });
  reduced.addEventListener("change", () => { if (reduced.matches && !roomEntry && !roomExit) finishTransition(); });

  for (const chapter of chapters) {
    chapter.frame.addEventListener("load", () => {
      if (!chapter.loaded) return;
      const doc = chapter.frame.contentDocument;
      if (doc?.URL === "about:blank") return;
      // Q2's explorer shares .page with its map. Navigating within that iframe
      // is legitimate and must keep the same reader and close controls.
      if (!doc?.querySelector(chapter.rootSelector)) { fail(chapter); return; }
      bindFocusDocument(doc);
      send(chapter, dialog.open && active === chapter);
    });
    chapter.frame.addEventListener("error", () => fail(chapter));
  }
  addEventListener("message", event => {
    if (event.origin !== location.origin) return;
    const chapter = chapters.find(item => item.id === event.data?.chapter && item.frame.contentWindow === event.source);
    if (!chapter) return;
    if (event.data.type === "chapter:ready") {
      bindFocusDocument(frameDocument(chapter.frame));
      clearTimeout(chapter.timer);
      chapter.ready = true;
      chapter.failed = false;
      chapter.frame.dataset.ready = "true";
      showStatus(chapter);
      send(chapter, dialog.open && active === chapter);
      if (dialog.open && active === chapter) sendEntry(chapter);
    }
    if (event.data.type === "chapter:close" && dialog.open && active === chapter) close();
    if (event.data.type === "chapter:boundary" && dialog.open && active === chapter &&
        [1, -1].includes(event.data.direction) &&
        (event.data.direction !== chapter.direction || performance.now() - enteredAt > 350) &&
        (dialog.dataset.transition === "ready" || dialog.dataset.narrativeTransition === "q3-window")) close(event.data.direction, true, true);
  });
})();
