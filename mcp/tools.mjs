import {access, readFile, writeFile} from 'node:fs/promises';
import {
    deleteDrawing,
    drawingFile,
    listDrawings,
    readDrawing,
    validateName,
    writeDrawing,
    writeOpenRequest,
} from './drawings.mjs';
import {measure} from './measure.mjs';
import {renderMermaid, renderPng, renderSvg} from './render.mjs';
import {routeToPad, readPadState, fileMtime} from './live.mjs';

let core;
try {
    await access(new URL('./core/index.mjs', import.meta.url));
    core = await import('./core/index.mjs');
} catch (error) {
    core = await import('../shared/core/index.mjs');
}

const {Editor, CATALOG, TEMPLATES, normalizeItem, shapeDef} = core;

const ROUTES = ['straight', 'elbow', 'curved'];
const HEADS = ['none', 'arrow', 'dot', 'diamond'];
const EDITOR_CACHE = new Map();

function editorFor(doc) {
    const editor = new Editor({measure});
    editor.setViewport(1200, 800);
    editor.load(doc);
    editor.pageIndex = editor.doc.current;
    return editor;
}

// A page reference is an index (0-based) or a page name; names match exactly first,
// then ignoring case. Returns the index or throws with the list of pages.
export function resolvePage(editor, page) {
    const pages = editor.doc.pages;
    if (page === undefined || page === null) return editor.pageIndex;
    let index = -1;
    if (typeof page === 'number') index = page;
    else if (typeof page === 'string') {
        index = pages.findIndex(entry => entry.name === page);
        if (index < 0) index = pages.findIndex(entry => entry.name.toLowerCase() === page.toLowerCase());
        if (index < 0 && /^\d+$/.test(page)) index = Number(page);
    }
    if (!Number.isInteger(index) || index < 0 || index >= pages.length) {
        const names = pages.map((entry, i) => `${i}: ${entry.name}`).join(', ');
        throw new Error(`Page ${JSON.stringify(page)} does not exist. Pages are ${names}.`);
    }
    return index;
}

function pageNumber(editor, page) {
    const selected = resolvePage(editor, page);
    if (selected !== editor.pageIndex) editor.command('switchPage', selected);
    return selected;
}

function pageArg(page, index) {
    return page !== undefined && page !== null ? page : index;
}

async function load(name, page) {
    validateName(name);
    const file = drawingFile(name);
    const mtime = await fileMtime(file);
    const cached = EDITOR_CACHE.get(name);
    const editor = cached && cached.mtime === mtime ? cached.editor : editorFor(await readDrawing(name));
    EDITOR_CACHE.set(name, {editor, mtime});
    pageNumber(editor, page);
    return editor;
}

async function save(name, editor) {
    editor.doc.current = editor.pageIndex;
    await writeDrawing(name, JSON.parse(editor.toJSON()));
    EDITOR_CACHE.set(name, {editor, mtime: await fileMtime(drawingFile(name))});
    return editor.items.length;
}

function selectedItems(editor, ids) {
    const selected = ids === undefined ? editor.selection : ids;
    const missing = selected.filter(id => !editor.items.some(item => item.id === id));
    if (missing.length) throw new Error(`Items not found: ${missing.join(', ')}.`);
    return selected;
}

async function runEditorCommand(name, page, command, arg, ids) {
    const live = await routeToPad(name, command, arg, ids);
    if (live) return live.value;
    const editor = await load(name, page);
    if (ids !== undefined) editor.selection = selectedItems(editor, ids);
    const value = editor.command(command, arg);
    await save(name, editor);
    return value;
}

async function editLocal(name, page, ids, edit) {
    const editor = await load(name, page);
    const selected = selectedItems(editor, ids);
    editor.selection = selected;
    editor.checkpoint();
    edit(editor, selected);
    await save(name, editor);
    return {editor, selected};
}

function summary(name, count, action) {
    return `${action} "${name}"; ${count} item${count === 1 ? '' : 's'} on the current page.`;
}

function itemSummary(item) {
    if (item.type === 'connector') {
        return {
            id: item.id,
            type: item.type,
            text: item.text,
            from: item.from,
            to: item.to,
            route: item.route,
            startHead: item.startHead,
            endHead: item.endHead,
        };
    }
    return {id: item.id, type: item.type, text: item.text, x: item.x, y: item.y, w: item.w, h: item.h};
}

function result(text, data) {
    return {text, data};
}

export async function listDrawingsTool() {
    const data = await listDrawings();
    return result(JSON.stringify(data), data);
}

export function listShapesTool() {
    const shapes = CATALOG.map(shape => ({
        type: shape.type,
        name: shape.name,
        guidance: guidance(shape.type),
    }));
    const data = {
        shapes,
        routes: ROUTES,
        heads: HEADS,
        templates: TEMPLATES.map(({id, name}) => ({id, name})),
    };
    return result(JSON.stringify(data), data);
}

function guidance(type) {
    const text = {
        rect: 'general-purpose services or components',
        ellipse: 'rounded concepts or states',
        diamond: 'decisions and branches',
        db: 'databases and persistent storage',
        queue: 'message queues and event buses',
        cache: 'caches and fast temporary storage',
        loadbalancer: 'load balancers and API gateways',
        cloud: 'external cloud services or users',
        actor: 'people or external actors',
        server: 'backend services or workers',
        browser: 'web browsers and clients',
        phone: 'mobile clients',
        frame: 'grouping boundaries such as a VPC or tier',
        note: 'comments and annotations',
        document: 'documents or file artifacts',
        hexagon: 'processes or specialized components',
        parallelogram: 'inputs and outputs',
        step: 'numbered flow steps',
    };
    return text[type] || 'a diagram shape';
}

export async function getDrawingTool({name, page}) {
    const editor = await load(name, page);
    const items = editor.items.map(itemSummary);
    const data = {name, page: editor.pageIndex, items, mermaid: editor.command('exportMermaid')};
    return result(JSON.stringify(data), data);
}

export async function createDrawingTool({name, mermaid, template, overwrite = false}) {
    validateName(name);
    if (!overwrite) {
        try {
            await readDrawing(name);
            throw new Error(`Drawing "${name}" already exists; set overwrite to true.`);
        } catch (error) {
            if (!error.message.includes('was not found')) throw error;
        }
    }
    const editor = editorFor(null);
    if (template) {
        if (!TEMPLATES.some(entry => entry.id === template))
            throw new Error(`Unknown template "${template}".`);
        editor.command('applyTemplate', template);
    }
    if (mermaid) {
        const parsed = editor.command('importMermaid', mermaid);
        if (parsed?.error) throw new Error(`Mermaid import failed: ${parsed.error}`);
    }
    const count = await save(name, editor);
    return result(summary(name, count, 'Created drawing'), {name, items: count});
}

export async function drawMermaidTool({name, mermaid, mode, page}) {
    const editor = await load(name, page);
    if (mode === 'replace') editor.command('clear');
    const parsed = editor.command('importMermaid', mermaid);
    if (parsed?.error) throw new Error(`Mermaid import failed: ${parsed.error}`);
    const count = await save(name, editor);
    return result(summary(name, count, mode === 'replace' ? 'Replaced diagram in' : 'Appended diagram to'), {
        ids: editor.selection,
        items: count,
    });
}

function nextPlacement(items) {
    let right = 0;
    for (const item of items) {
        if (Number.isFinite(item.x) && Number.isFinite(item.w)) right = Math.max(right, item.x + item.w);
    }
    return {x: Math.ceil((right + 48) / 16) * 16, y: 0};
}

function boxItem(spec, placement) {
    const definition = shapeDef(spec.type);
    if (!definition) throw new Error(`Unknown shape type "${spec.type}".`);
    const [defaultWidth, defaultHeight] = definition.size;
    return normalizeItem({
        type: spec.type,
        text: spec.text || '',
        x: spec.x ?? placement.x,
        y: spec.y ?? placement.y,
        w: spec.w ?? defaultWidth,
        h: spec.h ?? defaultHeight,
        style: spec.style,
    });
}

function findTarget(value, refs, items) {
    if (refs[value]) return refs[value];
    const item = items.find(
        entry => entry.id === value || (entry.type !== 'connector' && entry.text === value)
    );
    if (!item) throw new Error(`Could not resolve connector endpoint "${value}".`);
    return item.id;
}

export async function addItemsTool({name, items, page}) {
    const editor = await load(name, page);
    const refs = {};
    const added = [];
    let placement = nextPlacement(editor.items);
    for (const spec of items) {
        if (spec.type === 'connector') continue;
        const item = boxItem(spec, placement);
        placement = {x: placement.x, y: placement.y + item.h + 32};
        added.push(item);
        if (spec.ref) refs[spec.ref] = item.id;
    }
    for (const spec of items) {
        if (spec.type !== 'connector') continue;
        const from = findTarget(spec.from, refs, [...editor.items, ...added]);
        const to = findTarget(spec.to, refs, [...editor.items, ...added]);
        const connector = normalizeItem({
            type: 'connector',
            from: {shape: from, anchor: 'auto'},
            to: {shape: to, anchor: 'auto'},
            text: spec.label || '',
            route: spec.route || 'straight',
            startHead: spec.startHead || 'none',
            endHead: spec.endHead || 'arrow',
        });
        if (!ROUTES.includes(connector.route))
            throw new Error(`Unknown connector route "${connector.route}".`);
        if (!HEADS.includes(connector.startHead) || !HEADS.includes(connector.endHead)) {
            throw new Error('Unknown connector head kind.');
        }
        added.push(connector);
    }
    editor.checkpoint();
    editor.page.shapes.push(...added);
    const count = await save(name, editor);
    return result(summary(name, count, 'Added items to'), {ids: added.map(item => item.id), items: count});
}

export async function updateItemsTool({name, updates, page}) {
    const editor = await load(name, page);
    const allowed = new Set([
        'type',
        'text',
        'x',
        'y',
        'w',
        'h',
        'rot',
        'style',
        'locked',
        'route',
        'startHead',
        'endHead',
    ]);
    editor.checkpoint();
    for (const update of updates) {
        const item = editor.items.find(entry => entry.id === update.id);
        if (!item) throw new Error(`Item "${update.id}" was not found.`);
        for (const [key, value] of Object.entries(update)) {
            if (key === 'id') continue;
            if (!allowed.has(key)) throw new Error(`Field "${key}" cannot be updated.`);
            item[key] = key === 'style' ? {...item.style, ...value} : value;
        }
        normalizeItem(item);
    }
    const count = await save(name, editor);
    return result(summary(name, count, 'Updated items in'), {items: count});
}

export async function deleteItemsTool({name, ids, page}) {
    const editor = await load(name, page);
    const missing = ids.filter(id => !editor.items.some(item => item.id === id));
    if (missing.length) throw new Error(`Items not found: ${missing.join(', ')}.`);
    editor.selection = ids;
    editor.command('delete');
    const count = await save(name, editor);
    return result(summary(name, count, 'Deleted items from'), {items: count});
}

export async function exportDrawingTool({
    name,
    format,
    page,
    path,
    dark = false,
    selectionOnly = false,
    transparent = false,
}) {
    const editor = await load(name, page);
    const options = {selectionOnly, transparent};
    if (format === 'json') {
        const value = JSON.parse(editor.toJSON());
        if (selectionOnly)
            value.pages[editor.pageIndex].shapes = editor.items.filter(item =>
                editor.selection.includes(item.id)
            );
        return result(JSON.stringify(value), {format, value});
    }
    if (format === 'mermaid') {
        const value = renderMermaid(editor);
        return result(value, {format, value});
    }
    if (format === 'svg') {
        const value = renderSvg(editor, dark, options);
        return result(value, {format, value});
    }
    const png = renderPng(editor, dark, options);
    if (path) {
        const {writeFile} = await import('node:fs/promises');
        await writeFile(path, png);
    }
    return {text: `Exported "${name}" as PNG.`, data: {format, bytes: png.length}, image: png};
}

export async function runCommandTool({name, command, arg, page}) {
    const value = await runEditorCommand(name, page, command, arg);
    return result(`Ran Editor command "${command}" on "${name}".`, {value});
}

export async function selectItemsTool({name, ids, all, none, page}) {
    const editor = await load(name, page);
    if (all) editor.selection = editor.items.map(item => item.id);
    else if (none) editor.selection = [];
    else editor.selection = selectedItems(editor, ids || []);
    return result(
        `Selected ${editor.selection.length} item${editor.selection.length === 1 ? '' : 's'} in "${name}".`,
        {
            ids: editor.selection,
        }
    );
}

export async function moveItemsTool({name, ids, dx, dy, page}) {
    await runEditorCommand(name, page, 'nudge', {dx, dy}, ids);
    const editor = await load(name, page);
    return result(summary(name, editor.items.length, 'Moved items in'), {ids: editor.selection});
}

export async function resizeItemsTool({name, ids, w, h, scale, page}) {
    const live = await routeToPad(name, 'resize', {w, h, scale}, ids);
    if (live) return result(`Resized items in "${name}".`, {value: live.value});
    const {editor, selected} = await editLocal(name, page, ids, (current, itemIds) => {
        for (const id of itemIds) {
            const item = current.items.find(entry => entry.id === id);
            if (!item || item.locked || item.type === 'connector' || item.type === 'pen') continue;
            const aspect = item.h / (item.w || 1);
            const factor = scale === undefined ? null : scale;
            const nextW = factor === null ? w : item.w * factor;
            const nextH = factor === null ? h : item.h * factor;
            if (nextW !== undefined) item.w = Math.max(1, nextW);
            if (nextH !== undefined) item.h = Math.max(1, nextH);
            const definition = shapeDef(item.type);
            if (definition?.keepAspect) item.h = item.w * aspect;
        }
    });
    return result(summary(name, editor.items.length, 'Resized items in'), {ids: selected});
}

export async function rotateItemsTool({name, ids, degrees, page}) {
    await runEditorCommand(name, page, 'rotate', degrees, ids);
    const editor = await load(name, page);
    return result(summary(name, editor.items.length, 'Rotated items in'), {ids: editor.selection});
}

export async function setStyleTool({name, ids, style, page}) {
    await runEditorCommand(name, page, 'setStyle', style, ids);
    const editor = await load(name, page);
    return result(summary(name, editor.items.length, 'Styled items in'), {ids: editor.selection});
}

export async function setConnectorTool({name, ids, route, startHead, endHead, from, to, page}) {
    const editor = await load(name, page);
    const selected = selectedItems(editor, ids);
    const live = await routeToPad(name, 'setConnector', {route, startHead, endHead, from, to}, ids);
    if (live) return result(`Updated connectors in "${name}".`, {ids: selected});
    editor.selection = selected;
    editor.checkpoint();
    for (const id of selected) {
        const item = editor.items.find(entry => entry.id === id);
        if (item.type !== 'connector') throw new Error(`Item "${id}" is not a connector.`);
        if (route) item.route = route;
        if (startHead) item.startHead = startHead;
        if (endHead) item.endHead = endHead;
        if (from !== undefined) item.from = {shape: resolveEndpoint(from, editor.items), anchor: 'auto'};
        if (to !== undefined) item.to = {shape: resolveEndpoint(to, editor.items), anchor: 'auto'};
    }
    await save(name, editor);
    return result(`Updated connectors in "${name}".`, {ids: selected});
}

function resolveEndpoint(value, items) {
    const item = items.find(
        entry => entry.id === value || (entry.type !== 'connector' && entry.text === value)
    );
    if (!item) throw new Error(`Could not resolve connector endpoint "${value}".`);
    return item.id;
}

export async function arrangeItemsTool({name, ids, order, page}) {
    await runEditorCommand(name, page, order, undefined, ids);
    return result(`Arranged items in "${name}".`, {});
}

export async function alignItemsTool({name, ids, edge, page}) {
    await runEditorCommand(name, page, 'align', edge, ids);
    return result(`Aligned items in "${name}".`, {});
}

export async function distributeItemsTool({name, ids, axis, page}) {
    await runEditorCommand(name, page, 'distribute', axis, ids);
    return result(`Distributed items in "${name}".`, {});
}

export async function groupItemsTool({name, ids, page}) {
    await runEditorCommand(name, page, 'group', undefined, ids);
    return result(`Grouped items in "${name}".`, {});
}

export async function ungroupItemsTool({name, ids, page}) {
    await runEditorCommand(name, page, 'ungroup', undefined, ids);
    return result(`Ungrouped items in "${name}".`, {});
}

export async function lockItemsTool({name, ids, page}) {
    await runEditorCommand(name, page, 'lock', undefined, ids);
    return result(`Locked items in "${name}".`, {});
}

export async function unlockItemsTool({name, ids, page}) {
    await runEditorCommand(name, page, 'unlock', undefined, ids);
    return result(`Unlocked items in "${name}".`, {});
}

export async function duplicateItemsTool({name, ids, page}) {
    await runEditorCommand(name, page, 'duplicate', undefined, ids);
    const editor = await load(name, page);
    return result(summary(name, editor.items.length, 'Duplicated items in'), {ids: editor.selection});
}

export async function setTextTool({name, id, text, page}) {
    const live = await routeToPad(name, 'setText', {id, text});
    if (live) return result(`Set text in "${name}".`, {id});
    const editor = await load(name, page);
    const item = editor.items.find(entry => entry.id === id);
    if (!item) throw new Error(`Item "${id}" was not found.`);
    if (item.locked) throw new Error(`Item "${id}" is locked.`);
    editor.checkpoint();
    item.text = text;
    await save(name, editor);
    return result(`Set text in "${name}".`, {id});
}

async function repeatedCommand(name, page, command, steps) {
    const count = steps || 1;
    if (!Number.isInteger(count) || count < 1 || count > 100)
        throw new Error('steps must be an integer from 1 to 100.');
    let value;
    for (let index = 0; index < count; index += 1) value = await runEditorCommand(name, page, command);
    return value;
}

export async function undoTool({name, steps, page}) {
    await repeatedCommand(name, page, 'undo', steps);
    return result(`Undid ${steps || 1} change${(steps || 1) === 1 ? '' : 's'} in "${name}".`, {});
}

export async function redoTool({name, steps, page}) {
    await repeatedCommand(name, page, 'redo', steps);
    return result(`Redid ${steps || 1} change${(steps || 1) === 1 ? '' : 's'} in "${name}".`, {});
}

export async function clearPageTool({name, page}) {
    await runEditorCommand(name, page, 'clear');
    return result(`Cleared page in "${name}".`, {});
}

export async function listPagesTool({name}) {
    const editor = await load(name);
    const pages = editor.doc.pages.map((entry, index) => ({
        index,
        id: entry.id,
        name: entry.name,
        items: entry.shapes.length,
    }));
    return result(JSON.stringify(pages), pages);
}

// Page tools resolve the page (index or name) from the saved drawing, then run the
// command through runEditorCommand, so an open pad applies it live with undo.
export async function addPageTool({name, title, page, pageName}) {
    const editor = await load(name);
    const label =
        title || (typeof page === 'string' ? page : pageName) || `Page ${editor.doc.pages.length + 1}`;
    await runEditorCommand(name, undefined, 'addPage', label);
    return result(`Added page "${label}" to "${name}" and switched to it.`, {page: label});
}

export async function renamePageTool({name, page, index, title, pageName}) {
    const label = title || pageName;
    if (!label) throw new Error('rename_page needs a new title.');
    const target = resolvePage(await load(name), pageArg(page, index));
    await runEditorCommand(name, undefined, 'renamePage', {index: target, name: label});
    return result(`Renamed page ${target} of "${name}" to "${label}".`, {index: target, page: label});
}

export async function deletePageTool({name, page, index}) {
    const editor = await load(name);
    const target = resolvePage(editor, pageArg(page, index));
    const label = editor.doc.pages[target].name;
    await runEditorCommand(name, undefined, 'deletePage', target);
    return result(`Deleted page "${label}" from "${name}".`, {index: target, page: label});
}

export async function movePageTool({name, page, from, to}) {
    const editor = await load(name);
    const source = resolvePage(editor, pageArg(page, from));
    if (!Number.isInteger(to) || to < 0 || to >= editor.doc.pages.length) {
        throw new Error(`Cannot move a page to position ${to}; use 0 to ${editor.doc.pages.length - 1}.`);
    }
    await runEditorCommand(name, undefined, 'movePage', {from: source, to});
    return result(`Moved page ${source} of "${name}" to position ${to}.`, {from: source, to});
}

export async function switchPageTool({name, page, index}) {
    const editor = await load(name);
    const target = resolvePage(editor, pageArg(page, index));
    const label = editor.doc.pages[target].name;
    await runEditorCommand(name, undefined, 'switchPage', target);
    return result(`Switched "${name}" to page ${target} ("${label}").`, {page: target, name: label});
}

export async function applyTemplateTool({name, template, page}) {
    await runEditorCommand(name, page, 'applyTemplate', template);
    return result(`Applied template "${template}" to "${name}".`, {});
}

function imageSize(buffer, mime) {
    if (mime === 'image/png') return {w: buffer.readUInt32BE(16), h: buffer.readUInt32BE(20)};
    if (mime === 'image/jpeg' || mime === 'image/jpg') return jpegSize(buffer);
    return {w: 480, h: 320};
}

function jpegSize(buffer) {
    let offset = 2;
    while (offset + 9 < buffer.length) {
        if (buffer[offset] !== 0xff) {
            offset += 1;
            continue;
        }
        const marker = buffer[offset + 1];
        const length = buffer.readUInt16BE(offset + 2);
        if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
            return {w: buffer.readUInt16BE(offset + 7), h: buffer.readUInt16BE(offset + 5)};
        }
        offset += 2 + length;
    }
    throw new Error('Could not read JPEG dimensions.');
}

export async function insertImageTool({name, path, base64, mime, w, page}) {
    let buffer;
    if (path) buffer = await readFile(path);
    else if (base64) buffer = Buffer.from(base64, 'base64');
    else throw new Error('Provide path or base64 image data.');
    const contentType =
        mime ||
        (path?.endsWith('.png')
            ? 'image/png'
            : path?.endsWith('.jpg') || path?.endsWith('.jpeg')
              ? 'image/jpeg'
              : 'image/svg+xml');
    if (contentType === 'image/svg+xml') {
        const {Resvg} = await import('@resvg/resvg-js');
        const svg = buffer.toString('utf8');
        const rendered = new Resvg(svg, {font: {loadSystemFonts: true}}).render();
        buffer = rendered.asPng();
    }
    const size = imageSize(buffer, contentType === 'image/svg+xml' ? 'image/png' : contentType);
    const width = w || Math.min(size.w, 480);
    const height = width * (size.h / size.w);
    const editor = await load(name, page);
    editor.command('insertImage', {
        src: `data:image/png;base64,${buffer.toString('base64')}`,
        w: width,
        h: height,
    });
    await save(name, editor);
    return result(`Inserted an image into "${name}".`, {ids: editor.selection});
}

export async function importDrawingTool({name, path}) {
    const contents = await readFile(path, 'utf8');
    const editor = path.toLowerCase().endsWith('.mmd') ? editorFor(null) : editorFor(JSON.parse(contents));
    if (path.toLowerCase().endsWith('.mmd')) {
        const imported = editor.command('importMermaid', contents);
        if (imported?.error) throw new Error(`Mermaid import failed: ${imported.error}`);
    }
    await save(name, editor);
    return result(`Imported "${path}" into "${name}".`, {items: editor.items.length});
}

export async function findItemsTool({name, query, type, page}) {
    if (!query && !type) throw new Error('Provide query or type.');
    const editor = await load(name, page);
    const needle = query?.toLowerCase();
    const matches = editor.items.filter(
        item => (!needle || item.text.toLowerCase().includes(needle)) && (!type || item.type === type)
    );
    const data = matches.map(itemSummary);
    return result(JSON.stringify(data), data);
}

export async function padStateTool() {
    const state = await readPadState();
    return result(state ? JSON.stringify(state) : 'Draw Pad is not running.', state);
}

export async function padCommandTool({kind, command, arg}) {
    const state = await readPadState();
    if (!state) throw new Error('Draw Pad is not running.');
    const response = await (await import('./live.mjs')).sendControl(kind, command, arg, state.drawing);
    if (!response.ok) throw new Error(response.error || 'Draw Pad command failed.');
    return result(`Sent ${kind} command "${command}" to Draw Pad.`, {value: response.value});
}

export async function padShowTool({drawing, page}) {
    const state = await readPadState();
    const target = drawing || state?.drawing;
    if (!target) throw new Error('Draw Pad is not running and no drawing was supplied.');
    if (typeof page === 'string') page = resolvePage(await load(target), page);
    const response = await (
        await import('./live.mjs')
    ).sendControl('ui', 'show', {drawing: target, page}, target);
    if (!response.ok) throw new Error(response.error || 'Could not show Draw Pad.');
    return result(`Asked Draw Pad to show "${target}".`, {value: response.value});
}

export async function openInDrawpadTool({name, page = 0}) {
    await readDrawing(name);
    if (typeof page === 'string') page = resolvePage(await load(name), page);
    await writeOpenRequest(name, page);
    return result(`Requested Draw Pad open "${name}" on page ${page}.`, {name, page});
}

export async function deleteDrawingTool({name}) {
    await deleteDrawing(name);
    EDITOR_CACHE.delete(name);
    return result(`Deleted drawing "${name}".`, {name});
}
