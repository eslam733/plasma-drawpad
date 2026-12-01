import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {after, before, test} from 'node:test';
import {
    createDrawingTool,
    addItemsTool,
    drawMermaidTool,
    getDrawingTool,
    updateItemsTool,
} from '../tools.mjs';

let dataHome;

before(async () => {
    dataHome = await mkdtemp(join(tmpdir(), 'drawpad-mcp-tools-'));
    process.env.XDG_DATA_HOME = dataHome;
});

after(async () => {
    await rm(dataHome, {recursive: true, force: true});
});

test('creates, draws, adds, updates, and reads a drawing', async () => {
    await createDrawingTool({name: 'Architecture'});
    const drawn = await drawMermaidTool({
        name: 'Architecture',
        mermaid: 'flowchart LR\nA[API] --> B[(DB)]',
        mode: 'replace',
    });
    assert.equal(drawn.data.ids.length, 3);
    const added = await addItemsTool({
        name: 'Architecture',
        items: [
            {ref: 'worker', type: 'server', text: 'Worker'},
            {type: 'connector', from: 'worker', to: 'API'},
        ],
    });
    assert.equal(added.data.ids.length, 2);
    const workerId = added.data.ids[0];
    await updateItemsTool({name: 'Architecture', updates: [{id: workerId, text: 'Job worker'}]});
    const drawing = await getDrawingTool({name: 'Architecture'});
    assert.match(drawing.text, /Job worker/);
});

test('rejects invalid item IDs', async () => {
    await assert.rejects(
        () => updateItemsTool({name: 'Architecture', updates: [{id: 'missing', text: 'x'}]}),
        /not found/
    );
});
