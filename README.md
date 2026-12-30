# Bug Squash

A small endless arcade game for the browser: squash the bugs before they crash your server. The game logic is written in [Blood](https://github.com/anomalyco/blood) and compiled to WebAssembly; a thin JavaScript page only draws it.

**Status:** the core loop is playable, with sound. One kind of bug so far.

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
| Bloodshot (intro and trailer, later) | 0.1.1 |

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

Then open <http://127.0.0.1:8765/>.

## Layout

| Path | Contents |
|---|---|
| `game/` | Simulation and tests, in Blood |
| `site/` | The page and the built `game.wasm` |
| `scripts/` | Setup, build and smoke test |
| [`NOTES.md`](NOTES.md) | How Blood, WebAssembly and Bloodshot fit together |

## License

MIT. See [LICENSE](LICENSE).
