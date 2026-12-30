# Bug Squash

A small endless arcade game for the browser: squash the bugs before they crash your server. The game logic is written in [Blood](https://github.com/anomalyco/blood) and compiled to WebAssembly; a thin JavaScript page only draws it.

**Status:** pipeline prototype. Blood moves 200 dots and the page draws them.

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
