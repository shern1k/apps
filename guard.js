/* Настоящий замок. Закрывает другие приложения сам телефон, а делает это программа внутри APK (android/…/Guard.java).
   Здесь только список: что закрыто и до какого времени открыто. В браузере и на iPhone замка нет. */
window.Guard = (() => {
  const N = window.Native && window.Native.guard ? window.Native : null;
  /* одно и то же приложение в разных странах и облегчённых версиях называется по-разному */
  const P = {
    'TikTok': ['com.zhiliaoapp.musically', 'com.ss.android.ugc.trill', 'com.zhiliaoapp.musically.go', 'com.tiktok.lite.go'],
    'YouTube': ['com.google.android.youtube', 'app.revanced.android.youtube', 'app.rvx.android.youtube', 'com.google.android.apps.youtube.mango'],
    'Instagram': ['com.instagram.android', 'com.instagram.lite'],
    'ВКонтакте': ['com.vkontakte.android', 'com.vk.vkvideo'],
    'Telegram': ['org.telegram.messenger', 'org.telegram.messenger.web', 'org.thunderdog.challegram', 'org.telegram.plus'],
    'WhatsApp': ['com.whatsapp', 'com.whatsapp.w4b'],
    'Discord': ['com.discord'],
    'Roblox': ['com.roblox.client'],
    'Minecraft': ['com.mojang.minecraftpe', 'com.mojang.minecrafttrialpe'],
    'Brawl Stars': ['com.supercell.brawlstars'],
    'Twitch': ['tv.twitch.android.app'],
    'Кино и сериалы': ['ru.kinopoisk', 'ru.ivi.client', 'com.netflix.mediaclient', 'ru.more.play', 'ru.mts.mtstv', 'com.disney.disneyplus']
  };
  let sent = '', yes = false, asked = '', stuck = false;
  const check = () => { try { yes = !!N && N.allowed(); } catch (e) { yes = false; } return yes; };
  check();
  return {
    /* есть ли замок в этой версии и включён ли он */
    can: !!N,
    ok: () => yes,
    check,
    /* apps: [{n: название, until: до какого времени открыто}] */
    sync(on, apps, say) {
      if (!N) return;
      const j = JSON.stringify({ on: !!on, say: say || '', apps: apps.map(a => ({ n: a.n, until: a.until || 0, p: P[a.n] || [] })) });
      if (j !== sent) { sent = j; N.guard(j); }
    },
    state() { try { return JSON.parse(N.state()); } catch (e) { return { found: {} }; } },
    allow(k) { asked = k; if (N) N.allow(k); },
    /* вернулись из настроек: если разрешения всё ещё нет, показываем, что делать */
    back(s) { if (asked && asked !== 'battery') stuck = asked !== 'info' && !s[asked]; asked = ''; },
    help() { stuck = !stuck; },
    want() { try { return N ? N.want() : ''; } catch (e) { return ''; } },
    /* настройка по одному шагу. me: название приложения */
    step(s, me) {
      const k = !s.usage ? 'usage' : !s.overlay ? 'overlay' : '';
      return {
        k, stuck,
        num: k === 'overlay' ? 2 : 1,
        name: k === 'overlay' ? 'Показывать замок поверх' : 'Видеть, что открыто',
        why: k === 'overlay' ? 'Так замок закроет TikTok своим экраном.' : 'Так замок узнает, что ты открыл TikTok.',
        how: ['Нажми «Открыть настройки».', `Найди «${me}» и включи переключатель.`, 'Готово. Приложение вернётся само.'],
        fix: ['Нажми кнопку «Открыть карточку».', 'Справа вверху нажми три\u00a0точки\u00a0⋮', 'Выбери «Разрешить ограниченные настройки».', 'Вернись сюда и снова нажми «Открыть настройки».']
      };
    },
    /* некоторые телефоны сами выключают программы в фоне: говорим, где это разрешить */
    extra(s) {
      const m = s.maker || '';
      if (/xiaomi|redmi|poco/i.test(m)) return { t: 'Всплывающие окна в фоне', d: 'Без этого замок не откроется. Карточка → «Другие разрешения» → «Отображать всплывающие окна в фоновом режиме».' };
      if (/oneplus|oppo|realme/i.test(m)) return { t: 'Работа в фоне', d: 'Если замок пропадает сам: карточка → «Расход заряда» → разреши работу в фоне и автозапуск.' };
      return null;
    },
    /* сами просим включить замок после регистрации и раз в день, пока он выключен */
    due(who) {
      if (!N || yes) return false;
      const d = new Date(), v = who + d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate();
      try { if (localStorage.getItem('lock-ask') === v) return false; localStorage.setItem('lock-ask', v); } catch (e) { return false; }
      return true;
    },
    note: N ? 'Другие приложения закрывает сам телефон, когда ты дашь разрешения. В браузере можно обойти, поэтому слово всё равно держишь ты.'
      : 'По-настоящему закрывает другие приложения только версия для Android. Здесь слово держишь ты.'
  };
})();
