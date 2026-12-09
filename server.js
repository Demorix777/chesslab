'use strict';
/*
 ChessLab — сервер: аккаунты, рейтинг, матчмейкинг, игровой цикл, ивенты.
 Запуск: node server.js  (порт 8099, или PORT=...)
*/
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const E = require('./src/engine');
const eventsMod = require('./src/events');
const MODES = require('./src/modes');

const PORT = Number(process.env.PORT || 8099);
const DATA_DIR = path.join(__dirname, 'data');
const PUBLIC_DIR = path.join(__dirname, 'public');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const SECRET_FILE = path.join(DATA_DIR, 'secret.txt');

const EVENT_INTERVAL = Number(process.env.CHAOS_EVENT_MS || 25000);
// реакция бота в дуэли королей: задержка в мс от старта дуэли (дуэль длится 5 с)
const BOT_KDUEL_DELAY = {
  easy: [2600, 3800], normal: [1900, 2900], hard: [1400, 2100], master: [1000, 1500], magnus: [700, 1100],
};
const IDLE_CANCEL = Number(process.env.CHAOS_IDLE_MS || 60000);       // минута без хода — матч отменяется
const IDLE_WARN = Number(process.env.CHAOS_IDLE_WARN_MS || 45000);    // за 15 с до отмены — предупреждение
const BOT_AFTER = Number(process.env.CHAOS_BOT_MS || 20000);

fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(SECRET_FILE)) fs.writeFileSync(SECRET_FILE, crypto.randomBytes(32).toString('hex'));
const SECRET = fs.readFileSync(SECRET_FILE, 'utf8').trim();

// ---------------------------------------------------------------- БД пользователей
function loadDB() {
  try {
    const raw = JSON.parse(fs.readFileSync(USERS_FILE, 'utf8'));
    if (!raw.users) raw.users = [];
    if (!raw.matches) raw.matches = [];
    // миграция: раньше рейтинг был один (все партии шли с хаосом) — переносим его в «Полный хаос»
    for (const u of raw.users) {
      if (!u.ratings) {
        u.ratings = {};
        if ((u.games || 0) > 0 || (u.rating || 0) > 0) {
          u.ratings.chaos = { rating: u.rating || 0, wins: u.wins || 0, losses: u.losses || 0, draws: u.draws || 0, games: u.games || 0 };
        }
      }
      syncBest(u);
    }
    return raw;
  } catch (e) {
    return { users: [], matches: [] };
  }
}
let db = loadDB();
let saveTimer = null;
function saveDB() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    const tmp = USERS_FILE + '.tmp';
    try {
      fs.writeFileSync(tmp, JSON.stringify(db, null, 1));
      fs.renameSync(tmp, USERS_FILE);
    } catch (e) { console.error('save failure', e.message); }
  }, 400);
}

function hashPass(pass, salt) {
  return crypto.scryptSync(String(pass), salt, 64).toString('hex');
}
/* ---- рейтинг по режимам: u.ratings[variantId] = {rating, wins, losses, draws, games} ---- */
function statOf(u, v) { return (u && u.ratings && u.ratings[v]) || null; }
function ratingOf(u, v) { const s = statOf(u, v); return s ? s.rating : 0; }
function ensureStat(u, v) {
  if (!u.ratings) u.ratings = {};
  if (!u.ratings[v]) u.ratings[v] = { rating: 0, wins: 0, losses: 0, draws: 0, games: 0 };
  return u.ratings[v];
}
/* u.rating — лучший рейтинг среди режимов (по нему показываем «лучший» в шапке) */
function syncBest(u) {
  let best = 0, bestMode = null;
  for (const id in (u.ratings || {})) {
    const s = u.ratings[id];
    if (s.games > 0 && s.rating >= best) { best = s.rating; bestMode = id; }
  }
  u.rating = best;
  u.bestMode = bestMode;
}
function publicUser(u, withAvatar) {
  const ratings = {};
  for (const id in (u.ratings || {})) {
    const s = u.ratings[id];
    ratings[id] = { rating: Math.round(s.rating), wins: s.wins, losses: s.losses, draws: s.draws, games: s.games };
  }
  const out = {
    id: u.id, name: u.name, rating: Math.round(u.rating || 0), bestMode: u.bestMode || null,
    wins: u.wins, losses: u.losses, draws: u.draws,
    games: u.games || 0, streak: u.streak || 0, streakBest: u.streakBest || 0, createdAt: u.createdAt,
    bio: u.bio || '', ratings,
  };
  if (withAvatar !== false) out.avatar = u.avatar || '';
  return out;
}
function avatarOf(userId) { const u = userId ? userById(userId) : null; return (u && u.avatar) || ''; }

/* ежедневная серия: сыграл партию сегодня — серия жива */
function dayKey(offset) {
  const d = new Date(Date.now() + (offset || 0) * 86400000);
  const p2 = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
}
function bumpStreak(u) {
  if (!u) return 0;
  const today = dayKey(0), yest = dayKey(-1);
  if (u.streakDay === today) return u.streak || 0;
  u.streak = u.streakDay === yest ? (u.streak || 0) + 1 : 1;
  u.streakDay = today;
  u.streakBest = Math.max(u.streakBest || 0, u.streak);
  return u.streak;
}
function findByName(name) {
  return db.users.find(u => u.name.toLowerCase() === String(name).toLowerCase());
}
function makeToken(u) {
  const exp = Date.now() + 1000 * 60 * 60 * 24 * 30;
  const body = u.id + '.' + exp;
  const sig = crypto.createHmac('sha256', SECRET).update(body).digest('hex');
  return body + '.' + sig;
}
function verifyToken(tok) {
  if (!tok || typeof tok !== 'string') return null;
  const parts = tok.split('.');
  if (parts.length !== 3) return null;
  const [id, exp, sig] = parts;
  const body = id + '.' + exp;
  const good = crypto.createHmac('sha256', SECRET).update(body).digest('hex');
  if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
  if (Number(exp) < Date.now()) return null;
  return db.users.find(u => u.id === id) || null;
}

// ---------------------------------------------------------------- ELO
function expectedScore(a, b) { return 1 / (1 + Math.pow(10, (b - a) / 400)); }
function eloDelta(a, b, score) {
  const K = 32;
  return Math.round(K * (score - expectedScore(a, b)));
}

// ---------------------------------------------------------------- игры
const games = new Map();     // gameId -> session
const queue = [];            // {user, ws, since}
const sockets = new Map();   // userId -> ws
const bySocket = new Map();  // ws -> userId

function nowMs() { return Date.now(); }

function userById(id) { return db.users.find(u => u.id === id); }

function makeSession(g, p1, p2, opts) {
  const s = {
    id: g.id,
    g,
    players: { w: p1, b: p2 },       // {userId, name, rating, bot}
    sockets: { w: sockets.get(p1.userId) || null, b: sockets.get(p2.userId) || null },
    activity: { w: nowMs(), b: nowMs() },
    lastWarn: { w: 0, b: 0 },
    decayed: { w: 0, b: 0 },
    startedAt: nowMs(),
    eventAt: g.noEvents ? Infinity : nowMs() + (g.eventEvery || EVENT_INTERVAL),
    variant: g.variant,
    ranked: !opts.unranked,
    finished: false,
    lastNeutralPly: 0,
    botLevel: opts.botLevel || 'normal',
    botTimer: null,
    kduelTimer: null,
    rescueTimer: null,
  };
  games.set(g.id, s);
  return s;
}

/* Новая партия в режиме variantId: правила победы + набор ивентов + интервал */
function createVariantGame(variantId, extra) {
  const v = MODES.getVariant(variantId);
  const g = E.createGame(Object.assign({
    players: { w: null, b: null },
    seed: (Math.random() * 1e9) | 0,
    id: 'g' + Math.random().toString(36).slice(2, 10),
    mode: v.rule,
  }, extra || {}));
  g.variant = v.id;
  if (!v.events) {
    g.noEvents = true;
  } else {
    g.eventBlocks = v.events.blocks || null;
    if (v.events.slow && v.events.slow !== 1) g.eventEvery = Math.round(EVENT_INTERVAL * v.events.slow);
  }
  return g;
}

function createHotseat(ws, variantId) {
  const g = createVariantGame(variantId);
  g.players = { w: { name: 'Белые' }, b: { name: 'Чёрные' } };
  const s = {
    id: g.id,
    g,
    hotseat: true,
    ws,
    players: {
      w: { userId: 'hs-w', name: 'Белые', rating: 0 },
      b: { userId: 'hs-b', name: 'Чёрные', rating: 0 },
    },
    activity: { w: nowMs(), b: nowMs() },
    lastWarn: { w: 0, b: 0 },
    decayed: { w: 0, b: 0 },
    startedAt: nowMs(),
    eventAt: g.noEvents ? Infinity : nowMs() + (g.eventEvery || EVENT_INTERVAL),
    variant: g.variant,
    ranked: false,
    finished: false,
    lastNeutralPly: 0,
    botLevel: 'normal',
    botTimer: null,
    kduelTimer: null,
    rescueTimer: null,
  };
  games.set(g.id, s);
  ws._session = s;
  E.log(g, 'Игра на одном компьютере: Белые против Чёрных', 'info');
  return s;
}

function send(ws, obj) {
  if (!ws || ws.readyState !== 1) return;
  try { ws.send(JSON.stringify(obj)); } catch (e) { }
}

function oppInfo(s, color) {
  const o = s.players[color === 'w' ? 'b' : 'w'] || {};
  return { name: o.name, rating: Math.round(o.rating || 0), avatar: o.bot ? '' : avatarOf(o.userId), bot: !!o.bot };
}

function broadcastState(s) {
  s.g.nextEventAt = s.eventAt;
  if (s.hotseat) {
    const viewer = s.g.promotion ? s.g.promotion.color : s.g.turn;
    send(s.ws, {
      t: 'state',
      you: viewer,
      hotseat: true,
      ranked: false,
      variant: s.variant,
      state: E.serialize(s.g, viewer),
      opponent: { name: 'Соперник', rating: 0 },
    });
    return;
  }
  for (const color of ['w', 'b']) {
    const pl = s.players[color];
    if (!pl || pl.bot) continue;
    const ws = sockets.get(pl.userId);
    if (!ws) continue;
    const st = E.serialize(s.g, color);
    st.idleLeft = Math.max(0, IDLE_CANCEL - (nowMs() - (s.activity[color] || nowMs()) - ((s.extraMs && s.extraMs[color]) || 0)));
    st.extraLeft = (s.extraLeft && s.extraLeft[color] != null) ? s.extraLeft[color] : 3;
    send(ws, {
      t: 'state',
      you: color,
      state: st,
      opponent: oppInfo(s, color),
      ranked: s.ranked,
      botGame: !!(s.players[color === 'w' ? 'b' : 'w'] && s.players[color === 'w' ? 'b' : 'w'].bot),
      variant: s.variant,
    });
  }
  if (s.spectator) {
    send(sockets.get(s.spectator), {
      t: 'state', you: 'w', spectator: true, ranked: false, variant: s.variant,
      state: E.serialize(s.g, 'w'),
      opponent: { name: s.players.b.name, rating: Math.round(s.players.b.rating || 0), bot: true },
    });
  }
}

function startGame(p1, p2, opts) {
  const g = createVariantGame(opts && opts.variant);
  // случайные цвета
  if (Math.random() < 0.5) { const t = p1; p1 = p2; p2 = t; }
  g.players = {
    w: { name: p1.name, rating: p1.rating, userId: p1.userId },
    b: { name: p2.name, rating: p2.rating, userId: p2.userId },
  };
  const s = makeSession(g, p1, p2, opts || {});
  for (const color of ['w', 'b']) {
    const pl = s.players[color];
    if (pl.bot) { s.activity[color] = Infinity; continue; }
    const ws = sockets.get(pl.userId);
    send(ws, { t: 'matched', gameId: g.id, you: color, opponent: oppInfo(s, color), ranked: s.ranked, variant: s.variant });
  }
  E.log(g, `Партия началась: ${p1.name} (${Math.round(p1.rating)}) vs ${p2.name} (${Math.round(p2.rating)})`, 'info');
  broadcastState(s);
  return s;
}

/* Матч отменяется: рейтинг не меняется, игрок вылетает из партии. */
function abortSession(s, idleColor, reason) {
  if (s.finished) return;
  s.finished = true;
  const g = s.g;
  g.status = 'finished';
  g.winner = null;
  g.endReason = reason;
  // тот, кто вышел или бездействовал, платит вдвое
  let penalty = 0;
  if (s.ranked && idleColor) {
    const off = s.players[idleColor];
    const otherColor2 = idleColor === 'w' ? 'b' : 'w';
    const other = s.players[otherColor2];
    const offUser = off && off.userId ? userById(off.userId) : null;
    if (offUser && !off.bot) {
      const st = ensureStat(offUser, s.variant);
      const oppRating = (other && !other.bot && other.rating != null) ? other.rating : Math.round(st.rating);
      penalty = 2 * eloDelta(st.rating, oppRating, 0);
      st.rating = Math.max(0, st.rating + penalty);
      syncBest(offUser);
      saveDB();
      E.log(g, `${idleColor === 'w' ? 'Белые' : 'Чёрные'} не двигались — двойной штраф ${penalty} Elo.`, 'boom');
    }
  }
  for (const color of ['w', 'b']) {
    const pl = s.players[color];
    if (!pl || pl.bot) continue;
    const u = userById(pl.userId);
    send(sockets.get(pl.userId), {
      t: 'end',
      aborted: true,
      winner: null,
      reason,
      you: color,
      delta: color === idleColor ? penalty : 0,
      penalty: color === idleColor && penalty !== 0,
      rating: u ? Math.round(ratingOf(u, s.variant)) : null,
      variant: s.variant,
      ranked: false,
    });
  }
  console.log('[abort]', g.id, reason);
  setTimeout(() => games.delete(g.id), 20000);
}

function endSession(s, result) {
  if (s.finished) return;
  s.finished = true;
  if (s.botTimer) { clearTimeout(s.botTimer); s.botTimer = null; }
  if (s.kduelTimer) { clearTimeout(s.kduelTimer); s.kduelTimer = null; }
  if (s.rescueTimer) { clearTimeout(s.rescueTimer); s.rescueTimer = null; }
  const g = s.g;
  if (!g.status || g.status === 'active') {
    g.status = 'finished';
    g.winner = result.winner;
    g.endReason = result.reason;
  }
  const winner = g.winner;
  if (s.hotseat) {
    send(s.ws, {
      t: 'end', hotseat: true, winner, reason: g.endReason, you: g.turn,
      ranked: false, delta: 0, rating: null,
      alien: !!(winner && g.alienSac && g.alienSac[winner]),
    });
    setTimeout(() => games.delete(g.id), 30000);
    return;
  }
  const ranked = s.ranked;
  const deltas = { w: 0, b: 0 };
  if (ranked) {
    const wr = userById(s.players.w.userId);
    const br = userById(s.players.b.userId);
    if (wr && br) {
      const ws_ = ensureStat(wr, s.variant), bs_ = ensureStat(br, s.variant);
      const scoreW = winner === 'w' ? 1 : winner === 'b' ? 0 : 0.5;
      const dW = eloDelta(ws_.rating, bs_.rating, scoreW);
      const dB = eloDelta(bs_.rating, ws_.rating, 1 - scoreW);
      deltas.w = dW; deltas.b = dB;
      ws_.rating += dW; bs_.rating += dB;
      ws_.games++; bs_.games++;
      wr.games = (wr.games || 0) + 1; br.games = (br.games || 0) + 1;
      if (winner === 'w') { wr.wins++; br.losses++; ws_.wins++; bs_.losses++; }
      else if (winner === 'b') { br.wins++; wr.losses++; bs_.wins++; ws_.losses++; }
      else { wr.draws++; br.draws++; ws_.draws++; bs_.draws++; }
      syncBest(wr); syncBest(br);
      db.matches.push({ id: g.id, variant: s.variant, at: nowMs(), w: { id: wr.id, name: wr.name, rating: Math.round(ws_.rating), d: dW }, b: { id: br.id, name: br.name, rating: Math.round(bs_.rating), d: dB }, winner, reason: g.endReason });
      if (db.matches.length > 500) db.matches = db.matches.slice(-500);
      saveDB();
    }
  }
  if (s.spectator) {
    send(sockets.get(s.spectator), { t: 'end', spectator: true, winner, reason: g.endReason, ranked: false, delta: 0, rating: null });
    setTimeout(() => games.delete(g.id), 30000);
    return;
  }
  for (const color of ['w', 'b']) {
    const pl = s.players[color];
    if (!pl || pl.bot) continue;
    const ws = sockets.get(pl.userId);
    const u = userById(pl.userId);
    const streak = u ? bumpStreak(u) : 0;
    if (u) saveDB();
    send(ws, {
      t: 'end',
      winner, reason: g.endReason, you: color,
      delta: deltas[color], rating: u ? Math.round(ratingOf(u, s.variant)) : null,
      variant: s.variant, bestRating: u ? Math.round(u.rating) : null,
      ranked, streak, streakBest: u ? (u.streakBest || streak) : 0,
      alien: !!(winner && g.alienSac && g.alienSac[winner]),
    });
  }
  console.log(`[end] ${g.id} ${g.endReason} winner=${winner}`);
  setTimeout(() => games.delete(g.id), 60000);
}

// ---------------------------------------------------------------- игровой тик
const loop = setInterval(() => {
  const now = nowMs();
  for (const s of Array.from(games.values())) {
    if (s.finished) continue;
    const g = s.g;
    // блиц-таймер и хуки
    E.tick(g);

    // ход нейтралов / зомби — не чаще одного раза за полуход
    if (g.ply !== s.lastNeutralPly && g.pieces.some(p => p.color === 'x')) {
      s.lastNeutralPly = g.ply;
      E.neutralTurn(g);
    }

    // бот
    if (s.players[g.turn] && s.players[g.turn].bot && !s.botTimer) {
      s.botTimer = setTimeout(() => {
        s.botTimer = null;
        if (s.finished || g.status !== 'active') return;
        if (!s.players[g.turn] || !s.players[g.turn].bot) { broadcastState(s); return; }
        const turnC = g.turn;
        const lvl = (s.botLevels && s.botLevels[turnC]) || s.botLevel || 'normal';
        const mv = E.botMove(g, turnC, lvl);
        if (mv) {
          const p = g.pieces.find(x => x.id === mv.id);
          if (p) {
            const res = E.applyMove(g, g.turn, { x: p.x, y: p.y }, { x: mv.m.x, y: mv.m.y });
            if (!res.ok) {
              // если бот не смог — пропускаем ход
              const moves = E.legalMovesFor(g, g.turn);
              const first = Object.values(moves)[0];
              if (first && first[0]) {
                const pp = g.pieces.find(x => x.id === Object.keys(moves)[0]);
                if (pp) E.applyMove(g, g.turn, { x: pp.x, y: pp.y }, { x: first[0].x, y: first[0].y });
              }
            }
          }
        }
        if (g.promotion) {
          const pick = lvl === 'easy' && Math.random() < 0.5 ? 'r' : 'q';
          E.completePromotion(g, pick);
          E.tick(g);
        }
        broadcastState(s);
      }, s.botDelay || 900);
    }

    // бот против бота: КНБ за ударяющего решает случай (людей, которые нажмут, тут нет)
    if (s.spectator && g.rps) {
      E.resolveRps(g, ['rock', 'scissors', 'paper'][Math.floor(Math.random() * 3)]);
      E.tick(g);
    }

    // бот тоже уводит короля из-под удара
    if (g.rescue && !s.rescueTimer && s.players[g.rescue.color] && s.players[g.rescue.color].bot) {
      const rc = g.rescue;
      s.rescueTimer = setTimeout(() => {
        s.rescueTimer = null;
        if (s.finished || g.rescue !== rc || g.status !== 'active') return;
        const to = E.botRescueMove(g);
        if (to) {
          const res = E.applyRescueMove(g, rc.color, { x: rc.from.x, y: rc.from.y }, to);
          if (!res.ok) E.log(g, 'Бот не смог увести короля: ' + res.error, 'info');
        }
        broadcastState(s);
      }, 800);
    }

    // бот тоже жмёт «СТРЕЛЯТЬ»: без этого дуэль королей человек выигрывает одной кнопкой
    if (g.kduel && !g.kduel.result && !s.kduelTimer) {
      let botColor = ['w', 'b'].find(c => s.players[c] && s.players[c].bot);
      let wantAt = null;
      if (s.spectator) {
        // оба бота жмут «СТРЕЛЯТЬ»: выигрывает тот, чья реакция быстрее
        const cand = ['w', 'b'].map(c => {
          const [l, h] = BOT_KDUEL_DELAY[(s.botLevels || {})[c]] || BOT_KDUEL_DELAY.normal;
          return { c, want: l + Math.random() * (h - l) };
        }).sort((a, b) => a.want - b.want)[0];
        botColor = cand.c; wantAt = cand.want;
      }
      if (botColor) {
        const duel = g.kduel;
        const [lo, hi] = BOT_KDUEL_DELAY[s.botLevel] || BOT_KDUEL_DELAY.normal;
        const want = wantAt != null ? wantAt : lo + Math.random() * (hi - lo);
        const left = Math.max(250, want - (now - (duel.startedAt || now)));
        s.kduelTimer = setTimeout(() => {
          s.kduelTimer = null;
          if (s.finished || g.kduel !== duel || g.kduel.result) return;
          E.resolveKingDuel(g, botColor);
          E.tick(g);
          broadcastState(s);
          if (g.status !== 'active') endSession(s, { winner: g.winner, reason: g.endReason });
        }, left);
      }
    }

    // ивенты
    if (!s.finished && g.status === 'active' && !g.promotion && !g.rps && !g.kduel && now >= s.eventAt) {
      fireEvent(s);
      s.eventAt = now + (g.eventEvery || EVENT_INTERVAL);
      broadcastState(s);
    }

    // неактивность: не рейтинг режем, а отменяем матч (в hotseat неактивности нет)
    s.warned = s.warned || { w: false, b: false };
    for (const color of s.hotseat ? [] : ['w', 'b']) {
      const pl = s.players[color];
      if (!pl || pl.bot) continue;
      if (g.turn !== color) continue;            // ждём только того, чей сейчас ход
      const idle = now - s.activity[color] - ((s.extraMs && s.extraMs[color]) || 0);
      if (!s.warned[color] && idle > IDLE_WARN && idle <= IDLE_CANCEL) {
        s.warned[color] = true;
        const left = Math.max(1, Math.ceil((IDLE_CANCEL - idle) / 1000));
        send(sockets.get(pl.userId), {
          t: 'notice',
          text: `Матч отменится через ${left} с — пошевели мышью или сделай ход`,
          kind: 'warn',
        });
      }
      if (idle > IDLE_CANCEL) {
        abortSession(s, color, (color === 'w' ? 'Белые' : 'Чёрные') + ' не двигаются — матч отменён');
      }
    }

    if (g.status !== 'active' && !s.finished) {
      endSession(s, { winner: g.winner, reason: g.endReason || 'Игра окончена' });
    }
    broadcastState(s);
  }
}, 1000);

// ---------------------------------------------------------------- ивенты
function fireEvent(s, forced) {
  const g = s.g;
  const ev = forced || eventsMod.pickEvent(g);
  if (!ev) return;
  // одна монетка на ивент: кому адресован односторонний ивент (ты или соперник) — 50/50, бот без исключений
  const side = Math.random() < 0.5 ? 'w' : 'b';
  const before = { w: g.pieces.filter(p => p.color === 'w').length, b: g.pieces.filter(p => p.color === 'b').length };
  const logFrom = g.log.length;
  try {
    ev.apply(g, side);
  } catch (e) {
    console.error('event failed', ev.n, e && e.message);
    E.log(g, `Ивент «${ev.name}» не сработал`, 'info');
    return;
  }
  // что именно случилось: строки, которые ивент сам написал в лог
  const detail = g.log.slice(logFrom).map(l => l.text).filter(Boolean).slice(-3);
  const oneSided = detail.some(t => /(против|у|для) (белых|чёрных|белым|чёрным)/i.test(t));
  g.eventsFired.push({ n: ev.n, name: ev.name, at: nowMs() });
  if (g.eventsFired.length > 40) g.eventsFired.shift();
  g.rep = {};          // событие меняет игру — счётчик повторов начинается заново
  g.repWarned = null;
  E.log(g, `ИВЕНТ #${ev.n}: ${ev.name}`, 'event');
  E.recomputeRules(g);
  E.tick(g);
  if (s.hotseat) {
    send(s.ws, { t: 'event', n: ev.n, name: ev.name, desc: ev.desc, block: ev.block, side, detail, oneSided });
    return;
  }
  for (const color of ['w', 'b']) {
    const pl = s.players[color];
    if (!pl || pl.bot) continue;
    send(sockets.get(pl.userId), {
      t: 'event', n: ev.n, name: ev.name, desc: ev.desc, block: ev.block,
      side, detail, oneSided, forMe: side === color,
    });
  }
}

// ---------------------------------------------------------------- матчмейкинг
function tryMatch() {
  if (queue.length < 2) return;
  // ищем самую близкую пару по рейтингу
  let best = null;
  for (let i = 0; i < queue.length; i++) {
    for (let j = i + 1; j < queue.length; j++) {
      const a = queue[i], b = queue[j];
      if (a.variant !== b.variant) continue;
      const diff = Math.abs(ratingOf(a.user, a.variant) - ratingOf(b.user, b.variant));
      if (!best || diff < best.diff) best = { a, b, diff };
    }
  }
  if (!best) return;
  const waitA = nowMs() - best.a.since, waitB = nowMs() - best.b.since;
  const window = 150 + Math.max(waitA, waitB) / 1000 * 60; // окно растёт со временем
  if (best.diff > window && Math.min(waitA, waitB) < 15000) return;
  queue.splice(queue.indexOf(best.a), 1);
  queue.splice(queue.indexOf(best.b), 1);
  startGame(
    { userId: best.a.user.id, name: best.a.user.name, rating: ratingOf(best.a.user, best.a.variant) },
    { userId: best.b.user.id, name: best.b.user.name, rating: ratingOf(best.b.user, best.b.variant) },
    { variant: best.a.variant }
  );
}

function botFor(user, level, variant) {
  const lv = E.BOT_LEVELS[level] ? level : 'normal';
  const cfg = E.BOT_LEVELS[lv];
  const bot = { userId: 'bot', name: 'Бот · ' + cfg.name, rating: cfg.rating, bot: true };
  const player = { userId: user.id, name: user.name, rating: ratingOf(user, variant) };
  return startGame(player, bot, { unranked: true, botLevel: lv, variant });
}

/* Бот против бота: человек только смотрит. Рейтинга нет. */
const BVB_SPEED = { slow: 2200, normal: 1000, fast: 350 };
function startBotVsBot(ws, user, msg) {
  const v = MODES.getVariant(msg.variant);
  const playVariant = v.spectate ? 'chess' : v.id;
  const lw = E.BOT_LEVELS[msg.white] ? msg.white : 'normal';
  const lb = E.BOT_LEVELS[msg.black] ? msg.black : 'normal';
  const g = createVariantGame(playVariant);
  const mk = (c, lv) => ({ userId: 'bot-' + c, name: 'Бот · ' + E.BOT_LEVELS[lv].name, rating: E.BOT_LEVELS[lv].rating, bot: true });
  const p1 = mk('w', lw), p2 = mk('b', lb);
  g.players = { w: { name: p1.name, rating: p1.rating, userId: p1.userId }, b: { name: p2.name, rating: p2.rating, userId: p2.userId } };
  const s = makeSession(g, p1, p2, { unranked: true, botLevel: lw });
  s.spectator = user.id;
  s.botLevels = { w: lw, b: lb };
  s.botDelay = BVB_SPEED[msg.speed] || BVB_SPEED.normal;
  s.activity = { w: Infinity, b: Infinity };
  ws._session = s;
  E.log(g, `Бот против бота: ${p1.name} vs ${p2.name} (${v.id === 'botvbot' ? 'классика' : v.name})`, 'info');
  send(ws, { t: 'matched', gameId: g.id, you: 'w', spectator: true, ranked: false, variant: playVariant,
    opponent: { name: p2.name, rating: p2.rating, bot: true }, players: { w: p1.name, b: p2.name } });
  broadcastState(s);
  return s;
}

setInterval(() => {
  tryMatch();
  // если человек ждёт слишком долго — подсовываем бота
  for (const q of queue.slice()) {
    if (nowMs() - q.since > BOT_AFTER) {
      queue.splice(queue.indexOf(q), 1);
      const s = botFor(q.user, q.level, q.variant);
      send(q.ws, { t: 'notice', text: 'Живых соперников нет — играешь с ботом (без рейтинга).', kind: 'info' });
      if (s) {
        const color = s.players.w.userId === q.user.id ? 'w' : 'b';
        s.activity[color] = nowMs();
        broadcastState(s);
      }
    }
  }
}, 2000);

// ---------------------------------------------------------------- HTTP
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.webp': 'image/webp', '.jpg': 'image/jpeg',
  '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.avif': 'image/avif', '.png': 'image/png',
  '.jpeg': 'image/jpeg', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
};

function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', c => { data += c; if (data.length > 1e6) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch (e) { resolve({}); } });
  });
}
function json(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

const registerAttempts = new Map();
function tooMany(ip) {
  const rec = registerAttempts.get(ip) || { n: 0, t: 0 };
  if (nowMs() - rec.t > 60000) { rec.n = 0; rec.t = nowMs(); }
  rec.n++;
  registerAttempts.set(ip, rec);
  return rec.n > 120;
}

/* CORS: сайт на GitHub Pages ходит на этот сервер с другого домена */
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || 'https://demorix777.github.io')
  .split(',').map(s => s.trim()).filter(Boolean);
function corsAllowed(origin) {
  return !!origin && (ALLOWED_ORIGINS.includes(origin) || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin));
}

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin;
  if (corsAllowed(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  }
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  const url = new URL(req.url, 'http://localhost');
  const ip = req.socket.remoteAddress || 'x';
  try {
    if (url.pathname.startsWith('/api/')) {
      if (tooMany(ip)) return json(res, 429, { error: 'Слишком много запросов' });
      if (url.pathname === '/api/register' && req.method === 'POST') {
        const b = await readBody(req);
        const name = String(b.name || '').trim();
        const pass = String(b.pass || '');
        if (name.length < 2 || name.length > 16) return json(res, 400, { error: 'Ник: 2–16 символов' });
        if (!/^[\wа-яА-ЯёЁ .-]+$/u.test(name)) return json(res, 400, { error: 'Ник: только буквы, цифры, пробел, . - _' });
        if (pass.length < 4) return json(res, 400, { error: 'Пароль минимум 4 символа' });
        if (findByName(name)) return json(res, 409, { error: 'Такой ник уже занят' });
        const salt = crypto.randomBytes(16).toString('hex');
        const u = {
          id: 'u' + crypto.randomBytes(6).toString('hex'),
          name, salt, hash: hashPass(pass, salt),
          rating: 0, wins: 0, losses: 0, draws: 0, games: 0,
          ratings: {}, bio: '', avatar: '',
          createdAt: nowMs(),
        };
        db.users.push(u);
        saveDB();
        return json(res, 200, { token: makeToken(u), user: publicUser(u) });
      }
      if (url.pathname === '/api/login' && req.method === 'POST') {
        const b = await readBody(req);
        const u = findByName(String(b.name || ''));
        if (!u) return json(res, 401, { error: 'Нет такого игрока' });
        const h = hashPass(String(b.pass || ''), u.salt);
        if (h.length !== u.hash.length || !crypto.timingSafeEqual(Buffer.from(h), Buffer.from(u.hash))) {
          return json(res, 401, { error: 'Неверный пароль' });
        }
        u.lastSeen = nowMs();
        saveDB();
        return json(res, 200, { token: makeToken(u), user: publicUser(u) });
      }
      if (url.pathname === '/api/me') {
        const auth = (req.headers.authorization || '').replace(/^Bearer /, '');
        const u = verifyToken(auth);
        if (!u) return json(res, 401, { error: 'Не авторизован' });
        return json(res, 200, { user: publicUser(u) });
      }
      if (url.pathname === '/api/modes') {
        return json(res, 200, { modes: MODES.VARIANTS, eventMs: EVENT_INTERVAL });
      }
      if (url.pathname === '/api/profile' && req.method === 'POST') {
        const auth = (req.headers.authorization || '').replace(/^Bearer /, '');
        const u = verifyToken(auth);
        if (!u) return json(res, 401, { error: 'Не авторизован' });
        const b = await readBody(req);
        if (b.bio !== undefined) {
          u.bio = String(b.bio).replace(/\s+/g, ' ').trim().slice(0, 200);
        }
        if (b.avatar !== undefined) {
          const a = String(b.avatar);
          if (a === '') u.avatar = '';
          else if (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(a) && a.length <= 150000) u.avatar = a;
          else return json(res, 400, { error: 'Картинка не подходит (jpeg/png/webp, до ~100 КБ)' });
        }
        saveDB();
        return json(res, 200, { user: publicUser(u) });
      }
      if (url.pathname === '/api/user') {
        const u = findByName(url.searchParams.get('name') || '');
        if (!u) return json(res, 404, { error: 'Нет такого игрока' });
        return json(res, 200, { user: publicUser(u) });
      }
      if (url.pathname === '/api/leaderboard') {
        const by = (url.searchParams.get('by') || 'rating');
        const modeId = url.searchParams.get('mode');
        const mode = modeId && MODES.BY_ID.has(modeId) ? modeId : null;
        const row = (u) => {
          const o = publicUser(u, false);
          if (mode) {
            const st = statOf(u, mode) || { rating: 0, wins: 0, losses: 0, draws: 0, games: 0 };
            o.rating = Math.round(st.rating); o.wins = st.wins; o.losses = st.losses; o.draws = st.draws; o.games = st.games;
          }
          return o;
        };
        const pool = mode ? db.users.filter(u => (statOf(u, mode) || {}).games > 0) : db.users.slice();
        const sorted = pool.map(row).sort((a, b) => {
          if (by === 'streak') {
            return (b.streak || 0) - (a.streak || 0)
              || (b.streakBest || 0) - (a.streakBest || 0)
              || b.rating - a.rating;
          }
          return b.rating - a.rating;
        }).slice(0, 50);
        return json(res, 200, { top: sorted, total: pool.length, by, mode });
      }
      if (url.pathname === '/api/events') {
        return json(res, 200, {
          total: eventsMod.EVENTS.length,
          events: eventsMod.EVENTS.map(e => ({ n: e.n, name: e.name, desc: e.desc, block: e.block, reworked: eventsMod.REWORKED.has(e.n) })),
        });
      }
      if (url.pathname === '/api/stats') {
        return json(res, 200, { users: db.users.length, matches: db.matches.length, live: games.size, queue: queue.length, events: eventsMod.EVENTS.length, eventMs: EVENT_INTERVAL });
      }
      return json(res, 404, { error: 'not found' });
    }

    // статика
    let p = decodeURIComponent(url.pathname);
    if (p === '/' || p === '') p = '/index.html';
    const file = path.join(PUBLIC_DIR, path.normalize(p).replace(/^(\.\.[/\\])+/, ''));
    if (!file.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end('forbidden'); }
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('404'); }
      const ext = path.extname(file).toLowerCase();
      const noStore = ext === '.html' || ext === '.js' || ext === '.css';
      const headers = {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': noStore ? 'no-store, must-revalidate' : 'no-cache',
        'Accept-Ranges': 'bytes',
      };
      // Range нужен аудио: без него браузер не знает длину трека и иногда не играет вовсе
      const range = req.headers.range;
      if (range && /^bytes=/.test(range)) {
        const m = /^bytes=(\d*)-(\d*)$/.exec(String(range).trim());
        if (m) {
          let start = m[1] ? parseInt(m[1], 10) : 0;
          let end = m[2] ? parseInt(m[2], 10) : st.size - 1;
          if (!m[1] && m[2]) { start = Math.max(0, st.size - parseInt(m[2], 10)); end = st.size - 1; }
          if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= st.size) {
            res.writeHead(416, { 'Content-Range': `bytes */${st.size}`, 'Content-Type': 'text/plain' });
            return res.end();
          }
          end = Math.min(end, st.size - 1);
          res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Content-Length': end - start + 1 });
          return fs.createReadStream(file, { start, end }).pipe(res);
        }
      }
      res.writeHead(200, { ...headers, 'Content-Length': st.size });
      fs.createReadStream(file).pipe(res);
    });
  } catch (e) {
    console.error(e);
    json(res, 500, { error: 'server error' });
  }
});

// ---------------------------------------------------------------- WebSocket
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws, req) => {
  const url = new URL(req.url, 'http://localhost');
  let user = verifyToken(url.searchParams.get('token'));
  const guest = url.searchParams.get('mode') === 'hotseat';
  if (!user && !guest) {
    send(ws, { t: 'authFail' });
    setTimeout(() => ws.close(), 500);
    return;
  }
  if (!user) {
    user = { id: 'guest-' + Math.random().toString(36).slice(2, 10), name: 'Гость', rating: 0, guest: true };
  }
  sockets.set(user.id, ws);
  bySocket.set(ws, user.id);
  send(ws, {
    t: 'hello',
    user: user.guest
      ? { id: user.id, name: user.name, rating: 0, wins: 0, losses: 0, draws: 0, games: 0, guest: true }
      : publicUser(user),
    events: eventsMod.EVENTS.length,
  });

  // если у игрока уже идёт партия — вернуть его в неё
  for (const s of games.values()) {
    if (s.finished) continue;
    for (const color of ['w', 'b']) {
      if (s.players[color] && s.players[color].userId === user.id) {
        s.activity[color] = nowMs();
        send(ws, { t: 'matched', gameId: s.g.id, you: color, opponent: oppInfo(s, color), ranked: s.ranked, variant: s.variant });
        broadcastState(s);
      }
    }
  }

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch (e) { return; }
    handleMessage(ws, user, msg);
  });

  ws.on('close', () => {
    bySocket.delete(ws);
    if (ws._session && !ws._session.finished) {
      ws._session.finished = true;
      setTimeout(() => games.delete(ws._session.g.id), 5000);
    }
    if (sockets.get(user.id) === ws) sockets.delete(user.id);
    const qi = queue.findIndex(q => q.user.id === user.id);
    if (qi >= 0) queue.splice(qi, 1);
  });
});

function findSessionFor(userId) {
  for (const s of games.values()) {
    if (s.finished) continue;
    if ((s.players.w && s.players.w.userId === userId) || (s.players.b && s.players.b.userId === userId)) return s;
  }
  return null;
}
function colorOf(s, userId) {
  if (s.players.w && s.players.w.userId === userId) return 'w';
  if (s.players.b && s.players.b.userId === userId) return 'b';
  return null;
}

/* старые клиенты слали mode:'kill'|'classic' — это был хаос с соответствующими правилами */
function variantFrom(msg) {
  return msg.variant || (msg.mode === 'kill' ? 'killchaos' : 'chaos');
}

function handleMessage(ws, user, msg) {
  const t = msg.t;
  if (t === 'ping') {
    const s = ws._session || findSessionFor(user.id);
    if (s && !s.hotseat) {
      const c = colorOf(s, user.id);
      if (c) s.activity[c] = nowMs();
    }
    return;
  }
  if (t === 'queue') {
    if (findSessionFor(user.id)) return send(ws, { t: 'error', msg: 'Ты уже в партии' });
    const level = E.BOT_LEVELS[msg.level] ? msg.level : 'normal';
    const variant = MODES.getVariant(variantFrom(msg)).id;
    if (!MODES.BY_ID.get(variant).rated) return send(ws, { t: 'error', msg: 'В этом режиме нет очереди' });
    const ex = queue.find(q => q.user.id === user.id);
    if (ex) { ex.level = level; ex.variant = variant; }
    else queue.push({ user, ws, since: nowMs(), level, variant });
    send(ws, { t: 'queued', pos: queue.length });
    tryMatch();
    return;
  }
  if (t === 'cancel') {
    const qi = queue.findIndex(q => q.user.id === user.id);
    if (qi >= 0) queue.splice(qi, 1);
    send(ws, { t: 'queueLeft' });
    return;
  }
  if (t === 'bot') {
    if (findSessionFor(user.id)) return send(ws, { t: 'error', msg: 'Ты уже в партии' });
    const qi = queue.findIndex(q => q.user.id === user.id);
    if (qi >= 0) queue.splice(qi, 1);
    botFor(user, msg.level, MODES.getVariant(variantFrom(msg)).id);
    return;
  }
  if (t === 'botvbot') {
    if (user.guest) return;
    if (findSessionFor(user.id) || (ws._session && !ws._session.finished)) return send(ws, { t: 'error', msg: 'Партия уже идёт' });
    startBotVsBot(ws, user, msg);
    return;
  }

  if (t === 'hotseat') {
    if (ws._session && !ws._session.finished) return send(ws, { t: 'error', msg: 'Партия уже идёт' });
    const hs = createHotseat(ws, variantFrom(msg));
    send(ws, { t: 'hotseatReady', gameId: hs.g.id });
    broadcastState(hs);
    return;
  }

  let s = ws._session;
  if (!s || (s.finished && s.spectator)) s = findSessionFor(user.id);
  if (!s) return;
  if (s.spectator) {
    // зритель бот-vs-бот может только остановить показ
    if (t === 'stopbvb' && !s.finished) {
      s.finished = true;
      for (const k of ['botTimer', 'kduelTimer', 'rescueTimer']) if (s[k]) { clearTimeout(s[k]); s[k] = null; }
      s.g.status = 'finished';
      send(ws, { t: 'end', spectator: true, stopped: true, winner: null, reason: 'Показ остановлен' });
      ws._session = null;
      games.delete(s.g.id);
    }
    return;
  }
  const color = s.hotseat ? s.g.turn : colorOf(s, user.id);
  if (!color) return;
  if (!s.hotseat) s.activity[color] = nowMs();
  const g = s.g;
  if (s.finished) return;

  if (t === 'rps') {
    if (!g.rps) return send(ws, { t: 'error', msg: 'КНБ сейчас не идёт' });
    if (!s.hotseat && g.rps.by !== color) return send(ws, { t: 'error', msg: 'Выбирает тот, кто бьёт' });
    const choice = ['rock', 'scissors', 'paper'].includes(msg.choice) ? msg.choice : null;
    E.resolveRps(g, choice);
    broadcastState(s);
    if (g.status !== 'active') endSession(s, { winner: g.winner, reason: g.endReason });
    return;
  }

  if (t === 'kduel') {
    if (!g.kduel || g.kduel.result) return send(ws, { t: 'error', msg: 'Дуэли сейчас нет' });
    if (E.resolveKingDuel(g, color)) {
      broadcastState(s);
      if (g.status !== 'active') endSession(s, { winner: g.winner, reason: g.endReason });
    }
    return;
  }

  if (t === 'rescue') {
    if (!g.rescue) return send(ws, { t: 'error', msg: 'Экстренного хода нет' });
    const res = E.applyRescueMove(g, color, { x: msg.from[0], y: msg.from[1] }, { x: msg.to[0], y: msg.to[1] });
    if (!res.ok) return send(ws, { t: 'error', msg: res.error });
    s.rescueTimer = null;
    broadcastState(s);
    return;
  }

  if (t === 'move') {
    if (g.kduel && !g.kduel.result) return send(ws, { t: 'error', msg: 'Сначала дуэль королей — жми кнопку!' });
    if (g.turn !== color && g.extraTurns <= 0) return send(ws, { t: 'error', msg: 'Сейчас не твой ход' });
    // капча перед ударом
    if (g.captcha) {
      const target = E.pieceAt(g, msg.to[0], msg.to[1]);
      if (target) {
        if (!s.captchaOk) {
          const a = 3 + Math.floor(Math.random() * 9), b = 2 + Math.floor(Math.random() * 9);
          s.captchaAnswer = a + b;
          s.captchaOk = false;
          return send(ws, { t: 'captcha', a, b, msg: 'Реши за 2 секунды, иначе атака отменяется!' });
        }
      }
    }
    const res = E.applyMove(g, color, { x: msg.from[0], y: msg.from[1] }, { x: msg.to[0], y: msg.to[1] });
    if (!res.ok) return send(ws, { t: 'error', msg: res.error });
    s.captchaOk = false;
    E.tick(g);
    broadcastState(s);
    if (g.status !== 'active') endSession(s, { winner: g.winner, reason: g.endReason });
    return;
  }
  if (t === 'debugKduel' && process.env.CHAOS_DEBUG === '1') {
    E.startKingDuel(g, 'DEBUG');
    broadcastState(s);
    return;
  }
  const isBotGame = !!(s.players && ((s.players.w && s.players.w.bot) || (s.players.b && s.players.b.bot)));
  if (t === 'debugEvent' && (process.env.CHAOS_DEBUG === '1' || isBotGame)) {
    const ev = msg.n === 'random' ? eventsMod.pickEvent(g) : eventsMod.BY_ID.get(Number(msg.n));
    if (!ev) return send(ws, { t: 'error', msg: 'нет такого ивента' });
    fireEvent(s, ev);
    broadcastState(s);
    return;
  }
  if (t === 'debugRpsKing' && process.env.CHAOS_DEBUG === '1') {
    const foe = color === 'w' ? 'b' : 'w';
    const k = g.pieces.find(p => p.type === 'k' && p.color === color);
    if (!k) return send(ws, { t: 'error', msg: 'нет короля' });
    g.rules.rps = true;
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
    let placed = null;
    for (const d of dirs) {
      const x = k.x + d[0], y = k.y + d[1];
      if (x < 0 || y < 0 || x >= g.W || y >= g.H) continue;
      if (E.cellBlocked(g, x, y)) continue;
      const occ = E.pieceAt(g, x, y);
      if (occ) {
        if (occ.type === 'k' || occ.color !== color) continue;
        E.removePiece(g, occ, { force: true, noRecord: true });   // освобождаем клетку рядом с королём
      }
      placed = [x, y];
      break;
    }
    if (!placed) return send(ws, { t: 'error', msg: 'вокруг короля нет места' });
    E.addPiece(g, foe, 'r', placed[0], placed[1]);
    E.log(g, 'DEBUG: вражеская ладья рядом — бейте королём (КНБ)', 'info');
    broadcastState(s);
    return;
  }
  if (t === 'debugRescue' && process.env.CHAOS_DEBUG === '1') {
    const k = g.pieces.find(p => p.type === 'k' && p.color === color);
    if (!k) return send(ws, { t: 'error', msg: 'нет короля' });
    let moves = (E.legalMovesFor(g, color)[k.id] || []).filter(m => !m.capture).map(m => [m.x, m.y]);
    if (!moves.length) {
      // DEBUG: в начальной позиции король заперт своими — ставим его в центр поля
      for (const spot of [[3, 3], [4, 4], [3, 4], [4, 3], [2, 4]]) {
        if (E.pieceAt(g, spot[0], spot[1]) || E.cellBlocked(g, spot[0], spot[1])) continue;
        k.x = spot[0]; k.y = spot[1];
        moves = (E.legalMovesFor(g, color)[k.id] || []).filter(m => !m.capture).map(m => [m.x, m.y]);
        if (moves.length) break;
      }
    }
    if (!moves.length) return send(ws, { t: 'error', msg: 'некуда идти' });
    g.rescue = { color, kingId: k.id, from: { x: k.x, y: k.y }, escapes: moves, until: Date.now() + 10000, at: Date.now() };
    E.log(g, 'DEBUG: экстренный ход для короля', 'info');
    broadcastState(s);
    return;
  }
  if (t === 'debugPromote' && process.env.CHAOS_DEBUG === '1') {
    const p = g.pieces.find(x => x.color === color && x.type === 'p');
    if (!p) return send(ws, { t: 'error', msg: 'нет пешки' });
    p.x = 0; p.y = color === 'w' ? g.H - 1 : 0;
    g.promotion = { id: p.id, color, x: p.x, y: p.y, at: Date.now(), choices: ['q', 'r', 'b', 'n'] };
    E.log(g, 'DEBUG: проверка превращения', 'info');
    broadcastState(s);
    return;
  }
  if (t === 'extra') {
    if (s.hotseat) return send(ws, { t: 'error', msg: 'Тут некому отсутствовать' });
    if (g.turn !== color) return send(ws, { t: 'notice', text: 'Экстра-время можно брать только на своём ходу', kind: 'warn' });
    s.extraLeft = s.extraLeft || { w: 3, b: 3 };
    if ((s.extraLeft[color] || 0) <= 0) {
      return send(ws, { t: 'notice', text: 'Экстра-время закончилось: 3 из 3 уже потрачены', kind: 'warn' });
    }
    s.extraLeft[color] -= 1;
    s.extraMs = s.extraMs || { w: 0, b: 0 };
    s.extraMs[color] += 30000;
    s.warned = s.warned || { w: false, b: false };
    s.warned[color] = false;
    const whoRu = color === 'w' ? 'Белые' : 'Чёрные';
    E.log(g, `${whoRu} взяли +30 секунд на раздумья (осталось ${s.extraLeft[color]} из 3)`, 'info');
    send(ws, { t: 'notice', text: `+30 секунд. Осталось ${s.extraLeft[color]} из 3`, kind: 'good' });
    const otherColor = color === 'w' ? 'b' : 'w';
    const otherPl = s.players[otherColor];
    if (otherPl && !otherPl.bot) {
      send(sockets.get(otherPl.userId), { t: 'notice', text: `Соперник взял +30 секунд на раздумья`, kind: 'info' });
    }
    broadcastState(s);
    return;
  }

  if (t === 'promote') {
    if (!g.promotion) return send(ws, { t: 'error', msg: 'Нечего превращать' });
    if (!s.hotseat && g.promotion.color !== color) return send(ws, { t: 'error', msg: 'Нечего превращать' });
    const res = E.completePromotion(g, String(msg.piece || 'q'));
    if (!res.ok) return send(ws, { t: 'error', msg: res.error || 'Не вышло' });
    E.tick(g);
    broadcastState(s);
    if (g.status !== 'active') endSession(s, { winner: g.winner, reason: g.endReason });
    return;
  }
  if (t === 'captchaAnswer') {
    if (!s.captchaAnswer) return;
    if (Number(msg.answer) === s.captchaAnswer) { s.captchaOk = true; send(ws, { t: 'notice', text: 'Капча решена! Бей.', kind: 'good' }); }
    else send(ws, { t: 'error', msg: 'Неверно. Атака отменена.' });
    s.captchaAnswer = null;
    return;
  }
  if (t === 'resign') {
    const loser = s.hotseat ? s.g.turn : color;
    endSession(s, { winner: loser === 'w' ? 'b' : 'w', reason: loser === 'w' ? 'Белые сдались' : 'Чёрные сдались' });
    return;
  }
  if (t === 'nuke') {
    if (!g.nukeButton) return;
    g.nukeButton = null;
    const cx = Math.floor(g.W / 2) - 1, cy = Math.floor(g.H / 2) - 1;
    for (const p of g.pieces.slice()) {
      if (Math.abs(p.x - cx) <= 2 && Math.abs(p.y - cy) <= 2) {
        if (p.type === 'k') continue;
        E.removePiece(g, p, { noRecord: true });
      }
    }
    E.log(g, 'ЯДЕРКА НАЖАТА! Полдоски снесено.', 'boom');
    broadcastState(s);
    return;
  }
  if (t === 'poke') {
    const p = g.pieces.find(x => x.id === msg.id);
    if (p && p.tag === 'mirage') {
      E.removePiece(g, p, { noRecord: true });
      E.log(g, 'ЛОХ! Это был мираж.', 'event');
      broadcastState(s);
    }
    return;
  }
  if (t === 'defuse') {
    if (!g.wireBomb) return;
    const correct = s.bombWire === undefined ? (s.bombWire = Math.floor(Math.random() * 3)) : s.bombWire;
    if (Number(msg.wire) === correct) {
      E.log(g, 'Провод перерезан — бомба обезврежена!', 'good');
      g.wireBomb = null;
    } else {
      s.bombWire = undefined;
      // взрыв произойдёт в E.tick при истечении
      g.wireBomb.until = Date.now() - 1;
      E.log(g, 'НЕ ТОТ ПРОВОД!', 'boom');
      E.tick(g);
    }
    broadcastState(s);
    return;
  }
  if (t === 'undo') {
    if (!g.undoRequests || !g.undoRequests[color]) return send(ws, { t: 'error', msg: 'Шпаргалка недоступна' });
    g.undoRequests[color] = 0;
    g.extraTurns = Math.max(g.extraTurns, 1);
    E.log(g, 'Шпаргалка: получен дополнительный ход!', 'good');
    broadcastState(s);
    return;
  }
}

server.listen(PORT, () => {
  console.log(`ChessLab: http://localhost:${PORT}  (ивенты каждые ${EVENT_INTERVAL / 1000}с, ${eventsMod.EVENTS.length} ивентов)`);
});
