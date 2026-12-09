'use strict';
/* Переделанные ивенты 1–3: бутылка (тень → падение), танк (едет, давит, колеи, снаряды, взрыв), НЛО. */
const E = require('../src/engine');
const { EVENTS } = require('../src/events');

let fails = 0;
const fail = (m) => { fails++; console.log('FAIL ' + m); };
const evOf = (n) => EVENTS.find(e => e.n === n);

/* виртуальное время: танк и НЛО тикают по Date.now(), а тест крутится быстрее секунды */
const realNow = Date.now;
let vnow = realNow();
Date.now = () => vnow;
const advance = (ms, g, times) => {
  for (let i = 0; i < (times || 1); i++) {
    vnow += ms;
    if (g) E.tick(g);
  }
};

function board(g) {
  const grid = {};
  for (const p of g.pieces) { (grid[p.y] = grid[p.y] || []); grid[p.y].push(p.color + p.type); }
  const rows = [];
  for (let y = 0; y < g.H; y++) rows.push(y + ': ' + (grid[y] || []).join(' '));
  return rows.join('\n');
}

// ---------- 1) бутылка: тень, падение в случайный момент 5–60 с, 1–5 раз
function runBottle(seed, id) {
  const g = E.createGame({ seed });
  evOf(id || 1).apply(g, 'w');
  const b = g.bottle;
  if (!b) return null;
  const total = b.total, size = b.size;
  let lifts = 0, falls = 0;
  const airs = [];
  for (let i = 0; i < 500 && g.bottle; i++) {
    const before = g.bottle.phase;
    advance(1000, g);
    const after = g.bottle ? g.bottle.phase : 'none';
    if (before === 'stand' && after === 'air') { lifts++; airs.push(Math.round((g.bottle.dropAt - vnow) / 1000)); }
    else if (before === 'air' && after !== 'air') falls++;
  }
  return {
    g, size, total, lifts, falls, airs,
    clean: !g.bottle && g.status === 'active',
    leftBottles: g.obstacles.filter(o => o.meta && o.meta.kind === 'bottle').length,
    leftShadows: (g.shadows || []).filter(s => s.kind === 'bottle').length,
  };
}
let run1 = null;
for (let seed = 501; seed < 560 && !run1; seed++) {
  const r = runBottle(seed);
  if (r && r.clean) run1 = r;
}
if (!run1) fail('1: не нашлось партии, где бутылка отпадала весь цикл без смерти короля');
else {
  const r = run1;
  console.log('1) бутылка ' + r.size + 'x' + r.size + ' | взлётов ' + r.lifts + ' | падений ' + r.falls + ' | обещано ' + r.total + ' | время в воздухе (с) ' + JSON.stringify(r.airs));
  if (r.lifts !== r.total) fail('1: взлётов ' + r.lifts + ', а обещано ' + r.total);
  if (r.falls !== r.total) fail('1: падений ' + r.falls + ', а обещано ' + r.total);
  for (const t of r.airs) if (t < 4 || t > 61) fail('1: в воздухе ' + t + ' с, а должно быть 5–60');
  if (r.leftBottles || r.leftShadows) fail('1: после цикла остались бутылка/тень');
  if (!E.findKing(r.g, 'w') || !E.findKing(r.g, 'b')) fail('1: король пропал');
}

// ---------- 1b) бутылка падает в разные места, а не в одну точку
{
  const spots = new Set();
  for (let i = 0; i < 25; i++) {
    const g = E.createGame({ seed: 900 + i });
    evOf(1).apply(g, 'w');
    for (let k = 0; k < 200 && g.bottle; k++) {
      const before = g.bottle.phase;
      advance(1000, g);
      if (before === 'stand' && g.bottle && g.bottle.phase === 'air') {
        const sh = (g.shadows || []).find(s => s.kind === 'bottle');
        if (sh) spots.add(sh.x + ',' + sh.y);
      }
    }
  }
  console.log('1b) уникальных точек падения в 25 ивентах:', spots.size);
  if (spots.size < 6) fail('1b: бутылка падает почти в одно место (' + spots.size + ' точек)');
}

// ---------- 1c) бутылки из других ивентов (#241 5x5, #300 апокалипсис) падают по-новому
for (const id of [241, 300]) {
  let r = null;
  for (let seed = 600 + id; seed < 660 + id && !r; seed++) {
    const cand = runBottle(seed, id);
    if (cand && cand.clean) r = cand;
  }
  if (!r) { fail('1c #' + id + ': цикл не отработал ни на одном сиде'); continue; }
  const roam = r.g.obstacles.filter(o => o.meta && o.meta.roam).length;
  console.log('1c) #' + id + ': бутылка ' + r.size + 'x' + r.size + ' | взлётов ' + r.lifts + ' | падений ' + r.falls +
    ' | обещано ' + r.total + ' | старых бродячих ' + roam + ' | остатки ' + r.leftBottles + '/' + r.leftShadows);
  if (r.size !== (id === 241 ? 5 : 4)) fail('1c #' + id + ': неверный размер бутылки');
  if (roam) fail('1c #' + id + ': осталась старая бродячая бутылка');
  if (r.lifts !== r.total || r.falls !== r.total) fail('1c #' + id + ': цикл ' + r.lifts + '/' + r.falls + ' вместо ' + r.total);
  if (r.leftBottles || r.leftShadows) fail('1c #' + id + ': остатки после цикла');
  for (const t of r.airs) if (t < 4 || t > 61) fail('1c #' + id + ': в воздухе ' + t + ' с');
}

// ---------- 2) танк
{
  const g = E.createGame({ seed: 502 });
  evOf(2).apply(g, 'w');
  const tank = g.obstacles.find(o => o.meta && o.meta.kind === 'tank');
  if (!tank) fail('2: танк не появился');
  else {
    const okSize = (tank.w === 3 && tank.h === 5) || (tank.w === 5 && tank.h === 3);
    console.log('2) танк', tank.w + 'x' + tank.h, 'курс', tank.meta.dir, '| модель', tank.meta.art, '| размер ок:', okSize);
    if (!okSize) fail('2: танк не 3x5 / 5x3');
    if (!tank.meta.art) fail('2: нет модели');
  }
  // поставим фигуру прямо по курсу и прогоним время
  const start = { x: tank.x, y: tank.y };
  advance(1000, g, 8);
  const tracksMid = g.tracks.length;   // колеи живут ~10 с, поэтому смотрим до их исчезновения
  advance(1000, g, 32);     // 40 «секунд» жизни танка
  console.log('2) танк сдвинулся:', start.x + ',' + start.y, '->', tank.x + ',' + tank.y,
    '| колеи:', g.tracks.length, '| вмятины:', g.dents.length, '| снарядов сейчас:', g.shells.length);
  if (start.x === tank.x && start.y === tank.y) fail('2: танк не поехал');
  if (!tracksMid) fail('2: нет колей');
  const shotLog = g.log.filter(l => /выстрелил/.test(l.text)).length;
  const boomLog = g.log.filter(l => /Снаряд (разорвал|улетел)/.test(l.text)).length;
  console.log('2) выстрелов в логе:', shotLog, '| событий снаряда:', boomLog);
  if (!shotLog) fail('2: танк ни разу не выстрелил');
  if (!E.findKing(g, 'w') || !E.findKing(g, 'b')) fail('2: король пропал');
}

// ---------- 2b) снаряд, вернувшийся из-за доски, взрывает танк
{
  const g = E.createGame({ seed: 503 });
  evOf(2).apply(g, 'w');
  const tank = g.obstacles.find(o => o.meta && o.meta.kind === 'tank');
  const before = g.pieces.length;
  // снаряд прямо в танк, уже «вернувшийся» (armed)
  const shellAt = () => { g.shells = [{ id: 'shT' + Math.random(), x: tank.x + 1, y: tank.y + tank.h + 1, dx: 0, dy: -1, dir: 'up', at: Date.now(), armed: true, steps: 0 }]; };
  shellAt();
  advance(300, g, 10);
  const stillAlive = g.obstacles.some(o => o.meta && o.meta.kind === 'tank');
  const hitFx = (g.fx || []).some(f => f.kind === 'tank-hit');
  console.log('2b) первое попадание: танк жив', stillAlive, '| эффект брони:', hitFx, '| hp', tank.meta.hp);
  if (!stillAlive) fail('2b: танк умер от первого попадания (должно быть 2 hp)');
  if (!hitFx) fail('2b: нет эффекта попадания в броню');
  shellAt();
  advance(300, g, 10);
  const gone = !g.obstacles.some(o => o.meta && o.meta.kind === 'tank');
  const boom = (g.fx || []).some(f => f.kind === 'explode');
  console.log('2b) второе попадание: танк уничтожен', gone, '| взрыв:', boom, '| фигур было', before, 'стало', g.pieces.length);
  if (!gone) fail('2b: снаряд не взорвал танк');
  if (!boom) fail('2b: нет эффекта взрыва (звук не заиграет)');
  if (!E.findKing(g, 'w') || !E.findKing(g, 'b')) fail('2b: король пропал при взрыве');
}

// ---------- 3) НЛО: летает 15 с по полю, потом выбирает жертву, забирает и улетает
{
  const g = E.createGame({ seed: 504 });
  evOf(3).apply(g, 'w');
  let victimId = null;
  if (!g.ufo) { fail('3: НЛО не появилось'); }
  else {
    const victim = g.pieces.find(p => p.id === g.ufo.victimId);
    victimId = g.ufo.victimId;
    console.log('3) НЛО фаза', g.ufo.phase, '| жертва', victim && (victim.color + victim.type), '| до конца полёта', Math.round((g.ufo.until - Date.now()) / 1000) + 'с');
    if (g.ufo.phase !== 'cruise') fail('3: не в фазе полёта по полю');
    if (Math.abs((g.ufo.until - Date.now()) - 15000) > 1500) fail('3: летает не 15 секунд');
  }
  // 15 секунд полёта, потом охота и луч
  let phase = g.ufo && g.ufo.phase;
  let sawLock = false, abduct = false;
  for (let i = 0; i < 25 && g.ufo; i++) {
    advance(1000, g);
    if (!g.ufo) break;
    phase = g.ufo.phase;
    if (phase === 'lock' && !sawLock) { sawLock = true; abduct = (g.fx || []).some(f => f.kind === 'abduct'); }
    if (!g.pieces.some(p => p.id === victimId)) break;
  }
  const victimGone = !g.pieces.some(p => p.id === victimId);
  console.log('3) дошло до луча:', sawLock, '| abduct-звук:', abduct, '| жертва исчезла:', victimGone, '| НЛО осталось:', !!g.ufo);
  if (!sawLock) fail('3: не дошло до фазы луча');
  if (!abduct) fail('3: нет звука похищения');
  if (!victimGone) fail('3: жертва не исчезла');
  // фигура должна вернуться через 6 полуходов
  for (let i = 0; i < 8; i++) { g.ply++; advance(1000, g); }
  const back = g.pieces.some(p => p.tag === 'abducted');
  console.log('3) фигура вернулась с неба:', back);
  if (!back) fail('3: похищенная фигура не вернулась');
}

console.log(fails ? `ПРОВАЛЕНО: ${fails}` : 'ИВЕНТЫ 1–3 ОК');
process.exit(fails ? 1 : 0);
