// Integration tests: run `npm run dev` in another terminal first.
// node --test test/server.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

const HOST = process.env.HOST || 'localhost:8787';
const HTTP = `http://${HOST}`;
const WS = `ws://${HOST}`;

class Client {
  constructor(path, onOpen) {
    this.msgs = [];
    this.waiters = [];
    this.ws = new WebSocket(WS + path);
    this.opened = new Promise((res) => (this.ws.onopen = () => res()));
    this.ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      this.msgs.push(m);
      this.waiters = this.waiters.filter((w) => !w(m));
    };
  }
  send(o) {
    this.ws.send(JSON.stringify(o));
  }
  last(type) {
    return [...this.msgs].reverse().find((m) => m.type === type);
  }
  wait(pred, ms = 4000) {
    const hit = [...this.msgs].reverse().find(pred);
    if (hit) return Promise.resolve(hit);
    return new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error('timeout waiting for message')), ms);
      this.waiters.push((m) => {
        if (pred(m)) {
          clearTimeout(t);
          res(m);
          return true;
        }
        return false;
      });
    });
  }
  close() {
    this.ws.close();
  }
}

async function create(opts = {}) {
  const r = await fetch(HTTP + '/api/create', {
    method: 'POST',
    body: JSON.stringify({ color: 'w', base: 0, name: 'Ali', ...opts }),
  });
  return r.json();
}

async function twoPlayers(opts) {
  const g = await create(opts);
  const A = new Client('/api/ws/' + g.id);
  await A.opened;
  A.send({ type: 'join', token: g.token, name: 'Ali' });
  const wa = await A.wait((m) => m.type === 'welcome');
  const B = new Client('/api/ws/' + g.id);
  await B.opened;
  B.send({ type: 'join', name: 'Vali' });
  const wb = await B.wait((m) => m.type === 'welcome');
  return { g, A, B, wa, wb };
}

const play = async (A, B, color, from, to, promotion) => {
  const me = color === 'w' ? A : B;
  const n = (A.last('state')?.moves.length ?? 0) + 1;
  me.send({ type: 'move', from, to, promotion });
  await A.wait((m) => m.type === 'state' && m.moves.length >= n);
  await B.wait((m) => m.type === 'state' && m.moves.length >= n);
};

test('seats are assigned and game starts', async () => {
  const { A, B, wa, wb } = await twoPlayers();
  assert.equal(wa.color, 'w');
  assert.equal(wb.color, 'b');
  const st = await A.wait((m) => m.type === 'state' && m.status === 'playing');
  assert.equal(st.names.w, 'Ali');
  assert.equal(st.names.b, 'Vali');
  A.close(); B.close();
});

test("fool's mate ends in checkmate, black wins", async () => {
  const { A, B } = await twoPlayers();
  await play(A, B, 'w', 'f2', 'f3');
  await play(A, B, 'b', 'e7', 'e5');
  await play(A, B, 'w', 'g2', 'g4');
  B.send({ type: 'move', from: 'd8', to: 'h4' });
  const st = await A.wait((m) => m.type === 'state' && m.status === 'over');
  assert.equal(st.result, '0-1');
  assert.equal(st.reason, 'checkmate');
  assert.equal(st.moves.at(-1), 'Qh4#');
  A.close(); B.close();
});

test('illegal move and wrong turn are rejected', async () => {
  const { A, B } = await twoPlayers();
  B.send({ type: 'move', from: 'e7', to: 'e5' });
  await B.wait((m) => m.type === 'error' && m.code === 'not_your_turn');
  A.send({ type: 'move', from: 'e2', to: 'e5' });
  await A.wait((m) => m.type === 'error' && m.code === 'illegal');
  assert.equal(A.last('state').moves.length, 0);
  A.close(); B.close();
});

test('spectator cannot move', async () => {
  const { g, A, B } = await twoPlayers();
  const S = new Client('/api/ws/' + g.id);
  await S.opened;
  S.send({ type: 'join', name: 'Qonaq' });
  const w = await S.wait((m) => m.type === 'welcome');
  assert.equal(w.color, null);
  S.send({ type: 'move', from: 'e2', to: 'e4' });
  await S.wait((m) => m.type === 'error' && m.code === 'spectator');
  const st = await S.wait((m) => m.type === 'state' && m.spectators === 1);
  assert.equal(st.moves.length, 0);
  A.close(); B.close(); S.close();
});

test('stalemate (Sam Loyd 10-move) is a draw', async () => {
  const { A, B } = await twoPlayers();
  const line = 'e2e3 a7a5 d1h5 a8a6 h5a5 h7h5 h2h4 a6h6 a5c7 f7f6 c7d7 e8f7 d7b7 d8d3 b7b8 d3h7 b8c8 f7g6 c8e6'.split(' ');
  for (let i = 0; i < line.length; i++) {
    await play(A, B, i % 2 ? 'b' : 'w', line[i].slice(0, 2), line[i].slice(2, 4));
  }
  const st = await A.wait((m) => m.type === 'state' && m.status === 'over');
  assert.equal(st.result, '1/2-1/2');
  assert.equal(st.reason, 'stalemate');
  A.close(); B.close();
});

test('promotion works and is validated', async () => {
  const { A, B } = await twoPlayers();
  // 1.h4 g5 2.hxg5 h6 3.gxh6 Nf6 4.h7 Ng8 5.hxg8=Q
  const seq = [
    ['w', 'h2', 'h4'], ['b', 'g7', 'g5'], ['w', 'h4', 'g5'], ['b', 'h7', 'h6'],
    ['w', 'g5', 'h6'], ['b', 'g8', 'f6'], ['w', 'h6', 'h7'], ['b', 'f6', 'g8'],
  ];
  for (const [c, f, t] of seq) await play(A, B, c, f, t);
  await play(A, B, 'w', 'h7', 'g8', 'q');
  assert.equal(A.last('state').moves.at(-1), 'hxg8=Q');
  A.close(); B.close();
});

test('resignation, draw offer + accept', async () => {
  let t = await twoPlayers();
  t.A.send({ type: 'resign' });
  let st = await t.B.wait((m) => m.type === 'state' && m.status === 'over');
  assert.deepEqual([st.result, st.reason], ['0-1', 'resignation']);
  t.A.close(); t.B.close();

  t = await twoPlayers();
  await play(t.A, t.B, 'w', 'e2', 'e4');
  await play(t.A, t.B, 'b', 'e7', 'e5');
  t.A.send({ type: 'offerDraw' });
  await t.B.wait((m) => m.type === 'state' && m.drawOffer === 'w');
  t.A.send({ type: 'acceptDraw' }); // offerer cannot accept own offer
  t.B.send({ type: 'acceptDraw' });
  st = await t.A.wait((m) => m.type === 'state' && m.status === 'over');
  assert.deepEqual([st.result, st.reason], ['1/2-1/2', 'agreement']);
  t.A.close(); t.B.close();
});

test('abort only before both sides have moved', async () => {
  const t = await twoPlayers();
  t.A.send({ type: 'abort' });
  const st = await t.B.wait((m) => m.type === 'state' && m.status === 'over');
  assert.equal(st.reason, 'aborted');
  assert.equal(st.result, '*');
  t.A.close(); t.B.close();
});

test('clock: flag falls -> win on time', async () => {
  const t = await twoPlayers({ base: 10, inc: 0 });
  await play(t.A, t.B, 'w', 'e2', 'e4');
  await play(t.A, t.B, 'b', 'e7', 'e5');
  const s0 = t.A.last('state');
  assert.equal(s0.clockRunning, true);
  const st = await t.A.wait((m) => m.type === 'state' && m.status === 'over', 14000);
  assert.deepEqual([st.result, st.reason], ['0-1', 'timeout']);
  assert.ok(st.clocks.w <= 0);
  t.A.close(); t.B.close();
});

test('clock: increment is added', async () => {
  const t = await twoPlayers({ base: 60, inc: 5 });
  await play(t.A, t.B, 'w', 'e2', 'e4');
  await play(t.A, t.B, 'b', 'e7', 'e5');
  await new Promise((r) => setTimeout(r, 700));
  await play(t.A, t.B, 'w', 'g1', 'f3');
  const s = t.A.last('state');
  // 60s - ~0.7s + 5s
  assert.ok(s.clocks.w > 63500 && s.clocks.w < 65100, 'white clock ' + s.clocks.w);
  assert.equal(s.clocks.b, 60000);
  t.A.close(); t.B.close();
});

test('reconnect with token keeps the seat; /api/game returns record', async () => {
  const { g, A, B, wb } = await twoPlayers();
  await play(A, B, 'w', 'e2', 'e4');
  B.close();
  const B2 = new Client('/api/ws/' + g.id);
  await B2.opened;
  B2.send({ type: 'join', token: wb.token, name: 'Vali' });
  const w = await B2.wait((m) => m.type === 'welcome');
  assert.equal(w.color, 'b');
  const st = await B2.wait((m) => m.type === 'state');
  assert.deepEqual(st.moves, ['e4']);
  const rec = await (await fetch(`${HTTP}/api/game/${g.id}`)).json();
  assert.deepEqual(rec.moves, ['e4']);
  assert.equal(rec.names.b, 'Vali');
  assert.equal((await fetch(`${HTTP}/api/game/zzzzzzzz`)).status, 404);
  A.close(); B2.close();
});

test('rematch swaps colours', async () => {
  const { A, B, wa, wb } = await twoPlayers();
  A.send({ type: 'resign' });
  await B.wait((m) => m.type === 'state' && m.status === 'over');
  A.send({ type: 'rematch' });
  await B.wait((m) => m.type === 'state' && m.rematch === 'w');
  B.send({ type: 'rematch' });
  const ra = await A.wait((m) => m.type === 'rematch');
  const rb = await B.wait((m) => m.type === 'rematch');
  assert.equal(ra.id, rb.id);
  const N = new Client('/api/ws/' + ra.id);
  await N.opened;
  N.send({ type: 'join', token: ra.token, name: 'Ali' });
  const w = await N.wait((m) => m.type === 'welcome');
  assert.equal(w.color, 'b'); // Ali was white -> now black
  A.close(); B.close(); N.close();
});

test('quick match pairs two players with the same time control', async () => {
  const q = () => new Client('/api/queue?base=180&inc=2');
  const X = q(), Y = q(), Z = new Client('/api/queue?base=600&inc=0');
  await Promise.all([X.opened, Y.opened, Z.opened]);
  X.send({ type: 'hello', name: 'X' });
  await X.wait((m) => m.type === 'waiting');
  Z.send({ type: 'hello', name: 'Z' });
  await Z.wait((m) => m.type === 'waiting');
  Y.send({ type: 'hello', name: 'Y' });
  const mx = await X.wait((m) => m.type === 'match');
  const my = await Y.wait((m) => m.type === 'match');
  assert.equal(mx.id, my.id);
  assert.notEqual(mx.color, my.color);
  assert.equal(Z.last('match'), undefined);
  Z.close();
  const C = new Client('/api/ws/' + mx.id);
  await C.opened;
  C.send({ type: 'join', token: mx.token, name: 'X' });
  const st = await C.wait((m) => m.type === 'state');
  assert.equal(st.status, 'playing');
  assert.equal(st.tc.base, 180000);
  assert.equal(st.tc.inc, 2000);
  C.close();
});
