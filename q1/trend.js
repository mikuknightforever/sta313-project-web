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
    const state = { quarter: '2021 Q3', focus: 'shock' };
    const format = value => (Math.abs(value) <= 1e-8 ? '' : value > 0 ? '+' : '−') + Math.abs(value).toFixed(1);
    let pendingDraw = 0, scrollFrame = 0, manualUntil = 0, lastObservedStep = -1;
    function render() {
      const row = rows.find(item => item.quarter === state.quarter);
      $('#trend-date').textContent = row.quarter;
      $('#ow-index-change').textContent = format(row.owIndex - 100) + '%';
      $('#odsp-index-change').textContent = format(row.odspIndex - 100) + '%';
      $('#index-gap').replaceChildren(document.createTextNode(Math.abs(row.owIndex - row.odspIndex).toFixed(1) + ' '));
      const unit = document.createElement('small'); unit.textContent = 'pts'; $('#index-gap').append(unit);
      $('#pressure-value').textContent = row.unemployment.toFixed(1) + '%';
      $('#trend-quarter').value = row.quarter;
      $('#trend-range').value = rows.indexOf(row);
      $('#trend-range').setAttribute('aria-valuetext', row.quarter);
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
    rows.forEach(row => {
      const option = document.createElement('option'); option.value = row.quarter; option.textContent = row.quarter;
      $('#trend-quarter').append(option);
    });
    $('#trend-range').max = rows.length - 1;
    $('#trend-quarter').addEventListener('change', event => setQuarter(event.target.value));
    $('#trend-range').addEventListener('input', event => setQuarter(rows[Number(event.target.value)].quarter));
    $$('button[data-story]').forEach(button => button.addEventListener('click', () => applyStep(Number(button.dataset.story), true)));
    const wide = matchMedia('(min-width:801px) and (min-height:721px)');
    function scrollNarrative() {
      if (!wide.matches || performance.now() < manualUntil) return;
      const anchor = innerHeight * .52;
      const index = $$('.story-step').findIndex(step => { const rect = step.getBoundingClientRect(); return rect.top <= anchor && rect.bottom > anchor; });
      if (index >= 0 && index !== lastObservedStep) { lastObservedStep = index; applyStep(index); }
    }
    window.addEventListener('scroll', () => {
      if (!scrollFrame) scrollFrame = requestAnimationFrame(() => { scrollFrame = 0; scrollNarrative(); });
    }, { passive: true });
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(pendingDraw); pendingDraw = requestAnimationFrame(render);
    });
    observer.observe($('#trend-chart')); observer.observe($('#pressure-chart'));
    applyStep(1);
    root.dataset.ready = 'true';
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
