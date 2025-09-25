// ===== Full Test (demo bank + logic) ===================================
(function(){
  if (!document.body.classList.contains('fulltest-page')) return;

  // --- DEMO: банк вопросов (минимум для запуска)
  // type: mc (single), multi (checkbox), text (free), audio (listening-single)
  const BANK = [
    { id:'r1', skill:'Reading', type:'mc', text:'Синоним к "rapid"?', options:['slow','fast','late','soft'], answer:[1],
      explain:'"rapid" = быстрый → "fast".' },
    { id:'r2', skill:'Reading', type:'mc', text:'Главная идея абзаца?', options:['A','B','C','D'], answer:[2],
      explain:'Главная идея выражена во втором варианте.' },
    { id:'l1', skill:'Listening', type:'audio', src:'assets/audio/demo1.mp3',
      text:'Что просит спикер сделать?', options:['Call back','Send email','Meet at 3 pm','Cancel'], answer:[2],
      explain:'В записи: "please send me an email…".' },
    { id:'s1', skill:'Speaking', type:'text', text:'Independent: Опишите любимое место.', rubrics:'Короткий ответ 3–5 предложений.',
      explain:'Сфокусируйтесь на 1–2 аргументах и деталях.' },
    { id:'w1', skill:'Writing', type:'text', text:'Mini Writing: Согласны ли вы с утверждением X? Обоснуйте.',
      rubrics:'100–120 слов', explain:'Структура: тезис → 2 аргумента → вывод.' },
  ];

  // --- состояние
  const state = {
    idx: 0,
    answers: {},    // {qid: [indices] | string}
    startedAt: Date.now(),
    durationSec: 25*60, // 25 минут (демо); поставишь 120*60 для 2 часов
    paused: false,
  };

  // --- элементы
  const $ = sel => document.querySelector(sel);
  const qArea = $('#qArea');
  const explainBox = $('#explainBox');
  const skillList = $('#skillList');
  const nav = $('#testNav');
  const timerEl = $('#testTimer');

  // --- таймер
  let tId = null;
  function fmt(sec){
    const m = Math.floor(sec/60), s = sec%60;
    return `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
  }
  function tick(){
    if (state.paused) return;
    state.durationSec--;
    if (state.durationSec <= 0){ submitTest(); return; }
    timerEl.textContent = fmt(state.durationSec);
  }
  function startTimer(){
    timerEl.textContent = fmt(state.durationSec);
    tId = setInterval(tick, 1000);
  }

  // --- рендер навыков
  const skills = [...new Set(BANK.map(q=>q.skill))];
  function renderSkills(){
    skillList.innerHTML = '';
    skills.forEach(s=>{
      const li = document.createElement('li');
      li.className='badge';
      li.textContent = s;
      skillList.appendChild(li);
    });
  }

  // --- рендер навигации
  function renderNav(){
    nav.innerHTML = '';
    BANK.forEach((q,i)=>{
      const b = document.createElement('button');
      b.className = 'qbtn';
      b.textContent = i+1;
      if (i===state.idx) b.classList.add('is-active');
      if (state.answers[q.id] != null && state.answers[q.id] !== '' && state.answers[q.id].length !== 0) {
        b.classList.add('is-answered');
      }
      b.addEventListener('click', ()=>{ state.idx=i; renderAll(); });
      nav.appendChild(b);
    });
  }

  // --- рендер вопроса
  function renderQuestion(){
    const q = BANK[state.idx];
    const a = state.answers[q.id];

    const head = `<div class="qhead"><span class="badge">${q.skill}</span><b>Вопрос ${state.idx+1} из ${BANK.length}</b></div>`;
    let body = '';

    if (q.type==='mc' || q.type==='audio'){
      const audioUI = q.type==='audio' ? `
        <audio controls preload="none" style="width:100%; margin-bottom:8px;">
          <source src="${q.src}" type="audio/mpeg">
        </audio>` : '';
      const opts = q.options.map((opt, i)=>{
        const checked = Array.isArray(a) && a.includes(i) ? 'checked' : '';
        return `<label class="opt"><input type="radio" name="opt" value="${i}" ${checked}/> <span>${opt}</span></label>`;
      }).join('');
      body = `${audioUI}<div class="qtext">${q.text}</div><div class="opts">${opts}</div>`;
    }
    else if (q.type==='multi'){
      const opts = q.options.map((opt, i)=>{
        const checked = Array.isArray(a) && a.includes(i) ? 'checked' : '';
        return `<label class="opt"><input type="checkbox" name="opt" value="${i}" ${checked}/> <span>${opt}</span></label>`;
      }).join('');
      body = `<div class="qtext">${q.text}</div><div class="opts">${opts}</div>`;
    }
    else if (q.type==='text'){
      body = `<div class="qtext">${q.text}</div>
              ${q.rubrics?`<div class="muted small" style="margin:6px 0;">${q.rubrics}</div>`:''}
              <textarea class="inp" id="textAns" rows="6" placeholder="Ваш ответ...">${typeof a==='string'?a:''}</textarea>`;
    }

    qArea.innerHTML = head + body;

    explainBox.innerHTML = `<div class="muted">${q.explain || 'Пояснение появится после отправки ответа.'}</div>`;
    // сохраняем выбор
    qArea.querySelectorAll('input[name="opt"]').forEach(inp=>{
      inp.addEventListener('change', ()=>{
        if (inp.type==='radio'){
          state.answers[q.id] = [Number(inp.value)];
        } else {
          const cur = state.answers[q.id] ? new Set(state.answers[q.id]) : new Set();
          if (inp.checked) cur.add(Number(inp.value)); else cur.delete(Number(inp.value));
          state.answers[q.id] = [...cur];
        }
        renderNav();
      });
    });
    qArea.querySelector('#textAns')?.addEventListener('input', e=>{
      state.answers[q.id] = e.target.value;
    });
  }

  function renderAll(){
    renderNav();
    renderQuestion();
  }

  // --- кнопки
  $('#prevQ').addEventListener('click', ()=>{
    if (state.idx>0){ state.idx--; renderAll(); }
  });
  $('#nextQ').addEventListener('click', ()=>{
    if (state.idx<BANK.length-1){ state.idx++; renderAll(); }
  });
  $('#pauseBtn').addEventListener('click', ()=>{
    state.paused = !state.paused;
    $('#pauseBtn').textContent = state.paused ? 'Продолжить' : 'Пауза';
  });
  $('#submitBtn').addEventListener('click', submitTest);

  // --- подсчёт результатов
  function submitTest(){
    clearInterval(tId);

    let correct = 0;
    let total   = 0;
    const perSkill = {}; // {skill: {ok, all}}
    BANK.forEach(q=>{
      const a = state.answers[q.id];
      const sk = q.skill;
      perSkill[sk] = perSkill[sk] || {ok:0, all:0};
      if (q.type==='mc' || q.type==='multi' || q.type==='audio'){
        total++; perSkill[sk].all++;
        const ok = Array.isArray(a) && Array.isArray(q.answer) &&
          a.length===q.answer.length && a.every((v,i)=>v===q.answer[i]);
        if (ok){ correct++; perSkill[sk].ok++; }
      }
      // text — не оцениваем автоматически (можно добавить ключевые слова позже)
    });

    const percent = Math.round(correct / Math.max(total,1) * 100);
    const score = Math.round( (percent/100)*120 ); // демо-оценка в шкале до 120

    // показать блок результатов
    document.querySelector('.test-body').style.display='none';
    const res = document.getElementById('resultArea');
    res.style.display='block';
    document.getElementById('rCorrect').textContent = correct;
    document.getElementById('rTotal').textContent   = total;
    document.getElementById('rPercent').textContent = percent + '%';
    document.getElementById('rScore').textContent   = score;

    // по навыкам
    const rSkills = document.getElementById('rSkills');
    rSkills.innerHTML = '';
    Object.entries(perSkill).forEach(([sk,v])=>{
      const li = document.createElement('li');
      const pr = v.all? Math.round(v.ok/v.all*100) : 0;
      li.innerHTML = `<b>${sk}</b>: ${v.ok}/${v.all} • ${pr}%`;
      rSkills.appendChild(li);
    });

    // рекомендации
    const recs = [];
    if ((perSkill.Reading?.all||0) && (perSkill.Reading.ok/(perSkill.Reading.all||1) < .7)) recs.push('Усилить Reading: тренировать словарный запас и главные идеи.');
    if ((perSkill.Listening?.all||0) && (perSkill.Listening.ok/(perSkill.Listening.all||1) < .7)) recs.push('Listening: фокус на деталях и ключевых словах, делать mini-drills.');
    if (recs.length===0) recs.push('Отличный старт! Поддерживайте темп и переходите к полноформатным симуляциям.');
    const rRecs = document.getElementById('rRecs');
    rRecs.innerHTML = ''; recs.forEach(t=>{ const li=document.createElement('li'); li.textContent=t; rRecs.appendChild(li); });

    // сохранить попытку в localStorage → для «Прогресса» и «Кабинета»
    const attempts = JSON.parse(localStorage.getItem('edu_attempts') || '[]');
    attempts.push({
      date: new Date().toISOString(),
      correct, total, percent, score, perSkill
    });
    localStorage.setItem('edu_attempts', JSON.stringify(attempts));

    // слегка обновим агрегированный прогресс (если используешь ранее)
    const prog = JSON.parse(localStorage.getItem('edu_progress') || '{"score":87,"done":42,"days":12,"skills":{"r":76,"l":64,"s":58,"w":62}}');
    prog.score = Math.round((prog.score + score)/2);
    prog.done += total;
    prog.skills.r = Math.round((prog.skills.r + (perSkill.Reading?Math.round(perSkill.Reading.ok/(perSkill.Reading.all||1)*100):prog.skills.r))/2);
    prog.skills.l = Math.round((prog.skills.l + (perSkill.Listening?Math.round(perSkill.Listening.ok/(perSkill.Listening.all||1)*100):prog.skills.l))/2);
    localStorage.setItem('edu_progress', JSON.stringify(prog));
  }

  // init
  renderSkills();
  renderAll();
  startTimer();
})();
