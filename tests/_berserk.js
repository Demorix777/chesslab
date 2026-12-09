
const E=require('../src/engine');
// ферзь подряд рубит три пешки при берсерке — ход должен уйти после второй
const g=E.createGame({seed:9}); g.pieces=[];
E.addPiece(g,'w','k',7,7); E.addPiece(g,'b','k',0,0);
E.addPiece(g,'w','q',1,1); E.addPiece(g,'b','p',2,2); E.addPiece(g,'b','p',3,3); E.addPiece(g,'b','p',4,4);
g.turn='w'; g.rules.berserk = true;
const moves=[[1,1,2,2],[2,2,3,3],[3,3,4,4]];
for (const [fx,fy,tx,ty] of moves) {
  if (g.turn!=='w') { console.log('ход ушёл к', g.turn, '— дальше не двигаем'); break; }
  const r=E.applyMove(g,'w',{x:fx,y:fy},{x:tx,y:ty});
  console.log('рубка', tx+','+ty, '| ok:', r.ok, '| turn:', g.turn, '| extraTurns:', g.extraTurns, '| berserkUsed:', !!g.berserkUsed);
}
console.log('пешек чёрных осталось:', g.pieces.filter(p=>p.type==='p'&&p.color==='b').length);
