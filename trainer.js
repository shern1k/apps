/* ТРЕНЕР: общий для «Горизонта» и «Акме». Находит в кадре 33 точки тела (MediaPipe Pose), меряет углы в суставах
   и сравнивает их со стандартом упражнения. Начальную позу не запоминает: важны только углы.
   Видео никуда не уходит, всё считается на телефоне. */
window.Trainer = (() => {
  const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/';
  const NET = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task';
  const HOME = new URL('.', document.currentScript.src).href;

  /* модель: сначала из папки pose рядом с приложением, если её нет, из интернета */
  let ready = null;
  const load = () => ready || (ready = (async () => {
    let m, base = HOME + 'pose/', model = base + 'model.task';
    try { m = await import(base + 'vision_bundle.mjs'); } catch (e) { m = await import(CDN + 'vision_bundle.mjs'); base = CDN; model = NET; }
    /* в APK лежит только быстрая сборка. Очень старому движку нужна другая, её берём из интернета */
    const fast = await m.FilesetResolver.isSimdSupported().catch(() => true);
    const files = await m.FilesetResolver.forVisionTasks((fast ? base : CDN) + 'wasm');
    const make = delegate => m.PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: model, delegate }, runningMode: 'VIDEO', numPoses: 1,
      minPoseDetectionConfidence: .35, minPosePresenceConfidence: .35, minTrackingConfidence: .35 // лежащего вблизи модель узнаёт неуверенно
    });
    try { return await make('GPU'); } catch (e) { return make('CPU'); }
  })().catch(e => { ready = null; throw e; }));

  /* точки: левая сторона, правая всегда +1 */
  const SH = 11, EL = 13, WR = 15, HP = 23, KN = 25, AN = 27, HE = 29, TO = 31;
  const PART = { 0: 'голову', [SH]: 'плечи', [EL]: 'локти', [WR]: 'кисти', [HP]: 'таз', [KN]: 'колени', [AN]: 'стопы' };
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));
  const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: ((a.z || 0) + (b.z || 0)) / 2 });
  const ang = (a, b, c) => {
    const u = { x: a.x - b.x, y: a.y - b.y, z: (a.z || 0) - (b.z || 0) }, v = { x: c.x - b.x, y: c.y - b.y, z: (c.z || 0) - (b.z || 0) };
    const l = Math.hypot(u.x, u.y, u.z) * Math.hypot(v.x, v.y, v.z) || 1e-6;
    return Math.acos(Math.max(-1, Math.min(1, (u.x * v.x + u.y * v.y + u.z * v.z) / l))) * 180 / Math.PI;
  };

  /* всё, что нужно знать о позе. lm — точки в кадре, w — точки в метрах, k — ширина кадра к высоте */
  function measure(lm, w, k) {
    /* in: точка в кадре или чуть за краем, там модель ещё угадывает верно */
    const P = lm.map(p => ({ x: p.x * k, y: p.y, v: p.visibility ?? 1, in: p.x > -.12 && p.x < 1.12 && p.y > -.12 && p.y < 1.12 }));
    const vis = s => [SH, EL, WR, HP, KN, AN].reduce((a, i) => a + P[i + s].v, 0), s = vis(1) > vis(0) ? 1 : 0;
    const sh = mid(P[SH], P[SH + 1]), hp = mid(P[HP], P[HP + 1]), T = Math.max(.02, dist(sh, hp));
    const S = i => P[i + s], a = S(SH), h = S(HP), n = S(KN);
    const at = Math.abs(n.x - a.x) > 1e-3 ? a.y + (n.y - a.y) * (h.x - a.x) / (n.x - a.x) : h.y;
    const ok = i => S(i).v > .4 && S(i).in, front = Math.abs(P[SH].x - P[SH + 1].x) > .5 * T; // front: человек лицом к камере или наискосок
    const e3 = [0, 1].map(q => ang(w[SH + q], w[EL + q], w[WR + q])), wt = mid(w[SH], w[SH + 1]), wh = mid(w[HP], w[HP + 1]);
    const leg = q => {
      const W = (w[KN + q].y - w[HP + q].y) / Math.max(.05, dist(w[KN + q], w[HP + q]));
      if (P[AN + q].v < .3 || !P[AN + q].in) return W; // стопы не видно: хватает бедра
      const I = (P[KN + q].y - P[HP + q].y) / Math.max(.02, dist(P[KN + q], P[AN + q]));
      return (W + Math.max(-.5, Math.min(1.1, I))) / 2;
    };
    return {
      P, s, T, sh, hp, ok, front,
      elbow: front ? (e3[0] + e3[1]) / 2 : (ang(S(SH), S(EL), S(WR)) + e3[s]) / 2,
      high: front ? (P[WR].y + P[WR + 1].y) / 2 - sh.y : S(WR).y - a.y, // плечи над кистями: в отжимании уменьшается с любой стороны
      tilt3: Math.atan2(Math.abs(wt.y - wh.y), Math.hypot(wt.x - wh.x, wt.z - wh.z)) * 180 / Math.PI, // наклон корпуса в объёме: работает и лицом к камере
      line: ang(a, h, n),                                   // плечо — таз — колено: 180 значит прямое тело
      sag: (h.y - at) / T,                                  // больше нуля: таз провис, меньше: задран
      tilt: Math.atan2(Math.abs(sh.y - hp.y), Math.abs(sh.x - hp.x)) * 180 / Math.PI, // корпус: 0 лежит, 90 стоит
      thigh: (leg(0) + leg(1)) / 2,                         // бедро: 1 стоит, 0 параллельно полу
      kneeS: ang(S(HP), S(KN), S(AN)),
      knees: [0, 1].map(q => ang(P[HP + q], P[KN + q], P[AN + q])),
      knee3: (ang(w[HP], w[KN], w[AN]) + ang(w[HP + 1], w[KN + 1], w[AN + 1])) / 2,
      feet: Math.abs(P[AN].x - P[AN + 1].x), wide: Math.max(.35 * T, Math.abs(P[SH].x - P[SH + 1].x)),
      hands: Math.min(hp.y - P[WR].y, hp.y - P[WR + 1].y) / T, // кисти над тазом, в длинах корпуса
      prop: (Math.max(P[EL].y, P[EL + 1].y) - a.y) / T,     // плечо над локтем: у лежащего на полу около нуля
      ankle: (P[AN].y + P[AN + 1].y) / 2,
      heel: ((P[TO].y - P[HE].y) + (P[TO + 1].y - P[HE + 1].y)) / 2 / T
    };
  }

  /* СТАНДАРТЫ. v: 0 — верхняя точка по стандарту, 1 — нижняя. bad — ошибка техники во время повтора.
     hold — ошибка в удержании. side: хватает одной стороны тела. key — сустав, у которого показываем угол */
  const part = (x, from, to) => (x - from) / (to - from);
  const lying = b => b.tilt > 40 ? 'Прими упор лёжа' : Math.abs(b.sh.x - b.hp.x) < .6 * b.T ? 'Повернись боком к камере' : '';
  const sideways = (b, m = .5) => Math.abs(b.P[SH].x - b.P[SH + 1].x) > m * b.T ? 'Повернись боком к камере' : '';
  const flat = (b, min) => b.line >= min ? '' : b.sag > 0 ? 'Не прогибай поясницу' : 'Опусти таз';
  const EX = {
    /* отжимание можно снимать сбоку или спереди. Глубину меряем двумя способами сразу: угол в локте и насколько опустились плечи */
    push: { side: 1, need: [SH, EL, WR], key: EL, val: b => b.elbow, start: 'Прими упор лёжа, руки прямые',
      pos: b => (b.front ? b.tilt3 < 58 : b.tilt < 42) && b.high > .4 * Math.max(b.front ? Math.abs(b.P[SH].x - b.P[SH + 1].x) : 0, .5 * b.T) ? '' : 'Прими упор лёжа',
      v: (b, z) => { const e = Math.min(1.4, b.front ? part(b.elbow, 137, 103) : part(b.elbow, 148, 102)); return z ? (e + Math.min(1.4, part(b.high / z.high, .95, .66))) / 2 : e; }, back: (b, z) => EX.push.v(b, z) - .1,
      min: .35, bad: b => (b.front ? b.tilt3 > 66 : b.tilt > 50) ? 'Прими упор лёжа' : !b.front && b.ok(HP) && b.ok(KN) ? flat(b, 146) : '', low: 'Ниже, локти до прямого угла', top: 'Выпрямляй руки полностью' },
    squat: { need: [SH, HP, KN], key: KN, val: b => b.knee3, pos: b => b.tilt < 45 ? 'Встань прямо' : '', start: 'Встань прямо',
      v: b => part(b.thigh, .82, .2), min: .6, bad: (b, z) => b.tilt < 38 ? 'Не заваливай спину вперёд' : z && b.ok(HE) && b.ok(TO) && b.heel - z.heel > .2 ? 'Не отрывай пятки' : '', low: 'Ниже, бёдра до параллели', top: 'Выпрямляйся полностью' },
    lunge: { need: [SH, HP, KN, AN], key: KN, val: b => Math.min(...b.knees), pos: b => b.tilt < 50 ? 'Встань прямо' : sideways(b), start: 'Встань прямо, боком к камере',
      v: b => Math.min(part(Math.min(...b.knees), 155, 105), part(Math.max(...b.knees), 155, 125), part(b.feet / b.T, .35, .75)), back: b => part(Math.min(...b.knees), 150, 105),
      min: .6, bad: b => b.tilt < 55 ? 'Держи спину ровно' : '', low: 'Ниже, оба колена до прямого угла', top: 'Выпрямляйся полностью' },
    situp: { side: 1, need: [SH, HP, KN], key: HP, val: b => b.line, pos: b => b.tilt > 35 ? 'Ляг на спину, боком к камере' : b.ok(AN) && b.kneeS > 130 ? 'Согни колени' : '', start: 'Ляг на спину, согни колени',
      v: b => part(b.tilt, 24, 66), min: .6, bad: b => b.ok(AN) && b.kneeS > 135 ? 'Согни колени' : '', low: 'Поднимись до коленей', top: 'Опускайся до лопаток' },
    star: { need: [SH, WR, HP, AN], both: .4, key: SH, start: 'Встань прямо, руки вниз', pos: b => b.tilt < 60 ? 'Встань прямо' : '',
      v: b => Math.min(part(b.hands, .3, 1.15), part(b.feet / b.wide, 1.1, 1.6)), back: b => Math.max(part(b.hands, .35, 1.15), part(b.feet / b.wide, 1.2, 1.7)),
      min: .2, low: 'Шире ноги, руки над головой', top: 'Сводись полностью' },
    jump: { need: [SH, HP, KN, AN], key: KN, start: 'Встань прямо', pos: b => b.tilt < 60 ? 'Встань прямо' : '', jump: 1, low: 'Прыгай выше' },
    burpee: { side: 1, need: [SH, HP, KN], key: HP, start: 'Встань прямо, боком к камере', pos: b => b.tilt < 60 ? 'Встань прямо' : sideways(b, .7), burpee: 1, low: 'Выйди в упор лёжа' },
    plank: { side: 1, need: [SH, HP, KN], key: HP, val: b => b.line, start: 'Встань в планку боком к камере', hold: b => lying(b) || (b.prop < .22 ? 'Подними корпус' : '') || flat(b, 157) || (b.ok(AN) && b.kneeS < 145 ? 'Выпрями ноги' : '') },
    sideplank: { side: 1, need: [SH, HP, KN], key: HP, val: b => b.line, start: 'Встань в боковую планку', hold: b => b.tilt > 50 ? 'Встань в боковую планку' : b.prop < .22 ? 'Подними корпус' : b.line < 155 ? (b.sag > 0 ? 'Подними таз' : 'Опусти таз') : b.ok(AN) && b.kneeS < 145 ? 'Выпрями ноги' : '' },
    chair: { need: [SH, HP, KN], key: KN, val: b => b.knee3, start: 'Сядь к стене, спина прижата', hold: b => b.tilt < 65 ? 'Прижми спину к стене' : b.thigh > .34 ? 'Сядь ниже' : b.thigh < -.3 ? 'Поднимись чуть выше' : '' }
  };
  const COMMON = ['Встань в кадр целиком', 'Начинай', 'Держи', 'Медленнее, без рывков', 'Выпрыгни, руки вверх', 'Подход закончен', 'Ещё 1', 'Ещё 2', 'Ещё 3'];
  const PHRASES = [...new Set([...COMMON, ...Object.values(PART).map(p => 'Не вижу ' + p), 'Отойди на шаг назад', ...Object.values(EX).flatMap(x => [x.start, x.low, x.top]),
    'Прими упор лёжа', 'Повернись боком к камере', 'Не прогибай поясницу', 'Опусти таз', 'Подними таз', 'Подними корпус', 'Не заваливай спину вперёд', 'Не отрывай пятки', 'Держи спину ровно',
    'Ляг на спину, боком к камере', 'Согни колени', 'Встань в боковую планку', 'Выпрями ноги', 'Прижми спину к стене', 'Сядь ниже', 'Поднимись чуть выше'].filter(Boolean))];

  /* СУДЬЯ. feed() получает точки кадра и отвечает: подсказка, засчитан ли повтор, идёт ли время.
     Секунды: now в миллисекундах */
  function judge(kind, goal) {
    const x = EX[kind];
    let go = false, since = 0, seen = 0, last = 0, act = 0, n = 0, left = goal.sec || 0, brk = 0, z = null;
    let mv = null, floor = null, hipY = 0, off = 0, stage = 0, val = 0, sm = null;
    const out = (cue, cls = '', o = {}) => ({ cue, cls, n, left, go, val, ...o });
    const miss = t => out(t, 'bad', { miss: true });
    const rep = now => {
      n++; act = now; const l = goal.reps - n;
      return l <= 0 ? out('Подход закончен', 'good', { rep: true, done: true }) : out(l < 4 ? 'Ещё ' + l : 'Засчитано', 'good', { rep: true, talk: l < 4 });
    };
    function feed(res, k, now) {
      const dt = last ? Math.min(.25, (now - last) / 1000) : 0; last = now; if (!act) act = now;
      const lm = res && res.landmarks && res.landmarks[0], w = res && res.worldLandmarks && res.worldLandmarks[0];
      let lost = 'Встань в кадр целиком', b = null;
      if (lm && w) {
        b = measure(lm, w, k); lost = '';
        /* если человек стоит боком, дальние рука и нога закрыты: модель их угадывает, поэтому к ним требования мягче */
        for (const i of x.need) {
          const q = x.side && !(b.front && kind === 'push') ? [b.P[i + b.s]] : [b.P[i], b.P[i + 1]];
          if (i === WR && !x.side && q.some(p => p.y < .04)) continue; // поднятые руки вышли за верхний край: это не ошибка
          if (q.some(p => !p.in)) { lost = 'Отойди на шаг назад'; break; }
          if (Math.max(...q.map(p => p.v)) < .35 || q.some(p => p.v < (x.both || .08))) { lost = 'Не вижу ' + PART[i]; break; }
        }
      }
      const idle = (now - act) / 1000 > (goal.reps ? 45 : go ? 8 : 40);
      if (idle) return out('', '', { fail: goal.reps ? 'Слишком долго не было верных повторов.' : 'Поза прервалась.' });
      if (lost) { if (seen && now - seen < 1200) return out(null); since = 0; if (x.hold) go = go && now - seen < 8000; else mv = null; return out(lost, go ? 'bad' : '', { talk: true }); }
      seen = now;
      if (x.val) { const q = x.val(b); sm = sm == null ? q : sm + (q - sm) * .6; val = Math.round(sm); }

      /* удержание: время идёт, только пока поза верная */
      if (x.hold) {
        const no = x.hold(b);
        if (!go) { if (no) { since = 0; return out(x.start, '', { talk: true }); } since = since || now; if (now - since < 700) return out('Держи'); go = true; act = now; return out('Держи', 'good', { start: true, talk: true }); }
        if (no) { brk += dt; return brk > .5 ? out(no, 'bad', { talk: true }) : out(null); }
        brk = 0; act = now; left = Math.max(0, left - dt);
        return left <= 0 ? out('Подход закончен', 'good', { done: true }) : out('Держи', 'good', { ok: true });
      }

      /* старт: занял верхнюю точку по стандарту и постоял полсекунды */
      const no = x.pos(b), v = x.v ? x.v(b, z) : 0, back = x.back ? x.back(b, z) : v;
      if (!go) {
        if (no || back > .12) { since = 0; return out(no || x.start, '', { talk: true }); }
        since = since || now; if (now - since < 350) return out(x.start);
        go = true; act = now; z = b; floor = b.ankle; hipY = b.hp.y; return out('Начинай', 'good', { start: true, talk: true });
      }

      /* прыжок: обе стопы оторвались от пола. Уровень пола подстраивается сам */
      if (x.jump) {
        const up = (floor - b.ankle) / b.T, hip = (hipY - b.hp.y) / b.T; // таз тоже должен взлететь: так присед и наклон не сойдут за прыжок
        if (!mv) {
          if (up > .06) mv = { t: now, max: up, hip }; else { floor += (b.ankle - floor) * .2; if (b.thigh > .85 && b.tilt > 70) hipY += (b.hp.y - hipY) * .2; }
          return out(null);
        }
        mv.max = Math.max(mv.max, up); mv.hip = Math.max(mv.hip, hip);
        if (up < .04) { const q = mv; mv = null; floor = b.ankle; return q.hip < .05 ? out(null) : q.max >= .14 ? rep(now) : q.max > .09 ? miss(x.low) : out(null); }
        if (now - mv.t > 1200) { mv = null; floor = b.ankle; }
        return out(null);
      }

      /* бёрпи: стоя, упор лёжа с прямым телом, снова стоя и прыжок. Прыжок виден по рукам над головой или по стопам в воздухе.
         Хватает одной руки: боком к камере вторую закрывает тело */
      if (x.burpee) {
        if (stage === 0 && b.tilt < 50) { stage = 1; off = now; }
        if (stage === 1) {
          if (b.tilt < 42 && b.line > 138 && (!b.ok(AN) || b.kneeS > 125)) { stage = 2; mv = null; return out('Выпрыгни, руки вверх', 'good', { talk: true }); }
          if (b.tilt > 70 && now - off > 700) { stage = 0; return miss(x.low); }
        }
        if (stage === 2) {
          if (b.tilt > 62 && b.thigh > .6) {
            mv = mv || { t: now, floor: b.ankle }; mv.floor = Math.max(mv.floor, b.ankle);
            const hand = Math.max(...[0, 1].filter(q => b.P[WR + q].v > .3).map(q => (b.hp.y - b.P[WR + q].y) / b.T), 0);
            if (hand > 1.1 || (b.ok(AN) && b.thigh > .8 && (mv.floor - b.ankle) / b.T > .12)) { stage = 0; mv = null; return rep(now); }
            if (now - mv.t > 1500) return out('Выпрыгни, руки вверх', 'bad', { talk: true });
          } else if (mv && b.tilt < 50) { const stood = now - mv.t > 250; mv = null; if (stood) { stage = 1; off = now; return miss('Выпрыгни, руки вверх'); } } // встал без прыжка и пошёл вниз
        }
        return out(null);
      }

      /* обычный повтор: вниз до стандарта и обратно до стандарта */
      if (!mv) { if (v > .3) mv = { t: now, max: v, min: v, bad: 0, why: '' }; else { if (z && v < .1) z = b; return out(null); } }
      const f = x.bad ? x.bad(b, z) : '';
      if (f) { mv.bad += dt; mv.why = f; }
      if (v > mv.max) { mv.max = v; mv.min = v; } else mv.min = Math.min(mv.min, v);
      if (back <= .04) {
        const q = mv; mv = null;
        if (q.max < 1) return q.max > .4 ? miss(x.low) : out(null);
        if (q.bad > .35) return miss(q.why);
        if ((now - q.t) / 1000 < x.min) return miss('Медленнее, без рывков');
        return rep(now);
      }
      /* пошёл вниз снова, не дойдя до верхней точки */
      if (mv.max >= .8 && mv.min < .6 && v > mv.min + .3) { mv = { t: now, max: v, min: v, bad: 0, why: '' }; return miss(x.top); }
      return mv.bad > .35 ? out(f || mv.why, 'bad', { talk: true }) : out(null, '', { deep: v >= 1 });
    }
    return { feed };
  }

  /* СКЕЛЕТ поверх видео: линии, точки на суставах и угол у главного сустава. Картинка зеркальная, поэтому цифру переворачиваем */
  const BONES = [[11, 12], [11, 23], [12, 24], [23, 24], [11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28], [27, 29], [29, 31], [27, 31], [28, 30], [30, 32], [28, 32]];
  const DOTS = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32];
  function draw(c, lm, kind, r, col) {
    const g = c.getContext('2d'), W = c.width, H = c.height, u = Math.max(W, H) / 160;
    g.clearRect(0, 0, W, H); if (!lm) return;
    const x = EX[kind], s = lm.reduce((a, p, i) => i > 10 && i < 29 ? a + (i % 2 ? -1 : 1) * (p.visibility ?? 1) : a, 0) > 0 ? 1 : 0;
    const on = p => (p.visibility ?? 1) > .4, X = p => p.x * W, Y = p => p.y * H;
    g.lineCap = 'round'; g.lineWidth = u * 1.5; g.strokeStyle = col;
    for (const [a, b] of BONES) if (on(lm[a]) && on(lm[b])) { g.beginPath(); g.moveTo(X(lm[a]), Y(lm[a])); g.lineTo(X(lm[b]), Y(lm[b])); g.stroke(); }
    for (const i of DOTS) if (on(lm[i])) {
      const key = (i === x.key || i === x.key + 1) && (!x.side || i === x.key + s);
      g.beginPath(); g.arc(X(lm[i]), Y(lm[i]), u * (key ? 2.7 : 1.7), 0, 7); g.fillStyle = key ? col : '#fff'; g.fill(); g.lineWidth = u * .7; g.strokeStyle = key ? '#fff' : col; g.stroke();
    }
    const k = lm[x.key + s];
    if (x.val && r.val && on(k)) {
      g.save(); g.translate(X(k), Y(k) - u * 5); g.scale(-1, 1); g.font = `700 ${u * 8}px system-ui,sans-serif`; g.textAlign = 'center'; g.lineWidth = u * 1.6; g.strokeStyle = '#000a'; g.fillStyle = '#fff';
      g.strokeText(r.val + '°', 0, 0); g.fillText(r.val + '°', 0, 0); g.restore();
    }
  }

  /* ГОЛОС. Живой мужской голос записан в папке voice. Если её нет, берём мужской русский голос телефона,
     а если и его нет, молчим: остаются звуки и крупный текст */
  let clips = null, ctx = null, now = null, said = '', saidT = -1e9;
  const voices = () => { try { return speechSynthesis.getVoices(); } catch (e) { return []; } };
  const male = () => voices().find(v => /^ru/i.test(v.lang) && /dmitr|дмитр|yuri|юри|pavel|павел|maxim|максим|artem|артём/i.test(v.name));
  voices();
  async function voiceOn(ac) {
    ctx = ac; if (clips) return; clips = new Map();
    try {
      const base = HOME + 'voice/', r = await fetch(base + 'list.json'); if (!r.ok) return;
      const list = await r.json();
      await Promise.all(Object.entries(list).map(async ([t, f]) => { try { clips.set(t, await ctx.decodeAudioData(await (await fetch(base + f)).arrayBuffer())); } catch (e) {} }));
    } catch (e) {}
  }
  function hush() { try { now && now.stop(); } catch (e) {} now = null; try { speechSynthesis.cancel(); } catch (e) {} said = ''; saidT = -1e9; }
  function say(t) {
    const n = performance.now(); if (!t || (t === said && n - saidT < 4000) || n - saidT < 700) return; said = t; saidT = n;
    try {
      const c = clips && clips.get(t);
      if (c) { try { now && now.stop(); } catch (e) {} now = ctx.createBufferSource(); now.buffer = c; now.connect(ctx.destination); now.start(); return; }
      const m = male(); if (!m) return;
      speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = 'ru-RU'; u.voice = m; speechSynthesis.speak(u);
    } catch (e) {}
  }

  /* включает камеру. Если её ещё не отпустили после прошлого раза, пробует снова. 30 кадров в секунду, чтобы успевать за быстрыми движениями */
  async function camera() {
    for (let i = 0; ; i++) {
      try { return await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } }, audio: false }); }
      catch (e) { if (i > 2 || !e || e.name === 'NotAllowedError' || !navigator.mediaDevices) throw e; await new Promise(r => setTimeout(r, 700)); }
    }
  }
  /* СМОТРИТ КАДРЫ. on(r) вызывается на каждый кадр, alive() говорит, не закрыли ли камеру */
  async function run(video, canvas, kind, goal, alive, on, colors) {
    const model = await load(); if (!alive()) return;
    const j = judge(kind, goal); let last = -1, stamp = 0, col = colors[0], hold = 0;
    const step = t => {
      if (!alive()) return; requestAnimationFrame(step);
      if (video.readyState < 2 || !video.videoWidth || video.currentTime === last) return; last = video.currentTime;
      const s = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight)), W = Math.round(video.videoWidth * s), H = Math.round(video.videoHeight * s);
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      stamp = Math.max(stamp + 1, Math.round(t));
      let res; try { res = model.detectForVideo(video, stamp); } catch (e) { return; }
      const r = j.feed(res, video.videoWidth / video.videoHeight, t);
      if (r.cls || t > hold) { col = r.cls === 'bad' ? colors[2] : r.cls === 'good' || r.deep ? colors[1] : colors[0]; if (r.cls) hold = t + 500; }
      draw(canvas, res.landmarks[0], kind, r, col);
      if (r.talk || r.miss) say(r.cue);
      on(r);
    };
    requestAnimationFrame(step);
  }
  /* куда поставить телефон */
  const place = k => k === 'push' ? 'Поставь телефон на пол перед собой или сбоку, в одном-двух шагах. Должны быть видны плечи и руки.'
    : ['situp', 'plank', 'sideplank'].includes(k) ? 'Поставь телефон на пол сбоку, в двух шагах, лучше горизонтально. Должно быть видно тело от плеч до колен.'
    : k === 'squat' || k === 'chair' ? 'Поставь телефон у стены, в двух шагах. Должно быть видно тело от головы до колен.'
    : 'Поставь телефон у стены, в двух-трёх шагах. Должно быть видно всё тело.';
  /* пока идёт упражнение: экран не гаснет и поворачивается вместе с телефоном (в APK это делает Android) */
  const screenOn = on => {
    try { window.Native.awake(on); } catch (e) {}
    try { window.Native.turn(on); } catch (e) {}
    if (!window.Native) try { if (on) screen.orientation.lock('any').catch(() => {}); else screen.orientation.unlock(); } catch (e) {}
  };
  return { load, camera, judge, measure, draw, run, say, hush, voiceOn, EX, PHRASES, place, screenOn };
})();
