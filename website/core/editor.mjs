import {History, newId, normalizeItem, emptyDoc, parseDoc, stringifyDoc} from './doc.mjs';
import {shapeDef, CATALOG} from './shapes.mjs';
import {itemBounds, hitItem, unionRects, rectContains, snap} from './geometry.mjs';
import {resolveEnds, routePoints, anchorPoint} from './connectors.mjs';
import {TEMPLATES} from './templates.mjs';
import {parseMermaid, toMermaid} from './mermaid.mjs';
import {toSVG} from './svg.mjs';
import {renderPage, exportOps} from './render.mjs';

// Used by exports when the host does not pass its own colors.
const DEFAULT_THEME = {ink: [0.14, 0.15, 0.16, 1], paper: [1, 1, 1, 1], accent: [0.21, 0.52, 0.89, 1]};

export const SHORTCUTS = [
    {keys: 'V', action: 'Select'},
    {keys: 'H', action: 'Hand / Pan'},
    {keys: 'P', action: 'Pen'},
    {keys: 'L', action: 'Line'},
    {keys: 'A', action: 'Arrow'},
    {keys: 'T', action: 'Text'},
    {keys: 'E', action: 'Eraser'},
    {keys: 'R', action: 'Rectangle'},
    {keys: 'O', action: 'Ellipse'},
    {keys: 'D', action: 'Diamond'},
    {keys: 'B', action: 'Database'},
    {keys: 'N', action: 'Note'},
    {keys: 'F', action: 'Frame'},
    {keys: 'G', action: 'Toggle Grid'},
    {keys: '?', action: 'Shortcuts'},
    {keys: 'Del/Bksp', action: 'Delete'},
    {keys: 'Esc', action: 'Cancel / Deselect'},
    {keys: 'Enter/F2', action: 'Edit Text'},
    {keys: 'Arrows', action: 'Nudge (Shift 10x)'},
    {keys: 'Alt+drag', action: 'Move without snapping'},
    {keys: 'Ctrl+A', action: 'Select All'},
    {keys: 'Ctrl+C/X/V', action: 'Copy / Cut / Paste'},
    {keys: 'Ctrl+D', action: 'Duplicate'},
    {keys: 'Ctrl+Z', action: 'Undo'},
    {keys: 'Ctrl+Y', action: 'Redo'},
    {keys: 'Ctrl+G', action: 'Group'},
    {keys: 'Ctrl+Shift+G', action: 'Ungroup'},
    {keys: 'Ctrl+]', action: 'Forward'},
    {keys: 'Ctrl+[', action: 'Backward'},
    {keys: 'Ctrl+L', action: 'Toggle Lock'},
    {keys: 'Ctrl+=/-', action: 'Zoom In / Out'},
    {keys: 'Ctrl+0', action: 'Zoom 100%'},
    {keys: 'Ctrl+1', action: 'Zoom to Fit'},
];

// Compares documents by content only (pages and items, not pan/zoom).
function shapesKey(doc) {
    return JSON.stringify(doc.pages.map(p => [p.id, p.name, p.shapes]));
}

export class Editor {
    constructor(opts) {
        this.measure = opts.measure;
        this.onChange = opts.onChange || (() => {});
        this.doc = emptyDoc();
        this.pageIndex = 0;
        this.tool = 'select';
        this.style = {};
        this.selection = [];
        this.status = '';
        this.editing = null;
        this.showShortcuts = false;
        this.snapToGrid = true;
        this.gridSize = 16;
        this.viewW = 800;
        this.viewH = 600;
        this.history = new History(100);
        this.clipboard = null;

        this._lastDown = null;
        this._dragState = null;
        this._spaceDown = false;
        this._dragCheckpoint = false;
    }

    get page() {
        return this.doc.pages[this.pageIndex];
    }

    get items() {
        return this.page ? this.page.shapes : [];
    }

    // opts.keepHistory: the same drawing changed outside the editor (an agent, another
    // pad). The change becomes one undoable step instead of clearing the history, and
    // the current page stays open. Without it (opening a drawing) history starts empty.
    load(json, opts) {
        let next = parseDoc(json);
        if (opts && opts.keepHistory) {
            if (shapesKey(next) !== shapesKey(this.doc)) this.history.checkpoint(this.doc);
            this._restore(next);
            return;
        }
        this.doc = next;
        this.pageIndex = 0;
        this.selection = [];
        this.history.clear();
        this.onChange('doc');
        this.onChange('view');
    }

    // Shows document 'next' (from undo, redo or an outside change). Pan and zoom are not
    // part of the history, so every page keeps its current view. The page that changed
    // is shown, the editor never points at a page that is gone, and the selection only
    // keeps items that still exist.
    _restore(next) {
        let before = this.doc;
        let currentId = this.page ? this.page.id : null;
        let views = {};
        let oldContent = {};
        for (let p of before.pages) {
            views[p.id] = p.view;
            oldContent[p.id] = p.name + JSON.stringify(p.shapes);
        }
        for (let p of next.pages) {
            if (views[p.id]) p.view = views[p.id];
        }
        let index = next.pages.findIndex(p => p.id === currentId);
        let changed = next.pages.findIndex(p => oldContent[p.id] !== p.name + JSON.stringify(p.shapes));
        if (
            changed >= 0 &&
            (index < 0 ||
                oldContent[currentId] === next.pages[index].name + JSON.stringify(next.pages[index].shapes))
        ) {
            index = changed;
        }
        if (index < 0) index = Math.max(0, Math.min(this.pageIndex, next.pages.length - 1));
        this.doc = next;
        this.pageIndex = index;
        let ids = this.page.shapes.map(s => s.id);
        this.selection = this.selection.filter(id => ids.includes(id));
        this._dragState = null;
        this.onChange('selection');
        this.onChange('view');
        this._updateDoc();
    }

    toJSON() {
        return stringifyDoc(this.doc);
    }

    setViewport(w, h) {
        this.viewW = w;
        this.viewH = h;
        if (this._fitPending && w > 60 && h > 60) {
            this._fitPending = false;
            this.command('zoomFit');
        }
    }

    screenToWorld(sx, sy) {
        let v = this.page.view;
        return {x: sx / v.zoom + v.x, y: sy / v.zoom + v.y};
    }

    worldToScreen(wx, wy) {
        let v = this.page.view;
        return {x: (wx - v.x) * v.zoom, y: (wy - v.y) * v.zoom};
    }

    render(theme, opts = {}) {
        let ov = {selection: this.selection, locked: []};

        let selItems = this.selection.map(id => this.items.find(i => i.id === id)).filter(Boolean);
        for (let it of selItems) {
            if (it.locked) ov.locked.push(it.id);
        }

        if (this.selection.length === 1) {
            let it = selItems[0];
            if (!it.locked) {
                if (it.type === 'connector') ov.activeConnector = it.id;
                else if (it.type !== 'pen' && it.type !== 'text') ov.activeBox = it.id;
            }
        }

        if (this._dragState) {
            if (this._dragState.marquee) {
                let p = this._dragState.marquee;
                ov.marquee = {
                    x: Math.min(p.x, p.start.x),
                    y: Math.min(p.y, p.start.y),
                    w: Math.abs(p.x - p.start.x),
                    h: Math.abs(p.y - p.start.y),
                };
            }
            if (this._dragState.draftItem) {
                ov.draftItem = this._dragState.draftItem;
            }
            if (this._dragState.snapDots) {
                ov.snapDots = this._dragState.snapDots;
            }
        }

        return renderPage(this.doc, this.pageIndex, {
            theme,
            measure: this.measure,
            grid: !!opts.grid,
            gridSize: this.gridSize,
            overlays: ov,
            zoom: this.page.view.zoom,
            viewport: {
                x: this.page.view.x,
                y: this.page.view.y,
                w: this.viewW / this.page.view.zoom,
                h: this.viewH / this.page.view.zoom,
            },
        });
    }

    checkpoint() {
        this.history.checkpoint(this.doc);
    }

    _updateDoc() {
        this.onChange('doc');
        this.onChange('paint');
    }

    _itemsById() {
        let map = {};
        for (let it of this.items) map[it.id] = it;
        return map;
    }

    _findTarget(wx, wy) {
        let tol = 8 / this.page.view.zoom;
        for (let i = this.items.length - 1; i >= 0; i--) {
            let it = this.items[i];
            if (hitItem(it, wx, wy, tol, this.measure)) return it;
        }
        return null;
    }

    _getGroupItems(id) {
        let it = this.items.find(i => i.id === id);
        if (it && it.group) {
            return this.items.filter(i => i.group === it.group);
        }
        return it ? [it] : [];
    }

    pointerDown(sx, sy, ev) {
        if (this.editing) {
            this.command('cancelText'); // Auto commit/cancel handled by host, but if pointer down, we close? Actually host should handle this. Let's just cancel and proceed.
        }

        let now = ev.time || Date.now();
        let w = this.screenToWorld(sx, sy);

        if (ev.button === 'middle' || this._spaceDown || this.tool === 'hand') {
            this._dragState = {
                type: 'pan',
                startSx: sx,
                startSy: sy,
                startVx: this.page.view.x,
                startVy: this.page.view.y,
            };
            return;
        }

        if (this._lastDown && now - this._lastDown.time < 400) {
            let dx = sx - this._lastDown.sx,
                dy = sy - this._lastDown.sy;
            if (Math.sqrt(dx * dx + dy * dy) <= 6) {
                let target = this._findTarget(w.x, w.y);
                if (target) {
                    this.selection = [target.id];
                    this.command('edit');
                }
                return;
            }
        }
        this._lastDown = {time: now, sx, sy};
        this._dragCheckpoint = false;

        if (this.tool === 'select') {
            let zr = 1 / this.page.view.zoom;
            // Hit test active box handles first
            if (this.selection.length === 1) {
                let act = this.items.find(i => i.id === this.selection[0]);
                if (act && !act.locked) {
                    let b = itemBounds(act, this.measure);
                    let s = 6 * zr;

                    if (act.type === 'connector') {
                        let ends = resolveEnds(act, this._itemsById());
                        let p1 = {x: ends.x1, y: ends.y1},
                            p2 = {x: ends.x2, y: ends.y2};
                        if (Math.abs(w.x - p1.x) <= s && Math.abs(w.y - p1.y) <= s) {
                            this._dragState = {
                                type: 'connEnd',
                                id: act.id,
                                end: 'from',
                                it: JSON.parse(JSON.stringify(act)),
                            };
                            return;
                        }
                        if (Math.abs(w.x - p2.x) <= s && Math.abs(w.y - p2.y) <= s) {
                            this._dragState = {
                                type: 'connEnd',
                                id: act.id,
                                end: 'to',
                                it: JSON.parse(JSON.stringify(act)),
                            };
                            return;
                        }
                    } else if (act.type !== 'pen' && act.type !== 'text') {
                        let cx = b.x + b.w / 2,
                            cy = b.y + b.h / 2;
                        let rPt = {x: cx, y: b.y - 20 * zr};
                        if (Math.abs(w.x - rPt.x) <= s && Math.abs(w.y - rPt.y) <= s) {
                            this._dragState = {
                                type: 'rotate',
                                id: act.id,
                                cx,
                                cy,
                                startRot: act.rot || 0,
                                startA: Math.atan2(w.y - cy, w.x - cx),
                            };
                            return;
                        }

                        let hx = [b.x, cx, b.x + b.w];
                        let hy = [b.y, cy, b.y + b.h];
                        for (let ix = 0; ix < 3; ix++) {
                            for (let iy = 0; iy < 3; iy++) {
                                if (ix === 1 && iy === 1) continue;
                                if (Math.abs(w.x - hx[ix]) <= s && Math.abs(w.y - hy[iy]) <= s) {
                                    this._dragState = {
                                        type: 'resize',
                                        id: act.id,
                                        ix,
                                        iy,
                                        startBox: {x: act.x, y: act.y, w: act.w, h: act.h, rot: act.rot},
                                    };
                                    return;
                                }
                            }
                        }
                    }
                }
            }

            let target = this._findTarget(w.x, w.y);
            if (target) {
                let toSelect = this._getGroupItems(target.id).map(i => i.id);
                if (ev.shift) {
                    let has = toSelect.every(id => this.selection.includes(id));
                    if (has) this.selection = this.selection.filter(id => !toSelect.includes(id));
                    else this.selection = [...this.selection, ...toSelect];
                } else {
                    if (!this.selection.includes(target.id)) {
                        this.selection = toSelect;
                    }
                }
                this.onChange('selection');
                this.onChange('paint');

                let canMove = this.selection.some(id => {
                    let i = this.items.find(x => x.id === id);
                    return i && !i.locked;
                });
                if (canMove) {
                    let sels = this.selection
                        .map(id => this.items.find(i => i.id === id))
                        .filter(i => !i.locked);
                    let orig = sels.map(i => ({id: i.id, x: i.x, y: i.y}));

                    // frame drag carries items
                    let carried = [];
                    for (let s of sels) {
                        if (s.type === 'frame') {
                            let fb = itemBounds(s, this.measure);
                            for (let it of this.items) {
                                if (
                                    !it.locked &&
                                    !this.selection.includes(it.id) &&
                                    !carried.find(x => x.id === it.id)
                                ) {
                                    if (it.type !== 'connector') {
                                        let ib = itemBounds(it, this.measure);
                                        if (
                                            ib.x >= fb.x &&
                                            ib.y >= fb.y &&
                                            ib.x + ib.w <= fb.x + fb.w &&
                                            ib.y + ib.h <= fb.y + fb.h
                                        ) {
                                            carried.push({id: it.id, x: it.x, y: it.y});
                                        }
                                    }
                                }
                            }
                        }
                    }
                    // the grabbed item snaps to the grid; everything else moves by the same offset
                    let anchor = {x: target.x || 0, y: target.y || 0};
                    this._dragState = {type: 'move', startWx: w.x, startWy: w.y, orig, carried, anchor};
                }
            } else {
                if (!ev.shift) {
                    this.selection = [];
                    this.onChange('selection');
                }
                this._dragState = {type: 'marquee', marquee: {start: w, x: w.x, y: w.y}};
                this.onChange('paint');
            }
        } else if (this.tool === 'eraser') {
            let target = this._findTarget(w.x, w.y);
            if (target && !target.locked) {
                this.checkpoint();
                this.doc.pages[this.pageIndex].shapes = this.items.filter(i => i.id !== target.id);
                this._freeConnectors(target.id);
                this.selection = this.selection.filter(id => id !== target.id);
                this._updateDoc();
            }
        } else if (this.tool === 'pen') {
            this._dragState = {
                type: 'pen',
                draft: {type: 'pen', id: newId(), points: [w.x, w.y], style: Object.assign({}, this.style)},
            };
        } else if (this.tool === 'line' || this.tool === 'arrow') {
            let st = Object.assign({}, this.style);
            let draft = {
                type: 'connector',
                id: newId(),
                route: this.style.route || 'straight',
                startHead: this.style.startHead || 'none',
                endHead: this.style.endHead || (this.tool === 'arrow' ? 'arrow' : 'none'),
                style: st,
            };
            draft.from = this._resolveBind(w.x, w.y, null);
            draft.to = {x: w.x, y: w.y};
            this._dragState = {type: 'conn', draft, startWx: w.x, startWy: w.y};
            this.onChange('paint');
        } else if (this.tool === 'text') {
            let target = this._findTarget(w.x, w.y);
            if (target) {
                this.selection = [target.id];
                this.command('edit');
                this.tool = 'select';
                this.onChange('tool');
            } else {
                let draft = {
                    type: 'text',
                    id: newId(),
                    text: '',
                    x: w.x,
                    y: w.y,
                    w: 200,
                    h: 50,
                    style: Object.assign({}, this.style),
                };
                normalizeItem(draft);
                this.checkpoint();
                this.doc.pages[this.pageIndex].shapes.push(draft);
                this.selection = [draft.id];
                this._updateDoc();
                this.command('edit');
                this.tool = 'select';
                this.onChange('tool');
            }
        } else {
            let def = shapeDef(this.tool);
            if (def) {
                let snapW = this.snapToGrid ? snap(w.x, this.gridSize) : w.x;
                let snapH = this.snapToGrid ? snap(w.y, this.gridSize) : w.y;
                let w0 = def.size ? def.size[0] : 100;
                let h0 = def.size ? def.size[1] : 100;
                let draft = {
                    type: this.tool,
                    id: newId(),
                    x: snapW - w0 / 2,
                    y: snapH - h0 / 2,
                    w: w0,
                    h: h0,
                    style: Object.assign({}, this.style, def.defaults || {}),
                };
                if (this.tool === 'step') {
                    let maxStep = 0;
                    for (let it of this.items)
                        if (it.type === 'step') maxStep = Math.max(maxStep, parseInt(it.text || '0') || 0);
                    draft.text = (maxStep + 1).toString();
                }
                normalizeItem(draft);
                this._dragState = {type: 'createBox', draft, startWx: snapW, startWy: snapH};
            }
        }
    }

    _resolveBind(wx, wy, ignoreId) {
        let zr = 1 / this.page.view.zoom;
        let s = 8 * zr;
        let s2 = 10 * zr;
        let best = null,
            bestDist = Infinity,
            bestAnchor = null,
            bestShapeId = null;

        for (let it of this.items) {
            if (it.id === ignoreId || it.type === 'connector' || it.type === 'pen' || it.type === 'text')
                continue;
            let b = itemBounds(it, this.measure);
            if (wx >= b.x - s && wx <= b.x + b.w + s && wy >= b.y - s && wy <= b.y + b.h + s) {
                let dist = Math.sqrt(Math.pow(wx - (b.x + b.w / 2), 2) + Math.pow(wy - (b.y + b.h / 2), 2));
                if (dist < bestDist) {
                    bestDist = dist;
                    best = it;
                }
            }
        }

        if (best) {
            let anchors = ['n', 'e', 's', 'w'];
            let bAnchor = 'auto';
            let bAdist = Infinity;
            for (let a of anchors) {
                let pt = anchorPoint(best, a);
                let d = Math.sqrt(Math.pow(wx - pt.x, 2) + Math.pow(wy - pt.y, 2));
                if (d < bAdist) {
                    bAdist = d;
                    bAnchor = a;
                }
            }
            if (bAdist <= s2) {
                return {shape: best.id, anchor: bAnchor};
            }
            return {shape: best.id, anchor: 'auto'};
        }
        return {x: wx, y: wy};
    }

    _getSnapDots(wx, wy, ignoreId) {
        let zr = 1 / this.page.view.zoom;
        let s = 10 * zr;
        for (let it of this.items) {
            if (it.id === ignoreId || it.type === 'connector' || it.type === 'pen' || it.type === 'text')
                continue;
            let b = itemBounds(it, this.measure);
            if (wx >= b.x - s && wx <= b.x + b.w + s && wy >= b.y - s && wy <= b.y + b.h + s) {
                return {shapeId: it.id, points: ['n', 'e', 's', 'w'].map(a => anchorPoint(it, a))};
            }
        }
        return null;
    }

    pointerMove(sx, sy, ev) {
        let w = this.screenToWorld(sx, sy);

        if (!this._dragState) {
            if (this.tool === 'line' || this.tool === 'arrow') {
                let dots = this._getSnapDots(w.x, w.y, null);
                if (dots) {
                    this._dragState = {type: 'hover', snapDots: dots};
                    this.onChange('paint');
                } else if (this._dragState && this._dragState.type === 'hover') {
                    this._dragState = null;
                    this.onChange('paint');
                }
            }
            return;
        }

        let ds = this._dragState;

        if (ds.type === 'pan') {
            let v = this.page.view;
            v.x = ds.startVx - (sx - ds.startSx) / v.zoom;
            v.y = ds.startVy - (sy - ds.startSy) / v.zoom;
            this.onChange('view');
            this.onChange('paint');
            return;
        }

        if (!this._dragCheckpoint && ds.type !== 'marquee' && ds.type !== 'hover') {
            this.checkpoint();
            this._dragCheckpoint = true;
        }

        if (ds.type === 'marquee') {
            ds.marquee.x = w.x;
            ds.marquee.y = w.y;
            this.onChange('paint');
        } else if (ds.type === 'move') {
            let dx = w.x - ds.startWx;
            let dy = w.y - ds.startWy;
            // Snap the grabbed item, not each item, so a selection keeps its layout even
            // when it is not on the grid. Alt moves freely.
            if (this.snapToGrid && !(ev && ev.alt)) {
                dx = snap(ds.anchor.x + dx, this.gridSize) - ds.anchor.x;
                dy = snap(ds.anchor.y + dy, this.gridSize) - ds.anchor.y;
            }
            for (let t of ds.orig.concat(ds.carried)) {
                let it = this.items.find(i => i.id === t.id);
                if (it) {
                    it.x = t.x + dx;
                    it.y = t.y + dy;
                }
            }
            this.onChange('paint');
        } else if (ds.type === 'resize') {
            let it = this.items.find(i => i.id === ds.id);
            if (it) {
                let dx =
                    w.x -
                    (ds.ix === 0
                        ? ds.startBox.x
                        : ds.ix === 2
                          ? ds.startBox.x + ds.startBox.w
                          : ds.startBox.x + ds.startBox.w / 2);
                let dy =
                    w.y -
                    (ds.iy === 0
                        ? ds.startBox.y
                        : ds.iy === 2
                          ? ds.startBox.y + ds.startBox.h
                          : ds.startBox.y + ds.startBox.h / 2);
                let nx = ds.startBox.x,
                    ny = ds.startBox.y,
                    nw = ds.startBox.w,
                    nh = ds.startBox.h;

                if (ds.ix === 0) {
                    nx += dx;
                    nw -= dx;
                }
                if (ds.ix === 2) {
                    nw += dx;
                }
                if (ds.iy === 0) {
                    ny += dy;
                    nh -= dy;
                }
                if (ds.iy === 2) {
                    nh += dy;
                }

                let def = shapeDef(it.type);
                if (ev.shift || (def && def.keepAspect)) {
                    let asp = ds.startBox.w / ds.startBox.h;
                    if (nw / nh > asp) nw = nh * asp;
                    else nh = nw / asp;
                    if (ds.ix === 0) nx = ds.startBox.x + ds.startBox.w - nw;
                    if (ds.iy === 0) ny = ds.startBox.y + ds.startBox.h - nh;
                }

                if (this.snapToGrid) {
                    nx = snap(nx, this.gridSize);
                    ny = snap(ny, this.gridSize);
                    nw = snap(nw, this.gridSize);
                    nh = snap(nh, this.gridSize);
                }

                if (nw > 5 && nh > 5) {
                    it.x = nx;
                    it.y = ny;
                    it.w = nw;
                    it.h = nh;
                }
                this.onChange('paint');
            }
        } else if (ds.type === 'rotate') {
            let it = this.items.find(i => i.id === ds.id);
            if (it) {
                let a = Math.atan2(w.y - ds.cy, w.x - ds.cx);
                let da = a - ds.startA;
                let rot = ds.startRot + da;
                if (ev.shift) {
                    let deg = (rot * 180) / Math.PI;
                    deg = Math.round(deg / 15) * 15;
                    rot = (deg * Math.PI) / 180;
                }
                it.rot = rot;
                this.onChange('paint');
            }
        } else if (ds.type === 'pen') {
            ds.draft.points.push(w.x, w.y);
            ds.draftItem = ds.draft;
            this.onChange('paint');
        } else if (ds.type === 'conn') {
            ds.draft.to = this._resolveBind(w.x, w.y, ds.draft.from.shape);
            ds.draftItem = ds.draft;
            ds.snapDots = this._getSnapDots(w.x, w.y, ds.draft.from.shape);
            this.onChange('paint');
        } else if (ds.type === 'createBox') {
            let nx = Math.min(ds.startWx, w.x),
                ny = Math.min(ds.startWy, w.y);
            let nw = Math.abs(w.x - ds.startWx),
                nh = Math.abs(w.y - ds.startWy);
            if (this.snapToGrid) {
                nx = snap(nx, this.gridSize);
                ny = snap(ny, this.gridSize);
                nw = snap(nw, this.gridSize);
                nh = snap(nh, this.gridSize);
            }
            let def = shapeDef(ds.draft.type);
            if (ev.shift || (def && def.keepAspect)) {
                let asp = def && def.size ? def.size[0] / def.size[1] : 1;
                if (nw / nh > asp) nw = nh * asp;
                else nh = nw / asp;
            }
            if (nw > 5 && nh > 5) {
                ds.draft.x = nx;
                ds.draft.y = ny;
                ds.draft.w = nw;
                ds.draft.h = nh;
            }
            ds.draftItem = ds.draft;
            this.onChange('paint');
        } else if (ds.type === 'connEnd') {
            let it = this.items.find(i => i.id === ds.id);
            if (it) {
                let otherEnd = ds.end === 'from' ? it.to : it.from;
                let bind = this._resolveBind(w.x, w.y, otherEnd.shape);
                it[ds.end] = bind;
                ds.snapDots = this._getSnapDots(w.x, w.y, otherEnd.shape);
                this.onChange('paint');
            }
        }
    }

    pointerUp(sx, sy, ev) {
        if (!this._dragState) return;
        let ds = this._dragState;
        this._dragState = null;

        let shouldUpdate = false;

        if (ds.type === 'marquee') {
            let m = ds.marquee;
            let rx = Math.min(m.start.x, m.x),
                ry = Math.min(m.start.y, m.y);
            let rw = Math.abs(m.x - m.start.x),
                rh = Math.abs(m.y - m.start.y);
            let sel = [];
            for (let it of this.items) {
                let b = itemBounds(it, this.measure);
                if (b.x >= rx && b.y >= ry && b.x + b.w <= rx + rw && b.y + b.h <= ry + rh) {
                    sel.push(it.id);
                }
            }
            if (!ev.shift) this.selection = sel;
            else this.selection = [...new Set([...this.selection, ...sel])];
            this.onChange('selection');
            shouldUpdate = true;
        } else if (
            ds.type === 'move' ||
            ds.type === 'resize' ||
            ds.type === 'rotate' ||
            ds.type === 'connEnd'
        ) {
            shouldUpdate = true;
        } else if (ds.type === 'pen' || ds.type === 'conn' || ds.type === 'createBox') {
            if (ds.draft) {
                if (!this._dragCheckpoint) {
                    this.checkpoint();
                    this._dragCheckpoint = true;
                }
                normalizeItem(ds.draft);
                this.doc.pages[this.pageIndex].shapes.push(ds.draft);
                this.selection = [ds.draft.id];
                this.onChange('selection');
                shouldUpdate = true;
            }
        }

        if (shouldUpdate) {
            this._updateDoc();
        } else {
            this.onChange('paint');
        }
    }

    wheel(sx, sy, dx, dy, ev) {
        let v = this.page.view;
        if (ev.ctrl) {
            let w = this.screenToWorld(sx, sy);
            let zoomDelta = dy > 0 ? 0.9 : 1.1;
            let nZoom = Math.max(0.1, Math.min(4, v.zoom * zoomDelta));
            v.zoom = nZoom;
            v.x = w.x - sx / nZoom;
            v.y = w.y - sy / nZoom;
        } else {
            v.x += dx / v.zoom;
            v.y += dy / v.zoom;
        }
        this.onChange('view');
        this.onChange('paint');
    }

    key(name, ev) {
        let lower = name.toLowerCase();
        let isInput = ev.ctrl || ev.alt || ev.meta;
        if (lower === 'space') {
            this._spaceDown = true;
            return true;
        }
        if (lower === 'shift') return true;

        if (this.editing) return false;

        let cmd = null,
            arg = null;
        if (ev.ctrl) {
            if (lower === 'c' || lower === 'x' || lower === 'v') return false; // host handles
            if (lower === 'a') cmd = 'selectAll';
            if (lower === 'd') cmd = 'duplicate';
            if (lower === 'z') {
                if (ev.shift) cmd = 'redo';
                else cmd = 'undo';
            }
            if (lower === 'y') cmd = 'redo';
            if (lower === 'g') {
                if (ev.shift) cmd = 'ungroup';
                else cmd = 'group';
            }
            if (lower === ']') {
                if (ev.shift) cmd = 'front';
                else cmd = 'forward';
            }
            if (lower === '[') {
                if (ev.shift) cmd = 'back';
                else cmd = 'backward';
            }
            if (lower === 'l') cmd = 'toggleLock';
            if (lower === '=') cmd = 'zoomIn';
            if (lower === '-') cmd = 'zoomOut';
            if (lower === '0') cmd = 'zoomReset';
            if (lower === '1') cmd = 'zoomFit';
        } else {
            if (lower === 'v') (cmd = 'setTool'), (arg = 'select');
            if (lower === 'h') (cmd = 'setTool'), (arg = 'hand');
            if (lower === 'p') (cmd = 'setTool'), (arg = 'pen');
            if (lower === 'l') (cmd = 'setTool'), (arg = 'line');
            if (lower === 'a') (cmd = 'setTool'), (arg = 'arrow');
            if (lower === 't') (cmd = 'setTool'), (arg = 'text');
            if (lower === 'e') (cmd = 'setTool'), (arg = 'eraser');
            if (lower === 'r') (cmd = 'setTool'), (arg = 'rect');
            if (lower === 'o') (cmd = 'setTool'), (arg = 'ellipse');
            if (lower === 'd') (cmd = 'setTool'), (arg = 'diamond');
            if (lower === 'b') (cmd = 'setTool'), (arg = 'db');
            if (lower === 'n') (cmd = 'setTool'), (arg = 'note');
            if (lower === 'f') (cmd = 'setTool'), (arg = 'frame');
            if (lower === 'g') {
                this.snapToGrid = !this.snapToGrid;
                return true;
            }
            if (lower === '?') {
                this.showShortcuts = !this.showShortcuts;
                this.onChange('status');
                return true;
            }
            if (lower === 'delete' || lower === 'backspace') cmd = 'delete';
            if (lower === 'escape') cmd = 'deselect';
            if (lower === 'enter' || lower === 'f2') cmd = 'edit';
            if (
                ['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'up', 'down', 'left', 'right'].includes(
                    lower
                )
            ) {
                cmd = 'nudge';
                let d = ev.shift ? 10 : 1;
                arg = {dx: 0, dy: 0};
                if (lower.includes('up')) arg.dy = -d;
                if (lower.includes('down')) arg.dy = d;
                if (lower.includes('left')) arg.dx = -d;
                if (lower.includes('right')) arg.dx = d;
            }
        }

        if (cmd) {
            this.command(cmd, arg);
            return true;
        }
        return false;
    }

    keyUp(name) {
        if (name.toLowerCase() === 'space') {
            this._spaceDown = false;
        }
    }

    _freeConnectors(shapeId) {
        let itemsById = this._itemsById();
        for (let it of this.items) {
            if (it.type === 'connector') {
                if (it.from && it.from.shape === shapeId) {
                    let ends = resolveEnds(it, itemsById);
                    it.from = {x: ends.x1, y: ends.y1};
                }
                if (it.to && it.to.shape === shapeId) {
                    let ends = resolveEnds(it, itemsById);
                    it.to = {x: ends.x2, y: ends.y2};
                }
            }
        }
    }

    command(name, arg) {
        if (name === 'undo') {
            let d = this.history.undo(this.doc);
            if (d) this._restore(d);
        } else if (name === 'redo') {
            let d = this.history.redo(this.doc);
            if (d) this._restore(d);
        } else if (name === 'clear') {
            this.checkpoint();
            this.doc.pages[this.pageIndex].shapes = [];
            this.selection = [];
            this._updateDoc();
        } else if (name === 'selectAll') {
            this.selection = this.items.map(i => i.id);
            this.onChange('selection');
            this.onChange('paint');
        } else if (name === 'deselect') {
            this.selection = [];
            this.onChange('selection');
            this.onChange('paint');
        } else if (name === 'delete') {
            if (this.selection.length === 0) return;
            this.checkpoint();
            let sel = this.selection;
            let keeping = this.items.filter(i => i.locked || !sel.includes(i.id));
            sel.forEach(id => {
                let it = this.items.find(x => x.id === id);
                if (it && !it.locked) this._freeConnectors(id);
            });
            this.doc.pages[this.pageIndex].shapes = keeping;
            this.selection = [];
            this._updateDoc();
        } else if (name === 'duplicate') {
            if (this.selection.length === 0) return;
            this.checkpoint();
            let newIds = {},
                toAdd = [];
            let sels = this.items.filter(i => this.selection.includes(i.id));
            for (let it of sels) {
                let c = JSON.parse(JSON.stringify(it));
                c.id = newId();
                newIds[it.id] = c.id;
                if (c.x !== undefined) c.x += 16;
                if (c.y !== undefined) c.y += 16;
                toAdd.push(c);
            }
            for (let it of toAdd) {
                if (it.type === 'connector') {
                    if (it.from.shape && newIds[it.from.shape]) it.from.shape = newIds[it.from.shape];
                    if (it.to.shape && newIds[it.to.shape]) it.to.shape = newIds[it.to.shape];
                }
            }
            this.doc.pages[this.pageIndex].shapes.push(...toAdd);
            this.selection = toAdd.map(i => i.id);
            this._updateDoc();
        } else if (name === 'copy' || name === 'cut') {
            let sels = this.items.filter(i => this.selection.includes(i.id));
            if (sels.length > 0) {
                let json = JSON.stringify({drawpad: 2, items: sels});
                this.clipboard = json;
                if (name === 'cut') this.command('delete');
                return json;
            }
            return null;
        } else if (name === 'paste') {
            let txt = arg || this.clipboard;
            if (!txt) return;
            this.checkpoint();
            try {
                let data = JSON.parse(txt);
                if (data.drawpad === 2 && data.items) {
                    let newIds = {},
                        toAdd = [];
                    for (let it of data.items) {
                        let c = JSON.parse(JSON.stringify(it));
                        c.id = newId();
                        newIds[it.id] = c.id;
                        if (c.x !== undefined) c.x += 16;
                        if (c.y !== undefined) c.y += 16;
                        toAdd.push(c);
                    }
                    for (let it of toAdd) {
                        if (it.type === 'connector') {
                            if (it.from.shape && newIds[it.from.shape]) it.from.shape = newIds[it.from.shape];
                            if (it.to.shape && newIds[it.to.shape]) it.to.shape = newIds[it.to.shape];
                        }
                    }
                    this.doc.pages[this.pageIndex].shapes.push(...toAdd);
                    this.selection = toAdd.map(i => i.id);
                } else {
                    throw new Error('Not drawpad json');
                }
            } catch (e) {
                let draft = {
                    type: 'text',
                    id: newId(),
                    text: txt,
                    x: this.page.view.x + this.viewW / 2 / this.page.view.zoom,
                    y: this.page.view.y + this.viewH / 2 / this.page.view.zoom,
                    w: 200,
                    h: 50,
                    style: Object.assign({}, this.style),
                };
                normalizeItem(draft);
                this.doc.pages[this.pageIndex].shapes.push(draft);
                this.selection = [draft.id];
            }
            this._updateDoc();
        } else if (name === 'group') {
            let sels = this.items.filter(i => this.selection.includes(i.id) && !i.locked);
            if (sels.length > 1) {
                this.checkpoint();
                let gid = newId();
                for (let it of sels) it.group = gid;
                this._updateDoc();
            }
        } else if (name === 'ungroup') {
            let sels = this.items.filter(i => this.selection.includes(i.id) && !i.locked && i.group);
            if (sels.length > 0) {
                this.checkpoint();
                for (let it of sels) it.group = null;
                this._updateDoc();
            }
        } else if (['front', 'back', 'forward', 'backward'].includes(name)) {
            if (this.selection.length === 0) return;
            this.checkpoint();
            let list = this.items;
            let sel = list.filter(i => this.selection.includes(i.id));
            let unsel = list.filter(i => !this.selection.includes(i.id));
            if (name === 'front') this.doc.pages[this.pageIndex].shapes = [...unsel, ...sel];
            if (name === 'back') this.doc.pages[this.pageIndex].shapes = [...sel, ...unsel];
            if (name === 'forward' || name === 'backward') {
                for (let i of this.selection) {
                    let idx = list.findIndex(x => x.id === i);
                    if (idx >= 0) {
                        let it = list.splice(idx, 1)[0];
                        let nIdx = name === 'forward' ? idx + 1 : idx - 1;
                        nIdx = Math.max(0, Math.min(list.length, nIdx));
                        list.splice(nIdx, 0, it);
                    }
                }
                this.doc.pages[this.pageIndex].shapes = list;
            }
            this._updateDoc();
        } else if (name === 'align') {
            let sels = this.items.filter(
                i => this.selection.includes(i.id) && !i.locked && i.type !== 'pen' && i.type !== 'connector'
            );
            if (sels.length > 1) {
                this.checkpoint();
                let b = sels.map(i => itemBounds(i, this.measure));
                let minX = Math.min(...b.map(x => x.x)),
                    maxX = Math.max(...b.map(x => x.x + x.w));
                let minY = Math.min(...b.map(x => x.y)),
                    maxY = Math.max(...b.map(x => x.y + x.h));
                for (let i = 0; i < sels.length; i++) {
                    let it = sels[i],
                        ib = b[i];
                    if (arg === 'left') it.x -= ib.x - minX;
                    if (arg === 'right') it.x += maxX - (ib.x + ib.w);
                    if (arg === 'hcenter') it.x += (minX + maxX) / 2 - (ib.x + ib.w / 2);
                    if (arg === 'top') it.y -= ib.y - minY;
                    if (arg === 'bottom') it.y += maxY - (ib.y + ib.h);
                    if (arg === 'vcenter') it.y += (minY + maxY) / 2 - (ib.y + ib.h / 2);
                }
                this._updateDoc();
            }
        } else if (name === 'distribute') {
            let sels = this.items.filter(
                i => this.selection.includes(i.id) && !i.locked && i.type !== 'pen' && i.type !== 'connector'
            );
            if (sels.length > 2) {
                this.checkpoint();
                if (arg === 'h') {
                    sels.sort((a, b) => itemBounds(a, this.measure).x - itemBounds(b, this.measure).x);
                    let bs = sels.map(i => itemBounds(i, this.measure));
                    let span = bs[bs.length - 1].x - bs[0].x;
                    let step = span / (sels.length - 1);
                    for (let i = 1; i < sels.length - 1; i++)
                        sels[i].x = bs[0].x + step * i - (bs[i].x - sels[i].x);
                } else if (arg === 'v') {
                    sels.sort((a, b) => itemBounds(a, this.measure).y - itemBounds(b, this.measure).y);
                    let bs = sels.map(i => itemBounds(i, this.measure));
                    let span = bs[bs.length - 1].y - bs[0].y;
                    let step = span / (sels.length - 1);
                    for (let i = 1; i < sels.length - 1; i++)
                        sels[i].y = bs[0].y + step * i - (bs[i].y - sels[i].y);
                }
                this._updateDoc();
            }
        } else if (name === 'lock' || name === 'unlock' || name === 'toggleLock') {
            if (this.selection.length > 0) {
                this.checkpoint();
                for (let id of this.selection) {
                    let it = this.items.find(i => i.id === id);
                    if (it) {
                        if (name === 'lock') it.locked = true;
                        else if (name === 'unlock') it.locked = false;
                        else it.locked = !it.locked;
                    }
                }
                this._updateDoc();
            }
        } else if (name === 'rotate') {
            if (this.selection.length > 0) {
                this.checkpoint();
                for (let id of this.selection) {
                    let it = this.items.find(i => i.id === id);
                    if (it && !it.locked) {
                        it.rot = (it.rot || 0) + (arg * Math.PI) / 180;
                    }
                }
                this._updateDoc();
            }
        } else if (name === 'nudge') {
            if (this.selection.length > 0) {
                this.checkpoint();
                for (let id of this.selection) {
                    let it = this.items.find(i => i.id === id);
                    if (it && !it.locked) {
                        if (it.x !== undefined) it.x += arg.dx;
                        if (it.y !== undefined) it.y += arg.dy;
                    }
                }
                this._updateDoc();
            }
        } else if (name === 'setTool') {
            this.tool = arg;
            this.onChange('tool');
        } else if (name === 'setStyle') {
            this.style = Object.assign({}, this.style, arg);
            if (this.selection.length > 0) {
                this.checkpoint();
                for (let id of this.selection) {
                    let it = this.items.find(i => i.id === id);
                    if (it && !it.locked) it.style = Object.assign({}, it.style, arg);
                }
                this._updateDoc();
            }
        } else if (name === 'setConnector') {
            if (arg.route) this.style.route = arg.route;
            if (arg.startHead) this.style.startHead = arg.startHead;
            if (arg.endHead) this.style.endHead = arg.endHead;
            if (this.selection.length > 0) {
                this.checkpoint();
                for (let id of this.selection) {
                    let it = this.items.find(i => i.id === id);
                    if (it && it.type === 'connector' && !it.locked) {
                        if (arg.route) it.route = arg.route;
                        if (arg.startHead) it.startHead = arg.startHead;
                        if (arg.endHead) it.endHead = arg.endHead;
                    }
                }
                this._updateDoc();
            }
        } else if (name === 'zoomIn') {
            this.page.view.zoom = Math.min(4, this.page.view.zoom * 1.25);
            this.onChange('view');
            this.onChange('paint');
        } else if (name === 'zoomOut') {
            this.page.view.zoom = Math.max(0.1, this.page.view.zoom / 1.25);
            this.onChange('view');
            this.onChange('paint');
        } else if (name === 'zoomReset') {
            this.page.view.zoom = 1;
            this.onChange('view');
            this.onChange('paint');
        } else if (name === 'zoomFit') {
            // Before the host has sized the canvas there is nothing to fit to: fit once it has.
            if (!(this.viewW > 60 && this.viewH > 60)) {
                this._fitPending = true;
                return;
            }
            let sels = this.items.filter(i => this.selection.includes(i.id));
            let targets = sels.length > 0 ? sels : this.items;
            if (targets.length > 0) {
                let byId = this._itemsById();
                let bs = targets.map(i => itemBounds(i, this.measure, byId));
                let minX = Math.min(...bs.map(b => b.x)),
                    maxX = Math.max(...bs.map(b => b.x + b.w));
                let minY = Math.min(...bs.map(b => b.y)),
                    maxY = Math.max(...bs.map(b => b.y + b.h));
                let w = maxX - minX,
                    h = maxY - minY;
                let zx = (this.viewW - 40) / w,
                    zy = (this.viewH - 40) / h;
                let z = Math.min(4, Math.max(0.1, Math.min(zx, zy)));
                this.page.view.zoom = z;
                this.page.view.x = minX - (this.viewW / z - w) / 2;
                this.page.view.y = minY - (this.viewH / z - h) / 2;
                this.onChange('view');
                this.onChange('paint');
            }
        } else if (name === 'addPage') {
            this.checkpoint();
            this.doc.pages.push({id: newId(), name: arg || 'Page', shapes: [], view: {x: 0, y: 0, zoom: 1}});
            this.pageIndex = this.doc.pages.length - 1;
            this.selection = [];
            this.onChange('doc');
            this.onChange('view');
            this.onChange('paint');
        } else if (name === 'renamePage') {
            if (this.doc.pages[arg.index]) {
                this.checkpoint();
                this.doc.pages[arg.index].name = arg.name;
                this._updateDoc();
            }
        } else if (name === 'deletePage') {
            if (this.doc.pages.length > 1 && this.doc.pages[arg]) {
                this.checkpoint();
                this.doc.pages.splice(arg, 1);
                if (this.pageIndex >= this.doc.pages.length) this.pageIndex = this.doc.pages.length - 1;
                this.selection = [];
                this.onChange('doc');
                this.onChange('view');
                this.onChange('paint');
            }
        } else if (name === 'switchPage') {
            if (this.doc.pages[arg]) {
                this.pageIndex = arg;
                this.selection = [];
                this.onChange('doc');
                this.onChange('view');
                this.onChange('paint');
            }
        } else if (name === 'movePage') {
            if (this.doc.pages[arg.from] && arg.to >= 0 && arg.to < this.doc.pages.length) {
                this.checkpoint();
                let p = this.doc.pages.splice(arg.from, 1)[0];
                this.doc.pages.splice(arg.to, 0, p);
                if (this.pageIndex === arg.from) this.pageIndex = arg.to;
                else if (this.pageIndex > arg.from && this.pageIndex <= arg.to) this.pageIndex--;
                else if (this.pageIndex < arg.from && this.pageIndex >= arg.to) this.pageIndex++;
                this._updateDoc();
            }
        } else if (name === 'applyTemplate') {
            let t = TEMPLATES.find(x => x.id === arg);
            if (t) {
                this.checkpoint();
                let items = t.build(newId);
                let cx = this.page.view.x + this.viewW / 2 / this.page.view.zoom;
                let cy = this.page.view.y + this.viewH / 2 / this.page.view.zoom;
                for (let it of items) {
                    normalizeItem(it);
                    if (it.x !== undefined) it.x += cx;
                    if (it.y !== undefined) it.y += cy;
                    if (it.type === 'connector' && it.routePoints) {
                        for (let pt of it.routePoints) {
                            pt.x += cx;
                            pt.y += cy;
                        }
                    }
                }
                this.doc.pages[this.pageIndex].shapes.push(...items);
                this.selection = items.map(i => i.id);
                this._updateDoc();
            }
        } else if (name === 'insertImage') {
            this.checkpoint();
            let w = arg.w,
                h = arg.h;
            if (w > 480) {
                h = h * (480 / w);
                w = 480;
            }
            let cx = this.page.view.x + this.viewW / 2 / this.page.view.zoom;
            let cy = this.page.view.y + this.viewH / 2 / this.page.view.zoom;
            let draft = {
                type: 'image',
                id: newId(),
                src: arg.src,
                x: cx - w / 2,
                y: cy - h / 2,
                w,
                h,
                style: Object.assign({}, this.style),
            };
            normalizeItem(draft);
            this.doc.pages[this.pageIndex].shapes.push(draft);
            this.selection = [draft.id];
            this._updateDoc();
        } else if (name === 'importMermaid') {
            let res = parseMermaid(arg, newId);
            if (res.items && res.items.length > 0) {
                this.checkpoint();
                for (let it of res.items) normalizeItem(it);
                this.doc.pages[this.pageIndex].shapes.push(...res.items);
                this.selection = res.items.map(i => i.id);
                this.command('zoomFit');
                this._updateDoc();
            }
            return {ok: !!(res.items && res.items.length > 0), error: res.error};
        } else if (name === 'exportMermaid') {
            return toMermaid(this.items);
        } else if (name === 'exportSVG') {
            let {ops, bounds} = exportOps(this.doc, this.pageIndex, {
                selectionIds: arg.selectionOnly ? this.selection : null,
                transparent: arg.transparent,
                theme: arg.theme || DEFAULT_THEME,
                measure: this.measure,
            });
            return toSVG({ops, bounds});
        } else if (name === 'exportOps') {
            return exportOps(this.doc, this.pageIndex, {
                selectionIds: arg.selectionOnly ? this.selection : null,
                transparent: arg.transparent,
                theme: arg.theme || DEFAULT_THEME,
                measure: this.measure,
            });
        } else if (name === 'edit') {
            if (this.selection.length === 1) {
                let it = this.items.find(i => i.id === this.selection[0]);
                if (it && !it.locked) {
                    let b = itemBounds(it, this.measure);
                    let sp = this.worldToScreen(b.x, b.y);
                    let wp = this.page.view.zoom;
                    this.editing = {
                        id: it.id,
                        text: it.text || '',
                        rect: {x: sp.x, y: sp.y, w: b.w * wp, h: b.h * wp},
                        fontSize: it.style.fontSize || 14,
                        bold: !!it.style.bold,
                        align: it.style.align || 'center',
                        multiline: true,
                    };
                    this.onChange('edit');
                }
            }
        } else if (name === 'cancelText') {
            this.editing = null;
            this.onChange('edit');
        } else if (name === 'commitText') {
            if (this.editing) {
                let it = this.items.find(i => i.id === this.editing.id);
                if (it) {
                    this.checkpoint();
                    it.text = arg;
                    if (it.type === 'text' && !it.text) {
                        this.command('delete');
                    }
                    this._updateDoc();
                }
                this.editing = null;
                this.onChange('edit');
            }
        }
    }
}
