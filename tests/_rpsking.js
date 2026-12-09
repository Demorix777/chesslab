'use strict';
/* Ивент «Камень-ножницы-бумага» и король:
   в классике короля нельзя убить вообще (только мат) — КНБ не исключение;
   в режиме «Убить короля» король гибнет по-настоящему и партия сразу кончается. */
const E = require('../src/engine');

let fails = 0;
const fail = (m) => { fails++; console.log('FAIL ' + m); };

const realNow = Date.now;
let vnow = realNow();
Date.now = () => vnow;
const advance = (ms, g, times) => { for (let i = 0; i < (times || 1); i++) { vnow += ms; if (g) E.tick(g); } };

// король бьёт врага, бот в КНБ всегда показывает «бумагу» (rng 0.99)
function scene(mode, botRoll) {
  const g = E.createGame({ seed: 9, mode });
  g.pieces = []; g.holes = new Set(); g.lava = new Set(); g.slow = new Set(); g.blocked = [];
  g.rules.rps = true;
  g.rng = () => botRoll;
  const wk = E.addPiece(g, 'w', 'k', 0, 0);
  const br = E.addPiece(g, 'b', 'r', 0, 1);
  E.addPiece(g, 'b', 'k', 7, 7);
  g.turn = 'w';
  const res = E.applyMove(g, 'w', { x: 0, y: 0 }, { x: 0, y: 1 });
  return { g, wk, br, res };
}

// ---------- 1) классика: король проиграл КНБ — остаётся жив, атака отменена
{
  const { g } = scene('classic', 0.99);
  if (!g.rps) fail('1: КНБ не открылось');
  E.resolveRps(g, 'rock');           // камень против бумаги — проигрыш
  const alive = !!E.findKing(g, 'w');
  console.log('1) классика, король проиграл: жив', alive, '| статус', g.status, '| ход', g.turn, '|', g.log.slice(-1)[0].text);
  if (!alive) fail('1: в классике короля убили через КНБ');
  if (g.status !== 'active') fail('1: партия закончилась, хотя король жив');
  if (g.turn !== 'b') fail('1: ход не перешёл к сопернику');
  if (!/не убить/.test(g.log.map(l => l.text).join(' '))) fail('1: в логе нет объяснения, почему король выжил');
}

// ---------- 2) классика: король выиграл КНБ — врага съедает, сам жив
{
  const { g, br } = scene('classic', 0.99);
  E.resolveRps(g, 'scissors');       // ножницы бьют бумагу
  const rookDead = !g.pieces.some(p => p.id === br.id);   // на клетке уже стоит король
  console.log('2) классика, король выиграл: ладья съедена', rookDead, '| король жив', !!E.findKing(g, 'w'), '| статус', g.status);
  if (!rookDead) fail('2: атака короля не прошла, хотя он выиграл КНБ');
  if (!E.findKing(g, 'w')) fail('2: король пострадал при победе');
  if (g.status !== 'active') fail('2: партия кончилась без причины');
}

// ---------- 3) «Убить короля»: КНБ убивает короля и партия сразу кончается
{
  const { g, wk } = scene('kill', 0.99);
  E.resolveRps(g, 'rock');
  const alive = !!E.findKing(g, 'w');
  console.log('3) убить короля: жив', alive, '| статус', g.status, '| победитель', g.winner, '|', g.endReason);
  if (alive) fail('3: в режиме «Убить короля» король должен погибнуть');
  if (g.status !== 'finished') fail('3: партия не закончилась после смерти короля');
  if (g.winner !== 'b') fail('3: победа не отдана чёрным');
  if (!/камень-ножницы-бумага/.test(g.endReason || '')) fail('3: причина конца не упоминает КНБ');
}

// ---------- 4) классика: таймаут КНБ (не выбрал) — король тоже выживает
{
  const { g } = scene('classic', 0.99);
  E.resolveRps(g, null);
  console.log('4) классика, таймаут: король жив', !!E.findKing(g, 'w'), '| статус', g.status);
  if (!E.findKing(g, 'w')) fail('4: на таймауте короля убили в классике');
  if (g.status !== 'active') fail('4: партия закончилась на таймауте');
}

// ---------- 5) стресс: в классике КНБ никогда не убивает короля
{
  let duels = 0, killed = 0;
  for (let seed = 1; seed <= 250; seed++) {
    const g = E.createGame({ seed, mode: 'classic' });
    g.pieces = []; g.holes = new Set(); g.lava = new Set(); g.slow = new Set(); g.blocked = [];
    g.rules.rps = true;
    const roll = ((seed * 41) % 100) / 100;
    g.rng = () => roll;
    E.addPiece(g, 'w', 'k', 3, 3);
    E.addPiece(g, 'b', 'r', 3, 4);
    E.addPiece(g, 'b', 'k', 7, 7);
    g.turn = 'w';
    const res = E.applyMove(g, 'w', { x: 3, y: 3 }, { x: 3, y: 4 });
    if (!g.rps) continue;
    duels++;
    const choices = [null, 'rock', 'scissors', 'paper'];
    E.resolveRps(g, choices[seed % 4]);
    if (!E.findKing(g, 'w') || !E.findKing(g, 'b')) killed++;
    if (g.status !== 'active') { killed++; console.log('  ! партия кончилась в классике, seed', seed, g.endReason); }
  }
  console.log('5) классика: дуэлей', duels, '| смертей короля', killed);
  if (killed) fail('5: в классике КНБ убил короля ' + killed + ' раз');
}

console.log(fails ? ('ПРОБЛЕМ: ' + fails) : 'КНБ И КОРОЛЬ — ОК');
process.exit(fails ? 1 : 0);
