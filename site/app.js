// Browser host: it draws the buffer Blood fills and holds no game state.

const DOTS = 200;
const STRIDE = 3; // x, y, radius
const FIELD = 1000;
const TICK_MS = 1000 / 60;
const MAX_TICKS = 5; // after a long stall, slow down instead of catching up

const canvas = document.getElementById("field");
const ctx = canvas.getContext("2d");
const hud = document.getElementById("hud");

let view = { scale: 1, x: 0, y: 0 };

function resize() {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(canvas.clientWidth * ratio);
  canvas.height = Math.round(canvas.clientHeight * ratio);
  const scale = Math.min(canvas.width, canvas.height) / FIELD;
  view = { scale, x: (canvas.width - FIELD * scale) / 2, y: (canvas.height - FIELD * scale) / 2 };
}

function draw(dots) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);

  ctx.fillStyle = "#1d2a38";
  ctx.fillRect(FIELD / 2 - 40, FIELD / 2 - 40, 80, 80); // the server

  ctx.fillStyle = "#ff5d5d";
  ctx.beginPath();
  for (let i = 0; i < dots.length; i += STRIDE) {
    const x = dots[i];
    const y = dots[i + 1];
    const r = dots[i + 2];
    ctx.moveTo(x + r, y);
    ctx.arc(x, y, r, 0, Math.PI * 2);
  }
  ctx.fill();
}

async function boot() {
  const response = await fetch("game.wasm");
  if (!response.ok) throw new Error(`game.wasm: HTTP ${response.status}`);
  const { instance } = await WebAssembly.instantiate(await response.arrayBuffer(), {});
  const wasm = instance.exports;
  wasm.__wasm_call_ctors?.();

  const buffer = wasm.blood_alloc(DOTS * STRIDE * 4, 16) >>> 0;
  const world = wasm.g_new(BigInt(Date.now()));
  if (!buffer || !world) throw new Error("out of memory");

  let last = performance.now();
  let pending = 0;
  const stats = { since: last, frames: 0, worst: 0, blood: 0, draw: 0 };

  function frame(now) {
    const elapsed = now - last;
    last = now;
    pending = Math.min(pending + elapsed, MAX_TICKS * TICK_MS);
    const ticks = Math.floor(pending / TICK_MS);
    pending -= ticks * TICK_MS;

    const t0 = performance.now();
    const count = wasm.g_frame(world, ticks, buffer, DOTS * STRIDE) >>> 0;
    const t1 = performance.now();
    // A fresh view each frame: growing wasm memory detaches old ones.
    draw(new Float32Array(wasm.memory.buffer, buffer, count * STRIDE));
    const t2 = performance.now();

    stats.frames += 1;
    stats.worst = Math.max(stats.worst, elapsed);
    stats.blood += t1 - t0;
    stats.draw += t2 - t1;
    if (now - stats.since >= 1000) {
      const fps = (stats.frames * 1000) / (now - stats.since);
      hud.textContent =
        `${count} dots  ${fps.toFixed(0)} fps\n` +
        `worst frame ${stats.worst.toFixed(0)} ms\n` +
        `blood ${(stats.blood / stats.frames).toFixed(2)} ms\n` +
        `draw  ${(stats.draw / stats.frames).toFixed(2)} ms`;
      Object.assign(stats, { since: now, frames: 0, worst: 0, blood: 0, draw: 0 });
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

window.addEventListener("resize", resize);
resize();
boot().catch((error) => {
  console.error(error);
  hud.textContent = `could not start: ${error.message}`;
});
