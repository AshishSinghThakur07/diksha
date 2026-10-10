// server/src/subscription/clock.js
// The ONE source of "now" for every subscription decision (trial window, billing period, grace, lapse).
// It is the SERVER clock — the browser's clock is never consulted. Tests can freeze/advance it.
//
//   const { now } = require('./clock');   now() → Date
//   setClock(() => new Date('2026-12-01T00:00:00Z'));  …  resetClock();

let source = () => new Date();

const now = () => new Date(source().getTime());

/** Test hook: replace the clock with a function returning a Date. */
const setClock = (fn) => {
  if (typeof fn !== 'function') throw new TypeError('setClock expects a function returning a Date');
  source = fn;
};

const resetClock = () => {
  source = () => new Date();
};

module.exports = { now, setClock, resetClock };
