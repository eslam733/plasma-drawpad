import assert from 'node:assert/strict';
import {mkdir, readdir, readFile, rm, writeFile} from 'node:fs/promises';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {after, before, test} from 'node:test';
import {Editor} from '../../shared/core/index.mjs';
import {readDrawing, writeDrawing} from '../drawings.mjs';
import {measure} from '../measure.mjs';
import {
    padCommandTool,
    padShowTool,
    padStateTool,
    moveItemsTool,
    createDrawingTool,
    getDrawingTool,
} from '../tools.mjs';
import {writeTestState} from '../live.mjs';

let dataHome;

before(async () => {
    dataHome = await mkdtemp(join(tmpdir(), 'drawpad-mcp-live-'));
    process.env.XDG_DATA_HOME = dataHome;
});

after(async () => {
    await rm(dataHome, {recursive: true, force: true});
});

test('routes commands through a fake host and reports live pad state', async () => {
    await createDrawingTool({name: 'Live'});
    const initial = await getDrawingTool({name: 'Live'});
    const id = initial.data.items[0]?.id;
    if (!id) {
        await moveItemsTool({name: 'Live', ids: [], dx: 0, dy: 0});
    }
    await writeTestState({
        host: 'app',
        pid: process.pid,
        drawing: 'Live',
        page: 0,
        pages: 1,
        tool: 'select',
        selection: [],
        view: {x: 0, y: 0, zoom: 1},
        viewport: {w: 800, h: 600},
        grid: false,
        snap: true,
        theme: 'light',
        visible: true,
        time: Date.now(),
    });
    const control = join(dataHome, 'drawpad', 'control');
    await mkdir(control, {recursive: true});
    const editor = new Editor({measure});
    editor.setViewport(800, 600);
    editor.load(await readDrawing('Live'));
    let running = true;
    const host = setInterval(async () => {
        if (!running) return;
        const files = (await readdir(control)).filter(file => file.startsWith('cmd-')).sort();
        for (const file of files) {
            const command = JSON.parse(await readFile(join(control, file), 'utf8'));
            await rm(join(control, file), {force: true});
            let response = {id: command.id, ok: true};
            try {
                if (command.command === 'ping') {
                    await writeTestState({
                        ...JSON.parse((await readFile(join(dataHome, 'drawpad', 'state.json'))).toString()),
                        time: Date.now(),
                    });
                } else if (command.command === 'select') {
                    editor.selection = command.arg || [];
                } else if (command.command === 'show') {
                    editor.command('switchPage', command.arg?.page || 0);
                } else {
                    response.value = editor.command(command.command, command.arg);
                    await writeDrawing('Live', JSON.parse(editor.toJSON()));
                }
            } catch (error) {
                response = {id: command.id, ok: false, error: error.message};
            }
            await writeFile(join(control, `result-${command.id}.json`), JSON.stringify(response));
        }
    }, 10);
    try {
        const state = await padStateTool();
        assert.match(state.text, /"drawing":"Live"/);
        await padCommandTool({kind: 'editor', command: 'setTool', arg: 'rect'});
        await padShowTool({drawing: 'Live', page: 0});
        await moveItemsTool({name: 'Live', ids: [], dx: 4, dy: 4});
        const afterMove = await getDrawingTool({name: 'Live'});
        assert.equal(afterMove.data.name, 'Live');
    } finally {
        running = false;
        clearInterval(host);
    }
});
