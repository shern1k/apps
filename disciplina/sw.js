/* «Акме» открывается без интернета: сначала сеть, а если её нет или она висит, сохранённая копия.
   На одном сайте живут два приложения, поэтому чистим только свои старые копии (они начинаются с APP). */
const APP = 'akme-', NAME = APP + '9';
const FILES = ['index.html', 'manifest.webmanifest', 'icon.svg', '../config.js', '../account.js', '../plus.js', '../trainer.js', '../live.js', '../guard.js', '../img/sila.jpg', '../img/mel.jpg', '../img/ganteli.jpg', '../fonts/golos-ru.woff2', '../fonts/golos.woff2', '../fonts/sofia-ru.woff2', '../fonts/sofia.woff2'];
/* модель камеры и голос большие и не меняются: один раз скачали, дальше берём из памяти */
const HEAVY = /\/(pose|voice)\//;
const FONT = /^fonts\.(googleapis|gstatic)\.com$/;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith(APP) && k !== NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const q = e.request, url = new URL(q.url), font = FONT.test(url.hostname);
  if (q.method !== 'GET' || (url.origin !== location.origin && !font)) return;
  const store = caches.open(NAME);
  const net = () => fetch(q).then(r => {
    if (r.ok || (font && r.type === 'opaque')) { const copy = r.clone(); e.waitUntil(store.then(c => c.put(q, copy))); }
    return r;
  });
  const saved = async () => {
    const c = await store;
    return await c.match(q, { ignoreSearch: !font, ignoreVary: true }) || (q.mode === 'navigate' ? c.match('index.html') : undefined);
  };
  if (font || HEAVY.test(url.pathname)) return e.respondWith(saved().then(r => r || net()));
  const live = net();
  live.catch(() => {});
  e.respondWith(
    Promise.race([live, new Promise((_, no) => setTimeout(no, 4000))])
      .catch(() => saved().then(r => r || live))
  );
});
