
const E = require('../src/engine');

// 1) пат
let g = E.createGame({seed:1});
g.pieces = [];
E.addPiece(g,'b','k',0,7); E.addPiece(g,'w','k',2,5); E.addPiece(g,'w','q',1,5);
g.turn='b'; E.checkEnd(g);
console.log('пат:', g.status, g.endReason);

// 2) превращение: белая пешка на a7 -> a8
g = E.createGame({seed:2});
g.pieces = [];
E.addPiece(g,'w','k',4,0); E.addPiece(g,'b','k',4,7);
const pawn = E.addPiece(g,'w','p',0,6);
g.turn='w';
const res = E.applyMove(g,'w',{x:0,y:6},{x:0,y:7});
console.log('ход:', res.ok, '| ждёт выбора:', !!g.promotion, '| ход всё ещё:', g.turn, '| тип пешки:', pawn.type);
const r2 = E.completePromotion(g,'n');
console.log('выбрали коня:', r2.ok, '| тип:', pawn.type, '| ход перешёл:', g.turn, '| статус:', g.status);

// 3) повторение позиции
g = E.createGame({seed:3});
g.pieces = [];
E.addPiece(g,'w','k',4,0); E.addPiece(g,'b','k',4,7); E.addPiece(g,'w','r',0,1); E.addPiece(g,'b','r',7,6);
g.turn='w';
for (let i=0;i<4;i++) {
  E.applyMove(g,'w',{x:0,y:1},{x:0,y:2});
  if (g.status!=='active') break;
  E.applyMove(g,'b',{x:7,y:6},{x:7,y:5});
  if (g.status!=='active') break;
  E.applyMove(g,'w',{x:0,y:2},{x:0,y:1});
  if (g.status!=='active') break;
  E.applyMove(g,'b',{x:7,y:5},{x:7,y:6});
  if (g.status!=='active') break;
}
console.log('повторение:', g.status, g.endReason);

// 4) уровни бота
const levels = ['easy','normal','hard','master','magnus'];
for (const lv of levels) {
  const gg = E.createGame({seed: 42});
  const t0 = Date.now();
  let mv = null;
  for (let i=0;i<20;i++) mv = E.botMove(gg, gg.turn, lv);
  console.log(lv, '| ход:', !!mv, '| 20 расчётов:', Date.now()-t0, 'мс');
}
