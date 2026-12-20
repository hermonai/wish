#!/bin/bash
# Explicit, per-user installation. Never launch a desktop agent or request OS permissions.
set -euo pipefail
[[ "$(uname -s)" == Darwin ]] || { echo "This installer requires macOS." >&2; exit 1; }
repo="$(cd "$(dirname "$0")/../.." && pwd -P)"
src="$(dirname "$repo")/glide"
url=https://github.com/mapleaiorg/glide.git
if [[ ! -e "$src" ]]; then
  git clone --no-checkout "$url" "$src"
  git -C "$src" checkout --detach 14dca8b6c49b828a0d29eeeaf25ee20a9204cd94
fi
[[ "$(git -C "$src" remote get-url origin)" == "$url" ]] || { echo "Unexpected Glide checkout origin." >&2; exit 1; }
bundle="$src/app/build/Glide.app"
if [[ ! -d "$bundle" || ( ! -x "$src/.venv-voice/bin/python" && ! -x "$src/.venv/bin/python" ) ]]; then
  make -C "$src" app-adhoc
fi
if [[ ! -x "$src/clients/target/release/glide-review" ]]; then
  (cd "$src/clients" && cargo build --release --locked --bin glide-review)
fi
identifier=org.mapleai.glide.app

verify_bundle() {
  [[ ! -L "$1" && "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$1/Contents/Info.plist")" == "$identifier" ]]
  /usr/bin/codesign --verify --deep --strict "$1"
}
verify_bundle "$bundle"
dest="$HOME/Applications/Glide.app"
mkdir -p "$HOME/Applications"
if [[ -e "$dest" || -L "$dest" ]]; then
  verify_bundle "$dest"
  /usr/bin/diff -qr "$bundle" "$dest" >/dev/null || { echo "Keeping a different installed Glide. Compare both builds before replacing it." >&2; exit 1; }
else
  stage="$(mktemp -d "$HOME/Applications/.wish-glide.XXXXXXXX")"
  trap 'rm -rf "$stage"' EXIT
  /usr/bin/ditto "$bundle" "$stage/Glide.app"
  verify_bundle "$stage/Glide.app"
  /bin/mv -n "$stage/Glide.app" "$dest"
  verify_bundle "$dest"
fi
echo "Verified $dest"
node --input-type=module -e '
import {checkVoice} from "./scripts/wish-local/recognizer.mjs"
try { await checkVoice(); console.log("Glide local speech ready. Run pnpm wish:voice.") }
catch { console.warn("Glide installed. Configure an offline speech model to use dictation.") }
'
