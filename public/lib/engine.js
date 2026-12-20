// Thin UCI wrapper around Stockfish (WASM, single-threaded "lite" build).
// The engine runs in a Web Worker; `factory` can be replaced in tests.

const MATE_CP = 10000;

export function defaultFactory() {
  return new Worker('/engine/stockfish.js');
}

export class Engine {
  constructor(factory = defaultFactory) {
    this.factory = factory;
    this.w = null;
    this.handlers = new Set();
    this.queue = Promise.resolve();
    this.multipv = 1;
    this.ready = null;
  }

  init() {
    if (this.ready) return this.ready;
    this.ready = (async () => {
      this.w = this.factory();
      this.w.onmessage = (e) => {
        const line = typeof e === 'string' ? e : typeof e.data === 'string' ? e.data : String(e.data ?? '');
        for (const h of [...this.handlers]) h(line);
      };
      this.w.onerror = (e) => {
        console.error('engine error', e);
        this.onfail?.(e);
      };
      await this.until('uci', (l) => l === 'uciok');
      this.send('setoption name Threads value 1');
      this.send('setoption name Hash value 32');
      await this.until('isready', (l) => l === 'readyok');
    })();
    return this.ready;
  }

  send(cmd) {
    this.w.postMessage(cmd);
  }

  until(cmd, pred, onLine) {
    return new Promise((resolve) => {
      const h = (l) => {
        if (onLine) onLine(l);
        if (pred(l)) {
          this.handlers.delete(h);
          resolve(l);
        }
      };
      this.handlers.add(h);
      this.send(cmd);
    });
  }

  /** Serialise all jobs: UCI is a single-threaded conversation. */
  job(fn) {
    const run = this.queue.then(() => this.init()).then(fn);
    this.queue = run.catch(() => {});
    return run;
  }

  setMultiPV(n) {
    if (n !== this.multipv) {
      this.send(`setoption name MultiPV value ${n}`);
      this.multipv = n;
    }
  }

  /**
   * Evaluate a position.
   * @returns {Promise<{lines:{cp:number|null, mate:number|null, pv:string[], depth:number}[], best:string|null}>}
   *   scores are from the point of view of the side to move.
   */
  analyse(fen, { depth = 14, multipv = 2, movetime = 0 } = {}) {
    return this.job(async () => {
      this.setMultiPV(multipv);
      const lines = [];
      this.send('ucinewgame');
      this.send('position fen ' + fen);
      const go = movetime ? `go movetime ${movetime}` : `go depth ${depth}`;
      const last = await this.until(go, (l) => l.startsWith('bestmove'), (l) => {
        if (!l.startsWith('info') || !l.includes(' pv ') || l.includes('bound')) return;
        const d = /\bdepth (\d+)/.exec(l);
        const mp = /\bmultipv (\d+)/.exec(l);
        const sc = /\bscore (cp|mate) (-?\d+)/.exec(l);
        const pv = / pv (.+)$/.exec(l);
        if (!sc || !pv) return;
        const idx = (mp ? +mp[1] : 1) - 1;
        lines[idx] = {
          cp: sc[1] === 'cp' ? +sc[2] : null,
          mate: sc[1] === 'mate' ? +sc[2] : null,
          pv: pv[1].trim().split(/\s+/).slice(0, 8),
          depth: d ? +d[1] : 0,
        };
      });
      const best = last.split(/\s+/)[1];
      return { lines: lines.filter(Boolean), best: best && best !== '(none)' ? best : null };
    });
  }

  /** Pick a move for the computer opponent. */
  play(fen, { skill = 10, movetime = 300 } = {}) {
    return this.job(async () => {
      this.setMultiPV(1);
      this.send(`setoption name Skill Level value ${skill}`);
      this.send('position fen ' + fen);
      const last = await this.until(`go movetime ${movetime}`, (l) => l.startsWith('bestmove'));
      const best = last.split(/\s+/)[1];
      return best && best !== '(none)' ? best : null;
    });
  }

  stop() {
    try {
      this.send('stop');
    } catch {}
  }

  destroy() {
    try {
      this.w?.postMessage('quit');
      this.w?.terminate?.();
    } catch {}
    this.w = null;
    this.ready = null;
  }
}

/** Convert an engine score (side to move) into centipawns from White's view. */
export function whiteCp(line, turn) {
  if (!line) return 0;
  let cp;
  if (line.mate !== null && line.mate !== undefined) {
    const m = line.mate;
    cp = (m > 0 ? 1 : -1) * (MATE_CP - Math.min(Math.abs(m), 99) * 10);
    if (m === 0) cp = -MATE_CP; // side to move is mated
  } else cp = line.cp ?? 0;
  return turn === 'w' ? cp : -cp;
}
