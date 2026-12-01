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
    {kicker:'一个季度',title:'先看这次冲击。',period:'2020 Q2',copy:'2020 Q2，安省失业率比一年前上升 7.5 个百分点。OW 和 ODSP 的在册案件怎样变化？',caption:'失业率同比变化的单位是百分点。先保留这个季度，再看两个项目。'},
    {kicker:'同一个季度，两个项目',title:'两条枝，两个方向。',period:'2020 Q2',copy:'同一季度，OW 案件同比下降 3.3%，ODSP 上升 1.2%。两条枝对应同一经济背景下的两项观测。',caption:'分支连接同一季度的观测；数值标签表示实际同比，枝长不编码幅度。'},
    {kicker:'从一个季度到连续四季',title:'这种背离，持续了多久？',period:'2020 Q2—2021 Q1',copy:'连续四季，失业率同比上升而 OW 案件同比下降；OW 降幅从 3.3% 扩大到 20.0%，ODSP 的变化较小。',caption:'每条末端枝对应一个季度，按年份展开。叶旁数值为案件同比；蓝色是 OW，绿色是 ODSP。'},
    {kicker:'把片段放回完整时期',title:'让其余季度也进入画面。',period:'2018—2025 · 32 季',copy:'把四季背离放回全部 32 季。31 个失业率同比非零的季度中，OW 有 21 季同向，ODSP 有 20 季同向。',caption:'项目—年份—季度：时间树组织全部观测。每个项目 32 个季度；角度和枝长不表示变化幅度。'},
    {kicker:'让枝条带上数值',title:'从零圈，看增长与收缩。',period:'共同径向刻度 · 案件同比',copy:'以 0% 圈为基准：向外是同比增长，向内是同比下降。离零圈越远，幅度越大。OW 与 ODSP 使用相同的径向刻度。',caption:'彩色径向线段连接 0% 圈和季度叶节点，长度表示同比幅度；圈外为正，圈内为负。'},
    {kicker:'沿着四个季度，逐季看',title:'失业仍高，OW 枝条向内。',period:'2020 Q2—2021 Q1',copy:'这四季失业率都高于一年前，OW 案件都低于一年前。OW 叶节点逐季深入零圈以内：同比降幅从 3.3% 扩大到 20.0%。',caption:'四季 OW 叶节点均在 0% 圈内，且逐季更深；这四季失业率仍高于一年前。'},
    {kicker:'从时间归组到数值比较',title:'方向之外，变化有多大？',period:'2018—2025 · 32 季',copy:'同一批季度展开到共同尺度：OW 变化约为 −21% 至 +21%，ODSP 约为 −2% 至 +3%。同向和背离，都要结合幅度与时期来看。',caption:'横轴：失业率同比（百分点）；纵轴：案件同比（%）。两图尺度完全相同，零线只表示方向。'},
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
    const focusCopy = `${quarter}：失业率同比 ${signed(row.unemploymentYoY)} 个百分点，OW 案件同比 ${signed(row.owYoY)}%。叶节点收进 0% 圈，表示案件少于一年前。`;
    view.render({progress:position,quarter,reducedMotion:reduced.matches});
    $('#scene-kicker').textContent = chapter.kicker;
    $('#scene-title').textContent = chapter.title;
    $('#story-position').textContent = focusing && position < 5 ? quarter : chapter.period;
    $('#compact-copy').textContent = focusing && position < 5 ? focusCopy : chapter.copy;
    const between = Math.abs(position - Math.round(position)) > .025;
    $('#scene-caption').textContent = focusing ? (position < 5 ? focusCopy : chapter.caption) : between ? '同一批观测正在展开与重新排布；过渡位置不代表新增数据，季度数值保持不变。' : chapter.caption;
    $('#focus-sequence').hidden = !focusing;
    $$('.focus-quarter, #focus-table tr').forEach(item => {
      const index = FOUR.indexOf(item.dataset.focusQuarter);
      item.classList.toggle('is-current',focusing && index === focusIndex);
      item.classList.toggle('is-revealed',focusing && index <= focusIndex);
    });
    $('#story-progress').value = state.progress;
    $('#story-progress').step = reduced.matches ? '1' : '0.001';
    $('#story-progress').setAttribute('aria-valuetext',chapter.title + '，进度 ' + Math.round(state.progress / LAST * 100) + '%');
    $('#progress-label').textContent = Math.round(state.progress / LAST * 100) + '%';
    $$('.phase-nav button[data-phase]').forEach(button => button.setAttribute('aria-pressed',String(Number(button.dataset.phase) === phase)));
    $$('.story-step').forEach(step => step.classList.toggle('is-active',Number(step.dataset.step) === phase));
    const exploring = position >= LAST - .001;
    $('#explorer').hidden = !exploring;
    $('#selected-quarter').disabled = !exploring;
    $('#pin-quarter').disabled = !exploring;
    $('#selected-quarter').value = quarter;
    $('#pin-quarter').textContent = state.pinned ? '恢复指针跟随' : '固定此季度';
    $('#pin-quarter').setAttribute('aria-pressed',String(state.pinned));
    $('#explore-hint').textContent = exploring ? (state.pinned ? '已固定所选季度。选择另一个季度可继续比较。' : '选择或指向一个季度，在两个项目中同时定位它。') : '推进到“比较幅度”，可以查看任意季度。';
    $('#selected-label').textContent = quarter;
    $('#read-u').textContent = signed(row.unemploymentYoY);
    $('#read-ow').textContent = signed(row.owYoY) + '%';
    $('#read-odsp').textContent = signed(row.odspYoY) + '%';
    if (announce) {
      $('#selection-announcement').textContent = `${quarter}，失业率同比 ${signed(row.unemploymentYoY)} 个百分点，OW ${signed(row.owYoY)}%，ODSP ${signed(row.odspYoY)}%。`;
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
    $('#reading-cue').textContent = mode === 'scroll' ? '向下滚动，展开这段关系。向上滚动可以倒回。' : '拖动进度，连续展开这段关系；也可点选阶段。';
    $('#control-label').textContent = mode === 'scroll' ? '滚动或拖动，推进故事' : '拖动，推进故事';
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
    const pressure = document.createElement('span');pressure.textContent = `失业 ${signed(row.unemploymentYoY)} pp`;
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
