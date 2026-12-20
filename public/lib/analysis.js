// Game review: engine evaluation of every position -> move classification,
// accuracy and key moments, in the spirit of chess.com's Game Review.
//
//  * Win probability:   Lichess' fit of Stockfish centipawns -> expected score
//  * Move categories:   chess.com's "expected points lost" thresholds
//                       (Best 0, Excellent <=.02, Good <=.05, Inaccuracy <=.10,
//                        Mistake <=.20, Blunder >.20), plus Book / Great /
//                        Brilliant / Miss rules described below.
//  * Accuracy:          Lichess' open formula (volatility-weighted + harmonic mean)
import { Chess } from './chess.js';
import { lookupOpening } from './openings.js';
import { whiteCp } from './engine.js';

export const CLASSES = {
  brilliant: { label: 'Parlaq', sym: '!!', color: '#1baca6' },
  great: { label: 'Əla gediş', sym: '!', color: '#5c8bb0' },
  best: { label: 'Ən yaxşı', sym: '★', color: '#81b64c' },
  excellent: { label: 'Çox yaxşı', sym: '✓', color: '#96bc4b' },
  good: { label: 'Yaxşı', sym: '✓', color: '#a3b18a' },
  book: { label: 'Debüt', sym: '≡', color: '#a88865' },
  inaccuracy: { label: 'Qeyri-dəqiq', sym: '?!', color: '#f7c631' },
  mistake: { label: 'Səhv', sym: '?', color: '#e58f2a' },
  miss: { label: 'Qaçırılmış', sym: '✕', color: '#ff7769' },
  blunder: { label: 'Kobud səhv', sym: '??', color: '#ca3431' },
};
export const CLASS_ORDER = Object.keys(CLASSES);

const PIECE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const MATE = 10000;

/** Win chance (0..100) for White from centipawns (Lichess). */
export const winPct = (cp) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);

/** Accuracy of one move from the mover's win% before/after (Lichess). */
export const moveAccuracy = (before, after) => {
  const drop = Math.max(0, before - after);
  return Math.min(100, Math.max(0, 103.1668 * Math.exp(-0.04354 * drop) - 3.1669));
};

export function fmtEval(cpW, mateW, terminal) {
  if (terminal === 'mate') return '#';
  if (mateW !== null && mateW !== undefined) return (mateW < 0 ? '-' : '') + 'M' + Math.abs(mateW);
  const v = cpW / 100;
  return (v > 0 ? '+' : '') + v.toFixed(1);
}

function material(chess, color) {
  let s = 0;
  for (const row of chess.board())
    for (const sq of row) if (sq) s += (sq.color === color ? 1 : -1) * PIECE[sq.type];
  return s;
}

/* ------------------------------------------------------------------ */
/* Step 1: evaluate every position (slow part, cacheable)               */
/* ------------------------------------------------------------------ */
export async function evaluatePositions({ sans, startFen, engine, depth = 14, onProgress, shouldStop }) {
  const chess = startFen ? new Chess(startFen) : new Chess();
  const fens = [chess.fen()];
  for (const san of sans) {
    chess.move(san);
    fens.push(chess.fen());
  }
  const positions = [];
  for (let i = 0; i < fens.length; i++) {
    if (shouldStop?.()) throw new Error('cancelled');
    positions.push(await evalOne(fens[i], engine, depth));
    onProgress?.(i + 1, fens.length);
  }
  return { fens, positions, depth };
}

async function evalOne(fen, engine, depth) {
  const c = new Chess(fen);
  const turn = c.turn();
  if (c.isCheckmate()) return { turn, terminal: 'mate', cpW: turn === 'w' ? -MATE : MATE, mateW: null, lines: [], best: null };
  if (c.isDraw() || c.isStalemate()) return { turn, terminal: 'draw', cpW: 0, mateW: null, lines: [], best: null };
  const res = await engine.analyse(fen, { depth, multipv: 2 });
  const lines = res.lines.map((l) => ({
    cpW: whiteCp(l, turn),
    mateW: l.mate === null || l.mate === undefined ? null : turn === 'w' ? l.mate : -l.mate,
    pv: l.pv.slice(0, 6),
  }));
  const top = lines[0];
  return {
    turn,
    terminal: null,
    cpW: top ? top.cpW : 0,
    mateW: top ? top.mateW : null,
    lines,
    best: res.best || top?.pv[0] || null,
  };
}

/* ------------------------------------------------------------------ */
/* Step 2: classify (fast, pure)                                        */
/* ------------------------------------------------------------------ */
export function review({ sans, startFen, fens, positions }) {
  const n = sans.length;
  const useBook = !startFen;
  const book = useBook ? lookupOpening(sans) : { bookPlies: 0, name: null, namePly: -1 };
  const wpW = positions.map((p) => winPct(p.cpW));

  const replay = startFen ? new Chess(startFen) : new Chess();
  const moves = [];
  for (let i = 0; i < n; i++) {
    const before = positions[i];
    const after = positions[i + 1];
    const chessB = new Chess(fens[i]);
    const mover = chessB.turn();
    const mv = replay.move(sans[i]);
    const uci = mv.from + mv.to + (mv.promotion || '');
    const side = (w) => (mover === 'w' ? w : 100 - w);
    const wpB = side(wpW[i]);
    const wpA = side(wpW[i + 1]);
    const isBest = !!before.best && uci === before.best;
    const loss = isBest ? 0 : Math.max(0, wpB - wpA) / 100;
    const legal = chessB.moves().length;
    const forced = legal === 1;

    let cls;
    if (i < book.bookPlies) cls = 'book';
    else if (isBest || loss <= 0.0005) cls = 'best';
    else if (loss <= 0.02) cls = 'excellent';
    else if (loss <= 0.05) cls = 'good';
    else if (loss <= 0.1) cls = 'inaccuracy';
    else if (loss <= 0.2) cls = 'mistake';
    else cls = 'blunder';

    // --- Brilliant: a good move that gives up material the engine says is worth it
    if ((cls === 'best' || cls === 'excellent') && !forced && !after.terminal) {
      const sac = sacrificeAmount(chessB, uci, after.lines[0]?.pv || [], mover);
      if (sac >= 2 && wpA >= 45 && (wpB < 97 || sac >= 4)) cls = 'brilliant';
    }
    // --- Great: the only move that keeps the position (second-best is far worse)
    if ((cls === 'best' || (cls === 'excellent' && loss <= 0.005)) && !forced && before.lines[1]) {
      const second = side(winPct(before.lines[1].cpW));
      const gap = (side(winPct(before.lines[0].cpW)) - second) / 100;
      if (gap >= 0.2 && wpB >= 20 && wpB <= 92) cls = 'great';
    }

    const best = bestSan(fens[i], before.best);
    moves.push({
      ply: i,
      san: sans[i],
      uci,
      from: mv.from,
      to: mv.to,
      color: mover,
      piece: mv.piece,
      captured: mv.captured || null,
      cls,
      loss,
      wpB,
      wpA,
      bestUci: before.best,
      bestSan: best,
      forced,
      acc: cls === 'book' || isBest ? 100 : moveAccuracy(wpB, wpA),
    });
  }

  // --- Miss: failed to punish the opponent's mistake
  for (let i = 1; i < n; i++) {
    const m = moves[i];
    const prev = moves[i - 1];
    if (prev.loss >= 0.1 && (m.cls === 'inaccuracy' || m.cls === 'mistake') && m.wpB >= 55) m.cls = 'miss';
  }

  // --- accuracy (volatility-weighted mean + harmonic mean, as on Lichess)
  const windowSize = Math.min(8, Math.max(2, Math.floor(wpW.length / 10)));
  const windows = [];
  for (let i = 0; i < windowSize - 2; i++) windows.push(wpW.slice(0, windowSize));
  for (let i = 0; i + windowSize <= wpW.length; i++) windows.push(wpW.slice(i, i + windowSize));
  const weights = windows.map((w) => Math.min(12, Math.max(0.5, stdev(w))));

  const accuracy = { w: null, b: null };
  const counts = { w: {}, b: {} };
  for (const c of ['w', 'b']) for (const k of CLASS_ORDER) counts[c][k] = 0;
  for (const c of ['w', 'b']) {
    let sw = 0, swa = 0, inv = 0, k = 0;
    for (const m of moves) {
      if (m.color !== c) continue;
      const w = weights[m.ply] ?? 1;
      sw += w;
      swa += m.acc * w;
      inv += 1 / Math.max(m.acc, 0.5);
      k++;
      counts[c][m.cls]++;
    }
    if (k) accuracy[c] = (swa / sw + k / inv) / 2;
  }

  const series = positions.map((p, i) => ({ cpW: p.cpW, mateW: p.mateW, terminal: p.terminal, wp: wpW[i] }));
  const key = moves.filter((m) => ['brilliant', 'great', 'mistake', 'miss', 'blunder'].includes(m.cls)).map((m) => m.ply);
  return {
    moves,
    accuracy,
    counts,
    series,
    keyMoments: key,
    opening: book.name ? { name: book.name, ply: book.namePly } : null,
  };
}

function stdev(a) {
  const m = a.reduce((x, y) => x + y, 0) / a.length;
  return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length);
}

/** Net material the mover gives up over the engine line: their move, reply, recapture. */
function sacrificeAmount(chessB, uci, pvAfter, mover) {
  try {
    const c = new Chess(chessB.fen());
    const m0 = material(c, mover);
    const play = (u) => c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    play(uci);
    for (const u of pvAfter.slice(0, 2)) play(u);
    return m0 - material(c, mover);
  } catch {
    return 0;
  }
}

export function bestSan(fen, uci) {
  if (!uci) return null;
  try {
    return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
  } catch {
    return null;
  }
}

/** UCI line -> SAN list starting from `fen` (stops at first illegal move). */
export function pvToSan(fen, pv, max = 6) {
  const c = new Chess(fen);
  const out = [];
  for (const u of pv.slice(0, max)) {
    try {
      out.push(c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san);
    } catch {
      break;
    }
  }
  return out;
}

export function describeMove(m, opening) {
  const better = m.bestSan ? ` Daha yaxşı: ${m.bestSan}.` : '';
  switch (m.cls) {
    case 'book':
      return `${m.san} — debüt nəzəriyyəsi${opening ? ` (${opening})` : ''}.`;
    case 'brilliant':
      return `${m.san} — parlaq gediş! Material qurban verib vəziyyəti saxladı.`;
    case 'great':
      return `${m.san} — əla gediş! Vəziyyəti qorumağın yeganə yolu idi.`;
    case 'best':
      return m.forced ? `${m.san} — məcburi gediş.` : `${m.san} — mühərrikin ən yaxşı gedişi.`;
    case 'excellent':
      return `${m.san} — çox yaxşı gediş, ən yaxşıdan demək olar fərqlənmir.`;
    case 'good':
      return `${m.san} — yaxşı gediş, amma daha dəqiqi var idi.${better}`;
    case 'inaccuracy':
      return `${m.san} — qeyri-dəqiq gediş.${better}`;
    case 'mistake':
      return `${m.san} — səhv gediş, mövqe pisləşdi.${better}`;
    case 'miss':
      return `${m.san} — rəqibin səhvindən faydalanmaq imkanı qaçırıldı.${better}`;
    case 'blunder':
      return `${m.san} — kobud səhv! Mövqe ciddi şəkildə pisləşdi.${better}`;
  }
  return m.san;
}
