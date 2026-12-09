'use strict';
/* Минималистичные фигуры: инлайн-SVG, один цвет заливки + тонкий контур.
   Если захочешь заменить на нарисованный сет — положи файлы в public/pieces/
   и подмени body в PIECES ниже на <image href="pieces/wq.svg" .../>. */

const PIECES = {
  p: `
    <circle cx="50" cy="27" r="13"/>
    <path d="M37 42h26l-4 15 13 21H28l13-21z"/>
    <rect x="27" y="78" width="46" height="11" rx="4"/>`,
  r: `
    <path d="M27 20h11v10h6V20h12v10h6V20h11v24H27z"/>
    <path d="M32 44h36l-3 30H35z"/>
    <rect x="25" y="74" width="50" height="12" rx="4"/>`,
  /* низкополигональная голова коня: морда слева, ухо сверху */
  n: `
    <path d="M68 84V52l-6-16-6-14-6 8-6-10-4 14-12 8 6 8 10 6-14 14v20z"/>`,
  b: `
    <circle cx="50" cy="17" r="6"/>
    <path fill-rule="evenodd" d="M50 24c11 9 15 21 14 32H36c-1-11 3-23 14-32zM45 40l11 13h-6l-7-9z"/>
    <rect x="34" y="56" width="32" height="9" rx="4"/>
    <path d="M41 65h18l8 13H33z"/>
    <rect x="27" y="78" width="46" height="10" rx="4"/>`,
  q: `
    <circle cx="27" cy="26" r="5"/><circle cx="50" cy="19" r="5"/><circle cx="73" cy="26" r="5"/>
    <path d="M27 29l7 29h32l7-29-13 17-10-24-10 24z"/>
    <rect x="34" y="56" width="32" height="9" rx="4"/>
    <path d="M39 65h22l8 13H31z"/>
    <rect x="25" y="78" width="50" height="10" rx="4"/>`,
  k: `
    <path d="M46 6h8v12h12v8H54v12h-8V26H34v-8h12z"/>
    <path d="M32 50l5 18h26l5-18-10 9-8-13-8 13z"/>
    <rect x="36" y="68" width="28" height="7" rx="3"/>
    <rect x="25" y="78" width="50" height="10" rx="4"/>`,
  '?': `
    <circle cx="50" cy="50" r="26"/>`,
};

const PIECE_NAMES = { p: 'пешка', n: 'конь', b: 'слон', r: 'ладья', q: 'ферзь', k: 'король', '?': 'силуэт' };

/* Собирает SVG нужного цвета. color: 'w' | 'b' | 'x' */
function pieceSVG(type, color, opts) {
  const body = PIECES[type] || PIECES['?'];
  const cls = color === 'w' ? 'pw' : color === 'b' ? 'pb' : 'px';
  const o = opts || {};
  return `<svg class="psvg ${cls}${o.masked ? ' masked' : ''}${o.glow ? ' glow' : ''}" viewBox="0 0 100 100" aria-hidden="true">${body}</svg>`;
}
