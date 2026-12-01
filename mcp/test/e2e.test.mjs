import assert from 'node:assert/strict';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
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
            assert.equal(
                response.isError,
                undefined,
                `${name} returned an MCP error: ${JSON.stringify(response)}`
            );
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
        const boxIds = summary.items.filter(item => item.type !== 'connector').map(item => item.id);
        const connectorId = summary.items.find(item => item.type === 'connector').id;
        await call('run_command', {name: 'E2E', command: 'selectAll'});
        await call('select_items', {name: 'E2E', ids: [id]});
        await call('move_items', {name: 'E2E', ids: [id], dx: 4, dy: 4});
        await call('resize_items', {name: 'E2E', ids: [id], scale: 1.05});
        await call('rotate_items', {name: 'E2E', ids: [id], degrees: 10});
        await call('set_style', {name: 'E2E', ids: [id], style: {bold: true}});
        await call('set_connector', {name: 'E2E', ids: [connectorId], route: 'elbow'});
        await call('arrange_items', {name: 'E2E', ids: [id], order: 'front'});
        await call('align_items', {name: 'E2E', ids: boxIds, edge: 'left'});
        await call('distribute_items', {name: 'E2E', ids: [...boxIds, connectorId], axis: 'h'});
        await call('group_items', {name: 'E2E', ids: boxIds});
        await call('ungroup_items', {name: 'E2E', ids: boxIds});
        await call('lock_items', {name: 'E2E', ids: [id]});
        await call('unlock_items', {name: 'E2E', ids: [id]});
        await call('duplicate_items', {name: 'E2E', ids: [id]});
        await call('set_text', {name: 'E2E', id, text: 'Updated\nworker'});
        await call('undo', {name: 'E2E'});
        await call('redo', {name: 'E2E'});
        await call('find_items', {name: 'E2E', query: 'updated'});
        await call('update_items', {name: 'E2E', updates: [{id, text: 'Updated'}]});
        await call('delete_items', {name: 'E2E', ids: [id]});
        await call('list_pages', {name: 'E2E'});
        await call('add_page', {name: 'E2E', pageName: 'Second'});
        await call('rename_page', {name: 'E2E', index: 1, pageName: 'Renamed'});
        await call('switch_page', {name: 'E2E', index: 0});
        await call('move_page', {name: 'E2E', from: 1, to: 0});
        await call('switch_page', {name: 'E2E', index: 1});
        await call('delete_page', {name: 'E2E', index: 1});
        await call('apply_template', {name: 'E2E', template: 'cqrs'});
        await call('insert_image', {
            name: 'E2E',
            base64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
            mime: 'image/png',
        });
        const importFile = join(dataHome, 'import.mmd');
        await writeFile(importFile, 'flowchart LR\nX[Imported] --> Y[Target]');
        await call('import_drawing', {name: 'E2E', path: importFile});
        await call('export_drawing', {name: 'E2E', format: 'json', selectionOnly: true, transparent: true});
        const png = await call('export_drawing', {name: 'E2E', format: 'png'});
        const image = png.content.find(entry => entry.type === 'image');
        assert.equal(image.mimeType, 'image/png');
        assert.deepEqual(
            Buffer.from(image.data, 'base64').subarray(0, 8),
            Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
        );
        await call('export_drawing', {name: 'E2E', format: 'svg'});
        await call('export_drawing', {name: 'E2E', format: 'mermaid'});
        await call('clear_page', {name: 'E2E'});
        await call('open_in_drawpad', {name: 'E2E'});
        await call('pad_state');
        const expectedNotRunning = async (name, args) => {
            const response = await client.callTool({name, arguments: args});
            assert.equal(response.isError, true, `${name} should report no running host`);
        };
        await expectedNotRunning('pad_command', {kind: 'ui', command: 'ping'});
        await expectedNotRunning('pad_show', {drawing: 'E2E'});
        await call('delete_drawing', {name: 'E2E'});
    } finally {
        await client.close();
        await rm(dataHome, {recursive: true, force: true});
    }
});
