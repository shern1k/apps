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
  let sent = '', yes = false;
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
    allow(k) { if (N) N.allow(k); },
    want() { try { return N ? N.want() : ''; } catch (e) { return ''; } },
    /* шаги для экрана разрешений. me: название приложения */
    steps: (s, me) => [
      ['usage', 'Видеть, что открыто', `Так замок узнаёт, что ты открыл TikTok. Найди в списке «${me}» и включи.`, s.usage],
      ['overlay', 'Показывать замок поверх', `Чтобы закрыть TikTok своим экраном. Найди «${me}» и включи.`, s.overlay],
      ['battery', 'Работать всё время', 'Чтобы телефон не выключил замок ради заряда.', s.battery]
    ],
    note: N ? 'Другие приложения закрывает сам телефон, когда ты дашь разрешения. В браузере можно обойти, поэтому слово всё равно держишь ты.'
      : 'По-настоящему закрывает другие приложения только версия для Android. Здесь слово держишь ты.'
  };
})();
