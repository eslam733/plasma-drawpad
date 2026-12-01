#!/usr/bin/env bash
# Assemble the Plasma 5 and Plasma 6 widget packages in dist/.
# Both share the canvas code in shared/ and the icon in icons/.
set -euo pipefail
cd "$(dirname "$0")"
id=io.github.eslam733.drawpad
version=$(grep -o '"Version": "[^"]*"' plasma6/metadata.json | cut -d'"' -f4)
rm -rf dist
for plasma in 5 6; do
    pkg="dist/plasma$plasma/$id"
    mkdir -p "$pkg/contents/icons"
    cp -r "plasma$plasma/." "$pkg/"
    cp shared/*.qml "$pkg/contents/ui/"
    cp "icons/$id.svg" "$pkg/contents/icons/drawpad.svg"
    (cd "$pkg" && zip -qr "../../drawpad-plasma$plasma-$version.plasmoid" .)
done

# GNOME Shell extension zip, ready for extensions.gnome.org
if command -v gnome-extensions >/dev/null; then
    ext=gnome/drawpad@eslam733.github.io
    gnome-extensions pack "$ext" --force --out-dir=dist \
        --extra-source=model.js --extra-source=render.js --extra-source=pad.js --extra-source=icons
fi
ls dist/*.plasmoid dist/*.zip 2>/dev/null
