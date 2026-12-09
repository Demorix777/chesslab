
const E=require('../src/engine');
const g=E.createGame({seed:5}); E.setupStandard(g);
g.rules.doubleMove = true;
const seq=[['w',4,1,4,3],['w',3,1,3,3],['w',5,1,5,3],['w',6,1,6,3],['w',0,1,0,3]];
for (let i=0;i<5 && g.status==='active';i++){
  const [c,fx,fy,tx,ty]=seq[i];
  if (g.turn!==c) break;
  const r=E.applyMove(g,c,{x:fx,y:fy},{x:tx,y:ty});
  console.log('ход', i+1, '| ok:', r.ok, '| turn после:', g.turn, '| extraTurns:', g.extraTurns, '| extraUsed:', !!g.extraUsed);
  if (g.turn!=='w') break;
}
