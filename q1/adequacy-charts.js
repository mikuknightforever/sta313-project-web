/* Cinematic views, ordinary scales. All geometry is derived from Q1_DATA.
   Reveal only clips a drawing; it never interpolates the reported values. */
(() => {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const COLORS = { ink: '#e9efe9', quiet: '#a5b3ae', grid: '#ffffff16', ow: '#76bfff', odsp: '#91c58c', pressure: '#d6fa85' };
  let sequence = 0;
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const finite = v => typeof v === 'number' && Number.isFinite(v);
  const f = (v, digits = 1) => Number(v).toLocaleString('en-CA', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const signed = (v, digits = 1) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${f(Math.abs(v), digits)}`;
  function el(parent, tag, attrs = {}, value) {
    const node = document.createElementNS(NS, tag);
    for (const [key, val] of Object.entries(attrs)) node.setAttribute(key, val);
    if (value != null) node.textContent = value;
    parent.append(node);
    return node;
  }
  const line = (p, x1, y1, x2, y2, attrs = {}) => el(p, 'line', { x1, y1, x2, y2, ...attrs });
  function text(parent, x, y, value, attrs = {}) {
    return el(parent, 'text', { x, y, fill: COLORS.quiet, 'font-size': 14, 'font-family': 'inherit', ...attrs }, value);
  }
  const path = points => points.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)},${y.toFixed(2)}`).join(' ');
  function start(svg, title, description, defaultHeight) {
    const box = svg.getBoundingClientRect();
    const width = Math.max(280, box.width || svg.clientWidth || 800);
    const height = Math.max(260, box.height || svg.clientHeight || defaultHeight);
    const id = `q1-chart-${++sequence}`;
    svg.replaceChildren();
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-labelledby', `${id}-title ${id}-desc`);
    el(svg, 'title', { id: `${id}-title` }, title);
    el(svg, 'desc', { id: `${id}-desc` }, description);
    svg.onpointermove = null;
    svg.onclick = null;
    return { width, height, id, defs: el(svg, 'defs') };
  }
  function adequacy(svg, rows, options = {}) {
    const { width: w, height: h, id, defs } = start(svg,
      'Income against the basic-needs benchmark',
      'Two annual Toronto single-adult household examples. Column height shows total welfare income as a percentage of the matching Toronto Market Basket Measure. The hatched portion is the income shortfall. These model examples are not a population coverage rate.', 560);
    if (!rows?.length) return empty(svg, w, h, 'Annual household examples are unavailable.');
    const light = options.theme === 'light';
    const ink = light ? '#202b2d' : COLORS.ink;
    const quiet = light ? '#52605b' : COLORS.quiet;
    const paper = light ? '#f0eee7' : '#101619';
    const ow = light ? '#1c4f83' : COLORS.ow, odsp = light ? '#4c9850' : COLORS.odsp;
    const mobile = w < 520, left = mobile ? 28 : 48, right = w - (mobile ? 16 : 28);
    const top = 51, bottom = h - 69, span = bottom - top;
    const ordered = [...rows].sort((a, b) => (a.program === 'OW' ? 0 : 1) - (b.program === 'OW' ? 0 : 1));
    const gap = mobile ? 32 : 96;
    const columnW = Math.min(mobile ? 136 : 280, (right - left - gap) / ordered.length);
    const totalW = ordered.length * columnW + gap * (ordered.length - 1);
    const firstX = (left + right - totalW) / 2;
    const hatch = el(defs, 'pattern', { id: `${id}-gap`, width: 9, height: 9, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(35)' });
    line(hatch, 0, 0, 0, 9, { stroke: ink, 'stroke-width': .8, opacity: light ? .15 : .17 });
    text(svg, right, 22, '100% · TORONTO MBM', { fill: ink, 'text-anchor': 'end', 'letter-spacing': '.04em' });
    line(svg, left, top, right, top, { stroke: ink, 'stroke-width': 1.4, opacity: .7 });
    line(svg, left, bottom, right, bottom, { stroke: ink, opacity: .22 });
    text(svg, left - 8, bottom + 5, '0', { fill: quiet, 'text-anchor': 'end' });
    ordered.forEach((row, i) => {
      const x = firstX + i * (columnW + gap), color = row.program === 'OW' ? ow : odsp;
      const yValue = bottom - clamp(row.ratio, 0, 100) / 100 * span;
      const fillHeight = bottom - yValue;
      const clip = el(defs, 'clipPath', { id: `${id}-column-${i}` });
      el(clip, 'rect', { x, y: top, width: columnW, height: span });
      el(svg, 'rect', { x, y: top, width: columnW, height: span, fill: ink, opacity: .025 });
      const hatched = el(svg, 'rect', { x, y: top, width: columnW, height: Math.max(0, yValue - top), fill: `url(#${id}-gap)` });
      el(hatched, 'title', {}, `Income shortfall: CA$${f(row.gap, 0)} per year.`);
      el(svg, 'rect', { x, y: top, width: columnW, height: span, fill: 'none', stroke: ink, 'stroke-width': 1, opacity: .13 });
      // The final bar always has the true height. Scroll reveal fades the bar,
      // rather than temporarily representing a smaller income ratio.
      const bar = el(svg, 'rect', { x, y: yValue, width: columnW, height: fillHeight, fill: color, opacity: .35 + .65 * clamp(options.reveal ?? 1, 0, 1), 'data-ratio': row.ratio, 'class': `chart-income-bar chart-${row.program.toLowerCase()}` });
      el(bar, 'title', {}, `${row.year} ${row.program}: CA$${f(row.income, 0)} total welfare income / CA$${f(row.threshold, 0)} MBM = ${f(row.ratio)}%.`);
      line(svg, x - 7, yValue, x + columnW + 7, yValue, { stroke: color, 'stroke-width': 2 });
      const mid = x + columnW / 2, gapHeight = yValue - top;
      const captionY = top + Math.min(45, gapHeight * .27);
      text(svg, mid, captionY, 'INCOME GAP', { fill: quiet, 'text-anchor': 'middle', 'font-size': 14, 'letter-spacing': '.035em' });
      text(svg, mid, captionY + 30, `$${f(row.gap, 0)}`, { fill: ink, 'text-anchor': 'middle', 'font-size': mobile ? 23 : 29, 'font-weight': 500 });
      const pctSize = mobile ? 34 : 48;
      const pctY = yValue + Math.min(68, fillHeight * .58);
      text(svg, mid, pctY, `${f(row.ratio)}%`, { fill: light ? '#fffdf6' : '#152022', 'text-anchor': 'middle', 'font-size': pctSize, 'font-weight': 600, 'letter-spacing': '-.04em' });
      text(svg, mid, bottom + 29, row.program, { fill: color, 'text-anchor': 'middle', 'font-size': 18, 'font-weight': 650, 'letter-spacing': '.06em' });
      if (mobile) {
        text(svg, mid, bottom + 48, row.program === 'OW' ? 'Employable' : 'Adult with', { fill: quiet, 'text-anchor': 'middle', 'font-size': 14 });
        text(svg, mid, bottom + 65, row.program === 'OW' ? 'adult' : 'a disability', { fill: quiet, 'text-anchor': 'middle', 'font-size': 14 });
      } else {
        text(svg, mid, bottom + 53, row.program === 'OW' ? 'Employable adult' : 'Adult with a disability', { fill: quiet, 'text-anchor': 'middle', 'font-size': 14 });
      }
    });
    // Scoped chart styles can use this marker without affecting other SVGs.
    svg.dataset.year = String(ordered[0].year);
    svg.dataset.rowCount = String(ordered.length);
    svg.dataset.yMin = '0';
    svg.dataset.yMax = '100';
    svg.dataset.theme = light ? 'light' : 'dark';
    svg.style.setProperty('--chart-paper', paper);
  }

  window.Q1AdequacyCharts = Object.freeze({ adequacy });
})();
