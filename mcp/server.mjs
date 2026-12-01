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
    openInDrawpadTool,
    updateItemsTool,
} from './tools.mjs';

const page = z.number().int().nonnegative().optional();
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
        format: z.enum(['png', 'svg', 'mermaid']),
        page,
        path: z.string().optional(),
        dark: z.boolean().optional(),
    },
    exportDrawingTool
);
register(
    server,
    'open_in_drawpad',
    'Use this after creating or editing a drawing to ask the desktop Draw Pad host to open that drawing and page.',
    {name, page: z.number().int().nonnegative().optional()},
    openInDrawpadTool
);
register(
    server,
    'delete_drawing',
    'Use this to permanently remove a saved drawing by name.',
    {name},
    deleteDrawingTool
);

const transport = new StdioServerTransport();
await server.connect(transport);
