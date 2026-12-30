# Notes: Blood and Bloodshot

Research from 30 December 2026, taken from the docs and source of both projects.

## Versions to pin

| Tool | Version | Commit |
|---|---|---|
| [Blood](https://github.com/anomalyco/blood) | 0.0.23 | `f3fc22cb0beab5bef698feaf274a7d472deb61af` |
| [Bloodshot](https://github.com/anomalyco/bloodshot) | 0.1.1 | `ff7732d4d40683674059ffa9d87e336167136947` |

Blood's latest is 0.0.28, but Bloodshot 0.1.1 requires 0.0.23, and a [Blood + wasm game](https://github.com/fnumatic/bloodshot) is already built on 0.0.23. One version means one toolchain and one syntax.

**Read docs and examples at the `v0.0.23` tag, not `main`.**

## Install (Ubuntu 24.04 x86_64)

```sh
bash scripts/setup-ubuntu.sh
```

It installs `clang-19` and `lld-19` (for `wasm-ld`) with apt, then puts Blood in `~/.local/blood-0.0.23` after checking its SHA-256. The download is about 130 MB. The checksum and archive layout were checked against the real release.

Blood needs Clang 16+, glibc 2.27+ and a Haswell, Zen or newer CPU.

## Build the WebAssembly module

```sh
export PATH="$HOME/.local/blood-0.0.23:$PATH"
export BLOOD_CC=clang-19 BLOOD_WASM_LD=/usr/lib/llvm-19/bin/wasm-ld

blood check
blood test
blood build <namespace>.root --target wasm32-unknown-unknown --emit cdylib --release -o site/game.wasm
```

`package.blood` lists the exported symbols, for example `ffi: Ffi { symbols: ["g_*"] }`. `root` is a small exported function that keeps the export set alive.

## How Blood talks to JavaScript

- Mark functions `@export("g_name")`. They cannot be generic or return errors (`fails`), and they cannot return slices.
- A `[T]` or `mut [T]` parameter arrives from JS as two arguments: pointer and length.
- JS gets scratch memory with `blood_alloc(size, 16) >>> 0` and frees it with `blood_free`. `0` means it failed.
- Call `__wasm_call_ctors()` once if it is exported.
- `u32` results come back signed (use `>>> 0`). `u64` is a `BigInt`.
- Rebuild typed-array views when wasm memory grows.
- Treat a trap as fatal and make a new wasm instance.
- The module needs no imports, so it loads with `WebAssembly.instantiate(bytes, {})`.

### The bridge: no JSON per frame

The Battleship game passes its whole state as JSON on every action. That suits a turn-based game, not hundreds of bugs at 60 fps. The prototype does this instead:

1. Blood keeps the state in a `std.hot` box and hands JS a `u64` handle.
2. JS allocates one draw buffer at startup.
3. Each animation frame, JS calls `g_frame(handle, ticks, buffer, length)`. Blood runs that many fixed 1/60 s ticks and writes flat `f32` records into the buffer.
4. JS reads the buffer through a `Float32Array` view and draws it. No parsing.

Pointer input goes in through `g_down`, `g_move` and `g_up`, and what happened (a squash, a bite, a blink, the boss arriving) comes back in the same buffer. `g_sound` fills a buffer with each sound effect, synthesized in Blood, so there are no audio files or licences to track.

Two things learned from the compiler:

- A `std.hot.try_with_box_mut` closure may not write into the caller's variables (`block_expand` refusal). Exports use `try_box_take` and `try_box_put` instead.
- A slice length is an element count, not bytes.

## Bloodshot (for the intro and trailer)

A film is Blood code compiled to a native program. To write one you need a **checkout of the Bloodshot repo**, with the film inside it under `src/examples/flagship/`. The standalone `bloodshot` download is the viewer. Our film sources live in [`video/films`](video/films) and [`video/render.sh`](video/render.sh) copies them into the pinned checkout inside the container.

**GPU:** not strictly required. 3D tracing falls back to the CPU, and Linux is tested with software Vulkan. A GPU makes it faster.

**FFmpeg:** 8.1 or newer with `zscale`.

Ubuntu 24.04 only packages FFmpeg 6.1, but Bloodshot builds its own Linux release on Ubuntu 24.04 by downloading FFmpeg 8.1 and wgpu-native first (`.github/workflows/release.yml` at v0.1.1). We follow that recipe in a container. Windows is the other option; it is experimental in Bloodshot and needs LLVM and the Windows SDK.

For the trailer's "real gameplay", [`video/capture.mjs`](video/capture.mjs) films the browser game and the film plays that footage with `Stage.video`. Redrawing the game in Bloodshot would not be what players see. The script gives the page a clock it controls, so every frame is exact however slow the screenshots are.

Things learned while writing the films:

- A closure may only be stored if it captures nothing, so shared drawing code takes a small struct instead.
- A frame holds at most 4096 triangles. A bug here costs about 80.
- On the CPU, a 1080p frame with 8 motion-blur samples takes about a second. Our films use 1.
- Headless Chrome takes over a second per screenshot with the GPU path and about 80 ms with `--disable-gpu`.

## Known risks

| Risk | What we do |
|---|---|
| Blood is pre-alpha, with no compatibility promise and several releases a week | Pin 0.0.23 and upgrade only on purpose |
| Its ownership checker has known gaps | Cover game logic with `blood test` |
| Per-frame speed is measured only on a desktop CPU | Test on a real phone before building the game |
| Wasm stack size in 0.0.23 is unconfirmed, and the flag to change it arrived in 0.0.27 | Keep large arrays off the stack |
| The build uses wasm SIMD, which very old browsers lack | `BLOOD_CPU=-mno-simd128` if a test phone fails |
| Building from WSL on a Windows drive may be slow | Move the checkout into WSL if it hurts |
| Ubuntu's own FFmpeg is too old for Bloodshot | Download the pinned FFmpeg 8.1 build, as above |

## Prototype results (200 dots)

| Measure | Result |
|---|---|
| `game.wasm` size | about 20 KB, no host imports |
| Blood time per frame, in Node | about 11 µs |
| Headless Chrome, desktop | 60 fps |
| Headless Chrome, phone-sized screen with the CPU slowed 4x | 60 fps |

The last row is an emulation. A real phone has not been tested yet.
