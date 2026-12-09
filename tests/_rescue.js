'use strict';
/* Экстренный ход: короля под танком/тенью можно увести ВНЕ ОЧЕРЕДИ за 10 секунд,
   только тихим ходом (бить нельзя), и очередь хода после этого не теряется. */
const E = require('../src/engine');

let fails = 0;
const fail = (m) => { fails++; console.log('FAIL ' + m); };

const realNow = Date.now;
let vnow = realNow();
Date.now = () => vnow;
const advance = (ms, g, times) => {
  for (let i = 0; i < (times || 1); i++) { vnow += ms; if (g) E.tick(g); }
};

function fresh(seed) {
  const g = E.createGame({ seed, mode: 'normal' });
  g.pieces = []; g.obstacles = [];
  g.holes = new Set(); g.lava = new Set(); g.slow = new Set(); g.blocked = [];
  g.shadows = []; g.shells = []; g.tracks = []; g.dents = []; g.fx = [];
  g.bottle = null; g.ufo = null; g.rescue = null; g.rescueCooldown = {};
  return g;
}

// ---------- 1) тень бутылки над королём → открывается экстренный ход
{
  const g = fresh(21);
  g.shadows.push({ x: 4, y: 5, w: 4, h: 4, kind: 'bottle' });
  const k = E.addPiece(g, 'b', 'k', 4, 6);
  E.addPiece(g, 'b', 'r', 0, 7);
  E.addPiece(g, 'w', 'k', 7, 0);
  E.tick(g);
  const r = g.rescue;
  console.log('1) ход белых:', g.turn, '| экстренный ход у', r && r.color, '| клетки спасения:', r && JSON.stringify(r.escapes), '| секунд:', r && Math.round((r.until - vnow) / 1000));
  if (!r) fail('1: экстренный ход не открылся, хотя король под тенью');
  else {
    if (r.color !== 'b') fail('1: экстренный ход не той стороне');
    if (r.kingId !== k.id) fail('1: экстренный ход не тому королю');
    if (!r.escapes.length) fail('1: нет клеток спасения');
    if (r.escapes.some(e => e[0] >= 4 && e[0] <= 7 && e[1] >= 5 && e[1] <= 7)) fail('1: в спасении клетка под тенью');
    if (Math.abs((r.until - vnow) - 10000) > 200) fail('1: окно не 10 секунд');
    if (g.turn !== 'w') fail('1: очередь хода сломалась при открытии спасения');
  }
}

// ---------- 2) спасение работает вне очереди и не тратит ход
{
  const g = fresh(22);
  g.shadows.push({ x: 4, y: 5, w: 4, h: 4, kind: 'bottle' });
  const k = E.addPiece(g, 'b', 'k', 4, 6);
  E.addPiece(g, 'b', 'r', 0, 7);
  E.addPiece(g, 'w', 'k', 7, 0);
  E.tick(g);
  const to = g.rescue.escapes.find(e => e[0] === 3);
  const res = E.applyRescueMove(g, 'b', { x: 4, y: 6 }, { x: to[0], y: to[1] });
  console.log('2) спасение на', JSON.stringify(to), '| ok:', res.ok, '| король:', k.x + ',' + k.y, '| ход остался у', g.turn, '| rescue:', g.rescue);
  if (!res.ok) fail('2: спасение не прошло: ' + res.error);
  if (k.x !== to[0] || k.y !== to[1]) fail('2: король не переместился');
  if (g.rescue) fail('2: окно спасения не закрылось');
  if (g.turn !== 'w') fail('2: спасение съело очередь хода');
  if (E.hazardZones(g).length && E.inHazard(E.hazardZones(g), k.x, k.y) > 0) fail('2: король остался в опасной зоне');
}

// ---------- 3) бить в экстренном ходу нельзя
{
  const g = fresh(23);
  g.shadows.push({ x: 4, y: 5, w: 4, h: 4, kind: 'bottle' });
  const k = E.addPiece(g, 'b', 'k', 4, 6);
  E.addPiece(g, 'w', 'p', 3, 6);          // враг рядом — соблазн съесть
  E.addPiece(g, 'w', 'k', 7, 0);
  E.tick(g);
  const cap = E.applyRescueMove(g, 'b', { x: 4, y: 6 }, { x: 3, y: 6 });
  const pawnStillThere = !!E.pieceAt(g, 3, 6);
  console.log('3) попытка съесть при спасении: ok', cap.ok, '| ошибка:', cap.error, '| пешка цела:', pawnStillThere);
  if (cap.ok) fail('3: в экстренном ходу разрешили бить');
  if (!pawnStillThere) fail('3: пешка противника погибла');
}

// ---------- 4) чужой король и чужая сторона — отказ
{
  const g = fresh(24);
  g.shadows.push({ x: 4, y: 5, w: 4, h: 4, kind: 'bottle' });
  E.addPiece(g, 'b', 'k', 4, 6);
  E.addPiece(g, 'w', 'k', 7, 0);
  E.tick(g);
  const wrongColor = E.applyRescueMove(g, 'w', { x: 4, y: 6 }, { x: 3, y: 6 });
  const wrongKing = E.applyRescueMove(g, 'b', { x: 0, y: 7 }, { x: 0, y: 6 });
  console.log('4) чужая сторона:', wrongColor.error, '| чужой король:', wrongKing.error);
  if (wrongColor.ok) fail('4: спасение разрешили не той стороне');
  if (wrongKing.ok) fail('4: спасение разрешили чужой фигурой');
}

// ---------- 5) не успел — окно закрывается, и 15 секунд не предлагают заново
{
  const g = fresh(25);
  g.shadows.push({ x: 4, y: 5, w: 4, h: 4, kind: 'bottle' });
  const k = E.addPiece(g, 'b', 'k', 4, 6);
  E.addPiece(g, 'w', 'k', 7, 0);
  E.tick(g);
  const had = !!g.rescue;
  advance(11000, g);
  console.log('5) окно было:', had, '| после 11 с:', g.rescue, '| король всё ещё под тенью:', E.inHazard(E.hazardZones(g), k.x, k.y) > 0);
  if (had && g.rescue) fail('5: окно не закрылось по таймауту');
  advance(1000, g);
  if (g.rescue) fail('5: окно открылось повторно сразу (нет паузы)');
  advance(16000, g);
  if (!g.rescue) fail('5: через 15 с спасение не предложили снова');
}

// ---------- 6) если бежать некуда — окно не открываем
{
  const g = fresh(26);
  g.shadows.push({ x: 0, y: 0, w: 3, h: 3, kind: 'bottle' });
  const k = E.addPiece(g, 'b', 'k', 0, 0);
  E.addPiece(g, 'b', 'p', 1, 0); E.addPiece(g, 'b', 'p', 0, 1); E.addPiece(g, 'b', 'p', 1, 1);
  E.addPiece(g, 'w', 'k', 7, 7);
  E.tick(g);
  console.log('6) король заперт своими: rescue =', g.rescue);
  if (g.rescue) fail('6: предложили спасение, хотя идти некуда');
}

// ---------- 7) бот тоже спасает короля
{
  const g = fresh(27);
  g.shadows.push({ x: 4, y: 5, w: 4, h: 4, kind: 'bottle' });
  const k = E.addPiece(g, 'b', 'k', 4, 6);
  E.addPiece(g, 'b', 'r', 0, 7);
  E.addPiece(g, 'w', 'k', 7, 0);
  E.addPiece(g, 'w', 'r', 6, 1);
  E.tick(g);
  const to = E.botRescueMove(g);
  const zones = E.hazardZones(g);
  const inEscapes = to && g.rescue.escapes.some(e => e[0] === to.x && e[1] === to.y);
  const res = to ? E.applyRescueMove(g, 'b', { x: 4, y: 6 }, to) : null;
  console.log('7) бот увёл короля на', to && (to.x + ',' + to.y), '| из списка спасения:', !!inEscapes, '| ok:', res && res.ok, '| вне зоны:', E.inHazard(zones, k.x, k.y) === 0);
  if (!to) fail('7: бот не нашёл куда спасать короля');
  if (res && !res.ok) fail('7: ход бота не прошёл: ' + res.error);
  if (E.inHazard(zones, k.x, k.y) > 0) fail('7: бот оставил короля в опасности');
}

// ---------- 8) полоса танка тоже даёт экстренный ход
{
  const g = fresh(28);
  g.obstacles.push({
    id: 't1', name: 'Танк «Маус»', glyph: '🪖', x: 0, y: 4, w: 5, h: 3,
    hp: Infinity, kind: 'solid', meta: { kind: 'tank', dir: 'right' }, onDestroy: null,
  });
  const k = E.addPiece(g, 'b', 'k', 5, 6);   // на краю полосы — есть куда сбежать
  E.addPiece(g, 'w', 'k', 7, 0);
  E.tick(g);
  const r = g.rescue;
  console.log('8) танк полоса 4..6 | король', k.x + ',' + k.y, '| rescue:', r && r.color, '| спасений:', r && r.escapes.length);
  if (!r) fail('8: под танком экстренный ход не открылся');
  else if (!r.escapes.every(e => e[1] < 4 || e[1] > 6)) fail('8: спасение предложило клетку в полосе танка');
}

console.log(fails ? ('ПРОБЛЕМ: ' + fails) : 'ЭКСТРЕННЫЙ ХОД — ОК');
process.exit(fails ? 1 : 0);
