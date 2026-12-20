import { h } from './lib/ui.js';
import { isMuted, setMuted, sound } from './lib/sound.js';
import { lobby } from './views/lobby.js';
import { onlineGame, cpuGame } from './views/game.js';
import { reviewView } from './views/review.js';

const main = h('main', { id: 'main' });
const muteBtn = h('button', { class: 'nb', title: 'Səs', onclick: () => { setMuted(!isMuted()); paintMute(); if (!isMuted()) sound('move'); } });
const paintMute = () => (muteBtn.textContent = isMuted() ? '🔇' : '🔊');
paintMute();

document.getElementById('app').append(
  h('header', { class: 'top' },
    h('a', { class: 'brand', href: '#/' }, '♞ Şahmat Online'),
    h('nav', {}, h('a', { href: '#/' }, 'Ana səhifə'), muteBtn),
  ),
  main,
);

let cleanup = null;
let seq = 0;

const ROUTES = [
  [/^#\/?$/, () => lobby(main)],
  [/^#\/g\/([a-z0-9]+)$/, (m) => onlineGame(main, m[1])],
  [/^#\/cpu\/([wbr])\/(\d)$/, (m) => cpuGame(main, m[1], m[2])],
  [/^#\/r\/([a-z0-9]+)$/, (m) => reviewView(main, 'r', m[1])],
  [/^#\/l\/([\w-]+)$/, (m) => reviewView(main, 'l', m[1])],
  [/^#\/pgn$/, () => reviewView(main, 'pgn', '')],
];

async function route() {
  const my = ++seq;
  try {
    cleanup?.();
  } catch (e) {
    console.error(e);
  }
  cleanup = null;
  main.replaceChildren();
  window.scrollTo(0, 0);
  const hash = location.hash || '#/';
  for (const [re, fn] of ROUTES) {
    const m = re.exec(hash);
    if (!m) continue;
    const c = await fn(m);
    if (my !== seq) c?.(); // route changed while loading
    else cleanup = c;
    return;
  }
  location.hash = '#/';
}

window.addEventListener('hashchange', route);
route();
