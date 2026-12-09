'use strict';
/* Проверка ядра: 301 ивент по отдельности + длинная случайная партия. */
const E = require('../src/engine');
const { EVENTS } = require('../src/events');

let fails = 0;
const fail = (msg) => { fails++; console.log('FAIL ' + msg); };

if (EVENTS.length !== 301) fail(`ожидалось 301 ивент, найдено ${EVENTS.length}`);
const nums = new Set();
for (const e of EVENTS) {
  if (nums.has(e.n)) fail(`дубликат номера ${e.n}`);
  nums.add(e.n);
  if (typeof e.apply !== 'function') fail(`ивент ${e.n} без функции`);
  if (!e.name || !e.desc) fail(`ивент ${e.n} без названия/описания`);
}
for (let i = 1; i <= 301; i++) if (!nums.has(i)) fail(`нет ивента #${i}`);

// каждый ивент на свежей партии
for (const e of EVENTS) {
  const g = E.createGame({ seed: 1000 + e.n });
  try {
    e.apply(g, e.n % 2 ? 'w' : 'b');
    for (let i = 0; i < 6; i++) { E.tick(g); }
    const snap = E.serialize(g, 'w');
    if (!snap.pieces.length) fail(`ивент ${e.n} (${e.name}) уничтожил всё`);
    if (snap.W < 4 || snap.H < 4) fail(`ивент ${e.n} сломал размер доски`);
  } catch (err) {
    fail(`ивент ${e.n} (${e.name}) упал: ${err.message}\n${err.stack.split('\n')[1]}`);
  }
}
console.log(`Ивенты: ${EVENTS.length}, проверено по отдельности`);

// длинная случайная партия с ивентами каждые 4 полухода
function rngPick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
let games = 0, plies = 0, eventsFired = 0;
for (let gi = 0; gi < 6; gi++) {
  const g = E.createGame({ seed: 5000 + gi });
  games++;
  for (let i = 0; i < 120 && g.status === 'active'; i++) {
    const color = g.turn;
    E.tick(g);
    if (g.status !== 'active') break;
    if (g.pieces.some(p => p.color === 'x')) E.neutralTurn(g);
    const legal = E.legalMovesFor(g, color);
    const ids = Object.keys(legal);
    if (!ids.length) { E.tick(g); if (g.status === 'active') E.checkEnd(g); break; }
    let done = false;
    for (let attempt = 0; attempt < 12 && !done; attempt++) {
      const id = rngPick(ids);
      const p = g.pieces.find(x => x.id === id);
      if (!p) continue;
      const m = rngPick(legal[id]);
      const res = E.applyMove(g, color, { x: p.x, y: p.y }, { x: m.x, y: m.y });
      if (res.ok) {
        done = true; plies++;
        if (g.promotion) E.completePromotion(g, 'q');
      }
    }
    if (!done) break;
    E.tick(g);
    if (i % 4 === 3 && g.status === 'active') {
      const ev = rngPick(EVENTS);
      try { ev.apply(g, rngPick(['w', 'b'])); eventsFired++; } catch (err) { fail(`в партии ивент ${ev.n} упал: ${err.message}`); }
      E.tick(g);
    }
    const snap = E.serialize(g, 'w');
    if (!Array.isArray(snap.pieces)) fail('serialize сломан');
  }
}
console.log(`Партии: ${games}, ходов: ${plies}, ивентов в партиях: ${eventsFired}`);
console.log(fails ? `ПРОВАЛЕНО: ${fails}` : 'ВСЁ ОК');
process.exit(fails ? 1 : 0);
