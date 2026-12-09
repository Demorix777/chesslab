'use strict';
/*
 CHAOS CHESS — игровое ядро (без DOM, без сети).
 Доска: W x H, x 0..W-1 (a..), y 0..H-1 (ранг 1 = y 0). Белые идут +y.
*/

const DIRS = {
  straight: [[1, 0], [-1, 0], [0, 1], [0, -1]],
  diag: [[1, 1], [1, -1], [-1, 1], [-1, -1]],
  all: [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]],
  knight: [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]],
};

const LIMITS = { minW: 4, maxW: 12, minH: 4, maxH: 12 };

const BASE_RULES = {
  pawnStepMax: 2,        // на сколько вперёд (2 только с домашней линии)
  pawnCaptureReach: 1,   // дальность диагонального боя пешки
  pawnBackward: false,   // пешки могут и назад
  pawnsAsQueens: false,  // пешки ходят как ферзи
  pawnPromote: 'q',      // во что превращаются
  allDiagonalOnly: false,
  allStraightOnly: false,
  knightAsBishop: false,
  bishopAsKnight: false,
  rookSniper: false,     // ладья бьёт на расстоянии, не сходя с места
  jumpAny: false,        // слайдеры игнорируют фигуры
  ghostAllies: false,    // проходить сквозь своих
  wrapEdges: false,      // noclip через край
  slideUntilBlocked: false, // гололёд
  noCapture: false,      // нельзя бить вообще
  mustCapture: false,    // обязан бить
  ignoreCheck: false,    // королю всё равно на шах
  knightsBanned: false,
  rooksBanned: false,
  noPromotion: false,
  shieldAll: false,
  berserk: false,        // после убийства — ещё ход
  doubleMove: false,     // два хода за раунд
  randomPawnDir: false,
  zombieOnDeath: false,
  explodeOnDeath: false,
  explodePawns: false,
  paralysisAura: false,
  weak: 0,               // -1 к дальности слайдеров
  extraReach: 0,         // +N к дальности
  // --- флаги из ивентов ---
  noCaptureHeavy: false,      // ферзи/ладьи не бьют
  captureValueLimit: false,   // нельзя бить более дорогую фигуру
  queenCapturePawnsOnly: false,
  dodgeChance: 0,             // шанс увернуться
  pawnImmuneHeavy: false,     // пешек не берут q/r/b
  bishopDarkOnly: false,      // слоны только по тёмным клеткам
  kingAsQueen: false,         // король ходит как ферзь
  queenSniper: false,         // ферзь бьёт по линии не сходя с места
  reflectDamage: false,       // атакующий умирает вместе с целью
  boomerang: false,           // после удара возврат на исходную
  sanctuary: false,           // в центре нельзя бить
  parityCapture: false,       // бить только на клетках другого цвета
  hideTypes: false,           // типы вражеских фигур скрыты
  fogRadius: 0,               // туман войны
  respawnOnDeath: false,      // срубленные возвращаются на базу
  sidewaysOnly: false,        // только вбок
  clickOffset: false,
};

function key(x, y) { return x + ',' + y; }
function parseKey(k) { const [x, y] = k.split(',').map(Number); return { x, y }; }
function inBoard(g, x, y) { return x >= 0 && x < g.W && y >= 0 && y < g.H; }
function opp(c) { return c === 'w' ? 'b' : c === 'b' ? 'w' : null; }
function otherColor(c) { return c === 'w' ? 'b' : 'w'; }

// --- генератор случайных чисел с сидом (mulberry32) ----------------
function makeRng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let idSeq = 1;
function uid(prefix) { return prefix + (idSeq++).toString(36) + Math.floor(Math.random() * 1e4).toString(36); }

// ---------------------------------------------------------------- create
function createGame(opts) {
  const W = Math.min(LIMITS.maxW, Math.max(LIMITS.minW, opts.W || 8));
  const H = Math.min(LIMITS.maxH, Math.max(LIMITS.minH, opts.H || 8));
  const g = {
    id: opts.id || uid('g'),
    mode: opts.mode === 'kill' ? 'kill' : 'classic',
    W, H,
    turn: 'w',
    ply: 1,
    status: 'active',
    winner: null,
    endReason: null,
    pieces: [],
    obstacles: [],
    holes: new Set(),
    blocked: [],      // {x,y,until,kind,label}
    slow: new Set(),  // клетки, вход стоит ход
    asphalt: new Set(),
    mines: [],        // {x,y,hidden:true}
    portals: [],      // {ax,ay,bx,by}
    shadows: [],      // {x,y,w,h,kind} — тень от падающего объекта (не мешает фигурам)
    tracks: [],       // 'x,y' — колеи от гусениц танка
    dents: [],        // {x,y,type,color} — расплющенные фигуры
    shells: [],       // {id,x,y,dx,dy,armed}
    fx: [],           // разовые эффекты для клиента (звук/вспышка)
    bottle: null,     // состояние гигантской бутылки (цикл по часам)
    ufo: null,        // {x,y,phase,until,victimId}
    modifiers: [],    // {key,name,desc,until,rules}
    rulesBase: Object.assign({}, BASE_RULES),
    rules: Object.assign({}, BASE_RULES),
    log: [],
    lastMove: null,
    players: opts.players || { w: { name: 'Белые' }, b: { name: 'Чёрные' } },
    rng: makeRng(opts.seed || Date.now()),
    eventsFired: [],
    moveNo: 0,
    captured: { w: [], b: [] },
    extraTurns: 0,        // доп. ходы (двойной ход, берсерк)
    startedAt: Date.now(),
    lastEventAt: 0,
    neutralMoves: 0,
    stats: { captures: {} },
    // секретка «Alien Gambit»: кони, дошедшие до f7/f2, и факт их жертвы там
    alienKnights: { w: [], b: [] },
    alienSac: { w: false, b: false },
  };
  setupStandard(g);
  return g;
}

function setupStandard(g) {
  const back = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  g.pieces = [];
  if (g.W === 8 && g.H === 8) {
    for (let x = 0; x < 8; x++) {
      addPiece(g, 'w', back[x], x, 0);
      addPiece(g, 'w', 'p', x, 1);
      addPiece(g, 'b', 'p', x, 6);
      addPiece(g, 'b', back[x], x, 7);
    }
  } else {
    const cx = Math.floor(g.W / 2);
    for (let x = 0; x < g.W; x++) {
      addPiece(g, 'w', 'p', x, 1);
      addPiece(g, 'b', 'p', x, g.H - 2);
    }
    addPiece(g, 'w', 'k', cx, 0); addPiece(g, 'b', 'k', cx, g.H - 1);
    addPiece(g, 'w', 'q', cx - 1, 0); addPiece(g, 'b', 'q', cx - 1, g.H - 1);
    addPiece(g, 'w', 'q', cx + 1, 0 > 0 ? 0 : 0);
    addPiece(g, 'b', 'q', cx + 1, g.H - 1);
  }
}

// ---------------------------------------------------------------- доступ к клеткам
function obstacleAt(g, x, y) {
  for (const o of g.obstacles) {
    if (x >= o.x && x < o.x + o.w && y >= o.y && y < o.y + o.h) return o;
  }
  return null;
}
function pieceAt(g, x, y) {
  for (const p of g.pieces) if (p.x === x && p.y === y) return p;
  return null;
}
function cellBlocked(g, x, y, ply) {
  for (const b of g.blocked) {
    if (b.x === x && b.y === y && (b.until === Infinity || b.until > (ply || g.ply))) return b;
  }
  return null;
}
function isLava(g, x, y) { return !!(g.lava && g.lava.has(x + ',' + y)); }

function cellFree(g, x, y) {
  if (!inBoard(g, x, y)) return false;
  if (g.lava && g.lava.has(key(x, y))) return false;   // лава непроходима
  if (g.holes.has(key(x, y))) return false;
  if (obstacleAt(g, x, y)) return false;
  if (cellBlocked(g, x, y)) return false;
  if (pieceAt(g, x, y)) return false;
  return true;
}

// ---------------------------------------------------------------- добавление/удаление
function nextId(g, p) { return p + '_' + (++g.pieceSeq || (g.pieceSeq = 1)); }

function addPiece(g, color, type, x, y, extra) {
  const p = Object.assign({
    id: uid('p'), color, type, x, y,
    hp: 1, shield: 0, stun: 0, born: g.ply, moved: false, tag: null, revealed: true,
  }, extra || {});
  if (!g.pieceSeq) g.pieceSeq = 0;
  p.id = 'p' + (++g.pieceSeq) + '_' + Math.floor(g.rng() * 1e4);
  g.pieces.push(p);
  return p;
}

function removePiece(g, p, opts) {
  const i = g.pieces.indexOf(p);
  if (i < 0) return false;
  // В классике короля нельзя убить вообще — только мат (исключение: force — лава).
  if (p.type === 'k' && g.mode !== 'kill' && !g.escapeRule && !(opts && opts.force)) return false;
  if (g.killCounter != null) g.killCounter += 1;
  g.pieces.splice(i, 1);
  g.captured[p.color] = g.captured[p.color] || [];
  if (opts && opts.noRecord !== true) g.captured[p.color].push({ type: p.type, by: opts.by || null });
  return true;
}

function findKing(g, color) {
  const all = g.pieces.filter(p => p.type === 'k' && p.color === color);
  return all.find(p => p.tag !== 'fake') || all[0] || null;
}

function obstaclesUnder(g, p) { const o = obstacleAt(g, p.x, p.y); return o; }

// сдвинуть фигуру на свободное место рядом (или удалить)
function ejectToFree(g, p) {
  const cells = emptyCells(g).filter(c => Math.abs(c.x - p.x) <= 2 && Math.abs(c.y - p.y) <= 2);
  if (!cells.length) { removePiece(g, p, { noRecord: true }); return null; }
  const c = cells[Math.floor(g.rng() * cells.length)];
  p.x = c.x; p.y = c.y;
  return c;
}

function emptyCells(g) {
  const out = [];
  for (let y = 0; y < g.H; y++) for (let x = 0; x < g.W; x++) if (cellFree(g, x, y)) out.push({ x, y });
  return out;
}
function occupiedCells(g) {
  return g.pieces.map(p => ({ x: p.x, y: p.y, piece: p }));
}

// ---------------------------------------------------------------- правила
function recomputeRules(g) {
  const r = Object.assign({}, g.rulesBase);
  for (const m of g.modifiers) {
    if (!m.rules) continue;
    for (const k in m.rules) {
      if (typeof m.rules[k] === 'number' && typeof r[k] === 'number' && k !== 'weak' && k !== 'extraReach') r[k] = m.rules[k];
      else r[k] = m.rules[k];
    }
  }
  g.rules = r;
}

function addModifier(g, mod) {
  g.modifiers = g.modifiers.filter(m => m.key !== mod.key);
  g.modifiers.push(mod);
  recomputeRules(g);
}

function expireModifiers(g) {
  const before = g.modifiers.length;
  g.modifiers = g.modifiers.filter(m => m.until === Infinity || m.until > g.ply);
  if (g.modifiers.length !== before) recomputeRules(g);
}

function log(g, text, kind) {
  g.log.push({ t: Date.now(), ply: g.ply, text, kind: kind || 'info' });
  if (g.log.length > 200) g.log.shift();
}

// ---------------------------------------------------------------- генерация ходов
function slide(g, p, dirs, opts) {
  const r = g.rules;
  const out = [];
  const reachExtra = (r.extraReach || 0) - (r.weak || 0);
  const onAsphalt = g.asphalt.has(key(p.x, p.y));
  for (const [dx, dy] of dirs) {
    let x = p.x, y = p.y;
    const maxSteps = opts.maxSteps || (onAsphalt ? Math.max(g.W, g.H) + 4 : Math.max(g.W, g.H) + 1) + reachExtra;
    for (let step = 0; step < maxSteps; step++) {
      x += dx; y += dy;
      if (r.wrapEdges) {
        x = (x + g.W) % g.W; y = (y + g.H) % g.H;
        if (x === p.x && y === p.y) break;
      } else if (!inBoard(g, x, y)) break;
      if (g.holes.has(key(x, y))) break;
      if (isLava(g, x, y)) break;
      const blk = cellBlocked(g, x, y);
      if (blk) break;
      const ob = obstacleAt(g, x, y);
      if (ob) {
        if (ob.hp !== undefined && ob.hp !== Infinity && !ob.friendly) {
          if (!r.noCapture) out.push({ x, y, capture: true, obstacle: ob.id, slide: step + 1 });
        }
        break;
      }
      const target = pieceAt(g, x, y);
      if (target) {
        if (target.color !== p.color) {
          if (!r.noCapture) out.push({ x, y, capture: true, targetId: target.id, slide: step + 1 });
        } else if (r.ghostAllies && !r.slideUntilBlocked) {
          continue;
        }
        break;
      }
      out.push({ x, y, capture: false, slide: step + 1 });
      if (r.slideUntilBlocked) continue;
      if (r.jumpAny) continue;
      // стоп по достижении края не нужен — цикл сам прервётся
    }
  }
  return out;
}

function jump(g, p, dirs) {
  const out = [];
  for (const [dx, dy] of dirs) {
    let x = p.x + dx, y = p.y + dy;
    if (g.rules.wrapEdges) { x = (x + g.W) % g.W; y = (y + g.H) % g.H; }
    if (!inBoard(g, x, y)) continue;
    if (g.holes.has(key(x, y))) continue;
    if (isLava(g, x, y)) continue;
    if (obstacleAt(g, x, y) || cellBlocked(g, x, y)) continue;
    const t = pieceAt(g, x, y);
    if (t) { if (t.color !== p.color && !g.rules.noCapture) out.push({ x, y, capture: true, targetId: t.id }); continue; }
    out.push({ x, y, capture: false });
  }
  return out;
}

function pawnMoves(g, p) {
  const r = g.rules;
  const out = [];
  const dir = p.color === 'w' ? 1 : -1;
  const dirs = r.pawnBackward ? [dir, -dir] : [dir];
  const home = p.color === 'w' ? 1 : g.H - 2;
  const stepMax = Math.max(1, Math.min(3, r.pawnStepMax || 1));
  const captureReach = Math.max(1, r.pawnCaptureReach || 1);

  for (const d of dirs) {
    const maxStep = (p.y === home && d === dir) ? stepMax : 1;
    for (let s = 1; s <= maxStep; s++) {
      const x = p.x, y = p.y + d * s;
      if (g.rules.wrapEdges) { if (y < 0 || y >= g.H) break; }
      if (!inBoard(g, x, y)) break;
      if (g.holes.has(key(x, y)) || obstacleAt(g, x, y) || cellBlocked(g, x, y) || isLava(g, x, y)) break;
      const t = pieceAt(g, x, y);
      if (t) break;
      out.push({ x, y, capture: false });
    }
    for (const dd of [-1, 1]) {
      for (let s = 1; s <= captureReach; s++) {
        let x = p.x + dd * s, y = p.y + d * s;
        if (g.rules.wrapEdges) { x = (x + g.W) % g.W; y = (y + g.H) % g.H; }
        if (!inBoard(g, x, y)) continue;
        if (g.holes.has(key(x, y)) || cellBlocked(g, x, y) || isLava(g, x, y)) continue;
        const ob = obstacleAt(g, x, y);
        if (ob) {
          if (ob.hp !== undefined && ob.hp !== Infinity && !r.noCapture) out.push({ x, y, capture: true, obstacle: ob.id });
          continue;
        }
        const t = pieceAt(g, x, y);
        if (t && t.color !== p.color && !r.noCapture) out.push({ x, y, capture: true, targetId: t.id });
      }
    }
  }
  // пешка-медик / особые мутации не тут
  return out;
}

const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 1000 };
const SANCTUARY = new Set(['3,3', '3,4', '4,3', '4,4']);

function applyFlags(g, p, moves) {
  const r = g.rules;
  const out = [];
  for (const m of moves) {
    if (!m.capture) { out.push(m); continue; }
    if (r.noCaptureHeavy && (p.type === 'q' || p.type === 'r')) continue;
    const t = pieceAt(g, m.x, m.y);
    if (t) {
      if (r.queenCapturePawnsOnly && p.type === 'q' && t.type !== 'p') continue;
      if (r.pawnImmuneHeavy && t.type === 'p' && (p.type === 'q' || p.type === 'r' || p.type === 'b')) continue;
      if (r.captureValueLimit && (VALUE[t.type] || 0) > (VALUE[p.type] || 0)) continue;
      if (r.parityCapture) {
        const par = (m.x + m.y) % 2;
        if (p.color === 'w' && par !== 0) continue;
        if (p.color === 'b' && par !== 1) continue;
      }
      if (r.sanctuary && SANCTUARY.has(key(m.x, m.y))) continue;
    }
    out.push(m);
  }
  return out;
}

function pieceMoves(g, p) {
  if (p.stun > 0) return [];
  const r = g.rules;
  if (p.color === 'w' && r.knightsBanned && p.type === 'n') return [];
  if (r.sidewaysOnly && p.type !== 'k') {
    const moves = [];
    for (const [dx, dy] of [[1, 0], [-1, 0]]) {
      for (let s = 1; s <= 2; s++) {
        const x = p.x + dx * s, y = p.y + dy * s;
        if (!inBoard(g, x, y) || obstacleAt(g, x, y) || cellBlocked(g, x, y) || g.holes.has(key(x, y)) || isLava(g, x, y)) break;
        const t = pieceAt(g, x, y);
        if (t) { if (t.color !== p.color && !r.noCapture) moves.push({ x, y, capture: true, targetId: t.id }); break; }
        moves.push({ x, y, capture: false });
      }
    }
    return applyFlags(g, p, moves);
  }
  if (p.type === 'p') {
    if (r.pawnsAsQueens) return applyFlags(g, p, slide(g, p, DIRS.all, {}));
    return applyFlags(g, p, pawnMoves(g, p));
  }
  let dirs = null, jumper = false, sniper = false;
  switch (p.type) {
    case 'n':
      if (r.knightAsBishop) { dirs = DIRS.diag; }
      else if (r.allStraightOnly) { dirs = DIRS.straight; }
      else if (r.allDiagonalOnly) { dirs = DIRS.diag; }
      else { dirs = DIRS.knight; jumper = true; }
      break;
    case 'b':
      if (r.bishopAsKnight) { dirs = DIRS.knight; jumper = true; }
      else if (r.allStraightOnly) { dirs = DIRS.straight; }
      else if (r.allDiagonalOnly) { dirs = DIRS.diag; }
      else { dirs = DIRS.diag; }
      break;
    case 'r':
      if (r.allDiagonalOnly) { dirs = DIRS.diag; }
      else if (r.allStraightOnly) { dirs = DIRS.straight; }
      else { dirs = DIRS.straight; }
      if (r.rookSniper) sniper = true;
      break;
    case 'q':
      if (r.allDiagonalOnly) { dirs = DIRS.diag; }
      else if (r.allStraightOnly) { dirs = DIRS.straight; }
      else { dirs = DIRS.all; }
      if (r.queenSniper) sniper = true;
      break;
    case 'k':
      if (r.kingAsQueen) dirs = DIRS.all;
      else return applyFlags(g, p, jump(g, p, DIRS.all));
      break;
    default:
      return applyFlags(g, p, jump(g, p, DIRS.all));
  }
  if (jumper) return applyFlags(g, p, jump(g, p, dirs));
  let moves = slide(g, p, dirs, {});
  if (p.type === 'b' && r.bishopDarkOnly) moves = moves.filter(m => ((m.x + m.y) % 2) === 0);
  if (sniper) for (const m of moves) if (m.capture) m.shoot = true;
  return applyFlags(g, p, moves);
}

function attacked(g, x, y, byColor) {
  for (const p of g.pieces) {
    if (p.color !== byColor) continue;
    const ms = pieceMoves(g, p);
    for (const m of ms) if (m.x === x && m.y === y) return p;
  }
  return null;
}

function inCheck(g, color) {
  const k = findKing(g, color);
  if (!k) return false;
  return !!attacked(g, k.x, k.y, otherColor(color));
}

function legalMovesFor(g, color) {
  const res = {};
  if (g.status !== 'active') return res;
  for (const p of g.pieces) {
    if (p.color !== color) continue;
    let ms = pieceMoves(g, p);
    // пешка-медик только лечит: никаких взятий
    if (p.tag === 'medic') ms = ms.filter(m => !m.capture && !m.obstacle);
    if (g.lava && g.lava.size) ms = ms.filter(m => !g.lava.has(m.x + ',' + m.y));
    const r = g.rules;
    // фильтр шаха
    if (!r.ignoreCheck && g.mode !== 'kill') {
      ms = ms.filter(m => {
        if (m.shoot) return true;
        const tk = pieceAt(g, m.x, m.y);
        if (tk && tk.type === 'k' && g.mode !== 'kill' && !g.escapeRule) return false; // короля не берут, только мат

        const capPiece = pieceAt(g, m.x, m.y);
        const capOb = obstacleAt(g, m.x, m.y);
        const oldX = p.x, oldY = p.y;
        p.x = m.x; p.y = m.y;
        let bad = false;
        if (capPiece) { const idx = g.pieces.indexOf(capPiece); g.pieces.splice(idx, 1); }
        bad = inCheck(g, color);
        if (capPiece) g.pieces.push(capPiece);
        p.x = oldX; p.y = oldY;
        if (capOb && capOb.hp !== Infinity) bad = false; // по препятствию можно бить
        return !bad;
      });
    }
    if (r.mustCapture) {
      const hasCap = ms.some(m => m.capture);
      if (hasCap) ms = ms.filter(m => m.capture);
    }
    if (ms.length) res[p.id] = ms;
  }
  return res;
}

function allPiecesStunned(g, color) {
  const own = g.pieces.filter(p => p.color === color);
  if (!own.length) return false;
  return own.every(p => p.stun > 0);
}

// ---------------------------------------------------------------- применение хода
const RPS_BEATS = { rock: 'scissors', scissors: 'paper', paper: 'rock' };
const RPS_RU = { rock: 'камень', scissors: 'ножницы', paper: 'бумага' };
const RPS_PIECE_RU = { p: 'пешку', n: 'коня', b: 'слона', r: 'ладью', q: 'ферзя', k: 'короля' };
const RPS_PIECE_NOM = { p: 'пешка', n: 'конь', b: 'слон', r: 'ладья', q: 'ферзь', k: 'король' };
const RPS_FEM = { p: true, r: true };

/* Камень-ножницы-бумага перед ударом: 5 секунд на выбор, иначе свою фигуру съедают. */
function resolveRps(g, choice) {
  const r = g.rps;
  if (!r) return false;
  g.rps = null;
  const mover = g.pieces.find(x => x.id === r.pieceId);
  if (!mover) { endTurn(g, r.by); return true; }
  const who = mover.color === 'w' ? 'белую' : 'чёрную';
  const bot = ['rock', 'scissors', 'paper'][Math.floor(g.rng() * 3)];
  // короля в КНБ убиваем по-настоящему: в классике removePiece иначе отказывает
  const rpsKill = (piece) => {
    const isKing = piece.type === 'k';
    // в классике короля нельзя убить вообще (только мат) — КНБ не исключение
    if (isKing && g.mode !== 'kill' && !g.escapeRule) {
      log(g, `${piece.color === 'w' ? 'Белый' : 'Чёрный'} король отбился от удара — в этом режиме его не убить, атака отменена.`, 'event');
      return false;
    }
    if (isKing) g.kingCause = 'rps';
    removePiece(g, piece, { noRecord: true, force: isKing });
    return true;
  };
  if (!choice) {
    log(g, `Не успел выбрать — бот показал ${RPS_RU[bot]} и съел ${who} ${RPS_PIECE_RU[mover.type] || 'фигуру'}!`, 'boom');
    rpsKill(mover);
    endTurn(g, r.by);
    checkEnd(g);
    return true;
  }
  log(g, `Ты: ${RPS_RU[choice]} · бот: ${RPS_RU[bot]}`, 'info');
  if (choice === bot) {
    log(g, 'Ничья в КНБ — ход отменён.', 'info');
    endTurn(g, r.by);
    return true;
  }
  if (RPS_BEATS[choice] === bot) {
    log(g, `${RPS_RU[choice]} бьёт ${RPS_RU[bot]} — удар проходит!`, 'good');
    g.rpsBypass = true;
    const res = applyMove(g, r.by, r.from, r.to);
    g.rpsBypass = false;
    if (!res || !res.ok) endTurn(g, r.by);
    return true;
  }
  const fem = !!RPS_FEM[mover.type];
  const adj = mover.color === 'w' ? (fem ? 'Белая' : 'Белый') : (fem ? 'Чёрная' : 'Чёрный');
  log(g, `Бот показал ${RPS_RU[bot]} — это бьёт ${RPS_RU[choice]}. ${adj} ${RPS_PIECE_NOM[mover.type] || 'фигура'} гибнет!`, 'boom');
  rpsKill(mover);
  endTurn(g, r.by);
  checkEnd(g);
  return true;
}

function applyMove(g, color, from, to) {
  if (g.rps) return { ok: false, error: 'Сначала доиграй камень-ножницы-бумагу' };
  if (g.promotion) return { ok: false, error: 'Сначала выбери фигуру для пешки' };
  if (g.status !== 'active') return { ok: false, error: 'Игра окончена' };
  if (g.turn !== color && g.extraTurns <= 0) return { ok: false, error: 'Не ваш ход' };
  const p = pieceAt(g, from.x, from.y);
  if (!p || p.color !== color) return { ok: false, error: 'Нет вашей фигуры' };
  if (p.stun > 0) return { ok: false, error: 'Фигура оглушена' };
  if (g.promotion) return { ok: false, error: 'Сначала выбери фигуру для превращения' };

  let m;
  const god = g.godMode === color;
  if (god) {
    if (!inBoard(g, to.x, to.y)) return { ok: false, error: 'Мимо доски' };
    m = { x: to.x, y: to.y, capture: !!pieceAt(g, to.x, to.y), god: true };
    g.godMode = null;
    log(g, 'РЕЖИМ БОГА: фигура перенесена рукой!', 'event');
  } else {
    const legal = legalMovesFor(g, color)[p.id] || [];
    m = legal.find(mm => mm.x === to.x && mm.y === to.y);
    if (!m) return { ok: false, error: 'Так ходить нельзя' };
  }

  const evs = [];
  const startX = p.x, startY = p.y;
  let capturedSomething = false;
  g.killCounter = 0;

  // выстрел без перемещения (ладья/ферзь-снайпер, метание щита)
  if (m.shoot && !m.god) {
    const target = pieceAt(g, to.x, to.y);
    if (target) {
      const res = hitPiece(g, p, target, { byMove: true });
      evs.push(res);
      capturedSomething = !!res.captured;
    }
    g.lastMove = { from: { x: startX, y: startY }, to: { x: to.x, y: to.y }, color, shoot: true, kills: g.killCounter };
    g.killCounter = null;
    return finishAfterMove(g, color, evs, capturedSomething);
  }

  const target = pieceAt(g, to.x, to.y);
  const ob = obstacleAt(g, to.x, to.y);

  if (target && target.color !== color) {
    if (g.rules.rps && !g.rpsBypass) {
      g.rps = {
        by: color, pieceId: p.id, targetId: target.id,
        from: { x: startX, y: startY }, to: { x: to.x, y: to.y },
        pieceType: p.type, targetType: target.type,
        at: Date.now(), until: Date.now() + 5000,
      };
      log(g, 'КАМЕНЬ-НОЖНИЦЫ-БУМАГА! 5 секунд на выбор — не успеешь, и твою фигуру съедят.', 'event');
      return { ok: true, pending: 'rps' };
    }
    const result = hitPiece(g, p, target, { byMove: true });
    capturedSomething = !!result.captured;
    evs.push(result);
    if (result.bounced) {
      if (!g.pieces.includes(p) && result.reflected) return finishAfterMove(g, color, evs, true);
      endTurn(g, color, { noSwitch: !!g.rules.doubleMove });
      return { ok: true, moves: evs, bounced: true };
    }
    if (!g.pieces.includes(p)) return finishAfterMove(g, color, evs, true);
  } else if (ob && !m.god) {
    if (ob.hp !== Infinity) {
      ob.hp -= 1;
      if (ob.hp <= 0) {
        g.obstacles = g.obstacles.filter(o => o !== ob);
        log(g, `${p.color === 'w' ? 'Белые' : 'Чёрные'} разрушили ${ob.name}!`, 'boom');
        evs.push({ type: 'destroy-obstacle', name: ob.name });
        if (ob.onDestroy) { try { ob.onDestroy(g); } catch (e) { } }
      } else if (ob.hp !== Infinity) {
        log(g, `${ob.name} держит удар (${ob.hp} осталось)`, 'boom');
      }
      endTurn(g, color);
      return { ok: true, moves: evs };
    }
  }

  p.x = to.x; p.y = to.y; p.moved = true;

  // «Alien Gambit»: запоминаем коня, который сам пришёл на f7 (белые) / f2 (чёрные)
  if (!m.god && isGambitSquare(g, p)) g.alienKnights[p.color].push(p.id);

  // портал
  const portal = g.portals.find(pt => (pt.ax === p.x && pt.ay === p.y) || (pt.bx === p.x && pt.by === p.y));
  if (portal) {
    const dest = (portal.ax === p.x && portal.ay === p.y) ? { x: portal.bx, y: portal.by } : { x: portal.ax, y: portal.ay };
    const behind = { x: dest.x * 2 - p.x, y: dest.y * 2 - p.y };
    const victim = inBoard(g, behind.x, behind.y) ? pieceAt(g, behind.x, behind.y) : null;
    if (victim && victim.color !== p.color) {
      removePiece(g, victim, { by: p.id });
      log(g, 'Портал выбросил фигуру прямо на врага!', 'boom');
    }
    if (inBoard(g, behind.x, behind.y) && cellFree(g, behind.x, behind.y)) { p.x = behind.x; p.y = behind.y; }
    else if (inBoard(g, dest.x, dest.y) && cellFree(g, dest.x, dest.y)) { p.x = dest.x; p.y = dest.y; }
    evs.push({ type: 'portal' });
  }

  // мина
  const mine = g.mines.find(mi => mi.x === p.x && mi.y === p.y);
  if (mine) {
    g.mines = g.mines.filter(mi => mi !== mine);
    boom(g, p.x, p.y, 1, p.id);
    log(g, 'Мина! Фигура подорвалась.', 'boom');
    evs.push({ type: 'mine' });
    if (!g.pieces.includes(p)) return finishAfterMove(g, color, evs, capturedSomething);
  }

  // болото / медленные клетки
  if (g.slow.has(key(p.x, p.y))) p.stun = Math.max(p.stun, 1);

  // бумеранг
  if (capturedSomething && g.rules.boomerang) {
    const backOk = inBoard(g, startX, startY) && !pieceAt(g, startX, startY) && !obstacleAt(g, startX, startY);
    if (backOk) { p.x = startX; p.y = startY; log(g, 'Бумеранг: фигура вернулась на исходную клетку.', 'event'); }
  }

  g.lastMove = { from: { x: startX, y: startY }, to: { x: p.x, y: p.y }, color, kills: g.killCounter || 0 };
  g.killCounter = null;

  // пользовательские хуки хода
  if (Array.isArray(g.moveHooks)) {
    for (const h of g.moveHooks.slice()) {
      try { h.fn(g, p, { x: startX, y: startY }, { x: p.x, y: p.y }); } catch (e) { }
    }
  }

  // превращение пешки: игрок сам выбирает фигуру (или правило форсирует ладью)
  if (p.type === 'p' && !g.rules.noPromotion) {
    const last = p.color === 'w' ? g.H - 1 : 0;
    if (p.y === last) {
      const forced = g.rules.pawnPromote && g.rules.pawnPromote !== 'q' ? g.rules.pawnPromote : null;
      if (forced) {
        p.type = forced;
        log(g, `Пешка ${p.color === 'w' ? 'белых' : 'чёрных'} стала ${PROMO_RU[forced]}!`, 'good');
        evs.push({ type: 'promote', to: forced });
      } else {
        g.promotion = { id: p.id, color: p.color, x: p.x, y: p.y, at: Date.now(), choices: ['q', 'r', 'b', 'n'] };
        log(g, `Пешка ${p.color === 'w' ? 'белых' : 'чёрных'} дошла до края — выбери фигуру`, 'good');
        return { ok: true, moves: evs, pendingPromotion: true };
      }
    }
  }

  if (g.rules.berserk && capturedSomething && !g.berserkUsed) {
    g.berserkUsed = true;
    g.extraTurns = Math.max(g.extraTurns, 1);
    log(g, 'БЕРСЕРК: ещё один ход за убийство!', 'good');
  }

  // ничья по 50 ходам
  if (capturedSomething || p.type === 'p') g.halfmove = 0;
  else g.halfmove = (g.halfmove || 0) + 1;

  return finishAfterMove(g, color, evs, capturedSomething);
}

/* Подпись позиции для правила троекратного повторения. */
function positionSig(g) {
  const list = g.pieces.map(p => p.color + p.type + p.x + ',' + p.y).sort();
  const lava = g.lava ? Array.from(g.lava).sort().join(';') : '';
  const obs = g.obstacles.map(o => o.x + ',' + o.y + ',' + o.w + ',' + o.h).sort().join(';');
  return g.turn + '|' + g.W + 'x' + g.H + '|' + list.join(';') + '|' + lava + '|' + obs;
}

/* «Alien Gambit»: f7 для белых (5,6) и f2 для чёрных (5,1) на классической доске 8×8. */
function isGambitSquare(g, p) {
  if (!p || p.type !== 'n' || p.color === 'x') return false;
  if (g.W !== 8 || g.H !== 8) return false;
  return p.color === 'w' ? (p.x === 5 && p.y === 6) : (p.x === 5 && p.y === 1);
}

function hitPiece(g, attacker, target, opts) {
  const out = { type: 'hit', target: target.id, targetType: target.type };
  const r = g.rules;
  if (target.type === 'k' && g.mode !== 'kill' && !g.escapeRule) {
    log(g, 'Короля нельзя взять — нужен мат', 'info');
    return Object.assign(out, { bounced: true, king: true });
  }
  if (r.dodgeChance && g.rng() < r.dodgeChance) {
    log(g, 'Цель увернулась от удара!', 'info');
    return Object.assign(out, { bounced: true, dodged: true });
  }
  if (target.shield > 0) {
    target.shield -= 1;
    log(g, 'Щит выдержал удар!', 'info');
    return Object.assign(out, { bounced: true, shield: true });
  }
  if (target.hp > 1) {
    target.hp -= 1;
    log(g, 'Броня сбита, фигура жива!', 'info');
    return Object.assign(out, { bounced: true, armor: true });
  }
  if (r.respawnOnDeath && target.color !== 'x') {
    const y = target.color === 'w' ? 0 : g.H - 1;
    const spot = emptyCells(g).filter(c => c.y === y)[0] || emptyCells(g)[0];
    if (spot) {
      target.x = spot.x; target.y = spot.y;
      log(g, 'Лазертаг: фигура респавнится на базе!', 'info');
      return Object.assign(out, { respawned: true });
    }
  }
  // «Alien Gambit»: конь погиб именно на своей жертвенной клетке — это и есть секретное комбо
  if (isGambitSquare(g, target) && g.alienKnights[target.color].indexOf(target.id) >= 0) g.alienSac[target.color] = true;
  removePiece(g, target, { by: attacker.id, allowKing: true });
  g.stats.captures[attacker.id] = (g.stats.captures[attacker.id] || 0) + 1;
  out.captured = true;
  if (r.explodePawns && target.type === 'p') boom(g, target.x, target.y, 1, attacker.id);
  if (r.zombieOnDeath && target.color !== 'x') {
    addPiece(g, 'x', 'p', target.x, target.y, { tag: 'zombie' });
    log(g, 'Убитая фигура встала зомби!', 'boom');
  }
  if (r.explodeOnDeath) boom(g, target.x, target.y, 1, attacker.id);
  if (r.paralysisAura) {
    for (const q of g.pieces) {
      if (q.color !== attacker.color && Math.abs(q.x - target.x) <= 1 && Math.abs(q.y - target.y) <= 1) q.stun = Math.max(q.stun, 1);
    }
  }
  if (r.reflectDamage && g.pieces.includes(attacker)) {
    removePiece(g, attacker, { noRecord: true });
    out.reflected = true;
    log(g, 'Отражение: атакующий погиб вместе с целью!', 'boom');
  }
  return out;
}

function boom(g, cx, cy, radius, ignoreId) {
  const hit = g.pieces.filter(p => Math.abs(p.x - cx) <= radius && Math.abs(p.y - cy) <= radius && p.id !== ignoreId);
  for (const p of hit) {
    if (p.type === 'k' && g.mode !== 'kill') continue;
    if (p.shield > 0) { p.shield--; continue; }
    removePiece(g, p, { noRecord: true });
  }
  return hit.length;
}

function finishAfterMove(g, color, evs, capturedSomething) {
  // двойной ход: ровно один дополнительный полуход за раунд
  if (g.rules.doubleMove && !g.extraUsed && !g.extraTurns) {
    g.extraUsed = true;
    g.extraTurns = 1;
    log(g, 'ДВОЙНОЙ ХОД!', 'good');
  }
  endTurn(g, color);
  return { ok: true, moves: evs };
}

function endTurn(g, color, opts) {
  if (!opts || !opts.noSwitch) {
    if (g.extraTurns > 0) {
      g.extraTurns -= 1;
      return;
    }
    // спад оглушения у фигур, которые ходили
    for (const p of g.pieces) if (p.color === color && p.stun > 0) p.stun -= 1;
    g.turn = otherColor(color);
    g.extraUsed = false;      // новый раунд — лишний ход снова доступен
    g.berserkUsed = false;
    g.ply++;
    g.turnStartedAt = Date.now();
    g.rep = g.rep || {};
    const sig = positionSig(g);
    g.rep[sig] = (g.rep[sig] || 0) + 1;
  }
  expireModifiers(g);
  checkEnd(g);
}

function checkEnd(g) {
  if (g.status !== 'active') return;
  if (g.promotion) return;
  const wKing = findKing(g, 'w'), bKing = findKing(g, 'b');
  const cause = g.kingCauseText ? g.kingCauseText
    : g.kingCause === 'lava' ? 'сгорел в лаве'
    : g.kingCause === 'duel' ? 'погиб на дуэли'
    : g.kingCause === 'crushed' ? 'раздавлен'
    : g.kingCause === 'rps' ? 'проиграл в камень-ножницы-бумага' : null;
  if (!wKing && !bKing) { endGame(g, null, 'Оба короля погибли — ничья'); return; }
  if (!wKing) { endGame(g, 'b', cause ? 'Король белых ' + cause : (g.mode === 'kill' ? 'Король белых убит' : 'Король белых погиб')); return; }
  if (!bKing) { endGame(g, 'w', cause ? 'Король чёрных ' + cause : (g.mode === 'kill' ? 'Король чёрных убит' : 'Король чёрных погиб')); return; }
  if ((g.halfmove || 0) >= 100) { endGame(g, null, 'Ничья: 50 ходов без взятий и ходов пешками'); return; }
  const repN = (g.rep && g.rep[positionSig(g)]) || 0;
  if (repN >= 4) {
    // тянуть время перестановками больше не выйдет: виноват тот, кто только что сходил
    const culprit = (g.lastMove && g.lastMove.color) || otherColor(g.turn);
    endGame(g, otherColor(culprit), 'Поражение за тянучку: позиция повторена 4 раза');
    return;
  }
  if (repN === 3 && g.repWarned !== positionSig(g)) {
    g.repWarned = positionSig(g);
    log(g, 'Позиция повторилась трижды. Ещё один повтор — и поражение за тянучку.', 'warn');
  }
  const side = g.turn;
  const moves = legalMovesFor(g, side);
  const any = Object.keys(moves).length > 0;
  if (!any) {
    const stunnedSide = allPiecesStunned(g, side);
    // спящий король под шахом — это мат: уйти ему нечем
    if (inCheck(g, side)) {
      endGame(g, otherColor(side), stunnedSide ? 'Мат: король спит и не может уйти' : 'Мат');
      return;
    }
    if (stunnedSide) {
      // не пат, а пропуск хода: endTurn списывает оглушение, иначе фигуры не проснутся
      endTurn(g, side);
      log(g, 'Все фигуры спят — ход пропущен', 'info');
      return;
    }
    if (g.lava && g.lava.size) {
      // когда доска в лаве, «некуда ходить» — не пат, пусть решает огонь
      endTurn(g, side);
      log(g, 'Ходить некуда — доска в лаве, ход пропущен', 'info');
      return;
    }
    if (g.mode === 'kill') { endGame(g, otherColor(side), 'Нечем ходить — поражение'); return; }
    const onlyKings = g.pieces.filter(p => p.type !== 'k').length === 0;
    if (onlyKings && !g.kduel && !g.kduelRolled && g.rng() < 0.35) {
      g.kduelRolled = true;
      startKingDuel(g, 'пат отменён — короли решили спор дуэлью');
      return;
    }
    if (g.totalWar) {
      const count = (c) => g.pieces.filter(p => p.color === c).reduce((s, p) => s + (VALUE[p.type] || 1), 0);
      const wv = count('w'), bv = count('b');
      if (wv !== bv) endGame(g, wv > bv ? 'w' : 'b', 'Тотальная война: пат = победа');
      else endGame(g, null, 'Пат');
      return;
    }
    endGame(g, null, 'Пат');
    return;
  }
  if (g.ply > 600) endGame(g, null, 'Слишком долго — ничья');
}

function endGame(g, winner, reason) {
  if (g.duel && !g.duel.done) g.duel = null;
  g.promotion = null;
  g.rps = null;
  // партия кончилась — активные ивенты больше не должны жить
  g.bottle = null;
  g.ufo = null;
  g.rescue = null;
  g.shadows = [];
  g.status = 'finished';
  g.winner = winner;
  g.endReason = reason;
  log(g, 'Партия окончена: ' + reason, 'end');
}

// ---------------------------------------------------------------- нейтральная фракция
function neutralTurn(g) {
  const neutrals = g.pieces.filter(p => p.color === 'x' && p.stun <= 0);
  if (!neutrals.length) return false;
  const p = neutrals[Math.floor(g.rng() * neutrals.length)];
  let ms = pieceMoves(g, p).filter(m => m.capture || m.obstacle);
  if (!ms.length) ms = pieceMoves(g, p);
  if (!ms.length) return false;
  const m = ms[Math.floor(g.rng() * ms.length)];
  const t = pieceAt(g, m.x, m.y);
  if (t && t.color !== 'x') {
    if (t.shield > 0) t.shield--;
    else removePiece(g, t, { by: p.id });
    log(g, `Нейтрал срубил ${({ p: 'пешку', n: 'коня', b: 'слона', r: 'ладью', q: 'ферзя', k: 'короля' })[t.type]}!`, 'boom');
  } else {
    p.x = m.x; p.y = m.y;
  }
  g.neutralMoves++;
  return true;
}

// ---------------------------------------------------------------- ходы бота
const PROMO_RU = { q: 'ферзём', r: 'ладьёй', b: 'слоном', n: 'конём' };
const BOT_LEVELS = {
  easy:   { noise: 55, look: 0, blunder: 0.45, name: 'Новичок', rating: 400 },
  normal: { noise: 22, look: 1, blunder: 0.18, name: 'Хаос', rating: 800 },
  hard:   { noise: 8,  look: 1, blunder: 0.05, name: 'Ветеран', rating: 1200 },
  master: { noise: 2,  look: 2, blunder: 0.01, name: 'Мастер', rating: 1600 },
  magnus: { noise: 0,  look: 2, blunder: 0,    name: 'Магнус', rating: 2100 },
};

/* Игрок (или бот) выбрал фигуру для превращения пешки. */
function completePromotion(g, type) {
  if (!g.promotion) return { ok: false, error: 'Нет превращения' };
  const pr = g.promotion;
  const p = g.pieces.find(x => x.id === pr.id);
  g.promotion = null;
  if (!p) { log(g, 'Пешка исчезла до превращения', 'info'); return { ok: false, error: 'Фигура пропала' }; }
  const t = ['q', 'r', 'b', 'n'].includes(type) ? type : 'q';
  p.type = t;
  if (p.tag === 'medic') p.tag = null;   // превратившись, медик перестаёт лечить
  log(g, `Пешка ${pr.color === 'w' ? 'белых' : 'чёрных'} стала ${PROMO_RU[t]}!`, 'good');
  g.turnStartedAt = Date.now();
  return finishAfterMove(g, pr.color, [{ type: 'promote', to: t }], false);
}

/* Опасные зоны ивентов, которые бот обязан видеть:
   полоса, по которой ходит танк (он едет по прямой и разворачивается у края),
   и тень гигантской бутылки (падение 5–60 с — фигуры под ней обречены). */
function hazardZones(g) {
  const zones = [];
  for (const o of g.obstacles || []) {
    const m = o.meta || {};
    if (m.kind !== 'tank') continue;
    const vertical = m.dir === 'up' || m.dir === 'down';
    zones.push(vertical
      ? { x1: o.x, x2: o.x + o.w - 1, y1: 0, y2: g.H - 1, kind: 'tank' }
      : { x1: 0, x2: g.W - 1, y1: o.y, y2: o.y + o.h - 1, kind: 'tank' });
  }
  for (const sh of g.shadows || []) {
    if (sh.kind !== 'bottle') continue;
    zones.push({ x1: sh.x, x2: sh.x + sh.w - 1, y1: sh.y, y2: sh.y + sh.h - 1, kind: 'bottle' });
  }
  return zones;
}
function inHazard(zones, x, y) {
  let sum = 0;
  for (const z of zones) {
    if (x >= z.x1 && x <= z.x2 && y >= z.y1 && y <= z.y2) sum += z.kind === 'tank' ? 1 : 0.85;
  }
  return sum;
}

/* ---------------------------------------------------------------- экстренный ход
   Если ивент (танк, тень бутылки) накрывает короля, его хозяин получает
   RESCUE_MS секунд, чтобы вне очереди увести короля в безопасную клетку.
   Бить в этом ходе нельзя — только отойти. */
const RESCUE_MS = 10000;

function rescueThreat(g) {
  const zones = hazardZones(g);
  if (!zones.length) return null;
  for (const k of g.pieces) {
    if (k.type !== 'k' || (k.color !== 'w' && k.color !== 'b')) continue;
    if (inHazard(zones, k.x, k.y) <= 0) continue;
    const moves = (legalMovesFor(g, k.color)[k.id] || []);
    const escapes = moves
      .filter(m => !m.capture && inHazard(zones, m.x, m.y) === 0)
      .map(m => [m.x, m.y]);
    if (!escapes.length) continue;       // бежать некуда — не мучаем игрока
    return { color: k.color, king: k, escapes, zones };
  }
  return null;
}

function rescueStep(g, now) {
  if (g.status !== 'active') return;
  if (g.rescue) {
    if (now >= g.rescue.until) {
      g.rescueCooldown = g.rescueCooldown || {};
      g.rescueCooldown[g.rescue.kingId] = now + 10000;
      log(g, 'Король не успел уйти — экстренный ход пропал!', 'boom');
      g.rescue = null;
    }
    return;
  }
  const th = rescueThreat(g);
  if (!th) return;
  if (((g.rescueCooldown || {})[th.king.id] || 0) > now) return;
  g.rescue = {
    color: th.color, kingId: th.king.id,
    from: { x: th.king.x, y: th.king.y },
    escapes: th.escapes, until: now + RESCUE_MS, at: now,
  };
  fx(g, 'rescue', { x: th.king.x, y: th.king.y, color: th.color });
  log(g, `ЭКСТРЕННЫЙ ХОД: ${th.color === 'w' ? 'белый' : 'чёрный'} король под ударом — 10 секунд, чтобы увести его! (бить нельзя)`, 'boom');
}

function applyRescueMove(g, color, from, to) {
  const r = g.rescue;
  if (!r) return { ok: false, error: 'Экстренного хода нет' };
  if (g.status !== 'active') return { ok: false, error: 'Игра окончена' };
  if (r.color !== color) return { ok: false, error: 'Это не ваш король' };
  const k = g.pieces.find(p => p.id === r.kingId);
  if (!k) { g.rescue = null; return { ok: false, error: 'Король пропал' }; }
  if (k.x !== from.x || k.y !== from.y) return { ok: false, error: 'Ходить можно только королём' };
  if (!r.escapes.some(e => e[0] === to.x && e[1] === to.y)) return { ok: false, error: 'Туда король не спасётся' };
  if (pieceAt(g, to.x, to.y)) return { ok: false, error: 'В экстренном ходу бить нельзя' };
  k.x = to.x; k.y = to.y; k.moved = true;
  g.lastMove = { from: { x: from.x, y: from.y }, to: { x: to.x, y: to.y }, color, rescue: true };
  g.rescue = null;
  g.rescueCooldown = g.rescueCooldown || {};
  g.rescueCooldown[k.id] = Date.now() + 4000;
  fx(g, 'rescue-ok', { x: to.x, y: to.y, color });
  log(g, `${color === 'w' ? 'Белый' : 'Чёрный'} король выскочил из-под удара — очередь хода не потеряна!`, 'good');
  return { ok: true };
}

/* Бот тоже спасает короля — выбирает безопасную клетку подальше от угрозы. */
function botRescueMove(g) {
  const r = g.rescue;
  if (!r) return null;
  const opp = otherColor(r.color);
  let best = null, bestScore = -1e9;
  for (const e of r.escapes) {
    let sc = 0;
    if (attacked(g, e[0], e[1], opp)) sc -= 60;
    sc -= (Math.abs(e[0] - (g.W - 1) / 2) + Math.abs(e[1] - (g.H - 1) / 2)) * 0.4;
    sc += g.rng() * 0.05;
    if (sc > bestScore) { bestScore = sc; best = { x: e[0], y: e[1] }; }
  }
  return best;
}

/* Бот: 5 уровней от «новичка» до «Магнуса». */
function botMove(g, color, level) {
  const cfg = BOT_LEVELS[level] || BOT_LEVELS.normal;
  const legal = legalMovesFor(g, color);
  const entries = [];
  for (const id in legal) for (const m of legal[id]) entries.push({ id, m });
  if (!entries.length) return null;
  const lavaDanger = !!(g.lava && g.lava.size);
  const zones0 = hazardZones(g);
  if (!lavaDanger && Math.random() < cfg.blunder) {
    // даже «новичок» не должен по приколу совать короля под танк или тень бутылки
    const safe = entries.filter(e => {
      const p = g.pieces.find(x => x.id === e.id);
      return !(p && p.type === 'k' && zones0.length && inHazard(zones0, e.m.x, e.m.y) > 0);
    });
    const pool = safe.length ? safe : entries;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  const opp = otherColor(color);
  const cx = (g.W - 1) / 2, cy = (g.H - 1) / 2;
  const lavaOn = !!(g.lava && g.lava.size);
  const zones = hazardZones(g);
  const myKing = lavaOn ? g.pieces.find(x => x.type === 'k' && x.color === color) : null;
  const kingDistNow = myKing ? lavaDist(g, myKing.x, myKing.y) : 0;
  let best = null, bestScore = -1e9;
  for (const e of entries) {
    const p = g.pieces.find(x => x.id === e.id);
    if (!p) continue;
    let s = 0;
    const target = pieceAt(g, e.m.x, e.m.y);
    if (target) s += (VALUE[target.type] || 1) * 12;
    if (e.m.obstacle) s += 2;

    // лава: король должен бежать к единственной безопасной клетке в центре
    if (lavaOn && myKing) {
      const isKing = p.type === 'k';
      const nx = isKing ? e.m.x : myKing.x;
      const ny = isKing ? e.m.y : myKing.y;
      const dNew = lavaDist(g, nx, ny);
      if (isKing) {
        s += (kingDistNow - dNew) * 320;          // шаг к убежищу
        s -= dNew * 45;                           // чем дальше, тем хуже
        if (dNew === 0) s += 5000;                // встал на спасительную клетку
        if (kingDistNow === 0 && dNew > 0) s -= 6000;  // сойти с неё — смерть
        if (dNew > kingDistNow) s -= 400;         // шаг назад — плохо
      }
    }

    if (cfg.look >= 1) {
      const oldX = p.x, oldY = p.y;
      let idx = -1;
      if (target) { idx = g.pieces.indexOf(target); g.pieces.splice(idx, 1); }
      p.x = e.m.x; p.y = e.m.y;
      if (attacked(g, p.x, p.y, opp)) s -= (VALUE[p.type] || 1) * (cfg.look >= 2 ? 9 : 7);
      if (cfg.look >= 2) {
        const oppLegal = legalMovesFor(g, opp);
        let worst = 0;
        for (const oid in oppLegal) {
          const op = g.pieces.find(x => x.id === oid);
          if (!op) continue;
          for (const om of oppLegal[oid]) {
            if (!om.capture) continue;
            const t2 = pieceAt(g, om.x, om.y);
            const gain = t2 ? (VALUE[t2.type] || 1) : 0;
            const defended = !!attacked(g, om.x, om.y, color);
            const net = gain - (defended ? (VALUE[op.type] || 1) * 0.85 : 0);
            if (net > worst) worst = net;
          }
        }
        s -= worst * 9;
      }
      p.x = oldX; p.y = oldY;
      if (idx >= 0) g.pieces.push(target);
    }

    // ивенты: танк и тень бутылки — своих фигур уводим, короля в первую очередь
    if (zones.length) {
      const dWas = inHazard(zones, p.x, p.y);
      const dNow = inHazard(zones, e.m.x, e.m.y);
      const val = Math.min(VALUE[p.type] || 1, 9);
      if (dNow < dWas) s += 30 * (dWas - dNow) * val;        // вывел из-под удара
      if (dNow > dWas) s -= 26 * (dNow - dWas) * val;        // загнал под танк/бутылку
      if (dNow > 0) s -= 14 * val;                            // остался в опасной зоне
      if (p.type === 'k') {
        if (dWas > 0 && dNow === 0) s += 900;                 // король спасся
        if (dNow > 0) s -= 850;                               // король под танком/тенью — почти смерть
      }
    }

    if (p.type === 'p') s += (color === 'w' ? p.y : (g.H - 1 - p.y)) * 0.6;
    s -= (Math.abs(e.m.x - cx) + Math.abs(e.m.y - cy)) * 0.15;
    s += g.rng() * cfg.noise;
    if (s > bestScore) { bestScore = s; best = e; }
  }
  return best || entries[0];
}

// ---------------------------------------------------------------- тик: хуки, отложенные эффекты, боссы
function roamObstacles(g) {
  const now = Date.now();
  if (g.roamNext && now < g.roamNext) return;
  g.roamNext = now + 1400;
  for (const o of g.obstacles) {
    const m = o.meta || {};
    if (!m.roam || m.roam === 'none' || m.roam === 'jump') continue;
    if (m.roam === 'slowrandom' && g.rng() > 0.45) continue;
    let nx = o.x, ny = o.y;
    if (m.roam === 'down' || m.roam === 'forward') { ny = o.y + 1; }
    else if (m.roam === 'perimeter') {
      m.dir = m.dir || 1;
      nx = o.x + m.dir;
      if (nx < 0 || nx + o.w > g.W) { m.dir = -m.dir; nx = o.x + m.dir; ny = o.y + (o.y < g.H / 2 ? 1 : -1); }
    } else {
      nx = o.x + (g.rng() < 0.5 ? -1 : 1);
      ny = o.y + (g.rng() < 0.5 ? 0 : (g.rng() < 0.5 ? -1 : 1));
    }
    if (nx === o.x && ny === o.y) continue;
    if (nx < 0 || ny < 0 || nx + o.w > g.W || ny + o.h > g.H) continue;
    let clash = false;
    for (const other of g.obstacles) {
      if (other === o) continue;
      if (nx < other.x + other.w && nx + o.w > other.x && ny < other.y + other.h && ny + o.h > other.y) { clash = true; break; }
    }
    if (clash) continue;
    o.x = nx; o.y = ny;
    if (m.crush) {
      for (const p of g.pieces.slice()) {
        if (p.type === 'k') continue;
        if (p.x >= o.x && p.x < o.x + o.w && p.y >= o.y && p.y < o.y + o.h) {
          removePiece(g, p, { noRecord: true });
          log(g, `${o.name} раздавил фигуру!`, 'boom');
        }
      }
    }
  }
}

// ---------------------------------------------------------------- техника: танк, снаряды, НЛО
/* Разовый эффект для клиента (звук, вспышка, взрыв). Клиент проигрывает только то, что ещё не видел. */
function fx(g, kind, params) {
  g.fx = g.fx || [];
  const f = Object.assign({ id: uid('fx'), kind, at: Date.now() }, params || {});
  g.fx.push(f);
  if (g.fx.length > 24) g.fx.splice(0, g.fx.length - 24);
  return f;
}
function rectHas(o, x, y) { return x >= o.x && x < o.x + o.w && y >= o.y && y < o.y + o.h; }

function addDent(g, p) {
  g.dents = g.dents || [];
  g.dents.push({ x: p.x, y: p.y, type: p.type, color: p.color, at: Date.now() });
  if (g.dents.length > 48) g.dents.shift();
}
function addTrack(g, x, y) {
  if (!inBoard(g, x, y)) return;
  g.tracks = g.tracks || [];
  const i = g.tracks.findIndex(t => t.x === x && t.y === y);
  if (i >= 0) { g.tracks[i].at = Date.now(); return; }
  g.tracks.push({ x, y, at: Date.now() });
  if (g.tracks.length > 180) g.tracks.shift();
}
/* колеи и вмятины живут GRIME_MS, потом плавно растворяются (клиент гасит их анимацией) */
const GRIME_MS = 10000;
function ageGrime(g, now) {
  const ttl = GRIME_MS + 900;
  if (g.dents && g.dents.length) g.dents = g.dents.filter(d => now - (d.at || 0) < ttl);
  if (g.tracks && g.tracks.length) g.tracks = g.tracks.filter(t => now - (t.at || 0) < ttl);
}

/* Придавить всё в прямоугольнике: гибнут и фигуры, и короли (под танком/бутылкой не выжить).
   На месте раздавленных остаются вмятины, а смерть короля сразу завершает партию. */
function crushRect(g, x, y, w, h, why, causeText) {
  let n = 0;
  for (const p of g.pieces.slice()) {
    if (p.x < x || p.y < y || p.x >= x + w || p.y >= y + h) continue;
    if (p.type === 'k') {
      g.kingCause = 'crushed';
      g.kingCauseText = causeText || 'раздавлен';
    }
    removePiece(g, p, { force: true, noRecord: true });
    addDent(g, p);
    n++;
  }
  if (n && why) log(g, why, 'boom');
  return n;
}

/* Гигантская бутылка: стоит → поднимается (тень на новом месте) → висит в воздухе
   случайные 5–60 секунд → падает в тень с грохотом. Цикл идёт по часам, а не по ходам. */
function bottleSpot(g, old, size, noKings) {
  const SIZE = Math.max(2, Math.min(6, size || 4));
  const collect = (skipKings) => {
    const spots = [];
    for (let y = 0; y + SIZE <= g.H; y++) {
      for (let x = 0; x + SIZE <= g.W; x++) {
        let ok = true, kills = 0, hasKing = false;
        for (let dy = 0; dy < SIZE && ok; dy++) {
          for (let dx = 0; dx < SIZE && ok; dx++) {
            const cx = x + dx, cy = y + dy, k = key(cx, cy);
            if ((g.lava && g.lava.has(k)) || g.holes.has(k) || cellBlocked(g, cx, cy)) { ok = false; break; }
            const o = obstacleAt(g, cx, cy);
            if (o && !(o.meta && o.meta.kind === 'bottle')) { ok = false; break; }
            const pp = pieceAt(g, cx, cy);
            if (pp) { kills++; if (pp.type === 'k') hasKing = true; }
          }
        }
        if (!ok) continue;
        if (skipKings && hasKing) continue;
        const overlaps = !!old && x < old.x + SIZE && x + SIZE > old.x && y < old.y + SIZE && y + SIZE > old.y;
        // вес: пустые места чаще, но любое место возможно; прошлая точка — почти никогда
        let w = 1 / (1 + kills);
        if (overlaps) w *= 0.08;
        spots.push({ x, y, w });
      }
    }
    return spots;
  };
  let spots = noKings ? collect(true) : [];
  if (!spots.length) spots = collect(false);
  if (!spots.length) return old ? { x: old.x, y: old.y } : { x: 0, y: 0 };
  let total = 0;
  for (const s of spots) total += s.w;
  let r = g.rng() * total;
  for (const s of spots) { r -= s.w; if (r <= 0) return { x: s.x, y: s.y }; }
  return { x: spots[spots.length - 1].x, y: spots[spots.length - 1].y };
}

/* Запускает цикл падающей бутылки — общий для всех ивентов с бутылкой
   (#1 гигантская, #241 мутант, #300 апокалипсис). opts: {size, total, name, art}. */
function startBottle(g, opts) {
  const o = opts || {};
  const size = Math.max(2, Math.min(6, o.size || 4));
  const total = o.total != null ? Math.max(1, Math.floor(o.total)) : 1 + Math.floor(g.rng() * 5);
  const name = o.name || 'Гигантская бутылка';
  const art = o.art || 'art/bosses/bottle.webp';
  // старую бутылку и её тень убираем, чтобы не было двух сразу
  g.obstacles = (g.obstacles || []).filter(x => !(x.meta && x.meta.kind === 'bottle'));
  g.shadows = (g.shadows || []).filter(s => s.kind !== 'bottle');
  const first = bottleSpot(g, null, size, true);   // на короля бутылку не ставим — без предупреждения нечестно
  crushRect(g, first.x, first.y, size, size, null, 'раздавлен бутылкой');
  g.obstacles.push({
    id: uid('o'), name, glyph: '🍾',
    x: first.x, y: first.y, w: size, h: size,
    hp: Infinity, kind: 'solid', meta: { kind: 'bottle', art }, onDestroy: null,
  });
  g.bottle = {
    size, total, falls: 0, phase: 'stand', name,
    x: first.x, y: first.y,
    liftAt: Date.now() + 3000 + Math.floor(g.rng() * 4000),
    dropAt: 0,
  };
  return g.bottle;
}

function bottleStep(g, now) {
  const b = g.bottle;
  if (!b) return;
  if (b.phase === 'stand') {
    if (now < b.liftAt) return;
    const old = g.obstacles.find(o => o.meta && o.meta.kind === 'bottle');
    if (old) fx(g, 'lift', { x: old.x, y: old.y, w: old.w, h: old.h });
    g.obstacles = g.obstacles.filter(o => !(o.meta && o.meta.kind === 'bottle'));
    const spot = bottleSpot(g, old || b, b.size);
    g.shadows = (g.shadows || []).filter(s => s.kind !== 'bottle');
    g.shadows.push({ x: spot.x, y: spot.y, w: b.size, h: b.size, kind: 'bottle' });
    b.x = spot.x; b.y = spot.y;
    b.phase = 'air';
    b.dropAt = now + 5000 + Math.floor(g.rng() * 55000);   // 5–60 секунд
    log(g, 'Бутылка поднялась в воздух — тень легла на доску…', 'event');
    return;
  }
  // висит в воздухе — ждём своего момента
  if (now < b.dropAt) return;
  g.shadows = (g.shadows || []).filter(s => s.kind !== 'bottle');
  b.falls++;
  const crushed = crushRect(g, b.x, b.y, b.size, b.size, null, 'раздавлен бутылкой');
  if (g.status !== 'active') {
    // король погиб — ивент заканчивается вместе с партией, хвостов не оставляем
    g.shadows = (g.shadows || []).filter(s => s.kind !== 'bottle');
    g.obstacles = g.obstacles.filter(o => !(o.meta && o.meta.kind === 'bottle'));
    g.bottle = null;
    return;
  }
  const last = b.falls >= b.total;
  if (!last) {
    // бутылка встаёт на место падения (spawnObstacle живёт в eventkit — здесь просто пушим)
    g.obstacles.push({
      id: uid('o'), name: b.name || 'Гигантская бутылка', glyph: '🍾',
      x: b.x, y: b.y, w: b.size, h: b.size,
      hp: Infinity, kind: 'solid', meta: { kind: 'bottle', art: 'art/bosses/bottle.webp' }, onDestroy: null,
    });
  }
  fx(g, 'slam', { x: b.x, y: b.y, w: b.size, h: b.size });
  if (last) {
    log(g, `Бутылка разбилась вдребезги${crushed ? ` и раздавила ${crushed} фигур(ы)` : ''}! Падений было ${b.total} — ивент закончился.`, 'boom');
    g.bottle = null;
  } else {
    log(g, crushed
      ? `БУТЫЛКА РУХНУЛА И РАЗДАВИЛА ${crushed} фигур(ы)! Осталось падений: ${b.total - b.falls}.`
      : `Бутылка рухнула с грохотом! Осталось падений: ${b.total - b.falls}.`, 'boom');
    b.phase = 'stand';
    b.liftAt = now + 3000 + Math.floor(g.rng() * 5000);
  }
}

const TANK_MOVE_MS = 1000;      // клетка ровно за секунду — совпадает с шагом состояния на клиенте
const SHELL_STEP_MS = 220;      // снаряд летит клетку за 220 мс
const DIR_VEC = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

function tankStep(g, now) {
  const o = g.obstacles.find(x => x.meta && x.meta.kind === 'tank');
  if (!o) return;
  const m = o.meta;
  if (!m.nextMoveAt) m.nextMoveAt = now + 600;
  if (!m.nextShotAt) m.nextShotAt = now + 1800;
  if (now >= m.nextMoveAt) {
    m.nextMoveAt = now + TANK_MOVE_MS;
    moveTank(g, o, m);
  }
  if (now >= m.nextShotAt) {
    m.nextShotAt = now + 2600 + Math.floor(g.rng() * 2600);
    fireShell(g, o, m);
  }
}

function moveTank(g, o, m) {
  const d = DIR_VEC[m.dir] || DIR_VEC.down;
  const nx = o.x + d[0], ny = o.y + d[1];
  if (nx < 0 || ny < 0 || nx + o.w > g.W || ny + o.h > g.H) {
    m.dir = m.dir === 'down' ? 'up' : m.dir === 'up' ? 'down' : m.dir === 'right' ? 'left' : 'right';
    log(g, 'Танк упёрся в край, развернулся и поехал обратно.', 'event');
    return;
  }
  o.x = nx; o.y = ny;
  // колеи под гусеницами
  const vertical = m.dir === 'up' || m.dir === 'down';
  const len = vertical ? o.h : o.w;
  for (let i = 0; i < len; i++) {
    if (vertical) { addTrack(g, o.x, o.y + i); addTrack(g, o.x + o.w - 1, o.y + i); }
    else { addTrack(g, o.x + i, o.y); addTrack(g, o.x + i, o.y + o.h - 1); }
  }
  const crushed = crushRect(g, o.x, o.y, o.w, o.h, null, 'раздавлен танком');
  if (crushed) {
    log(g, `Танк раздавил ${crushed} фигур(ы) — остались только вмятины.`, 'boom');
    fx(g, 'squash', { x: o.x, y: o.y, w: o.w, h: o.h });
  }
}

function fireShell(g, o, m) {
  const d = DIR_VEC[m.dir] || DIR_VEC.down;
  const cx = o.x + Math.floor(o.w / 2), cy = o.y + Math.floor(o.h / 2);
  const half = d[0] ? Math.floor(o.w / 2) : Math.floor(o.h / 2);
  g.shells = g.shells || [];
  g.shells.push({
    id: uid('sh'), x: cx + d[0] * (half + 1), y: cy + d[1] * (half + 1),
    dx: d[0], dy: d[1], dir: m.dir, at: Date.now(), armed: false, steps: 0,
  });
  fx(g, 'shot', { x: cx + d[0] * half, y: cy + d[1] * half, dir: m.dir });
  log(g, 'Танк выстрелил!', 'event');
}

function removeShell(g, s) {
  g.shells = (g.shells || []).filter(x => x !== s);
}

function respawnShell(g, s) {
  const edges = [
    { x: Math.floor(g.rng() * g.W), y: g.H - 1, dx: 0, dy: -1 },
    { x: Math.floor(g.rng() * g.W), y: 0, dx: 0, dy: 1 },
    { x: 0, y: Math.floor(g.rng() * g.H), dx: 1, dy: 0 },
    { x: g.W - 1, y: Math.floor(g.rng() * g.H), dx: -1, dy: 0 },
  ];
  const e = edges[Math.floor(g.rng() * edges.length)];
  s.x = e.x; s.y = e.y; s.dx = e.dx; s.dy = e.dy;
  s.armed = true;   // после возврата снаряд опасен и для самого танка
  log(g, 'Снаряд улетел за доску и вернулся с другой стороны!', 'event');
}

function shellStep(g, now) {
  if (!g.shells || !g.shells.length) return;
  for (const s of g.shells.slice()) {
    const due = Math.floor((now - (s.at || now)) / SHELL_STEP_MS);
    if (due <= 0) continue;
    s.at = (s.at || now) + due * SHELL_STEP_MS;
    for (let i = 0; i < due; i++) {
      if (g.shells.indexOf(s) < 0) break;
      s.x += s.dx; s.y += s.dy; s.steps++;
      if (!inBoard(g, s.x, s.y)) { respawnShell(g, s); continue; }
      const tank = g.obstacles.find(o => o.meta && o.meta.kind === 'tank' && rectHas(o, s.x, s.y));
      if (tank && (s.armed || tank.id !== s.tankId)) {
        const m = tank.meta;
        m.hp = (m.hp == null ? 2 : m.hp) - 1;
        removeShell(g, s);
        if (m.hp > 0) {
          fx(g, 'tank-hit', { x: tank.x, y: tank.y, w: tank.w, h: tank.h });
          log(g, 'Снаряд звякнул о броню танка!', 'warn');
        } else {
          explodeTank(g, tank);
        }
        break;
      }
      const p = pieceAt(g, s.x, s.y);
      if (p) {
        if (p.type === 'k') {
          g.kingCause = 'crushed';
          g.kingCauseText = 'убит снарядом танка';
        }
        removePiece(g, p, { force: true, noRecord: true });
        // снаряд танка взрывается: фигура разлетается, остаётся вмятина
        addDent(g, p);
        log(g, `Снаряд разорвал ${p.color === 'w' ? 'белую' : 'чёрную'} ${PIECE_RU[p.type] || 'фигуру'}!`, 'boom');
        fx(g, 'boom', { x: p.x, y: p.y, small: true });
        removeShell(g, s);
        break;
      }
      if (s.steps > 90) { removeShell(g, s); break; }
    }
  }
}

function explodeTank(g, o) {
  const cx = o.x + o.w / 2 - 0.5, cy = o.y + o.h / 2 - 0.5;
  g.obstacles = g.obstacles.filter(x => x !== o);
  fx(g, 'explode', { x: cx, y: cy, r: 2.2 });
  log(g, 'ТАНК ВЗОРВАЛСЯ!', 'boom');
  let n = 0;
  for (const p of g.pieces.slice()) {
    if (Math.abs(p.x - cx) > 2.2 || Math.abs(p.y - cy) > 2.2) continue;
    if (p.type === 'k') { g.kingCause = 'crushed'; g.kingCauseText = 'погиб во взрыве танка'; }
    removePiece(g, p, { force: true, noRecord: true });
    addDent(g, p); n++;
  }
  if (n) log(g, `Взрыв разорвал ${n} фигур(ы) в клочья!`, 'boom');
  g.shells = [];
}

/* НЛО: 15 секунд летает по всему полю (и за его края), потом выбирает жертву,
   садится ей на голову, забирает и улетает. */
const UFO_SPEED = 2.6;   // клеток в секунду — тарелка не висит на месте, а летает по полю

/* Точка маршрута: чаще всего внутри доски, иногда — за её пределами,
   чтобы тарелка улетала с поля и возвращалась уже из другого угла. */
function ufoWaypoint(g, u) {
  if (u.far) {
    u.far = false;   // вернулась из-за края — цель внутри поля
    return { x: g.rng() * g.W, y: g.rng() * g.H };
  }
  if (g.rng() < 0.38) {
    u.far = true;
    const edge = Math.floor(g.rng() * 4);
    if (edge === 0) return { x: -3.5, y: g.rng() * g.H };
    if (edge === 1) return { x: g.W + 3.5, y: g.rng() * g.H };
    if (edge === 2) return { x: g.rng() * g.W, y: -3.5 };
    return { x: g.rng() * g.W, y: g.H + 3.5 };
  }
  return { x: g.rng() * g.W, y: g.rng() * g.H };
}

function ufoStep(g, now) {
  const u = g.ufo;
  if (!u) return;
  const dt = Math.max(0.1, Math.min(2.5, (now - (u.stepAt || now)) / 1000));
  u.stepAt = now;
  const victim = g.pieces.find(p => p.id === u.victimId) || null;
  // летит к точке с постоянной скоростью; true — долетела
  const flyTo = (tx, ty, mult) => {
    const dx = tx - u.x, dy = ty - u.y;
    const d = Math.hypot(dx, dy);
    const step = UFO_SPEED * (mult || 1) * dt;
    if (d <= step || d < 0.02) { u.x = tx; u.y = ty; return true; }
    u.x += dx / d * step;
    u.y += dy / d * step;
    return false;
  };

  if (u.phase === 'cruise') {
    if (!u.wp) u.wp = ufoWaypoint(g, u);
    if (flyTo(u.wp.x, u.wp.y)) u.wp = null;
    if (now >= u.until) {
      u.wp = null;
      if (victim) {
        u.phase = 'hunt';
        log(g, 'НЛО выбрало жертву и пошло на неё!', 'event');
      } else {
        u.phase = 'leave';
        u.leaveAt = now;
        u.until = now + 1500;
        u.x0 = u.x; u.y0 = u.y; u.tx = u.x + 2; u.ty = -6;
      }
    }
    return;
  }
  if (u.phase === 'hunt') {
    if (!victim) { u.phase = 'cruise'; u.until = now + 3000; u.wp = null; return; }
    if (flyTo(victim.x, victim.y, 1.6)) {
      u.phase = 'lock';
      u.until = now + 1400;
      fx(g, 'abduct', { x: u.x, y: u.y });
      log(g, 'НЛО остановилось над фигурой и включило луч!', 'event');
    }
    return;
  }
  if (u.phase === 'lock') {
    if (victim) { u.x = victim.x; u.y = victim.y; }
    if (now >= u.until) {
      u.phase = 'leave';
      u.leaveAt = now;
      u.until = now + 1500;
      u.x0 = u.x; u.y0 = u.y;
      // улетает по диагонали вверх и за пределы доски — «в даль»
      u.tx = u.x + 2.6;
      u.ty = -5;
      if (victim) {
        const type = victim.type, color = victim.color;
        removePiece(g, victim, { force: true, noRecord: true });
        // фигуру просто забирают лучом: без взрыва, она исчезает
        log(g, `НЛО похитил ${color === 'w' ? 'белую' : 'чёрную'} ${PIECE_RU[type] || 'фигуру'} и рванул в небо!`, 'boom');
        g.pending = g.pending || [];
        g.pending.push({
          at: g.ply + 6,
          fn: (gg) => {
            const spot = nearestFreeCell(gg, Math.min(gg.W - 1, Math.max(0, u.x)), Math.min(gg.H - 1, Math.max(0, u.y))) || { x: 0, y: 0 };
            addPiece(gg, color, type, spot.x, spot.y, { tag: 'abducted' });
            log(gg, 'Похищенная фигура свалилась обратно с неба!', 'event');
          },
        });
      }
    }
    return;
  }
  // плавно уходит за край доски по прямой
  {
    const span = Math.max(1, u.until - (u.leaveAt || u.until));
    const k = Math.max(0, Math.min(1, (now - (u.leaveAt || now)) / span));
    u.x = u.x0 + (u.tx - u.x0) * k;
    u.y = u.y0 + (u.ty - u.y0) * k;
    if (now >= u.until) g.ufo = null;
  }
}

// ---------------------------------------------------------------- уборка состояний
// Ивенты иногда ставят фигуры друг на друга / внутрь препятствий. Разводим их.
function fixOverlaps(g) {
  // сначала загоняем препятствия в границы, потом выселяем из них фигуры
  if (g.obstacles.length) {
    for (const o of g.obstacles.slice()) {
      if (o.x < 0) o.x = 0;
      if (o.y < 0) o.y = 0;
      if (o.x + o.w > g.W) o.x = Math.max(0, g.W - o.w);
      if (o.y + o.h > g.H) o.y = Math.max(0, g.H - o.h);
    }
  }
  const used = new Set();
  const ordered = g.pieces.slice().sort((a, b) => (a.type === 'k' ? -1 : 0) - (b.type === 'k' ? -1 : 0));
  for (const p of ordered) {
    const k = key(p.x, p.y);
    const bad = used.has(k) || !inBoard(g, p.x, p.y) || !!obstacleAt(g, p.x, p.y) || g.holes.has(k);
    if (!bad) { used.add(k); continue; }
    const spot = nearestFreeCell(g, p.x, p.y);
    if (spot) { p.x = spot.x; p.y = spot.y; used.add(key(spot.x, spot.y)); }
    else if (p.type !== 'k') removePiece(g, p, { noRecord: true });
  }
}
function nearestFreeCell(g, x, y) {
  let best = null, bd = 1e9;
  for (let yy = 0; yy < g.H; yy++) for (let xx = 0; xx < g.W; xx++) {
    if (!cellFree(g, xx, yy)) continue;
    const d = Math.abs(xx - x) + Math.abs(yy - y);
    if (d < bd) { bd = d; best = { x: xx, y: yy }; }
  }
  return best;
}

function tick(g) {
  if (g.status !== 'active') return;
  const now = Date.now();
  if (g.promotion) {
    if (now - (g.promotion.at || now) > 30000) completePromotion(g, g.rules.pawnPromote || 'q');
    fixOverlaps(g);
    return;
  }
  // отложенные эффекты (по номеру полухода)
  if (g.pending && g.pending.length) {
    const due = g.pending.filter(p => p.at <= g.ply);
    if (due.length) {
      g.pending = g.pending.filter(p => p.at > g.ply);
      for (const d of due) { try { d.fn(g); } catch (e) { log(g, 'Эффект ивента не сработал', 'info'); } }
    }
  }
  // постоянные хуки — один раз на полуход
  if (!g.hooks) g.hooks = [];
  if (g.lastHookPly !== g.ply) {
    g.lastHookPly = g.ply;
    for (const h of g.hooks.slice()) {
      if (h.until !== Infinity && h.until <= g.ply) continue;
      try { h.fn(g); } catch (e) { }
    }
    g.hooks = g.hooks.filter(h => h.until === Infinity || h.until > g.ply);
  }
  if (g.obstacles.length) roamObstacles(g);
  bottleStep(g, now);
  rescueStep(g, now);
  tankStep(g, now);
  shellStep(g, now);
  ufoStep(g, now);
  ageGrime(g, now);
  if (g.fx && g.fx.length) g.fx = g.fx.filter(f => now - f.at < 20000);
  for (const p of g.pieces) if (p.stun > 3) p.stun = 3;
  fixOverlaps(g);
  if (g.ui) g.ui = g.ui.filter(u => u.until > now);
  if (g.nukeButton && g.nukeButton.until <= now) g.nukeButton = null;
  if (g.captcha && g.captcha.until <= now) g.captcha = null;
  if (g.wireBomb && g.wireBomb.until <= now) {
    const b = g.wireBomb;
    g.wireBomb = null;
    boom(g, b.x, b.y, 2, null);
    log(g, 'Бомба с проводами рванула!', 'boom');
  }
  // блиц-таймер на ход
  if (g.moveLimit && g.turnStartedAt && now - g.turnStartedAt > g.moveLimit) {
    const side = g.turn;
    const list = g.pieces.filter(p => p.color === side && p.type !== 'k');
    if (list.length) {
      const p = list[Math.floor(g.rng() * list.length)];
      removePiece(g, p, { noRecord: true });
      log(g, 'БЛИЦ-ИНФАРКТ: фигура погибла за просрочку хода!', 'boom');
    }
    g.turn = otherColor(side);
    g.ply++;
    g.turnStartedAt = now;
  }
  if (g.rps && now >= g.rps.until) resolveRps(g, null);
  if (g.kduel && !g.kduel.result && now >= g.kduel.until) {
    resolveKingDuel(g, g.rng() < 0.5 ? 'w' : 'b');
  }
  if (!g.kduel && g.escapeRule && kingsAdjacent(g)) {
    startKingDuel(g, 'короли сошлись лицом к лицу');
  }
  if (g.duel) {
    if (!g.duel.done && now >= g.duel.until) resolveDuel(g);
    else if (g.duel.done && now - (g.duel.resolvedAt || now) > 7000) g.duel = null;
  }
  if (g.lava) lavaStep(g);
  promoteStrays(g);
  checkEnd(g);
}

// ---------------------------------------------------------------- превращение «залётных» пешек
/* Ивент может телепортировать пешку на последнюю линию — тогда выбор фигуры тоже должен быть. */
function promoteStrays(g) {
  if (g.status !== 'active' || g.promotion) return;
  const strays = g.pieces.filter(x => x.type === 'p' && x.color !== 'x' && (x.color === 'w' ? x.y === g.H - 1 : x.y === 0));
  if (!strays.length) return;
  for (const p of strays) {
    if (p.color === g.turn) {
      // ход этой стороны — пусть выберет сам
      g.promotion = { id: p.id, color: p.color, x: p.x, y: p.y, at: Date.now(), choices: ['q', 'r', 'b', 'n'] };
      log(g, 'Пешка оказалась на последней линии — выбери фигуру', 'info');
      return;
    }
    // чужая пешка не должна вешать партию — сразу ферзь
    p.type = 'q';
    log(g, `Пешка ${p.color === 'w' ? 'белых' : 'чёрных'} сама стала ферзём на последней линии`, 'info');
  }
}

// ---------------------------------------------------------------- побег и дуэль королей
/* Король уходит с доски, только когда реально переступает границу (клетка у края + ещё один шаг). */
function escapeKing(g, color) {
  const k = findKing(g, color);
  if (!k) return false;
  const atEdge = k.x === 0 || k.y === 0 || k.x === g.W - 1 || k.y === g.H - 1;
  if (!atEdge) return false;
  log(g, `${color === 'w' ? 'Белый' : 'Чёрный'} король пересёк границу доски и сбежал!`, 'boom');
  endGame(g, color, 'Король пересёк границу доски — побег!');
  return true;
}

function kingsAdjacent(g) {
  const a = findKing(g, 'w'), b = findKing(g, 'b');
  if (!a || !b) return false;
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) <= 1;
}

/* Дуэль на реакцию: кто первым нажмёт, тот и выстрелил. */
function startKingDuel(g, reason) {
  if (g.kduel) return;
  const dur = 5000;
  g.kduel = { startedAt: Date.now(), until: Date.now() + dur, total: dur, result: null, reason: reason || 'Дуэль королей' };
  log(g, `ДУЭЛЬ КОРОЛЕЙ: ${reason || 'кто быстрее нажмёт — тот и выстрелил'}`, 'event');
}

function resolveKingDuel(g, winner) {
  const d = g.kduel;
  if (!d || d.result) return false;
  d.result = { winner, at: Date.now() };
  d.until = 0;
  const loser = otherColor(winner);
  const lk = findKing(g, loser);
  g.kingCause = 'duel';
  log(g, `${winner === 'w' ? 'Белый' : 'Чёрный'} король выстрелил первым!`, 'boom');
  // король остаётся на доске с меткой — клиент покажет падение
  if (lk) lk.tag = 'killed';
  endGame(g, winner, `${loser === 'w' ? 'Белый' : 'Чёрный'} король погиб на дуэли`);
  return true;
}

// ---------------------------------------------------------------- дуэль пешек
/* Две пешки уходят с доски на дуэль: 5–35 секунд, потом 50/50 — один умирает, второй возвращается. */
function startDuel(g) {
  if (g.duel && !g.duel.done) return;
  const wp = g.pieces.filter(p => p.color === 'w' && p.type === 'p');
  const bp = g.pieces.filter(p => p.color === 'b' && p.type === 'p');
  if (!wp.length || !bp.length) { log(g, 'Дуэль не состоялась: нужны две пешки', 'info'); return; }
  const a = wp[Math.floor(g.rng() * wp.length)];
  const b = bp[Math.floor(g.rng() * bp.length)];
  const dur = Number(process.env.CHAOS_DUEL_MS) > 0 ? Number(process.env.CHAOS_DUEL_MS) : (5000 + Math.floor(g.rng() * 30001));
  const recA = { id: a.id, color: a.color, type: 'p', x: a.x, y: a.y };
  const recB = { id: b.id, color: b.color, type: 'p', x: b.x, y: b.y };
  removePiece(g, a, { noRecord: true });
  removePiece(g, b, { noRecord: true });
  g.duel = { a: recA, b: recB, startedAt: Date.now(), until: Date.now() + dur, total: dur, done: false, result: null };
  log(g, 'ДУЭЛЬ: две пешки вышли на револьверы. Кто-то не вернётся.', 'event');
}

function resolveDuel(g) {
  const d = g.duel;
  if (!d || d.done) return;
  d.done = true;
  d.resolvedAt = Date.now();
  const winKey = g.rng() < 0.5 ? 'a' : 'b';
  const loseKey = winKey === 'a' ? 'b' : 'a';
  const win = d[winKey], lose = d[loseKey];
  let spot = null;
  if (inBoard(g, win.x, win.y) && cellFree(g, win.x, win.y)) spot = { x: win.x, y: win.y };
  if (!spot) spot = nearestFreeCell(g, win.x, win.y);
  if (spot) addPiece(g, win.color, win.type, spot.x, spot.y);
  else log(g, 'Дуэль: победителю не нашлось свободной клетки — он остаётся за доской', 'info');
  g.captured[lose.color] = g.captured[lose.color] || [];
  g.captured[lose.color].push({ type: 'p', by: null });
  d.result = { winner: winKey, loser: loseKey, loserColor: lose.color, winnerColor: win.color, x: spot ? spot.x : null, y: spot ? spot.y : null };
  log(g, `ДУЭЛЬ: ${lose.color === 'w' ? 'белая' : 'чёрная'} пешка убита наповал. ${win.color === 'w' ? 'Белая' : 'Чёрная'} возвращается на доску.`, 'boom');
}

// ---------------------------------------------------------------- лава из углов
const PIECE_RU = { p: 'пешка', n: 'конь', b: 'слон', r: 'ладья', q: 'ферзь', k: 'король' };

function lavaCenterCells(g) {
  // последнее убежище — одна клетка в самом центре доски
  return [[Math.floor((g.W - 1) / 2), Math.floor((g.H - 1) / 2)]];
}
function lavaDist(g, x, y) {
  let best = 99;
  for (const [cx, cy] of lavaCenterCells(g)) {
    const d = Math.abs(cx - x) + Math.abs(cy - y);
    if (d < best) best = d;
  }
  return best;
}
function lavaStopDist(g) {
  return 1;   // всё сгорает, кроме клетки в центре
}

function startLava(g) {
  g.lava = new Set();
  g.lavaStepN = 0;
  g.lavaStop = lavaStopDist(g);
  const corners = [[0, 0], [g.W - 1, 0], [0, g.H - 1], [g.W - 1, g.H - 1]];
  for (const [x, y] of corners) if (lavaDist(g, x, y) >= g.lavaStop) g.lava.add(x + ',' + y);
  log(g, 'ЛАВА идёт из всех четырёх углов к центру. Король сгорит — партия проиграна.', 'event');
  lavaBurn(g);
}

function lavaBurn(g) {
  if (!g.lava) return;
  for (const p of g.pieces.slice()) {
    if (!g.lava.has(p.x + ',' + p.y)) continue;
    if (p.type === 'k') g.kingCause = 'lava';
    const died = removePiece(g, p, { force: true, noRecord: true });
    if (died) log(g, `Лава сожгла: ${p.color === 'w' ? 'белая' : 'чёрная'} ${PIECE_RU[p.type] || p.type}`, 'boom');
  }
}

function lavaStep(g) {
  if (!g.lava) return;
  if (g.lavaPly === g.ply) return;       // тикает только на ходах, а не по секундомеру
  g.lavaPly = g.ply;
  if (g.ply % 3) return;                 // один шаг раз в три полухода
  if (g.lavaDone) return;
  const add = [];
  for (const key of g.lava) {
    const [x, y] = key.split(',').map(Number);
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= g.W || ny >= g.H) continue;
      if (lavaDist(g, nx, ny) < (g.lavaStop || 2)) continue;
      const k2 = nx + ',' + ny;
      if (!g.lava.has(k2)) add.push(k2);
    }
  }
  if (!add.length) { g.lavaDone = true; return; }
  for (const k of add) g.lava.add(k);
  lavaBurn(g);
}

// ---------------------------------------------------------------- сериализация
function serialize(g, viewer) {
  const rules = g.rules;
  const legal = viewer ? legalMovesFor(g, viewer) : {};
  const own = viewer ? g.pieces.filter(p => p.color === viewer) : [];
  const outPieces = [];
  const visible = new Set();
  for (const p of g.pieces) {
    if (viewer && rules.fogRadius) {
      if (p.color !== viewer && p.color !== 'x') {
        let dmin = 99;
        for (const c of own) dmin = Math.min(dmin, Math.abs(c.x - p.x) + Math.abs(c.y - p.y));
        if (dmin > rules.fogRadius + 1) continue;
      }
    }
    const mask = viewer && rules.hideTypes && p.color !== viewer;
    visible.add(p.id);
    outPieces.push({
      id: p.id, type: mask ? '?' : p.type, color: p.color, x: p.x, y: p.y,
      hp: p.hp, shield: p.shield, stun: p.stun, tag: mask ? null : (p.tag || null), masked: !!mask,
    });
  }
  const legalOut = {};
  for (const id in legal) if (visible.has(id)) {
    legalOut[id] = legal[id].map(m => [m.x, m.y, m.capture ? 1 : 0, m.obstacle || null, m.shoot ? 1 : 0]);
  }
  return {
    id: g.id,
    mode: g.mode,
    variant: g.variant || 'chaos',
    noEvents: !!g.noEvents,
    W: g.W, H: g.H,
    turn: g.turn,
    ply: g.ply,
    status: g.status,
    winner: g.winner,
    endReason: g.endReason,
    players: g.players,
    pieces: outPieces,
    obstacles: g.obstacles.map(o => ({
      id: o.id, name: o.name, x: o.x, y: o.y, w: o.w, h: o.h, glyph: o.glyph,
      hp: o.hp === Infinity ? null : o.hp, ad: (o.meta && o.meta.ad) || null,
      kind: (o.meta && o.meta.kind) || null, dir: (o.meta && o.meta.dir) || null,
      art: (o.meta && o.meta.art) || null,
    })),
    shadows: (g.shadows || []).map(s => ({ x: s.x, y: s.y, w: s.w, h: s.h, kind: s.kind || 'bottle' })),
    tracks: (g.tracks || []).map(t => ({ x: t.x, y: t.y, at: t.at || 0 })),
    dents: (g.dents || []).map(d => ({ x: d.x, y: d.y, type: d.type, color: d.color, at: d.at || 0 })),
    shells: (g.shells || []).map(s => ({ id: s.id, x: s.x, y: s.y, dx: s.dx, dy: s.dy, dir: s.dir, armed: !!s.armed })),
    fx: (g.fx || []).map(f => ({ id: f.id, kind: f.kind, x: f.x, y: f.y, w: f.w, h: f.h, r: f.r, dir: f.dir, color: f.color, small: !!f.small, at: f.at })),
    ufo: g.ufo ? {
      x: g.ufo.x, y: g.ufo.y, phase: g.ufo.phase, victimId: g.ufo.victimId,
      left: Math.max(0, g.ufo.until - Date.now()),
    } : null,
    rescue: g.rescue ? {
      color: g.rescue.color, kingId: g.rescue.kingId,
      x: g.rescue.from.x, y: g.rescue.from.y,
      escapes: g.rescue.escapes,
      left: Math.max(0, g.rescue.until - Date.now()),
    } : null,
    holes: Array.from(g.holes),
    blocked: g.blocked.filter(b => b.until === Infinity || b.until > g.ply),
    slow: Array.from(g.slow),
    asphalt: Array.from(g.asphalt),
    portals: g.portals,
    minesCount: g.mines.length,
    modifiers: g.modifiers.map(m => ({ key: m.key, name: m.name, desc: m.desc, until: m.until })),
    lava: g.lava ? Array.from(g.lava) : null,
    escapeRule: !!g.escapeRule,
    rps: g.rps ? {
      by: g.rps.by, pieceType: g.rps.pieceType, targetType: g.rps.targetType,
      left: Math.max(0, g.rps.until - Date.now()), total: 5000,
    } : null,
    kduel: g.kduel ? {
      total: g.kduel.total, until: g.kduel.until,
      left: Math.max(0, g.kduel.until - Date.now()),
      result: g.kduel.result, reason: g.kduel.reason,
    } : null,
    duel: g.duel ? {
      a: g.duel.a, b: g.duel.b,
      total: g.duel.total, until: g.duel.until,
      left: Math.max(0, g.duel.until - Date.now()),
      done: g.duel.done, result: g.duel.result,
    } : null,
    log: g.log.slice(-80),
    lastMove: g.lastMove,
    check: inCheck(g, 'w') ? 'w' : inCheck(g, 'b') ? 'b' : null,
    legal: legalOut,
    extraTurns: g.extraTurns,
    promotion: g.promotion ? { id: g.promotion.id, color: g.promotion.color, x: g.promotion.x, y: g.promotion.y, choices: g.promotion.choices, until: g.promotion.at + 30000 } : null,
    ui: (g.ui || []).map(u => ({ kind: u.kind, until: u.until, params: u.params || {} })),
    nukeButton: g.nukeButton ? { until: g.nukeButton.until } : null,
    captcha: g.captcha ? { until: g.captcha.until } : null,
    wireBomb: g.wireBomb ? { x: g.wireBomb.x, y: g.wireBomb.y, until: g.wireBomb.until } : null,
    godMode: g.godMode || null,
    mission: g.mission || null,
    moveLimit: g.moveLimit || 0,
    turnStartedAt: g.turnStartedAt || 0,
    now: Date.now(),
    eventEvery: g.eventEvery || null,
    nextEventAt: g.nextEventAt || 0,
    eventsFired: (g.eventsFired || []).slice(-12),
  };
}

module.exports = {
  DIRS, BASE_RULES, key, inBoard, opp, otherColor, VALUE,
  createGame, setupStandard, addPiece, removePiece, pieceAt, obstacleAt, cellFree, cellBlocked,
  emptyCells, occupiedCells, recomputeRules, addModifier, expireModifiers, log,
  pieceMoves, legalMovesFor, applyMove, endTurn, checkEnd, endGame, inCheck, attacked,
  findKing, neutralTurn, botMove, serialize, boom, ejectToFree, makeRng, uid,
  allPiecesStunned, tick, roamObstacles, fixOverlaps, nearestFreeCell, positionSig, fx,
  tankStep, shellStep, ufoStep, crushRect, addDent, explodeTank, bottleStep, bottleSpot, startBottle,
  completePromotion, BOT_LEVELS, hazardZones, inHazard,
  rescueStep, rescueThreat, applyRescueMove, botRescueMove, RESCUE_MS, startLava, lavaBurn, promoteStrays, startDuel, resolveDuel,
  escapeKing, startKingDuel, resolveKingDuel, kingsAdjacent, resolveRps,
};
