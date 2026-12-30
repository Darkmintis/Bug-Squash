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

Pointer input goes in through `g_down`, `g_move` and `g_up`, and what happened (squash, bite) comes back in the same buffer. Sounds can be synthesized with WebAudio, so there are no audio files or licences to track.

Two things learned from the compiler:

- A `std.hot.try_with_box_mut` closure may not write into the caller's variables (`block_expand` refusal). Exports use `try_box_take` and `try_box_put` instead.
- A slice length is an element count, not bytes.

## Bloodshot (for the intro and trailer)

A film is Blood code compiled to a native program. To write one you need a **checkout of the Bloodshot repo**, with the film inside it under `src/examples/`. The standalone `bloodshot` download is the viewer. Our film sources will live in this repo and be copied into a pinned checkout to render.

**GPU:** not strictly required. 3D tracing falls back to the CPU, and Linux is tested with software Vulkan. A GPU makes it faster.

**FFmpeg:** 8.0 or newer with `zscale`.

| Route | Needs | Notes |
|---|---|---|
| Windows native | LLVM 19+, Visual Studio C++ Build Tools, Windows SDK | Experimental in Bloodshot. Uses the real GPU. Its setup script downloads Blood, FFmpeg, wgpu-native and zlib with SHA-256 checks. |
| Ubuntu 24.04 | Clang with `#embed` (19+), `glslc`, Vulkan driver, wgpu-native 29.0.1.1, FFmpeg 8 headers, many dev libraries | **Blocked:** apt offers FFmpeg 6.1. |
| Arch container | Same list as Linux | Arch is the Linux distro Bloodshot is tested on. In a container, expect CPU rendering. |

Recommendation: Windows native.

For the trailer's "real gameplay", screen-record the browser game and cut it with `bloodshot project`. Redrawing the game in Bloodshot would not be what players see.

## Known risks

| Risk | What we do |
|---|---|
| Blood is pre-alpha, with no compatibility promise and several releases a week | Pin 0.0.23 and upgrade only on purpose |
| Its ownership checker has known gaps | Cover game logic with `blood test` |
| Per-frame speed is measured only on a desktop CPU | Test on a real phone before building the game |
| Wasm stack size in 0.0.23 is unconfirmed, and the flag to change it arrived in 0.0.27 | Keep large arrays off the stack |
| The build uses wasm SIMD, which very old browsers lack | `BLOOD_CPU=-mno-simd128` if a test phone fails |
| Building from WSL on a Windows drive may be slow | Move the checkout into WSL if it hurts |
| Bloodshot does not run on Ubuntu 24.04 as it ships | See the routes above |

## Prototype results (200 dots)

| Measure | Result |
|---|---|
| `game.wasm` size | about 20 KB, no host imports |
| Blood time per frame, in Node | about 11 µs |
| Headless Chrome, desktop | 60 fps |
| Headless Chrome, phone-sized screen with the CPU slowed 4x | 60 fps |

The last row is an emulation. A real phone has not been tested yet.
