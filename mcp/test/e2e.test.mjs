import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';

test('serves every Draw Pad tool over stdio', async () => {
    const dataHome = await mkdtemp(join(tmpdir(), 'drawpad-mcp-e2e-'));
    const serverFile = fileURLToPath(new URL('../server.mjs', import.meta.url));
    const transport = new StdioClientTransport({
        command: process.execPath,
        args: [serverFile],
        env: {...process.env, XDG_DATA_HOME: dataHome},
    });
    const client = new Client({name: 'drawpad-test', version: '1.0.0'});
    try {
        await client.connect(transport);
        const call = async (name, args = {}) => {
            const response = await client.callTool({name, arguments: args});
            assert.equal(response.isError, undefined, `${name} returned an MCP error`);
            return response;
        };
        await call('list_drawings');
        await call('list_shapes');
        await call('create_drawing', {name: 'E2E'});
        await call('get_drawing', {name: 'E2E'});
        await call('draw_mermaid', {
            name: 'E2E',
            mermaid: 'flowchart LR\nA[API] --> B[(DB)]',
            mode: 'replace',
        });
        await call('add_items', {name: 'E2E', items: [{ref: 'worker', type: 'server', text: 'Worker'}]});
        const drawing = await call('get_drawing', {name: 'E2E'});
        const summary = JSON.parse(drawing.content[0].text);
        const id = summary.items.find(item => item.text === 'Worker').id;
        await call('update_items', {name: 'E2E', updates: [{id, text: 'Updated'}]});
        const png = await call('export_drawing', {name: 'E2E', format: 'png'});
        const image = png.content.find(entry => entry.type === 'image');
        assert.equal(image.mimeType, 'image/png');
        assert.deepEqual(
            Buffer.from(image.data, 'base64').subarray(0, 8),
            Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
        );
        await call('export_drawing', {name: 'E2E', format: 'svg'});
        await call('export_drawing', {name: 'E2E', format: 'mermaid'});
        await call('open_in_drawpad', {name: 'E2E'});
        await call('delete_items', {name: 'E2E', ids: [id]});
        await call('delete_drawing', {name: 'E2E'});
    } finally {
        await client.close();
        await rm(dataHome, {recursive: true, force: true});
    }
});
