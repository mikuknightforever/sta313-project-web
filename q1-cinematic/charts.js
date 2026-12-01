/* Cinematic views, ordinary scales. All geometry is derived from Q1_DATA.
   Reveal only clips a drawing; it never interpolates the reported values. */
(() => {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const COLORS = { ink: '#e9efe9', quiet: '#a5b3ae', grid: '#ffffff16', ow: '#76bfff', odsp: '#f5ac76', pressure: '#d6fa85' };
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
  function gradient(defs, id, color, top = .26, bottom = 0) {
    const g = el(defs, 'linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 });
    el(g, 'stop', { offset: '0%', 'stop-color': color, 'stop-opacity': top });
    el(g, 'stop', { offset: '100%', 'stop-color': color, 'stop-opacity': bottom });
  }
  function pick(svg, coords, callback, selectedIndex) {
    if (typeof callback !== 'function') return;
    let last = selectedIndex;
    const handle = event => {
      // Touch scrolling remains native. Touch selects on click instead.
      if (event.type === 'pointermove' && event.pointerType === 'touch') return;
      const bounds = svg.getBoundingClientRect();
      const i = coords(event.clientX - bounds.left, event.clientY - bounds.top);
      if (i != null && i !== last) { last = i; callback(i); }
    };
    svg.onpointermove = handle;
    svg.onclick = handle;
  }
  function empty(svg, width, height, message) {
    text(svg, width / 2, height / 2, message, { 'text-anchor': 'middle', fill: COLORS.ink });
  }

  function pressure(svg, quarters, options = {}) {
    const { width: w, height: h, id, defs } = start(svg,
      'Different paths through the same crisis',
      'OW and ODSP caseloads indexed to 2019 Q4 equals 100. A separate aligned panel shows quarterly mean Ontario unemployment in percent. The grey band marks 2020 Q1 through 2023 Q1. Use the quarter controls for exact values.', 520);
    if (!quarters?.length) return empty(svg, w, h, 'Quarterly data are unavailable.');
    const mobile = w < 520;
    const m = { l: mobile ? 42 : 54, r: mobile ? 58 : 62, t: 52, b: 32 };
    const right = w - m.r, plotW = right - m.l;
    const stripH = Math.max(54, Math.min(85, h * .18));
    const stripBottom = h - m.b, stripTop = stripBottom - stripH;
    const mainBottom = stripTop - 54, mainTop = m.t;
    const allValues = quarters.flatMap(d => [d.owIndex, d.odspIndex]);
    const yMin = Math.floor(Math.min(...allValues) / 10) * 10;
    const yMax = Math.ceil(Math.max(...allValues) / 10) * 10;
    const x = i => m.l + i / Math.max(1, quarters.length - 1) * plotW;
    const y = value => mainBottom - (value - yMin) / (yMax - yMin || 1) * (mainBottom - mainTop);
    const uMax = Math.ceil(Math.max(...quarters.map(d => d.unemployment)) / 5) * 5;
    const uy = value => stripBottom - value / uMax * stripH;
    const selectedIndex = clamp(Math.round(options.selectedIndex ?? 13), 0, quarters.length - 1);
    const selected = quarters[selectedIndex];
    const reveal = clamp(options.reveal ?? 1, 0, 1);
    const clip = el(defs, 'clipPath', { id: `${id}-reveal` });
    el(clip, 'rect', { x: m.l - 5, y: mainTop - 8, width: (plotW + 10) * reveal, height: stripBottom - mainTop + 12 });
    gradient(defs, `${id}-ow`, COLORS.ow, .12, 0);
    gradient(defs, `${id}-unemployment`, COLORS.pressure, .32, .025);
    const during = quarters.map((d, i) => ({ d, i })).filter(({ d }) => d.year >= 2020 && (d.year < 2023 || (d.year === 2023 && d.quarterNumber === 1)));
    if (during.length) {
      const halfStep = plotW / Math.max(1, quarters.length - 1) / 2;
      const left = Math.max(m.l, x(during[0].i) - halfStep);
      const end = Math.min(right, x(during.at(-1).i) + halfStep);
      el(svg, 'rect', { x: left, y: mainTop, width: end - left, height: stripBottom - mainTop, fill: '#ffffff', opacity: .038 });
      text(svg, (left + end) / 2, mainTop - 10, 'PANDEMIC WINDOW', { 'text-anchor': 'middle', 'font-size': 14, fill: '#a7ada7' });
    }
    text(svg, m.l, 21, w < 410 ? 'INDEX' : 'CASELOAD INDEX', { 'letter-spacing': '.05em', fill: COLORS.ink });
    text(svg, right, 21, '2019 Q4 = 100', { 'text-anchor': 'end' });
    const tickStep = mainBottom - mainTop < 160 ? 20 : 10;
    const yTicks = [];
    for (let tick = yMin; tick <= yMax; tick += tickStep) yTicks.push(tick);
    if (!yTicks.includes(100)) yTicks.push(100);
    yTicks.sort((a, b) => a - b).forEach(tick => {
      line(svg, m.l, y(tick), right, y(tick), { stroke: tick === 100 ? '#bfcac45c' : COLORS.grid, 'stroke-dasharray': tick === 100 ? '5 6' : 'none' });
      text(svg, m.l - 12, y(tick) + 5, tick, { 'text-anchor': 'end', fill: tick === 100 ? COLORS.ink : COLORS.quiet });
    });
    const revealed = el(svg, 'g', { 'clip-path': `url(#${id}-reveal)` });
    for (const [key, label, color] of [['owIndex', 'OW', COLORS.ow], ['odspIndex', 'ODSP', COLORS.odsp]]) {
      const points = quarters.map((d, i) => [x(i), y(d[key])]);
      const d = path(points);
      el(svg, 'path', { d, fill: 'none', stroke: color, 'stroke-width': 1.5, opacity: .16 });
      if (key === 'owIndex') el(revealed, 'path', { d: `${d} L${right},${mainBottom} L${m.l},${mainBottom} Z`, fill: `url(#${id}-ow)` });
      el(revealed, 'path', { d, fill: 'none', stroke: color, 'stroke-width': mobile ? 3 : 3.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' });
      text(svg, right + 10, y(quarters.at(-1)[key]) + 5, label, { fill: color, 'font-weight': 600 });
    }
    text(svg, m.l, stripTop - 18, mobile ? 'UNEMPLOYMENT (%)' : 'QUARTERLY UNEMPLOYMENT (%)', { fill: COLORS.pressure, 'letter-spacing': '.035em' });
    for (const tick of [0, uMax]) {
      line(svg, m.l, uy(tick), right, uy(tick), { stroke: COLORS.grid });
      text(svg, m.l - 12, uy(tick) + 5, tick, { 'text-anchor': 'end' });
    }
    const unemp = path(quarters.map((d, i) => [x(i), uy(d.unemployment)]));
    el(svg, 'path', { d: unemp, fill: 'none', stroke: COLORS.pressure, 'stroke-width': 1.5, opacity: .16 });
    el(revealed, 'path', { d: `${unemp} L${right},${stripBottom} L${m.l},${stripBottom} Z`, fill: `url(#${id}-unemployment)` });
    el(revealed, 'path', { d: unemp, fill: 'none', stroke: COLORS.pressure, 'stroke-width': 2.5, 'stroke-linejoin': 'round' });
    const labels = mobile ? [0, 12, 24, 35] : [0, 8, 16, 24, 35];
    labels.forEach(i => {
      if (!quarters[i]) return;
      text(svg, x(i), h - 7, String(quarters[i].year), { 'text-anchor': i === 0 ? 'start' : i === 35 ? 'end' : 'middle' });
    });
    line(svg, x(selectedIndex), mainTop, x(selectedIndex), stripBottom, { stroke: '#dce8dd', opacity: .48, 'stroke-width': 1, 'stroke-dasharray': '3 5', 'class': 'chart-crosshair' });
    for (const [key, py, color] of [['owIndex', y(selected.owIndex), COLORS.ow], ['odspIndex', y(selected.odspIndex), COLORS.odsp], ['unemployment', uy(selected.unemployment), COLORS.pressure]]) {
      el(svg, 'circle', { cx: x(selectedIndex), cy: py, r: 10, fill: color, opacity: .12 });
      const dot = el(svg, 'circle', { cx: x(selectedIndex), cy: py, r: 4.5, fill: color, stroke: '#101619', 'stroke-width': 2 });
      el(dot, 'title', {}, `${selected.quarter}: ${key === 'unemployment' ? 'unemployment ' : key === 'owIndex' ? 'OW index ' : 'ODSP index '}${f(selected[key])}${key === 'unemployment' ? '%' : ''}`);
    }
    pick(svg, (px, py) => px < m.l || px > right || py < mainTop || py > stripBottom ? null : clamp(Math.round((px - m.l) / plotW * (quarters.length - 1)), 0, quarters.length - 1), options.onSelect, selectedIndex);
  }

  function response(svg, quarters, options = {}) {
    const { width: w, height: h } = start(svg,
      'Economic pressure and recorded caseloads',
      'Each point is a quarter. Horizontal position is the year-over-year change in unemployment, in percentage points. Vertical position is year-over-year caseload change, in percent. Both programs use identical axes. Quadrants describe directions, not policy success or failure.', 540);
    const rows = (quarters || []).map((d, i) => ({ ...d, index: i })).filter(d => finite(d.unemploymentYoY) && finite(d.owYoY) && finite(d.odspYoY));
    if (!rows.length) return empty(svg, w, h, 'Comparable annual changes are unavailable.');
    const program = options.program === 'ODSP' ? 'ODSP' : 'OW';
    const key = program === 'OW' ? 'owYoY' : 'odspYoY', color = program === 'OW' ? COLORS.ow : COLORS.odsp;
    const mobile = w < 520;
    const m = { l: mobile ? 46 : 58, r: 20, t: 46, b: mobile ? 58 : 48 };
    const right = w - m.r, bottom = h - m.b;
    const xMin = Math.floor(Math.min(0, ...rows.map(d => d.unemploymentYoY)) / 2) * 2;
    const xMax = Math.ceil(Math.max(0, ...rows.map(d => d.unemploymentYoY)) / 2) * 2;
    const bothY = rows.flatMap(d => [d.owYoY, d.odspYoY]);
    const yMin = Math.floor(Math.min(0, ...bothY) / 10) * 10;
    const yMax = Math.ceil(Math.max(0, ...bothY) / 10) * 10;
    const x = v => m.l + (v - xMin) / (xMax - xMin || 1) * (right - m.l);
    const y = v => bottom - (v - yMin) / (yMax - yMin || 1) * (bottom - m.t);
    const zeroX = x(0), zeroY = y(0);
    text(svg, m.l, 21, 'CASELOAD CHANGE (%)', { fill: COLORS.ink, 'letter-spacing': '.035em' });
    el(svg, 'rect', { x: zeroX, y: zeroY, width: right - zeroX, height: bottom - zeroY, fill: color, opacity: .04 });
    const topLabelY = m.t + 24, lowerLabelY = bottom - 32;
    const labelSize = mobile ? 14 : 16;
    if (w >= 430) {
      text(svg, m.l + 12, topLabelY, 'Pressure down', { fill: '#a6b3a4', opacity: .55, 'font-size': labelSize });
      text(svg, m.l + 12, topLabelY + 22, 'Cases up', { fill: '#a6b3a4', opacity: .55, 'font-size': labelSize });
      text(svg, m.l + 12, lowerLabelY, 'Pressure down', { fill: '#a6b3a4', opacity: .55, 'font-size': labelSize });
      text(svg, m.l + 12, lowerLabelY + 22, 'Cases down', { fill: '#a6b3a4', opacity: .55, 'font-size': labelSize });
    }
    text(svg, right - 12, topLabelY, 'Pressure up', { fill: '#a6b3a4', opacity: .55, 'text-anchor': 'end', 'font-size': labelSize });
    text(svg, right - 12, topLabelY + 22, 'Cases up', { fill: '#a6b3a4', opacity: .55, 'text-anchor': 'end', 'font-size': labelSize });
    text(svg, right - 12, lowerLabelY, 'Pressure up', { fill: color, opacity: .75, 'text-anchor': 'end', 'font-size': labelSize });
    text(svg, right - 12, lowerLabelY + 22, 'Cases down', { fill: color, opacity: .75, 'text-anchor': 'end', 'font-size': labelSize });
    for (let v = xMin; v <= xMax; v += mobile ? 4 : 2) {
      if (v !== 0) line(svg, x(v), m.t, x(v), bottom, { stroke: COLORS.grid });
      text(svg, x(v), bottom + 22, signed(v, 0), { 'text-anchor': 'middle' });
    }
    for (let v = yMin; v <= yMax; v += 10) {
      if (v !== 0) line(svg, m.l, y(v), right, y(v), { stroke: COLORS.grid });
      text(svg, m.l - 12, y(v) + 5, signed(v, 0), { 'text-anchor': 'end' });
    }
    line(svg, zeroX, m.t, zeroX, bottom, { stroke: '#d1ddcf', opacity: .4 });
    line(svg, m.l, zeroY, right, zeroY, { stroke: '#d1ddcf', opacity: .4 });
    text(svg, (m.l + right) / 2, h - 5, mobile ? 'UNEMPLOYMENT CHANGE (pp)' : 'YEAR-OVER-YEAR UNEMPLOYMENT CHANGE (pp)', { 'text-anchor': 'middle', fill: COLORS.ink });
    const selectedIndex = clamp(Math.round(options.selectedIndex ?? 13), 0, quarters.length - 1);
    const selected = rows.find(d => d.index === selectedIndex);
    const points = rows.map(d => [x(d.unemploymentYoY), y(d[key])]);
    el(svg, 'path', { d: path(points), fill: 'none', stroke: color, 'stroke-width': 1.5, opacity: .16, 'stroke-linejoin': 'round' });
    const revealCount = Math.max(1, Math.ceil(clamp(options.reveal ?? 1, 0, 1) * rows.length));
    const until = rows.filter(d => d.index <= selectedIndex).slice(0, revealCount);
    if (until.length > 1) el(svg, 'path', { d: path(until.map(d => [x(d.unemploymentYoY), y(d[key])])), fill: 'none', stroke: color, 'stroke-width': 2.5, opacity: .85, 'stroke-linejoin': 'round' });
    rows.forEach(d => {
      const dot = el(svg, 'circle', { cx: x(d.unemploymentYoY), cy: y(d[key]), r: d.index === selectedIndex ? 0 : 3.2, fill: color, opacity: d.index <= selectedIndex ? .65 : .23 });
      el(dot, 'title', {}, `${d.quarter}: unemployment ${signed(d.unemploymentYoY)} pp; ${program} cases ${signed(d[key])}%`);
    });
    if (selected) {
      const px = x(selected.unemploymentYoY), py = y(selected[key]);
      line(svg, px, py, px, zeroY, { stroke: color, 'stroke-dasharray': '3 5', opacity: .4 });
      line(svg, px, py, zeroX, py, { stroke: color, 'stroke-dasharray': '3 5', opacity: .4 });
      el(svg, 'circle', { cx: px, cy: py, r: 20, fill: color, opacity: .08 });
      el(svg, 'circle', { cx: px, cy: py, r: 11, fill: color, opacity: .16 });
      const dot = el(svg, 'circle', { cx: px, cy: py, r: 5.5, fill: color, stroke: '#101619', 'stroke-width': 2 });
      el(dot, 'title', {}, `${selected.quarter}: unemployment ${signed(selected.unemploymentYoY)} pp; ${program} cases ${signed(selected[key])}%`);
      const nearRight = px > right - 105, below = py < m.t + 42;
      const lx = clamp(px + (nearRight ? -12 : 12), m.l + 8, right - 8), ly = clamp(py + (below ? 29 : -16), m.t + 18, bottom - 10);
      text(svg, lx, ly, selected.quarter, { 'text-anchor': nearRight ? 'end' : 'start', fill: color, 'font-weight': 600, stroke: '#101619', 'stroke-width': 5, 'paint-order': 'stroke fill' });
    } else {
      text(svg, (m.l + right) / 2, m.t + 60, 'Year-over-year comparison starts in 2018.', { 'text-anchor': 'middle', fill: COLORS.ink });
    }
    pick(svg, (px, py) => {
      if (px < m.l || px > right || py < m.t || py > bottom) return null;
      let closest = null, distance = Infinity;
      for (const d of rows) {
        const next = (x(d.unemploymentYoY) - px) ** 2 + (y(d[key]) - py) ** 2;
        if (next < distance) { distance = next; closest = d.index; }
      }
      return distance <= 48 ** 2 ? closest : null;
    }, options.onSelect, selectedIndex);
  }

  function adequacy(svg, rows, options = {}) {
    const { width: w, height: h, id, defs } = start(svg,
      'Income against the basic-needs benchmark',
      'Two annual Toronto single-adult household examples. Column height shows total welfare income as a percentage of the matching Toronto Market Basket Measure. The unfilled portion is the income shortfall. These model examples are not a population coverage rate.', 560);
    if (!rows?.length) return empty(svg, w, h, 'Annual household examples are unavailable.');
    const light = options.theme === 'light';
    const ink = light ? '#202b2d' : COLORS.ink;
    const quiet = light ? '#52605b' : COLORS.quiet;
    const paper = light ? '#f0eee7' : '#101619';
    const ow = light ? '#256fa9' : COLORS.ow, odsp = light ? '#a95025' : COLORS.odsp;
    const mobile = w < 520, left = mobile ? 28 : 48, right = w - (mobile ? 16 : 28);
    const top = 51, bottom = h - 69, span = bottom - top;
    const ordered = [...rows].sort((a, b) => (a.program === 'OW' ? 0 : 1) - (b.program === 'OW' ? 0 : 1));
    const gap = mobile ? 32 : 66;
    const columnW = Math.min(mobile ? 136 : 215, (right - left - gap) / ordered.length);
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
    svg.dataset.theme = light ? 'light' : 'dark';
    svg.style.setProperty('--chart-paper', paper);
  }

  window.Q1Charts = Object.freeze({ pressure, response, adequacy });
})();
