'use strict';
/* Ивент #185 «Сжатие доски (6x6)»: короли не должны исчезать, разметка не должна
   оставаться за краем, партия должна продолжаться. */
const E = require('../src/engine');
const { EVENTS } = require('../src/events');
const K = require('../src/eventkit');

let fails = 0;
const fail = (m) => { fails++; console.log('FAIL ' + m); };
const ev185 = EVENTS.find(e => e.n === 185);

function checkBoard(g, tag) {
  if (g.W !== 6 || g.H !== 6) fail(`${tag}: размер ${g.W}x${g.H}, ожидалось 6x6`);
  for (const p of g.pieces) {
    if (p.x < 0 || p.y < 0 || p.x >= g.W || p.y >= g.H) fail(`${tag}: ${p.color}${p.type} за доской (${p.x},${p.y})`);
  }
  const seen = new Set();
  for (const p of g.pieces) {
    const k = p.x + ',' + p.y;
    if (seen.has(k)) fail(`${tag}: две фигуры на ${k}`);
    seen.add(k);
  }
  for (const o of g.obstacles) {
    if (o.x < 0 || o.y < 0 || o.x + o.w > g.W || o.y + o.h > g.H) fail(`${tag}: препятствие за доской ${JSON.stringify(o)}`);
  }
  for (const b of g.blocked) if (b.x >= g.W || b.y >= g.H) fail(`${tag}: blocked за доской ${b.x},${b.y}`);
  for (const set of ['holes', 'slow', 'asphalt', 'lava']) {
    const s = g[set];
    if (!s) continue;
    for (const k of s) {
      const [x, y] = String(k).split(',').map(Number);
      if (x >= g.W || y >= g.H) fail(`${tag}: ${set} за доской ${k}`);
    }
  }
  if (!E.findKing(g, 'w')) fail(`${tag}: король белых пропал`);
  if (!E.findKing(g, 'b')) fail(`${tag}: король чёрных пропал`);
  const w = g.pieces.filter(p => p.color === 'w').length, b = g.pieces.filter(p => p.color === 'b').length;
  const nw = g.pieces.filter(p => p.color === 'w' && p.type !== 'k').length;
  const nb = g.pieces.filter(p => p.color === 'b' && p.type !== 'k').length;
  if (Math.min(nw, nb) < 3) fail(`${tag}: у одной из сторон почти не осталось фигур (белых ${nw}, чёрных ${nb})`);
  console.log(`  ${tag}: белых ${w}, чёрных ${b} (без королей ${nw}/${nb})`);
  if (g.status === 'active') {
    if (!Object.keys(E.legalMovesFor(g, 'w')).length) fail(`${tag}: у белых нет ходов`);
    if (!Object.keys(E.legalMovesFor(g, 'b')).length) fail(`${tag}: у чёрных нет ходов`);
  }
}

// 1) чистая партия
let g = E.createGame({ seed: 77 });
ev185.apply(g, 'w');
E.tick(g);
checkBoard(g, 'чистая партия');
console.log('чистая партия:', g.pieces.length, 'фигур, статус', g.status,
  '| ходы белых:', Object.keys(E.legalMovesFor(g, g.turn)).length);

// 2) повторно — второго сжатия нет
const before = g.pieces.length;
ev185.apply(g, 'w');
E.tick(g);
if (g.W !== 6) fail('повторное сжатие сломало размер');
console.log('повторный запуск: фигур было', before, 'стало', g.pieces.length, '(ожидаемо без изменений)');

// 3) на 10x10: сначала расширение, потом сжатие
g = E.createGame({ seed: 78 });
EVENTS.find(e => e.n === 186).apply(g, 'w');
E.tick(g);
ev185.apply(g, 'w');
E.tick(g);
checkBoard(g, '10x10 → 6x6');
console.log('10x10 → 6x6: фигур', g.pieces.length, 'статус', g.status);

// 4) лава + препятствия + дырки + порталы + blocked
g = E.createGame({ seed: 79 });
E.startLava(g);
K.spawnObstacle(g, { w: 3, h: 2, type: 'rock' });
K.addHole(g, 6, 6);
K.addBlocked(g, 7, 5, 99, 'валун', 'rock');
K.addSlow(g, 6, 2);
K.addPortal(g, { x: 7, y: 7 }, { x: 0, y: 0 });
ev185.apply(g, 'w');
E.tick(g);
checkBoard(g, 'лава+препятствия');
console.log('лава+препятствия: фигур', g.pieces.length, ' препятствий', g.obstacles.length,
  ' порталов', g.portals.length, ' статус', g.status, g.endReason || '');

// 5) режим «Убить короля»
g = E.createGame({ seed: 80, mode: 'kill' });
ev185.apply(g, 'w');
E.tick(g);
checkBoard(g, 'kill-режим');
console.log('kill-режим: фигур', g.pieces.length, 'статус', g.status);

// 6) короли давно съедены — ивент не должен падать
g = E.createGame({ seed: 81 });
g.pieces = g.pieces.filter(p => p.type !== 'k');
try { ev185.apply(g, 'w'); E.tick(g); console.log('без королей: не упало, статус', g.status); }
catch (e) { fail('без королей: упало ' + e.message); }

// 7) доска уже 5x5
g = E.createGame({ seed: 82 });
g.W = 5; g.H = 5;
ev185.apply(g, 'w');
if (g.W !== 5) fail('маленькую доску растянуло');
console.log('5x5: осталось', g.W + 'x' + g.H);

// 8) короли изначально за краем (искусственно) — должны найтись места
g = E.createGame({ seed: 83 });
const wk = E.findKing(g, 'w'), bk = E.findKing(g, 'b');
wk.x = 7; wk.y = 7; bk.x = 6; bk.y = 7;
ev185.apply(g, 'w');
E.tick(g);
checkBoard(g, 'короли за краем');
console.log('короли за краем спасены:', wk.x + ',' + wk.y, '|', bk.x + ',' + bk.y);

// 9) стресс: случайные позиции — короли живы, под шахом никто не остаётся, доска чистая
let ended = 0, inCheckBad = 0;
for (let i = 0; i < 300; i++) {
  const gg = E.createGame({ seed: 2000 + i });
  for (let m = 0; m < (i % 25); m++) {
    const legal = E.legalMovesFor(gg, gg.turn);
    const ids = Object.keys(legal).filter(id => legal[id] && legal[id].length);
    if (!ids.length) break;
    const id = ids[gg.ply % ids.length];
    const p = gg.pieces.find(x => x.id === id);
    if (!p) break;
    const mv = legal[p.id][gg.ply % legal[p.id].length];
    if (!mv) break;
    if (!E.applyMove(gg, gg.turn, { x: p.x, y: p.y }, { x: mv.x, y: mv.y }).ok) break;
    if (gg.promotion) E.completePromotion(gg, 'q');
    E.tick(gg);
    if (gg.status !== 'active') break;
  }
  if (gg.status !== 'active') continue;
  if (i % 3 === 0) K.scatter(gg, p => p.type !== 'k');   // королей не трогаем — иначе позиция сама по себе нелегальна
  E.tick(gg);
  if (gg.status !== 'active') continue;
  const logBefore = gg.log.length;
  ev185.apply(gg, 'w');
  const rescued = gg.log.slice(logBefore).map(l => l.text || '').join(' ');
  // сразу после ивента короли не должны стоять рядом и быть под шахом
  if (!E.findKing(gg, 'w') || !E.findKing(gg, 'b')) { fail(`стресс #${i}: король пропал`); continue; }
  for (const p of gg.pieces) if (p.x < 0 || p.y < 0 || p.x >= gg.W || p.y >= gg.H) fail(`стресс #${i}: фигура за доской`);
  {
    const kw = E.findKing(gg, 'w'), kb = E.findKing(gg, 'b');
    if (Math.max(Math.abs(kw.x - kb.x), Math.abs(kw.y - kb.y)) <= 1) fail(`стресс #${i}: короли оказались рядом`);
    for (const [c, who] of [['w', 'Белый'], ['b', 'Чёрный']]) {
      if (!rescued.includes(who + ' король спрыгнул')) continue;   // этот король не спасался — шах мог быть и до ивента
      if (E.inCheck(gg, c)) fail(`стресс #${i}: ${who.toLowerCase()} король спасён прямо под шах`);
    }
  }
  E.tick(gg);
  if (gg.status !== 'active') { ended++; continue; }
}
console.log(`стресс: 300 позиций, партия оборвалась ${ended}`);

console.log(fails ? `ПРОВАЛЕНО: ${fails}` : 'ВСЁ ОК');
process.exit(fails ? 1 : 0);
