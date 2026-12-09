
const E = require('../src/engine');
const { EVENTS } = require('../src/events');
// детерминированный rng
let s = 123456789;
function rnd() { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }
const pick = a => a[Math.floor(rnd() * a.length)];

let found = null;
for (let gi = 0; gi < 300 && !found; gi++) {
  const g = E.createGame({ seed: 7000 + gi });
  for (let step = 0; step < 200 && g.status === 'active'; step++) {
    E.tick(g);
    if (g.status !== 'active') break;
    if (g.promotion) { E.completePromotion(g, 'q'); continue; }
    const legal = E.legalMovesFor(g, g.turn);
    if (!Object.keys(legal).length) {
      const wasCheck = E.inCheck(g, g.turn);
      const before = { mode: g.mode, turn: g.turn, check: wasCheck, kduelRolled: !!g.kduelRolled,
                       pieces: g.pieces.map(p => p.type + p.color + '@' + p.x + ',' + p.y),
                       halfmove: g.halfmove, status: g.status };
      E.checkEnd(g);
      if (g.status === 'active') { found = { gi, step, before, after: g.status, reason: g.endReason }; break; }
    }
    const ids = Object.keys(legal);
    if (!ids.length) break;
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
console.log(JSON.stringify(found, null, 1));
