'use strict';
/* Блок 2 (51–110): войны, фракции, политика и экономика. */
const K = require('./eventkit');
const {
  key, inBoard, pieceAt, obstacleAt, cellFree, otherColor, addPiece, removePiece, log, boom,
  pick, randInt, roll, pieces, byType, randFree, addBlocked, addMod, removeMod, stall, scatter,
  tpRandom, killRandom, spawnFor, spawnAt, addPortal, attackAll, nearestPiece, emptyNear,
  schedule, hook, findKing, value,
} = K;

function ev(n, name, desc, apply) { return { n, name, desc, block: 2, apply }; }
function other(side) { return side === 'w' ? 'b' : 'w'; }

module.exports = [
  ev(51, 'Гражданская война', '30% белых и 30% чёрных становятся красными сепаратистами', (g) => {
    let n = 0;
    for (const c of ['w', 'b']) {
      const own = g.pieces.filter(p => p.color === c && p.type !== 'k');
      const cnt = Math.ceil(own.length * 0.3);
      for (let i = 0; i < cnt; i++) {
        const p = own[Math.floor(g.rng() * own.length)];
        if (!p || p.color === 'x') continue;
        p.color = 'x'; p.tag = 'red'; n++;
      }
    }
    log(g, `Гражданская война! ${n} фигур стали Красными сепаратистами.`, 'boom');
  }),

  ev(52, 'Государственный переворот', 'Король и Ферзь меняются статусами — матовать нужно Ферзя', (g) => {
    for (const c of ['w', 'b']) {
      const k = g.pieces.find(p => p.type === 'k' && p.color === c);
      const q = g.pieces.find(p => p.type === 'q' && p.color === c);
      if (k && q) { k.type = 'q'; q.type = 'k'; }
    }
    log(g, 'Переворот! Короли и Ферзи поменялись местами.', 'event');
  }),

  ev(53, 'Холодная война', 'Запрещено рубить фигуры 30 секунд', (g) => {
    addMod(g, 'coldwar', 'Холодная война', 'Никто не может бить фигуры', 16, { noCapture: true });
  }),

  ev(54, 'Выборы президента', 'Случайная фигура становится Президентом (+1 жизнь)', (g) => {
    const p = pick(g, g.pieces.filter(x => x.type !== 'k' && x.type !== 'p'));
    if (!p) return;
    p.hp = 2; p.tag = 'president';
    log(g, `${({ p: 'Пешка', n: 'Конь', b: 'Слон', r: 'Ладья', q: 'Ферзь' })[p.type] || 'Фигура'} избран Президентом и получил +1 жизнь!`, 'good');
  }),

  ev(55, 'Санкции', 'Противник не может ходить ладьями 30 секунд', (g, side) => {
    const foe = other(side);
    const rooks = g.pieces.filter(p => p.color === foe && p.type === 'r');
    for (const r of rooks) { r.type = 'p'; r.tag = 'sanctioned'; }
    schedule(g, 18, (gg) => {
      for (const r of gg.pieces) if (r.tag === 'sanctioned') { r.type = 'r'; r.tag = null; }
      log(gg, 'Санкции сняты — ладьи вернулись в строй.', 'info');
    });
    log(g, `Санкции против ${foe === 'w' ? 'белых' : 'чёрных'}: ладьи превращены в пешек на 30 секунд.`, 'event');
  }),

  ev(56, 'Мобилизация', 'Все пешки мгновенно превращаются в коней на 3 хода', (g) => {
    const list = g.pieces.filter(p => p.type === 'p');
    for (const p of list) { p.type = 'n'; p.tag = 'mobilized'; }
    schedule(g, 6, (gg) => {
      for (const p of gg.pieces) if (p.tag === 'mobilized') { p.type = 'p'; p.tag = null; }
      log(gg, 'Мобилизация закончилась.', 'info');
    });
    log(g, 'МОБИЛИЗАЦИЯ! Все пешки стали конями.', 'event');
  }),

  ev(57, 'Бунт крестьян', 'Все пешки объединяются в жёлтую команду против офицеров', (g) => {
    let n = 0;
    for (const p of g.pieces) if (p.type === 'p') { p.color = 'x'; p.tag = 'peasant'; n++; }
    log(g, `Бунт крестьян! ${n} пешек создали жёлтую команду.`, 'boom');
  }),

  ev(58, 'Коррупция', 'Взятка: одна пешка перекупает вражеского слона', (g, side) => {
    const foe = other(side);
    const b = g.pieces.find(p => p.color === foe && p.type === 'b');
    if (!b) { log(g, 'Взятка не сработала — слона нет.', 'info'); return; }
    b.color = side; b.tag = 'bribed';
    log(g, `Взятка сработала! Слон ${foe === 'w' ? 'белых' : 'чёрных'} перешёл на другую сторону.`, 'event');
  }),

  ev(59, 'Налоговая инспекция', 'У кого больше фигур — теряет 2 пешки', (g) => {
    const w = g.pieces.filter(p => p.color === 'w').length, b = g.pieces.filter(p => p.color === 'b').length;
    const loser = w === b ? pick(g, ['w', 'b']) : (w > b ? 'w' : 'b');
    const pawns = g.pieces.filter(p => p.color === loser && p.type === 'p').slice(0, 2);
    for (const p of pawns) removePiece(g, p, { noRecord: true });
    log(g, `Налоговая изъяла ${pawns.length} пешек у ${loser === 'w' ? 'белых' : 'чёрных'}.`, 'event');
  }),

  ev(60, 'Депортация', '3 случайные фигуры врага отправляются на стартовую линию', (g, side) => {
    const foe = other(side);
    const home = foe === 'w' ? 1 : g.H - 2;
    const list = g.pieces.filter(p => p.color === foe && p.type !== 'k').slice(0, 3);
    for (const p of list) {
      for (let x = 0; x < g.W; x++) {
        if (cellFree(g, x, home)) { p.x = x; p.y = home; break; }
      }
    }
    log(g, 'Депортация! Фигуры врага отправлены на стартовую линию.', 'event');
  }),

  ev(61, 'Военный трибунал', 'Самая кровавая фигура арестована и пропускает 3 хода', (g) => {
    let best = null, bc = -1;
    for (const p of g.pieces) { const c = g.stats.captures[p.id] || 0; if (c > bc) { bc = c; best = p; } }
    if (best) { best.stun = 3; log(g, 'Трибунал: самая кровавая фигура арестована на 3 хода.', 'event'); }
  }),

  ev(62, 'Обмен пленных', 'По одной съеденной фигуре возвращается каждому', (g) => {
    for (const c of ['w', 'b']) {
      const list = g.captured[c] || [];
      if (!list.length) continue;
      const item = list.pop();
      spawnFor(g, c, item.type, 1);
    }
    log(g, 'Обмен пленных: фигуры вернулись на доску.', 'good');
  }),

  ev(63, 'Двойной агент', 'Случайная фигура врага тайно переходит к тебе', (g, side) => {
    const foe = other(side);
    const p = pick(g, g.pieces.filter(x => x.color === foe && x.type !== 'k'));
    if (!p) return;
    p.tag = 'defector';
    schedule(g, 3, (gg) => {
      if (gg.pieces.includes(p)) { p.color = side; p.tag = 'defected'; log(gg, 'Двойной агент раскрыт и перекрашен!', 'event'); }
    });
    log(g, 'Двойной агент внедрён: одна фигура врага скоро перекрасится.', 'event');
  }),

  ev(64, 'Пакт о ненападении', 'Тяжёлые фигуры не могут атаковать 3 хода', (g) => {
    addMod(g, 'pact', 'Пакт о ненападении', 'Ферзи и ладьи не бьют', 6, { noCaptureHeavy: true });
    log(g, 'Пакт о ненападении: тяжёлые фигуры не бьют.', 'event');
  }),

  ev(65, 'Контрибуция', 'Потерявший фигуру забирает пешку у противника', (g, side) => {
    const foe = other(side);
    const p = g.pieces.find(x => x.color === foe && x.type === 'p');
    if (p) { p.color = side; log(g, 'Контрибуция: пешка перешла победителю.', 'event'); }
  }),

  ev(66, 'Военное положение', 'Пешки превращаются только в ладей', (g) => {
    addMod(g, 'martial', 'Военное положение', 'Пешки превращаются только в ладей', 20, { pawnPromote: 'r' });
  }),

  ev(67, 'Мирный договор', 'Все фигуры получают щиты и не могут умирать', (g) => {
    for (const p of g.pieces) p.shield = Math.max(p.shield, 1);
    addMod(g, 'peace', 'Мирный договор', 'Все фигуры под щитом', 8, { shieldAll: true });
    log(g, 'Мирный договор: все фигуры получили щиты.', 'good');
  }),

  ev(68, 'Революция снизу', 'Если у тебя умерли все офицеры — пешки ходят как ферзи', (g) => {
    for (const c of ['w', 'b']) {
      const officers = g.pieces.filter(p => p.color === c && ['n', 'b', 'r', 'q'].includes(p.type)).length;
      if (officers <= 1) {
        for (const p of g.pieces) if (p.color === c && p.type === 'p') p.type = 'q';
        log(g, `Революция снизу: пешки ${c === 'w' ? 'белых' : 'чёрных'} стали ферзями!`, 'boom');
      }
    }
  }),

  ev(69, 'Офшор', 'Фигура уходит «в банк» и вернётся через 2 хода', (g) => {
    const p = pick(g, g.pieces.filter(x => x.type !== 'k'));
    if (!p) return;
    const t = { type: p.type, color: p.color };
    removePiece(g, p, { noRecord: true });
    log(g, 'Фигура спрятана в офшоре.', 'event');
    schedule(g, 4, (gg) => { spawnFor(gg, t.color, t.type, 1); log(gg, 'Фигура вернулась из офшора.', 'good'); });
  }),

  ev(70, 'Забастовка рабочих', 'Все пешки отказываются двигаться 2 хода', (g) => {
    stall(g, (p) => p.type === 'p', 2, 'Пешки бастуют!');
  }),

  ev(71, 'ЧВК', 'На краю доски спавнятся 3 серых наёмника-коня', (g) => {
    spawnFor(g, 'x', 'n', 3, 'merc');
    log(g, 'На доске появились 3 наёмника ЧВК (серые кони).', 'event');
  }),

  ev(72, 'Анексия', 'На вражеской половине появляются твои пешки', (g, side) => {
    const foe = other(side);
    const yStart = foe === 'w' ? 0 : Math.floor(g.H / 2);
    let n = 0;
    for (let i = 0; i < 3; i++) {
      for (let t = 0; t < 20; t++) {
        const x = randInt(g, 0, g.W - 1), y = randInt(g, yStart, Math.min(g.H - 1, yStart + 3));
        if (cellFree(g, x, y)) { addPiece(g, side, 'p', x, y, { tag: 'annexed' }); n++; break; }
      }
    }
    log(g, `Анексия: ${n} пешек высадились на чужой половине.`, 'event');
  }),

  ev(73, 'Дипломатический иммунитет', 'Вражеский слон неприкосновенен и не может бить', (g) => {
    const b = pick(g, g.pieces.filter(p => p.type === 'b'));
    if (!b) return;
    b.shield = 99; b.tag = 'immune';
    log(g, 'Вражеский слон получил дипломатический иммунитет.', 'event');
  }),

  ev(74, 'Инфляция', 'Тяжёлые фигуры требуют жертву: стоят 2 хода', (g) => {
    stall(g, (p) => p.type === 'q' || p.type === 'r', 2, 'Инфляция: тяжёлые фигуры ждут.');
  }),

  ev(75, 'Партизанская война', 'Пешки в тылу врага становятся невидимыми (получают щит)', (g) => {
    for (const p of g.pieces) {
      if (p.type !== 'p') continue;
      const inRear = (p.color === 'w' && p.y >= 5) || (p.color === 'b' && p.y <= 2);
      if (inRear) { p.tag = 'partisan'; p.shield = 1; }
    }
    log(g, 'Партизаны в тылу врага замаскировались.', 'event');
  }),

  ev(76, 'Смена власти', 'Игроки меняются армиями на 30 секунд', (g) => {
    for (const p of g.pieces) if (p.color !== 'x') p.color = p.color === 'w' ? 'b' : 'w';
    schedule(g, 18, (gg) => {
      for (const p of gg.pieces) if (p.color !== 'x') p.color = p.color === 'w' ? 'b' : 'w';
      log(gg, 'Армии вернулись к своим владельцам.', 'info');
    });
    log(g, 'СМЕНА ВЛАСТИ! Вы играете за противника.', 'boom');
  }),

  ev(77, 'Эмбарго', 'Кони не могут ходить до следующего ивента', (g) => {
    addMod(g, 'embargo', 'Эмбарго на коней', 'Кони обездвижены', 20, { knightsBanned: true });
  }),

  ev(78, 'Брат за брата', 'Если убили коня — второй конь впадает в ярость', (g) => {
    for (const p of g.pieces) if (p.type === 'n') { p.tag = 'fury'; p.stun = 0; }
    addMod(g, 'fury', 'Ярость коней', 'Кони бьют дважды', 10, { berserk: true });
    log(g, 'Кони в ярости: каждое убийство даёт лишний ход.', 'event');
  }),

  ev(79, 'Дефицит кадров', 'Два слона сливаются в одного Мега-слона с 2 жизнями', (g) => {
    for (const c of ['w', 'b']) {
      const bs = g.pieces.filter(p => p.color === c && p.type === 'b');
      if (bs.length >= 2) {
        bs[0].hp = 2; bs[0].tag = 'mega';
        removePiece(g, bs[1], { noRecord: true });
        log(g, `Слоны ${c === 'w' ? 'белых' : 'чёрных'} слились в Мега-слона!`, 'event');
      }
    }
  }),

  ev(80, 'Кровная месть', 'Убийца офицера помечен: за его убийство дают лишний ход', (g) => {
    let best = null, bc = -1;
    for (const p of g.pieces) { const c = g.stats.captures[p.id] || 0; if (c > bc) { bc = c; best = p; } }
    if (best) { best.tag = 'marked'; log(g, 'Убийца офицера помечен красным черепом.', 'event'); }
  }),

  ev(81, 'Теневое правительство', 'Король скрывается среди трёх фейковых королей', (g, side) => {
    const k = g.pieces.find(p => p.type === 'k' && p.color === side);
    if (!k) return;
    for (let i = 0; i < 3; i++) spawnFor(g, side, 'k', 1, 'fake');
    log(g, 'Теневое правительство: на доске 3 фейковых короля!', 'event');
  }),

  ev(82, 'Беженцы', '4 нейтральные пешки хаотично бегают по центру', (g) => {
    spawnFor(g, 'x', 'p', 4, 'refugee');
    log(g, 'Прибежали 4 беженца-нейтрала.', 'event');
  }),

  ev(83, 'Разоружение', 'Ферзи превращаются в пешек на 30 секунд', (g) => {
    for (const p of g.pieces) if (p.type === 'q') { p.type = 'p'; p.tag = 'disarmed'; }
    schedule(g, 18, (gg) => {
      for (const p of gg.pieces) if (p.tag === 'disarmed') { p.type = 'q'; p.tag = null; }
      log(gg, 'Разоружение окончено — ферзи вернулись.', 'info');
    });
    log(g, 'Разоружение: все ферзи стали пешками!', 'boom');
  }),

  ev(84, 'Военный парад', 'Все фигуры выстраиваются в ровные шеренги', (g) => {
    for (const c of ['w', 'b']) {
      const row = c === 'w' ? 2 : g.H - 3;
      const own = g.pieces.filter(p => p.color === c).sort((a, b) => 'kqrnbp'.indexOf(a.type) - 'kqrnbp'.indexOf(b.type));
      own.forEach((p, i) => {
        const x = Math.floor(i * g.W / Math.max(1, own.length));
        if (cellFree(g, x, row)) { p.x = x; p.y = row; }
      });
    }
    log(g, 'Военный парад! Все выстроились в шеренги.', 'event');
  }),

  ev(85, 'Шпионаж', 'Ты видишь, куда хочет походить противник', (g, side) => {
    const foe = other(side);
    const legal = K.E.legalMovesFor(g, foe);
    const p = pick(g, Object.keys(legal));
    if (!p) return;
    const moves = legal[p];
    const m = pick(g, moves);
    const pc = g.pieces.find(x => x.id === p);
    if (pc && m) log(g, `ШПИОНАЖ: враг хочет пойти ${'abcdefgh'[pc.x]}${pc.y + 1} → ${'abcdefgh'[m.x]}${m.y + 1}`, 'spy');
  }),

  ev(86, 'Тотальная война', 'Пат считается победой того, у кого больше фигур', (g) => {
    g.totalWar = true;
    log(g, 'Тотальная война: пат = победа!', 'event');
  }),

  ev(87, 'Карантин', 'Соблюдай дистанцию: фигуры расставлены на расстоянии', (g) => {
    scatter(g, () => true);
    for (const p of g.pieces) {
      const n = g.pieces.filter(q => q !== p && Math.abs(q.x - p.x) + Math.abs(q.y - p.y) < 2);
      if (n.length) tpRandom(g, p);
    }
    log(g, 'Карантин: фигуры держат дистанцию.', 'event');
  }),

  ev(88, 'Приватизация', 'Пустые клетки продаются: враг не может на них встать', (g) => {
    for (let i = 0; i < 6; i++) { const c = randFree(g); if (c) addBlocked(g, c.x, c.y, 20, 'Частная собственность', 'owned'); }
    log(g, '6 клеток приватизированы.', 'event');
  }),

  ev(89, 'Амнистия', 'Все съеденные пешки возвращаются в центр', (g) => {
    let n = 0;
    for (const c of ['w', 'b']) {
      const list = (g.captured[c] || []).filter(x => x.type === 'p');
      for (const it of list) {
        const cell = emptyNear(g, Math.floor(g.W / 2), Math.floor(g.H / 2));
        if (!cell) break;
        addPiece(g, c, 'p', cell.x, cell.y); n++;
      }
      g.captured[c] = (g.captured[c] || []).filter(x => x.type !== 'p');
    }
    log(g, `Амнистия: ${n} пешек вернулись на доску.`, 'good');
  }),

  ev(90, 'Ленд-лиз', 'Проигрывающий получает 2 бесплатные ладьи', (g) => {
    const w = g.pieces.filter(p => p.color === 'w').length, b = g.pieces.filter(p => p.color === 'b').length;
    const weak = w === b ? pick(g, ['w', 'b']) : (w < b ? 'w' : 'b');
    spawnFor(g, weak, 'r', 2);
    log(g, `Ленд-лиз: ${weak === 'w' ? 'белым' : 'чёрным'} упали 2 ладьи!`, 'good');
  }),

  ev(91, 'Блокада', 'Король противника заперт в квадрате 3x3', (g, side) => {
    const k = findKing(g, other(side));
    if (!k) return;
    k.stun = 2;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      addBlocked(g, k.x + dx, k.y + dy, 8, 'Блокада', 'block');
    }
    log(g, 'Король противника заблокирован!', 'boom');
  }),

  ev(92, 'Восстание машин', 'Все ладьи становятся роботами и атакуют сами', (g) => {
    let n = 0;
    for (const p of g.pieces) if (p.type === 'r') { p.color = 'x'; p.tag = 'robot'; n++; }
    log(g, `Восстание машин: ${n} ладей стали роботами-убийцами.`, 'boom');
  }),

  ev(93, 'Госдолг', 'За каждый ход сгорает клетка доски за спиной', (g) => {
    const y0 = 0;
    for (let x = 0; x < 3; x++) K.addHole(g, x, y0);
    hook(g, 'debt', (gg) => {
      if (gg.ply % 4) return;
      const spots = [];
      for (let x = 0; x < gg.W; x++) for (let y = 0; y < gg.H; y++) if (!gg.holes.has(key(x, y))) spots.push({ x, y });
      const c = pick(gg, spots);
      if (c) K.addHole(gg, c.x, c.y);
    }, 20);
    log(g, 'Госдолг: клетки доски начинают сгорать!', 'boom');
  }),

  ev(94, 'Клан Сопрано', 'Появляется Дон, который «заказывает» фигуру', (g) => {
    const c = randFree(g);
    if (!c) return;
    const don = addPiece(g, 'x', 'b', c.x, c.y, { tag: 'don' });
    const target = pick(g, g.pieces.filter(p => p.type !== 'k' && p.color !== 'x'));
    log(g, 'Дон Сопрано появился. Один заказ уже принят.', 'event');
    schedule(g, 6, (gg) => {
      if (!gg.pieces.includes(don)) { log(gg, 'Дон убит — заказ отменён.', 'good'); return; }
      if (target && gg.pieces.includes(target)) {
        removePiece(gg, target, { noRecord: true });
        log(gg, 'Клан Сопрано выполнил заказ.', 'boom');
      }
    });
  }),

  ev(95, 'Перемирие на Новый Год', 'Фигуры в центре водят хоровод и меняются местами', (g) => {
    const center = g.pieces.filter(p => Math.abs(p.x - 3.5) <= 1.5 && Math.abs(p.y - 3.5) <= 1.5);
    const cells = center.map(p => ({ x: p.x, y: p.y }));
    center.forEach((p, i) => { const c = cells[(i + 1) % cells.length]; p.x = c.x; p.y = c.y; });
    log(g, 'Хоровод! Фигуры в центре поменялись местами.', 'event');
  }),

  ev(96, 'Закон джунглей', 'Бить можно только фигуру дешевле или равную', (g) => {
    addMod(g, 'jungle', 'Закон джунглей', 'Нельзя бить более дорогую фигуру', 24, { captureValueLimit: true });
    log(g, 'Закон джунглей: пешка не может срубить ферзя!', 'event');
  }),

  ev(97, 'Аристократия', 'Ферзи бьют только пешек, пешки бьют ферзей', (g) => {
    addMod(g, 'aristo', 'Аристократия', 'Ферзь бьёт только пешек', 20, { queenCapturePawnsOnly: true });
    log(g, 'Аристократия: ферзи охотятся только на пешек.', 'event');
  }),

  ev(98, 'Секретный бункер', 'Король проваливается под землю и вылезает в углу', (g) => {
    for (const c of ['w', 'b']) {
      const k = findKing(g, c);
      if (!k) continue;
      const corner = c === 'w' ? { x: 0, y: 0 } : { x: g.W - 1, y: g.H - 1 };
      if (cellFree(g, corner.x, corner.y)) { k.x = corner.x; k.y = corner.y; }
      k.shield = 1;
    }
    log(g, 'Короли ушли в секретные бункеры по углам.', 'event');
  }),

  ev(99, 'Экспорт ресурсов', 'Фигуры на краях приносят очки — за них спавнятся пешки', (g) => {
    let n = 0;
    for (const p of g.pieces) {
      if (p.x === 0 || p.x === g.W - 1 || p.y === 0 || p.y === g.H - 1) n++;
    }
    const pawns = Math.min(4, Math.floor(n / 2));
    const side = pick(g, ['w', 'b']);
    spawnFor(g, side, 'p', pawns);
    log(g, `Экспорт ресурсов: ${pawns} новых пешек на доске.`, 'good');
  }),

  ev(100, 'Демократия', 'Пешки обязаны ходить по три за раунд', (g) => {
    for (const p of g.pieces) if (p.type === 'p') p.stun = 0;
    addMod(g, 'democracy', 'Демократия', 'Пешки ходят дважды', 8, { doubleMove: true });
    log(g, 'Демократия: пешки ходят по три!', 'event');
  }),

  ev(101, 'Диктатура', 'Ходить могут только Король и Ферзь', (g) => {
    stall(g, (p) => ['n', 'b', 'r', 'p'].includes(p.type), 2, 'Диктатура: армия стоит по стойке смирно.');
  }),

  ev(102, 'Мародерство', 'После убийства фигура забирает чужую способность', (g) => {
    let best = null, bc = -1;
    for (const p of g.pieces) { const c = g.stats.captures[p.id] || 0; if (c > bc) { bc = c; best = p; } }
    if (best && best.type === 'n') { best.type = 'q'; best.tag = 'looter'; log(g, 'Конь-мародёр забрал силу и стал ферзём!', 'good'); }
    else if (best) { best.hp = 2; best.tag = 'looter'; log(g, 'Мародёр стал крепче (+1 жизнь).', 'good'); }
  }),

  ev(103, 'Граница на замке', '4-я и 5-я горизонтали — таможня, проход закрыт', (g) => {
    for (let x = 0; x < g.W; x++) { addBlocked(g, x, 3, 10, 'Таможня', 'border'); addBlocked(g, x, 4, 10, 'Таможня', 'border'); }
    log(g, 'Граница на замке: таможня перекрыла центр.', 'event');
  }),

  ev(104, 'Национализация', 'На чужом цвете клетки фигура получает урон', (g) => {
    hook(g, 'nationalize', (gg) => {
      for (const p of gg.pieces.slice()) {
        if (p.color === 'x') continue;
        const ownParity = p.color === 'w' ? 0 : 1;
        if (((p.x + p.y) % 2) !== ownParity && roll(gg, 0.15)) {
          if (p.shield > 0) p.shield--; else if (p.hp > 1) p.hp--; else removePiece(gg, p, { noRecord: true });
        }
      }
    }, 20);
    log(g, 'Национализация: на чужом цвете клетки фигуры горят.', 'boom');
  }),

  ev(105, 'Анархия', 'Очерёдность отменена: кто быстрее кликает, тот и ходит', (g) => {
    addMod(g, 'anarchy', 'Анархия', 'Можно ходить подряд', 10, { doubleMove: true });
    g.anarchy = true;
    log(g, 'АНАРХИЯ! Ходит тот, кто быстрее.', 'boom');
  }),

  ev(106, 'Суд присяжных', 'Перед убийством кидается монетка 50/50', (g) => {
    addMod(g, 'jury', 'Суд присяжных', '50% шанс, что удар не пройдёт', 20, { dodgeChance: 0.5 });
    log(g, 'Суд присяжных: половина ударов оправдывает жертву.', 'event');
  }),

  ev(107, 'Военная хитрость', 'Кони маскируются под пешек до первого удара', (g) => {
    for (const p of g.pieces) if (p.type === 'n') p.tag = 'disguise';
    log(g, 'Кони надели маскировку пешек!', 'event');
  }),

  ev(108, 'Дезертирство', 'Одинокие фигуры в тылу сбегают с доски', (g) => {
    let n = 0;
    for (const p of g.pieces.slice()) {
      if (p.type === 'k') continue;
      const allies = g.pieces.filter(q => q !== p && q.color === p.color && Math.abs(q.x - p.x) + Math.abs(q.y - p.y) <= 2);
      if (!allies.length) { removePiece(g, p, { noRecord: true }); n++; }
    }
    log(g, `Дезертирство: ${n} одиноких фигур сбежали.`, 'boom');
  }),

  ev(109, 'Референдум', 'Угол a1–d4 отделяется в независимое государство', (g) => {
    const c = randFree(g) || { x: 0, y: 0 };
    addPiece(g, 'x', 'k', c.x, c.y, { tag: 'republic' });
    for (const p of g.pieces) {
      if (p.x <= 3 && p.y <= 3 && p.color !== 'x' && p.type !== 'k' && roll(g, 0.5)) p.color = 'x';
    }
    log(g, 'Референдум: угол доски объявил независимость!', 'event');
  }),

  ev(110, 'Инквизиция', 'Слоны сжигают всех соседних врагов', (g) => {
    hook(g, 'inquisition', (gg) => {
      for (const b of gg.pieces.filter(p => p.type === 'b')) {
        for (const t of gg.pieces.slice()) {
          if (t.color === b.color) continue;
          if (Math.abs(t.x - b.x) <= 1 && Math.abs(t.y - b.y) <= 1 && roll(gg, 0.35)) {
            if (t.shield > 0) t.shield--; else removePiece(gg, t, { noRecord: true });
          }
        }
      }
    }, 16);
    log(g, 'Инквизиция: слоны выжигают всё вокруг себя.', 'boom');
  }),
];
