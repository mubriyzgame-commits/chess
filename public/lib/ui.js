// Shared UI helpers: DOM builder, storage, formatting, history, PGN.
import { Chess } from './chess.js';

/** Tiny hyperscript. Text children are always inserted as text (never HTML). */
export function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === false || v == null) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'value') e.value = v;
    else if (v === true) e.setAttribute(k, '');
    else e.setAttribute(k, v);
  }
  for (const c of kids.flat(2)) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}

export const store = {
  get(k, d = null) {
    try {
      const v = localStorage.getItem(k);
      return v == null ? d : JSON.parse(v);
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {}
  },
  del(k) {
    try {
      localStorage.removeItem(k);
    } catch {}
  },
};

export function toast(msg, ms = 2800) {
  let box = document.getElementById('toasts');
  if (!box) {
    box = h('div', { id: 'toasts' });
    document.body.append(box);
  }
  const t = h('div', { class: 'toast' }, msg);
  box.append(t);
  setTimeout(() => t.remove(), ms);
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = h('textarea', { style: 'position:fixed;opacity:0' });
    ta.value = text;
    document.body.append(ta);
    ta.select();
    try {
      document.execCommand('copy');
    } catch {}
    ta.remove();
  }
  toast('Kopyalandı');
}

/* ---------- names ---------- */
export function getName() {
  let n = store.get('chess_name');
  if (!n) {
    n = 'Oyunçu' + Math.floor(100 + Math.random() * 900);
    store.set('chess_name', n);
  }
  return n;
}
export const setName = (n) => store.set('chess_name', (n || '').trim().slice(0, 20) || getName());

/* ---------- time ---------- */
export function fmtClock(ms) {
  if (ms == null) return '';
  if (ms <= 0) return '0:00.0';
  if (ms < 10000) {
    const s = Math.floor(ms / 1000);
    return `0:0${s}.${Math.floor((ms % 1000) / 100)}`;
  }
  const t = Math.ceil(ms / 1000);
  const hh = Math.floor(t / 3600);
  const mm = Math.floor((t % 3600) / 60);
  const ss = t % 60;
  return hh ? `${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${mm}:${String(ss).padStart(2, '0')}`;
}
export function tcLabel(tc) {
  if (!tc) return 'Limitsiz';
  const m = tc.base / 60000;
  const base = m >= 1 ? (Number.isInteger(m) ? m : m.toFixed(1)) : tc.base / 1000 + ' san';
  return tc.inc ? `${base}|${tc.inc / 1000}` : `${base} dəq`;
}

/* ---------- result texts ---------- */
const REASONS = {
  checkmate: 'mat',
  stalemate: 'pat',
  insufficient: 'mat üçün kifayət qədər material yoxdur',
  repetition: 'mövqe 3 dəfə təkrarlandı',
  fifty: '50 gediş qaydası',
  resignation: 'təslim oldu',
  timeout: 'vaxt bitdi',
  timeout_insufficient: 'vaxt bitdi, lakin rəqibdə mat üçün material yoxdur',
  agreement: 'razılaşma ilə',
  aborted: 'oyun ləğv edildi',
};
export const reasonText = (r) => REASONS[r] || r || '';

export function resultText(result, reason, me) {
  const why = reasonText(reason);
  if (result === '*') return { title: 'Oyun ləğv edildi', sub: '' };
  if (result === '1/2-1/2') return { title: 'Bərabərlik', sub: why };
  const white = result === '1-0';
  if (me) {
    const won = (me === 'w') === white;
    return { title: won ? 'Siz qalib gəldiniz!' : 'Məğlub oldunuz', sub: why };
  }
  return { title: white ? 'Ağ qalib gəldi' : 'Qara qalib gəldi', sub: why };
}

/* ---------- local history ---------- */
const HK = 'chess_hist';
export const getHistory = () => store.get(HK, []);
export function addHistory(e) {
  const list = getHistory().filter((x) => x.k !== e.k);
  list.unshift({ date: Date.now(), ...e });
  store.set(HK, list.slice(0, 40));
}

/* ---------- PGN ---------- */
export function toPgn({ names, sans, result, date }) {
  const c = new Chess();
  const d = new Date(date || Date.now());
  const ymd = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
  c.setHeader('Event', 'Şahmat Online');
  c.setHeader('Date', ymd);
  c.setHeader('White', names?.w || 'Ağ');
  c.setHeader('Black', names?.b || 'Qara');
  c.setHeader('Result', result && result !== '*' ? result : '*');
  for (const s of sans) c.move(s);
  return c.pgn();
}

export function parsePgn(text) {
  const c = new Chess();
  c.loadPgn(text.trim());
  const hd = c.header();
  const sans = c.history();
  if (!sans.length) throw new Error('empty');
  return {
    names: { w: hd.White && hd.White !== '?' ? hd.White : 'Ağ', b: hd.Black && hd.Black !== '?' ? hd.Black : 'Qara' },
    sans,
    result: hd.Result || '*',
    startFen: hd.SetUp === '1' && hd.FEN ? hd.FEN : undefined,
  };
}

/* ---------- misc ---------- */
export function movePairs(sans) {
  const rows = [];
  for (let i = 0; i < sans.length; i += 2) rows.push({ n: i / 2 + 1, w: sans[i], b: sans[i + 1], wi: i, bi: i + 1 });
  return rows;
}
