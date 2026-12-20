import { h, store, toast, getName, setName, getHistory, resultText, tcLabel } from '../lib/ui.js';
import { saveToken, levelName } from './game.js';

const TCS = [
  { label: '1 dəq', base: 60, inc: 0 },
  { label: '3 dəq', base: 180, inc: 0 },
  { label: '3 | 2', base: 180, inc: 2 },
  { label: '5 dəq', base: 300, inc: 0 },
  { label: '10 dəq', base: 600, inc: 0 },
  { label: '15 | 10', base: 900, inc: 10 },
  { label: '30 dəq', base: 1800, inc: 0 },
  { label: 'Limitsiz', base: 0, inc: 0 },
];
const COLORS = [
  { v: 'w', label: '♔ Ağ' },
  { v: 'r', label: '🎲 Təsadüfi' },
  { v: 'b', label: '♚ Qara' },
];

function chips(options, get, set, key = 'v') {
  const box = h('div', { class: 'chips' });
  const paint = () => {
    box.replaceChildren(
      ...options.map((o) =>
        h('button', { class: 'chip' + (get(o) ? ' on' : ''), onclick: () => { set(o); paint(); } }, o.label),
      ),
    );
  };
  paint();
  return box;
}

export function lobby(root) {
  let color = 'r';
  let cpuColor = 'w';
  let level = store.get('chess_level', 4);
  let tc = store.get('chess_tc', { base: 600, inc: 0 });
  let queue = null;

  const nameInput = h('input', {
    class: 'input', maxlength: 20, value: getName(), placeholder: 'Adınız',
    onchange: (e) => { setName(e.target.value); e.target.value = getName(); },
  });
  const tcChips = chips(TCS, (o) => o.base === tc.base && o.inc === tc.inc, (o) => { tc = { base: o.base, inc: o.inc }; store.set('chess_tc', tc); });
  const tcChips2 = tcChips.cloneNode(false); // placeholder, replaced below
  void tcChips2;

  const saveName = () => setName(nameInput.value);

  async function create() {
    saveName();
    try {
      const r = await fetch('/api/create', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ color: color === 'r' ? null : color, base: tc.base, inc: tc.inc, name: getName() }),
      });
      const j = await r.json();
      saveToken(j.id, j.token);
      location.hash = '#/g/' + j.id;
    } catch {
      toast('Oyun yaradılmadı, yenidən cəhd edin');
    }
  }

  const quickBtn = h('button', { class: 'btn big', onclick: toggleQuick }, 'Rəqib tap');
  function toggleQuick() {
    if (queue) {
      queue.close();
      return;
    }
    saveName();
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}/api/queue?base=${tc.base}&inc=${tc.inc}`);
    queue = ws;
    quickBtn.textContent = 'Rəqib axtarılır… (ləğv et)';
    quickBtn.classList.add('sec');
    ws.onopen = () => ws.send(JSON.stringify({ type: 'hello', name: getName() }));
    ws.onmessage = (e) => {
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      if (m.type === 'match') {
        saveToken(m.id, m.token);
        location.hash = '#/g/' + m.id;
      }
    };
    ws.onclose = () => {
      queue = null;
      quickBtn.textContent = 'Rəqib tap';
      quickBtn.classList.remove('sec');
    };
  }

  const joinInput = h('input', { class: 'input', placeholder: 'Oyun linki və ya kodu' });
  const join = () => {
    const m = /([a-z0-9]{6,12})\s*$/i.exec(joinInput.value.trim());
    if (!m) return toast('Link səhvdir');
    location.hash = '#/g/' + m[1].toLowerCase();
  };

  const levelSel = h('select', { class: 'input', onchange: (e) => { level = +e.target.value; store.set('chess_level', level); } },
    [1, 2, 3, 4, 5, 6, 7, 8].map((l) => h('option', { value: l, selected: l === level }, `${l} — ${levelName(l)}`)));

  const pgn = h('textarea', { class: 'input pgn', rows: 5, placeholder: '1. e4 e5 2. Nf3 Nc6 …  (PGN yapışdırın)' });
  const analyse = () => {
    if (!pgn.value.trim()) return toast('PGN yapışdırın');
    sessionStorage.setItem('chess_pgn', pgn.value);
    location.hash = '#/pgn';
  };

  const hist = getHistory();
  const histBox = h('div', { class: 'hist' });
  if (!hist.length) histBox.append(h('div', { class: 'muted' }, 'Hələ oyun yoxdur. İlk oyununuzu oynayın!'));
  for (const e of hist.slice(0, 12)) {
    const r = resultText(e.result, e.reason, e.me);
    const target = e.kind === 'online' ? '#/r/' + e.id : '#/l/' + e.k.slice(2);
    histBox.append(
      h('div', { class: 'hrow' },
        h('div', {},
          h('div', { class: 'hn' }, `${e.white} — ${e.black}`),
          h('div', { class: 'muted small' }, `${new Date(e.date).toLocaleDateString('az')} · ${e.kind === 'cpu' ? 'Kompüter' : 'Onlayn'} · ${r.title}`),
        ),
        h('button', { class: 'btn sec small', onclick: () => (location.hash = target) }, 'Analiz'),
      ),
    );
  }

  root.append(
    h('div', { class: 'lobby' },
      h('div', { class: 'hero' },
        h('h1', {}, '♞ Şahmat Online'),
        h('p', { class: 'muted' }, 'Dostunla və ya təsadüfi rəqiblə oyna, kompüterə qarşı çalış, hər oyunu Stockfish ilə analiz et.'),
        h('div', { class: 'row name' }, h('label', {}, 'Adınız'), nameInput),
      ),
      h('div', { class: 'cards' },
        h('section', { class: 'card' },
          h('h3', {}, 'Vaxt nəzarəti'),
          tcChips,
          h('p', { class: 'muted small' }, 'Seçilmiş vaxt aşağıdakı iki onlayn rejimə aiddir.'),
        ),
        h('section', { class: 'card' },
          h('h3', {}, 'Dostunla oyna'),
          chips(COLORS, (o) => o.v === color, (o) => (color = o.v)),
          h('button', { class: 'btn big', onclick: create }, 'Oyun yarat və link al'),
          h('div', { class: 'row' }, joinInput, h('button', { class: 'btn sec', onclick: join }, 'Qoşul')),
        ),
        h('section', { class: 'card' },
          h('h3', {}, 'Sürətli oyun'),
          h('p', { class: 'muted small' }, 'Eyni vaxtı seçən təsadüfi rəqiblə avtomatik cütləşmə.'),
          quickBtn,
        ),
        h('section', { class: 'card' },
          h('h3', {}, 'Kompüterə qarşı'),
          levelSel,
          chips(COLORS, (o) => o.v === cpuColor, (o) => (cpuColor = o.v)),
          h('button', { class: 'btn big', onclick: () => { saveName(); location.hash = `#/cpu/${cpuColor}/${level}`; } }, 'Başla'),
        ),
        h('section', { class: 'card wide' },
          h('h3', {}, 'Oyun analizi'),
          pgn,
          h('button', { class: 'btn', onclick: analyse }, 'PGN-i analiz et'),
          h('p', { class: 'muted small' }, 'Hər oyun bitəndə “Oyunu analiz et” düyməsi çıxır. Analiz brauzerdə Stockfish ilə aparılır.'),
        ),
        h('section', { class: 'card wide' }, h('h3', {}, 'Son oyunlar'), histBox),
      ),
    ),
  );
  void tcLabel;
  return () => queue?.close();
}
