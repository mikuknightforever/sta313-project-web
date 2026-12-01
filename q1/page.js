(() => {
  'use strict';
  const root = document.getElementById('q1-report');
  if (window.ChapterBridge?.embedded) {
    root.dataset.embedded = 'true';
  }
  const number = value => Number(value).toLocaleString('en-CA',{maximumFractionDigits:1});
  window.Q1_DATA.quarters.forEach(row => {
    const tr=document.createElement('tr');
    [row.quarter,number(row.ow),number(row.odsp),row.unemployment.toFixed(1)+'%'].forEach(value=>{const td=document.createElement('td');td.textContent=value;tr.append(td);});
    document.getElementById('report-quarter-table').append(tr);
  });
  root.dataset.ready = 'true';
})();
