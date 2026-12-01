/* Three scenes; shared quarterly selection, separate annual household snapshots. */
(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const $$ = selector => [...document.querySelectorAll(selector)];
  const data = window.Q1_DATA, charts = window.Q1Charts;
  if (!data?.quarters?.length || !charts) { $('#load-error').hidden = false; return; }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const state = { quarter: 13, program: 'OW', year: 2024, playing: false };
  const reveal = { pressure: reduced.matches ? 1 : 0, response: reduced.matches ? 1 : 0, enough: reduced.matches ? 1 : 0 };
  let timer = null, scrollFrame = 0, resizeFrame = 0;
  const n = (value, digits = 0) => Number(value).toLocaleString('en-CA', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const signed = (value, digits = 1) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${n(Math.abs(value), digits)}`;
  const money = value => `$${n(value)}`;
  const clamp = x => Math.max(0, Math.min(1, x));
  const current = () => data.quarters[state.quarter];
  const responseIndex = () => Math.max(4, state.quarter);
  const selectedAnnual = () => data.adequacy.filter(row => row.year === state.year).sort((a,b) => a.program === b.program ? 0 : a.program === 'OW' ? -1 : 1);
  const chartOptions = (scene) => ({ selectedIndex: scene === 'response' ? responseIndex() : state.quarter, program: state.program, reveal: reveal[scene], onSelect: index => selectQuarter(index) });

  function renderPressure() { charts.pressure($('#pressure-chart'), data.quarters, chartOptions('pressure')); }
  function renderResponse() { charts.response($('#response-chart'), data.quarters, chartOptions('response')); }
  function renderAdequacy() { charts.adequacy($('#adequacy-chart'), selectedAnnual(), { reveal: reveal.enough, theme: 'light' }); }
  function renderQuarterCopy() {
    const row = current(), response = data.quarters[responseIndex()];
    $('#pressure-quarter').value = state.quarter;
    $('#pressure-quarter-label').textContent = row.quarter;
    $('#pressure-quarter').setAttribute('aria-valuetext', row.quarter);
    $('#pressure-ow').textContent = n(row.ow);
    $('#pressure-odsp').textContent = n(row.odsp);
    $('#pressure-unemployment').textContent = `${n(row.unemployment, 1)}%`;
    $('#response-quarter').value = responseIndex();
    $('#response-quarter').setAttribute('aria-valuetext', response.quarter);
    $('#response-quarter-label').textContent = response.quarter;
    $('#response-playhead').textContent = response.quarter;
    $('#response-program-label').textContent = `${state.program} cases`;
    $('#response-program-badge').textContent = `${state.program} · 2018–2025`;
    const cases = state.program === 'OW' ? response.owYoY : response.odspYoY;
    const pressure = response.unemploymentYoY;
    $('#response-unemployment').textContent = `${signed(pressure)} pp`;
    $('#response-cases').textContent = `${signed(cases)}%`;
    const pressureDirection = pressure > .00001 ? 'rises' : pressure < -.00001 ? 'falls' : 'holds';
    const caseDirection = cases > .00001 ? 'rise' : cases < -.00001 ? 'fall' : 'hold';
    $('#response-reading').textContent = `Pressure ${pressureDirection}. Cases ${caseDirection}.`;
    $('#response-interpretation').textContent = pressure > 0 && cases < 0
      ? 'Pressure up, recorded cases down. Other support, eligibility and access may all matter. This chart cannot distinguish their effects.'
      : pressure < 0 && cases > 0
      ? 'Pressure down, recorded cases up. This divergence raises questions about timing and access; it does not explain either one.'
      : 'Moving in the same direction does not tell us whether support reached everyone who needed it, or whether it was enough.';
    $('#response').style.setProperty('--response-color', state.program === 'OW' ? 'var(--ow)' : 'var(--odsp)');
    $$('[data-quarter]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.quarter === response.quarter)));
  }
  function stopPlayback() {
    clearInterval(timer); timer = null; state.playing = false;
    $('#play-path').setAttribute('aria-pressed', 'false'); $('#play-label').textContent = 'Play the path';
  }
  function selectQuarter(index, fromPlayback = false) {
    if (!Number.isInteger(index) || index < 0 || index >= data.quarters.length) return;
    if (!fromPlayback) stopPlayback();
    if (state.quarter === index) return;
    state.quarter = index; renderQuarterCopy(); renderPressure(); renderResponse();
  }
  function renderAnnualCopy() {
    const rows = selectedAnnual();
    $('#benchmark-year').textContent = `${state.year} annual benchmark`;
    $('#benchmark-amount').textContent = money(rows[0].threshold);
    $('#income-readout').replaceChildren(...rows.map(row => {
      const item = document.createElement('div'); item.className = 'income-item';
      item.innerHTML = `<span>${row.program} · total annual welfare income</span><strong>${money(row.income)}</strong><p><span class="gap-value">${money(row.gap)} below</span> the benchmark</p>`;
      return item;
    }));
    $('#annual-vintage').textContent = state.year === 2020
      ? '2020 uses the report’s estimated threshold and includes a one-time GST/HST top-up. This is a separate snapshot, not a directly comparable point on a trend.'
      : '2024 uses the report’s published 2018-base MBM threshold. The 2020 and 2024 snapshots are kept separate; these ratios do not measure coverage or rank program performance.';
  }
  function renderTables() {
    $('#quarter-table').innerHTML = data.quarters.map(row => `<tr><th scope="row">${row.quarter}</th><td>${n(row.ow)}</td><td>${n(row.odsp)}</td><td>${n(row.unemployment, 1)}%</td><td>${row.owYoY == null ? '—' : signed(row.owYoY) + '%'}</td><td>${row.odspYoY == null ? '—' : signed(row.odspYoY) + '%'}</td></tr>`).join('');
    $('#annual-table').innerHTML = data.adequacy.map(row => `<tr><th scope="row">${row.year}</th><td>${row.program}</td><td>${money(row.income)}</td><td>${money(row.threshold)}</td><td>${n(row.ratio, 1)}%</td><td>${money(row.gap)}</td></tr>`).join('');
  }
  function renderOpening() {
    const svg = $('#opening-landscape');
    const points = data.quarters.map((row,i) => [i / (data.quarters.length - 1) * 1440, 285 - row.unemployment / 15 * 250]);
    const path = points.map((p,i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
    svg.innerHTML = `<defs><linearGradient id="opening-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#96c9cc" stop-opacity=".16"/><stop offset="100%" stop-color="#96c9cc" stop-opacity="0"/></linearGradient></defs><path d="${path} L1440,300 L0,300 Z" fill="url(#opening-fill)"/><path d="${path}" fill="none" stroke="#9bc8cd" stroke-width="1.2" vector-effect="non-scaling-stroke"/>`;
  }
  function updateScroll() {
    scrollFrame = 0;
    const height = innerHeight, distance = document.documentElement.scrollHeight - height;
    document.documentElement.style.setProperty('--read', distance > 0 ? clamp(scrollY / distance) : 0);
    let currentScene = '';
    for (const element of $$('[data-scene]')) {
      const id = element.dataset.scene, top = element.getBoundingClientRect().top;
      if (top <= height * .5) currentScene = id;
      const chart = element.querySelector('.chart-wrap');
      const chartTop = chart.getBoundingClientRect().top;
      // A monotonic reveal: once a chart is exposed, scrolling back never hides data.
      const progress = reduced.matches ? 1 : Math.round(clamp((height * .95 - chartTop) / (height * .65)) * 40) / 40;
      if (progress > reveal[id]) {
        reveal[id] = progress;
        ({ pressure: renderPressure, response: renderResponse, enough: renderAdequacy })[id]();
      }
    }
    $$('[data-nav]').forEach(link => { if (link.dataset.nav === currentScene) link.setAttribute('aria-current', 'location'); else link.removeAttribute('aria-current'); });
  }
  const requestScroll = () => { if (!scrollFrame) scrollFrame = requestAnimationFrame(updateScroll); };
  $('#pressure-quarter').addEventListener('input', event => { reveal.pressure = 1; selectQuarter(Number(event.target.value)); renderPressure(); });
  $('#response-quarter').addEventListener('input', event => { reveal.response = 1; selectQuarter(Number(event.target.value)); renderResponse(); });
  $$('[data-quarter]').forEach(button => button.addEventListener('click', () => { reveal.response = 1; selectQuarter(data.quarters.findIndex(row => row.quarter === button.dataset.quarter)); renderResponse(); }));
  $$('[data-program]').forEach(button => button.addEventListener('click', () => {
    stopPlayback(); state.program = button.dataset.program; reveal.response = 1;
    $$('[data-program]').forEach(other => other.setAttribute('aria-pressed', String(other === button)));
    renderQuarterCopy(); renderResponse();
  }));
  $$('[data-year]').forEach(button => button.addEventListener('click', () => {
    state.year = Number(button.dataset.year); reveal.enough = 1;
    $$('[data-year]').forEach(other => other.setAttribute('aria-pressed', String(other === button)));
    renderAnnualCopy(); renderAdequacy();
  }));
  $('#play-path').addEventListener('click', () => {
    if (state.playing) { stopPlayback(); return; }
    reveal.response = 1;
    if (state.quarter >= data.quarters.length - 1 || state.quarter < 4) selectQuarter(4);
    state.playing = true; $('#play-path').setAttribute('aria-pressed', 'true'); $('#play-label').textContent = 'Pause the path';
    renderResponse();
    timer = setInterval(() => {
      if (state.quarter >= data.quarters.length - 1) { stopPlayback(); return; }
      selectQuarter(state.quarter + 1, true);
      if (state.quarter === data.quarters.length - 1) stopPlayback();
    }, reduced.matches ? 1500 : 600);
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopPlayback(); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') stopPlayback(); });
  const observer = new IntersectionObserver(entries => entries.forEach(entry => { if (entry.isIntersecting) { entry.target.classList.add('is-visible'); observer.unobserve(entry.target); } }), { threshold: .08 });
  if (!reduced.matches) document.documentElement.classList.add('js-motion');
  $$('.reveal-item').forEach(element => observer.observe(element));
  reduced.addEventListener('change', () => {
    document.documentElement.classList.toggle('js-motion', !reduced.matches);
    if (reduced.matches) { stopPlayback(); Object.keys(reveal).forEach(key => { reveal[key] = 1; }); }
    renderPressure(); renderResponse(); renderAdequacy(); requestScroll();
  });
  addEventListener('scroll', requestScroll, { passive: true });
  addEventListener('resize', () => {
    cancelAnimationFrame(resizeFrame); resizeFrame = requestAnimationFrame(() => { renderPressure(); renderResponse(); renderAdequacy(); requestScroll(); });
  }, { passive: true });
  const peak = data.quarters.reduce((best,row) => row.unemployment > best.unemployment ? row : best);
  $('#peak-value').innerHTML = `${n(peak.unemployment, 1)}<span>%</span>`;
  $('#peak-quarter').textContent = peak.quarter;
  renderOpening(); renderQuarterCopy(); renderAnnualCopy(); renderTables();
  renderPressure(); renderResponse(); renderAdequacy(); requestScroll();
  document.documentElement.dataset.ready = 'true';
})();
