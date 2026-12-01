# Draw Pad MCP

This server lets MCP clients create, edit, inspect, export, and open Draw Pad diagrams. Drawings are shared with the desktop hosts in:

`$XDG_DATA_HOME/drawpad/drawings/` (or `~/.local/share/drawpad/drawings/`)

Claude Code:

```sh
claude mcp add drawpad -- node /abs/path/mcp/server.mjs
```

Claude Desktop (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "drawpad": {"command": "node", "args": ["/abs/path/mcp/server.mjs"]}
  }
}
```

Cursor (`.cursor/mcp.json`):

```json
{"mcpServers": {"drawpad": {"command": "node", "args": ["/abs/path/mcp/server.mjs"]}}}
```

Codex (`~/.codex/config.toml`):

```toml
[mcp_servers.drawpad]
command = "node"
args = ["/abs/path/mcp/server.mjs"]
```

## Tools

Drawings

- `list_drawings` — list saved drawings with page, item, and modified-time summaries.
- `list_shapes` — list shape guidance, connector options, and templates.
- `get_drawing` — inspect compact page items plus Mermaid.
- `create_drawing` — create an empty, Mermaid, or template drawing.
- `draw_mermaid` — quickly replace or append a laid-out diagram.
- `add_items` — add precisely placed boxes and connectors.
- `update_items` — apply partial item updates.
- `delete_items` — delete item IDs and free connected endpoints.
- `delete_drawing` — remove a saved drawing.

Editing

- `run_command` — call any exact shared Editor command.
- `select_items` — set, clear, or select all persistent items.
- `move_items` — move selected items by a relative delta.
- `resize_items` — resize selected boxes by dimensions or scale.
- `rotate_items` — rotate selected items by relative degrees.
- `set_style` — apply partial visual styling.
- `set_connector` — set route/heads or rebind endpoints by ID/text.
- `arrange_items` — change front/back z-order.
- `align_items` — align selected items.
- `distribute_items` — distribute selected items horizontally or vertically.
- `group_items` / `ungroup_items` — manage item groups.
- `lock_items` / `unlock_items` — protect or release items.
- `duplicate_items` — duplicate selected items with remapped IDs.
- `set_text` — replace item text, including multiline text.
- `undo` / `redo` — traverse Editor history by step count.
- `clear_page` — empty the current page as one undoable change.

Pages (every tool that takes `page` accepts a page index, from 0, or a page name)

- `list_pages` — list page indices, names, and item counts.
- `add_page` — add a page named `title` and switch to it.
- `rename_page` — rename a page to `title`.
- `delete_page` — delete a page while retaining at least one.
- `move_page` — move a page to position `to`.
- `switch_page` — select the current page.

Content

- `apply_template` — insert a built-in architecture template.
- `insert_image` — insert PNG/JPEG/SVG from a path or base64 data.
- `import_drawing` — replace a drawing from `.drawpad` JSON or `.mmd` Mermaid.
- `find_items` — find item IDs by text substring or exact type.

Export

- `export_drawing` — return PNG image content, SVG, Mermaid, or JSON; supports selection-only and transparent output.

Live pad

- `pad_state` — read fresh host state or report that Draw Pad is not running.
- `pad_command` — send one editor/UI command through the live control queue.
- `pad_show` — show the running host and optionally open a drawing/page.

## How agents should draw

Use `draw_mermaid` for a first version, then `export_drawing` as PNG to look at the result. Refine it with `find_items` followed by precise `set_style`, `move_items`, and `align_items` calls. Use `select_items` when several later edits share a selection.

Run locally with `npm start`; test with `npm test`.
