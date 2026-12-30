# Toolchain for rendering the Bug Squash intro and trailer with Bloodshot 0.1.1.
# The steps follow Bloodshot's own Linux release build (.github/workflows/release.yml
# at v0.1.1), plus what rendering needs on top: glslc, a Vulkan driver and fonts.
FROM ubuntu:24.04

ENV DEBIAN_FRONTEND=noninteractive

# Compilers and libraries from Ubuntu's repositories
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates curl unzip xz-utils git rsync pkg-config clang clang-20 zlib1g-dev \
      libwayland-dev libxkbcommon-dev libx11-dev libxcb1-dev libxcb-randr0-dev libdbus-1-dev \
      libfribidi-dev libfreetype-dev libharfbuzz-dev libfontconfig-dev \
      libpng-dev libcairo2-dev libexif-dev libglu1-mesa-dev libicu-dev \
      glslc libvulkan1 mesa-vulkan-drivers \
      fonts-noto-core fonts-dejavu-core fonts-liberation \
 && rm -rf /var/lib/apt/lists/*

# FFmpeg 8.1 (Ubuntu only has 6.1) and wgpu-native 29, pinned and checksum-verified
RUN set -eux; cd /tmp; \
    curl -fsSL -o ffmpeg.tar.xz https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/download/autobuild-2026-11-30-12-45/ffmpeg-n8.1.3-1018-g945159fc5b-linux64-gpl-shared-8.1.tar.xz; \
    echo "e74164b65c9ea1487ace76af2c1ff7b3b1476bd4d62bd584b0fd986e0a8f3222  ffmpeg.tar.xz" | sha256sum -c -; \
    mkdir ffmpeg; tar -xJf ffmpeg.tar.xz -C ffmpeg --strip-components=1; \
    cp -a ffmpeg/include/. /usr/local/include/; \
    cp -a ffmpeg/lib/lib*.so* /usr/local/lib/; \
    cp -a ffmpeg/bin/ffmpeg ffmpeg/bin/ffprobe /usr/local/bin/; \
    curl -fsSL -o wgpu.zip https://github.com/gfx-rs/wgpu-native/releases/download/v29.0.1.1/wgpu-linux-x86_64-release.zip; \
    echo "95a4d90c071005a98d03eab348beaa6b07e16eb00d1dcdb9f8348f75eb97ec5a  wgpu.zip" | sha256sum -c -; \
    unzip -q wgpu.zip 'include/webgpu/*' lib/libwgpu_native.a -d wgpu; \
    cp -a wgpu/include/. /usr/local/include/; \
    cp wgpu/lib/libwgpu_native.a /usr/local/lib/; \
    ldconfig; rm -rf /tmp/*

# Bloodshot at the v0.1.1 commit. Its setup downloads Blood 0.0.23 and checks it.
RUN set -eux; \
    git init -q /opt/bloodshot; cd /opt/bloodshot; \
    git fetch -q --depth 1 https://github.com/anomalyco/bloodshot.git ff7732d4d40683674059ffa9d87e336167136947; \
    git checkout -q FETCH_HEAD; \
    ./scripts/bloodshot setup

ENV CC=clang-20 BLOOD_CC=clang-20
WORKDIR /opt/bloodshot
