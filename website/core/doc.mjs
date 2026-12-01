var idCounter = 0;

export var DEFAULT_STYLE = {
    stroke: 'ink',
    fill: 'none',
    fillColor: null,
    width: 1.5,
    dash: 'solid',
    opacity: 1,
    sketchy: false,
    radius: 8,
    fontSize: 14,
    bold: false,
    align: 'center',
};

export function newId() {
    idCounter += 1;
    return 'i' + Date.now().toString(36) + idCounter.toString(36);
}

export function newPage(name) {
    return {id: newId(), name: name || 'Page 1', shapes: [], view: {x: 0, y: 0, zoom: 1}};
}

export function emptyDoc() {
    return {version: 2, current: 0, pages: [newPage('Page 1')]};
}

function copyStyle(style) {
    var result = {};
    Object.keys(DEFAULT_STYLE).forEach(function (key) {
        result[key] = style && style[key] !== undefined ? style[key] : DEFAULT_STYLE[key];
    });
    return result;
}

export function normalizeItem(item) {
    var source = item && typeof item === 'object' ? item : {};
    var result = {};
    Object.keys(source).forEach(function (key) {
        result[key] = source[key];
    });
    result.id = typeof source.id === 'string' ? source.id : newId();
    result.style = copyStyle(source.style);
    result.locked = !!source.locked;
    result.group = source.group == null ? null : String(source.group);
    result.rot = Number.isFinite(source.rot) ? source.rot : 0;
    result.text = source.text == null ? '' : String(source.text);
    if (source.type === 'pen' && !Array.isArray(source.points)) {
        result.points = [];
    }
    return result;
}

function migrateV1(list) {
    var page = newPage('Page 1');
    (Array.isArray(list) ? list : []).forEach(function (old) {
        var item = {
            type: old.t,
            style: {
                stroke: old.c,
                width: old.w,
                fill: old.f ? 'tint' : 'none',
                dash: old.d ? 'dashed' : 'solid',
            },
        };
        if (old.t === 'line' || old.t === 'arrow') {
            item.type = 'connector';
            item.from = {x: old.x1, y: old.y1};
            item.to = {x: old.x2, y: old.y2};
            item.route = 'straight';
            item.startHead = 'none';
            item.endHead = old.t === 'arrow' ? 'arrow' : 'none';
            item.text = old.label || '';
        } else if (old.t === 'pen') {
            item.points = Array.isArray(old.p) ? old.p.slice() : [];
        } else if (old.t === 'text') {
            item.x = old.x || 0;
            item.y = old.y || 0;
            item.w = 120;
            item.h = (old.s || 14) * 1.4;
            item.text = old.text || '';
            item.style.fontSize = old.s || 14;
            item.style.align = 'left';
        } else {
            item.x = Math.min(old.x1 || 0, old.x2 || 0);
            item.y = Math.min(old.y1 || 0, old.y2 || 0);
            item.w = Math.abs((old.x2 || 0) - (old.x1 || 0));
            item.h = Math.abs((old.y2 || 0) - (old.y1 || 0));
            item.text = old.label || '';
        }
        page.shapes.push(normalizeItem(item));
    });
    return {version: 2, current: 0, pages: [page]};
}

export function parseDoc(json) {
    var value;
    try {
        value = typeof json === 'string' ? JSON.parse(json) : json;
    } catch (error) {
        return emptyDoc();
    }
    if (Array.isArray(value)) {
        return migrateV1(value);
    }
    if (!value || value.version !== 2 || !Array.isArray(value.pages)) {
        return emptyDoc();
    }
    var doc = {version: 2, current: 0, pages: []};
    value.pages.forEach(function (page, index) {
        var p = page || {};
        var view = p.view || {};
        doc.pages.push({
            id: typeof p.id === 'string' ? p.id : newId(),
            name: p.name || 'Page ' + (index + 1),
            shapes: Array.isArray(p.shapes) ? p.shapes.map(normalizeItem) : [],
            view: {x: Number(view.x) || 0, y: Number(view.y) || 0, zoom: Number(view.zoom) || 1},
        });
    });
    if (!doc.pages.length) {
        return emptyDoc();
    }
    doc.current = Math.max(0, Math.min(doc.pages.length - 1, Number(value.current) || 0));
    return doc;
}

export function stringifyDoc(doc) {
    return JSON.stringify(parseDoc(doc));
}

export class History {
    constructor(limit) {
        this.limit = limit == null ? 100 : Math.max(1, limit);
        this.past = [];
        this.future = [];
    }
    checkpoint(doc) {
        this.past.push(JSON.stringify(doc));
        if (this.past.length > this.limit) {
            this.past.shift();
        }
        this.future = [];
    }
    undo(doc) {
        if (!this.past.length) {
            return null;
        }
        this.future.push(JSON.stringify(doc));
        return JSON.parse(this.past.pop());
    }
    redo(doc) {
        if (!this.future.length) {
            return null;
        }
        this.past.push(JSON.stringify(doc));
        return JSON.parse(this.future.pop());
    }
    get canUndo() {
        return this.past.length > 0;
    }
    get canRedo() {
        return this.future.length > 0;
    }
    clear() {
        this.past = [];
        this.future = [];
    }
}
