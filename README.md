<p align="center"><img src="icons/io.github.eslam733.drawpad.svg" width="96" alt=""></p>

# Draw Pad

A quick sketch pad for system design. Drop boxes, databases and arrows, label them, and save a PNG. It lives in your KDE Plasma panel or desktop, or opens from the start menu in its own window.

![Draw Pad showing a small service architecture](docs/screenshot.png)

## Install (KDE Plasma 5)

```bash
git clone https://github.com/eslam733/plasma-drawpad.git
cd plasma-drawpad
./install.sh
```

This installs the widget, its icon and a **Draw Pad** start menu entry. To put it in a panel or on the desktop, right-click it, choose **Add Widgets…** and search for **Draw Pad**.

## Tools

| Tool | Key | Use |
|---|---|---|
| Select | V | Click to select, drag to move, drag corner handles to resize or to move arrow ends |
| Pen | P | Freehand |
| Line / Arrow | L / A | Connections. Hold Shift to snap to 45° |
| Box | R | Services. Hold Shift for a square |
| Ellipse | O | Clients, actors |
| Diamond | D | Decisions |
| Database | B | Databases, caches, storage |
| Text | T | Free text. Clicking inside a shape labels the shape instead |
| Eraser | E | Click or drag over shapes |

- **Double-click** a shape or arrow (or select it and press Enter) to label it. Labels move with the shape and wrap inside boxes.
- The bottom bar sets color, stroke width, tinted fill, dashed lines (good for async calls), grid, snap to grid, and pin (keeps the panel popup open while you work elsewhere). A style you pick also applies to the selected shape.
- `Ctrl+Z` / `Ctrl+Shift+Z` undo and redo · `Delete` removes the selection · `Ctrl+D` duplicates · `Esc` deselects · `G` toggles the grid · `Ctrl+S` saves a PNG to `~/Pictures`.
- Your drawing is saved automatically and comes back after a restart.

## Development

- `plasmoid/io.github.eslam733.drawpad/` is the Plasma package. `DrawPad.qml` holds the canvas and tools and only needs QtQuick and QtQuick.Controls, so it can run outside Plasma too.
- Try changes without touching your panel: `./install.sh && plasmawindowed io.github.eslam733.drawpad`
- `test/Harness.qml` draws a sample architecture through the pad's pointer API, checks erase, undo/redo and save/reload, and exports a PNG:

```bash
printf 'var outDir = "/tmp/drawpad";\nvar dark = false;\n' > test/config.js
mkdir -p /tmp/drawpad
QT_QPA_PLATFORM=offscreen QT_QUICK_BACKEND=software qmlscene test/Harness.qml
```

## License

GPL-2.0-or-later
