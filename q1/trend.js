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
    const format = value => (Math.abs(value) <= 1e-8 ? '' : value > 0 ? '+' : '−') + Math.abs(value).toFixed(1);
    let pendingDraw = 0, scrollFrame = 0, manualUntil = 0, lastObservedStep = -1;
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
      state.quarter = quarter; manualUntil = performance.now() + 1200; render();
    }
    function applyStep(index, manual = false) {
      const steps = $$('.story-step');
      state.focus = steps[index].dataset.stage;
      state.quarter = steps[index].dataset.quarter;
      steps.forEach((step, i) => step.classList.toggle('is-active', i === index));
      $$('button[data-story]').forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
      if (manual) { lastObservedStep = index; manualUntil = performance.now() + 1200; }
      render();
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
    applyStep(0);
    scheduleScroll();
    // Loaded typefaces can reflow the story without resizing either SVG.
    document.fonts?.ready.then(() => { render(); scheduleScroll(); });
    root.dataset.ready = 'true';
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
