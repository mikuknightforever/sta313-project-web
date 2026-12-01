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
  });
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.defaultPrevented && requestClose()) {
      event.preventDefault();
      event.stopPropagation();
    }
  });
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
