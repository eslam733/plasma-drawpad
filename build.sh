#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
id=io.github.eslam733.drawpad
version=$(grep -o '"Version": "[^"]*"' plasma6/metadata.json | cut -d'"' -f4)
rm -rf dist
for plasma in 5 6; do
    pkg="dist/plasma$plasma/$id"
    mkdir -p "$pkg/contents/icons"
    mkdir -p "$pkg/contents/ui/shared/qml"
    mkdir -p "$pkg/contents/ui/shared/core"
    cp -r "plasma$plasma/." "$pkg/"
    cp shared/qml/*.qml "$pkg/contents/ui/shared/qml/"
    cp shared/core/*.mjs "$pkg/contents/ui/shared/core/"
    cp "icons/$id.svg" "$pkg/contents/icons/drawpad.svg"
    (cd "$pkg" && zip -qr "../../drawpad-plasma$plasma-$version.plasmoid" .)
done

if command -v gnome-extensions >/dev/null; then
    ext=gnome/drawpad@eslam733.github.io
    gnome/sync-core.sh
    gnome-extensions pack "$ext" --force --out-dir=dist \
        --extra-source=pad.js --extra-source=widgets.js --extra-source=core --extra-source=icons
fi
ls dist/*.plasmoid dist/*.zip 2>/dev/null
