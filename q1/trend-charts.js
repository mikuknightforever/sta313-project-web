/* Complete quarterly observations, shared quantitative scales, no smoothing.
   The area between the indexed series is an index-point difference, not a
   caseload shortfall. Focus changes emphasis only; it never removes data. */
(() => {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  let instance = 0;
  const finite = value => typeof value === 'number' && Number.isFinite(value);
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const format = (value, digits = 1) => Number(value).toLocaleString('en-CA', {
    minimumFractionDigits: digits, maximumFractionDigits: digits,
  });
  const sign = value => `${value < 0 ? '−' : value > 0 ? '+' : ''}${format(Math.abs(value), 0)}`;

  function node(parent, name, attributes = {}, value) {
    const element = document.createElementNS(NS, name);
    for (const [key, entry] of Object.entries(attributes)) element.setAttribute(key, entry);
    if (value != null) element.textContent = value;
    parent.append(element);
    return element;
  }
  function line(parent, x1, y1, x2, y2, attributes = {}) {
    return node(parent, 'line', { x1, y1, x2, y2, ...attributes });
  }
  function label(parent, x, y, value, attributes = {}) {
    return node(parent, 'text', { x, y, 'font-family': 'inherit', 'font-size': 12, ...attributes }, value);
  }
  const path = points => points.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(3)},${y.toFixed(3)}`).join(' ');
  function palette(svg) {
    const style = getComputedStyle(svg);
    const read = (name, fallback) => style.getPropertyValue(name).trim() || fallback;
    return {
      ow: read('--ow', '#72beff'), odsp: read('--odsp', '#91c58c'),
      muted: read('--muted', '#a7b5be'), fg: read('--fg', '#f3f4f0'),
      rule: read('--rule', '#ffffff20'), bg: read('--bg', '#10171d'),
    };
  }
  function setup(svg, kind, title, description, fallbackHeight) {
    const bounds = svg.getBoundingClientRect();
    const width = bounds.width || svg.clientWidth || 720;
    const height = bounds.height || svg.clientHeight || fallbackHeight;
    const id = `q1-comparison-${++instance}`;
    svg.replaceChildren();
    svg.onpointerdown = null;
    svg.onpointermove = null;
    svg.onclick = null;
    svg.onkeydown = null;
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-labelledby', `${id}-title ${id}-description`);
    svg.dataset.chart = kind;
    node(svg, 'title', { id: `${id}-title` }, title);
    node(svg, 'desc', { id: `${id}-description` }, description);
    return { width, height, colors: palette(svg) };
  }
  function metadata(svg, data) {
    for (const [key, value] of Object.entries(data)) svg.dataset[key] = String(value);
  }
  function focus(quarter, stage) {
    if (stage === 'shock') return quarter.year >= 2020 && quarter.year <= 2021;
    if (stage === 'recovery') return quarter.year >= 2022;
    return true;
  }
  const validStage = stage => ['shock', 'recovery'].includes(stage) ? stage : 'all';
  function empty(svg, width, height, colors, message) {
    svg.removeAttribute('tabindex');
    svg.removeAttribute('aria-keyshortcuts');
    label(svg, width / 2, height / 2, message, { 'text-anchor': 'middle', fill: colors.muted, 'font-size': 14 });
  }
  function choose(svg, width, height, hit, selectedQuarter, onSelect, rows) {
    if (typeof onSelect !== 'function') return;
    svg.setAttribute('tabindex', '0');
    svg.setAttribute('role', 'group');
    svg.setAttribute('aria-keyshortcuts', 'ArrowLeft ArrowRight Home End');
    svg.onkeydown = event => {
      if (event.ctrlKey || event.metaKey || event.altKey || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      const current = Math.max(0, rows.findIndex(row => row.quarter === selectedQuarter));
      const index = event.key === 'Home' ? 0 : event.key === 'End' ? rows.length - 1
        : clamp(current + (event.key === 'ArrowRight' ? 1 : -1), 0, rows.length - 1);
      event.preventDefault();
      if (rows[index].quarter !== selectedQuarter) onSelect(rows[index].quarter);
    };
    svg.onpointerdown = event => {
      if (event.button != null && event.button !== 0) return;
      const bounds = svg.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      const quarter = hit((event.clientX - bounds.left) / bounds.width * width,
        (event.clientY - bounds.top) / bounds.height * height);
      if (quarter && quarter !== selectedQuarter) onSelect(quarter);
    };
  }
  function timeScale(width, rows) {
    // Identical in trend and unemployment: their time positions align exactly.
    const left = width < 480 ? 36 : 48, right = width - (width < 480 ? 52 : 64);
    const x = index => left + index / Math.max(1, rows.length - 1) * (right - left);
    return { left, right, x };
  }
  function timeTicks(svg, rows, x, width, baseline, colors) {
    const indexes = rows.map((row, i) => ({ row, i })).filter(({ row }) => row.quarterNumber === 1 && (
      width < 460 ? [2017, 2020, 2023, 2025].includes(row.year) : [2017, 2019, 2021, 2023, 2025].includes(row.year)
    ));
    for (const { row, i } of indexes) {
      label(svg, x(i), baseline, row.year, { fill: colors.muted, 'text-anchor': i === 0 ? 'start' : 'middle' });
    }
  }

  function renderTrend(svg, rows, selectedQuarter, focusStage = 'all', onSelect) {
    const { width, height, colors } = setup(svg, 'trend',
      'The complete OW and ODSP caseload comparison',
      'All quarterly observations from 2017 through 2025. Both programs use their own 2019 Q4 caseload as an index of 100, on a shared scale from 70 to 130. The shaded distance between the lines is the difference between those indices, not a difference in case counts or an income shortfall. Scroll to follow the three story moments. Click the chart or use Left/Right, Home or End to inspect any quarter. Selected quarter: ' + selectedQuarter + '.', 430);
    const data = (rows || []).filter(row => finite(row.owIndex) && finite(row.odspIndex));
    const stage = validStage(focusStage);
    metadata(svg, { rowCount: data.length, pointCount: data.length * 2, selectedQuarter: selectedQuarter || '', focusStage: stage, yMin: 70, yMax: 130, unit: 'index; 2019 Q4 = 100', differenceUnit: 'index points' });
    if (!data.length) return empty(svg, width, height, colors, 'Quarterly index data are unavailable.');
    const { left, right, x } = timeScale(width, data);
    const top = 17, bottom = height - 32;
    const y = value => bottom - (value - 70) / 60 * (bottom - top);
    const selectedIndex = data.findIndex(row => row.quarter === selectedQuarter);
    metadata(svg, { xMin: data[0].quarter, xMax: data.at(-1).quarter, selectionValid: selectedIndex >= 0, segmentCount: Math.max(0, data.length - 1) });
    const fills = node(svg, 'g', { 'class': 'difference-areas', 'data-unit': 'index points' });
    for (let i = 1; i < data.length; i++) {
      const a = data[i - 1], b = data[i];
      const active = focus(a, stage) || focus(b, stage);
      node(fills, 'path', {
        d: `${path([[x(i - 1), y(a.owIndex)], [x(i), y(b.owIndex)], [x(i), y(b.odspIndex)], [x(i - 1), y(a.odspIndex)]])} Z`,
        fill: colors.fg, opacity: active ? .115 : .035, 'fill-rule': 'evenodd',
        'data-from-quarter': a.quarter, 'data-to-quarter': b.quarter,
        'data-from-difference': a.owIndex - a.odspIndex, 'data-to-difference': b.owIndex - b.odspIndex,
      });
    }
    for (const value of [70, 85, 100, 115, 130]) {
      line(svg, left, y(value), right, y(value), {
        stroke: value === 100 ? colors.muted : colors.rule,
        'stroke-width': value === 100 ? 1.25 : 1,
        'stroke-dasharray': value === 100 ? '5 5' : 'none', opacity: value === 100 ? .75 : 1,
        'class': value === 100 ? 'index-baseline' : 'chart-gridline',
      });
      label(svg, left - 9, y(value) + 4, value, { fill: value === 100 ? colors.fg : colors.muted, 'text-anchor': 'end' });
    }
    for (const [key, program, color] of [['owIndex', 'OW', colors.ow], ['odspIndex', 'ODSP', colors.odsp]]) {
      node(svg, 'path', {
        d: path(data.map((row, i) => [x(i), y(row[key])])),
        fill: 'none', stroke: color, 'stroke-width': 2.5, 'stroke-linejoin': 'round',
        'stroke-linecap': 'round', opacity: stage === 'all' ? 1 : .24,
        'class': 'index-series', 'data-program': program, 'data-observations': data.length,
      });
      if (stage !== 'all') {
        for (let i = 1; i < data.length; i++) {
          if (!focus(data[i - 1], stage) && !focus(data[i], stage)) continue;
          line(svg, x(i - 1), y(data[i - 1][key]), x(i), y(data[i][key]), { stroke: color, 'stroke-width': 2.75, 'stroke-linecap': 'round', 'class': 'focused-segment', 'data-program': program });
        }
      }
      label(svg, right + 9, y(data.at(-1)[key]) + 4, program, { fill: color, 'font-size': 13, 'font-weight': 650, 'class': 'series-end-label' });
    }
    timeTicks(svg, data, x, width, height - 8, colors);
    if (selectedIndex >= 0) {
      const current = data[selectedIndex], sx = x(selectedIndex);
      line(svg, sx, top, sx, bottom, { stroke: colors.muted, opacity: .48, 'stroke-dasharray': '3 5', 'class': 'selected-time' });
      line(svg, sx, y(current.owIndex), sx, y(current.odspIndex), {
        stroke: colors.fg, 'stroke-width': 2, opacity: .9, 'class': 'selected-difference',
        'data-quarter': current.quarter, 'data-difference': current.owIndex - current.odspIndex,
      });
      for (const [key, program, color] of [['owIndex', 'OW', colors.ow], ['odspIndex', 'ODSP', colors.odsp]]) {
        node(svg, 'circle', { cx: sx, cy: y(current[key]), r: 8, fill: color, opacity: .14 });
        const point = node(svg, 'circle', { cx: sx, cy: y(current[key]), r: 4, fill: color, stroke: colors.bg, 'stroke-width': 1.8, 'class': 'selected-index-point', 'data-quarter': current.quarter, 'data-program': program, 'data-index': current[key] });
        node(point, 'title', {}, `${current.quarter}, ${program}: index ${format(current[key])}.`);
      }
    }
    label(svg, right - 8, y(100) - 10, 'base line', {
      fill: colors.muted, 'text-anchor': 'end', 'class': 'index-baseline-label',
      stroke: colors.bg, 'stroke-width': 3, 'stroke-linejoin': 'round',
      'paint-order': 'stroke', 'pointer-events': 'none',
    });
    choose(svg, width, height, (px, py) => {
      if (px < left || px > right || py < top || py > bottom) return null;
      const index = clamp(Math.round((px - left) / (right - left) * (data.length - 1)), 0, data.length - 1);
      return data[index].quarter;
    }, selectedQuarter, onSelect, data);
  }

  function renderUnemployment(svg, rows, selectedQuarter, onSelect) {
    const { width, height, colors } = setup(svg, 'unemployment',
      'Ontario quarterly unemployment on the same time axis',
      'All quarterly unemployment observations from 2017 through 2025. Each is the mean of three published monthly seasonally adjusted rates. The scale is 0 to 15 percent, separate from the caseload index above. Unemployment provides context; it is not a count of people eligible for assistance. Click the chart or use Left/Right, Home or End to inspect any quarter. Selected quarter: ' + selectedQuarter + '.', 150);
    const data = (rows || []).filter(row => finite(row.unemployment));
    metadata(svg, { rowCount: data.length, pointCount: data.length, selectedQuarter: selectedQuarter || '', yMin: 0, yMax: 15, unit: 'percent', focusStage: 'all' });
    if (!data.length) return empty(svg, width, height, colors, 'Quarterly unemployment data are unavailable.');
    const { left, right, x } = timeScale(width, data);
    const top = 10, bottom = height - 29;
    const y = value => bottom - value / 15 * (bottom - top);
    const points = data.map((row, i) => [x(i), y(row.unemployment)]);
    const selectedIndex = data.findIndex(row => row.quarter === selectedQuarter);
    metadata(svg, { xMin: data[0].quarter, xMax: data.at(-1).quarter, selectionValid: selectedIndex >= 0 });
    node(svg, 'path', { d: `${path(points)} L${right},${bottom} L${left},${bottom} Z`, fill: colors.fg, opacity: .06, 'class': 'unemployment-area' });
    for (const value of [0, 5, 10, 15]) {
      line(svg, left, y(value), right, y(value), { stroke: colors.rule, 'class': 'chart-gridline' });
      label(svg, left - 9, y(value) + 4, value, { fill: colors.muted, 'text-anchor': 'end' });
    }
    node(svg, 'path', { d: path(points), fill: 'none', stroke: colors.fg, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'class': 'unemployment-series', 'data-observations': data.length });
    timeTicks(svg, data, x, width, height - 7, colors);
    if (selectedIndex >= 0) {
      const current = data[selectedIndex], sx = x(selectedIndex), sy = y(current.unemployment);
      line(svg, sx, top, sx, bottom, { stroke: colors.muted, opacity: .55, 'stroke-dasharray': '3 5', 'class': 'selected-time' });
      node(svg, 'circle', { cx: sx, cy: sy, r: 8, fill: colors.fg, opacity: .12 });
      const point = node(svg, 'circle', { cx: sx, cy: sy, r: 3.8, fill: colors.fg, stroke: colors.bg, 'stroke-width': 1.5, 'class': 'selected-unemployment-point', 'data-quarter': current.quarter, 'data-unemployment': current.unemployment });
      node(point, 'title', {}, `${current.quarter}: quarterly mean unemployment ${format(current.unemployment)}%.`);
    }
    choose(svg, width, height, (px, py) => {
      if (px < left || px > right || py < top || py > bottom) return null;
      return data[clamp(Math.round((px - left) / (right - left) * (data.length - 1)), 0, data.length - 1)].quarter;
    }, selectedQuarter, onSelect, data);
  }

  window.Q1TrendCharts = Object.freeze({ renderTrend, renderUnemployment });
})();
