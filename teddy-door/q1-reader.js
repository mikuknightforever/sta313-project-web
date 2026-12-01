"use strict";
(() => {
  const dialog = document.getElementById('q1-dialog');
  const frame = document.getElementById('q1-frame');
  const status = document.getElementById('q1-reader-status');
  const journey = document.getElementById('journey');
  const stage = document.getElementById('stage');
  const closeButton = document.getElementById('close-q1');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const timeline = window.storyPlayback.timeline;
  const focus = timeline.q1Focus;
  const rearmBefore = timeline.chapters.find(item => item.id === 'portrait-approach').at;
  // Scroll offsets are rounded to CSS pixels; confirm the nearby displayed
  // focus frame without allowing the reader to open during the approach.
  const range = () => Math.max(1, journey.offsetHeight - stage.offsetHeight);
  const currentProgress = () => Math.max(0, Math.min(1, (scrollY - journey.offsetTop) / range()));
  let opener = null, savedProgress = focus, loaded = false;
  let consumed = false, focusing = false, lastScroll = 0, lastFrame = 0;
  let transitionTimer = 0;
  dialog.dataset.entryState = 'armed';
  dialog.dataset.transition = 'closed';

  function positionAtPortrait() {
    const top = Math.ceil(journey.offsetTop + range() * focus);
    if (Math.abs(scrollY - top) > 0.5) scrollTo({ top, behavior: 'instant' });
  }

  function requestPortrait(source = null) {
    if (dialog.open || typeof dialog.showModal !== 'function') return;
    opener = source;
    consumed = true;
    focusing = true;
    dialog.dataset.entryState = 'focusing';
    positionAtPortrait();
    // An unchanged scroll offset emits no event, but an explicit request still
    // needs the film to report its displayed frame before opening the reader.
    dispatchEvent(new Event('scroll'));
  }

  function finishTransition() {
    clearTimeout(transitionTimer);
    if (dialog.open) dialog.dataset.transition = 'ready';
  }

  function openReader(progress) {
    focusing = false;
    savedProgress = progress;
    dialog.dataset.filmProgress = String(savedProgress);
    dialog.dataset.entryState = 'reading';
    dialog.dataset.transition = reduced.matches ? 'ready' : 'opening';
    document.documentElement.classList.add('q1-reader-open');
    dialog.showModal();
    if (!loaded) {
      loaded = true;
      status.hidden = false;
      status.textContent = 'Opening Q1…';
      frame.src = new URL('../q1/', location.href).href;
    }
    if (!reduced.matches) transitionTimer = setTimeout(finishTransition, 350);
    closeButton.focus({ preventScroll: true });
  }
  function close() {
    if (!dialog.open) return;
    dialog.close();
    restoreFilm();
  }
  document.querySelectorAll('[data-open-q1]').forEach(link => link.addEventListener('click', event => {
    if (typeof dialog.showModal !== 'function') return; // Preserve the real link.
    event.preventDefault();
    requestPortrait(event.currentTarget);
  }));
  closeButton.addEventListener('click', close);

  addEventListener('scroll', () => {
    if (dialog.open) return;
    const requested = currentProgress();
    if (focusing) {
      positionAtPortrait();
      return;
    }
    // Intercept a large jump before the film's scheduled RAF reads scrollY.
    if (!consumed && lastScroll < focus && requested >= focus) requestPortrait();
    lastScroll = currentProgress();
  }, { passive: true });

  addEventListener('story:frame', event => {
    const { progress, chapter } = event.detail;
    const previous = lastFrame;
    lastFrame = progress;
    if (dialog.open) return;
    if (consumed && !focusing && progress < rearmBefore) {
      consumed = false;
      dialog.dataset.entryState = 'armed';
    }
    // Handle restored page positions or a decode already crossing the gate.
    if (!consumed && previous < focus && progress >= focus) requestPortrait();
    const tolerance = Math.max(0.00001, 1.5 / range());
    if (focusing && chapter === 'portrait' && progress >= focus - 0.00001 && progress <= focus + tolerance) {
      openReader(progress);
    }
  });

  function restoreFilm() {
    if (dialog.dataset.transition === 'closed') return;
    clearTimeout(transitionTimer);
    focusing = false;
    consumed = true;
    dialog.dataset.entryState = 'consumed';
    dialog.dataset.transition = 'closed';
    document.documentElement.classList.remove('q1-reader-open');
    // Rotation can change the pixel range while reading. Retain the film frame.
    scrollTo({ top: journey.offsetTop + range() * savedProgress, behavior: 'instant' });
    lastScroll = savedProgress;
    (opener || document.querySelector('.q1-invitation [data-open-q1]'))?.focus({ preventScroll: true });
  }
  // Native close events are queued. Restore synchronously for our controls so
  // a subsequent user scroll is never overwritten by delayed cleanup.
  dialog.addEventListener('close', restoreFilm);
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  frame.addEventListener('load', () => {
    const ready = Boolean(frame.contentDocument?.getElementById('q1-report'));
    status.hidden = ready;
    status.textContent = ready ? '' : 'Q1 could not load. Return to the room and try again.';
    if (!ready) loaded = false;
  });
  addEventListener('message', event => {
    if(event.origin !== location.origin || event.source !== frame.contentWindow) return;
    if(event.data?.type === 'q1-reader-close') close();
  });
  reduced.addEventListener('change', () => { if (reduced.matches) finishTransition(); });
})();
