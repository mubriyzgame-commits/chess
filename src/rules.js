// Server-side helpers that chess.js does not provide.

/**
 * Can `color` still deliver checkmate with the pieces it has?
 * Used when the opponent's flag falls: if the side that did NOT run out of
 * time has no mating material, the game is drawn instead of won.
 */
export function hasMatingMaterial(chess, color) {
  let minors = 0;
  for (const row of chess.board()) {
    for (const sq of row) {
      if (!sq || sq.color !== color) continue;
      if (sq.type === 'p' || sq.type === 'r' || sq.type === 'q') return true;
      if (sq.type === 'b' || sq.type === 'n') minors++;
    }
  }
  return minors >= 2;
}

export function cleanName(v, fallback = 'Oyunçu') {
  if (typeof v !== 'string') return fallback;
  const s = v.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 20);
  return s || fallback;
}

export function clampInt(v, min, max, dflt) {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n)) return dflt;
  return Math.min(max, Math.max(min, n));
}
