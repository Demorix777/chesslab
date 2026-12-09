'use strict';
/* Двойной штраф за бездействие: тот, кто не ходил, теряет вдвое больше. */
const WebSocket = require('ws');
const BASE = process.env.BASE || 'http://localhost:8096';
const WSBASE = BASE.replace('http', 'ws');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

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
function client(token) {
  const c = { ws: new WebSocket(`${WSBASE}/ws?token=${encodeURIComponent(token)}`), you: null, st: null, ended: null };
  c.ws.on('message', (raw) => {
    const m = JSON.parse(raw.toString());
    if (m.t === 'matched') c.you = m.you;
    if (m.t === 'state') c.st = m.state;
    if (m.t === 'end') c.ended = m;
  });
  c.send = (o) => { if (c.ws.readyState === 1) c.ws.send(JSON.stringify(o)); };
  return c;
}

(async () => {
  const stamp = process.env.TAG || 'pen';
  const A = await reg('pA' + stamp, 'pass1234');
  const B = await reg('pB' + stamp, 'pass1234');
  console.log('стартовые рейтинги:', A.user.rating, B.user.rating);
  const a = client(A.token), b = client(B.token);
  await sleep(400);
  a.send({ t: 'queue' }); b.send({ t: 'queue' });
  await sleep(1800);
  if (!a.you || !b.you) { console.error('нет матча'); process.exit(1); }
  // A играет, B молчит до отмены
  const t0 = Date.now();
  while (Date.now() - t0 < 25000 && !a.ended && !b.ended) {
    if (a.st && a.st.status === 'active' && a.st.turn === a.you) {
      const ids = Object.keys(a.st.legal || {});
      if (ids.length) {
        const p = a.st.pieces.find(x => x.id === ids[0]);
        const mv = a.st.legal[ids[0]][0];
        if (p && mv) a.send({ t: 'move', from: [p.x, p.y], to: [mv[0], mv[1]] });
      }
    }
    a.send({ t: 'ping' });
    await sleep(500);
  }
  const lb = await (await fetch(BASE + '/api/leaderboard')).json();
  const rA = (lb.top.find(u => u.name === 'pA' + stamp) || {}).rating;
  const rB = (lb.top.find(u => u.name === 'pB' + stamp) || {}).rating;
  console.log('A ended:', JSON.stringify({ delta: a.ended && a.ended.delta, penalty: a.ended && a.ended.penalty }));
  console.log('B ended:', JSON.stringify({ delta: b.ended && b.ended.delta, penalty: b.ended && b.ended.penalty, reason: b.ended && b.ended.reason }));
  console.log('рейтинги после:', rA, rB);
  const offender = b.you ? 'b' : 'a';
  const ok = !!(a.ended && b.ended && a.ended.aborted && b.ended.aborted
    && (rA === 1000) && (rB < 1000) && (rB <= 1000 - 2 * 16 + 3));
  console.log(ok ? 'ДВОЙНОЙ ШТРАФ ОК (бездействовал B: ' + rB + ')' : 'ДВОЙНОЙ ШТРАФ ПРОВАЛЕН');
  process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
