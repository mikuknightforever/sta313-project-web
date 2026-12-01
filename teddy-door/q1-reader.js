"use strict";
(() => {
  const dialog = document.getElementById('q1-dialog');
  const frame = document.getElementById('q1-frame');
  const status = document.getElementById('q1-reader-status');
  const journey = document.getElementById('journey');
  const stage = document.getElementById('stage');
  let opener = null, savedProgress = 0, loaded = false;
  const range = () => Math.max(1,journey.offsetHeight - stage.offsetHeight);
  const currentProgress = () => Math.max(0,Math.min(1,(scrollY - journey.offsetTop) / range()));
  function open(event) {
    if (typeof dialog.showModal !== 'function') return; // The real link still works.
    event.preventDefault();
    opener = event.currentTarget;
    savedProgress = currentProgress();
    dialog.dataset.filmProgress = String(savedProgress);
    document.documentElement.classList.add('q1-reader-open');
    dialog.showModal();
    if (!loaded) {
      loaded = true;
      status.hidden = false;
      status.textContent = '正在打开 Q1…';
      frame.src = new URL('../q1/',location.href).href;
    }
    document.getElementById('close-q1').focus({preventScroll:true});
  }
  function close() { if(dialog.open) dialog.close(); }
  document.querySelectorAll('[data-open-q1]').forEach(link=>link.addEventListener('click',open));
  document.getElementById('close-q1').addEventListener('click',close);
  dialog.addEventListener('close',()=>{
    document.documentElement.classList.remove('q1-reader-open');
    // Recalculate pixels after any rotation while retaining the same film frame.
    scrollTo({top:journey.offsetTop + range() * savedProgress,behavior:'instant'});
    opener?.focus({preventScroll:true});
  });
  frame.addEventListener('load',()=>{
    const ready = Boolean(frame.contentDocument?.getElementById('q1-report'));
    status.hidden = ready;
    status.textContent = ready ? '' : 'Q1 暂时未能打开。可以返回客厅后重试。';
    if(!ready) loaded=false;
  });
  addEventListener('message',event=>{
    if(event.origin !== location.origin || event.source !== frame.contentWindow) return;
    if(event.data?.type === 'q1-reader-close') close();
  });
})();
