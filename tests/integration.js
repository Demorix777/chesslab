'use strict';
/* Интеграционный тест: два аккаунта, матчмейкинг, партия, ивенты, рейтинг. */
const WebSocket = require('ws');
const BASE = process.env.BASE || 'http://localhost:8099';
const WSBASE = BASE.replace('http', 'ws');

async function reg(name, pass) {
  const r = await fetch(BASE + '/api/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, pass }),
  });
  if (r.ok) return r.json();
  const l = await fetch(BASE + '/api/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, pass }),
  });
  return l.json();
}

function client(token, tag) {
  const c = { tag, states: 0, events: 0, ended: null, color: null, token, ws: null, lastState: null, eventsList: [] };
  c.ws = new WebSocket(`${WSBASE}/ws?token=${encodeURIComponent(token)}`);
  c.ws.on('message', (raw) => {
    const m = JSON.parse(raw.toString());
    if (m.t === 'matched') { c.color = m.you; c.matched = m; }
    if (m.t === 'state') { c.states++; c.lastState = m.state; c.you = m.you; }
    if (m.t === 'event') { c.events++; c.eventsList.push(m.name); }
    if (m.t === 'end') c.ended = m;
    if (m.t === 'error') console.log(`[${tag}] error: ${m.msg}`);
    if (m.t === 'hello') c.user = m.user;
  });
  c.send = (o) => { if (c.ws.readyState === 1) c.ws.send(JSON.stringify(o)); };
  return c;
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function pickMove(state, color) {
  const legal = state.legal || {};
  const ids = Object.keys(legal);
  if (!ids.length) return null;
  const id = ids[Math.floor(Math.random() * ids.length)];
  const p = state.pieces.find(x => x.id === id);
  if (!p) return null;
  const ms = legal[id];
  const m = ms[Math.floor(Math.random() * ms.length)];
  return { t: 'move', from: [p.x, p.y], to: [m[0], m[1]] };
}

(async () => {
  const stamp = Date.now().toString(36).slice(-4);
  const A = await reg('testerA' + stamp, 'pass1234');
  const B = await reg('testerB' + stamp, 'pass1234');
  if (!A.token || !B.token) { console.error('рег/логин не удался', A, B); process.exit(1); }
  console.log('аккаунты созданы, рейтинг:', A.user.rating, B.user.rating);

  const ca = client(A.token, 'A');
  const cb = client(B.token, 'B');
  await sleep(600);
  ca.send({ t: 'queue' });
  cb.send({ t: 'queue' });
  await sleep(2500);
  if (!ca.matched || !cb.matched) { console.error('матч не найден'); process.exit(1); }
  console.log('матч:', ca.matched.you, 'vs', cb.matched.you, '| ranked:', ca.matched.ranked);

  let moves = 0;
  const t0 = Date.now();
  while (Date.now() - t0 < 16000) {
    for (const c of [ca, cb]) {
      const st = c.lastState;
      if (!st || st.status !== 'active') continue;
      if (st.turn !== c.you && !(st.extraTurns > 0)) continue;
      if (c.pending && Date.now() - c.pendingAt < 400) continue;
      const mv = pickMove(st, c.you);
      if (mv) { c.send(mv); c.pending = true; c.pendingAt = Date.now(); moves++; }
    }
    await sleep(250);
  }
  console.log(`ходов отправлено: ${moves}, states A/B: ${ca.states}/${cb.states}, ивентов: A=${ca.events} B=${cb.events}`);
  console.log('ивенты:', ca.eventsList.join(' | ').slice(0, 300));

  const st = ca.lastState;
  console.log('доска:', st.W + 'x' + st.H, 'фигур:', st.pieces.length, 'боссов:', st.obstacles.length, 'модификаторов:', st.modifiers.length);
  if (ca.events === 0) console.log('ВНИМАНИЕ: ивенты не приходили');

  // сдача → проверяем рейтинг
  ca.send({ t: 'resign' });
  await sleep(1500);
  console.log('результат A:', ca.ended && JSON.stringify({ winner: ca.ended.winner, delta: ca.ended.delta, rating: ca.ended.rating, reason: ca.ended.reason }));
  console.log('результат B:', cb.ended && JSON.stringify({ winner: cb.ended.winner, delta: cb.ended.delta, rating: cb.ended.rating }));

  const lb = await (await fetch(BASE + '/api/leaderboard')).json();
  console.log('лидерборд:', lb.top.map(u => `${u.name}:${u.rating}`).join(', '));
  const ok = !!(ca.ended && cb.ended && ca.ended.delta !== 0 && ca.states > 5);
  console.log(ok ? 'ИНТЕГРАЦИЯ ОК' : 'ИНТЕГРАЦИЯ ПРОВАЛЕНА');
  process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
