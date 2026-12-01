import {shapeDef} from './shapes.mjs';
import {itemBounds, rotatePath, transformPath, flattenPath} from './geometry.mjs';
import {resolveEnds, routePoints, connectorPath, arrowHead, labelPoint} from './connectors.mjs';
import {roughen, rng} from './sketch.mjs';

export function wrapText(text, maxWidth, size, bold, measure) {
    if (!text) return [];
    let lines = [];
    for (let para of text.split('\n')) {
        if (!para) {
            lines.push('');
            continue;
        }
        let words = para.split(' ');
        let line = '';
        for (let word of words) {
            let testLine = line + (line ? ' ' : '') + word;
            if (line && measure(testLine, size, bold) > maxWidth) {
                lines.push(line);
                line = word;
            } else {
                line = testLine;
            }
        }
        lines.push(line);
    }
    return lines;
}

function parseColor(c, theme, alpha = 1) {
    if (c === 'ink') return [...theme.ink.slice(0, 3), alpha];
    if (c === 'paper') return [...theme.paper.slice(0, 3), alpha];
    if (c === 'accent') return [...theme.accent.slice(0, 3), alpha];
    if (c && c.startsWith('#')) {
        let r = parseInt(c.slice(1, 3), 16) / 255;
        let g = parseInt(c.slice(3, 5), 16) / 255;
        let b = parseInt(c.slice(5, 7), 16) / 255;
        return [r, g, b, alpha];
    }
    return [0, 0, 0, alpha];
}

function resolveStyle(style, theme) {
    let op = style.opacity ?? 1;
    let strokeColor = parseColor(style.stroke || 'ink', theme, op);
    let fill = null;
    let txtColor = strokeColor;
    if (style.fill === 'solid') {
        fill = {color: parseColor(style.fillColor || style.stroke || 'ink', theme, op)};
        txtColor = parseColor(style.fillColor ? '#1f2937' : 'paper', theme, op);
    } else if (style.fill === 'tint') {
        fill = {color: parseColor(style.fillColor || style.stroke || 'ink', theme, op * 0.16)};
        txtColor = strokeColor;
    } else if (style.fillColor) {
        fill = {color: parseColor(style.fillColor, theme, op)};
        txtColor = parseColor('#1f2937', theme, op);
    }
    let dash = null;
    let w = style.width || 2;
    if (style.dash === 'dashed') dash = [w * 4, w * 4];
    if (style.dash === 'dotted') dash = [w, w * 2];

    return {
        stroke: {color: strokeColor, width: w, dash, cap: 'round', join: 'round'},
        fill,
        txtColor,
    };
}

function addPathOp(ops, path, stroke, fill, sketchy, seed) {
    if (!path || path.length === 0) return;
    if (sketchy) {
        let rpaths = roughen(path, seed, 1.2);
        if (fill) ops.push({op: 'path', d: path, stroke: null, fill});
        ops.push({op: 'path', d: rpaths[0], stroke, fill: null});
        ops.push({op: 'path', d: rpaths[1], stroke, fill: null});
    } else {
        ops.push({op: 'path', d: path, stroke, fill});
    }
}

function itemOps(item, opts, itemsById, linesToJump) {
    let ops = [];
    let style = item.style || {};
    let resolved = resolveStyle(style, opts.theme);
    let seed = item.id;
    let isSketchy = style.sketchy;

    if (item.type === 'pen') {
        let d = [];
        let pts = item.points;
        if (pts && pts.length >= 2) {
            d.push(['M', pts[0], pts[1]]);
            for (let i = 2; i < pts.length; i += 2) d.push(['L', pts[i], pts[i + 1]]);
        }
        addPathOp(ops, d, resolved.stroke, null, isSketchy, seed);
    } else if (item.type === 'image') {
        ops.push({
            op: 'image',
            src: item.src,
            x: item.x,
            y: item.y,
            w: item.w,
            h: item.h,
            rot: item.rot || 0,
        });
    } else if (item.type === 'connector') {
        let ends = resolveEnds(item, itemsById);
        let pts = routePoints(item, ends);
        if (item.route !== 'curved' && opts.recordJumps) {
            opts.recordJumps.push(pts);
        }
        let d = connectorPath(item, itemsById, linesToJump);
        addPathOp(ops, d, resolved.stroke, null, isSketchy, seed);

        let w = resolved.stroke.width;
        let flatPath = flattenPath(d)[0];
        let routeLen = flatPath ? flatPath.length : 0;
        if (routeLen >= 4 && item.startHead && item.startHead !== 'none') {
            let dx = flatPath[2] - flatPath[0],
                dy = flatPath[3] - flatPath[1];
            let ang = Math.atan2(dy, dx) + Math.PI;
            let h1 = arrowHead(item.startHead, flatPath[0], flatPath[1], ang, w);
            if (h1)
                addPathOp(
                    ops,
                    h1.path,
                    resolved.stroke,
                    h1.filled ? {color: resolved.stroke.color} : null,
                    isSketchy,
                    seed + 'h1'
                );
        }
        if (routeLen >= 4 && item.endHead && item.endHead !== 'none') {
            let n = routeLen;
            let dx = flatPath[n - 2] - flatPath[n - 4],
                dy = flatPath[n - 1] - flatPath[n - 3];
            let ang = Math.atan2(dy, dx);
            let h2 = arrowHead(item.endHead, flatPath[n - 2], flatPath[n - 1], ang, w);
            if (h2)
                addPathOp(
                    ops,
                    h2.path,
                    resolved.stroke,
                    h2.filled ? {color: resolved.stroke.color} : null,
                    isSketchy,
                    seed + 'h2'
                );
        }
        if (item.text) {
            let lp = labelPoint(item, d);
            let size = style.fontSize || 14;
            let lines = wrapText(item.text, 200, size, style.bold, opts.measure);
            let lh = size * 1.2;
            let tw = 0;
            for (let l of lines) tw = Math.max(tw, opts.measure(l, size, style.bold));
            let th = lines.length * lh;
            let paper = parseColor('paper', opts.theme, style.opacity ?? 1);
            let bgPath = [
                ['M', lp.x - tw / 2 - 4, lp.y - th / 2 - 2],
                ['L', lp.x + tw / 2 + 4, lp.y - th / 2 - 2],
                ['L', lp.x + tw / 2 + 4, lp.y + th / 2 + 2],
                ['L', lp.x - tw / 2 - 4, lp.y + th / 2 + 2],
                ['Z'],
            ];
            ops.push({op: 'path', d: bgPath, stroke: null, fill: {color: paper}});
            ops.push({
                op: 'text',
                x: lp.x - tw / 2,
                y: lp.y - th / 2,
                w: tw,
                lines,
                size,
                bold: !!style.bold,
                align: 'center',
                color: resolved.txtColor,
                lineHeight: lh,
                rot: 0,
                cx: lp.x,
                cy: lp.y,
            });
        }
    } else if (item.type === 'text') {
        let size = style.fontSize || 14;
        let lines = wrapText(item.text, item.w, size, style.bold, opts.measure);
        let lh = size * 1.2;
        let cx = item.x + item.w / 2,
            cy = item.y + item.h / 2;
        ops.push({
            op: 'text',
            x: item.x,
            y: item.y,
            w: item.w,
            lines,
            size,
            bold: !!style.bold,
            align: style.align || 'left',
            color: resolved.txtColor,
            lineHeight: lh,
            rot: item.rot || 0,
            cx,
            cy,
        });
    } else {
        let def = shapeDef(item.type);
        if (def) {
            let cx = item.x + item.w / 2,
                cy = item.y + item.h / 2;
            let outline = def.outline(item.w, item.h, style);
            let rot = item.rot || 0;
            let txOut = outline.map(s => {
                let n = [s[0]];
                for (let i = 1; i < s.length; i += 2) {
                    let rx = s[i] + item.x - cx,
                        ry = s[i + 1] + item.y - cy;
                    let nx = rx * Math.cos(rot) - ry * Math.sin(rot) + cx;
                    let ny = rx * Math.sin(rot) + ry * Math.cos(rot) + cy;
                    n.push(nx, ny);
                }
                return n;
            });
            addPathOp(ops, txOut, resolved.stroke, resolved.fill, isSketchy, seed);

            if (def.details) {
                let details = def.details(item.w, item.h, style, item, opts.measure);
                for (let i = 0; i < details.length; i++) {
                    let dPath = details[i];
                    let txD = dPath.map(s => {
                        let n = [s[0]];
                        for (let j = 1; j < s.length; j += 2) {
                            let rx = s[j] + item.x - cx,
                                ry = s[j + 1] + item.y - cy;
                            let nx = rx * Math.cos(rot) - ry * Math.sin(rot) + cx;
                            let ny = rx * Math.sin(rot) + ry * Math.cos(rot) + cy;
                            n.push(nx, ny);
                        }
                        return n;
                    });
                    addPathOp(ops, txD, resolved.stroke, null, isSketchy, seed + 'd' + i);
                }
            }

            if (item.text) {
                let size = style.fontSize || 14;
                let tbox = def.textBox
                    ? def.textBox(item.w, item.h, style, item, opts.measure)
                    : {x: 0, y: 0, w: item.w, h: item.h};
                let pad = 4;
                let tw = tbox.w - pad * 2;
                let lines = wrapText(item.text, tw, size, style.bold, opts.measure);
                let lh = size * 1.2;
                let th = lines.length * lh;
                let align = style.align || 'center';
                let valign = def.textValign || 'middle';
                let tx = item.x + tbox.x + pad;
                let ty = item.y + tbox.y + (tbox.h - th) / 2;
                if (valign === 'top') ty = item.y + tbox.y + pad;
                if (valign === 'below') ty = item.y + item.h + pad;

                let tcx = item.x + tbox.x + tbox.w / 2;
                let tcy = item.y + tbox.y + tbox.h / 2;
                let drx = tcx - cx,
                    dry = tcy - cy;
                let ntcx = drx * Math.cos(rot) - dry * Math.sin(rot) + cx;
                let ntcy = drx * Math.sin(rot) + dry * Math.cos(rot) + cy;

                ops.push({
                    op: 'text',
                    x: tx,
                    y: ty,
                    w: tw,
                    lines,
                    size,
                    bold: !!style.bold,
                    align,
                    color: resolved.txtColor,
                    lineHeight: lh,
                    rot,
                    cx: ntcx,
                    cy: ntcy,
                });
            }
        }
    }
    return ops;
}

// World distance between the grid dots that are drawn. Zoomed out, every 2nd, 4th...
// dot is used so dots stay at least 12 px apart on screen; at 10% zoom the full grid
// would be hundreds of thousands of dots per repaint. Hosts that draw the grid
// themselves (on a separate layer) use this too.
export function gridSpacing(gridSize, zoom) {
    let size = gridSize;
    while (size * zoom < 12) size *= 2;
    return size;
}

export function renderPage(doc, pageIndex, opts) {
    let page = doc.pages[pageIndex];
    if (!page) return [];
    let items = page.shapes || [];
    let ops = [];

    if (opts.grid && opts.viewport) {
        let size = gridSpacing(opts.gridSize || 16, opts.zoom);
        let vp = opts.viewport;
        let d = [];
        let r = 1 / opts.zoom;
        let minX = Math.floor(vp.x / size) * size;
        let minY = Math.floor(vp.y / size) * size;
        for (let x = minX; x <= vp.x + vp.w; x += size) {
            for (let y = minY; y <= vp.y + vp.h; y += size) {
                d.push(
                    ['M', x - r, y - r],
                    ['L', x + r, y - r],
                    ['L', x + r, y + r],
                    ['L', x - r, y + r],
                    ['Z']
                );
            }
        }
        if (d.length > 0) {
            let color = parseColor('ink', opts.theme, 0.1);
            ops.push({op: 'path', d, stroke: null, fill: {color}});
        }
    }

    let itemsById = {};
    for (let it of items) itemsById[it.id] = it;

    let linesToJump = [];
    opts.recordJumps = linesToJump;

    for (let it of items) {
        let opList = itemOps(it, opts, itemsById, linesToJump);
        for (let o of opList) ops.push(o);
    }
    delete opts.recordJumps;

    if (opts.overlays) {
        let ov = opts.overlays;
        let zr = 1 / (opts.zoom || 1);
        let accent = parseColor('accent', opts.theme, 1);
        let selStroke = {color: accent, width: 1.5 * zr, dash: [4 * zr, 4 * zr], cap: 'round', join: 'round'};

        if (ov.draftItem) {
            let draftOps = itemOps(ov.draftItem, opts, itemsById, linesToJump);
            for (let o of draftOps) ops.push(o);
        }

        for (let id of ov.selection || []) {
            let it = itemsById[id];
            if (it && it.type !== 'connector') {
                let b = itemBounds(it, opts.measure);
                let d = [
                    ['M', b.x, b.y],
                    ['L', b.x + b.w, b.y],
                    ['L', b.x + b.w, b.y + b.h],
                    ['L', b.x, b.y + b.h],
                    ['Z'],
                ];
                ops.push({op: 'path', d, stroke: selStroke, fill: null});
                if (ov.locked && ov.locked.includes(id)) {
                    let lx = b.x + b.w - 8 * zr,
                        ly = b.y + 8 * zr;
                    let ld = [
                        ['M', lx - 4 * zr, ly],
                        ['L', lx + 4 * zr, ly],
                        ['L', lx + 4 * zr, ly + 6 * zr],
                        ['L', lx - 4 * zr, ly + 6 * zr],
                        ['Z'],
                    ];
                    ops.push({op: 'path', d: ld, stroke: selStroke, fill: {color: accent}});
                }
            }
        }

        if (ov.activeBox) {
            let it = itemsById[ov.activeBox];
            if (it) {
                let b = itemBounds(it, opts.measure);
                let handles = [
                    {x: b.x, y: b.y},
                    {x: b.x + b.w / 2, y: b.y},
                    {x: b.x + b.w, y: b.y},
                    {x: b.x + b.w, y: b.y + b.h / 2},
                    {x: b.x + b.w, y: b.y + b.h},
                    {x: b.x + b.w / 2, y: b.y + b.h},
                    {x: b.x, y: b.y + b.h},
                    {x: b.x, y: b.y + b.h / 2},
                ];
                let s = 4 * zr;
                let fill = {color: parseColor('paper', opts.theme, 1)};
                for (let pt of handles) {
                    let hd = [
                        ['M', pt.x - s, pt.y - s],
                        ['L', pt.x + s, pt.y - s],
                        ['L', pt.x + s, pt.y + s],
                        ['L', pt.x - s, pt.y + s],
                        ['Z'],
                    ];
                    ops.push({
                        op: 'path',
                        d: hd,
                        stroke: {color: accent, width: 1.5 * zr, dash: null, cap: 'round', join: 'round'},
                        fill,
                    });
                }
                let rotPt = {x: b.x + b.w / 2, y: b.y - 20 * zr};
                let rd = [
                    ['M', rotPt.x - s, rotPt.y - s],
                    ['L', rotPt.x + s, rotPt.y - s],
                    ['L', rotPt.x + s, rotPt.y + s],
                    ['L', rotPt.x - s, rotPt.y + s],
                    ['Z'],
                ];
                ops.push({
                    op: 'path',
                    d: [
                        ['M', b.x + b.w / 2, b.y],
                        ['L', rotPt.x, rotPt.y],
                    ],
                    stroke: selStroke,
                    fill: null,
                });
                ops.push({
                    op: 'path',
                    d: rd,
                    stroke: {color: accent, width: 1.5 * zr, dash: null, cap: 'round', join: 'round'},
                    fill: {color: accent},
                });
            }
        }

        if (ov.activeConnector) {
            let it = itemsById[ov.activeConnector];
            if (it) {
                let ends = resolveEnds(it, itemsById);
                let s = 4 * zr;
                let fill = {color: parseColor('paper', opts.theme, 1)};
                for (let pt of [
                    {x: ends.x1, y: ends.y1},
                    {x: ends.x2, y: ends.y2},
                ]) {
                    let hd = [
                        ['M', pt.x - s, pt.y - s],
                        ['L', pt.x + s, pt.y - s],
                        ['L', pt.x + s, pt.y + s],
                        ['L', pt.x - s, pt.y + s],
                        ['Z'],
                    ];
                    ops.push({
                        op: 'path',
                        d: hd,
                        stroke: {color: accent, width: 1.5 * zr, dash: null, cap: 'round', join: 'round'},
                        fill,
                    });
                }
            }
        }

        if (ov.snapDots && ov.snapDots.points) {
            let s = 3 * zr;
            for (let pt of ov.snapDots.points) {
                let d = [
                    ['M', pt.x - s, pt.y - s],
                    ['L', pt.x + s, pt.y - s],
                    ['L', pt.x + s, pt.y + s],
                    ['L', pt.x - s, pt.y + s],
                    ['Z'],
                ];
                ops.push({op: 'path', d, stroke: null, fill: {color: accent}});
            }
        }

        if (ov.marquee) {
            let m = ov.marquee;
            let d = [
                ['M', m.x, m.y],
                ['L', m.x + m.w, m.y],
                ['L', m.x + m.w, m.y + m.h],
                ['L', m.x, m.y + m.h],
                ['Z'],
            ];
            let fill = parseColor('accent', opts.theme, 0.1);
            ops.push({op: 'path', d, stroke: selStroke, fill: {color: fill}});
        }
    }

    return ops;
}

export function exportOps(doc, pageIndex, opts) {
    let page = doc.pages[pageIndex];
    if (!page) return {ops: [], bounds: {x: 0, y: 0, w: 0, h: 0}};
    let items = page.shapes || [];
    if (opts.selectionIds) {
        items = items.filter(it => opts.selectionIds.includes(it.id));
    }

    if (items.length === 0) return {ops: [], bounds: {x: 0, y: 0, w: 0, h: 0}};

    let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity;
    for (let it of items) {
        let b = itemBounds(it, opts.measure);
        minX = Math.min(minX, b.x);
        minY = Math.min(minY, b.y);
        maxX = Math.max(maxX, b.x + b.w);
        maxY = Math.max(maxY, b.y + b.h);
    }

    let pad = opts.padding || 24;
    let bounds = {x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2};

    let ops = [];
    if (!opts.transparent) {
        let d = [
            ['M', bounds.x, bounds.y],
            ['L', bounds.x + bounds.w, bounds.y],
            ['L', bounds.x + bounds.w, bounds.y + bounds.h],
            ['L', bounds.x, bounds.y + bounds.h],
            ['Z'],
        ];
        ops.push({op: 'path', d, stroke: null, fill: {color: parseColor('paper', opts.theme, 1)}});
    }

    let itemsById = {};
    for (let it of doc.pages[pageIndex].shapes || []) itemsById[it.id] = it;
    let linesToJump = [];
    opts.recordJumps = linesToJump;

    for (let it of items) {
        let opList = itemOps(it, opts, itemsById, linesToJump);
        for (let o of opList) ops.push(o);
    }

    return {ops, bounds};
}
