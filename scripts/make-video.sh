#!/usr/bin/env bash
# Build the demo video from REAL screenshots of the running app.
# Usage: ./scripts/make-video.sh
# Inputs (all must be real captures of the live app, see screenshots/CAPTURE.md):
#   screenshots/01-empty.png        desk, no memo yet
#   screenshots/02-bonk-frame.png   BONK memo, no key, 79/100 CAUTION
#   screenshots/03-usdc-frame.png   USDC memo, no key, 79/100 CAUTION
#   screenshots/04-trend.png        trend score section close-up
#   screenshots/05-wallet.png       wallet dialog (Dec 3 capture, same app)
# The two memo frames are 1280x720 crops (y=1000) of the full-page
# captures 02-bonk.png / 03-usdc.png: a full page is 1280x6475, which
# would shrink to an unreadable strip at 16:9. The crop keeps the agent
# trace, the flags, and the trend score; the full captures stay in the
# repo and are the ones linked from the README.
# Output: demo.mp4 (1280x720, 150s; no audio — captions carry the story).
# The script never invents frames: if a required screenshot is missing
# it stops and says which one, instead of substituting a mockup.
set -euo pipefail
cd "$(dirname "$0")/.."
for f in screenshots/01-empty.png screenshots/02-bonk-frame.png screenshots/03-usdc-frame.png screenshots/04-trend.png screenshots/05-wallet.png; do
  if [ ! -f "$f" ]; then echo "MISSING: $f — capture it first (see screenshots/CAPTURE.md)"; exit 1; fi
done
command -v ffmpeg >/dev/null || { echo "ffmpeg not found"; exit 1; }
FONT=/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
printf '%s' '1. No API key needed - paste a mint, or a name like BONK, and get a memo' > "$TMP/c1.txt"
printf '%s' '2. BONK, no key: 79/100 CAUTION - price, flags, 90 daily candles, every figure footnoted' > "$TMP/c2.txt"
printf '%s' '3. USDC, no key: 79/100 CAUTION - top pool SOL/USDC, pools ranked by 24h volume first' > "$TMP/c3.txt"
printf '%s' '4. Trend score 0-100 - EMA20/EMA60 plus volume, every deduction explained' > "$TMP/c4.txt"
printf '%s' '5. Wallet - real connection and signed read receipt, still no transfer' > "$TMP/c5.txt"
# Caption helper: drawtext from a text file (colons in the text would
# break the filter syntax if passed inline; percent signs must be written
# out as "percent" for the same reason).
cap() { echo "drawtext=fontfile=$FONT:textfile=$TMP/c$1.txt:fontcolor=white:fontsize=26:box=1:boxcolor=black@0.6:x=(w-text_w)/2:y=h-64"; }
CAP1=$(cap 1); CAP2=$(cap 2); CAP3=$(cap 3); CAP4=$(cap 4); CAP5=$(cap 5)
# 5 shots x 30s = 150s (2:30), under the 3-minute limit.
ffmpeg -y -loglevel error \
  -loop 1 -t 30 -i screenshots/01-empty.png \
  -loop 1 -t 30 -i screenshots/02-bonk-frame.png \
  -loop 1 -t 30 -i screenshots/03-usdc-frame.png \
  -loop 1 -t 30 -i screenshots/04-trend.png \
  -loop 1 -t 30 -i screenshots/05-wallet.png \
  -filter_complex "\
[0:v]scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=25,$CAP1[v0]; \
[1:v]scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=25,$CAP2[v1]; \
[2:v]scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=25,$CAP3[v2]; \
[3:v]scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=25,$CAP4[v3]; \
[4:v]scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=25,$CAP5[v4]; \
[v0][v1][v2][v3][v4]concat=n=5:v=1:a=0[out]" \
  -map "[out]" -c:v libx264 -pix_fmt yuv420p -r 25 demo.mp4
echo "Wrote demo.mp4"
ffprobe -v error -show_entries format=duration -of csv=p=0 demo.mp4
