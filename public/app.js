'use strict';
/* ChessLab — клиент */

const $ = (id) => document.getElementById(id);
const SERVER = String(window.CHESSLAB_SERVER || '').replace(/\/$/, '');
const API = SERVER;
/* GitHub Pages — статика: без адреса сервера играть нельзя, покажем плашку */
const NO_SERVER = !SERVER && /github\.io$/.test(location.hostname);
if (NO_SERVER) document.getElementById('serverBanner').classList.remove('hidden');
const TYPE_RU = { p: 'пешка', n: 'конь', b: 'слон', r: 'ладья', q: 'ферзь', k: 'король', '?': 'силуэт' };

const S = {
  token: localStorage.getItem('chaos_token') || null,
  user: null,
  ws: null,
  wsReady: false,
  game: null,
  you: null,
  opp: null,
  selected: null,
  legal: {},
  state: null,
  flipUser: false,
  authMode: 'login',
  queueTimer: null,
  queueStart: 0,
  boardN: 8,
  boardH: 8,
  cells: [],
  effectsSeen: new Set(),
  lastPing: 0,
  modalOpen: false,
  reconnectTries: 0,
  botLevel: localStorage.getItem('cc_botlevel') || 'normal',
  gameMode: localStorage.getItem('cc_mode') || 'classic',
  prevPromotion: null,
  oppPromoNotice: false,
  hotseat: false,
  hotseatMode: false,
  hotseatSent: false,
  modes: [],
  variant: null,
  spectator: false,
  noEvents: false,
  bvb: { white: 'hard', black: 'hard', speed: 'normal', variant: 'chess' },
};

const DIFF_NAMES = { easy: 'Новичок', normal: 'Хаос', hard: 'Ветеран', master: 'Мастер', magnus: 'Магнус' };

/* ---------------------------------------------------------------- звук */
/* Слоты звуков. Файла нет — играет синтезированный запасной вариант.
   Чтобы подставить свой звук, просто положи mp3/ogg с этим именем в public/sounds/. */
const SFX_VER = '38';
const SOUND_SRC = {
  move: 'sounds/move.mp3',
  capture: 'sounds/capture.mp3',
  check: 'sounds/check.wav',
  event: 'sounds/event.wav',
  event_boss: 'sounds/event_boss.wav',
  event_politics: 'sounds/event_politics.wav',
  event_mutation: 'sounds/event_mutation.wav',
  event_glitch: 'sounds/event_glitch.wav',
  event_meme: 'sounds/event_meme.wav',
  promote: 'sounds/promote.wav',
  win: 'sounds/win.wav',
  win1: 'sounds/win1.mp3',
  win2: 'sounds/win2.mp3',
  win3: 'sounds/win3.mp3',
  win4: 'sounds/win4.mp3',
  lose: 'sounds/lose.wav',
  lose1: 'sounds/lose1.mp3',
  lose2: 'sounds/lose2.mp3',
  lose3: 'sounds/lose3.mp3',
  double: 'sounds/double-kill.mp3',
  duel_shot: 'sounds/duel-shot.mp3',
  triple: 'sounds/triple-kill.mp3',
  nuke: 'sounds/nuke.wav',
  click: 'sounds/click.wav',
  tick: 'sounds/tick.wav',
  // техника из переделанных ивентов 1–3
  ev_bottle_fall: 'sounds/events/1-bottle-fall.mp3',
  ev_tank_drive: 'sounds/events/2-tank-drive.mp3',
  ev_tank_shot: 'sounds/events/2-tank-shot.mp3',
  ev_tank_explode: 'sounds/events/2-tank-explode.mp3',
  ev_shell_hit: 'sounds/events/2-tank-explode.mp3',
  ev_ufo: 'sounds/events/3-ufo.mp3',
  ev_ufo_abduct: 'sounds/events/3-ufo-abduct.mp3',
};

let AC = null;
const SFX = {
  enabled: localStorage.getItem('cc_sound') !== '0',
  ctx: null,
  pool: {},
  missing: {},
  volume: {
    move: 0.5, capture: 0.45, check: 0.4, event: 0.45,
    event_boss: 0.55, event_politics: 0.5, event_mutation: 0.45, event_glitch: 0.35, event_meme: 0.5,
    promote: 0.5, win: 0.5, lose: 0.5, nuke: 0.55, click: 0.3, tick: 0.35,
    win1: 0.6, win2: 0.6, win3: 0.6, win4: 0.6, lose1: 0.6, lose2: 0.6, lose3: 0.6,
    double: 0.65, triple: 0.7, duel_shot: 0.75,
    ev_bottle_fall: 0.85, ev_tank_drive: 0.32, ev_tank_shot: 0.6,
    ev_tank_explode: 0.85, ev_shell_hit: 0.5, ev_ufo: 0.45, ev_ufo_abduct: 0.7,
  },
};

function unlockAudio() {
  if (!SFX.ctx) {
    try { SFX.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { }
  }
  if (SFX.ctx && SFX.ctx.state === 'suspended') SFX.ctx.resume().catch(() => { });
  if (!AC && SFX.ctx) AC = SFX.ctx;
  if (!SFX.pool.move) {
    const a = new Audio(SOUND_SRC.move + '?v=' + SFX_VER);
    a.preload = 'auto';
    a.volume = SFX.volume.move;
    SFX.pool.move = a;
  }
}

function slot(name) {
  if (SFX.missing[name]) return null;
  let a = SFX.pool[name];
  if (!a) {
    a = new Audio(SOUND_SRC[name] + '?v=' + SFX_VER);
    a.preload = 'auto';
    a.volume = SFX.volume[name] == null ? 0.5 : SFX.volume[name];
    SFX.pool[name] = a;
  }
  return a;
}

/* true — файл реально заиграл; false — файла нет/заблокирован, играем синтез */
function playSlot(name) {
  return new Promise((resolve) => {
    if (!SFX.enabled) return resolve(false);
    const a = slot(name);
    if (!a) return resolve(false);
    try {
      const n = a.cloneNode();
      n.volume = a.volume;
      const pr = n.play();
      if (pr && pr.then) {
        pr.then(() => resolve(true)).catch((err) => {
          if (err && (err.name === 'NotSupportedError' || err.name === 'AbortError')) SFX.missing[name] = true;
          resolve(false);
        });
      } else resolve(true);
    } catch (e) {
      SFX.missing[name] = true;
      resolve(false);
    }
  });
}

/* Зацикленный звук, привязанный к объекту на доске (двигатель танка, гул НЛО).
   Живёт только пока объект в состоянии партии. */
S.amb = {};
function setAmbient(name, on, vol) {
  let a = S.amb[name];
  if (!on) {
    if (a) {
      try { a.pause(); a.currentTime = 0; } catch (e) { }
      delete S.amb[name];
    }
    return;
  }
  if (!SFX.enabled) return;
  if (!a) {
    if (!SOUND_SRC[name]) return;
    a = new Audio(SOUND_SRC[name] + '?v=' + SFX_VER);
    a.loop = true;
    a.preload = 'auto';
    a.volume = vol == null ? 0.4 : vol;
    S.amb[name] = a;
  } else if (vol != null && Math.abs(a.volume - vol) > 0.01) {
    a.volume = vol;   // плавное затухание: громкость меняем на каждом снимке состояния
  }
  if (a.paused) a.play().catch(() => { });
}
function stopAllAmbient() {
  for (const k of Object.keys(S.amb)) setAmbient(k, false);
}

function tone(freq, dur, type, vol) {
  if (!SFX.enabled || !SFX.ctx) return;
  try {
    const o = SFX.ctx.createOscillator(), g = SFX.ctx.createGain();
    o.type = type || 'sine';
    o.frequency.value = freq;
    g.gain.value = vol == null ? 0.05 : vol;
    o.connect(g); g.connect(SFX.ctx.destination);
    const t = SFX.ctx.currentTime;
    g.gain.setValueAtTime(g.gain.value, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.start(t); o.stop(t + dur + 0.02);
  } catch (e) { }
}
function beep(freq, dur, type, vol) { tone(freq, dur, type, vol); }

function playMoveSound(capture) {
  if (!SFX.enabled) return;
  unlockAudio();
  playSlot('move');
  if (capture) {
    playSlot('capture').then((ok) => { if (!ok) setTimeout(() => tone(96, 0.16, 'sawtooth', 0.05), 25); });
  }
}
function sfxCheck() {
  if (!SFX.enabled) return;
  playSlot('check').then((ok) => { if (!ok) tone(920, 0.1, 'sine', 0.035); });
}
function sfxPromote() {
  if (!SFX.enabled) return;
  playSlot('promote').then((ok) => {
    if (ok) return;
    [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.12, 'sine', 0.04), i * 80));
  });
}
function sfxNuke() { if (!SFX.enabled) return; playSlot('nuke').then((ok) => { if (!ok) tone(70, 0.9, 'sawtooth', 0.07); }); }
function sfxClick() { if (!SFX.enabled) return; playSlot('click'); }
function sfxEvent() {
  if (!SFX.enabled) return;
  unlockAudio();
  playSlot('event').then((ok) => {
    if (ok) return;
    tone(520, 0.12, 'square', 0.04);
    setTimeout(() => tone(700, 0.14, 'square', 0.035), 110);
  });
}
const WIN_SLOTS = ['win1', 'win2', 'win3', 'win4'];
const LOSE_SLOTS = ['lose1', 'lose2', 'lose3'];

function sfxEnd(win) {
  if (!SFX.enabled) return;
  unlockAudio();
  const pool = win ? WIN_SLOTS : LOSE_SLOTS;
  const name = pool[Math.floor(Math.random() * pool.length)];
  playSlot(name).then((ok) => {
    if (ok) return;
    playSlot(win ? 'win' : 'lose').then((ok2) => {
    if (ok2) return;
    tone(win ? 660 : 200, 0.3, 'sine', 0.06);
    if (win) setTimeout(() => tone(990, 0.28, 'sine', 0.05), 140);
    });
  });
}


function showKillBadge(level) {
  const holder = $('boardHolder');
  if (!holder) return;
  const el = document.createElement('div');
  el.className = 'killbadge lvl' + level;
  el.textContent = level >= 3 ? 'TRIPLE KILL' : 'DOUBLE KILL';
  holder.appendChild(el);
  setTimeout(() => el.remove(), 1400);
}

function soundForState(prev, state) {
  if (!state || !state.lastMove) return;
  const lm = state.lastMove;
  const sig = `${lm.color}|${lm.from.x},${lm.from.y}|${lm.to.x},${lm.to.y}|${state.ply}`;
  if (sig === S.lastMoveSig) return;
  const first = !S.lastMoveSig;
  S.lastMoveSig = sig;
  if (first) return;
  let captured = false;
  let diffKills = 0;
  if (prev && prev.pieces) {
    const beforeIds = new Set(prev.pieces.map(p => p.id));
    const afterIds = new Set(state.pieces.map(p => p.id));
    for (const id of beforeIds) if (!afterIds.has(id)) diffKills++;
    captured = diffKills > 0;
  }
  // жертвы считаем и по движку, и по разнице доски — так ловятся взрывы от бочек и мин
  const kills = Math.max(lm.kills || 0, diffKills);

  // серия убийств одной фигурой: 2 за короткое время — double, 3 — triple
  let streakHit = 0;
  if (captured) {
    const now = Date.now();
    const mover = (state.pieces || []).find(x => x.x === lm.to.x && x.y === lm.to.y && x.color === lm.color);
    const mid = mover ? mover.id : null;
    if (!S.killStreak || S.killStreak.id !== mid || now - S.killStreak.at > 40000) {
      S.killStreak = { id: mid, n: 1, at: now };
    } else {
      S.killStreak.n += 1;
      S.killStreak.at = now;
    }
    const n = S.killStreak.n;
    if (n === 2) streakHit = 2;
    if (n >= 3) { streakHit = 3; S.killStreak.n = 0; }
  }

  const level = Math.max(kills >= 3 ? 3 : (kills === 2 ? 2 : 0), streakHit);
  playMoveSound(captured && level < 2);
  if (level === 3) playSlot('triple');
  else if (level === 2) playSlot('double');
  if (level >= 2) showKillBadge(level);
  if (state.check && S.lastCheck !== state.check) sfxCheck();
  S.lastCheck = state.check || null;
}

/* ---------------------------------------------------------------- реплей партии */
const RP = { W: 720, H: 768, HEAD: 48, FPS: 24, SECONDS: 8 };
const RP_IMG = { pieces: {}, lava: null, ready: false };

function pushReplayFrame(state) {
  if (!state || !state.pieces) return;
  const sig = state.ply + '|' + state.pieces.length + '|' + (state.lava || []).length + '|' + (state.obstacles || []).length;
  if (sig === S.recSig) return;
  S.recSig = sig;
  if (!S.rec) S.rec = [];
  if (S.rec.length >= 1200) return;
  S.rec.push({
    W: state.W, H: state.H, ply: state.ply,
    p: state.pieces.map(q => [q.id || ('p' + q.x + q.y), q.type, q.color, q.x, q.y]),
    l: (state.lava || []).slice(),
    o: (state.obstacles || []).map(o => [o.x, o.y, o.w, o.h, o.glyph || '', o.ad || '']),
  });
}

function rpLoadImg(src) {
  return new Promise((res) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = src;
  });
}
async function rpEnsureAssets() {
  if (RP_IMG.ready) return;
  const types = ['p', 'r', 'n', 'b', 'q', 'k'];
  const jobs = [];
  for (const t of types) for (const c of ['w', 'b']) {
    const body = (typeof PIECES !== 'undefined' && PIECES[t]) || '';
    const fill = c === 'w' ? '#f8f6ef' : '#1e1d1a';
    const stroke = c === 'w' ? '#23221d' : '#ece8da';
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" fill="' + fill +
      '" stroke="' + stroke + '" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round">' + body + '</svg>';
    jobs.push(rpLoadImg('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)).then(im => { RP_IMG.pieces[t + c] = im; }));
  }
  RP_IMG.lava = await rpLoadImg('art/events/301-lava.jpg');
  RP_IMG.ads = {};
  const adMap = (window.ART && ART.ads) || {};
  for (const k in adMap) {
    jobs.push(rpLoadImg(adMap[k]).then(im => { RP_IMG.ads[k] = im; }));
  }
  await Promise.all(jobs);
  RP_IMG.ready = true;
}

function rpRoundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function rpDraw(ctx, f, prev, k, label, progress) {
  const W = RP.W, H = RP.H, HEAD = RP.HEAD;
  const cols = f.W, rows = f.H;
  const cell = Math.floor(Math.min((W - 24) / cols, (H - HEAD - 28) / rows));
  const boardW = cell * cols, boardH = cell * rows;
  const ox = Math.round((W - boardW) / 2);
  const oy = HEAD + Math.round((H - HEAD - 24 - boardH) / 2);

  ctx.fillStyle = '#141811';
  ctx.fillRect(0, 0, W, H);

  // шапка
  ctx.fillStyle = '#0d100a';
  ctx.fillRect(0, 0, W, HEAD);
  ctx.fillStyle = '#9ed36b';
  ctx.font = '900 22px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('ChessLab', ox, HEAD / 2 + 1);
  ctx.fillStyle = 'rgba(232,246,214,.55)';
  ctx.font = '700 14px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(label || '', W - ox, HEAD / 2 + 1);

  // тень под доской
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.55)';
  ctx.shadowBlur = 18;
  ctx.fillStyle = '#2a2a26';
  ctx.fillRect(ox - 4, oy - 4, boardW + 8, boardH + 8);
  ctx.restore();

  for (let x = 0; x < cols; x++) for (let y = 0; y < rows; y++) {
    ctx.fillStyle = ((x + y) % 2) ? '#ebecd0' : '#739552';
    ctx.fillRect(ox + x * cell, oy + (rows - 1 - y) * cell, cell + 0.6, cell + 0.6);
  }

  // лава
  for (const key of f.l) {
    const [x, y] = key.split(',').map(Number);
    const dx = ox + x * cell, dy = oy + (rows - 1 - y) * cell;
    if (RP_IMG.lava) ctx.drawImage(RP_IMG.lava, dx, dy, cell, cell);
    else { ctx.fillStyle = '#ff5a14'; ctx.fillRect(dx, dy, cell, cell); }
    ctx.fillStyle = 'rgba(255,90,10,.18)';
    ctx.fillRect(dx, dy, cell, cell);
  }

  // препятствия
  for (const ob of f.o) {
    const [x, y, w, h, glyph, ad] = ob;
    const dx = ox + x * cell, dy = oy + (rows - y - h) * cell;
    const dw = w * cell - 4, dh = h * cell - 4;
    ctx.save();
    const adImg = ad && RP_IMG.ads ? RP_IMG.ads[ad] : null;
    if (adImg) {
      ctx.save();
      rpRoundRect(ctx, dx + 2, dy + 2, dw, dh, 7);
      ctx.clip();
      ctx.drawImage(adImg, dx + 2, dy + 2, dw, dh);
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,214,120,.8)';
      ctx.lineWidth = 2;
      rpRoundRect(ctx, dx + 2, dy + 2, dw, dh, 7);
      ctx.stroke();
      ctx.restore();
      continue;
    }
    ctx.fillStyle = 'rgba(26,24,20,.95)';
    rpRoundRect(ctx, dx + 2, dy + 2, dw, dh, 7);
    ctx.fill();
    ctx.strokeStyle = 'rgba(240,193,91,.4)';
    ctx.lineWidth = 2;
    ctx.stroke();
    if (glyph) {
      ctx.fillStyle = 'rgba(240,193,91,.85)';
      ctx.font = Math.round(cell * 0.52) + 'px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(glyph, dx + w * cell / 2, dy + h * cell / 2 + 1);
      ctx.textAlign = 'left';
    }
    ctx.restore();
  }

  // фигуры с интерполяцией
  const prevMap = new Map();
  if (prev) for (const q of prev.p) prevMap.set(q[0], q);
  const sz = cell * 0.9;
  for (const q of f.p) {
    const id = q[0], type = q[1], color = q[2], tx = q[3], ty = q[4];
    const old = prevMap.get(id);
    const px = old ? old[3] : tx, py = old ? old[4] : ty;
    const nx = px + (tx - px) * k, ny = py + (ty - py) * k;
    const cx = ox + nx * cell + cell / 2;
    const cy = oy + (rows - 1 - ny) * cell + cell / 2;
    const img = RP_IMG.pieces[type + color];
    if (!img) continue;
    ctx.globalAlpha = old ? 1 : Math.max(0, Math.min(1, k * 1.4));
    ctx.drawImage(img, cx - sz / 2, cy - sz / 2, sz, sz);
    ctx.globalAlpha = 1;
  }

  // прогресс
  ctx.fillStyle = 'rgba(255,255,255,.07)';
  ctx.fillRect(ox, H - 14, boardW, 5);
  ctx.fillStyle = '#9ed36b';
  ctx.fillRect(ox, H - 14, boardW * Math.max(0, Math.min(1, progress || 0)), 5);
}

async function buildReplay(resultText) {
  const frames = (S.rec || []).slice();
  if (frames.length < 2) return null;
  if (typeof MediaRecorder === 'undefined') return null;
  await rpEnsureAssets();
  const cv = document.createElement('canvas');
  cv.width = RP.W; cv.height = RP.H;
  const ctx = cv.getContext('2d');
  const stream = cv.captureStream(RP.FPS);
  let mime = 'video/webm';
  try { if (MediaRecorder.isTypeSupported('video/webm;codecs=vp9')) mime = 'video/webm;codecs=vp9'; } catch (e) { }
  let rec;
  try { rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4000000 }); } catch (e) { return null; }
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  const finished = new Promise((res) => { rec.onstop = () => res(new Blob(chunks, { type: 'video/webm' })); });
  rec.start();

  const total = Math.round(RP.FPS * RP.SECONDS);
  const hold = Math.round(RP.FPS * 1.2);
  for (let i = 0; i < total; i++) {
    const pos = (i / Math.max(1, total - 1)) * (frames.length - 1);
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const f = frames[idx];
    const prev = idx > 0 ? frames[idx - 1] : null;
    const label = 'ход ' + (f.ply || idx + 1);
    rpDraw(ctx, f, prev, Math.min(1, frac * 1.6), label, i / Math.max(1, total - 1));
    await new Promise(r => setTimeout(r, 1000 / RP.FPS));
  }
  // финальный кадр с результатом
  const last = frames[frames.length - 1];
  for (let i = 0; i < hold; i++) {
    rpDraw(ctx, last, null, 1, resultText || 'конец партии', 1);
    if (resultText && i > 4) {
      ctx.fillStyle = 'rgba(8,10,6,.72)';
      ctx.fillRect(0, RP.H / 2 - 70, RP.W, 140);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#9ed36b';
      ctx.font = '900 34px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(resultText, RP.W / 2, RP.H / 2 + 2);
      ctx.textAlign = 'left';
    }
    await new Promise(r => setTimeout(r, 1000 / RP.FPS));
  }
  rec.stop();
  return await finished;
}

function attachReplayButton(root, resultText) {
  const actions = root && root.querySelector('.modal-actions');
  if (!actions || (S.rec || []).length < 2) return;
  const a = document.createElement('a');
  a.className = 'btn ghost small';
  a.textContent = 'Рендер видео…';
  a.style.pointerEvents = 'none';
  a.style.opacity = '.7';
  actions.appendChild(a);
  buildReplay(resultText).then((blob) => {
    if (!blob) { a.remove(); return; }
    a.href = URL.createObjectURL(blob);
    a.download = 'chaos-chess-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.webm';
    a.textContent = '⬇ Скачать видео';
    a.style.pointerEvents = '';
    a.style.opacity = '';
  }).catch(() => a.remove());
}

/* превью кадра — для проверки вида в консоли */
window.__replayPreview = async (i) => {
  await rpEnsureAssets();
  const frames = S.rec || [];
  if (!frames.length) return 'нет кадров';
  const idx = Math.min(frames.length - 1, i == null ? Math.floor(frames.length / 2) : i);
  const cv = document.createElement('canvas');
  cv.width = RP.W; cv.height = RP.H;
  cv.style.cssText = 'position:fixed;left:0;top:0;z-index:9999;width:520px';
  rpDraw(cv.getContext('2d'), frames[idx], idx > 0 ? frames[idx - 1] : null, 1, 'ход ' + (frames[idx].ply || idx + 1), 0.5);
  document.body.appendChild(cv);
  return 'ok';
};

/* ---------------------------------------------------------------- тест ивентов (партия с ботом) */
function updateEvTest() {
  const box = $('evTest');
  if (!box) return;
  const showIt = !!S.botGame && !S.hotseat && !S.noEvents && !S.spectator;
  box.classList.toggle('hidden', !showIt);
  if (!showIt) return;
  if (!ALL_EVENTS.length) {
    loadEvents().then(() => { const s2 = $('evTestSel'); if (s2) s2.dataset.filled = ''; updateEvTest(); });
    return;
  }
  const sel = $('evTestSel');
  if (sel.dataset.filled === '1') return;
  sel.dataset.filled = '1';
  buildEvTestOptions();
}

function evTestLabel(e) {
  return '#' + e.n + ' · ' + e.name + (e.reworked ? ' ✓' : '');
}
function buildEvTestOptions() {
  const sel = $('evTestSel');
  if (!sel) return;
  if (!ALL_EVENTS.length) return;
  const f = S.evTestFilter || 0;
  if (f === 'rw') {
    const list = ALL_EVENTS.filter(e => e.reworked);
    sel.innerHTML = list.length
      ? list.map(e => '<option value="' + e.n + '">' + evTestLabel(e) + '</option>').join('')
      : '<option value="">переделанных нет</option>';
    return;
  }
  const blocks = { 1: 'Боссы', 2: 'Политика', 3: 'Мутации', 4: 'Интерфейс', 5: 'Угар' };
  const range = f ? [Number(f)] : [1, 2, 3, 4, 5];
  let html = '';
  for (const b of range) {
    const list = ALL_EVENTS.filter(x => x.block === b);
    if (!list.length) continue;
    html += '<optgroup label="' + blocks[b] + '">';
    for (const e of list) html += '<option value="' + e.n + '">' + evTestLabel(e) + '</option>';
    html += '</optgroup>';
  }
  sel.innerHTML = html;
}
document.querySelectorAll('#evTestChips .chip').forEach(chip => {
  chip.addEventListener('click', () => {
    document.querySelectorAll('#evTestChips .chip').forEach(c => c.classList.remove('active'));
    chip.classList.add('active');
    const f = chip.dataset.f;
    S.evTestFilter = (f === 'rw') ? 'rw' : Number(f);
    buildEvTestOptions();
    sfxClick();
  });
});
$('evTestHead').addEventListener('click', () => {
  const body = $('evTestBody');
  body.classList.toggle('collapsed');
  $('evTestToggle').textContent = body.classList.contains('collapsed') ? '+' : '−';
});
$('evTestFire').addEventListener('click', () => {
  const n = Number($('evTestSel').value);
  if (!n) return;
  wsSend({ t: 'debugEvent', n });
  sfxClick();
});
$('evTestRand').addEventListener('click', () => {
  wsSend({ t: 'debugEvent', n: 'random' });
  sfxClick();
});

/* ---------------------------------------------------------------- язык */
function bootI18n() {
  if (!window.I18N) return;
  const sel = $('langSel');
  if (sel) {
    sel.innerHTML = LANGS.map(([code, name]) => '<option value="' + code + '">' + name + '</option>').join('');
    sel.value = I18N.lang;
    sel.addEventListener('change', () => I18N.apply(sel.value));
  }
  I18N.localizeDom();
  const mo = new MutationObserver((muts) => {
    if (I18N.lang === 'ru') return;
    for (const m of muts) {
      for (const n of m.addedNodes) {
        if (n.nodeType === 1) I18N.localizeDom(n);
        else if (n.nodeType === 3 && n.parentElement) I18N.localizeNode(n);
      }
    }
  });
  mo.observe(document.body, { childList: true, subtree: true });
}
bootI18n();

/* ---------------------------------------------------------------- утилиты */
function toast(text, kind) {
  const el = document.createElement('div');
  el.className = 'toast ' + (kind || '');
  el.textContent = text;
  $('toasts').appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = '.4s'; setTimeout(() => el.remove(), 400); }, 4600);
}
function show(el) { el.classList.remove('hidden'); }
function hide(el) { el.classList.add('hidden'); }
function fmtTime(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}
async function api(path, opts) {
  const res = await fetch(API + path, Object.assign({
    headers: { 'Content-Type': 'application/json', ...(S.token ? { Authorization: 'Bearer ' + S.token } : {}) },
  }, opts || {}));
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || ('Ошибка ' + res.status));
  return data;
}
function saveSession(token, user) {
  S.token = token; S.user = user;
  localStorage.setItem('chaos_token', token);
  applyUser(user);
}
function applyUser(u) {
  if (u && u.streak != null && $('statStreak')) $('statStreak').textContent = u.streak;
  S.user = u;
  if (!u) { hide($('userBox')); return; }
  if (u.guest) {
    show($('userBox'));
    $('userName').textContent = 'Гость';
    $('userRating').style.display = 'none';
    $('logoutBtn').style.display = 'none';
    return;
  }
  $('userRating').style.display = '';
  $('logoutBtn').style.display = '';
  show($('userBox'));
  $('userName').textContent = u.name;
  setAvatar($('userAvatar'), u);
  $('userRating').textContent = Math.round(u.rating || 0);
  refreshModeStats();
  if (!$('homeScreen').classList.contains('hidden')) renderModeGrid();
}
function refreshMe() {
  if (!S.token) return;
  api('/api/me').then(d => applyUser(d.user)).catch(() => { });
}
function setAvatar(el, user) {
  const img = user && user.avatar;
  el.classList.toggle('has-img', !!img);
  el.style.backgroundImage = img ? 'url("' + img + '")' : '';
  el.textContent = img ? '' : (((user && user.name) || '?')[0] || '?').toUpperCase();
}
function ratingIn(user, id) { return (user && user.ratings && user.ratings[id]) ? user.ratings[id].rating : 0; }
/* статистика в панели режима — по текущему режиму, не общая */
function refreshModeStats() {
  const u = S.user;
  if (!u || !$('statRating')) return;
  const st = (S.variant && u.ratings && u.ratings[S.variant]) || null;
  $('statRating').textContent = st ? Math.round(st.rating) : 0;
  $('statWins').textContent = st ? st.wins : 0;
  $('statLosses').textContent = st ? st.losses : 0;
  $('statGames').textContent = st ? st.games : 0;
}

/* ---------------------------------------------------------------- авторизация */
document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    S.authMode = tab.dataset.auth;
    $('authSubmit').textContent = S.authMode === 'login' ? 'Войти и играть' : 'Создать аккаунт';
  });
});
$('authForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('authError').textContent = '';
  const name = $('authName').value.trim();
  const pass = $('authPass').value;
  try {
    const data = await api('/api/' + (S.authMode === 'login' ? 'login' : 'register'), {
      method: 'POST',
      body: JSON.stringify({ name, pass }),
    });
    saveSession(data.token, data.user);
    enterLobby();
  } catch (err) {
    $('authError').textContent = err.message;
  }
});
$('logoutBtn').addEventListener('click', () => {
  localStorage.removeItem('chaos_token');
  S.token = null; S.user = null;
  if (S.ws) { try { S.ws.close(); } catch (e) { } S.ws = null; }
  applyUser(null);
  hide($('lobbyScreen')); hide($('homeScreen')); hide($('gameScreen')); show($('authScreen'));
  S.variant = null;
});

/* ---------------------------------------------------------------- экраны */
async function enterLobby() {
  hide($('authScreen')); hide($('gameScreen')); hide($('lobbyScreen'));
  S.hotseat = false;
  S.hotseatMode = false;
  S.hotseatSent = false;
  S.spectator = false;
  if (S.ws) { try { S.ws.close(); } catch (e) { } S.ws = null; S.wsReady = false; }
  loadEvents();
  updateLive();
  connectWS();
  await loadModes();
  showHome();
}
$('brandLink').addEventListener('click', (e) => {
  e.preventDefault();
  if (!S.user) return;
  showHome();
});

/* Убирает с экрана всё, что рисуется поверх доски: панели дуэлей, КНБ, баннер ивента.
   Панель дуэли королей пряталась по таймеру только на новых сообщениях состояния —
   после конца партии их нет, и «ТЫ ВЫСТРЕЛИЛ» с полоской висело в лобби. */
function clearGameOverlays() {
  S.rescue = null; S.rescueOpen = false;
  for (const id of ['kduelPanel', 'duelPanel', 'rpsPanel', 'rescuePanel']) {
    const el = $(id);
    if (el) hide(el);
  }
  const banner = $('eventBanner');
  if (banner) banner.classList.remove('show');
  clearTimeout(S.bannerTimer);
  const kb = $('kduelBtn');
  if (kb) { kb.disabled = true; kb.textContent = 'СТРЕЛЯТЬ'; }
  S.kduelKey = null; S.kduelPhase = null; S.kduelOpen = false; S.kduelSent = false; S.kduelHideAt = 0;
  S.duelKey = null; S.duelPhase = null; S.duelHideAt = 0;
  S.rpsOpen = false; S.rpsKey = null; S.rpsSent = false;
  stopDuelMusic();
  stopAllAmbient();
  stopMotion();
  S.fxSeen = null;
  S.lastFxAt = 0;
}

/* общая уборка при выходе с экрана партии */
function leaveGameScreen() {
  hide($('gameScreen'));
  clearGameOverlays();
  S.game = null; S.state = null; S.selected = null;
  S.hotseat = false;
  S.botGame = false;
  S.spectator = false;
  S.noEvents = false;
  document.body.classList.remove('spectating', 'no-events');
  $('resignBtn').textContent = 'Сдаться';
  updateEvTest();
}
/* после партии возвращаемся на страницу того режима, где играли */
function showLobby() {
  leaveGameScreen();
  if (S.variant && modeById(S.variant)) openMode(S.variant); else showHome();
}

/* ---------------------------------------------------------------- режимы: главная и страница режима */
function modeById(id) { return S.modes.find(m => m.id === id) || null; }
async function loadModes() {
  if (S.modes.length) return;
  try { const d = await api('/api/modes'); S.modes = d.modes; S.eventMs = d.eventMs; } catch (e) { }
}
const BLOCK_SHORT = { 1: 'боссы', 2: 'политика', 3: 'мутации', 4: 'интерфейс', 5: 'угар' };
/* перевод фрагмента из JS (для строк, которые склеиваются в коде) */
const L = (s) => (window.I18N && I18N.lang !== 'ru' ? I18N.t(s) : s);
function modeEventsTag(m) {
  if (!m.events) return { text: L('без ивентов'), cls: 'good' };
  const sec = Math.round(((S.eventMs || 25000) * (m.events.slow || 1)) / 1000);
  const pack = m.events.blocks ? m.events.blocks.map(b => L(BLOCK_SHORT[b])).join(' + ') : L('все 301');
  return { text: L('ивент / {n} с').replace('{n}', sec) + ' · ' + pack, cls: 'hot' };
}
function chaosMeter(m) {
  if (m.spectate) return '';
  const on = Math.min(4, m.level || 0);
  let h = '<span class="chaos-meter' + (on >= 3 ? ' hot' : '') + '" title="Уровень хаоса">';
  for (let i = 0; i < 4; i++) h += '<i' + (i < on ? ' class="on"' : '') + '></i>';
  return h + '</span>';
}
function renderModeGrid() {
  const grid = $('modeGrid');
  if (!grid) return;
  grid.innerHTML = '';
  for (const m of S.modes) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'mode-card';
    const et = modeEventsTag(m);
    const st = S.user && S.user.ratings && S.user.ratings[m.id];
    let right = '';
    if (!m.rated) right = '<span class="tag gold">без рейтинга</span>';
    else right = st && st.games ? '<span class="mc-rating">' + L('Эло') + ' ' + Math.round(st.rating) + '</span>' : '<span class="tag">не играл</span>';
    card.innerHTML = '<div class="mc-top"><div class="mc-ico"></div><h3></h3></div><p></p>' +
      '<div class="mc-foot">' + chaosMeter(m) + '<span class="tag ' + et.cls + '"></span>' + right + '</div>';
    card.querySelector('.mc-ico').textContent = m.icon;
    card.querySelector('h3').textContent = m.name;
    card.querySelector('p').textContent = m.desc;
    card.querySelector('.tag').textContent = m.spectate ? L('смотреть') : et.text;
    if (m.spectate) card.querySelector('.tag').className = 'tag good';
    card.addEventListener('click', () => { sfxClick(); openMode(m.id); window.scrollTo(0, 0); });
    grid.appendChild(card);
  }
}
function showHome() {
  leaveGameScreen();
  S.variant = null;
  hide($('lobbyScreen')); hide($('authScreen')); show($('homeScreen'));
  renderModeGrid();
  updateLive();
}
function openMode(id) {
  const m = modeById(id);
  if (!m) return showHome();
  S.variant = id;
  S.gameMode = m.rule;
  localStorage.setItem('cc_variant', id);
  hide($('homeScreen')); hide($('authScreen')); hide($('gameScreen')); show($('lobbyScreen'));
  $('modeIco').textContent = m.icon;
  $('modeName').textContent = m.name;
  $('modeDesc').textContent = m.desc;
  const et = modeEventsTag(m);
  $('modeBadges').innerHTML = '';
  const addTag = (t, c) => { const s = document.createElement('span'); s.className = 'tag ' + (c || ''); s.textContent = t; $('modeBadges').appendChild(s); };
  addTag(L(m.rule === 'kill' ? 'король — обычная фигура' : 'шах и мат'), '');
  addTag(m.spectate ? L('зрелище') : et.text, m.spectate ? 'good' : et.cls);
  addTag(L(m.rated ? 'свой рейтинг Эло' : 'без рейтинга'), m.rated ? 'good' : 'gold');
  const spec = !!m.spectate;
  $('playPanel').classList.toggle('hidden', spec);
  $('lbPanel').classList.toggle('hidden', spec);
  $('bvbPanel').classList.toggle('hidden', !spec);
  $('eventsPanel').classList.toggle('hidden', spec || !m.events);
  $('rulesEvents').classList.toggle('hidden', !m.events);
  $('rulesCrazy').classList.toggle('hidden', !m.events);
  $('rulesPanel').classList.toggle('hidden', spec);
  $('rulesMain').innerHTML = m.rule === 'kill'
    ? '<b>' + L('Убить короля.') + '</b> <span>' + L('Король — обычная фигура: шахов и мата нет, выигрывает тот, кто съест короля соперника.') + '</span>'
    : '<b>' + L('Шах и мат.') + '</b> <span>' + L('Классические правила: короля не съесть, партия кончается матом, патом или сдачей.') + '</span>';
  if (m.events) {
    $('evSecs').textContent = Math.round(((S.eventMs || 25000) * (m.events.slow || 1)) / 1000);
    const n = ALL_EVENTS.length ? ALL_EVENTS.filter(e => !m.events.blocks || m.events.blocks.includes(e.block)).length : '';
    $('evFrom').textContent = n || '…';
  }
  refreshModeStats();
  if (spec) buildBvbVariants();
  else loadLeaderboard();
  loadEvents().then(() => { if (S.variant === id) renderEvents(); });
  renderEvents();
  updateEvTest();
}
$('modeBack').addEventListener('click', () => { sfxClick(); showHome(); });

/* ---------------------------------------------------------------- бот против бота */
function buildBvbVariants() {
  const box = $('bvbVariant');
  box.innerHTML = '';
  for (const m of S.modes) {
    if (m.spectate) continue;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'chip' + (S.bvb.variant === m.id ? ' active' : '');
    b.dataset.v = m.id;
    const ic = document.createElement('span'); ic.textContent = m.icon + ' ';
    const nm = document.createElement('span'); nm.textContent = m.name;
    b.appendChild(ic); b.appendChild(nm);
    b.addEventListener('click', () => { S.bvb.variant = m.id; buildBvbVariants(); sfxClick(); });
    box.appendChild(b);
  }
  for (const [id, key] of [['bvbWhite', 'white'], ['bvbBlack', 'black']]) {
    document.querySelectorAll('#' + id + ' .chip').forEach(c => c.classList.toggle('active', c.dataset.diff === S.bvb[key]));
  }
  document.querySelectorAll('#bvbSpeed .chip').forEach(c => c.classList.toggle('active', c.dataset.speed === S.bvb.speed));
}
for (const [id, key] of [['bvbWhite', 'white'], ['bvbBlack', 'black']]) {
  document.querySelectorAll('#' + id + ' .chip').forEach(c => c.addEventListener('click', () => { S.bvb[key] = c.dataset.diff; buildBvbVariants(); sfxClick(); }));
}
document.querySelectorAll('#bvbSpeed .chip').forEach(c => c.addEventListener('click', () => { S.bvb.speed = c.dataset.speed; buildBvbVariants(); sfxClick(); }));
function startBvb() {
  if (!S.wsReady) return toast('Нет соединения с сервером', 'warn');
  wsSend({ t: 'botvbot', white: S.bvb.white, black: S.bvb.black, speed: S.bvb.speed, variant: S.bvb.variant });
}
$('bvbStart').addEventListener('click', startBvb);

/* ---------------------------------------------------------------- профиль */
function fmtDate(ts) { try { return new Date(ts).toLocaleDateString('ru-RU'); } catch (e) { return ''; } }
function escHtml(t) { return String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
async function openProfile(name) {
  if (S.user && S.user.guest) return;
  const mine = !!S.user && (!name || name === S.user.name);
  let u = S.user;
  try {
    u = mine ? (await api('/api/me')).user : (await api('/api/user?name=' + encodeURIComponent(name))).user;
    if (mine) { S.user = u; applyUser(u); }
  } catch (e) { if (!u) return toast(e.message, 'warn'); }
  await loadModes();
  const rated = S.modes.filter(m => m.rated);
  let bestId = null, best = -1;
  for (const m of rated) { const st = u.ratings && u.ratings[m.id]; if (st && st.games > 0 && st.rating >= best) { best = st.rating; bestId = m.id; } }
  const rows = rated.map(m => {
    const st = (u.ratings && u.ratings[m.id]) || { rating: 0, wins: 0, losses: 0, draws: 0, games: 0 };
    const played = st.games > 0;
    return '<tr class="' + (m.id === bestId ? 'best' : '') + '"><td><span>' + m.icon + '</span> <span>' + escHtml(m.name) + '</span>' + (m.id === bestId ? ' <span>★</span>' : '') + '</td>' +
      '<td class="r">' + (played ? Math.round(st.rating) : '—') + '</td><td>' + (played ? st.wins : '—') + '</td><td>' + (played ? st.losses : '—') +
      '</td><td>' + (played ? st.draws : '—') + '</td><td>' + st.games + '</td></tr>';
  }).join('');
  const bestMode = bestId ? modeById(bestId) : null;
  openModal('profile', `
    <div class="pf-top">
      <div class="pf-avatar" id="pfAvatar"></div>
      <div style="flex:1;min-width:0">
        <div class="pf-name">${escHtml(u.name)}</div>
        <div class="pf-sub">${bestMode ? '<span>' + L('Лучший рейтинг') + '</span>: <b style="color:#c8e8a5">' + Math.round(best) + '</b> · <span>' + escHtml(bestMode.name) + '</span>' : '<span>Рейтинговых партий ещё нет</span>'}</div>
        <div class="pf-sub">${escHtml(L('В ChessLab с {d}').replace('{d}', fmtDate(u.createdAt)))}${u.streak ? ' · 🔥 ' + escHtml(L('серия')) + ' ' + u.streak : ''}</div>
        ${mine ? '<div class="pf-actions"><button class="btn ghost small" id="pfPick" type="button"><span>📷</span> <span>Сменить фото</span></button><button class="btn ghost small" id="pfDel" type="button">Убрать</button></div>' : ''}
      </div>
    </div>
    ${mine
      ? '<textarea id="pfBio" maxlength="200" placeholder="' + escHtml(L('Описание профиля (до 200 символов)')) + '">' + escHtml(u.bio || '') + '</textarea><div class="pf-err" id="pfErr"></div>'
      : '<div class="pf-bio">' + (u.bio ? escHtml(u.bio) : '<span class="muted">Описание не заполнено</span>') + '</div>'}
    <div class="pf-h">Рейтинговые партии по режимам</div>
    <table class="pf-table"><tr><th>Режим</th><th>Эло</th><th>Побед</th><th>Поражений</th><th>Ничьих</th><th>Игр</th></tr>${rows}</table>
    <p class="muted small" style="margin:10px 0 0">Партии с ботом и бот-vs-бот в рейтинг не идут.</p>
    <input type="file" id="pfFile" accept="image/png,image/jpeg,image/webp" style="display:none">
    <div class="modal-actions">
      <button class="btn ghost" id="pfClose" type="button">Закрыть</button>
      ${mine ? '<button class="btn primary" id="pfSave" type="button">Сохранить</button>' : ''}
    </div>`);
  setAvatar($('pfAvatar'), u);
  $('pfClose').onclick = () => closeModal();
  if (!mine) return;
  const setErr = (t) => { $('pfErr').textContent = t || ''; };
  $('pfPick').onclick = () => $('pfFile').click();
  $('pfFile').onchange = async () => {
    const f = $('pfFile').files[0];
    if (!f) return;
    try {
      const data = await resizeAvatar(f);
      const r = await api('/api/profile', { method: 'POST', body: JSON.stringify({ avatar: data }) });
      S.user = r.user; applyUser(r.user); setAvatar($('pfAvatar'), r.user); setErr('');
    } catch (e) { setErr(e.message || 'Не удалось загрузить фото'); }
  };
  $('pfDel').onclick = async () => {
    try {
      const r = await api('/api/profile', { method: 'POST', body: JSON.stringify({ avatar: '' }) });
      S.user = r.user; applyUser(r.user); setAvatar($('pfAvatar'), r.user);
    } catch (e) { setErr(e.message); }
  };
  $('pfSave').onclick = async () => {
    try {
      const r = await api('/api/profile', { method: 'POST', body: JSON.stringify({ bio: $('pfBio').value }) });
      S.user = r.user; applyUser(r.user); toast('Профиль сохранён', 'good'); closeModal();
    } catch (e) { setErr(e.message); }
  };
}
/* квадратная обрезка по центру → 160×160 jpeg, чтобы в БД лежало ~10–20 КБ */
function resizeAvatar(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const N = 160, side = Math.min(img.width, img.height);
      const c = document.createElement('canvas'); c.width = c.height = N;
      c.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, N, N);
      let q = 0.85, data = c.toDataURL('image/jpeg', q);
      while (data.length > 100000 && q > 0.3) { q -= 0.15; data = c.toDataURL('image/jpeg', q); }
      resolve(data);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Не удалось прочитать картинку')); };
    img.src = url;
  });
}
$('profileBtn').addEventListener('click', () => { sfxClick(); openProfile(); });

/* ---------------------------------------------------------------- лобби */
let leaderboardBy = 'rating';
async function loadLeaderboard() {
  try {
    const data = await api('/api/leaderboard?by=' + leaderboardBy + (S.variant ? '&mode=' + encodeURIComponent(S.variant) : ''));
    const box = $('lbList');
    box.innerHTML = '';
    const list = data.top.filter(u => leaderboardBy !== 'streak' || (u.streak || 0) > 0);
    if (!list.length) {
      box.innerHTML = '<p class="muted pad">' + (leaderboardBy === 'streak' ? 'Серий пока ни у кого. Сыграй партию.' : 'В этом режиме пока никто не играл. Будь первым.') + '</p>';
      return;
    }
    list.forEach((u, i) => {
      const row = document.createElement('div');
      row.className = 'lb-row click' + (S.user && u.id === S.user.id ? ' me' : '');
      row.title = L('Открыть профиль');
      row.addEventListener('click', () => openProfile(u.name));
      const rank = document.createElement('div'); rank.className = 'lb-rank'; rank.textContent = '#' + (i + 1);
      const name = document.createElement('div'); name.className = 'lb-name'; name.textContent = u.name;
      const val = document.createElement('div');
      if (leaderboardBy === 'streak') {
        val.className = 'lb-streak';
        val.textContent = '🔥 ' + (u.streak || 0);
        val.title = 'лучшая серия: ' + (u.streakBest || 0);
      } else {
        val.className = 'lb-rating';
        val.textContent = Math.round(u.rating);
      }
      row.append(rank, name, val);
      box.appendChild(row);
    });
  } catch (err) { /* offline */ }
}
document.querySelectorAll('#lbTabs .chip').forEach(chip => {
  chip.addEventListener('click', () => {
    document.querySelectorAll('#lbTabs .chip').forEach(c => c.classList.remove('active'));
    chip.classList.add('active');
    leaderboardBy = chip.dataset.lb;
    loadLeaderboard();
    sfxClick();
  });
});
$('refreshLb').addEventListener('click', loadLeaderboard);

let ALL_EVENTS = [];
let eventFilters = new Set();   // пусто = все; можно комбинировать: 'rw' + номера блоков
async function loadEvents() {
  if (ALL_EVENTS.length) return;
  try {
    const data = await api('/api/events');
    ALL_EVENTS = data.events;
    renderEvents();
  } catch (e) { }
}
function renderEvents() {
  const box = $('eventsList');
  box.innerHTML = '';
  const set = eventFilters;
  const vm = S.variant ? modeById(S.variant) : null;
  const vb = vm && vm.events ? vm.events.blocks : null;      // null = все ивенты
  const base = vb ? ALL_EVENTS.filter(e => vb.includes(e.block)) : ALL_EVENTS;
  const list = (set.size === 0 || vb) ? base : base.filter(e =>
    (set.has('rw') && e.reworked) || set.has(e.block));
  $('eventFilters').classList.toggle('hidden', !!vb);
  if (vm) {
    $('evTitle').textContent = eventsLabel(base.length);
    $('evFrom').textContent = base.length;
  }
  for (const e of list) {
    const div = document.createElement('div');
    div.className = 'event-item';
    const art = eventArt(e.n);
    if (art && art.img) {
      const im = document.createElement('img');
      im.className = 'ethumb';
      im.src = art.img;
      im.alt = '';
      im.onerror = () => { im.remove(); div.classList.add('noimg'); };
      div.appendChild(im);
    } else {
      div.classList.add('noimg');
    }
    const text = document.createElement('div');
    text.className = 'etext';
    const num = document.createElement('span'); num.className = 'en'; num.textContent = '#' + e.n;
    const name = document.createElement('span'); name.className = 'ename'; name.textContent = e.name;
    if (e.reworked) {
      const rw = document.createElement('span');
      rw.className = 'erw';
      rw.textContent = '✓';
      rw.title = 'Переделанный ивент';
      name.appendChild(rw);
    }
    const desc = document.createElement('div'); desc.className = 'edesc'; desc.textContent = e.desc;
    text.append(num, name, desc);
    div.appendChild(text);
    box.appendChild(div);
  }
}
function syncEventChips() {
  document.querySelectorAll('#eventFilters .chip').forEach(c => {
    const f = c.dataset.block;
    const key = f === 'rw' ? 'rw' : Number(f);
    const on = f === '0' ? eventFilters.size === 0 : eventFilters.has(key);
    c.classList.toggle('active', on);
  });
}
document.querySelectorAll('#eventFilters .chip').forEach(chip => {
  chip.addEventListener('click', () => {
    const f = chip.dataset.block;
    if (f === '0') {
      eventFilters.clear();
    } else {
      const key = f === 'rw' ? 'rw' : Number(f);
      if (eventFilters.has(key)) eventFilters.delete(key);
      else eventFilters.add(key);
    }
    syncEventChips();
    renderEvents();
    sfxClick();
  });
});

function pluralRu(n, one, few, many) {
  const n10 = n % 10, n100 = n % 100;
  if (n10 === 1 && n100 !== 11) return one;
  if (n10 >= 2 && n10 <= 4 && (n100 < 10 || n100 >= 20)) return few;
  return many;
}
function eventsLabel(n) {
  return n + ' ' + pluralRu(n, 'ивент', 'ивента', 'ивентов');
}

async function updateLive() {
  try {
    const s = await api('/api/stats');
    $('liveCount').textContent = s.users;
    const label = eventsLabel(s.events);
    if ($('eventsPill')) $('eventsPill').textContent = label;
    if ($('evHero')) $('evHero').textContent = label;
    if ($('evPoints')) $('evPoints').textContent = label;
    if ($('homeEvents')) $('homeEvents').textContent = s.events;
    if ($('homeUsers')) $('homeUsers').textContent = s.users;
    if (!S.variant) {
      if ($('evTitle')) $('evTitle').textContent = label;
      if ($('evFrom')) $('evFrom').textContent = s.events;
      if ($('evSecs') && s.eventMs) $('evSecs').textContent = Math.round(s.eventMs / 1000);
    }
  } catch (e) { }
}
updateLive();
setInterval(() => { if (!$('lobbyScreen').classList.contains('hidden') || !$('homeScreen').classList.contains('hidden')) updateLive(); }, 15000);

/* ---------------------------------------------------------------- матчмейкинг */
$('playBtn').addEventListener('click', () => {
  if (!S.wsReady) return toast('Нет соединения с сервером', 'warn');
  wsSend({ t: 'queue', level: S.botLevel, variant: S.variant || 'chaos' });
  show($('searching'));
  hide($('playBtn'));
  S.queueStart = Date.now();
  clearInterval(S.queueTimer);
  S.queueTimer = setInterval(() => {
    $('searchTime').textContent = fmtTime(Date.now() - S.queueStart);
  }, 500);
});
$('cancelBtn').addEventListener('click', () => {
  wsSend({ t: 'cancel' });
  stopSearching();
});
function stopSearching() {
  clearInterval(S.queueTimer);
  hide($('searching'));
  show($('playBtn'));
}
function startHotseat() {
  S.hotseatMode = true;
  S.hotseatSent = false;
  if (S.wsReady) {
    S.hotseatSent = true;
    wsSend({ t: 'hotseat', variant: S.variant || 'chaos' });
  } else {
    connectWS();
  }
}
$('authHotseat').addEventListener('click', startHotseat);
$('hotseatBtn').addEventListener('click', startHotseat);

$('botBtn').addEventListener('click', () => {
  if (!S.wsReady) return toast('Нет соединения с сервером', 'warn');
  wsSend({ t: 'bot', level: S.botLevel, variant: S.variant || 'chaos' });
});

function botBtnText() {
  const name = DIFF_NAMES[S.botLevel] || '';
  const tr = (window.I18N && I18N.lang !== 'ru')
    ? [I18N.t('Играть с ботом'), I18N.t(name), I18N.t('(без рейтинга)')]
    : ['Играть с ботом', name, '(без рейтинга)'];
  return tr[0] + ' · ' + tr[1] + ' ' + tr[2];
}
function applyBotLevel() {
  document.querySelectorAll('#diffRow .chip').forEach(c => c.classList.toggle('active', c.dataset.diff === S.botLevel));
  const btn = $('botBtn');
  if (btn) btn.textContent = botBtnText();
}
function applyGameMode() {
  document.querySelectorAll('.mode-row .chip').forEach(c => {
    c.classList.toggle('active', c.dataset.mode === S.gameMode);
  });
}
document.querySelectorAll('.mode-row .chip').forEach(chip => {
  chip.addEventListener('click', () => {
    S.gameMode = chip.dataset.mode === 'kill' ? 'kill' : 'classic';
    localStorage.setItem('cc_mode', S.gameMode);
    applyGameMode();
    sfxClick();
  });
});
applyGameMode();

document.querySelectorAll('#diffRow .chip').forEach(chip => {
  chip.addEventListener('click', () => {
    S.botLevel = chip.dataset.diff;
    localStorage.setItem('cc_botlevel', S.botLevel);
    applyBotLevel();
    sfxClick();
  });
});
applyBotLevel();

/* ---------------------------------------------------------------- WebSocket */
function wsSend(obj) {
  if (S.ws && S.ws.readyState === 1) S.ws.send(JSON.stringify(obj));
}
function connectWS() {
  if (!S.token && !S.hotseatMode) return;
  if (S.ws && (S.ws.readyState === 0 || S.ws.readyState === 1)) return;
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsBase = SERVER ? SERVER.replace(/^http/, 'ws') : `${proto}//${location.host}`;
  const url = S.token
    ? `${wsBase}/ws?token=${encodeURIComponent(S.token)}`
    : `${wsBase}/ws?mode=hotseat`;
  const ws = new WebSocket(url);
  S.ws = ws;
  ws.onopen = () => {
    S.wsReady = true; S.reconnectTries = 0;
    if (S.hotseatMode && !S.hotseatSent) { S.hotseatSent = true; wsSend({ t: 'hotseat', variant: S.variant || 'chaos' }); }
  };
  ws.onclose = () => {
    S.wsReady = false;
    S.ws = null;
    if (!S.token && !S.hotseatMode) return;
    S.reconnectTries++;
    setTimeout(connectWS, Math.min(8000, 700 * S.reconnectTries));
  };
  ws.onerror = () => { };
  ws.onmessage = (ev) => {
    let m;
    try { m = JSON.parse(ev.data); } catch (e) { return; }
    onMessage(m);
  };
}

function onMessage(m) {
  switch (m.t) {
    case 'hello':
      applyUser(m.user);
      loadLeaderboard();
      break;
    case 'authFail':
      toast('Сессия устарела, войди заново', 'warn');
      localStorage.removeItem('chaos_token');
      S.token = null;
      show($('authScreen'));
      break;
    case 'queued':
      $('queueInfo').textContent = 'В очереди: ' + m.pos;
      break;
    case 'queueLeft':
      $('queueInfo').textContent = 'Соперник подбирается по рейтингу';
      break;
    case 'matched':
      S.you = m.you;
      S.opp = m.opponent;
      S.spectator = !!m.spectator;
      S.matchedPlayers = m.players || null;
      stopSearching();
      $('queueInfo').textContent = 'Соперник подбирается по рейтингу';
      showGame(m);
      break;
    case 'hotseatReady':
      showHotseat();
      break;
    case 'state':
      S.you = m.you;
      S.opp = m.opponent;
      if (m.hotseat) S.hotseat = true;
      S.botGame = !!m.botGame;
      S.spectator = !!m.spectator;
      S.noEvents = !!(m.state && m.state.noEvents);
      updateEvTest();
      renderState(m.state, m.ranked);
      break;
    case 'event':
      onEvent(m);
      break;
    case 'end':
      onEnd(m);
      break;
    case 'error':
      toast(m.msg, 'warn');
      break;
    case 'notice':
      toast(m.text, m.kind || 'info');
      break;
    case 'captcha':
      openCaptcha(m);
      break;
    case 'leaderboard':
      break;
  }
}

/* ---------------------------------------------------------------- игра: экран */
function showGame(m) {
  hide($('lobbyScreen'));
  hide($('authScreen'));
  show($('gameScreen'));
  clearTimeout(S.endOverlayTimer);
  clearGameOverlays();
  S.selected = null;
  S.legal = {};
  S.effectsSeen = new Set();
  S.lastMoveSig = 'init';
  S.fallenId = null;
  S.duelKey = null; S.duelPhase = null; S.duelHideAt = 0;
  S.kduelKey = null; S.kduelPhase = null; S.kduelOpen = false; S.kduelSent = false; S.kduelHideAt = 0;
  S.rpsOpen = false; S.rpsKey = null; S.rpsSent = false;
  S.rec = []; S.recSig = '';
  S.killStreak = null;
  if (S.duelAudio) { try { S.duelAudio.pause(); } catch (e) { } }
  S.lastCheck = null;
  S.prevPromotion = null;
  S.oppPromoNotice = false;
  clearBoardLayers();
  const meName = S.user ? S.user.name : 'Вы';
  const vmode = modeById(m.variant);
  const vname = vmode ? vmode.name : '';
  document.body.classList.toggle('spectating', !!m.spectator);
  $('resignBtn').textContent = m.spectator ? 'Остановить показ' : 'Сдаться';
  if (m.spectator) {
    const pn = m.players || {};
    $('myName').textContent = pn.w || 'Белые';
    $('oppName').textContent = pn.b || 'Чёрные';
    $('myRating').textContent = '—';
    $('oppRating').textContent = '—';
    setAvatar($('myAvatar'), { name: '🤖' }); $('myAvatar').textContent = '🤖';
    setAvatar($('oppAvatar'), { name: '🤖' }); $('oppAvatar').textContent = '🤖';
    $('myBadge').textContent = 'белые';
    $('oppBadge').textContent = 'чёрные';
    $('boardSub').textContent = 'Бот против бота · ' + vname;
  } else {
    $('myName').textContent = meName;
    $('myRating').textContent = Math.round(ratingIn(S.user, m.variant));
    $('oppName').textContent = (m.opponent && m.opponent.name) || 'Соперник';
    $('oppRating').textContent = (m.opponent && Math.round(m.opponent.rating)) || 0;
    setAvatar($('oppAvatar'), { name: (m.opponent && m.opponent.name) || '?', avatar: m.opponent && m.opponent.avatar });
    setAvatar($('myAvatar'), S.user || { name: meName });
    $('myBadge').textContent = m.you === 'w' ? 'белые' : 'чёрные';
    $('oppBadge').textContent = m.you === 'w' ? 'чёрные' : 'белые';
    $('boardSub').textContent = vname + ' · ' + (m.ranked ? 'рейтинговая партия' : 'тренировка с ботом');
  }
  S.flip = (m.you === 'b') !== S.flipUser;
  buildBoard(8, 8);
}

function showHotseat() {
  hide($('lobbyScreen'));
  hide($('authScreen'));
  show($('gameScreen'));
  S.hotseat = true;
  S.flip = !!S.flipUser;
  S.boardN = 0;
  S.selected = null;
  S.legal = {};
  S.effectsSeen = new Set();
  S.lastMoveSig = 'init';
  S.fallenId = null;
  S.duelKey = null; S.duelPhase = null; S.duelHideAt = 0;
  S.kduelKey = null; S.kduelPhase = null; S.kduelOpen = false; S.kduelSent = false; S.kduelHideAt = 0;
  S.rpsOpen = false; S.rpsKey = null; S.rpsSent = false;
  S.rec = []; S.recSig = '';
  S.killStreak = null;
  if (S.duelAudio) { try { S.duelAudio.pause(); } catch (e) { } }
  S.lastCheck = null;
  S.prevPromotion = null;
  S.oppPromoNotice = false;
  clearBoardLayers();
  $('boardSub').textContent = 'На одном компьютере · без рейтинга';
  $('myRating').textContent = '—';
  $('oppRating').textContent = '—';
  $('myBadge').textContent = 'снизу';
  $('oppBadge').textContent = 'сверху';
  $('meCard').classList.add('active-turn');
}

function buildBoard(n, h) {
  S.boardN = n;
  S.boardH = h;
  const board = $('board');
  board.style.setProperty('--n', n);
  board.style.gridTemplateColumns = `repeat(${n}, 1fr)`;
  board.style.gridTemplateRows = `repeat(${h}, 1fr)`;
  board.innerHTML = '';
  S.cells = [];
  for (let row = 0; row < h; row++) {
    for (let col = 0; col < n; col++) {
      const real = S.flip ? { x: n - 1 - col, y: row } : { x: col, y: h - 1 - row };
      const c = document.createElement('div');
      c.className = 'cell ' + (((real.x + real.y) % 2 === 0) ? 'dark' : 'light');
      c.dataset.col = col;
      c.dataset.row = row;
      c.dataset.rx = real.x;
      c.dataset.ry = real.y;
      if (row === h - 1) {
        const f = document.createElement('span'); f.className = 'coord file';
        f.textContent = 'abcdefghij'[real.x];
        c.appendChild(f);
      }
      if (col === 0) {
        const rk = document.createElement('span'); rk.className = 'coord rank';
        rk.textContent = String(real.y + 1);
        c.appendChild(rk);
      }
      board.appendChild(c);
      S.cells.push(c);
    }
  }
  // рамка координат
  const holder = $('boardHolder');
  const w = holder.clientWidth || 560;
  document.documentElement.style.setProperty('--cell', (w / n) + 'px');
}
window.addEventListener('resize', () => {
  if (!S.boardN) return;
  const w = $('boardHolder').clientWidth || 560;
  document.documentElement.style.setProperty('--cell', (w / S.boardN) + 'px');
});

function cellIndex(x, y) {
  if (S.flip) return y * S.boardN + (S.boardN - 1 - x);
  return (S.boardH - 1 - y) * S.boardN + x;
}
function fromDisplay(col, row) {
  if (S.flip) return { x: S.boardN - 1 - col, y: row };
  return { x: col, y: S.boardH - 1 - row };
}

/* ---------------------------------------------------------------- игра: рендер */
const pieceEls = new Map();
const obsEls = new Map();

function positionOf(p, W, H) {
  const col = S.flip ? (W - 1 - p.x) : p.x;
  const row = S.flip ? p.y : (H - 1 - p.y);
  return { col, row };
}

function pieceInner(p, hideIcons) {
  const art = (window.ART && ART.pieces) ? ART.pieces[p.color + p.type] : null;
  if (art) {
    return `<img class="part" src="${art}" alt="" draggable="false">`;
  }
  if (hideIcons) {
    const cls = p.color === 'w' ? 'pw' : p.color === 'b' ? 'pb' : 'px';
    return `<svg class="psvg ${cls}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="30"/></svg>`;
  }
  return pieceSVG(p.type, p.color, { masked: p.masked });
}

function renderPieceLayer(state) {
  const layer = $('piecesLayer');
  const W = state.W, H = state.H;
  const hideIcons = (state.ui || []).some(u => u.kind === 'hideIcons');
  const seen = new Set();
  for (const p of state.pieces) {
    seen.add(p.id);
    let el = pieceEls.get(p.id);
    const sig = p.type + p.color + (p.masked ? 'm' : '') + (hideIcons ? 'h' : '');
    if (!el) {
      el = document.createElement('div');
      el.className = 'pwrap';
      el.dataset.id = p.id;
      el.style.width = (100 / W) + '%';
      el.style.height = (100 / H) + '%';
      el.style.transition = 'none';
      const pos = positionOf(p, W, H);
      el.style.transform = `translate(${pos.col * 100}%, ${pos.row * 100}%)`;
      el.innerHTML = pieceInner(p, hideIcons);
      layer.appendChild(el);
      void el.offsetWidth;
      el.style.transition = '';
      el.classList.add('born');
      setTimeout(() => el && el.classList.remove('born'), 220);
      el.dataset.sig = sig;
      pieceEls.set(p.id, el);
    } else {
      if (el.dataset.sig !== sig) {
        el.dataset.sig = sig;
        el.innerHTML = pieceInner(p, hideIcons);
      }
      el.style.width = (100 / W) + '%';
      el.style.height = (100 / H) + '%';
      const pos = positionOf(p, W, H);
      el.style.transform = `translate(${pos.col * 100}%, ${pos.row * 100}%)`;
    }
    const cls = ['pwrap', p.color === 'w' ? 'is-w' : p.color === 'b' ? 'is-b' : 'is-x'];
    if (p.stun > 0) cls.push('stun');
    if (p.tag === 'zombie') cls.push('ghost');
    if (p.masked) cls.push('masked');
    if (S.selected === p.id) cls.push('sel');
    if (S.fallenId === p.id) cls.push('fallen');
    el.dataset.k = p.x + ',' + p.y;
    if (S.hoverKey === el.dataset.k && (p.color === S.you || S.selected)) cls.push('hover');
    const want = cls.join(' ');
    if (el.className !== want) el.className = want;

    let cross = el.querySelector('.pmedic');
    if (p.tag === 'medic') {
      if (!cross) {
        cross = document.createElement('span');
        cross.className = 'pmedic';
        cross.title = 'Пешка-медик: лечит соседей';
        el.appendChild(cross);
      }
    } else if (cross) cross.remove();

    let badge = el.querySelector('.pbadge');
    const bt = p.stun > 0 ? 'zZ' + p.stun : p.hp > 1 ? '♥' + p.hp : p.shield > 0 ? '🛡' + p.shield : '';
    if (bt) {
      if (!badge) { badge = document.createElement('span'); badge.className = 'pbadge'; el.appendChild(badge); }
      if (badge.textContent !== bt) badge.textContent = bt;
    } else if (badge) badge.remove();
  }
  for (const [id, el] of Array.from(pieceEls.entries())) {
    if (seen.has(id)) continue;
    pieceEls.delete(id);
    el.classList.add('dead');
    setTimeout(() => el.remove(), 300);
  }
}

function renderOverlayLayer(state) {
  const layer = $('overlayLayer');
  const W = state.W, H = state.H;
  const frag = document.createDocumentFragment();
  const place = (el, x, y, w, h) => {
    const col = S.flip ? (W - w - x) : x;
    const row = S.flip ? y : (H - h - y);
    el.style.left = (col / W * 100) + '%';
    el.style.top = (row / H * 100) + '%';
    el.style.width = (w / W * 100) + '%';
    el.style.height = (h / H * 100) + '%';
    frag.appendChild(el);
    return el;
  };
  for (const k of state.holes || []) {
    const [x, y] = k.split(',').map(Number);
    const d = document.createElement('div'); d.className = 'mark hole';
    place(d, x, y, 1, 1);
  }
  for (const b of state.blocked || []) {
    const d = document.createElement('div');
    d.className = 'mark block' + (b.kind === 'wall' ? ' wall' : '');
    if (b.kind !== 'wall') {
      const l = document.createElement('div'); l.className = 'mlabel'; l.textContent = b.label || '×';
      d.appendChild(l);
    }
    place(d, b.x, b.y, 1, 1);
  }
  for (const k of state.slow || []) {
    const [x, y] = k.split(',').map(Number);
    const d = document.createElement('div'); d.className = 'mark slow';
    place(d, x, y, 1, 1);
  }
  for (const k of state.asphalt || []) {
    const [x, y] = k.split(',').map(Number);
    const d = document.createElement('div'); d.className = 'mark asphalt';
    place(d, x, y, 1, 1);
  }
  for (const p of state.portals || []) {
    for (const [x, y, color] of [[p.ax, p.ay, p.ca], [p.bx, p.by, p.cb]]) {
      const d = document.createElement('div'); d.className = 'mark portal';
      d.style.borderColor = color === 'orange' ? '#f0913a' : color === 'brown' ? '#8a5a2b' : '#4bc0ff';
      place(d, x + 0.14, y + 0.14, 0.72, 0.72);
    }
  }
  layer.innerHTML = '';
  layer.appendChild(frag);
}

/* ---------------------------------------------------------------- дуэль пешек */
// если браузер заблокировал автоплей — включим музыку с первым же кликом
document.addEventListener('pointerdown', () => {
  if (S.duelAudio && S.duelPhase === 'run' && S.duelAudio.paused) {
    S.duelAudio.play().catch(() => { });
  }
}, true);

function startDuelMusic() {
  if (!SFX.enabled) return;
  unlockAudio();
  if (!S.duelAudio) {
    S.duelAudio = new Audio('sounds/duel-music.mp3');
    S.duelAudio.loop = true;
    S.duelAudio.volume = 0.42;
  }
  try { S.duelAudio.currentTime = 0; S.duelAudio.play().catch(() => {}); } catch (e) { }
}
function stopDuelMusic() {
  if (!S.duelAudio) return;
  try { S.duelAudio.pause(); S.duelAudio.currentTime = 0; } catch (e) { }
}

function applyDuel(state) {
  const panel = $('duelPanel');
  if (!panel) return;
  const d = state.duel;
  if (!d) {
    if (S.duelPhase) { stopDuelMusic(); hide(panel); S.duelPhase = null; S.duelKey = null; S.duelHideAt = 0; }
    return;
  }
  const key = d.a.id + '|' + d.b.id + '|' + d.total;
  if (key !== S.duelKey) {
    S.duelKey = key;
    S.duelPhase = 'run';
    const pl = $('duelPieceL'), pr = $('duelPieceR');
    if (pl) { pl.innerHTML = pieceSVG('p', d.a.color || 'w'); pl.className = 'dw'; }
    if (pr) { pr.innerHTML = pieceSVG('p', d.b.color || 'b'); pr.className = 'dw'; }
    const sub = $('duelSub');
    if (sub) sub.textContent = 'Считают шаги… кто первым выстрелит';
    const bar = $('duelBar');
    if (bar) {
      const left = Math.max(600, d.left || d.total || 5000);
      bar.style.transition = 'none';
      bar.style.width = '100%';
      void bar.offsetWidth;
      bar.style.transition = 'width ' + left + 'ms linear';
      bar.style.width = '0%';
    }
    panel.classList.remove('hidden');
    startDuelMusic();
  }
  if (d.done && S.duelPhase !== 'done') {
    S.duelPhase = 'done';
    stopDuelMusic();
    if (SFX.enabled) { unlockAudio(); playSlot('duel_shot'); }
    const loserIsLeft = !!(d.result && d.result.loserColor === 'w');
    const loserEl = $(loserIsLeft ? 'duelPieceL' : 'duelPieceR');
    const winnerEl = $(loserIsLeft ? 'duelPieceR' : 'duelPieceL');
    if (loserEl) loserEl.classList.add('shot');
    if (winnerEl) winnerEl.classList.add('win');
    const sub = $('duelSub');
    if (sub) sub.textContent = d.result ? ((d.result.winnerColor === 'w' ? 'Белые' : 'Чёрные') + ' победили!' ) : 'Выстрел!';
    S.duelHideAt = Date.now() + 3400;
  }
  if (S.duelHideAt && Date.now() > S.duelHideAt) { hide(panel); S.duelPhase = 'hidden'; S.duelHideAt = 0; }
}

/* экстра-время: кнопка появляется за 10 секунд до отмены */
function applyExtraTime(state) {
  const box = $('extraBox');
  if (!box) return;
  const idle = state.idleLeft;
  const left = typeof state.extraLeft === 'number' ? state.extraLeft : 0;
  const showNow = !S.hotseat && state.status === 'active' && !state.promotion
    && typeof idle === 'number' && idle <= 10000 && left > 0;
  box.classList.toggle('hidden', !showNow);
  if (!showNow) return;
  $('extraSec').textContent = Math.max(1, Math.ceil(idle / 1000));
  $('extraLeftTxt').textContent = 'осталось ' + left + ' из 3';
}

$('extraBtn').addEventListener('click', () => {
  wsSend({ t: 'extra' });
  sfxClick();
});

/* камень-ножницы-бумага: 5 секунд на выбор */
function applyRps(state) {
  const panel = $('rpsPanel');
  if (!panel) return;
  const r = state.rps;
  if (!r) {
    if (S.rpsOpen) { hide(panel); S.rpsOpen = false; S.rpsKey = null; }
    return;
  }
  const key = r.by + '|' + (r.pieceType || '') + '|' + r.left;
  const mine = S.hotseat || r.by === S.you;
  if (!S.rpsOpen || S.rpsKey !== key) {
    S.rpsOpen = true;
    S.rpsKey = key;
    S.rpsSent = false;
    panel.classList.remove('hidden');
    panel.querySelectorAll('.rps-tile').forEach(t => {
      t.disabled = !mine;
      t.classList.remove('picked');
    });
    $('rpsSub').textContent = mine
      ? '5 секунд на выбор — не успеешь, съедят твою фигуру'
      : 'Соперник выбирает…';
    const bar = $('rpsBar');
    if (bar) {
      bar.style.transition = 'none';
      bar.style.width = '100%';
      void bar.offsetWidth;
      bar.style.transition = 'width ' + Math.max(500, r.left || 5000) + 'ms linear';
      bar.style.width = '0%';
    }
    if (mine && SFX.enabled) { unlockAudio(); playSlot('event'); }
  }
}
document.querySelectorAll('.rps-tile').forEach(tile => {
  tile.addEventListener('click', () => {
    if (S.rpsSent) return;
    S.rpsSent = true;
    tile.classList.add('picked');
    document.querySelectorAll('.rps-tile').forEach(t => { t.disabled = true; });
    wsSend({ t: 'rps', choice: tile.dataset.rps });
    sfxClick();
  });
});

/* экстренный ход: увести короля из-под танка или тени бутылки */
function applyRescue(state) {
  const panel = $('rescuePanel');
  const r = state && state.rescue;
  const mine = !!(r && (S.hotseat || r.color === S.you));
  S.rescue = mine ? r : null;
  if (!panel) return;
  if (!mine) {
    if (S.rescueOpen) {
      hide(panel);
      S.rescueOpen = false;
      if (S.selected === (state && state.rescue && state.rescue.kingId)) S.selected = null;
    }
    return;
  }
  if (!S.rescueOpen) {
    S.rescueOpen = true;
    S.selected = r.kingId;
    panel.classList.remove('hidden');
    const bar = $('rescueBar');
    if (bar) {
      bar.style.transition = 'none';
      bar.style.width = '100%';
      void bar.offsetWidth;
      bar.style.transition = 'width ' + Math.max(500, r.left || 10000) + 'ms linear';
      bar.style.width = '0%';
    }
    sfxClick();
  }
  const t = $('rescueTime');
  if (t) t.textContent = Math.max(0, Math.ceil((r.left || 0) / 1000)) + ' с';
  const sub = $('rescueSub');
  if (sub) sub.textContent = 'Уведи короля в подсвеченную клетку — бить нельзя';
}

/* дуэль королей: кто первым нажмёт — тот выстрелил */
function applyKingDuel(state) {
  const panel = $('kduelPanel');
  if (!panel) return;
  const d = state.kduel;
  if (!d) {
    if (S.kduelOpen) { hide(panel); S.kduelOpen = false; S.kduelKey = null; S.kduelPhase = null; }
    return;
  }
  const key = d.until + '|' + (d.reason || '');
  if (key !== S.kduelKey) {
    S.kduelKey = key; S.kduelOpen = true; S.kduelSent = false; S.kduelPhase = 'run';
    panel.classList.remove('win', 'lose');
    $('kduelSub').textContent = 'Кто первым нажмёт — тот выстрелил';
    const btn = $('kduelBtn');
    btn.disabled = false;
    btn.textContent = 'СТРЕЛЯТЬ';
    panel.classList.remove('hidden');
    const bar = $('kduelBar');
    if (bar) {
      bar.style.transition = 'none';
      bar.style.width = '100%';
      void bar.offsetWidth;
      bar.style.transition = 'width ' + Math.max(600, d.left || d.total || 5000) + 'ms linear';
      bar.style.width = '0%';
    }
  }
  if (d.result && S.kduelPhase !== 'done') {
    S.kduelPhase = 'done';
    const winner = d.result.winner;
    const iWon = S.hotseat ? null : (winner === S.you);
    $('kduelSub').textContent = (winner === 'w' ? 'Белый' : 'Чёрный') + ' король выстрелил первым!';
    panel.classList.add(iWon === false ? 'lose' : 'win');
    const btn = $('kduelBtn');
    btn.disabled = true;
    btn.textContent = iWon === false ? 'ТЫ УБИТ' : (iWon ? 'ТЫ ВЫСТРЕЛИЛ' : 'ВЫСТРЕЛ');
    if (SFX.enabled) { unlockAudio(); playSlot('duel_shot'); }
    S.kduelHideAt = Date.now() + 2400;
  }
  if (S.kduelHideAt && Date.now() > S.kduelHideAt) {
    hide(panel); S.kduelPhase = 'hidden'; S.kduelHideAt = 0;
  }
}

$('kduelBtn').addEventListener('click', () => {
  const st = S.state;
  if (!st || !st.kduel || st.kduel.result || S.kduelSent) return;
  S.kduelSent = true;
  const btn = $('kduelBtn');
  btn.disabled = true;
  btn.textContent = 'ВЫСТРЕЛ!';
  wsSend({ t: 'kduel' });
  if (SFX.enabled) { unlockAudio(); playSlot('duel_shot'); }
});

function renderLavaLayer(state) {
  const layer = $('lavaLayer');
  if (!layer) return;
  const W = state.W, H = state.H;
  const cells = state.lava || [];
  const sig = cells.length + '|' + W + 'x' + H + '|' + (S.flip ? 1 : 0);
  if (layer.dataset.sig === sig) return;
  layer.dataset.sig = sig;
  const frag = document.createDocumentFragment();
  for (const key of cells) {
    const [x, y] = key.split(',').map(Number);
    const col = S.flip ? (W - 1 - x) : x;
    const row = S.flip ? y : (H - 1 - y);
    const d = document.createElement('div');
    d.className = 'lava-tile';
    d.style.left = (col / W * 100) + '%';
    d.style.top = (row / H * 100) + '%';
    d.style.width = (1 / W * 100) + '%';
    d.style.height = (1 / H * 100) + '%';
    d.style.backgroundPosition = ((x * 41 + y * 17) % 100) + '% ' + ((y * 37 + x * 23) % 100) + '%';
    frag.appendChild(d);
  }
  layer.innerHTML = '';
  layer.appendChild(frag);
}

/* тексты рекламных баннеров на языке игрока */
const AD_TEXT = {
  ru: { garage: 'ПРОДАМ ГАРАЖ · торг', trash: 'ПРОДАМ МУСОР · дёшево', flat: 'ПРОДАМ КВАРТИРУ · срочно' },
  en: { garage: 'GARAGE FOR SALE · offers', trash: 'TRASH FOR SALE · cheap', flat: 'APARTMENT FOR SALE · urgent' },
  es: { garage: 'SE VENDE GARAJE · negociable', trash: 'SE VENDE BASURA · barato', flat: 'SE VENDE PISO · urgente' },
  de: { garage: 'GARAGE ZU VERKAUFEN · VB', trash: 'MÜLL ZU VERKAUFEN · billig', flat: 'WOHNUNG ZU VERKAUFEN · eilig' },
  fr: { garage: 'GARAGE À VENDRE · négociable', trash: 'DÉCHETS À VENDRE · pas cher', flat: 'APPARTEMENT À VENDRE · urgent' },
  pt: { garage: 'GARAGEM À VENDA · negocia', trash: 'LIXO À VENDA · barato', flat: 'APARTAMENTO À VENDA · urgente' },
  it: { garage: 'GARAGE IN VENDITA · trattabile', trash: 'SPAZZATURA IN VENDITA · cheap', flat: 'APPARTAMENTO IN VENDITA · urgente' },
  tr: { garage: 'GARAJ SATILIK · pazarlık', trash: 'ÇÖP SATILIK · ucuz', flat: 'DAİRE SATILIK · acil' },
  pl: { garage: 'SPRZEDAM GARAŻ · do negocjacji', trash: 'SPRZEDAM ŚMIECI · tanio', flat: 'SPRZEDAM MIESZKANIE · pilne' },
  uk: { garage: 'ПРОДАМ ГАРАЖ · торг', trash: 'ПРОДАМ СМІТТЯ · дешево', flat: 'ПРОДАМ КВАРТИРУ · терміново' },
  zh: { garage: '出售车库 · 可议价', trash: '出售垃圾 · 便宜', flat: '出售公寓 · 急售' },
  ja: { garage: 'ガレージ売ります · 応相談', trash: 'ゴミ売ります · 安い', flat: 'マンション売ります · 急ぎ' },
  ko: { garage: '차고 팝니다 · 네고 가능', trash: '쓰레기 팝니다 · 싸게', flat: '아파트 팝니다 · 급함' },
};
function adText(ad) {
  const lang = (window.I18N && I18N.lang) || 'ru';
  const d = AD_TEXT[lang] || AD_TEXT.ru;
  return d[ad] || AD_TEXT.ru[ad] || 'РЕКЛАМА';
}

function renderObstacleLayer(state) {
  const layer = $('obstacleLayer');
  const W = state.W, H = state.H;
  const seen = new Set();
  for (const o of state.obstacles || []) {
    seen.add(o.id);
    let el = obsEls.get(o.id);
    const fresh = !el;
    if (!el) {
      el = document.createElement('div');
      el.className = 'obstacle';
      el.innerHTML = '<div class="glyph"></div><div class="oname"></div><div class="ohp"></div>';
      layer.appendChild(el);
      obsEls.set(o.id, el);
      el.style.transition = 'none';
      // бутылка не «появляется», а падает сверху: короткая анимация с отскоком
      if (o.kind === 'bottle') {
        el.classList.add('drop-in');
        setTimeout(() => el.classList.remove('drop-in'), 800);
      }
    }
    if (o.kind === 'tank') el.classList.add('tank');
    const col = S.flip ? (W - o.w - o.x) : o.x;
    const row = S.flip ? o.y : (H - o.h - o.y);
    el.style.width = (o.w / W * 100) + '%';
    el.style.height = (o.h / H * 100) + '%';
    if (o.kind === 'tank') {
      // танк двигаем своим кадровым циклом, а не перескоком left/top
      if (!S.mv.tank || S.mv.tank.el !== el) S.mv.tank = { el: el, x: o.x, y: o.y, sx: o.x, sy: o.y, w: o.w, h: o.h, dir: o.dir };
      const tk = S.mv.tank;
      const jump = Math.max(Math.abs(o.x - tk.sx), Math.abs(o.y - tk.sy));
      tk.sx = o.x; tk.sy = o.y; tk.w = o.w; tk.h = o.h;
      if (o.dir) tk.dir = o.dir;
      if (jump > 2) { tk.x = o.x; tk.y = o.y; }   // явный телепорт — привязываемся сразу
      if (!S.mv.on) { placeTank(tk); startMotion(); }
    } else {
      el.style.left = (col / W * 100) + '%';
      el.style.top = (row / H * 100) + '%';
    }
    if (o.ad) {
      const img = (window.ART && ART.ads && ART.ads[o.ad]) || '';
      if (el.dataset.ad !== o.ad) {
        el.dataset.ad = o.ad;
        el.classList.add('ad');
        if (img) el.style.backgroundImage = 'url(\'' + img + '\')';
      }
      const oname = el.querySelector('.oname');
      const txt = adText(o.ad);
      if (oname && oname.textContent !== txt) oname.textContent = txt;
    }
    const glyphBox = el.querySelector('.glyph');
    const artKey = o.art || (window.ART && ART.bosses && ART.bosses[o.name]) || '';
    const plainArt = !!artKey && (o.kind === 'tank' || artKey.indexOf('bottle') >= 0);
    const sig = o.glyph + '|' + artKey + '|' + (o.dir || '');
    if (el.dataset.gsig !== sig) {
      el.dataset.gsig = sig;
      glyphBox.innerHTML = '';
      if (artKey) {
        const img = document.createElement('img');
        img.className = 'oart';
        img.alt = '';
        img.draggable = false;
        img.src = artKey;
        // ствол в модели смотрит вверх: вниз по доске — значит без отражения,
        // вверх — отражаем; при перевороте доски вертикаль меняется на обратную
        if (o.kind === 'tank' && o.dir) {
          const vertical = o.dir === 'up' || o.dir === 'down';
          let mirror = vertical ? (o.dir === 'up') !== !!S.flip : (o.dir === 'left');
          if (mirror) img.style.transform = vertical ? 'scaleY(-1)' : 'scaleX(-1)';
        }
        img.onerror = () => { img.remove(); };
        glyphBox.appendChild(img);
      }
      if (!plainArt) {
        const em = document.createElement('span');
        em.className = 'oglyph';
        em.textContent = o.glyph || '❓';
        glyphBox.appendChild(em);
      }
    }
    const nm = el.querySelector('.oname');
    if (!o.ad) nm.textContent = (o.w * o.h >= 2) ? o.name : '';
    el.classList.toggle('plain', plainArt);
    const hp = el.querySelector('.ohp');
    hp.textContent = o.hp != null ? '♥' + o.hp : '';
    // первый кадр ставим без анимации, дальше танк едет плавно (переход из CSS)
    if (fresh && o.kind === 'tank') {
      void el.offsetWidth;
      el.style.transition = '';
    }
  }
  for (const [id, el] of Array.from(obsEls.entries())) {
    if (seen.has(id)) continue;
    obsEls.delete(id);
    el.classList.add('dead');
    setTimeout(() => el.remove(), 250);
  }
}

function clearBoardLayers() {
  pieceEls.clear();
  obsEls.clear();
  $('piecesLayer').innerHTML = '';
  $('obstacleLayer').innerHTML = '';
  $('overlayLayer').innerHTML = '';
  for (const id of ['trackLayer', 'dentLayer', 'shadowLayer', 'shellLayer', 'ufoLayer']) {
    const el = $(id);
    if (el) el.innerHTML = '';
  }
  if (S.shellEls) S.shellEls.clear();
  stopMotion();
  S.trackSig = ''; S.dentSig = ''; S.shadowSig = '';
  S.selected = null;
  S.hoverKey = null;
}

/* ---------------------------------------------------------------- техника: колеи, вмятины, тени, снаряды, НЛО */
const BOOM_IMG = 'art/fx/tank-explosion.webp';
const SHELL_IMG = 'art/fx/tank-shell.webp';
const BOTTLE_IMG = 'art/bosses/bottle.webp';
const UFO_IMG = 'art/bosses/ufo.webp';

/* прямоугольник в процентах с учётом переворота доски */
function pctRect(x, y, w, h, W, H) {
  const col = S.flip ? (W - w - x) : x;
  const row = S.flip ? y : (H - h - y);
  return { left: (col / W * 100) + '%', top: (row / H * 100) + '%', width: (w / W * 100) + '%', height: (h / H * 100) + '%' };
}

function renderTrackLayer(state) {
  const layer = $('trackLayer');
  if (!layer) return;
  const list = state.tracks || [];
  const sig = list.map(t => t.x + ',' + t.y + '@' + (t.at || 0)).join(';') + '|' + state.W + 'x' + state.H + '|' + (S.flip ? 1 : 0);
  if (layer.dataset.sig === sig) return;
  layer.dataset.sig = sig;
  const nowMs = state.now || Date.now();
  const frag = document.createDocumentFragment();
  for (const t of list) {
    const x = t.x, y = t.y;
    if (!(x >= 0 && y >= 0 && x < state.W && y < state.H)) continue;
    const d = document.createElement('div');
    d.className = 'track-tile';
    const r = pctRect(x, y, 1, 1, state.W, state.H);
    d.style.left = r.left; d.style.top = r.top; d.style.width = r.width; d.style.height = r.height;
    d.style.animationDelay = (-(Math.max(0, nowMs - (t.at || nowMs)) / 1000)) + 's';
    frag.appendChild(d);
  }
  layer.innerHTML = '';
  layer.appendChild(frag);
}

function renderDentLayer(state) {
  const layer = $('dentLayer');
  if (!layer) return;
  const list = state.dents || [];
  const sig = list.map(d => d.x + ',' + d.y + d.color + d.type + '@' + (d.at || 0)).join(';') + '|' + state.W + 'x' + state.H + '|' + (S.flip ? 1 : 0);
  if (layer.dataset.sig === sig) return;
  layer.dataset.sig = sig;
  const nowMs = state.now || Date.now();
  const frag = document.createDocumentFragment();
  for (const d of list) {
    const el = document.createElement('div');
    el.className = 'dent';
    const r = pctRect(d.x, d.y, 1, 1, state.W, state.H);
    el.style.left = r.left; el.style.top = r.top; el.style.width = r.width; el.style.height = r.height;
    el.style.animationDelay = (-(Math.max(0, nowMs - (d.at || nowMs)) / 1000)) + 's';
    el.innerHTML = typeof pieceSVG === 'function' ? pieceSVG(d.type, d.color) : '';
    frag.appendChild(el);
  }
  layer.innerHTML = '';
  layer.appendChild(frag);
}

function renderShadowLayer(state) {
  const layer = $('shadowLayer');
  if (!layer) return;
  const list = state.shadows || [];
  const sig = JSON.stringify(list) + '|' + state.W + 'x' + state.H + '|' + (S.flip ? 1 : 0);
  if (layer.dataset.sig === sig) return;
  layer.dataset.sig = sig;
  const frag = document.createDocumentFragment();
  for (const s of list) {
    const el = document.createElement('div');
    el.className = 'shadow-' + (s.kind || 'bottle');
    const r = pctRect(s.x, s.y, s.w, s.h, state.W, state.H);
    el.style.left = r.left; el.style.top = r.top; el.style.width = r.width; el.style.height = r.height;
    if ((s.kind || 'bottle') === 'bottle') el.style.backgroundImage = 'url(' + BOTTLE_IMG + ')';
    frag.appendChild(el);
  }
  layer.innerHTML = '';
  layer.appendChild(frag);
}

/* ---------- живое движение техники: свой кадровый цикл (requestAnimationFrame) ----------
   Сервер присылает состояние раз в секунду, поэтому снаряды и танк двигаем сами,
   между снимками, а серверную позицию используем как поправку. */
S.mv = { on: false, last: 0, shells: new Map(), tank: null };
const SHELL_SPEED = 4.55;   // клеток в секунду (движок: 1 клетка за 220 мс)
const TANK_SPEED = 1;       // клеток в секунду (движок: клетка за 1000 мс)
const UFO_SPEED = 2.6;      // клеток в секунду (движок: UFO_SPEED)

function shellRot(sh) {
  const up = S.flip ? sh.dy < 0 : sh.dy > 0;
  if (up) return 0;
  if (sh.dx > 0) return 90;
  if (sh.dx < 0) return 270;
  return 180;
}

function placeShell(o) {
  const st = S.state;
  if (!st || !o.el) return;
  const W = st.W, H = st.H;
  const col = S.flip ? (W - (o.x + 0.5)) : (o.x + 0.5);
  const row = S.flip ? (o.y + 0.5) : (H - (o.y + 0.5));
  o.el.style.left = (col / W * 100) + '%';
  o.el.style.top = (row / H * 100) + '%';
  o.el.style.width = (100 / W) + '%';
  o.el.style.height = (100 / H) + '%';
  o.el.style.transform = 'translate(-50%, -50%) rotate(' + shellRot({ dx: o.dx, dy: o.dy }) + 'deg)';
}

function placeTank(t) {
  const st = S.state;
  if (!st || !t.el) return;
  const W = st.W, H = st.H;
  const col = S.flip ? (W - t.w - t.x) : t.x;
  const row = S.flip ? t.y : (H - t.h - t.y);
  t.el.style.left = (col / W * 100) + '%';
  t.el.style.top = (row / H * 100) + '%';
}

function placeUfo(o) {
  const st = S.state;
  if (!st || !o.el) return;
  const W = st.W, H = st.H;
  const cx = o.x + 0.5, cy = o.y + 0.5;
  o.el.style.left = ((S.flip ? (W - cx) : cx) / W * 100) + '%';
  o.el.style.top = ((S.flip ? cy : (H - cy)) / H * 100) + '%';
  o.el.style.width = (2.6 / W * 100) + '%';
  o.el.style.height = (2.6 / H * 100) + '%';
  o.el.style.transform = 'translate(-50%, -50%)';
}

function motionFrame(ts) {
  const st = S.state;
  if (!st) { S.mv.on = false; return; }
  const dt = Math.min(0.1, Math.max(0, (ts - (S.mv.last || ts)) / 1000));
  S.mv.last = ts;
  let busy = false;

  // снаряды летят с постоянной скоростью; сервер только поправляет, если сильно разошлись
  for (const [id, o] of S.mv.shells) {
    if (!o.el.isConnected) { S.mv.shells.delete(id); continue; }
    o.x += o.dx * SHELL_SPEED * dt;
    o.y += o.dy * SHELL_SPEED * dt;
    if (Math.abs(o.sx - o.x) > 1.4 || Math.abs(o.sy - o.y) > 1.4) { o.x = o.sx; o.y = o.sy; }
    placeShell(o);
    busy = true;
  }

  // танк едет по клеткам: 1 клетка за 1.2 с, с разворотом у края ждём сервер
  const t = S.mv.tank;
  if (t && t.el && t.el.isConnected) {
    const dx = t.dir === 'right' ? 1 : t.dir === 'left' ? -1 : 0;
    const dy = t.dir === 'down' ? 1 : t.dir === 'up' ? -1 : 0;
    t.x += dx * TANK_SPEED * dt;
    t.y += dy * TANK_SPEED * dt;
    if (Math.abs(t.sx - t.x) > 0.8 || Math.abs(t.sy - t.y) > 0.8) { t.x = t.sx; t.y = t.sy; }
    t.x = Math.max(0, Math.min((st.W - t.w), t.x));
    t.y = Math.max(0, Math.min((st.H - t.h), t.y));
    placeTank(t);
    busy = true;
  } else if (t) {
    S.mv.tank = null;
  }

  // НЛО летает по всему полю — тоже своим ходом, без скачков
  const uf = S.mv.ufo;
  if (uf && uf.el && uf.el.isConnected) {
    const dx = uf.sx - uf.x, dy = uf.sy - uf.y, d = Math.hypot(dx, dy);
    if (d > 0.02) {
      const step = Math.min(d, UFO_SPEED * dt);
      uf.x += dx / d * step;
      uf.y += dy / d * step;
    }
    placeUfo(uf);
    busy = true;
  } else if (uf) {
    S.mv.ufo = null;
  }

  if (busy) requestAnimationFrame(motionFrame);
  else { S.mv.on = false; S.mv.last = 0; }
}

function startMotion() {
  if (S.mv.on) return;
  S.mv.on = true;
  S.mv.last = 0;
  requestAnimationFrame(motionFrame);
}

function stopMotion() {
  S.mv.on = false;
  S.mv.last = 0;
  S.mv.shells.clear();
  S.mv.tank = null;
  S.mv.ufo = null;
}

function renderShellLayer(state) {
  const layer = $('shellLayer');
  if (!layer) return;
  if (!S.shellEls) S.shellEls = new Map();
  const list = state.shells || [];
  const seen = new Set();
  for (const sh of list) {
    seen.add(sh.id);
    let el = S.shellEls.get(sh.id);
    let o = S.mv.shells.get(sh.id);
    if (!el) {
      el = document.createElement('div');
      el.className = 'shell';
      el.style.transition = 'none';
      const img = document.createElement('img');
      img.src = SHELL_IMG;
      img.alt = '';
      img.draggable = false;
      el.appendChild(img);
      layer.appendChild(el);
      S.shellEls.set(sh.id, el);
      o = null;
    }
    const fresh = !o;
    if (!o) {
      o = { el: el, x: sh.x, y: sh.y, sx: sh.x, sy: sh.y, dx: sh.dx, dy: sh.dy };
      S.mv.shells.set(sh.id, o);
    }
    // снаряд улетел за доску и вернулся с другого края — тут только жёсткая привязка
    const jump = Math.max(Math.abs(sh.x - o.sx), Math.abs(sh.y - o.sy));
    o.dx = sh.dx; o.dy = sh.dy;
    o.sx = sh.x; o.sy = sh.y;
    if (fresh || jump > 6) { o.x = sh.x; o.y = sh.y; }
    el.classList.toggle('armed', !!sh.armed);
    placeShell(o);
  }
  for (const [id, el] of S.shellEls) {
    if (seen.has(id)) continue;
    el.remove();
    S.shellEls.delete(id);
    S.mv.shells.delete(id);
  }
  if (list.length) startMotion();
}

function renderUfoLayer(state) {
  const layer = $('ufoLayer');
  if (!layer) return;
  const u = state.ufo;
  if (!u) {
    if (layer.dataset.on === '1') { layer.innerHTML = ''; layer.dataset.on = '0'; }
    return;
  }
  let el = layer.querySelector('.ufo');
  if (!el) {
    layer.innerHTML = '';
    el = document.createElement('div');
    el.className = 'ufo';
    const beam = document.createElement('div');
    beam.className = 'ufo-beam';
    const img = document.createElement('img');
    img.src = UFO_IMG; img.alt = ''; img.draggable = false;
    el.append(beam, img);
    layer.appendChild(el);
    layer.dataset.on = '1';
  }
  const cx = (u.x + 0.5), cy = (u.y + 0.5);
  const size = 2.6;
  el.classList.toggle('lock', u.phase === 'lock');
  el.classList.toggle('leave', u.phase === 'leave');
  el.style.width = (size / state.W * 100) + '%';
  el.style.height = (size / state.H * 100) + '%';
  el.style.left = ((S.flip ? (state.W - cx) : cx) / state.W * 100) + '%';
  el.style.top = ((S.flip ? cy : (state.H - cy)) / state.H * 100) + '%';
  el.style.transform = 'translate(-50%, -50%)';
  // дальше тарелку двигает общий кадровый цикл — она летает по всему полю
  if (!S.mv.ufo || S.mv.ufo.el !== el) S.mv.ufo = { el: el, x: u.x, y: u.y, sx: u.x, sy: u.y };
  const uf = S.mv.ufo;
  if (Math.hypot(u.x - uf.x, u.y - uf.y) > 4) { uf.x = u.x; uf.y = u.y; }   // резкий скачок — привязываемся
  uf.sx = u.x; uf.sy = u.y;
  placeUfo(uf);
  startMotion();
}

/* разовые эффекты с сервера: звук + вспышка/взрыв */
function applyOneShotFx(state) {
  const list = state.fx || [];
  const ids = new Set(list.map(f => f.id));
  if (!S.fxSeen) {
    // первый снимок партии: то, что уже случилось, не проигрываем
    S.fxSeen = new Set(ids);
    return;
  }
  for (const id of Array.from(S.fxSeen)) if (!ids.has(id)) S.fxSeen.delete(id);
  for (const f of list) {
    if (S.fxSeen.has(f.id)) continue;
    S.fxSeen.add(f.id);
    playFx(f);
  }
}

function playFx(f) {
  const W = S.state ? S.state.W : 8, H = S.state ? S.state.H : 8;
  switch (f.kind) {
    case 'slam': {
      playSlot('ev_bottle_fall');
      shakeBoard(500);
      puffAt(f.x + (f.w || 4) / 2, f.y + (f.h || 4) / 2, f.w || 4, f.h || 4);
      break;
    }
    case 'shot': playSlot('ev_tank_shot'); muzzleFlash(f.x, f.y); break;
    case 'boom': playSlot('ev_shell_hit'); boomAt(f.x, f.y, f.small ? 1.2 : 1.5, W, H); break;
    case 'explode': playSlot('ev_tank_explode'); shakeBoard(800); boomAt(f.x, f.y, f.r || 2.2, W, H); break;
    case 'squash': playSlot('ev_bottle_fall'); break;
    case 'lift': liftAt(f.x, f.y, f.w || 4, f.h || 4); break;
    case 'abduct': playSlot('ev_ufo_abduct'); break;
    case 'ufo-arrive': case 'tank-arrive': playSlot('event'); break;
  }
}

function boomAt(x, y, radius, W, H) {
  const layer = $('boardFx');
  if (!layer) return;
  const el = document.createElement('div');
  el.className = 'boom-fx';
  const size = Math.max(1.2, radius) * 2;
  const r = pctRect(Math.max(0, Math.min(W - 1, x - size / 2)), Math.max(0, Math.min(H - 1, y - size / 2)), Math.min(size, W), Math.min(size, H), W, H);
  el.style.left = r.left; el.style.top = r.top; el.style.width = r.width; el.style.height = r.height;
  el.style.backgroundImage = 'url(' + BOOM_IMG + ')';
  layer.appendChild(el);
  setTimeout(() => el.remove(), 900);
}

function muzzleFlash(x, y) {
  const layer = $('boardFx');
  if (!layer || !S.state) return;
  const W = S.state.W, H = S.state.H;
  const el = document.createElement('div');
  el.className = 'muzzle-fx';
  const r = pctRect(Math.max(0, Math.min(W - 1, x)), Math.max(0, Math.min(H - 1, y)), 1, 1, W, H);
  el.style.left = r.left; el.style.top = r.top; el.style.width = r.width; el.style.height = r.height;
  layer.appendChild(el);
  setTimeout(() => el.remove(), 320);
}

/* бутылка взлетает: копия картинки поднимается вверх и растворяется */
function liftAt(x, y, w, h) {
  const layer = $('boardFx');
  if (!layer || !S.state) return;
  const el = document.createElement('div');
  el.className = 'lift-fx';
  const r = pctRect(Math.max(0, Math.min(S.state.W - w, x)), Math.max(0, Math.min(S.state.H - h, y)), w, h, S.state.W, S.state.H);
  el.style.left = r.left; el.style.top = r.top; el.style.width = r.width; el.style.height = r.height;
  layer.appendChild(el);
  setTimeout(() => el.remove(), 900);
}

function puffAt(x, y, w, h) {
  const layer = $('boardFx');
  if (!layer || !S.state) return;
  const W = S.state.W, H = S.state.H;
  const el = document.createElement('div');
  el.className = 'dust-fx';
  const r = pctRect(Math.max(0, Math.min(W - w, x - w / 2)), Math.max(0, Math.min(H - h, y - h / 2)), w, h, W, H);
  el.style.left = r.left; el.style.top = r.top; el.style.width = r.width; el.style.height = r.height;
  layer.appendChild(el);
  setTimeout(() => el.remove(), 700);
}

function shakeBoard(ms) {
  const holder = $('boardHolder');
  if (!holder) return;
  holder.classList.add('fx-shake');
  clearTimeout(S.shakeTimer);
  S.shakeTimer = setTimeout(() => holder.classList.remove('fx-shake'), ms || 400);
}


function renderState(state, ranked) {
  const prev = S.state;
  S.state = state;
  S.game = state;
  const isHotseat = !!(state.hotseat || S.hotseat);
  if (state.W !== S.boardN || state.H !== S.boardH) buildBoard(state.W, state.H);
  const board = $('board');
  board.className = 'board';
  soundForState(prev, state);

  const mine = state.pieces.filter(p => p.color === S.you);
  $('myRating').textContent = S.user ? Math.round(ratingIn(S.user, state.variant)) : 0;
  $('oppRating').textContent = S.opp ? Math.round(S.opp.rating || 0) : 0;
  $('timerPanel').classList.toggle('no-events', !!state.noEvents);
  document.body.classList.toggle('no-events', !!state.noEvents);
  if (S.opp && S.opp.avatar !== undefined && !isHotseat && !S.spectator) setAvatar($('oppAvatar'), { name: S.opp.name || '?', avatar: S.opp.avatar });
  if (S.spectator) {
    const pw = (state.players && state.players.w) || {}, pb = (state.players && state.players.b) || {};
    $('myName').textContent = pw.name || 'Белые';
    $('oppName').textContent = pb.name || 'Чёрные';
    $('myRating').textContent = Math.round(pw.rating || 0);
    $('oppRating').textContent = Math.round(pb.rating || 0);
    $('meCard').classList.toggle('active-turn', state.status === 'active' && state.turn === 'w');
    $('oppCard').classList.toggle('active-turn', state.status === 'active' && state.turn === 'b');
    const hint = $('idleHint');
    if (hint) hint.style.display = 'none';
  } else if (isHotseat) {
    // никаких переворотов: низ доски — это цвет снизу, верх — сверху
    const bottomColor = S.flip ? 'b' : 'w';
    const topColor = bottomColor === 'w' ? 'b' : 'w';
    const nameOf = (c) => (c === 'w' ? 'Белые' : 'Чёрные');
    $('myName').textContent = nameOf(bottomColor);
    $('oppName').textContent = nameOf(topColor);
    $('myAvatar').textContent = nameOf(bottomColor)[0];
    $('oppAvatar').textContent = nameOf(topColor)[0];
    $('myBadge').textContent = bottomColor === 'w' ? 'белые' : 'чёрные';
    $('oppBadge').textContent = topColor === 'w' ? 'белые' : 'чёрные';
    $('myRating').textContent = '—';
    $('oppRating').textContent = '—';
    $('meCard').classList.toggle('active-turn', state.status === 'active' && state.turn === bottomColor);
    $('oppCard').classList.toggle('active-turn', state.status === 'active' && state.turn === topColor);
    $('boardSub').textContent = 'На одном ПК · ' + (state.mode === 'kill' ? 'убить короля' : 'шах и мат');
    const hint = $('idleHint');
    if (hint) hint.style.display = 'none';
  } else {
    $('meCard').classList.remove('active-turn');
    $('oppCard').classList.remove('active-turn');
    const hint = $('idleHint');
    if (hint) hint.style.display = '';
  }
  $('plyCount').textContent = state.ply;
  $('minesCount').textContent = state.minesCount;
  $('portalCount').textContent = (state.portals || []).length;
  const myTurn = state.turn === S.you || state.extraTurns > 0;
  if (S.spectator) {
    $('turnIndicator').textContent = state.status !== 'active' ? 'Партия окончена' : 'Ход: ' + (state.turn === 'w' ? 'белые' : 'чёрные');
  } else if (isHotseat) {
    $('turnIndicator').textContent = state.status !== 'active' ? 'Партия окончена'
      : (state.promotion ? 'Выбери фигуру для пешки'
        : 'Ход: ' + (state.turn === 'w' ? 'белые' : 'чёрные'));
  } else {
    $('turnIndicator').textContent = state.status !== 'active'
      ? 'Партия окончена'
      : (state.promotion ? ((state.promotion.color === S.you || S.hotseat) ? 'Выбери фигуру для пешки' : 'Соперник выбирает фигуру')
        : (myTurn ? (state.extraTurns > 0 ? 'Ваш ход — бонусный!' : 'Ваш ход') : 'Ход соперника'));
  }
  $('turnIndicator').classList.toggle('wait', !myTurn);

  // ---------- слои ----------
  const legal = Object.assign({}, state.legal || {});
  if (state.rescue && (S.hotseat || state.rescue.color === S.you)) legal[state.rescue.kingId] = state.rescue.escapes;
  S.legal = legal;
  const lastKeys = new Set();
  if (state.lastMove) {
    lastKeys.add(state.lastMove.from.x + ',' + state.lastMove.from.y);
    lastKeys.add(state.lastMove.to.x + ',' + state.lastMove.to.y);
  }
  const targets = new Map();
  const selPiece = S.selected ? state.pieces.find(p => p.id === S.selected) : null;
  if (selPiece) {
    for (const mv of (legal[S.selected] || [])) {
      const occupied = state.pieces.some(p => p.x === mv[0] && p.y === mv[1] && p.color !== S.you);
      targets.set(mv[0] + ',' + mv[1], { capture: !!(mv[2] || occupied) });
    }
  }
  const checkKing = state.check ? state.pieces.find(p => p.type === 'k' && p.color === state.check) : null;

  for (const c of S.cells) {
    const rx = Number(c.dataset.rx), ry = Number(c.dataset.ry), k = rx + ',' + ry;
    let cl = 'cell ' + (((rx + ry) % 2 === 0) ? 'dark' : 'light');
    if (lastKeys.has(k)) cl += ' last';
    if (selPiece && selPiece.x === rx && selPiece.y === ry) cl += ' sel';
    if (checkKing && checkKing.x === rx && checkKing.y === ry) cl += ' check';
    if (targets.has(k)) cl += targets.get(k).capture ? ' capture' : ' target';
    if (S.hoverKey === k) cl += ' hover';
    if (c.className !== cl) c.className = cl;
  }

  renderPieceLayer(state);
  renderOverlayLayer(state);
  renderTrackLayer(state);
  renderDentLayer(state);
  renderShadowLayer(state);
  renderObstacleLayer(state);
  renderLavaLayer(state);
  renderShellLayer(state);
  renderUfoLayer(state);
  applyOneShotFx(state);
  // звук двигателя танка и гул НЛО живут только пока объект на доске;
  // у улетающей тарелки громкость гасим, а не обрываем
  setAmbient('ev_tank_drive', (state.obstacles || []).some(o => o.kind === 'tank'), 0.32);
  const ufoOn = !!state.ufo;
  setAmbient('ev_ufo', ufoOn, state.ufo && state.ufo.phase === 'leave' ? 0.16 : 0.45);
  pushReplayFrame(state);
  applyDuel(state);
  applyKingDuel(state);
  applyRescue(state);
  applyRps(state);
  applyExtraTime(state);

  // модификаторы
  const modsBox = $('modsList');
  modsBox.innerHTML = '';
  const mods = (state.modifiers || []).filter(m => m.name);
  if (!mods.length) modsBox.innerHTML = '<p class="muted pad-small">Пока чисто</p>';
  for (const m of mods) {
    const d = document.createElement('div'); d.className = 'mod-item';
    const n = document.createElement('b'); n.textContent = m.name;
    d.appendChild(n);
    if (m.desc) { const s = document.createElement('span'); s.textContent = m.desc; d.appendChild(s); }
    modsBox.appendChild(d);
  }

  // лог
  const logBox = $('eventLog');
  logBox.innerHTML = '';
  for (const line of (state.log || []).slice(-45)) {
    const d = document.createElement('div');
    d.className = 'log-line ' + (line.kind || 'info');
    const pl = document.createElement('span'); pl.className = 'lp'; pl.textContent = '#' + line.ply;
    d.appendChild(pl);
    d.appendChild(document.createTextNode(line.text));
    logBox.appendChild(d);
  }

  // последние ивенты
  const le = $('lastEvents');
  le.innerHTML = '';
  const fired = (state.eventsFired || []).slice(-4).reverse();
  if (!fired.length) le.innerHTML = '<p class="muted pad-small">Ещё ничего не случилось</p>';
  for (const e of fired) {
    const d = document.createElement('div'); d.className = 'last-event';
    const b = document.createElement('b'); b.textContent = '#' + e.n + ' '; d.appendChild(b);
    d.appendChild(document.createTextNode(e.name));
    le.appendChild(d);
  }

  applyEffects(state);

  // индикация шаха в заголовке
  const vm0 = modeById(state.variant);
  const modeLabel = vm0 ? vm0.name : (state.mode === 'kill' ? 'Убить короля' : 'Шах и мат');
  if (state.status === 'active') {
    $('boardSub').textContent = modeLabel + (state.mode === 'kill' ? '' : (state.check ? ' · ШАХ!' : ''));
  } else {
    $('boardSub').textContent = state.endReason || 'Игра окончена';
  }

  // шпаргалка
  const hasUndo = mods.some(m => m.key === 'undo') || (state.ui || []).some(u => u.kind === 'undo');
  $('undoBtn').classList.toggle('hidden', !hasUndo);
  // превращение пешки
  const pr = state.status === 'active' ? state.promotion : null;
  if (pr) {
    if (S.spectator) {
      // зритель выбор не делает — боты превращают пешки сами
    } else if (pr.color === S.you || S.hotseat) {
      if (S.modalKind !== 'promotion') openPromotion(pr);
    } else if (!S.oppPromoNotice) {
      S.oppPromoNotice = true;
      toast('Соперник выбирает фигуру для превращения…', 'info');
    }
  } else {
    if (S.modalKind === 'promotion') closeModal('promotion');
    if (S.prevPromotion && S.prevPromotion.color === S.you) sfxPromote();
    S.oppPromoNotice = false;
  }
  S.prevPromotion = pr ? { color: pr.color } : null;

  // ядерка
  $('nukeBtn').classList.toggle('hidden', !state.nukeButton);
  // бомба с проводами
  if (state.wireBomb && !S.spectator) openWireBomb(state.wireBomb); else closeModal('wire');
  // режим бога / миссия
  if (state.ui) {
    for (const u of state.ui) {
      if (u.kind === 'godmode' && !S.effectsSeen.has('godmode')) { S.effectsSeen.add('godmode'); toast('РЕЖИМ БОГА: перенеси любую свою фигуру куда угодно!', 'good'); }
      if (u.kind === 'mission' && !S.effectsSeen.has('mission') && state.mission) { S.effectsSeen.add('mission'); toast('Секретный приказ: доведи пешку до края!', 'good'); }
      if (u.kind === 'asteroid' && !S.effectsSeen.has('asteroid')) { S.effectsSeen.add('asteroid'); flash(); }
    }
  }
  requestAnimationFrame(() => {
    const w = $('boardHolder').clientWidth;
    if (w) document.documentElement.style.setProperty('--cell', (w / state.W) + 'px');
  });
}

/* ---------------------------------------------------------------- визуальные эффекты */
function flash() {
  const f = $('flash');
  f.classList.add('on');
  setTimeout(() => f.classList.remove('on'), 120);
}
function applyEffects(state) {
  const fx = $('boardFx');
  const holder = $('boardHolder');
  const ui = state.ui || [];
  const kinds = new Set(ui.map(u => u.kind));
  const board = $('board');

  holder.classList.remove('fx-wobble', 'fx-shake', 'fx-bw');
  board.classList.remove('fx-disco');
  board.style.transform = '';
  board.style.filter = '';

  if (kinds.has('flip')) board.style.transform = 'rotate(180deg)'; else board.style.transform = '';
  if (kinds.has('drunk')) holder.classList.add('fx-wobble');
  if (kinds.has('quake')) holder.classList.add('fx-shake');
  if (kinds.has('bw')) holder.classList.add('fx-bw');
  if (kinds.has('disco')) board.classList.add('fx-disco');
  if (kinds.has('rot90')) board.style.transform = 'rotate(90deg) scale(0.96)';
  if (kinds.has('grayPieces')) board.style.filter = 'grayscale(1)';
  if (kinds.has('hideIcons')) { /* обрабатывается в рендере фигур */ }
  if (kinds.has('bsod') && !S.effectsSeen.has('bsod')) {
    S.effectsSeen.add('bsod');
    show($('bsod'));
    setTimeout(() => hide($('bsod')), 4000);
  }
  if (kinds.has('speedrun') && !S.effectsSeen.has('speedrun')) { S.effectsSeen.add('speedrun'); toast('СПИДРАН: ивенты каждые 10 секунд!', 'warn'); }
  if (kinds.has('doomsday') && !S.effectsSeen.has('doomsday')) { S.effectsSeen.add('doomsday'); toast('СУДНЫЙ ДЕНЬ: спасайся на клетках нужного цвета!', 'warn'); }
  if (kinds.has('heli') && !S.effectsSeen.has('heli')) { S.effectsSeen.add('heli'); toast('ВЕРТОЛЁТ: обстреливает горизintoнали!', 'warn'); }
  if (kinds.has('music') && !S.effectsSeen.has('music')) { S.effectsSeen.add('music'); sfxEvent(); }

  // свет выключен — фонарик за курсором
  let lo = fx.querySelector('.fx-lightsout');
  if (kinds.has('lightsout')) {
    if (!lo) {
      lo = document.createElement('div'); lo.className = 'fx-lightsout';
      fx.appendChild(lo);
      const move = (e) => {
        const r = holder.getBoundingClientRect();
        lo.style.setProperty('--mx', ((e.clientX - r.left) / r.width * 100) + '%');
        lo.style.setProperty('--my', ((e.clientY - r.top) / r.height * 100) + '%');
      };
      holder.addEventListener('mousemove', move);
    }
  } else if (lo) lo.remove();

  // сдвиг клика
  S.clickOffset = kinds.has('offsetClick') || (state.modifiers || []).some(m => m.key === 'brokenmouse');
}

/* ---------------------------------------------------------------- клики по доске */
function cellFromEvent(e) {
  const r = $('board').getBoundingClientRect();
  if (!r.width || !S.boardN) return null;
  const col = Math.floor((e.clientX - r.left) / (r.width / S.boardN));
  const row = Math.floor((e.clientY - r.top) / (r.height / S.boardH));
  if (col < 0 || row < 0 || col >= S.boardN || row >= S.boardH) return null;
  return { col, row, real: fromDisplay(col, row) };
}

function onBoardClick(e) {
  const state = S.state;
  if (!state || state.status !== 'active' || S.spectator) return;
  unlockAudio();
  const hit = cellFromEvent(e);
  if (!hit) return;
  let { x, y } = hit.real;
  if (S.clickOffset) y = Math.min(state.H - 1, y + 1);

  const piece = state.pieces.find(p => p.x === x && p.y === y);
  if (piece && piece.tag === 'mirage') {
    wsSend({ t: 'poke', id: piece.id });
    return;
  }
  const own = piece && piece.color === S.you;
  const myTurn = state.turn === S.you || state.extraTurns > 0;
  const rescue = state.rescue && (S.hotseat || state.rescue.color === S.you) ? state.rescue : null;
  const isRescueKing = !!(rescue && piece && piece.id === rescue.kingId);

  if (S.selected) {
    const selPiece = state.pieces.find(p => p.id === S.selected);
    const moves = S.legal[S.selected] || [];
    const target = moves.find(m => m[0] === x && m[1] === y);
    const byRescue = !!(rescue && selPiece && selPiece.id === rescue.kingId);
    if (target && selPiece && (myTurn || byRescue)) {
      if (byRescue) wsSend({ t: 'rescue', from: [selPiece.x, selPiece.y], to: [x, y] });
      else wsSend({ t: 'move', from: [selPiece.x, selPiece.y], to: [x, y] });
      S.selected = null;
      renderState(state, true);
      return;
    }
    if (own && piece.id !== S.selected) S.selected = piece.id;
    else S.selected = null;
    renderState(state, true);
    return;
  }
  if (own && (myTurn || isRescueKing)) {
    S.selected = piece.id;
    sfxClick();
    renderState(state, true);
  }
}

function setupBoardInput() {
  const holder = $('boardHolder');
  holder.addEventListener('mousemove', (e) => {
    const hit = cellFromEvent(e);
    const key = hit ? hit.real.x + ',' + hit.real.y : null;
    if (key === S.hoverKey) return;
    S.hoverKey = key;
    const st = S.state;
    let cursor = 'default';
    let hoverTarget = false;
    if (st && key) {
      const p = st.pieces.find(pp => pp.x === hit.real.x && pp.y === hit.real.y);
      const isTarget = S.selected && (S.legal[S.selected] || []).some(m => m[0] === hit.real.x && m[1] === hit.real.y);
      hoverTarget = !!(isTarget || (p && p.color === S.you && (st.turn === S.you || st.extraTurns > 0)));
      cursor = hoverTarget ? 'pointer' : 'default';
    }
    for (const c of S.cells) {
      c.classList.toggle('hover', Number(c.dataset.rx) + ',' + Number(c.dataset.ry) === key && !!key);
    }
    for (const [, el] of pieceEls) {
      el.classList.toggle('hover', el.dataset.k === key && hoverTarget);
    }
    holder.style.cursor = cursor;
  });
  holder.addEventListener('mouseleave', () => {
    S.hoverKey = null;
    for (const c of S.cells) c.classList.remove('hover');
    for (const [, el] of pieceEls) el.classList.remove('hover');
    holder.style.cursor = 'default';
  });
  holder.addEventListener('click', onBoardClick);
}

/* ---------------------------------------------------------------- ход отправлен */
/* сервер пришлёт state */

/* ---------------------------------------------------------------- ивенты */
function eventArt(n) {
  return (window.ART && ART.events && ART.events[n]) || null;
}

function playArtSound(path) {
  if (!SFX.enabled) return;
  unlockAudio();
  try {
    let a = SFX.pool['file:' + path];
    if (!a) {
      a = new Audio(path);
      a.preload = 'auto';
      a.volume = 0.55;
      SFX.pool['file:' + path] = a;
    }
    const n = a.cloneNode();
    n.volume = a.volume;
    const pr = n.play();
    if (pr && pr.catch) pr.catch(() => { });
  } catch (e) { }
}

function onEvent(m) {
  const art = eventArt(m.n);
  if (SFX.enabled) {
    unlockAudio();
    if (art && art.sound) playArtSound(art.sound);
    else {
      const slot = m.n === 300 ? 'nuke' : ({ 1: 'event_boss', 2: 'event_politics', 3: 'event_mutation', 4: 'event_glitch', 5: 'event_meme' }[m.block] || 'event');
      playSlot(slot).then((ok) => { if (!ok) sfxEvent(); });
    }
  }
  soundBannerOnly(m);
}

function soundBannerOnly(m) {
  const banner = $('eventBanner');
  const art = eventArt(m.n);
  const img = $('eventImg');
  if (art && art.img) {
    if (img.getAttribute('src') !== art.img) img.src = art.img;
    img.classList.remove('hidden');
    img.onerror = () => img.classList.add('hidden');
  } else {
    img.classList.add('hidden');
    img.removeAttribute('src');
  }
  banner.querySelector('.eb-n').textContent = '#' + m.n;
  banner.querySelector('.eb-name').textContent = m.name;
  banner.querySelector('.eb-desc').textContent = m.desc || '';
  // кому досталось: показываем строку, которую написал сам движок («Санкции против белых: ...»)
  const detEl = banner.querySelector('.eb-detail');
  const line = (m.detail && m.detail.length) ? m.detail[0] : '';
  if (detEl) detEl.textContent = line;
  banner.classList.add('show');
  clearTimeout(S.bannerTimer);
  S.bannerTimer = setTimeout(() => banner.classList.remove('show'), 5200);
  flash();
}

/* король падает: анимация при мате/убийстве короля */
function fallKing(color) {
  if (!color || !S.state) return;
  const k = (S.state.pieces || []).find(p => p.type === 'k' && p.color === color && p.tag !== 'fake');
  if (!k) return;
  S.fallenId = k.id;
  const el = pieceEls.get(k.id);
  if (el) el.classList.add('fallen');
}

/* ---------------------------------------------------------------- конец партии */
function onEnd(m) {
  // панель дуэли даём показать «ТЫ ВЫСТРЕЛИЛ», но в лобби её уже не оставляем
  clearTimeout(S.endOverlayTimer);
  S.endOverlayTimer = setTimeout(clearGameOverlays, 3400);
  if (m.spectator) {
    if (m.stopped) { showLobby(); return; }
    const who = m.winner === 'w' ? 'Белые' : m.winner === 'b' ? 'Чёрные' : null;
    sfxEnd(true);
    setTimeout(() => {
      openModal('result', `
        <h2>${who ? 'Победа: ' + who : 'Ничья'}</h2>
        <p>${m.reason || ''}</p>
        <p class="muted">Бот против бота — рейтинг не меняется</p>
        <div class="modal-actions">
          <button class="btn ghost" id="bvbMenu">К режиму</button>
          <button class="btn primary" id="bvbAgain">Ещё раз</button>
        </div>`);
      $('bvbMenu').onclick = () => { closeModal(); showLobby(); };
      $('bvbAgain').onclick = () => { closeModal(); startBvb(); };
    }, 900);
    return;
  }
  if (m.aborted) {
    refreshMe();
    openModal('result', `
      <h2>${m.penalty ? 'Матч отменён · двойной штраф' : 'Матч отменён'}</h2>
      <p>${m.reason || ''}</p>
      <p class="muted">${m.delta ? 'Рейтинг: ' + (m.delta > 0 ? '+' : '') + m.delta + ' (штраф за бездействие)' : 'Рейтинг не изменился'}</p>
      <div class="modal-actions">
        <button class="btn primary" id="abortLobby">В лобби</button>
      </div>
    `);
    $('abortLobby').onclick = () => {
      closeModal();
      S.hotseat = false;
      hide($('gameScreen'));
      if (S.token) showLobby(); else show($('authScreen'));
    };
    loadLeaderboard();
    return;
  }
  if (m.hotseat) {
    const who = m.winner === 'w' ? 'Белые' : m.winner === 'b' ? 'Чёрные' : null;
    const secret = !!who && alienGambitRoll(m);
    if (!secret) sfxEnd(!!who);
    if (m.winner) fallKing(m.winner === 'w' ? 'b' : 'w');
    const openResult = () => {
      openModal('result', `
      <h2>${who ? 'Победа: ' + who : 'Ничья'}</h2>
      <p>${m.reason || ''}</p>
      <p class="muted">Игра на одном компьютере — рейтинг не меняется</p>
      <div class="modal-actions">
        <button class="btn ghost" id="hsLobby">В меню</button>
        <button class="btn primary" id="hsAgain">Ещё партию</button>
      </div>
    `);
      attachReplayButton($('modal'), who ? 'ПОБЕДА: ' + who.toUpperCase() : 'НИЧЬЯ');
      $('hsAgain').onclick = () => { closeModal(); wsSend({ t: 'hotseat', variant: S.variant || 'chaos' }); };
      $('hsLobby').onclick = () => {
        closeModal();
        S.hotseat = false;
        S.hotseatMode = false;
        S.hotseatSent = false;
        hide($('gameScreen'));
        if (S.token) showLobby(); else show($('authScreen'));
      };
    };
    if (secret) showAlienGambit(openResult); else setTimeout(openResult, 900);
    return;
  }
  const win = m.winner === m.you;
  const draw = !m.winner;
  const secret = win && alienGambitRoll(m);
  if (!secret) sfxEnd(win);
  if (!draw) fallKing(win ? (m.you === 'w' ? 'b' : 'w') : m.you);
  const ratingNow = m.rating != null ? m.rating : (S.user ? ratingIn(S.user, m.variant) : 0);
  const endMode = modeById(m.variant);
  refreshMe();
  const openResult = () => {
    openModal('result', `
    <h2>${draw ? 'Ничья' : win ? 'Победа!' : 'Поражение'}</h2>
    <p>${m.reason || ''}</p>
    <p class="muted">${m.ranked ? 'Рейтинг: ' + (m.delta >= 0 ? '+' : '') + m.delta + ' → ' + Math.round(ratingNow) : 'Тренировка — рейтинг не изменился'}</p>
    ${m.ranked && endMode ? '<p class="muted"><span>' + endMode.name + '</span></p>' : ''}
    ${m.streak ? '<p class="muted" style="color:#f0c15b">🔥 Серия: ' + m.streak + ' ' + (m.streak === 1 ? 'день' : (m.streak < 5 ? 'дня' : 'дней')) + (m.streak > 1 ? ' подряд' : '') + '</p>' : ''}
    <div class="modal-actions"><button class="btn primary" id="backToLobby">В лобби</button></div>
  `);
    attachReplayButton($('modal'), draw ? 'НИЧЬЯ' : (win ? 'ПОБЕДА' : 'ПОРАЖЕНИЕ'));
    $('backToLobby').onclick = () => { closeModal(); showLobby(); };
  };
  if (secret) showAlienGambit(openResult); else setTimeout(openResult, 900);
  loadLeaderboard();
}

/* ---------------------------------------------------------------- секретка: Alien Gambit */
/* Условие А — комбо: свой конь сам пришёл на f7/f2, его там съели, и партию ты выиграл.
   Условие Б — любой обычный победный финал с шансом 8%. */
const ALIEN_KEY = 'chaos_alien_gambit';
const ALIEN_COUNT_KEY = 'chaos_alien_gambit_count';

function alienGambitRoll(m) {
  if (m && m.alien) return true;               // секретное комбо — гарантированно
  return Math.random() < 0.08;                 // обычная победа — 8%
}

function alienGambitSeen() {
  try { return localStorage.getItem(ALIEN_KEY) === '1'; } catch (e) { return false; }
}

function markAlienGambit() {
  try {
    localStorage.setItem(ALIEN_KEY, '1');
    const n = parseInt(localStorage.getItem(ALIEN_COUNT_KEY) || '0', 10) || 0;
    localStorage.setItem(ALIEN_COUNT_KEY, String(n + 1));
  } catch (e) { }
}

function showAlienGambit(onDone) {
  const done = typeof onDone === 'function' ? onDone : function () { };
  if ($('alienOverlay')) { done(); return; }
  markAlienGambit();
  try { if (typeof stopAllAmbient === 'function') stopAllAmbient(); } catch (e) { }
  document.body.classList.add('alien-open');

  const ov = document.createElement('div');
  ov.id = 'alienOverlay';
  ov.className = 'alien-overlay';
  ov.innerHTML =
    '<div class="alien-stage">' +
      '<video id="alienVideo" src="alien-gambit.mp4" preload="auto" playsinline></video>' +
      '<div class="alien-scan"></div>' +
      '<div class="alien-glow"></div>' +
      '<div class="alien-frame"><i></i><i></i><i></i><i></i></div>' +
      '<div class="alien-tag">ALIEN GAMBIT</div>' +
    '</div>' +
    '<button class="alien-skip" id="alienSkip" type="button"><span class="alien-skip-t">Пропустить</span><span class="alien-skip-k">Esc</span></button>';
  document.body.appendChild(ov);

  const vid = $('alienVideo');
  let closed = false;
  const finish = (instant) => {
    if (closed) return;
    closed = true;
    try { vid.pause(); } catch (e) { }
    document.removeEventListener('keydown', onKey, true);
    document.body.classList.remove('alien-open');
    if (instant) { try { ov.remove(); } catch (e) { } done(); return; }
    ov.classList.add('out');
    setTimeout(() => { try { ov.remove(); } catch (e) { } done(); }, 260);
  };
  const onKey = (e) => {
    if (e.key === 'Escape' || e.key === 'Esc') { e.preventDefault(); finish(); }
  };

  $('alienSkip').onclick = () => finish();
  vid.addEventListener('ended', () => finish());
  vid.addEventListener('error', () => finish(true));
  document.addEventListener('keydown', onKey, true);

  vid.muted = false;
  vid.volume = 1;
  try {
    const pr = vid.play();
    if (pr && typeof pr.catch === 'function') pr.catch(() => finish(true));  // автоплей заблокирован — обычный экран победы
  } catch (e) { finish(true); }
}

/* ---------------------------------------------------------------- модалки */
function openModal(kind, html) {
  S.modalKind = kind;
  $('modal').className = 'modal' + (kind === 'profile' ? ' profile' : '');
  $('modal').innerHTML = html;
  show($('modalBackdrop'));
  S.modalOpen = true;
  const inp = $('modal').querySelector('input');
  if (inp) setTimeout(() => inp.focus(), 60);
}
function closeModal(kind) {
  if (kind && S.modalKind !== kind) return;
  hide($('modalBackdrop'));
  S.modalOpen = false;
  S.modalKind = null;
}
$('modalBackdrop').addEventListener('click', (e) => {
  const locked = S.modalKind === 'captcha' || S.modalKind === 'result' || S.modalKind === 'promotion';
  if (e.target === $('modalBackdrop') && !locked) closeModal();
});

function openPromotion(pr) {
  const names = { q: 'Ферзь', r: 'Ладья', b: 'Слон', n: 'Конь' };
  const choices = (pr.choices && pr.choices.length) ? pr.choices : ['q', 'r', 'b', 'n'];
  const html = '<h2>Превращение пешки</h2><p class="muted">Выбери фигуру — партия ждёт</p>' +
    '<div class="promo-row">' + choices.map(t =>
      '<button class="promo-btn" data-p="' + t + '">' + pieceSVG(t, pr.color) + '<span>' + names[t] + '</span></button>'
    ).join('') + '</div>' +
    '<p class="muted small">Не выберешь — через 30 секунд автоматически станет ферзём.</p>';
  openModal('promotion', html);
  $('modal').querySelectorAll('.promo-btn').forEach(btn => {
    btn.onclick = () => {
      wsSend({ t: 'promote', piece: btn.dataset.p });
      sfxClick();
      closeModal('promotion');
    };
  });
}

function openCaptcha(m) {
  openModal('captcha', `
    <h2>СКРИМЕР-КАПЧА</h2>
    <p>Реши за 2 секунды, иначе атака отменяется!</p>
    <p style="font-size:26px;font-weight:900;color:#fff">${m.a} + ${m.b} = ?</p>
    <input id="captchaInput" type="number" inputmode="numeric" autocomplete="off">
    <div class="modal-actions">
      <button class="btn ghost" id="captchaCancel">Отмена</button>
      <button class="btn primary" id="captchaOk">Ответить</button>
    </div>
  `);
  setTimeout(() => { const i = $('captchaInput'); if (i) i.focus(); }, 40);
  const submit = () => {
    const val = $('captchaInput') ? $('captchaInput').value : '';
    wsSend({ t: 'captchaAnswer', answer: Number(val) });
    closeModal('captcha');
  };
  $('captchaOk').onclick = submit;
  $('captchaCancel').onclick = () => closeModal('captcha');
  $('captchaInput').onkeydown = (e) => { if (e.key === 'Enter') submit(); };
  clearTimeout(S.captchaTimer);
  S.captchaTimer = setTimeout(() => { if (S.modalKind === 'captcha') { closeModal('captcha'); toast('Время вышло — атака отменена', 'warn'); } }, 2000);
}

function openWireBomb(b) {
  if (S.modalKind === 'wire') { S.wireBombUntil = b.until; return; }
  openModal('wire', `
    <h2>БОМБА С ПРОВОДАМИ</h2>
    <p>Перережь правильный провод, пока не рвануло!</p>
    <div class="modal-actions">
      <button class="btn" style="background:#ca3431" data-wire="0">Красный</button>
      <button class="btn" style="background:#2f6fc4" data-wire="1">Синий</button>
      <button class="btn" style="background:#4f9a3f" data-wire="2">Зелёный</button>
    </div>
  `);
  $('modal').querySelectorAll('[data-wire]').forEach(btn => {
    btn.onclick = () => { wsSend({ t: 'defuse', wire: Number(btn.dataset.wire) }); closeModal('wire'); };
  });
  S.wireBombUntil = b.until;
  clearTimeout(S.wireTimer);
  S.wireTimer = setTimeout(() => { if (S.modalKind === 'wire') closeModal('wire'); }, Math.max(1000, b.until - Date.now()));
}

/* ---------------------------------------------------------------- кнопки игры */
$('resignBtn').addEventListener('click', () => {
  if (S.spectator) { wsSend({ t: 'stopbvb' }); return; }
  openModal('confirm', `
    <h2>Сдаться?</h2>
    <p>Это засчитывается как поражение и снижает рейтинг.</p>
    <div class="modal-actions">
      <button class="btn ghost" id="noResign">Продолжить</button>
      <button class="btn danger" id="yesResign">Сдаться</button>
    </div>
  `);
  $('noResign').onclick = () => closeModal();
  $('yesResign').onclick = () => { wsSend({ t: 'resign' }); closeModal(); };
});
$('flipBtn').addEventListener('click', () => {
  S.flipUser = !S.flipUser;
  S.flip = !S.flip;
  if (S.state) renderState(S.state, true);
});
$('undoBtn').addEventListener('click', () => wsSend({ t: 'undo' }));
$('nukeBtn').addEventListener('click', () => {
  sfxNuke();
  wsSend({ t: 'nuke' });
  $('nukeBtn').classList.add('hidden');
});

/* ---------------------------------------------------------------- активность мыши */
window.addEventListener('mousemove', () => {
  const now = Date.now();
  if (now - S.lastPing < 3000) return;
  S.lastPing = now;
  wsSend({ t: 'ping' });
});
window.addEventListener('touchstart', () => wsSend({ t: 'ping' }), { passive: true });

/* ---------------------------------------------------------------- таймеры */
setInterval(() => {
  const st = S.state;
  if (!st || st.status !== 'active') return;
  if (st.nextEventAt) {
    const left = Math.max(0, st.nextEventAt - Date.now());
    $('eventCountdown').textContent = (left / 1000).toFixed(1);
    const total = st.eventEvery || 25000;
    $('eventBar').style.width = Math.min(100, (left / total) * 100) + '%';
  }
}, 100);

/* ---------------------------------------------------------------- кнопка звука */
const soundBtn = $('soundBtn');
function applySoundBtn() {
  soundBtn.textContent = SFX.enabled ? '🔊' : '🔇';
  soundBtn.classList.toggle('off', !SFX.enabled);
}
soundBtn.addEventListener('click', () => {
  SFX.enabled = !SFX.enabled;
  localStorage.setItem('cc_sound', SFX.enabled ? '1' : '0');
  applySoundBtn();
  if (SFX.enabled) { unlockAudio(); playMoveSound(false); }
});
applySoundBtn();
setupBoardInput();

/* ---------------------------------------------------------------- старт */
(async function boot() {
  if (S.token) {
    try {
      const data = await api('/api/me');
      applyUser(data.user);
      enterLobby();
      return;
    } catch (e) {
      localStorage.removeItem('chaos_token');
      S.token = null;
    }
  }
  show($('authScreen'));
})();
