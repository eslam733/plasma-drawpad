#!/usr/bin/env bash
# Install or update Draw Pad for the current user: the Plasma widget, its icon,
# and a start menu entry that opens it in its own window.
set -euo pipefail
cd "$(dirname "$0")"
id=io.github.eslam733.drawpad
data="${XDG_DATA_HOME:-$HOME/.local/share}"
icon="$data/icons/hicolor/scalable/apps/$id.svg"

kpackagetool5 -t Plasma/Applet -i "plasmoid/$id" 2>/dev/null || kpackagetool5 -t Plasma/Applet -u "plasmoid/$id"
install -Dm644 "icons/$id.svg" "$icon"
# point the menu entry at the icon file directly, so it shows without an icon cache refresh
sed "s|^Icon=.*|Icon=$icon|" "desktop/$id.desktop" | install -Dm644 /dev/stdin "$data/applications/$id.desktop"
command -v kbuildsycoca5 >/dev/null && kbuildsycoca5 >/dev/null 2>&1 || true

echo "Installed. Find 'Draw Pad' in the start menu, or add the widget via Add Widgets > Draw Pad."
