import {mkdir, readFile, rename, rm, stat, writeFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join, resolve} from 'node:path';

let sequence = 0;

function dataFolder() {
    const home = process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share');
    return join(resolve(home), 'drawpad');
}

function controlFolder() {
    return join(dataFolder(), 'control');
}

async function atomicWrite(file, value) {
    const temporary = file + '.tmp';
    await writeFile(temporary, JSON.stringify(value), 'utf8');
    await rename(temporary, file);
}

export async function readPadState() {
    try {
        const state = JSON.parse(await readFile(join(dataFolder(), 'state.json'), 'utf8'));
        if (Date.now() - Number(state.time || 0) <= 10000) return state;
        const response = await sendControl('ui', 'ping');
        if (!response.ok) return null;
        return JSON.parse(await readFile(join(dataFolder(), 'state.json'), 'utf8'));
    } catch (error) {
        if (error.code === 'ENOENT' || error instanceof SyntaxError) return null;
        return null;
    }
}

const CONTROL_TIMEOUT_MS = 8000;

export async function sendControl(kind, command, arg, drawing) {
    await mkdir(controlFolder(), {recursive: true});
    sequence += 1;
    const id = `${Date.now()}-${sequence}`;
    const commandFile = join(controlFolder(), `cmd-${id}.json`);
    const resultFile = join(controlFolder(), `result-${id}.json`);
    await atomicWrite(commandFile, {id, drawing, kind, command, arg});
    // the Plasma widget reads and writes files through a shell helper, so allow it time
    const deadline = Date.now() + CONTROL_TIMEOUT_MS;
    while (Date.now() < deadline) {
        try {
            const result = JSON.parse(await readFile(resultFile, 'utf8'));
            await rm(resultFile, {force: true});
            return result;
        } catch (error) {
            if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
            await new Promise(resolveWait => setTimeout(resolveWait, 50));
        }
    }
    await rm(commandFile, {force: true});
    throw new Error(`Draw Pad did not respond within ${CONTROL_TIMEOUT_MS / 1000} seconds.`);
}

export async function routeToPad(name, command, arg, ids) {
    const state = await readPadState();
    if (!state || state.drawing !== name) return null;
    if (ids) {
        const selected = await sendControl('editor', 'select', ids, name);
        if (!selected.ok) throw new Error(selected.error || 'Draw Pad selection failed.');
    }
    const result = await sendControl('editor', command, arg, name);
    if (!result.ok) throw new Error(result.error || `Draw Pad command "${command}" failed.`);
    return result;
}

export function stateFile() {
    return join(dataFolder(), 'state.json');
}

export async function writeTestState(state) {
    await mkdir(dataFolder(), {recursive: true});
    await atomicWrite(stateFile(), state);
}

export async function fileMtime(file) {
    try {
        return (await stat(file)).mtimeMs;
    } catch (error) {
        if (error.code === 'ENOENT') return 0;
        throw error;
    }
}
