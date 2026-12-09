'use strict';
/* Карта арта CHAOS CHESS.
   Всё, что здесь указано, игра подхватывает без пересборки. Пути — от папки public/.
   Если файла нет или он не загрузился, остаётся встроенный вариант (SVG-фигура / эмодзи / синтез-звук).

   bosses — картинка объекта ивента (ключ = имя объекта из событий):
     'Гигантская бутылка': 'art/bosses/bottle.webp'

   pieces — свои фигуры (ключ = цвет+тип):
     wq: 'art/pieces/wq.svg'

   events — СВОЙ ЗВУК И СВОЯ КАРТИНКА НА КАЖДЫЙ ИВЕНТ (ключ = номер ивента 1..300):
     1: { img: 'art/events/1-bottle.webp', sound: 'sounds/events/1-bottle.mp3' },
     17: { sound: 'sounds/events/17-portal.ogg' },   // только звук
     250: { img: 'art/events/250-cat.webp' },        // только картинка

   Картинка ивента показывается в баннере события и в списке ивентов в лобби.
   Звук ивента важнее звука блока. Если для ивента ничего не указано — играет
   звук его блока (event_boss / event_politics / event_mutation / event_glitch / event_meme).
*/

const ART = {
  bosses: {
    'Гигантская бутылка': 'art/bosses/bottle.webp',
    'Танк «Маус»': 'art/bosses/tank-v.svg',
  },
  pieces: {
    // wq: 'art/pieces/wq.svg',
  },
  ads: {
    garage: 'art/ads/garage.jpg',
    trash: 'art/ads/trash.jpg',
    flat: 'art/ads/flat.jpg',
  },
  events: {
    301: { img: 'art/events/301-lava.jpg', sound: 'sounds/events/301-lava.mp3' },
    // 1: { img: 'art/events/1-bottle.webp', sound: 'sounds/events/1-bottle.mp3' },
    // 250: { img: 'art/events/250-cat.webp', sound: 'sounds/events/250-cat.mp3' },
    // 300: { sound: 'sounds/events/300-apocalypse.mp3' },
  },
};

/* чтобы карта была видна из app.js (const не попадает в window сам) */
if (typeof window !== 'undefined') window.ART = ART;
