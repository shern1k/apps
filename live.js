/* Живое фото: настоящий снимок рисует видеокарта, ближнее сдвигается сильнее дальнего, поэтому видно глубину.
   Озеро: рябь, туман, облака и солнце. Зал: лучи из окон и пыль. Мел: облако и крупинки.
   Нет видеокарты или просят меньше движения: остаётся обычное фото <img>, которое лежит под холстом. */
window.Live = (() => {
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const VERT = 'attribute vec2 a;varying vec2 v;void main(){v=vec2(a.x*.5+.5,.5-a.y*.5);gl_Position=vec4(a,0.,1.);}';
  const HEAD = `precision highp float;varying vec2 v;uniform sampler2D P,L;uniform float T,I,B,S;uniform vec2 R,K;uniform vec3 C;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fog(vec2 p){return n(p)*.55+n(p*2.1+7.)*.3+n(p*4.3+3.)*.15;}
float lum(vec3 c){return dot(c,vec3(.3,.59,.11));}
vec3 soft(vec2 u){vec2 e=vec2(.018,.012);return (texture2D(L,u).rgb*2.+texture2D(L,u+e).rgb+texture2D(L,u-e).rgb+texture2D(L,u+vec2(e.x,-e.y)).rgb+texture2D(L,u+vec2(-e.x,e.y)).rgb)/6.;}
float dust(vec2 u,float z,vec2 go){vec2 q=u*z+go*T,i=floor(q),f=fract(q)-.5;float r=h(i);vec2 o=(vec2(h(i+3.),h(i+9.))-.5)*.7+.12*vec2(sin(T*.7+r*40.),cos(T*.6+r*60.));return step(.55,r)*smoothstep(.055*r+.012,0.,length(f-o))*(.45+.55*sin(T*(.5+r)+r*50.));}
vec2 cover(){float a=R.x/R.y;vec2 s=a<I?vec2(a/I,1.):vec2(1.,I/a);return .5+(v-.5)*s/C.z+C.xy;}
`;
  const KIND = {
    /* озеро: граница воды на снимке на высоте 0.694 */
    lake: `const float W=.694;void main(){vec2 u=cover();
float far=smoothstep(.72,.25,lum(texture2D(L,u).rgb))*smoothstep(.3,.42,u.y);
float k=(u.y-W)/(1.-W),d=u.y<W?.15+far*.85:.35+k*.65;u-=K*vec2(.034,.014)*d;k=(u.y-W)/(1.-W);
if(k>0.){float q=1./(k+.07);u.x+=(sin(q*15.+T*1.5)+.6*sin(q*27.-T*2.1+u.x*14.))*.0021*(k+.2);u.y+=sin(q*21.+T*1.8+sin(u.x*22.+T*.6)*1.3)*.0026*(k+.12);}
vec3 c=texture2D(P,u).rgb,l=soft(u);c=mix(c,l,B);float sky=smoothstep(.5,.75,lum(l));
float cl=smoothstep(.45,.8,fog(vec2(u.x*2.6-T*.022,u.y*6.+T*.004)))*sky*smoothstep(.62,.2,u.y);c=mix(c,vec3(1.),cl*.42);
float sy=mix(.66,.452,S);vec2 z=vec2((u.x-.53)*I,u.y-sy);float r=length(z),dk=mix(.12,1.,sky);vec3 w=vec3(1.,.77,.42);
if(k<0.){c*=mix(vec3(1.),vec3(1.,.8,.56),S*exp(-r*2.1)*.95);c*=mix(vec3(1.),vec3(.9,.9,1.),S*smoothstep(.45,.0,u.y)*.5);c+=vec3(1.,.93,.72)*(smoothstep(.044,.022,r)*.8+exp(-r*12.)*.5)*dk*smoothstep(.0,.35,S);}else c*=mix(vec3(1.),vec3(1.08,.93,.78),S*.7);
float my=W+(W-sy)*.5;vec2 m=vec2((u.x-.53)*I*2.2,(u.y-my)*.75);float gl=exp(-length(m)*4.5)*step(0.,k);float sp=smoothstep(.55,.95,n(vec2(u.x*20.+sin(u.y*90.+T)*.6,u.y*230.-T*1.4)));c+=w*gl*(.05+.3*S)+vec3(1.,.95,.8)*sp*gl*(.14+.42*S);
float mi=fog(vec2(u.x*3.2+T*.035,u.y*11.-T*.01));c=mix(c,vec3(.95,.98,.99),smoothstep(.35,.8,mi)*exp(-abs(u.y-W+.035)*17.)*.62);
gl_FragColor=vec4(c,1.);}`,
    /* зал: окна на высоте 0.31–0.41 */
    gym: `void main(){vec2 u=cover(),p=vec2(.5,.4);float d=clamp(length((u-p)*vec2(1.,1.15))*1.5,0.,1.);u-=K*vec2(.05,.03)*(d-.1);u=p+(u-p)*(1.-.018*d*sin(T*.28));
vec3 c=texture2D(P,u).rgb,l=soft(u);c=mix(c,l,B);float s=u.x+(u.y-.36)*.42,y=u.y-.34;
float b=smoothstep(.02,.1,s)*smoothstep(1.3,1.,s)*smoothstep(0.,.08,y)*exp(-y*2.6);b*=.35+.65*smoothstep(.3,.7,n(vec2(s*13.,T*.12)))*(.6+.4*fog(vec2(u.x*4.+T*.05,u.y*4.-T*.03)));
c+=vec3(.86,.84,.76)*b*.27*(.93+.07*sin(T*.9));
float t=dust(u+K*.03,9.,vec2(.05,.09))+dust(u+K*.05+.3,15.,vec2(-.04,.07))*.8;c+=vec3(1.,.95,.84)*t*(.12+b*1.2)*(1.-B);
c+=vec3(.72,.09,.04)*S*exp(-length((v-vec2(.8,1.))*vec2(1.,.8))*2.6)*.6;
gl_FragColor=vec4(c*mix(vec3(1.),vec3(1.05,1.,.92),.8),1.);}`,
    /* мел: рука стоит, облако плывёт, крупинки падают */
    chalk: `void main(){vec2 u=cover();vec3 l=texture2D(L,u).rgb;float hand=smoothstep(.02,.16,l.r-l.b);u-=K*vec2(.05,.03)*(.25+hand);
vec2 f=vec2(fog(u*5.+vec2(T*.11,-T*.16)),fog(u*5.+vec2(9.-T*.1,T*.13)))-.5;vec3 c=texture2D(P,u+f*.05*(1.-hand)).rgb;
float a=smoothstep(.42,.8,fog(vec2(u.x*3.2-T*.09,u.y*3.2-T*.16)))*exp(-length((u-vec2(.62,.45))*vec2(1.3,1.))*2.8);c+=vec3(.82,.8,.75)*a*.5*(1.-hand*.8);
float t=dust(u+K*.05,16.,vec2(-.25,-1.1))+dust(u+K*.08+.4,26.,vec2(.2,-1.7));c+=vec3(1.,.97,.9)*t*exp(-length(u-vec2(.62,.6))*2.2);
gl_FragColor=vec4(c,1.);}`
  };

  /* наклон телефона или палец на экране: от -1 до 1. Как держат телефон, так и «ровно»: ноль медленно подстраивается */
  const K = { x: 0, y: 0, X: 0, Y: 0, at: -1e9 };
  let g0 = null;
  addEventListener('deviceorientation', e => {
    if (e.gamma == null || e.beta == null) return;
    const g = [e.gamma, e.beta];
    if (!g0 || Math.abs(g[0] - g0[0]) > 60 || Math.abs(g[1] - g0[1]) > 60) g0 = g.slice();
    g0[0] += (g[0] - g0[0]) * .008; g0[1] += (g[1] - g0[1]) * .008;
    const c = x => Math.max(-1, Math.min(1, x / 22));
    K.X = c(g[0] - g0[0]); K.Y = c(g[1] - g0[1]); K.at = performance.now();
  }, { passive: true });
  addEventListener('pointermove', e => {
    if (performance.now() - K.at < 500) return;
    K.X = e.clientX / innerWidth * 2 - 1; K.Y = e.clientY / innerHeight * 2 - 1;
  }, { passive: true });
  const rest = e => { if (e.pointerType !== 'mouse') K.X = K.Y = 0; };
  addEventListener('pointerup', rest, { passive: true });
  addEventListener('pointercancel', rest, { passive: true });

  const all = new Set();
  let raf = 0, last = 0, lx = 9, ly = 9, slow = 0, seen = 0;
  /* 30 кадров в секунду хватает. Телефон не успевает: рисуем мельче, и так до трёх раз */
  function loop(t) {
    raf = requestAnimationFrame(loop);
    const dt = t - last;
    if (dt < 30) return;
    last = t;
    K.x += (K.X - K.x) * .12; K.y += (K.Y - K.y) * .12;
    let drew = false;
    all.forEach(s => { if (!s.cv.isConnected) s.free(); else drew = s.step(t / 1000) || drew; });
    if (drew && dt < 250) {
      seen++; if (dt > 45) slow++;
      if (seen >= 45) { if (slow > 22) all.forEach(s => s.less()); seen = slow = 0; }
    }
    /* предметы покачиваются сами, даже когда телефон лежит на столе */
    const ax = K.x + Math.sin(t / 1100) * .5, ay = K.y + Math.cos(t / 1500) * .4;
    if (Math.abs(ax - lx) + Math.abs(ay - ly) > .012) {
      lx = ax; ly = ay;
      document.querySelectorAll('[data-tilt]').forEach(e => { if (e.offsetParent) { e.style.setProperty('--tx', lx.toFixed(3)); e.style.setProperty('--ty', ly.toFixed(3)); } });
    }
  }
  const wake = () => { cancelAnimationFrame(raf); raf = 0; if (!document.hidden && !calm()) { last = 0; raf = requestAnimationFrame(loop); } };
  document.addEventListener('visibilitychange', wake);
  addEventListener('resize', () => all.forEach(s => s.set({})), { passive: true });
  wake();

  /* box: место, где уже лежит <img>. Холст ложится поверх, когда фото готово */
  function start(box, kind) {
    const img = box.querySelector('img'), cv = document.createElement('canvas');
    const now = { x: 0, y: 0, z: 1.08, b: 0, s: 0 }, to = { ...now };
    let gl = null, U = null, q = 1, ready = false, dirty = 2, run = true;
    const me = {
      cv,
      /* x, y, z: куда смотрит камера и насколько близко; b: размытие; s: солнце или красный свет; run: живёт или замерло */
      set(o) { if ('run' in o) run = o.run; Object.assign(to, o); delete to.run; dirty = 2; if (calm()) { Object.assign(now, to); me.draw(4); } return me; },
      less() { q = Math.max(.4, q * .7); dirty = 2; },
      free() { all.delete(me); const e = gl && gl.getExtension('WEBGL_lose_context'); gl = null; if (e) e.loseContext(); },
      step(t) {
        if (!ready || !gl) return false;
        let go = 0;
        for (const k in now) { const d = to[k] - now[k]; go += Math.abs(d); now[k] += d * .11; }
        if (go > .002) dirty = 2;
        if (!run && !dirty) return false;
        if (dirty) dirty--;
        return me.draw(t);
      },
      draw(t) {
        if (!ready || !gl) return false;
        const r = Math.min(devicePixelRatio || 1, 1.5) * q * (now.b > .9 ? .5 : 1), w = Math.round(cv.clientWidth * r), h = Math.round(cv.clientHeight * r);
        if (!w || !h) return false;
        if (Math.abs(cv.width - w) > 1 || Math.abs(cv.height - h) > 1) { cv.width = w; cv.height = h; }
        gl.viewport(0, 0, cv.width, cv.height);
        gl.uniform1f(U.T, t % 3000); gl.uniform1f(U.I, img.naturalWidth / img.naturalHeight); gl.uniform1f(U.B, now.b); gl.uniform1f(U.S, now.s);
        gl.uniform2f(U.R, cv.width, cv.height); gl.uniform3f(U.C, now.x, now.y, now.z * (1.025 + Math.sin(t * .37) * .025));
        gl.uniform2f(U.K, K.x + Math.sin(t * .45) * .5, K.y + Math.sin(t * .33) * .35);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        return true;
      }
    };
    function init() {
      try {
        gl = cv.getContext('webgl', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' });
        if (!gl) return;
        const pr = gl.createProgram();
        [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, HEAD + KIND[kind]]].forEach(([k, src]) => { const s = gl.createShader(k); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(pr, s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) console.warn(kind, gl.getShaderInfoLog(s)); });
        gl.linkProgram(pr);
        if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw 0;
        gl.useProgram(pr);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        const a = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
        U = {}; ['T', 'I', 'B', 'S', 'R', 'K', 'C', 'P', 'L'].forEach(k => U[k] = gl.getUniformLocation(pr, k));
        /* маленькая копия фото: из неё размытие и глубина */
        const lo = document.createElement('canvas'), x = lo.getContext('2d'), mid = document.createElement('canvas'), y = mid.getContext('2d');
        mid.width = 192; mid.height = 288; y.imageSmoothingQuality = 'high'; y.drawImage(img, 0, 0, 192, 288);
        lo.width = 32; lo.height = 48; x.imageSmoothingQuality = 'high'; x.drawImage(mid, 0, 0, 32, 48);
        [img, lo].forEach((p, i) => {
          gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, p);
          for (const [k, z] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, z);
        });
        gl.uniform1i(U.P, 0); gl.uniform1i(U.L, 1);
        ready = true; dirty = 2; Object.assign(now, to); me.draw(performance.now() / 1000); cv.style.opacity = 1;
      } catch (e) { me.free(); cv.remove(); }
    }
    cv.setAttribute('aria-hidden', 'true');
    cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;opacity:0;transition:opacity .4s';
    /* телефон забрал видеокарту: показываем простое фото, потом собираем заново */
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); ready = false; cv.style.opacity = 0; });
    cv.addEventListener('webglcontextrestored', () => { if (gl) init(); });
    box.append(cv); all.add(me);
    if (img.complete && img.naturalWidth) init(); else img.addEventListener('load', init, { once: true });
    return me;
  }
  return { start, tilt: K };
})();
