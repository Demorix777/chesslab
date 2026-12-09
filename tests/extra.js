'use strict';
/* Проверка экстра-времени: 3 раза по 30 секунд, потом отказ. */
const WebSocket = require('ws');
const BASE = process.env.BASE || 'http://localhost:8097';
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
  const c = { ws: new WebSocket(`${WSBASE}/ws?token=${encodeURIComponent(token)}`), you: null, state: null, notices: [], ended: null };
  c.ws.on('message', (raw) => {
    const m = JSON.parse(raw.toString());
    if (m.t === 'matched') c.you = m.you;
    if (m.t === 'state') c.state = m.state;
    if (m.t === 'notice') c.notices.push(m.text);
    if (m.t === 'end') c.ended = m;
  });
  c.send = (o) => { if (c.ws.readyState === 1) c.ws.send(JSON.stringify(o)); };
  return c;
}

(async () => {
  const stamp = Date.now().toString(36).slice(-4);
  const A = await reg('xaA' + stamp, 'pass1234');
  const B = await reg('xaB' + stamp, 'pass1234');
  const a = client(A.token), b = client(B.token);
  await sleep(400);
  a.send({ t: 'queue' }); b.send({ t: 'queue' });
  await sleep(1800);
  if (!a.you || !b.you) { console.error('нет матча'); process.exit(1); }

  // A ходит, пока очередь не дойдёт до B
  const t0 = Date.now();
  while (Date.now() - t0 < 8000) {
    const st = a.state;
    if (st && st.status === 'active' && st.turn === a.you) {
      const ids = Object.keys(st.legal || {});
      if (ids.length) {
        const p = st.pieces.find(x => x.id === ids[0]);
        const mv = st.legal[ids[0]][0];
        if (p && mv) a.send({ t: 'move', from: [p.x, p.y], to: [mv[0], mv[1]] });
      }
    }
    a.send({ t: 'ping' });
    if (b.state && b.state.turn === b.you) break;
    await sleep(400);
  }
  if (!(b.state && b.state.turn === b.you)) { console.error('ход не дошёл до B'); process.exit(1); }
  console.log('старт: extraLeft =', b.state.extraLeft, '| idleLeft =', Math.round(b.state.idleLeft / 1000) + 'с');

  b.send({ t: 'extra' }); await sleep(1200);
  console.log('после 1-го:  extraLeft =', b.state.extraLeft, '| idleLeft =', Math.round(b.state.idleLeft / 1000) + 'с');

  b.send({ t: 'extra' }); await sleep(1200);
  b.send({ t: 'extra' }); await sleep(1200);
  console.log('после 3-х:  extraLeft =', b.state.extraLeft, '| idleLeft =', Math.round(b.state.idleLeft / 1000) + 'с');
  console.log('соперник видит уведомление:', a.notices.some(t => /\+30|Экстра|Соперник/.test(t)));

  b.send({ t: 'extra' }); await sleep(900);
  const denied = b.notices.some(t => /закончилось/i.test(t));
  console.log('4-я попытка отклонена:', denied);

  const ok = b.state.extraLeft === 0 && denied && Math.round(b.state.idleLeft / 1000) > 10;
  console.log(ok ? 'ЭКСТРА-ВРЕМЯ ОК' : 'ЭКСТРА-ВРЕМЯ ПРОВАЛЕНО');
  process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
