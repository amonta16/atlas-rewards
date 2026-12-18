#!/usr/bin/env bash
# Builds every loop from the screen recordings: phone screen frames -> Blender -> MP4, WebM, poster.
#
#   WORK=<scratch dir with recordings/> BLENDER=<blender.exe> bash build.sh [loop ...]
#
# Recordings come from record.cjs (WORK/recordings/<take>). Output: ../loops/<loop>.{mp4,webm,png}
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$HERE/../loops"
WORK="${WORK:?set WORK}"
BLENDER="${BLENDER:-blender}"
mkdir -p "$OUT"

# loop | recording | frames.py options | poster frame
LOOPS="
gift       | gift       | --start 0.3 --hold 1.15:1.335 | 75
review     | review     | --start 0.3                   | 150
paylater   | paylater   | --start 0.3                   | 150
giftcard   | giftcard   | --start 0.3                   | 180
membership | membership | --start 0.3                   | 60
redeem     | redeem     | --start 0.3                   | 200
book       | book       | --start 0.3                   | 150
checkin    | checkin    | --start 0.3                   | 80
scan       | scan       | --start 0.3                   | 60
brand      | -          | -                             | 40
"

want=" $* "
echo "$LOOPS" | while IFS='|' read -r name rec opts poster; do
  name=$(echo $name); rec=$(echo $rec); poster=$(echo $poster)
  [ -z "$name" ] && continue
  [ "$want" != "  " ] && [[ "$want" != *" $name "* ]] && continue
  echo "== $name"
  scr="$WORK/screens/$name"
  if [ "$name" = brand ]; then
    # the same app, two clinics: Glow Aesthetics (example) and Med Spa SLO
    python "$HERE/frames.py" "$WORK/recordings/home_demo" "$WORK/screens/home_demo" --start 0.3 --fade 0
    python "$HERE/frames.py" "$WORK/recordings/home_slo" "$WORK/screens/home_slo" --start 0.3 --fade 0
    python "$HERE/join.py" "$scr" 0.5 "$WORK/screens/home_demo" "$WORK/screens/home_slo"
  else
    python "$HERE/frames.py" "$WORK/recordings/$rec" "$scr" $opts
  fi
  ren="$WORK/renders/$name"
  rm -rf "$ren"
  "$BLENDER" -b -P "$HERE/phone_loop.py" -- "$scr" "$ren" < /dev/null > "$WORK/blender-$name.log" 2>&1
  ffmpeg -nostdin -v error -y -framerate 30 -i "$ren/r%04d.png" -c:v libx264 -preset slow -crf 23 -pix_fmt yuv420p \
    -profile:v high -movflags +faststart -an "$OUT/$name.mp4"
  ffmpeg -nostdin -v error -y -framerate 30 -i "$ren/r%04d.png" -c:v libvpx-vp9 -b:v 0 -crf 38 -row-mt 1 -deadline good \
    -cpu-used 2 -pix_fmt yuv420p -an "$OUT/$name.webm"
  python -c "from PIL import Image; import sys; Image.open(sys.argv[1]).convert('RGB').save(sys.argv[2], optimize=True)" \
    "$ren/r$(printf %04d "$poster").png" "$OUT/$name.png"
  ls -l "$OUT/$name".* | awk '{print $5, $9}'
done
