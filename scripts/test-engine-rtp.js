/**
 * BETADRiX Trader — RTP verification against the REAL engine (src/lib/traderEngine.ts).
 *
 * Unlike the other scripts (which re-implement the engine in JS), this one transpiles
 * the actual TypeScript sources, so it catches regressions in the live trajectory code.
 *
 * Verifies:
 * 1. The market path never exceeds the round's crash multiplier.
 * 2. A fixed-target auto-cashout strategy (cash out the first frame the path reaches
 *    the target) never returns more than the configured RTP (1 - houseEdge).
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const root = path.join(__dirname, '..');

function loadModule(relPath, deps) {
  let src = fs.readFileSync(path.join(root, relPath), 'utf8');
  src = src.replace(/^import .*?;\r?\n/gm, '');
  const out = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const mod = { exports: {} };
  const names = Object.keys(deps);
  new Function('module', 'exports', ...names, out)(mod, mod.exports, ...names.map((n) => deps[n]));
  return mod.exports;
}

const security = loadModule('src/lib/security.ts', {});
const { TraderRoundEngine } = loadModule('src/lib/traderEngine.ts', {
  validateHouseEdge: security.validateHouseEdge,
  validateEconomicsVersion: security.validateEconomicsVersion,
});

const FRAME = 1 / 60;
const ROUNDS = 40000;
const TARGETS = [1.05, 1.1, 1.5, 2, 5];
const EDGES = [4, 10];
// Statistical slack for 40k rounds (low targets have low variance; high targets more)
const TOLERANCE = 0.02;

console.log('--- TEST 1: Path never exceeds crash multiplier ---');
for (let i = 0; i < ROUNDS; i++) {
  const e = new TraderRoundEngine({ seed: `ceil_${i}`, houseEdge: 4 });
  const crash = e.getCrashMultiplier();
  const d = e.getDurationSeconds();
  for (let t = FRAME; t < d; t += FRAME) {
    const m = e.computeMultiplierAtTime(t);
    assert(m <= crash, `round ${i}: multiplier ${m} at t=${t.toFixed(3)} exceeds crash ${crash}`);
  }
}
console.log(`PASSED: ${ROUNDS} rounds, path always <= crash multiplier.\n`);

console.log('--- TEST 2: Auto-cashout RTP never exceeds 1 - houseEdge ---');
for (const edge of EDGES) {
  const maxRtp = 1 - edge / 100;
  for (const target of TARGETS) {
    let payout = 0;
    for (let i = 0; i < ROUNDS; i++) {
      const e = new TraderRoundEngine({ seed: `rtp_${edge}_${i}`, houseEdge: edge });
      const d = e.getDurationSeconds();
      for (let t = FRAME; t < d; t += FRAME) {
        if (e.computeMultiplierAtTime(t) >= target) {
          payout += target;
          break;
        }
      }
    }
    const rtp = payout / ROUNDS;
    console.log(`  edge ${edge}% target ${target}x: RTP ${(rtp * 100).toFixed(2)}% (max ${(maxRtp * 100).toFixed(2)}%)`);
    assert(rtp <= maxRtp + TOLERANCE, `edge ${edge}% target ${target}x: RTP ${rtp} exceeds ${maxRtp}`);
  }
}
console.log('PASSED: RTP bounded by configured house edge.\n');

console.log('ALL REAL-ENGINE RTP TESTS PASSED');
