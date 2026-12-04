/* Same-origin lifecycle bridge for the cached Q1/Q2/Q3 reading frames.
   Standalone pages keep their own navigation and receive no parent messages. */
(() => {
  'use strict';
  if (window.ChapterBridge) return;
  const allowed = new Set(['q1', 'q2', 'q3']);
  const origin = location.origin;
  let chapter = null;
  let embedded = false;
  let nested = false;
  try {
    if (parent !== window && origin !== 'null' && parent.location.origin === origin) {
      const frame = window.frameElement;
      if (frame && frame.ownerDocument.defaultView === parent) {
        const directChapter = frame.dataset.readerChapter;
        const parentBridge = parent.ChapterBridge;
        if (allowed.has(directChapter)) {
          chapter = directChapter;
          embedded = true;
        } else if (parentBridge?.embedded && allowed.has(parentBridge.chapter) &&
                   frame.dataset.chapterChild === parentBridge.chapter) {
          chapter = parentBridge.chapter;
          embedded = true;
          nested = true;
        }
      }
    }
  } catch (_) { /* An unrelated cross-origin embed remains standalone. */ }

  let parentActive = !embedded;
  let active = !embedded;
  let announced = false;
  const callbacks = new Set();
  const entryCallbacks = new Set();
  let scrollEntry = null, pinEnd = false, pinTimer = 0;
  let entryRecovery = null;
  let distance = 0, lastInput = 0, touchY = null;
  let wheelTarget = null, wheelRemainder = 0;

  const managed = () => document.documentElement.hasAttribute('data-chapter-scroll-managed');
  const scrolling = () => document.scrollingElement || document.documentElement;
  const maxScroll = () => Math.max(0, scrolling().scrollHeight - innerHeight);
  const canScrollDocument = direction => direction < 0 ? scrollY > 2 : scrollY < maxScroll() - 2;
  const editable = target => target instanceof Element && target.closest('input,select,textarea,[contenteditable="true"]');
  function canScrollInside(target, direction) {
    for (let node = target instanceof Element ? target : null; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
      if (!/(auto|scroll)/.test(getComputedStyle(node).overflowY)) continue;
      if (direction < 0 ? node.scrollTop > 2 : node.scrollTop + node.clientHeight < node.scrollHeight - 2) return true;
    }
    return false;
  }
  function scrollQ1(delta, target) {
    if (chapter !== 'q1' || !active || !delta || editable(target)) return false;
    const direction = Math.sign(delta);
    let container = target instanceof Element ? target : null;
    while (container && container !== document.body && container !== document.documentElement) {
      if (/(auto|scroll)/.test(getComputedStyle(container).overflowY) &&
          (direction < 0 ? container.scrollTop > 2 : container.scrollTop + container.clientHeight < container.scrollHeight - 2)) break;
      container = container.parentElement;
    }
    if (!container || container === document.body || container === document.documentElement) {
      if (!canScrollDocument(direction)) return false;
      container = scrolling();
    }
    // Q1 has no wheel-operated chart. Give its reader one scroll owner instead
    // of relying on native scroll latching across a modal and a cached iframe.
    // Retain fractional trackpad pixels until they add up to a document pixel.
    if (wheelTarget !== container || Math.sign(wheelRemainder) !== direction) wheelRemainder = 0;
    wheelTarget = container;
    const total = delta + wheelRemainder, pixels = Math.trunc(total);
    wheelRemainder = total - pixels;
    if (pixels) (container === scrolling() ? window : container).scrollBy({top: pixels, behavior: 'instant'});
    return true;
  }
  function receiveQ1Wheel(data) {
    if (chapter !== 'q1' || !active || ![data.delta, data.x, data.y].every(Number.isFinite) ||
        data.x < 0 || data.x >= innerWidth || data.y < 0 || data.y >= innerHeight) return;
    const target = document.elementFromPoint(data.x, data.y);
    if (!boundaryInput(data.delta, target)) scrollQ1(data.delta, target);
  }
  function releasePin() { pinEnd = false; clearTimeout(pinTimer); }
  function rememberEntryInput(delta) {
    if (!entryRecovery) return;
    if (performance.now() > entryRecovery.until) { entryRecovery = null; return; }
    entryRecovery.direction = Math.sign(delta);
    entryRecovery.position = scrollY;
  }
  function recoverEntryScroll() {
    if (!entryRecovery) return;
    const state = entryRecovery;
    if (!active || performance.now() > state.until || Math.abs(maxScroll() - state.maximum) > 2) {
      entryRecovery = null;
      return;
    }
    // A cached iframe can restore its entry offset after the first real wheel
    // has already moved it. Correct only that exact stale offset, during the
    // short entry window, with unchanged geometry and no reversing input.
    if (state.direction && (scrollY - state.position) * state.direction < -2 &&
        Math.abs(scrollY - state.edge) <= 2) {
      scrollTo({top: state.position, behavior: 'instant'});
    } else state.position = scrollY;
  }
  function placeAtEdge() {
    if (pinEnd && active && !managed() && Math.abs(scrollY - maxScroll()) > 2) {
      scrollTo({top: maxScroll(), behavior: 'instant'});
    }
  }
  function receiveEntry(data) {
    if (!['start', 'end', 'resume'].includes(data.edge) || ![1, -1].includes(data.direction)) return;
    const cached = scrollEntry !== null;
    scrollEntry = {edge: data.edge, direction: data.direction};
    releasePin(); distance = 0; entryRecovery = null; wheelTarget = null; wheelRemainder = 0;
    if (!managed() && data.edge !== 'resume') {
      scrollTo({top: data.edge === 'end' ? maxScroll() : 0, behavior: 'instant'});
      if (cached) entryRecovery = {edge: scrollY, position: scrollY, maximum: maxScroll(), direction: 0, until: performance.now() + 1000};
      // An inline explorer can finish measuring after its parent's DOM is ready.
      pinEnd = data.edge === 'end';
      if (pinEnd) { requestAnimationFrame(placeAtEdge); pinTimer = setTimeout(releasePin, 5000); }
    }
    entryCallbacks.forEach(callback => callback(scrollEntry));
    document.dispatchEvent(new CustomEvent('chapter:scroll-entry', {detail: scrollEntry}));
  }

  function requestBoundary(direction, delta = direction * 80, child = null) {
    if (!embedded || !active || ![1, -1].includes(direction)) return false;
    const event = new CustomEvent('chapter:boundary', {cancelable: true, detail: {direction, delta, frame: child}});
    if (!document.dispatchEvent(event)) return true;
    // A full-height Q2 explorer has no inner scroll range. Its input belongs
    // to the containing chapter until that chapter itself reaches an edge.
    if (child && canScrollInside(child, direction)) {
      distance = 0;
      let node = child.parentElement;
      while (node && !( /(auto|scroll)/.test(getComputedStyle(node).overflowY) &&
          (direction < 0 ? node.scrollTop > 2 : node.scrollTop + node.clientHeight < node.scrollHeight - 2))) node = node.parentElement;
      node?.scrollBy({top: delta, behavior: 'instant'});
      return true;
    }
    if (child && canScrollDocument(direction)) {
      rememberEntryInput(delta);
      distance = 0; releasePin(); scrollBy({top: delta, behavior: 'instant'});
      return true;
    }
    if (child && !nested) {
      const now = performance.now();
      if (now - lastInput > 220 || Math.sign(distance) !== direction) distance = 0;
      lastInput = now; distance += delta;
      if (Math.abs(distance) < 48) return true;
      distance = 0;
    }
    parent.postMessage({type: 'chapter:boundary', chapter, direction, delta}, origin);
    return true;
  }

  function boundaryInput(delta, target) {
    if (!active || managed() || !delta || editable(target)) return false;
    rememberEntryInput(delta);
    releasePin();
    const direction = Math.sign(delta);
    if (canScrollInside(target, direction) || canScrollDocument(direction)) { distance = 0; return false; }
    // Transfer every small trackpad delta out of a content-sized nested frame.
    // Only the final chapter edge accumulates intent before leaving the film.
    if (nested) { requestBoundary(direction, delta); return true; }
    const now = performance.now();
    if (now - lastInput > 220 || Math.sign(distance) !== direction) distance = 0;
    lastInput = now; distance += delta;
    if (Math.abs(distance) >= 48) { const total = distance; distance = 0; requestBoundary(direction, total); }
    return true;
  }

  function childFrames() {
    return chapter ? [...document.querySelectorAll('iframe[data-chapter-child]')]
      .filter(frame => frame.dataset.chapterChild === chapter) : [];
  }
  function sendToChild(frame) {
    if (!embedded || !frame.contentWindow) return;
    frame.contentWindow.postMessage({type: active ? 'chapter:activate' : 'chapter:deactivate', chapter}, origin);
  }
  function applyActive() {
    const next = embedded ? parentActive && !document.hidden : true;
    document.documentElement.dataset.chapterActive = String(next);
    if (document.body) document.body.dataset.chapterActive = String(next);
    if (next !== active) {
      active = next;
      if (!active) { releasePin(); entryRecovery = null; wheelTarget = null; wheelRemainder = 0; }
      callbacks.forEach(callback => callback(active));
      document.dispatchEvent(new CustomEvent(active ? 'chapter:activate' : 'chapter:deactivate', {
        bubbles: true, detail: {chapter, active},
      }));
    }
    childFrames().forEach(sendToChild);
  }
  function requestClose() {
    if (!embedded || !active) return false;
    parent.postMessage({type: 'chapter:close', chapter}, origin);
    return true;
  }
  function announceReady() {
    if (!embedded || announced) return;
    announced = true;
    document.documentElement.dataset.embeddedChapter = chapter;
    document.body.dataset.embeddedChapter = chapter;
    document.body.dataset.chapterBridgeReady = 'true';
    applyActive();
    // Ready means the bridge and DOM can receive lifecycle messages. Charts
    // retain their own loading indicators and ready flags.
    parent.postMessage({type: 'chapter:ready', chapter}, origin);
  }

  window.ChapterBridge = {
    embedded, chapter, nested,
    get active() { return active; },
    requestClose,
    requestBoundary,
    onScrollEntry(callback) {
      if (typeof callback !== 'function') return () => {};
      entryCallbacks.add(callback);
      if (scrollEntry) callback(scrollEntry);
      return () => entryCallbacks.delete(callback);
    },
    onActiveChange(callback) {
      if (typeof callback !== 'function') return () => {};
      callbacks.add(callback);
      callback(active);
      return () => callbacks.delete(callback);
    },
  };

  if (!embedded) return;
  document.documentElement.dataset.embeddedChapter = chapter;
  document.documentElement.dataset.chapterActive = 'false';
  window.addEventListener('message', event => {
    if (event.origin !== origin || !event.data || event.data.chapter !== chapter) return;
    if (event.source === parent) {
      if (event.data.type === 'chapter:scroll-entry') { receiveEntry(event.data); return; }
      if (event.data.type === 'chapter:wheel') { receiveQ1Wheel(event.data); return; }
      if (!['chapter:activate', 'chapter:deactivate'].includes(event.data.type)) return;
      parentActive = event.data.type === 'chapter:activate';
      applyActive();
      return;
    }
    // Q3's existing regional iframe is an internal chapter, not a new reader.
    // Only its registered, same-origin window may relay a close request.
    const child = childFrames().find(frame => frame.contentWindow === event.source);
    if (!child) return;
    if (event.data.type === 'chapter:ready') sendToChild(child);
    else if (event.data.type === 'chapter:close') requestClose();
    else if (event.data.type === 'chapter:boundary' && [1, -1].includes(event.data.direction)) {
      const delta = Number.isFinite(event.data.delta) ? Math.max(-innerHeight, Math.min(innerHeight, event.data.delta)) : event.data.direction * 80;
      requestBoundary(event.data.direction, Math.abs(delta) * event.data.direction, child);
    }
  });
  window.addEventListener('wheel', event => {
    if (event.defaultPrevented || event.ctrlKey || (chapter === 'q1' && event.shiftKey) || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1);
    if (boundaryInput(delta, event.target) || (event.cancelable && scrollQ1(delta, event.target))) event.preventDefault();
  }, {passive: false});
  window.addEventListener('touchstart', event => { touchY = event.touches.length === 1 ? event.touches[0].clientY : null; }, {passive: true});
  window.addEventListener('touchmove', event => {
    if (touchY === null || event.touches.length !== 1) return;
    const y = event.touches[0].clientY, delta = touchY - y; touchY = y;
    if (!event.defaultPrevented && boundaryInput(delta, event.target)) event.preventDefault();
  }, {passive: false});
  window.addEventListener('touchend', () => { touchY = null; }, {passive: true});
  window.addEventListener('keydown', event => {
    releasePin();
    entryRecovery = null;
    if (event.key === 'Escape' && !event.defaultPrevented && requestClose()) {
      event.preventDefault();
      event.stopPropagation();
    }
    if (event.defaultPrevented || editable(event.target) || event.target.closest?.('button,a')) return;
    const direction = {ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1, ' ': event.shiftKey ? -1 : 1}[event.key];
    if (direction && boundaryInput(direction * (event.key.startsWith('Arrow') ? 64 : innerHeight * .85), event.target)) event.preventDefault();
  });
  document.addEventListener('pointerdown', () => { releasePin(); entryRecovery = null; }, {passive: true});
  // Some browsers restore an iframe's previous viewport shortly after it is
  // made interactive. Keep a reverse entry at the end until real input starts.
  window.addEventListener('scroll', () => { recoverEntryScroll(); placeAtEdge(); }, {passive: true});
  document.addEventListener('DOMContentLoaded', () => { new ResizeObserver(placeAtEdge).observe(document.body); }, {once: true});
  document.addEventListener('click', event => {
    const target = event.target instanceof Element ? event.target.closest('[data-chapter-close], [data-close-q1]') : null;
    if (target && requestClose()) event.preventDefault();
  });
  document.addEventListener('visibilitychange', applyActive);
  document.addEventListener('load', event => {
    if (event.target instanceof HTMLIFrameElement && childFrames().includes(event.target)) sendToChild(event.target);
  }, true);
  window.addEventListener('pagehide', () => { parentActive = false; applyActive(); });
  window.addEventListener('pageshow', event => {
    // A cached Q2 document may return via browser Back without a new load.
    // Ask the reader for its authoritative state instead of restarting Play.
    if (event.persisted) parent.postMessage({type: 'chapter:ready', chapter}, origin);
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', announceReady, {once: true});
  else announceReady();
})();
