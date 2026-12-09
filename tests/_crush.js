'use strict';
/* Если танк/бутылка/взрыв накрыли короля — партия должна закончиться, а колеи и вмятины
   должны плавно исчезать примерно через 10 секунд. */
const E = require('../src/engine');
const { EVENTS } = require('../src/events');

let fails = 0;
const fail = (m) => { fails++; console.log('FAIL ' + m); };

const realNow = Date.now;
let vnow = realNow();
Date.now = () => vnow;
const advance = (ms, g, times) => {
  for (let i = 0; i < (times || 1); i++) { vnow += ms; if (g) E.tick(g); }
};

// ---------- 1) танк переехал короля
{
  const g = E.createGame({ seed: 41 });
  const bk = E.findKing(g, 'b');
  E.crushRect(g, bk.x, bk.y, 1, 1, null, 'раздавлен танком');
  E.tick(g);
  console.log('1) король под танком: статус', g.status, '| причина:', g.endReason, '| победитель:', g.winner);
  if (g.status !== 'finished') fail('1: партия не закончилась после того, как танк раздавил короля');
  if (!/раздавлен танком/.test(g.endReason || '')) fail('1: неверная причина конца: ' + g.endReason);
  if (g.winner !== 'w') fail('1: победа должна быть у белых');
}

// ---------- 2) бутылка упала на короля
{
  const g = E.createGame({ seed: 42 });
  const wk = E.findKing(g, 'w');
  E.crushRect(g, wk.x, wk.y, 4, 4, null, 'раздавлен бутылкой');
  E.tick(g);
  console.log('2) король под бутылкой: статус', g.status, '| причина:', g.endReason);
  if (g.status !== 'finished') fail('2: партия не закончилась');
  if (!/раздавлен бутылкой/.test(g.endReason || '')) fail('2: неверная причина: ' + g.endReason);
}

// ---------- 3) взрыв танка накрыл короля
{
  const g = E.createGame({ seed: 43 });
  const wk = E.findKing(g, 'w');
  const tank = { id: 'oTEST', name: 'Танк «Маус»', x: wk.x, y: wk.y, w: 3, h: 3, glyph: '🪖', hp: Infinity, kind: 'solid', meta: { kind: 'tank', dir: 'down' } };
  g.obstacles.push(tank);
  E.explodeTank(g, tank);
  E.tick(g);
  console.log('3) король в эпицентре взрыва: статус', g.status, '| причина:', g.endReason);
  if (g.status !== 'finished') fail('3: партия не закончилась после взрыва рядом с королём');
  if (!/взрыве/.test(g.endReason || '')) fail('3: неверная причина: ' + g.endReason);
}

// ---------- 4) снаряд в короля
{
  const g = E.createGame({ seed: 44 });
  const bk = E.findKing(g, 'b');
  g.pieces = g.pieces.filter(p => p.type === 'k' || (Math.abs(p.x - bk.x) + Math.abs(p.y - bk.y)) > 3);
  g.shells = [{ id: 'shK', x: bk.x, y: bk.y - 2, dx: 0, dy: 1, dir: 'up', at: vnow, armed: true, steps: 0 }];
  advance(300, g, 12);
  const shellBoom = (g.fx || []).some(f => f.kind === 'boom');
  console.log('4) снаряд попал в короля: статус', g.status, '| причина:', g.endReason, '| взрыв снаряда:', shellBoom);
  if (!shellBoom) fail('4: снаряд должен взрываться при попадании');
  if (g.status !== 'finished') fail('4: снаряд убил короля, а партия не закончилась');
  if (!/снарядом танка/.test(g.endReason || '')) fail('4: неверная причина: ' + g.endReason);
}

// ---------- 5) колеи и вмятины живут ~10 секунд
{
  const g = E.createGame({ seed: 45 });
  EVENTS.find(e => e.n === 2).apply(g, 'w');
  advance(1000, g, 6);
  const tracks0 = g.tracks.length, dents0 = g.dents.length;
  console.log('5) через 6 с: колей', tracks0, '| вмятин', dents0);
  if (!tracks0) fail('5: танк не оставил колей');
  // танк уезжает с доски: новые следы больше не появляются
  g.obstacles = g.obstacles.filter(o => !(o.meta && o.meta.kind === 'tank'));
  g.shells = [];
  advance(1000, g, 12);   // следы живут ~10.9 с
  console.log('5) через 12 с после ухода танка: колей', g.tracks.length, '| вмятин', g.dents.length);
  if (g.tracks.length || g.dents.length) fail('5: следы не растворились за 12 секунд');
}

// ---------- 6) НЛО летает по всему полю, вылетает за доску, потом забирает жертву
{
  const g = E.createGame({ seed: 46 });
  EVENTS.find(e => e.n === 3).apply(g, 'w');
  if (!g.ufo) fail('6: НЛО не появилось');
  const victimId = g.ufo && g.ufo.victimId;
  const path = [];
  let outside = 0, sawLock = false, sawHunt = false;
  for (let i = 0; i < 45; i++) {
    advance(1000, g);
    if (!g.ufo) break;
    path.push({ x: +g.ufo.x.toFixed(1), y: +g.ufo.y.toFixed(1), ph: g.ufo.phase });
    if (g.ufo.x < 0 || g.ufo.y < 0 || g.ufo.x > g.W - 1 || g.ufo.y > g.H - 1) outside++;
    if (g.ufo.phase === 'lock') sawLock = true;
    if (g.ufo.phase === 'hunt') sawHunt = true;
  }
  const xs = path.map(p => p.x), ys = path.map(p => p.y);
  const spread = path.length ? Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) : 0;
  const victimGone = !g.pieces.some(p => p.id === victimId);
  const ufoBoom = (g.fx || []).some(f => f.kind === 'boom' || f.kind === 'abduct-done');
  if (ufoBoom) fail('6: НЛО не должно взрывать похищенную фигуру');
  console.log('6) НЛО: точек маршрута', path.length, '| за доской', outside, '| разброс по полю', spread.toFixed(1),
    '| охота', sawHunt, '| луч', sawLock, '| жертва исчезла', victimGone, '| улетело', !g.ufo);
  if (path.length < 5) fail('6: НЛО почти не двигалось');
  if (!outside) fail('6: НЛО ни разу не вылетало за пределы доски');
  if (spread < 3) fail('6: НЛО летает в одном месте (разброс ' + spread + ')');
  if (!sawHunt) fail('6: не было фазы выбора жертвы');
  if (!sawLock) fail('6: не было фазы луча');
  if (!victimGone) fail('6: жертва не исчезла');
  if (g.ufo) fail('6: НЛО не улетело после похищения');
}

console.log(fails ? `ПРОВАЛЕНО: ${fails}` : 'РАЗДАВЛЕННЫЙ КОРОЛЬ И СЛЕДЫ — ОК');
process.exit(fails ? 1 : 0);
