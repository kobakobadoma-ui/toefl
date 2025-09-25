// Бургер-меню
const burger = document.getElementById('burger');
const nav = document.getElementById('nav');
if (burger && nav) {
  burger.addEventListener('click', () => {
    burger.classList.toggle('is-open');
    nav.classList.toggle('is-open');
  });
}

// Текущий год в футере
const y = document.getElementById('y');
if (y) y.textContent = new Date().getFullYear();

// Плавная прокрутка по якорям (если будут)
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (!a) return;
  const id = a.getAttribute('href').slice(1);
  const el = document.getElementById(id);
  if (el) {
    e.preventDefault();
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
});
// === LESSON PAGE SCRIPTS START ==========================================
// Всё, что ниже — относится только к странице урока (lesson.html)

// === LESSON PAGE SCRIPTS END ============================================
// === Lesson Page: UI toggles only (no audio logic) ======================
(function () {
  const root = document.querySelector('.player');
  if (!root) return; // не на странице урока

  // Play/Pause (только визуально)
  const playBtn = root.querySelector('.player__play');
  if (playBtn) {
    playBtn.addEventListener('click', () => {
      const isPaused = playBtn.getAttribute('data-state') === 'paused';
      playBtn.setAttribute('data-state', isPaused ? 'playing' : 'paused');
      playBtn.setAttribute('aria-pressed', String(isPaused));
    });
  }

  // Loop toggles (визуально)
  const loopTrack = root.querySelector('.js-loop-track');
  const loopAB = root.querySelector('.js-loop-ab');

  const setFlag = (flag, on) => {
    const cls = flag === 'loop' ? 'player--loop-on' : 'player--ab-on';
    root.classList.toggle(cls, on);
  };

  loopTrack && loopTrack.addEventListener('change', (e) => setFlag('loop', e.target.checked));
  loopAB && loopAB.addEventListener('change', (e) => setFlag('ab', e.target.checked));

  // Speed chips (визуально)
  root.querySelectorAll('.js-speed').forEach(btn => {
    btn.addEventListener('click', () => {
      root.querySelectorAll('.js-speed').forEach(b => {
        b.classList.remove('is-active');
        b.setAttribute('aria-pressed', 'false');
      });
      btn.classList.add('is-active');
      btn.setAttribute('aria-pressed', 'true');
      // тут позже подключим audio.playbackRate = +btn.dataset.speed
    });
  });

  // Прогресс-бар (визуальная реакция по клику/клавишам)
  const progress = root.querySelector('.player__progress');
  const fill = root.querySelector('.player__progress-fill');
  function setProgressByClientX(x) {
    const line = progress.querySelector('.player__progress-line');
    const rect = line.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (x - rect.left) / rect.width));
    fill.style.width = (ratio * 100).toFixed(2) + '%';
    progress.setAttribute('aria-valuenow', Math.round(ratio * 300)); // 5 мин = 300с (плейсхолдер)
  }
  if (progress) {
    progress.addEventListener('click', (e) => setProgressByClientX(e.clientX));
    progress.addEventListener('keydown', (e) => {
      // стрелки ←/→ двигают на 5%
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        const current = parseFloat(fill.style.width || '0');
        const delta = e.key === 'ArrowLeft' ? -5 : 5;
        const next = Math.max(0, Math.min(100, current + delta));
        fill.style.width = next + '%';
        progress.setAttribute('aria-valuenow', Math.round((next / 100) * 300));
      }
    });
  }

  // Вкладки (Конспект / Слова / Задания)
  const tabs = document.querySelectorAll('.lesson-tabs .tab');
  const panes = document.querySelectorAll('.lesson-tabs .tabpane');
  if (tabs.length && panes.length) {
    tabs.forEach((tab, i) => {
      tab.addEventListener('click', () => {
        tabs.forEach(t => {
          t.classList.remove('is-active');
          t.setAttribute('aria-selected', 'false');
        });
        panes.forEach(p => {
          p.classList.remove('is-active');
          p.hidden = true;
        });
        tab.classList.add('is-active');
        tab.setAttribute('aria-selected', 'true');
        panes[i].classList.add('is-active');
        panes[i].hidden = false;
      });
    });
  }
})();
// === Header burger (универсально для всех страниц) ======================
(() => {
  const burger = document.getElementById('burger');
  const nav = document.getElementById('nav');
  if (!burger || !nav) return;

  burger.addEventListener('click', () => {
    const open = nav.classList.toggle('is-open');
    burger.classList.toggle('is-open', open);
    burger.setAttribute('aria-expanded', String(open));
  });
})();
// === Header burger (универсально) =======================================
(() => {
  const burger = document.getElementById('burger');
  const nav = document.getElementById('nav');
  if (!burger || !nav) return;
  burger.addEventListener('click', () => {
    const open = nav.classList.toggle('is-open');
    burger.classList.toggle('is-open', open);
    burger.setAttribute('aria-expanded', String(open));
  });
})();

// === Search page: визуальные фильтры/пагинация ==========================
(() => {
  if (!document.body.classList.contains('search-page')) return;

  // Чипы навыков
  document.querySelectorAll('.js-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('.js-chip').forEach(c => c.classList.remove('is-active'));
      chip.classList.add('is-active');
    });
  });

  // Кнопки пагинации — только визуал
  document.querySelectorAll('.pagination .page-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      if (btn.classList.contains('is-disabled')) return;
      document.querySelectorAll('.pagination .page-btn').forEach(b => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      e.preventDefault();
    });
  });

  // Кнопка «Найти» — показать «пустое состояние» для демо
  const empty = document.querySelector('.results .empty');
  const grid = document.querySelector('.results .grid');
  const searchBtn = document.querySelector('.search-btn');
  const input = document.querySelector('.search-input');
  searchBtn?.addEventListener('click', () => {
    const q = (input?.value || '').trim();
    const showEmpty = q && q.length > 0 && q.startsWith('zzz'); // демо-триггер
    if (empty && grid) {
      empty.hidden = !showEmpty;
      grid.style.display = showEmpty ? 'none' : 'grid';
    }
  });
})();
// === Pricing page: пересчёт цены по сроку ================================
(() => {
  if (!document.body.classList.contains('pricing-page')) return;

  // Бейзовые цены (пример; можно заменить потом на реальные)
  const base = {
    custom: { 0.25: 39, 1: 89, 3: 159, 6: 219, 12: 349 },
    premium:{ 1: 119, 3: 179, 6: 219, 12: 249 },   // выгоднее за год
    last:   { 0.25: 49, 1: 79, 3: 129 }
  };

  document.querySelectorAll('.js-term').forEach(sel => {
    sel.addEventListener('change', () => {
      const plan = sel.dataset.plan;
      const months = sel.value;
      const priceEl = document.querySelector(`.js-price[data-plan="${plan}"]`);
      if (!priceEl || !base[plan]) return;

      const map = base[plan];
      // если нет точного значения — берём ближайшее большее/меньшее
      let val = map[months];
      if (val == null) {
        const keys = Object.keys(map).map(Number).sort((a,b)=>a-b);
        const found = keys.find(k => k >= Number(months)) ?? keys[keys.length-1];
        val = map[found];
      }
      priceEl.textContent = String(val);
      priceEl.setAttribute('data-months', months);
    });
  });
})();
// === Support page logic ===================================================
(() => {
  if (!document.body.classList.contains('support-page')) return;

  // Готовые ответы (демо-контент)
  const REPLIES = {
    payment: `
      <p>Здравствуйте! Оплату можно внести банковской картой или через PayPal.
      Доступ открывается автоматически в течение 1–2 минут.</p>
      <p>Если платёж не прошёл — проверьте лимиты банка или попробуйте другой способ.
      При повторяющейся ошибке напишите на <a href="mailto:Harris.qasim89@gmail.com">Harris.qasim89@gmail.com</a>.</p>
    `,
    account: `
      <p>Если не получается войти, используйте ссылку «Забыли пароль?».
      Письмо придёт на email, указанный при регистрации.</p>
      <p>Нет письма? Проверьте «Спам» или свяжитесь с нами:
      <a href="mailto:Harris.qasim89@gmail.com">Harris.qasim89@gmail.com</a>.</p>
    `,
    lessons: `
      <p>Доступ к урокам зависит от вашего плана. Уровни B2–C1 доступны в планах Custom и Premium.</p>
      <p>Перезайдите в аккаунт после оплаты. Если уроки всё ещё недоступны — напишите нам.</p>
    `,
    test: `
      <p>Диагностический тест включает вопросы по всем четырём навыкам и таймер.
      Результат и рекомендации появятся сразу после завершения.</p>
    `,
    refund: `
      <p>Возврат возможен в течение 7 дней при отсутствии существенного прогресса.
      Создайте запрос по email: <a href="mailto:Harris.qasim89@gmail.com">Harris.qasim89@gmail.com</a>.</p>
    `
  };

  // Подстановка текста по выбору
  const sel = document.querySelector('.js-support-select');
  const box = document.querySelector('.js-reply');
  const render = key => { if (box) box.innerHTML = REPLIES[key] || REPLIES.payment; };
  sel?.addEventListener('change', e => render(e.target.value));
  render(sel?.value || 'payment');

  // Аккордеон FAQ
  document.querySelectorAll('.acc__btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const li = btn.closest('.acc');
      li?.classList.toggle('is-open');
    });
  });
})();
// === Blog listing: chips + search =======================================
(() => {
  if (!document.body.classList.contains('blog-page')) return;

  const chips = document.querySelectorAll('.js-blog-chip');
  const search = document.querySelector('.blog-search');
  const posts = [...document.querySelectorAll('.post')];

  let activeCat = 'all';
  const apply = () => {
    const q = (search?.value || '').toLowerCase().trim();
    posts.forEach(p => {
      const okCat = activeCat === 'all' || p.dataset.cat === activeCat;
      const txt = p.innerText.toLowerCase();
      const okQ = !q || txt.includes(q);
      p.style.display = (okCat && okQ) ? '' : 'none';
    });
  };

  chips.forEach(c => c.addEventListener('click', () => {
    chips.forEach(x => x.classList.remove('is-active'));
    c.classList.add('is-active');
    activeCat = c.dataset.cat || 'all';
    apply();
  }));
  search?.addEventListener('input', apply);
  apply();
})();

// === Blog article: build TOC from h2/h3 =================================
(() => {
  if (!document.body.classList.contains('blog-article')) return;
  const toc = document.querySelector('.js-toc');
  const area = document.querySelector('.article__body');
  if (!toc || !area) return;

  const heads = area.querySelectorAll('h2, h3');
  heads.forEach((h, i) => {
    if (!h.id) h.id = 'h-' + (i+1);
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = '#'+h.id;
    a.textContent = h.textContent;
    a.style.textDecoration = 'none';
    a.style.color = '#334155';
    li.appendChild(a);
    if (h.tagName === 'H3') li.style.marginLeft = '12px';
    toc.appendChild(li);
  });
})();
/* ===== AUTH MOCK (replace with backend later) ========================= */
const auth = {
  key: 'edu_user',
  get() {
    try { return JSON.parse(localStorage.getItem(this.key) || 'null'); }
    catch { return null; }
  },
  set(user) { localStorage.setItem(this.key, JSON.stringify(user)); },
  clear() { localStorage.removeItem(this.key); }
};

// Шапка: если есть пользователь — показываем мини-меню
(function mountHeaderUser(){
  const user = auth.get();
  const nav = document.querySelector('.nav');
  if (!nav) return;

  const cta = nav.querySelector('.nav__cta');
  // не ломаем твою текущую верстку: просто добавим справа мини-меню
  let existing = document.querySelector('.nav-user');
  if (existing) existing.remove();

  if (user) {
    cta && (cta.style.display = 'none');
    const wrap = document.createElement('div');
    wrap.className = 'nav-user';
    wrap.style.display='flex'; wrap.style.alignItems='center'; wrap.style.gap='8px';

    const avatar = document.createElement('button');
    avatar.className = 'nav-user__btn';
    avatar.setAttribute('aria-label','Аккаунт');
    Object.assign(avatar.style,{width:'34px',height:'34px',borderRadius:'50%',border:'1px solid #e2e8f0',background:'#fff',cursor:'pointer'});
    avatar.textContent = (user.name?.[0] || user.email?.[0] || 'U').toUpperCase();

    const menu = document.createElement('div');
    menu.className='nav-user__menu';
    Object.assign(menu.style,{display:'none',position:'absolute',right:'0',top:'100%',background:'#fff',border:'1px solid #e2e8f0',borderRadius:'10px',boxShadow:'0 8px 22px rgba(15,23,42,.12)'});
    menu.innerHTML = `
      <a href="./account.html" style="display:block;padding:10px 12px;text-decoration:none;color:#0f172a;">Личный кабинет</a>
      <a href="./progress.html" style="display:block;padding:10px 12px;text-decoration:none;color:#0f172a;border-top:1px solid #eef2f6;">Прогресс</a>
      <button id="navLogout" style="display:block;padding:10px 12px;width:100%;text-align:left;border:0;background:#fff;border-top:1px solid #eef2f6;cursor:pointer;">Выйти</button>
    `;

    const box = document.createElement('div');
    box.style.position='relative';
    box.appendChild(avatar); box.appendChild(menu);
    wrap.appendChild(document.createTextNode(user.name || user.email));
    wrap.appendChild(box);

    nav.appendChild(wrap);

    avatar.addEventListener('click', ()=>{
      menu.style.display = (menu.style.display==='block') ? 'none' : 'block';
    });
    document.addEventListener('click', (e)=>{
      if (!box.contains(e.target)) menu.style.display='none';
    });
    menu.querySelector('#navLogout').addEventListener('click', ()=>{
      auth.clear(); location.href = './index.html';
    });
  } else {
    cta && (cta.style.display = '');
  }
})();

// Логин
(function loginPage(){
  const form = document.getElementById('loginForm');
  if (!form) return;

  // показать/скрыть пароль
  form.querySelector('.passshow')?.addEventListener('click', ()=>{
    const input = form.querySelector('input[name="password"]');
    input.type = input.type === 'password' ? 'text' : 'password';
  });

  form.addEventListener('submit', (e)=>{
    e.preventDefault();
    const email = form.email.value.trim();
    const password = form.password.value;
    if (!email || password.length < 6) return alert('Проверьте email и пароль (мин. 6 символов).');

    // mock: принимаем любой email/пароль
    const user = { email, name: email.split('@')[0] };
    auth.set(user);
    location.href = './account.html';
  });

  // соцкнопка (заглушка)
  form.querySelector('[data-social="google"]')?.addEventListener('click', ()=>{
    const user = { email: 'google_user@example.com', name: 'Google User' };
    auth.set(user);
    location.href = './account.html';
  });
})();

// Регистрация
(function registerPage(){
  const form = document.getElementById('registerForm');
  if (!form) return;

  form.querySelector('.passshow')?.addEventListener('click', ()=>{
    const input = form.querySelector('input[name="password"]');
    input.type = input.type === 'password' ? 'text' : 'password';
  });

  form.addEventListener('submit', (e)=>{
    e.preventDefault();
    const name = form.name.value.trim();
    const email = form.email.value.trim();
    const password = form.password.value;
    const agree = form.agree.checked;

    if (!name || !email || password.length < 6 || !agree)
      return alert('Заполните все поля. Пароль не короче 6. Подтвердите согласие.');

    // mock: “создали” пользователя
    auth.set({ name, email });
    location.href = './account.html';
  });

  form.querySelector('[data-social="google"]')?.addEventListener('click', ()=>{
    auth.set({ name:'Google User', email:'google_user@example.com' });
    location.href = './account.html';
  });
})();

// Account page
(function accountPage(){
  if (!document.body.classList.contains('account-page')) return;
  const user = auth.get();
  if (!user) { location.href='./login.html'; return; }
  document.getElementById('accName').textContent = user.name || '—';
  document.getElementById('accEmail').textContent = user.email || '—';
  document.getElementById('logoutBtn')?.addEventListener('click', ()=>{ auth.clear(); location.href='./index.html'; });
})();
/* ===== Account: tabs + mock data ===================================== */
(function accountTabs(){
  if (!document.body.classList.contains('account-page')) return;

  const user = auth.get();
  if (!user) { location.href = './login.html'; return; }

  // === Навигация по вкладкам
  document.querySelectorAll('.acc-tab').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      document.querySelectorAll('.acc-tab').forEach(b=>b.classList.remove('is-active'));
      document.querySelectorAll('.acc-panel').forEach(p=>p.classList.remove('is-active'));
      btn.classList.add('is-active');
      document.getElementById('tab-'+btn.dataset.tab).classList.add('is-active');
    });
  });

  // === Профиль
const nameInp = document.getElementById('accName');
const emailEl = document.getElementById('accEmail');
const avatar = document.getElementById('accAvatar');

nameInp.value = user.name || '';
emailEl.textContent = user.email || '—';

// рисуем аватар (картинка или первая буква)
function renderAvatar(u){
  avatar.innerHTML = '';
  if (u.avatar){
    const img = new Image();
    img.src = u.avatar;
    img.alt = 'avatar';
    img.style.width = '100%';
    img.style.height = '100%';
    img.style.objectFit = 'cover';
    img.style.borderRadius = '50%';
    avatar.appendChild(img);
  } else {
    avatar.textContent = (u.name?.[0] || u.email?.[0] || 'U').toUpperCase();
  }
}
renderAvatar(user);

// скрытый input для выбора файла (создаём, если нет)
let fileInput = document.getElementById('accAvatarInput');
if (!fileInput) {
  fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.id = 'accAvatarInput';
  fileInput.accept = 'image/*';
  // не display:none, а уводим за экран — надёжнее для некоторых браузеров
  fileInput.style.position = 'fixed';
  fileInput.style.left = '-9999px';
  document.body.appendChild(fileInput);
}

// клик по кругу -> открыть выбор файла
avatar.addEventListener('click', () => fileInput.click());

// после выбора файла сохраняем как dataURL и перерисовываем
fileInput.addEventListener('change', e => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const updated = { ...auth.get(), avatar: reader.result };
    auth.set(updated);
    renderAvatar(updated);
  };
  reader.readAsDataURL(file);
});

// сохранить имя
document.getElementById('saveProfile')?.addEventListener('click', ()=>{
  const n = nameInp.value.trim();
  auth.set({ ...user, name: n || user.name });
  alert('Профиль сохранён');
  location.reload();
});

// выход
document.getElementById('logoutBtn')?.addEventListener('click', ()=>{
  auth.clear();
  location.href = './index.html';
});


  // === Прогресс (mock, можно заменить API)
  const prog = JSON.parse(localStorage.getItem('edu_progress') || '{"score":87,"done":42,"days":12,"skills":{"r":76,"l":64,"s":58,"w":62}}');
  document.getElementById('pScore').textContent = prog.score;
  document.getElementById('pDone').textContent = prog.done;
  document.getElementById('pDays').textContent = prog.days;
  const setBar = (id,val)=>{ document.getElementById('bar'+id).style.width = val+'%'; document.getElementById('txt'+id).textContent = val+'%'; };
  setBar('R', prog.skills.r); setBar('L', prog.skills.l); setBar('S', prog.skills.s); setBar('W', prog.skills.w);

  // === Подписки (mock)
  const plan = JSON.parse(localStorage.getItem('edu_plan') || 'null');
  const planBox = document.getElementById('planBox');
  const renderPlan = p => {
    if (!p) { planBox.textContent = 'Здесь появится ваша подписка после покупки.'; return; }
    planBox.innerHTML = `<b>${p.name}</b> • до ${p.until} • статус: <span style="color:${p.active?'#16a34a':'#ef4444'}">${p.active?'активна':'не активна'}</span>`;
  };
  renderPlan(plan);

  document.getElementById('startTrial')?.addEventListener('click', ()=>{
    const d = new Date(); d.setMonth(d.getMonth()+1);
    const mock = { name:'Trial (1 месяц)', until: d.toLocaleDateString(), active:true };
    localStorage.setItem('edu_plan', JSON.stringify(mock));
    renderPlan(mock);
  });

  document.getElementById('applyCoupon')?.addEventListener('click', ()=>{
    const code = (document.getElementById('coupon').value || '').trim().toUpperCase();
    const msg = document.getElementById('couponMsg');
    if (code === 'EDU10'){
      msg.textContent = 'Купон применён: скидка 10% будет видна на странице оплаты.';
      msg.style.color = '#16a34a';
    } else {
      msg.textContent = 'Купон не найден.';
      msg.style.color = '#ef4444';
    }
  });
})();
/* ===== Account: extra tabs ============================================ */
(function accountExtras(){
  if (!document.body.classList.contains('account-page')) return;

  // ===== КУРСЫ (mock data)
  const COURSES_KEY = 'edu_courses';
  let courses = JSON.parse(localStorage.getItem(COURSES_KEY) || '[]');
  if (courses.length === 0) {
    courses = [
      { id:'c1', title:'TOEFL Reading Plan', status:'progress', done:7, total:20, skill:'Reading' },
      { id:'c2', title:'Listening Mini-Drills', status:'not', done:0, total:12, skill:'Listening' },
      { id:'c3', title:'Speaking Templates', status:'done', done:12, total:12, skill:'Speaking' },
      { id:'c4', title:'Writing Task 1/2', status:'progress', done:4, total:10, skill:'Writing' },
    ];
    localStorage.setItem(COURSES_KEY, JSON.stringify(courses));
  }
  const courseList = document.getElementById('courseList');
  const courseFilter = document.getElementById('courseFilter');
  function renderCourses(){
    if (!courseList) return;
    const f = courseFilter?.value || 'all';
    courseList.innerHTML = '';
    courses
      .filter(c => f==='all' ? true : c.status===f)
      .forEach(c => {
        const li = document.createElement('li');
        li.className = 'course-item';
        li.innerHTML = `
          <div>
            <div class="h5">${c.title}</div>
            <div class="course-meta">
              <span class="badge badge--blue">${c.skill}</span>
              <span class="badge badge--gray">${c.done}/${c.total}</span>
            </div>
          </div>
          <div>
            ${c.status==='done'
              ? '<span class="badge badge--green">Завершено</span>'
              : c.status==='progress'
                ? '<a class="btn btn--primary" href="./lesson.html">Продолжить</a>'
                : '<a class="btn btn--ghost" href="./lesson.html">Начать</a>'
            }
          </div>
        `;
        courseList.appendChild(li);
      });
  }
  courseFilter?.addEventListener('change', renderCourses);
  renderCourses();

  // ===== НАСТРОЙКИ
  const SETTINGS_KEY = 'edu_settings';
  const st = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
  const user = auth.get();

  const stName = document.getElementById('stName');
  const stEmail = document.getElementById('stEmail');
  const stLang = document.getElementById('stLang');
  const stTz   = document.getElementById('stTz');
  const stN1   = document.getElementById('stN1');
  const stN2   = document.getElementById('stN2');
  const stPwd1 = document.getElementById('stPwd1');
  const stPwd2 = document.getElementById('stPwd2');

  if (stName) stName.value = user?.name || '';
  if (stEmail) stEmail.value = user?.email || '';
  if (stLang) stLang.value = st.lang || 'ru';
  if (stTz)   stTz.value   = st.tz   || 'Asia/Dushanbe';
  if (stN1)   stN1.checked = st.n1 ?? true;
  if (stN2)   stN2.checked = st.n2 ?? true;

  document.getElementById('stSave')?.addEventListener('click', ()=>{
    // обновим имя/email в "аккаунте"
    const name = stName?.value.trim() || user.name;
    const email= stEmail?.value.trim() || user.email;
    if (stPwd1?.value || stPwd2?.value) {
      if ((stPwd1.value || '').length < 6 || stPwd1.value !== stPwd2.value) {
        alert('Пароль: минимум 6 символов, поля должны совпадать.');
        return;
      }
      // демо: просто сохраняем флаг
      st.pwdChangedAt = new Date().toISOString();
    }
    auth.set({ ...user, name, email });

    // сохранить остальные настройки
    const next = {
      lang: stLang?.value || 'ru',
      tz:   stTz?.value   || 'Asia/Dushanbe',
      n1:   !!stN1?.checked,
      n2:   !!stN2?.checked,
      pwdChangedAt: st.pwdChangedAt || null
    };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    alert('Настройки сохранены');
    location.reload();
  });

  // ===== БЕЗОПАСНОСТЬ
  const SEC_KEY = 'edu_security';
  const sec = JSON.parse(localStorage.getItem(SEC_KEY) || '{"twofa":false,"codes":[]}');

  const sec2fa = document.getElementById('sec2fa');
  const sessionsEl = document.getElementById('sessions');
  const secCodesHint = document.getElementById('secCodesHint');

  if (sec2fa) sec2fa.checked = !!sec.twofa;

  function renderSessions(){
    if (!sessionsEl) return;
    const sessions = JSON.parse(localStorage.getItem('edu_sessions') || '[]');
    if (sessions.length === 0) {
      // создадим одну текущую
      const cur = { id: 'cur', agent: navigator.userAgent.slice(0,40)+'…', ip: '127.0.0.1', last: new Date().toLocaleString() };
      localStorage.setItem('edu_sessions', JSON.stringify([cur]));
      sessions.push(cur);
    }
    sessionsEl.innerHTML = '';
    sessions.forEach(s=>{
      const li = document.createElement('li');
      li.className = 'session';
      li.innerHTML = `<div><b>${s.agent}</b><div class="muted small">IP ${s.ip} • ${s.last}</div></div>
                      <button class="btn btn--ghost" data-kill="${s.id}">Завершить</button>`;
      sessionsEl.appendChild(li);
    });
    sessionsEl.querySelectorAll('[data-kill]').forEach(btn=>{
      btn.addEventListener('click', ()=>{
        const id = btn.getAttribute('data-kill');
        const next = JSON.parse(localStorage.getItem('edu_sessions') || '[]').filter(x=>x.id!==id);
        localStorage.setItem('edu_sessions', JSON.stringify(next));
        renderSessions();
      });
    });
  }
  renderSessions();

  document.getElementById('secLogoutAll')?.addEventListener('click', ()=>{
    localStorage.setItem('edu_sessions','[]');
    renderSessions();
    alert('Все сессии завершены (демо).');
  });

  document.getElementById('secGenCodes')?.addEventListener('click', ()=>{
    // 5 кодов по 8 символов (демо)
    const codes = Array.from({length:5},()=>Math.random().toString(36).slice(2,10).toUpperCase());
    sec.codes = codes;
    localStorage.setItem(SEC_KEY, JSON.stringify(sec));
    secCodesHint.textContent = 'Коды: ' + codes.join(', ');
  });

  sec2fa?.addEventListener('change', ()=>{
    sec.twofa = !!sec2fa.checked;
    localStorage.setItem(SEC_KEY, JSON.stringify(sec));
  });

  // ===== ПОДДЕРЖКА (тихеты)
  const TICKETS_KEY = 'edu_tickets';
  const supSubject = document.getElementById('supSubject');
  const supType    = document.getElementById('supType');
  const supText    = document.getElementById('supText');
  const supList    = document.getElementById('supList');

  function renderTickets(){
    if (!supList) return;
    const list = JSON.parse(localStorage.getItem(TICKETS_KEY) || '[]');
    supList.innerHTML = '';
    list.slice().reverse().forEach(t=>{
      const li = document.createElement('li');
      li.className = 'ticket';
      li.innerHTML = `<div><b>${t.subject}</b><div class="muted small">${t.type} • ${t.date}</div><div>${t.text}</div></div>
                      <small>${t.status}</small>`;
      supList.appendChild(li);
    });
  }
  renderTickets();

  document.getElementById('supSend')?.addEventListener('click', ()=>{
    const subject = supSubject?.value.trim();
    const text    = supText?.value.trim();
    const type    = supType?.value || 'question';
    if (!subject || !text) return alert('Заполните тему и описание.');
    const t = { subject, text, type, status:'новое', date:new Date().toLocaleString() };
    const arr = JSON.parse(localStorage.getItem(TICKETS_KEY) || '[]');
    arr.push(t); localStorage.setItem(TICKETS_KEY, JSON.stringify(arr));
    supSubject.value=''; supText.value='';
    renderTickets();
    alert('Обращение отправлено (демо). Мы свяжемся по email.');
  });
})();
