/* Бот видит ивенты: уходит из полосы танка и из-под тени бутылки.
   node tests/_bothazards.js */
const E = require('../src/engine.js');

let bad = 0;
function ok(cond, msg) { if (!cond) { console.log('FAIL ' + msg); bad++; } }

function fresh(seed) {
  const g = E.createGame({ seed, mode: 'normal' });
  g.pieces = [];
  g.obstacles = [];
  g.holes = new Set(); g.lava = new Set(); g.slow = new Set(); g.blocked = [];
  g.shadows = []; g.shells = []; g.tracks = []; g.dents = []; g.fx = [];
  return g;
}
const tank = (g, x, y, dir) => {
  const vertical = dir === 'up' || dir === 'down';
  g.obstacles.push({
    id: 'tank1', name: 'Танк «Маус»', glyph: '🪖', x, y,
    w: vertical ? 3 : 5, h: vertical ? 5 : 3,
    hp: Infinity, kind: 'solid', meta: { kind: 'tank', dir }, onDestroy: null,
  });
};

// ---------- 1) король под танком: бот обязан увести его из полосы
{
  const g = fresh(11);
  tank(g, 0, 4, 'right');                 // полоса: строки 4..6, вся ширина
  const k = E.addPiece(g, 'b', 'k', 4, 6);  // сидит прямо в полосе
  E.addPiece(g, 'b', 'r', 0, 7);            // ладья вне полосы
  E.addPiece(g, 'w', 'k', 7, 0);            // чужой король, чтобы партия жила
  E.addPiece(g, 'w', 'r', 6, 1);
  const mv = E.botMove(g, 'b', 'magnus');
  const dest = mv && g.pieces.find(p => p.id === mv.id);
  const outOfLane = mv && (mv.m.y > 6 || mv.m.y < 4);
  console.log('1) танк полоса 4..6 | король на', k.x + ',' + k.y, '| бот сходил', mv && (dest.type + ' ' + dest.x + ',' + dest.y + ' -> ' + mv.m.x + ',' + mv.m.y),
    '| вышел из полосы:', !!outOfLane);
  ok(!!mv, '1: бот не сделал ход');
  ok(outOfLane, '1: король остался под танком');
}

// ---------- 2) король под тенью бутылки: уводим именно короля
{
  const g = fresh(12);
  g.shadows.push({ x: 4, y: 5, w: 4, h: 4, kind: 'bottle' });  // тень на 4..7 x 5..7 — влево есть выход
  const k = E.addPiece(g, 'b', 'k', 4, 6);
  E.addPiece(g, 'b', 'r', 0, 7);
  E.addPiece(g, 'w', 'k', 7, 0);
  E.addPiece(g, 'w', 'r', 6, 1);
  const mv = E.botMove(g, 'b', 'magnus');
  const dest = g.pieces.find(p => p.id === mv.id);
  const isKing = mv && dest.type === 'k';
  const safe = mv && !(mv.m.x >= 4 && mv.m.x <= 7 && mv.m.y >= 5 && mv.m.y <= 7);
  console.log('2) тень 4..7 x 5..7 | король на', k.x + ',' + k.y, '| бот сходил', mv && (dest.type + ' ' + dest.x + ',' + dest.y + ' -> ' + mv.m.x + ',' + mv.m.y), '| король спасся:', !!(isKing && safe));
  ok(!!mv, '2: бот не сделал ход');
  ok(isKing, '2: бот повёл не короля, хотя король под тенью');
  ok(safe, '2: король остался под тенью бутылки');
}

// ---------- 3) не идти в тень бутылки даже за фигурой
{
  const g = fresh(13);
  g.shadows.push({ x: 0, y: 3, w: 4, h: 4, kind: 'bottle' });
  E.addPiece(g, 'b', 'k', 7, 7);
  const r = E.addPiece(g, 'b', 'r', 0, 0);
  E.addPiece(g, 'w', 'p', 0, 3);            // пешка прямо под тенью
  E.addPiece(g, 'w', 'k', 7, 0);
  const mv = E.botMove(g, 'b', 'master');
  const dest = g.pieces.find(p => p.id === mv.id);
  const intoShadow = mv.m.x >= 0 && mv.m.x <= 3 && mv.m.y >= 3 && mv.m.y <= 6;
  console.log('3) ладья 0,0 | пешка под тенью | бот сходил', dest.type, mv.m.x + ',' + mv.m.y, '| полез в тень:', intoShadow);
  ok(!intoShadow, '3: бот полез в тень бутылки');
}

// ---------- 4) полоса считается только по курсу танка
{
  const g = fresh(14);
  tank(g, 2, 3, 'right');                    // горизонтально: строки 3..5
  const zones = E.hazardZones(g);
  ok(zones.length === 1, '4: зона танка не определилась');
  ok(E.inHazard(zones, 0, 4) > 0, '4: строка 4 должна быть в полосе');
  ok(E.inHazard(zones, 0, 0) === 0, '4: строка 0 не должна быть в полосе');
  g.obstacles[0].meta.dir = 'down';          // вертикально: колонки 2..4
  const z2 = E.hazardZones(g);
  ok(E.inHazard(z2, 3, 0) > 0, '4: колонка 3 должна быть в полосе при курсе вниз');
  ok(E.inHazard(z2, 7, 7) === 0, '4: 7,7 не должно быть в полосе');
  console.log('4) зоны танка считаются по курсу: ок');
}

// ---------- 5) без ивентов бот играет как раньше
{
  const g = E.createGame({ seed: 77, mode: 'normal' });
  const mv = E.botMove(g, 'b', 'normal');
  ok(!!mv, '5: бот не сделал ход в обычной партии');
  console.log('5) обычная партия: ход', !!mv, '| зон:', E.hazardZones(g).length);
}

// ---------- 6) стресс: 200 партий с танком и тенью — король бота выживает чаще, чем у «слепого» бота
{
  let saved = 0, total = 0;
  for (let i = 0; i < 120; i++) {
    const g = fresh(300 + i);
    tank(g, 0, 3, 'right');
    g.shadows.push({ x: 3, y: 4, w: 4, h: 4, kind: 'bottle' });
    const k = E.addPiece(g, 'b', 'k', 4, 5);   // в полосе танка И под тенью
    E.addPiece(g, 'b', 'r', 0, 7);
    E.addPiece(g, 'w', 'k', 7, 0);
    const mv = E.botMove(g, 'b', 'master');
    total++;
    const zones = E.hazardZones(g);
    if (mv && E.inHazard(zones, mv.m.x, mv.m.y) === 0) saved++;
  }
  const pct = Math.round(saved / total * 100);
  console.log('6) спасся от танка+тени:', saved + '/' + total, '(' + pct + '%)');
  ok(pct >= 90, '6: бот слишком часто оставляет короля в опасности (' + pct + '%)');
}

console.log(bad ? ('ПРОБЛЕМ: ' + bad) : 'БОТ ВИДИТ ИВЕНТЫ — ОК');
process.exit(bad ? 1 : 0);
