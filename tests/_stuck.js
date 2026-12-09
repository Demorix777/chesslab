
const E = require('../src/engine');
const { EVENTS } = require('../src/events');
const rnd = a => a[Math.floor(Math.random() * a.length)];
let stuckNoMoves = 0, stuckMate = 0, promoStuck = 0;
const samples = [];

for (let gi = 0; gi < 120; gi++) {
  const g = E.createGame({ seed: 5000 + gi });
  for (let step = 0; step < 160 && g.status === 'active'; step++) {
    E.tick(g);
    if (g.status !== 'active') break;
    if (g.promotion) { E.completePromotion(g, 'q'); continue; }
    const legal = E.legalMovesFor(g, g.turn);
    if (!Object.keys(legal).length) {
      const wasCheck = E.inCheck(g, g.turn);
      E.checkEnd(g);
      if (g.status === 'active') {
        if (wasCheck) stuckMate++; else stuckNoMoves++;
        if (samples.length < 6) samples.push({
          gi, step, check: wasCheck, turn: g.turn,
          promo: !!g.promotion, rps: !!g.rps, kduel: !!g.kduel,
          lava: g.lava ? g.lava.size : 0,
          stunned: E.allPiecesStunned(g, g.turn),
          blacks: g.pieces.filter(p => p.color === 'b').length,
          whites: g.pieces.filter(p => p.color === 'w').length,
        });
      }
    }
    const ids = Object.keys(legal);
    if (!ids.length) break;
    let moved = false;
    for (let a = 0; a < 8 && !moved; a++) {
      const id = rnd(ids);
      const p = g.pieces.find(x => x.id === id);
      if (!p) continue;
      const m = rnd(legal[id]);
      const r = E.applyMove(g, g.turn, { x: p.x, y: p.y }, { x: m.x, y: m.y });
      if (r.ok) { moved = true; if (g.promotion) E.completePromotion(g, 'q'); }
    }
    if (!moved) break;
    if (Math.random() < 0.5) {
      const ev = rnd(EVENTS);
      try { ev.apply(g, Math.random() < 0.5 ? 'w' : 'b'); } catch (e) { }
      E.tick(g);
      if (g.promotion) E.completePromotion(g, 'q');
    }
  }
}
console.log('зависаний «нет ходов, не шах»:', stuckNoMoves, '| «шах, но не мат»:', stuckMate);
console.log('примеры:', JSON.stringify(samples, null, 1));
