// Two built-in repertoires (Chessbook exports), so the drill can be tried
// without importing anything. Parsed on demand, not at load.

import type { Side } from './types';

export interface Starter {
  /** Stable, so starting the same one twice reuses its saved copy. */
  id: string;
  name: string;
  side: Side;
  /** Its line count, for the list (a test keeps it in step with the PGN). */
  lines: number;
  pgn: string;
}

const WHITE_GAMBITS = `[Event "White_tb Aggressive"]
[Site "chessbook.com"]
[Round "N/A"]
[White "trbarron"]
[Black "N/A"]
[Result "*"]

1. e4 e5 (1... c5 {Smith-Morra Gambit - kept intact} 2. d4 cxd4 (2... e6 3. Nf3 cxd4 4. c3) 3. c3 dxc3 (3... Nc6 4. cxd4 d5 5. exd5 Qxd5 6. Nf3) (3... d5 4. exd5 Qxd5 5. cxd4) (3... Nf6 4. e5 Nd5 5. Nf3) 4. Nxc3 Nc6 5. Nf3 d6 6. Bc4 e6 7. O-O Nf6 8. Qe2) (1... e6 {French - Milner-Barry Gambit} 2. d4 d5 (2... c5 3. Nf3 cxd4 4. c3 {Transposes to Smith-Morra}) 3. e5 c5 4. c3 Nc6 (4... Qb6 5. Nf3 Nc6 6. Bd3 cxd4 7. cxd4 Nxd4 8. Nxd4 Qxd4 9. Bb5+) 5. Nf3 Qb6 (5... Bd7 6. Bd3 cxd4 7. cxd4 Qb6 8. O-O Nxd4 9. Nxd4 Qxd4 10. Nc3) 6. Bd3 cxd4 7. cxd4 Nxd4 (7... Bd7 8. O-O Nxd4 9. Nxd4 Qxd4 10. Nc3 Qxe5 11. Re1 Qd6 12. Nb5 {Massive attack for the pawns}) 8. Nxd4 Qxd4 9. Bb5+ {Wins the Black queen!}) (1... c6 {Caro-Kann - Fantasy Variation} 2. d4 d5 3. f3 dxe4 (3... e6 4. Nc3 Nf6 (4... Bb4 5. Bf4 dxe4 6. fxe4 Nf6 7. Qd3) 5. e5 Nfd7 6. f4 c5 7. Nf3) (3... g6 4. Nc3 Bg7 5. Be3) (3... Nf6 4. e5 Nfd7 5. f4 e6 6. Nf3) 4. fxe4 e5 5. Nf3 exd4 (5... Bg4 6. Bc4 Nd7 (6... Bxf3 7. Qxf3 Nf6 8. dxe5 Qa5+ 9. Nc3 Qxe5 10. Bf4) 7. O-O) (5... Be6 6. c3) 6. Bc4 Bb4+ (6... Nf6 7. O-O Bc5 8. Ng5 O-O 9. Nxf7 Rxf7 10. Bxf7+ Kxf7 11. e5) 7. c3 dxc3 8. Bxf7+ Kxf7 9. Qxd8 {Wins the queen!}) (1... d5 {Scandinavian - Leonhardt Gambit} 2. exd5 Qxd5 (2... Nf6 3. Nf3 Nxd5 4. d4) 3. Nc3 Qa5 (3... Qd8 4. d4) (3... Qe6+ 4. Be2) 4. b4 Qxb4 5. Rb1 Qd6 6. Nf3) (1... d6 {Pirc / Modern - 150 Attack} 2. d4 Nf6 (2... g6 3. Nc3 Bg7 4. Be3 Nf6 5. Qd2) (2... e5 3. Nf3 exd4 4. Nxd4 Nf6 5. Nc3) 3. Nc3 g6 4. Be3 Bg7 5. Qd2 O-O 6. Bh6 {Trade dark-squared bishops and launch h4-h5}) (1... g6 {Modern - 150 Attack} 2. d4 Bg7 3. Nc3 d6 4. Be3 Nf6 5. Qd2 O-O 6. Bh6) (1... Nc6 2. Nf3 e5 3. d4 exd4 4. Bc4 {Transposes to Scotch Gambit}) 2. Nf3 Nc6 (2... Nf6 {Petroff - Boden-Kieseritzky Gambit} 3. Bc4 Nxe4 (3... Nc6 4. d4 exd4 {Transposes to Scotch Gambit}) 4. Nc3 Nxc3 (4... Nc6 5. Nxe4 d5 6. Bd3 dxe4 7. Bxe4) 5. dxc3 d6 (5... f6 6. Nh4 g6 7. f4) (5... Be7 6. Nxe5 O-O 7. Qh5) 6. Nxe5 dxe5 7. Bxf7+ Kxf7 8. Qxd8 {Wins the queen!}) (2... d6 {Philidor - keep queens on} 3. d4 exd4 (3... Nd7 4. Bc4 Be7 5. dxe5 dxe5 6. Qd5 {Threatens Qxf7#}) (3... Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 {Threatens Qxf7#}) (3... Nf6 4. Nc3 exd4 5. Nxd4) 4. Nxd4 Nf6 5. Nc3) (2... Bc5 3. Nxe5) 3. d4 exd4 (3... d6 4. Bc4 {Keep queens on and pressure f7}) (3... Nf6 4. dxe5 Nxe4 5. Bc4) (3... f6 4. dxe5) 4. Bc4 {Scotch Gambit - kept intact} Bc5 (4... Nf6 5. e5 d5 (5... Ng4 6. O-O) (5... Ne4 6. O-O) 6. Bb5 Ne4 7. Nxd4 Bd7 8. Bxc6 bxc6 9. O-O) (4... Bb4+ 5. c3 dxc3 6. bxc3 Bc5 (6... Ba5 7. O-O) 7. Bxf7+ Kxf7 8. Qd5+ Kf8 9. Qxc5+) (4... d6 5. c3 dxc3 6. Nxc3) (4... h6 5. c3 dxc3 6. Nxc3 Bb4 7. O-O) 5. c3 dxc3 (5... Nf6 6. e5 d5 7. Bb5 Ne4 8. cxd4 Bb6 9. Nc3) (5... d6 6. cxd4 Bb6 7. O-O) 6. Bxf7+ Kxf7 7. Qd5+ Ke8 (7... Kf8 8. Qxc5+) 8. Qh5+ g6 9. Qxc5 *
`;

const BLACK_TRAPS = `[Event "Black_tb Traps"]
[Site "chessbook.com"]
[Round "N/A"]
[White "N/A"]
[Black "trbarron"]
[Result "*"]

1. e4 (1. d4 {Benko Gambit + Anti-London} Nf6 2. c4 (2. Bf4 {Anti-London} c5 3. e3 (3. d5 Qb6 4. Nc3 Qxb2 5. Bd2 Qb6) (3. c3 cxd4 4. cxd4 Qb6 5. Qb3 Qxb3 6. axb3 Nc6) 3... Qb6 4. Nc3 (4. b3 cxd4 5. exd4 Nd5 6. Bg3 e6) (4. Qc1 cxd4 5. exd4 Qxd4) 4... Qxb2 5. Nb5 Na6 {Punishes passive London play}) (2. Nc3 {Jobava / Veresov} d5 3. Bf4 c5 4. e3 cxd4 5. exd4 a6 {Stops Nb5 and grabs active play}) (2. Nf3 c5 3. d5 (3. e3 cxd4 4. exd4 d5) 3... b5 {Benko structure}) 2... c5 3. d5 b5 {Benko Gambit - Black's Smith-Morra} 4. cxb5 (4. Nf3 g6 5. cxb5 a6) (4. Qc2 bxc4 5. e4 d6 6. Bxc4 g6) 4... a6 5. bxa6 (5. b6 Qxb6 6. Nc3 d6 7. e4 g6) (5. Nc3 axb5 6. Nxb5 Ba6 7. Nc3 d6) 5... g6 6. Nc3 Bxa6 7. e4 (7. Nf3 d6 8. g3 Bg7 9. Bg2 O-O) 7... Bxf1 8. Kxf1 d6 {White lost castling; Black owns the a- and b-files}) (1. c4 {Reversed Sicilian} e5 2. Nc3 Nf6 3. Nf3 Nc6) (1. Nf3 Nf6 2. d4 (2. c4 g6 3. Nc3 Bg7) 2... c5) (1. e3 e5) (1. g3 e5) 1... e5 2. Nf3 (2. Nc3 {Vienna - crush the Vienna Gambit} Nf6 3. f4 (3. Bc4 Nxe4 4. Nxe4 d5 5. Bxd5 Qxd5 {Center fork trick!}) (3. Nf3 Nc6) 3... d5 4. fxe5 Nxe4 5. Nf3 Bc5) (2. Bc4 {Bishop's Opening} Nf6 3. d3 (3. Nf3 Nxe4 4. Nc3 Nxc3 5. dxc3 f6 {Defends e5 cleanly}) (3. Nc3 Nxe4 4. Nxe4 d5) 3... c6 4. Nf3 d5) (2. f4 {King's Gambit - Falkbeer Countergambit} d5 3. exd5 e4 4. d3 Nf6) (2. d4 {Center / Danish} exd4 3. Qxd4 (3. c3 dxc3 4. Bc4 cxb2 5. Bxb2 d5 6. Bxd5 Nf6) 3... Nc6) 2... Nf6 {Petroff -> Stafford Gambit} 3. Nxe5 (3. Bc4 Nxe4 4. Nc3 (4. Nxe5 d5 5. Bb3 Qg5 {Hits e5 and g2}) 4... Nxc3 5. dxc3 f6) (3. Nc3 Nc6) (3. d4 Nxe4 4. Bd3 d5 5. Nxe5 Nd7) 3... Nc6 {Stafford Gambit!} 4. Nxc6 (4. Nf3 Nxe4 5. d4 d5 6. Bd3 Bg4) (4. d4 Nxe5 5. dxe5 Nxe4 6. Bc4 Qh4 7. O-O Bc5 {Attack on f2}) 4... dxc6 5. d3 (5. Nc3 Bc5 6. Bc4 (6. Be2 h5 7. O-O Ng4 8. h3 Qd6 9. hxg4 hxg4 {Mating down the h-file}) (6. h3 Qd4 7. Qe2 Be6) 6... Ng4 7. O-O Qh4 8. h3 Nxf2 {Destroys f2!}) (5. e5 Ne4 6. d3 (6. d4 Qh4 7. Be3 Bg4 8. Be2 Bxe2 9. Qxe2 O-O-O) 6... Bc5 7. dxe4 Bxf2+ 8. Ke2 Bg4+ {Wins the White queen!}) (5. f3 Nh5 6. g3 Bd6 {Threatens Qh4 and Nxg3}) 5... Bc5 6. Bg5 (6. Be2 h5 7. O-O (7. Bg5 Qd4 8. O-O Ng4 {Hits f2 and b2}) 7... Ng4 8. h3 Qd6 9. hxg4 hxg4 {Crushing h-file attack}) (6. Be3 Bxe3 7. fxe3 Ng4 8. Qf3 Qg5 {Targets e3}) (6. h3 Bxf2+ 7. Kxf2 Nxe4+ {Opens the d-file to win the queen if 8. dxe4!}) 6... Nxe4 7. Bxd8 (7. dxe4 Qxg5 {Free pawn and huge lead in development}) 7... Bxf2+ 8. Ke2 Bg4# {Oh no my queen - checkmate!} *
`;

export const STARTERS: Starter[] = [
  {
    id: 'starter-white-gambits',
    name: 'White: Scotch & Smith-Morra gambits',
    side: 'white',
    lines: 71,
    pgn: WHITE_GAMBITS,
  },
  { id: 'starter-black-traps', name: 'Black: Stafford & Benko gambits', side: 'black', lines: 48, pgn: BLACK_TRAPS },
];
