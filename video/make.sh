#!/usr/bin/env bash
# Make the videos: film the game, render the Bloodshot films, compress them.
#   bash video/make.sh        writes site/intro.mp4, video/trailer.mp4
#                             and docs/media/gameplay.gif (for the README)
# Needs Docker, Node 22+, Chrome and ffmpeg. Build the game first.
set -euo pipefail
cd "$(dirname "$0")/.."
export MSYS_NO_PATHCONV=1 # keep Git Bash from rewriting container paths
root="$(pwd -W 2>/dev/null || pwd)"

docker build -t bug-squash-video video
node video/capture.mjs
# the named volume keeps compiled films between runs
docker run --rm -v "$root:/game" -v bug-squash-films:/opt/bloodshot/target \
  bug-squash-video bash /game/video/render.sh bugsquash_intro bugsquash_trailer

# The intro is downloaded by every player: small, silent, and quick to start.
ffmpeg -y -loglevel error -i video/out/bugsquash_intro.mp4 -an -vf scale=720:720:flags=lanczos \
  -c:v libx264 -preset veryslow -crf 26 -pix_fmt yuv420p -movflags +faststart site/intro.mp4
ffmpeg -y -loglevel error -i video/out/bugsquash_trailer.mp4 \
  -c:v libx264 -preset slow -crf 22 -pix_fmt yuv420p -af volume=5dB -c:a aac -b:a 128k -movflags +faststart video/trailer.mp4
# A silent loop for the README: the race condition, then the Heisenbug.
ffmpeg -y -loglevel error -ss 0.3 -t 8 -i video/out/gameplay.mp4 -filter_complex \
  "fps=15,scale=800:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle" \
  docs/media/gameplay.gif
ls -l site/intro.mp4 video/trailer.mp4 docs/media/gameplay.gif
