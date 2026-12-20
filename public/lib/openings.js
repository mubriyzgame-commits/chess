// A compact opening book: [name, SAN moves]. Used for "Debüt" (book) moves
// and the opening name shown in the analysis. Every line is validated by
// test/analysis.test.mjs against chess.js.
const RAW = [
  ['King\'s Pawn Game', 'e4'],
  ['Queen\'s Pawn Game', 'd4'],
  ['English Opening', 'c4'],
  ['Réti Opening', 'Nf3'],
  ['Bird\'s Opening', 'f4'],
  ['Larsen\'s Opening', 'b3'],
  ['King\'s Fianchetto Opening', 'g3'],
  ['Polish Opening', 'b4'],
  ['Grob Opening', 'g4'],

  ['King\'s Knight Opening', 'e4 e5 Nf3'],
  ['Italian Game', 'e4 e5 Nf3 Nc6 Bc4'],
  ['Giuoco Piano', 'e4 e5 Nf3 Nc6 Bc4 Bc5'],
  ['Giuoco Piano: Main Line', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O'],
  ['Evans Gambit', 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4 exd4 O-O'],
  ['Two Knights Defense', 'e4 e5 Nf3 Nc6 Bc4 Nf6'],
  ['Two Knights: Fried Liver Attack', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3+ Ke6 Nc3'],
  ['Two Knights: Traxler Counterattack', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 Bc5 Nxf7 Bxf2+ Kxf2 Nxe4+ Kg1 Qh4'],
  ['Ruy Lopez', 'e4 e5 Nf3 Nc6 Bb5'],
  ['Ruy Lopez: Morphy Defense', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4'],
  ['Ruy Lopez: Closed', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3'],
  ['Ruy Lopez: Exchange Variation', 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O'],
  ['Ruy Lopez: Berlin Defense', 'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4 Nd6 Bxc6 dxc6 dxe5 Nf5 Qxd8+ Kxd8'],
  ['Ruy Lopez: Schliemann', 'e4 e5 Nf3 Nc6 Bb5 f5'],
  ['Scotch Game', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4'],
  ['Scotch Game: Classical', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5 Be3 Qf6 c3 Nge7'],
  ['Scotch Gambit', 'e4 e5 Nf3 Nc6 d4 exd4 Bc4'],
  ['Four Knights Game', 'e4 e5 Nf3 Nc6 Nc3 Nf6'],
  ['Four Knights: Spanish Variation', 'e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5 Bb4 O-O O-O d3 Bxc3 bxc3 d6'],
  ['Three Knights Game', 'e4 e5 Nf3 Nc6 Nc3'],
  ['Petrov\'s Defense', 'e4 e5 Nf3 Nf6'],
  ['Petrov\'s Defense: Classical', 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5 Bd3 Nc6 O-O Be7'],
  ['Philidor Defense', 'e4 e5 Nf3 d6 d4 Nf6 Nc3 Nbd7 Bc4 Be7'],
  ['Latvian Gambit', 'e4 e5 Nf3 f5'],
  ['Elephant Gambit', 'e4 e5 Nf3 d5'],
  ['King\'s Gambit', 'e4 e5 f4'],
  ['King\'s Gambit Accepted', 'e4 e5 f4 exf4 Nf3 g5 h4 g4 Ne5'],
  ['King\'s Gambit Declined', 'e4 e5 f4 Bc5 Nf3 d6 c3 Nf6'],
  ['Vienna Game', 'e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4 Nf3 Be7'],
  ['Bishop\'s Opening', 'e4 e5 Bc4 Nf6 d3 c6 Nf3 d5 Bb3 Bd6'],
  ['Center Game', 'e4 e5 d4 exd4 Qxd4 Nc6 Qe3 Nf6'],
  ['Danish Gambit', 'e4 e5 d4 exd4 c3 dxc3 Bc4 cxb2 Bxb2'],

  ['Sicilian Defense', 'e4 c5'],
  ['Sicilian: Open', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3'],
  ['Sicilian: Najdorf', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6 f3 Be7 Qd2 O-O O-O-O'],
  ['Sicilian: Najdorf, English Attack', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e6 f3 b5 g4'],
  ['Sicilian: Dragon', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 O-O Qd2 Nc6 Bc4'],
  ['Sicilian: Scheveningen', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 e6 Be2 Be7 O-O O-O f4 Nc6'],
  ['Sicilian: Classical', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 d6 Bg5 e6 Qd2 a6 O-O-O'],
  ['Sicilian: Sveshnikov', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5 d6 Bg5 a6 Na3 b5 Nd5'],
  ['Sicilian: Taimanov', 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6 Nc3 Qc7 Be3 a6 Qd2 Nf6 O-O-O'],
  ['Sicilian: Kan', 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 a6 Bd3 Nf6 O-O Qc7'],
  ['Sicilian: Accelerated Dragon', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 Nc3 Bg7 Be3 Nf6 Bc4 O-O Bb3'],
  ['Sicilian: Alapin', 'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6 cxd4 d6 Bc4 Nb6 Bb3 dxe5 Nxe5'],
  ['Sicilian: Closed', 'e4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7 d3 d6 Be3 e6'],
  ['Sicilian: Rossolimo', 'e4 c5 Nf3 Nc6 Bb5 g6 Bxc6 dxc6 d3 Bg7 h3 Nf6 Nc3 Nd7'],
  ['Sicilian: Moscow', 'e4 c5 Nf3 d6 Bb5+ Bd7 Bxd7+ Qxd7 c4 Nc6 Nc3 Nf6 O-O g6 d4 cxd4 Nxd4 Bg7'],
  ['Sicilian: Smith-Morra Gambit', 'e4 c5 d4 cxd4 c3 dxc3 Nxc3 Nc6 Nf3 d6 Bc4 e6 O-O Nf6 Qe2 Be7 Rd1 e5'],
  ['Sicilian: Grand Prix Attack', 'e4 c5 Nc3 Nc6 f4 g6 Nf3 Bg7 Bc4 e6 f5'],

  ['French Defense', 'e4 e6 d4 d5'],
  ['French: Advance', 'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6 a3 Nh6 b4 cxd4 cxd4 Nf5'],
  ['French: Exchange', 'e4 e6 d4 d5 exd5 exd5 Nf3 Nf6 Bd3 Bd6 O-O O-O Bg5 Bg4'],
  ['French: Winawer', 'e4 e6 d4 d5 Nc3 Bb4 e5 c5 a3 Bxc3+ bxc3 Ne7 Qg4 Qc7 Qxg7 Rg8 Qxh7 cxd4 Ne2 Nbc6 f4 Bd7'],
  ['French: Classical', 'e4 e6 d4 d5 Nc3 Nf6 Bg5 Be7 e5 Nfd7 Bxe7 Qxe7 f4 O-O Nf3 c5'],
  ['French: Tarrasch', 'e4 e6 d4 d5 Nd2 Nf6 e5 Nfd7 Bd3 c5 c3 Nc6 Ne2 cxd4 cxd4 f6 exf6 Nxf6 Nf3 Bd6 O-O O-O'],
  ['French: Rubinstein', 'e4 e6 d4 d5 Nc3 dxe4 Nxe4 Nd7 Nf3 Ngf6 Nxf6+ Nxf6 Bd3 c5'],
  ['Caro-Kann Defense', 'e4 c6 d4 d5'],
  ['Caro-Kann: Advance', 'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5 Be3 Nd7 O-O Ne7'],
  ['Caro-Kann: Exchange', 'e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6 c3 Nf6 Bf4 Bg4 Qb3 Qd7 Nd2 e6 Ngf3 Bd6'],
  ['Caro-Kann: Classical', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7 h5 Bh7 Bd3 Bxd3 Qxd3 e6 Bf4 Qa5+ Bd2 Ngf6 O-O-O Be7'],
  ['Caro-Kann: Two Knights', 'e4 c6 Nc3 d5 Nf3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Ne5 Bh7 Bc4 e6 Qe2 Nd7 Nxd7 Kxd7'],
  ['Caro-Kann: Panov Attack', 'e4 c6 d4 d5 exd5 cxd5 c4 Nf6 Nc3 e6 Nf3 Be7 cxd5 Nxd5 Bd3 Nc6 O-O O-O Re1 Bf6'],
  ['Scandinavian Defense', 'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6 Bc4 Bf5 Bd2 e6 Nd5'],
  ['Scandinavian: Modern', 'e4 d5 exd5 Nf6 d4 Nxd5 Nf3 g6 Be2 Bg7 O-O O-O c4 Nb6'],
  ['Pirc Defense', 'e4 d6 d4 Nf6 Nc3 g6 Nf3 Bg7 Be2 O-O O-O c6 a4'],
  ['Pirc: Austrian Attack', 'e4 d6 d4 Nf6 Nc3 g6 f4 Bg7 Nf3 O-O Bd3 Na6'],
  ['Modern Defense', 'e4 g6 d4 Bg7 Nc3 d6 Nf3 a6 a4 b6 Be2 Nf6'],
  ['Alekhine\'s Defense', 'e4 Nf6 e5 Nd5 d4 d6 Nf3 Bg4 Be2 e6 O-O Be7 h3 Bh5 c4 Nb6'],
  ['Nimzowitsch Defense', 'e4 Nc6 Nf3 d6 d4 Nf6 Nc3 Bg4 Be3 e6'],
  ['Owen\'s Defense', 'e4 b6 d4 Bb7 Bd3 Nf6 Qe2 e6 Nf3 c5'],
  ['St. George Defense', 'e4 a6 d4 b5 Nf3 Bb7 Bd3 Nf6 Qe2 e6'],

  ['Queen\'s Gambit', 'd4 d5 c4'],
  ['Queen\'s Gambit Declined', 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6 Bd3 Bb7 O-O Nbd7'],
  ['QGD: Exchange', 'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 c6 e3 Bf5 Qf3 Bg6 Bxf6 Qxf6 Qxf6 gxf6'],
  ['QGD: Tarrasch Defense', 'd4 d5 c4 e6 Nc3 c5 cxd5 exd5 Nf3 Nc6 g3 Nf6 Bg2 Be7 O-O O-O Bg5 cxd4 Nxd4 h6 Be3 Re8'],
  ['QGD: Semi-Slav', 'd4 d5 c4 c6 Nf3 Nf6 Nc3 e6 e3 Nbd7 Bd3 dxc4 Bxc4 b5 Bd3 a6 e4 c5 e5 cxd4 Nxb5 axb5 exf6 gxf6 O-O Bb7'],
  ['QGD: Orthodox', 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 Nbd7 Rc1 c6 Bd3 dxc4 Bxc4 Nd5 Bxe7 Qxe7 O-O Nxc3 Rxc3 e5'],
  ['Queen\'s Gambit Accepted', 'd4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5 O-O a6 Bb3 Nc6 Qe2 b5 Rd1 Qc7'],
  ['Slav Defense', 'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5 e3 e6 Bxc4 Bb4 O-O Nbd7 Qe2 Bg6'],
  ['Slav: Exchange', 'd4 d5 c4 c6 cxd5 cxd5 Nc3 Nf6 Nf3 Nc6 Bf4 Bf5 e3 e6 Qb3 Bb4 Bb5 O-O'],
  ['London System', 'd4 d5 Bf4 Nf6 e3 e6 Nf3 c5 c3 Nc6 Nbd2 Bd6 Bg3 O-O Bd3 b6'],
  ['London System (vs. Indian)', 'd4 Nf6 Nf3 e6 Bf4 c5 e3 Nc6 Nbd2 Qb6 c3 d5 Bd3 Bd6 Bg3 O-O'],
  ['Colle System', 'd4 d5 Nf3 Nf6 e3 e6 Bd3 c5 b3 Nc6 O-O Bd6 Bb2 O-O Nbd2 b6'],
  ['Torre Attack', 'd4 Nf6 Nf3 e6 Bg5 c5 e3 Qb6 Qc1 Nc6 c3 d6 Nbd2 h6 Bh4 g5 Bg3'],
  ['Trompowsky Attack', 'd4 Nf6 Bg5 Ne4 Bf4 c5 f3 Qa5+ c3 Nf6 d5 Qb6 Qc2 d6 e4'],
  ['Catalan Opening', 'd4 Nf6 c4 e6 g3 d5 Bg2 Be7 Nf3 O-O O-O dxc4 Qc2 a6 Qxc4 b5 Qc2 Bb7 Bd2 Be4 Qc1'],
  ['King\'s Indian Defense', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7'],
  ['King\'s Indian: Sämisch', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f3 O-O Be3 e5 d5 Nh5 Qd2 f5 O-O-O Nd7'],
  ['King\'s Indian: Fianchetto', 'd4 Nf6 c4 g6 g3 Bg7 Bg2 O-O Nc3 d6 Nf3 Nbd7 O-O e5 e4 c6 h3 Qb6'],
  ['Grünfeld Defense', 'd4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7 Nf3 c5 Be3 Qa5 Qd2 O-O Rc1'],
  ['Grünfeld: Russian System', 'd4 Nf6 c4 g6 Nc3 d5 Nf3 Bg7 Qb3 dxc4 Qxc4 O-O e4 Bg4 Be3 Nfd7 Qb3 Nb6 Rd1 Nc6'],
  ['Nimzo-Indian Defense', 'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3 c5 O-O Nc6 a3 Bxc3 bxc3 dxc4 Bxc4 Qc7'],
  ['Nimzo-Indian: Classical', 'd4 Nf6 c4 e6 Nc3 Bb4 Qc2 O-O a3 Bxc3+ Qxc3 b6 Bg5 Bb7 e3 d6 f3 Nbd7 Ne2 c5'],
  ['Queen\'s Indian Defense', 'd4 Nf6 c4 e6 Nf3 b6 g3 Bb7 Bg2 Be7 O-O O-O Nc3 Ne4 Qc2 Nxc3 Qxc3 c5 Rd1 Qc8'],
  ['Bogo-Indian Defense', 'd4 Nf6 c4 e6 Nf3 Bb4+ Bd2 Qe7 g3 Nc6 Nc3 Bxc3 Bxc3 Ne4 Rc1 O-O Bg2 d6'],
  ['Benoni Defense', 'd4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6 e4 g6 Nf3 Bg7 Be2 O-O O-O Re8 Nd2 Na6'],
  ['Benko Gambit', 'd4 Nf6 c4 c5 d5 b5 cxb5 a6 bxa6 Bxa6 Nc3 d6 e4 Bxf1 Kxf1 g6 g3 Bg7 Kg2 O-O Nf3'],
  ['Budapest Gambit', 'd4 Nf6 c4 e5 dxe5 Ng4 Bf4 Nc6 Nf3 Bb4+ Nbd2 Qe7 a3 Ngxe5 axb4 Nxf3+ Nxf3 Qxb4+ Qd2 Qxd2+ Nxd2 d6'],
  ['Dutch Defense', 'd4 f5 g3 Nf6 Bg2 e6 Nf3 Be7 O-O O-O c4 d6 Nc3 Qe8'],
  ['Dutch: Stonewall', 'd4 f5 c4 Nf6 g3 e6 Bg2 Be7 Nf3 O-O O-O d5 b3 c6 Ba3 Bxa3 Nxa3 Qe8'],
  ['Dutch: Leningrad', 'd4 f5 g3 Nf6 Bg2 g6 Nf3 Bg7 O-O O-O c4 d6 Nc3 Nc6 d5 Na5 Nd2 c5'],
  ['Old Indian Defense', 'd4 Nf6 c4 d6 Nc3 Nbd7 e4 e5 Nf3 Be7 Be2 c6 O-O O-O'],
  ['Englund Gambit', 'd4 e5 dxe5 Nc6 Nf3 Qe7 Bf4 Qb4+ Bd2 Qxb2 Bc3 Bb4 Qd2 Bxc3 Nxc3 Qb4'],
  ['Albin Countergambit', 'd4 d5 c4 e5 dxe5 d4 Nf3 Nc6 g3 Be6 Nbd2 Qd7 Bg2 O-O-O O-O Nge7'],

  ['English: Reversed Sicilian', 'c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5 Bg2 Nb6 O-O Be7 d3 O-O'],
  ['English: Symmetrical', 'c4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7 Nf3 e6 O-O Nge7 d3 O-O Rb1 d5'],
  ['English: Four Knights', 'c4 e5 Nc3 Nf6 Nf3 Nc6 e3 Bb4 Qc2 Bxc3 Qxc3 Qe7 a3 d6 b4 a5 b5 Nb8'],
  ['English: Anglo-Indian', 'c4 Nf6 Nc3 e6 e4 d5 e5 d4 exf6 dxc3 bxc3 Qxf6 d4 c5 Nf3 Nc6 Be3 cxd4 cxd4 Bb4+'],
  ['Réti: King\'s Indian Attack', 'Nf3 d5 g3 Nf6 Bg2 c6 O-O Bg4 d3 Nbd7 Nbd2 e5 e4 Bd6 h3 Bh5 Qe1 O-O'],
  ['Réti Opening', 'Nf3 d5 c4 e6 g3 Nf6 Bg2 Be7 O-O O-O b3 c5 Bb2 Nc6 e3 b6 Nc3 Bb7'],
  ['Zukertort Opening', 'Nf3 Nf6 c4 g6 Nc3 Bg7 e4 O-O d4 d6 Be2 e5 O-O Nc6 d5 Ne7'],
  ['King\'s Indian Attack', 'Nf3 d5 g3 c5 Bg2 Nc6 O-O e5 d3 Nf6 Nbd2 Be7 e4 O-O Re1 dxe4 dxe4 Qc7'],
  ['Bird\'s: From\'s Gambit', 'f4 e5 fxe5 d6 exd6 Bxd6 Nf3 g5 d4 g4 Ne5 Bxe5 dxe5 Qxd1+ Kxd1 Nc6'],
  ['Larsen\'s: Modern', 'b3 e5 Bb2 Nc6 e3 d5 Bb5 Bd6 f4 Qh4+ g3 Qe7 Nf3 f6 Bxc6+ bxc6 O-O Nh6 Ne5'],
];

const norm = (s) => s.trim().split(/\s+/);

export const OPENINGS = RAW.map(([name, moves]) => ({ name, moves: norm(moves) }));

// prefix tree for O(depth) lookups
const root = { kids: new Map(), name: null };
for (const o of OPENINGS) {
  let n = root;
  for (const m of o.moves) {
    if (!n.kids.has(m)) n.kids.set(m, { kids: new Map(), name: null });
    n = n.kids.get(m);
  }
  n.name = o.name; // later (more specific) entries win only on identical lines
}

/**
 * @param {string[]} sans  full move list of the game
 * @returns {{bookPlies:number, name:string|null, namePly:number}}
 *   bookPlies: number of leading plies that are still "theory"
 *   name: the most specific opening name reached while in book
 *   namePly: ply index (0-based) of the move at which `name` was reached
 */
export function lookupOpening(sans) {
  let n = root;
  let name = null;
  let namePly = -1;
  let i = 0;
  for (; i < sans.length; i++) {
    const nx = n.kids.get(sans[i]);
    if (!nx) break;
    n = nx;
    if (n.name) {
      name = n.name;
      namePly = i;
    }
  }
  return { bookPlies: i, name, namePly };
}
