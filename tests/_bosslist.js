
const K = require('../src/eventkit');
const E = require('../src/engine');
const rec = [];
K.spawnObstacle = function(g, spec) { rec.push({ n: spec.name, w: spec.w||1, h: spec.h||1, g: spec.glyph||'' }); return null; };
const { EVENTS } = require('../src/events');
for (const ev of EVENTS) {
  const g = E.createGame({ seed: 500 + ev.n });
  try { ev.apply(g, 'w'); } catch (e) {}
  for (let i=0;i<3;i++) { try { E.tick(g); } catch(e){} }
}
const uniq = {};
for (const r of rec) { const k = r.n + r.w + 'x' + r.h; if (!uniq[k]) uniq[k] = r; }
console.log(JSON.stringify(Object.values(uniq)));
