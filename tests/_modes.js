
const E = require('../src/engine');
function setup(mode) {
  const g = E.createGame({ seed: 5, mode });
  g.pieces = [];
  E.addPiece(g, 'w', 'k', 4, 0);
  E.addPiece(g, 'b', 'k', 0, 7);
  E.addPiece(g, 'w', 'r', 0, 6);   // ладья бьёт короля по вертикали
  g.turn = 'w';
  return g;
}
// классика: взятия короля нет в списке ходов
let g = setup('classic');
let legal = E.legalMovesFor(g, 'w');
let rookMoves = Object.values(legal).flat().filter(m => m.x === 0 && m.y === 7);
console.log('classic: ходов на клетку короля =', rookMoves.length, '| фигур:', g.pieces.length);
const res = E.applyMove(g, 'w', { x: 0, y: 6 }, { x: 0, y: 7 });
console.log('classic: попытка удара ok =', res.ok, '| чёрный король жив =', !!g.pieces.find(p => p.type === 'k' && p.color === 'b'), '| статус:', g.status);

// убить короля: взятие разрешено и завершает партию
g = setup('kill');
legal = E.legalMovesFor(g, 'w');
rookMoves = Object.values(legal).flat().filter(m => m.x === 0 && m.y === 7);
console.log('kill: ходов на клетку короля =', rookMoves.length);
const r2 = E.applyMove(g, 'w', { x: 0, y: 6 }, { x: 0, y: 7 });
console.log('kill: удар ok =', r2.ok, '| король жив =', !!g.pieces.find(p => p.type === 'k' && p.color === 'b'), '| статус:', g.status, '| победитель:', g.winner, '|', g.endReason);
