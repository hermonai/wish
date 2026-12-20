#!/bin/sh
# Test the real bridge and reject any request outside the expected preview.
set -eu
input=$(/bin/cat)
[ "$input" = '{"platform":"macos","mode":"dry-run","width":1600,"height":900,"lines":["open \"Google Chrome\""]}' ] || exit 1
echo '{"preview_only":true,"authorized":false,"mode":"dry-run","steps":[{"verb":"open"}]}'
