(() => {
  const $ = s => document.querySelector(s);
  const frame = $('#regional-frame'), regional = $('#regional-chapter'), chapter = $('#analysis > .chapter');
  const next = $('#explore-regions'), overlay = d3.select('#paper-transition');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let busy = false, ready = false, generation = 0;
  document.body.dataset.q3View = 'charts';
  // Preload at its real width so the shared map renderer can measure its geometry.
  regional.hidden = false;
  regional.style.cssText = 'position:absolute;left:-200vw;top:0;width:100%;visibility:hidden';
  regional.inert = true;
  function sizeFrame() {
    // The child owns its three-scene scroll range. Never size this viewport
    // from that range: doing so would expand vh content in a feedback loop.
    const style = getComputedStyle(regional);
    const chrome = $('.regional-nav').offsetHeight +
      parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
    frame.style.height = Math.max(240, Math.floor(innerHeight - chrome)) + 'px';
  }
  sizeFrame();
  addEventListener('resize', sizeFrame);
  new ResizeObserver(sizeFrame).observe($('.regional-nav'));
  const timer = setInterval(() => {
    if (!frame.contentWindow.regionStory || !frame.contentWindow.regionContinuation) return;
    clearInterval(timer); ready = true;
    next.disabled = false; next.textContent = 'Scroll down to explore regional differences';
    frame.contentWindow.regionContinuation.setActive(false);
    sizeFrame();
    document.dispatchEvent(new Event('q3:regionalready'));
  }, 200);
  setTimeout(() => {
    if (ready) return;
    clearInterval(timer); next.textContent = 'Regional data unavailable — reload to retry';
  }, 60000);
  function sample(path, matrix, dx = 0, dy = 0) {
    const length = path.getTotalLength();
    return d3.range(100).map(i => {
      const point = path.getPointAtLength(length * i / 100);
      const p = new DOMPoint(point.x, point.y).matrixTransform(matrix);
      return [p.x + dx, p.y + dy];
    });
  }
  const polygon = points => 'M' + points.map(p => p.join(',')).join('L') + 'Z';
  function fragments() {
    const pieces = [];
    // Slice the actual rendered stack, preserving all four current blue bands.
    document.querySelectorAll('#area .duration-area').forEach(path => {
      const data = path.__data__, rect = path.getBBox();
      const count = 4;
      // Clip copies of the current SVG band to narrow vertical paper strips.
      for (let j=0;j<count;j++) {
        const x0=rect.x+rect.width*j/count, x1=rect.x+rect.width*(j+1)/count;
        const points=sample(path, new DOMMatrix());
        // Sutherland–Hodgman clipping keeps the boundary from the current mode.
        let clipped=points;
        for (const [edge,keep] of [[x0,1],[x1,-1]]) {
          const input=clipped; clipped=[];
          input.forEach((b,i)=>{const a=input[(i+input.length-1)%input.length];
            const ai=(a[0]-edge)*keep>=0,bi=(b[0]-edge)*keep>=0;
            if(ai!==bi) clipped.push([edge,a[1]+(b[1]-a[1])*(edge-a[0])/(b[0]-a[0])]);
            if(bi)clipped.push(b);
          });
        }
        if (!clipped.length) continue;
        const temp=overlay.append('path').attr('d',polygon(clipped)).node();
        const source=sample(temp,path.getScreenCTM());temp.remove();
        pieces.push({source,color:getComputedStyle(path).fill});
      }
    });
    return pieces;
  }
  async function go() {
    if (!ready || busy) return;
    const token = ++generation;
    busy=true; next.disabled=true;
    document.body.dataset.q3View = 'moving';
    $('#readout').hidden=true;
    if (document.querySelectorAll("#area .duration-area").length < 4) $("#show-all").click();
    // Freeze the currently displayed bands before capturing either geometry.
    d3.selectAll('#area .duration-area').interrupt();
    const pieces=fragments();
    let heldBands;
    if (!reduced.matches) {
      overlay.attr('hidden', null);
      heldBands = overlay.append('g').attr('class', 'held-bands');
      document.querySelectorAll('#area .duration-area').forEach(path => {
        const clone = path.cloneNode(false), m = path.getScreenCTM();
        clone.removeAttribute('class');
        clone.setAttribute('transform', `matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})`);
        heldBands.node().appendChild(clone);
        path.style.visibility = 'hidden';
      });
    }
    document.body.classList.add('regional-moving');
    // Exact copies stay fully opaque and stationary while only the surrounding chart fades.
    if(!reduced.matches) await chapter.animate([{opacity:1},{opacity:0}],{duration:450,fill:'forwards'}).finished.catch(()=>{});
    if (token !== generation) return;
    chapter.hidden=true;
    document.querySelectorAll('#area .duration-area').forEach(path => path.style.visibility = '');
    regional.removeAttribute('style'); regional.inert=true;
    regional.style.opacity='0'; window.scrollTo(0,0);
    frame.contentWindow.regionContinuation.setActive(false);
    frame.contentWindow.regionContinuation.showScene('map', {instant:true});
    frame.contentDocument.querySelector('.regional-scene[data-scene="map"] > .scene-content').scrollTop = 0;
    frame.contentWindow.regionStory.relief(0);
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    if (token !== generation) return;
    const rect=frame.getBoundingClientRect();
    const targets=Array.from(frame.contentDocument.querySelectorAll('#f2map .sym'));
    if (!reduced.matches) {
      overlay.attr('hidden',null);
      const papers=pieces.map((piece,i)=>{
        const target=targets[i%targets.length];
        return {...piece,target:sample(target,target.getScreenCTM(),rect.left,rect.top),node:overlay.append('path').attr('d',polygon(piece.source)).attr('fill',piece.color).attr('stroke','#eae3f0').attr('stroke-width',.5)};
      });
      heldBands.remove();
      await new Promise(resolve=>{
        const start=performance.now();
        function tick(now){
          if (token !== generation) { resolve(); return; }
          const t=Math.min(1,(now-start)/2600), move=d3.easeCubicInOut(t);
          papers.forEach((p,i)=>{
            const centre=d3.polygonCentroid(p.source), angle=Math.sin(t*Math.PI)*(i%2?1:-1)*.32;
            const points=p.source.map((a,k)=>{
              const x=a[0]-centre[0],y=a[1]-centre[1];
              const spin=[centre[0]+x*Math.cos(angle)-y*Math.sin(angle),centre[1]+x*Math.sin(angle)+y*Math.cos(angle)-Math.sin(t*Math.PI)*(45+i%4*15)];
              return [spin[0]*(1-move)+p.target[k][0]*move,spin[1]*(1-move)+p.target[k][1]*move];
            });
            p.node.attr('d',polygon(points)).attr('fill',d3.interpolateRgb(p.color,'#6a507d')(move));
          });
          if(t<1)requestAnimationFrame(tick);else resolve();
        }requestAnimationFrame(tick);
      });
    }
    if (token !== generation) return;
    regional.style.opacity='1'; overlay.selectAll('*').remove();overlay.attr('hidden','');
    if (!reduced.matches) {
      // Reproject the real filled polygons, with heights scaled by actual differences.
      await new Promise(resolve=>{
        const start=performance.now();let last=0;
        function tick(now){if (token !== generation) { resolve(); return; }const t=Math.min(1,(now-start)/1700);
          if(now-last>45||t===1){frame.contentWindow.regionStory.relief(d3.easeCubicInOut(t));last=now;}
          if(t<1)requestAnimationFrame(tick);else resolve();
        }requestAnimationFrame(tick);
      });
    }
    if (token !== generation) return;
    frame.contentWindow.regionStory.relief(1);
    regional.inert=false; busy=false;next.disabled=false;
    frame.contentWindow.regionContinuation.setActive(true);
    document.body.classList.remove('regional-moving');sizeFrame();
    document.body.dataset.q3View = 'regions';
    frame.contentWindow.regionContinuation.focusScene();
  }
  next.addEventListener('click',go);
  function showTime({atEnd = false, resetPeriod = false} = {}) {
    generation++; busy = false;
    frame.contentWindow.regionContinuation?.setActive(false);
    if (resetPeriod && frame.contentWindow.regionStory) {
      const story = frame.contentWindow.regionStory;
      story.setPeriod(story.periodIds[0]);
    }
    regional.getAnimations().forEach(a=>a.cancel());
    regional.style.cssText='position:absolute;left:-200vw;top:0;width:100%;visibility:hidden';regional.inert=true;
    chapter.hidden=false;chapter.getAnimations().forEach(a=>a.cancel());
    document.querySelectorAll('#area .duration-area').forEach(path => path.style.visibility = '');
    overlay.selectAll('*').remove();overlay.attr('hidden','');
    document.body.classList.remove('regional-moving');
    document.body.dataset.q3View = 'charts';
    next.disabled = !ready;
    scrollTo({top: atEnd ? document.documentElement.scrollHeight : 0, behavior:'instant'});
  }
  async function back() {
    if (busy) return;
    busy = true;
    const token = ++generation;
    frame.contentWindow.regionContinuation.setActive(false);
    if (!reduced.matches) await regional.animate([{opacity:1},{opacity:0}],{duration:280}).finished.catch(()=>{});
    if (token !== generation) return;
    showTime({atEnd:true});
  }
  function showRegionalEnd() {
    if (!ready) return false;
    generation++; busy = false;
    chapter.hidden = true; chapter.getAnimations().forEach(a=>a.cancel());
    document.querySelectorAll('#area .duration-area').forEach(path => path.style.visibility = '');
    overlay.selectAll('*').remove();overlay.attr('hidden','');
    document.body.classList.remove('regional-moving');
    document.body.dataset.q3View = 'regions';
    regional.removeAttribute('style'); regional.inert = false;
    scrollTo({top:0,behavior:'instant'}); sizeFrame();
    const continuation = frame.contentWindow.regionContinuation;
    continuation.setActive(true);
    const story = frame.contentWindow.regionStory;
    story.setPeriod(story.periodIds.at(-1));
    frame.contentWindow.regionStory.relief(1);
    continuation.showScene('context', {instant:true});
    const content = frame.contentDocument.querySelector('.regional-scene[data-scene="context"] > .scene-content');
    requestAnimationFrame(() => {
      content.scrollTop = content.scrollHeight;
      content.querySelectorAll('.stab-panel').forEach(node => { node.scrollTop = node.scrollHeight; });
    });
    return true;
  }
  $('#back-to-time').addEventListener('click',back);
  window.q3RegionsFlow = {
    go, back, showTime, showRegionalEnd,
    getState: () => ({busy, ready, view:document.body.dataset.q3View}),
  };
})();
