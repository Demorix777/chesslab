'use strict';
/* Блок 1 (1–50): гигантские объекты, боссы и транспорт. + бонусный 301 — лава из углов. */
const K = require('./eventkit');
const {
  key, inBoard, pieceAt, obstacleAt, cellFree, emptyCells, otherColor, addPiece, removePiece, log, boom,
  pick, randInt, roll, pieces, byType, randFree, spawnObstacle, addHole, addBlocked, addSlow,
  addAsphalt, addMod, stall, scatter, tpRandom, killRandom, spawnFor, spawnAt, addPortal, attackAll,
  nearestPiece, emptyNear, schedule, hook, findKing, removeMod, addPiece: spawnPiece,
} = K;

function ev(n, name, desc, apply) { return { n, name, desc, block: 1, apply }; }

module.exports = [
  ev(1, 'Гигантская бутылка', 'Бутылка поднимается в тень и падает в случайный момент (5–60 с), 1–5 раз', (g) => {
    const total = 1 + Math.floor(g.rng() * 5);
    K.E.startBottle(g, { size: 4, total });
    log(g, `ГИГАНТСКАЯ БУТЫЛКА: она поднимется и рухнет ещё ${total} раз(а) — когда захочет.`, 'event');
  }),

  ev(2, 'Танк «Маус»', 'Танк 3x5 ползёт по доске, давит фигуры, оставляет колеи и стреляет', (g) => {
    const vertical = g.rng() < 0.5;
    const w = vertical ? 3 : 5, h = vertical ? 5 : 3;
    const spot = K.findSpot(g, w, h) || { x: 0, y: 0 };
    const o = spawnObstacle(g, {
      name: 'Танк «Маус»', glyph: '🪖', w, h, x: spot.x, y: spot.y,
      meta: {
        kind: 'tank',
        dir: vertical ? 'down' : 'right',
        art: vertical ? 'art/bosses/tank-v.svg' : 'art/bosses/tank-h.svg',
      },
    });
    if (!o) return;
    // если танк выехал прямо на фигуру (в том числе на короля) — она раздавлена
    K.crushRect(g, o.x, o.y, o.w, o.h, null, 'раздавлен танком');
    K.fx(g, 'tank-arrive', { x: o.x, y: o.y, w: o.w, h: o.h });
    log(g, 'ТАНК «МАУС» ВЫЕХАЛ НА ДОСКУ: давит гусеницами и стреляет по курсу.', 'boom');
  }),

  ev(3, 'НЛО с коровами', 'НЛО 15 секунд летает по полю и за его краями, потом похищает фигуру', (g) => {
    const victim = pick(g, g.pieces.filter(p => p.color !== 'x' && !(p.type === 'k' && g.mode !== 'kill')));
    if (!victim) { log(g, 'НЛО прилетело, но забирать некого.', 'info'); return; }
    g.ufo = {
      // влетает из-за угла доски, а не появляется в центре
      x: -3, y: -3,
      victimId: victim.id, phase: 'cruise',
      until: Date.now() + 15000, startedAt: Date.now(),
    };
    K.fx(g, 'ufo-arrive', { x: g.ufo.x, y: g.ufo.y });
    log(g, 'НЛО С КОРОВАМИ влетело из-за края доски и носится по полю…', 'event');
  }),

  ev(4, 'Поезд «Сапсан»', 'Пролетает по 4-й горизонтали, сметая всех', (g) => {
    const y = 3;
    let n = 0;
    for (const p of g.pieces.slice()) if (p.y === y) { removePiece(g, p, { noRecord: true }); n++; }
    for (const b of g.blocked.slice()) if (b.y === y && b.until !== Infinity) g.blocked = g.blocked.filter(x => x !== b);
    g.obstacles = g.obstacles.filter(o => !(o.y === y && o.h === 1 && o.hp !== Infinity));
    log(g, `Сапсан пронёсся по 4-й горизонтали, снёс ${n} фигур!`, 'boom');
  }),

  ev(5, 'Котзилла', 'Спит 2 хода, потом прыгает и сбрасывает соседей', (g) => {
    const o = spawnObstacle(g, { name: 'Котзилла', glyph: '🐆', w: 2, h: 3, meta: { roam: 'jump', sleep: 2 } });
    if (o) hook(g, 'kotzilla', (gg) => {
      const ob = gg.obstacles.find(x => x.id === o.id);
      if (!ob) return;
      if (ob.meta.sleep > 0) { ob.meta.sleep--; return; }
      const spot = K.findSpot(gg, 2, 3);
      if (spot) { ob.x = spot.x; ob.y = spot.y; }
      const hit = gg.pieces.filter(p => Math.abs(p.x - ob.x) <= 2 && Math.abs(p.y - ob.y) <= 2);
      for (const p of hit.slice(0, 2)) tpRandom(gg, p);
      log(gg, 'Котзилла прыгнул и раскидал фигуры!', 'boom');
      ob.meta.sleep = 2;
    }, 40);
  }),

  ev(6, 'Черная дыра', '2x2, каждый ход затягивает всё к себе; попавшие исчезают', (g) => {
    const o = spawnObstacle(g, { name: 'Чёрная дыра', glyph: '🌑', w: 2, h: 2, meta: { roam: 'none' } });
    if (!o) return;
    hook(g, 'blackhole', (gg) => {
      const ob = gg.obstacles.find(x => x.id === o.id);
      if (!ob) return;
      const cx = ob.x + 0.5, cy = ob.y + 0.5;
      for (const p of gg.pieces.slice()) {
        if (p.type === 'k') continue;
        if (p.x >= ob.x && p.x < ob.x + ob.w && p.y >= ob.y && p.y < ob.y + ob.h) {
          removePiece(gg, p, { noRecord: true });
          log(gg, 'Фигуру затянуло в чёрную дыру навсегда!', 'boom');
          continue;
        }
        const dx = Math.sign(cx - p.x), dy = Math.sign(cy - p.y);
        const nx = p.x + dx, ny = p.y + dy;
        if (inBoard(gg, nx, ny) && !obstacleAt(gg, nx, ny) && !pieceAt(gg, nx, ny)) { p.x = nx; p.y = ny; }
      }
    }, 60);
  }),

  ev(7, 'Берлинская стена', 'Поперёк доски вырастает стена с дыркой в центре', (g) => {
    const y = Math.floor(g.H / 2) - 1;
    for (let x = 0; x < g.W; x++) {
      if (x === Math.floor(g.W / 2) || x === Math.floor(g.W / 2) + 1) continue;
      addBlocked(g, x, y, Infinity, 'Стена', 'wall');
    }
    log(g, 'Через доску выросла Берлинская стена!', 'event');
  }),

  ev(8, 'Холодильник «Саратов»', '2x2 блок; разбей его — выпадет аптечка (воскрешает пешку)', (g) => {
    spawnObstacle(g, {
      name: 'Холодильник «Саратов»', glyph: '🧊', w: 2, h: 2, hp: 2,
      onDestroy: (gg) => {
        const side = pick(gg, ['w', 'b']);
        spawnFor(gg, side, 'p', 1);
        log(gg, 'Из холодильника выпала аптечка — пешка воскресла!', 'good');
      },
    });
  }),

  ev(9, 'Метеоритный дождь', '5 клеток блокируются камнями на 2 минуты', (g) => {
    for (let i = 0; i < 5; i++) {
      const c = randFree(g); if (!c) break;
      addBlocked(g, c.x, c.y, 45, 'Метеорит', 'rock');
      const p = pieceAt(g, c.x, c.y); if (p) removePiece(g, p, { noRecord: true });
    }
    log(g, 'Метеоритный дождь! Пять клеток заблокированы.', 'boom');
  }),

  ev(10, 'Школьный автобус', '1x4, катается по периметру против часовой стрелки', (g) => {
    spawnObstacle(g, { name: 'Школьный автобус', glyph: '🚌', w: 4, h: 1, x: 0, y: 0, meta: { roam: 'perimeter', crush: true } });
  }),

  ev(11, 'Снайперская вышка', '1x1 на d4; расстреливает фигуры по диагонали', (g) => {
    const o = spawnObstacle(g, { name: 'Снайперская вышка', glyph: '🎯', w: 1, h: 1, x: 3, y: 3 });
    if (!o) return;
    hook(g, 'sniper-tower', (gg) => {
      if (gg.ply % 2) return;
      const ob = gg.obstacles.find(x => x.id === o.id); if (!ob) return;
      const targets = gg.pieces.filter(p => Math.abs(p.x - ob.x) === Math.abs(p.y - ob.y) && p.color !== 'x');
      if (!targets.length) return;
      const t = pick(gg, targets);
      removePiece(gg, t, { noRecord: true });
      log(gg, 'Вышка сняла фигуру по диагонали!', 'boom');
    }, 40);
  }),

  ev(12, 'Каток-асфальтоукладчик', '2x2, едет вперёд и превращает клетки в асфальт', (g) => {
    const o = spawnObstacle(g, { name: 'Каток', glyph: '🚧', w: 2, h: 2, x: 0, y: 0, meta: { roam: 'forward', crush: true } });
    if (!o) return;
    hook(g, 'paver', (gg) => {
      const ob = gg.obstacles.find(x => x.id === o.id); if (!ob) return;
      for (let dx = 0; dx < ob.w; dx++) addAsphalt(gg, ob.x + dx, Math.max(0, ob.y - 1));
      log(gg, 'Каток оставил за собой асфальт (+2 к дальности хода).', 'event');
    }, 45);
  }),

  ev(13, 'Дрон-камикадзе', 'Летает над доской; взрывается в радиусе 2x2', (g) => {
    spawnObstacle(g, {
      name: 'Дрон-камикадзе', glyph: '🚁', w: 1, h: 1, hp: 1,
      onDestroy: (gg) => { boom(gg, 0, 0, 0, null); attackAll(gg, randInt(gg, 0, 7), randInt(gg, 0, 7), 1.5, null, 'Дрон взорвался!'); },
    });
  }),

  ev(14, 'Гигантский тапок', '3x2; все пешки рядом сплющиваются на 2 хода', (g) => {
    const o = spawnObstacle(g, { name: 'Гигантский тапок', glyph: '🩴', w: 3, h: 2, meta: { roam: 'random' } });
    if (!o) return;
    stall(g, (p) => p.type === 'p' && Math.abs(p.x - o.x) <= 2 && Math.abs(p.y - o.y) <= 2, 2);
    log(g, 'Тапок шлёпнул по пешкам!', 'boom');
  }),

  ev(15, 'Турель TF2', 'Сама стреляет в ближайшую фигуру в конце хода', (g) => {
    const o = spawnObstacle(g, { name: 'Турель TF2', glyph: '🔫', w: 1, h: 1 });
    if (!o) return;
    hook(g, 'tf2-turret', (gg) => {
      const ob = gg.obstacles.find(x => x.id === o.id); if (!ob) return;
      const t = nearestPiece(gg, ob.x, ob.y, (p) => p.color !== 'x');
      if (!t) return;
      if (t.shield > 0) { t.shield--; return; }
      if (t.hp > 1) { t.hp--; return; }
      removePiece(gg, t, { noRecord: true });
      log(gg, 'Турель расстреляла фигуру!', 'boom');
    }, 40);
  }),

  ev(16, 'Вулкан на e4', 'Каждые 2 хода извергает лаву; ладьи не горят', (g) => {
    hook(g, 'vulcan', (gg) => {
      if (gg.ply % 2) return;
      const cells = [[4, 3], [3, 3], [5, 3], [4, 2]];
      for (const [x, y] of cells) {
        if (!inBoard(gg, x, y)) continue;
        addBlocked(gg, x, y, 4, 'Лава', 'lava');
        const p = pieceAt(gg, x, y);
        if (p && p.type === 'r') continue;
        if (p) { if (p.shield > 0) p.shield--; else removePiece(gg, p, { noRecord: true }); }
      }
      log(gg, 'Вулкан извергается! Лава сжигает всё, кроме ладей.', 'boom');
    }, 40);
  }),

  ev(17, 'Портальная пушка', 'Два портала: влетел в один — вылетел из другого', (g) => {
    const a = randFree(g), b = randFree(g);
    if (!a || !b) return;
    addPortal(g, a, b);
    log(g, 'Открылись синий и оранжевый порталы!', 'event');
  }),

  ev(18, 'Бочка с порохом', '1x1; если её срубить — взрыв 3x3', (g) => {
    spawnObstacle(g, {
      name: 'Бочка с порохом', glyph: '🛢️', w: 1, h: 1, hp: 1,
      onDestroy: (gg) => {
        const spot = pick(gg, gg.obstacles.filter(o => o.name === 'Бочка с порохом')) || { x: 0, y: 0 };
        const c = emptyNear(gg, 3, 3) || { x: 3, y: 3 };
        attackAll(gg, c.x, c.y, 1, null, 'Бочка рванула — 3x3 в пыль!');
      },
    });
  }),

  ev(19, 'Дирижабль «Киров»', '3x3 плывёт вниз и сбрасывает бомбу на 9 клеток', (g) => {
    const o = spawnObstacle(g, { name: 'Дирижабль «Киров»', glyph: '🛩️', w: 3, h: 3, x: 2, y: 0, meta: { roam: 'down' } });
    if (!o) return;
    schedule(g, 6, (gg) => {
      const ob = gg.obstacles.find(x => x.id === o.id);
      const bx = ob ? ob.x + 1 : 3, by = ob ? Math.min(gg.H - 1, ob.y + 3) : 4;
      attackAll(gg, bx, by, 1, null, 'Дирижабль сбросил бомбу!');
      if (ob) gg.obstacles = gg.obstacles.filter(x => x !== ob);
    });
  }),

  ev(20, 'Памятник Ленину', '2x2 неразрушимый; пешки рядом ходят на +1', (g) => {
    spawnObstacle(g, { name: 'Памятник Ленину', glyph: '🗿', w: 2, h: 2, meta: { noHp: true } });
    addMod(g, 'lenin', 'Памятник Ленину', 'Пешки ходят на 3 клетки', 20, { pawnStepMax: 3 });
    log(g, 'Памятник Ленину вдохновляет пешек!', 'good');
  }),

  ev(21, 'Мины-растяжки', 'На 8 пустых клеток ставят невидимые мины', (g) => {
    let n = 0;
    for (let i = 0; i < 8; i++) { const c = randFree(g); if (!c) break; g.mines.push({ x: c.x, y: c.y }); n++; }
    log(g, `Установлено ${n} невидимых мин.`, 'event');
  }),

  ev(22, 'Лифт на второй этаж', 'c3 и f6 — платформы, дают щит от атак с земли', (g) => {
    for (const [x, y] of [[2, 2], [5, 5]]) {
      if (!inBoard(g, x, y)) continue;
      addBlocked(g, x, y, 20, 'Лифт', 'lift');
      g.slow.delete(key(x, y));
    }
    hook(g, 'lift', (gg) => {
      for (const [x, y] of [[2, 2], [5, 5]]) {
        const p = pieceAt(gg, x, y);
        if (p) p.shield = Math.max(p.shield, 1);
      }
    }, 24);
    log(g, 'Появились платформы-лифты на c3 и f6.', 'event');
  }),

  ev(23, 'Стиральная машина', '2x2; засасывает соседей и выплёвывает со сменой цвета', (g) => {
    const o = spawnObstacle(g, { name: 'Стиральная машина', glyph: '🫧', w: 2, h: 2, hp: 2 });
    if (!o) return;
    const near = g.pieces.filter(p => Math.abs(p.x - o.x) <= 2 && Math.abs(p.y - o.y) <= 2 && p.type !== 'k').slice(0, 2);
    const taken = near.map(p => { const t = { type: p.type, color: p.color }; removePiece(g, p, { noRecord: true }); return t; });
    log(g, 'Стиральная машина засосала фигуры...', 'event');
    schedule(g, 4, (gg) => {
      for (const t of taken) {
        const c = randFree(gg); if (!c) break;
        addPiece(gg, t.color === 'w' ? 'b' : 'w', t.type, c.x, c.y, { tag: 'washed' });
      }
      log(gg, 'Машина выплюнула фигуры — и они сменили цвет!', 'boom');
    });
  }),

  ev(24, 'Колючая проволока', '4-я и 5-я горизонтали: вход стоит 2 хода', (g) => {
    for (let x = 0; x < g.W; x++) { addSlow(g, x, 3); addSlow(g, x, 4); }
    log(g, 'Вся 4-я и 5-я горизонтали в колючей проволоке!', 'event');
  }),

  ev(25, 'Боулинг-шар', 'Катится по вертикали, сбивая все фигуры на линии', (g) => {
    const x = randInt(g, 0, g.W - 1);
    const victims = g.pieces.filter(p => p.x === x);
    for (const p of victims) removePiece(g, p, { noRecord: true });
    log(g, `Боулинг-шар снёс ${victims.length} фигур на линии ${'abcdefgh'[x]}!`, 'boom');
  }),

  ev(26, 'Клетка с тигром', '2x2; разбей — тигр вырвется и начнёт жрать коней', (g) => {
    spawnObstacle(g, {
      name: 'Клетка с тигром', glyph: '🐅', w: 2, h: 2, hp: 1,
      onDestroy: (gg) => {
        const spot = randFree(gg) || { x: 3, y: 3 };
        addPiece(gg, 'x', 'q', spot.x, spot.y, { tag: 'tiger' });
        log(gg, 'Тигр вырвался на свободу и жрёт коней!', 'boom');
      },
    });
  }),

  ev(27, 'Ядерный чемоданчик', 'd5; подобравший получает удар 3x3', (g) => {
    spawnObstacle(g, {
      name: 'Ядерный чемоданчик', glyph: '💼', w: 1, h: 1, x: 3, y: 4, hp: 1,
      onDestroy: (gg) => {
        const t = pick(gg, gg.pieces) || { x: 3, y: 3 };
        attackAll(gg, t.x, t.y, 1, null, 'ЯДЕРНЫЙ УДАР 3x3!');
      },
    });
  }),

  ev(28, 'Пружинный батут', 'Наступившая фигура отскакивает на 4 клетки по диагонали', (g) => {
    const cells = [];
    for (let i = 0; i < 3; i++) { const c = randFree(g); if (c) cells.push(c); }
    g.bounce = cells;
    hook(g, 'trampoline', (gg) => {
      for (const c of gg.bounce || []) {
        const p = pieceAt(gg, c.x, c.y);
        if (!p) continue;
        const dx = p.color === 'w' ? 1 : -1;
        const nx = p.x + dx * 4, ny = p.y + 4 * (p.x < 4 ? 1 : -1);
        if (inBoard(gg, nx, ny) && cellFree(gg, nx, ny)) { p.x = nx; p.y = ny; log(gg, 'Батут подбросил фигуру!', 'event'); }
      }
    }, 25);
    log(g, 'На доске появились пружинные батуты.', 'event');
  }),

  ev(29, 'Бетономешалка', '2x2; заливает бетоном соседние клетки — фигуры вмерзают', (g) => {
    const o = spawnObstacle(g, { name: 'Бетономешалка', glyph: '🏗️', w: 2, h: 2 });
    if (!o) return;
    stall(g, (p) => Math.abs(p.x - o.x) <= 2 && Math.abs(p.y - o.y) <= 2, 3, 'Бетономешалка залила фигуры бетоном!');
  }),

  ev(30, 'Зыбучие пески', '6 клеток — болото; фигура тонет, если не выйдет', (g) => {
    for (let i = 0; i < 6; i++) { const c = randFree(g); if (c) addSlow(g, c.x, c.y); }
    hook(g, 'quicksand', (gg) => {
      for (const k of Array.from(gg.slow)) {
        const [x, y] = k.split(',').map(Number);
        const p = pieceAt(gg, x, y);
        if (p && p.stun <= 0 && roll(gg, 0.12)) { removePiece(gg, p, { noRecord: true }); log(gg, 'Фигура утонула в зыбучих песках!', 'boom'); }
      }
    }, 20);
    log(g, 'Шесть клеток превратились в зыбучие пески.', 'event');
  }),

  ev(31, 'Магнит', '1x1; притягивает ладей и коней по линии', (g) => {
    const o = spawnObstacle(g, { name: 'Магнит', glyph: '🧲', w: 1, h: 1 });
    if (!o) return;
    hook(g, 'magnet', (gg) => {
      for (const p of gg.pieces.slice()) {
        if (p.type !== 'r' && p.type !== 'n') continue;
        if (p.x !== o.x && p.y !== o.y) continue;
        const dx = Math.sign(o.x - p.x), dy = Math.sign(o.y - p.y);
        const nx = p.x + dx, ny = p.y + dy;
        if (inBoard(gg, nx, ny) && !obstacleAt(gg, nx, ny) && !pieceAt(gg, nx, ny)) { p.x = nx; p.y = ny; }
      }
    }, 25);
    log(g, 'Магнит притягивает металлические фигуры!', 'event');
  }),

  ev(32, 'Пирамида Хеопса', '3x3 закрывает угол; внутри спрятан золотой ферзь', (g) => {
    spawnObstacle(g, { name: 'Пирамида Хеопса', glyph: '🔺', w: 3, h: 3, x: g.W - 3, y: g.H - 3, hp: 3 });
    const side = pick(g, ['w', 'b']);
    spawnFor(g, side, 'q', 1, 'gold');
    log(g, 'В пирамиде спрятан золотой ферзь — он вышел на доску!', 'good');
  }),

  ev(33, 'Колесо обозрения', '2x2; каждый ход вращает 8 фигур вокруг себя', (g) => {
    const o = spawnObstacle(g, { name: 'Колесо обозрения', glyph: '🎡', w: 2, h: 2, meta: { roam: 'none' } });
    if (!o) return;
    hook(g, 'ferris', (gg) => {
      const ob = gg.obstacles.find(x => x.id === o.id); if (!ob) return;
      const per = [];
      for (let dx = -1; dx <= 2; dx++) for (let dy = -1; dy <= 2; dy++) {
        if (dx >= 0 && dx <= 1 && dy >= 0 && dy <= 1) continue;
        const x = ob.x + dx, y = ob.y + dy;
        if (inBoard(gg, x, y)) per.push({ x, y });
      }
      const ps = per.map(c => pieceAt(gg, c.x, c.y)).filter(Boolean);
      if (ps.length < 2) return;
      const spots = ps.map(p => ({ x: p.x, y: p.y }));
      ps.forEach((p, i) => { const c = spots[(i + 1) % spots.length]; p.x = c.x; p.y = c.y; });
    }, 40);
    log(g, 'Колесо обозрения начинает вращать фигуры!', 'event');
  }),

  ev(34, 'Вентилятор', '1x2; сдувает пешек и слонов на 2 клетки в сторону', (g) => {
    const o = spawnObstacle(g, { name: 'Вентилятор', glyph: '🌀', w: 1, h: 2 });
    if (!o) return;
    for (const p of g.pieces) {
      if (p.type !== 'p' && p.type !== 'b') continue;
      if (p.y !== o.y && p.y !== o.y + 1) continue;
      const nx = p.x + (p.x < o.x ? -2 : 2);
      if (inBoard(g, nx, p.y) && cellFree(g, nx, p.y)) { p.x = nx; }
    }
    log(g, 'Вентилятор сдул пешек и слонов!', 'event');
  }),

  ev(35, 'Трон Железный', 'Кто посадит на него короля — делает 2 хода за раунд', (g) => {
    addBlocked(g, 3, 3, Infinity, 'Трон', 'throne');
    hook(g, 'throne', (gg) => {
      let owner = null;
      for (const p of gg.pieces) if (p.type === 'k' && Math.abs(p.x - 3) + Math.abs(p.y - 3) <= 1) owner = p.color;
      if (owner) {
        addMod(gg, 'throne-double', 'Трон Железный', `${owner === 'w' ? 'Белые' : 'Чёрные'} делают 2 хода за раунд`, 2, { doubleMove: true });
      }
    }, 60);
    log(g, 'Трон Железный появился в центре!', 'event');
  }),

  ev(36, 'Автомат с газировкой', 'Пешка рядом пьёт энергетик и становится конём', (g) => {
    const o = spawnObstacle(g, { name: 'Автомат с газировкой', glyph: '🥤', w: 1, h: 1, hp: 2 });
    if (!o) return;
    hook(g, 'soda', (gg) => {
      for (const p of gg.pieces) {
        if (p.type !== 'p') continue;
        if (Math.abs(p.x - o.x) + Math.abs(p.y - o.y) > 1) continue;
        p.type = 'n'; p.tag = 'energy';
        log(gg, 'Пешка выпила энергетик и стала конём!', 'good');
      }
    }, 20);
  }),

  ev(37, 'Капкан на медведя', 'Ловит первую наступившую фигуру — она стоит, пока не освободят', (g) => {
    const c = randFree(g);
    if (!c) return;
    g.traps = [{ x: c.x, y: c.y }];
    hook(g, 'trap', (gg) => {
      for (const t of gg.traps || []) {
        const p = pieceAt(gg, t.x, t.y);
        if (p && !t.caught) { t.caught = p.id; p.stun = 3; log(gg, 'Капкан захлопнулся! Фигура обездвижена.', 'boom'); }
      }
    }, 30);
    log(g, 'На доске появился капкан на медведя.', 'event');
  }),

  ev(38, 'Ледяной айсберг', '3x3; морозит всех в радиусе 1 клетки', (g) => {
    const o = spawnObstacle(g, { name: 'Ледяной айсберг', glyph: '🧊', w: 3, h: 3 });
    if (!o) return;
    stall(g, (p) => Math.abs(p.x - o.x) <= 2 && Math.abs(p.y - o.y) <= 2, 1, 'Айсберг всех заморозил!');
  }),

  ev(39, 'Телепорт-рулетка', 'Будка на a4: выкидывает в случайную клетку с новой ролью', (g) => {
    const o = spawnObstacle(g, { name: 'Телепорт-рулетка', glyph: '🎰', w: 1, h: 1, x: 0, y: 3 });
    if (!o) return;
    hook(g, 'roulette', (gg) => {
      if (gg.ply % 3) return;
      const p = pick(gg, gg.pieces.filter(x => Math.abs(x.x - o.x) <= 1 && Math.abs(x.y - o.y) <= 1));
      if (!p) return;
      const types = ['p', 'n', 'b', 'r', 'q'];
      p.type = pick(gg, types);
      tpRandom(gg, p);
      log(gg, 'Рулетка перекинула фигуру и сменила ей роль!', 'event');
    }, 40);
  }),

  ev(40, 'Мега-вентиль из Half-Life', 'Крутится в центре; поверни — доска повернётся на 90°', (g) => {
    spawnObstacle(g, {
      name: 'Мега-вентиль', glyph: '🎡', w: 1, h: 1, x: 3, y: 4, hp: 1,
      onDestroy: (gg) => { K.rotateBoard(gg); log(gg, 'ДОСКА ПОВЕРНУЛАСЬ НА 90 ГРАДУСОВ!', 'boom'); },
    });
    log(g, 'В центре появился мега-вентиль. Разбей его — и доска повернётся!', 'event');
  }),

  ev(41, 'Царь-пушка', '2x2; стреляет ядром через всю доску', (g) => {
    const o = spawnObstacle(g, { name: 'Царь-пушка', glyph: '💣', w: 2, h: 2 });
    if (!o) return;
    hook(g, 'tsar', (gg) => {
      if (gg.ply % 2) return;
      const used = new Set();
      for (const p of gg.pieces) {
        if (used.has(p)) continue;
        const line = p.x === o.x || p.y === o.y || p.x === o.x + 1 || p.y === o.y + 1;
        if (line) { used.add(p); }
      }
      if (used.size) {
        const list = Array.from(used);
        removePiece(gg, list[0], { noRecord: true });
        log(gg, 'Царь-пушка снесла фигуру ядром!', 'boom');
      }
    }, 30);
  }),

  ev(42, 'Куст-маскировка', 'Фигуры в кустах получают укрытие (щит)', (g) => {
    for (let i = 0; i < 4; i++) { const c = randFree(g); if (c) addSlow(g, c.x, c.y); }
    hook(g, 'bush', (gg) => {
      for (const p of gg.pieces) {
        if (gg.slow.has(key(p.x, p.y))) p.shield = Math.max(p.shield, 1);
      }
    }, 30);
    log(g, 'На доске выросли кусты-маскировка.', 'event');
  }),

  ev(43, 'Аптечка из Left 4 Dead', 'e5; воскрешает последнюю съеденную фигуру', (g) => {
    const o = spawnObstacle(g, { name: 'Аптечка', glyph: '💊', w: 1, h: 1, x: 4, y: 4, hp: 1,
      onDestroy: (gg) => {
        for (const c of ['w', 'b']) {
          const list = gg.captured[c] || [];
          if (!list.length) continue;
          const last = list.pop();
          spawnFor(gg, c, last.type, 1);
          log(gg, 'Аптечка воскресила фигуру!', 'good');
          return;
        }
      } });
    if (o) log(g, 'На e5 появилась аптечка — разбей её, чтобы воскресить фигуру.', 'event');
  }),

  ev(44, 'Бункер Сталина', '2x2; внутри фигура почти бессмертна 30 секунд', (g) => {
    const o = spawnObstacle(g, { name: 'Бункер Сталина', glyph: '🏛️', w: 2, h: 2, hp: 2 });
    if (!o) return;
    hook(g, 'bunker', (gg) => {
      for (const p of gg.pieces) {
        if (Math.abs(p.x - o.x) <= 2 && Math.abs(p.y - o.y) <= 2) p.shield = Math.max(p.shield, 1);
      }
    }, 25);
    log(g, 'Бункер Сталина: кто внутри — тот под защитой.', 'event');
  }),

  ev(45, 'Гейзер', 'Раз в 2 хода подбрасывает фигуру на другой конец доски', (g) => {
    const o = spawnObstacle(g, { name: 'Гейзер', glyph: '⛲', w: 1, h: 1 });
    if (!o) return;
    hook(g, 'geyser', (gg) => {
      if (gg.ply % 2) return;
      const p = nearestPiece(gg, o.x, o.y);
      if (!p) return;
      p.y = p.y < gg.H / 2 ? gg.H - 1 : 0;
      log(gg, 'Гейзер выстрелил и подбросил фигуру на другой конец доски!', 'event');
    }, 30);
  }),

  ev(46, 'Стена огня', 'Движется слева направо, сжигая всё на пути', (g) => {
    if (g.fireWall) return;
    g.fireWall = { x: -1 };
    hook(g, 'firewall', (gg) => {
      if (!gg.fireWall) return;
      gg.fireWall.x++;
      const x = gg.fireWall.x;
      if (x >= gg.W) { gg.fireWall = null; K.unhook(gg, 'firewall'); log(gg, 'Стена огня догорела.', 'info'); return; }
      for (const p of gg.pieces.slice()) if (p.x === x && p.type !== 'k') removePiece(gg, p, { noRecord: true });
      addBlocked(gg, x, 0, 3, 'Огонь', 'fire');
      log(gg, 'Стена огня сжигает столбец ' + 'abcdefgh'[x] + '!', 'boom');
    }, 20);
    log(g, 'Слева надвигается стена огня!', 'boom');
  }),

  ev(47, 'Киоск с шаурмой', 'Пешка травится и ходит случайно; выживет 3 хода — станет ферзём', (g) => {
    spawnObstacle(g, { name: 'Киоск с шаурмой', glyph: '🌯', w: 1, h: 1, hp: 2 });
    const pawns = byType(g, 'p').slice(0, 3);
    for (const p of pawns) {
      p.stun = 1; p.tag = 'shawarma';
      schedule(g, 6, (gg) => {
        const alive = gg.pieces.find(x => x.id === p.id);
        if (alive) { alive.type = 'q'; log(gg, 'Пешка пережила шаурму и стала Ферзём!', 'good'); }
      });
    }
    log(g, 'Пешки поели шаурмы. Кто выживет — станет ферзём.', 'event');
  }),

  ev(48, 'Космический лифт', 'Уносит фигуру в космос на 2 хода, потом сбрасывает на врага', (g) => {
    const p = pick(g, g.pieces.filter(x => x.type !== 'k'));
    if (!p) return;
    const t = { type: p.type, color: p.color };
    removePiece(g, p, { noRecord: true });
    log(g, 'Космический лифт унёс фигуру в космос!', 'event');
    schedule(g, 4, (gg) => {
      const enemy = pick(gg, gg.pieces.filter(x => x.color !== t.color)) || pick(gg, gg.pieces);
      if (!enemy) { spawnFor(gg, t.color, t.type, 1); return; }
      removePiece(gg, enemy, { noRecord: true });
      spawnAt(gg, t.color, t.type, enemy.x, enemy.y);
      log(gg, 'Фигура упала из космоса прямо на голову врагу!', 'boom');
    });
  }),

  ev(49, 'Руины Колизея', 'Вокруг центра вырастают колонны, блокирующие диагонали', (g) => {
    for (const [x, y] of [[2, 2], [5, 2], [2, 5], [5, 5]]) addBlocked(g, x, y, Infinity, 'Колонна', 'pillar');
    log(g, 'Руины Колизея: колонны заблокировали диагонали.', 'event');
  }),

  ev(50, 'Гигантский мяч для фитнеса', '2x2 отскакивает от краёв и давит фигуры', (g) => {
    const o = spawnObstacle(g, { name: 'Фитнес-мяч', glyph: '⚽', w: 2, h: 2, meta: { roam: 'bounce', crush: true } });
    if (!o) return;
    hook(g, 'fitball', (gg) => {
      const ob = gg.obstacles.find(x => x.id === o.id); if (!ob) return;
      attackAll(gg, ob.x + 0.5, ob.y + 0.5, 1.5, null);
    }, 30);
    log(g, 'Гигантский мяч катается по доске и давит всех!', 'event');
  }),

  ev(301, 'Лава из углов', 'Лава ползёт из всех углов и сжигает доску дотла — уцелеет только одна клетка в центре. На лаву встать нельзя, король сгорит — проигрыш', (g) => {
    const E = require('./engine');
    E.startLava(g);
  }),
];
