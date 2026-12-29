/** Public surface of the simulation. Everything outside src/sim imports from here. */
export * from './vocab.js';
export * from './catalog.js';
export * from './config.js';
export * from './geometry.js';
export * from './ip.js';
export { canPlace, checkConnect } from './physical.js';
export { analyze, wifiAt } from './analyze.js';
export { trace } from './trace.js';
export { evaluate, select } from './requirements.js';
export { commandsFor, runCommand } from './terminal.js';
