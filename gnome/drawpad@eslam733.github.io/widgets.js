// Small St building blocks for the pad: Cairo painting of the core's display list,
// a canvas-API adapter so the shared glyph icons draw on Cairo, icon buttons and boxes.
import Cairo from 'cairo';
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import PangoCairo from 'gi://PangoCairo';
import St from 'gi://St';

import {drawGlyph, GLYPH_SIZE} from './core/glyphs.mjs';

export function font(size, bold = false) {
    return Pango.FontDescription.from_string(`Sans ${bold ? 'Bold ' : ''}${Math.max(1, Math.round(size))}px`);
}

// Clutter.Color (GNOME 46) and Cogl.Color (47+) both expose 0-255 channels.
export function rgba(color) {
    return [color.red / 255, color.green / 255, color.blue / 255, color.alpha / 255];
}

export function vbox(props = {}) {
    const box = new St.BoxLayout(props);
    box.layout_manager.orientation = Clutter.Orientation.VERTICAL;
    return box;
}

function trace(cr, path) {
    cr.newPath();
    for (const part of path) {
        if (part[0] === 'M') cr.moveTo(part[1], part[2]);
        else if (part[0] === 'L') cr.lineTo(part[1], part[2]);
        else if (part[0] === 'C') cr.curveTo(part[1], part[2], part[3], part[4], part[5], part[6]);
        else if (part[0] === 'Z') cr.closePath();
    }
}

// Paints the core's display list (see docs/v2-design.md) in world coordinates.
export function paintOps(cr, ops) {
    for (const op of ops) {
        if (op.op === 'path') {
            trace(cr, op.d);
            if (op.fill) {
                cr.setSourceRGBA(...op.fill.color);
                if (op.stroke) cr.fillPreserve();
                else cr.fill();
            }
            if (op.stroke) {
                cr.setSourceRGBA(...op.stroke.color);
                cr.setLineWidth(op.stroke.width);
                cr.setLineCap(Cairo.LineCap.ROUND);
                cr.setLineJoin(Cairo.LineJoin.ROUND);
                cr.setDash(op.stroke.dash || [], 0);
                cr.stroke();
            }
            cr.newPath();
        } else if (op.op === 'text') {
            cr.save();
            if (op.rot) {
                cr.translate(op.cx, op.cy);
                cr.rotate(op.rot);
                cr.translate(-op.cx, -op.cy);
            }
            cr.setSourceRGBA(...op.color);
            const layout = PangoCairo.create_layout(cr);
            layout.set_font_description(font(op.size, op.bold));
            for (let i = 0; i < op.lines.length; i++) {
                layout.set_text(op.lines[i], -1);
                const width = layout.get_pixel_size()[0];
                let x = op.x + (op.w - width) / 2;
                if (op.align === 'left') x = op.x;
                else if (op.align === 'right') x = op.x + op.w - width;
                cr.moveTo(x, op.y + i * op.lineHeight);
                PangoCairo.show_layout(cr, layout);
            }
            cr.restore();
        }
    }
}

function parseColor(value) {
    if (Array.isArray(value)) return value;
    const text = String(value).trim();
    let m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(text);
    if (m) {
        const n = parseInt(m[1], 16);
        const a = m[2] ? parseInt(m[2], 16) / 255 : 1;
        return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, a];
    }
    m = /^rgba?\(([^)]+)\)$/i.exec(text);
    if (m) {
        const p = m[1].split(',').map(Number);
        return [p[0] / 255, p[1] / 255, p[2] / 255, p.length > 3 ? p[3] : 1];
    }
    return [0, 0, 0, 1];
}

// The slice of the HTML canvas API that shared/core/glyphs.mjs uses, on Cairo.
// Like a canvas, stroke() and fill() keep the path; beginPath() starts a new one.
class CairoCanvas {
    constructor(cr) {
        this._cr = cr;
        this._state = {stroke: [0, 0, 0, 1], fill: [0, 0, 0, 1], alpha: 1, dash: []};
        this._stack = [];
    }

    set strokeStyle(value) {
        this._state.stroke = parseColor(value);
    }

    set fillStyle(value) {
        this._state.fill = parseColor(value);
    }

    set globalAlpha(value) {
        this._state.alpha = value;
    }

    set lineWidth(value) {
        this._cr.setLineWidth(value);
    }

    set lineCap(value) {
        this._cr.setLineCap(value === 'round' ? Cairo.LineCap.ROUND : Cairo.LineCap.BUTT);
    }

    set lineJoin(value) {
        this._cr.setLineJoin(value === 'round' ? Cairo.LineJoin.ROUND : Cairo.LineJoin.MITER);
    }

    save() {
        this._cr.save();
        this._stack.push(Object.assign({}, this._state));
    }

    restore() {
        this._cr.restore();
        this._state = this._stack.pop() || this._state;
    }

    translate(x, y) {
        this._cr.translate(x, y);
    }

    scale(x, y) {
        this._cr.scale(x, y);
    }

    beginPath() {
        this._cr.newPath();
    }

    moveTo(x, y) {
        this._cr.moveTo(x, y);
    }

    lineTo(x, y) {
        this._cr.lineTo(x, y);
    }

    bezierCurveTo(x1, y1, x2, y2, x, y) {
        this._cr.curveTo(x1, y1, x2, y2, x, y);
    }

    closePath() {
        this._cr.closePath();
    }

    rect(x, y, w, h) {
        this._cr.rectangle(x, y, w, h);
    }

    arc(x, y, r, a0, a1, anticlockwise) {
        if (anticlockwise) this._cr.arcNegative(x, y, r, a0, a1);
        else this._cr.arc(x, y, r, a0, a1);
    }

    setLineDash(dash) {
        this._state.dash = dash || [];
    }

    _source(color) {
        this._cr.setSourceRGBA(color[0], color[1], color[2], color[3] * this._state.alpha);
    }

    stroke() {
        this._source(this._state.stroke);
        this._cr.setDash(this._state.dash, 0);
        this._cr.strokePreserve();
    }

    fill() {
        this._source(this._state.fill);
        this._cr.fillPreserve();
    }
}

// A toolbar icon from shared/core/glyphs.mjs, in the widget's CSS foreground colour.
export const Glyph = GObject.registerClass(
    class DrawPadGlyph extends St.DrawingArea {
        constructor(kind, size = 20) {
            super({width: size, height: size, style_class: 'drawpad-glyph'});
            this._kind = kind;
            this._lineWidth = 1.5;
            this.connect('repaint', () => this._paint());
            this.connect('style-changed', () => this.queue_repaint());
        }

        set kind(value) {
            if (value === this._kind) return;
            this._kind = value;
            this.queue_repaint();
        }

        get kind() {
            return this._kind;
        }

        set lineWidth(value) {
            this._lineWidth = value;
            this.queue_repaint();
        }

        _paint() {
            const cr = this.get_context();
            const [w, h] = this.get_surface_size();
            const s = Math.min(w, h) / GLYPH_SIZE;
            cr.translate((w - GLYPH_SIZE * s) / 2, (h - GLYPH_SIZE * s) / 2);
            cr.scale(s, s);
            drawGlyph(
                new CairoCanvas(cr),
                this._kind,
                rgba(this.get_theme_node().get_foreground_color()),
                this._lineWidth
            );
            cr.$dispose();
        }
    }
);

// Paints a catalog shape outline as a small preview (shape library).
export const ShapePreview = GObject.registerClass(
    class DrawPadShapePreview extends St.DrawingArea {
        constructor(def) {
            super({width: 56, height: 36, style_class: 'drawpad-glyph'});
            this._def = def;
            this.connect('repaint', () => this._paint());
            this.connect('style-changed', () => this.queue_repaint());
        }

        _paint() {
            const cr = this.get_context();
            const [w, h] = this.get_surface_size();
            const [sw, sh] = this._def.size;
            const s = Math.min((w - 4) / sw, (h - 4) / sh);
            cr.translate((w - sw * s) / 2, (h - sh * s) / 2);
            cr.scale(s, s);
            const color = rgba(this.get_theme_node().get_foreground_color());
            const style = {radius: 8, fill: 'none', width: 1.5};
            cr.setSourceRGBA(...color);
            cr.setLineWidth(1.4 / s);
            cr.setLineJoin(Cairo.LineJoin.ROUND);
            trace(cr, this._def.outline(sw, sh, style));
            cr.stroke();
            for (const detail of this._def.details(sw, sh, style)) {
                trace(cr, detail);
                cr.stroke();
            }
            cr.$dispose();
        }
    }
);
