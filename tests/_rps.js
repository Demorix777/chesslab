
const E = require('../src/engine');
function setup() {
  const g = E.createGame({ seed: 77 });
  g.pieces = [];
  E.addPiece(g, 'w', 'k', 7, 7); E.addPiece(g, 'b', 'k', 0, 0);
  E.addPiece(g, 'w', 'p', 3, 3);
  E.addPiece(g, 'b', 'p', 4, 4);   // по диагонали — легальное взятие
  g.turn = 'w';
  g.rules.rps = true;
  g.rng = () => 0.05;              // бот всегда «камень»
  return g;
}
const bot = () => {};

let g = setup();
let r = E.applyMove(g, 'w', { x: 3, y: 3 }, { x: 4, y: 4 });
console.log('1) pending:', r.pending, '| rps:', !!g.rps, '| ладья... фигур:', g.pieces.length);
E.resolveRps(g, 'paper');
console.log('   бумага vs камень → чёрных пешек:', g.pieces.filter(p => p.type === 'p' && p.color === 'b').length, '|', g.log.slice(-2).map(l => l.text).join(' / '));

g = setup();
E.applyMove(g, 'w', { x: 3, y: 3 }, { x: 4, y: 4 });
E.resolveRps(g, 'scissors');
console.log('2) ножницы vs камень → белых пешек:', g.pieces.filter(p => p.type === 'p' && p.color === 'w').length, '|', g.log.slice(-1)[0].text);

g = setup();
E.applyMove(g, 'w', { x: 3, y: 3 }, { x: 4, y: 4 });
E.resolveRps(g, null);
console.log('3) таймаут → белых пешек:', g.pieces.filter(p => p.type === 'p' && p.color === 'w').length, '|', g.log.slice(-1)[0].text);

g = setup();
E.applyMove(g, 'w', { x: 3, y: 3 }, { x: 4, y: 4 });
E.resolveRps(g, 'rock');
const wp = g.pieces.find(p => p.type === 'p' && p.color === 'w');
console.log('4) ничья → белая пешка на', wp.x + ',' + wp.y, '| ход:', g.turn, '|', g.log.slice(-1)[0].text);

// 5) без правила КНБ взятие мгновенное
const g2 = E.createGame({ seed: 78 });
g2.pieces = []; E.addPiece(g2,'w','k',7,7); E.addPiece(g2,'b','k',0,0);
E.addPiece(g2,'w','p',3,3); E.addPiece(g2,'b','p',4,4); g2.turn='w';
const r2 = E.applyMove(g2,'w',{x:3,y:3},{x:4,y:4});
console.log('5) без КНБ: pending', r2.pending, '| чёрных пешек:', g2.pieces.filter(p=>p.type==='p'&&p.color==='b').length);
