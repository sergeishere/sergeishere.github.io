import { BoxGeometry, BufferAttribute, BufferGeometry, Camera, ClampToEdgeWrapping, CustomBlending, DataTexture, DepthTexture, DoubleSide, FrontSide, GLSL3, LinearFilter, Matrix4, Mesh, NearestFilter, OneFactor, OneMinusSrcAlphaFactor, RawShaderMaterial, RedFormat, Scene, UnsignedByteType, UnsignedIntType, Vector2, Vector3, Vector4, WebGLRenderer, WebGLRenderTarget } from 'three';
import { linear, load, palette } from './plates.js';
import * as glsl from './shaders.js';

const VIEW = 24 * Math.PI / 180, HOME = 28 * Math.PI / 180, TURN = 40; // секунд на оборот
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), smooth = t => t * t * (3 - 2 * t);
const wrap = a => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

/** Сцена: камера и управление повторяют ModelView.swift, к ним добавлено медленное вращение. */
export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    this.phone = matchMedia('(pointer: coarse)').matches;
    this.calm = matchMedia('(prefers-reduced-motion: reduce)');
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: true });
    this.renderer.autoClear = false;
    this.camera = { azimuth: HOME, elevation: 0.4, distance: 1, target: new Vector3() };
    this.models = new Map(); this.speed = 0; this.drift = 0; this.resumeAt = 0; this.held = false; this.pointers = new Map(); this.bounds = 0; this.showsBounds = false;
    this.onCamera = () => {};
    const map = new WebGLRenderTarget(this.phone ? 1024 : 2048, this.phone ? 1024 : 2048, { minFilter: NearestFilter, magFilter: NearestFilter });
    map.depthTexture = new DepthTexture(map.width, map.height, UnsignedIntType); this.map = map;
    const u = this.uniforms = {
      viewProjection: { value: new Matrix4() }, shadowMatrix: { value: new Matrix4() }, shadowMap: { value: map.depthTexture }, keyDirection: { value: new Vector3() }, softness: { value: 0.13 },
      top: { value: new Vector3() }, bottom: { value: new Vector3() }, screen: { value: new Vector2() }, eye: { value: new Vector3() }, palette: { value: palette.map(c => new Vector3(...linear(c))) },
      low: { value: new Vector3() }, size: { value: new Vector3() }, ground: { value: new Vector4() }, reach: { value: 1 }, shade: { value: null }, color: { value: new Vector3() }, alpha: { value: 0 },
    };
    const material = (vertexShader, fragmentShader, extra = {}, uniforms = u) => new RawShaderMaterial({ glslVersion: GLSL3, vertexShader, fragmentShader, uniforms, side: DoubleSide, defines: this.phone ? { BLOCKERS: 8, TAPS: 14 } : { BLOCKERS: 14, TAPS: 28 }, ...extra });
    const quad = new BufferGeometry(); quad.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3)); quad.setIndex([0, 1, 2, 2, 1, 3]);
    const add = (scene, geometry, mat, order) => { const m = new Mesh(geometry, mat); m.frustumCulled = false; m.renderOrder = order; scene.add(m); return m; };
    this.scene = new Scene(); this.shadows = new Scene(); this.eye = new Camera();
    add(this.scene, quad, material(glsl.screenVertex, glsl.screenFragment, { depthTest: false, depthWrite: false }), 0);
    this.floor = add(this.scene, quad, material(glsl.groundVertex, glsl.groundFragment), 1);
    this.body = add(this.scene, new BufferGeometry(), material(glsl.modelVertex, glsl.modelFragment), 2);
    this.box = add(this.scene, new BoxGeometry(), material(glsl.boxVertex, glsl.boxFragment, { transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor }), 3);
    this.caster = add(this.shadows, this.body.geometry, material(glsl.place, glsl.nothing, { polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 1 }, { viewProjection: u.shadowMatrix, low: u.low, size: u.size }), 0);
    this.listen();
    new ResizeObserver(() => this.resize()).observe(canvas); this.resize();
    this.seen = true; new IntersectionObserver(([e]) => { this.seen = e.isIntersecting; this.wake(); }).observe(canvas);
    document.addEventListener('visibilitychange', () => this.wake());
  }

  async model(id) {
    if (!this.models.has(id)) this.models.set(id, load(id).then(m => {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(m.position, 4, true)); g.setAttribute('normal', new BufferAttribute(m.normal, 4, true)); g.setAttribute('extra', new BufferAttribute(m.extra, 4, true)); g.setIndex(new BufferAttribute(m.indices, 1));
      const shade = new DataTexture(m.shade, m.side, m.side, RedFormat, UnsignedByteType); shade.minFilter = shade.magFilter = LinearFilter; shade.wrapS = shade.wrapT = ClampToEdgeWrapping; shade.unpackAlignment = 1; shade.needsUpdate = true;
      const size = m.high.map((h, k) => h - m.low[k]), points = [];
      for (let i = 0; i < m.count; i += 9) points.push([0, 1, 2].map(k => m.low[k] + size[k] * m.position[i * 4 + k] / 65535 - m.center[k]));
      return { ...m, size, points, geometry: g, texture: shade };
    }).catch(e => { this.models.delete(id); throw e; }));
    return this.models.get(id);
  }

  async show(id) {
    this.wanted = id;
    const m = await this.model(id);
    if (this.wanted !== id) return null;
    const first = !this.current; this.current = m;
    this.body.geometry = this.caster.geometry = m.geometry;
    const u = this.uniforms; u.low.value.set(...m.low); u.size.value.set(...m.size); u.ground.value.set(m.center[0], m.center[1], m.floor, m.radius * 4); u.reach.value = m.reach; u.shade.value = m.texture;
    const home = this.home(); this.held = false; this.drift = 0; this.camera = home;
    if (!first && !this.calm.matches) { this.camera = { ...home, distance: home.distance * 1.35 }; this.fly(home, 0.55); }
    this.wake();
    return m;
  }

  setBackdrop(b) { this.uniforms.top.value.set(...linear(b.top)); this.uniforms.bottom.value.set(...linear(b.bottom)); this.uniforms.color.value.set(...(b.dark ? [1, 1, 1] : linear('#007AFF'))); this.wake(); }

  // Камера
  axes({ azimuth: a, elevation: e } = this.camera) {
    const back = new Vector3(Math.sin(a) * Math.cos(e), -Math.cos(a) * Math.cos(e), Math.sin(e)), right = new Vector3(Math.cos(a), Math.sin(a), 0);
    return { back, right, up: back.clone().cross(right) };
  }
  home() {
    const [x, y, z] = this.current.size, flat = clamp((z / Math.max(x, y) - 0.05) / 0.55, 0, 1);
    return this.framing(HOME, (24 + 24 * (1 - smooth(flat))) * Math.PI / 180);
  }
  /** Кадр, в который модель помещается при любом повороте вокруг своей оси. */
  framing(azimuth, elevation) {
    const m = this.current, half = Math.tan(VIEW / 2), { clientWidth: w, clientHeight: h } = this.canvas, high = half * this.fill.y, wide = half * this.fill.x * w / Math.max(1, h);
    const s = Math.sin(elevation), c = Math.cos(elevation); let side = 0, over = -1e9, under = -1e9;
    for (const [px, py, pz] of m.points) {
      const r = Math.hypot(px, py); side = Math.max(side, r + wide * pz * s);
      for (const q of [r, -r]) { const y = pz * c - q * s, depth = pz * s + q * c; over = Math.max(over, y + high * depth); under = Math.max(under, -y + high * depth); } // повёрнута к камере и от неё
    }
    const lift = c > 0.2 ? (over - under) / 2 / c : 0, target = new Vector3(...m.center); target.z += lift;
    return { azimuth, elevation, target, distance: Math.max(side / wide, (over + under) / (2 * high)) - lift * s };
  }
  fly(to, seconds = 0.38) {
    this.speed = 0;
    if (this.calm.matches) { this.camera = to; this.flight = null; } else this.flight = { from: this.camera, to: { ...to, azimuth: this.camera.azimuth + wrap(to.azimuth - this.camera.azimuth) }, start: performance.now(), seconds };
    this.wake();
  }
  goHome() { this.held = false; this.resumeAt = 0; this.fly(this.home()); }
  look([x, y, z]) {
    const flat = Math.hypot(x, y), a = this.camera.azimuth;
    this.held = true; this.drift = 0;
    this.fly(this.framing(flat ? a + wrap(Math.atan2(x, -y) - a) : Math.round(a / (Math.PI / 2)) * Math.PI / 2, Math.atan2(z, flat)));
  }
  touched(wait = 3500) { this.flight = null; this.held = false; this.drift = 0; this.resumeAt = performance.now() + wait; this.wake(); }
  orbit(dx, dy) {
    const c = this.camera; this.camera = { ...c, azimuth: c.azimuth - dx * 0.009, elevation: clamp(c.elevation + dy * 0.009, -Math.PI / 2, Math.PI / 2) }; this.touched();
  }
  pan(dx, dy) {
    const { right, up } = this.axes(), k = 2 * this.camera.distance * Math.tan(VIEW / 2) / Math.max(1, this.canvas.clientHeight), r = this.current.radius, c = this.current.center;
    const t = this.camera.target.clone().addScaledVector(up, dy * k).addScaledVector(right, -dx * k), off = t.clone().sub(new Vector3(...c)).clampLength(0, r);
    this.camera = { ...this.camera, target: off.add(new Vector3(...c)) }; this.touched();
  }
  zoom(factor) { const r = this.current.radius; this.camera = { ...this.camera, distance: clamp(this.camera.distance * factor, r * 1.5, r * 14) }; this.touched(); }

  // Мышь, трекпад, пальцы, клавиатура
  /** Попадает ли точка экрана в прямоугольник модели с запасом на палец. */
  covers({ clientX, clientY }) {
    const box = this.canvas.getBoundingClientRect(), [cx, cy, cz] = this.current.center, spare = 20; let l = 1e9, r = -1e9, t = 1e9, b = -1e9;
    for (const [px, py, pz] of this.current.points) {
      const p = new Vector3(px + cx, py + cy, pz + cz).applyMatrix4(this.uniforms.viewProjection.value), x = box.left + (p.x + 1) / 2 * box.width, y = box.top + (1 - p.y) / 2 * box.height;
      l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y);
    }
    return clientX > l - spare && clientX < r + spare && clientY > t - spare && clientY < b + spare;
  }
  listen() {
    const c = this.canvas, on = (n, f, o) => c.addEventListener(n, f, o); let engaged = false, last = 0;
    on('pointerdown', e => { if (!this.current) return; engaged = true; try { c.setPointerCapture(e.pointerId); } catch {} this.pointers.set(e.pointerId, [e.clientX, e.clientY]); this.speed = 0; this.touched(); c.classList.add('grabbing'); });
    on('pointermove', e => {
      const was = this.pointers.get(e.pointerId); if (!was) return;
      const dx = e.clientX - was[0], dy = e.clientY - was[1], all = this.pointers;
      if (all.size === 2) {
        const other = [...all].find(([id]) => id !== e.pointerId)[1], far = p => Math.hypot(p[0] - other[0], p[1] - other[1]);
        this.zoom(clamp(far(was) / Math.max(1, far([e.clientX, e.clientY])), 0.8, 1.25)); this.pan(dx / 2, dy / 2);
      } else if (e.shiftKey || e.buttons & 6) this.pan(dx, dy);
      else { const now = performance.now(), dt = Math.max(8, now - last); this.speed = this.speed * 0.6 + -dx * 0.009 / dt * 400; last = now; this.moved = now; this.orbit(dx, dy); }
      all.set(e.pointerId, [e.clientX, e.clientY]);
    });
    // Палец на модели вращает её в любую сторону, на пустом фоне — листает страницу (touch-action: pan-y). Двойное касание браузер после этого не сообщает, считаем сами.
    let tapped = 0, start = null;
    on('touchstart', e => {
      const [touch, other] = e.touches; start = null; if (!this.current || !(other || this.covers(touch))) return;
      e.preventDefault(); if (other) tapped = 0; else start = [touch.clientX, touch.clientY];
    }, { passive: false });
    on('touchend', e => {
      const touch = e.changedTouches[0], still = start && Math.hypot(touch.clientX - start[0], touch.clientY - start[1]) < 10, now = performance.now(); start = null;
      if (still && now - tapped < 350) { tapped = 0; this.goHome(); } else tapped = still ? now : 0;
    });
    const up = e => { if (!this.pointers.delete(e.pointerId)) return; if (performance.now() - (this.moved ?? 0) > 60 || this.calm.matches) this.speed = 0; if (!this.pointers.size) c.classList.remove('grabbing'); this.touched(); };
    on('pointerup', up); on('pointercancel', up); on('contextmenu', e => e.preventDefault()); on('dblclick', () => this.goHome());
    c.parentElement.addEventListener('pointerleave', () => { engaged = false; });
    // Прокрутка страницы важнее: приближаем щипком, после нажатия на модель или когда страница и так помещается целиком.
    on('wheel', e => {
      const page = document.scrollingElement; if (!this.current || !(e.ctrlKey || engaged || page.scrollHeight <= page.clientHeight + 1)) return;
      e.preventDefault(); this.speed = 0; const step = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY; this.zoom(Math.exp(clamp(step, -60, 60) * (e.ctrlKey ? 0.012 : 0.004)));
    }, { passive: false });
    let pinch = 1; // Safari сообщает о щипке на трекпаде по-своему
    on('gesturestart', e => { e.preventDefault(); pinch = e.scale; }); on('gesturechange', e => { e.preventDefault(); if (this.current && !this.pointers.size) { this.zoom(pinch / e.scale); pinch = e.scale; } });
    on('keydown', e => {
      const act = { ArrowLeft: () => this.orbit(-14, 0), ArrowRight: () => this.orbit(14, 0), ArrowUp: () => this.orbit(0, -14), ArrowDown: () => this.orbit(0, 14), '+': () => this.zoom(0.88), '=': () => this.zoom(0.88), '-': () => this.zoom(1 / 0.88), 0: () => this.goHome(), ' ': () => { this.held = !this.held; this.resumeAt = 0; this.wake(); } }[e.key];
      if (act && this.current && !e.metaKey && !e.ctrlKey) { e.preventDefault(); act(); }
    });
  }

  // Кадры
  resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas; if (!w || !h) return;
    this.fill = { x: 0.72, y: h < 420 ? 0.62 : 0.68 };
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); this.renderer.setSize(w, h, false); this.renderer.getDrawingBufferSize(this.uniforms.screen.value);
    if (this.current && !this.flight) { const f = this.framing(this.camera.azimuth, this.camera.elevation); this.camera = { ...this.camera, distance: f.distance, target: f.target }; }
    this.wake();
  }
  wake() { if (!this.frame && this.current && this.seen && !document.hidden) { this.time = performance.now(); this.frame = requestAnimationFrame(t => this.tick(t)); } }
  tick(now) {
    this.frame = 0; const dt = clamp((now - this.time) / 1000, 0, 0.05); this.time = now; let busy = this.pointers.size > 0;
    if (this.flight) {
      const { from, to, start, seconds } = this.flight, t = clamp((now - start) / 1000 / seconds, 0, 1), k = smooth(t), mix = n => from[n] + (to[n] - from[n]) * k;
      this.camera = { azimuth: mix('azimuth'), elevation: mix('elevation'), distance: mix('distance'), target: from.target.clone().lerp(to.target, k) }; if (t >= 1) this.flight = null; busy = true;
    } else if (!busy) {
      let turn = 0;
      if (Math.abs(this.speed) > 0.02) { turn += this.speed * dt; this.speed *= Math.exp(-dt * 3.2); busy = true; }
      if (!this.calm.matches && !this.held) { busy = true; if (now > this.resumeAt) this.drift = Math.min(1, this.drift + dt / 1.2); turn -= smooth(this.drift) * 2 * Math.PI / TURN * dt; }
      if (turn) this.camera = { ...this.camera, azimuth: this.camera.azimuth + turn };
    }
    const goal = this.showsBounds ? 1 : 0; if (this.bounds !== goal) { this.bounds = goal > this.bounds ? Math.min(1, this.bounds + dt * 7) : Math.max(0, this.bounds - dt * 7); busy = true; }
    this.draw(); if (busy) this.frame = requestAnimationFrame(t => this.tick(t));
  }
  draw() {
    const { renderer, uniforms: u, current: m, camera } = this, { back: b, right: r, up } = this.axes(), eye = u.eye.value.copy(camera.target).addScaledVector(b, camera.distance), c = new Vector3(...m.center);
    const f = 1 / Math.tan(VIEW / 2), depth = eye.clone().sub(c).dot(b), near = Math.max(depth - m.radius * 1.05, m.radius * 0.01), far = Math.max(depth, 0) + m.radius * 7, aspect = u.screen.value.x / u.screen.value.y;
    u.viewProjection.value.set(f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), 2 * far * near / (near - far), 0, 0, -1, 0)
      .multiply(new Matrix4().set(r.x, r.y, r.z, -r.dot(eye), up.x, up.y, up.z, -up.dot(eye), b.x, b.y, b.z, -b.dot(eye), 0, 0, 0, 1));
    // Свет закреплён за камерой, как в приложении.
    const l = u.keyDirection.value.set(0, 0, 0.95).addScaledVector(r, -0.55).addScaledVector(b, 0.55).normalize(), lr = new Vector3(...(Math.abs(l.z) < 0.9 ? [0, 0, 1] : [1, 0, 0])).cross(l).normalize(), lu = l.clone().cross(lr), s = 1 / m.radius;
    u.shadowMatrix.value.set(lr.x * s, lr.y * s, lr.z * s, -lr.dot(c) * s, lu.x * s, lu.y * s, lu.z * s, -lu.dot(c) * s, -l.x * s, -l.y * s, -l.z * s, l.dot(c) * s, 0, 0, 0, 1);
    this.floor.visible = eye.z > m.floor; this.box.visible = this.bounds > 0; u.alpha.value = this.bounds;
    renderer.setRenderTarget(this.map); renderer.clear(); renderer.render(this.shadows, this.eye);
    renderer.setRenderTarget(null); renderer.clear(); renderer.render(this.scene, this.eye);
    this.onCamera({ right: r.toArray(), up: up.toArray(), back: b.toArray() });
  }
}
