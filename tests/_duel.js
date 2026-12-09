
const E=require('../src/engine');
const g=E.createGame({seed:31}); E.setupStandard(g);
const before=g.pieces.length;
E.startDuel(g);
console.log('на доске было', before, '| стало', g.pieces.length, '| дуэль:', !!g.duel, '| total(мс):', g.duel.total, '| done:', g.duel.done);
console.log('участники:', g.duel.a.color, g.duel.b.color, '| на доске их нет:', !g.pieces.find(p=>p.id===g.duel.a.id));
g.duel.until = Date.now() - 1;
E.tick(g);
console.log('после выстрела: done=', g.duel.done, '| победитель:', g.duel.result && g.duel.result.winnerColor, '| вернулся на доску:', !!g.pieces.find(p=>p.id===g.duel.a.id || p.id===g.duel.b.id));
console.log('пешек w/b:', g.pieces.filter(p=>p.type==='p'&&p.color==='w').length, g.pieces.filter(p=>p.type==='p'&&p.color==='b').length);
console.log('лог:', g.log.slice(-2).map(l=>l.text).join(' / '));
