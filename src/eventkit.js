'use strict';
/* Набор примитивов, из которых собираются все 300 ивентов. */
const E = require('./engine');
const { key, inBoard, pieceAt, obstacleAt, cellFree, emptyCells, otherColor,
  addPiece, removePiece, addModifier, log, boom } = E;

function pick(g, arr) { return arr[Math.floor(g.rng() * arr.length)]; }
function randInt(g, a, b) { return a + Math.floor(g.rng() * (b - a + 1)); }
function roll(g, p) { return g.rng() < p; }
function shuffle(g, arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(g.rng() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
  return a;
}
function pieces(g, color) { return g.pieces.filter(p => !color || p.color === color); }
function byType(g, type, color) { return g.pieces.filter(p => p.type === type && (!color || p.color === color)); }
function freeCells(g) { return emptyCells(g); }
function randFree(g) { const f = emptyCells(g); return f.length ? pick(g, f) : null; }

function rectFree(g, x, y, w, h) {
  for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) {
    const cx = x + dx, cy = y + dy;
    if (!inBoard(g, cx, cy) || !cellFree(g, cx, cy)) return false;
  }
  return true;
}
function findSpot(g, w, h) {
  for (let i = 0; i < 300; i++) {
    const x = randInt(g, 0, g.W - w), y = randInt(g, 0, g.H - h);
    if (rectFree(g, x, y, w, h)) return { x, y };
  }
  for (let y = 0; y <= g.H - h; y++) for (let x = 0; x <= g.W - w; x++) if (rectFree(g, x, y, w, h)) return { x, y };
  return null;
}
function areaCells(g, x, y, w, h) {
  const out = [];
  for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) out.push({ x: x + dx, y: y + dy, inside: inBoard(g, x + dx, y + dy) });
  return out;
}
function clearArea(g, x, y, w, h) {
  const cells = areaCells(g, x, y, w, h);
  let n = 0;
  for (const c of cells) {
    const p = pieceAt(g, c.x, c.y);
    if (p && (p.type !== 'k' || g.mode === 'kill')) { removePiece(g, p, { noRecord: true }); n++; }
    const o = obstacleAt(g, c.x, c.y);
    if (o && o.hp !== Infinity) { g.obstacles = g.obstacles.filter(oo => oo !== o); }
  }
  return n;
}

let obSeq = 0;
function spawnObstacle(g, spec) {
  const w = spec.w || 1, h = spec.h || 1;
  let pos;
  if (spec.x !== undefined && spec.y !== undefined) {
    pos = { x: Math.max(0, Math.min(g.W - w, spec.x)), y: Math.max(0, Math.min(g.H - h, spec.y)) };
  } else {
    pos = findSpot(g, w, h);
  }
  if (!pos) {
    // некуда — сносим область в центре и ставим туда
    pos = { x: Math.max(0, Math.floor((g.W - w) / 2)), y: Math.max(0, Math.floor((g.H - h) / 2)) };
  }
  const crushed = clearArea(g, pos.x, pos.y, w, h);
  const o = {
    id: 'o' + (++obSeq) + '_' + Math.floor(g.rng() * 1e4),
    name: spec.name || 'Объект', glyph: spec.glyph || '❓',
    x: pos.x, y: pos.y, w, h,
    hp: spec.hp === undefined ? Infinity : spec.hp,
    kind: spec.kind || 'solid',
    meta: spec.meta || {},
    onDestroy: spec.onDestroy || null,
  };
  g.obstacles.push(o);
  if (crushed) log(g, `${o.name} раздавил ${crushed} фигур(ы) при появлении!`, 'boom');
  else log(g, `${o.name} появился на доске.`, 'event');
  return o;
}

function addHole(g, x, y) {
  if (!inBoard(g, x, y)) return;
  g.holes.add(key(x, y));
  const p = pieceAt(g, x, y);
  if (p) { removePiece(g, p, { noRecord: true }); log(g, 'Фигура провалилась в бездну!', 'boom'); }
}
function addBlocked(g, x, y, plies, label, kind) {
  if (!inBoard(g, x, y)) return;
  g.blocked.push({ x, y, until: plies === Infinity ? Infinity : g.ply + plies, kind: kind || 'rock', label: label || 'обломки' });
}
function addSlow(g, x, y) { if (inBoard(g, x, y)) g.slow.add(key(x, y)); }
function addAsphalt(g, x, y) { if (inBoard(g, x, y)) g.asphalt.add(key(x, y)); }

function addMod(g, keyName, name, desc, plies, rules) {
  addModifier(g, { key: keyName, name, desc: desc || '', until: plies === Infinity ? Infinity : g.ply + plies, rules });
}
function removeMod(g, keyName) { g.modifiers = g.modifiers.filter(m => m.key !== keyName); E.recomputeRules(g); }

function stall(g, pred, turns, why) {
  let n = 0;
  for (const p of g.pieces) if (pred(p)) { p.stun = Math.max(p.stun, turns); n++; }
  if (why && n) log(g, why, 'event');
  return n;
}
function scatter(g, pred) {
  const list = g.pieces.filter(pred);
  const cells = list.map(p => ({ x: p.x, y: p.y }));
  const mixed = shuffle(g, cells);
  list.forEach((p, i) => {
    const c = mixed[i];
    if (c && !obstacleAt(g, c.x, c.y) && !g.holes.has(key(c.x, c.y))) { p.x = c.x; p.y = c.y; }
  });
  return list.length;
}
function tpRandom(g, p) {
  const c = randFree(g);
  if (!c) return false;
  p.x = c.x; p.y = c.y;
  return true;
}
function killRandom(g, color, n, why) {
  const list = shuffle(g, g.pieces.filter(p => p.color === color && p.type !== 'k'));
  let k = 0;
  for (const p of list) { if (k >= n) break; removePiece(g, p, { noRecord: true }); k++; }
  if (k && why) log(g, why, 'boom');
  return k;
}
function spawnFor(g, color, type, n, tag) {
  let k = 0;
  for (let i = 0; i < n; i++) {
    const c = randFree(g);
    if (!c) break;
    addPiece(g, color, type, c.x, c.y, { tag: tag || null });
    k++;
  }
  return k;
}
function spawnAt(g, color, type, x, y, tag) {
  if (!inBoard(g, x, y)) return null;
  const p = pieceAt(g, x, y);
  if (p) removePiece(g, p, { noRecord: true });
  const ob = obstacleAt(g, x, y);
  if (ob && ob.hp !== Infinity) g.obstacles = g.obstacles.filter(o => o !== ob);
  return addPiece(g, color, type, x, y, { tag: tag || null });
}
function mirror(g) {
  for (const p of g.pieces) p.y = g.H - 1 - p.y;
  for (const o of g.obstacles) o.y = g.H - o.y - o.h;
  const fix = set => {
    const out = new Set();
    for (const k of set) { const [x, y] = k.split(',').map(Number); out.add(key(x, g.H - 1 - y)); }
    return out;
  };
  g.holes = fix(g.holes); g.slow = fix(g.slow); g.asphalt = fix(g.asphalt);
  for (const b of g.blocked) b.y = g.H - 1 - b.y;
  for (const m of g.mines) m.y = g.H - 1 - m.y;
  g.portals = g.portals.map(p => ({ ax: p.ax, ay: g.H - 1 - p.ay, bx: p.bx, by: g.H - 1 - p.by }));
  dedupePieces(g);
  g.lastMove = null;
}
function rotateBoard(g) {
  if (g.W !== g.H) { mirror(g); return; }
  const N = g.W;
  const rot = (x, y) => ({ x: N - 1 - y, y: x });
  for (const p of g.pieces) { const c = rot(p.x, p.y); p.x = c.x; p.y = c.y; }
  for (const o of g.obstacles) {
    const c = rot(o.x, o.y);
    const w = o.w, h = o.h;
    o.x = c.x - (h - 1); o.y = c.y;
    o.w = h; o.h = w;
    o.x = Math.max(0, Math.min(N - o.w, o.x));
    o.y = Math.max(0, Math.min(N - o.h, o.y));
  }
  const rotSet = set => {
    const out = new Set();
    for (const k of set) { const [x, y] = k.split(',').map(Number); const c = rot(x, y); out.add(key(c.x, c.y)); }
    return out;
  };
  g.holes = rotSet(g.holes); g.slow = rotSet(g.slow); g.asphalt = rotSet(g.asphalt);
  for (const b of g.blocked) { const c = rot(b.x, b.y); b.x = c.x; b.y = c.y; }
  for (const m of g.mines) { const c = rot(m.x, m.y); m.x = c.x; m.y = c.y; }
  g.portals = g.portals.map(p => { const a = rot(p.ax, p.ay), b = rot(p.bx, p.by); return { ax: a.x, ay: a.y, bx: b.x, by: b.y }; });
  dedupePieces(g);
  g.lastMove = null;
}
function dedupePieces(g) {
  const seen = new Set();
  for (const p of g.pieces.slice()) {
    const k = key(p.x, p.y);
    if (seen.has(k) || obstacleAt(g, p.x, p.y) || g.holes.has(k)) {
      const c = randFree(g);
      if (c) { p.x = c.x; p.y = c.y; seen.add(key(c.x, c.y)); }
      else removePiece(g, p, { noRecord: true });
    } else seen.add(k);
  }
}
function addPortal(g, a, b, colors) {
  g.portals.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y, ca: colors ? colors[0] : 'blue', cb: colors ? colors[1] : 'orange' });
}
function attackAll(g, cx, cy, radius, ignoreColor, why) {
  const hit = g.pieces.filter(p => (p.type !== 'k' || g.mode === 'kill') && Math.abs(p.x - cx) <= radius && Math.abs(p.y - cy) <= radius && p.color !== ignoreColor);
  for (const p of hit) { if (p.shield > 0) p.shield--; else removePiece(g, p, { noRecord: true }); }
  if (hit.length && why) log(g, why, 'boom');
  return hit.length;
}
function nearestPiece(g, x, y, pred) {
  let best = null, bd = 1e9;
  for (const p of g.pieces) {
    if (pred && !pred(p)) continue;
    const d = Math.abs(p.x - x) + Math.abs(p.y - y);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}
function emptyNear(g, x, y) {
  let best = null, bd = 1e9;
  for (let yy = 0; yy < g.H; yy++) for (let xx = 0; xx < g.W; xx++) {
    if (!cellFree(g, xx, yy)) continue;
    const d = Math.abs(xx - x) + Math.abs(yy - y);
    if (d < bd) { bd = d; best = { x: xx, y: yy }; }
  }
  return best;
}
function value(p) { return ({ p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 })[p.type] || 1; }

// отложенные эффекты: fn(g) выполнится через plies полуходов
function schedule(g, plies, fn) {
  g.pending = g.pending || [];
  g.pending.push({ at: g.ply + plies, fn });
}
// постоянный эффект, вызывается раз в полуход (в E.tick)
function hook(g, name, fn, until) {
  g.hooks = g.hooks || [];
  g.hooks = g.hooks.filter(h => h.name !== name);
  g.hooks.push({ name, fn, until: until === undefined ? Infinity : (until === Infinity ? Infinity : g.ply + until) });
}
function unhook(g, name) { g.hooks = (g.hooks || []).filter(h => h.name !== name); }
// визуальный эффект для клиента (живёт seconds секунд)
function uiFx(g, kind, seconds, params) {
  const now = Date.now();
  g.ui = (g.ui || []).filter(u => u.until > now);
  g.ui.push({ kind, until: now + seconds * 1000, params: params || {} });
  return g.ui;
}

module.exports = {
  E, key, inBoard, pieceAt, obstacleAt, cellFree, emptyCells, otherColor, addPiece, removePiece,
  addModifier, log, boom, recomputeRules: E.recomputeRules,
  pick, randInt, roll, shuffle, pieces, byType, freeCells, randFree, rectFree, findSpot,
  areaCells, clearArea, spawnObstacle, addHole, addBlocked, addSlow, addAsphalt, addMod, removeMod,
  stall, scatter, tpRandom, killRandom, spawnFor, spawnAt, mirror, rotateBoard, dedupePieces,
  addPortal, attackAll, nearestPiece, emptyNear, value, findKing: E.findKing, schedule, hook, unhook, uiFx,
  fx: E.fx, addDent: E.addDent, crushRect: E.crushRect,
};
