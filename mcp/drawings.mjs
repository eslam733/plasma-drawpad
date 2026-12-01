import {mkdir, readFile, readdir, rename, rm, stat, writeFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join, resolve} from 'node:path';

const NAME_PATTERN = /^[A-Za-z0-9 _-]{1,64}$/;

export function drawingsFolder() {
    const dataHome = process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share');
    return join(resolve(dataHome), 'drawpad', 'drawings');
}

export function validateName(name) {
    if (typeof name !== 'string' || !NAME_PATTERN.test(name)) {
        throw new Error('Drawing name must be 1-64 letters, digits, spaces, hyphens, or underscores.');
    }
    return name;
}

export function drawingFile(name) {
    validateName(name);
    return join(drawingsFolder(), name + '.drawpad');
}

async function ensureFolder() {
    await mkdir(drawingsFolder(), {recursive: true});
}

export async function readDrawing(name) {
    const file = drawingFile(name);
    try {
        return JSON.parse(await readFile(file, 'utf8'));
    } catch (error) {
        if (error.code === 'ENOENT') {
            throw new Error(`Drawing "${name}" was not found.`);
        }
        if (error instanceof SyntaxError) {
            throw new Error(`Drawing "${name}" contains invalid JSON.`);
        }
        throw new Error(`Could not read drawing "${name}".`);
    }
}

export async function writeDrawing(name, value) {
    const file = drawingFile(name);
    await ensureFolder();
    const temporary = file + '.tmp';
    await writeFile(temporary, JSON.stringify(value), 'utf8');
    await rename(temporary, file);
}

export async function listDrawings() {
    await ensureFolder();
    const names = (await readdir(drawingsFolder()))
        .filter(file => file.endsWith('.drawpad'))
        .map(file => file.slice(0, -'.drawpad'.length));
    const result = [];
    for (const name of names) {
        try {
            const doc = await readDrawing(name);
            const itemCount = doc.pages.reduce((count, page) => count + page.shapes.length, 0);
            const fileInfo = await stat(drawingFile(name));
            result.push({
                name,
                pages: doc.pages.length,
                items: itemCount,
                modified: fileInfo.mtimeMs,
            });
        } catch (error) {
            result.push({name, pages: 0, items: 0, modified: 0, error: error.message});
        }
    }
    return result.sort((left, right) => left.name.localeCompare(right.name));
}

export async function deleteDrawing(name) {
    const file = drawingFile(name);
    try {
        await rm(file);
    } catch (error) {
        if (error.code === 'ENOENT') {
            throw new Error(`Drawing "${name}" was not found.`);
        }
        throw new Error(`Could not delete drawing "${name}".`);
    }
}

export async function writeOpenRequest(name, page = 0) {
    validateName(name);
    if (!Number.isInteger(page) || page < 0) {
        throw new Error('Page must be a non-negative integer.');
    }
    const folder = join(resolve(process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share')), 'drawpad');
    await mkdir(folder, {recursive: true});
    await writeFile(
        join(folder, 'open-request.json'),
        JSON.stringify({name, page, time: Date.now()}),
        'utf8'
    );
}
