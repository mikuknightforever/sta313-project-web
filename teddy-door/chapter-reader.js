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
    consumed: false, loaded: false, ready: false, failed: false, timer: 0,
  })).sort((a, b) => a.focus - b.focus);
  // Match story.js: the final gate must be reachable even when svh < viewport.
  const range = () => Math.max(1, journey.offsetHeight - innerHeight);
  const currentProgress = () => Math.max(0, Math.min(1, (scrollY - journey.offsetTop) / range()));
  let active = null, pending = null, opener = null, restarting = false;
  let savedProgress = 0, lastScroll = 0, lastFrame = 0, transitionTimer = 0;
  dialog.dataset.entryState = "armed";
  dialog.dataset.transition = "closed";

  function send(chapter, enabled) {
    if (!chapter.loaded) return;
    chapter.frame.contentWindow.postMessage({
      type: enabled ? "chapter:activate" : "chapter:deactivate", chapter: chapter.id,
    }, location.origin);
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

  function positionAtFocus() {
    if (!pending) return;
    // Scroll offsets round to CSS pixels. Round forward, including the last frame.
    const top = Math.ceil(journey.offsetTop + range() * pending.focus);
    if (Math.abs(scrollY - top) > 0.5) scrollTo({ top, behavior: "instant" });
  }

  function requestChapter(chapter, source = null) {
    if (dialog.open || typeof dialog.showModal !== "function") return;
    restarting = false;
    opener = source;
    // Explicit navigation goes straight to its destination. Earlier gates are
    // available again after the user actually rewinds before their approaches.
    if (source) chapters.filter(item => item.focus <= chapter.focus).forEach(item => { item.consumed = true; });
    chapter.consumed = true;
    pending = chapter;
    dialog.dataset.chapter = chapter.id;
    dialog.dataset.entryState = "focusing";
    positionAtFocus();
    dispatchEvent(new Event("scroll"));
  }

  function finishTransition() {
    clearTimeout(transitionTimer);
    if (dialog.open) dialog.dataset.transition = "ready";
  }

  function openReader(progress) {
    active = pending;
    pending = null;
    savedProgress = progress;
    lastScroll = progress;
    dialog.dataset.filmProgress = String(progress);
    dialog.dataset.entryState = "reading";
    dialog.dataset.transition = reduced.matches ? "ready" : "opening";
    title.textContent = active.title;
    document.documentElement.classList.add("chapter-reader-open");
    dialog.inert = false;
    dialog.removeAttribute("aria-hidden");
    dialog.showModal();
    for (const chapter of chapters) {
      const enabled = chapter === active;
      chapter.frame.dataset.active = String(enabled);
      chapter.frame.inert = !enabled;
      chapter.frame.setAttribute("aria-hidden", String(!enabled));
      send(chapter, enabled);
    }
    if (!active.loaded || active.failed) load(active);
    showStatus(active);
    const paperEntry = active.id === "q2" && opener?.closest('.chapter-invitation[data-scene="map"]');
    const portraitEntry = active.id === "q1" && opener?.closest('.chapter-invitation[data-scene="portrait"]');
    const animating = (paperEntry && window.startQ2MapTransition?.(dialog, active.frame, finishTransition))
      || (portraitEntry && window.startQ1PortraitTransition?.(dialog, active.frame, finishTransition));
    if (!reduced.matches && !animating) transitionTimer = setTimeout(finishTransition, 350);
    closeButton.focus({ preventScroll: true });
  }

  function restoreFilm() {
    if (dialog.dataset.transition === "closed") return;
    clearTimeout(transitionTimer);
    const closing = active;
    pending = null;
    active = null;
    dialog.dataset.entryState = "consumed";
    dialog.dataset.transition = "closed";
    dialog.inert = true;
    dialog.setAttribute("aria-hidden", "true");
    for (const chapter of chapters) {
      chapter.frame.dataset.active = "false";
      chapter.frame.inert = true;
      chapter.frame.setAttribute("aria-hidden", "true");
      send(chapter, false);
    }
    document.documentElement.classList.remove("chapter-reader-open");
    // Recalculate pixels after a viewport change while retaining the film frame.
    scrollTo({ top: journey.offsetTop + range() * savedProgress, behavior: "instant" });
    lastScroll = savedProgress;
    (opener || document.querySelector(`.chapter-invitation [data-open-chapter="${closing.id}"]`))?.focus({ preventScroll: true });
  }

  function close() {
    if (!dialog.open) return;
    dialog.close();
    restoreFilm();
  }

  const crossed = (from, to) => chapters.find(chapter => !chapter.consumed && from < chapter.focus && to >= chapter.focus);
  document.querySelectorAll("[data-open-chapter]").forEach(link => link.addEventListener("click", event => {
    const chapter = chapters.find(item => item.id === link.dataset.openChapter);
    if (!chapter || typeof dialog.showModal !== "function") return;
    event.preventDefault();
    requestChapter(chapter, link);
  }));
  closeButton.addEventListener("click", close);
  retry.addEventListener("click", () => { if (active) load(active); });
  // Native close events are queued; an old event must not reset a new opening.
  dialog.addEventListener("close", () => { if (!dialog.open) restoreFilm(); });
  dialog.addEventListener("cancel", event => { event.preventDefault(); close(); });

  addEventListener("scroll", () => {
    if (dialog.open) return;
    if (restarting) { lastScroll = currentProgress(); return; }
    if (pending) { positionAtFocus(); return; }
    // Catch large forward jumps before the film's queued RAF reads scrollY.
    const chapter = crossed(lastScroll, currentProgress());
    if (chapter) requestChapter(chapter);
    lastScroll = currentProgress();
  }, { passive: true });

  addEventListener("story:frame", event => {
    const { progress, chapter: scene } = event.detail;
    const previous = lastFrame;
    lastFrame = progress;
    if (dialog.open) return;
    if (restarting) {
      // An old seek may finish during the smooth return to the opening.
      // Neither that frame nor the reverse journey should reopen a chapter.
      if (progress < chapters[0].rearmBefore && currentProgress() < chapters[0].rearmBefore) restarting = false;
      return;
    }
    if (!pending) {
      for (const chapter of chapters) {
        if (chapter.consumed && progress < chapter.rearmBefore) {
          chapter.consumed = false;
          dialog.dataset.entryState = "armed";
        }
      }
      const chapter = crossed(previous, progress);
      if (chapter) requestChapter(chapter);
    }
    const tolerance = Math.max(0.00001, 1.5 / range());
    if (pending && scene === pending.scene && progress >= pending.focus - 0.00001 && progress <= pending.focus + tolerance) {
      openReader(progress);
    }
  });

  addEventListener("resize", () => {
    if (pending) { positionAtFocus(); dispatchEvent(new Event("scroll")); }
  });
  addEventListener("story:restart", () => {
    if (dialog.open) close();
    const waitingForOpening = pending || restarting || currentProgress() >= chapters[0].rearmBefore || lastFrame >= chapters[0].rearmBefore;
    pending = null;
    // Restart at an already displayed opening emits no scroll/frame event.
    // Leave its gates armed immediately rather than waiting for such an event.
    restarting = Boolean(waitingForOpening);
    chapters.forEach(chapter => { chapter.consumed = false; });
    dialog.dataset.entryState = "armed";
  });
  reduced.addEventListener("change", () => { if (reduced.matches) finishTransition(); });

  for (const chapter of chapters) {
    chapter.frame.addEventListener("load", () => {
      if (!chapter.loaded) return;
      const doc = chapter.frame.contentDocument;
      if (doc?.URL === "about:blank") return;
      // Q2's explorer shares .page with its map. Navigating within that iframe
      // is legitimate and must keep the same reader and close controls.
      if (!doc?.querySelector(chapter.rootSelector)) { fail(chapter); return; }
      send(chapter, dialog.open && active === chapter);
    });
    chapter.frame.addEventListener("error", () => fail(chapter));
  }
  addEventListener("message", event => {
    if (event.origin !== location.origin) return;
    const chapter = chapters.find(item => item.id === event.data?.chapter && item.frame.contentWindow === event.source);
    if (!chapter) return;
    if (event.data.type === "chapter:ready") {
      clearTimeout(chapter.timer);
      chapter.ready = true;
      chapter.failed = false;
      chapter.frame.dataset.ready = "true";
      showStatus(chapter);
      send(chapter, dialog.open && active === chapter);
    }
    if (event.data.type === "chapter:close" && dialog.open && active === chapter) close();
  });
})();
