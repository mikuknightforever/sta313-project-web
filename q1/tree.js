(() => {
  'use strict';
  const root = document.getElementById('q1-tree-story');
  const $ = selector => root.querySelector(selector);
  const $$ = selector => [...root.querySelectorAll(selector)];
  const rows = window.Q1_DATA.quarters.filter(row => row.unemploymentYoY !== null);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const desktop = matchMedia('(min-width: 1000px) and (min-height: 740px)');
  const LAST = 7;
  const STOPS = [0,1,2,3,4,4.25,4.5,4.75,5,6,7];
  const FOUR = ['2020 Q2','2020 Q3','2020 Q4','2021 Q1'];
  const clamp = value => Math.max(0, Math.min(LAST, value));
  const signed = value => (Math.abs(value) <= 1e-8 ? '' : value > 0 ? '+' : '−') + Math.abs(value).toFixed(1);
  const integer = value => Math.round(value).toLocaleString('en-CA');
  const signedInteger = value => (Math.abs(value) < .5 ? '' : value > 0 ? '+' : '−') + integer(Math.abs(value));
  const byQuarter = new Map(window.Q1_DATA.quarters.map(row => [row.quarter,row]));
  const chapters = [
    {kicker:'ONE QUARTER',title:'Start with the shock.',period:'2020 Q2',copy:'In 2020 Q2, Ontario’s unemployment rate was 7.5 pp above a year earlier. How did OW and ODSP caseloads change?',caption:'Unemployment YoY is in percentage points (pp). Keep this quarter, then reveal both programs.'},
    {kicker:'ONE QUARTER, TWO PROGRAMS',title:'Two branches. Two directions.',period:'2020 Q2',copy:'In the same quarter, OW caseloads fell 3.3% from a year earlier and ODSP rose 1.2%. Two observations share one economic context.',caption:'Branches link observations from the same quarter. Labels show YoY values; branch length does not yet encode magnitude.'},
    {kicker:'FOUR CONSECUTIVE QUARTERS',title:'How long did the divergence last?',period:'2020 Q2—2021 Q1',copy:'For four quarters, unemployment stayed above a year earlier and OW caseloads below. OW’s decline widened from 3.3% to 20.0%; ODSP changed less.',caption:'Each leaf is a quarter, grouped by year. Labels show caseload YoY: blue for OW, green for ODSP.'},
    {kicker:'THE FULL PERIOD',title:'Bring all quarters into view.',period:'2018–2025 · 32 quarters',copy:'Now include all 32 quarters. Of the 31 with nonzero unemployment YoY, OW moved in the same direction in 21; ODSP did so in 20.',caption:'Program → year → quarter: 32 quarters per program. Angle and branch length do not yet encode the size of changes.'},
    {kicker:'GIVE THE BRANCHES VALUES',title:'Read growth and decline.',period:'Shared radius · caseload YoY',copy:'From the 0% ring, outward means growth and inward means decline from a year earlier. Longer colored segments mean larger changes. Both trees share a scale.',caption:'Colored segments run from zero to each quarter’s caseload YoY: positive outside, negative inside.'},
    {kicker:'FOLLOW FOUR QUARTERS',title:'OW branches move inside zero.',period:'2020 Q2—2021 Q1',copy:'In all four quarters, unemployment was above a year earlier and OW caseloads below. OW’s decline widened from 3.3% to 20.0%, moving its leaves farther inside zero.',caption:'All four OW leaves fall progressively farther inside zero. Unemployment is above a year earlier in each quarter.'},
    {kicker:'FOLLOW THE SAME FOUR QUARTERS',title:'Same quarters. Different branches.',period:'2020 Q2–2021 Q1 · in context',copy:'Follow the four ringed quarters into their branches. All four OW quarters have rising unemployment and falling cases. ODSP splits: cases rise in two quarters and fall in two. The other quarters remain as context.',caption:'Rings: 2020 Q2–2021 Q1. Group totals use all 32 quarters; focus counts use these four. Branch lengths organize groups, not values.'},
    {kicker:'COMPARE THE VALUES',title:'How large were the changes?',period:'2018–2025 · 32 quarters',copy:'The same quarters unfold onto shared scales. OW changes range from about −21% to +21%; ODSP from −2% to +3%. Direction, size, and timing all matter.',caption:'Horizontal: unemployment YoY (pp). Vertical: caseload YoY (%). Both plots share scales; zero lines only separate directions.'},
  ];
  const state = {progress:clamp(Number(root.dataset.startProgress) || 0),quarter:'2020 Q2',pinned:false};
  let mode = '', frame = 0, animation = 0, lastPhase = -1, announce = false;
  let targetProgress = 0, queuedTarget = null, holdTimer = 0;
  let navigationFrame = 0, navigating = false, scrollTarget = 0;
  let motionVisible=false;
  let chapterActive=!window.ChapterBridge?.embedded || window.ChapterBridge.active;
  let inspection = null;
  let tooltipPoint = null, tooltipTimer = 0;
  const tooltip = $('#point-tooltip');
  function hideTooltip() {
    clearTimeout(tooltipTimer);
    const wasHovering=inspection?.kind==='hover';
    if (wasHovering) inspection=null;
    tooltipPoint = null;
    tooltip.hidden = true;
    $$('.story-dot-hit[aria-describedby]').forEach(point=>point.removeAttribute('aria-describedby'));
    syncMotion();
    if (wasHovering) schedule();
  }
  function leavePoint() {
    clearTimeout(tooltipTimer);
    tooltipTimer=setTimeout(hideTooltip,120);
  }
  function renderTooltip() {
    if (!tooltipPoint) return;
    const {quarter,program}=tooltipPoint;
    const hit=$(`.story-dot-hit[data-quarter="${quarter}"][data-program="${program}"]`);
    if (!hit || hit.dataset.visible!=='true' || $('#story-viz').dataset.interactive!=='true') { hideTooltip(); return; }
    const row=byQuarter.get(quarter), key=program.toLowerCase();
    const previousQuarter=`${row.year-1} Q${row.quarterNumber}`, previous=byQuarter.get(previousQuarter);
    tooltip.dataset.quarter=quarter;
    tooltip.dataset.program=program;
    $('#tooltip-quarter').textContent=quarter;
    $('#tooltip-program').textContent=program;
    $('#tooltip-yoy').textContent=signed(row[key+'YoY'])+'%';
    $('#tooltip-cases').textContent=integer(row[key]);
    $('#tooltip-previous-quarter').textContent=previousQuarter;
    $('#tooltip-previous').textContent=previous ? integer(previous[key]) : '—';
    $('#tooltip-delta').textContent=previous ? signedInteger(row[key]-previous[key]) : '—';
    $('#tooltip-unemployment').textContent=row.unemployment.toFixed(2)+'%';
    $('#tooltip-unemployment-change').textContent=signed(row.unemploymentYoY)+' pp from a year earlier';
    $('#tooltip-action').textContent=state.pinned && state.quarter===quarter ? 'Pinned in both programs · click to unpin' : 'Click or Enter to pin quarter';
    tooltip.hidden=false;
    const anchor=hit.getBoundingClientRect(), box=tooltip.getBoundingClientRect();
    const gap=14, margin=10, w=box.width, h=box.height;
    const candidates=[
      {x:anchor.right+gap,y:anchor.top-h/2+anchor.height/2},
      {x:anchor.left-gap-w,y:anchor.top-h/2+anchor.height/2},
      {x:anchor.left+anchor.width/2-w/2,y:anchor.top-gap-h},
      {x:anchor.left+anchor.width/2-w/2,y:anchor.bottom+gap},
    ];
    const overflow=p=>Math.max(0,margin-p.x)+Math.max(0,p.x+w+margin-innerWidth)+Math.max(0,margin-p.y)+Math.max(0,p.y+h+margin-innerHeight);
    candidates.sort((a,b)=>overflow(a)-overflow(b));
    const best=candidates[0];
    tooltip.style.left=Math.max(margin,Math.min(innerWidth-w-margin,best.x))+'px';
    tooltip.style.top=Math.max(margin,Math.min(innerHeight-h-margin,best.y))+'px';
    $$('.story-dot-hit[aria-describedby]').forEach(point=>point.removeAttribute('aria-describedby'));
    hit.setAttribute('aria-describedby','point-tooltip');
  }
  function visibleQuarters(position) {
    return position >= 3 ? rows.map(row=>row.quarter) : position >= 2 ? FOUR : ['2020 Q2'];
  }
  function automaticQuarter(position) {
    return position > 4 && position <= 5 ? FOUR[Math.max(0,Math.min(3,Math.ceil((position-4)*4)-1))] : '2020 Q2';
  }
  function restore(snapshot) {
    const value = snapshot?.privateContent || snapshot;
    if (value?.view !== 'q1-radial-story' || ![2,3,4].includes(value.version)) return;
    if (Number.isFinite(value.progress)) {
      const migrated = value.version===2 && value.progress>5 ? value.progress+1
        : value.version===3 && value.progress>5 ? Math.max(5,value.progress-1) : value.progress;
      state.progress=clamp(migrated);
    }
    if (rows.some(row => row.quarter === value.quarter)) state.quarter = value.quarter;
    if (typeof value.pinned === 'boolean') state.pinned = value.pinned;
  }
  restore(window.openai?.widgetState);
  state.progress = targetProgress = scrollTarget = nearestStop(state.progress);
  function remember() {
    if (window.openai?.setWidgetState) window.openai.setWidgetState({modelContent:{view:'q1-radial-story',stage:chapters[Number(root.dataset.phase) || 0].title,quarter:root.dataset.quarter || state.quarter},privateContent:{view:'q1-radial-story',version:4,...state}}).catch(() => {});
  }
  const view = window.Q1TreeStory.create($('#story-viz'), rows, (quarter, event = {}) => {
    if (event.kind === 'leave') {
      leavePoint();
      return;
    }
    if (state.progress < 1 || !visibleQuarters(renderedProgress()).includes(quarter)) return;
    clearTimeout(tooltipTimer);
    if (event.program) tooltipPoint={quarter,program:event.program,kind:event.kind};
    syncMotion();
    if (['hover','focus'].includes(event.kind)) {
      if (state.pinned) { schedule(); return; }
      inspection={quarter,kind:event.kind};
      if (event.kind==='focus') announce=true;
    } else if (event.kind === 'click') {
      state.pinned = state.quarter === quarter ? !state.pinned : true;
      state.quarter=quarter; inspection=null; announce=true;
    }
    schedule();
    if (event.kind === 'click') remember();
  });
  function syncMotion() {
    const allowed=!reduced.matches;
    const pointFocused=document.activeElement?.matches?.('.story-dot-hit') && $('#story-viz').contains(document.activeElement);
    view.setMotion({enabled:allowed && motionVisible && chapterActive && !document.hidden,
      paused:state.pinned || Boolean(inspection) || Boolean(tooltipPoint) || Boolean(pointFocused) || Boolean(animation)});

  }
  function schedule() { if (!frame) frame = requestAnimationFrame(() => { frame = 0; render(); }); }
  function renderedProgress() { return state.progress; }
  function render() {
    const position = renderedProgress();
    const focusing = position > 4.001 && position <= 5;
    const focusIndex = Math.max(0,Math.min(3,Math.ceil((position - 4) * 4) - 1));
    const phase = focusing ? 5 : Math.round(position), chapter = chapters[phase];
    const available=visibleQuarters(position);
    if (state.pinned && !available.includes(state.quarter)) state.pinned=false;
    if (inspection && !available.includes(inspection.quarter)) inspection=null;
    const source=state.pinned ? 'pinned' : inspection?.kind || 'story';
    const quarter=state.pinned ? state.quarter : inspection?.quarter || automaticQuarter(position);
    const row = rows.find(item => item.quarter === quarter);
    const focusRow=byQuarter.get(FOUR[focusIndex]);
    const focusCopy = `${focusRow.quarter}: unemployment YoY ${signed(focusRow.unemploymentYoY)} pp; OW caseload YoY ${signed(focusRow.owYoY)}%. The leaf sits inside zero: fewer cases than a year earlier.`;
    view.render({progress:position,quarter,reducedMotion:reduced.matches,selectionSource:source});
    syncMotion();
    renderTooltip();
    $('#scene-kicker').textContent = chapter.kicker;
    $('#scene-title').textContent = chapter.title;
    $('#story-position').textContent = focusing && position < 5 ? focusRow.quarter : chapter.period;
    $('#compact-copy').textContent = focusing && position < 5 ? focusCopy : chapter.copy;
    const between = Math.abs(position - Math.round(position)) > .025;
    $('#scene-caption').textContent = focusing ? (position < 5 ? focusCopy : chapter.caption) : between ? 'The same observations change layout. Positions during the transition are not data values; each quarter’s values stay unchanged.' : chapter.caption;
    $('#focus-sequence').hidden = !focusing;
    $$('.focus-quarter, #focus-table tr').forEach(item => {
      const index = FOUR.indexOf(item.dataset.focusQuarter);
      item.classList.toggle('is-current',focusing && index === focusIndex);
      item.classList.toggle('is-revealed',focusing && index <= focusIndex);
    });
    syncPhaseWheel(phase);
    $$('.story-step').forEach(step => step.classList.toggle('is-active',Number(step.dataset.step) === phase));
    const exploring = position >= 1;
    $('#selected-quarter').disabled = !exploring;
    $('#pin-quarter').disabled = !exploring;
    $('#selected-quarter').value = quarter;
    [...$('#selected-quarter').options].forEach(option=>{option.disabled=!available.includes(option.value);});
    $('#pin-quarter').textContent = state.pinned ? 'Unpin quarter' : 'Pin quarter';
    $('#pin-quarter').setAttribute('aria-pressed',String(state.pinned));
    $('#follow-story').disabled=source==='story';
    $('#selection-mode').textContent=state.pinned ? 'Pinned quarter' : inspection ? 'Inspecting a point' : 'Following the story';
    $('#point-details').dataset.pinned=String(state.pinned);
    $('#point-details').dataset.quarter=quarter;
    $('#explore-hint').textContent = exploring ? (state.pinned ? 'Pinned in both programs. Follow story to resume.' : 'Point to inspect · click or Enter to pin.') : 'Scroll to reveal the program points.';
    $('#selected-label').textContent = quarter;
    $('#read-u').textContent = signed(row.unemploymentYoY);
    $('#read-ow').textContent = signed(row.owYoY) + '%';
    $('#read-odsp').textContent = signed(row.odspYoY) + '%';
    const previousQuarter=`${row.year-1} Q${row.quarterNumber}`;
    const previous=byQuarter.get(previousQuarter);
    $('#previous-quarter').textContent=previousQuarter;
    $('#detail-unemployment').textContent=row.unemployment.toFixed(2)+'%';
    for (const key of ['ow','odsp']) {
      $('#detail-'+key+'-current').textContent=integer(row[key]);
      $('#detail-'+key+'-previous').textContent=previous ? integer(previous[key]) : '—';
      $('#detail-'+key+'-change').textContent=previous ? signedInteger(row[key]-previous[key]) : '—';
    }
    if (announce) {
      $('#selection-announcement').textContent = `${quarter}: unemployment YoY ${signed(row.unemploymentYoY)} percentage points; OW caseload YoY ${signed(row.owYoY)}%; ODSP caseload YoY ${signed(row.odspYoY)}%.`;
      announce = false;
    }
    if (phase !== lastPhase && mode === 'manual') $('#scene-announcement').textContent = chapter.title + ' ' + chapter.copy;
    lastPhase = phase;
    Object.assign(root.dataset,{transition:animation ? 'moving' : holdTimer ? 'holding' : 'settled',targetProgress:String(queuedTarget ?? targetProgress),progress:state.progress.toFixed(4),renderProgress:position.toFixed(4),phase:String(phase),quarter,selectionSource:source,focusQuarter:focusing ? FOUR[focusIndex] : '',focusIndex:focusing ? String(focusIndex) : '',pinned:String(state.pinned),reduced:String(reduced.matches)});
  }
  function syncPhaseWheel(phase) {
    const buttons = $$('.phase-nav button[data-phase]');
    const count = buttons.length, middle = Math.floor(count / 2);
    buttons.forEach((button,index) => {
      // Only the visual slots wrap, as in Q3; the story itself has two ends.
      const slot = (index - phase + middle + count) % count - middle;
      const previous = button.dataset.phaseSlot;
      if (previous !== String(slot)) {
        button.toggleAttribute('data-phase-wrap',previous !== undefined && Math.abs(Number(previous)-slot)>middle);
        button.dataset.phaseSlot=String(slot);
      }
      const distance=Math.abs(slot);
      button.style.setProperty('--phase-offset',slot*52);
      button.style.setProperty('--phase-tilt',`${slot*-11}deg`);
      button.style.setProperty('--phase-scale',1-distance*.052);
      button.style.setProperty('--phase-ink',`${100-distance*10}%`);
      button.setAttribute('aria-pressed',String(index===phase));
      if (index===phase) button.setAttribute('aria-current','step');
      else button.removeAttribute('aria-current');
    });
  }
  function anchors() { return $$('.story-step').map(step => scrollY + step.getBoundingClientRect().top + step.offsetHeight / 2 - innerHeight / 2); }
  function scrollStops() {
    const centers=anchors();
    // The direction step adds 70vh of reading space. Spend that space on
    // its completed layout, preserving the neighboring morph distances.
    const halfHold=Math.min(innerHeight*.35,(centers[6]-centers[5])*.45,(centers[7]-centers[6])*.45);
    return centers.flatMap((y,progress)=>progress===6
      ? [{y:y-halfHold,progress},{y:y+halfHold,progress}]
      : [{y,progress}]);
  }
  function readScroll() {
    if (mode !== 'scroll') return;
    const points = scrollStops(), y = scrollY;
    let value = 0;
    if (y >= points[points.length-1].y) value = LAST;
    else if (y > points[0].y) for (let i=0;i<points.length-1;i++) {
      const start=points[i],end=points[i+1];
      if (y >= start.y && y < end.y) {
        value=start.progress+(end.progress-start.progress)*(y-start.y)/(end.y-start.y);
        break;
      }
    }
    // Scroll chooses a finished scene; elapsed time owns the visual transition.
    // Hysteresis keeps small trackpad reversals from flickering across a boundary.
    if (navigating) return;
    const upper=STOPS.findIndex(stop=>stop>=value);
    if (upper<=0) scrollTarget=upper===0 ? 0 : LAST;
    else {
      const low=STOPS[upper-1], high=STOPS[upper];
      const threshold=scrollTarget===low ? .56 : scrollTarget===high ? .44 : .5;
      scrollTarget=(value-low)/(high-low)>=threshold ? high : low;
    }
    transitionTo(scrollTarget);
  }
  function nearestStop(value) {
    return STOPS.reduce((best,stop)=>Math.abs(stop-value)<=Math.abs(best-value) ? stop : best,0);
  }
  function settleTransition(value=queuedTarget ?? targetProgress) {
    cancelAnimationFrame(animation); animation=0;
    clearTimeout(holdTimer); holdTimer=0;
    queuedTarget=null;
    state.progress=targetProgress=nearestStop(value);
    schedule();
  }
  function transitionTo(value, smooth=true) {
    value=nearestStop(clamp(value));
    if (!smooth || reduced.matches || !chapterActive || document.hidden || !motionVisible) {
      settleTransition(value); return;
    }
    if (animation || holdTimer) {
      // Retain only the latest intent, never a backlog of wheel events.
      queuedTarget=value===targetProgress ? null : value;
      return;
    }
    if (state.progress===value) { targetProgress=value; return; }
    targetProgress=value;
    inspection=null; hideTooltip();
    const from=state.progress, start=performance.now();
    const duration=from>=4 && from<=5 && value>=4 && value<=5 ? 480 : 820;
    const tick=now=>{
      const t=Math.min(1,(now-start)/duration), eased=t*t*(3-2*t);
      state.progress=from+(value-from)*eased;
      if (t<1) animation=requestAnimationFrame(tick);
      else {
        animation=0;
        state.progress=value; // Exact endpoints, including the four quarter holds.
        if (queuedTarget!==null && queuedTarget!==value) {
          holdTimer=setTimeout(()=>{
            holdTimer=0;
            const next=queuedTarget; queuedTarget=null;
            if (next!==null) transitionTo(next);
            else schedule();
          },220);
        }
        remember();
      }
      schedule();
    };
    animation=requestAnimationFrame(tick);
    schedule();
  }
  function cancelNavigation() {
    cancelAnimationFrame(navigationFrame); navigationFrame=0; navigating=false;
  }
  function go(value, smooth = true) {
    value=nearestStop(clamp(value));
    cancelNavigation();
    scrollTarget=value;
    inspection=null; hideTooltip();
    if (mode==='scroll') {
      const points=scrollStops(), upper=points.findIndex(point=>point.progress>=value);
      let top=points[0].y;
      if (value===6) top=anchors()[6];
      else if (upper>0) {
        const start=points[upper-1],end=points[upper];
        top=start.y+(end.y-start.y)*(value-start.progress)/(end.progress-start.progress);
      }
      navigating=true;
      scrollTo({top,behavior:smooth && !reduced.matches ? 'smooth' : 'instant'});
      const started=performance.now();
      const watch=()=>{
        if (Math.abs(scrollY-top)<2 || performance.now()-started>1500) {
          navigating=false; navigationFrame=0; readScroll();
        } else navigationFrame=requestAnimationFrame(watch);
      };
      navigationFrame=requestAnimationFrame(watch);
    }
    transitionTo(value,smooth);
  }
  function setMode() {
    const next = root.dataset.inline === 'true' || !desktop.matches ? 'manual' : 'scroll';
    const previous = mode;
    mode = next; root.dataset.mode = mode;
    $('#reading-cue').textContent = mode === 'scroll' ? 'Scroll to trigger the next scene; each transition finishes before the chart settles.' : 'Choose a stage on the left to unfold the relationship.';
    if (previous && previous !== next) { settleTransition(); cancelNavigation(); if (next === 'scroll') go(targetProgress,false); }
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
  $('.phase-nav').addEventListener('keydown',event=>{
    const button=event.target.closest('button[data-phase]');
    if (!button || !['ArrowDown','ArrowUp','Home','End'].includes(event.key)) return;
    event.preventDefault();
    const current=Number(button.dataset.phase);
    const next=event.key==='Home' ? 0 : event.key==='End' ? LAST : clamp(current+(event.key==='ArrowDown' ? 1 : -1));
    $(`.phase-nav button[data-phase="${next}"]`).focus({preventScroll:true});
    go(next);remember();
  });
  let pickerAt=0,pickerDelta=0,pickerUsed=false;
  $('.phase-nav').addEventListener('wheel',event=>{
    if (event.ctrlKey || !event.deltaY || Math.abs(event.deltaX)>Math.abs(event.deltaY)) return;
    const delta=event.deltaY*(event.deltaMode===1 ? 16 : event.deltaMode===2 ? innerHeight : 1);
    const now=performance.now();
    if (now-pickerAt>180 || Math.sign(delta)!==Math.sign(pickerDelta)) { pickerDelta=0;pickerUsed=false; }
    pickerAt=now;pickerDelta+=delta;
    const current=Number(root.dataset.phase), next=clamp(current+Math.sign(delta));
    // Let a fresh gesture at either end continue into the surrounding chapter.
    if (next===current && !pickerUsed) return;
    if (event.cancelable) event.preventDefault();
    if (!pickerUsed && Math.abs(pickerDelta)>=24) { pickerUsed=true;go(next);remember(); }
  },{passive:false});
  $('#selected-quarter').addEventListener('change',event=>{state.quarter=event.target.value;state.pinned=true;inspection=null;announce=true;schedule();remember();});
  $('#pin-quarter').addEventListener('click',()=>{state.quarter=root.dataset.quarter;state.pinned=!state.pinned;inspection=null;announce=true;schedule();remember();});
  $('#follow-story').addEventListener('click',()=>{state.pinned=false;inspection=null;announce=true;schedule();remember();});
  tooltip.addEventListener('pointerenter',()=>clearTimeout(tooltipTimer));
  tooltip.addEventListener('pointerleave',leavePoint);
  $('#story-viz').addEventListener('pointerout',event=>{
    if (event.target.closest('.story-dot-hit') && !event.relatedTarget?.closest?.('.story-dot-hit')) leavePoint();
  });
  $('#story-viz').addEventListener('focusout',event=>{
    if (!event.relatedTarget?.closest?.('.story-dot-hit')) {
      if (inspection?.kind==='focus') inspection=null;
      hideTooltip();schedule();
    }
  });
  // Hover does not move keyboard focus into this chart. Catch Escape before
  // the chapter bridge so it dismisses this card before closing the reader.
  document.addEventListener('keydown',event=>{
    if (event.key==='Escape' && !tooltip.hidden) { event.preventDefault(); hideTooltip(); }
  },true);
  document.addEventListener('pointerdown',event=>{
    if (!event.target.closest('#point-tooltip,.story-dot-hit')) hideTooltip();
  });
  window.addEventListener('scroll',()=>{hideTooltip();readScroll();},{passive:true});
  // A genuine reading gesture can interrupt a navigation scroll, but never
  // freezes the graphic halfway through its own timed transition.
  const resumeReading=event=>{
    if (event.defaultPrevented || event.ctrlKey || event.shiftKey ||
        event.target.closest?.('input,select,textarea,[contenteditable="true"],.phase-nav') ||
        (event.type==='wheel' && (!event.deltaY || Math.abs(event.deltaX)>Math.abs(event.deltaY)))) return;
    if (navigating) {
      cancelNavigation(); requestAnimationFrame(readScroll);
    }
  };
  // Observe before the embedded chapter bridge consumes ordinary reading
  // wheels. This listener only releases our navigation lock; it never captures
  // scrolling or prevents the bridge from handling the chapter boundaries.
  window.addEventListener('wheel',resumeReading,{capture:true,passive:true});
  window.addEventListener('touchstart',resumeReading,{passive:true});
  window.addEventListener('keydown',event=>{
    if (['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' '].includes(event.key)) resumeReading(event);
  });
  desktop.addEventListener('change',setMode);
  reduced.addEventListener('change',()=>{if (reduced.matches) settleTransition();schedule();});
  window.addEventListener('resize',schedule);
  document.addEventListener('visibilitychange',()=>{if (document.hidden) settleTransition();syncMotion();});
  window.addEventListener('pagehide',()=>{motionVisible=false;settleTransition();cancelNavigation();syncMotion();});
  window.addEventListener('pageshow',()=>{
    const box=$('#story-viz').getBoundingClientRect();
    motionVisible=box.bottom>0 && box.top<innerHeight;syncMotion();
  });
  window.ChapterBridge?.onActiveChange(active=>{chapterActive=active;if(!active){settleTransition();cancelNavigation();}syncMotion();});
  const motionObserver=new IntersectionObserver(entries=>{
    motionVisible=entries.some(entry=>entry.isIntersecting);if(!motionVisible)settleTransition();syncMotion();
  });
  motionObserver.observe($('#story-viz'));
  window.addEventListener('openai:set_globals',event=>{if(event.detail?.globals?.widgetState){restore(event.detail.globals.widgetState);settleTransition(state.progress);scrollTarget=targetProgress;if(mode==='manual')schedule();}});
  let size='';const observer=new ResizeObserver(()=>{const b=$('#story-viz').getBoundingClientRect(),next=b.width+':'+b.height;if(next!==size){size=next;schedule();}});observer.observe($('#story-viz'));
  setMode();render();root.dataset.ready='true';
  // Label widths can change after font loading even when the SVG size does not.
  document.fonts?.ready.then(schedule);
})();
