/* Local preview diagnostics. Disabled unless the preview launcher opts in.
   Only display state is recorded; nothing is sent outside this local origin. */
(() => {
  'use strict';
  if (new URLSearchParams(location.search).get('reader-debug') !== '1' ||
      !['127.0.0.1', 'localhost'].includes(location.hostname)) return;
  const dialog = document.getElementById('chapter-dialog');
  if (!dialog) return;
  const frames = [...dialog.querySelectorAll('iframe[data-reader-chapter]')];
  const wired = new WeakSet();
  const errors = [];
  let lastInputSample = 0, sequence = 0, visit = 0;
  const nativeModal = () => {
    try { return dialog.matches(':modal'); }
    catch (_) { return null; }
  };
  const describe = node => node?.nodeType === 1
    ? node.tagName.toLowerCase() + (node.id ? '#' + node.id : '') +
      (node.classList.length ? '.' + [...node.classList].slice(0, 3).join('.') : '') : null;
  function geometry(node) {
    if (!node) return null;
    const view = node.ownerDocument.defaultView;
    const style = view.getComputedStyle(node);
    return {
      node: describe(node), rect: node.getBoundingClientRect().toJSON(),
      scroll: [node.scrollLeft, node.scrollTop, node.scrollWidth, node.scrollHeight,
        node.clientWidth, node.clientHeight],
      inert: node.inert, hidden: node.hidden, dataset: {...node.dataset},
      style: Object.fromEntries(['display', 'visibility', 'opacity', 'position', 'zIndex',
        'backgroundColor', 'transform', 'translate', 'scale', 'isolation', 'overflowX',
        'overflowY', 'clipPath', 'contain', 'contentVisibility', 'willChange', 'pointerEvents']
        .map(key => [key, style[key]])),
    };
  }
  function childState(frame) {
    try {
      const doc = frame.contentDocument, view = frame.contentWindow;
      if (!doc || doc.URL === 'about:blank') return null;
      const x = view.innerWidth / 2, y = view.innerHeight / 2;
      return {
        chapter: frame.dataset.readerChapter, readyState: doc.readyState,
        viewport: [view.innerWidth, view.innerHeight, view.devicePixelRatio],
        scroll: [view.scrollX, view.scrollY], visibility: doc.visibilityState,
        focus: describe(doc.activeElement), hit: describe(doc.elementFromPoint(x, y)),
        scene: view.__scene, bridgeActive: view.ChapterBridge?.active,
        nodes: ['html', 'body', 'main', '.story-slide', '#story', '#scG', '#scChart', '#tip']
          .map(selector => ({selector, ...geometry(doc.querySelector(selector))})),
        selection: {area: doc.querySelector('#cmaSel')?.value,
          period: doc.querySelector('#period [aria-pressed="true"]')?.textContent,
          year: doc.querySelector('#tNow')?.textContent},
        tooltip: doc.querySelector('#tip:not([hidden])')?.textContent?.slice(0, 800) || null,
      };
    } catch (_) { return {unavailable: true}; }
  }
  function record(reason) {
    const active = frames.find(frame => frame.dataset.active === 'true');
    const data = {
      sequence: ++sequence, time: new Date().toISOString(), elapsed: performance.now(), reason,
      browser: navigator.userAgent, viewport: [innerWidth, innerHeight, devicePixelRatio],
      visibility: document.visibilityState, focus: describe(document.activeElement),
      dialog: {...geometry(dialog), open: dialog.open, modal: nativeModal()},
      host: geometry(dialog.querySelector('.chapter-frames')),
      frames: frames.map(geometry), active: active ? childState(active) : null,
      errors: errors.slice(-8),
    };
    // The bundled preview server accepts this route only from its own origin
    // and saves a bounded local file. Production previews do not enable it.
    fetch('/__reader_diagnostics', {method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(data), keepalive: true}).catch(() => {});
  }
  function wire(frame) {
    const doc = frame.contentDocument;
    if (!doc || doc.URL === 'about:blank' || wired.has(doc)) return;
    wired.add(doc);
    doc.addEventListener('pointermove', () => {
      if (!dialog.open || frame.dataset.active !== 'true' || performance.now() - lastInputSample < 800) return;
      lastInputSample = performance.now();
      setTimeout(() => record('pointer-in-' + frame.dataset.readerChapter), 0);
    }, {passive: true});
    doc.addEventListener('chapter:scroll-entry', () => record('child-entry-' + frame.dataset.readerChapter));
    doc.defaultView.addEventListener('error', event => {
      errors.push({chapter: frame.dataset.readerChapter, message: event.message});
      if (errors.length > 8) errors.shift();
      record('child-error');
    });
  }
  frames.forEach(frame => { frame.addEventListener('load', () => wire(frame)); wire(frame); });
  new MutationObserver(() => {
    frames.forEach(wire);
    record('reader-state');
    const token = ++visit;
    if (dialog.open) [100, 400, 1000, 3000, 10000, 30000].forEach(delay => setTimeout(() => {
      if (visit === token && dialog.open) record('after-open-' + delay);
    }, delay));
  }).observe(dialog, {attributes: true, attributeFilter: ['open', 'data-chapter', 'data-transition']});
  document.addEventListener('click', event => {
    if (event.target.closest?.('#close-chapter')) record('before-back-to-room');
  }, true);
  record('preview-start');
})();
