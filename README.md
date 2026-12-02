<p align="center"><img src="icons/io.github.eslam733.drawpad.svg" width="96" alt=""></p>

# Draw Pad

A sketch pad for system design. Draw services, databases, queues and the connections between them, label them, and keep the work in drawings and pages. It runs as a KDE Plasma widget (panel, desktop or its own window from the start menu), as a GNOME Shell extension, and as a standalone app on any desktop. AI assistants can draw with you through its MCP server.

Try it in the browser: [drawpad-sketch.vercel.app](https://drawpad-sketch.vercel.app)

![Draw Pad showing a microservice architecture](docs/screenshot.png)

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

### GNOME Shell 46 to 50

Draw Pad is also a GNOME Shell extension: a button in the top bar that opens the pad.

![Draw Pad in the GNOME top bar](docs/screenshot-gnome.png)

Download `drawpad@eslam733.github.io.shell-extension.zip` from [Releases](https://github.com/eslam733/plasma-drawpad/releases), then:

```bash
gnome-extensions install drawpad@eslam733.github.io.shell-extension.zip
```

Log out and back in, then turn it on in the Extensions app or with `gnome-extensions enable drawpad@eslam733.github.io`.

### Any desktop (GNOME, KDE, …)

Download `drawpad.flatpak` from [Releases](https://github.com/eslam733/plasma-drawpad/releases) and open it (GNOME Software and KDE Discover can install it), or run:

```bash
flatpak install --user drawpad.flatpak
flatpak run io.github.eslam733.plasma-drawpad
```

Flatpak fetches the KDE runtime it needs from Flathub on first install. The app is not listed on Flathub itself; the bundle is built by GitHub Actions from `flatpak/io.github.eslam733.plasma-drawpad.yml`.

## What it does

- **Shapes for system design**: box, ellipse, diamond, database, sticky note and frame on the toolbar, plus queue, cache, load balancer, server, cloud, actor, browser, phone, document, hexagon, parallelogram and step in the shape library.
- **Connectors** stay attached to shapes when you move them. Pick straight, elbow or curved routes and the arrowheads at each end; drop an end on a shape's edge dot to attach it there.
- **Select several items** (drag a box around them or Shift+click) to move, align, distribute, group, lock, rotate or duplicate them from the bar that appears.
- **Style**: colours (or any colour), tinted or solid fill, line width, dashed or dotted lines, opacity, an optional hand-drawn look, text size, bold and alignment.
- **Drawings and pages**: keep several drawings, each with pages (tabs at the bottom; × deletes a page, Ctrl+Z brings it back). Pan with the hand tool, Space or the middle mouse button, and zoom with Ctrl+wheel.
- **Templates and Mermaid**: start from a three-tier, microservices, event-driven or CQRS template, or paste a Mermaid flowchart. Export PNG, SVG or Mermaid, or copy any of them.
- Everything is saved automatically in `~/.local/share/drawpad/drawings`.

Double-click a shape or connector to label it (Shift+Enter adds a line). Press **?** for every keyboard shortcut; the common ones:

| Key | Does |
|---|---|
| V · H · P · L · A · T · E | Select, hand, pen, line, arrow, text, eraser |
| R · O · D · B · N · F | Box, ellipse, diamond, database, sticky note, frame |
| Ctrl+Z · Ctrl+Shift+Z | Undo, redo |
| Ctrl+D · Delete | Duplicate, delete |
| Ctrl+G · Ctrl+L | Group, lock |
| Alt+drag | Move without snapping to the grid |
| Ctrl+0 · Ctrl+1 | Actual size, fit to content |
| Ctrl+S · Ctrl+Shift+S | Save PNG, save SVG to Pictures |

## Draw with an AI assistant (MCP)

`mcp/` is an MCP server that lets Claude, Cursor, Codex or any MCP client read and edit your drawings, lay out Mermaid diagrams, export PNGs it can look at, and drive the open pad live. Setup for each client is in [mcp/README.md](mcp/README.md); for Claude Code:

```bash
cd mcp && npm install
claude mcp add drawpad -- node "$PWD/server.mjs"
```

## Development

| Path | What it is |
|---|---|
| `shared/core/` | The editor: document model, shapes, connectors, rendering to a display list, Mermaid and SVG. Plain JavaScript shared by every host; tests in `test/core/` |
| `shared/qml/` | The Plasma and app UI (`DrawPad.qml` and its parts). Runs on Qt 5.15 and Qt 6 |
| `plasma5/`, `plasma6/` | Widget entry points, metadata and file hosts for each Plasma version |
| `app/`, `CMakeLists.txt` | Standalone Qt 6 app |
| `gnome/` | GNOME Shell extension (`pad.js`, `widgets.js`); `sync-core.sh` copies the core in |
| `mcp/` | MCP server for AI assistants |
| `website/` | The landing page and browser demo |
| `flatpak/`, `snap/` | Packaging |
| `build.sh` | Builds both `.plasmoid` packages and the GNOME extension zip into `dist/` |

Build and run the app:

```bash
cmake -B build -G Ninja && cmake --build build && ./build/drawpad
```

Try widget changes without touching your panel: `./install.sh && plasmawindowed io.github.eslam733.drawpad`

Tests:

```bash
gjs -m test/core/run.mjs              # the editor core
(cd mcp && npm test)                  # the MCP server
test/qml-check.sh                     # loads the Plasma 5 widget and runs test/Harness.qml
qmlscene test/SaveRace.qml            # saving against slow, racing file writes
python test/undo_keys.py              # Ctrl+Z with real key events (PySide6)
```

`test/Screens.qml` renders the screenshots in `docs/`, and `test/Bench.qml` measures a shape drag.

## License

GPL-2.0-or-later
