'use strict';
/* Блок 3 (111–180): мутации, суперспособности и слом правил движения. */
const K = require('./eventkit');
const {
  key, inBoard, pieceAt, obstacleAt, cellFree, otherColor, addPiece, removePiece, log, boom,
  pick, randInt, roll, pieces, byType, randFree, addBlocked, addMod, removeMod, stall, scatter,
  tpRandom, killRandom, spawnFor, spawnAt, addPortal, attackAll, nearestPiece, emptyNear,
  schedule, hook, findKing,
} = K;

function ev(n, name, desc, apply) { return { n, name, desc, block: 3, apply }; }
function other(side) { return side === 'w' ? 'b' : 'w'; }
const TYPE_RU = { p: 'пешка', n: 'конь', b: 'слон', r: 'ладья', q: 'ферзь', k: 'король' };

module.exports = [
  ev(111, 'Пьяные кони', 'Кони ходят как слоны, а слоны — буквой Г', (g) => {
    addMod(g, 'drunk', 'Пьяные кони', 'Кони = слоны, слоны = кони', 24, { knightAsBishop: true, bishopAsKnight: true });
    log(g, 'Кони и слоны перепутали, как ходить!', 'event');
  }),

  ev(112, 'Снайперские ладьи', 'Ладьи стреляют по прямой, не сходя с места', (g) => {
    addMod(g, 'snipers', 'Снайперские ладьи', 'Ладья бьёт на расстоянии', 30, { rookSniper: true });
    log(g, 'Ладьи стали снайперскими: бьют и остаются на месте.', 'event');
  }),

  ev(113, 'Шахид-пешки', 'Погибшая пешка взрывается в радиусе 3x3', (g) => {
    addMod(g, 'shahid', 'Шахид-пешки', 'Пешка взрывается при гибели', 30, { explodePawns: true });
    log(g, 'Пешки обвязались взрывчаткой!', 'boom');
  }),

  ev(114, 'Бессмертный король с дробовиком', 'Король не получает мат и стреляет на 2 клетки', (g) => {
    addMod(g, 'immortal', 'Бессмертный король', 'Шах игнорируется, король стреляет', 20, { ignoreCheck: true });
    hook(g, 'king-shotgun', (gg) => {
      if (gg.ply % 2) return;
      for (const c of ['w', 'b']) {
        const k = findKing(gg, c);
        if (!k) continue;
        const t = nearestPiece(gg, k.x, k.y, (p) => p.color === other(c) && Math.abs(p.x - k.x) <= 2 && Math.abs(p.y - k.y) <= 2);
        if (t && roll(gg, 0.5)) { removePiece(gg, t, { noRecord: true }); log(gg, 'Король выстрелил из дробовика!', 'boom'); }
      }
    }, 20);
    log(g, 'Короли вооружились дробовиками и стали бессмертными!', 'boom');
  }),

  ev(115, 'Ферзь-вампир', 'Каждое убийство ферзём воскрешает твою пешку', (g) => {
    hook(g, 'vampire', (gg) => {
      for (const q of gg.pieces.filter(p => p.type === 'q')) {
        if (gg.ply % 3) break;
        const caps = gg.stats.captures[q.id] || 0;
        if (caps > 0 && roll(gg, 0.5)) {
          spawnFor(gg, q.color, 'p', 1);
          log(gg, 'Ферзь-вампир воскресил пешку!', 'good');
        }
      }
    }, 30);
    log(g, 'Ферзи стали вампирами!', 'event');
  }),

  ev(116, 'Гололед', 'Слайдеры скользят до упора и не могут остановиться', (g) => {
    addMod(g, 'ice', 'Гололёд', 'Фигуры скользят до упора', 24, { slideUntilBlocked: true });
    log(g, 'ГОЛОЛЁД! Ладьи и слоны скользят до препятствия.', 'event');
  }),

  ev(117, 'Магнитные бури', 'Все фигуры ходят только по диагонали', (g) => {
    addMod(g, 'magstorm', 'Магнитные бури', 'Только диагонали', 20, { allDiagonalOnly: true });
    log(g, 'Магнитная буря: только диагонали!', 'event');
  }),

  ev(118, 'Прямолинейность', 'Все фигуры ходят только по прямым', (g) => {
    addMod(g, 'straight', 'Прямолинейность', 'Только прямые линии', 20, { allStraightOnly: true });
    log(g, 'Прямолинейность: только прямые линии!', 'event');
  }),

  ev(119, 'Лунная гравитация', 'Любая фигура перепрыгивает через другие', (g) => {
    addMod(g, 'moon', 'Лунная гравитация', 'Все прыгают через фигуры', 24, { jumpAny: true });
    log(g, 'Лунная гравитация: фигуры прыгают через всех!', 'event');
  }),

  ev(120, 'Пешки-ракеты', 'Пешки могут ходить на 1, 2 или 3 клетки', (g) => {
    addMod(g, 'rocketp', 'Пешки-ракеты', 'Пешка идёт до 3 клеток', 24, { pawnStepMax: 3 });
    log(g, 'Пешки превратились в ракеты!', 'event');
  }),

  ev(121, 'Задний ход', 'Пешки ходят и бьют только назад', (g) => {
    addMod(g, 'backwards', 'Задний ход', 'Пешки идут назад', 20, { pawnBackward: true });
    log(g, 'Пешки развернулись и идут назад!', 'event');
  }),

  ev(122, 'Берсерк', 'Фигура после убийства обязана сделать ещё ход', (g) => {
    addMod(g, 'berserk', 'Берсерк', 'Убийство даёт лишний ход', 24, { berserk: true });
    log(g, 'БЕРСЕРК! Убийство даёт дополнительный ход.', 'event');
  }),

  ev(123, 'Призраки', 'Фигуры проходят сквозь союзников', (g) => {
    addMod(g, 'ghosts', 'Призраки', 'Проход сквозь своих', 24, { ghostAllies: true });
    log(g, 'Фигуры стали призраками и проходят сквозь своих.', 'event');
  }),

  ev(124, 'Рикошет', 'Слон отражается от края доски и летит дальше', (g) => {
    addMod(g, 'ricochet', 'Рикошет', 'Слоны отражаются от краёв (край = портал)', 20, { wrapEdges: true });
    log(g, 'Слоны отражаются от краёв доски!', 'event');
  }),

  ev(125, 'Телекинез', 'Вражеская пешка сдвигается на 1 клетку', (g, side) => {
    const p = pick(g, g.pieces.filter(x => x.color === other(side) && x.type === 'p'));
    if (!p) return;
    tpRandom(g, p);
    log(g, 'Телекинез: вражеская пешка сдвинута!', 'event');
  }),

  ev(126, 'Клонирование', 'Случайная фигура делится пополам', (g) => {
    const p = pick(g, g.pieces.filter(x => x.type !== 'k'));
    if (!p) return;
    const c = emptyNear(g, p.x, p.y);
    if (!c) return;
    const clone = addPiece(g, p.color, p.type, c.x, c.y, { tag: 'clone' });
    clone.hp = 1;
    log(g, `Фигура клонирована: ${TYPE_RU[p.type]}!`, 'event');
  }),

  ev(127, 'Некромант', 'Слон воскрешает убитую фигуру на месте гибели', (g) => {
    const b = pick(g, g.pieces.filter(x => x.type === 'b'));
    if (!b) return;
    let revived = false;
    for (const c of ['w', 'b']) {
      const list = g.captured[c] || [];
      if (!list.length) continue;
      const it = list.pop();
      const spot = emptyNear(g, b.x, b.y) || randFree(g);
      if (spot) { addPiece(g, c, it.type, spot.x, spot.y, { tag: 'undead' }); revived = true; }
      break;
    }
    log(g, revived ? 'Некромант воскресил павшего!' : 'Некроманту некого воскрешать.', revived ? 'good' : 'info');
  }),

  ev(128, 'Броня 3-го класса', 'Ладьи и короли получают 2 ХП', (g) => {
    for (const p of g.pieces) if (p.type === 'r' || p.type === 'k') p.hp = Math.max(p.hp, 2);
    log(g, 'Ладьи и короли надели броню (+1 ХП).', 'good');
  }),

  ev(129, 'Паразит', 'Съеденная фигура заражает убийцу — он лопается через 2 хода', (g) => {
    const attacker = pick(g, g.pieces.filter(p => (g.stats.captures[p.id] || 0) > 0));
    if (!attacker) {
      const q = pick(g, g.pieces.filter(p => p.type !== 'k'));
      if (q) { q.tag = 'parasite'; schedule(g, 5, (gg) => { if (gg.pieces.includes(q)) { attackAll(gg, q.x, q.y, 1, null, 'Паразит разорвал носителя!'); removePiece(gg, q, { noRecord: true }); } }); }
      log(g, 'Паразит внедрён в случайную фигуру!', 'boom');
      return;
    }
    attacker.tag = 'parasite';
    schedule(g, 4, (gg) => {
      if (gg.pieces.includes(attacker)) {
        attackAll(gg, attacker.x, attacker.y, 1, null, 'Паразит разорвал носителя!');
        removePiece(gg, attacker, { noRecord: true });
      }
    });
    log(g, 'Убийца заражён паразитом!', 'boom');
  }),

  ev(130, 'Сверхскорость', 'Кони делают двойной прыжок за один ход', (g) => {
    for (const p of g.pieces) if (p.type === 'n') { p.type = 'q'; p.tag = 'superknight'; }
    schedule(g, 10, (gg) => {
      for (const p of gg.pieces) if (p.tag === 'superknight') { p.type = 'n'; p.tag = null; }
      log(gg, 'Кони вернулись к обычным прыжкам.', 'info');
    });
    log(g, 'КОНИ НА СВЕРХСКОРОСТИ! Ходят как ферзи.', 'event');
  }),

  ev(131, 'Магнитное отталкивание', 'Фигуры отпрыгивают друг от друга', (g) => {
    for (const p of g.pieces.slice()) {
      for (const q of g.pieces) {
        if (p === q || p.color === q.color) continue;
        if (Math.abs(p.x - q.x) + Math.abs(p.y - q.y) <= 1) tpRandom(g, p);
      }
    }
    log(g, 'Магнитное отталкивание: фигуры разлетелись.', 'event');
  }),

  ev(132, 'Невидимость', 'Все фигуры врага — одинаковые чёрные силуэты', (g, viewer) => {
    addMod(g, 'invisible', 'Невидимость', 'Типы вражеских фигур скрыты', 24, { hideTypes: true });
    log(g, 'Фигуры противника превратились в безымянные силуэты.', 'event');
  }),

  ev(133, 'Хамелеон', 'Фигура меняет свой тип после каждого хода', (g) => {
    hook(g, 'chameleon', (gg) => {
      if (gg.ply % 2) return;
      const p = pick(gg, gg.pieces.filter(x => x.type !== 'k' && x.type !== 'p'));
      if (!p) return;
      p.type = pick(gg, ['p', 'n', 'b', 'r', 'q']);
      log(gg, `Фигура стала ${TYPE_RU[p.type]}!`, 'event');
    }, 30);
    log(g, 'Хамелеон: фигуры меняют тип каждый ход.', 'event');
  }),

  ev(134, 'Тяжелая поступь', 'Ладьи при приземлении раскидывают соседей', (g) => {
    hook(g, 'heavystep', (gg) => {
      for (const p of gg.pieces) {
        if (p.type !== 'r') continue;
        for (const t of gg.pieces) {
          if (t === p) continue;
          if (Math.abs(t.x - p.x) <= 1 && Math.abs(t.y - p.y) <= 1) tpRandom(gg, t);
        }
      }
    }, 20);
    log(g, 'Тяжёлая поступь ладей раскидывает всех вокруг!', 'event');
  }),

  ev(135, 'Снайперский прицел', 'Фигуры бьют через всю карту сквозь препятствия', (g) => {
    addMod(g, 'scope', 'Снайперский прицел', '+4 к дальности, игнор препятствий', 16, { extraReach: 4, jumpAny: true });
    log(g, 'Все взяли снайперский прицел!', 'event');
  }),

  ev(136, 'Дальнобойные пешки', 'Пешки бьют на 2 клетки по диагонали', (g) => {
    addMod(g, 'longpawn', 'Дальнобойные пешки', 'Пешка бьёт на 2 клетки', 24, { pawnCaptureReach: 2 });
    log(g, 'Пешки научились бить на 2 клетки!', 'event');
  }),

  ev(137, 'Обмен телами', 'Фигуры меняются местами вместо убийства', (g, side) => {
    const own = pick(g, g.pieces.filter(p => p.color === side));
    const foe = pick(g, g.pieces.filter(p => p.color === other(side)));
    if (!own || !foe) return;
    const ox = own.x, oy = own.y;
    own.x = foe.x; own.y = foe.y; foe.x = ox; foe.y = oy;
    log(g, 'Обмен телами: фигуры поменялись местами.', 'event');
  }),

  ev(138, 'Медик', 'Пешка-медик раздаёт щиты соседям', (g, side) => {
    let who = side === 'b' ? 'b' : 'w';
    let medic = pick(g, byType(g, 'p').filter(p => p.color === who));
    if (!medic) {
      // у выбранной стороны пешек нет — медик уходит к другой
      who = who === 'w' ? 'b' : 'w';
      medic = pick(g, byType(g, 'p').filter(p => p.color === who));
    }
    if (!medic) { log(g, 'Медику не нашлось пешки — эффект пропал.', 'info'); return; }
    medic.tag = 'medic';
    hook(g, 'medic', (gg) => {
      if (!gg.pieces.includes(medic)) return;
      for (const p of gg.pieces) {
        if (p.color === medic.color && Math.abs(p.x - medic.x) <= 1 && Math.abs(p.y - medic.y) <= 1) p.shield = Math.max(p.shield, 1);
      }
    }, 20);
    log(g, `Пешка-медик у ${who === 'w' ? 'белых' : 'чёрных'}: раздаёт щиты соседям и не может бить.`, 'good');
  }),

  ev(139, 'Пиромант', 'Слон оставляет за собой огненный след', (g) => {
    hook(g, 'pyro', (gg) => {
      for (const b of gg.pieces.filter(p => p.type === 'b')) {
        for (let dx = -1; dx <= 1; dx++) {
          const x = b.x + dx, y = b.y;
          if (inBoard(gg, x, y) && roll(gg, 0.4)) addBlocked(gg, x, y, 4, 'Огонь', 'fire');
        }
      }
    }, 16);
    log(g, 'Слоны-пироманты поджигают всё вокруг!', 'boom');
  }),

  ev(140, 'Ослепление', 'Видно только на 2 клетки вокруг своих фигур', (g) => {
    addMod(g, 'blind', 'Ослепление', 'Туман войны: видно на 2 клетки', 24, { fogRadius: 2 });
    log(g, 'ОСЛЕПЛЕНИЕ! Доска погрузилась в туман.', 'event');
  }),

  ev(141, 'Квантовая запутанность', 'Две твои фигуры связаны: двинул одну — сдвинулась вторая', (g, side) => {
    const own = g.pieces.filter(p => p.color === side && p.type !== 'k');
    if (own.length < 2) return;
    const a = own[0], b = own[1];
    if (!g.moveHooks) g.moveHooks = [];
    g.moveHooks.push({ id: 'tether', fn: (gg, p, from, to) => {
      if (!gg.pieces.includes(a) || !gg.pieces.includes(b)) return;
      const src = p === a ? b : p === b ? a : null;
      if (!src) return;
      const dx = to.x - from.x, dy = to.y - from.y;
      const nx = src.x + dx, ny = src.y + dy;
      if (inBoard(gg, nx, ny) && !obstacleAt(gg, nx, ny) && !pieceAt(gg, nx, ny)) { src.x = nx; src.y = ny; }
    } });
    log(g, 'Квантовая запутанность: две фигуры связаны лучом!', 'event');
  }),

  ev(142, 'Гравитационный коллапс', 'Всех тянет к левому краю доски', (g) => {
    for (const p of g.pieces) {
      let nx = p.x;
      while (nx > 0 && !obstacleAt(g, nx - 1, p.y) && !pieceAt(g, nx - 1, p.y)) nx--;
      p.x = nx;
    }
    log(g, 'Гравитационный коллапс: всех прижало к краю a!', 'event');
  }),

  ev(143, 'Антигравитация', 'Всех уносит к верхнему краю доски', (g) => {
    for (const p of g.pieces) {
      let ny = p.y;
      while (ny < g.H - 1 && !obstacleAt(g, p.x, ny + 1) && !pieceAt(g, p.x, ny + 1)) ny++;
      p.y = ny;
    }
    log(g, 'Антигравитация: все улетели к 8-й горизонтали!', 'event');
  }),

  ev(144, 'Каменная кожа', 'Пешек могут убить только пешка или конь', (g) => {
    addMod(g, 'stone', 'Каменная кожа', 'Пешек не берут ферзи, ладьи и слоны', 24, { pawnImmuneHeavy: true });
    log(g, 'Пешки окаменели: тяжёлые фигуры их не берут.', 'event');
  }),

  ev(145, 'Берсерк-король', 'Король ходит как ферзь и обязан бить', (g) => {
    addMod(g, 'kingqueen', 'Берсерк-король', 'Король ходит как ферзь, но обязан бить', 12, { kingAsQueen: true, mustCapture: true });
    log(g, 'КОРОЛЬ-БЕРСЕРК! Ходит как ферзь и обязан бить.', 'event');
  }),

  ev(146, 'Мимикрия', 'Слоны притворяются ладьями до первого убийства', (g) => {
    for (const p of g.pieces) if (p.type === 'b') p.tag = 'mimic';
    addMod(g, 'mimic', 'Мимикрия', 'Слоны ходят как ладьи', 16, {});
    log(g, 'Слоны притворяются ладьями!', 'event');
  }),

  ev(147, 'Взрывная волна', 'Любое убийство оглушает всех в радиусе 1', (g) => {
    addMod(g, 'shockwave', 'Взрывная волна', 'Убийство оглушает соседей', 24, { paralysisAura: true });
    log(g, 'Взрывная волна: убийства оглушают всех рядом.', 'event');
  }),

  ev(148, 'Хрупкий лёд', 'Клетка, с которой ушла фигура, проваливается', (g) => {
    if (!g.moveHooks) g.moveHooks = [];
    g.moveHooks.push({ id: 'brittle', fn: (gg, p, from) => {
      if (roll(gg, 0.5)) K.addHole(gg, from.x, from.y);
    } });
    log(g, 'Хрупкий лёд: доска проваливается под фигурами!', 'boom');
  }),

  ev(149, 'Кровавый ритуал', 'Пожертвуй 2 пешки — воскреснет Ферзь', (g, side) => {
    const pawns = g.pieces.filter(p => p.color === side && p.type === 'p').slice(0, 2);
    for (const p of pawns) removePiece(g, p, { noRecord: true });
    if (pawns.length === 2) { spawnFor(g, side, 'q', 1); log(g, 'Кровавый ритуал: ферзь воскрешён!', 'good'); }
    else log(g, 'Для ритуала не хватило пешек.', 'info');
  }),

  ev(150, 'Супер-прыжок', 'Конь прыгает куда угодно, но потом спит', (g) => {
    const n = pick(g, byType(g, 'n'));
    if (!n) return;
    n.type = 'q'; n.tag = 'superjump'; n.stun = 1;
    schedule(g, 8, (gg) => { if (gg.pieces.includes(n)) { n.type = 'n'; n.tag = null; } });
    log(g, 'Конь получил супер-прыжок (но поспит).', 'event');
  }),

  ev(151, 'Лазерный луч', 'Ферзи сжигают всю линию перед собой', (g) => {
    addMod(g, 'laser', 'Лазерный луч', 'Ферзь бьёт по всей линии', 20, { queenSniper: true });
    log(g, 'Ферзи зарядили лазеры!', 'event');
  }),

  ev(152, 'Зомби-вирус', 'Убитая фигура встаёт зелёным зомби', (g) => {
    addMod(g, 'zombie', 'Зомби-вирус', 'Убитые встают зомби', 30, { zombieOnDeath: true });
    log(g, 'ЗОМБИ-ВИРУС! Убитые фигуры встают снова.', 'boom');
  }),

  ev(153, 'Щит Капитана Америки', 'Ладья бьёт и возвращается на место', (g) => {
    addMod(g, 'shieldthrow', 'Щит Капитана Америки', 'Ладья бьёт без перемещения', 24, { rookSniper: true });
    log(g, 'Ладьи кидают щиты и возвращаются!', 'event');
  }),

  ev(154, 'Телепорт-удар', 'Слоны бьют на противоположный край доски', (g) => {
    addMod(g, 'tpstrike', 'Телепорт-удар', 'Слоны бьют симметрично через доску', 20, { wrapEdges: true });
    log(g, 'Слоны бьют через всю доску насквозь!', 'event');
  }),

  ev(155, 'Слияние', 'Две соседние пешки сливаются в коня', (g) => {
    for (const p of g.pieces.filter(x => x.type === 'p').slice()) {
      if (!g.pieces.includes(p)) continue;
      const mate = g.pieces.find(q => q !== p && q.type === 'p' && q.color === p.color && Math.abs(q.x - p.x) + Math.abs(q.y - p.y) === 1);
      if (mate) {
        removePiece(g, mate, { noRecord: true });
        p.type = 'n';
        log(g, 'Две пешки слились в коня!', 'event');
        break;
      }
    }
  }),

  ev(156, 'Деградация', 'Каждый ход случайная фигура понижается в звании', (g) => {
    hook(g, 'degrade', (gg) => {
      if (gg.ply % 2) return;
      const p = pick(gg, gg.pieces.filter(x => ['q', 'r', 'b', 'n'].includes(x.type)));
      if (!p) return;
      p.type = ({ q: 'r', r: 'b', b: 'n', n: 'p' })[p.type];
      log(gg, `Деградация: фигура стала ${TYPE_RU[p.type]}.`, 'event');
    }, 24);
    log(g, 'ДЕГРАДАЦИЯ! Фигуры понижаются в звании.', 'event');
  }),

  ev(157, 'Эволюция', 'Каждый ход случайная пешка повышается в звании', (g) => {
    hook(g, 'evolve', (gg) => {
      if (gg.ply % 2) return;
      const p = pick(gg, gg.pieces.filter(x => x.type === 'p' || x.type === 'n' || x.type === 'b'));
      if (!p) return;
      p.type = ({ p: 'n', n: 'b', b: 'r', r: 'q' })[p.type] || 'q';
      log(gg, `Эволюция: фигура стала ${TYPE_RU[p.type]}!`, 'good');
    }, 24);
    log(g, 'ЭВОЛЮЦИЯ! Фигуры растут в звании.', 'good');
  }),

  ev(158, 'Отражение', 'Убийца погибает вместе с жертвой', (g) => {
    addMod(g, 'reflect', 'Отражение', 'Атакующий погибает вместе с целью', 20, { reflectDamage: true });
    log(g, 'Отражение: убийца умирает вместе с жертвой!', 'event');
  }),

  ev(159, 'Шокер', 'Конь парализует всех врагов вокруг себя', (g) => {
    for (const n of byType(g, 'n')) {
      for (const p of g.pieces) {
        if (p.color !== n.color && Math.abs(p.x - n.x) <= 1 && Math.abs(p.y - n.y) <= 1) p.stun = Math.max(p.stun, 1);
      }
    }
    log(g, 'Шокер: кони парализовали соседей!', 'boom');
  }),

  ev(160, 'Неудержимый', 'Сходившая фигура неуязвима до своего следующего хода', (g) => {
    if (!g.moveHooks) g.moveHooks = [];
    g.moveHooks.push({ id: 'unstoppable', fn: (gg, p) => { p.shield = Math.max(p.shield, 1); } });
    log(g, 'Сходившая фигура получает щит до своего следующего хода.', 'event');
  }),

  ev(161, 'Трус', 'Пешки убегают от вражеских ферзей', (g) => {
    hook(g, 'coward', (gg) => {
      for (const p of gg.pieces.filter(x => x.type === 'p')) {
        const q = gg.pieces.find(x => x.type === 'q' && x.color !== p.color && Math.abs(x.x - p.x) <= 2 && Math.abs(x.y - p.y) <= 2);
        if (q) tpRandom(gg, p);
      }
    }, 16);
    log(g, 'Пешки в панике убегают от ферзей!', 'event');
  }),

  ev(162, 'Гарпун', 'Ладьи притягивают врагов к себе', (g) => {
    hook(g, 'harpoon', (gg) => {
      for (const r of gg.pieces.filter(x => x.type === 'r')) {
        const t = nearestPiece(gg, r.x, r.y, (p) => p.color !== r.color);
        if (!t) continue;
        const nx = t.x + Math.sign(r.x - t.x), ny = t.y + Math.sign(r.y - t.y);
        if (inBoard(gg, nx, ny) && !pieceAt(gg, nx, ny) && !obstacleAt(gg, nx, ny)) { t.x = nx; t.y = ny; }
      }
    }, 20);
    log(g, 'Ладьи стреляют гарпунами и притягивают врагов!', 'event');
  }),

  ev(163, 'Двойник', 'Ферзь оставляет голограмму, враг теряет ход', (g, side) => {
    const q = g.pieces.find(p => p.type === 'q' && p.color === side);
    if (!q) return;
    const c = emptyNear(g, q.x, q.y);
    if (c) {
      const holo = addPiece(g, side, 'q', c.x, c.y, { tag: 'holo' });
      hook(g, 'holo', (gg) => {
        if (!gg.pieces.includes(holo) && gg.holoBroke !== true) { gg.holoBroke = true; log(gg, 'Враг срубил голограмму и потерял ход!', 'good'); }
      }, 20);
    }
    log(g, 'Ферзь создал голограмму!', 'event');
  }),

  ev(164, 'Перегрузка', 'Фигура, сходившая 3 раза подряд, взрывается', (g) => {
    const counter = {};
    if (!g.moveHooks) g.moveHooks = [];
    g.moveHooks.push({ id: 'overheat', fn: (gg, p) => {
      if (!p) return;
      counter[p.id] = (counter[p.id] || 0) + 1;
      if (counter[p.id] >= 3) {
        attackAll(gg, p.x, p.y, 1, null, 'Фигура перегрелась и взорвалась!');
        removePiece(gg, p, { noRecord: true });
        counter[p.id] = 0;
      }
    } });
    log(g, 'Перегрузка: три хода подряд — и взрыв!', 'boom');
  }),

  ev(165, 'Мастер паркура', 'Пешки перепрыгивают через других пешек', (g) => {
    addMod(g, 'parkour', 'Мастер паркура', 'Пешки идут до 3 клеток', 20, { pawnStepMax: 3 });
    log(g, 'Пешки научились паркуру!', 'event');
  }),

  ev(166, 'Слепота', 'Слоны ходят только по тёмным клеткам', (g) => {
    addMod(g, 'bishopblind', 'Слепота', 'Слоны только по тёмным клеткам', 20, { bishopDarkOnly: true });
    log(g, 'Слоны ослепли и видят только тёмные клетки.', 'event');
  }),

  ev(167, 'Критическое попадание', 'Каждая 3-я атака бьёт по площади 3x3', (g) => {
    let n = 0;
    if (!g.moveHooks) g.moveHooks = [];
    g.moveHooks.push({ id: 'crit', fn: (gg, p, from, to) => {
      const t = pieceAt(gg, to.x, to.y);
      n++;
      if (n % 3 === 0) attackAll(gg, to.x, to.y, 1, null, 'КРИТИЧЕСКОЕ ПОПАДАНИЕ 3x3!');
    } });
    log(g, 'Критическое попадание: каждая 3-я атака бьёт по площади!', 'boom');
  }),

  ev(168, 'Замедление времени', 'Тяжёлые фигуры ходят только через ход', (g) => {
    stall(g, (p) => p.type === 'q' || p.type === 'r', 1, 'Замедление времени: тяжёлые фигуры тормозят.');
    hook(g, 'slowtime', (gg) => {
      for (const p of gg.pieces) if ((p.type === 'q' || p.type === 'r') && gg.ply % 2) p.stun = Math.max(p.stun, 1);
    }, 20);
    log(g, 'Замедление времени!', 'event');
  }),

  ev(169, 'Бумеранг', 'После убийства фигура отскакивает на исходную клетку', (g) => {
    addMod(g, 'boomerang', 'Бумеранг', 'Атакующий возвращается назад', 24, { boomerang: true });
    log(g, 'Бумеранг: после удара фигура возвращается!', 'event');
  }),

  ev(170, 'Святая земля', 'На d4, d5, e4, e5 нельзя никого бить', (g) => {
    addMod(g, 'holy', 'Святая земля', 'В центре нельзя бить', 24, { sanctuary: true });
    log(g, 'Святая земля: центр доски — зона перемирия.', 'good');
  }),

  ev(171, 'Проклятая земля', 'Закончил ход в центре — стал другой фигурой', (g) => {
    hook(g, 'cursed', (gg) => {
      for (const p of gg.pieces) {
        if (p.x >= 3 && p.x <= 4 && p.y >= 3 && p.y <= 4 && p.type !== 'k') {
          p.type = pick(gg, ['p', 'n', 'b', 'r', 'q']);
          p.tag = 'cursed';
        }
      }
    }, 20);
    log(g, 'Проклятая земля в центре доски!', 'boom');
  }),

  ev(172, 'Мясник', 'Слон оставляет лужу крови — через неё не пройти', (g) => {
    hook(g, 'butcher', (gg) => {
      for (const b of gg.pieces.filter(p => p.type === 'b')) {
        if ((gg.stats.captures[b.id] || 0) > 0) addBlocked(gg, b.x, b.y, 4, 'Кровь', 'blood');
      }
    }, 20);
    log(g, 'Слоны-мясники оставляют кровавые лужи.', 'event');
  }),

  ev(173, 'Стелс-режим', 'Типы фигур противника скрыты, пока он не убьёт', (g) => {
    addMod(g, 'stealth', 'Стелс-режим', 'Вражеские фигуры скрыты', 24, { hideTypes: true });
    log(g, 'Включён стелс-режим: враг не видит типы фигур.', 'event');
  }),

  ev(174, 'Смена полярности', 'Белые бьют только на тёмных клетках, чёрные — на светлых', (g) => {
    addMod(g, 'polarity', 'Смена полярности', 'Бить можно только на клетках другого цвета', 20, { parityCapture: true });
    log(g, 'Смена полярности: бить можно только на клетках другого цвета!', 'event');
  }),

  ev(175, 'Близнецы', 'Если один слон убит — второй телепортируется на его место', (g) => {
    hook(g, 'twins', (gg) => {
      for (const c of ['w', 'b']) {
        const bs = gg.pieces.filter(p => p.type === 'b' && p.color === c);
        if (bs.length === 0) {
          const captured = (gg.captured[c] || []).some(x => x.type === 'b');
          if (captured) {
            const spot = randFree(gg);
            if (spot) { addPiece(gg, c, 'b', spot.x, spot.y, { tag: 'twin' }); log(gg, 'Близнец-слон телепортировался и мстит!', 'event'); }
          }
        }
      }
    }, 30);
    log(g, 'Слоны-близнецы связаны!', 'event');
  }),

  ev(176, 'Удар с разбега', 'Ладья сносит соседей жертвы (сплэш)', (g) => {
    if (!g.moveHooks) g.moveHooks = [];
    g.moveHooks.push({ id: 'rush', fn: (gg, p, from, to) => {
      if (p.type !== 'r') return;
      const dist = Math.abs(to.x - from.x) + Math.abs(to.y - from.y);
      if (dist >= 3) attackAll(gg, to.x, to.y, 1, p.color, 'Ладья снесла всех вокруг!');
    } });
    log(g, 'Удар с разбега: ладья сносит соседей!', 'event');
  }),

  ev(177, 'Пешка-терминатор', 'Одна пешка становится бессмертной и бьёт даже короля', (g) => {
    const p = pick(g, byType(g, 'p'));
    if (!p) return;
    p.hp = 99; p.shield = 3; p.tag = 'terminator'; p.type = 'q';
    log(g, 'ПЕШКА-ТЕРМИНАТОР активирована!', 'boom');
  }),

  ev(178, 'Размен', 'Король и пешка меняются местами', (g, side) => {
    const k = g.pieces.find(p => p.type === 'k' && p.color === side);
    const p = g.pieces.find(x => x.type === 'p' && x.color === side);
    if (!k || !p) return;
    const kx = k.x, ky = k.y;
    k.x = p.x; k.y = p.y; p.x = kx; p.y = ky;
    log(g, 'Размен: король поменялся местом с пешкой!', 'event');
  }),

  ev(179, 'Вихрь', 'Вокруг ферзя кружатся 4 пешки-спутника', (g) => {
    const q = pick(g, byType(g, 'q'));
    if (!q) return;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = q.x + dx, y = q.y + dy;
      if (inBoard(g, x, y) && cellFree(g, x, y)) addPiece(g, q.color, 'p', x, y, { tag: 'satellite' });
    }
    log(g, 'Вокруг ферзя появились 4 пешки-спутника!', 'event');
  }),

  ev(180, 'Реинкарнация', 'Погибший ферзь возрождается двумя пешками', (g) => {
    hook(g, 'reincarnation', (gg) => {
      for (const c of ['w', 'b']) {
        const hasQ = gg.pieces.some(p => p.type === 'q' && p.color === c);
        const hadQ = (gg.captured[c] || []).some(x => x.type === 'q');
        if (!hasQ && hadQ && !gg.reincarnated) {
          gg.reincarnated = true;
          spawnFor(gg, c, 'p', 2);
          log(gg, 'Реинкарнация: ферзь вернулся двумя пешками!', 'good');
        }
      }
    }, 30);
    log(g, 'Реинкарнация включена: ферзь возродится пешками.', 'event');
  }),
];
