// Game Review page: Stockfish evaluates every position in the browser, then each
// move gets a category (brilliant … blunder), accuracy, eval graph and best-move arrows.
import { Chess } from '../lib/chess.js';
import { Board } from '../lib/board.js';
import { Engine } from '../lib/engine.js';
import { evaluatePositions, review, CLASSES, CLASS_ORDER, fmtEval, pvToSan, describeMove } from '../lib/analysis.js';
import { h, store, toast, copyText, resultText, getHistory, parsePgn, toPgn } from '../lib/ui.js';
import { playerBar, movesList, navBar } from './game.js';

const NS = 'http://www.w3.org/2000/svg';
const DEPTHS = [
  { v: 12, label: 'Sürətli' },
  { v: 15, label: 'Standart' },
  { v: 18, label: 'Dərin' },
];
const BADGE_FOR = new Set(['brilliant', 'great', 'best', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder']);
const ICON_FOR = new Set(['brilliant', 'great', 'inaccuracy', 'mistake', 'miss', 'blunder']);

const hash = (s) => {
  let x = 5381;
  for (let i = 0; i < s.length; i++) x = ((x << 5) + x + s.charCodeAt(i)) | 0;
  return (x >>> 0).toString(36);
};

async function loadRecord(kind, key) {
  if (kind === 'r') {
    const r = await fetch('/api/game/' + key);
    if (!r.ok) throw new Error('not_found');
    const g = await r.json();
    const mine = getHistory().find((e) => e.k === 'o:' + key);
    return { names: { w: g.names.w || 'Ağ', b: g.names.b || 'Qara' }, sans: g.moves, result: g.result || '*', reason: g.reason, cacheKey: 'o_' + key, date: g.created, me: mine?.me || null };
  }
  if (kind === 'l') {
    const e = getHistory().find((x) => x.k === 'c:' + key);
    if (!e) throw new Error('not_found');
    return { names: { w: e.white, b: e.black }, sans: e.moves, result: e.result, reason: e.reason, cacheKey: 'c_' + key, date: e.date, me: e.me };
  }
  const text = sessionStorage.getItem('chess_pgn') || '';
  const p = parsePgn(text);
  return { ...p, cacheKey: 'p_' + hash(text), date: Date.now(), me: null };
}

export async function reviewView(root, kind, key) {
  let dead = false;
  let rec;
  try {
    rec = await loadRecord(kind, key);
  } catch {
    root.replaceChildren(
      h('div', { class: 'panel center' }, h('h2', {}, 'Oyun tapılmadı'), h('p', { class: 'muted' }, 'Analiz üçün oyun yüklənmədi (PGN səhv ola bilər).'), h('button', { class: 'btn', onclick: () => (location.hash = '#/') }, 'Ana səhifə')),
    );
    return () => {};
  }
  const { sans, startFen } = rec;
  const n = sans.length;

  /* ---- plain replay (works before analysis finishes) ---- */
  const rp = startFen ? new Chess(startFen) : new Chess();
  const fens = [rp.fen()];
  const mvs = [];
  for (const s of sans) {
    const m = rp.move(s);
    mvs.push({ from: m.from, to: m.to, san: m.san });
    fens.push(rp.fen());
  }

  let ply = n;
  let R = null, EV = null, showAlt = false, arrowsOn = true, depth = store.get('chess_depth', 15);
  const engine = new Engine();

  /* ---- layout ---- */
  const top = playerBar();
  const bottom = playerBar();
  const boardEl = h('div');
  const evalFill = h('div', { class: 'fill' });
  const evalLabel = h('span', { class: 'elabel' }, '0.0');
  const evalbar = h('div', { class: 'evalbar' }, evalFill, evalLabel);
  const side = h('div', { class: 'side panel review-side' });
  const progress = h('div', { class: 'progress' });
  const summary = h('div', { class: 'summary' });
  const graphBox = h('div', { class: 'graph' });
  const coach = h('div', { class: 'coach' });
  const lines = h('div', { class: 'lines' });
  const actions = h('div', { class: 'actions' });
  const movesBox = movesList((k) => goto(k));

  const go = (w) => {
    if (w === 'first') goto(0);
    else if (w === 'prev') goto(ply - 1);
    else if (w === 'next') goto(ply + 1);
    else if (w === 'last') goto(n);
    else if (w === 'flip') {
      board.flip();
      draw();
    }
  };
  const nav = navBar({ first: () => go('first'), prev: () => go('prev'), next: () => go('next'), last: () => go('last'), flip: () => go('flip') });

  side.append(h('h2', { class: 'ptitle' }, 'Oyunun analizi'), progress, summary, graphBox, coach, lines, movesBox.el, nav, actions);
  root.append(h('div', { class: 'game review' }, h('div', { class: 'board-col' }, top.el, h('div', { class: 'bw' }, evalbar, boardEl), bottom.el), side));
  const board = new Board(boardEl);
  board.setInteractive(null);
  board.setOrientation(rec.me === 'b' ? 'b' : 'w');

  const onKey = (e) => {
    if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    const k = e.key;
    if (k === 'ArrowLeft') go('prev');
    else if (k === 'ArrowRight') go('next');
    else if (k === 'ArrowUp' || k === 'Home') go('first');
    else if (k === 'ArrowDown' || k === 'End') go('last');
    else if (k === 'f' || k === 'F') go('flip');
    else return;
    e.preventDefault();
  };
  window.addEventListener('keydown', onKey);

  function goto(p) {
    ply = Math.max(0, Math.min(n, p));
    showAlt = false;
    draw();
  }

  /* ---- drawing ---- */
  function draw() {
    const m = R?.moves[ply - 1];
    const lastOf = (i) => (i >= 0 ? { from: mvs[i].from, to: mvs[i].to } : null);
    const arrows = [];
    board.setBadge(null);
    if (showAlt && m) {
      board.setPosition(fens[ply - 1], { last: lastOf(ply - 2), animate: false });
      arrows.push({ from: m.from, to: m.to, color: '#ca3431', opacity: 0.8 });
      if (m.bestUci) arrows.push({ from: m.bestUci.slice(0, 2), to: m.bestUci.slice(2, 4), color: '#81b64c', opacity: 0.9 });
    } else {
      board.setPosition(fens[ply], { last: lastOf(ply - 1), animate: true });
      if (m && BADGE_FOR.has(m.cls)) board.setBadge(m.to, CLASSES[m.cls]);
      const pos = EV?.positions[ply];
      if (arrowsOn && pos?.best && !pos.terminal) arrows.push({ from: pos.best.slice(0, 2), to: pos.best.slice(2, 4), color: '#81b64c', opacity: 0.55 });
    }
    board.setArrows(arrows);

    // player bars
    const bc = board.orientation;
    for (const [bar, c] of [[bottom, bc], [top, bc === 'w' ? 'b' : 'w']]) {
      bar.name.textContent = rec.names[c];
      bar.av.className = 'av ' + c;
      bar.dot.classList.add('on');
      bar.tag.textContent = R && R.accuracy[c] != null ? `Dəqiqlik ${R.accuracy[c].toFixed(1)}%` : '';
      bar.clock.hidden = true;
    }

    drawEvalBar();
    drawCoach(m);
    drawLines();
    drawGraphMarker();
    movesBox.render(sans, ply, (i) => {
      const mm = R?.moves[i];
      if (!mm || !ICON_FOR.has(mm.cls)) return null;
      const c = CLASSES[mm.cls];
      return h('i', { class: 'ic', style: `background:${c.color}`, title: c.label }, c.sym);
    });
  }

  function drawEvalBar() {
    const s = R?.series[ply] || (EV ? { wp: 50, cpW: 0 } : null);
    const wp = s ? s.wp : 50;
    const whiteBottom = board.orientation === 'w';
    evalFill.style.height = wp + '%';
    evalFill.style.top = whiteBottom ? 'auto' : '0';
    evalFill.style.bottom = whiteBottom ? '0' : 'auto';
    const txt = EV ? fmtEval(s.cpW, EV.positions[ply].mateW, EV.positions[ply].terminal) : '';
    evalLabel.textContent = txt;
    const whiteLead = wp >= 50;
    evalLabel.className = 'elabel ' + (whiteLead ? 'dark' : 'light');
    const atBottom = whiteLead ? whiteBottom : !whiteBottom;
    evalLabel.style.top = atBottom ? 'auto' : '3px';
    evalLabel.style.bottom = atBottom ? '3px' : 'auto';
  }

  function drawCoach(m) {
    coach.replaceChildren();
    if (!R) {
      coach.append(h('div', { class: 'coach-text muted' }, EV ? '' : 'Analiz hazırlanır…'));
      return;
    }
    if (!m) {
      coach.append(h('div', { class: 'coach-ic', style: 'background:#5c5a56' }, '♟'), h('div', { class: 'coach-text' }, R.opening ? `Başlanğıc mövqe. Debüt: ${R.opening.name}.` : 'Başlanğıc mövqe.'));
      return;
    }
    const c = CLASSES[m.cls];
    const openingName = m.cls === 'book' && R.opening ? R.opening.name : null;
    const txt = h('div', { class: 'coach-text' }, h('b', { style: `color:${c.color}` }, c.label), h('div', {}, describeMove(m, openingName)));
    const alt = ['good', 'inaccuracy', 'mistake', 'miss', 'blunder'].includes(m.cls) && m.bestSan;
    if (alt)
      txt.append(
        h('button', { class: 'btn sec small', onclick: () => { showAlt = !showAlt; draw(); } }, showAlt ? 'Oynanan mövqeyə qayıt' : `Daha yaxşı gedişi göstər (${m.bestSan})`),
      );
    coach.append(h('div', { class: 'coach-ic', style: `background:${c.color}` }, c.sym), txt);
  }

  function drawLines() {
    lines.replaceChildren();
    const pos = EV?.positions[ply];
    if (!pos || pos.terminal) return;
    for (const l of pos.lines.slice(0, 2)) {
      const ev = fmtEval(l.cpW, l.mateW);
      const sanLine = pvToSan(fens[ply], l.pv, 5).join(' ');
      lines.append(h('div', { class: 'ln' }, h('span', { class: 'lev ' + (l.cpW >= 0 ? 'pos' : 'neg') }, ev), h('span', { class: 'lpv' }, sanLine)));
    }
  }

  /* ---- graph ---- */
  let marker = null;
  function buildGraph() {
    graphBox.replaceChildren();
    if (!R) return;
    const W = 600, H = 90;
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('preserveAspectRatio', 'none');
    const xs = (i) => (n ? (i / n) * W : 0);
    const ys = (wp) => H - (wp / 100) * H;
    let d = `M0,${H}`;
    R.series.forEach((s, i) => (d += ` L${xs(i).toFixed(1)},${ys(s.wp).toFixed(1)}`));
    d += ` L${W},${H} Z`;
    const mk = (tag, attrs) => {
      const e = document.createElementNS(NS, tag);
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
      return e;
    };
    svg.append(mk('rect', { x: 0, y: 0, width: W, height: H, fill: '#3b3936' }), mk('path', { d, fill: '#e9e9e4' }), mk('line', { x1: 0, x2: W, y1: H / 2, y2: H / 2, stroke: '#888', 'stroke-width': 1, 'stroke-dasharray': '3 3', opacity: 0.6 }));
    for (const m of R.moves) {
      if (!['brilliant', 'great', 'mistake', 'miss', 'blunder'].includes(m.cls)) continue;
      const i = m.ply + 1;
      svg.append(mk('circle', { cx: xs(i), cy: ys(R.series[i].wp), r: 4.5, fill: CLASSES[m.cls].color, stroke: '#222', 'stroke-width': 1 }));
    }
    marker = mk('line', { y1: 0, y2: H, stroke: '#f0a020', 'stroke-width': 2 });
    svg.append(marker);
    svg.addEventListener('click', (e) => {
      const b = svg.getBoundingClientRect();
      goto(Math.round(((e.clientX - b.left) / b.width) * n));
    });
    graphBox.append(svg);
    drawGraphMarker();
  }
  function drawGraphMarker() {
    if (!marker) return;
    const x = n ? (ply / n) * 600 : 0;
    marker.setAttribute('x1', x);
    marker.setAttribute('x2', x);
  }

  /* ---- summary ---- */
  function buildSummary() {
    summary.replaceChildren();
    if (!R) return;
    const acc = (c) =>
      h('div', { class: 'acc' }, h('div', { class: 'acc-name' }, h('span', { class: 'av ' + c }), rec.names[c]), h('div', { class: 'acc-num' }, R.accuracy[c] == null ? '–' : R.accuracy[c].toFixed(1)), h('div', { class: 'muted small' }, 'dəqiqlik'));
    const table = h('div', { class: 'ctable' });
    for (const k of CLASS_ORDER) {
      const a = R.counts.w[k], b = R.counts.b[k];
      if (!a && !b) continue;
      const c = CLASSES[k];
      table.append(h('span', { class: 'cw' }, a), h('span', { class: 'cl' }, h('i', { class: 'ic', style: `background:${c.color}` }, c.sym), c.label), h('span', { class: 'cb' }, b));
    }
    const res = resultText(rec.result, rec.reason, null);
    summary.append(
      h('div', { class: 'sum-head' }, rec.result && rec.result !== '*' ? `${rec.result} · ${res.sub || res.title}` : '', R.opening ? h('div', { class: 'muted small' }, 'Debüt: ' + R.opening.name) : ''),
      h('div', { class: 'accs' }, acc('w'), acc('b')),
      table,
    );
  }

  function buildActions() {
    actions.replaceChildren();
    const sel = h('select', { class: 'input small', onchange: (e) => { depth = +e.target.value; store.set('chess_depth', depth); run(true); } }, DEPTHS.map((d) => h('option', { value: d.v, selected: d.v === depth }, `${d.label} (dərinlik ${d.v})`)));
    actions.append(
      h('div', { class: 'row' }, h('span', { class: 'muted small' }, 'Analiz dərinliyi'), sel),
      h('button', { class: 'btn', onclick: nextKey }, 'Növbəti əsas gediş ›'),
      h('button', { class: 'btn sec', onclick: () => { arrowsOn = !arrowsOn; draw(); } }, 'Ox göstəricisini aç/bağla'),
      h('button', { class: 'btn sec', onclick: () => copyText(toPgn({ names: rec.names, sans, result: rec.result, date: rec.date })) }, 'PGN kopyala'),
      h('button', { class: 'btn sec', onclick: () => (location.hash = '#/') }, 'Ana səhifə'),
    );
  }

  function nextKey() {
    if (!R || !R.keyMoments.length) return toast('Əsas gediş tapılmadı');
    const nx = R.keyMoments.find((p) => p + 1 > ply) ?? R.keyMoments[0];
    goto(nx + 1);
  }

  /* ---- analysis run ---- */
  const cacheKeyFor = (d) => `chess_an_${rec.cacheKey}_${d}`;
  function saveCache(k, positions) {
    store.set(k, { positions });
    const idx = store.get('chess_an_idx', []).filter((x) => x !== k);
    idx.push(k);
    while (idx.length > 10) store.del(idx.shift());
    store.set('chess_an_idx', idx);
  }

  async function run(force = false) {
    if (dead) return;
    R = null;
    EV = null;
    summary.replaceChildren();
    graphBox.replaceChildren();
    buildActions();
    const k = cacheKeyFor(depth);
    const cached = force ? null : store.get(k);
    if (cached && cached.positions?.length === n + 1) {
      EV = { fens, positions: cached.positions };
      finish();
      return;
    }
    progress.hidden = false;
    progress.replaceChildren(h('div', { class: 'bar' }, h('i', { style: 'width:0%' })), h('div', { class: 'muted small', id: 'ptext' }, 'Mühərrik yüklənir…'));
    draw();
    const seq = ++runSeq;
    try {
      const ev = await evaluatePositions({
        sans, startFen, engine, depth,
        shouldStop: () => dead || seq !== runSeq,
        onProgress: (i, tot) => {
          const bar = progress.querySelector('i');
          if (bar) bar.style.width = (i / tot) * 100 + '%';
          const t = progress.querySelector('#ptext');
          if (t) t.textContent = `Mövqelər analiz edilir… ${i}/${tot}`;
        },
      });
      if (dead || seq !== runSeq) return;
      EV = ev;
      saveCache(k, ev.positions);
      finish();
    } catch (e) {
      if (String(e.message) !== 'cancelled') {
        progress.replaceChildren(h('div', { class: 'muted' }, 'Analiz xətası: mühərrik yüklənmədi. Səhifəni yeniləyin.'));
        console.error(e);
      }
    }
  }
  let runSeq = 0;

  function finish() {
    progress.hidden = true;
    R = review({ sans, startFen, fens: EV.fens, positions: EV.positions });
    buildSummary();
    buildGraph();
    draw();
  }

  engine.onfail = () => {
    progress.replaceChildren(h('div', { class: 'muted' }, 'Stockfish mühərriki yüklənmədi (şəbəkə və ya brauzer məhdudiyyəti).'));
  };

  draw();
  run();

  return () => {
    dead = true;
    runSeq++;
    window.removeEventListener('keydown', onKey);
    engine.stop();
    engine.destroy();
    board.destroy();
  };
}
