#!/usr/bin/env bash
# Builds and installs the Plasma 5 widget, loads it in plasmawindowed and the Qt 5
# test harness, and fails on any QML/JS error. Usage: test/qml-check.sh
set -u
cd "$(dirname "$0")/.."
QMLSCENE=${QMLSCENE:-/tmp/claude-1000/-home-salah--config-Claude-scratch-workspaces-7a2ce722-0718-40ae-824f-ee4b18768984-98158a05-be7e-471a-9869-adcc1217cefb-scratch-2026-12-01-332e4c/541bfc06-f4d3-4449-847d-92c5a186d41d/scratchpad/qmlscene-pkg/root/usr/lib/qt5/bin/qmlscene}
log=$(mktemp)
status=0

./install.sh >/dev/null 2>&1 || { echo "install.sh failed"; exit 1; }
timeout 8 plasmawindowed io.github.eslam733.drawpad >"$log" 2>&1
errors=$(grep -E '\.qml|\.mjs|TypeError|ReferenceError|SyntaxError|is not a function|unavailable' "$log" | grep -v 'empty domain')
if [ -n "$errors" ]; then
    echo "PLASMA 5 WIDGET ERRORS:"
    echo "$errors" | sed 's|file://[^ ]*/contents/ui/||g'
    status=1
else
    echo "plasma5 widget: no QML errors"
fi

if [ -x "$QMLSCENE" ] && [ -f test/Harness.qml ]; then
    out=$(mktemp -d)
    printf 'var outDir = "%s";\nvar dark = false;\n' "$out" > test/config.js
    QT_QPA_PLATFORM=offscreen QT_QUICK_BACKEND=software timeout 20 "$QMLSCENE" test/Harness.qml >"$log" 2>&1
    rm -f test/config.js
    errors=$(grep -E 'qrc:|file://|TypeError|ReferenceError|SyntaxError|FAIL' "$log" | grep -v propagateSizeHints)
    if [ -n "$errors" ] || ! ls "$out"/*.png >/dev/null 2>&1; then
        echo "QT 5 HARNESS ERRORS (or no PNG written):"
        echo "$errors"
        status=1
    else
        echo "qt5 harness: ok, wrote $(ls "$out" | tr '\n' ' ')"
    fi
fi
rm -f "$log"
exit $status
