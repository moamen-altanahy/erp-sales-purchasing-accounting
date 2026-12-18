#!/usr/bin/env bash
# Builds the demo video from screenshots of the live app.
#
#   scripts/make-demo-video.sh <shots-dir> <out.mp4>
#
# Each PNG in <shots-dir> becomes one captioned scene, in filename order. Captions are read from
# <shots-dir>/captions.txt, one line per image, in the same order. 16:9, H.264, no audio.
set -euo pipefail

SHOTS=${1:?usage: make-demo-video.sh <shots-dir> <out.mp4>}
OUT=${2:?usage: make-demo-video.sh <shots-dir> <out.mp4>}
SECONDS_PER_SCENE=${SCENE_SECONDS:-4}
FONT=${FONT:-/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf}
TMP=$(mktemp -d)

mapfile -t IMAGES < <(find "$SHOTS" -maxdepth 1 -name '*.png' | sort)
[ "${#IMAGES[@]}" -gt 0 ] || { echo "no PNG files in $SHOTS"; exit 1; }

i=0
for img in "${IMAGES[@]}"; do
    caption=$(sed -n "$((i + 1))p" "$SHOTS/captions.txt" 2>/dev/null || true)
    safe=$(printf '%s' "$caption" | sed 's/:/\\:/g; s/'"'"'/’/g')
    # Scale to 1280x720 with a white band at the bottom for the caption, then add the text.
    ffmpeg -y -loglevel error -loop 1 -i "$img" -t "$SECONDS_PER_SCENE" \
        -vf "scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:white,drawbox=y=640:w=1280:h=80:color=white@0.92:t=fill,drawtext=fontfile=${FONT}:text='${safe}':fontcolor=0x111827:fontsize=30:x=(w-text_w)/2:y=660" \
        -r 25 -pix_fmt yuv420p -c:v libx264 "$TMP/scene_$(printf '%03d' "$i").mp4"
    i=$((i + 1))
done

printf 'file %s\n' "$TMP"/scene_*.mp4 > "$TMP/list.txt"
ffmpeg -y -loglevel error -f concat -safe 0 -i "$TMP/list.txt" -c copy "$OUT"
rm -rf "$TMP"
echo "video: $OUT"
ffprobe -v error -show_entries format=duration,size -of default=nw=1 "$OUT"
