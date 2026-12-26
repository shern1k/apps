/* ОЧКИ, УРОВНИ, РЕЙТИНГ С ДРУЗЬЯМИ И ПОДПИСКА: общее для «Горизонта» и «Акме».
   Рейтинг работает без сервера: друзья присылают друг другу коды с результатом */
window.Plus = (() => {
  const C = window.CONFIG || {}, P = { on: false, days: 3, month: 10, year: 60, ...C.PAY };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pl = (n, a, b, c) => n % 10 === 1 && n % 100 !== 11 ? a : n % 10 > 1 && n % 10 < 5 && (n % 100 < 12 || n % 100 > 14) ? b : c;
  const ptsW = n => `${n} ${pl(n, 'очко', 'очка', 'очков')}`, dayW = n => `${n} ${pl(n, 'день', 'дня', 'дней')}`;

  /* ---------- очки: чем труднее упражнение, тем больше. В сложном режиме вдвое больше ---------- */
  const PTS = { squat: 10, jump: 12, star: 12, chair: 14, situp: 15, plank: 15, lunge: 18, sideplank: 18, push: 20, burpee: 30 };
  /* без камеры (бег на месте, растяжка) проверить нельзя, поэтому очков мало */
  const pts = (x, hard) => x.pt || (PTS[x.cv] || 5) * (hard ? 2 : 1);
  /* своё число повторов или секунд. Минуты и очки растут вместе с ним, но не больше 60 минут за раз.
     Меньше обычного подхода: время даём, а в норму дня не засчитываем, иначе серию можно держать одним приседанием */
  const RANGE = x => x.reps ? [3, 100] : [15, 300];
  function own(x, n, hard) {
    const base = x.reps || x.sec, k = n / base;
    return { ...x, [x.reps ? 'reps' : 'sec']: n, min: Math.min(60, Math.max(1, Math.floor(x.min * k))), pt: Math.max(1, Math.round(pts(x, hard) * k)), short: n < base, own: n };
  }

  /* ---------- уровни: до уровня n нужно 25·n·(n−1) очков: 50, 150, 300, 500… ---------- */
  function level(t) {
    const n = Math.max(1, Math.floor((1 + Math.sqrt(1 + 4 * Math.max(0, t) / 25)) / 2)), at = k => 25 * k * (k - 1);
    return { n, left: at(n + 1) - t, p: (t - at(n)) / (at(n + 1) - at(n)) };
  }
  const levelHTML = t => { const l = level(t); return `<div class="lv"><div><b>Уровень ${l.n}</b><span>До ${l.n + 1}-го ещё ${ptsW(l.left)}</span></div><div class="prog"><i style="width:${Math.round(l.p * 100)}%"></i></div></div>`; };

  /* ---------- неделя с понедельника, по часам телефона ---------- */
  const week = () => { const d = new Date(); return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5 + 3) / 7); };
  const weekPts = S => S.wk === week() ? S.wp : 0;
  const add = (S, n) => { S.wp = weekPts(S) + n; S.wk = week(); return n; };

  /* ---------- код с результатом ---------- */
  const NAMES = { time: 'Горизонт', disc: 'Акме' };
  const sum = s => { let h = 7; for (const c of s) h = (h * 31 + c.codePointAt(0)) % 99991; return h; };
  const tidy = s => String(s).replace(/[^\p{L}\p{N}_. -]/gu, '').trim().slice(0, 20);
  /* друг хранится строкой: имя|всего|за неделю|серия|приложение|неделя */
  const pack = (app, S, me) => { const s = [tidy(me.name), me.total, weekPts(S), me.streak, app, week()].join('|'); return 'RT1-' + btoa(String.fromCharCode(...new TextEncoder().encode(s + '|' + sum(s)))).replace(/=+$/, ''); };
  const read = s => { const [name, total, wp, streak, app, wk] = s.split('|'); return { name, total: +total, wp: +wp, streak: +streak, app, wk: +wk }; };
  function unpack(text) {
    const m = /RT1-([A-Za-z0-9+/]+)/.exec(String(text)); if (!m) return null;
    try {
      const s = new TextDecoder().decode(Uint8Array.from(atob(m[1]), c => c.charCodeAt(0))), k = s.lastIndexOf('|'), body = s.slice(0, k);
      if (+s.slice(k + 1) !== sum(body) || body.split('|').length !== 6) return null;
      const f = read(body), num = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;
      return tidy(f.name) === f.name && f.name && NAMES[f.app] && num(f.total, 1e7) && num(f.wp, f.total) && num(f.streak, 9999) && num(f.wk, week() + 1) ? { ...f, raw: body } : null;
    } catch (e) { return null; }
  }

  /* ---------- подписка. Пока оплата не подключена, приложение бесплатное и ничего не закрывает ---------- */
  const live = () => !!(P.on && window.Native && window.Native.buy);
  const paid = () => { try { return !!window.Native.paid(); } catch (e) { return false; } };
  /* начало бесплатных дней помнит и аккаунт, и телефон: берём самое раннее */
  function since(S) {
    let t = 0; try { t = +localStorage.getItem('since') || 0; } catch (e) {}
    const now = Date.now(), v = Math.min(...[S.since, t, now].filter(x => x > 0));
    if (S.since !== v) S.since = v; if (t !== v) try { localStorage.setItem('since', v); } catch (e) {}
    return v;
  }
  const free = S => live() ? Math.max(0, Math.ceil((since(S) + P.days * 864e5 - Date.now()) / 864e5)) : P.days;
  const over = S => live() && !paid() && !free(S);

  /* ---------- экраны. x: app, S(), me(), show(html), btn(текст, действие, значение, главная), h, err, save(), minor() ---------- */
  function screens(x) {
    const h = t => `<${x.h}>${t}</${x.h}>`, err = `<div class="err" id="${x.err}" role="status"></div>`, el = i => document.getElementById(i);
    const say = (t, good) => { const e = el(x.err); if (e) { e.style.color = good ? 'inherit' : ''; e.textContent = t; } };
    let plan = 'month';

    function rows() {
      const S = x.S(), me = x.me(), now = week();
      return [{ ...me, name: tidy(me.name), wp: weekPts(S), wk: now, app: x.app, my: true }, ...(S.fr || []).map((s, i) => ({ ...read(s), i }))]
        .map(f => ({ ...f, old: f.wk !== now, w: f.wk === now ? f.wp : 0 })).sort((a, b) => b.w - a.w || a.old - b.old || b.total - a.total);
    }
    const table = () => `<div class="rt" role="list">${rows().map((f, k) => `<div role="listitem" class="${f.my ? 'my' : ''}"><i>${k + 1}</i><span><b>${esc(f.name)}${f.my ? ' (ты)' : ''}</b>Уровень ${level(f.total).n}, ${f.old ? 'ждём новый код' : 'серия ' + dayW(f.streak)}</span><em>${f.old ? '–' : f.w}</em>${f.my ? '' : `<button type="button" data-a="rtDel" data-v="${f.i}" aria-label="Убрать ${esc(f.name)}">×</button>`}</div>`).join('')}</div>`;

    /* сколько минут и очков даст своё число: пересчитывается, пока человек пишет */
    const unit = e => e.reps ? 'раз' : 'секунд', good = (e, n) => { const [a, b] = RANGE(e); return Number.isInteger(n) && n >= a && n <= b; };
    function count() {
      const e = x.ex(), n = +el('owN').value, [a, b] = RANGE(e), T = el('owT'), ok = good(e, n);
      T.parentNode.classList.toggle('no', !ok);
      if (!ok) { T.textContent = `От ${a} до ${b} ${e.reps ? 'раз' : 'секунд'}`; el('owS').textContent = ''; return; }
      const o = own(e, n, x.S().hard);
      T.textContent = `+${o.min} мин и ${ptsW(o.pt)}`;
      el('owS').textContent = o.short ? `В норму дня не пойдёт: для неё нужно не меньше ${e.reps || e.sec}.` : o.min === 60 ? 'Больше 60 минут за один подход не даём.' : n >= (e.reps || e.sec) * 4 ? 'Это много. Если станет больно или закружится голова, остановись.' : '';
    }
    document.addEventListener('input', e => { if (e.target.id === 'owN') { say(''); count(); } });

    const A = {
      own() {
        const e = x.ex(), base = e.reps || e.sec, [a, b] = RANGE(e), list = [...new Set([.5, 1, 2, 3].map(k => e.reps ? Math.round(base * k) : Math.round(base * k / 5) * 5))].filter(n => n >= a && n <= b);
        x.show(`${h(e.n)}<label class="f">${e.reps ? 'Сколько раз сделаешь?' : 'Сколько секунд продержишься?'}<input id="owN" type="number" inputmode="numeric" min="${a}" max="${b}" autocomplete="off" value="${x.now() || base}"></label>
          <div class="owq">${list.map(n => `<button type="button" data-a="owSet" data-v="${n}">${n}</button>`).join('')}</div>
          <div class="ow"><b id="owT" role="status"></b><span id="owS"></span></div>${err}${x.btn('Готово', 'owOk', null, 1)}${x.btn('Назад', 'owNo')}`);
        count();
      },
      owSet(v) { el('owN').value = v; say(''); count(); },
      owOk() { const n = +el('owN').value; good(x.ex(), n) ? x.go(n) : say(`Напиши число от ${RANGE(x.ex()).join(' до ')}.`); },
      owNo() { x.go(x.now()); },
      rate() {
        const n = (x.S().fr || []).length;
        x.show(`${h('Рейтинг недели')}<p>Кто набрал больше очков с понедельника. На новой неделе все начинают с нуля.</p>${levelHTML(x.me().total)}${table()}
          <p class="note">${n ? 'Результат друга обновится, когда он пришлёт новый код.' : 'Пока здесь только ты. Отправь другу свой код, а он пусть пришлёт свой.'}</p>
          ${x.btn('Отправить мой результат', 'rtMy', null, 1)}${x.btn('Добавить друга', 'rtAdd')}${x.btn('Закрыть', 'close')}`);
      },
      rtMy() {
        const me = x.me(), site = C.SITE_URL ? ` Приложение: ${C.SITE_URL}${x.app === 'disc' ? 'disciplina/' : ''}` : '';
        const t = `Мой результат в «${x.app === 'time' ? 'Горизонте' : 'Акме'}»: уровень ${level(me.total).n}, за неделю ${ptsW(weekPts(x.S()))}. Догоняй! Код для рейтинга: ${pack(x.app, x.S(), me)}${site}`;
        const can = !!(window.Native && window.Native.share) || !!navigator.share;
        x.show(`${h('Вызови друга')}<p>Отправь ему это сообщение. Он вставит его в свой рейтинг и увидит твоё место.</p>
          <label class="f">Сообщение<input id="rtT" data-n readonly value="${esc(t)}"></label><p class="note">В коде только юзернейм, очки, уровень и серия. Почты и возраста в нём нет.</p>${err}
          ${can ? x.btn('Отправить', 'rtSend', null, 1) : ''}${x.btn('Скопировать', 'rtCopy', null, can ? 0 : 1)}${x.btn('Назад', 'rate')}`);
      },
      async rtSend() {
        const t = el('rtT').value;
        try { window.Native && window.Native.share ? window.Native.share(t) : await navigator.share({ text: t }); } catch (e) { if (e.name !== 'AbortError') A.rtCopy(); }
      },
      async rtCopy() { const ok = await window.Account.copy(el('rtT')); say(ok ? 'Скопировано. Теперь отправь другу.' : 'Нажми на текст и удерживай, потом выбери «Копировать».', ok); },
      rtAdd() {
        x.show(`${h('Добавить друга')}<p>Попроси друга открыть рейтинг и нажать «Отправить мой результат». Потом вставь его сообщение сюда целиком.</p>
          <label class="f">Сообщение или код друга<input id="rtI" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="RT1-…"></label>${err}
          ${x.btn('Добавить', 'rtOk', null, 1)}${x.btn('Назад', 'rate')}`);
      },
      rtOk() {
        const S = x.S(), f = unpack(el('rtI').value);
        if (!f) return say('Код не подошёл. Скопируй сообщение друга целиком.');
        if (f.name === tidy(x.me().name) && f.app === x.app) return say('Это твой код. Нужен код друга.');
        const key = s => { const r = read(s); return r.name + r.app; }, was = (S.fr || []).find(s => key(s) === f.name + f.app);
        /* старый код не должен затирать новый */
        if (was && read(was).total > f.total) return say('У тебя уже есть результат новее.');
        const rest = (S.fr || []).filter(s => s !== was); if (rest.length >= 50) return say('В рейтинге может быть не больше 50 друзей.');
        S.fr = [...rest, f.raw]; x.save(); A.rate();
      },
      rtDel(v, b) {
        if (!b.dataset.s) { b.dataset.s = 1; b.textContent = 'Убрать?'; return; }
        const S = x.S(); S.fr = S.fr.filter((_, i) => i !== +v); x.save(); A.rate();
      },
      /* почему можно давать разрешения. Здесь только то, что правда и что можно проверить самому */
      safe(v) {
        const row = (a, b) => `<div class="tg" style="cursor:default"><div><b>${a}</b><span>${b}</span></div></div>`, code = C.CODE_URL;
        x.show(`${h('Почему это безопасно')}<p><b>Вирусов здесь нет.</b> Но верить на слово не нужно. Вот что приложение делает и как это проверить.</p>
          ${row('Видит только название приложения', 'Первое разрешение говорит замку: «открыт TikTok». Что ты там смотришь и пишешь, он не видит.')}
          ${row('Показывает свой экран', 'Второе разрешение нужно, чтобы закрыть TikTok экраном замка. Больше ни для чего.')}
          ${row('Личное недоступно', 'Сообщения, контакты, фото, файлы и место приложение не просит, а без разрешения Android их не даёт. Проверь сам: карточка приложения → «Разрешения».')}
          ${row('Ничего не отправляет', 'Какие приложения ты открываешь и видео с камеры остаются на телефоне.')}
          ${row('Выключается за минуту', 'Там же, где включал. Или просто удали приложение, и замок исчезнет.')}
          ${row('Телефон проверяет сам', 'Не выключай Google Play Защиту. Она проверяет все приложения, и наше тоже.')}
          ${code ? `<p class="note">Код открыт, посмотреть его может любой: <a href="${code}" target="_blank" rel="noopener">${code.replace('https://', '')}</a></p>` : ''}
          ${v ? x.btn('Понятно', v, null, 1) : x.btn('Понятно', 'close', null, 1)}`);
      },
      pay() {
        const S = x.S(), on = live(), n = free(S), done = on && paid(), year = P.month * 12, save = Math.round((1 - P.year / year) * 100);
        const card = (k, t, price, d) => `<button type="button" class="pn" data-a="payPick" data-v="${k}" aria-pressed="${plan === k}"><span><b>${t}</b>${d}</span><em>$${price}</em></button>`;
        if (done) return x.show(`${h('Подписка включена')}<p>Спасибо! Изменить или отменить её можно в Google Play, раздел «Платежи и подписки».</p>${x.btn('Отлично', 'close', null, 1)}`);
        x.show(`${h(on && !n ? 'Бесплатные дни закончились' : 'Подписка')}<p>${on ? n ? `Бесплатно ещё ${dayW(n)}. Карта для этого не нужна.` : 'Прогресс сохранён, приложения на телефоне открыты. Чтобы продолжить тренировки, выбери подписку.' : `Первые ${dayW(P.days)} бесплатно, потом подписка.`}</p>
          <div class="pns">${card('month', 'Месяц', P.month, 'Можно отменить в любой день')}${card('year', 'Год', P.year, `Выходит $${+(P.year / 12).toFixed(2)} в месяц, дешевле на ${save}%`)}</div>
          <p>В подписке всё: замок на приложениях, упражнения с камерой, ${x.app === 'time' ? 'уроки по всем предметам, ' : ''}уровни и рейтинг.</p>
          <p class="note" id="pnT"></p>${x.minor() ? '<p class="note"><b>Подписку оформляет взрослый.</b> Покажи этот экран родителям.</p>' : ''}${err}
          ${on ? x.btn('Оформить подписку', 'payGo', null, 1) + x.btn('Позже', 'close') : x.btn('Понятно', 'close', null, 1)}`);
        note();
      },
      payPick(v, b) { plan = v; b.parentNode.querySelectorAll('.pn').forEach(p => p.setAttribute('aria-pressed', p === b)); note(); },
      payGo() { try { window.Native.buy(plan); } catch (e) { say('Оплата не открылась. Попробуй ещё раз.'); } }
    };
    function note() {
      const e = el('pnT'); if (!e) return;
      e.textContent = !live() ? 'Оплата ещё не подключена. Сейчас всё работает бесплатно, деньги не спишутся.'
        : plan === 'year' ? `$${P.year} спишется сразу, потом раз в год, пока не отменишь подписку в Google Play.` : `$${P.month} спишется сразу, потом каждый месяц, пока не отменишь подписку в Google Play.`;
    }
    /* магазин сообщил об оплате */
    window.payDone = () => { x.save(); A.pay(); };
    return A;
  }
  return { pts, own, ptsW, level, levelHTML, week, weekPts, add, pack, unpack, over, live, free, screens };
})();
