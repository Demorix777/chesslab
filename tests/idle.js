'use strict';
/* Проверка: долгий простой отменяет матч, рейтинг не меняется. */
const WebSocket = require('ws');
const BASE = process.env.BASE || 'http://localhost:8099';
const WSBASE = BASE.replace('http', 'ws');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function reg(name, pass) {
  const r = await fetch(BASE + '/api/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, pass }),
  });
  const j = await r.json();
  if (!r.ok) {
    const l = await fetch(BASE + '/api/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, pass }),
    });
    return l.json();
  }
  return j;
}

function client(token) {
  const c = { ws: new WebSocket(`${WSBASE}/ws?token=${encodeURIComponent(token)}`), notices: [], ended: null, lastState: null, you: null, moves: 0 };
  c.ws.on('message', (raw) => {
    const m = JSON.parse(raw.toString());
    if (m.t === 'matched') c.you = m.you;
    if (m.t === 'state') { c.lastState = m.state; if (m.state.turn === m.you) c.you2 = m.you; }
    if (m.t === 'notice') c.notices.push(m.text);
    if (m.t === 'end') c.ended = m;
  });
  c.send = (o) => { if (c.ws.readyState === 1) c.ws.send(JSON.stringify(o)); };
  return c;
}

(async () => {
  const stamp = Date.now().toString(36).slice(-4);
  const A = await reg('idleA' + stamp, 'pass1234');
  const B = await reg('idleB' + stamp, 'pass1234');
  const rA = A.user.rating, rB = B.user.rating;
  const a = client(A.token), b = client(B.token);
  await sleep(500);
  a.send({ t: 'queue' }); b.send({ t: 'queue' });
  await sleep(2000);
  if (!a.you || !b.you) { console.error('нет матча'); process.exit(1); }
  console.log('матч', a.you, 'vs', b.you, '| рейтинги до:', rA, rB);

  // A двигается, B молчит (не шлёт ping вообще)
  const t0 = Date.now();
  while (Date.now() - t0 < 30000 && !a.ended && !b.ended) {
    const st = a.lastState;
    if (st && st.status === 'active' && st.turn === a.you) {
      const ids = Object.keys(st.legal || {});
      if (ids.length) {
        const id = ids[0];
        const p = st.pieces.find(x => x.id === id);
        const mv = st.legal[id][0];
        if (p && mv) { a.send({ t: 'move', from: [p.x, p.y], to: [mv[0], mv[1]] }); a.moves++; }
      }
    }
    a.send({ t: 'ping' });
    await sleep(500);
  }
  console.log('предупреждение B:', b.notices.slice(0, 1));
  console.log('A:', a.ended && JSON.stringify({ aborted: a.ended.aborted, delta: a.ended.delta, reason: a.ended.reason }));
  console.log('B:', b.ended && JSON.stringify({ aborted: b.ended.aborted, delta: b.ended.delta, reason: b.ended.reason }));

  const lb = await (await fetch(BASE + '/api/leaderboard')).json();
  const ra = (lb.top.find(u => u.name === 'idleA' + stamp) || {}).rating;
  const rb = (lb.top.find(u => u.name === 'idleB' + stamp) || {}).rating;
  console.log('рейтинги после:', ra, rb);

  const ok = !!(a.ended && b.ended && a.ended.aborted && b.ended.aborted
    && a.ended.delta === 0 && b.ended.delta === 0
    && ra === rA && rb === rB);
  console.log(ok ? 'ОТМЕНА ПО ПРОСТОЮ ОК' : 'ОТМЕНА ПО ПРОСТОЮ ПРОВАЛЕНА');
  process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
