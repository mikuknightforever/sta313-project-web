/* Scroll boundaries for the question, Ontario charts, and regional chapter.
   The regional frame keeps its own reversible CMA transitions. */
(() => {
  'use strict';
  const bridge = window.ChapterBridge;
  const story = window.q3StoryFlow;
  const regions = window.q3RegionsFlow;
  const regionalFrame = document.getElementById('regional-frame');
  const active = () => !bridge?.embedded || bridge.active;
  const controls = 'input,select,textarea,[contenteditable=true],.brush';
  let lastInput = 0, inputTotal = 0, gestureUsed = false, cooldownUntil = 0;
  let reverseUntil = 0;
  let touch = null, pendingEntry = null;

  function resetGesture(cooldown = 0) {
    lastInput = 0; inputTotal = 0; gestureUsed = false;
    cooldownUntil = performance.now() + cooldown;
    reverseUntil = 0;
  }
  function consumeGesture(delta, action) {
    const now = performance.now();
    if (now - lastInput > 220 || (inputTotal && Math.sign(inputTotal) !== Math.sign(delta))) {
      inputTotal = 0; gestureUsed = false;
    }
    lastInput = now;
    if (now < cooldownUntil || gestureUsed) return;
    inputTotal += delta;
    if (Math.abs(inputTotal) >= 32) { gestureUsed = true; action(); }
  }
  function consumeReverse(action) {
    const now = performance.now();
    if (now < reverseUntil) return;
    // Returning through the opening should not require lifting a trackpad
    // between each stop, or accumulating 32 px at the chapter's first edge.
    // Keep a brief visible stop, then let continued upward input proceed.
    reverseUntil = now + 260;
    lastInput = now; inputTotal = 0; gestureUsed = false;
    action();
  }
  function exit(direction) {
    if (active()) bridge?.requestBoundary?.(direction);
  }
  function leaveOpening() {
    if (bridge?.embedded) exit(-1);
    else story.returnToWindow();
  }
  function canScroll(target, delta) {
    for (let node = target; node && node !== document.body; node = node.parentElement) {
      if (node.scrollHeight <= node.clientHeight + 2 || !/(auto|scroll)/.test(getComputedStyle(node).overflowY)) continue;
      if (delta > 0 && node.scrollTop + node.clientHeight < node.scrollHeight - 2) return true;
      if (delta < 0 && node.scrollTop > 2) return true;
    }
    return false;
  }
  function route(delta, target, immediate = false) {
    if (!active() || !delta) return false;
    const direction = Math.sign(delta), state = story.getState(), regional = regions.getState();
    const use = action => immediate ? action() : direction < 0 ? consumeReverse(action) : consumeGesture(delta, action);
    if (state.stage === 'opening' && direction < 0 && !regional.busy) {
      use(leaveOpening);
      return true;
    }
    if (regional.busy || ['opening', 'transition'].includes(state.stage)) {
      // Inertia from one gesture must not cross another scene once its
      // transition has completed.
      lastInput = performance.now(); gestureUsed = true;
      if (direction < 0) reverseUntil = lastInput + 260;
      return true;
    }
    if (regional.view === 'regions') {
      regionalFrame.contentWindow.regionContinuation?.scrollIntent(delta);
      return true;
    }
    if (state.stage === 'window') {
      if (direction > 0) use(() => story.play());
      else use(() => exit(-1));
      return true;
    }
    if (state.stage === 'question') {
      use(() => direction > 0 ? story.continueToCharts() : leaveOpening());
      return true;
    }
    if (canScroll(target, delta)) return false;
    const maximum = Math.max(0, document.documentElement.scrollHeight - innerHeight);
    if (direction < 0 && scrollY <= 2) {
      use(() => story.returnToQuestion());
      return true;
    }
    if (direction > 0 && scrollY >= maximum - 2) {
      use(() => regions.go());
      return true;
    }
    return false;
  }

  addEventListener('wheel', event => {
    if (event.defaultPrevented || event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY) || event.target.closest(controls)) return;
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1);
    if (route(delta, event.target) && event.cancelable) event.preventDefault();
  }, {passive:false});
  addEventListener('keydown', event => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey ||
        event.target.closest(controls + ',button,a,summary,[role=slider],[role=button]')) return;
    if (!['ArrowDown','ArrowUp','PageDown','PageUp',' '].includes(event.key)) return;
    const direction = ['ArrowUp','PageUp'].includes(event.key) || event.shiftKey ? -1 : 1;
    if (route(direction * innerHeight, event.target, true)) event.preventDefault();
  });
  addEventListener('touchstart', event => {
    touch = active() && event.touches.length === 1 && !event.target.closest(controls)
      ? {x:event.touches[0].clientX, y:event.touches[0].clientY, target:event.target, used:false} : null;
  }, {passive:true});
  addEventListener('touchmove', event => {
    if (!touch || event.touches.length !== 1) return;
    const delta = touch.y - event.touches[0].clientY;
    if (Math.abs(delta) < 44 || Math.abs(delta) < Math.abs(touch.x - event.touches[0].clientX)) return;
    if (touch.used || route(delta, touch.target, true)) {
      touch.used = true;
      if (event.cancelable) event.preventDefault();
    }
  }, {passive:false});
  addEventListener('touchend', () => { touch = null; }, {passive:true});
  addEventListener('touchcancel', () => { touch = null; }, {passive:true});

  addEventListener('message', event => {
    if (event.origin !== location.origin || event.source !== regionalFrame.contentWindow ||
        event.data?.type !== 'q3:regional-boundary' || ![-1,1].includes(event.data.direction) ||
        !active() || regions.getState().view !== 'regions' || regions.getState().busy) return;
    if (performance.now() < cooldownUntil) return;
    resetGesture(280);
    if (event.data.direction < 0) {
      reverseUntil = performance.now() + 280;
      regions.back();
    }
    else exit(1);
  });

  function applyEntry() {
    if (!pendingEntry || !active()) return;
    if (pendingEntry.edge === 'resume') {
      // A first visit through the chapter shortcut also starts the expansion;
      // reopening a previously visited chapter retains its current position.
      if (story.getState().stage === 'window') story.enterFromFilm();
      pendingEntry = null;
      return;
    }
    if (pendingEntry.edge === 'end') {
      if (!story.getState().ready || !regions.getState().ready) return;
      story.finish();
      regions.showRegionalEnd();
    } else {
      regions.showTime({resetPeriod:true});
      story.enterFromFilm();
    }
    pendingEntry = null;
    resetGesture(320);
  }
  bridge?.onScrollEntry?.(entry => { pendingEntry = entry; applyEntry(); });
  bridge?.onActiveChange(value => {
    resetGesture(value && bridge.embedded ? 320 : 0); touch = null;
    if (value) applyEntry();
  });
  document.addEventListener('q3:storyready', applyEntry);
  document.addEventListener('q3:regionalready', applyEntry);
  window.q3ScrollFlow = {
    getState: () => ({...story.getState(), ...regions.getState(), pendingEntry}),
  };
})();
