// Film the real game for the trailer, one frame at a time, and mix its soundtrack.
//   node video/capture.mjs [out-dir]
// The page and the rules are the real ones; a script does the playing. Writes
// gameplay.mp4 and trailer.wav. Needs Node 22+, Chrome and ffmpeg.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const site = path.join(here, "..", "site");
const out = path.resolve(process.argv[2] ?? path.join(here, "out"));

const FPS = 60;
// Seconds of each part of the trailer. Keep in step with film/trailer.blood.
const TITLE = 2.6;
const PLAY = 10;
const FALL = 3.2;
const END = 3.6;
const WARMUP = 57; // seconds played before filming: the Heisenbug arrives 3 s in
const SEED = 1767000000000;

const CHROME = [
  process.env.CHROME,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].find((p) => p && existsSync(p));
if (!CHROME) throw new Error("Chrome not found: set CHROME to its path");

// ── Runs inside the page, before app.js ─────────────────────────────────────

function inPage(seed) {
  // A clock that only moves when we say, and repeatable randomness.
  let clock = 1000;
  const waiting = [];
  performance.now = () => clock;
  Date.now = () => seed;
  let random = 7;
  Math.random = () => (random = (random * 16807) % 2147483647) / 2147483647;
  window.requestAnimationFrame = (callback) => waiting.push(callback);
  Element.prototype.setPointerCapture = () => {}; // script-made pointers cannot be captured

  // Remember each sound the game starts.
  window.__sounds = [];
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (to, ...rest) {
    if (this instanceof AudioBufferSourceNode) this.gainNode = to;
    return connect.call(this, to, ...rest);
  };
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (when = 0) {
    window.__sounds.push({
      at: clock,
      delay: Math.max(0, when - this.context.currentTime),
      ms: Math.round(this.buffer.duration * 1000),
      rate: this.playbackRate.value,
      gain: this.gainNode?.gain?.value ?? 1,
    });
    return start.call(this, when);
  };

  // Keep a copy of what Blood wrote each frame, so the player script can aim.
  const instantiate = WebAssembly.instantiate;
  WebAssembly.instantiate = async (...args) => {
    const { instance } = await instantiate(...args);
    const real = instance.exports;
    const g_frame = (world, ticks, at, capacity) => {
      const written = real.g_frame(world, ticks, at, capacity);
      window.__view = new Float32Array(real.memory.buffer, at, written).slice();
      return written;
    };
    return { instance: { exports: { ...real, g_frame } } };
  };

  // The player. It slashes through clusters, swipes race pairs together, taps
  // stragglers, and goes for the Heisenbug when it stands.
  const unit = () => 1000 / Math.min(innerWidth, innerHeight);
  let stroke = null;
  let rest = 0;

  function fire(type, point) {
    document.getElementById("field").dispatchEvent(
      new PointerEvent(type, { pointerId: 1, clientX: point.x / unit(), clientY: point.y / unit(), bubbles: true }),
    );
  }

  function visibleBugs() {
    const view = window.__view;
    const w = innerWidth * unit();
    const h = innerHeight * unit();
    const bugs = [];
    for (let i = 0; i < (view?.[7] ?? 0); i++) {
      // x, y, ..., kind at 5, mood at 8, pair at 9: see game/sim.blood
      const [x, y, , , , kind, , , mood, pair] = view.subarray(9 + i * 10, 19 + i * 10);
      if (x > 20 && x < w - 20 && y > 110 && y < h - 20) {
        bugs.push({ x, y, kind, mood, pair, d: Math.hypot(x - w / 2, y - h / 2) });
      }
    }
    return bugs.sort((a, b) => a.d - b.d);
  }

  const length = (points) => points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - points[i].x, p.y - points[i].y), 0);

  function orders(items) {
    if (items.length < 2) return [items];
    return items.flatMap((item, i) => orders(items.filter((_, j) => j !== i)).map((rest) => [item, ...rest]));
  }

  /** The shortest path through `targets`, cut into one point per frame. */
  function slash(targets) {
    let route = orders(targets).sort((a, b) => length(a) - length(b))[0];
    while (route.length > 2 && length(route) > 760) route = route.slice(0, -1);
    const beyond = (from, to) => {
      const d = Math.hypot(to.x - from.x, to.y - from.y) || 1;
      return { x: to.x + ((to.x - from.x) / d) * 60, y: to.y + ((to.y - from.y) / d) * 60 };
    };
    const points = [beyond(route[1], route[0]), ...route, beyond(route.at(-2), route.at(-1))];
    const samples = [points[0]];
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      const steps = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 85));
      for (let s = 1; s <= steps; s++) samples.push({ x: a.x + ((b.x - a.x) * s) / steps, y: a.y + ((b.y - a.y) * s) / steps });
    }
    return samples;
  }

  function swipe(targets) {
    stroke = { points: slash(targets), next: 1 };
    fire("pointerdown", stroke.points[0]);
  }

  function tap(bug) {
    fire("pointerdown", bug);
    fire("pointerup", bug);
    rest = 9;
  }

  function play() {
    if (stroke) {
      const point = stroke.points[stroke.next++];
      if (point) return fire("pointermove", point);
      fire("pointerup", stroke.points.at(-1));
      stroke = null;
      rest = 14;
      return;
    }
    if (rest > 0) return void rest--;
    const all = visibleBugs();
    const boss = all.find((b) => b.kind === 4 && b.mood);
    const bugs = all.filter((b) => b.kind !== 4);
    if (boss && !(bugs[0]?.d < 230)) return tap(boss);
    if (!bugs.length) return;
    const half = bugs.find((b) => b.kind === 3 && b.d < 560);
    const other = half && bugs.find((b) => b !== half && b.pair === half.pair);
    if (other) return swipe([half, other]);
    const near = bugs.filter((b) => b.d < 560 && b.kind !== 3);
    if (near.length >= 3) return swipe(near.slice(0, 4));
    // memory leaks are best hit early
    const next = near.find((b) => b.d < 390 || b.kind === 1);
    if (next) tap(next);
  }

  window.__run = (frames, playing) => {
    for (let i = 0; i < frames; i++) {
      if (playing) play();
      clock += 1000 / 60;
      for (const callback of waiting.splice(0)) callback(clock);
    }
    return { at: clock, health: window.__view?.[0] ?? 0, score: window.__view?.[2] ?? 0 };
  };
}

// ── Server, browser, encoder ────────────────────────────────────────────────

const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".wasm": "application/wasm", ".mp4": "video/mp4" };
const server = http.createServer(async (request, response) => {
  const name = new URL(request.url, "http://localhost").pathname;
  const file = path.join(site, name.endsWith("/") ? `${name}index.html` : name);
  try {
    if (!file.startsWith(site)) throw new Error("outside the site");
    const body = await readFile(file);
    response.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" });
    response.end(body);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));

await mkdir(out, { recursive: true });
const profile = await mkdtemp(path.join(os.tmpdir(), "bug-squash-capture-"));
const chrome = spawn(CHROME, [
  "--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run",
  "--no-default-browser-check", "--disable-extensions", "--autoplay-policy=no-user-gesture-required",
  "--disable-gpu", // with the GPU each headless screenshot takes about a second
  "about:blank",
], { stdio: ["ignore", "ignore", "pipe"] });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

let encoder;
try {
  const port = await new Promise((ok, no) => {
    let text = "";
    chrome.stderr.on("data", (d) => {
      text += d;
      const found = text.match(/DevTools listening on ws:\/\/[^:]+:(\d+)/);
      if (found) ok(found[1]);
    });
    setTimeout(() => no(new Error("Chrome did not start")), 20000);
  });
  let page;
  for (let i = 0; i < 50 && !page; i++) {
    await sleep(100);
    page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === "page");
  }
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok, no) => { socket.onopen = ok; socket.onerror = no; });
  let next = 0;
  const calls = new Map();
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.method === "Runtime.exceptionThrown") console.error(message.params.exceptionDetails.exception?.description);
    calls.get(message.id)?.(message);
  };
  const send = (method, params = {}) => new Promise((ok, no) => {
    const id = ++next;
    const timer = setTimeout(() => no(new Error(`timeout: ${method}`)), 60000);
    calls.set(id, (m) => { clearTimeout(timer); calls.delete(id); m.error ? no(new Error(m.error.message)) : ok(m.result); });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => (await send("Runtime.evaluate", { expression, returnByValue: true })).result.value;

  await send("Runtime.enable");
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 960, height: 540, deviceScaleFactor: 2, mobile: false });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `(${inPage})(${SEED})` });
  await send("Page.navigate", { url: `http://127.0.0.1:${server.address().port}/?nointro` });
  for (let i = 0; i < 100; i++) {
    await sleep(100);
    if (await evaluate("document.getElementById('overlay')?.disabled === false")) break;
  }
  await evaluate("document.head.insertAdjacentHTML('beforeend', '<style>#mute{display:none!important}</style>'); document.getElementById('overlay').click()");

  encoder = spawn("ffmpeg", [
    "-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-",
    "-c:v", "libx264", "-preset", "medium", "-crf", "16", "-pix_fmt", "yuv420p", path.join(out, "gameplay.mp4"),
  ], { stdio: ["pipe", "inherit", "inherit"] });

  const film = async (seconds, playing) => {
    const from = (await evaluate("__run(0, false)")).at;
    for (let i = 0; i < Math.round(seconds * FPS); i++) {
      await evaluate(`__run(1, ${playing})`);
      const shot = await send("Page.captureScreenshot", { format: "jpeg", quality: 95, optimizeForSpeed: true });
      if (!encoder.stdin.write(Buffer.from(shot.data, "base64"))) await new Promise((ok) => encoder.stdin.once("drain", ok));
    }
    return { from, to: (await evaluate("__run(0, false)")).at };
  };

  const warm = await evaluate(`__run(${WARMUP * FPS}, true)`);
  if (warm.health === 0) throw new Error("the script died before filming: lower WARMUP");
  console.log(`warmed up: score ${warm.score}, health ${warm.health}`);
  const action = await film(PLAY, true);
  console.log("filmed the action", await evaluate("__run(0, false)"));
  for (let i = 0; i < 600 && (await evaluate("__run(0, false)")).health > 3; i++) await evaluate("__run(10, false)");
  const fall = await film(FALL, false);
  console.log("filmed the fall", await evaluate("__run(0, false)"));
  const sounds = await evaluate("window.__sounds");
  socket.close();

  encoder.stdin.end();
  await new Promise((ok, no) => encoder.on("close", (code) => (code ? no(new Error(`ffmpeg exited ${code}`)) : ok())));
  await writeSoundtrack(sounds, action, fall);
} finally {
  chrome.kill();
  server.close();
  await sleep(500);
  await rm(profile, { recursive: true, force: true }).catch(() => {});
}

// ── Soundtrack: the game's own Blood sounds, placed where they were played ──

async function writeSoundtrack(sounds, action, fall) {
  const { instance } = await WebAssembly.instantiate(await readFile(path.join(site, "game.wasm")), {});
  const wasm = instance.exports;
  wasm.__wasm_call_ctors?.();
  const at = wasm.blood_alloc(30000 * 4, 16) >>> 0;
  const clips = new Map();
  for (let kind = 0; kind < 9; kind++) {
    const n = wasm.g_sound(kind, 22050, at, 30000) >>> 0;
    clips.set(Math.round((n / 22050) * 1000), new Float32Array(wasm.memory.buffer, at, n).slice());
  }
  const [squash, , combo, begin] = [...clips.values()];

  const rate = 48000;
  const mix = new Float32Array(Math.ceil((TITLE + PLAY + FALL + END) * rate));
  const place = (clip, seconds, speed = 1, gain = 1) => {
    const step = (22050 / rate) * speed;
    const offset = Math.round(seconds * rate);
    for (let i = 0; i * step < clip.length - 1; i++) {
      const j = Math.floor(i * step);
      const f = i * step - j;
      if (offset + i < mix.length) mix[offset + i] += (clip[j] * (1 - f) + clip[j + 1] * f) * gain * 0.6;
    }
  };

  for (const sound of sounds) {
    for (const [part, start] of [[action, TITLE], [fall, TITLE + PLAY]]) {
      if (sound.at >= part.from && sound.at < part.to) {
        place(clips.get(sound.ms), start + (sound.at - part.from) / 1000 + sound.delay, sound.rate, sound.gain);
      }
    }
  }
  // The title cards.
  place(begin, 0.15, 0.8);
  place(squash, 1.3, 0.6, 1.2);
  place(squash, TITLE + PLAY + FALL + 0.1, 0.7, 1.2);
  place(combo, TITLE + PLAY + FALL + 0.45);
  place(begin, TITLE + PLAY + FALL + 1.2);

  const wav = Buffer.alloc(44 + mix.length * 2);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + mix.length * 2, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); // PCM
  wav.writeUInt16LE(1, 22); // mono
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(mix.length * 2, 40);
  // tanh keeps a pile of splats from clipping
  mix.forEach((v, i) => wav.writeInt16LE(Math.round(Math.tanh(v) * 32000), 44 + i * 2));
  await writeFile(path.join(out, "trailer.wav"), wav);
  console.log(`soundtrack: ${sounds.length} game sounds, ${(mix.length / rate).toFixed(1)} s`);
}
