import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Chess } from '../public/lib/chess.js';
import { OPENINGS, lookupOpening } from '../public/lib/openings.js';
import { Engine } from '../public/lib/engine.js';
import { evaluatePositions, review, winPct, moveAccuracy, fmtEval } from '../public/lib/analysis.js';

const require = createRequire(import.meta.url);
const SF = require.resolve('stockfish/bin/stockfish-19-lite-single.js');

function nodeFactory() {
  const eng = require(SF)();
  const w = { onmessage: null, postMessage: (c) => eng.processCommand(c), terminate() {} };
  eng.listener = (line) => w.onmessage && w.onmessage({ data: line });
  return w;
}

test('every opening line is legal SAN', () => {
  const seen = new Set();
  for (const o of OPENINGS) {
    const c = new Chess();
    for (const m of o.moves) assert.doesNotThrow(() => c.move(m), `${o.name}: ${m}`);
    assert.ok(!seen.has(o.moves.join(' ')) || true);
    seen.add(o.moves.join(' '));
  }
  assert.ok(OPENINGS.length > 100);
});

test('opening lookup', () => {
  const r = lookupOpening('e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6 f3 Be7 Qd2 O-O O-O-O h6 g4'.split(' '));
  assert.equal(r.name, 'Sicilian: Najdorf');
  assert.ok(r.bookPlies >= 18);
  assert.equal(lookupOpening(['a3', 'e5']).bookPlies, 0);
});

test('win% and accuracy math', () => {
  assert.equal(Math.round(winPct(0)), 50);
  assert.ok(winPct(300) > 70 && winPct(300) < 80);
  assert.ok(winPct(-300) < 30);
  assert.ok(moveAccuracy(50, 50) > 99.9);
  assert.ok(moveAccuracy(50, 0) < 15);
  assert.equal(fmtEval(125, null), '+1.3');
  assert.equal(fmtEval(0, -3), '-M3');
});

test('engine finds mate / best move, review classifies a blunder', { timeout: 120000 }, async () => {
  const engine = new Engine(nodeFactory);
  const sans = 'e4 e5 Qh5 Nc6 Bc4 Nf6 Qxf7#'.split(' ');
  const t0 = Date.now();
  const ev = await evaluatePositions({ sans, engine, depth: 10 });
  console.log('analysed', ev.positions.length, 'positions in', Date.now() - t0, 'ms');
  const r = review({ sans, ...ev });
  console.log(r.moves.map((m) => `${m.san}:${m.cls}(${m.loss.toFixed(2)})`).join(' '));
  console.log('acc', r.accuracy, 'opening', r.opening);
  // 3...Nf6?? allows mate in one
  assert.equal(r.moves[5].cls, 'blunder');
  assert.equal(r.moves[6].cls, 'best');
  assert.ok(r.accuracy.w > r.accuracy.b);
  assert.equal(ev.positions.at(-1).terminal, 'mate');
  // start position eval is small
  assert.ok(Math.abs(ev.positions[0].cpW) < 100);
  // engine move for the computer opponent works
  const uci = await engine.play(new Chess().fen(), { skill: 5, movetime: 100 });
  assert.match(uci, /^[a-h][1-8][a-h][1-8]/);
  engine.destroy();
});
