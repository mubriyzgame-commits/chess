import { DurableObject } from 'cloudflare:workers';
import { Chess } from 'chess.js';
import { hasMatingMaterial, cleanName, clampInt } from './rules.js';

const ID_RE = /^[a-z0-9]{6,12}$/;
const ABORT_MS = 60_000; // nobody moved in time -> game is aborted
const WAITING_TTL = 2 * 60 * 60 * 1000; // unused invite rooms are removed after 2h

const rid = (n = 8) => {
  const a = 'abcdefghjkmnpqrstuvwxyz23456789';
  return [...crypto.getRandomValues(new Uint8Array(n))].map((x) => a[x % a.length]).join('');
};
const newToken = () => crypto.randomUUID().replaceAll('-', '');
const json = (o, status = 200) =>
  new Response(JSON.stringify(o), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
const other = (c) => (c === 'w' ? 'b' : 'w');

async function createRoom(env, cfg) {
  const id = rid();
  const stub = env.ROOM.get(env.ROOM.idFromName(id));
  await stub.init({ ...cfg, id });
  return id;
}

/* ------------------------------------------------------------------ */
/* HTTP entry                                                          */
/* ------------------------------------------------------------------ */
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const p = url.pathname;

    if (p === '/api/create' && req.method === 'POST') {
      const b = await req.json().catch(() => ({}));
      const base = b.base ? clampInt(b.base, 10, 10800, 300) : 0; // seconds, 0 = no clock
      const inc = base ? clampInt(b.inc, 0, 180, 0) : 0;
      const color = b.color === 'w' || b.color === 'b' ? b.color : Math.random() < 0.5 ? 'w' : 'b';
      const tokens = { w: null, b: null };
      tokens[color] = newToken();
      const names = { w: null, b: null };
      names[color] = cleanName(b.name);
      const id = await createRoom(env, { base, inc, tokens, names });
      return json({ id, token: tokens[color], color });
    }

    let m;
    if ((m = p.match(/^\/api\/ws\/([a-z0-9]+)$/)) && ID_RE.test(m[1])) {
      if (req.headers.get('Upgrade') !== 'websocket') return json({ error: 'expected_websocket' }, 426);
      return env.ROOM.get(env.ROOM.idFromName(m[1])).fetch(req);
    }
    if ((m = p.match(/^\/api\/game\/([a-z0-9]+)$/)) && ID_RE.test(m[1])) {
      const rec = await env.ROOM.get(env.ROOM.idFromName(m[1])).record();
      return rec ? json(rec) : json({ error: 'not_found' }, 404);
    }
    if (p === '/api/queue') {
      if (req.headers.get('Upgrade') !== 'websocket') return json({ error: 'expected_websocket' }, 426);
      return env.MATCHMAKER.get(env.MATCHMAKER.idFromName('global')).fetch(req);
    }
    if (p.startsWith('/api/')) return json({ error: 'not_found' }, 404);
    return env.ASSETS.fetch(req);
  },
};

/* ------------------------------------------------------------------ */
/* One chess game = one Durable Object                                 */
/* ------------------------------------------------------------------ */
export class ChessRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.s = null;
    this.chess = null;
    ctx.blockConcurrencyWhile(async () => {
      this.s = (await ctx.storage.get('s')) ?? null;
      if (this.s) this.rebuild();
    });
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  rebuild() {
    this.chess = new Chess();
    for (const m of this.s.moves) this.chess.move(m.san);
  }

  async save() {
    await this.ctx.storage.put('s', this.s);
  }

  /** Called through RPC by the Worker / Matchmaker / rematch. */
  async init(cfg) {
    if (this.s) return null;
    const now = Date.now();
    const base = (cfg.base || 0) * 1000;
    const tokens = { w: cfg.tokens?.w ?? null, b: cfg.tokens?.b ?? null };
    this.s = {
      id: cfg.id,
      created: now,
      tc: base ? { base, inc: (cfg.inc || 0) * 1000 } : null,
      tokens,
      names: { w: cfg.names?.w ?? null, b: cfg.names?.b ?? null },
      moves: [], // {san, uci, t}  t = mover's remaining clock (ms) after the move
      clocks: { w: base, b: base },
      lastTs: now,
      status: tokens.w && tokens.b ? 'playing' : 'waiting',
      result: null,
      reason: null,
      drawOffer: null,
      rematch: null,
      rematchTo: {}, // {w:{id,token}, b:{id,token}} filled after both agreed
      endedAt: null,
    };
    this.chess = new Chess();
    await this.save();
    await this.schedule();
    return true;
  }

  async record() {
    if (!this.s) return null;
    const s = this.s;
    return {
      id: s.id,
      tc: s.tc,
      names: s.names,
      moves: s.moves.map((m) => m.san),
      times: s.moves.map((m) => m.t),
      status: s.status,
      result: s.result,
      reason: s.reason,
      created: s.created,
      endedAt: s.endedAt,
    };
  }

  /* ---------------- websocket plumbing ---------------- */
  async fetch(request) {
    if (!this.s) return json({ error: 'not_found' }, 404);
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment({ color: null });
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  att(ws) {
    return ws.deserializeAttachment() || { color: null };
  }

  send(ws, o) {
    try {
      ws.send(JSON.stringify(o));
    } catch {}
  }

  broadcast(o, except = null) {
    const str = JSON.stringify(o);
    for (const w of this.ctx.getWebSockets()) {
      if (w === except || w.readyState !== 1) continue;
      try {
        w.send(str);
      } catch {}
    }
  }

  snap(except = null) {
    const s = this.s;
    const live = { w: false, b: false };
    let spectators = 0;
    for (const w of this.ctx.getWebSockets()) {
      if (w === except || w.readyState !== 1) continue;
      const c = this.att(w).color;
      if (c) live[c] = true;
      else spectators++;
    }
    return {
      type: 'state',
      id: s.id,
      tc: s.tc,
      status: s.status,
      result: s.result,
      reason: s.reason,
      turn: this.chess.turn(),
      fen: this.chess.fen(),
      moves: s.moves.map((m) => m.san),
      uci: s.moves.map((m) => m.uci),
      clocks: s.clocks,
      lastTs: s.lastTs,
      serverTime: Date.now(),
      clockRunning: s.status === 'playing' && !!s.tc && s.moves.length >= 2,
      names: s.names,
      connected: live,
      spectators,
      drawOffer: s.drawOffer,
      rematch: s.rematch,
      inCheck: this.chess.inCheck(),
    };
  }

  pushState(except = null) {
    this.broadcast(this.snap(except));
  }

  async webSocketMessage(ws, raw) {
    if (!this.s || typeof raw !== 'string' || raw.length > 2000) return;
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    const a = this.att(ws);
    const s = this.s;

    if (msg.type === 'join') return this.onJoin(ws, msg);
    const color = a.color;
    if (!color) return this.send(ws, { type: 'error', code: 'spectator' });

    switch (msg.type) {
      case 'move':
        return this.onMove(ws, color, msg);
      case 'resign':
        if (s.status !== 'playing') return;
        return this.end(color === 'w' ? '0-1' : '1-0', 'resignation');
      case 'abort':
        if (s.status !== 'playing' || s.moves.length >= 2) return;
        return this.end('*', 'aborted');
      case 'offerDraw':
        if (s.status !== 'playing' || s.moves.length < 2 || s.drawOffer) return;
        s.drawOffer = color;
        await this.save();
        return this.pushState();
      case 'acceptDraw':
        if (s.status !== 'playing' || !s.drawOffer || s.drawOffer === color) return;
        return this.end('1/2-1/2', 'agreement');
      case 'declineDraw':
        if (s.status !== 'playing' || !s.drawOffer || s.drawOffer === color) return;
        s.drawOffer = null;
        await this.save();
        return this.pushState();
      case 'rematch':
        return this.onRematch(color);
    }
  }

  async webSocketClose(ws) {
    try {
      ws.close();
    } catch {}
    if (this.s) this.pushState(ws);
  }

  async webSocketError(ws) {
    if (this.s) this.pushState(ws);
  }

  /* ---------------- join / seats ---------------- */
  async onJoin(ws, msg) {
    const s = this.s;
    const tok = typeof msg.token === 'string' ? msg.token : null;
    let color = null;
    if (tok && tok === s.tokens.w) color = 'w';
    else if (tok && tok === s.tokens.b) color = 'b';

    let token = tok;
    let changed = false;
    if (!color) {
      // a stranger: take the free seat, if there is one
      color = !s.tokens.w ? 'w' : !s.tokens.b ? 'b' : null;
      if (color) {
        token = newToken();
        s.tokens[color] = token;
        changed = true;
      } else token = null;
    }
    if (color && typeof msg.name === 'string') {
      const nm = cleanName(msg.name, s.names[color] || 'Oyunçu');
      if (s.names[color] !== nm) {
        s.names[color] = nm;
        changed = true;
      }
    }
    ws.serializeAttachment({ color });

    if (s.status === 'waiting' && s.tokens.w && s.tokens.b) {
      s.status = 'playing';
      s.lastTs = Date.now();
      changed = true;
    }
    if (changed) {
      await this.save();
      await this.schedule();
    }
    this.send(ws, { type: 'welcome', color, token, id: s.id });
    if (color && s.rematchTo[color]) this.send(ws, { type: 'rematch', ...s.rematchTo[color] });
    this.pushState();
  }

  /* ---------------- moves & clocks ---------------- */
  async onMove(ws, color, msg) {
    const s = this.s;
    if (s.status !== 'playing') return this.send(ws, { type: 'error', code: 'not_playing' });
    if (this.chess.turn() !== color) return this.send(ws, { type: 'error', code: 'not_your_turn' });
    if (typeof msg.from !== 'string' || typeof msg.to !== 'string') return;

    const now = Date.now();
    // Has the mover's flag already fallen before this move arrived?
    if (s.tc && s.moves.length >= 2) {
      const left = s.clocks[color] - (now - s.lastTs);
      if (left <= 0) {
        s.clocks[color] = 0;
        return this.flag(color);
      }
    }

    let mv;
    try {
      mv = this.chess.move({
        from: msg.from,
        to: msg.to,
        promotion: typeof msg.promotion === 'string' ? msg.promotion : undefined,
      });
    } catch {
      this.send(ws, { type: 'error', code: 'illegal' });
      return this.send(ws, this.snap());
    }

    if (s.tc && s.moves.length >= 2) {
      s.clocks[color] = s.clocks[color] - (now - s.lastTs) + s.tc.inc;
    }
    s.moves.push({ san: mv.san, uci: mv.from + mv.to + (mv.promotion || ''), t: s.clocks[color] });
    s.lastTs = now;
    s.drawOffer = null;

    const win = color === 'w' ? '1-0' : '0-1';
    const c = this.chess;
    if (c.isCheckmate()) return this.end(win, 'checkmate');
    if (c.isStalemate()) return this.end('1/2-1/2', 'stalemate');
    if (c.isInsufficientMaterial()) return this.end('1/2-1/2', 'insufficient');
    if (c.isThreefoldRepetition()) return this.end('1/2-1/2', 'repetition');
    if (c.isDrawByFiftyMoves()) return this.end('1/2-1/2', 'fifty');

    await this.save();
    await this.schedule();
    this.pushState();
  }

  async flag(loser) {
    const winner = other(loser);
    if (!hasMatingMaterial(this.chess, winner)) return this.end('1/2-1/2', 'timeout_insufficient');
    return this.end(winner === 'w' ? '1-0' : '0-1', 'timeout');
  }

  async end(result, reason) {
    const s = this.s;
    s.status = 'over';
    s.result = result;
    s.reason = reason;
    s.drawOffer = null;
    s.endedAt = Date.now();
    await this.save();
    await this.ctx.storage.deleteAlarm();
    this.pushState();
  }

  /** Decide when the next alarm must fire (flag fall / abort / cleanup). */
  async schedule() {
    const s = this.s;
    let at = null;
    if (s.status === 'waiting') at = s.created + WAITING_TTL;
    else if (s.status === 'playing') {
      if (s.moves.length < 2) at = s.lastTs + ABORT_MS;
      else if (s.tc) at = s.lastTs + s.clocks[this.chess.turn()] + 25;
    }
    if (at) await this.ctx.storage.setAlarm(at);
    else await this.ctx.storage.deleteAlarm();
  }

  async alarm() {
    const s = this.s;
    if (!s) return;
    const now = Date.now();
    if (s.status === 'waiting') {
      if (now - s.created >= WAITING_TTL) {
        for (const w of this.ctx.getWebSockets()) {
          try {
            w.close(1000, 'expired');
          } catch {}
        }
        await this.ctx.storage.deleteAll();
        this.s = null;
        this.chess = null;
      }
      return;
    }
    if (s.status !== 'playing') return;
    if (s.moves.length < 2) {
      if (now >= s.lastTs + ABORT_MS) return this.end('*', 'aborted');
    } else if (s.tc) {
      const turn = this.chess.turn();
      if (s.clocks[turn] - (now - s.lastTs) <= 30) {
        s.clocks[turn] = 0;
        return this.flag(turn);
      }
    }
    await this.schedule();
  }

  /* ---------------- rematch ---------------- */
  async onRematch(color) {
    const s = this.s;
    if (s.status !== 'over' || !s.tokens.w || !s.tokens.b) return;
    if (s.rematchTo.w) return;
    if (s.rematch && s.rematch !== color) {
      // both want it: colours are swapped
      const tokens = { w: newToken(), b: newToken() };
      const names = { w: s.names.b, b: s.names.w };
      const id = await createRoom(this.env, {
        base: s.tc ? s.tc.base / 1000 : 0,
        inc: s.tc ? s.tc.inc / 1000 : 0,
        tokens,
        names,
      });
      // old white becomes new black and vice versa
      s.rematchTo = { w: { id, token: tokens.b }, b: { id, token: tokens.w } };
      await this.save();
      for (const w of this.ctx.getWebSockets()) {
        const c = this.att(w).color;
        if (c) this.send(w, { type: 'rematch', ...s.rematchTo[c] });
      }
      return;
    }
    s.rematch = color;
    await this.save();
    this.pushState();
  }
}

/* ------------------------------------------------------------------ */
/* Quick match: pairs two people who asked for the same time control   */
/* ------------------------------------------------------------------ */
export class Matchmaker extends DurableObject {
  async fetch(request) {
    const u = new URL(request.url);
    const base = u.searchParams.get('base') ? clampInt(u.searchParams.get('base'), 10, 10800, 300) : 0;
    const inc = base ? clampInt(u.searchParams.get('inc'), 0, 180, 0) : 0;
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment({ key: `${base}+${inc}`, base, inc, name: null, ready: false });
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  async webSocketMessage(ws, raw) {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (msg.type !== 'hello') return;
    const me = ws.deserializeAttachment();
    me.name = cleanName(msg.name);
    me.ready = true;
    ws.serializeAttachment(me);

    const peer = this.ctx.getWebSockets().find((w) => {
      if (w === ws || w.readyState !== 1) return false;
      const a = w.deserializeAttachment();
      return a?.ready && a.key === me.key;
    });
    if (!peer) return ws.send(JSON.stringify({ type: 'waiting' }));

    const pa = peer.deserializeAttachment();
    const meWhite = Math.random() < 0.5;
    const white = meWhite ? { ws, a: me } : { ws: peer, a: pa };
    const black = meWhite ? { ws: peer, a: pa } : { ws, a: me };
    const tokens = { w: newToken(), b: newToken() };
    const id = await createRoom(this.env, {
      base: me.base,
      inc: me.inc,
      tokens,
      names: { w: white.a.name, b: black.a.name },
    });
    for (const [c, side] of [['w', white], ['b', black]]) {
      try {
        side.ws.send(JSON.stringify({ type: 'match', id, token: tokens[c], color: c }));
        side.ws.close(1000, 'matched');
      } catch {}
    }
  }

  async webSocketClose(ws) {
    try {
      ws.close();
    } catch {}
  }
}
