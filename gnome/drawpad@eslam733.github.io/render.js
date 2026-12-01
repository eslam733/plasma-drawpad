import Cairo from 'cairo';
import Pango from 'gi://Pango';
import PangoCairo from 'gi://PangoCairo';

import {isLine, norm, bbox, lineLabelBox, handlesOf} from './model.js';

export const LABEL_SIZE = 14;
export const TEXT_SIZE = 16;

let measureLayout = null;

function fontDescription(size) {
    return Pango.FontDescription.from_string(`Sans ${size}px`);
}

export function textWidth(text, size) {
    if (!measureLayout)
        measureLayout = Pango.Layout.new(PangoCairo.FontMap.get_default().create_context());
    measureLayout.set_font_description(fontDescription(size));
    measureLayout.set_text(text, -1);
    return measureLayout.get_pixel_size()[0];
}

export function releaseTextLayout() {
    measureLayout = null;
}

// Colors are [r, g, b, a] with components from 0 to 1.
export function parseHex(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255, 1];
}

function setColor(cr, color, alpha = color[3]) {
    cr.setSourceRGBA(color[0], color[1], color[2], alpha);
}

function ellipsePath(cr, cx, cy, rx, ry, from = 0, to = 2 * Math.PI) {
    cr.save();
    cr.translate(cx, cy);
    cr.scale(Math.max(rx, 0.5), Math.max(ry, 0.5));
    cr.arc(0, 0, 1, from, to);
    cr.restore();
}

function roundedRectPath(cr, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    cr.newSubPath();
    cr.arc(x + w - r, y + r, r, -Math.PI / 2, 0);
    cr.arc(x + w - r, y + h - r, r, 0, Math.PI / 2);
    cr.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
    cr.arc(x + r, y + r, r, Math.PI, 1.5 * Math.PI);
    cr.closePath();
}

function dbGeometry(r) {
    const ry = Math.max(3, Math.min(r.h * 0.14, r.w * 0.22, 16));
    return {cx: r.x + r.w / 2, rx: r.w / 2, ry, top: r.y + ry, bottom: r.y + r.h - ry};
}

function boxOutline(cr, s) {
    const r = norm(s);
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    switch (s.t) {
    case 'rect':
        roundedRectPath(cr, r.x, r.y, r.w, r.h, 8);
        break;
    case 'ellipse':
        ellipsePath(cr, cx, cy, r.w / 2, r.h / 2);
        break;
    case 'diamond':
        cr.moveTo(cx, r.y);
        cr.lineTo(r.x + r.w, cy);
        cr.lineTo(cx, r.y + r.h);
        cr.lineTo(r.x, cy);
        cr.closePath();
        break;
    case 'db': {
        const g = dbGeometry(r);
        ellipsePath(cr, g.cx, g.top, g.rx, g.ry, Math.PI, 2 * Math.PI);
        cr.lineTo(r.x + r.w, g.bottom);
        ellipsePath(cr, g.cx, g.bottom, g.rx, g.ry, 0, Math.PI);
        cr.closePath();
        break;
    }
    }
}

function drawText(cr, text, size, color, x, y, {width = -1, center = false} = {}) {
    const layout = PangoCairo.create_layout(cr);
    layout.set_font_description(fontDescription(size));
    if (width > 0) {
        layout.set_width(width * Pango.SCALE);
        layout.set_wrap(Pango.WrapMode.WORD_CHAR);
    }
    if (center)
        layout.set_alignment(Pango.Alignment.CENTER);
    layout.set_text(text, -1);
    const [w, h] = layout.get_pixel_size();
    setColor(cr, color);
    if (center)
        cr.moveTo(width > 0 ? x - width / 2 : x - w / 2, y - h / 2);
    else
        cr.moveTo(x, y);
    PangoCairo.show_layout(cr, layout);
    cr.newPath();
}

function drawBoxLabel(cr, s, color) {
    const r = norm(s);
    let cy = r.y + r.h / 2;
    if (s.t === 'db')
        cy += dbGeometry(r).ry / 2;
    const inset = s.t === 'diamond' ? r.w * 0.25 : 8;
    drawText(cr, s.label, LABEL_SIZE, color, r.x + r.w / 2, cy,
        {width: Math.max(20, r.w - inset * 2), center: true});
}

function drawLineLabel(cr, s, color, paper) {
    const b = lineLabelBox(s, textWidth, LABEL_SIZE);
    setColor(cr, paper);
    cr.rectangle(b.x, b.y, b.w, b.h);
    cr.fill();
    drawText(cr, s.label, LABEL_SIZE, color, b.x + b.w / 2, b.y + b.h / 2, {center: true});
}

function drawArrowHead(cr, s) {
    const angle = Math.atan2(s.y2 - s.y1, s.x2 - s.x1);
    const size = 9 + s.w * 2, spread = 0.42;
    cr.moveTo(s.x2, s.y2);
    cr.lineTo(s.x2 - size * Math.cos(angle - spread), s.y2 - size * Math.sin(angle - spread));
    cr.lineTo(s.x2 - size * Math.cos(angle + spread), s.y2 - size * Math.sin(angle + spread));
    cr.closePath();
    cr.fill();
}

function drawPen(cr, p) {
    if (p.length === 2) {
        cr.arc(p[0], p[1], cr.getLineWidth() / 2 + 0.5, 0, 2 * Math.PI);
        cr.fill();
        return;
    }
    cr.moveTo(p[0], p[1]);
    for (let i = 2; i + 3 < p.length; i += 2) {
        const [x, y] = [p[i], p[i + 1]];
        const [mx, my] = [(x + p[i + 2]) / 2, (y + p[i + 3]) / 2];
        const [cx, cy] = cr.getCurrentPoint();
        cr.curveTo(cx + 2 / 3 * (x - cx), cy + 2 / 3 * (y - cy),
            mx + 2 / 3 * (x - mx), my + 2 / 3 * (y - my), mx, my);
    }
    cr.lineTo(p[p.length - 2], p[p.length - 1]);
    cr.stroke();
}

export function drawShape(cr, s, {ink, paper, hideLabel = false}) {
    const color = s.c === 'ink' ? ink : parseHex(s.c);
    const width = s.w || 2;
    cr.newPath();
    setColor(cr, color);
    cr.setLineWidth(width);
    cr.setLineCap(Cairo.LineCap.ROUND);
    cr.setLineJoin(Cairo.LineJoin.ROUND);
    cr.setDash(s.d ? [6 + width * 2, 5 + width * 1.5] : [], 0);

    if (s.t === 'pen') {
        drawPen(cr, s.p);
        return;
    }
    if (s.t === 'text') {
        drawText(cr, s.text, s.s, color, s.x, s.y);
        return;
    }
    if (isLine(s)) {
        cr.moveTo(s.x1, s.y1);
        cr.lineTo(s.x2, s.y2);
        cr.stroke();
        cr.setDash([], 0);
        if (s.t === 'arrow')
            drawArrowHead(cr, s);
        if (s.label && !hideLabel)
            drawLineLabel(cr, s, color, paper);
        return;
    }

    boxOutline(cr, s);
    if (s.f) {
        setColor(cr, color, 0.16);
        cr.fillPreserve();
        setColor(cr, color);
    }
    cr.stroke();
    if (s.t === 'db') {
        const g = dbGeometry(norm(s));
        ellipsePath(cr, g.cx, g.top, g.rx, g.ry, 0, Math.PI);
        cr.stroke();
    }
    cr.setDash([], 0);
    if (s.label && !hideLabel)
        drawBoxLabel(cr, s, color);
}

function drawSelection(cr, s, accent, paper) {
    setColor(cr, accent);
    cr.setLineWidth(1);
    if (!isLine(s)) {
        const b = bbox(s, textWidth);
        cr.setDash([4, 3], 0);
        cr.rectangle(b.x - 5, b.y - 5, b.w + 10, b.h + 10);
        cr.stroke();
        cr.setDash([], 0);
    }
    for (const h of handlesOf(s)) {
        cr.rectangle(h.x - 4, h.y - 4, 8, 8);
        setColor(cr, paper);
        cr.fillPreserve();
        setColor(cr, accent);
        cr.stroke();
    }
}

// Paints the whole canvas. Used for the screen and for PNG export.
export function paintDrawing(cr, shapes, opts) {
    const {width, height, ink, paper, accent, grid, gridSize, draft, selected, editing} = opts;
    setColor(cr, paper);
    cr.paint();

    if (grid) {
        setColor(cr, ink, 0.22);
        for (let x = gridSize; x < width; x += gridSize) {
            for (let y = gridSize; y < height; y += gridSize)
                cr.rectangle(x - 0.75, y - 0.75, 1.5, 1.5);
        }
        cr.fill();
    }

    shapes.forEach((s, i) => {
        if (i === editing && s.t === 'text')
            return;
        drawShape(cr, s, {ink, paper, hideLabel: i === editing});
    });
    if (draft)
        drawShape(cr, draft, {ink, paper});
    if (selected >= 0 && selected < shapes.length)
        drawSelection(cr, shapes[selected], accent, paper);
}

// Toolbar icons, drawn on a 22×22 grid.
export function drawGlyph(cr, kind, color, size, strokeWidth = 1.5) {
    const s = size / 22;
    cr.scale(s, s);
    setColor(cr, color);
    cr.setLineWidth(1.5);
    cr.setLineCap(Cairo.LineCap.ROUND);
    cr.setLineJoin(Cairo.LineJoin.ROUND);

    const poly = (pts, closed = false) => {
        cr.moveTo(pts[0], pts[1]);
        for (let i = 2; i < pts.length; i += 2)
            cr.lineTo(pts[i], pts[i + 1]);
        if (closed)
            cr.closePath();
        cr.stroke();
    };

    switch (kind) {
    case 'select':
        poly([6, 3, 6, 18, 10, 14, 13, 20, 15.5, 19, 12.5, 13, 18, 13], true);
        break;
    case 'pen':
        cr.moveTo(3, 17);
        cr.curveTo(6, 10, 9, 10, 10, 13);
        cr.curveTo(11, 16, 14, 16, 15, 12);
        cr.stroke();
        poly([14, 9, 18, 5, 20, 7, 16, 11], true);
        break;
    case 'line':
        poly([4, 18, 18, 4]);
        break;
    case 'arrow':
        poly([4, 18, 16, 6]);
        cr.moveTo(18.5, 3.5);
        cr.lineTo(11.5, 5);
        cr.lineTo(17, 10.5);
        cr.closePath();
        cr.fill();
        break;
    case 'rect':
        roundedRectPath(cr, 3.5, 5.5, 15, 11, 2);
        cr.stroke();
        break;
    case 'ellipse':
        ellipsePath(cr, 11, 11, 8, 5.5);
        cr.stroke();
        break;
    case 'diamond':
        poly([11, 3, 19, 11, 11, 19, 3, 11], true);
        break;
    case 'db':
        ellipsePath(cr, 11, 6, 7, 2.5);
        cr.stroke();
        poly([4, 6, 4, 16]);
        poly([18, 6, 18, 16]);
        ellipsePath(cr, 11, 16, 7, 2.5, 0, Math.PI);
        cr.stroke();
        break;
    case 'text':
        poly([5, 6, 5, 4, 17, 4, 17, 6]);
        poly([11, 4, 11, 18]);
        poly([8.5, 18, 13.5, 18]);
        break;
    case 'eraser':
        poly([3.5, 13, 11, 5.5, 17.5, 12, 10, 19.5, 6.5, 19.5, 3.5, 16.5], true);
        poly([7, 9.5, 14, 16.5]);
        poly([10, 19.5, 19, 19.5]);
        break;
    case 'undo':
    case 'redo':
        if (kind === 'redo') {
            cr.translate(22, 0);
            cr.scale(-1, 1);
        }
        cr.moveTo(6, 9);
        cr.lineTo(13, 9);
        cr.curveTo(20, 9, 20, 18, 13, 18);
        cr.lineTo(8, 18);
        cr.stroke();
        poly([9, 5, 5, 9, 9, 13]);
        break;
    case 'clear':
        poly([4, 6, 18, 6]);
        poly([9, 6, 9, 3.5, 13, 3.5, 13, 6]);
        poly([5.5, 6, 6.5, 19, 15.5, 19, 16.5, 6]);
        poly([9.5, 9.5, 9.5, 15.5]);
        poly([12.5, 9.5, 12.5, 15.5]);
        break;
    case 'save':
        poly([11, 3, 11, 13]);
        poly([7, 9.5, 11, 13.5, 15, 9.5]);
        poly([4, 14, 4, 18.5, 18, 18.5, 18, 14]);
        break;
    case 'fill':
        roundedRectPath(cr, 3.5, 5.5, 15, 11, 2);
        setColor(cr, color, 0.45);
        cr.fillPreserve();
        setColor(cr, color);
        cr.stroke();
        break;
    case 'dashed':
        for (let x = 3; x < 19; x += 6) {
            cr.moveTo(x, 11);
            cr.lineTo(Math.min(x + 3, 19), 11);
        }
        cr.stroke();
        break;
    case 'width':
        cr.setLineWidth(strokeWidth * 1.4);
        poly([4, 11, 18, 11]);
        break;
    case 'grid':
        for (let x = 5; x <= 17; x += 6) {
            for (let y = 5; y <= 17; y += 6) {
                cr.newSubPath();
                cr.arc(x, y, 1.4, 0, 2 * Math.PI);
            }
        }
        cr.fill();
        break;
    case 'snap':
        cr.rectangle(4, 4, 14, 14);
        cr.stroke();
        cr.arc(11, 11, 1.6, 0, 2 * Math.PI);
        cr.fill();
        break;
    }
}
