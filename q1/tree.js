(() => {
  'use strict';
  const root = document.getElementById('q1-tree-story');
  const $ = selector => root.querySelector(selector);
  const $$ = selector => [...root.querySelectorAll(selector)];
  const rows = window.Q1_DATA.quarters.filter(row => row.unemploymentYoY !== null);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const desktop = matchMedia('(min-width: 1000px) and (min-height: 740px)');
  const LAST = 6;
  const FOUR = ['2020 Q2','2020 Q3','2020 Q4','2021 Q1'];
  const clamp = value => Math.max(0, Math.min(LAST, value));
  const signed = value => (Math.abs(value) <= 1e-8 ? '' : value > 0 ? '+' : '−') + Math.abs(value).toFixed(1);
  const chapters = [
    {kicker:'ONE QUARTER',title:'Start with the shock.',period:'2020 Q2',copy:'In 2020 Q2, Ontario’s unemployment rate was 7.5 pp above a year earlier. How did OW and ODSP caseloads change?',caption:'Unemployment YoY is in percentage points (pp). Keep this quarter, then reveal both programs.'},
    {kicker:'ONE QUARTER, TWO PROGRAMS',title:'Two branches. Two directions.',period:'2020 Q2',copy:'In the same quarter, OW caseloads fell 3.3% from a year earlier and ODSP rose 1.2%. Two observations share one economic context.',caption:'Branches link observations from the same quarter. Labels show YoY values; branch length does not yet encode magnitude.'},
    {kicker:'FOUR CONSECUTIVE QUARTERS',title:'How long did the divergence last?',period:'2020 Q2—2021 Q1',copy:'For four quarters, unemployment stayed above a year earlier and OW caseloads below. OW’s decline widened from 3.3% to 20.0%; ODSP changed less.',caption:'Each leaf is a quarter, grouped by year. Labels show caseload YoY: blue for OW, green for ODSP.'},
    {kicker:'THE FULL PERIOD',title:'Bring all quarters into view.',period:'2018–2025 · 32 quarters',copy:'Now include all 32 quarters. Of the 31 with nonzero unemployment YoY, OW moved in the same direction in 21; ODSP did so in 20.',caption:'Program → year → quarter: 32 quarters per program. Angle and branch length do not yet encode the size of changes.'},
    {kicker:'GIVE THE BRANCHES VALUES',title:'Read growth and decline.',period:'Shared radius · caseload YoY',copy:'From the 0% ring, outward means growth and inward means decline from a year earlier. Longer colored segments mean larger changes. Both trees share a scale.',caption:'Colored segments run from zero to each quarter’s caseload YoY: positive outside, negative inside.'},
    {kicker:'FOLLOW FOUR QUARTERS',title:'OW branches move inside zero.',period:'2020 Q2—2021 Q1',copy:'In all four quarters, unemployment was above a year earlier and OW caseloads below. OW’s decline widened from 3.3% to 20.0%, moving its leaves farther inside zero.',caption:'All four OW leaves fall progressively farther inside zero. Unemployment is above a year earlier in each quarter.'},
    {kicker:'COMPARE THE VALUES',title:'How large were the changes?',period:'2018–2025 · 32 quarters',copy:'The same quarters unfold onto shared scales. OW changes range from about −21% to +21%; ODSP from −2% to +3%. Direction, size, and timing all matter.',caption:'Horizontal: unemployment YoY (pp). Vertical: caseload YoY (%). Both plots share scales; zero lines only separate directions.'},
  ];
  const state = {progress:clamp(Number(root.dataset.startProgress) || 0),quarter:'2020 Q2',pinned:false};
  let mode = '', frame = 0, animation = 0, lastPhase = -1, announce = false;
  function restore(snapshot) {
    const value = snapshot?.privateContent || snapshot;
    if (value?.view !== 'q1-radial-story' || value.version !== 2) return;
    if (Number.isFinite(value.progress)) state.progress = clamp(value.progress);
    if (rows.some(row => row.quarter === value.quarter)) state.quarter = value.quarter;
    if (typeof value.pinned === 'boolean') state.pinned = value.pinned;
  }
  restore(window.openai?.widgetState);
  function remember() {
    if (window.openai?.setWidgetState) window.openai.setWidgetState({modelContent:{view:'q1-radial-story',stage:chapters[Number(root.dataset.phase) || 0].title,quarter:root.dataset.quarter || state.quarter},privateContent:{view:'q1-radial-story',version:2,...state}}).catch(() => {});
  }
  const view = window.Q1TreeStory.create($('#story-viz'), rows, (quarter, event = {}) => {
    if (state.progress < LAST - .001 || !rows.some(row => row.quarter === quarter)) return;
    if (event.kind === 'hover' && state.pinned) return;
    if (event.kind === 'click') { state.pinned = state.quarter === quarter ? !state.pinned : true; announce = true; }
    state.quarter = quarter;
    schedule();
    if (event.kind === 'click') remember();
  });
  function schedule() { if (!frame) frame = requestAnimationFrame(() => { frame = 0; render(); }); }
  function renderedProgress() { return reduced.matches ? Math.round(state.progress) : state.progress; }
  function render() {
    const position = renderedProgress();
    const focusing = position > 4.001 && position <= 5;
    const focusIndex = Math.max(0,Math.min(3,Math.floor((position - 4) * 4)));
    const phase = focusing ? 5 : Math.round(position), chapter = chapters[phase];
    const quarter = position >= LAST - .001 ? state.quarter : position > 4 ? FOUR[focusIndex] : '2020 Q2';
    const row = rows.find(item => item.quarter === quarter);
    const focusCopy = `${quarter}: unemployment YoY ${signed(row.unemploymentYoY)} pp; OW caseload YoY ${signed(row.owYoY)}%. The leaf sits inside zero: fewer cases than a year earlier.`;
    view.render({progress:position,quarter,reducedMotion:reduced.matches});
    $('#scene-kicker').textContent = chapter.kicker;
    $('#scene-title').textContent = chapter.title;
    $('#story-position').textContent = focusing && position < 5 ? quarter : chapter.period;
    $('#compact-copy').textContent = focusing && position < 5 ? focusCopy : chapter.copy;
    const between = Math.abs(position - Math.round(position)) > .025;
    $('#scene-caption').textContent = focusing ? (position < 5 ? focusCopy : chapter.caption) : between ? 'The same observations change layout. Positions during the transition are not data values; each quarter’s values stay unchanged.' : chapter.caption;
    $('#focus-sequence').hidden = !focusing;
    $$('.focus-quarter, #focus-table tr').forEach(item => {
      const index = FOUR.indexOf(item.dataset.focusQuarter);
      item.classList.toggle('is-current',focusing && index === focusIndex);
      item.classList.toggle('is-revealed',focusing && index <= focusIndex);
    });
    $('#story-progress').value = state.progress;
    $('#story-progress').step = reduced.matches ? '1' : '0.001';
    $('#story-progress').setAttribute('aria-valuetext',chapter.title + ', progress ' + Math.round(state.progress / LAST * 100) + '%');
    $('#progress-label').textContent = Math.round(state.progress / LAST * 100) + '%';
    $$('.phase-nav button[data-phase]').forEach(button => button.setAttribute('aria-pressed',String(Number(button.dataset.phase) === phase)));
    $$('.story-step').forEach(step => step.classList.toggle('is-active',Number(step.dataset.step) === phase));
    const exploring = position >= LAST - .001;
    $('#explorer').hidden = !exploring;
    $('#selected-quarter').disabled = !exploring;
    $('#pin-quarter').disabled = !exploring;
    $('#selected-quarter').value = quarter;
    $('#pin-quarter').textContent = state.pinned ? 'Unpin quarter' : 'Pin this quarter';
    $('#pin-quarter').setAttribute('aria-pressed',String(state.pinned));
    $('#explore-hint').textContent = exploring ? (state.pinned ? 'Quarter pinned. Select another quarter to continue comparing.' : 'Select or point to a quarter to locate it in both programs.') : 'Move to “Compare” to explore any quarter.';
    $('#selected-label').textContent = quarter;
    $('#read-u').textContent = signed(row.unemploymentYoY);
    $('#read-ow').textContent = signed(row.owYoY) + '%';
    $('#read-odsp').textContent = signed(row.odspYoY) + '%';
    if (announce) {
      $('#selection-announcement').textContent = `${quarter}: unemployment YoY ${signed(row.unemploymentYoY)} percentage points; OW caseload YoY ${signed(row.owYoY)}%; ODSP caseload YoY ${signed(row.odspYoY)}%.`;
      announce = false;
    }
    if (phase !== lastPhase && mode === 'manual') $('#scene-announcement').textContent = chapter.title + ' ' + chapter.copy;
    lastPhase = phase;
    Object.assign(root.dataset,{progress:state.progress.toFixed(4),renderProgress:position.toFixed(4),phase:String(phase),quarter,focusQuarter:focusing ? quarter : '',focusIndex:focusing ? String(focusIndex) : '',pinned:String(state.pinned),reduced:String(reduced.matches)});
  }
  function anchors() { return $$('.story-step').map(step => scrollY + step.getBoundingClientRect().top + step.offsetHeight / 2 - innerHeight / 2); }
  function readScroll() {
    if (mode !== 'scroll') return;
    const points = anchors(), y = scrollY;
    let value = 0;
    if (y >= points[LAST]) value = LAST;
    else if (y > points[0]) for (let i=0;i<LAST;i++) if (y >= points[i] && y < points[i+1]) { value = i + (y-points[i])/(points[i+1]-points[i]); break; }
    // Document scrolling lands on whole pixels. Treat subpixel keyframe
    // differences as the keyframe so its labels and numeric mode agree.
    if (Math.abs(value - Math.round(value)) < .001) value = Math.round(value);
    state.progress = clamp(value);
    schedule();
  }
  function go(value, smooth = true) {
    value = clamp(value);
    cancelAnimationFrame(animation); animation = 0;
    if (mode === 'scroll') {
      const points = anchors(), lo = Math.floor(value), hi = Math.min(LAST,lo+1);
      const top = points[lo] + (points[hi]-points[lo])*(value-lo);
      scrollTo({top,behavior:smooth && !reduced.matches ? 'smooth' : 'instant'});
      if (!smooth || reduced.matches) { state.progress=value; schedule(); }
    } else if (!smooth || reduced.matches) { state.progress=value; schedule(); }
    else {
      const from = state.progress, start = performance.now();
      const tick = now => {
        const t = Math.min(1,(now-start)/650), eased = t*t*(3-2*t);
        state.progress = from + (value-from)*eased; schedule();
        if (t < 1) animation = requestAnimationFrame(tick);
        else { animation=0; remember(); }
      };
      animation = requestAnimationFrame(tick);
    }
  }
  function setMode() {
    const next = root.dataset.inline === 'true' || !desktop.matches ? 'manual' : 'scroll';
    const previous = mode;
    mode = next; root.dataset.mode = mode;
    $('#reading-cue').textContent = mode === 'scroll' ? 'Scroll down to unfold the relationship; scroll up to rewind.' : 'Drag the slider to unfold the relationship, or select a stage.';
    $('#control-label').textContent = mode === 'scroll' ? 'Scroll or drag through the story' : 'Drag through the story';
    if (previous && previous !== next && next === 'scroll') go(state.progress,false);
    else if (mode === 'scroll') readScroll();
    schedule();
  }
  rows.forEach(row => {
    const option = document.createElement('option');option.value=row.quarter;option.textContent=row.quarter;$('#selected-quarter').append(option);
    const tr=document.createElement('tr');[row.quarter,signed(row.unemploymentYoY),signed(row.owYoY),signed(row.odspYoY)].forEach(value=>{const td=document.createElement('td');td.textContent=value;tr.append(td);});$('#data-rows').append(tr);
  });
  FOUR.forEach(quarter => {
    const row = rows.find(item => item.quarter === quarter);
    const cell = document.createElement('div');
    cell.className = 'focus-quarter';cell.dataset.focusQuarter = quarter;
    const name = document.createElement('strong');name.textContent = quarter;
    const pressure = document.createElement('span');pressure.textContent = `Unemp. ${signed(row.unemploymentYoY)} pp`;
    const cases = document.createElement('span');cases.textContent = `OW ${signed(row.owYoY)}%`;
    cell.append(name,pressure,cases);$('#focus-sequence').append(cell);
    const tr = document.createElement('tr');tr.dataset.focusQuarter = quarter;
    [quarter,signed(row.unemploymentYoY),signed(row.owYoY)+'%'].forEach(value => {const td=document.createElement('td');td.textContent=value;tr.append(td);});
    $('#focus-table').append(tr);
  });
  $$('.phase-nav button[data-phase]').forEach(button=>button.addEventListener('click',()=>{go(Number(button.dataset.phase));remember();}));
  $('#story-progress').addEventListener('input',event=>go(Number(event.target.value),false));
  $('#story-progress').addEventListener('change',remember);
  $('#selected-quarter').addEventListener('change',event=>{state.quarter=event.target.value;state.pinned=true;announce=true;schedule();remember();});
  $('#pin-quarter').addEventListener('click',()=>{state.pinned=!state.pinned;schedule();remember();});
  window.addEventListener('scroll',readScroll,{passive:true});
  desktop.addEventListener('change',setMode);
  reduced.addEventListener('change',()=>{cancelAnimationFrame(animation);animation=0;schedule();});
  window.addEventListener('resize',()=>{readScroll();schedule();});
  window.addEventListener('openai:set_globals',event=>{if(event.detail?.globals?.widgetState){restore(event.detail.globals.widgetState);if(mode==='manual')schedule();}});
  let size='';const observer=new ResizeObserver(()=>{const b=$('#story-viz').getBoundingClientRect(),next=b.width+':'+b.height;if(next!==size){size=next;schedule();}});observer.observe($('#story-viz'));
  setMode();render();root.dataset.ready='true';
})();
