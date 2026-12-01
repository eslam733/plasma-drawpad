import assert from 'node:assert/strict';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {after, before, test} from 'node:test';
import {
    deleteDrawing,
    drawingsFolder,
    listDrawings,
    readDrawing,
    writeDrawing,
    writeOpenRequest,
} from '../drawings.mjs';

let dataHome;

before(async () => {
    dataHome = await mkdtemp(join(tmpdir(), 'drawpad-mcp-'));
    process.env.XDG_DATA_HOME = dataHome;
});

after(async () => {
    await rm(dataHome, {recursive: true, force: true});
});

test('writes and lists a drawing through an atomic file', async () => {
    const doc = {version: 2, current: 0, pages: [{name: 'Page 1', shapes: [], view: {x: 0, y: 0, zoom: 1}}]};
    await writeDrawing('Demo', doc);
    assert.deepEqual(await readDrawing('Demo'), doc);
    assert.equal((await listDrawings())[0].name, 'Demo');
});

test('validates names and writes an open request', async () => {
    await assert.rejects(() => writeDrawing('../bad', {}), /Drawing name/);
    await writeOpenRequest('Demo', 2);
    const request = JSON.parse(await readFile(join(dataHome, 'drawpad', 'open-request.json'), 'utf8'));
    assert.deepEqual({name: request.name, page: request.page}, {name: 'Demo', page: 2});
});

test('deletes a drawing and reports a missing drawing', async () => {
    await deleteDrawing('Demo');
    await assert.rejects(() => readDrawing('Demo'), /was not found/);
});

test('uses the expected shared drawings folder', () => {
    assert.equal(drawingsFolder(), join(dataHome, 'drawpad', 'drawings'));
});
