/* Figure 1: complete data, shared selection, three narrative focus stages. */
(() => {
  'use strict';
  function init() {
    const root = document.getElementById('q1-comparison');
    if (!root || root.dataset.ready === 'true') return;
    const rows = window.Q1_DATA?.quarters, charts = window.Q1TrendCharts;
    if (!rows?.length || !charts) { root.dataset.ready = 'error'; return; }
    const $ = selector => root.querySelector(selector);
    const $$ = selector => [...root.querySelectorAll(selector)];
    const state = { quarter: '2019 Q4', focus: 'all' };
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const stages = $$('.story-step');
    const visual = $$('.trend-readout, #trend-chart, .pressure-title, #pressure-chart');
    const format = value => (Math.abs(value) <= 1e-8 ? '' : value > 0 ? '+' : '−') + Math.abs(value).toFixed(1);
    let pendingDraw = 0, scrollFrame = 0, manualUntil = 0, lastObservedStep = -1;
    let chapterActive = !window.ChapterBridge?.embedded || window.ChapterBridge.active;
    let pageActive = true, transition = 0, activeStep = null, queuedStep = null, animations = [];
    function render() {
      const row = rows.find(item => item.quarter === state.quarter);
      $('#trend-date').textContent = row.quarter;
      $('#trend-date').dateTime = `${row.year}-${String((row.quarterNumber - 1) * 3 + 1).padStart(2, '0')}`;
      $('#ow-index-change').textContent = format(row.owIndex - 100) + '%';
      $('#odsp-index-change').textContent = format(row.odspIndex - 100) + '%';
      $('#index-gap').replaceChildren(document.createTextNode(Math.abs(row.owIndex - row.odspIndex).toFixed(1) + ' '));
      const unit = document.createElement('small'); unit.textContent = 'pts'; $('#index-gap').append(unit);
      $('#pressure-value').textContent = row.unemployment.toFixed(1) + '%';
      charts.renderTrend($('#trend-chart'), rows, row.quarter, state.focus, setQuarter);
      charts.renderUnemployment($('#pressure-chart'), rows, row.quarter, setQuarter);
      Object.assign(root.dataset, { selectedQuarter: row.quarter, focusStage: state.focus });
    }
    function setQuarter(quarter) {
      if (!rows.some(row => row.quarter === quarter)) return;
      // Exact-value inspection always takes effect immediately, including
      // while a narrative handoff is playing or another beat is queued.
      cancelTransition();
      state.quarter = quarter; manualUntil = performance.now() + 1200; render();
    }
    function commitStep(index) {
      state.focus = stages[index].dataset.stage;
      state.quarter = stages[index].dataset.quarter;
      stages.forEach((step, i) => step.classList.toggle('is-active', i === index));
      $$('button[data-story]').forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
      render();
    }
    function clearAnimations() {
      animations.forEach(animation => animation.cancel());
      animations = [];
    }
    function cancelTransition(settle = false) {
      const latest = queuedStep ?? activeStep;
      transition++;
      clearAnimations();
      activeStep = queuedStep = null;
      if (settle && latest !== null) commitStep(latest);
    }
    function canAnimate() {
      return chapterActive && pageActive && !document.hidden && !reduced.matches
        && visual.every(node => typeof node.animate === 'function')
        && visual.some(node => { const box = node.getBoundingClientRect(); return box.bottom > 0 && box.top < innerHeight; });
    }
    function fade(from, to, duration) {
      clearAnimations();
      animations = visual.map(node => node.animate([{ opacity: from }, { opacity: to }],
        { duration, easing: 'ease-in-out', fill: 'both' }));
      return Promise.allSettled(animations.map(animation => animation.finished));
    }
    async function transitionTo(index) {
      const current = ++transition;
      activeStep = index;
      // Both charts and their readouts change together at zero opacity.
      // Only complete observations are rendered, never interpolated values.
      await fade(1, 0, 180);
      if (current !== transition) return;
      commitStep(index);
      await fade(0, 1, 360);
      if (current !== transition) return;
      clearAnimations();
      activeStep = null;
      const next = queuedStep;
      queuedStep = null;
      if (next !== null) applyStep(next);
    }
    async function settleCompactStep(index) {
      // Compact reading beats are close together and the date is not sticky.
      // Keep each exact quarter visible immediately, then finish its emphasis
      // independently of further scrolling instead of queueing an unseen date.
      const opacity = activeStep === null ? .55
        : Math.max(.55, Number(getComputedStyle(visual[0]).opacity));
      cancelTransition();
      const current = ++transition;
      activeStep = index;
      commitStep(index);
      await fade(opacity, 1, 300);
      if (current !== transition) return;
      clearAnimations();
      activeStep = null;
    }
    function applyStep(index, manual = false) {
      if (manual) { lastObservedStep = index; manualUntil = performance.now() + 1200; }
      if (!canAnimate()) { cancelTransition(); commitStep(index); return; }
      if (!wide.matches) {
        if (activeStep === null && state.quarter === stages[index].dataset.quarter && state.focus === stages[index].dataset.stage) return;
        settleCompactStep(index);
        return;
      }
      if (activeStep !== null) {
        // Finish the current handoff even if scrolling stops; retain only
        // the latest requested beat when input arrives during the animation.
        queuedStep = index === activeStep ? null : index;
        return;
      }
      if (state.quarter === stages[index].dataset.quarter && state.focus === stages[index].dataset.stage) return;
      transitionTo(index);
    }
    function syncTransition() {
      if (!chapterActive || !pageActive || document.hidden || reduced.matches) cancelTransition(true);
    }
    $$('button[data-story]').forEach(button => button.addEventListener('click', () => applyStep(Number(button.dataset.story), true)));
    const wide = matchMedia('(min-width:801px) and (min-height:721px)');
    function scrollNarrative() {
      if (performance.now() < manualUntil) return;
      let index;
      if (wide.matches) {
        const anchor = innerHeight * .52;
        index = $$('.story-step').findIndex(step => { const rect = step.getBoundingClientRect(); return rect.top <= anchor && rect.bottom > anchor; });
      } else {
        // The chart is already visible at entry. Start at the baseline and
        // advance the same beats before the compact date leaves the viewport.
        const rect = $('#trend-date').getBoundingClientRect();
        const travel = Math.max(96, rect.top + scrollY - 72);
        index = Math.min(2, Math.max(0, Math.floor(scrollY / travel * 3)));
      }
      if (index >= 0 && index !== lastObservedStep) { lastObservedStep = index; applyStep(index); }
    }
    function scheduleScroll() {
      if (!scrollFrame) scrollFrame = requestAnimationFrame(() => { scrollFrame = 0; scrollNarrative(); });
    }
    window.addEventListener('scroll', scheduleScroll, { passive: true });
    window.addEventListener('resize', scheduleScroll, { passive: true });
    wide.addEventListener('change', scheduleScroll);
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(pendingDraw); pendingDraw = requestAnimationFrame(render);
    });
    observer.observe($('#trend-chart')); observer.observe($('#pressure-chart'));
    commitStep(0);
    scheduleScroll();
    window.ChapterBridge?.onActiveChange(active => { chapterActive = active; syncTransition(); });
    document.addEventListener('visibilitychange', syncTransition);
    window.addEventListener('pagehide', () => { pageActive = false; syncTransition(); });
    window.addEventListener('pageshow', () => { pageActive = true; syncTransition(); });
    reduced.addEventListener('change', syncTransition);
    // Loaded typefaces can reflow the story without resizing either SVG.
    document.fonts?.ready.then(() => { render(); scheduleScroll(); });
    root.dataset.ready = 'true';
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
