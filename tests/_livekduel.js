'use strict';
/* Живая проверка дуэли королей в партии с ботом:
   1) если человек не жмёт «СТРЕЛЯТЬ» — бот выстреливает сам (раньше он молчал);
   2) если человек жмёт первым — выигрывает человек.
   Требует запущенного сервера с CHAOS_DEBUG=1 (иначе сервер откажет в debugKduel).
   ВНИМАНИЕ: создаёт аккаунт TestKduel в data/users.json — после проверки удалить. */
const http = require('http');
const WebSocket = require('ws');

const HOST = '127.0.0.1', PORT = Number(process.env.PORT || 8099);
const NAME = 'TestKduel';

function post(path, body) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req = http.request({ host: HOST, port: PORT, path, method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } }, (res) => {
      let out = '';
      res.on('data', c => out += c);
      res.on('end', () => { try { resolve({ status: res.statusCode, body: JSON.parse(out || '{}') }); } catch (e) { resolve({ status: res.statusCode, body: out }); } });
    });
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

async function round(pressImmediately) {
  const reg = await post('/api/register', { name: NAME + (pressImmediately ? 'A' : 'B'), pass: 'kduel' + (pressImmediately ? 'a' : 'b') });
  if (reg.status !== 200) throw new Error('регистрация: ' + reg.status + ' ' + JSON.stringify(reg.body));
  const token = reg.body.token;
  const ws = new WebSocket(`ws://${HOST}:${PORT}/ws?token=${encodeURIComponent(token)}`);
  let state = null, end = null, you = null, duelAt = 0;
  ws.on('message', (raw) => {
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (m.t === 'matched') { you = m.you; }
    if (m.t === 'state') { state = m.state; if (you == null) you = m.you; if (state.kduel && !duelAt) duelAt = Date.now(); }
    if (m.t === 'end') end = m;
    if (m.t === 'error') console.log('  сервер:', m.msg);
  });
  await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
  ws.send(JSON.stringify({ t: 'bot', level: 'normal', mode: 'classic' }));

  const waitFor = (pred, ms) => new Promise((resolve) => {
    const t0 = Date.now();
    const timer = setInterval(() => {
      if (pred() || Date.now() - t0 > ms) { clearInterval(timer); resolve(!!pred()); }
    }, 40);
  });

  await waitFor(() => state && state.pieces && state.pieces.length, 6000);
  ws.send(JSON.stringify({ t: 'debugKduel' }));
  await waitFor(() => state && state.kduel, 4000);
  const t0 = Date.now();
  if (pressImmediately && state.kduel && !state.kduel.result) {
    ws.send(JSON.stringify({ t: 'kduel' }));
    if (state.kduel) state.kduel.__pressed = true;
  }
  const finished = await waitFor(() => end, 8000);
  const res = end ? { reason: end.reason, winner: end.winner, you } : null;
  ws.close();
  return { ms: Date.now() - t0, finished, res, pressed: !!pressImmediately };
}

(async () => {
  let bad = 0;
  const a = await round(false);
  console.log('человек не жмёт:', JSON.stringify(a));
  if (!a.finished) { bad++; console.log('  ПРОБЛЕМА: дуэль не разрешилась — бот так и не выстрелил'); }
  else if (!/дуэли/.test(a.res.reason || '')) { bad++; console.log('  ПРОБЛЕМА: партия кончилась не дуэлью:', a.res.reason); }
  else if (a.res.winner === a.res.you) { bad++; console.log('  ПРОБЛЕМА: выиграл человек, который не нажимал'); }

  const b = await round(true);
  console.log('человек жмёт первым:', JSON.stringify(b));
  if (!b.finished) { bad++; console.log('  ПРОБЛЕМА: дуэль не разрешилась'); }
  else if (b.res.winner !== b.res.you) { bad++; console.log('  ПРОБЛЕМА: нажавший первым проиграл'); }

  console.log(bad ? 'ПРОВАЛЕНО: ' + bad : 'ДУЭЛИ ОК');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('упало:', e.message); process.exit(1); });
