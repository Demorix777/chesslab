'use strict';
/* ChessLab — каталог режимов (геймодов).
   У каждого режима свой рейтинг Эло и свой лидерборд.
   rule     — правила победы: 'classic' (шах и мат, короля не убить) | 'kill' (король — обычная фигура)
   events   — false: ивентов нет; иначе { blocks: [номера блоков] | null (все), slow: множитель интервала }
   rated    — режим участвует в рейтинге (бот-vs-бот — нет, это зрелище) */
const VARIANTS = [
  { id: 'chess', icon: '♞', name: 'Классика', rule: 'classic', rated: true, events: false, level: 0,
    desc: 'Обычные шахматы без ивентов. Шах и мат, пат, превращение — всё как положено.' },
  { id: 'kill', icon: '♚', name: 'Убить короля', rule: 'kill', rated: true, events: false, level: 0,
    desc: 'Обычные шахматы, но король — просто фигура: шахов нет, выигрывает тот, кто съест короля.' },
  { id: 'lite', icon: '🌪', name: 'Лёгкий хаос', rule: 'classic', rated: true, level: 1,
    events: { blocks: [3, 5], slow: 2.4 },
    desc: 'Ивент раз в минуту, только мутации правил и школьный угар — без боссов и войн.' },
  { id: 'chaos', icon: '🔥', name: 'Полный хаос', rule: 'classic', rated: true, level: 2,
    events: { blocks: null, slow: 1 },
    desc: 'Каждые 25 секунд случайный ивент из всех 301. Классический режим ChessLab.' },
  { id: 'killchaos', icon: '☠', name: 'Хаос: убить короля', rule: 'kill', rated: true, level: 3,
    events: { blocks: null, slow: 1 },
    desc: 'Полный хаос, но король не защищён — съешь его, пока он не сбежал.' },
  { id: 'giants', icon: '🛸', name: 'Боссы и техника', rule: 'classic', rated: true, level: 3,
    events: { blocks: [1], slow: 1 },
    desc: 'Тематический пакет: бутылка, танк, НЛО и прочие гигантские объекты.' },
  { id: 'wars', icon: '⚔', name: 'Войны и политика', rule: 'classic', rated: true, level: 3,
    events: { blocks: [2], slow: 1 },
    desc: 'Тематический пакет: фракции, революции, экономика и санкции на доске.' },
  { id: 'mutations', icon: '🧬', name: 'Мутации', rule: 'classic', rated: true, level: 3,
    events: { blocks: [3], slow: 1 },
    desc: 'Тематический пакет: ходы фигур ломаются и меняются на лету.' },
  { id: 'glitch', icon: '📺', name: 'Глюки интерфейса', rule: 'classic', rated: true, level: 3,
    events: { blocks: [4], slow: 1 },
    desc: 'Тематический пакет: таймеры, геометрия доски и сам интерфейс сходят с ума.' },
  { id: 'school', icon: '🎒', name: 'Школьный угар', rule: 'classic', rated: true, level: 3,
    events: { blocks: [5], slow: 1 },
    desc: 'Тематический пакет: мемы, капча, физрук и абсолютный бред.' },
  { id: 'botvbot', icon: '🤖', name: 'Бот против бота', rule: 'classic', rated: false, spectate: true, level: 4,
    desc: 'Смотри, как играют два бота. Выбери сложность каждого, скорость и режим партии. Без рейтинга.' },
];

const BY_ID = new Map(VARIANTS.map(v => [v.id, v]));

/* неизвестный id → полный хаос (так играли до режимов) */
function getVariant(id) { return BY_ID.get(id) || BY_ID.get('chaos'); }
function ratedIds() { return VARIANTS.filter(v => v.rated).map(v => v.id); }

module.exports = { VARIANTS, BY_ID, getVariant, ratedIds };
