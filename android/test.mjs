// Робот проверяет замок на эмуляторе. Запускает .github/workflows/test.yml
import { execSync } from 'child_process';
import fs from 'fs';
const W = ms => new Promise(r => setTimeout(r, ms));
const adb = (c, o = {}) => { try { return execSync('adb ' + c, { encoding: 'utf8', maxBuffer: 6e7, stdio: ['ignore', 'pipe', 'pipe'], ...o }); } catch (e) { return String(e.stdout || '') + String(e.stderr || ''); } };
const sh = c => adb(`shell ${JSON.stringify(c)}`);
let bad = 0, n = 0;
const ok = (name, v, more = '') => { if (!v) bad++; console.log((v ? 'ДА   ' : 'НЕТ  ') + name, v ? '' : more); if (!v) console.log('::error::' + name); };
const shot = name => { const b = execSync('adb exec-out screencap -p', { maxBuffer: 6e7 }); fs.writeFileSync(`shots/${String(++n).padStart(2, '0')}-${name}.png`, b); };
const front = () => (sh('dumpsys activity activities').match(/(?:topResumedActivity|mResumedActivity|ResumedActivity)[=:].*?\s([\w.]+)\//) || [])[1] || '';
const cover = pkg => { const w = sh('dumpsys window windows'); return w.split(/\n\s*Window #/).some(x => x.includes(pkg) && /ty=APPLICATION_OVERLAY|type=2038/.test(x) && !/mHasSurface=false/.test(x)); };
const until = async (f, ms = 9000) => { const e = Date.now() + ms; while (Date.now() < e) { if (await f()) return true; await W(300); } return false; };
const tapText = async t => { for (let i = 0; i < 6; i++) { sh('uiautomator dump /sdcard/u.xml'); const x = sh('cat /sdcard/u.xml'), m = x.match(new RegExp(`text="${t}"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"`)); if (m) { const [a, b, c, d] = m.slice(1).map(Number); sh(`input tap ${(a + c) >> 1} ${(b + d) >> 1}`); return true; } await W(800); } return false; };
const open = p => sh(`monkey -p ${p} -c android.intent.category.LAUNCHER 1`);

/* страница внутри приложения */
/* сразу после запуска связь может оборваться: пробуем ещё раз */
async function page(pkg, port) { for (let i = 0; ; i++) try { return await link(pkg, port); } catch (e) { if (i > 3) throw e; await W(3000); } }
async function link(pkg, port) {
  let t; await W(500);
  await until(async () => { const id = sh(`pidof ${pkg}`).trim().split(/\s+/)[0]; if (!id) return false; adb(`forward tcp:${port} localabstract:webview_devtools_remote_${id}`); try { t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x => x.type === 'page' && x.url.includes('appassets')); } catch { } return t; }, 40000);
  if (!t) throw new Error('страница не открылась: ' + pkg);
  const ws = new WebSocket(t.webSocketDebuggerUrl), q = {}; let id = 0;
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = () => j(new Error('нет связи со страницей')); });
  ws.onmessage = e => { const m = JSON.parse(e.data); if (q[m.id]) q[m.id](m); if (m.method === 'Runtime.exceptionThrown') console.log('   ошибка страницы:', m.params.exceptionDetails.exception?.description?.slice(0, 300)); };
  ws.send('{"id":0,"method":"Runtime.enable"}');
  const J = async x => { const r = await new Promise(y => { const k = ++id; q[k] = y; setTimeout(() => y({}), 15000); ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: `(async()=>{${x}})()`, awaitPromise: true, returnByValue: true } })); }); if (r.result?.exceptionDetails) console.log('   страница:', r.result.exceptionDetails.exception?.description?.slice(0, 200)); return r.result?.result?.value; };
  /* страница готова, когда выполнился весь код приложения */
  if (!await until(() => J(`return document.readyState==='complete'&&!!window.guardOpen&&!!localStorage`), 40000)) console.log('   страница не готова');
  return J;
}
const CLOCK = sh('pm list packages deskclock').match(/package:(\S+)/)?.[1], OTHER = sh('pm list packages contacts').match(/package:(com\.(?:google\.)?android\.contacts)\s/)?.[1];
console.log('Android', sh('getprop ro.build.version.release').trim(), 'часы:', CLOCK, 'другое:', OTHER);
sh('settings put global hide_error_dialogs 1'); sh('settings put global window_animation_scale 1'); sh('input keyevent 82');

async function app(pkg, apk, key, port, data, words) {
  console.log('\n== ' + pkg);
  console.log(adb(`install -r ${apk}`).trim().split('\n').pop());
  open(pkg);
  let J = await page(pkg, port);
  await J(`localStorage.setItem('${key}',${JSON.stringify(data(0))});setTimeout(()=>location.reload(),300)`); await W(2500);
  J = await page(pkg, port);
  /* медленный эмулятор мог не успеть сохранить */
  for (let i = 0; i < 3 && !(await J(`return (localStorage.getItem('${key}')||'').includes('robot')&&!!window.guardOpen`)); i++) { console.log('   повторяю запись'); await W(8000); J = await page(pkg, port); await J(`localStorage.setItem('${key}',${JSON.stringify(data(0))});localStorage.removeItem('lock-ask');setTimeout(()=>location.reload(),300)`); await W(5000); J = await page(pkg, port); }
  ok('замок виден в приложении', await J('return Guard.can')); ok('сначала замок выключен', !(await J('return Guard.check()')));
  shot(words + '-главный'); ok('сам просит включить замок', /Включи замок/i.test(await J(`return document.getElementById('ov').innerText`) || ''));
  await J(`document.getElementById('lockOn').click()`); await W(1200); shot(words + '-разрешения');
  await J(`document.querySelector('[data-a=gdGo][data-v=usage]').click()`);
  ok('кнопка открывает настройки', await until(() => front().includes('settings')), front()); await W(1200); shot(words + '-настройки-1');
  sh(`appops set ${pkg} GET_USAGE_STATS allow`);
  ok('после первого разрешения само вернулось', await until(() => front() === pkg), front()); if (front() !== pkg) open(pkg); await W(1500);
  await J(`document.querySelector('[data-a=gdGo][data-v=overlay]').click()`);
  ok('вторая кнопка открывает настройки', await until(() => front().includes('settings')), front()); await W(1200); shot(words + '-настройки-2');
  sh(`appops set ${pkg} SYSTEM_ALERT_WINDOW allow`);
  ok('после разрешения само вернулось в приложение', await until(() => front() === pkg), front()); if (front() !== pkg) open(pkg); await W(2000);
  ok('после разрешений замок включился', await J('return Guard.ok()'));
  ok('экран обновился сам', /Замок включён/i.test(await J(`return document.getElementById('ov').innerText`)));
  ok('нашёл «Часы» на телефоне', await J(`return Object.values(Guard.state().found).some(Boolean)`), await J('return JSON.stringify(Guard.state())')); shot(words + '-включён');
  await J(`[...document.querySelectorAll('#ov button')].find(b=>/Готово/.test(b.textContent)).click()`); await W(1500);
  for (const lite of [false, true]) console.log(lite ? '   лёгкий режим:' : '   обычный режим:', await J(`document.documentElement.classList.toggle('lite',${lite});const r=[];for(const k of [1,2,3,0,1,2,3,0]){let n=0,w=0,l=performance.now(),e=l+600;document.querySelectorAll('#tabs button')[k].click();await new Promise(z=>{const g=t=>{n++;w=Math.max(w,t-l);l=t;t<e?requestAnimationFrame(g):z()};requestAnimationFrame(g)});r.push(Math.round(n/.6)+'к/с худший '+Math.round(w))}return r.join(' | ')`)); shot(words + '-после-вкладок');
  ok('служба работает', /isForeground=true/.test(sh(`dumpsys activity services ${pkg}`)));

  open(OTHER); await W(4000); ok('другое приложение не закрывается', !cover(pkg) && front() === OTHER, front());
  let t = Date.now(); open(CLOCK); const hit = await until(() => cover(pkg)); console.log('   закрыл за', Date.now() - t, 'мс'); await W(1200); shot(words + '-закрыто');
  ok('закрытое приложение закрылось', hit); ok('само приложение убрано с экрана', front() !== CLOCK, front());
  if (!cover(pkg)) console.log('   экран замка пропал сам');
  console.log(sh('logcat -d -v time -b events').split('\n').filter(x => /wm_(set_resumed|on_resume_called|on_paused_called|restart_activity|create_activity)|am_(proc_died|kill|proc_start|crash|anr)/.test(x) && /deskclock|contacts|gorizont|akme|launcher|permission/.test(x)).slice(-28).map(x => '   ' + x.slice(6, 190)).join('\n'));
  ok('кнопка «Закрыть» есть', await tapText('Закрыть')); ok('замок ушёл, открыт рабочий стол', await until(() => !cover(pkg)) && front() !== CLOCK, front());
  open(CLOCK); ok('закрывает и второй раз', await until(() => cover(pkg))); await W(800);
  sh('input keyevent 4'); ok('«Назад» не пускает внутрь', await until(() => !cover(pkg)) && front() !== CLOCK, front());
  open(CLOCK); await until(() => cover(pkg)); await W(800);
  ok('кнопка «Заработать время» есть', await tapText('Заработать время')); ok('открылось наше приложение', await until(() => front() === pkg && !cover(pkg)), front()); await W(1500); shot(words + '-заработать');
  const say = await J(`return document.getElementById('ov').innerText`); ok('сразу экран этого приложения', /clock/i.test(say || ''), say?.slice(0, 120));

  await J(`localStorage.setItem('${key}',${JSON.stringify(data(1))}.replace('"UNTIL"',Date.now()+22000));setTimeout(()=>location.reload(),300)`); await W(2500); J = await page(pkg, port);
  open(CLOCK); await W(4000); ok('заработал время: приложение открыто', !cover(pkg) && front() === CLOCK, front()); shot(words + '-открыто');
  ok('время вышло: закрылось само', await until(() => cover(pkg), 20000)); await W(700); shot(words + '-время-вышло'); await tapText('Закрыть');

  sh('input keyevent 26'); await W(2500); sh('input keyevent 224'); sh('input keyevent 82'); await W(1500);
  open(CLOCK); ok('работает после выключения экрана', await until(() => cover(pkg))); await tapText('Закрыть');
  sh('am kill-all'); open(OTHER); await W(1500); open(CLOCK); ok('работает, когда наше приложение не открыто', await until(() => cover(pkg))); await tapText('Закрыть');
  const crash = adb('logcat -d -b crash'); ok('ничего не упало', !crash.includes(pkg), crash.slice(0, 1500));
  sh(`am force-stop ${pkg}`); adb(`uninstall ${pkg}`);
}
const d = new Date(), day = sh('date +%Y-%-m-%-d').trim() || `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
const APK = f => fs.readdirSync('.').find(x => x.includes(f) && x.endsWith('.apk'));
fs.mkdirSync('shots', { recursive: true });
try {
  if (process.argv[2] !== 'gorizont') await app('app.akme.phone', APK('akme'), 'disc-v1', 9311, o => JSON.stringify({ me: { name: 'robot', age: 16 }, apps: [0, 11], own: ['Clock'], goal: 5, vow: 'Хочу высыпаться', hard: false, days: {}, reps: 0, mins: 0, ex: {}, day, tasks: 0, got: 0, open: o ? { 11: 'UNTIL' } : {} }), 'akme');
  if (process.argv[2] !== 'akme') await app('app.gorizont.phone', APK('gorizont'), 'unlock-v1', 9312, o => JSON.stringify({ mode: 'family', goal: 2, days: {}, promise: '', child: { name: '@robot', age: 15, email: '', code: 'ABC234' }, role: 'child', asked: 1, study: true, simple: true, sport: true, limit: 0, total: 0, apps: [0, 12], custom: ['Clock'], grade: 8, level: '5', day, earned: 0, correct: 0, pts: 0, tasks: 0, bySubj: {}, open: o ? { 12: 'UNTIL' } : {} }), 'gorizont');
} catch (e) { bad++; console.log('::error::' + e.message); try { shot('сбой'); } catch { console.log('эмулятор не отвечает'); } console.log(adb('logcat -d -b crash').slice(0, 3000)); }
console.log(bad ? `\nНе прошло: ${bad}` : '\nВсё прошло');
process.exit(bad ? 1 : 0);
