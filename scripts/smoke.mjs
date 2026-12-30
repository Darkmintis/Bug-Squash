// Load site/game.wasm the way the page does and check that it works.
//   node scripts/smoke.mjs
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const DOTS = 200;
const STRIDE = 3;

const bytes = await readFile(new URL("../site/game.wasm", import.meta.url));
assert.deepEqual(WebAssembly.Module.imports(new WebAssembly.Module(bytes)), [], "no host imports");

const { instance } = await WebAssembly.instantiate(bytes, {});
const wasm = instance.exports;
wasm.__wasm_call_ctors?.();

const ptr = wasm.blood_alloc(DOTS * STRIDE * 4, 16) >>> 0;
assert.notEqual(ptr, 0, "blood_alloc failed");
const world = wasm.g_new(42n);
assert.notEqual(world, 0n, "g_new failed");

const frame = () => new Float32Array(wasm.memory.buffer, ptr, DOTS * STRIDE).slice();

// The slice length is an element count, and a short buffer is respected.
assert.equal(wasm.g_frame(world, 0, ptr, DOTS * STRIDE), DOTS);
assert.equal(wasm.g_frame(world, 0, ptr, 10), 3);

assert.equal(wasm.g_frame(world, 0, ptr, DOTS * STRIDE), DOTS);
const before = frame();
assert.equal(wasm.g_frame(world, 1, ptr, DOTS * STRIDE), DOTS);
const after = frame();
assert.notDeepEqual(after, before, "dots moved");
assert.ok(after.every((v) => v >= 0 && v <= 1000), "values inside the field");

const FRAMES = 20000;
const start = performance.now();
for (let i = 0; i < FRAMES; i++) wasm.g_frame(world, 1, ptr, DOTS * STRIDE);
const microseconds = ((performance.now() - start) * 1000) / FRAMES;

assert.equal(wasm.g_frame(0n, 1, ptr, DOTS * STRIDE), 0, "a bad handle writes nothing");

console.log(`ok: ${bytes.length} byte module, ${microseconds.toFixed(1)} us per frame for ${DOTS} dots`);
