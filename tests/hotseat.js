'use strict';
/* Тест режима «на одном компьютере»: без аккаунта, без рейтинга. */
const WebSocket = require('ws');
const BASE = process.env.BASE || 'http://localhost:8099';
const WSBASE = BASE.replace('http', 'ws');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const ws = new WebSocket(`${WSBASE}/ws?mode=hotseat`);
let states = 0, ends = null, ready = false, last = null, events = 0;

ws.on('message', (raw) => {
  const m = JSON.parse(raw.toString());
  if (m.t === 'hotseatReady') ready = true;
  if (m.t === 'state') { states++; last = m; }
  if (m.t === 'event') events++;
  if (m.t === 'end') ends = m;
  if (m.t === 'error') console.log('server error:', m.msg);
  if (m.t === 'authFail') console.log('authFail — гостевой режим не пустил');
});

function send(o) { if (ws.readyState === 1) ws.send(JSON.stringify(o)); }

function pick(state) {
  const L = state.legal || {};
  const id = Object.keys(L)[0];
  if (!id) return null;
  const p = state.pieces.find(x => x.id === id);
  const mv = L[id][0];
  if (!p || !mv) return null;
  return { t: 'move', from: [p.x, p.y], to: [mv[0], mv[1]] };
}

(async () => {
  await sleep(600);
  send({ t: 'hotseat', mode: 'kill' });
  await sleep(800);
  if (!ready || !last) { console.error('hotseat не стартовал'); process.exit(1); }
  console.log('старт: you =', last.you, '| hotseat =', last.hotseat, '| ranked =', last.ranked, '| mode =', last.state.mode);

  const seenColors = new Set();
  let moves = 0;
  for (let i = 0; i < 10; i++) {
    const st = last.state;
    if (!st || st.status !== 'active') break;
    if (st.turn !== last.you) { console.log('рассинхрон: ход', st.turn, 'you', last.you); break; }
    seenColors.add(last.you);
    const mv = pick(st);
    if (!mv) break;
    send(mv);
    moves++;
    await sleep(350);
  }
  console.log('ходов сделано:', moves, '| ходы по очереди за:', Array.from(seenColors).join(' и '), '| states:', states);

  send({ t: 'resign' });
  await sleep(900);
  console.log('конец:', ends && JSON.stringify({ hotseat: ends.hotseat, winner: ends.winner, reason: ends.reason, delta: ends.delta }));
  const ok = ready && moves >= 2 && ends && ends.hotseat === true && ends.ranked === false
    && last.state.mode === 'kill';
  console.log(ok ? 'HOTSEAT ОК' : 'HOTSEAT ПРОВАЛЕН');
  process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
