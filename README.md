<p align="center"><img src="icons/io.github.eslam733.drawpad.svg" width="96" alt=""></p>

# Draw Pad

A quick sketch pad for system design. Drop boxes, databases and arrows, label them, and save a PNG. It runs as a KDE Plasma widget (panel, desktop or its own window from the start menu) and as a standalone app on any desktop.

![Draw Pad showing a small service architecture](docs/screenshot.png)

## Install

### KDE Plasma 5 or 6

Install it from the KDE Store: [Plasma 6](https://store.kde.org/p/2383218/) or [Plasma 5](https://store.kde.org/p/2383219/). In Plasma itself: right-click the panel → **Add Widgets…** → **Get New Widgets…** → search **Draw Pad**. Or from source:

```bash
git clone https://github.com/eslam733/plasma-drawpad.git
cd plasma-drawpad
./install.sh
```

This picks the right widget for your Plasma version and installs it with its icon and a **Draw Pad** start menu entry. To put it in a panel or on the desktop, right-click it, choose **Add Widgets…** and search for **Draw Pad**.

You can also grab a `.plasmoid` file from [Releases](https://github.com/eslam733/plasma-drawpad/releases) and install it with `kpackagetool6 -t Plasma/Applet -i drawpad-plasma6-*.plasmoid` (or `kpackagetool5` with the Plasma 5 file).

### Any desktop (GNOME, KDE, …)

Download `drawpad.flatpak` from [Releases](https://github.com/eslam733/plasma-drawpad/releases) and open it (GNOME Software and KDE Discover can install it), or run:

```bash
flatpak install --user drawpad.flatpak
flatpak run io.github.eslam733.plasma-drawpad
```

Flatpak fetches the KDE runtime it needs from Flathub on first install. The app is not listed on Flathub itself; the bundle is built by GitHub Actions from `flatpak/io.github.eslam733.plasma-drawpad.yml`.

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

| Path | What it is |
|---|---|
| `shared/` | `DrawPad.qml` (canvas, tools, history) and `Glyph.qml` (toolbar icons). Plain QtQuick, runs on Qt 5.15 and Qt 6 |
| `plasma5/`, `plasma6/` | Widget entry point and metadata for each Plasma version |
| `app/`, `CMakeLists.txt` | Standalone Qt 6 app |
| `flatpak/` | Flatpak manifest, desktop entry and AppStream metadata |
| `build.sh` | Builds both `.plasmoid` packages into `dist/` |

Build and run the app:

```bash
cmake -B build -G Ninja && cmake --build build && ./build/drawpad
```

Try widget changes without touching your panel: `./install.sh && plasmawindowed io.github.eslam733.drawpad`

`test/Harness.qml` draws a sample architecture through the pad's pointer API, checks erase, undo/redo and save/reload, and exports a PNG:

```bash
printf 'var outDir = "/tmp/drawpad";\nvar dark = false;\n' > test/config.js
mkdir -p /tmp/drawpad
QT_QPA_PLATFORM=offscreen QT_QUICK_BACKEND=software qmlscene test/Harness.qml
```

## License

GPL-2.0-or-later
