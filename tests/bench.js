
const E = require('../src/engine');
const g = E.createGame({seed: 42});
let t = Date.now();
for (let i=0;i<200;i++) { E.legalMovesFor(g, g.turn); }
console.log('200 x legalMovesFor(8x8):', Date.now()-t, 'ms');
const ev = require('../src/events');
for (let i=0;i<15;i++) ev.pickEvent(g).apply(g, 'w');
t = Date.now();
for (let i=0;i<200;i++) { E.legalMovesFor(g, g.turn); }
console.log('200 x legalMovesFor(после 15 ивентов):', Date.now()-t, 'ms', 'pieces', g.pieces.length, 'obstacles', g.obstacles.length);
