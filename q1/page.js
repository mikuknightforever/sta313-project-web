(() => {
  'use strict';
  const root = document.getElementById('q1-report');
  const embedded = parent !== window;
  const requestClose = () => parent.postMessage({type:'q1-reader-close'},location.origin === 'null' ? '*' : location.origin);
  if (embedded) {
    root.dataset.embedded = 'true';
    root.querySelectorAll('[data-close-q1]').forEach(link => link.addEventListener('click',event => {event.preventDefault();requestClose();}));
    addEventListener('keydown',event => {if(event.key === 'Escape' && !event.defaultPrevented){event.preventDefault();requestClose();}});
  }
  const number = value => Number(value).toLocaleString('en-CA',{maximumFractionDigits:1});
  window.Q1_DATA.quarters.forEach(row => {
    const tr=document.createElement('tr');
    [row.quarter,number(row.ow),number(row.odsp),row.unemployment.toFixed(1)+'%'].forEach(value=>{const td=document.createElement('td');td.textContent=value;tr.append(td);});
    document.getElementById('report-quarter-table').append(tr);
  });
  root.dataset.ready = 'true';
})();
