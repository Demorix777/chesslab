
const E = require('../src/engine');

// 1) на лаву нельзя встать и через неё нельзя проехать
let g = E.createGame({ seed: 91 });
g.pieces = [];
E.addPiece(g, 'w', 'k', 7, 7); E.addPiece(g, 'b', 'k', 0, 0);
E.addPiece(g, 'w', 'r', 0, 4);
g.turn = 'w';
g.lava = new Set(['0,3', '1,3']);
const mv = E.legalMovesFor(g, 'w');
const rookMoves = Object.values(mv).flat();
console.log('1) ладья может встать на 0,3:', rookMoves.some(m => m.x === 0 && m.y === 3),
            '| перепрыгнуть на 0,2:', rookMoves.some(m => m.x === 0 && m.y === 2));

// 2) лава съедает всё, кроме центра
g = E.createGame({ seed: 92 });
g.pieces = [];
E.addPiece(g, 'w', 'k', 3, 3);      // сразу в центре
E.addPiece(g, 'b', 'r', 0, 0);
g.turn = 'w';
E.startLava(g);
for (let i = 1; i <= 40; i++) { g.ply = i; E.tick(g); if (g.status !== 'active') break; }
console.log('2) лавы клеток:', g.lava.size, 'из', g.W * g.H, '| центр свободен:', !g.lava.has('3,3'),
            '| король в центре жив:', !!E.findKing(g, 'w'), '| статус:', g.status, '|', g.endReason || '—');

// 3) король сгорел — проигрыш
g = E.createGame({ seed: 93 });
g.pieces = [];
E.addPiece(g, 'w', 'k', 0, 7); E.addPiece(g, 'b', 'k', 3, 3);
g.turn = 'w';
E.startLava(g);          // угол 0,7 сразу под лавой
E.checkEnd(g);
console.log('3) король в углу:', g.status, '| победитель:', g.winner, '|', g.endReason);

// 4) оба короля сгорели — ничья
g = E.createGame({ seed: 94 });
g.pieces = [];
E.addPiece(g, 'w', 'k', 0, 0); E.addPiece(g, 'b', 'k', 7, 7);
g.turn = 'w';
E.startLava(g);
E.checkEnd(g);
console.log('4) оба в углах:', g.status, '| победитель:', g.winner, '|', g.endReason);
