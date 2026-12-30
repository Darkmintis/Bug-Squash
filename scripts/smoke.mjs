// Load site/game.wasm the way the page does and play it a little.
//   node scripts/smoke.mjs
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const HEADER = 9;
const BUG_STRIDE = 5;
const CAPACITY = 1100;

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

const samples = wasm.blood_alloc(30000 * 4, 16) >>> 0;
for (let kind = 0; kind < 5; kind++) {
  const length = wasm.g_sound(kind, 22050, samples, 30000) >>> 0;
  const clip = new Float32Array(wasm.memory.buffer, samples, length);
  assert.ok(length > 3000 && clip.some((v) => Math.abs(v) > 0.2), `sound ${kind} is audible`);
  assert.ok(clip.every((v) => v >= -1 && v <= 1), `sound ${kind} stays in range`);
}

assert.equal(wasm.g_frame(0n, 1, buffer, CAPACITY), 0, "a bad handle writes nothing");
assert.ok(HEADER + 150 * BUG_STRIDE + 64 * 4 <= CAPACITY, "the buffer holds a full screen");

console.log(`ok: ${bytes.length} byte module, ${microseconds.toFixed(1)} us per frame, up to ${busiest} bugs`);
