
const E = require('../src/engine');

// 1) побег: дошёл до края — ещё не победа; пересёк границу — победа
let g = E.createGame({ seed: 41 });
g.pieces = [];
E.addPiece(g, 'w', 'k', 0, 7);   // уже на краю
E.addPiece(g, 'b', 'k', 7, 0);
E.addPiece(g, 'w', 'r', 4, 4);
g.turn = 'b';
E.checkEnd(g);
console.log('король на краю, но не сбежал:', g.status === 'active' ? 'партия идёт (ок)' : 'ОШИБКА: ' + g.status);

g.escapeRule = true;
const ok = E.escapeKing(g, 'w');
console.log('пересёк границу: ok =', ok, '| статус:', g.status, '| победитель:', g.winner, '|', g.endReason);

// 2) во время побега короля можно съесть
g = E.createGame({ seed: 42 });
g.pieces = [];
E.addPiece(g, 'w', 'k', 4, 1);
E.addPiece(g, 'b', 'r', 4, 7);
E.addPiece(g, 'w', 'r', 0, 0);
g.turn = 'b';
const before = E.legalMovesFor(g, 'b');
let canTakeKing = Object.values(before).flat().some(m => m.x === 4 && m.y === 1);
console.log('без побега ладья бьёт короля:', canTakeKing);
g.escapeRule = true;
const after = E.legalMovesFor(g, 'b');
canTakeKing = Object.values(after).flat().some(m => m.x === 4 && m.y === 1);
console.log('во время побега ладья бьёт короля:', canTakeKing);

// 3) дуэль королей: клик решает
g = E.createGame({ seed: 43 });
g.pieces = [];
E.addPiece(g, 'w', 'k', 4, 4); E.addPiece(g, 'b', 'k', 4, 7);
g.turn = 'w';
E.startKingDuel(g, 'тест');
console.log('дуэль создана:', !!g.kduel, '| окно (мс):', g.kduel.total);
E.resolveKingDuel(g, 'w');
console.log('после клика белых: статус', g.status, '| победитель', g.winner, '|', g.endReason, '| король чёрных жив:', !!E.findKing(g, 'b'));

// 4) пат при двух королях: 35% дуэль
let duels = 0, pats = 0;
for (let i = 0; i < 400; i++) {
  const gg = E.createGame({ seed: 1000 + i });
  gg.pieces = [];
  E.addPiece(gg, 'b', 'k', 0, 7);
  E.addPiece(gg, 'w', 'k', 7, 0);
  gg.turn = 'b';
  [[1, 6], [0, 6], [1, 7]].forEach(([x, y]) => gg.blocked.push({ x, y, until: Infinity, kind: 'rock', label: 'x' }));
  E.checkEnd(gg);
  if (gg.kduel) duels++;
  else if (gg.status === 'finished' && gg.endReason === 'Пат') pats++;
}
console.log('патовые позиции: дуэль', duels, '/ пат', pats, '=> доля дуэлей', (100 * duels / (duels + pats)).toFixed(0) + '%');
