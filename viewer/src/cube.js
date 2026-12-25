// Куб направлений: перенос Sources/App/ViewCube.swift на Canvas 2D.
const sides = [
  { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1], name: 'FRONT' }, { n: [0, 1, 0], u: [-1, 0, 0], v: [0, 0, 1], name: 'BACK' },
  { n: [-1, 0, 0], u: [0, -1, 0], v: [0, 0, 1], name: 'LEFT' }, { n: [1, 0, 0], u: [0, 1, 0], v: [0, 0, 1], name: 'RIGHT' },
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0], name: 'TOP' }, { n: [0, 0, -1], u: [1, 0, 0], v: [0, -1, 0], name: 'BOTTOM' },
];
const INNER = 0.76, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)), blend = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);

export class Cube {
  constructor(canvas, { onPick, onDrag }) {
    this.canvas = canvas; this.pen = canvas.getContext('2d'); let pressed = null, dragging = false;
    const at = e => { const b = canvas.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    canvas.addEventListener('pointerdown', e => { pressed = at(e); dragging = false; try { canvas.setPointerCapture(e.pointerId); } catch {} });
    canvas.addEventListener('pointermove', e => {
      const p = at(e);
      if (!pressed) { this.hover(e.pointerType === 'mouse' ? this.direction(p) : null); return; }
      if (!dragging && Math.hypot(p[0] - pressed[0], p[1] - pressed[1]) < 3) return;
      dragging = true; this.hover(null); onDrag(e.movementX * 1.8, e.movementY * 1.8);
    });
    canvas.addEventListener('pointerup', () => { if (pressed && !dragging) { const d = this.direction(pressed); if (d) onPick(d); } pressed = null; });
    canvas.addEventListener('pointercancel', () => { pressed = null; }); canvas.addEventListener('pointerleave', () => this.hover(null));
  }
  hover(d) { if (String(d) !== String(this.hovered)) { this.hovered = d; this.canvas.style.cursor = d ? 'pointer' : ''; this.draw(); } }
  matrix(s) {
    const size = this.canvas.clientWidth, k = size / 2 / 1.76, { right: r, up: u } = this.view;
    return [dot(s.u, r) * k, -dot(s.u, u) * k, dot(s.v, r) * k, -dot(s.v, u) * k, size / 2 + dot(s.n, r) * k, size / 2 - dot(s.n, u) * k];
  }
  visible() { return this.view ? sides.filter(s => dot(s.n, this.view.back) > 0.03) : []; }
  direction([x, y]) {
    for (const s of this.visible()) {
      const [a, b, c, d, e, f] = this.matrix(s), det = a * d - b * c, p = (d * (x - e) - c * (y - f)) / det, q = (a * (y - f) - b * (x - e)) / det;
      if (Math.abs(p) > 1 || Math.abs(q) > 1) continue;
      const cell = v => Math.abs(v) <= INNER ? 0 : Math.sign(v); return s.n.map((n, i) => n + s.u[i] * cell(p) + s.v[i] * cell(q));
    }
    return null;
  }
  setBackdrop(b) { this.backdrop = b; this.draw(); }
  update(view) { this.view = view; this.draw(); }
  draw() {
    if (!this.view || !this.backdrop) return;
    const { canvas, pen, view } = this, scale = Math.min(devicePixelRatio, 3), size = canvas.clientWidth; if (!size) return;
    if (canvas.width !== Math.round(size * scale)) canvas.width = canvas.height = Math.round(size * scale);
    pen.setTransform(1, 0, 0, 1, 0, 0); pen.clearRect(0, 0, canvas.width, canvas.height);
    const dark = this.backdrop.dark, tint = blend(rgb(this.backdrop.top), rgb(this.backdrop.bottom), 0.5);
    const lamp = [0, 1, 2].map(i => view.right[i] * -0.45 + (i === 2 ? 1 : 0) + view.back[i] * 0.5), length = Math.hypot(...lamp);
    for (const s of this.visible()) {
      pen.setTransform(scale, 0, 0, scale, 0, 0); pen.transform(...this.matrix(s));
      const light = 0.5 + 0.5 * dot(s.n, lamp) / length; let c = blend(tint, [255, 255, 255], dark ? 0.05 + 0.23 * light : 0.24 + 0.58 * light); if (!dark) c = blend(c, [0, 0, 0], 0.22 * (1 - light) + 0.05);
      pen.save(); pen.beginPath(); pen.roundRect(-0.97, -0.97, 1.94, 1.94, 0.14); pen.fillStyle = `rgb(${c.map(Math.round).join(' ')} / .94)`; pen.fill();
      if (this.hovered && dot(this.hovered, s.n) > 0.5) {
        pen.clip(); const range = a => { const d = dot(this.hovered, a); return d < -0.5 ? [-1, -INNER] : d > 0.5 ? [INNER, 1] : [-INNER, INNER]; }, x = range(s.u), y = range(s.v);
        pen.beginPath(); pen.roundRect(x[0], y[0], x[1] - x[0], y[1] - y[0], 0.08); pen.fillStyle = 'rgb(0 122 255 / .55)'; pen.fill();
      }
      pen.restore(); pen.font = '600 20px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'; pen.textAlign = 'center'; pen.textBaseline = 'middle';
      const k = Math.min(0.42 / 20, 1.3 / pen.measureText(s.name).width); pen.scale(k, -k); pen.fillStyle = dark ? 'rgb(255 255 255 / .97)' : '#292929'; pen.fillText(s.name, 0, 1);
    }
  }
}
