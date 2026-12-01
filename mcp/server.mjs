#!/usr/bin/env node
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js';
import {z} from 'zod';
import {
    addItemsTool,
    createDrawingTool,
    deleteDrawingTool,
    deleteItemsTool,
    drawMermaidTool,
    exportDrawingTool,
    getDrawingTool,
    listDrawingsTool,
    listShapesTool,
    runCommandTool,
    selectItemsTool,
    moveItemsTool,
    resizeItemsTool,
    rotateItemsTool,
    setStyleTool,
    setConnectorTool,
    arrangeItemsTool,
    alignItemsTool,
    distributeItemsTool,
    groupItemsTool,
    ungroupItemsTool,
    lockItemsTool,
    unlockItemsTool,
    duplicateItemsTool,
    setTextTool,
    undoTool,
    redoTool,
    clearPageTool,
    listPagesTool,
    addPageTool,
    renamePageTool,
    deletePageTool,
    movePageTool,
    switchPageTool,
    applyTemplateTool,
    insertImageTool,
    importDrawingTool,
    findItemsTool,
    padStateTool,
    padCommandTool,
    padShowTool,
    openInDrawpadTool,
    updateItemsTool,
} from './tools.mjs';

// Pages are referenced by index (0-based) or by name everywhere.
const pageRef = z
    .union([z.number().int().nonnegative(), z.string()])
    .describe('Page index (0-based) or page name');
const page = pageRef.optional();
const name = z.string();
const item = z.object({}).passthrough();

function textResult(output) {
    const content = [{type: 'text', text: output.text}];
    if (output.image) {
        content.push({type: 'image', data: output.image.toString('base64'), mimeType: 'image/png'});
    }
    return {content};
}

function register(server, toolName, description, schema, handler) {
    server.registerTool(toolName, {description, inputSchema: z.object(schema)}, async input => {
        try {
            return textResult(await handler(input));
        } catch (error) {
            return {isError: true, content: [{type: 'text', text: error.message || 'Tool failed.'}]};
        }
    });
}

const server = new McpServer({name: 'drawpad', version: '0.1.0'});

register(
    server,
    'list_drawings',
    'Use this first to discover saved Draw Pad drawings and their page/item counts.',
    {},
    listDrawingsTool
);
register(
    server,
    'list_shapes',
    'Use this to choose a shape or template before drawing; it lists every shape, route, arrow head, and template with guidance.',
    {},
    listShapesTool
);
register(
    server,
    'get_drawing',
    'Use this to inspect a drawing before editing it; returns compact item geometry and Mermaid for the selected page.',
    {name, page},
    getDrawingTool
);
register(
    server,
    'create_drawing',
    'Use this to create a new drawing, optionally from Mermaid or a template; set overwrite only when replacing an existing file.',
    {
        name,
        mermaid: z.string().optional(),
        template: z.string().optional(),
        overwrite: z.boolean().optional(),
    },
    createDrawingTool
);
register(
    server,
    'draw_mermaid',
    'Use this as the fastest way to draw a whole diagram: Mermaid is parsed, laid out, and saved; use append to add to existing content.',
    {
        name,
        mermaid: z.string(),
        mode: z.enum(['replace', 'append']),
        page,
    },
    drawMermaidTool
);
register(
    server,
    'add_items',
    'Use this for precise placement or when Mermaid is not enough; add boxes and connectors, using refs to connect items created in the same call.',
    {
        name,
        items: z.array(item).min(1),
        page,
    },
    addItemsTool
);
register(
    server,
    'update_items',
    'Use this to adjust existing item text, geometry, style, lock state, or connector settings without redrawing the page.',
    {
        name,
        updates: z.array(item).min(1),
        page,
    },
    updateItemsTool
);
register(
    server,
    'delete_items',
    'Use this to remove known item IDs; connected endpoints are freed using the shared Editor behavior.',
    {
        name,
        ids: z.array(z.string()).min(1),
        page,
    },
    deleteItemsTool
);
register(
    server,
    'export_drawing',
    'Use this to export a diagram; choose PNG to check the result visually, SVG for vector output, or Mermaid for editable text.',
    {
        name,
        format: z.enum(['png', 'svg', 'mermaid', 'json']),
        page,
        path: z.string().optional(),
        dark: z.boolean().optional(),
    },
    exportDrawingTool
);
register(
    server,
    'open_in_drawpad',
    'Use this after creating or editing a drawing to ask the desktop Draw Pad host to open that drawing and page (index or name).',
    {name, page},
    openInDrawpadTool
);
register(
    server,
    'delete_drawing',
    'Use this to permanently remove a saved drawing by name.',
    {name},
    deleteDrawingTool
);

const ids = z.array(z.string()).optional();
const editPage = {name, page};
register(
    server,
    'run_command',
    'Use as an escape hatch when you need any exact Editor command; returns its command value.',
    {name, command: z.string(), arg: z.any().optional(), page},
    runCommandTool
);
register(
    server,
    'select_items',
    'Use to set the persistent selection for subsequent editing tools; select explicit IDs, all items, or none.',
    {name, ids, all: z.boolean().optional(), none: z.boolean().optional(), page},
    selectItemsTool
);
register(
    server,
    'move_items',
    'Use for precise relative movement; omitted ids use the current selection and returns the selected IDs.',
    {...editPage, ids, dx: z.number(), dy: z.number()},
    moveItemsTool
);
register(
    server,
    'resize_items',
    'Use to resize selected boxes by width/height or scale; keep-aspect shapes remain proportional.',
    {
        ...editPage,
        ids,
        w: z.number().positive().optional(),
        h: z.number().positive().optional(),
        scale: z.number().positive().optional(),
    },
    resizeItemsTool
);
register(
    server,
    'rotate_items',
    'Use for relative rotation in degrees; omitted ids use the current selection.',
    {...editPage, ids, degrees: z.number()},
    rotateItemsTool
);
register(
    server,
    'set_style',
    'Use to apply partial visual style such as stroke, fill, width, dash, opacity, font, or alignment.',
    {...editPage, ids, style: z.object({}).passthrough()},
    setStyleTool
);
register(
    server,
    'set_connector',
    'Use to change connector routing/heads or rebind endpoints by item ID or box text.',
    {
        ...editPage,
        ids,
        route: z.enum(['straight', 'elbow', 'curved']).optional(),
        startHead: z.enum(['none', 'arrow', 'dot', 'diamond']).optional(),
        endHead: z.enum(['none', 'arrow', 'dot', 'diamond']).optional(),
        from: z.string().optional(),
        to: z.string().optional(),
    },
    setConnectorTool
);
register(
    server,
    'arrange_items',
    'Use to change z-order of selected items: front, back, forward, or backward.',
    {...editPage, ids, order: z.enum(['front', 'back', 'forward', 'backward'])},
    arrangeItemsTool
);
register(
    server,
    'align_items',
    'Use to align selected boxes by left, center, right, top, middle, or bottom.',
    {...editPage, ids, edge: z.enum(['left', 'hcenter', 'right', 'top', 'vcenter', 'bottom'])},
    alignItemsTool
);
register(
    server,
    'distribute_items',
    'Use to evenly distribute three or more selected boxes horizontally or vertically.',
    {...editPage, ids, axis: z.enum(['h', 'v'])},
    distributeItemsTool
);
register(
    server,
    'group_items',
    'Use to group the current or supplied selection so it moves together.',
    {...editPage, ids},
    groupItemsTool
);
register(
    server,
    'ungroup_items',
    'Use to remove grouping from the current or supplied selection.',
    {...editPage, ids},
    ungroupItemsTool
);
register(
    server,
    'lock_items',
    'Use to protect selected items from movement and deletion.',
    {...editPage, ids},
    lockItemsTool
);
register(
    server,
    'unlock_items',
    'Use to make selected items editable again.',
    {...editPage, ids},
    unlockItemsTool
);
register(
    server,
    'duplicate_items',
    'Use to duplicate the current or supplied selection with the Editor offset and new IDs.',
    {...editPage, ids},
    duplicateItemsTool
);
register(
    server,
    'set_text',
    'Use to replace an item label; multiline text is supported.',
    {name, id: z.string(), text: z.string(), page},
    setTextTool
);
register(
    server,
    'undo',
    'Use to undo one or more recent Editor changes while preserving in-memory history.',
    {name, steps: z.number().int().positive().max(100).optional(), page},
    undoTool
);
register(
    server,
    'redo',
    'Use to redo one or more undone Editor changes.',
    {name, steps: z.number().int().positive().max(100).optional(), page},
    redoTool
);
register(
    server,
    'clear_page',
    'Use to empty a page as one undoable Editor change.',
    {name, page},
    clearPageTool
);
register(
    server,
    'list_pages',
    'Use to inspect page names, indices, and item counts before page operations.',
    {name},
    listPagesTool
);
register(
    server,
    'add_page',
    'Use to add a page and switch to it. Give its name as title (page or pageName also work).',
    {name, title: z.string().optional(), page: z.string().optional(), pageName: z.string().optional()},
    addPageTool
);
register(
    server,
    'rename_page',
    'Use to rename a page, picked by page (index or name), to title.',
    {
        name,
        page,
        index: z.number().int().nonnegative().optional(),
        title: z.string().optional(),
        pageName: z.string().optional(),
    },
    renamePageTool
);
register(
    server,
    'delete_page',
    'Use to delete a page, picked by page (index or name); a drawing always keeps at least one page.',
    {name, page, index: z.number().int().nonnegative().optional()},
    deletePageTool
);
register(
    server,
    'move_page',
    'Use to move a page, picked by page (index or name) or from (index), to position to (index).',
    {name, page, from: z.number().int().nonnegative().optional(), to: z.number().int().nonnegative()},
    movePageTool
);
register(
    server,
    'switch_page',
    'Use to make a page, picked by page (index or name), current for later edits.',
    {name, page, index: z.number().int().nonnegative().optional()},
    switchPageTool
);
register(
    server,
    'apply_template',
    'Use to insert a complete architecture template such as three-tier, microservices, event-driven, or cqrs.',
    {name, template: z.string(), page},
    applyTemplateTool
);
register(
    server,
    'insert_image',
    'Use to add a PNG, JPEG, or SVG image from a path or base64; SVG is rasterized and image dimensions are detected.',
    {
        name,
        path: z.string().optional(),
        base64: z.string().optional(),
        mime: z.string().optional(),
        w: z.number().positive().optional(),
        page,
    },
    insertImageTool
);
register(
    server,
    'import_drawing',
    'Use to replace a drawing from a .drawpad JSON file or .mmd Mermaid file.',
    {name, path: z.string()},
    importDrawingTool
);
register(
    server,
    'find_items',
    'Use to find item IDs by case-insensitive text substring or exact shape type before precise edits.',
    {name, query: z.string().optional(), type: z.string().optional(), page},
    findItemsTool
);

register(
    server,
    'pad_state',
    'Use to inspect the live Draw Pad host; stale state is ping-checked and otherwise reported as not running.',
    {},
    padStateTool
);
register(
    server,
    'pad_command',
    'Use to send one editor or UI command to the running Draw Pad host and receive its result.',
    {kind: z.enum(['editor', 'ui']), command: z.string(), arg: z.any().optional()},
    padCommandTool
);
register(
    server,
    'pad_show',
    'Use to show the running Draw Pad host, optionally opening a drawing and page.',
    {drawing: z.string().optional(), page},
    padShowTool
);

const transport = new StdioServerTransport();
await server.connect(transport);
