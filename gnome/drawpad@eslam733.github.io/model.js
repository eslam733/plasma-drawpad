// Shapes are plain objects, so a drawing is stored as one JSON string.
//   box:  {t: rect|ellipse|diamond|db, c, w, f, d, x1, y1, x2, y2, label}
//   line: {t: line|arrow, c, w, d, x1, y1, x2, y2, label}
//   pen:  {t: pen, c, w, p: [x, y, x, y, ...]}
//   text: {t: text, c, s, x, y, text}
// c is a hex color or 'ink', which follows the theme text color.

const HISTORY_LIMIT = 100;

export const BOX_TYPES = ['rect', 'ellipse', 'diamond', 'db'];
export const LINE_TYPES = ['line', 'arrow'];

export const isBox = s => BOX_TYPES.includes(s.t);
export const isLine = s => LINE_TYPES.includes(s.t);

export function norm(s) {
    return {
        x: Math.min(s.x1, s.x2),
        y: Math.min(s.y1, s.y2),
        w: Math.abs(s.x2 - s.x1),
        h: Math.abs(s.y2 - s.y1),
    };
}

export function inRect(x, y, r, tol = 0) {
    return x >= r.x - tol && x <= r.x + r.w + tol &&
        y >= r.y - tol && y <= r.y + r.h + tol;
}

export function segDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
    return Math.hypot(ax + t * dx - px, ay + t * dy - py);
}

// measure(text, size) returns the text width in pixels.
export function bbox(s, measure) {
    if (isBox(s) || isLine(s))
        return norm(s);
    if (s.t === 'text')
        return {x: s.x, y: s.y, w: measure(s.text, s.s), h: s.s * 1.3};

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < s.p.length; i += 2) {
        minX = Math.min(minX, s.p[i]);
        maxX = Math.max(maxX, s.p[i]);
        minY = Math.min(minY, s.p[i + 1]);
        maxY = Math.max(maxY, s.p[i + 1]);
    }
    return {x: minX, y: minY, w: maxX - minX, h: maxY - minY};
}

export function lineLabelBox(s, measure, size) {
    const w = measure(s.label, size) + 10;
    const h = size + 8;
    return {x: (s.x1 + s.x2) / 2 - w / 2, y: (s.y1 + s.y2) / 2 - h / 2, w, h};
}

export function hit(s, x, y, measure, labelSize) {
    const tol = 6 + (s.w || 0) / 2;
    if (isLine(s)) {
        return segDist(x, y, s.x1, s.y1, s.x2, s.y2) <= tol ||
            (!!s.label && inRect(x, y, lineLabelBox(s, measure, labelSize), 2));
    }
    if (s.t === 'pen') {
        if (s.p.length === 2)
            return Math.abs(x - s.p[0]) <= tol && Math.abs(y - s.p[1]) <= tol;
        for (let i = 0; i + 3 < s.p.length; i += 2) {
            if (segDist(x, y, s.p[i], s.p[i + 1], s.p[i + 2], s.p[i + 3]) <= tol)
                return true;
        }
        return false;
    }
    return inRect(x, y, bbox(s, measure), 4);
}

// Each handle names the coordinates it moves.
export function handlesOf(s) {
    if (isLine(s)) {
        return [
            {fx: 'x1', fy: 'y1', x: s.x1, y: s.y1},
            {fx: 'x2', fy: 'y2', x: s.x2, y: s.y2},
        ];
    }
    if (isBox(s)) {
        return [
            {fx: 'x1', fy: 'y1', x: s.x1, y: s.y1},
            {fx: 'x2', fy: 'y1', x: s.x2, y: s.y1},
            {fx: 'x1', fy: 'y2', x: s.x1, y: s.y2},
            {fx: 'x2', fy: 'y2', x: s.x2, y: s.y2},
        ];
    }
    return [];
}

export function translate(s, dx, dy) {
    if (s.t === 'pen') {
        for (let i = 0; i < s.p.length; i += 2) {
            s.p[i] += dx;
            s.p[i + 1] += dy;
        }
    } else if (s.t === 'text') {
        s.x += dx;
        s.y += dy;
    } else {
        s.x1 += dx;
        s.x2 += dx;
        s.y1 += dy;
        s.y2 += dy;
    }
}

// With Shift held, lines snap to 45° steps and boxes become squares.
export function constrain(s, x, y) {
    const dx = x - s.x1, dy = y - s.y1;
    if (isLine(s)) {
        const step = Math.PI / 4;
        const angle = Math.round(Math.atan2(dy, dx) / step) * step;
        const len = Math.hypot(dx, dy);
        return [s.x1 + Math.cos(angle) * len, s.y1 + Math.sin(angle) * len];
    }
    const m = Math.max(Math.abs(dx), Math.abs(dy));
    return [s.x1 + Math.sign(dx || 1) * m, s.y1 + Math.sign(dy || 1) * m];
}

export function isWorthKeeping(s) {
    if (s.t === 'pen')
        return s.p.length >= 2;
    if (isLine(s))
        return Math.abs(s.x2 - s.x1) + Math.abs(s.y2 - s.y1) >= 6;
    return Math.abs(s.x2 - s.x1) >= 6 && Math.abs(s.y2 - s.y1) >= 6;
}

export class Drawing {
    constructor(json) {
        this.shapes = [];
        this._undo = [];
        this._redo = [];
        this.load(json);
    }

    load(json) {
        try {
            const parsed = JSON.parse(json || '[]');
            this.shapes = Array.isArray(parsed) ? parsed : [];
        } catch {
            this.shapes = [];
        }
        this._undo = [];
        this._redo = [];
    }

    toJSON() {
        return JSON.stringify(this.shapes);
    }

    get canUndo() {
        return this._undo.length > 0;
    }

    get canRedo() {
        return this._redo.length > 0;
    }

    // Call before every change, or pass the state saved when a drag started.
    checkpoint(json = this.toJSON()) {
        this._undo.push(json);
        if (this._undo.length > HISTORY_LIMIT)
            this._undo.shift();
        this._redo = [];
    }

    undo() {
        if (!this.canUndo)
            return false;
        this._redo.push(this.toJSON());
        this.shapes = JSON.parse(this._undo.pop());
        return true;
    }

    redo() {
        if (!this.canRedo)
            return false;
        this._undo.push(this.toJSON());
        this.shapes = JSON.parse(this._redo.pop());
        return true;
    }

    hitIndex(x, y, measure, labelSize) {
        for (let i = this.shapes.length - 1; i >= 0; i--) {
            if (hit(this.shapes[i], x, y, measure, labelSize))
                return i;
        }
        return -1;
    }

    boxAt(x, y) {
        for (let i = this.shapes.length - 1; i >= 0; i--) {
            if (isBox(this.shapes[i]) && inRect(x, y, norm(this.shapes[i])))
                return i;
        }
        return -1;
    }
}
