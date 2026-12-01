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

Tools are `list_drawings`, `list_shapes`, `get_drawing`, `create_drawing`, `draw_mermaid`, `add_items`, `update_items`, `delete_items`, `export_drawing`, `open_in_drawpad`, and `delete_drawing`.

Run locally with `npm start`; test with `npm test`.
