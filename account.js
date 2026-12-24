/* ВХОД: общий для «Горизонта» и «Акме». Паролей нет: либо окно Google, либо код из письма.
   Сервером служит скрипт pochta/Code.gs, адреса берутся из config.js */
window.Account = (() => {
  const C = window.CONFIG || {}, SITE = (location.protocol === 'https:' || location.hostname === 'localhost') && !window.claude;
  const on = SITE && /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(C.MAIL_URL || '');
  const gid = SITE && /^[\w-]+\.apps\.googleusercontent\.com$/.test(C.GOOGLE_ID || '') ? C.GOOGLE_ID : '';
  const NET = 'Нет связи. Проверь интернет и попробуй ещё раз.';

  const post = (app, d) => fetch(C.MAIL_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ app, ...d }), keepalive: true }).then(r => r.json());

  /* просит письмо с кодом. Возвращает текст ошибки или пустую строку */
  async function code(app, email) {
    let r; try { r = await post(app, { act: 'code', email }); } catch (e) { return NET; }
    return r.ok ? '' : { wait: 'Код уже отправлен. Новый можно попросить через минуту.', many: 'Слишком много кодов. Попробуй через час.', limit: 'Сегодня писем больше нет. Попробуй завтра.', bad: 'На этот адрес письмо не ушло. Проверь, нет ли опечатки.' }[r.state] || 'Не получилось отправить код. Попробуй ещё раз.';
  }
  /* проверяет код: {pass, name} или {error} */
  async function check(app, email, code) {
    let r; try { r = await post(app, { act: 'check', email, code }); } catch (e) { return { error: NET }; }
    return r.ok ? r : { error: r.state === 'old' ? 'Код устарел. Попроси новый.' : 'Код не подходит. Проверь цифры.' };
  }

  const lib = () => new Promise((ok, no) => { if (window.google && google.accounts) return ok(); const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.onload = ok; s.onerror = no; document.head.append(s); });
  const read = t => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))));

  /* рисует в box кнопку Google. ok({email, pass, name}), no(текст) */
  async function google(app, box, ok, no) {
    const FAIL = 'Google сейчас не открывается. Проверь интернет или войди по коду из письма.';
    const got = async token => {
      try {
        if (!on) return ok({ email: read(token).email });
        const r = await post(app, { act: 'google', token }); r.ok ? ok(r) : no('Google не подтвердил вход. Попробуй ещё раз.');
      } catch (e) { no(NET); }
    };
    /* внутри APK окно Google показывает сам Android */
    if (window.Native) {
      window.nativeGoogle = t => t ? got(t) : no('Аккаунт не выбран. Попробуй ещё раз или вернись назад и войди по коду из письма.');
      const b = document.createElement('button'); b.type = 'button'; b.className = box.dataset.c || 'btn'; b.textContent = 'Выбрать аккаунт Google'; b.onclick = () => window.Native.google(gid); return box.append(b);
    }
    try {
      await lib(); if (!box.isConnected) return;
      window.google.accounts.id.initialize({ client_id: gid, callback: r => got(r.credential) });
      window.google.accounts.id.renderButton(box, { theme: 'filled_blue', size: 'large', shape: 'pill', locale: 'ru', width: 300 });
    } catch (e) { no(FAIL); }
  }
  return { on, google: gid ? google : null, post, code, check };
})();
