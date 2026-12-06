/* Persistent observations: time trees → radial values → groups → coordinates. */
(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const PROGRAMS = ['OW', 'ODSP'];
  const COLORS = { OW: '#1c4f83', ODSP: '#4c9850' };
  const BRANCH_COLOR = '#b9c4cb';
  const FIRST = '2020 Q2';
  const FOUR = ['2020 Q2', '2020 Q3', '2020 Q4', '2021 Q1'];
  const TAU = Math.PI * 2;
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
  function nearbyLabel(point, width, height, panel, center, points, occupied) {
    const outward = Math.atan2(point.y - center.y, point.x - center.x);
    let best;
    // Short, local candidate placements let the readout follow its own leaf.
    // Prefer free space; never route a leader back through the whole tree.
    [28, 40, 52, 64].forEach(distance => {
      [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8].forEach(turn => {
        const angle = outward + turn * Math.PI / 8;
        const x = clamp(point.x + Math.cos(angle) * distance, panel.left + width / 2 + 7, panel.right - width / 2 - 7);
        const y = clamp(point.y + Math.sin(angle) * distance, panel.top + height / 2 + 36, panel.bottom - height / 2 - 8);
        const box = { left: x - width / 2, right: x + width / 2, top: y - height / 2, bottom: y + height / 2 };
        const overlaps = (a, b, margin = 0) => a.left < b.right + margin && a.right > b.left - margin && a.top < b.bottom + margin && a.bottom > b.top - margin;
        let score = Math.hypot(x - point.x, y - point.y) * .1 + Math.abs(turn) * .25;
        points.forEach(p => {
          const clearance = p === point ? 14 : 10;
          if (overlaps(box, { left: p.x - clearance, right: p.x + clearance, top: p.y - clearance, bottom: p.y + clearance })) score += p === point ? 100000 : 1000;
        });
        occupied.forEach(rect => { if (overlaps(box, rect, 3)) score += 10000; });
        const end = { x: clamp(point.x, box.left, box.right), y: clamp(point.y, box.top, box.bottom) };
        const length = Math.hypot(end.x - point.x, end.y - point.y);
        const start = pos(point, end, length > 0 ? Math.min(1, 14 / length) : 0);
        if (!best || score < best.score) best = { x, y, box, start, end, score };
      });
    });
    occupied.push(best.box);
    return best;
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
      p.readoutBackground = make(textLayer, 'rect', { class: 'story-selection-label-bg', fill: '#fff', rx: 5, 'pointer-events': 'none' });
      p.readout = label(textLayer, 'story-selected-readout story-selection-label', 12, p.color);
      p.readoutQuarter = make(p.readout, 'tspan', { 'font-size': 10, fill: '#657078' });
      p.readoutValue = make(p.readout, 'tspan', { 'font-size': 12, 'font-weight': 600, dy: 14 });
      p.selectionLeader = line(branchLayer, 'story-selection-leader', p.color, 1);
      p.rootDot = make(yearLayer, 'circle', { class: 'story-program-root', 'data-program': program, r: 8.5, fill: p.color });
      p.radialTicks = [-20, 0, 20].map(value => ({
        value,
        ring: make(radialLayer, 'circle', { class: value === 0 ? 'story-zero-ring' : 'story-radial-ring', 'data-program': program, 'data-value': value, fill: 'none', stroke: value === 0 ? '#9da9b2' : '#dce2e6', 'stroke-width': value === 0 ? 1.2 : .8, 'stroke-dasharray': value === 0 ? 'none' : '2 4', 'pointer-events': 'none' }),
        label: label(textLayer, 'story-radial-tick-label', 11, value === 0 ? '#405461' : '#697983')
      }));
      p.radialCaption = label(textLayer, 'story-radial-caption', 11);
      p.radialCaption.textContent = 'Caseload YoY: inside −, outside +';
      p.years = years.map(year => {
        const y = { year, path: line(branchLayer, 'story-year-branch', BRANCH_COLOR, 1.6), dot: make(yearLayer, 'circle', { class: 'story-year-dot', 'data-year': year, 'data-program': program, r: 2.8, fill: '#9aa8b1' }), label: label(textLayer, 'story-year-label', 11) };
        y.label.textContent = year;
        return y;
      });
      p.groups = RELATIONS.map(group => {
        const kind = 'relation';
        const members = rows.filter(row => relation(row, key) === group.key);
        const focusCount = members.filter(row => FOUR.includes(row.quarter)).length;
        const metadata = { 'data-group-kind': kind, 'data-group-key': group.key, 'data-program': program,
          'data-count': members.length, 'data-denominator': rows.length,
          'data-focus-count': focusCount, 'data-focus-denominator': FOUR.length };
        const node = make(yearLayer, 'circle', { class: 'story-group-node', ...metadata, r: 3.3, fill: '#8c989f' });
        const text = label(textLayer, 'story-group-label', 11);
        attrs(text, metadata);
        make(text, 'tspan', { class: 'story-group-name' }, group.name);
        make(text, 'tspan', { class: 'story-group-count', dy: 15 }, group.key === 'zero'
          ? `${members.length} / ${rows.length} quarters` : `${group.subtitle} · ${members.length} / ${rows.length}`);
        if (focusCount) make(text, 'tspan', { class: 'story-group-focus-count', dy: 15, fill: p.color, 'font-weight': 600 }, `Focus quarters ${focusCount} / ${FOUR.length}`);
        return { ...group, kind, members, focusCount, node, text, path: line(branchLayer, 'story-group-branch', BRANCH_COLOR, 1.6) };
      });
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
        const dot = make(pointLayer, 'circle', { class: 'story-dot', ...common, r: 7, fill: p.color, stroke: '#fff', 'stroke-width': 1 });
        const caseKey = program === 'OW' ? 'ow' : 'odsp';
        const previous = allQuarters.get(`${row.year - 1} Q${row.quarterNumber}`);
        const previousText = previous ? `; same quarter last year ${count(previous[caseKey])} cases; change ${row[caseKey] - previous[caseKey] >= 0 ? '+' : '−'}${count(Math.abs(row[caseKey] - previous[caseKey]))} cases` : '';
        const description = `${row.quarter} · ${program}; ${count(row[caseKey])} cases${previousText}; caseload YoY ${sign(row[key])}%; unemployment ${row.unemployment.toFixed(2)}%, YoY ${sign(row.unemploymentYoY)} percentage points. Counts rounded. Select to pin this quarter.`;
        const hit = make(hitLayer, 'circle', { class: 'story-dot-hit', ...common, r: 10, fill: 'transparent', cursor: 'pointer', role: 'button', tabindex: '-1', 'aria-label': description });
        const item = { row, index, dot, hit, branch: line(branchLayer, 'story-quarter-branch', BRANCH_COLOR, 1.2), value: line(valueLayer, 'story-value-segment', p.color, 1.8), focusLeader: line(branchLayer, 'story-focus-leader', '#acbac3', .8), focusHalo: make(pointLayer, 'circle', { class: 'story-focus-halo', ...common, r: 10.5, fill: 'none', stroke: p.color, 'stroke-width': 1, 'pointer-events': 'none' }), label: label(textLayer, 'story-quarter-label', 11, p.color) };
        attrs(item.value, common);
        item.label.dataset.quarter = row.quarter;
        item.label.dataset.program = program;
        const available = () => interactive && hit.dataset.visible === 'true';
        const hover = e => { if (available() && e.pointerType !== 'touch') onSelect?.(row.quarter, { kind: 'hover', program }); };
        const click = () => { if (available()) onSelect?.(row.quarter, { kind: 'click', program }); };
        const focus = () => { if (available()) onSelect?.(row.quarter, { kind: 'focus', program }); };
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
      p.halo = make(pointLayer, 'circle', { class: 'story-selection-halo', 'data-program': program, fill: 'none', stroke: p.color, 'stroke-width': 1.1, r: 13, 'pointer-events': 'none' });
      return p;
    });
    let interactive = false;
    const resetHover = () => { onSelect?.(null, { kind: 'leave' }); };
    svg.addEventListener('pointerleave', resetHover);
    let motionEnabled = false, motionPaused = false, motionReduced = false, motionWeight = 0;
    let motionClock = 0, motionGain = 0, motionFrame = 0, motionLastTime = null, motionTicks = 0;
    let motionGeometry = [];
    const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });
    const scale = (v, factor) => ({ x: v.x * factor, y: v.y * factor });
    const noise = (seed, time) => .64 * Math.sin(time * .61 + seed * 1.73)
      + .26 * Math.sin(time * 1.09 + seed * 2.39) + .1 * Math.sin(time * 1.91 + seed * .83);
    const drift = (seed, time, distance) => ({ x: noise(seed, time) * distance / Math.SQRT2,
      y: noise(seed + 31.7, time) * distance / Math.SQRT2 });
    const translate = (node, offset) => node.setAttribute('transform', `translate(${offset.x.toFixed(4)} ${offset.y.toFixed(4)})`);
    const bentControl = (from, to, fraction, bend) => {
      const length = Math.max(1, Math.hypot(to.x - from.x, to.y - from.y));
      const control = pos(from, to, fraction);
      return { x: control.x - (to.y - from.y) / length * bend,
        y: control.y + (to.x - from.x) / length * bend };
    };
    function applyMotion(gain) {
      // These bindings contain canonical positions from the last layout.
      // Ambient frames only update coordinates; they never measure text,
      // resolve label collisions, change values, or rebuild SVG elements.
      const strength = gain * motionWeight;
      motionGeometry.forEach(geometry => {
        const { panel, center, rootPosition, numericMix, relationMix, scatterMix } = geometry;
        const yearOffsets = new Map(), groupOffsets = new Map();
        geometry.years.forEach(({ item, base, seed }) => {
          const offset = drift(seed, motionClock, 2.5 * strength * (1 - relationMix));
          yearOffsets.set(item.year, offset);
          const location = add(base, offset);
          attrs(item.dot, { cx: location.x, cy: location.y });
          const control = bentControl(rootPosition, location, .5, noise(seed + 9, motionClock) * strength);
          attrs(item.path, { d: strength ? `M${xy(rootPosition)} Q${xy(control)} ${xy(location)}` : `M${xy(rootPosition)} L${xy(location)}` });
          translate(item.label, scale(offset, 1 - numericMix));
        });
        geometry.groups.forEach(({ group, base, seed }) => {
          const offset = drift(seed, motionClock, 2.5 * strength);
          groupOffsets.set(group.key, offset);
          const location = add(base, offset);
          attrs(group.node, { cx: location.x, cy: location.y });
          const control = bentControl(center, location, .5, noise(seed + 9, motionClock) * strength);
          attrs(group.path, { d: strength ? `M${xy(center)} Q${xy(control)} ${xy(location)}` : `M${xy(center)} L${xy(location)}` });
        });
        geometry.leaves.forEach(binding => {
          const { item, location, branchSource, hierarchyEndpoint, zeroPosition, seed, selected } = binding;
          const yearOffset = yearOffsets.get(item.row.year), groupOffset = groupOffsets.get(binding.group);
          const parentOffset = scale(pos(yearOffset, groupOffset, relationMix), 1 - scatterMix);
          const combinedOffset = add(parentOffset, drift(seed, motionClock, 5.8 * strength));
          // More visible drift, still bounded locally around each observation.
          const freeOffset = scale(combinedOffset, Math.min(1, 8 / (Math.hypot(combinedOffset.x, combinedOffset.y) || 1)));
          const radius = Math.hypot(location.x - center.x, location.y - center.y);
          // Increase only the baseline-ring sway by 30%; rotating both ends
          // preserves the radius and length that encode each quarter's value.
          const angle = 1.3 * clamp((noise(seed, motionClock) * 3.6 + noise(binding.parentSeed, motionClock)) * strength / Math.max(radius, 1), -.045, .045);
          const rotate = point => {
            const x = point.x - center.x, y = point.y - center.y;
            return { x: center.x + x * Math.cos(angle) - y * Math.sin(angle),
              y: center.y + x * Math.sin(angle) + y * Math.cos(angle) };
          };
          const radialLocation = rotate(location);
          const moved = pos(add(location, freeOffset), radialLocation, numericMix);
          const offset = { x: moved.x - location.x, y: moved.y - location.y };
          const source = add(branchSource, parentOffset);
          const rotatedZero = rotate(zeroPosition);
          const zeroOffset = { x: rotatedZero.x - zeroPosition.x, y: rotatedZero.y - zeroPosition.y };
          const endpoint = add(hierarchyEndpoint, pos(offset, zeroOffset, numericMix));
          const control = bentControl(source, endpoint, .38, noise(seed + 9, motionClock) * .8 * strength);
          [item.dot, item.hit, item.focusHalo].forEach(node => attrs(node, { cx: moved.x, cy: moved.y }));
          attrs(item.branch, { d: `M${xy(source)} Q${xy(control)} ${xy(endpoint)}` });
          attrs(item.value, { d: `M${xy(endpoint)} L${xy(moved)}` });
          translate(item.label, offset);
          translate(item.focusLeader, offset);
          if (selected) {
            attrs(panel.halo, { cx: moved.x, cy: moved.y });
            [panel.readout, panel.readoutBackground, panel.selectionLeader].forEach(node => translate(node, offset));
          }
        });
      });
      svg.dataset.motionTime = motionClock.toFixed(4);
      svg.dataset.motionFrame = String(motionTicks);
    }
    function motionTick(timestamp) {
      motionFrame = 0;
      if (!motionEnabled || motionPaused || motionReduced || motionWeight <= 0) return;
      const elapsed = motionLastTime == null ? 0 : Math.min(.05, (timestamp - motionLastTime) / 1000);
      motionLastTime = timestamp;
      motionClock += elapsed;
      motionGain = Math.min(1, motionGain + elapsed);
      motionTicks++;
      applyMotion(ease(motionGain));
      motionFrame = requestAnimationFrame(motionTick);
    }
    function syncMotion() {
      const allowed = motionEnabled && !motionReduced && motionWeight > 0;
      svg.dataset.motion = !motionEnabled || motionReduced ? 'disabled' : !allowed ? 'static' : motionPaused ? 'paused' : 'running';
      applyMotion(allowed ? ease(motionGain) : 0);
      if (allowed && !motionPaused) {
        if (!motionFrame) motionFrame = requestAnimationFrame(motionTick);
      } else {
        if (motionFrame) cancelAnimationFrame(motionFrame);
        motionFrame = 0;
        motionLastTime = null;
      }
    }
    function setMotion({ enabled = motionEnabled, paused = motionPaused } = {}) {
      if (!enabled && motionEnabled) motionGain = 0;
      motionEnabled = Boolean(enabled);
      motionPaused = Boolean(paused);
      syncMotion();
    }
    function render({ progress = 0, quarter = FIRST, reducedMotion = false, selectionSource = 'story' } = {}) {
      // Remove old offsets before laying out a new canonical frame. The same
      // frozen clock is reapplied below, including during hover/pin renders.
      applyMotion(0);
      motionGeometry = [];
      const progressNumber = clamp(Number(progress) || 0, 0, 7);
      const t1 = ease(progressNumber), t2 = ease(progressNumber - 1), t3 = ease(progressNumber - 2), t4 = ease(progressNumber - 3);
      const tRelation = ease(progressNumber - 5), tScatter = ease(progressNumber - 6);
      motionReduced = Boolean(reducedMotion);
      const morphWeight = progressNumber >= 4 && progressNumber <= 5 ? 1 : Math.cos(Math.PI * (progressNumber % 1)) ** 2;
      motionWeight = progressNumber >= 2 && progressNumber < 7 ? morphWeight * (1 - tScatter) : 0;
      if (motionWeight < 1e-8) motionWeight = 0;
      const focusSweep = clamp((progressNumber - 4) * 4, 0, 4);
      // Keep the four-quarter cohort legible as it moves into direction
      // branches. Only the final scatter restores all quarters equally.
      const focusMix = ease(focusSweep) * (1 - tScatter);
      const bounds = svg.getBoundingClientRect();
      const width = Math.max(240, bounds.width || svg.clientWidth || 800);
      const height = Math.max(360, bounds.height || svg.clientHeight || 600);
      const stacked = width < 600;
      const chosen = byQuarter.get(quarter) || seed;
      const stable = Math.abs(progressNumber - Math.round(progressNumber)) < .025 || (progressNumber >= 4 && progressNumber <= 5);
      interactive = progressNumber >= .999 && stable;
      attrs(svg, { viewBox: `0 0 ${width} ${height}` });
      Object.assign(svg.dataset, { progress: progressNumber.toFixed(4), phase: String(Math.min(7, Math.floor(progressNumber + 1e-6))), rowCount: String(rows.length), selectedQuarter: chosen.quarter, focusQuarter: chosen.quarter, focusAll: String(progressNumber >= 5), focusCount: String(Math.min(4, Math.ceil(focusSweep))), numericPhase: t4.toFixed(4), layout: stacked ? 'stacked' : 'parallel', xDomain: '-4,8', yDomain: '-24,24', radialDomain: '-24,24', reducedMotion: String(Boolean(reducedMotion)), interactive: String(interactive), positionEncoding: progressNumber >= 6.999 ? 'unemployment-yoy,cases-yoy' : !stable ? 'transition-not-values' : progressNumber >= 5.999 ? 'relationship-hierarchy' : progressNumber >= 4 ? 'angle-time,radius-cases-yoy' : 'time-hierarchy' });
      svg.setAttribute('aria-label', ['2020 Q2: the unemployment shock', 'Two programs in the same quarter', 'Four consecutive quarters', 'Time trees for all quarters', 'Read caseload YoY from radius', 'Divergence across four quarters', 'The same quarters grouped by change direction', 'Relationship plots with shared scales'][Math.min(7, Math.round(progressNumber))]);
      desc.textContent = progressNumber < 1 ? `${seed.quarter}: unemployment was ${sign(seed.unemploymentYoY)} percentage points above a year earlier. Caseload changes are not yet revealed.` : progressNumber <= 3 ? 'Nodes unfold by program, year, and quarter. Blue is OW; green is ODSP. All quarter nodes have equal area. At this stage, equal-radius branches do not encode the size of changes.' : progressNumber < 4 ? 'The same quarter nodes move radially onto a shared caseload YoY scale. Transition positions do not represent observed values.' : progressNumber <= 5 ? 'Both trees use the same linear radial scale for caseload YoY, from −24% to +24%. Inside the 0% ring means decline; outside means growth. Colored radial segments run from zero to each observed value; gray branches show only the year and quarter hierarchy. In all four quarters from 2020 Q2 to 2021 Q1, unemployment was above a year earlier while OW caseloads were below.' : progressNumber < 7 ? 'The same 32 quarters per program regroup by the directions of unemployment and caseload changes. The four focus quarters from 2020 Q2 to 2021 Q1 remain highlighted while all other quarters provide context. Branch labels show all quarters out of 32, then focus quarters out of 4 where present. A separate group retains zero changes. Geometric branch length only organizes the groups. Select any leaf for exact values. No observations are added.' : 'Both plots use identical scales: unemployment YoY from −4 to +8 percentage points horizontally, and caseload YoY from −24% to +24% vertically. Each point is a quarter and can be compared across programs. Association does not imply causation.';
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
      structureCaption.textContent = progressNumber <= 3 ? 'Year → quarter · equal radii carry no values' : progressNumber < 4 ? 'Adding a radial scale · positions in transition' : progressNumber <= 5 ? 'Shared radius · color runs from zero to value' : progressNumber < 7 ? '2020 Q2–2021 Q1 highlighted · all 32 quarters retained' : 'Shared scales · each point is a quarter';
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
        const radialOpacity = t4 * (1 - tRelation);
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
        const ambient = { panel, center: treeCenter, rootPosition, numericMix: t4 * (1 - tRelation),
          relationMix: tRelation, scatterMix: tScatter, years: [], groups: [], leaves: [] };
        motionGeometry.push(ambient);
        attrs(panel.title, { x: mix(endpoint.x, treeCenter.x, t2), y: mix(endpoint.y - 30, top + 17, t2), opacity: t1 });
        panel.readoutQuarter.textContent = `${chosen.quarter} `;
        panel.readoutValue.textContent = `${sign(chosen[panel.key])}%`;
        attrs(panel.readout, { opacity: t3,
          'data-quarter': chosen.quarter, 'data-program': panel.program, 'data-y-value': chosen[panel.key] });
        attrs(panel.readoutBackground, { opacity: t3 * .96 });
        attrs(panel.rootDot, { cx: rootPosition.x, cy: rootPosition.y, opacity: t2 * (1 - tScatter) });
        const plot = { left: left + 43, right: box.right - 22, top: top + 67, bottom: box.bottom - 45 };
        const sx = v => mix(plot.left, plot.right, (v + 4) / 12);
        const sy = v => mix(plot.bottom, plot.top, (v + 24) / 48);
        const axisOpacity = ease((progressNumber - 6.15) / .85);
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
        panel.years.forEach((item, yearIndex) => {
          const indices = rows.map((r, i) => r.year === item.year ? i : -1).filter(i => i >= 0);
          const fullAngle = -Math.PI / 2 + (indices.reduce((a, b) => a + b, 0) / indices.length + .5) * TAU / rows.length;
          const shortIndices = FOUR.map((q, i) => byQuarter.get(q)?.year === item.year ? i : -1).filter(i => i >= 0);
          const shortAngle = shortIndices.length ? -Math.PI / 2 + shortIndices.reduce((a, b) => a + b, 0) / shortIndices.length * TAU / FOUR.length : fullAngle;
          const shortPoint = shortIndices.length ? polar(treeCenter, yrRadius, shortAngle) : treeCenter;
          const point = pos(shortPoint, polar(treeCenter, yrRadius, fullAngle), t3);
          const displayed = pos(seedCenter, point, t2);
          const yearOpacity = t2 * (shortIndices.length ? 1 : t3) * (1 - tRelation);
          yearPositions.set(item.year, { point, displayed, opacity: yearOpacity });
          const vanishPoint = pos(displayed, treeCenter, tRelation);
          attrs(item.path, { d: `M${xy(rootPosition)} L${xy(vanishPoint)}`, opacity: yearOpacity });
          attrs(item.dot, { cx: vanishPoint.x, cy: vanishPoint.y, opacity: yearOpacity });
          const isRight = point.x >= treeCenter.x;
          const outerYear = polar(treeCenter, radius + 13, fullAngle);
          const yearLabelPoint = pos({ x: vanishPoint.x + (isRight ? 20 : -20), y: vanishPoint.y - 6 }, outerYear, t4);
          const labelFocusOpacity = (item.year === 2020 || item.year === 2021) ? 1 - focusMix : 1;
          attrs(item.label, { x: yearLabelPoint.x, y: yearLabelPoint.y, 'text-anchor': 'middle', opacity: yearOpacity * labelFocusOpacity });
          ambient.years.push({ item, base: vanishPoint, seed: 100 + pi * 67 + yearIndex * 5.7 });
        });
        const groupedPositions = { relation: new Map() };
        ['relation'].forEach(kind => {
          const groups = panel.groups.filter(group => group.kind === kind);
          const step = TAU / groups.length;
          const groupOpacity = tRelation * (1 - tScatter);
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
            attrs(group.path, { d: `M${xy(treeCenter)} L${xy(node)}`, opacity: groupOpacity,
              stroke: group.focusCount ? panel.color : BRANCH_COLOR, 'stroke-width': group.focusCount ? 1.9 : 1.6 });
            attrs(group.node, { cx: node.x, cy: node.y, opacity: groupOpacity, fill: group.focusCount ? panel.color : '#8c989f' });
            const labelX = clamp(labelPoint.x, box.left + 64, box.right - 64);
            let labelY = clamp(labelPoint.y - 6, box.top + 57, box.bottom - 30);
            // Side captions sit below their leaf fan. This accommodates the
            // extra focus-count line without crossing a highlighted quarter.
            if (group.key === 'up-down' || group.key === 'down-down') {
              const lowestLeaf = Math.max(...group.members.map(row => groupedPositions[kind].get(row.quarter).location.y), treeCenter.y);
              // Leave room for the larger focus rings and their ambient drift.
              labelY = Math.min(lowestLeaf + 32, box.bottom - (group.focusCount ? 42 : 27));
            }
            // The focus count adds a third line. Reserve that space above
            // upper fans; lower fans already have the outer margin available.
            if (group.focusCount && Math.sin(middle) < -.25) labelY -= 26;
            attrs(group.text, { x: labelX, y: labelY, opacity: groupOpacity });
            group.text.querySelectorAll('tspan').forEach(span => span.setAttribute('x', labelX));
            ambient.groups.push({ group, base: node, seed: 300 + pi * 67 + groupIndex * 7.3 });
          });
        });
        let visibleCount = 0;
        const pointPositions = [], localLabels = [];
        let selectedPosition;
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
          const relationPoint = groupedPositions.relation.get(row.quarter);
          const groupPosition = pos(radiusPosition, relationPoint.location, tRelation);
          const location = pos(groupPosition, { x: sx(row.unemploymentYoY), y: sy(row[panel.key]) }, tScatter);
          const baseOpacity = first ? (pi === 0 ? 1 : t1) : shortIndex >= 0 ? t2 : t3;
          const focused = shortIndex >= 0 ? ease(focusSweep - shortIndex) : 0;
          const selected = chosen.quarter === row.quarter;
          const opacity = baseOpacity * (selected ? 1 : 1 - focusMix * (1 - focused) * .6);
          const isVisible = opacity > .01;
          if (isVisible) visibleCount++;
          if (isVisible) pointPositions.push(location);
          const fill = pi === 0 && progressNumber < 1 ? `rgb(${Math.round(mix(82, 28, t1))},${Math.round(mix(101, 79, t1))},${Math.round(mix(113, 131, t1))})` : panel.color;
          attrs(item.dot, { cx: location.x, cy: location.y, fill, opacity, r: mix(selected ? 8 : 7, selected ? 5.2 : 4.5, tScatter), 'data-visible': isVisible, 'data-selected': selected, 'data-focused': focused > .001 && focusMix > .001, 'data-focus-intensity': focused.toFixed(4), 'data-stage-opacity': opacity.toFixed(4), 'data-case-revealed': progressNumber > .01, 'data-angle': fullAngle, 'data-radius': Math.hypot(location.x - treeCenter.x, location.y - treeCenter.y), 'data-numeric-radius': numericRadius,
            'data-period': row.period, 'data-relation': relationPoint.key });
          attrs(item.hit, { cx: location.x, cy: location.y, 'pointer-events': interactive && isVisible ? 'all' : 'none', tabindex: interactive && isVisible && selected ? '0' : '-1', 'aria-hidden': !interactive || !isVisible, 'aria-pressed': selected && selectionSource === 'pinned', 'data-visible': isVisible, 'data-selected': selected });
          const branchSource = pos(pos(year.displayed, relationPoint.source, tRelation), treeCenter, tScatter);
          const zeroPosition = polar(treeCenter, radialR0, fullAngle);
          const hierarchyEndpoint = pos(pos(grownPosition, zeroPosition, t4), location, tRelation);
          const branchControl = pos(branchSource, hierarchyEndpoint, .38);
          const emphasized = selected || (focused * focusMix > .001 && tRelation > .001);
          attrs(item.branch, { d: `M${xy(branchSource)} Q${xy(branchControl)} ${xy(hierarchyEndpoint)}`, opacity: opacity * (1 - tScatter) * (first ? t1 : 1) * mix(1, .58, t4), stroke: emphasized ? panel.color : BRANCH_COLOR, 'stroke-width': emphasized ? 1.8 : 1.2 });
          attrs(item.value, { d: `M${xy(hierarchyEndpoint)} L${xy(location)}`, opacity: radialOpacity * opacity });
          attrs(item.focusHalo, { cx: location.x, cy: location.y, opacity: focused * focusMix });
          ambient.leaves.push({ item, location, branchSource, hierarchyEndpoint, zeroPosition,
            group: relationPoint.key, selected, seed: 500 + pi * 103 + index * 3.7,
            parentSeed: 100 + pi * 67 + years.indexOf(row.year) * 5.7 });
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
          const focusLabelOpacity = panel.program === 'OW' && shortIndex >= 0 && !selected ? focused * focusMix * (1 - tRelation) : 0;
          if (progressNumber >= 4 && shortIndex >= 0) {
            item.label.textContent = `${row.quarter}  ${sign(row[panel.key])}%`;
            labelOpacity = focusLabelOpacity;
            if (focusLabelOpacity > .001) localLabels.push({ item, location, opacity: focusLabelOpacity });
          }
          attrs(item.label, { x: labelX, y: labelY, 'text-anchor': 'middle', opacity: labelOpacity });
          attrs(item.focusLeader, { opacity: 0 });
          if (selected) {
            selectedPosition = location;
            attrs(panel.halo, { cx: location.x, cy: location.y, opacity: opacity * (pi === 0 ? 1 : t1), 'data-quarter': row.quarter });
          }
        });
        const occupied = [panel.title, ...panel.years.map(y => y.label), ...panel.groups.map(g => g.text), ...panel.radialTicks.map(t => t.label), panel.radialCaption, panel.xTitle, panel.yTitle]
          .filter(node => Number(node.getAttribute('opacity')) > .05)
          .map(node => { const b = node.getBBox(); return { left: b.x, right: b.x + b.width, top: b.y, bottom: b.y + b.height }; });
        if (selectedPosition) {
          const placement = nearbyLabel(selectedPosition, 66, 33, box, treeCenter, pointPositions, occupied);
          attrs(panel.readout, { x: placement.x, y: placement.y - 5 });
          attrs(panel.readoutQuarter, { x: placement.x });
          attrs(panel.readoutValue, { x: placement.x });
          attrs(panel.readoutBackground, { x: placement.box.left, y: placement.box.top, width: 66, height: 33 });
          attrs(panel.selectionLeader, { d: `M${xy(placement.start)} L${xy(placement.end)}`, opacity: t3 * .5,
            'data-length': Math.hypot(placement.end.x - placement.start.x, placement.end.y - placement.start.y).toFixed(2) });
        }
        localLabels.forEach(({ item, location, opacity }) => {
          const placement = nearbyLabel(location, item.label.getComputedTextLength() + 8, 18, box, treeCenter, pointPositions, occupied);
          attrs(item.label, { x: placement.x, y: placement.y + 4, opacity });
          attrs(item.focusLeader, { d: `M${xy(placement.start)} L${xy(placement.end)}`, opacity: opacity * .55 });
        });
        visibleTotal += visibleCount;
        svg.dataset[pi === 0 ? 'visibleOwCount' : 'visibleOdspCount'] = String(visibleCount);
      });
      svg.dataset.visibleCount = String(visibleTotal);
      syncMotion();
    }
    render();
    return { render, setMotion, destroy() { if (motionFrame) cancelAnimationFrame(motionFrame); motionFrame = 0; motionGeometry = []; svg.removeEventListener('pointerleave', resetHover); panels.forEach(p => p.points.forEach(i => i.cleanup())); root.remove(); desc.remove(); } };
  }
  window.Q1TreeStory = { create };
}());
