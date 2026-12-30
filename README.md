<p align="center">
  <a href="https://darkmintis.github.io/Bug-Squash/">
    <img src="docs/media/banner.svg" alt="Bug Squash: squash the bugs before they take down prod" width="100%">
  </a>
</p>

<p align="center">
  <a href="https://darkmintis.github.io/Bug-Squash/"><img alt="Play now in your browser" src="https://img.shields.io/badge/%E2%96%B6_PLAY_NOW-in_your_browser-ff4d5e?style=for-the-badge&labelColor=0b0f14"></a>
  <a href="video/trailer.mp4"><img alt="Watch the 20 second trailer" src="https://img.shields.io/badge/TRAILER-20_seconds-ffd166?style=for-the-badge&labelColor=0b0f14"></a>
</p>

<p align="center">
  <a href="https://github.com/anomalyco/blood"><img alt="Blood 0.0.23" src="https://img.shields.io/badge/Blood-0.0.23-ff4d5e?labelColor=0b0f14"></a>
  <img alt="WebAssembly" src="https://img.shields.io/badge/WebAssembly-43_KB-b388ff?labelColor=0b0f14">
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-7dff9b?labelColor=0b0f14"></a>
  <a href="https://github.com/Darkmintis/Bug-Squash/actions/workflows/pages.yml"><img alt="Deploy status" src="https://github.com/Darkmintis/Bug-Squash/actions/workflows/pages.yml/badge.svg"></a>
</p>

<p align="center">
  A tiny endless arcade game. Bugs crawl at your server from every side.<br>
  Tap them, slash them, and keep prod alive. No install, no sign-up.
</p>

<p align="center">
  <a href="video/trailer.mp4">
    <img src="docs/media/gameplay.gif" alt="Gameplay: swiping bugs, fighting the Heisenbug and building a combo" width="800">
  </a>
</p>

## 🎮 How to play

| Do this | To |
|---|---|
| **Tap** a bug | squash it |
| **Swipe** across bugs | slash several. One swipe only cuts so far, then lift and swipe again |
| Press **M** | turn sound on or off (there is also a button on the start and game over screens) |

- Your server has ten health. Each bug that reaches it takes one, a Heisenbug takes three. At zero, **prod is down**.
- Squash quickly to build a **combo** worth up to 8 times the points. A miss or a bite ends it.
- The longer you last, the faster the bugs come. New kinds join one at a time.

## 🐛 Meet the bugs

| | Bug | What it does | How to beat it | Points |
|:-:|---|---|---|--:|
| <img src="docs/media/bug.svg" alt="" width="100"> | **Bug** | Walks straight in | One tap | 10 |
| <img src="docs/media/leak.svg" alt="" width="100"> | **Memory leak** | Grows, and needs up to three hits the longer it lives | Squash it early | 10 to 30 |
| <img src="docs/media/null.svg" alt="" width="100"> | **Null pointer** | Blinks to a new spot | It flickers first: hit it then, or where it lands | 20 |
| <img src="docs/media/race.svg" alt="" width="100"> | **Race condition** | A linked pair. Tapping one does nothing | Slash both in one swipe | 10 each |
| <img src="docs/media/heisenbug.svg" alt="" width="100"> | **Heisenbug** | The boss, about once a minute. Dodges while it moves | Hit it eight times while it stands still | 300 |

Points are before the combo multiplier.

## ⚙️ How it works

Everything that decides the game is written in [Blood](https://github.com/anomalyco/blood): spawning, movement, hits, health, scoring, difficulty and even the sound effects, which are synthesised rather than loaded from files. It compiles to a small WebAssembly module that imports nothing.

JavaScript is the thin part around it that the browser requires. It draws what the module reports, passes touches in, plays the audio and shows the screens.

```mermaid
flowchart LR
    touch(["Touch or mouse"]) --> js["app.js<br/>draws, listens, plays audio"]
    js -->|"g_down, g_move, g_up"| wasm["game.wasm<br/>the rules, written in Blood"]
    wasm -->|"g_frame writes numbers<br/>into shared memory"| js
    js --> out(["Canvas and speakers"])
```

[NOTES.md](NOTES.md) explains the bridge between Blood and the page.

## 🛠️ Build and run

On Ubuntu 24.04 x86_64 (WSL works):

```sh
bash scripts/setup-ubuntu.sh   # once
bash scripts/build.sh          # check, test, build site/game.wasm
node scripts/smoke.mjs         # load the module the way the page does
```

`site/game.wasm` is committed, so to just play it locally:

```sh
python3 -m http.server 8765 --directory site
```

Then open <http://127.0.0.1:8765/>. Add `?nointro` to skip the intro.

## 🎬 Videos

The intro and the trailer are [Bloodshot](https://github.com/anomalyco/bloodshot) 0.1.1 programs in [`video/films`](video/films). The gameplay in the trailer is the real page, played by a script and filmed frame by frame, with the game's own sounds.

```sh
bash video/make.sh   # site/intro.mp4, video/trailer.mp4, docs/media/gameplay.gif
```

It needs Docker, Node 22+, Chrome and ffmpeg. Bloodshot renders on the CPU inside the container, so it takes a while.

## 📁 Layout

| Path | Contents |
|---|---|
| `game/` | The simulation, sounds and tests, in Blood |
| `site/` | The page and the built `game.wasm` |
| `scripts/` | Setup, build and smoke test |
| `video/` | The two films, the gameplay recorder and the render container |
| `docs/media/` | The graphics on this page |

## 📜 License

[MIT](LICENSE).
