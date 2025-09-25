// === PROGRESS PAGE ======================================================
(function(){
  if (!document.body.classList.contains('progress-page')) return;

  // чтение истории
  const attempts = JSON.parse(localStorage.getItem('edu_attempts') || '[]');

  // сводка
  const sumAttempts = document.getElementById('sumAttempts');
  const sumBest     = document.getElementById('sumBest');
  const sumAvg      = document.getElementById('sumAvg');
  const sumLast     = document.getElementById('sumLast');

  sumAttempts.textContent = attempts.length || 0;
  if (attempts.length) {
    const scores = attempts.map(a=>a.score);
    const best = Math.max(...scores);
    const avg  = Math.round(scores.reduce((s,x)=>s+x,0)/scores.length);
    const last = attempts[attempts.length-1].score;
    sumBest.textContent = best;
    sumAvg.textContent  = avg;
    sumLast.textContent = last;
  } else {
    sumBest.textContent = '—';
    sumAvg.textContent  = '—';
    sumLast.textContent = '—';
  }

  // график
  drawLineChart(attempts);

  // навыки: средние проценты по попыткам (если есть разбиения)
  const avg = {R:0,L:0,S:0,W:0, n:0};
  attempts.forEach(a=>{
    const ps = a.perSkill || {};
    const r = ps.Reading, l = ps.Listening, s = ps.Speaking, w = ps.Writing;
    if (r) avg.R += Math.round((r.ok/(r.all||1))*100);
    if (l) avg.L += Math.round((l.ok/(l.all||1))*100);
    if (s) avg.S += Math.round((s.ok/(s.all||1))*100);
    if (w) avg.W += Math.round((w.ok/(w.all||1))*100);
    avg.n++;
  });
  const setSkill = (id,val)=>{ 
    document.getElementById('avg'+id).style.width = (avg.n? Math.round(val/avg.n):0)+'%'; 
    document.getElementById('avg'+id+'txt').textContent = (avg.n? Math.round(val/avg.n):0)+'%';
  };
  setSkill('R', avg.R); setSkill('L', avg.L); setSkill('S', avg.S); setSkill('W', avg.W);

  // таблица
  const rows = document.getElementById('attemptRows');
  const emptyMsg = document.getElementById('emptyMsg');
  if (!attempts.length) {
    emptyMsg.style.display = 'block';
  } else {
    attempts.forEach(a=>{
      const tr = document.createElement('div');
      tr.className = 'tr';
      const date = new Date(a.date).toLocaleString();
      tr.innerHTML = `
        <div>${date}</div>
        <div>${a.correct}/${a.total}</div>
        <div>${a.percent}%</div>
        <div><b>${a.score}</b></div>
      `;
      rows.appendChild(tr);
    });
  }

  // экспорт CSV
  document.getElementById('exportCsv')?.addEventListener('click', ()=>{
    if (!attempts.length) return alert('Нет данных для экспорта.');
    const header = ['date','correct','total','percent','score'];
    const lines = [header.join(',')].concat(
      attempts.map(a=>[a.date,a.correct,a.total,a.percent,a.score].join(','))
    );
    const blob = new Blob([lines.join('\n')], {type:'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'progress.csv'; a.click();
    URL.revokeObjectURL(url);
  });

  // очистить историю
  document.getElementById('clearHistory')?.addEventListener('click', ()=>{
    if (!confirm('Очистить историю попыток?')) return;
    localStorage.removeItem('edu_attempts');
    location.reload();
  });

  // ---- helpers ---------------------------------------------------------
  function drawLineChart(data){
    const svg = document.getElementById('lineChart');
    while (svg.firstChild) svg.removeChild(svg.firstChild);

    const W = 600, H = 260, padL=36, padR=10, padT=10, padB=24;
    // фон
    rect(0,0,W,H,'#ffffff');
    // оси
    line(padL,padT, padL,H-padB, '#e2e8f0'); // Y
    line(padL,H-padB, W-padR,H-padB, '#e2e8f0'); // X

    if (!data.length){ 
      text(W/2-80, H/2, 'Нет данных', '#94a3b8'); 
      return; 
    }

    const xs = data.map((_,i)=>i);
    const ys = data.map(d=>d.score);
    const minY = 0, maxY = 120; // шкала оценки
    const toX = i => padL + ( (W - padL - padR) * (i/(Math.max(xs.length-1,1))) );
    const toY = v => padT + (H - padT - padB) * (1 - ( (v-minY) / (maxY-minY) ));

    // сетка по Y
    [0,30,60,90,120].forEach(val=>{
      const y = toY(val);
      line(padL,y, W-padR,y, '#f1f5f9');
      text(6, y+4, String(val), '#94a3b8', 10);
    });

    // подписи по X (каждая 2-я точка)
    data.forEach((d,i)=>{
      if (i%2===0){
        const x = toX(i);
        text(x-20, H-6, new Date(d.date).toLocaleDateString(), '#94a3b8', 10);
      }
    });

    // ломаная
    const pts = data.map((d,i)=>`${toX(i)},${toY(d.score)}`).join(' ');
    polyline(pts, '#2b7cff', 2.5);

    // точки
    data.forEach((d,i)=>{
      circle(toX(i), toY(d.score), 3.5, '#2b7cff');
    });

    // helpers: SVG
    function rect(x,y,w,h,fill){ const el = document.createElementNS('http://www.w3.org/2000/svg','rect'); el.setAttribute('x',x); el.setAttribute('y',y); el.setAttribute('width',w); el.setAttribute('height',h); el.setAttribute('fill',fill); svg.appendChild(el); }
    function line(x1,y1,x2,y2,stroke){ const el = document.createElementNS('http://www.w3.org/2000/svg','line'); el.setAttribute('x1',x1); el.setAttribute('y1',y1); el.setAttribute('x2',x2); el.setAttribute('y2',y2); el.setAttribute('stroke',stroke); svg.appendChild(el); }
    function polyline(points,stroke,w){ const el = document.createElementNS('http://www.w3.org/2000/svg','polyline'); el.setAttribute('points',points); el.setAttribute('fill','none'); el.setAttribute('stroke',stroke); el.setAttribute('stroke-width',w); el.setAttribute('stroke-linejoin','round'); el.setAttribute('stroke-linecap','round'); svg.appendChild(el); }
    function circle(cx,cy,r,fill){ const el = document.createElementNS('http://www.w3.org/2000/svg','circle'); el.setAttribute('cx',cx); el.setAttribute('cy',cy); el.setAttribute('r',r); el.setAttribute('fill',fill); svg.appendChild(el); }
    function text(x,y,txt,fill='#334155',size=11){ const el = document.createElementNS('http://www.w3.org/2000/svg','text'); el.setAttribute('x',x); el.setAttribute('y',y); el.setAttribute('fill',fill); el.setAttribute('font-size',size); el.textContent = txt; svg.appendChild(el); }
  }
})();
