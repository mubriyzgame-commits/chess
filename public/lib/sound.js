// Tiny synthesized sound effects (no audio files needed).
let ctx = null;
let muted = false;
try {
  muted = localStorage.getItem('chess_mute') === '1';
} catch {}

export const isMuted = () => muted;
export function setMuted(v) {
  muted = !!v;
  try {
    localStorage.setItem('chess_mute', v ? '1' : '0');
  } catch {}
}

function tone(freq, dur, { type = 'sine', gain = 0.15, at = 0, slide = 0 } = {}) {
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(dur, gain = 0.12, at = 0) {
  const t = ctx.currentTime + at;
  const n = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
  const s = ctx.createBufferSource();
  const g = ctx.createGain();
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 1800;
  g.gain.value = gain;
  s.buffer = buf;
  s.connect(f).connect(g).connect(ctx.destination);
  s.start(t);
}

/** kind: move | capture | check | castle | start | end | low | promote */
export function sound(kind) {
  if (muted) return;
  try {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    switch (kind) {
      case 'move':
        tone(180, 0.07, { type: 'triangle', gain: 0.22 });
        noise(0.04, 0.1);
        break;
      case 'capture':
        tone(130, 0.12, { type: 'square', gain: 0.1, slide: -40 });
        noise(0.09, 0.2);
        break;
      case 'castle':
        tone(180, 0.07, { type: 'triangle', gain: 0.2 });
        tone(210, 0.07, { type: 'triangle', gain: 0.2, at: 0.09 });
        break;
      case 'promote':
        tone(440, 0.08, { type: 'triangle', gain: 0.18 });
        tone(660, 0.12, { type: 'triangle', gain: 0.18, at: 0.07 });
        break;
      case 'check':
        tone(520, 0.12, { type: 'sawtooth', gain: 0.08 });
        noise(0.05, 0.12);
        break;
      case 'start':
        tone(392, 0.1, { gain: 0.14 });
        tone(523, 0.16, { gain: 0.14, at: 0.1 });
        break;
      case 'end':
        tone(523, 0.14, { gain: 0.14 });
        tone(392, 0.14, { gain: 0.14, at: 0.14 });
        tone(330, 0.3, { gain: 0.14, at: 0.28 });
        break;
      case 'low':
        tone(880, 0.08, { type: 'square', gain: 0.06 });
        break;
    }
  } catch {}
}

/** pick a sound from a SAN string */
export function sanSound(san) {
  if (!san) return 'move';
  if (san.includes('#') || san.includes('+')) return 'check';
  if (san.includes('=')) return 'promote';
  if (san.startsWith('O-O')) return 'castle';
  if (san.includes('x')) return 'capture';
  return 'move';
}
