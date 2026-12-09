'use strict';
/* Живая проверка ивента #185 через настоящий сервер: регистрируем временный аккаунт,
   играем с ботом, форсим ивент, смотрим присланное состояние.
   ВНИМАНИЕ: создаёт аккаунт TestShrink185 в data/users.json — после проверки удалить
   его из файла и перезапустить сервер (иначе тестовый игрок остаётся в базе). */
const http = require('http');
const WebSocket = require('ws');

const HOST = '127.0.0.1', PORT = Number(process.env.PORT || 8099);
const NAME = 'TestShrink185';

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

(async () => {
  const reg = await post('/api/register', { name: NAME, pass: 'shrink185' });
  if (reg.status !== 200) { console.log('регистрация не удалась:', reg.status, JSON.stringify(reg.body)); process.exit(1); }
  const token = reg.body.token;

  const ws = new WebSocket(`ws://${HOST}:${PORT}/ws?token=${encodeURIComponent(token)}`);
  let latest = null, events = [];
  const waitFor = (pred, ms = 6000) => new Promise((resolve, reject) => {
    const t0 = Date.now();
    const timer = setInterval(() => {
      if (pred()) { clearInterval(timer); resolve(); }
      else if (Date.now() - t0 > ms) { clearInterval(timer); reject(new Error('таймаут ожидания')); }
    }, 50);
  });

  ws.on('message', (raw) => {
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (m.t === 'state') latest = m.state;
    if (m.t === 'event') events.push(m);
    if (m.t === 'error') console.log('ошибка от сервера:', m.msg);
  });

  await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
  ws.send(JSON.stringify({ t: 'bot', level: 1, mode: 'classic' }));
  await waitFor(() => latest && latest.pieces && latest.pieces.length);
  console.log('партия с ботом началась:', latest.W + 'x' + latest.H, latest.pieces.length, 'фигур');

  ws.send(JSON.stringify({ t: 'debugEvent', n: 185 }));
  await waitFor(() => latest && latest.W === 6, 6000);
  console.log('после ивента:', latest.W + 'x' + latest.H, latest.pieces.length, 'фигур');
  console.log('баннер:', JSON.stringify(events.map(e => e.name)));

  const kings = latest.pieces.filter(p => p.type === 'k');
  const cells = new Set(latest.pieces.map(p => p.x + ',' + p.y));
  const bad = [];
  if (kings.filter(k => k.color === 'w').length !== 1) bad.push('нет одного белого короля');
  if (kings.filter(k => k.color === 'b').length !== 1) bad.push('нет одного чёрного короля');
  if (cells.size !== latest.pieces.length) bad.push('две фигуры на одной клетке');
  for (const p of latest.pieces) if (p.x < 0 || p.y < 0 || p.x >= latest.W || p.y >= latest.H) bad.push(`фигура за доской ${p.color}${p.type}@${p.x},${p.y}`);
  const kw = kings.find(k => k.color === 'w'), kb = kings.find(k => k.color === 'b');
  if (kw && kb && Math.max(Math.abs(kw.x - kb.x), Math.abs(kw.y - kb.y)) <= 1) bad.push('короли стоят рядом');
  console.log('короли:', kw ? kw.x + ',' + kw.y : '—', '|', kb ? kb.x + ',' + kb.y : '—');
  console.log('фигур по цветам: w', latest.pieces.filter(p => p.color === 'w').length, 'b', latest.pieces.filter(p => p.color === 'b').length);

  ws.close();
  console.log(bad.length ? 'ПРОБЛЕМЫ: ' + bad.join('; ') : 'ЖИВАЯ ПРОВЕРКА ОК');
  process.exit(bad.length ? 1 : 0);
})().catch(e => { console.log('упало:', e.message); process.exit(1); });
