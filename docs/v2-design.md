# Draw Pad v2: shared core contract

Draw Pad runs in three hosts:

- **QML**: Plasma 5 widget (Qt 5.15), Plasma 6 widget (Qt 6), standalone app (Qt 6)
- **GJS**: GNOME Shell extension (GNOME 46 to 50)

v2 moves everything that is not drawing pixels or building widgets into one set of
plain ECMAScript modules in `shared/core/`. All three runtimes import `.mjs` files
(verified: Qt 5.15 `import "x.mjs" as X`, Qt 6 same, GJS `import ... from './x.mjs'`).

Hosts only do: widgets, pointer/keyboard plumbing, painting a display list, text
measurement, and platform services (settings, clipboard, files).

## Rules for core code

- Pure ES2020 modules, `.mjs`, no imports outside `shared/core/`. No `console`, no
  `print`, no timers, no Qt/GJS objects. Must run unchanged in Qt 5.15's V4 engine:
  no optional chaining assignment, no class fields (`x = 1` in class body), no
  private `#fields`, no top-level await, no `Array.prototype.at`, no `structuredClone`,
  no regex lookbehind. `?.` and `??` are fine. Prefer plain functions and classes with
  constructor-assigned properties.
- Deterministic: anything random (sketchy style) uses a seeded PRNG keyed by shape id.
- Coordinates are **world** coordinates (pixels at zoom 1) unless a name says `screen`.
- Angles in radians. Colors resolved to `[r, g, b, a]` floats 0..1 only in the display list.

## Files

| File | Exports |
|---|---|
| `shared/core/doc.mjs` | document model, migration from v1, ids, pages, history |
| `shared/core/shapes.mjs` | shape catalog (geometry per shape type) |
| `shared/core/geometry.mjs` | path helpers, transforms, bounds, hit-testing, intersections |
| `shared/core/connectors.mjs` | endpoint resolution, routing, arrowheads, line jumps |
| `shared/core/sketch.mjs` | seeded PRNG and path roughening |
| `shared/core/render.mjs` | display list for a page, overlays, export bounds |
| `shared/core/editor.mjs` | `Editor` class: tools, selection, commands, input handling |
| `shared/core/templates.mjs` | built-in templates |
| `shared/core/mermaid.mjs` | Mermaid flowchart import/export with auto layout |
| `shared/core/svg.mjs` | display list to SVG string |
| `shared/core/index.mjs` | re-exports everything hosts need |

Tests: `test/core/*.test.mjs`, run with `gjs -m test/core/run.mjs` (a tiny runner, no npm).

## Document model

```js
Doc  = { version: 2, current: 0, pages: [Page] }
Page = { id, name, shapes: [Item], view: { x: 0, y: 0, zoom: 1 } }
// view.x/view.y = world point shown at the canvas's top-left; screen = (world - view) * zoom
```

Every item has `id` (string, unique in the doc), `type`, `style`, `locked` (bool),
`group` (string or null). Z-order is array order (last = top).

```js
Box       = { ...common, type: <catalog type>, x, y, w, h, rot, text }   // x,y = top-left before rotation
Text      = { ...common, type: 'text', x, y, w, h, rot, text }            // w,h kept in sync via measure
Pen       = { ...common, type: 'pen', points: [x, y, x, y, ...] }
Image     = { ...common, type: 'image', x, y, w, h, rot, src }            // src = 'data:image/png;base64,...'
Connector = { ...common, type: 'connector', from: End, to: End, route, startHead, endHead, text }
End       = { x, y } | { shape: id, anchor: 'n'|'e'|'s'|'w'|'auto' }
route     = 'straight' | 'elbow' | 'curved'
heads     = 'none' | 'arrow' | 'open' | 'triangle' | 'diamond' | 'circle'
```

```js
Style = {
  stroke: 'ink' | '#rrggbb',      // 'ink' follows the theme text color
  fill: 'none' | 'tint' | 'solid', // tint = stroke color at 0.16 alpha, solid = stroke color at 1 (text drawn in paper color)
  fillColor: null | '#rrggbb',     // overrides the fill color (sticky note uses '#fde68a')
  width: 1.5 | 2.5 | 4,
  dash: 'solid' | 'dashed' | 'dotted',
  opacity: 0.1 .. 1,
  sketchy: false,
  radius: 8,                       // corner radius for shapes that have corners
  fontSize: 14,                    // 12 | 14 | 18 | 24 | 32
  bold: false,
  align: 'center',                 // 'left' | 'center' | 'right'
}
```

`doc.mjs` exports:

- `DEFAULT_STYLE`, `newId()` (short base36, unique per call), `emptyDoc()`, `newPage(name)`
- `normalizeItem(item)` fills a partial item (missing id, style fields, locked, group, rot, text) with defaults.
- `parseDoc(json)` returns a valid Doc. Accepts v2 JSON, the v1 array format (see below),
  or garbage (returns `emptyDoc()`). Fills missing fields with defaults.
- `stringifyDoc(doc)`
- `class History(limit = 100)` with `checkpoint(doc)`, `undo(doc)` returns the previous doc
  or null, `redo(doc)`, `canUndo`, `canRedo`, `clear()`. Stores JSON strings.

**v1 migration** (current saved drawings): v1 is an array of
`{t, c, w, f, d, x1, y1, x2, y2, label}` boxes (`rect|ellipse|diamond|db`),
`{t: 'line'|'arrow', ...}`, `{t: 'pen', c, w, p}`, `{t: 'text', c, s, x, y, text}`.
Map `c` to `style.stroke`, `w` to `style.width`, `f` true to `fill: 'tint'`, `d` true to
`dash: 'dashed'`, `label` to `text`, x1..y2 to normalized x/y/w/h. Lines become free
connectors (`route: 'straight'`, `endHead: 'arrow'` for arrows, `'none'` for lines).
Text `s` becomes `fontSize`, `align: 'left'`.

## Shape catalog (`shapes.mjs`)

`CATALOG` is an ordered array; `shapeDef(type)` looks one up. Each entry:

```js
{
  type, name,                 // name shown in the shape library, e.g. 'Load balancer'
  key,                        // single-letter tool shortcut or null
  size: [w, h],               // default size when clicked instead of dragged
  outline(w, h, style),       // Path, local coords (0,0 = top-left). Closed. Used for fill, hit-test, connector clipping
  details(w, h, style),       // array of Paths stroked on top (cylinder front rim, browser bar, server slots...), may be []
  textBox(w, h),              // {x, y, w, h} where the label goes, local coords
  textValign,                 // 'middle' (default) | 'top' (frame, note) | 'below' (actor: label under the figure)
  defaults,                   // style overrides, e.g. note: {fill: 'solid', fillColor: '#fde68a'}, frame: {dash: 'dashed'}
  keepAspect,                 // true for actor, step, phone
}
```

Types (all required): `rect` (R), `ellipse` (O), `diamond` (D), `db` (B, vertical cylinder),
`queue` (horizontal cylinder), `cache` (cylinder with a lightning bolt detail),
`loadbalancer` (rounded rect with a fan of three arrows detail), `cloud`, `actor`
(stick figure, label below), `server` (box with three horizontal slots and status dots),
`browser` (window with top bar, three dots, address field), `phone` (rounded tall rect
with notch and home bar), `frame` (F, dashed rect, title in a tab at top-left, label at top),
`note` (N, sticky note with folded corner, yellow solid fill), `document` (wavy bottom edge),
`hexagon`, `parallelogram`, `step` (circle, text is a number, auto-incremented on create).

### Path format

Array of segments: `['M', x, y]`, `['L', x, y]`, `['C', x1, y1, x2, y2, x, y]`, `['Z']`.
Only these four. Arcs and ellipses are approximated with cubic Béziers
(`geometry.ellipsePath(cx, cy, rx, ry)`, `geometry.arcPath(cx, cy, rx, ry, a0, a1)` using the
standard 4-segment kappa approximation, split per quarter).

## Geometry (`geometry.mjs`)

- `transformPath(path, fn)`, `translatePath`, `rotatePath(path, cx, cy, angle)`, `scalePath`
- `pathBounds(path)`, `flattenPath(path, tolerance = 0.5)` returns polylines (arrays of x,y)
- `itemBounds(item, measure)` axis-aligned world bounds including rotation
- `itemOutlineWorld(item)` outline in world coords with rotation applied
- `hitItem(item, x, y, tol, measure)` true if (x, y) is inside a filled or unfilled box-like shape,
  or within `tol` of a stroke for pen/connector, or inside text/image bounds
- `pointInPolygon`, `segDist`, `segmentIntersection(a, b, c, d)`,
  `rayOutlineIntersection(item, fromX, fromY, toX, toY)` (first hit of the segment with the outline)
- `rectsIntersect`, `rectContains`, `unionRects`
- `snap(v, grid)`

## Connectors (`connectors.mjs`)

- `anchorPoint(shape, anchor)` world point for 'n'|'e'|'s'|'w' (outline midpoint on that side, rotated)
- `anchorNormal(shape, anchor)` unit vector pointing out of the shape
- `resolveEnds(conn, itemsById)` returns `{x1, y1, x2, y2, n1, n2}`. Bound `auto` ends sit where the
  line from the other end's point to this shape's center crosses the outline. Missing shapes
  fall back to the stored `x, y` (callers keep `x, y` on bound ends updated whenever they resolve).
- `routePoints(conn, ends)` world polyline: straight = 2 points; elbow = orthogonal route that leaves
  along `n1` and enters along `n2` (at least 16px stubs), at most 5 segments; curved = cubic, returned as a Path
- `connectorPath(conn, itemsById, jumpsOver)` Path including line jumps: where this connector crosses an
  earlier connector's straight/elbow segment, insert a 5px-radius semicircle hop
- `arrowHead(kind, tipX, tipY, angle, width)` returns `{path, filled}`; size scales with width
- `labelPoint(conn, path)` midpoint along the route length

## Sketch (`sketch.mjs`)

- `rng(seed)` returns a function giving floats 0..1 (mulberry32 on a hash of the string seed)
- `roughen(path, seed, amount = 1.2)` flattens and returns two jittered Paths (draw both, like
  hand-drawn double strokes); deterministic per seed

## Display list (`render.mjs`)

`renderPage(doc, pageIndex, opts)` returns an array of ops in **world** coordinates:

```js
{ op: 'path', d: Path, stroke: { color, width, dash: [on, off] | null, cap: 'round', join: 'round' } | null,
  fill: { color } | null }
{ op: 'text', x, y, w, lines: [string], size, bold, align, color, lineHeight, rot, cx, cy }
  // x,y = top-left of the text block (block height = lines.length * lineHeight); painter rotates around cx,cy by rot
{ op: 'image', src, x, y, w, h, rot }
```

`opts = { theme: { ink, paper, accent } (color arrays), measure(text, size, bold) -> width,
grid: bool, gridSize: 16, overlays: Overlays | null, zoom }`.
Painters apply the view transform themselves; overlay ops use `width / zoom` so handles keep
their screen size. Grid dots are emitted as one path of tiny squares covering
`opts.viewport` (`{x, y, w, h}` in world coords) only.

Text wrapping happens in core: `wrapText(text, maxWidth, size, bold, measure)` honors `\n`.

Overlays (from the editor): selection outlines (dashed accent), 8 resize handles + rotation handle
for a single unlocked box, endpoint handles for a selected connector, marquee rectangle,
connector snap points (4 dots) on the shape under the pointer while the line/arrow tool is active,
the draft item being drawn, and a lock badge on selected locked items.

`exportOps(doc, pageIndex, { selectionIds, transparent, padding = 24, theme, measure })`
returns `{ ops, bounds }` with no overlays, no grid, and a paper background rect unless transparent.

## Editor (`editor.mjs`)

```js
const ed = new Editor({ measure, onChange })   // onChange(kind) with kind in
                                               // 'paint' | 'doc' | 'selection' | 'tool' | 'view' | 'edit' | 'status'
ed.load(json)  ed.toJSON()  ed.doc  ed.page  ed.pageIndex
ed.tool  ed.style  ed.selection (array of ids)  ed.status (string)  ed.editing (null or EditRequest)
ed.setViewport(w, h)                           // canvas size in screen px
ed.render(theme, { grid })                     // display list incl. overlays for the current page
```

Input (screen coordinates, the editor converts with the page view):

- `pointerDown(sx, sy, ev)`, `pointerMove(sx, sy, ev)`, `pointerUp(sx, sy, ev)` with
  `ev = { button: 'left'|'middle'|'right', shift, ctrl, alt, time }` (time in ms; the editor
  detects double-clicks itself: 400 ms, 6 px)
- `wheel(sx, sy, dx, dy, ev)`: plain wheel pans, Ctrl+wheel zooms at the cursor (0.1 to 4)
- `key(name, ev)` returns true if handled. Names are lowercase key names: 'a'..'z', '0'..'9',
  'delete', 'backspace', 'escape', 'enter', 'f2', 'left', 'right', 'up', 'down', 'space',
  '[', ']', '=', '-', '/', '?'. Space held + drag pans (`keyUp('space')` ends it).

Tools: `select`, `hand`, `pen`, `line`, `arrow`, `text`, `eraser`, and every catalog type.
Dragging creates; a plain click with a box tool creates the default size centered on the point.
After creating a box or connector the tool stays (as today).

Connector tools bind ends: press on/near (8 px screen) a box binds `from` (anchor = nearest snap
point if within 10 px screen, else 'auto'); release on a box binds `to`. Dragging a selected
connector's endpoint handle rebinds or frees it. Moving or resizing a box re-routes connected connectors.
Deleting a box frees its connectors at their last resolved points.

Selection: click selects (Shift+click toggles), drag on empty space draws a marquee (items fully
inside are selected), clicking a grouped item selects the whole group, Esc clears. Dragging a
selected frame also moves items whose bounds are fully inside it at drag start. Locked items can be
selected (to unlock) but not moved, resized, rotated, erased or deleted. Resize keeps aspect with
Shift or for `keepAspect` types. Rotation handle snaps to 15° with Shift. Grid snapping applies to
creation, move and resize when `ed.snapToGrid` is true (default true; 16 px).

Text editing: double-click a box/connector/text (or Enter/F2 on a single selection, or click with the
text tool) sets `ed.editing = { id, text, rect /* screen rect to place an editor */, fontSize, bold,
align, multiline: true }` and fires 'edit'. Hosts show a multi-line editor (Enter commits, Shift+Enter
newline, Esc cancels) and call `ed.commitText(text)` or `ed.cancelText()`. Empty text on a Text item
deletes it. New text items are created on commit.

`ed.command(name, arg)` returns a value for some commands. Names:

| Command | Effect |
|---|---|
| `undo`, `redo`, `clear` | history; clear empties the current page (undoable) |
| `selectAll`, `deselect`, `delete`, `duplicate` | |
| `copy`, `cut` | return a JSON string (`{"drawpad": 2, "items": [...]}`) for the system clipboard and keep it internally |
| `paste` (arg: optional clipboard text) | pastes drawpad JSON (new ids, offset 16 px, remapped connector bindings); falls back to the internal buffer; plain text that is not drawpad JSON becomes a Text item at the view center |
| `group`, `ungroup` | |
| `front`, `back`, `forward`, `backward` | z-order |
| `align` (arg: 'left'\|'hcenter'\|'right'\|'top'\|'vcenter'\|'bottom') | needs 2+ items |
| `distribute` (arg: 'h'\|'v') | needs 3+ items |
| `lock`, `unlock`, `toggleLock` | |
| `rotate` (arg: degrees) | rotates selected boxes about their own centers |
| `nudge` (arg: {dx, dy}) | arrow keys call this; Shift = 10x |
| `setTool` (arg) | |
| `setStyle` (arg: partial Style) | updates `ed.style` and every selected item (only fields that apply) |
| `setConnector` (arg: {route?, startHead?, endHead?}) | for selected connectors and the default for new ones |
| `zoomIn`, `zoomOut`, `zoomReset`, `zoomFit` (fit current page content, or selection if any) | |
| `addPage` (arg: name), `renamePage` (arg: {index, name}), `deletePage` (arg: index, keeps at least one), `switchPage` (arg: index), `movePage` (arg: {from, to}) | |
| `applyTemplate` (arg: id) | inserts the template's items at the view center, selected |
| `insertImage` (arg: {src, w, h}) | at the view center, scaled to at most 480 px wide |
| `importMermaid` (arg: text) | inserts laid-out items, selected; returns {ok, error} |
| `exportMermaid` | returns Mermaid text for the current page |
| `exportSVG` (arg: {selectionOnly, transparent, theme}) | returns an SVG string |
| `exportOps` (arg: {selectionOnly, transparent, theme}) | returns {ops, bounds} for PNG painting |

Keyboard map handled by `key()` (hosts forward everything; the shortcut overlay text comes from
`SHORTCUTS` exported by editor.mjs as `[{keys: 'Ctrl+C', action: 'Copy'}, ...]`):

V select, H hand, P pen, L line, A arrow, T text, E eraser, R rect, O ellipse, D diamond, B database,
N note, F frame, G toggle grid, ? shortcut overlay (fires 'status' with `ed.showShortcuts = true`),
Delete/Backspace delete, Esc deselect/cancel, Enter/F2 edit text, arrows nudge (Shift x10),
Ctrl+A select all, Ctrl+C/X/V copy/cut/paste (hosts handle system clipboard, see below),
Ctrl+D duplicate, Ctrl+Z undo, Ctrl+Shift+Z or Ctrl+Y redo, Ctrl+G group, Ctrl+Shift+G ungroup,
Ctrl+] / Ctrl+[ forward/backward, Ctrl+Shift+] / Ctrl+Shift+[ front/back, Ctrl+L toggle lock,
Ctrl+= / Ctrl+- zoom, Ctrl+0 zoom 100%, Ctrl+1 zoom to fit. Ctrl+S, Ctrl+Shift+S, Ctrl+Shift+C
are host actions (PNG, SVG, copy PNG) and return false from `key()`.

## Templates (`templates.mjs`)

`TEMPLATES = [{ id, name, build(newId) -> Item[] }]` with ids `three-tier`, `microservices`,
`event-driven`, `cqrs`. Items use ids from `newId()`, bound connectors, labels, coordinates around (0, 0).
Items may carry a partial `style`; the editor fills the rest with `normalizeItem` from doc.mjs.
`templates.mjs`, `mermaid.mjs` and `svg.mjs` import nothing from other core files.

## Mermaid (`mermaid.mjs`)

- `parseMermaid(text, newId)` supports `flowchart`/`graph` with `TD|TB|BT|LR|RL`, node shapes
  `A[rect] A(round) A([stadium]) A[(db)] A((circle)) A{diamond} A{{hexagon}} A[/para/] A>flag]`,
  edges `-->`, `---`, `-.->`, `==>`, labels `-->|text|` and `-- text -->`, chains `A --> B --> C`,
  `subgraph id [title] ... end` (becomes a frame around its nodes), comments `%%`.
  Returns `{ items, error }` with a layered layout (longest-path ranks, barycenter ordering, 180 px
  rank gap, 60 px sibling gap) and bound connectors.
- `toMermaid(items)` exports boxes and bound connectors as `flowchart LR`.

## SVG (`svg.mjs`)

`toSVG({ ops, bounds })` returns a standalone SVG string: paths (`d` from segments), fills, strokes,
dashes, `<text>` with `<tspan>` per line (font-family sans-serif, weight, `text-anchor` by align),
`<image href>` with rotation transforms. XML-escape all text.

## Host responsibilities

- Paint ops on their canvas: Canvas2D (QML) or Cairo (GJS). Apply `translate(-view.x*zoom, -view.y*zoom)`
  and `scale(zoom)` first. Text with Pango (GJS) or `ctx.font` (QML); measure must match painting.
- Map input to the editor; show the text editor for `ed.editing`; toolbars call `command`.
- PNG export: paint `exportOps` to an image surface the size of `bounds`.
- System clipboard: Ctrl+C sets the clipboard text to the returned JSON. Ctrl+V reads clipboard text
  (and, where the host can, an image, sent to `insertImage`). Copy PNG puts image/png on the clipboard.
- Drawings: a list of named documents kept in host settings; hosts store `{current, drawings: [{name, json}]}`.
- Files: Save/Open `.drawpad` JSON, export PNG/SVG/Mermaid to `~/Pictures` / `~/Documents/Draw Pad`.

## MCP server (`mcp/`)

Lets Claude and any other MCP client (Claude Code, Claude Desktop, Cursor, Codex) create and
edit Draw Pad diagrams. It runs on Node 20+ and imports the same shared core, so agents get the
same shapes, connectors, Mermaid import, layout and SVG as the pad.

### Drawings folder (shared with the hosts)

- Folder: `$XDG_DATA_HOME/drawpad/drawings/` (default `~/.local/share/drawpad/drawings/`),
  one `<name>.drawpad` file per drawing, containing the v2 Doc JSON. Names: 1 to 64 chars of
  letters, digits, space, `-`, `_`; the file name is the name.
- Writes are atomic (write `<name>.drawpad.tmp`, then rename).
- `$XDG_DATA_HOME/drawpad/open-request.json` = `{"name": "...", "page": 0, "time": <ms>}`:
  written by the MCP `open_in_drawpad` tool. Hosts watch it and switch to that drawing (and open
  their popup/window if they can).
- **Hosts** (Plasma, GNOME, app) list the drawings in this folder in their Drawings menu, watch
  the folder, and reload the open drawing when its file changes on disk (unless the user is in the
  middle of a gesture or text edit; then they reload right after). Hosts save the open drawing back
  to its file (debounced 500 ms) in addition to their own settings storage.

### Tools

| Tool | Input | Output |
|---|---|---|
| `list_drawings` | none | name, pages, item count, modified time for each drawing |
| `list_shapes` | none | catalog types with names and when to use them; route and head kinds; templates |
| `get_drawing` | `name`, `page?` | compact summary: items (`id`, `type`, `text`, `x`, `y`, `w`, `h`; connectors as `from`/`to` ids or points, `route`, heads, label) plus the page as Mermaid |
| `create_drawing` | `name`, `mermaid?`, `template?`, `overwrite?` | creates the file; optional Mermaid or template content |
| `draw_mermaid` | `name`, `mermaid`, `mode: 'replace' \| 'append'`, `page?` | the main way for agents to draw: parses, lays out, saves; returns item ids and any parse error |
| `add_items` | `name`, `items[]`, `page?` | boxes `{ref?, type, text, x?, y?, w?, h?, style?}` and connectors `{type: 'connector', from, to, label?, route?, startHead?, endHead?}` where `from`/`to` is an id, a `ref` from the same call, or a box text; boxes without x/y are auto-placed in a free area to the right of existing content on the 16 px grid |
| `update_items` | `name`, `updates[]` (`{id, ...fields}`), `page?` | partial updates incl. `style` merge |
| `delete_items` | `name`, `ids[]`, `page?` | deletes; connectors to deleted boxes are freed |
| `export_drawing` | `name`, `format: 'png' \| 'svg' \| 'mermaid'`, `page?`, `path?`, `dark?` | PNG is returned as MCP image content (so the agent can look at its diagram) and saved when `path` is given; SVG and Mermaid as text |
| `open_in_drawpad` | `name`, `page?` | writes `open-request.json` |
| `delete_drawing` | `name` | removes the file |

Every editing tool returns a short text summary and the drawing's item count, never the full JSON.
Text measurement in Node uses a fixed table of average glyph widths for sans-serif (good enough for
wrapping); PNG is rendered from the SVG export with `@resvg/resvg-js` using system fonts.

### Package

`mcp/package.json`: name `drawpad-mcp`, `"type": "module"`, bin `drawpad-mcp` -> `server.mjs`,
deps `@modelcontextprotocol/sdk` (1.x), `zod`, `@resvg/resvg-js`. A `prepack` script copies
`../shared/core/*.mjs` into `mcp/core/` so the published package is self-contained; `server.mjs`
imports `./core/index.mjs` when present, else `../shared/core/index.mjs`.

### Full control (extends the tool table above)

Goal: an agent can do **everything a user can do** in Draw Pad, both on drawing files and on the
pad that is running on screen.

**Every editor command is reachable.** The server keeps one `Editor` per drawing in memory for
the life of the process (loaded from its file on first use, saved back after every change, reloaded
if the file changed on disk), so `undo`/`redo` and selection work across calls.

| Tool | Input | Notes |
|---|---|---|
| `run_command` | `name`, `command`, `arg?`, `page?` | escape hatch: any command from the Editor command table, by its exact name; returns the command's return value |
| `select_items` | `name`, `ids[]` or `all: true` or `none: true` | selection used by the tools below when they get no ids |
| `move_items` | `name`, `ids?`, `dx`, `dy` | |
| `resize_items` | `name`, `ids?`, `w?`, `h?`, `scale?` | keeps aspect for keepAspect types |
| `rotate_items` | `name`, `ids?`, `degrees` | relative |
| `set_style` | `name`, `ids?`, `style` (partial Style) | stroke, fill, fillColor, width, dash, opacity, sketchy, radius, fontSize, bold, align |
| `set_connector` | `name`, `ids?`, `route?`, `startHead?`, `endHead?`, `from?`, `to?` | rebinding by id or box text |
| `arrange_items` | `name`, `ids?`, `order: 'front'\|'back'\|'forward'\|'backward'` | |
| `align_items` | `name`, `ids?`, `edge: 'left'\|'hcenter'\|'right'\|'top'\|'vcenter'\|'bottom'` | |
| `distribute_items` | `name`, `ids?`, `axis: 'h'\|'v'` | |
| `group_items`, `ungroup_items`, `lock_items`, `unlock_items`, `duplicate_items` | `name`, `ids?` | |
| `set_text` | `name`, `id`, `text` | multi-line allowed |
| `undo`, `redo` | `name`, `steps?` | |
| `clear_page` | `name`, `page?` | undoable |
| `list_pages`, `add_page`, `rename_page`, `delete_page`, `move_page`, `switch_page` | `name`, ... | |
| `apply_template` | `name`, `template`, `page?` | |
| `insert_image` | `name`, `path` or `base64` + `mime`, `w?` | PNG/JPEG/SVG(rasterized) to a data URL |
| `import_drawing` | `name`, `path` (`.drawpad` JSON or `.mmd` Mermaid) | |
| `export_drawing` | adds `format: 'json'`, `selectionOnly?`, `transparent?` | |
| `find_items` | `name`, `query` (text substring) or `type` | returns matching ids, so agents can target "the Auth service box" |

**Live pad control.** Hosts and the server talk through files in `$XDG_DATA_HOME/drawpad/`:

- `state.json`, written by the running host (debounced 300 ms) whenever something changes:
  `{host: 'plasma6'|'plasma5'|'gnome'|'app', pid, drawing, page, pages, tool, selection: [ids],
  view: {x, y, zoom}, viewport: {w, h}, grid, snap, theme: 'light'|'dark', visible, time}`.
  The server treats it as stale (pad not running) if `time` is older than 10 s and the host does not
  answer a ping.
- `control/` queue: the server writes `cmd-<time>-<seq>.json` = `{id, drawing?, kind, command, arg}`
  (`kind`: `'editor'` = any Editor command or `key`/`setTool`/`select`; `'ui'` = `show`, `hide`,
  `toggle`, `openDrawing`, `toggleGrid`, `toggleSnap`, `setTheme`, `showShortcuts`, `exportPng`
  (arg: path), `copyPng`, `copySvg`, `ping`). The host applies commands in file-name order, deletes
  each file, and writes `control/result-<id>.json` = `{id, ok, value?, error?}`. The server waits up
  to 3 s for the result.
- Hosts watch the folder with a file monitor (GNOME: Gio.FileMonitor; app: QFileSystemWatcher;
  Plasma: a 400 ms Timer that lists the folder through the executable data engine).

| Tool | Input | Notes |
|---|---|---|
| `pad_state` | none | the live state, or "Draw Pad is not running" |
| `pad_command` | `kind`, `command`, `arg?` | sends one control command to the running pad and returns its result |
| `pad_show` | `drawing?`, `page?` | opens the pad (popup, window or panel) on that drawing |

When the pad is running and has the target drawing open, document-editing tools are sent to the pad
through the control queue (so the user sees the change happen and the pad's undo history includes
it); otherwise they edit the file. Either way the file ends up updated.
