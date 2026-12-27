/* Endgame drills, openings and habits. Openings are checked for legality in tests/data.test.js */
const ENDGAMES = [
  { id: 'rr', name: 'Two rooks', fen: '8/8/8/4k3/8/8/8/RR2K3 w - - 0 1', limit: 14, tip: 'Use the rooks like a ladder. One guards a row, the other gives check on the next row. If the king comes close, swing that rook to the far side.' },
  { id: 'q', name: 'King and queen', fen: '8/8/8/3k4/8/8/8/3QK3 w - - 0 1', limit: 20, tip: 'Put the queen a knight move away from the king and copy its steps until it is on the edge. Then bring your king. Watch for stalemate.' },
  { id: 'r', name: 'King and rook', fen: '8/8/8/3k4/8/8/8/R3K3 w - - 0 1', limit: 32, tip: 'Box the king in with the rook, then walk your king up. When the kings face each other, check from the side to push it back a row.' },
  { id: 'p', name: 'King and pawn', fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1', limit: 32, tip: 'Keep your king in front of the pawn. Step aside to the side the enemy king did not choose, then escort the pawn to the last row and mate.' },
  { id: 'bb', name: 'Two bishops', fen: '8/8/8/3k4/8/8/8/2B1KB2 w - - 0 1', limit: 45, tip: 'Side by side, the bishops make a wall the king cannot cross. Shrink the space, bring your king, and finish in a corner.' },
];
const OPENINGS = [
  { id: 'it', name: 'Italian Game', side: 0, idea: 'Quick pieces, early castling, pressure on f7.', moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O',
    why: { 0: 'Takes the centre and opens lines for the bishop and queen.', 2: 'Develops and attacks the e5 pawn.', 4: 'Aims at f7, which only the king protects.', 6: 'Prepares d4 later.', 8: 'Protects e4 and lets the dark bishop out.', 10: 'King safe, rook closer to the centre.' } },
  { id: 'lo', name: 'London System', side: 0, idea: 'The same solid setup against almost anything.', moves: 'd4 d5 Bf4 Nf6 e3 c5 c3 Nc6 Nd2 e6 Ngf3',
    why: { 0: 'Takes the centre. The queen already guards this pawn.', 2: 'Bishop out before e3 shuts it in.', 4: 'Supports d4 and opens the other bishop.', 6: 'Holds the centre against the c5 pawn.', 8: 'Keeps the c3 pawn free and eyes e4.', 10: 'Now e5 is a great square for this knight.' } },
  { id: 'qg', name: "Queen's Gambit", side: 0, idea: 'Offer a side pawn to win the centre.', moves: 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3',
    why: { 0: 'Takes the centre.', 2: 'Attacks d5. If Black takes on c4, you can usually win the pawn back.', 4: 'Adds pressure on d5.', 6: 'Pins the knight that defends d5.', 8: 'Opens the bishop on f1.', 10: 'Develops and gets ready to castle.' } },
  { id: 'e5', name: 'Reply to e4: the Spanish', side: 1, idea: 'Meet e4 with e5 and develop naturally.', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6',
    why: { 1: 'Claims an equal share of the centre.', 3: 'Defends e5 and develops.', 5: 'Asks the bishop to decide.', 7: 'Develops and attacks e4.', 9: 'Gets ready to castle.', 11: 'Now e5 really was under threat, so chase the bishop.', 13: 'Protects e5 for good and frees the light bishop.' } },
  { id: 'ck', name: 'Reply to e4: the Caro-Kann', side: 1, idea: 'Solid, with a good light bishop.', moves: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6',
    why: { 1: 'Prepares d5 with support.', 3: 'Challenges the centre straight away.', 5: 'Releases the tension on your terms.', 7: 'Bishop out with an attack on the knight.', 9: 'Steps away from the attack and stays active.', 11: 'Makes a hole so h5 does not trap the bishop.' } },
  { id: 'd4', name: "Reply to d4: Queen's Gambit Declined", side: 1, idea: 'Hold d5, castle, then strike with c5.', moves: 'd4 d5 c4 e6 Nc3 Nf6 Nf3 Be7 Bf4 O-O e3 c5',
    why: { 1: 'Stops White from playing e4 for free.', 3: 'Holds the d5 pawn.', 5: 'Develops and guards d5 again.', 7: 'Gets ready to castle.', 9: 'King safe first.', 11: 'Now hit back at the centre.' } },
  { id: 'sm', name: "Stop Scholar's Mate", side: 1, idea: 'Beat the early queen attack on f7.', moves: 'e4 e5 Bc4 Nc6 Qh5 g6 Qf3 Nf6',
    why: { 1: 'Takes the centre.', 3: 'Defends e5 before the queen arrives.', 5: 'Blocks the mate on f7 and attacks the queen.', 7: 'Blocks the second threat on f7. You are ahead in development.' } },
];
const HABITS = [
  ['Ask what their last move threatens', 'Look at every check and capture they could play next. Most games below club level are decided here.'],
  ['Look at your own checks, captures and threats', 'In that order. Forcing moves are the easiest to calculate because they leave few replies.'],
  ['Count before you capture', 'Compare attackers and defenders of the square, and what each one is worth: pawn 1, knight and bishop 3, rook 5, queen 9.'],
  ['Check the square you are going to', 'Before letting go, ask whether the piece can be taken for free and what it stopped guarding.'],
  ['No tactic? Improve your worst piece', 'Move the piece that does least. Early on, that means develop and castle.'],
];
const SPECIAL = [
  ['Castling', 'Move your king two squares towards a rook, or straight onto the rook. Neither piece may have moved, nothing can stand between them, and the king can’t be in check, cross an attacked square or land on one.'],
  ['En passant', 'If an enemy pawn jumps two squares and lands beside your pawn, move your pawn diagonally behind it to capture it. You must do it on your very next move.'],
  ['Promotion', 'When your pawn reaches the last row, pick a queen, rook, bishop or knight.'],
];
if (typeof module !== 'undefined' && module.exports) module.exports = { ENDGAMES, OPENINGS, HABITS };
