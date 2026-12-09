'use strict';
/* Реестр всех 300 ивентов CHAOS CHESS. */
const lists = [
  require('./events1'),
  require('./events2'),
  require('./events3'),
  require('./events4'),
  require('./events5'),
];
const EVENTS = [].concat(...lists).sort((a, b) => a.n - b.n);

const BY_ID = new Map(EVENTS.map(e => [e.n, e]));
const BLOCK_NAMES = {
  1: 'Гигантские объекты, боссы и транспорт',
  2: 'Войны, фракции, политика и экономика',
  3: 'Мутации и слом правил движения',
  4: 'Хаос интерфейса, таймеров и геометрии',
  5: 'Школьный угар и абсолютный бред',
};

// Переделанные вручную ивенты: помечаются галочкой ✓ в списке. Убрать отметки — очистить Set.
const REWORKED = new Set([1, 2, 3, 7, 138, 231, 241, 272, 273, 291, 300, 301]);

// редкость: финальные ивенты — реже
function weightOf(e) {
  if (e.n === 300) return 0.15;
  if (e.n >= 241) return 1.1;
  return 1;
}

function pickEvent(g, avoidLast = 12) {
  if (!EVENTS.length) return null;
  const recent = new Set((g.eventsFired || []).slice(-avoidLast).map(x => x.n));
  const all = g.eventBlocks ? EVENTS.filter(e => g.eventBlocks.includes(e.block)) : EVENTS;
  if (!all.length) return null;
  let pool = all.filter(e => !recent.has(e.n));
  if (!pool.length) pool = all.slice();
  const total = pool.reduce((s, e) => s + weightOf(e), 0);
  let r = g.rng() * total;
  for (const e of pool) {
    r -= weightOf(e);
    if (r <= 0) return e;
  }
  return pool[pool.length - 1];
}

module.exports = { EVENTS, BY_ID, BLOCK_NAMES, pickEvent, REWORKED };
