/* Persistent observations: time trees → radial values → groups → coordinates. */
(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const PROGRAMS = ['OW', 'ODSP'];
  const COLORS = { OW: '#1c4f83', ODSP: '#4c9850' };
  const FIRST = '2020 Q2';
  const FOUR = ['2020 Q2', '2020 Q3', '2020 Q4', '2021 Q1'];
  const TAU = Math.PI * 2;
  const PERIODS = [
    { key: 'pre', name: 'Before', subtitle: '2018–2019' },
    { key: 'during', name: 'During', subtitle: '2020 Q1–2023 Q1' },
    { key: 'post', name: 'After', subtitle: '2023 Q2–2025 Q4' },
  ];
  const RELATIONS = [
    { key: 'up-up', name: 'Unemp. ↑', subtitle: 'Cases ↑' },
    { key: 'up-down', name: 'Unemp. ↑', subtitle: 'Cases ↓' },
    { key: 'down-up', name: 'Unemp. ↓', subtitle: 'Cases ↑' },
    { key: 'down-down', name: 'Unemp. ↓', subtitle: 'Cases ↓' },
    { key: 'zero', name: 'No change', subtitle: 'in either measure' },
  ];
  const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
  const ease = v => { const t = clamp(v); return t * t * (3 - 2 * t); };
  const mix = (a, b, t) => a + (b - a) * t;
  const pos = (a, b, t) => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t) });
  const polar = (c, r, a) => ({ x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r });
  const xy = p => `${p.x.toFixed(3)},${p.y.toFixed(3)}`;
  const sign = n => `${Math.abs(n) <= 1e-8 ? '' : n > 0 ? '+' : '−'}${Math.abs(n).toFixed(1)}`;
  const count = n => Math.round(n).toLocaleString('en-CA');
  const relation = (row, key) => Math.abs(row.unemploymentYoY) <= 1e-8 || Math.abs(row[key]) <= 1e-8
    ? 'zero' : `${row.unemploymentYoY > 0 ? 'up' : 'down'}-${row[key] > 0 ? 'up' : 'down'}`;
  const attrs = (node, values) => { Object.entries(values).forEach(([k, v]) => node.setAttribute(k, String(v))); };
  function make(parent, tag, values, text) {
    const node = document.createElementNS(NS, tag);
    attrs(node, values || {});
    if (text != null) node.textContent = text;
    parent.appendChild(node);
    return node;
  }
  function label(parent, cls, size = 11, fill = '#657078') {
    return make(parent, 'text', { class: cls, 'font-size': size, fill, 'text-anchor': 'middle', 'font-family': 'inherit', 'paint-order': 'stroke fill', stroke: '#fff', 'stroke-width': 3, 'stroke-linejoin': 'round', 'pointer-events': 'none' });
  }
  function line(parent, cls, stroke = '#cbd0d4', width = 1) {
    return make(parent, 'path', { class: cls, fill: 'none', stroke, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'pointer-events': 'none' });
  }
  function create(svg, inputRows, onSelect) {
    const rows = inputRows.filter(r => Number.isFinite(r.unemploymentYoY) && Number.isFinite(r.owYoY) && Number.isFinite(r.odspYoY)).slice().sort((a, b) => a.quarter.localeCompare(b.quarter));
    const byQuarter = new Map(rows.map(r => [r.quarter, r]));
    const allQuarters = new Map((window.Q1_DATA?.quarters || inputRows).map(r => [r.quarter, r]));
    const seed = byQuarter.get(FIRST) || rows[0];
    if (!seed) throw new Error('Q1TreeStory requires comparable quarterly rows.');
    const years = [...new Set(rows.map(r => r.year))];
    svg.replaceChildren();
    attrs(svg, { role: 'group', 'aria-label': 'Quarterly observations: time trees, grouped trees, and relationship plots' });
    const title = make(svg, 'title', {}, 'One quarter, two program changes');
    const desc = make(svg, 'desc', {});
    const root = make(svg, 'g', { class: 'tree-story-root' });
    const branchLayer = make(root, 'g', { class: 'story-branches' });
    const radialLayer = make(root, 'g', { class: 'story-radial-scale' });
    const valueLayer = make(root, 'g', { class: 'story-value-segments' });
    const axisLayer = make(root, 'g', { class: 'story-axes' });
    const yearLayer = make(root, 'g', { class: 'story-years' });
    const pointLayer = make(root, 'g', { class: 'story-points' });
    const textLayer = make(root, 'g', { class: 'story-labels' });
    const hitLayer = make(root, 'g', { class: 'story-hits' });
    const pressurePath = line(branchLayer, 'story-pressure-branch', '#939da3', 1.4);
    const pressureDot = make(pointLayer, 'circle', { class: 'story-pressure-dot', r: 8, fill: '#7e8b91' });
    const pressureNumber = label(textLayer, 'story-pressure-number', 34, '#283a43');
    const pressureCaption = label(textLayer, 'story-pressure-caption', 12);
    pressureNumber.textContent = `${sign(seed.unemploymentYoY)} pp`;
    pressureCaption.textContent = 'Unemployment YoY';
    const seedCircle = make(yearLayer, 'circle', { class: 'story-seed-root', r: 8, fill: '#fff', stroke: '#aab3b9', 'stroke-width': 1 });
    const seedLabel = label(textLayer, 'story-seed-label', 16, '#293e49');
    seedLabel.textContent = seed.quarter;
    const structureCaption = label(textLayer, 'story-structure-caption', 11);
    const pressureHeading = label(textLayer, 'story-pressure-summary-heading', 11);
    pressureHeading.textContent = 'Unemployment YoY (pp)';
    const pressureReadouts = FOUR.filter(q => byQuarter.has(q)).map(q => {
      const n = label(textLayer, 'story-pressure-readout', 11, '#52616a');
      n.textContent = `${q}  ${sign(byQuarter.get(q).unemploymentYoY)}`;
      n.dataset.quarter = q;
      n.dataset.value = byQuarter.get(q).unemploymentYoY;
      return n;
    });
    const panels = PROGRAMS.map(program => {
      const key = program === 'OW' ? 'owYoY' : 'odspYoY';
      const p = { program, key, color: COLORS[program] };
      p.title = label(textLayer, 'story-program-title', 18, p.color);
      p.title.textContent = program;
      p.readout = label(textLayer, 'story-selected-readout story-selection-label', 12, p.color);
      p.selectionLeader = line(branchLayer, 'story-selection-leader', p.color, 1);
      p.rootDot = make(yearLayer, 'circle', { class: 'story-program-root', 'data-program': program, r: 7, fill: p.color });
      p.radialTicks = [-20, 0, 20].map(value => ({
        value,
        ring: make(radialLayer, 'circle', { class: value === 0 ? 'story-zero-ring' : 'story-radial-ring', 'data-program': program, 'data-value': value, fill: 'none', stroke: value === 0 ? '#9da9b2' : '#dce2e6', 'stroke-width': value === 0 ? 1.2 : .8, 'stroke-dasharray': value === 0 ? 'none' : '2 4', 'pointer-events': 'none' }),
        label: label(textLayer, 'story-radial-tick-label', 11, value === 0 ? '#405461' : '#697983')
      }));
      p.radialCaption = label(textLayer, 'story-radial-caption', 11);
      p.radialCaption.textContent = 'Caseload YoY: inside −, outside +';
      p.years = years.map(year => {
        const y = { year, path: line(branchLayer, 'story-year-branch'), dot: make(yearLayer, 'circle', { class: 'story-year-dot', 'data-year': year, 'data-program': program, r: 2.3, fill: '#aab2b7' }), label: label(textLayer, 'story-year-label', 11) };
        y.label.textContent = year;
        return y;
      });
      p.groups = ['period', 'relation'].flatMap(kind => (kind === 'period' ? PERIODS : RELATIONS).map(group => {
        const members = rows.filter(row => (kind === 'period' ? row.period : relation(row, key)) === group.key);
        const metadata = { 'data-group-kind': kind, 'data-group-key': group.key, 'data-program': program,
          'data-count': members.length, 'data-denominator': rows.length };
        const node = make(yearLayer, 'circle', { class: 'story-group-node', ...metadata, r: 3, fill: '#8c989f' });
        const text = label(textLayer, 'story-group-label', 11);
        attrs(text, metadata);
        make(text, 'tspan', { class: 'story-group-name' }, group.name);
        make(text, 'tspan', { class: 'story-group-count', dy: 15 }, kind === 'period' || group.key === 'zero'
          ? `${members.length} / ${rows.length} quarters` : `${group.subtitle} · ${members.length} / ${rows.length}`);
        return { ...group, kind, members, node, text, path: line(branchLayer, 'story-group-branch') };
      }));
      p.zeroX = line(axisLayer, 'story-zero-x', '#aab4bb', 1.1);
      p.zeroY = line(axisLayer, 'story-zero-y', '#aab4bb', 1.1);
      p.axes = line(axisLayer, 'story-axis-border', '#c2c9ce');
      p.xTicks = [-4, 0, 4, 8].map(v => ({ value: v, mark: line(axisLayer, 'story-x-tick', '#c2c9ce'), label: label(textLayer, 'story-x-tick-label', 11) }));
      p.yTicks = [-24, -12, 0, 12, 24].map(v => ({ value: v, mark: line(axisLayer, 'story-y-tick', '#e9ecee'), label: label(textLayer, 'story-y-tick-label', 11) }));
      p.xTitle = label(textLayer, 'story-x-title', 11);
      p.xTitle.textContent = 'Unemployment YoY (pp)';
      p.yTitle = label(textLayer, 'story-y-title', 11);
      p.yTitle.textContent = 'Caseload YoY (%)';
      p.points = rows.map((row, index) => {
        const common = { 'data-quarter': row.quarter, 'data-program': program, 'data-x-value': row.unemploymentYoY, 'data-y-value': row[key] };
        const dot = make(pointLayer, 'circle', { class: 'story-dot', ...common, r: 4.5, fill: p.color, stroke: '#fff', 'stroke-width': 1 });
        const caseKey = program === 'OW' ? 'ow' : 'odsp';
        const previous = allQuarters.get(`${row.year - 1} Q${row.quarterNumber}`);
        const previousText = previous ? `; same quarter last year ${count(previous[caseKey])} cases; change ${row[caseKey] - previous[caseKey] >= 0 ? '+' : '−'}${count(Math.abs(row[caseKey] - previous[caseKey]))} cases` : '';
        const description = `${row.quarter} · ${program}; ${count(row[caseKey])} cases${previousText}; caseload YoY ${sign(row[key])}%; unemployment ${row.unemployment.toFixed(2)}%, YoY ${sign(row.unemploymentYoY)} percentage points. Counts rounded. Select to pin this quarter.`;
        make(dot, 'title', {}, description);
        const hit = make(hitLayer, 'circle', { class: 'story-dot-hit', ...common, r: 10, fill: 'transparent', cursor: 'pointer', role: 'button', tabindex: '-1', 'aria-label': description });
        const item = { row, index, dot, hit, branch: line(branchLayer, 'story-quarter-branch'), value: line(valueLayer, 'story-value-segment', p.color, 1.6), focusLeader: line(branchLayer, 'story-focus-leader', '#acbac3', .8), focusHalo: make(pointLayer, 'circle', { class: 'story-focus-halo', ...common, r: 7.8, fill: 'none', stroke: p.color, 'stroke-width': 1, 'pointer-events': 'none' }), label: label(textLayer, 'story-quarter-label', 11, p.color) };
        attrs(item.value, common);
        item.label.dataset.quarter = row.quarter;
        item.label.dataset.program = program;
        const available = () => interactive && hit.dataset.visible === 'true';
        const hover = e => { if (available() && e.pointerType !== 'touch' && hoverQuarter !== row.quarter) { hoverQuarter = row.quarter; onSelect?.(row.quarter, { kind: 'hover' }); } };
        const click = () => { if (available()) onSelect?.(row.quarter, { kind: 'click' }); };
        const focus = () => { if (available()) onSelect?.(row.quarter, { kind: 'focus' }); };
        const keyboard = event => {
          if (!available()) return;
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault(); event.stopPropagation(); click(); return;
          }
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
          event.preventDefault(); event.stopPropagation();
          const visible = p.points.filter(point => point.hit.dataset.visible === 'true');
          const current = visible.indexOf(item);
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? visible.length - 1
            : (current + (event.key === 'ArrowRight' ? 1 : -1) + visible.length) % visible.length;
          visible[next]?.hit.focus({ preventScroll: true });
        };
        hit.addEventListener('pointerenter', hover);
        hit.addEventListener('click', click);
        hit.addEventListener('focus', focus);
        hit.addEventListener('keydown', keyboard);
        item.cleanup = () => { hit.removeEventListener('pointerenter', hover); hit.removeEventListener('click', click); hit.removeEventListener('focus', focus); hit.removeEventListener('keydown', keyboard); };
        return item;
      });
      p.halo = make(pointLayer, 'circle', { class: 'story-selection-halo', 'data-program': program, fill: 'none', stroke: p.color, 'stroke-width': 1.1, r: 10.5, 'pointer-events': 'none' });
      return p;
    });
    let interactive = false;
    let hoverQuarter = null;
    const resetHover = () => { hoverQuarter = null; onSelect?.(null, { kind: 'leave' }); };
    svg.addEventListener('pointerleave', resetHover);
    function render({ progress = 0, quarter = FIRST, reducedMotion = false, selectionSource = 'story' } = {}) {
      const progressNumber = clamp(Number(progress) || 0, 0, 8);
      const t1 = ease(progressNumber), t2 = ease(progressNumber - 1), t3 = ease(progressNumber - 2), t4 = ease(progressNumber - 3);
      const tPeriod = ease(progressNumber - 5), tRelation = ease(progressNumber - 6), tScatter = ease(progressNumber - 7);
      const focusSweep = clamp((progressNumber - 4) * 4, 0, 4);
      const focusMix = ease(focusSweep) * (1 - tPeriod);
      const bounds = svg.getBoundingClientRect();
      const width = Math.max(240, bounds.width || svg.clientWidth || 800);
      const height = Math.max(360, bounds.height || svg.clientHeight || 600);
      const stacked = width < 600;
      const chosen = byQuarter.get(quarter) || seed;
      const stable = Math.abs(progressNumber - Math.round(progressNumber)) < .025 || (progressNumber >= 4 && progressNumber <= 5);
      interactive = progressNumber >= .999 && stable;
      attrs(svg, { viewBox: `0 0 ${width} ${height}` });
      Object.assign(svg.dataset, { progress: progressNumber.toFixed(4), phase: String(Math.min(8, Math.floor(progressNumber + 1e-6))), rowCount: String(rows.length), selectedQuarter: chosen.quarter, focusQuarter: chosen.quarter, focusAll: String(progressNumber >= 5), focusCount: String(Math.min(4, Math.ceil(focusSweep))), numericPhase: t4.toFixed(4), layout: stacked ? 'stacked' : 'parallel', xDomain: '-4,8', yDomain: '-24,24', radialDomain: '-24,24', reducedMotion: String(Boolean(reducedMotion)), interactive: String(interactive), positionEncoding: progressNumber >= 7.999 ? 'unemployment-yoy,cases-yoy' : !stable ? 'transition-not-values' : progressNumber >= 6.999 ? 'relationship-hierarchy' : progressNumber >= 5.999 ? 'period-hierarchy' : progressNumber >= 4 ? 'angle-time,radius-cases-yoy' : 'time-hierarchy' });
      title.textContent = ['2020 Q2: the unemployment shock', 'Two programs in the same quarter', 'Four consecutive quarters', 'Time trees for all quarters', 'Read caseload YoY from radius', 'Divergence across four quarters', 'The same quarters grouped by period', 'The same quarters grouped by change direction', 'Relationship plots with shared scales'][Math.min(8, Math.round(progressNumber))];
      desc.textContent = progressNumber < 1 ? `${seed.quarter}: unemployment was ${sign(seed.unemploymentYoY)} percentage points above a year earlier. Caseload changes are not yet revealed.` : progressNumber <= 3 ? 'Nodes unfold by program, year, and quarter. Blue is OW; green is ODSP. All quarter nodes have equal area. At this stage, equal-radius branches do not encode the size of changes.' : progressNumber < 4 ? 'The same quarter nodes move radially onto a shared caseload YoY scale. Transition positions do not represent observed values.' : progressNumber <= 5 ? 'Both trees use the same linear radial scale for caseload YoY, from −24% to +24%. Inside the 0% ring means decline; outside means growth. Colored radial segments run from zero to each observed value; gray branches show only the year and quarter hierarchy. In all four quarters from 2020 Q2 to 2021 Q1, unemployment was above a year earlier while OW caseloads were below.' : progressNumber < 8 ? 'The same 32 quarters per program regroup by period, then by the directions of unemployment and caseload changes. A separate group retains zero changes. Branch labels give counts out of all 32 quarters; geometric branch length only organizes the groups. Select a leaf for exact values. No observations are added.' : 'Both plots use identical scales: unemployment YoY from −4 to +8 percentage points horizontally, and caseload YoY from −24% to +24% vertically. Each point is a quarter and can be compared across programs. Association does not imply causation.';
      const seedCenter = { x: width / 2, y: stacked ? height * .35 : height * .42 };
      const pressure = { x: seedCenter.x, y: seedCenter.y - (stacked ? 108 : 112) };
      const seedOpacity = 1 - t2;
      attrs(pressurePath, { d: `M${xy(seedCenter)} L${xy(pressure)}`, opacity: seedOpacity });
      attrs(pressureDot, { cx: pressure.x, cy: pressure.y, opacity: seedOpacity });
      attrs(pressureNumber, { x: pressure.x, y: pressure.y - 29, opacity: seedOpacity });
      attrs(pressureCaption, { x: pressure.x, y: pressure.y - 9, opacity: seedOpacity });
      attrs(seedCircle, { cx: seedCenter.x, cy: seedCenter.y, opacity: t1 * seedOpacity });
      attrs(seedLabel, { x: seedCenter.x, y: seedCenter.y - 20, opacity: seedOpacity });
      const summaryOpacity = t2 * (1 - t3);
      const summaryColumns = stacked ? 2 : 4;
      attrs(pressureHeading, { x: width / 2, y: height - (stacked ? 59 : 43), opacity: summaryOpacity });
      pressureReadouts.forEach((node, i) => attrs(node, { x: width * ((i % summaryColumns) + .5) / summaryColumns, y: height - (stacked ? 37 : 20) + Math.floor(i / summaryColumns) * 19, opacity: summaryOpacity }));
      structureCaption.textContent = progressNumber <= 3 ? 'Year → quarter · equal radii carry no values' : progressNumber < 4 ? 'Adding a radial scale · positions in transition' : progressNumber <= 5 ? 'Shared radius · color runs from zero to value' : progressNumber < 7 ? 'Period → quarter · branches organize, labels count' : progressNumber < 8 ? 'Change direction → quarter · all 32 quarters retained' : 'Shared scales · each point is a quarter';
      attrs(structureCaption, { x: width / 2, y: height - 9, opacity: progressNumber < 2 ? 0 : t3 });
      let visibleTotal = 0;
      panels.forEach((panel, pi) => {
        const top = stacked ? 12 + pi * ((height - 58) / 2) : 30;
        const panelHeight = stacked ? (height - 58) / 2 : height - 74;
        const left = stacked ? 0 : pi * width / 2;
        const panelWidth = stacked ? width : width / 2;
        const box = { left, right: left + panelWidth, top, bottom: top + panelHeight };
        const treeCenter = { x: left + panelWidth / 2, y: top + panelHeight / 2 + 15 };
        const radius = Math.max(55, Math.min(panelWidth / 2 - (stacked ? 43 : 45), panelHeight / 2 - 49));
        const radialR0 = .62 * radius;
        const radialK = .38 * radius / 24;
        const yrRadius = radius * mix(.51, .16, t4);
        const radialOpacity = t4 * (1 - tPeriod);
        Object.assign(svg.dataset, { radialR0: String(radialR0), radialK: String(radialK), radialOuterRadius: String(radius) });
        panel.radialTicks.forEach(tick => {
          const tickRadius = mix(radius, radialR0 + radialK * tick.value, t4);
          attrs(tick.ring, { cx: treeCenter.x, cy: treeCenter.y, r: tickRadius, opacity: radialOpacity });
          tick.label.textContent = `${tick.value > 0 ? '+' : tick.value < 0 ? '−' : ''}${Math.abs(tick.value)}%`;
          attrs(tick.label, { x: treeCenter.x, y: treeCenter.y - tickRadius - 4, opacity: radialOpacity, 'data-program': panel.program, 'data-value': tick.value });
        });
        attrs(panel.radialCaption, { x: treeCenter.x, y: box.bottom - 5, opacity: radialOpacity });
        const endpoint = { x: width * (pi === 0 ? .25 : .75), y: seedCenter.y + Math.min(125, height * .19) };
        const rootPosition = pos(seedCenter, treeCenter, t2);
        const selectedReadoutOpacity = t2;
        attrs(panel.title, { x: mix(endpoint.x, treeCenter.x, t2), y: mix(endpoint.y - 30, top + 17, t2), opacity: t1 });
        panel.readout.textContent = `${chosen.quarter}  ${sign(chosen[panel.key])}%`;
        attrs(panel.readout, { x: treeCenter.x, y: top + 36, opacity: selectedReadoutOpacity,
          'data-quarter': chosen.quarter, 'data-program': panel.program, 'data-y-value': chosen[panel.key] });
        attrs(panel.rootDot, { cx: rootPosition.x, cy: rootPosition.y, opacity: t2 * (1 - tScatter) });
        const plot = { left: left + 43, right: box.right - 22, top: top + 67, bottom: box.bottom - 45 };
        const sx = v => mix(plot.left, plot.right, (v + 4) / 12);
        const sy = v => mix(plot.bottom, plot.top, (v + 24) / 48);
        const axisOpacity = ease((progressNumber - 7.15) / .85);
        attrs(panel.axes, { d: `M${plot.left},${plot.top} L${plot.left},${plot.bottom} L${plot.right},${plot.bottom}`, opacity: axisOpacity });
        attrs(panel.zeroX, { d: `M${sx(0)},${plot.top} L${sx(0)},${plot.bottom}`, opacity: axisOpacity });
        attrs(panel.zeroY, { d: `M${plot.left},${sy(0)} L${plot.right},${sy(0)}`, opacity: axisOpacity });
        panel.xTicks.forEach(t => {
          attrs(t.mark, { d: `M${sx(t.value)},${plot.bottom} v4`, opacity: axisOpacity });
          t.label.textContent = t.value > 0 ? `+${t.value}` : String(t.value).replace('-', '−');
          attrs(t.label, { x: sx(t.value), y: plot.bottom + 18, opacity: axisOpacity });
        });
        panel.yTicks.forEach(t => {
          attrs(t.mark, { d: `M${plot.left},${sy(t.value)} L${plot.right},${sy(t.value)}`, opacity: t.value === 0 ? 0 : axisOpacity * .7 });
          t.label.textContent = t.value > 0 ? `+${t.value}` : String(t.value).replace('-', '−');
          attrs(t.label, { x: plot.left - 8, y: sy(t.value) + 4, 'text-anchor': 'end', opacity: axisOpacity });
        });
        attrs(panel.xTitle, { x: (plot.left + plot.right) / 2, y: plot.bottom + 38, opacity: axisOpacity });
        attrs(panel.yTitle, { x: plot.left, y: plot.top - 12, 'text-anchor': 'start', opacity: axisOpacity });
        const yearPositions = new Map();
        panel.years.forEach(item => {
          const indices = rows.map((r, i) => r.year === item.year ? i : -1).filter(i => i >= 0);
          const fullAngle = -Math.PI / 2 + (indices.reduce((a, b) => a + b, 0) / indices.length + .5) * TAU / rows.length;
          const shortIndices = FOUR.map((q, i) => byQuarter.get(q)?.year === item.year ? i : -1).filter(i => i >= 0);
          const shortAngle = shortIndices.length ? -Math.PI / 2 + shortIndices.reduce((a, b) => a + b, 0) / shortIndices.length * TAU / FOUR.length : fullAngle;
          const shortPoint = shortIndices.length ? polar(treeCenter, yrRadius, shortAngle) : treeCenter;
          const point = pos(shortPoint, polar(treeCenter, yrRadius, fullAngle), t3);
          const displayed = pos(seedCenter, point, t2);
          const yearOpacity = t2 * (shortIndices.length ? 1 : t3) * (1 - tPeriod);
          yearPositions.set(item.year, { point, displayed, opacity: yearOpacity });
          const vanishPoint = pos(displayed, treeCenter, tPeriod);
          attrs(item.path, { d: `M${xy(rootPosition)} L${xy(vanishPoint)}`, opacity: yearOpacity });
          attrs(item.dot, { cx: vanishPoint.x, cy: vanishPoint.y, opacity: yearOpacity });
          const isRight = point.x >= treeCenter.x;
          const outerYear = polar(treeCenter, radius + 13, fullAngle);
          const yearLabelPoint = pos({ x: vanishPoint.x + (isRight ? 20 : -20), y: vanishPoint.y - 6 }, outerYear, t4);
          const labelFocusOpacity = (item.year === 2020 || item.year === 2021) ? 1 - focusMix : 1;
          attrs(item.label, { x: yearLabelPoint.x, y: yearLabelPoint.y, 'text-anchor': 'middle', opacity: yearOpacity * labelFocusOpacity });
        });
        const groupedPositions = { period: new Map(), relation: new Map() };
        ['period', 'relation'].forEach(kind => {
          const groups = panel.groups.filter(group => group.kind === kind);
          const step = TAU / groups.length;
          const groupOpacity = kind === 'period' ? tPeriod * (1 - tRelation) : tRelation * (1 - tScatter);
          groups.forEach((group, groupIndex) => {
            const startAngle = -Math.PI / 2 + groupIndex * step;
            const middle = startAngle + step / 2;
            const node = polar(treeCenter, radius * .35, middle);
            const labelPoint = polar(treeCenter, radius + 21, middle);
            // Equal angular slots make the same category easy to find in both
            // programs. Dense groups use two rows of leaves, not a value radius.
            group.members.forEach((row, index) => {
              const twoRows = group.members.length > 7;
              const outer = !twoRows || index % 2 === 0;
              const rowCount = twoRows ? (outer ? Math.ceil(group.members.length / 2) : Math.floor(group.members.length / 2)) : group.members.length;
              const rowIndex = twoRows ? Math.floor(index / 2) : index;
              const angle = startAngle + step * (.14 + .72 * (rowIndex + .5) / rowCount);
              // Keep category labels outside the leaf clusters; their line
              // breaks and denominators must remain readable on short charts.
              groupedPositions[kind].set(row.quarter, { location: polar(treeCenter, radius * (outer ? .81 : .63), angle), source: node, key: group.key });
            });
            attrs(group.path, { d: `M${xy(treeCenter)} L${xy(node)}`, opacity: groupOpacity });
            attrs(group.node, { cx: node.x, cy: node.y, opacity: groupOpacity });
            const labelX = clamp(labelPoint.x, box.left + 64, box.right - 64);
            let labelY = clamp(labelPoint.y - 6, box.top + 57, box.bottom - 30);
            if (stacked) {
              // Narrow panels pull side labels inward. Move them into the
              // vacant space above or below the fan instead of over its leaves.
              if (kind === 'period' && group.key !== 'during') labelY = treeCenter.y - radius * .94;
              if (kind === 'relation' && (group.key === 'up-down' || group.key === 'down-down')) labelY = treeCenter.y + radius * .72;
            }
            attrs(group.text, { x: labelX, y: labelY, opacity: groupOpacity });
            group.text.querySelectorAll('tspan').forEach(span => span.setAttribute('x', labelX));
          });
        });
        let visibleCount = 0;
        panel.points.forEach(item => {
          const { row, index } = item;
          const shortIndex = FOUR.indexOf(row.quarter);
          const first = row.quarter === seed.quarter;
          const shortAngle = -Math.PI / 2 + Math.max(0, shortIndex) * TAU / FOUR.length;
          const fullAngle = -Math.PI / 2 + (index + .5) * TAU / rows.length;
          const year = yearPositions.get(row.year);
          const shortPosition = shortIndex >= 0 ? polar(treeCenter, radius, shortAngle) : year.point;
          const fullPosition = polar(treeCenter, radius, fullAngle);
          const timePosition = pos(shortPosition, fullPosition, t3);
          const earlyPosition = pos(seedCenter, endpoint, t1);
          const grownPosition = pos(earlyPosition, timePosition, t2);
          const numericRadius = radialR0 + radialK * row[panel.key];
          const numericPosition = polar(treeCenter, numericRadius, fullAngle);
          const radiusPosition = pos(grownPosition, numericPosition, t4);
          const periodPoint = groupedPositions.period.get(row.quarter);
          const relationPoint = groupedPositions.relation.get(row.quarter);
          const periodPosition = pos(radiusPosition, periodPoint.location, tPeriod);
          const groupPosition = pos(periodPosition, relationPoint.location, tRelation);
          const location = pos(groupPosition, { x: sx(row.unemploymentYoY), y: sy(row[panel.key]) }, tScatter);
          const baseOpacity = first ? (pi === 0 ? 1 : t1) : shortIndex >= 0 ? t2 : t3;
          const focused = shortIndex >= 0 ? ease(focusSweep - shortIndex) : 0;
          const selected = chosen.quarter === row.quarter;
          const opacity = baseOpacity * (selected ? 1 : 1 - focusMix * (1 - focused) * .6);
          const isVisible = opacity > .01;
          if (isVisible) visibleCount++;
          const fill = pi === 0 && progressNumber < 1 ? `rgb(${Math.round(mix(82, 28, t1))},${Math.round(mix(101, 79, t1))},${Math.round(mix(113, 131, t1))})` : panel.color;
          attrs(item.dot, { cx: location.x, cy: location.y, fill, opacity, r: selected ? 5.2 : 4.5, 'data-visible': isVisible, 'data-selected': selected, 'data-focused': focused > .001 && focusMix > .001, 'data-focus-intensity': focused.toFixed(4), 'data-stage-opacity': opacity.toFixed(4), 'data-case-revealed': progressNumber > .01, 'data-angle': fullAngle, 'data-radius': Math.hypot(location.x - treeCenter.x, location.y - treeCenter.y), 'data-numeric-radius': numericRadius,
            'data-period': row.period, 'data-relation': relationPoint.key });
          attrs(item.hit, { cx: location.x, cy: location.y, 'pointer-events': interactive && isVisible ? 'all' : 'none', tabindex: interactive && isVisible && selected ? '0' : '-1', 'aria-hidden': !interactive || !isVisible, 'aria-pressed': selected && selectionSource === 'pinned', 'data-visible': isVisible, 'data-selected': selected });
          const branchSource = pos(pos(pos(year.displayed, periodPoint.source, tPeriod), relationPoint.source, tRelation), treeCenter, tScatter);
          const zeroPosition = polar(treeCenter, radialR0, fullAngle);
          const hierarchyEndpoint = pos(pos(grownPosition, zeroPosition, t4), location, tPeriod);
          const branchControl = pos(branchSource, hierarchyEndpoint, .38);
          attrs(item.branch, { d: `M${xy(branchSource)} Q${xy(branchControl)} ${xy(hierarchyEndpoint)}`, opacity: opacity * (1 - tScatter) * (first ? t1 : 1) * mix(1, .58, t4), stroke: selected ? panel.color : '#cbd0d4', 'stroke-width': selected ? 1.5 : 1 });
          attrs(item.value, { d: `M${xy(hierarchyEndpoint)} L${xy(location)}`, opacity: radialOpacity * opacity });
          attrs(item.focusHalo, { cx: location.x, cy: location.y, opacity: focused * focusMix });
          let labelOpacity = first ? t1 * (1 - t3) : shortIndex >= 0 ? t2 * (1 - t3) : 0;
          item.label.textContent = `${row.quarter.replace('2020 ', '')}  ${sign(row[panel.key])}%`;
          let lx = timePosition.x, ly = timePosition.y;
          let anchor = 'middle';
          if (Math.abs(timePosition.x - treeCenter.x) > radius * .55) {
            const rightSide = timePosition.x > treeCenter.x;
            lx += rightSide ? 9 : -9;
            ly += 4;
            anchor = rightSide ? 'start' : 'end';
            const labelWidth = item.label.textContent.length * 6.8;
            if ((rightSide && lx + labelWidth > box.right - 7) || (!rightSide && lx - labelWidth < box.left + 7)) {
              // Inward labels stay beside their own leaf on narrow panels.
              lx = timePosition.x + (rightSide ? -8 : 8);
              ly = timePosition.y + 20;
              anchor = rightSide ? 'end' : 'start';
            }
          } else ly += timePosition.y < treeCenter.y ? -13 : 23;
          const anchorOffset = (anchor === 'start' ? 1 : anchor === 'end' ? -1 : 0) * item.label.textContent.length * 3.4;
          let labelX = mix(endpoint.x, lx + anchorOffset, t2), labelY = mix(endpoint.y + 24, ly, t2);
          const focusLabelOpacity = panel.program === 'OW' && shortIndex >= 0 ? focused * focusMix : 0;
          if (progressNumber >= 4 && shortIndex >= 0) {
            item.label.textContent = `${row.quarter}  ${sign(row[panel.key])}%`;
            labelX = box.right - 72;
            labelY = treeCenter.y + 24 + shortIndex * 19;
            labelOpacity = focusLabelOpacity;
          }
          attrs(item.label, { x: labelX, y: labelY, 'text-anchor': 'middle', opacity: labelOpacity });
          attrs(item.focusLeader, { d: `M${xy(location)} L${labelX - 29},${labelY - 4}`, opacity: focusLabelOpacity });
          if (selected) {
            attrs(panel.halo, { cx: location.x, cy: location.y, opacity: opacity * (pi === 0 ? 1 : t1), 'data-quarter': row.quarter });
            attrs(panel.selectionLeader, { d: `M${xy(location)} L${treeCenter.x},${top + 44}`, opacity: progressNumber >= 3 && progressNumber < 8 ? .25 : 0 });
          }
        });
        visibleTotal += visibleCount;
        svg.dataset[pi === 0 ? 'visibleOwCount' : 'visibleOdspCount'] = String(visibleCount);
      });
      svg.dataset.visibleCount = String(visibleTotal);
    }
    render();
    return { render, destroy() { svg.removeEventListener('pointerleave', resetHover); panels.forEach(p => p.points.forEach(i => i.cleanup())); root.remove(); title.remove(); desc.remove(); } };
  }
  window.Q1TreeStory = { create };
}());
