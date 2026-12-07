#!/usr/bin/env bash
# docs/flow/index.html(HyperFrames + GSAP)을 README용 flow.gif(1920x1080, 15fps)로 만든다.
# 필요: bun, ffmpeg. HyperFrames 사용 기록 전송은 끈다.
set -euo pipefail
cd "$(dirname "$0")"
export HYPERFRAMES_NO_TELEMETRY=1 DO_NOT_TRACK=1 HYPERFRAMES_NO_UPDATE_CHECK=1
HF=(bunx hyperframes@0.10.18)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
"${HF[@]}" lint .
# 고화질 MP4로 렌더한 뒤 색 팔레트를 뽑아 GIF로 바꾼다. 중간 MP4는 남기지 않는다.
"${HF[@]}" render . --output "$tmp/flow.mp4" --quality delivery
ffmpeg -y -loglevel error -i "$tmp/flow.mp4" \
	-vf "fps=15,split[a][b];[a]palettegen=max_colors=192:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle" \
	-loop 0 flow.gif
ls -lh flow.gif
