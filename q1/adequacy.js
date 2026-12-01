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
    let year = 2024, resizeFrame = 0;
    const selected = () => data.filter(row => row.year === year).sort((a, b) => a.program === b.program ? 0 : a.program === 'OW' ? -1 : 1);
    function draw() { charts.adequacy($('#adequacy-chart'), selected(), { theme: 'light', reveal: 1 }); }
    function render() {
      const rows = selected();
      $('#benchmark-year').textContent = `${year} annual benchmark`;
      $('#benchmark-amount').textContent = money(rows[0].threshold);
      $('#income-readout').replaceChildren(...rows.map(row => {
        const item = document.createElement('div'); item.className = 'income-item';
        const label = document.createElement('span'); label.textContent = `${row.program} · annual welfare income`;
        const amount = document.createElement('strong'); amount.textContent = money(row.income);
        const gap = document.createElement('p');
        const gapValue = document.createElement('span'); gapValue.className = 'gap-value'; gapValue.textContent = money(row.gap);
        gap.append(gapValue, ' below the benchmark'); item.append(label, amount, gap); return item;
      }));
      $('#annual-vintage').textContent = year === 2020
        ? '2020 uses the report’s estimated threshold and includes a one-time GST/HST top-up. This is a separate snapshot, not a directly comparable point on a trend.'
        : '2024 uses the report’s published 2018-base MBM. The two snapshots are kept separate; these ratios do not measure population coverage or rank program performance.';
      $$('.year-control button[data-year]').forEach(button => button.setAttribute('aria-pressed', String(Number(button.dataset.year) === year)));
      root.dataset.year = String(year); draw();
    }
    $$('.year-control button[data-year]').forEach(button => button.addEventListener('click', () => { year = Number(button.dataset.year); render(); }));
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
    render(); root.dataset.ready = 'true';
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
