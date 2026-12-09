/* Проверка: бот при лаве уводит короля к центру */
const E = require('../src/engine');

function dist(g, x, y) {
  return Math.abs(x - Math.floor((g.W - 1) / 2)) + Math.abs(y - Math.floor((g.H - 1) / 2));
}

let survived = 0, tries = 0, zeroMoves = 0;
for (let seed = 1; seed <= 20; seed++) {
  const g = E.createGame({ seed });
  E.setupStandard(g);
  E.startLava(g);
  const bk = g.pieces.find(p => p.type === 'k' && p.color === 'b');
  if (!bk) continue;
  tries++;
  const startDist = dist(g, bk.x, bk.y);
  let guard = 0, kingMoves = 0;
  while (g.status === 'active' && guard++ < 300) {
    const color = g.turn;
    const mv = E.botMove(g, color, 'hard');
    if (!mv) break;
    const p = g.pieces.find(x => x.id === mv.id);
    if (!p) break;
    if (p.type === 'k' && p.color === 'b') kingMoves++;
    const r = E.applyMove(g, color, { x: p.x, y: p.y }, { x: mv.m.x, y: mv.m.y });
    if (!r || !r.ok) break;
  }
  const king = g.pieces.find(p => p.type === 'k' && p.color === 'b');
  if (king) survived++;
  if (kingMoves === 0) zeroMoves++;
  console.log('сид ' + seed + ': d0=' + startDist + ', ходов королём=' + kingMoves +
    ', финал d=' + (king ? dist(g, king.x, king.y) : '-') +
    ', статус=' + g.status + ', пли=' + g.ply);
}
console.log('король выжил в ' + survived + ' из ' + tries + '; партий без хода королём: ' + zeroMoves);
