'use strict';
/* Блок 5 (241–300): школьный угар, мемы и абсолютный бред. */
const K = require('./eventkit');
const {
  key, inBoard, pieceAt, obstacleAt, cellFree, otherColor, addPiece, removePiece, log, boom,
  pick, randInt, roll, byType, randFree, addBlocked, addMod, stall, scatter, tpRandom,
  killRandom, spawnFor, spawnAt, attackAll, nearestPiece, emptyNear, schedule, hook, findKing,
} = K;

function ev(n, name, desc, apply) { return { n, name, desc, block: 5, apply }; }
function other(side) { return side === 'w' ? 'b' : 'w'; }
const TYPE_RU = { p: 'пешка', n: 'конь', b: 'слон', r: 'ладья', q: 'ферзь', k: 'король' };

module.exports = [
  ev(241, 'Бутылка-мутант (5x5)', 'Бутылка 5x5: поднимается в воздух и падает в тень в случайный момент — 2–3 раза', (g) => {
    const total = 2 + Math.floor(g.rng() * 2);
    K.E.startBottle(g, { size: 5, total, name: 'Бутылка-мутант' });
    log(g, `БУТЫЛКА-МУТАНТ 5x5: тень ляжет на доску, и она рухнет внезапно — всего ${total} раз(а).`, 'boom');
  }),

  ev(242, 'Пачка кириешек', 'Рассыпалась по 12 клеткам: пока не съешь — не атакуешь', (g) => {
    for (let i = 0; i < 12; i++) { const c = randFree(g); if (c) addBlocked(g, c.x, c.y, 12, '🍿', 'snack'); }
    addMod(g, 'kirieshki', 'Кириешки', 'Никто не может бить, пока не съест', 10, { noCapture: true });
    log(g, 'КИРИЕШКИ РАССЫПАНЫ! Пока не поешь — не дерёшься.', 'event');
  }),

  ev(243, 'Вызов к директору', 'Самая активная фигура врага уходит на 4 хода', (g, side) => {
    const foe = other(side);
    const worst = g.pieces.filter(p => p.color === foe && p.type !== 'k').sort((a, b) => (g.stats.captures[b.id] || 0) - (g.stats.captures[a.id] || 0))[0];
    if (!worst) return;
    worst.stun = 4;
    log(g, 'Самую активную фигуру врага вызвали к директору на 4 хода.', 'good');
  }),

  ev(244, 'Звонок на перемену', 'Все фигуры бегут к краям доски — центр пустеет', (g) => {
    for (const p of g.pieces) {
      const edge = { x: p.x < g.W / 2 ? 0 : g.W - 1, y: p.y < g.H / 2 ? 0 : g.H - 1 };
      const spot = emptyNear(g, edge.x, edge.y);
      if (spot) { p.x = spot.x; p.y = spot.y; }
    }
    log(g, 'ЗВОНОК НА ПЕРЕМЕНУ! Все побежали к стенам.', 'event');
  }),

  ev(245, 'Училка зашла в класс', 'Все обязаны ходить строго классически', (g) => {
    g.modifiers = [];
    K.recomputeRules(g);
    addMod(g, 'teacher', 'Училка в классе', 'Только классические правила', 12, {});
    log(g, 'УЧИЛКА ЗАШЛА! Все приколы отключаются — играем классику.', 'event');
  }),

  ev(246, 'Шпаргалка', 'Можно отменить один свой ход', (g, side) => {
    g.undoRequests = g.undoRequests || {};
    g.undoRequests[side] = 1;
    K.uiFx(g, 'undo', 30);
    log(g, 'ШПАРГАЛКА: один ход можно отменить!', 'good');
  }),

  ev(247, 'Сменка забыта', 'Пешки скользят и падают, пропуская ход', (g) => {
    stall(g, (p) => p.type === 'p', 1, 'Пешки забыли сменку и попадали.');
  }),

  ev(248, 'Туалетная бумага', 'Белая дорожка через доску — по ней бегают как по шоссе', (g) => {
    const y = randInt(g, 2, g.H - 3);
    for (let x = 0; x < g.W; x++) K.addAsphalt(g, x, y);
    log(g, `Туалетная бумага раскатана по ${y + 1}-й горизонтали — это шоссе!`, 'event');
  }),

  ev(249, 'Голубь на доске', 'Прилетает голубь и раскидывает 5 фигур', (g) => {
    for (let i = 0; i < 5; i++) { const p = pick(g, g.pieces); if (p) tpRandom(g, p); }
    log(g, 'ГОЛУБЬ прилетел и раскидал фигуры!', 'event');
  }),

  ev(250, 'Кот на клавиатуре', 'Три случайные фигуры делают рандомные прыжки', (g) => {
    for (let i = 0; i < 3; i++) { const p = pick(g, g.pieces); if (p) tpRandom(g, p); }
    const moves = ['FF', 'Ctrl+Z', 'Alt+F4', 'WASD'];
    log(g, `КОТ ПРОШЁЛСЯ ПО КЛАВИАТУРЕ (${pick(g, moves)})!`, 'event');
  }),

  ev(251, 'Шашлыки на майские', 'Пешки вокруг мангала перестают воевать', (g) => {
    K.spawnObstacle(g, { name: 'Мангал', glyph: '🍢', w: 1, h: 1, x: 3, y: 4 });
    stall(g, (p) => p.type === 'p' && Math.abs(p.x - 3) <= 2 && Math.abs(p.y - 4) <= 2, 3, 'Пешки у мангала жарят мясо и не воюют.');
  }),

  ev(252, 'Бабка у подъезда', 'Проклинает проходящие мимо d4 фигуры — они становятся пешками', (g) => {
    hook(g, 'babka', (gg) => {
      for (const p of gg.pieces) {
        if (p.type === 'k' || p.type === 'p') continue;
        if (Math.abs(p.x - 3) + Math.abs(p.y - 3) <= 1) { p.type = 'p'; p.tag = 'cursed'; log(gg, 'Бабка прокляла фигуру — теперь это пешка!', 'event'); }
      }
    }, 20);
    log(g, 'Бабка у подъезда вышла на охоту (рядом с d4)!', 'event');
  }),

  ev(253, 'Маршрутка №228', 'Забирает 4 фигуры и везёт через доску', (g) => {
    const victims = g.pieces.filter(p => p.type !== 'k').slice(0, 4);
    for (const p of victims) { const c = randFree(g); if (c) { p.x = c.x; p.y = c.y; } }
    if (roll(g, 0.2)) stall(g, (p) => victims.includes(p), 2, 'Маршрутка заглохла посреди доски!');
    log(g, 'МАРШРУТКА №228 прокатила 4 фигуры по доске.', 'event');
  }),

  ev(254, 'Ремонт дорог', '8 клеток разрыты экскаватором до конца партии', (g) => {
    for (let i = 0; i < 8; i++) { const c = randFree(g); if (c) addBlocked(g, c.x, c.y, Infinity, 'Раскопки', 'pit'); }
    log(g, 'РЕМОНТ ДОРОГ: 8 клеток перекопаны навсегда.', 'event');
  }),

  ev(255, 'Отключение света', 'Доска в темноте, виден только курсор', (g) => {
    K.uiFx(g, 'lightsout', 20);
    log(g, 'ОТКЛЮЧЕНИЕ СВЕТА! Виден только курсор.', 'event');
  }),

  ev(256, 'Скидки в Пятёрочке', 'За убитую пешку дают нового коня', (g) => {
    if (!g.moveHooks) g.moveHooks = [];
    g.moveHooks.push({ id: 'discount', fn: (gg, p, from, to) => {
      const t = pieceAt(gg, to.x, to.y);
      if (t && t.type === 'p' && t.color !== p.color) {
        const c = emptyNear(gg, p.x, p.y);
        if (c) { addPiece(gg, p.color, 'n', c.x, c.y, { tag: 'discount' }); log(gg, 'Скидка в Пятёрочке: за пешку дали коня!', 'good'); }
      }
    } });
    log(g, 'СКИДКИ В ПЯТЁРОЧКЕ! Пешки в 2 раза дешевле.', 'event');
  }),

  ev(257, 'Битва экстрасенсов', 'Враг угадывает, где спрятан твой король', (g) => {
    const k = findKing(g, pick(g, ['w', 'b']));
    if (!k) return;
    tpRandom(g, k);
    log(g, 'БИТВА ЭКСТРАСЕНСОВ: король телепортирован, враг ищет.', 'event');
  }),

  ev(258, 'ОМОН в дверь', 'Выбивают стенку доски и залетают 4 спецназовца', (g) => {
    spawnFor(g, 'x', 'n', 4, 'omon');
    log(g, 'ОМОН В ДВЕРЬ! Четыре спецназовца со щитами.', 'boom');
  }),

  ev(259, 'Пчелиный улей', 'Кто заденет f4 — за ним погонится рой пчёл', (g) => {
    K.spawnObstacle(g, { name: 'Пчелиный улей', glyph: '🐝', w: 1, h: 1, x: 5, y: 3, hp: 1 });
    hook(g, 'bees', (gg) => {
      for (const p of gg.pieces) {
        if (p.tag === 'bees') continue;
        if (Math.abs(p.x - 5) + Math.abs(p.y - 3) <= 1) { p.tag = 'bees'; p.stun = 1; log(gg, 'Рой пчёл погнался за фигурой!', 'event'); }
      }
    }, 20);
    log(g, 'ПЧЕЛИНЫЙ УЛЕЙ появился на f4!', 'event');
  }),

  ev(260, 'Скейтборд', 'Пешка встаёт на скейт и едет через всю доску', (g) => {
    const p = pick(g, byType(g, 'p'));
    if (!p) return;
    const dir = p.color === 'w' ? 1 : -1;
    for (let step = 0; step < 6; step++) {
      const ny = p.y + dir;
      if (!inBoard(g, p.x, ny) || obstacleAt(g, p.x, ny)) break;
      const t = pieceAt(g, p.x, ny);
      if (t) { if (t.color !== p.color) removePiece(g, t, { noRecord: true }); else break; }
      p.y = ny;
    }
    log(g, 'Пешка уехала на скейте через всю доску!', 'event');
  }),

  ev(261, 'Драка за гаражами', 'Два коня дерутся 1 на 1 вне доски', (g) => {
    const a = pick(g, g.pieces.filter(p => p.type === 'n' && p.color === 'w'));
    const b = pick(g, g.pieces.filter(p => p.type === 'n' && p.color === 'b'));
    if (!a || !b) { log(g, 'Драка не началась — не нашлось двух коней.', 'info'); return; }
    const winner = roll(g, 0.5) ? a : b;
    const loser = winner === a ? b : a;
    removePiece(g, loser, { noRecord: true });
    log(g, `ДРАКА ЗА ГАРАЖАМИ: конь ${winner.color === 'w' ? 'белых' : 'чёрных'} победил!`, 'boom');
  }),

  ev(262, 'Пельмени сварились', 'Все фигуры на 1 ход бегут на кухню (верхний ряд)', (g) => {
    for (const p of g.pieces) {
      const spot = emptyNear(g, randInt(g, 0, g.W - 1), g.H - 1);
      if (spot) { p.x = spot.x; p.y = spot.y; p.stun = 1; }
    }
    log(g, 'ПЕЛЬМЕНИ СВАРИЛИСЬ! Все на кухню, верхний ряд!', 'event');
  }),

  ev(263, 'SV_CHEATS 1', 'Noclip: фигуры проходят сквозь всё и появляются с другой стороны', (g) => {
    addMod(g, 'noclip', 'SV_CHEATS 1', 'Noclip: края доски — порталы', 20, { wrapEdges: true, ghostAllies: true });
    log(g, 'SV_CHEATS 1: ВКЛЮЧЁН NOCLIP!', 'event');
  }),

  ev(264, 'Змейка (Nokia 3310)', 'Ферзь превращается в голову змейки с хвостом', (g, side) => {
    const q = g.pieces.find(p => p.type === 'q' && p.color === side) || pick(g, g.pieces.filter(p => p.color === side));
    if (!q) return;
    q.tag = 'snake';
    let last = { x: q.x, y: q.y };
    for (let i = 0; i < 3; i++) {
      const c = emptyNear(g, last.x, last.y);
      if (!c) break;
      addPiece(g, side, 'p', c.x, c.y, { tag: 'snake-tail' });
      last = c;
    }
    log(g, 'ЗМЕЙКА! Ферзь стал головой с хвостом из пешек.', 'event');
  }),

  ev(265, 'Сапер-камикадзе с тапком', 'Убивает любую фигуру, но сам застревает в полу', (g, side) => {
    const victim = pick(g, g.pieces.filter(p => p.color === other(side)));
    if (!victim) return;
    removePiece(g, victim, { noRecord: true });
    const own = pick(g, g.pieces.filter(p => p.color === side && p.type !== 'k'));
    if (own) { own.stun = 4; log(g, 'Диверсант выполнил задание и застрял в полу.', 'boom'); }
  }),

  ev(266, 'Магнитная рыбалка', 'Удочка вытаскивает случайную фигуру с доски', (g) => {
    const p = pick(g, g.pieces.filter(x => x.type !== 'k'));
    if (!p) return;
    removePiece(g, p, { noRecord: true });
    log(g, `Магнитная удочка утащила ${TYPE_RU[p.type]}!`, 'event');
  }),

  ev(267, 'Праздник ВДВ', 'Все кони прыгают в фонтан в центре и не уходят', (g) => {
    for (const n of byType(g, 'n')) {
      const spot = emptyNear(g, Math.floor(g.W / 2), Math.floor(g.H / 2));
      if (spot) { n.x = spot.x; n.y = spot.y; n.stun = 2; }
    }
    K.spawnObstacle(g, { name: 'Фонтан', glyph: '⛲', w: 1, h: 1, hp: 2 });
    log(g, 'ПРАЗДНИК ВДВ! Кони купаются в фонтане.', 'event');
  }),

  ev(268, 'Геймерский стул', 'Король садится в кресло и уворачивается от 1 мата', (g) => {
    for (const c of ['w', 'b']) {
      const k = findKing(g, c);
      if (k) { k.shield = Math.max(k.shield, 2); k.tag = 'gamer'; }
    }
    log(g, 'ГЕЙМЕРСКИЙ СТУЛ: короли получили +100 к реакции.', 'good');
  }),

  ev(269, 'Лаг интернета (пинг 999)', 'Ходы срабатывают с задержкой', (g) => {
    addMod(g, 'lag', 'Пинг 999', 'Часть фигур залипает', 16, {});
    hook(g, 'lag', (gg) => {
      if (gg.ply % 2) return;
      const p = pick(gg, gg.pieces.filter(x => x.type !== 'k'));
      if (p) p.stun = Math.max(p.stun, 1);
    }, 16);
    log(g, 'ПИНГ 999! Фигуры залипают на ходах.', 'event');
  }),

  ev(270, 'Синий экран смерти', 'Экран синеет, а когда отвисает — полдоски перемешано', (g) => {
    K.uiFx(g, 'bsod', 4);
    schedule(g, 2, (gg) => {
      scatter(gg, (p) => roll(gg, 0.5));
      K.dedupePieces(gg);
      log(gg, 'BSOD прошёл. Половина фигур поменялась местами.', 'boom');
    });
    log(g, 'СИНИЙ ЭКРАН СМЕРТИ!', 'boom');
  }),

  ev(271, 'Троянский конь', 'Врагу дарят золотого коня, из которого вылезут пешки', (g, side) => {
    const foe = other(side);
    const c = randFree(g);
    if (!c) return;
    const horse = addPiece(g, foe, 'n', c.x, c.y, { tag: 'trojan' });
    log(g, 'Врагу подарили золотого коня. Что-то тут не так...', 'event');
    schedule(g, 6, (gg) => {
      if (!gg.pieces.includes(horse)) return;
      removePiece(gg, horse, { noRecord: true });
      for (let i = 0; i < 4; i++) {
        const spot = emptyNear(gg, horse.x, horse.y);
        if (spot) addPiece(gg, side, 'p', spot.x, spot.y, { tag: 'trojan-out' });
      }
      log(gg, 'ТРОЯНСКИЙ КОНЬ РАСКРЫТ! Пешки вылезли в тылу врага.', 'boom');
    });
  }),

  ev(272, 'Камень-ножницы-бумага', 'Перед каждым ударом 5 секунд на камень/ножницы/бумагу. Бот выбирает случайно, не успел — съедают твою фигуру', (g) => {
    addMod(g, 'rps', 'Камень-ножницы-бумага', 'Перед ударом играем КНБ (5 секунд)', 20, { rps: true });
    log(g, 'КАМЕНЬ-НОЖНИЦЫ-БУМАГА! Каждый удар теперь разыгрывается на КНБ.', 'event');
  }),

  ev(273, 'Рекламная пауза', 'Баннер 3x2 с рекламой блокирует центр: гараж, мусор или квартира', (g) => {
    const ads = ['garage', 'trash', 'flat'];
    const ad = ads[Math.floor(g.rng() * ads.length)];
    const titles = { garage: 'РЕКЛАМА: ПРОДАМ ГАРАЖ', trash: 'РЕКЛАМА: ПРОДАМ МУСОР', flat: 'РЕКЛАМА: ПРОДАМ КВАРТИРУ' };
    K.spawnObstacle(g, { name: titles[ad], glyph: '🪧', w: 3, h: 2, x: 2, y: 3, hp: 2, meta: { ad } });
    log(g, 'РЕКЛАМНАЯ ПАУЗА! Баннер перекрыл центр.', 'event');
  }),

  ev(274, 'Спидран по шахматам', 'Ивенты начинают падать каждые 10 секунд', (g) => {
    g.eventEvery = 10000;
    K.uiFx(g, 'speedrun', 30);
    log(g, 'СПИДРАН! Ивенты теперь каждые 10 секунд.', 'boom');
  }),

  ev(275, 'Босс-вертолет', 'Кружит над доской и поливает пулемётом линию', (g) => {
    hook(g, 'heli', (gg) => {
      if (gg.ply % 2) return;
      const y = randInt(gg, 0, gg.H - 1);
      for (const p of gg.pieces.slice()) if (p.y === y) { if (p.shield > 0) p.shield--; else removePiece(gg, p, { noRecord: true }); }
      log(gg, `Вертолёт обстрелял ${y + 1}-ю горизонталь!`, 'boom');
    }, 24);
    K.uiFx(g, 'heli', 25);
    log(g, 'БОСС-ВЕРТОЛЁТ над доской!', 'boom');
  }),

  ev(276, 'Кротовая нора', 'Пешки могут нырнуть на a2 и вынырнуть на g7', (g) => {
    K.addPortal(g, { x: 0, y: 1 }, { x: 6, y: 6 }, ['brown', 'brown']);
    log(g, 'КРОТОВАЯ НОРА: a2 ↔ g7 открыто для пешек.', 'event');
  }),

  ev(277, 'Стеклянная доска', 'Клетки трескаются и рассыпаются в пропасть', (g) => {
    for (let i = 0; i < 6; i++) { const c = randFree(g); if (c) K.addHole(g, c.x, c.y); }
    log(g, 'СТЕКЛЯННАЯ ДОСКА: часть клеток рассыпалась!', 'boom');
  }),

  ev(278, 'Бросок табуретки', 'Король кидает трон через доску, но сам застревает', (g, side) => {
    const foe = other(side);
    const victim = pick(g, g.pieces.filter(p => p.color === foe));
    if (victim) removePiece(g, victim, { noRecord: true });
    const k = findKing(g, side);
    if (k) k.stun = 3;
    log(g, 'КОРОЛЬ ШВЫРНУЛ ТАБУРЕТКУ! Сам теперь не может двигаться.', 'boom');
  }),

  ev(279, 'Мутация «Краб»', 'Все фигуры ходят только влево и вправо', (g) => {
    addMod(g, 'crab', 'Мутация «Краб»', 'Только вбок', 16, { sidewaysOnly: true });
    log(g, 'МУТАЦИЯ «КРАБ»! Все ходят боком.', 'event');
  }),

  ev(280, 'Кенгуру', 'Все фигуры прыгают только через 1 клетку', (g) => {
    addMod(g, 'kangaroo', 'Кенгуру', 'Все прыгают через клетку', 16, { jumpAny: true, weak: 1 });
    log(g, 'КЕНГУРУ! Все прыгают через клетку.', 'event');
  }),

  ev(281, 'Пылесос «Тайфун»', 'Засасывает всех пешек и выплёвывает в центре', (g) => {
    const pawns = byType(g, 'p');
    const types = pawns.map(p => ({ color: p.color }));
    for (const p of pawns) removePiece(g, p, { noRecord: true });
    schedule(g, 4, (gg) => {
      for (const t of types) {
        const c = emptyNear(gg, Math.floor(gg.W / 2), Math.floor(gg.H / 2));
        if (c) addPiece(gg, t.color, 'p', c.x, c.y);
      }
      log(gg, 'Пылесос выплюнул пешек в центр!', 'event');
    });
    log(g, 'ПЫЛЕСОС «ТАЙФУН» засосал всех пешек!', 'boom');
  }),

  ev(282, 'Дискотека 90-х', 'На красных клетках танцуют, на зелёных бьют вдвойне', (g) => {
    K.uiFx(g, 'disco', 25);
    addMod(g, 'disco', 'Дискотека', 'Бить можно только на клетках одного цвета', 16, { parityCapture: true });
    log(g, 'ДИСКОТЕКА 90-Х! Клетки мигают неоном.', 'event');
  }),

  ev(283, 'Посылка с Алиэкспресса', 'Внутри супер-ферзь или кирпич, который раздавит открывшего', (g) => {
    const c = randFree(g);
    if (!c) return;
    const box = K.spawnObstacle(g, { name: 'Посылка', glyph: '📦', w: 1, h: 1, x: c.x, y: c.y, hp: 1 });
    if (!box) return;
    const good = roll(g, 0.5);
    box.onDestroy = (gg) => {
      if (good) { spawnFor(gg, pick(gg, ['w', 'b']), 'q', 1); log(gg, 'В посылке был СУПЕР-ФЕРЗЬ!', 'good'); }
      else { attackAll(gg, box.x, box.y, 1, null, 'В посылке был КИРПИЧ — он раздавил открывшего!'); }
    };
    log(g, 'Пришла посылка с Алиэкспресса. Открывать?', 'event');
  }),

  ev(284, 'Снежки', 'Три попадания замораживают фигуру в снеговика', (g) => {
    for (const p of g.pieces) p.tag = p.tag || 'snow';
    addMod(g, 'snow', 'Снежки', 'Каждое попадание замораживает', 16, { paralysisAura: true });
    K.uiFx(g, 'snow', 20);
    log(g, 'СНЕЖКИ! Три попадания — и ты снеговик.', 'event');
  }),

  ev(285, 'Двойной урон в спину', 'Атака сзади уничтожает и фигуру за ней', (g) => {
    if (!g.moveHooks) g.moveHooks = [];
    g.moveHooks.push({ id: 'backstab', fn: (gg, p, from, to) => {
      const dx = to.x - from.x, dy = to.y - from.y;
      const bx = to.x + dx, by = to.y + dy;
      const behind = pieceAt(gg, bx, by);
      if (behind && behind.color !== p.color) { removePiece(gg, behind, { noRecord: true }); log(gg, 'УДАР В СПИНУ: фигура за целью тоже уничтожена!', 'boom'); }
    } });
    log(g, 'ДВОЙНОЙ УРОН В СПИНУ активирован!', 'event');
  }),

  ev(286, 'Анти-материя', 'Белая и чёрная пешки при столкновении аннигилируют', (g) => {
    hook(g, 'antimatter', (gg) => {
      for (const a of gg.pieces.filter(p => p.type === 'p' && p.color === 'w')) {
        for (const b of gg.pieces.filter(p => p.type === 'p' && p.color === 'b')) {
          if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) <= 1) {
            boom(gg, a.x, a.y, 0, null);
            log(gg, 'АНТИ-МАТЕРИЯ: пешки аннигилировали со взрывом!', 'boom');
            return;
          }
        }
      }
    }, 24);
    log(g, 'АНТИ-МАТЕРИЯ: пешки врагов аннигилируют при встрече.', 'boom');
  }),

  ev(287, 'Царь горы', 'Кто удержит центральные 4 клетки 3 хода — победит', (g) => {
    let w = 0, b = 0;
    hook(g, 'kinghill', (gg) => {
      const center = (p) => p.x >= Math.floor(gg.W / 2) - 1 && p.x <= Math.floor(gg.W / 2) && p.y >= Math.floor(gg.H / 2) - 1 && p.y <= Math.floor(gg.H / 2);
      const wHere = gg.pieces.some(p => p.color === 'w' && center(p));
      const bHere = gg.pieces.some(p => p.color === 'b' && center(p));
      if (wHere && !bHere) { w++; b = 0; } else if (bHere && !wHere) { b++; w = 0; } else { w = 0; b = 0; }
      if (w >= 6) { K.E.endGame(gg, 'w', 'Царь горы: белые удержали центр'); }
      if (b >= 6) { K.E.endGame(gg, 'b', 'Царь горы: чёрные удержали центр'); }
    }, 30);
    log(g, 'ЦАРЬ ГОРЫ! Держи центр 3 полных хода.', 'event');
  }),

  ev(288, 'Перезагрузка Вселенной', 'Фигуры возвращаются на старт, но мутации остаются', (g) => {
    for (const p of g.pieces) {
      const back = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
      const idx = p.color === 'w' ? 0 : 0;
      const home = p.color === 'w' ? 0 : g.H - 1;
      const pawnHome = p.color === 'w' ? 1 : g.H - 2;
      if (p.type === 'k' && cellFree(g, Math.floor(g.W / 2), home)) { p.x = Math.floor(g.W / 2); p.y = home; }
      else if (p.type === 'p' && cellFree(g, p.x, pawnHome)) { p.y = pawnHome; }
      else if (cellFree(g, p.x, home)) { p.y = home; }
    }
    K.dedupePieces(g);
    log(g, 'ПЕРЕЗАГРУЗКА ВСЕЛЕННОЙ! Фигуры вернулись на старт.', 'event');
  }),

  ev(289, 'Скелеты из шкафа', 'На месте каждой убитой фигуры встаёт скелет', (g) => {
    let n = 0;
    for (const c of ['w', 'b']) {
      for (const it of (g.captured[c] || [])) {
        const cell = randFree(g); if (!cell) break;
        addPiece(g, 'x', 'p', cell.x, cell.y, { tag: 'skeleton' }); n++;
      }
    }
    log(g, `СКЕЛЕТЫ ИЗ ШКАФА: ${n} скелетов вылезли на доску!`, 'boom');
  }),

  ev(290, 'Лазертаг', 'Никто не умирает — срубленные возвращаются на базу', (g) => {
    addMod(g, 'lasertag', 'Лазертаг', 'Срубленные возрождаются на базе', 24, { respawnOnDeath: true });
    log(g, 'ЛАЗЕРТАГ! Фигуры больше не умирают — только респавн.', 'good');
  }),

  ev(291, 'Побег королей', 'Короли бегут к границе; сбежал — только тот, кто реально вышел за доску, по пути короля можно съесть', (g) => {
    g.escapeRule = true;            // короли уязвимы, пока бегут
    K.uiFx(g, 'escape', 25);
    hook(g, 'kingsescape', (gg) => {
      for (const c of ['w', 'b']) {
        const k = findKing(gg, c);
        if (!k) continue;
        const targetY = c === 'w' ? gg.H - 1 : 0;
        if (k.y === targetY) {
          // до края дошёл — но это ещё не побег: нужен шаг ЗА доску
          if (k.atEdge) { K.E.escapeKing(gg, c); return; }
          k.atEdge = true;
          log(gg, `${c === 'w' ? 'Белый' : 'Чёрный'} король у самой границы — ещё полуход и он уйдёт с доски!`, 'warn');
          continue;
        }
        k.atEdge = false;
        const ny = k.y + Math.sign(targetY - k.y);
        if (inBoard(gg, k.x, ny) && !obstacleAt(gg, k.x, ny) && !pieceAt(gg, k.x, ny)) {
          k.y = ny;
        } else {
          for (const dx of [-1, 1]) {
            const nx = k.x + dx;
            if (inBoard(gg, nx, k.y) && !obstacleAt(gg, nx, k.y) && !pieceAt(gg, nx, k.y)) { k.x = nx; break; }
          }
        }
      }
    }, 30);
    K.schedule(g, 30, () => { g.escapeRule = false; });
    log(g, 'ПОБЕГ КОРОЛЕЙ! Сбежать можно только переступив границу доски — и короля можно съесть по пути.', 'boom');
  }),

  ev(292, 'Гигантский палец Бога', 'Раз в 10 секунд с неба тычет палец и плющит фигуру', (g) => {
    hook(g, 'godfinger', (gg) => {
      if (gg.ply % 4) return;
      const p = pick(gg, gg.pieces.filter(x => x.type !== 'k'));
      if (!p) return;
      removePiece(gg, p, { noRecord: true });
      log(gg, 'ПАЛЕЦ БОГА плющит фигуру!', 'boom');
    }, 40);
    log(g, 'ГИГАНТСКИЙ ПАЛЕЦ БОГА появился над доской.', 'boom');
  }),

  ev(293, 'Бомба с проводами', 'Встань на бомбу и перережь правильный провод', (g) => {
    const x = randInt(g, 1, g.W - 2), y = randInt(g, 1, g.H - 2);
    g.wireBomb = { x, y, until: Date.now() + 10000 };
    addBlocked(g, x, y, 12, 'БОМБА', 'bomb');
    K.uiFx(g, 'wireBomb', 10);
    log(g, 'БОМБА С ПРОВОДАМИ! 10 секунд на обезвреживание.', 'boom');
    schedule(g, 6, (gg) => {
      if (!gg.wireBomb) return;
      attackAll(gg, gg.wireBomb.x, gg.wireBomb.y, 2, null, 'БОМБА РВАНУЛА!');
      gg.wireBomb = null;
    });
  }),

  ev(294, 'Клонирование боссов', 'Если на доске есть босс — появляется второй', (g) => {
    const boss = g.obstacles.find(o => o.w >= 2 && o.h >= 2);
    if (!boss) { log(g, 'Клонировать некого — боссов нет.', 'info'); return; }
    const copy = K.spawnObstacle(g, { name: boss.name + ' (клон)', glyph: boss.glyph, w: boss.w, h: boss.h, hp: boss.hp === Infinity ? Infinity : boss.hp, meta: Object.assign({}, boss.meta) });
    log(g, `Появился клон ${boss.name}!`, 'boom');
  }),

  ev(295, 'Обмен инвентарём', 'Пешки и кони меняются местами', (g) => {
    for (const p of g.pieces) {
      if (p.type === 'p') p.type = 'n';
      else if (p.type === 'n') p.type = 'p';
    }
    log(g, 'ОБМЕН ИНВЕНТАРЁМ! Пешки и кони поменялись.', 'event');
  }),

  ev(296, 'Гравитационная подушка', 'Фигуры отталкиваются от краёв к центру', (g) => {
    for (const p of g.pieces) {
      const cx = Math.floor(g.W / 2), cy = Math.floor(g.H / 2);
      for (let i = 0; i < 2; i++) {
        const nx = p.x + Math.sign(cx - p.x), ny = p.y + Math.sign(cy - p.y);
        if (inBoard(g, nx, ny) && !pieceAt(g, nx, ny) && !obstacleAt(g, nx, ny)) { p.x = nx; p.y = ny; } else break;
      }
    }
    log(g, 'ГРАВИТАЦИОННАЯ ПОДУШКА: всех стянуло к центру.', 'event');
  }),

  ev(297, 'Супер-финал «Мясорубка»', 'Все пешки на доске превращаются в Ферзей', (g) => {
    for (const p of g.pieces) if (p.type === 'p') p.type = 'q';
    log(g, 'МЯСОРУБКА! Все пешки стали ФЕРЗЯМИ!', 'boom');
  }),

  ev(298, 'Спящий режим', 'Половина фигур засыпает с Zzz', (g) => {
    const list = g.pieces.filter(p => p.type !== 'k');
    for (const p of list) if (roll(g, 0.5)) { p.stun = 3; p.tag = 'sleep'; }
    log(g, 'СПЯЩИЙ РЕЖИМ: половина фигур уснула.', 'event');
  }),

  ev(299, 'Охота на ведьм', 'Сруби «ведьму» — сгорит половина армии врага', (g, side) => {
    const foe = other(side);
    const witch = pick(g, g.pieces.filter(p => p.color === foe && p.type !== 'k'));
    if (!witch) return;
    witch.tag = 'witch';
    hook(g, 'witchhunt', (gg) => {
      if (gg.pieces.includes(witch)) return;
      const half = gg.pieces.filter(p => p.color === foe && p.type !== 'k');
      for (const p of half.slice(0, Math.floor(half.length / 2))) removePiece(gg, p, { noRecord: true });
      log(gg, 'ВЕДЬМА СОЖЖЕНА — половина армии врага сгорела!', 'boom');
      K.unhook(gg, 'witchhunt');
    }, 40);
    log(g, 'ОХОТА НА ВЕДЬМ: одна фигура врага — ведьма. Найди её!', 'event');
  }),

  ev(300, 'АПОКАЛИПСИС', 'Бутылка 4x4, гражданская война, гололёд и ивенты каждые 10 секунд', (g) => {
    // бутылка работает по новым правилам: тень, ожидание 5–60 с, падение
    K.E.startBottle(g, { size: 4, total: 3 });
    let n = 0;
    for (const c of ['w', 'b']) {
      const own = g.pieces.filter(p => p.color === c && p.type !== 'k');
      for (const p of own) if (roll(g, 0.4)) { p.color = 'x'; p.tag = 'red'; n++; }
    }
    addMod(g, 'apocalypse', 'АПОКАЛИПСИС', 'Гололёд до конца партии', 60, { slideUntilBlocked: true });
    g.eventEvery = 10000;
    K.uiFx(g, 'apocalypse', 20);
    log(g, `АПОКАЛИПСИС!!! ${n} фигур стали сепаратистами. Гололёд. Ивенты каждые 10 секунд.`, 'boom');
  }),
];
