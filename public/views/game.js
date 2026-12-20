// Live game views: online (WebSocket + Durable Object) and vs. computer (Stockfish).
import { Chess } from '../lib/chess.js';
import { Board } from '../lib/board.js';
import { Engine } from '../lib/engine.js';
import { sound, sanSound } from '../lib/sound.js';
import {
  h, toast, copyText, getName, fmtClock, tcLabel, resultText, addHistory, movePairs, store,
} from '../lib/ui.js';

/* ------------------------------------------------------------------ */
/* shared building blocks                                              */
/* ------------------------------------------------------------------ */
export function playerBar() {
  const av = h('span', { class: 'av' });
  const dot = h('span', { class: 'dot' });
  const name = h('span', { class: 'pname' });
  const tag = h('span', { class: 'ptag' });
  const clock = h('span', { class: 'clock' });
  return { el: h('div', { class: 'pbar' }, av, dot, name, tag, clock), av, dot, name, tag, clock };
}

export function movesList(onPick) {
  const el = h('div', { class: 'moves' });
  return {
    el,
    /** @param {string[]} sans @param {number} active number of plies currently shown */
    render(sans, active, decorate) {
      el.replaceChildren();
      const cell = (san, ply) => {
        if (san == null) return h('span');
        const c = h('button', { class: 'mv' + (active === ply + 1 ? ' on' : ''), onclick: () => onPick(ply + 1) });
        const d = decorate?.(ply);
        if (d) c.append(d);
        c.append(san);
        return c;
      };
      for (const r of movePairs(sans)) el.append(h('span', { class: 'mn' }, r.n + '.'), cell(r.w, r.wi), cell(r.b, r.bi));
      const on = el.querySelector('.on');
      if (on) el.scrollTop = on.offsetTop - el.clientHeight / 2 + on.clientHeight;
      else el.scrollTop = el.scrollHeight;
    },
  };
}

export function navBar({ first, prev, next, last, flip }) {
  const b = (t, fn, title) => h('button', { class: 'nb', onclick: fn, title }, t);
  return h('div', { class: 'navbtns' }, b('⏮', first, 'Əvvələ'), b('◀', prev, 'Geri'), b('▶', next, 'İrəli'), b('⏭', last, 'Sona'), h('span', { class: 'sp' }), b('⇅', flip, 'Lövhəni çevir'));
}

const uciSq = (u) => ({ from: u.slice(0, 2), to: u.slice(2, 4) });

/* per-game seat token: sessionStorage (per tab) + localStorage backup with heartbeat,
   so a second tab on the same browser can join as the opponent while a closed/refreshed
   tab still gets its seat back. */
const tokKey = (id) => 'chess_tok_' + id;
export function saveToken(id, token) {
  try {
    sessionStorage.setItem(tokKey(id), token);
  } catch {}
  store.set(tokKey(id), { token, hb: Date.now() });
}
function loadToken(id) {
  try {
    const s = sessionStorage.getItem(tokKey(id));
    if (s) return s;
  } catch {}
  const o = store.get(tokKey(id));
  if (o && Date.now() - o.hb > 6000) {
    try {
      sessionStorage.setItem(tokKey(id), o.token);
    } catch {}
    return o.token;
  }
  return null;
}

function keyNav(go) {
  const f = (e) => {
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
  window.addEventListener('keydown', f);
  return () => window.removeEventListener('keydown', f);
}

const btn = (label, cls, fn) => h('button', { class: 'btn ' + (cls || ''), onclick: fn }, label);

/* ------------------------------------------------------------------ */
/* ONLINE                                                              */
/* ------------------------------------------------------------------ */
export function onlineGame(root, id) {
  let S = null, me = null, view = null, fens = [new Chess().fen()];
  let ws = null, offset = 0, dead = false, flipped = false, retry = 0, ping = null;
  let savedHist = false, resignArmed = false, skipSoundFor = -1, prevShown = 0, lowSec = -1;

  const top = playerBar();
  const bottom = playerBar();
  const boardEl = h('div');
  const banner = h('div', { class: 'banner', hidden: true }, 'Bağlantı kəsildi — yenidən qoşulur…');
  const status = h('div', { class: 'status' });
  const meta = h('div', { class: 'meta' });
  const resultBox = h('div', { class: 'result', hidden: true });
  const invite = h('div', { class: 'invite', hidden: true });
  const actions = h('div', { class: 'actions' });
  const movesBox = movesList((k) => goView(k));

  const go = (w) => {
    const n = S ? S.moves.length : 0;
    const cur = view === null ? n : view;
    if (w === 'first') goView(0);
    else if (w === 'prev') goView(Math.max(0, cur - 1));
    else if (w === 'next') goView(cur + 1);
    else if (w === 'last') goView(n);
    else if (w === 'flip') {
      flipped = !flipped;
      applyOrientation();
      render();
    }
  };
  const nav = navBar({
    first: () => go('first'), prev: () => go('prev'), next: () => go('next'), last: () => go('last'), flip: () => go('flip'),
  });

  root.append(
    h('div', { class: 'game' },
      h('div', { class: 'board-col' }, top.el, boardEl, bottom.el),
      h('div', { class: 'side panel' }, banner, status, meta, resultBox, invite, movesBox.el, nav, actions),
    ),
  );
  const board = new Board(boardEl, { onMove });
  const offKeys = keyNav(go);

  /* ---- clocks ---- */
  const tick = setInterval(() => {
    if (!S) return;
    for (const [c, bar] of [['w', bar_of('w')], ['b', bar_of('b')]]) {
      if (!S.tc) {
        bar.clock.hidden = true;
        continue;
      }
      bar.clock.hidden = false;
      let ms = S.clocks[c];
      const active = S.status === 'playing' && S.turn === c;
      if (S.clockRunning && active) ms -= Date.now() + offset - S.lastTs;
      ms = Math.max(0, ms);
      bar.clock.textContent = fmtClock(ms);
      bar.clock.classList.toggle('active', active);
      bar.clock.classList.toggle('low', active && ms < 20000);
      if (c === me && active && S.clockRunning && ms < 10000) {
        const sec = Math.ceil(ms / 1000);
        if (sec !== lowSec && ms > 0) {
          lowSec = sec;
          sound('low');
        }
      }
    }
  }, 100);
  const bar_of = (c) => (board.orientation === c ? bottom : top);

  function applyOrientation() {
    const base = me === 'b' ? 'b' : 'w';
    board.setOrientation(flipped ? (base === 'w' ? 'b' : 'w') : base);
  }

  function goView(k) {
    if (!S) return;
    const n = S.moves.length;
    view = k >= n ? null : Math.max(0, k);
    render();
  }

  /* ---- networking ---- */
  const token0 = loadToken(id);
  const hb = setInterval(() => {
    try {
      const t = sessionStorage.getItem(tokKey(id));
      if (t) store.set(tokKey(id), { token: t, hb: Date.now() });
    } catch {}
  }, 2000);

  const send = (o) => {
    if (ws && ws.readyState === 1) {
      ws.send(JSON.stringify(o));
      return true;
    }
    toast('Bağlantı yoxdur, yenidən qoşulur…');
    return false;
  };

  function connect() {
    if (dead) return;
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${proto}://${location.host}/api/ws/${id}`);
    ws.onopen = () => {
      retry = 0;
      banner.hidden = true;
      let tok = token0;
      try {
        tok = sessionStorage.getItem(tokKey(id)) || token0;
      } catch {}
      ws.send(JSON.stringify({ type: 'join', token: tok, name: getName() }));
      clearInterval(ping);
      ping = setInterval(() => {
        try {
          ws.send('ping');
        } catch {}
      }, 20000);
    };
    ws.onmessage = (e) => {
      if (e.data === 'pong') return;
      let m;
      try {
        m = JSON.parse(e.data);
      } catch {
        return;
      }
      handle(m);
    };
    ws.onclose = () => {
      clearInterval(ping);
      if (dead) return;
      banner.hidden = false;
      setTimeout(connect, Math.min(5000, 700 * ++retry));
    };
  }

  function handle(m) {
    if (m.type === 'welcome') {
      me = m.color;
      if (m.token) saveToken(id, m.token);
      applyOrientation();
      if (S) render();
    } else if (m.type === 'state') onState(m);
    else if (m.type === 'rematch') {
      saveToken(m.id, m.token);
      toast('Yeni oyun başlayır…');
      location.hash = '#/g/' + m.id;
    } else if (m.type === 'error') {
      const t = { illegal: 'Yanlış gediş', not_your_turn: 'Sizin növbəniz deyil', spectator: 'Tamaşaçı gediş edə bilməz' }[m.code];
      if (t) toast(t);
    }
  }

  function onState(m) {
    const first = !S;
    const prevN = S ? S.moves.length : 0;
    const prevStatus = S?.status;
    S = m;
    offset = m.serverTime - Date.now();
    if (fens.length !== m.moves.length + 1 || first) {
      const c = new Chess();
      fens = [c.fen()];
      for (const san of m.moves) {
        c.move(san);
        fens.push(c.fen());
      }
    }
    if (!first) {
      if (m.moves.length > prevN && m.moves.length !== skipSoundFor) sound(sanSound(m.moves.at(-1)));
      if (prevStatus === 'waiting' && m.status === 'playing') sound('start');
      if (prevStatus !== 'over' && m.status === 'over') sound('end');
    }
    if (m.status !== 'playing') resignArmed = false;
    if (m.status === 'over' && me && m.result !== '*' && !savedHist) {
      savedHist = true;
      addHistory({ k: 'o:' + id, kind: 'online', id, white: m.names.w, black: m.names.b, result: m.result, reason: m.reason, me });
    }
    render();
  }

  /* ---- moves ---- */
  function onMove(from, to, promo) {
    if (!S || !me || S.status !== 'playing' || S.turn !== me || view !== null) return render();
    const c = new Chess(S.fen);
    let mv;
    try {
      mv = c.move({ from, to, promotion: promo });
    } catch {
      return render();
    }
    if (!send({ type: 'move', from, to, promotion: promo })) return render();
    sound(sanSound(mv.san));
    skipSoundFor = S.moves.length + 1;
    board.setPosition(c.fen(), { last: { from, to } });
    board.setInteractive(null);
  }

  /* ---- rendering ---- */
  function fillBar(bar, c) {
    const nm = S.names[c] || (S.status === 'waiting' ? 'Rəqib gözlənilir…' : c === 'w' ? 'Ağ' : 'Qara');
    bar.name.textContent = nm;
    bar.tag.textContent = c === me ? '(siz)' : '';
    bar.av.className = 'av ' + c;
    bar.dot.classList.toggle('on', !!S.connected[c]);
    bar.dot.title = S.connected[c] ? 'Onlayn' : 'Oflayn';
  }

  function render() {
    if (!S) return;
    const n = S.moves.length;
    const shown = view === null ? n : view;
    const last = shown > 0 ? uciSq(S.uci[shown - 1]) : null;
    board.setPosition(shown === n ? S.fen : fens[shown], { last, animate: Math.abs(shown - prevShown) <= 1 });
    prevShown = shown;
    board.setInteractive(me && S.status === 'playing' && shown === n && S.turn === me ? me : null);
    const bc = board.orientation;
    fillBar(bottom, bc);
    fillBar(top, bc === 'w' ? 'b' : 'w');

    // status
    let st = '';
    if (S.status === 'waiting') st = 'Rəqib gözlənilir…';
    else if (S.status === 'playing') {
      if (view !== null) st = 'Keçmiş gedişə baxırsınız';
      else if (me) st = S.turn === me ? 'Sizin növbənizdir' : 'Rəqibin növbəsidir';
      else st = S.turn === 'w' ? 'Ağın növbəsidir' : 'Qaranın növbəsidir';
      if (S.inCheck && view === null) st += ' — şah!';
    } else {
      const r = resultText(S.result, S.reason, me);
      st = r.title;
    }
    status.textContent = st;
    status.className = 'status ' + S.status;
    const bits = [tcLabel(S.tc)];
    if (S.status === 'over') {
      const r = resultText(S.result, S.reason, me);
      if (r.sub) bits.unshift(r.sub[0].toUpperCase() + r.sub.slice(1));
    }
    if (S.spectators) bits.push(S.spectators + ' tamaşaçı');
    if (!me && S.status !== 'waiting') bits.push('Tamaşaçı rejimi');
    meta.textContent = bits.join(' · ');

    // invite
    invite.hidden = !(S.status === 'waiting' && me);
    if (!invite.hidden && !invite.firstChild) {
      const link = location.origin + '/#/g/' + id;
      invite.append(
        h('div', { class: 'muted' }, 'Bu linki dostunuza göndərin:'),
        h('div', { class: 'row' }, h('input', { class: 'input', readonly: true, value: link, onclick: (e) => e.target.select() }), btn('Kopyala', '', () => copyText(link))),
      );
    }

    movesBox.render(S.moves, shown);
    renderActions();
  }

  function renderActions() {
    actions.replaceChildren();
    if (me && S.status === 'playing') {
      if (S.moves.length < 2) actions.append(btn('Oyunu ləğv et', 'sec', () => send({ type: 'abort' })));
      else {
        if (S.drawOffer && S.drawOffer !== me)
          actions.append(
            h('div', { class: 'offer' },
              h('span', {}, 'Rəqib bərabərlik təklif edir'),
              btn('Qəbul et', '', () => send({ type: 'acceptDraw' })),
              btn('Rədd et', 'sec', () => send({ type: 'declineDraw' })),
            ),
          );
        else if (S.drawOffer === me) actions.append(h('div', { class: 'muted' }, 'Bərabərlik təklifi göndərildi…'));
        else actions.append(btn('½ Bərabərlik təklif et', 'sec', () => send({ type: 'offerDraw' })));
        const rb = btn(resignArmed ? 'Əminsiniz? Təsdiq et' : 'Təslim ol', 'danger', () => {
          if (!resignArmed) {
            resignArmed = true;
            renderActions();
            setTimeout(() => {
              resignArmed = false;
              if (S?.status === 'playing') renderActions();
            }, 3500);
          } else send({ type: 'resign' });
        });
        actions.append(rb);
      }
    }
    if (S.status === 'over') {
      if (S.moves.length >= 1) actions.append(btn('Oyunu analiz et', '', () => (location.hash = '#/r/' + id)));
      if (me && S.result !== '*') {
        if (S.rematch === me) actions.append(h('div', { class: 'muted' }, 'Revanş təklifi göndərildi…'));
        else if (S.rematch) actions.append(btn('Revanşı qəbul et', '', () => send({ type: 'rematch' })));
        else actions.append(btn('Revanş', 'sec', () => send({ type: 'rematch' })));
      }
      actions.append(btn('Yeni oyun', 'sec', () => (location.hash = '#/')));
    }
  }

  /* ---- boot ---- */
  fetch('/api/game/' + id)
    .then((r) => {
      if (r.status === 404) {
        root.replaceChildren(h('div', { class: 'panel center' }, h('h2', {}, 'Oyun tapılmadı'), h('p', { class: 'muted' }, 'Link səhvdir və ya oyunun müddəti bitib.'), btn('Ana səhifə', '', () => (location.hash = '#/'))));
        dead = true;
        return;
      }
      connect();
    })
    .catch(() => connect());

  return () => {
    dead = true;
    clearInterval(tick);
    clearInterval(ping);
    clearInterval(hb);
    offKeys();
    try {
      ws?.close();
    } catch {}
    board.destroy();
  };
}

/* ------------------------------------------------------------------ */
/* VS COMPUTER                                                         */
/* ------------------------------------------------------------------ */
const LEVELS = [
  null,
  { skill: 0, mt: 50, name: 'Başlanğıc' },
  { skill: 3, mt: 100, name: 'Asan' },
  { skill: 6, mt: 150, name: 'Həvəskar' },
  { skill: 9, mt: 250, name: 'Orta' },
  { skill: 12, mt: 400, name: 'Güclü' },
  { skill: 15, mt: 700, name: 'Çox güclü' },
  { skill: 18, mt: 1000, name: 'Usta' },
  { skill: 20, mt: 1500, name: 'Maksimum' },
];
export const levelName = (l) => LEVELS[l]?.name || '';

export function cpuGame(root, colorChoice, level) {
  level = Math.min(8, Math.max(1, +level || 4));
  const L = LEVELS[level];
  const me = colorChoice === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : colorChoice === 'b' ? 'b' : 'w';
  const myName = getName();
  const botName = `Stockfish · ${L.name}`;
  const names = me === 'w' ? { w: myName, b: botName } : { w: botName, b: myName };

  const chess = new Chess();
  let fens = [chess.fen()], ucis = [], view = null, thinking = false, over = null, dead = false, flipped = false, prevShown = 0;
  const engine = new Engine();
  engine.init();

  const top = playerBar();
  const bottom = playerBar();
  const boardEl = h('div');
  const status = h('div', { class: 'status' });
  const meta = h('div', { class: 'meta' }, `Kompüterə qarşı · səviyyə ${level} (${L.name})`);
  const actions = h('div', { class: 'actions' });
  const movesBox = movesList((k) => goView(k));
  const go = (w) => {
    const n = ucis.length;
    const cur = view === null ? n : view;
    if (w === 'first') goView(0);
    else if (w === 'prev') goView(Math.max(0, cur - 1));
    else if (w === 'next') goView(cur + 1);
    else if (w === 'last') goView(n);
    else if (w === 'flip') {
      flipped = !flipped;
      applyOrientation();
      render();
    }
  };
  const nav = navBar({ first: () => go('first'), prev: () => go('prev'), next: () => go('next'), last: () => go('last'), flip: () => go('flip') });
  root.append(
    h('div', { class: 'game' },
      h('div', { class: 'board-col' }, top.el, boardEl, bottom.el),
      h('div', { class: 'side panel' }, status, meta, movesBox.el, nav, actions),
    ),
  );
  const board = new Board(boardEl, { onMove });
  const offKeys = keyNav(go);
  top.clock.hidden = true;
  bottom.clock.hidden = true;

  function applyOrientation() {
    const base = me;
    board.setOrientation(flipped ? (base === 'w' ? 'b' : 'w') : base);
  }
  applyOrientation();

  function goView(k) {
    const n = ucis.length;
    view = k >= n ? null : Math.max(0, k);
    render();
  }

  function push(mv) {
    ucis.push(mv.from + mv.to + (mv.promotion || ''));
    fens.push(chess.fen());
    sound(sanSound(mv.san));
  }

  function checkEnd() {
    const turn = chess.turn();
    if (chess.isCheckmate()) over = { result: turn === 'w' ? '0-1' : '1-0', reason: 'checkmate' };
    else if (chess.isStalemate()) over = { result: '1/2-1/2', reason: 'stalemate' };
    else if (chess.isInsufficientMaterial()) over = { result: '1/2-1/2', reason: 'insufficient' };
    else if (chess.isThreefoldRepetition()) over = { result: '1/2-1/2', reason: 'repetition' };
    else if (chess.isDrawByFiftyMoves()) over = { result: '1/2-1/2', reason: 'fifty' };
    if (over) finish();
  }

  let histKey = null;
  function finish() {
    sound('end');
    histKey = 'c' + Date.now().toString(36);
    addHistory({ k: 'c:' + histKey, kind: 'cpu', white: names.w, black: names.b, result: over.result, reason: over.reason, me, moves: chess.history() });
  }

  function afterMove() {
    view = null;
    checkEnd();
    render();
    if (!over && chess.turn() !== me) engineMove();
  }

  async function engineMove() {
    if (thinking) return;
    thinking = true;
    render();
    const t0 = Date.now();
    let uci = null;
    try {
      uci = await engine.play(chess.fen(), { skill: L.skill, movetime: L.mt });
    } catch {}
    const wait = 350 - (Date.now() - t0);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    if (dead) return;
    thinking = false;
    if (!uci || over || chess.turn() === me) return render();
    try {
      const mv = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      push(mv);
    } catch {
      toast('Mühərrik xətası');
    }
    afterMove();
  }

  function onMove(from, to, promo) {
    if (over || thinking || view !== null || chess.turn() !== me) return render();
    let mv;
    try {
      mv = chess.move({ from, to, promotion: promo });
    } catch {
      return render();
    }
    push(mv);
    afterMove();
  }

  function undo() {
    if (thinking || !ucis.length) return;
    if (over) return;
    const k = chess.turn() === me ? 2 : 1;
    for (let i = 0; i < k && ucis.length; i++) {
      chess.undo();
      ucis.pop();
      fens.pop();
    }
    view = null;
    render();
    if (chess.turn() !== me) engineMove();
  }

  function render() {
    const sans = chess.history();
    const n = sans.length;
    const shown = view === null ? n : view;
    const last = shown > 0 ? uciSq(ucis[shown - 1]) : null;
    board.setPosition(fens[shown], { last, animate: Math.abs(shown - prevShown) <= 1 });
    prevShown = shown;
    board.setInteractive(!over && !thinking && shown === n && chess.turn() === me ? me : null);
    const bc = board.orientation;
    for (const [bar, c] of [[bottom, bc], [top, bc === 'w' ? 'b' : 'w']]) {
      bar.name.textContent = names[c];
      bar.tag.textContent = c === me ? '(siz)' : '';
      bar.av.className = 'av ' + c;
      bar.dot.classList.add('on');
    }
    if (over) {
      const r = resultText(over.result, over.reason, me);
      status.textContent = r.title;
      status.className = 'status over';
      meta.textContent = r.sub ? r.sub[0].toUpperCase() + r.sub.slice(1) : '';
    } else {
      status.textContent = view !== null ? 'Keçmiş gedişə baxırsınız' : thinking ? 'Kompüter düşünür…' : chess.turn() === me ? 'Sizin növbənizdir' : 'Kompüterin növbəsi';
      if (chess.inCheck() && view === null) status.textContent += ' — şah!';
      status.className = 'status playing';
    }
    movesBox.render(sans, shown);
    actions.replaceChildren();
    if (!over) {
      actions.append(btn('↶ Gedişi geri al', 'sec', undo));
      actions.append(
        btn('Təslim ol', 'danger', () => {
          if (!confirm('Təslim olmaq istəyirsiniz?')) return;
          over = { result: me === 'w' ? '0-1' : '1-0', reason: 'resignation' };
          finish();
          render();
        }),
      );
    } else {
      actions.append(btn('Oyunu analiz et', '', () => (location.hash = '#/l/' + histKey)));
      actions.append(btn('Yeni oyun', 'sec', () => (location.hash = '#/')));
    }
  }

  render();
  if (chess.turn() !== me) engineMove();

  return () => {
    dead = true;
    offKeys();
    engine.destroy();
    board.destroy();
  };
}
