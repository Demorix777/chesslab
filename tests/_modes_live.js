'use strict';
/* Живая проверка режимов ChessLab через HTTP+WS (нужен запущенный сервер).
   Создаёт тестовые аккаунты tst_a/tst_b — после прогона удалить из data/users.json и перезапустить сервер. */
const WebSocket = require('ws');
const base = 'http://localhost:' + (process.env.PORT || 8099);
const wsBase = base.replace('http', 'ws');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fails++; };
const post = async (p, b, tok) => (await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: JSON.stringify(b) })).json();
const get = async (p, tok) => (await fetch(base + p, { headers: tok ? { Authorization: 'Bearer ' + tok } : {} })).json();
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function client(token) {
  const ws = new WebSocket(`${wsBase}/ws?token=${encodeURIComponent(token)}`);
  const c = { ws, msgs: [], last: {} };
  ws.on('message', (d) => { const m = JSON.parse(d); c.msgs.push(m); c.last[m.t] = m; });
  c.send = (o) => ws.send(JSON.stringify(o));
  c.wait = async (t, ms = 4000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (c.last[t]) return c.last[t]; await sleep(50); } return null; };
  c.open = () => new Promise(r => ws.on('open', r));
  return c;
}

(async () => {
  const modes = (await get('/api/modes')).modes;
  ok(modes.length === 11 && modes.some(m => m.id === 'botvbot'), 'api/modes: 11 режимов');

  let ra = await post('/api/register', { name: 'tst_a', pass: 'pass1234' });
  if (ra.error) ra = await post('/api/login', { name: 'tst_a', pass: 'pass1234' });
  let rb = await post('/api/register', { name: 'tst_b', pass: 'pass1234' });
  if (rb.error) rb = await post('/api/login', { name: 'tst_b', pass: 'pass1234' });
  ok(ra.token && rb.token, 'регистрация двух аккаунтов');

  // профиль
  const png = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBD';
  const pr = await post('/api/profile', { bio: 'Привет  из   теста', avatar: png }, ra.token);
  ok(pr.user && pr.user.bio === 'Привет из теста' && pr.user.avatar === png, 'профиль: bio и аватар сохраняются');
  const bad = await post('/api/profile', { avatar: 'http://evil/x.png' }, ra.token);
  ok(!!bad.error, 'профиль: левый avatar отклонён');
  const pu = await get('/api/user?name=tst_a');
  ok(pu.user && pu.user.name === 'tst_a' && !pu.user.hash, 'api/user без секретов');

  // матч в «Классике»: ивентов быть не должно, рейтинг только в chess
  const A = client(ra.token), B = client(rb.token);
  await Promise.all([A.open(), B.open()]);
  A.send({ t: 'queue', variant: 'chess', level: 'normal' });
  B.send({ t: 'queue', variant: 'chess', level: 'normal' });
  const ma = await A.wait('matched'), mb = await B.wait('matched');
  ok(ma && mb && ma.variant === 'chess', 'матчмейкинг: оба в «Классике»');
  const st = await A.wait('state');
  ok(st && st.state.noEvents === true && st.state.variant === 'chess', 'state: noEvents=true в Классике');
  ok(st.opponent && st.opponent.avatar !== undefined, 'opponent содержит avatar');
  await sleep(2500);
  ok(!A.msgs.some(m => m.t === 'event'), 'в Классике ивентов нет');
  // сдаёмся → рейтинг пишется только в chess
  const loser = ma.you === 'w' ? A : B;
  loser.send({ t: 'resign' });
  const ea = await A.wait('end'); await B.wait('end');
  ok(ea && ea.ranked && ea.variant === 'chess' && ea.delta !== 0, 'конец партии: ranked, variant=chess, delta=' + (ea && ea.delta));
  await sleep(600);
  const meA = (await get('/api/me', ra.token)).user;
  ok(meA.ratings.chess && meA.ratings.chess.games === 1 && !meA.ratings.chaos, 'рейтинг только в chess: ' + JSON.stringify(meA.ratings));
  ok(meA.rating === meA.ratings.chess.rating && meA.bestMode === 'chess', 'rating = лучший, bestMode=chess');
  const lb = await get('/api/leaderboard?mode=chess');
  ok(lb.top.length === 2 && lb.mode === 'chess', 'лидерборд chess: 2 игрока');
  const lb2 = await get('/api/leaderboard?mode=chaos');
  ok(lb2.top.length === 0, 'лидерборд chaos пуст');

  // разные режимы не матчатся
  A.last = {}; B.last = {};
  A.send({ t: 'queue', variant: 'chess' }); B.send({ t: 'queue', variant: 'kill' });
  await sleep(1500);
  ok(!A.last.matched && !B.last.matched, 'chess и kill не матчатся между собой');
  A.send({ t: 'cancel' }); B.send({ t: 'cancel' });
  await sleep(300);

  // бот без рейтинга в Классике
  A.last = {};
  A.send({ t: 'bot', level: 'easy', variant: 'chess' });
  const mbot = await A.wait('matched');
  ok(mbot && mbot.ranked === false && mbot.variant === 'chess', 'бот в Классике: ranked=false');
  A.send({ t: 'resign' });
  const eb = await A.wait('end');
  ok(eb && eb.ranked === false && eb.delta === 0, 'партия с ботом не меняет рейтинг');
  A.last = {};

  // бот против бота
  A.send({ t: 'botvbot', white: 'easy', black: 'easy', speed: 'fast', variant: 'chess' });
  const mv = await A.wait('matched');
  ok(mv && mv.spectator === true && mv.players && mv.players.w, 'bvb: matched spectator');
  await sleep(4000);
  const sp = A.last.state;
  ok(sp && sp.spectator === true && sp.state.ply >= 4, 'bvb: боты ходят (ply=' + (sp && sp.state.ply) + ')');
  A.send({ t: 'move', from: [4, 1], to: [4, 3] });
  const before = A.last.state.state.ply;
  await sleep(300);
  A.send({ t: 'stopbvb' });
  const es = await A.wait('end');
  ok(es && es.spectator && es.stopped, 'bvb: stopbvb останавливает показ');
  const meA2 = (await get('/api/me', ra.token)).user;
  ok(meA2.ratings.chess.games === 1, 'bvb/бот не трогают рейтинг');

  // bvb с хаосом: ивенты идут, партия доходит до конца или не виснет
  A.last = {};
  A.send({ t: 'botvbot', white: 'normal', black: 'normal', speed: 'fast', variant: 'chaos' });
  await A.wait('matched');
  await sleep(6000);
  const s1 = A.last.state && A.last.state.state.ply;
  await sleep(3000);
  const s2 = A.last.state && A.last.state.state.ply;
  ok(s2 > s1 || (A.last.end), 'bvb хаос: партия идёт (ply ' + s1 + ' → ' + s2 + ')');
  A.send({ t: 'stopbvb' });
  await sleep(300);

  A.ws.close(); B.ws.close();
  console.log(fails ? 'ПРОВАЛОВ: ' + fails : 'ВСЁ ОК');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
