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
ls dist/*.plasmoid
