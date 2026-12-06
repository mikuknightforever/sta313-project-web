/* Figure 3 uses separate annual snapshots, never a connected time trend. */
(() => {
  'use strict';
  function init() {
    const root = document.getElementById('q1-adequacy');
    if (!root || root.dataset.ready === 'true') return;
    const data = window.Q1_DATA?.adequacy, charts = window.Q1AdequacyCharts;
    if (!data?.length || !charts) { root.dataset.ready = 'error'; return; }
    const $ = selector => root.querySelector(selector);
    const $$ = selector => [...root.querySelectorAll(selector)];
    const money = value => '$' + Number(value).toLocaleString('en-CA', { maximumFractionDigits: 0 });
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const READING_TIME = 5000;
    let year = 2020, resizeFrame = 0, timer = 0, transition = 0;
    let inView = false, pageActive = true, manualPause = false;
    let chapterActive = !window.ChapterBridge?.embedded || window.ChapterBridge.active;
    let animations = [];
    const selected = () => data.filter(row => row.year === year).sort((a, b) => a.program === b.program ? 0 : a.program === 'OW' ? -1 : 1);
    function draw() { charts.adequacy($('#adequacy-chart'), selected(), { theme: 'light', reveal: 1 }); }
    function render() {
      const rows = selected();
      $('#benchmark-year').textContent = `${year} annual benchmark`;
      $('#benchmark-amount').textContent = money(rows[0].threshold);
      $('#income-readout').replaceChildren(...rows.map(row => {
        const item = document.createElement('div'); item.className = 'income-item';
        const label = document.createElement('span'); label.textContent = `${row.program} income / year`;
        const amount = document.createElement('strong'); amount.textContent = money(row.income);
        item.append(label, amount); return item;
      }));
      $('#annual-vintage').textContent = year === 2020
        ? '2020 uses an estimated threshold and a one-time GST/HST top-up. It is a separate snapshot, not a trend point.'
        : '2024 uses the published 2018-base MBM. The two years are separate snapshots, not a trend.';
      $$('.year-control button[data-year]').forEach(button => button.setAttribute('aria-pressed', String(Number(button.dataset.year) === year)));
      root.dataset.year = String(year); draw();
    }
    function canPlay() {
      return inView && chapterActive && pageActive && !document.hidden && !reduced.matches
        && !manualPause && !root.contains(document.activeElement);
    }
    function clearTimer() { clearTimeout(timer); timer = 0; }
    function cancelTransition() {
      transition++;
      animations.forEach(animation => animation.cancel());
      animations = [];
    }
    function schedule() {
      clearTimer();
      root.dataset.autoplay = canPlay() ? 'playing' : 'paused';
      if (canPlay()) timer = setTimeout(() => {
        timer = 0;
        if (canPlay()) showYear(year === 2020 ? 2024 : 2020, true);
      }, READING_TIME);
    }
    function syncPlayback() { clearTimer(); cancelTransition(); schedule(); }
    function fade(from, to, duration) {
      animations = $$('.adequacy-visual, .benchmark-value, #annual-vintage')
        .map(node => node.animate([{ opacity: from }, { opacity: to }], { duration, easing: 'ease-in-out', fill: 'both' }));
      return Promise.allSettled(animations.map(animation => animation.finished));
    }
    async function showYear(next, automatic = false) {
      clearTimer(); cancelTransition();
      const current = transition;
      // Fade between two complete snapshots; never fabricate intervening values.
      const animate = !reduced.matches && inView && chapterActive && !document.hidden && Boolean(root.animate);
      if (automatic && animate) {
        await fade(1, 0, 180);
        if (current !== transition) return;
      }
      year = next;
      render();
      animations.forEach(animation => animation.cancel());
      animations = [];
      if (animate) {
        await fade(automatic ? 0 : .4, 1, 420);
        if (current !== transition) return;
        animations.forEach(animation => animation.cancel());
        animations = [];
      }
      schedule();
    }
    $$('.year-control button[data-year]').forEach(button => button.addEventListener('click', () => {
      manualPause = true;
      showYear(Number(button.dataset.year));
    }));
    data.forEach(row => {
      const tr = document.createElement('tr');
      [row.year, row.program, money(row.income), money(row.threshold), row.ratio.toFixed(1) + '%', money(row.gap)].forEach((value, i) => {
        const cell = document.createElement(i === 0 ? 'th' : 'td');
        if (i === 0) cell.scope = 'row'; cell.textContent = value; tr.append(cell);
      });
      $('#annual-table').append(tr);
    });
    const observer = new ResizeObserver(() => { cancelAnimationFrame(resizeFrame); resizeFrame = requestAnimationFrame(draw); });
    observer.observe($('#adequacy-chart'));
    const visibility = new IntersectionObserver(entries => {
      const visible = entries.some(entry => entry.isIntersecting && entry.intersectionRatio >= .35);
      if (visible === inView) return;
      inView = visible;
      if (!inView) manualPause = false;
      syncPlayback();
    }, { threshold: [0, .35] });
    visibility.observe($('#adequacy-chart'));
    window.ChapterBridge?.onActiveChange(active => { chapterActive = active; syncPlayback(); });
    document.addEventListener('visibilitychange', syncPlayback);
    window.addEventListener('pagehide', () => { pageActive = false; syncPlayback(); });
    window.addEventListener('pageshow', () => { pageActive = true; syncPlayback(); });
    reduced.addEventListener('change', syncPlayback);
    root.addEventListener('focusin', syncPlayback);
    root.addEventListener('focusout', () => requestAnimationFrame(syncPlayback));
    render(); root.dataset.ready = 'true';
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
