'use strict';
/* Инварианты: длинные случайные партии с частыми ивентами и проверкой состояния. */
const E = require('../src/engine');
const { EVENTS } = require('../src/events');

let fails = 0;
function fail(msg) { fails++; if (fails < 25) console.log('FAIL ' + msg); }
const rnd = (a) => a[Math.floor(Math.random() * a.length)];

function invariants(g, tag) {
  const seen = new Map();
  for (const p of g.pieces) {
    if (p.x < 0 || p.y < 0 || p.x >= g.W || p.y >= g.H) fail(`${tag}: фигура ${p.type}${p.color} вне доски (${p.x},${p.y}) W=${g.W} H=${g.H}`);
    const k = p.x + ',' + p.y;
    if (seen.has(k)) {
      const other = seen.get(k);
      if (other.type !== 'k' && p.type !== 'k' && other.tag !== 'mirage' && p.tag !== 'mirage') {
        // короли/миражи могут делить клетку с чем угодно только в редких случаях — считаем багом
        fail(`${tag}: две фигуры на клетке ${k}: ${other.type}${other.color} и ${p.type}${p.color}`);
      }
    }
    seen.set(k, p);
    if (g.holes.has(k)) fail(`${tag}: фигура стоит в дыре ${k}`);
    if (E.obstacleAt(g, p.x, p.y)) fail(`${tag}: фигура внутри препятствия ${k}`);
  }
  if (g.W < 4 || g.H < 4 || g.W > 12 || g.H > 12) fail(`${tag}: размер доски ${g.W}x${g.H}`);
  if (g.status === 'active' && !g.promotion) {
    const legal = E.legalMovesFor(g, g.turn);
    if (!Object.keys(legal).length && !E.allPiecesStunned(g, g.turn)) {
      // checkEnd должен был завершить партию
      E.checkEnd(g);
      if (g.status === 'active') fail(`${tag}: нет ходов, но партия активна (turn=${g.turn})`);
    }
  }
}

let totalPlies = 0, totalEvents = 0, finished = 0;
for (let gi = 0; gi < 25; gi++) {
  const g = E.createGame({ seed: 9000 + gi * 13 });
  for (let step = 0; step < 200 && g.status === 'active'; step++) {
    E.tick(g);
    if (g.status !== 'active') break;
    const legal = E.legalMovesFor(g, g.turn);
    const ids = Object.keys(legal);
    if (!ids.length) { E.checkEnd(g); break; }
    let moved = false;
    for (let a = 0; a < 8 && !moved; a++) {
      const id = rnd(ids);
      const p = g.pieces.find(x => x.id === id);
      if (!p) continue;
      const m = rnd(legal[id]);
      const res = E.applyMove(g, g.turn === p.color ? p.color : g.turn, { x: p.x, y: p.y }, { x: m.x, y: m.y });
      if (res.ok) {
        moved = true; totalPlies++;
        if (g.promotion) E.completePromotion(g, 'q');
      }
    }
    if (!moved) break;
    E.tick(g);
    // ивент каждые 2-3 хода
    if (Math.random() < 0.45) {
      const ev = rnd(EVENTS);
      try { ev.apply(g, Math.random() < 0.5 ? 'w' : 'b'); totalEvents++; } catch (e) { fail(`ивент ${ev.n} упал: ${e.message}`); }
      E.tick(g);
    }
    invariants(g, `g${gi}/s${step}`);
    E.serialize(g, 'w');
    E.serialize(g, 'b');
  }
  if (g.status !== 'active') finished++;
}
console.log(`Партий: 25, завершено: ${finished}, ходов: ${totalPlies}, ивентов: ${totalEvents}`);
console.log(fails ? `ПРОВАЛЕНО: ${fails}` : 'ИНВАРИАНТЫ ОК');
process.exit(fails ? 1 : 0);
