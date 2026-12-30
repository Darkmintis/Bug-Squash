#!/usr/bin/env bash
# Runs inside the bug-squash-video container: renders the named films into video/out.
set -euo pipefail
cd /opt/bloodshot
cp /game/video/films/*.blood src/examples/flagship/
# Bloodshot's pre-render lint objects to the screen shake and to bugs popping in
# and walking off the frame, which are the point of these films.
for film in "$@"; do
  ./scripts/bloodshot render "$film" "/game/video/out/$film.mp4" --no-verify
done
