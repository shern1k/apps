/* Фото на фоне. Двигает его видеокарта одним слоем: ничего не перерисовывается, поэтому и слабый телефон справляется.
   Ближе и дальше, вбок: камера ездит по снимку, когда меняется вкладка. */
window.Live = (() => {
  const root = document.documentElement;
  /* слабый телефон: движение только при переходах, без наклонов. Телефон узнаём по памяти и ядрам, а потом по пропущенным кадрам */
  const light = () => { root.classList.add('lite'); try { localStorage.setItem('lite', 1); } catch (e) { } };
  try { if (localStorage.getItem('lite') || navigator.deviceMemory <= 3 || navigator.hardwareConcurrency <= 4) root.classList.add('lite'); } catch (e) { }
  let bad = 0, on = false;
  /* зовём в начале каждого перехода: три дёрганых подряд включают лёгкий режим */
  function watch(ms = 320) {
    if (on || document.hidden || root.classList.contains('lite')) return;
    on = true; let n = 0, t0 = 0;
    const f = t => {
      if (!t0) t0 = t; else n++;
      if (t - t0 < ms) return requestAnimationFrame(f);
      on = false; bad = !document.hidden && (t - t0) / n > 26 ? bad + 1 : 0; if (bad > 2) light();
    };
    requestAnimationFrame(f);
  }
  /* x, y: куда смотрит камера, z: насколько близко, s: солнце или свет в зале, от 0 до 1 */
  function start(box) {
    const img = box.querySelector('img'), tone = document.createElement('i'), now = { x: 0, y: 0, z: 1.08, s: 0 };
    tone.className = 'tone'; img.after(tone);
    return {
      set(o) {
        Object.assign(now, o);
        const m = (now.z - 1) / 2, k = v => (-Math.max(-m, Math.min(m, v * now.z)) * 100).toFixed(2) + '%';
        img.style.transform = `translate3d(${k(now.x)},${k(now.y)},0) scale(${now.z.toFixed(3)})`;
        tone.style.opacity = now.s;
      }
    };
  }
  return { start, watch, lite: () => root.classList.contains('lite') };
})();
