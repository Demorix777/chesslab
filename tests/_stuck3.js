
const E = require('../src/engine');
const { EVENTS } = require('../src/events');
let s = 987654321;
const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
const pick = a => a[Math.floor(rnd() * a.length)];
const reasons = {};
for (let gi = 0; gi < 400; gi++) {
  const g = E.createGame({ seed: 8100 + gi });
  for (let step = 0; step < 180 && g.status === 'active'; step++) {
    E.tick(g);
    if (g.status !== 'active') break;
    if (g.promotion) { E.completePromotion(g, 'q'); continue; }
    const legal = E.legalMovesFor(g, g.turn);
    if (!Object.keys(legal).length) {
      const check = E.inCheck(g, g.turn);
      const stunned = E.allPiecesStunned(g, g.turn);
      const lava = g.lava && g.lava.size;
      const turnBefore = g.turn;
      E.checkEnd(g);
      if (g.status === 'active') {
        let why;
        if (check) why = 'МАТ НЕ ЗАФИКСИРОВАН';
        else if (stunned) why = 'сон (пропуск хода)';
        else if (lava) why = 'лава (пропуск хода)';
        else if (g.kduel) why = 'дуэль';
        else why = 'НЕИЗВЕСТНО';
        reasons[why] = (reasons[why] || 0) + 1;
        if (why === 'НЕИЗВЕСТНО' || why === 'МАТ НЕ ЗАФИКСИРОВАН') {
          console.log('!!', why, JSON.stringify({ gi, step, turn: turnBefore, mode: g.mode, pieces: g.pieces.length }));
        }
      }
      break;
    }
    const ids = Object.keys(legal);
    let moved = false;
    for (let a = 0; a < 8 && !moved; a++) {
      const id = pick(ids);
      const p = g.pieces.find(x => x.id === id);
      if (!p) continue;
      const m = pick(legal[id]);
      const r = E.applyMove(g, g.turn, { x: p.x, y: p.y }, { x: m.x, y: m.y });
      if (r.ok) { moved = true; if (g.promotion) E.completePromotion(g, 'q'); }
    }
    if (!moved) break;
    if (rnd() < 0.5) {
      const ev = pick(EVENTS);
      try { ev.apply(g, rnd() < 0.5 ? 'w' : 'b'); } catch (e) { }
      E.tick(g);
      if (g.promotion) E.completePromotion(g, 'q');
    }
  }
}
console.log('причины остановки:', JSON.stringify(reasons));
