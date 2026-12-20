// Interactive chess board: drag & drop + click-to-move, legal-move hints,
// last-move / check highlights, promotion picker, arrows, move badges, flip.
import { Chess } from './chess.js';

const FILES = 'abcdefgh';
const NS = 'http://www.w3.org/2000/svg';
const mk = (cls, tag = 'div') => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  return e;
};

export class Board {
  /** @param {HTMLElement} root @param {{onMove?:(from:string,to:string,promo?:string)=>void}} opts */
  constructor(root, { onMove = null } = {}) {
    this.root = root;
    this.onMove = onMove;
    this.orientation = 'w';
    this.chess = new Chess();
    this.pieces = new Map(); // square -> {el,type,color}
    this.interactive = null; // 'w' | 'b' | 'both' | null
    this.selected = null;
    this.targets = new Map();
    this.last = null;
    this.arrows = [];
    this.badge = null;
    this.drag = null;
    this.ac = new AbortController();

    root.classList.add('board');
    root.innerHTML = '';
    this.sqLayer = mk('sqs');
    this.pcLayer = mk('pcs');
    this.svg = document.createElementNS(NS, 'svg');
    this.svg.setAttribute('class', 'arrows');
    this.svg.setAttribute('viewBox', '0 0 8 8');
    this.badgeEl = mk('badge');
    this.badgeEl.hidden = true;
    root.append(this.sqLayer, this.svg, this.pcLayer, this.badgeEl);

    this.sqs = {};
    for (let r = 1; r <= 8; r++)
      for (let f = 0; f < 8; f++) {
        const sq = FILES[f] + r;
        const e = mk('sq ' + ((f + r) % 2 === 1 ? 'light' : 'dark'));
        e.dataset.sq = sq;
        this.sqs[sq] = e;
        this.sqLayer.append(e);
      }
    this.layout();

    const o = { signal: this.ac.signal };
    root.addEventListener('pointerdown', (e) => this.down(e), o);
    root.addEventListener('pointermove', (e) => this.move(e), o);
    root.addEventListener('pointerup', (e) => this.up(e), o);
    root.addEventListener('pointercancel', () => this.cancelDrag(), o);
    root.addEventListener('contextmenu', (e) => e.preventDefault(), o);
  }

  destroy() {
    this.ac.abort();
    this.root.innerHTML = '';
  }

  /* ---------- geometry ---------- */
  xy(sq) {
    const f = FILES.indexOf(sq[0]);
    const r = +sq[1] - 1;
    return this.orientation === 'w' ? { x: f, y: 7 - r } : { x: 7 - f, y: r };
  }
  place(el, sq) {
    const { x, y } = this.xy(sq);
    el.style.left = x * 12.5 + '%';
    el.style.top = y * 12.5 + '%';
  }
  sqAt(e) {
    const b = this.root.getBoundingClientRect();
    const x = Math.floor(((e.clientX - b.left) / b.width) * 8);
    const y = Math.floor(((e.clientY - b.top) / b.height) * 8);
    if (x < 0 || x > 7 || y < 0 || y > 7) return null;
    return this.orientation === 'w' ? FILES[x] + (8 - y) : FILES[7 - x] + (y + 1);
  }

  layout() {
    for (const [sq, e] of Object.entries(this.sqs)) {
      this.place(e, sq);
      e.querySelectorAll('.co').forEach((n) => n.remove());
      const { x, y } = this.xy(sq);
      if (x === 0) {
        const c = mk('co rk', 'span');
        c.textContent = sq[1];
        e.append(c);
      }
      if (y === 7) {
        const c = mk('co fl', 'span');
        c.textContent = sq[0];
        e.append(c);
      }
    }
    for (const [sq, p] of this.pieces) this.place(p.el, sq);
    this.drawArrows();
    this.drawBadge();
  }

  flip() {
    this.orientation = this.orientation === 'w' ? 'b' : 'w';
    this.noAnim(() => this.layout());
  }
  setOrientation(c) {
    if (c !== this.orientation) this.flip();
  }

  noAnim(fn) {
    this.root.classList.add('noanim');
    fn();
    void this.root.offsetWidth;
    this.root.classList.remove('noanim');
  }

  /* ---------- position ---------- */
  /**
   * @param {string} fen
   * @param {{last?:{from:string,to:string}|null, animate?:boolean}} o
   */
  setPosition(fen, { last = null, animate = true } = {}) {
    this.cancelDrag();
    try {
      this.chess.load(fen);
    } catch {
      return;
    }
    this.fen = fen;
    this.last = last;
    this.clearSel(false);

    const want = new Map();
    for (const row of this.chess.board())
      for (const s of row) if (s) want.set(s.square, { type: s.type, color: s.color });

    const keep = new Map();
    const unused = [];
    for (const [sq, p] of this.pieces) {
      const w = want.get(sq);
      if (w && w.type === p.type && w.color === p.color) {
        keep.set(sq, p);
        want.delete(sq);
      } else unused.push([sq, p]);
    }
    const apply = () => {
      for (const [sq, w] of want) {
        let i = -1;
        if (animate && last && sq === last.to)
          i = unused.findIndex(([s, p]) => s === last.from && p.type === w.type && p.color === w.color);
        if (i < 0 && animate) i = unused.findIndex(([, p]) => p.type === w.type && p.color === w.color);
        let p;
        if (i >= 0) {
          p = unused.splice(i, 1)[0][1];
        } else {
          const el = mk('pc ' + w.color + w.type.toUpperCase());
          this.pcLayer.append(el);
          p = { el, type: w.type, color: w.color };
          this.place(el, sq); // appear in place
        }
        keep.set(sq, p);
      }
      for (const [, p] of unused) p.el.remove();
      this.pieces = keep;
      for (const [sq, p] of this.pieces) this.place(p.el, sq);
    };
    if (animate) apply();
    else this.noAnim(apply);
    this.paintMarks();
  }

  paintMarks() {
    for (const e of Object.values(this.sqs)) e.classList.remove('last', 'chk', 'sel', 'tgt', 'cap');
    if (this.last) {
      this.sqs[this.last.from]?.classList.add('last');
      this.sqs[this.last.to]?.classList.add('last');
    }
    if (this.chess.inCheck()) {
      const t = this.chess.turn();
      for (const row of this.chess.board())
        for (const s of row) if (s && s.type === 'k' && s.color === t) this.sqs[s.square].classList.add('chk');
    }
    if (this.selected) {
      this.sqs[this.selected].classList.add('sel');
      for (const [to, mv] of this.targets) this.sqs[to].classList.add(mv.captured || mv.flags.includes('e') ? 'cap' : 'tgt');
    }
  }

  /* ---------- interaction ---------- */
  setInteractive(mode) {
    this.interactive = mode;
    this.clearSel();
  }
  canMove(color) {
    return this.interactive === 'both' || this.interactive === color;
  }

  select(sq) {
    this.selected = sq;
    this.targets = new Map();
    for (const m of this.chess.moves({ square: sq, verbose: true })) if (!this.targets.has(m.to)) this.targets.set(m.to, m);
    this.paintMarks();
  }
  clearSel(paint = true) {
    this.selected = null;
    this.targets = new Map();
    if (paint) this.paintMarks();
  }

  down(e) {
    if (e.button === 2 || this.promoOpen) return;
    const sq = this.sqAt(e);
    if (!sq || !this.interactive) return;
    if (this.selected && this.targets.has(sq)) {
      this.attempt(this.selected, sq);
      return;
    }
    const p = this.pieces.get(sq);
    if (p && p.color === this.chess.turn() && this.canMove(p.color)) {
      this.select(sq);
      this.drag = { from: sq, p, moved: false, x: e.clientX, y: e.clientY, id: e.pointerId };
      try {
        this.root.setPointerCapture(e.pointerId);
      } catch {}
    } else this.clearSel();
  }

  move(e) {
    const d = this.drag;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return;
    d.moved = true;
    d.p.el.classList.add('drag');
    const b = this.root.getBoundingClientRect();
    const s = b.width / 8;
    d.p.el.style.left = ((e.clientX - b.left - s / 2) / b.width) * 100 + '%';
    d.p.el.style.top = ((e.clientY - b.top - s / 2) / b.height) * 100 + '%';
  }

  up(e) {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    d.p.el.classList.remove('drag');
    const to = this.sqAt(e);
    if (d.moved) {
      if (to && to !== d.from && this.targets.has(to)) {
        this.attempt(d.from, to, true);
      } else {
        this.place(d.p.el, d.from);
        if (to !== d.from) this.clearSel();
      }
    } else if (this.selectedWasSame) {
      this.selectedWasSame = false;
    }
  }

  cancelDrag() {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    d.p.el.classList.remove('drag');
    this.place(d.p.el, d.from);
  }

  async attempt(from, to, dragged = false) {
    const mv = this.targets.get(to);
    let promo;
    if (mv && mv.promotion) {
      if (dragged) this.noAnim(() => this.place(this.pieces.get(from).el, to));
      promo = await this.pickPromotion(to, mv.color);
      if (!promo) {
        this.place(this.pieces.get(from)?.el ?? document.createElement('i'), from);
        this.clearSel();
        return;
      }
    }
    this.clearSel();
    this.onMove?.(from, to, promo);
  }

  pickPromotion(to, color) {
    return new Promise((resolve) => {
      this.promoOpen = true;
      const { x, y } = this.xy(to);
      const back = mk('promo-back');
      const box = mk('promo');
      box.style.left = x * 12.5 + '%';
      const down = y === 0;
      box.style.top = (down ? 0 : 50) + '%';
      const order = ['q', 'n', 'r', 'b'];
      for (const t of order) {
        const b = mk('promo-btn ' + color + t.toUpperCase(), 'button');
        b.type = 'button';
        b.setAttribute('aria-label', t);
        b.onclick = (ev) => {
          ev.stopPropagation();
          done(t);
        };
        box.append(b);
      }
      if (!down) box.style.flexDirection = 'column-reverse';
      const done = (v) => {
        this.promoOpen = false;
        back.remove();
        box.remove();
        resolve(v);
      };
      back.onclick = () => done(null);
      this.root.append(back, box);
    });
  }

  /* ---------- overlays ---------- */
  setArrows(list) {
    this.arrows = list || [];
    this.drawArrows();
  }
  drawArrows() {
    this.svg.innerHTML = '';
    for (const a of this.arrows) {
      const p = this.xy(a.from);
      const q = this.xy(a.to);
      const x1 = p.x + 0.5, y1 = p.y + 0.5, x2 = q.x + 0.5, y2 = q.y + 0.5;
      const dx = x2 - x1, dy = y2 - y1;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len, uy = dy / len;
      const head = 0.34;
      const ex = x2 - ux * head * 0.9, ey = y2 - uy * head * 0.9;
      const g = document.createElementNS(NS, 'g');
      g.setAttribute('opacity', a.opacity ?? 0.85);
      g.setAttribute('fill', a.color);
      g.setAttribute('stroke', a.color);
      const l = document.createElementNS(NS, 'line');
      l.setAttribute('x1', x1 + ux * 0.18);
      l.setAttribute('y1', y1 + uy * 0.18);
      l.setAttribute('x2', ex);
      l.setAttribute('y2', ey);
      l.setAttribute('stroke-width', 0.17);
      l.setAttribute('stroke-linecap', 'round');
      const t = document.createElementNS(NS, 'polygon');
      const px = -uy, py = ux;
      t.setAttribute(
        'points',
        `${x2 - ux * 0.02},${y2 - uy * 0.02} ${x2 - ux * head + px * 0.2},${y2 - uy * head + py * 0.2} ${x2 - ux * head - px * 0.2},${y2 - uy * head - py * 0.2}`,
      );
      t.setAttribute('stroke', 'none');
      g.append(l, t);
      this.svg.append(g);
    }
  }

  /** Small coloured symbol on the top-right corner of a square (move classification). */
  setBadge(sq, info) {
    this.badge = sq && info ? { sq, info } : null;
    this.drawBadge();
  }
  drawBadge() {
    const b = this.badge;
    if (!b) {
      this.badgeEl.hidden = true;
      return;
    }
    const { x, y } = this.xy(b.sq);
    this.badgeEl.hidden = false;
    this.badgeEl.textContent = b.info.sym;
    this.badgeEl.style.background = b.info.color;
    this.badgeEl.style.left = (x + 1) * 12.5 + '%';
    this.badgeEl.style.top = y * 12.5 + '%';
  }
}
