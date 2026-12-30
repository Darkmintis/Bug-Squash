// Browser host: it forwards pointer events to Blood and draws what Blood writes.
// Every rule and all game state live in game/sim.blood, and the sounds are made in
// game/sound.blood. What is kept here is only for show (splats, trails) plus the
// best score and the mute setting.

const TICK_MS = 1000 / 60;
const MAX_TICKS = 5; // after a long stall, slow down instead of catching up
const SHORT_SIDE = 1000; // world units along the shorter side of the screen

// Must match game/sim.blood.
const BUG_RADIUS = 34;
const SERVER_RADIUS = 80;
const HEADER = 9;
const BUG_STRIDE = 5;
const EVENT_STRIDE = 4;
const SQUASH = 1;
const CAPACITY = 1100; // floats: header, 150 bugs and 64 events fit

// Must match game/sound.blood.
const SOUND = { squash: 0, bite: 1, combo: 2, start: 3, over: 4 };
const SOUND_RATE = 22050;
const SOUND_CAPACITY = 30000; // floats: the longest sound fits

const BEST_KEY = "bug-squash-best";
const MUTE_KEY = "bug-squash-muted";

const $ = (id) => document.getElementById(id);
const canvas = $("field");
const ctx = canvas.getContext("2d");

let wasm;
let world = 0n;
let buffer = 0;
let field = { w: SHORT_SIDE, h: SHORT_SIDE, scale: 1 };
let mode = "loading"; // loading, ready, playing, over
let sprites = [];
let splats = [];
let popups = [];
const trails = new Map(); // pointer id -> recent points
let bittenAt = -1e9;
let best = loadBest();
let shown = "";
let audio = null; // made on the first tap: browsers allow no sound before it
let clips = [];
let muted = loadMuted();
let lastMultiplier = 1;

function loadBest() {
  try {
    return Number(localStorage.getItem(BEST_KEY)) || 0;
  } catch {
    return 0;
  }
}

function saveBest(score) {
  try {
    localStorage.setItem(BEST_KEY, String(score));
  } catch {
    // private browsing: the best score lasts as long as the page
  }
}

// ── Sound ───────────────────────────────────────────────────────────────────

function loadMuted() {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

/** Call from a tap or click. Creates the audio once and asks Blood for the samples. */
function unlockAudio() {
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) return;
  if (!audio) {
    audio = new Context();
    const at = wasm.blood_alloc(SOUND_CAPACITY * 4, 16) >>> 0;
    if (!at) return;
    clips = Object.values(SOUND).map((kind) => {
      const length = wasm.g_sound(kind, SOUND_RATE, at, SOUND_CAPACITY) >>> 0;
      const clip = audio.createBuffer(1, length, SOUND_RATE);
      clip.getChannelData(0).set(new Float32Array(wasm.memory.buffer, at, length));
      return clip;
    });
    wasm.blood_free(at, SOUND_CAPACITY * 4);
    // keeps a screenful of splats from clipping
    audio.limiter = audio.createDynamicsCompressor();
    audio.limiter.connect(audio.destination);
  }
  if (audio.state === "suspended") audio.resume();
}

function play(kind, { rate = 1, delay = 0, volume = 1 } = {}) {
  if (muted || !clips[kind]) return;
  const source = audio.createBufferSource();
  const gain = audio.createGain();
  source.buffer = clips[kind];
  source.playbackRate.value = rate;
  gain.gain.value = volume;
  source.connect(gain).connect(audio.limiter);
  source.start(audio.currentTime + delay);
}

function toggleMute() {
  muted = !muted;
  try {
    localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch {
    // private browsing: the setting lasts as long as the page
  }
  showMute();
}

function showMute() {
  $("mute").textContent = muted ? "Sound off" : "Sound on";
  $("mute").setAttribute("aria-pressed", String(muted));
}

// ── Intro ───────────────────────────────────────────────────────────────────

/** A short silent film over the start screen. The game loads behind it. */
function playIntro() {
  if (location.search.includes("nointro") || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const intro = $("intro");
  const video = intro.querySelector("video");
  const close = () => {
    if (intro.classList.contains("gone")) return;
    intro.classList.add("gone"); // still catches taps while fading, so none starts a run
    setTimeout(() => {
      intro.hidden = true;
      video.removeAttribute("src");
      video.load();
    }, 300);
  };
  intro.addEventListener("click", close);
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape") close();
  });
  video.addEventListener("ended", close);
  video.addEventListener("error", close);
  intro.hidden = false;
  video.muted = true; // browsers only autoplay silent video
  video.src = "intro.mp4";
  video.play().catch(close);
  // a slow connection must not keep the player waiting
  setTimeout(() => {
    if (video.currentTime === 0) close();
  }, 2500);
}

// ── Screen ──────────────────────────────────────────────────────────────────

function resize() {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const unit = SHORT_SIDE / Math.min(width, height);
  field = { w: width * unit, h: height * unit, scale: canvas.width / (width * unit) };
  sprites = [makeBug(0), makeBug(1)];
  if (world) wasm.g_resize(world, field.w, field.h);
}

/** One walking pose of a bug, facing right, drawn once per screen size. */
function makeBug(pose) {
  const r = BUG_RADIUS * field.scale;
  const sprite = document.createElement("canvas");
  sprite.width = sprite.height = Math.ceil(r * 4);
  const g = sprite.getContext("2d");
  g.translate(sprite.width / 2, sprite.height / 2);
  g.scale(r, r);
  g.lineCap = "round";
  g.lineJoin = "round";

  g.strokeStyle = "#c23a48";
  g.lineWidth = 0.17;
  for (const side of [-1, 1]) {
    for (let leg = 0; leg < 3; leg++) {
      const swing = (leg + (side > 0 ? 1 : 0) + pose) % 2 ? 0.22 : -0.22;
      const x = (leg - 1) * 0.5;
      g.beginPath();
      g.moveTo(x, side * 0.45);
      g.lineTo(x + swing * 0.5, side * 1.1);
      g.lineTo(x + swing + (leg - 1) * 0.3, side * 1.45);
      g.stroke();
    }
  }

  const oval = (x, y, rx, ry, fill) => {
    g.fillStyle = fill;
    g.beginPath();
    g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    g.fill();
  };

  g.lineWidth = 0.1;
  for (const side of [-1, 1]) {
    g.beginPath();
    g.moveTo(1.0, side * 0.2);
    g.quadraticCurveTo(1.55, side * 0.3, 1.7, side * (pose ? 0.75 : 0.6));
    g.stroke();
  }
  oval(0.75, 0, 0.45, 0.45, "#9e2a3a");
  oval(-0.2, 0, 0.95, 0.72, "#ff4d5e");
  oval(-0.3, -0.22, 0.55, 0.22, "#ff8a94");
  g.strokeStyle = "#9e2a3a";
  g.beginPath();
  g.moveTo(-1.15, 0);
  g.lineTo(0.6, 0);
  g.stroke();
  for (const side of [-1, 1]) {
    oval(0.95, side * 0.2, 0.14, 0.14, "#fff");
    oval(1.0, side * 0.2, 0.07, 0.07, "#12060a");
  }
  return sprite;
}

// ── Drawing ─────────────────────────────────────────────────────────────────

function drawSplats(now) {
  splats = splats.filter((s) => now - s.born < 2500);
  for (const splat of splats) {
    const age = (now - splat.born) / 2500;
    ctx.globalAlpha = 0.75 * (1 - age);
    ctx.fillStyle = "#7dff9b";
    ctx.beginPath();
    const spread = Math.min(1, (now - splat.born) / 90);
    for (const drop of splat.drops) {
      const x = splat.x + drop.dx * spread;
      const y = splat.y + drop.dy * spread;
      ctx.moveTo(x + drop.r, y);
      ctx.arc(x, y, drop.r, 0, Math.PI * 2);
    }
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawServer(now, health, maxHealth) {
  const cx = field.w / 2;
  const cy = field.h / 2;
  const left = health / maxHealth;
  const light = left > 0.6 ? "#4ade80" : left > 0.3 ? "#ffd166" : "#ff4d5e";
  const size = SERVER_RADIUS * 1.5;

  if (now - bittenAt < 300) {
    ctx.globalAlpha = 1 - (now - bittenAt) / 300;
    ctx.fillStyle = "#ff4d5e";
    ctx.beginPath();
    ctx.arc(cx, cy, SERVER_RADIUS * 1.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  ctx.fillStyle = "#1d2a38";
  ctx.strokeStyle = light;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect(cx - size / 2, cy - size / 2, size, size, 14);
  ctx.fill();
  ctx.stroke();

  for (let slot = 0; slot < 3; slot++) {
    const y = cy - size / 2 + 20 + slot * 30;
    ctx.fillStyle = "#0b0f14";
    ctx.fillRect(cx - size / 2 + 14, y, size - 28, 18);
    ctx.fillStyle = Math.floor(now / 250 + slot * 1.7) % 3 ? light : "#33465a";
    ctx.fillRect(cx + size / 2 - 30, y + 5, 8, 8);
  }
}

function drawBugs(view, count) {
  const sx = field.scale;
  for (let i = 0; i < count; i++) {
    const at = HEADER + i * BUG_STRIDE;
    const x = view[at];
    const y = view[at + 1];
    const hx = view[at + 2];
    const hy = view[at + 3];
    const sprite = sprites[Math.floor(view[at + 4] * 2) % 2];
    ctx.setTransform(hx, hy, -hy, hx, x * sx, y * sx);
    ctx.drawImage(sprite, -sprite.width / 2, -sprite.height / 2);
  }
  ctx.setTransform(sx, 0, 0, sx, 0, 0);
}

function drawTrails(now) {
  ctx.lineCap = "round";
  ctx.strokeStyle = "#eafff0";
  for (const [id, trail] of trails) {
    while (trail.points.length && now - trail.points[0].t > 130) trail.points.shift();
    for (let i = 1; i < trail.points.length; i++) {
      ctx.lineWidth = 4 + (14 * i) / trail.points.length;
      ctx.beginPath();
      ctx.moveTo(trail.points[i - 1].x, trail.points[i - 1].y);
      ctx.lineTo(trail.points[i].x, trail.points[i].y);
      ctx.stroke();
    }
    if (trail.lifted && !trail.points.length) trails.delete(id);
  }
}

function drawPopups(now) {
  popups = popups.filter((p) => now - p.born < 700);
  ctx.textAlign = "center";
  ctx.font = "bold 40px ui-monospace, Menlo, Consolas, monospace";
  ctx.fillStyle = "#ffd166";
  for (const popup of popups) {
    const age = (now - popup.born) / 700;
    ctx.globalAlpha = 1 - age;
    ctx.fillText(popup.text, popup.x, popup.y - 40 - age * 60);
  }
  ctx.globalAlpha = 1;
}

// ── Game flow ───────────────────────────────────────────────────────────────

function addSplat(x, y, now) {
  const drops = [{ dx: 0, dy: 0, r: BUG_RADIUS * 0.8 }];
  for (let i = 0; i < 9; i++) {
    const angle = Math.random() * Math.PI * 2;
    const reach = BUG_RADIUS * (0.6 + Math.random() * 1.3);
    drops.push({ dx: Math.cos(angle) * reach, dy: Math.sin(angle) * reach, r: 4 + Math.random() * 11 });
  }
  splats.push({ x, y, born: now, drops });
  if (splats.length > 60) splats.shift();
}

function readEvents(view, bugs, count, now) {
  let squashes = 0;
  for (let i = 0; i < count; i++) {
    const at = HEADER + bugs * BUG_STRIDE + i * EVENT_STRIDE;
    const x = view[at + 1];
    const y = view[at + 2];
    if (view[at] === SQUASH) {
      addSplat(x, y, now);
      popups.push({ x, y, text: `+${view[at + 3]}`, born: now });
      navigator.vibrate?.(12);
      // A slash can squash many at once: space them out and stop at four.
      // The pitch climbs with the combo (view[at + 3] is 10 x the multiplier).
      if (squashes < 4) {
        const rate = 1 + (view[at + 3] / 10 - 1) * 0.09 + (Math.random() - 0.5) * 0.12;
        play(SOUND.squash, { rate, delay: squashes * 0.035 });
      }
      squashes += 1;
    } else {
      bittenAt = now;
      navigator.vibrate?.(60);
      play(SOUND.bite);
    }
  }
}

function updateHud(health, maxHealth, score, multiplier) {
  const key = `${health}/${score}/${multiplier}`;
  if (key === shown) return;
  shown = key;
  $("score").textContent = score;
  $("best").textContent = Math.max(best, score);
  $("combo").textContent = multiplier > 1 ? `COMBO x${multiplier}` : "";
  const bar = $("health");
  bar.style.width = `${(health / maxHealth) * 100}%`;
  bar.style.background = health > maxHealth * 0.6 ? "#4ade80" : health > maxHealth * 0.3 ? "#ffd166" : "#ff4d5e";
}

function start() {
  if (mode !== "ready" && mode !== "over") return;
  wasm.g_reset(world, BigInt(Date.now()));
  splats = [];
  popups = [];
  trails.clear();
  bittenAt = -1e9;
  lastMultiplier = 1;
  unlockAudio();
  play(SOUND.start, { volume: 0.7 });
  mode = "playing";
  $("overlay").hidden = true;
  $("hud").hidden = false;
  $("mute").hidden = true; // bugs crawl there too; the M key still works
}

function gameOver(score, squashed, seconds) {
  mode = "over";
  play(SOUND.over, { delay: 0.25 });
  const record = score > best;
  if (record) {
    best = score;
    saveBest(score);
  }
  const overlay = $("overlay");
  $("title").textContent = "PROD IS DOWN";
  $("detail").textContent =
    `Prod survived ${seconds} seconds.\n${squashed} bugs squashed.\n` +
    `Score ${score}${record ? "  ★ new best" : `  ·  best ${best}`}`;
  $("how").hidden = true;
  $("go").textContent = "Tap to play again";
  overlay.hidden = false;
  overlay.disabled = true; // a frantic last tap must not skip this screen
  setTimeout(() => {
    overlay.disabled = false;
    overlay.focus();
    $("mute").hidden = false;
  }, 700);
}

// ── Input ───────────────────────────────────────────────────────────────────

function toWorld(event) {
  const box = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - box.left) / box.width) * field.w,
    y: ((event.clientY - box.top) / box.height) * field.h,
  };
}

canvas.addEventListener("pointerdown", (event) => {
  if (mode !== "playing") return;
  event.preventDefault();
  canvas.setPointerCapture(event.pointerId);
  const point = toWorld(event);
  wasm.g_down(world, event.pointerId >>> 0, point.x, point.y);
  trails.set(event.pointerId, { points: [{ ...point, t: performance.now() }], lifted: false });
});

canvas.addEventListener("pointermove", (event) => {
  const trail = trails.get(event.pointerId);
  if (mode !== "playing" || !trail || trail.lifted) return;
  const point = toWorld(event);
  const bladeLeft = wasm.g_move(world, event.pointerId >>> 0, point.x, point.y);
  if (bladeLeft > 0) trail.points.push({ ...point, t: performance.now() });
});

function lift(event) {
  const trail = trails.get(event.pointerId);
  if (!trail) return;
  trail.lifted = true;
  wasm.g_up(world, event.pointerId >>> 0);
}
canvas.addEventListener("pointerup", lift);
canvas.addEventListener("pointercancel", lift);
window.addEventListener("contextmenu", (event) => event.preventDefault());
$("overlay").addEventListener("click", start);
$("mute").addEventListener("click", toggleMute);
window.addEventListener("keydown", (event) => {
  if (event.key.toLowerCase() === "m" && !event.repeat) toggleMute();
});
showMute();

// ── Loop ────────────────────────────────────────────────────────────────────

async function boot() {
  const response = await fetch("game.wasm", { cache: "no-cache" });
  if (!response.ok) throw new Error(`game.wasm: HTTP ${response.status}`);
  const { instance } = await WebAssembly.instantiate(await response.arrayBuffer(), {});
  wasm = instance.exports;
  wasm.__wasm_call_ctors?.();
  buffer = wasm.blood_alloc(CAPACITY * 4, 16) >>> 0;
  world = wasm.g_new(BigInt(Date.now()), field.w, field.h);
  if (!buffer || !world) throw new Error("out of memory");

  window.addEventListener("resize", resize);
  resize();
  mode = "ready";
  $("overlay").disabled = false;
  $("go").textContent = "Tap to play";
  $("best").textContent = best;

  const stats = location.search.includes("stats") ? $("stats") : null;
  if (stats) stats.hidden = false;
  let last = performance.now();
  let pending = 0;
  let frames = 0;
  let since = last;

  function frame(now) {
    const elapsed = Math.max(0, now - last);
    last = now;
    pending = mode === "playing" ? Math.min(pending + elapsed, MAX_TICKS * TICK_MS) : 0;
    const ticks = Math.floor(pending / TICK_MS);
    pending -= ticks * TICK_MS;

    const written = wasm.g_frame(world, ticks, buffer, CAPACITY) >>> 0;
    // A fresh view each frame: growing wasm memory detaches old ones.
    const view = new Float32Array(wasm.memory.buffer, buffer, written);
    const [health, maxHealth, score, , multiplier, squashed, seconds, bugs, events] = view;
    readEvents(view, bugs, events, now);
    if (multiplier > lastMultiplier) play(SOUND.combo, { delay: 0.08, rate: 1 + (multiplier - 2) * 0.07 });
    lastMultiplier = multiplier;
    updateHud(health, maxHealth, score, multiplier);
    if (mode === "playing" && health === 0) gameOver(score, squashed, seconds);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(field.scale, 0, 0, field.scale, 0, 0);
    drawSplats(now);
    if (mode !== "ready") drawServer(now, health, maxHealth); // else it shows through the text
    drawBugs(view, bugs);
    drawTrails(now);
    drawPopups(now);

    if (stats) {
      frames += 1;
      if (now - since >= 1000) {
        stats.textContent = `${Math.round((frames * 1000) / (now - since))} fps · ${bugs} bugs`;
        frames = 0;
        since = now;
      }
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

playIntro();
resize();
boot().catch((error) => {
  console.error(error);
  $("intro").hidden = true; // do not hide the message behind the film
  $("detail").textContent = `Could not start: ${error.message}`;
  $("go").hidden = true;
});
