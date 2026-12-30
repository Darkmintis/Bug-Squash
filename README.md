# Bug Squash

A small endless arcade game for the browser: squash the bugs before they crash your server. The game logic is written in [Blood](https://github.com/anomalyco/blood) and compiled to WebAssembly; a thin JavaScript page only draws it.

**[Play it in your browser](https://darkmintis.github.io/Bug-Squash/)**, on a phone or a computer.

**Status:** the core loop is playable, with sound, an intro and a trailer. One kind of bug so far.

[**Watch the trailer**](video/trailer.mp4) (19 s, with sound).

## How to play

- **Tap** a bug to squash it.
- **Swipe** to slash several. One swipe only cuts so far, then lift and swipe again.
- Each bug that reaches your server takes a tenth of its health. At zero, prod is down.
- Quick squashes in a row build a combo worth more points. A miss or a bite ends it.

Bugs spawn faster and walk quicker the longer you last.

Turn sound on or off from the start and game over screens, or with the **M** key.

## Versions

| Tool | Version |
|---|---|
| Blood | 0.0.23 |
| Bloodshot (intro and trailer) | 0.1.1 |

## Build

On Ubuntu 24.04 x86_64 (WSL works):

```sh
bash scripts/setup-ubuntu.sh   # once
bash scripts/build.sh          # check, test, build site/game.wasm
node scripts/smoke.mjs         # load the module the way the page does
```

## Run

```sh
python3 -m http.server 8765 --directory site
```

Then open <http://127.0.0.1:8765/>. Add `?nointro` to the address to skip the intro.

## Videos

Both films are [Bloodshot](https://github.com/anomalyco/bloodshot) programs in [`video/films`](video/films). The trailer's gameplay is the real page, played by a script and filmed frame by frame, and its sounds are the game's own.

```sh
bash video/make.sh   # writes site/intro.mp4 and video/trailer.mp4
```

It needs Docker, Node 22+, Chrome and ffmpeg. Bloodshot renders on the CPU inside the container, so it takes a while.

## Layout

| Path | Contents |
|---|---|
| `game/` | Simulation and tests, in Blood |
| `site/` | The page and the built `game.wasm` |
| `scripts/` | Setup, build and smoke test |
| `video/` | The two films, the gameplay recorder and the render container |
| [`NOTES.md`](NOTES.md) | How Blood, WebAssembly and Bloodshot fit together |

## License

MIT. See [LICENSE](LICENSE).
