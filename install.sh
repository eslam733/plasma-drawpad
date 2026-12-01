#!/usr/bin/env bash
# Install or update Draw Pad for the current user: the Plasma widget, its icon,
# and a start menu entry that opens it in its own window. Works on Plasma 5 and 6.
set -euo pipefail
cd "$(dirname "$0")"
id=io.github.eslam733.drawpad
data="${XDG_DATA_HOME:-$HOME/.local/share}"
icon="$data/icons/hicolor/scalable/apps/$id.svg"

./build.sh >/dev/null
if command -v kpackagetool6 >/dev/null; then plasma=6; else plasma=5; fi
tool="kpackagetool$plasma"
"$tool" -t Plasma/Applet -i "dist/plasma$plasma/$id" 2>/dev/null || "$tool" -t Plasma/Applet -u "dist/plasma$plasma/$id"

install -Dm644 "icons/$id.svg" "$icon"
# point the menu entry at the icon file directly, so it shows without an icon cache refresh
sed "s|^Icon=.*|Icon=$icon|" "desktop/$id.desktop" | install -Dm644 /dev/stdin "$data/applications/$id.desktop"
for cache in kbuildsycoca6 kbuildsycoca5; do
    command -v "$cache" >/dev/null && { "$cache" >/dev/null 2>&1 || true; break; }
done

echo "Installed for Plasma $plasma. Find 'Draw Pad' in the start menu, or add the widget via Add Widgets > Draw Pad."
