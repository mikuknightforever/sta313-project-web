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
      $('#benchmark-year').textContent = `${year} 年度生活基准`;
      $('#benchmark-amount').textContent = money(rows[0].threshold);
      $('#income-readout').replaceChildren(...rows.map(row => {
        const item = document.createElement('div'); item.className = 'income-item';
        const label = document.createElement('span'); label.textContent = `${row.program} · 福利总收入`;
        const amount = document.createElement('strong'); amount.textContent = money(row.income);
        const gap = document.createElement('p');
        const gapValue = document.createElement('span'); gapValue.className = 'gap-value'; gapValue.textContent = money(row.gap);
        gap.append('距基准还差 ', gapValue); item.append(label, amount, gap); return item;
      }));
      $('#annual-vintage').textContent = year === 2020
        ? '2020 使用报告估算的阈值，并含一次性 GST/HST 补贴。这是一个独立年度快照，不能直接作为趋势上的一个点。'
        : '2024 使用该年度报告公布的 2018 基期 MBM。与 2020 分别展示；这些比例不衡量人口覆盖率，也不用于给项目表现排名。';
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
