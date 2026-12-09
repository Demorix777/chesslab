'use strict';
/* Блок 4 (181–240): хаос интерфейса, таймеров, геометрии доски и психоз. */
const K = require('./eventkit');
const {
  key, inBoard, pieceAt, obstacleAt, cellFree, otherColor, addPiece, removePiece, log, boom,
  pick, randInt, roll, byType, randFree, addBlocked, addMod, stall, scatter, tpRandom,
  killRandom, spawnFor, spawnAt, attackAll, nearestPiece, emptyNear, schedule, hook, findKing,
} = K;

function ev(n, name, desc, apply) { return { n, name, desc, block: 4, apply }; }
function other(side) { return side === 'w' ? 'b' : 'w'; }
const TYPE_RU = { p: 'пешка', n: 'конь', b: 'слон', r: 'ладья', q: 'ферзь', k: 'король' };

module.exports = [
  ev(181, 'Блиц-инфаркт', 'На ход 3 секунды! Не успел — фигура умирает', (g) => {
    g.moveLimit = 3000;
    addMod(g, 'blitz', 'Блиц-инфаркт', 'На ход 3 секунды', 20, {});
    log(g, 'БЛИЦ-ИНФАРКТ! 3 секунды на ход.', 'boom');
  }),

  ev(182, 'Зеркальный мир', 'Доска переворачивается вверх ногами', (g) => {
    K.mirror(g);
    K.uiFx(g, 'flip', 20);
    log(g, 'ЗЕРКАЛЬНЫЙ МИР! Доска перевёрнута.', 'event');
  }),

  ev(183, 'Слепой шахматист', 'Иконки фигур исчезают — остаются пустые кружки', (g) => {
    K.uiFx(g, 'hideIcons', 25);
    log(g, 'Слепой шахматист: фигуры стали безымянными кружками!', 'event');
  }),

  ev(184, 'Перемешка', 'Все фигуры, кроме королей, телепортируются', (g) => {
    scatter(g, (p) => p.type !== 'k');
    K.dedupePieces(g);
    log(g, 'ПЕРЕМЕШКА! Все фигуры разлетелись по доске.', 'boom');
  }),

  ev(185, 'Сжатие доски (6x6)', 'Крайние ряды обрушиваются в пропасть', (g) => {
    if (g.W <= 6) { log(g, 'Доска уже маленькая.', 'info'); return; }
    // окно обвала подбираем так, чтобы слабейшая сторона сохранила максимум фигур:
    // при 8x8 это центр, при перекошенных армиях окно сдвигается к слабому флангу
    const cx0 = Math.floor((g.W - 6) / 2), cy0 = Math.floor((g.H - 6) / 2);
    const total = { w: 0, b: 0 };
    for (const p of g.pieces) if (p.type !== 'k' && total[p.color] != null) total[p.color] += 1;
    let ox = cx0, oy = cy0, bestMin = -1, bestDiff = Infinity, bestOff = Infinity;
    for (let tx = 0; tx + 6 <= g.W; tx++) {
      for (let ty = 0; ty + 6 <= g.H; ty++) {
        const lost = { w: 0, b: 0 };
        for (const p of g.pieces) {
          if (p.type === 'k' || lost[p.color] == null) continue;   // королей спасаем всегда
          if (p.x < tx || p.y < ty || p.x >= tx + 6 || p.y >= ty + 6) lost[p.color] += 1;
        }
        const keepW = total.w - lost.w, keepB = total.b - lost.b;
        const minKeep = Math.min(keepW, keepB);
        const diff = Math.abs(keepW - keepB);
        const off = Math.abs(tx - cx0) + Math.abs(ty - cy0);  // при равенстве — ближе к центру
        if (minKeep > bestMin || (minKeep === bestMin && (diff < bestDiff || (diff === bestDiff && off < bestOff)))) {
          ox = tx; oy = ty; bestMin = minKeep; bestDiff = diff; bestOff = off;
        }
      }
    }
    g.W = 6; g.H = 6;
    // вся разметка переезжает вместе с доской, а то, что осталось за краем, исчезает
    const shiftSet = (set) => {
      if (!set) return;
      const next = new Set();
      for (const k of set) {
        const [x, y] = String(k).split(',').map(Number);
        const nx = x - ox, ny = y - oy;
        if (nx >= 0 && ny >= 0 && nx < g.W && ny < g.H) next.add(nx + ',' + ny);
      }
      set.clear();
      for (const k of next) set.add(k);
    };
    shiftSet(g.holes); shiftSet(g.slow); shiftSet(g.asphalt); shiftSet(g.lava);
    for (const b of g.blocked) { b.x -= ox; b.y -= oy; }
    g.blocked = g.blocked.filter(b => b.x >= 0 && b.y >= 0 && b.x < g.W && b.y < g.H);
    if (g.portals && g.portals.length) {
      for (const pt of g.portals) { pt.ax -= ox; pt.ay -= oy; pt.bx -= ox; pt.by -= oy; }
      g.portals = g.portals.filter(pt => [pt.ax, pt.ay, pt.bx, pt.by].every(v => v >= 0)
        && pt.ax < g.W && pt.ay < g.H && pt.bx < g.W && pt.by < g.H);
    }
    // препятствия подрезаем по новой границе, а не стираем целиком
    for (const o of g.obstacles) {
      o.x -= ox; o.y -= oy;
      o.w = Math.max(1, Math.min(o.w, g.W)); o.h = Math.max(1, Math.min(o.h, g.H));
      o.x = Math.min(Math.max(o.x, 0), g.W - o.w);
      o.y = Math.min(Math.max(o.y, 0), g.H - o.h);
    }

    // фигуры переезжают вместе с доской; кто остался за краем — в пропасть,
    // но КОРОЛИ обязаны уцелеть, иначе партия обрывается сама собой
    for (const p of g.pieces) { p.x -= ox; p.y -= oy; }
    const outside = g.pieces.filter(p => !inBoard(g, p.x, p.y));
    const kings = outside.filter(p => p.type === 'k');
    const doomed = outside.filter(p => p.type !== 'k');
    // сначала убираем обречённых и утрясаем доску, и только потом ищем королям
    // место — иначе переселение фигур после спасения может дать шах или мат
    for (const p of doomed) removePiece(g, p, { force: true, noRecord: true });
    const homes = new Map();
    for (const k of kings) homes.set(k, { x: Math.min(Math.max(k.x, 0), g.W - 1), y: Math.min(Math.max(k.y, 0), g.H - 1) });
    g.pieces = g.pieces.filter(p => kings.indexOf(p) < 0);
    K.E.fixOverlaps(g);
    for (const k of kings) { k.x = -5; k.y = -5; g.pieces.push(k); }
    for (const k of kings) {
      // ищем клетку не только свободную, но и безопасную: рядом с чужим королём
      // или под боем спасать бессмысленно — это мгновенный мат
      const hx = homes.get(k).x, hy = homes.get(k).y;
      const enemy = findKing(g, k.color === 'w' ? 'b' : 'w');
      let spot = null, bestScore = Infinity;
      for (let y = 0; y < g.H; y++) {
        for (let x = 0; x < g.W; x++) {
          const kk = key(x, y);
          if ((g.lava && g.lava.has(kk)) || g.holes.has(kk) || obstacleAt(g, x, y) || K.E.cellBlocked(g, x, y) || pieceAt(g, x, y)) continue;
          k.x = x; k.y = y;   // временно, чтобы честно проверить шах
          const near = enemy ? Math.max(Math.abs(x - enemy.x), Math.abs(y - enemy.y)) : 9;
          const score = (near <= 1 ? 10000 : 0) + (K.E.inCheck(g, k.color) ? 1000 : 0)
            + Math.abs(x - hx) + Math.abs(y - hy);
          if (score < bestScore) { bestScore = score; spot = { x, y }; }
        }
      }
      k.x = spot ? spot.x : hx;
      k.y = spot ? spot.y : hy;
      k.stun = 0;
      log(g, `${k.color === 'w' ? 'Белый' : 'Чёрный'} король спрыгнул с обрыва на ${'abcdefgh'[k.x]}${k.y + 1}`, 'event');
    }
    if (doomed.length) {
      const n = doomed.length;
      const word = (n % 10 === 1 && n % 100 !== 11) ? 'фигура'
        : ((n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20)) ? 'фигуры' : 'фигур');
      log(g, `Пропасть забрала ${n} ${word}.`, 'boom');
    }
    K.uiFx(g, 'quake', 5);
    log(g, 'СЖАТИЕ ДОСКИ: теперь 6x6!', 'boom');
  }),

  ev(186, 'Расширение доски (10x10)', 'По краям достраиваются новые линии', (g) => {
    if (g.W >= 10) { log(g, 'Расширять уже некуда.', 'info'); return; }
    g.W = 10; g.H = 10;
    for (let x = 0; x < 10; x++) {
      if (cellFree(g, x, 1)) addPiece(g, 'w', 'p', x, 1, { tag: 'new' });
      if (cellFree(g, x, 8)) addPiece(g, 'b', 'p', x, 8, { tag: 'new' });
    }
    for (const [x, y, c] of [[0, 0, 'w'], [9, 0, 'w'], [0, 9, 'b'], [9, 9, 'b']]) {
      if (cellFree(g, x, y)) addPiece(g, c, 'r', x, y, { tag: 'new' });
    }
    log(g, 'РАСШИРЕНИЕ: доска стала 10x10!', 'event');
  }),

  ev(187, 'Амнезия', 'Каждые 10 секунд две твои фигуры меняются местами', (g) => {
    hook(g, 'amnesia', (gg) => {
      if (gg.ply % 4) return;
      const c = pick(gg, ['w', 'b']);
      const own = gg.pieces.filter(p => p.color === c && p.type !== 'k');
      if (own.length < 2) return;
      const a = pick(gg, own), b = pick(gg, own.filter(x => x !== a));
      if (!b) return;
      const ax = a.x, ay = a.y; a.x = b.x; a.y = b.y; b.x = ax; b.y = ay;
    }, 40);
    log(g, 'АМНЕЗИЯ: фигуры будут сами меняться местами.', 'event');
  }),

  ev(188, 'Кнопка «ЯДЕРКА»', 'Красная кнопка! Кто нажмёт первым — взорвёт полдоски', (g) => {
    g.nukeButton = { until: Date.now() + 12000 };
    K.uiFx(g, 'nukeButton', 12);
    log(g, 'ПОЯВИЛАСЬ КНОПКА «ЯДЕРКА»! Жми!', 'boom');
  }),

  ev(189, 'Скример-капча', 'Перед ударом надо решить капчу за 2 секунды', (g) => {
    g.captcha = { until: Date.now() + 25000 };
    K.uiFx(g, 'captcha', 20);
    log(g, 'СКРИМЕР! Чтобы бить — решай капчу за 2 секунды!', 'boom');
  }),

  ev(190, 'Землетрясение 9 баллов', 'Все фигуры сдвигаются вправо; кто вылетел — в бездну', (g) => {
    for (const p of g.pieces.slice()) {
      p.x += 1;
      if (p.x >= g.W) { removePiece(g, p, { noRecord: true }); log(g, 'Фигура упала в бездну!', 'boom'); }
    }
    for (const o of g.obstacles) o.x = Math.min(g.W - o.w, o.x + 1);
    log(g, 'ЗЕМЛЕТРЯСЕНИЕ! Всё сдвинулось вправо.', 'boom');
  }),

  ev(191, 'Пьяный экран', 'Доска качается и вращается', (g) => {
    K.uiFx(g, 'drunk', 20);
    log(g, 'Пьяный экран: доску повело!', 'event');
  }),

  ev(192, 'Обманка', '10 фейковых фигур-миражей; клик по ним — «ЛОХ!»', (g) => {
    let n = 0;
    for (let i = 0; i < 10; i++) {
      const c = randFree(g);
      if (!c) break;
      addPiece(g, pick(g, ['w', 'b']), pick(g, ['p', 'n', 'b', 'r', 'q']), c.x, c.y, { tag: 'mirage' });
      n++;
    }
    log(g, `На доске ${n} фейковых фигур-миражей!`, 'event');
  }),

  ev(193, 'Двойной таймер', 'Следующие 30 секунд каждый делает по 2 хода', (g) => {
    addMod(g, 'doubletime', 'Двойной таймер', '2 хода за раунд', 18, { doubleMove: true });
    log(g, 'ДВОЙНОЙ ТАЙМЕР! По 2 хода подряд.', 'event');
  }),

  ev(194, 'Случайный бот', 'Один твой ход сделает тупой рандомайзер', (g) => {
    g.botMoves = { w: 1, b: 1 };
    log(g, 'Случайный бот сыграет за вас один ход.', 'event');
  }),

  ev(195, 'Смена размера', 'Пешка раздувается до 2x2 и давит соседей', (g) => {
    const p = pick(g, byType(g, 'p'));
    if (!p) return;
    const x = Math.min(g.W - 2, p.x), y = Math.min(g.H - 2, p.y);
    removePiece(g, p, { noRecord: true });
    K.spawnObstacle(g, { name: 'Раздутая пешка', glyph: '🫧', w: 2, h: 2, x, y, hp: 2 });
    log(g, 'Пешка раздулась до 2x2 и давит соседей!', 'boom');
  }),

  ev(196, 'Обратный отсчёт', 'Бомба на 10 ходов: кто держал больше фигур рядом — проиграл', (g) => {
    primeBomb(g);
    log(g, 'БОМБА ЗАЛОЖЕНА В ЦЕНТРЕ! 10 ходов.', 'boom');
  }),

  ev(197, 'Цветовой дальтонизм', 'Все фигуры становятся серыми', (g) => {
    K.uiFx(g, 'grayPieces', 25);
    log(g, 'Цветовой дальтонизм: все фигуры серые!', 'event');
  }),

  ev(198, 'Перевернутая гравитация', 'Доска поворачивается на 90 градусов', (g) => {
    K.rotateBoard(g);
    K.uiFx(g, 'rot90', 15);
    log(g, 'ГРАВИТАЦИЯ ПЕРЕВЁРНУТА: доска повернулась!', 'event');
  }),

  ev(199, 'Аукцион ходов', 'Кто больше поставил — ходит 3 раза подряд', (g) => {
    const side = pick(g, ['w', 'b']);
    g.extraTurns = 2;
    log(g, `${side === 'w' ? 'Белые' : 'Чёрные'} выиграли аукцион — 3 хода подряд!`, 'event');
  }),

  ev(200, 'Машина времени', 'Все убитые возвращаются зомби', (g) => {
    let n = 0;
    for (const c of ['w', 'b']) {
      const list = (g.captured[c] || []).slice();
      for (const it of list) {
        const cell = randFree(g);
        if (!cell) break;
        const z = addPiece(g, c, it.type, cell.x, cell.y, { tag: 'zombie' });
        z.color = 'x'; n++;
      }
    }
    log(g, `Машина времени: ${n} убитых вернулись зомби!`, 'boom');
  }),

  ev(201, 'Сломанная мышь', 'Клик по клетке срабатывает со сдвигом на 1 клетку', (g) => {
    K.uiFx(g, 'offsetClick', 25);
    addMod(g, 'brokenmouse', 'Сломанная мышь', 'Клик смещается вверх', 25, { clickOffset: true });
    log(g, 'МЫШЬ СЛОМАЛАСЬ! Клик смещается на клетку вверх.', 'event');
  }),

  ev(202, 'Рулетка смерти', 'Каждые 10 секунд расстреливается случайная клетка', (g) => {
    hook(g, 'deathroulette', (gg) => {
      if (gg.ply % 4) return;
      const x = randInt(gg, 0, gg.W - 1), y = randInt(gg, 0, gg.H - 1);
      const p = pieceAt(gg, x, y);
      if (p) { removePiece(gg, p, { noRecord: true }); log(gg, 'Рулетка смерти забрала фигуру!', 'boom'); }
    }, 40);
    log(g, 'РУЛЕТКА СМЕРТИ запущена!', 'boom');
  }),

  ev(203, 'Королевская ротация', 'Оба короля меняются местами в лагерях противника', (g) => {
    const wk = findKing(g, 'w'), bk = findKing(g, 'b');
    if (!wk || !bk) return;
    const wx = wk.x, wy = wk.y;
    wk.x = bk.x; wk.y = bk.y; bk.x = wx; bk.y = wy;
    log(g, 'КОРОЛИ ПОМЕНЯЛИСЬ МЕСТАМИ!', 'boom');
  }),

  ev(204, 'Секретный приказ', 'Тайное задание: доведи пешку до края — получи ферзя', (g, side) => {
    g.mission = { side, until: g.ply + 10, done: false };
    K.uiFx(g, 'mission', 60);
    log(g, `СЕКРЕТНЫЙ ПРИКАЗ для ${side === 'w' ? 'белых' : 'чёрных'}: доведи пешку до последней линии за 5 ходов!`, 'event');
    hook(g, 'mission', (gg) => {
      if (!gg.mission || gg.mission.done) return;
      const last = gg.mission.side === 'w' ? gg.H - 1 : 0;
      if (gg.pieces.some(p => p.color === gg.mission.side && p.type === 'p' && p.y === last)) {
        gg.mission.done = true;
        spawnFor(gg, gg.mission.side, 'q', 1);
        log(gg, 'Приказ выполнен — бесплатный ферзь!', 'good');
      }
    }, 12);
  }),

  ev(205, 'Тетрис', 'Сверху падают каменные блоки', (g) => {
    for (let i = 0; i < 5; i++) {
      const x = randInt(g, 0, g.W - 1);
      addBlocked(g, x, g.H - 1, 20, 'Блок', 'tetris');
      addBlocked(g, x, g.H - 2, 20, 'Блок', 'tetris');
      const p = pieceAt(g, x, g.H - 2); if (p) removePiece(g, p, { noRecord: true });
    }
    log(g, 'ТЕТРИС! Сверху падают блоки.', 'event');
  }),

  ev(206, 'Сапер', 'На клетках цифры — сколько вокруг мин', (g) => {
    for (let i = 0; i < 5; i++) { const c = randFree(g); if (c) g.mines.push({ x: c.x, y: c.y }); }
    for (let i = 0; i < 8; i++) {
      const c = randFree(g); if (!c) break;
      const near = g.mines.filter(m => Math.abs(m.x - c.x) <= 1 && Math.abs(m.y - c.y) <= 1).length;
      addBlocked(g, c.x, c.y, 20, String(Math.min(3, near)) || '1', 'saper');
    }
    log(g, 'САПЁР: на доске мины и цифры-подсказки.', 'event');
  }),

  ev(207, 'Джекпот', 'Крутится 777: три семёрки — три ферзя', (g, side) => {
    if (roll(g, 0.25)) { spawnFor(g, side, 'q', 3); log(g, '777! ДЖЕКПОТ — три ферзя!', 'good'); }
    else log(g, 'Джекпот не выпал. Барабан остановился на вишне.', 'info');
  }),

  ev(208, 'Уменьшение', 'Фигуры становятся крошечными — на клетке может стоять несколько', (g) => {
    for (const p of g.pieces) if (p.type !== 'k') p.shield = Math.max(p.shield, 1);
    spawnFor(g, pick(g, ['w', 'b']), 'p', 4, 'tiny');
    log(g, 'УМЕНЬШЕНИЕ: фигуры стали крошечными!', 'event');
  }),

  ev(209, 'Толстяки', 'Офицеры занимают по 2 клетки и не пролезают в щели', (g) => {
    stall(g, (p) => ['n', 'b', 'r', 'q'].includes(p.type), 1, 'Офицеры растолстели и застряли.');
  }),

  ev(210, 'Музыкальная пауза', 'Пока музыка играет — ходи; оборвалась — фигура сгорает', (g) => {
    K.uiFx(g, 'music', 12);
    log(g, 'МУЗЫКАЛЬНАЯ ПАУЗА! Кто дёрнется после обрыва — потеряет фигуру.', 'event');
    hook(g, 'music', (gg) => {
      if (gg.ply % 3 !== 0) return;
      const side = gg.turn;
      killRandom(gg, side, 1, 'Фигура сгорела на музыкальной паузе!');
    }, 12);
  }),

  ev(211, 'Перепутанные роли', 'Пешки становятся офицерами, офицеры — пешками', (g) => {
    for (const p of g.pieces) {
      if (p.type === 'p') p.type = pick(g, ['n', 'b', 'r']);
      else if (['n', 'b', 'r'].includes(p.type)) p.type = 'p';
    }
    log(g, 'ПЕРЕПУТАННЫЕ РОЛИ! Пешки и офицеры поменялись.', 'event');
  }),

  ev(212, 'Лабиринт', 'На пустых клетках вырастают стены', (g) => {
    let n = 0;
    for (let y = 0; y < g.H; y++) for (let x = 0; x < g.W; x++) {
      if (cellFree(g, x, y) && roll(g, 0.35)) { addBlocked(g, x, y, 30, 'Стена', 'maze'); n++; }
    }
    log(g, `ЛАБИРИНТ: выросло ${n} стен!`, 'event');
  }),

  ev(213, 'Пакман', 'По доске бегает Пакман и жрёт фигуры', (g) => {
    const c = randFree(g) || { x: 0, y: 0 };
    const pac = addPiece(g, 'x', 'q', c.x, c.y, { tag: 'pacman' });
    hook(g, 'pacman', (gg) => {
      if (!gg.pieces.includes(pac)) return;
      const t = nearestPiece(gg, pac.x, pac.y, (p) => p.color !== 'x');
      if (!t) return;
      const nx = pac.x + Math.sign(t.x - pac.x), ny = pac.y + Math.sign(t.y - pac.y);
      if (inBoard(gg, nx, ny) && !obstacleAt(gg, nx, ny)) { pac.x = nx; pac.y = ny; }
      const hit = pieceAt(gg, pac.x, pac.y);
      if (hit && hit !== pac) { removePiece(gg, hit, { noRecord: true }); log(gg, 'Пакман сожрал фигуру!', 'boom'); }
    }, 25);
    log(g, 'ПАКМАН выбежал на доску!', 'event');
  }),

  ev(214, 'Смена перспективы', 'Видно только клетки, куда можно походить', (g) => {
    addMod(g, 'perspective', 'Смена перспективы', 'Туман войны на 1 клетку', 20, { fogRadius: 1 });
    log(g, 'Смена перспективы: видно только свои ходы.', 'event');
  }),

  ev(215, 'Критическая масса', 'Линия, где столкнулись больше 4 фигур, взрывается', (g) => {
    const lines = [];
    for (let y = 0; y < g.H; y++) {
      const onLine = g.pieces.filter(p => p.y === y);
      const colors = new Set(onLine.map(p => p.color));
      if (onLine.length > 4 && colors.size > 1) lines.push({ type: 'row', y });
    }
    for (let x = 0; x < g.W; x++) {
      const onLine = g.pieces.filter(p => p.x === x);
      const colors = new Set(onLine.map(p => p.color));
      if (onLine.length > 4 && colors.size > 1) lines.push({ type: 'col', x });
    }
    let dead = 0;
    const hit = new Set();
    for (const l of lines) {
      const victims = g.pieces.filter(p => (l.type === 'row' ? p.y === l.y : p.x === l.x) && p.type !== 'k');
      for (const p of victims) hit.add(p);
    }
    for (const p of hit) { removePiece(g, p, { noRecord: true }); dead++; }
    log(g, dead ? `КРИТИЧЕСКАЯ МАССА: взорвалось ${lines.length} линий, ${dead} фигур!` : 'Критической массы не набралось.', dead ? 'boom' : 'info');
  }),

  ev(216, 'Поле чудес', 'Барабан: банкрот, приз или плюс', (g, side) => {
    const sector = pick(g, ['bankrupt', 'prize', 'plus']);
    if (sector === 'bankrupt') { killRandom(g, side, 99, 'БАНКРОТ! Все пешки потеряны.'); }
    else if (sector === 'prize') { spawnFor(g, side, 'n', 2); log(g, 'ПРИЗ: +2 коня!', 'good'); }
    else {
      const rooks = g.pieces.filter(p => p.color === side && p.type === 'r');
      for (const r of rooks) { const c = emptyNear(g, r.x, r.y); if (c) addPiece(g, side, 'r', c.x, c.y); }
      log(g, 'ПЛЮС: ладьи удвоились!', 'good');
    }
  }),

  ev(217, 'Эффект бабочки', 'Ход дублируется зеркально на другой стороне', (g) => {
    if (!g.moveHooks) g.moveHooks = [];
    g.moveHooks.push({ id: 'butterfly', fn: (gg, p, from, to) => {
      const mx = gg.W - 1 - to.x, my = to.y;
      if (inBoard(gg, mx, my) && cellFree(gg, mx, my)) {
        const twin = pick(gg, gg.pieces.filter(x => x.color === p.color && x !== p && x.type === 'p')) || null;
        if (twin) { twin.x = mx; twin.y = my; }
      }
    } });
    log(g, 'Эффект бабочки: каждый ход отражается на другой стороне.', 'event');
  }),

  ev(218, 'Анти-кемпер', 'Стоишь на месте 3 хода — бьёт молния', (g) => {
    const last = new Map();
    hook(g, 'anticamp', (gg) => {
      for (const p of gg.pieces.slice()) {
        const pos = key(p.x, p.y);
        const rec = last.get(p.id);
        if (rec && rec.pos === pos) {
          rec.n++;
          if (rec.n >= 3) { removePiece(gg, p, { noRecord: true }); log(gg, 'Молния ударила в кемпера!', 'boom'); }
        } else last.set(p.id, { pos, n: 0 });
      }
    }, 30);
    log(g, 'АНТИ-КЕМПЕР: стой на месте — получишь молнию!', 'boom');
  }),

  ev(219, 'Черно-белое кино', 'Вся графика становится чёрно-белой', (g) => {
    K.uiFx(g, 'bw', 25);
    log(g, 'ЧЁРНО-БЕЛОЕ КИНО: 1920-е на дворе.', 'event');
  }),

  ev(220, 'Киберпанк-взлом', 'Вражеская фигура бьёт своего же союзника', (g, side) => {
    const foe = other(side);
    const hacker = pick(g, g.pieces.filter(p => p.color === foe));
    if (!hacker) return;
    const ally = nearestPiece(g, hacker.x, hacker.y, (p) => p.color === foe && p !== hacker);
    if (ally) { removePiece(g, ally, { noRecord: true }); log(g, 'ВЗЛОМ: вражеская фигура убила своего!', 'boom'); }
  }),

  ev(221, 'Голодные игры', 'Рог Изобилия с оружием: кто добежал — получил пушки', (g) => {
    for (const c of ['w', 'b']) {
      const p = pick(g, g.pieces.filter(x => x.color === c && x.type !== 'k'));
      if (p) { p.hp = 2; p.type = 'q'; p.tag = 'armed'; log(g, `Фигура ${c === 'w' ? 'белых' : 'чёрных'} нашла оружие — стала ферзём с бронёй!`, 'good'); }
    }
  }),

  ev(222, 'Матрица', 'Время замедляется — тяжёлые фигуры еле двигаются', (g) => {
    stall(g, (p) => p.type === 'q' || p.type === 'r', 2, 'МАТРИЦА: тяжёлые фигуры замедлились.');
  }),

  ev(223, 'Побег из тюрьмы', 'Половина армии посажена в углы', (g) => {
    for (const c of ['w', 'b']) {
      const own = g.pieces.filter(p => p.color === c && p.type !== 'k').slice(0, 3);
      const corners = c === 'w' ? [[0, 0], [0, 1], [1, 0]] : [[g.W - 1, g.H - 1], [g.W - 1, g.H - 2], [g.W - 2, g.H - 1]];
      own.forEach((p, i) => {
        const [x, y] = corners[i] || [0, 0];
        if (inBoard(g, x, y)) { p.x = x; p.y = y; p.stun = 2; }
      });
    }
    log(g, 'ПОБЕГ ИЗ ТЮРЬМЫ: часть армии заперта по углам.', 'event');
  }),

  ev(224, 'Судный день', 'Через 30 секунд выживут только фигуры на светлых клетках', (g) => {
    K.uiFx(g, 'doomsday', 15);
    schedule(g, 12, (gg) => {
      for (const p of gg.pieces.slice()) if (((p.x + p.y) % 2) !== 0) removePiece(gg, p, { noRecord: true });
      log(gg, 'СУДНЫЙ ДЕНЬ: тёмные клетки провалились в лаву!', 'boom');
    });
    log(g, 'СУДНЫЙ ДЕНЬ через 15 секунд! Спасайтесь на светлых клетках!', 'boom');
  }),

  ev(225, 'Обратный Судный день', 'Проваливаются светлые клетки — спасайтесь на тёмных', (g) => {
    K.uiFx(g, 'doomsday', 15);
    schedule(g, 12, (gg) => {
      for (const p of gg.pieces.slice()) if (((p.x + p.y) % 2) === 0) removePiece(gg, p, { noRecord: true });
      log(gg, 'ОБРАТНЫЙ СУДНЫЙ ДЕНЬ: светлые клетки провалились!', 'boom');
    });
    log(g, 'ОБРАТНЫЙ СУДНЫЙ ДЕНЬ через 15 секунд!', 'boom');
  }),

  ev(226, 'Свадьба', 'Король и вражеский ферзь влюбляются и уходят в угол', (g) => {
    const k = pick(g, g.pieces.filter(p => p.type === 'k'));
    const q = pick(g, g.pieces.filter(p => p.type === 'q' && (!k || p.color !== k.color)));
    if (!q) return;
    const corner = { x: g.W - 1, y: g.H - 1 };
    for (const p of [k, q]) if (p && cellFree(g, corner.x, corner.y)) { p.x = corner.x; p.y = corner.y; p.stun = 6; }
    log(g, 'СВАДЬБА! Король и ферзь ушли в угол и перестали воевать.', 'event');
  }),

  ev(227, 'Развод', 'После свадьбы половина клеток доски пропадает', (g) => {
    let n = 0;
    for (let y = 0; y < g.H; y++) for (let x = 0; x < g.W; x++) {
      if ((x + y) % 3 === 0 && !g.holes.has(key(x, y))) { K.addHole(g, x, y); n++; }
    }
    log(g, `РАЗВОД: ${n} клеток доски исчезли!`, 'boom');
  }),

  ev(228, 'Воронка', 'Все фигуры кружатся по спирали к центру', (g) => {
    const cx = (g.W - 1) / 2, cy = (g.H - 1) / 2;
    for (const p of g.pieces) {
      const dx = Math.sign(cx - p.x), dy = Math.sign(cy - p.y);
      const nx = p.x + dx, ny = p.y + dy;
      if (inBoard(g, nx, ny) && !obstacleAt(g, nx, ny) && !pieceAt(g, nx, ny)) { p.x = nx; p.y = ny; }
    }
    hook(g, 'funnel', (gg) => {
      for (const p of gg.pieces) {
        const dx = Math.sign(cx - p.x), dy = Math.sign(cy - p.y);
        const nx = p.x + dx, ny = p.y + dy;
        if (inBoard(gg, nx, ny) && !obstacleAt(gg, nx, ny) && !pieceAt(gg, nx, ny)) { p.x = nx; p.y = ny; }
      }
    }, 12);
    log(g, 'ВОРОНКА: всё затягивает в центр!', 'event');
  }),

  ev(229, 'Телепорт-бомба', 'Граната перемешивает фигуры в квадрате 3x3', (g) => {
    const cx = randInt(g, 1, g.W - 2), cy = randInt(g, 1, g.H - 2);
    const list = g.pieces.filter(p => Math.abs(p.x - cx) <= 1 && Math.abs(p.y - cy) <= 1);
    const cells = list.map(p => ({ x: p.x, y: p.y }));
    const mixed = K.shuffle(g, cells);
    list.forEach((p, i) => { p.x = mixed[i].x; p.y = mixed[i].y; });
    log(g, 'Телепорт-бомба перемешала квадрат 3x3!', 'event');
  }),

  ev(230, 'Штрафной удар', 'Твоя ладья бьёт по вражескому королю как в футболе', (g, side) => {
    const k = findKing(g, other(side));
    if (!k) return;
    if (roll(g, 0.5)) {
      removePiece(g, k, { noRecord: true, allowKing: true });
      log(g, 'ПЕНАЛЬТИ ЗАБИТ! Вражеский король снесён.', 'boom');
    } else {
      log(g, 'Вратарь угадал направление — пенальти не забит.', 'good');
    }
  }),

  ev(231, 'Дуэль на револьверах', 'Две пешки выходят на дуэль: 5–35 секунд и выстрел', (g) => {
    const E = require('./engine');
    E.startDuel(g);
  }),

  ev(232, 'Пожар в лесу', 'Огонь перекидывается с фигуры на фигуру', (g) => {
    let burning = [pick(g, g.pieces.filter(p => p.type !== 'k'))].filter(Boolean);
    hook(g, 'forestfire', (gg) => {
      const next = [];
      for (const b of burning) {
        if (!gg.pieces.includes(b)) continue;
        for (const t of gg.pieces) {
          if (t === b || t.color === 'x') continue;
          if (Math.abs(t.x - b.x) + Math.abs(t.y - b.y) === 1 && roll(gg, 0.4)) next.push(t);
        }
      }
      for (const t of next) { removePiece(gg, t, { noRecord: true }); }
      burning = next;
      if (!next.length) K.unhook(gg, 'forestfire');
    }, 30);
    log(g, 'ПОЖАР В ЛЕСУ! Огонь перекидывается между фигурами.', 'boom');
  }),

  ev(233, 'Наводнение', 'Нижние 2 линии затоплены — там ходят только ладьи', (g) => {
    for (let x = 0; x < g.W; x++) for (const y of [0, 1]) {
      addBlocked(g, x, y, 25, 'Вода', 'water');
    }
    hook(g, 'flood', (gg) => {
      for (const p of gg.pieces) {
        if ((p.y <= 1) && p.type !== 'r' && p.color !== 'x') {
          if (p.shield > 0) p.shield--; else if (p.hp > 1) p.hp--; else { removePiece(gg, p, { noRecord: true }); log(gg, 'Фигура утонула в наводнении!', 'boom'); }
        }
      }
    }, 20);
    log(g, 'НАВОДНЕНИЕ! Нижние 2 линии под водой.', 'boom');
  }),

  ev(234, 'Засуха', 'Все фигуры теряют 1 клетку дальности хода', (g) => {
    addMod(g, 'drought', 'Засуха', '−1 к дальности', 20, { weak: 1 });
    log(g, 'ЗАСУХА: все ходят на 1 клетку ближе.', 'event');
  }),

  ev(235, 'Метеорит «Динозавры»', 'Огромный астероид уничтожает всё, кроме пешек', (g) => {
    let n = 0;
    for (const p of g.pieces.slice()) {
      if (p.type !== 'p' && p.type !== 'k') { removePiece(g, p, { noRecord: true }); n++; }
    }
    K.uiFx(g, 'asteroid', 4);
    log(g, `МЕТЕОРИТ! Уничтожено ${n} фигур. Выжили только пешки.`, 'boom');
  }),

  ev(236, 'Возвращение динозавров', 'На доске спавнятся 2 Тираннозавра', (g) => {
    for (let i = 0; i < 2; i++) {
      const c = randFree(g); if (!c) break;
      addPiece(g, 'x', 'q', c.x, c.y, { tag: 'trex' });
    }
    log(g, 'ВОЗВРАЩЕНИЕ ДИНОЗАВРОВ! Два Тираннозавра жрут всех.', 'boom');
  }),

  ev(237, 'Секретный туннель', 'a1 соединяется напрямую с h8', (g) => {
    K.addPortal(g, { x: 0, y: 0 }, { x: g.W - 1, y: g.H - 1 }, ['green', 'green']);
    log(g, 'СЕКРЕТНЫЙ ТУННЕЛЬ a1 → h8 открыт!', 'event');
  }),

  ev(238, 'Бросок кубика D20', '1 — критический промах, 20 — ваншот со взрывом', (g) => {
    const r = randInt(g, 1, 20);
    if (r === 1) { const p = pick(g, g.pieces.filter(x => x.type !== 'k')); if (p) removePiece(g, p, { noRecord: true }); log(g, 'D20: КРИТИЧЕСКИЙ ПРОМАХ — фигура погибла сама!', 'boom'); }
    else if (r === 20) { const t = pick(g, g.pieces.filter(x => x.type !== 'k')); if (t) { attackAll(g, t.x, t.y, 1, null, 'D20: ВАНШОТ 20! Взрыв 3x3.'); } log(g, 'D20: ДВАДЦАТКА!', 'boom'); }
    else log(g, `D20 выбросил ${r}. Ничего особенного.`, 'info');
  }),

  ev(239, 'Пиньята', 'Разбей ослика — посыпятся бонусные фигуры', (g) => {
    K.spawnObstacle(g, {
      name: 'Пиньята', glyph: '🪅', w: 1, h: 1, hp: 1,
      onDestroy: (gg) => {
        for (let i = 0; i < 3; i++) spawnFor(gg, pick(gg, ['w', 'b']), pick(gg, ['n', 'b', 'r', 'q']), 1);
        log(gg, 'Пиньята разбита — посыпались фигуры!', 'good');
      },
    });
    log(g, 'Пиньята подвешена в центре доски!', 'event');
  }),

  ev(240, 'Режим Бога', 'Один ход можно перетащить любую фигуру куда угодно', (g, side) => {
    g.godMode = side;
    K.uiFx(g, 'godmode', 10);
    log(g, 'РЕЖИМ БОГА: следующий ход можно сделать любой фигурой в любое место!', 'boom');
    schedule(g, 4, (gg) => { gg.godMode = null; });
  }),
];

function primeBomb(g) {
  const x = Math.floor(g.W / 2) - 1, y = Math.floor(g.H / 2) - 1;
  g.bomb = { x, y, plies: 10 };
  addBlocked(g, x, y, 12, 'БОМБА', 'bomb');
  hook(g, 'bomb', (gg) => {
    if (!gg.bomb) return;
    gg.bomb.plies--;
    if (gg.bomb.plies <= 0) {
      const b = gg.bomb;
      let w = 0, bl = 0;
      for (const p of gg.pieces) { if (Math.abs(p.x - b.x) <= 1 && Math.abs(p.y - b.y) <= 1) { if (p.color === 'w') w++; else if (p.color === 'b') bl++; } }
      attackAll(gg, b.x, b.y, 2, null, 'БОМБА РВАНУЛА!');
      if (w !== bl) log(gg, `Бомба: ${w > bl ? 'чёрные' : 'белые'} были ближе — они проиграли.`, 'boom');
      gg.bomb = null;
      K.unhook(gg, 'bomb');
      if (w > bl) K.E.endGame(gg, 'b', 'Взрыв бомбы');
      else if (bl > w) K.E.endGame(gg, 'w', 'Взрыв бомбы');
    }
  }, 20);
}
