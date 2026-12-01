import {access} from 'node:fs/promises';
import {
    deleteDrawing,
    listDrawings,
    readDrawing,
    validateName,
    writeDrawing,
    writeOpenRequest,
} from './drawings.mjs';
import {measure} from './measure.mjs';
import {renderMermaid, renderPng, renderSvg} from './render.mjs';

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

function editorFor(doc) {
    const editor = new Editor({measure});
    editor.setViewport(1200, 800);
    editor.load(doc);
    return editor;
}

function pageNumber(editor, page) {
    const selected = page === undefined ? editor.doc.current : page;
    if (!Number.isInteger(selected) || selected < 0 || selected >= editor.doc.pages.length) {
        throw new Error(`Page ${selected} does not exist.`);
    }
    editor.command('switchPage', selected);
    return selected;
}

async function load(name, page) {
    validateName(name);
    const editor = editorFor(await readDrawing(name));
    pageNumber(editor, page);
    return editor;
}

async function save(name, editor) {
    await writeDrawing(name, JSON.parse(editor.toJSON()));
    return editor.items.length;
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

export async function exportDrawingTool({name, format, page, path, dark = false}) {
    const editor = await load(name, page);
    if (format === 'mermaid') {
        const value = renderMermaid(editor);
        return result(value, {format, value});
    }
    if (format === 'svg') {
        const value = renderSvg(editor, dark);
        return result(value, {format, value});
    }
    const png = renderPng(editor, dark);
    if (path) {
        const {writeFile} = await import('node:fs/promises');
        await writeFile(path, png);
    }
    return {text: `Exported "${name}" as PNG.`, data: {format, bytes: png.length}, image: png};
}

export async function openInDrawpadTool({name, page = 0}) {
    await readDrawing(name);
    await writeOpenRequest(name, page);
    return result(`Requested Draw Pad open "${name}" on page ${page}.`, {name, page});
}

export async function deleteDrawingTool({name}) {
    await deleteDrawing(name);
    return result(`Deleted drawing "${name}".`, {name});
}
