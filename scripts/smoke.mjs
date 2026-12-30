// Load site/game.wasm the way the page does and play it a little.
//   node scripts/smoke.mjs
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const HEADER = 9;
const BUG_STRIDE = 10;
const EVENT_STRIDE = 5;
const CAPACITY = 1850;

const bytes = await readFile(new URL("../site/game.wasm", import.meta.url));
assert.deepEqual(WebAssembly.Module.imports(new WebAssembly.Module(bytes)), [], "no host imports");

const { instance } = await WebAssembly.instantiate(bytes, {});
const wasm = instance.exports;
wasm.__wasm_call_ctors?.();

const buffer = wasm.blood_alloc(CAPACITY * 4, 16) >>> 0;
assert.notEqual(buffer, 0, "blood_alloc failed");
const world = wasm.g_new(42n, 1000, 2000);
assert.notEqual(world, 0n, "g_new failed");

function frame(ticks) {
  const written = wasm.g_frame(world, ticks, buffer, CAPACITY) >>> 0;
  const view = new Float32Array(wasm.memory.buffer, buffer, written).slice();
  const [health, maxHealth, score, combo, multiplier, squashed, seconds, bugs, events] = view;
  return { view, health, maxHealth, score, combo, multiplier, squashed, seconds, bugs, events };
}

function tapFirstBug(state) {
  wasm.g_down(world, 1, state.view[HEADER], state.view[HEADER + 1]);
  wasm.g_up(world, 1);
}

let state = frame(60);
assert.equal(state.health, state.maxHealth);
assert.ok(state.bugs >= 1, "a bug spawned");

tapFirstBug(state);
state = frame(0);
assert.equal(state.squashed, 1, "a tap squashes");
assert.equal(state.score, 10);
assert.equal(state.events, 1, "the squash is reported");
assert.equal(frame(0).events, 0, "and only once");

wasm.g_down(world, 2, 0, 0);
assert.ok(wasm.g_move(world, 2, 300, 0) < 100, "a swipe uses up blade");
wasm.g_up(world, 2);

wasm.g_resize(world, 2000, 1000);
for (let i = 0; i < 60; i++) state = frame(60);
assert.equal(state.health, 0, "an idle run ends");

wasm.g_reset(world, 43n);
state = frame(0);
assert.equal(state.health, state.maxHealth, "restart restores health");
assert.equal(state.score, 0);
assert.equal(state.bugs, 0);

// Speed with a crowded screen: play by tapping now and then.
const FRAMES = 6000;
let busiest = 0;
const started = performance.now();
for (let i = 0; i < FRAMES; i++) {
  state = frame(1);
  busiest = Math.max(busiest, state.bugs);
  if (i % 30 === 0 && state.bugs) tapFirstBug(state);
  if (state.health === 0) wasm.g_reset(world, BigInt(i));
}
const microseconds = ((performance.now() - started) * 1000) / FRAMES;

wasm.g_reset(world, 7n);
const kinds = new Set();
for (let tick = 0; tick < 75 * 60; tick++) {
  state = frame(1);
  for (let i = 0; i < state.bugs; i++) kinds.add(state.view[HEADER + i * BUG_STRIDE + 5]);
  if (state.health === 0) break;
  // hit whatever is on screen, a few times a second, swiping race pairs together
  if (tick % 5 || !state.bugs) continue;
  const bugs = Array.from({ length: state.bugs }, (_, i) => state.view.subarray(HEADER + i * BUG_STRIDE, HEADER + (i + 1) * BUG_STRIDE));
  const target = bugs.filter((b) => b[0] > 0 && b[0] < 2000 && b[1] > 0 && b[1] < 1000 && (b[5] !== 4 || b[8]))
    .sort((a, b) => Math.hypot(a[0] - 1000, a[1] - 500) - Math.hypot(b[0] - 1000, b[1] - 500))[0];
  if (!target) continue;
  wasm.g_down(world, 3, target[0], target[1]);
  const partner = target[5] === 3 && bugs.find((b) => b !== target && b[9] === target[9]);
  if (partner) wasm.g_move(world, 3, partner[0], partner[1]);
  wasm.g_up(world, 3);
}
assert.deepEqual([...kinds].sort(), [0, 1, 2, 3, 4], "every kind of bug turns up within 75 s");

const samples = wasm.blood_alloc(30000 * 4, 16) >>> 0;
for (let kind = 0; kind < 9; kind++) {
  const length = wasm.g_sound(kind, 22050, samples, 30000) >>> 0;
  const clip = new Float32Array(wasm.memory.buffer, samples, length);
  assert.ok(length > 1500 && clip.some((v) => Math.abs(v) > 0.2), `sound ${kind} is audible`);
  assert.ok(clip.every((v) => v >= -1 && v <= 1), `sound ${kind} stays in range`);
}

assert.equal(wasm.g_frame(0n, 1, buffer, CAPACITY), 0, "a bad handle writes nothing");
assert.ok(HEADER + 150 * BUG_STRIDE + 64 * EVENT_STRIDE <= CAPACITY, "the buffer holds a full screen");

console.log(`ok: ${bytes.length} byte module, ${microseconds.toFixed(1)} us per frame, up to ${busiest} bugs`);
