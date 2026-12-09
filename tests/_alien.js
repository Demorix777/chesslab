'use strict';
/* Секретка «Alien Gambit»: движок запоминает коня, который сам пришёл на f7 (белые)
   или f2 (чёрные), и ставит флаг жертвы, только если этого коня СЪЕЛИ именно там. */
const E = require('../src/engine');

let fails = 0;
const fail = (m) => { fails++; console.log('FAIL ' + m); };
const ok = (m) => console.log('ok  ' + m);

function blank(g) {
  g.pieces = [];
  g.captured = { w: [], b: [] };
  g.turn = 'w';
  g.status = 'active';
  g.winner = null;
}

// ---------- 1) белый конь пришёл на f7 и погиб там
{
  const g = E.createGame({ seed: 7 });
  blank(g);
  E.addPiece(g, 'w', 'k', 4, 0);
  E.addPiece(g, 'b', 'k', 5, 7);
  const n = E.addPiece(g, 'w', 'n', 4, 4);
  let r = E.applyMove(g, 'w', { x: 4, y: 4 }, { x: 5, y: 6 });
  if (!r.ok) fail('1: конь не смог пойти на f7: ' + r.error);
  if (g.alienSac.w) fail('1: флаг жертвы до съедения');
  r = E.applyMove(g, 'b', { x: 5, y: 7 }, { x: 5, y: 6 });
  if (!r.ok) fail('1: король не смог съесть коня: ' + r.error);
  if (!g.alienSac.w) fail('1: комбо не засчитано (белый конь съеден на f7)');
  else ok('1) белый конь съеден на f7 — комбо есть');
  if (g.pieces.includes(n)) fail('1: конь всё ещё на доске');
}

// ---------- 2) конь оказался на f7 не ходом игрока (его туда закинул ивент)
{
  const g = E.createGame({ seed: 8 });
  blank(g);
  E.addPiece(g, 'w', 'k', 4, 0);
  E.addPiece(g, 'b', 'k', 5, 7);
  E.addPiece(g, 'w', 'n', 5, 6);          // сразу на f7, без хода
  g.turn = 'b';
  const r = E.applyMove(g, 'b', { x: 5, y: 7 }, { x: 5, y: 6 });
  if (!r.ok) fail('2: король не смог съесть коня: ' + r.error);
  if (g.alienSac.w) fail('2: засчитан конь, которого игрок сам туда не водил');
  else ok('2) конь «из воздуха» на f7 не считается');
}

// ---------- 3) коня на f7 убрал не соперник, а взрыв
{
  const g = E.createGame({ seed: 9 });
  blank(g);
  E.addPiece(g, 'w', 'k', 4, 0);
  E.addPiece(g, 'b', 'k', 5, 7);
  E.addPiece(g, 'w', 'n', 4, 4);
  const r = E.applyMove(g, 'w', { x: 4, y: 4 }, { x: 5, y: 6 });
  if (!r.ok) fail('3: конь не смог пойти на f7: ' + r.error);
  E.boom(g, 5, 6, 1, null);
  if (g.alienSac.w) fail('3: взрыв на f7 засчитан как жертва');
  else ok('3) гибель от взрыва — не жертва');
}

// ---------- 4) конь пришёл на f7, ушёл и погиб в другом месте
{
  const g = E.createGame({ seed: 10 });
  blank(g);
  E.addPiece(g, 'w', 'k', 4, 0);
  E.addPiece(g, 'b', 'k', 4, 7);
  E.addPiece(g, 'b', 'q', 6, 7);
  E.addPiece(g, 'w', 'n', 4, 4);
  E.applyMove(g, 'w', { x: 4, y: 4 }, { x: 5, y: 6 });   // конь на f7
  E.applyMove(g, 'b', { x: 4, y: 7 }, { x: 4, y: 6 });   // чёрные отвели короля
  const back = E.applyMove(g, 'w', { x: 5, y: 6 }, { x: 6, y: 4 });  // конь ушёл с f7
  if (!back.ok) fail('4: конь не смог уйти с f7: ' + back.error);
  const kill = E.applyMove(g, 'b', { x: 6, y: 7 }, { x: 6, y: 4 });  // ферзь съел коня на g5
  if (!kill.ok) fail('4: ферзь не смог съесть коня: ' + kill.error);
  if (g.alienSac.w) fail('4: жертва засчитана, хотя конь погиб не на f7');
  else ok('4) обычная гибель коня — не жертва');
}

// ---------- 5) чёрный конь пришёл на f2 и погиб там
{
  const g = E.createGame({ seed: 11 });
  blank(g);
  E.addPiece(g, 'w', 'k', 5, 0);
  E.addPiece(g, 'b', 'k', 4, 7);
  E.addPiece(g, 'b', 'n', 4, 3);
  g.turn = 'b';
  let r = E.applyMove(g, 'b', { x: 4, y: 3 }, { x: 5, y: 1 });
  if (!r.ok) fail('5: конь не смог пойти на f2: ' + r.error);
  r = E.applyMove(g, 'w', { x: 5, y: 0 }, { x: 5, y: 1 });
  if (!r.ok) fail('5: король не смог съесть коня: ' + r.error);
  if (!g.alienSac.b) fail('5: комбо не засчитано (чёрный конь съеден на f2)');
  else ok('5) чёрный конь съеден на f2 — комбо есть');
}

// ---------- 6) доска не 8×8: f7/f2 не существуют
{
  const g = E.createGame({ seed: 12, W: 6, H: 6 });
  blank(g);
  E.addPiece(g, 'w', 'k', 0, 0);
  E.addPiece(g, 'b', 'k', 0, 5);
  E.addPiece(g, 'b', 'r', 5, 5);
  E.addPiece(g, 'w', 'n', 4, 3);
  g.turn = 'b';
  const mv = E.applyMove(g, 'b', { x: 5, y: 5 }, { x: 5, y: 4 });
  if (!mv.ok) fail('6: ладья не смогла отойти: ' + mv.error);
  const nm = E.applyMove(g, 'w', { x: 4, y: 3 }, { x: 5, y: 1 });  // «f2» на 6×6
  if (!nm.ok) fail('6: конь не смог пойти: ' + nm.error);
  const kill = E.applyMove(g, 'b', { x: 5, y: 4 }, { x: 5, y: 1 });
  if (!kill.ok) fail('6: ладья не смогла съесть коня: ' + kill.error);
  if (g.alienSac.w) fail('6: комбо сработало на доске 6×6');
  else ok('6) на 6×6 комбо не работает');
}

// ---------- 7) флаги не утекают в сериализацию (секретка остаётся секретной)
{
  const g = E.createGame({ seed: 13 });
  const st = E.serialize(g);
  if ('alienSac' in st || 'alienKnights' in st) fail('7: флаги секретки попали в state');
  else ok('7) state не палит секретку');
}

console.log(fails ? ('\n' + fails + ' FAIL') : '\nвсе проверки Alien Gambit пройдены');
process.exit(fails ? 1 : 0);
