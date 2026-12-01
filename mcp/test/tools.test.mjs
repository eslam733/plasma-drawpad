import assert from 'node:assert/strict';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {after, before, test} from 'node:test';
import {
    createDrawingTool,
    addItemsTool,
    drawMermaidTool,
    getDrawingTool,
    updateItemsTool,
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
    exportDrawingTool,
    findItemsTool,
    padStateTool,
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

test('supports every full-control file tool', async () => {
    await createDrawingTool({name: 'Full'});
    await drawMermaidTool({
        name: 'Full',
        mermaid: 'flowchart LR\nA[Auth] --> B[(DB)] --> C[API]',
        mode: 'replace',
    });
    let drawing = await getDrawingTool({name: 'Full'});
    const ids = drawing.data.items.map(item => item.id);
    const connector = drawing.data.items.find(item => item.type === 'connector').id;
    const box = drawing.data.items.find(item => item.text === 'Auth').id;
    await selectItemsTool({name: 'Full', ids: [box]});
    await runCommandTool({name: 'Full', command: 'selectAll'});
    await moveItemsTool({name: 'Full', dx: 8, dy: 8});
    await resizeItemsTool({name: 'Full', ids: [box], scale: 1.1});
    await rotateItemsTool({name: 'Full', ids: [box], degrees: 15});
    await setStyleTool({name: 'Full', ids: [box], style: {stroke: '#123456', bold: true}});
    await setConnectorTool({name: 'Full', ids: [connector], route: 'elbow', from: 'Auth', to: 'DB'});
    await arrangeItemsTool({name: 'Full', ids: [box], order: 'front'});
    await alignItemsTool({name: 'Full', ids: [box, connector], edge: 'left'});
    await distributeItemsTool({name: 'Full', ids: [box, connector, ids[ids.length - 1]], axis: 'h'});
    await groupItemsTool({name: 'Full', ids: [box, ids[ids.length - 1]]});
    await ungroupItemsTool({name: 'Full', ids: [box, ids[ids.length - 1]]});
    await lockItemsTool({name: 'Full', ids: [box]});
    await unlockItemsTool({name: 'Full', ids: [box]});
    await duplicateItemsTool({name: 'Full', ids: [box]});
    await setTextTool({name: 'Full', id: box, text: 'Auth\nservice'});
    await undoTool({name: 'Full'});
    await redoTool({name: 'Full'});
    await exportDrawingTool({name: 'Full', format: 'json', selectionOnly: true, transparent: true});
    await findItemsTool({name: 'Full', query: 'auth'});
    const image =
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    await insertImageTool({name: 'Full', base64: image, mime: 'image/png'});
    const importFile = join(dataHome, 'import.mmd');
    await writeFile(importFile, 'flowchart LR\nX[Imported] --> Y[Target]');
    await importDrawingTool({name: 'Full', path: importFile});
    await addPageTool({name: 'Full', pageName: 'Second'});
    await listPagesTool({name: 'Full'});
    await renamePageTool({name: 'Full', index: 1, pageName: 'Renamed'});
    await switchPageTool({name: 'Full', index: 0});
    await movePageTool({name: 'Full', from: 1, to: 0});
    await switchPageTool({name: 'Full', index: 1});
    await deletePageTool({name: 'Full', index: 1});
    await applyTemplateTool({name: 'Full', template: 'cqrs'});
    await clearPageTool({name: 'Full'});
    await padStateTool();
});
