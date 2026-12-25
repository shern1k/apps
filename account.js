/* ВХОД: общий для «Горизонта» и «Акме». Паролей нет: либо окно Google, Яндекса или VK, либо код из письма.
   Сервером служит скрипт pochta/Code.gs, адреса берутся из config.js */
window.Account = (() => {
  const C = window.CONFIG || {}, SITE = (location.protocol === 'https:' || location.hostname === 'localhost') && !window.claude;
  const on = SITE && /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(C.MAIL_URL || '');
  const NET = 'Нет связи. Проверь интернет и попробуй ещё раз.';
  const rnd = () => [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join('');

  const post = (app, d) => { const body = JSON.stringify({ app, ...d }); return fetch(C.MAIL_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body, keepalive: body.length < 20000 }).then(r => r.json()); };

  /* просит письмо с кодом. Возвращает текст ошибки или пустую строку */
  async function code(app, email) {
    let r; try { r = await post(app, { act: 'code', email }); } catch (e) { return NET; }
    return r.ok ? '' : { wait: 'Код уже отправлен. Новый можно попросить через минуту.', many: 'Слишком много кодов. Попробуй через час.', limit: 'Сегодня писем больше нет. Попробуй завтра.', bad: 'На этот адрес письмо не ушло. Проверь, нет ли опечатки.' }[r.state] || 'Не получилось отправить код. Попробуй ещё раз.';
  }
  /* проверяет код: {pass, name, known, data} или {error} */
  async function check(app, email, code) {
    let r; try { r = await post(app, { act: 'check', email, code }); } catch (e) { return { error: NET }; }
    return r.ok ? r : { error: r.state === 'old' ? 'Код устарел. Попроси новый.' : 'Код не подходит. Проверь цифры.' };
  }

  /* СПОСОБЫ ВХОДА. Своё окно есть у Google, Яндекса и VK, и только когда в config.js вписан их номер. У остальных код на почту */
  const svg = h => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" style="flex:none">${h}</svg>`;
  const dot = (c, t) => svg(`<circle cx="12" cy="12" r="12" fill="${c}"/><text x="12" y="17" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="14" fill="#fff">${t}</text>`);
  const BACK = C.SITE_URL + 'auth.html';
  const WAYS = {
    google: {
      n: 'Google', id: /^[\w-]+\.apps\.googleusercontent\.com$/.test(C.GOOGLE_ID || '') && C.GOOGLE_ID,
      i: svg('<circle cx="12" cy="12" r="12" fill="#fff"/><g transform="translate(4.500 4.500) scale(.625)"><path fill="#4285f4" d="M22.560 12.250c0-.780-.070-1.530-.200-2.250H12v4.260h5.920a5.060 5.060 0 0 1-2.200 3.320v2.770h3.570c2.080-1.920 3.270-4.740 3.270-8.100z"/><path fill="#34a853" d="M12 23c2.970 0 5.460-.980 7.280-2.660l-3.570-2.770c-.980.660-2.230 1.060-3.710 1.060-2.860 0-5.290-1.930-6.160-4.530H2.180v2.840A11 11 0 0 0 12 23z"/><path fill="#fbbc05" d="M5.840 14.090a6.600 6.600 0 0 1 0-4.180V7.070H2.180a11 11 0 0 0 0 9.860z"/><path fill="#ea4335" d="M12 5.380c1.620 0 3.060.560 4.210 1.640l3.150-3.150A11 11 0 0 0 2.180 7.070l3.660 2.840C6.710 7.310 9.140 5.380 12 5.380z"/></g>'),
      url: g => ['https://accounts.google.com/o/oauth2/v2/auth', { response_type: 'id_token', scope: 'openid email', prompt: 'select_account', nonce: g.nonce }]
    },
    apple: {
      n: 'Apple',
      i: svg('<circle cx="12" cy="12" r="12" fill="#000"/><path fill="#fff" transform="translate(5.400 4.600) scale(.550)" d="M12.152 6.896c-.948 0-2.415-1.078-3.960-1.040-2.040.027-3.910 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.090 1.013 1.454 2.208 3.090 3.792 3.039 1.520-.065 2.090-.987 3.935-.987 1.831 0 2.350.987 3.960.948 1.637-.026 2.676-1.480 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.220-4.857-.026-3.040 2.480-4.494 2.597-4.559-1.429-2.090-3.623-2.324-4.390-2.376-2-.156-3.675 1.090-4.610 1.090zM15.530 3.830c.843-1.012 1.400-2.427 1.245-3.830-1.207.052-2.662.805-3.532 1.818-.780.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"/>')
    },
    yandex: {
      n: 'Яндекс', i: dot('#fc3f1d', 'Я'), id: /^[0-9a-f]{32}$/.test(C.YANDEX_ID || '') && C.YANDEX_ID,
      url: () => ['https://oauth.yandex.ru/authorize', { response_type: 'token', scope: 'login:email', force_confirm: 'yes' }]
    },
    vk: {
      n: 'VK', i: dot('#0077ff', 'VK').replace('font-size="14"', 'font-size="11"').replace('y="17"', 'y="16"'), id: /^\d{5,12}$/.test(C.VK_ID || '') && C.VK_ID, only: true,
      url: g => ['https://id.vk.ru/authorize', { response_type: 'code', scope: 'email', code_challenge: g.sum, code_challenge_method: 'S256' }]
    },
    mailru: { n: 'Mail.ru', i: dot('#005ff9', '@') },
    mail: { n: 'другую почту', i: dot('#5b6d75', '@') }
  };
  const own = k => on && !!WAYS[k].id;
  /* готовые кнопки: [ключ, html]. VK показываем только со своим окном (по почте его не узнать) и только с 14 лет */
  const ways = grown => Object.keys(WAYS).filter(k => !WAYS[k].only || (grown && own(k))).map(k => [k, `<span style="display:inline-flex;align-items:center;gap:12px;width:12.5em;text-align:left">${WAYS[k].i}<span>Через ${WAYS[k].n}</span></span>`]);

  /* рисует в box кнопку «Продолжить через …». ok({email, pass, name, known, data}), no(текст).
     Ответ приходит через страницу auth.html: в APK приложение открывает браузер телефона, на сайте всплывает окно */
  let stop = () => {};
  function enter(app, k, box, ok, no) {
    stop();
    const w = WAYS[k], b = document.createElement('button'); let g = null;
    const fresh = async () => {
      const nonce = rnd(), key = rnd() + rnd(), h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)));
      g = { nonce, key, state: `${app}-${window.Native ? 'n' : 'w'}-${nonce}`, sum: btoa(String.fromCharCode(...h)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '') };
      b.disabled = false;
    };
    const got = async q => {
      const p = new URLSearchParams(String(q || '')), my = g;
      if (!box.isConnected || !my || p.get('state') !== my.state) return; /* ответ не на наш вопрос */
      g = null; b.disabled = true;
      const token = p.get('id_token') || p.get('access_token') || p.get('code');
      if (!token) { no('Вход отменён. Попробуй ещё раз или выбери код на почту.'); return fresh(); }
      try {
        const r = await post(app, { act: k, token, nonce: my.nonce, key: my.key, state: my.state, device: p.get('device_id') || '' });
        if (r.ok) return ok(r);
        no({ code: 'С этой почтой уже есть аккаунт. Войди в него по коду из письма.', nomail: w.n + ' не передал почту. Войди по коду из письма.' }[r.state] || w.n + ' не подтвердил вход. Попробуй ещё раз.');
      } catch (e) { no(NET); }
      fresh();
    };
    b.type = 'button'; b.className = box.dataset.c || 'btn'; b.disabled = true; b.textContent = 'Продолжить через ' + w.n;
    b.onclick = () => {
      const [u, q] = w.url(g), url = u + '?' + new URLSearchParams({ client_id: w.id, redirect_uri: BACK, state: g.state, ...q });
      if (window.Native) return window.Native.enter(url);
      if (!window.open(url, 'enter', 'popup,width=480,height=680')) no('Браузер не дал открыть окно. Разреши всплывающие окна или выбери код на почту.');
    };
    box.append(b); fresh();
    if (window.Native) { window.nativeEnter = got; stop = () => { window.nativeEnter = null; }; return; }
    const ch = new BroadcastChannel('enter'), msg = e => { if (e.origin === location.origin && typeof e.data === 'string') got(e.data); };
    ch.onmessage = e => got(e.data); addEventListener('message', msg);
    stop = () => { ch.close(); removeEventListener('message', msg); };
  }

  /* прогресс в аккаунте. get() даёт {email, key, data} или null, out() вызывается, если в аккаунт вошли на другом телефоне.
     touch(): что-то изменилось, сохранить чуть позже. push(): сохранить сейчас, true, если всё на сервере */
  function keeper(app, get, out) {
    let last = '', t = 0, cur = null;
    async function send() {
      const x = get(); if (!x) return true;
      const data = JSON.stringify(x.data), id = x.key + data; if (id === last) return true;
      try {
        const r = await post(app, { act: 'save', email: x.email, key: x.key, data });
        if (r.ok) last = id; else if (r.state === 'out') out();
        return !!r.ok;
      } catch (e) { return false; }
    }
    async function push() {
      if (!on) return false;
      clearTimeout(t); t = 0;
      while (cur) await cur;
      cur = send(); try { return await cur; } finally { cur = null; }
    }
    document.addEventListener('visibilitychange', () => { if (document.hidden && t) push(); });
    return { push, touch: () => { if (on && !t) t = setTimeout(push, 15000); } };
  }
  /* КОД СОХРАНЕНИЯ: прогресс, сжатый в одну строку. Работает без сервера: человек хранит код у себя.
     Только буквы, цифры, + и /: подчёркивания и звёздочки мессенджеры превращают в курсив */
  const SIGN = { time: 'GZ1', disc: 'AK1' }, squeeze = (bytes, S) => new Response(new Blob([bytes]).stream().pipeThrough(new S('gzip'))).arrayBuffer().then(x => new Uint8Array(x));
  async function pack(app, o) {
    let b = new TextEncoder().encode(JSON.stringify(o)), s = '';
    if (window.CompressionStream) b = await squeeze(b, CompressionStream);
    for (const x of b) s += String.fromCharCode(x);
    return SIGN[app] + '-' + btoa(s).replace(/=+$/, '');
  }
  /* код мог прийти от кого угодно, поэтому чистим строки и берём только поля того же типа, что в like */
  const tidy = v => typeof v === 'string' ? v.replace(/[<>&"'`]/g, '').slice(0, 200)
    : typeof v === 'number' ? (v >= 0 && v < 1e9 ? v : 0)
    : Array.isArray(v) ? v.slice(0, 60).map(tidy).filter(x => x !== '' && (typeof x === 'string' || typeof x === 'number'))
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).slice(0, 5000).map(([k, x]) => [tidy(k), tidy(x)])) : v;
  const kind = v => Array.isArray(v) ? 'list' : v === null ? 'null' : typeof v;
  async function unpack(app, text, like) {
    const m = /(GZ1|AK1)-([A-Za-z0-9+/]+)/.exec(String(text).replace(/\s+/g, ''));
    if (!m) return { error: 'Это не похоже на код сохранения. Скопируй его целиком.' };
    if (m[1] !== SIGN[app]) return { error: app === 'time' ? 'Это код из «Акме». Вставь его там.' : 'Это код из «Горизонта». Вставь его там.' };
    try {
      let b = Uint8Array.from(atob(m[2]), c => c.charCodeAt(0));
      if (b[0] === 31) b = await squeeze(b, DecompressionStream);
      const o = JSON.parse(new TextDecoder().decode(b)), out = {};
      for (const k in like) if (o[k] !== undefined && kind(o[k]) === kind(like[k])) out[k] = tidy(o[k]);
      if (out.days) out.days = Object.fromEntries(Object.entries(out.days).filter(([k]) => /^\d{4}-\d{1,2}-\d{1,2}$/.test(k)).map(([k, v]) => [k, v === 2 ? 2 : 1]));
      return out.name && out.age >= 5 && out.age < 100 ? out : { error: 'Код повреждён. Скопируй его ещё раз.' };
    } catch (e) { return { error: 'Код повреждён или скопирован не полностью.' }; }
  }
  /* копирует текст из поля. Поле остаётся выделенным, чтобы можно было скопировать и руками */
  async function copy(input) {
    input.focus(); input.select(); input.setSelectionRange(0, input.value.length);
    try { await navigator.clipboard.writeText(input.value); return true; } catch (e) {}
    try { return document.execCommand('copy'); } catch (e) { return false; }
  }
  return { on, own, ways, pack, unpack, copy, enter, post, code, check, keeper, rnd };
})();
