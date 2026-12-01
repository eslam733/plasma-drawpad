// Renders the shared core's display list with Cairo so geometry can be checked by eye.
// Run: gjs -m test/core/gallery.mjs /tmp/drawpad-gallery
import Cairo from 'cairo';
import Pango from 'gi://Pango';
import PangoCairo from 'gi://PangoCairo';
import System from 'system';

import {Editor, CATALOG, TEMPLATES} from '../../shared/core/index.mjs';

const fontMap = PangoCairo.FontMap.get_default();
const measureLayout = Pango.Layout.new(fontMap.create_context());

function font(size, bold) {
    return Pango.FontDescription.from_string(`Sans ${bold ? 'Bold ' : ''}${size}px`);
}

function measure(text, size, bold) {
    measureLayout.set_font_description(font(size, bold));
    measureLayout.set_text(text, -1);
    return measureLayout.get_pixel_size()[0];
}

function tracePath(cr, d) {
    cr.newPath();
    for (const s of d) {
        if (s[0] === 'M') cr.moveTo(s[1], s[2]);
        else if (s[0] === 'L') cr.lineTo(s[1], s[2]);
        else if (s[0] === 'C') cr.curveTo(s[1], s[2], s[3], s[4], s[5], s[6]);
        else if (s[0] === 'Z') cr.closePath();
    }
}

function setColor(cr, c) {
    cr.setSourceRGBA(c[0], c[1], c[2], c[3] ?? 1);
}

function paintOps(cr, ops) {
    for (const op of ops) {
        if (op.op === 'path') {
            tracePath(cr, op.d);
            if (op.fill) {
                setColor(cr, op.fill.color);
                op.stroke ? cr.fillPreserve() : cr.fill();
            }
            if (op.stroke) {
                setColor(cr, op.stroke.color);
                cr.setLineWidth(op.stroke.width);
                cr.setLineCap(Cairo.LineCap.ROUND);
                cr.setLineJoin(Cairo.LineJoin.ROUND);
                cr.setDash(op.stroke.dash ?? [], 0);
                cr.stroke();
            }
        } else if (op.op === 'text') {
            cr.save();
            if (op.rot) {
                cr.translate(op.cx, op.cy);
                cr.rotate(op.rot);
                cr.translate(-op.cx, -op.cy);
            }
            setColor(cr, op.color);
            op.lines.forEach((line, i) => {
                const layout = PangoCairo.create_layout(cr);
                layout.set_font_description(font(op.size, op.bold));
                layout.set_text(line, -1);
                const w = layout.get_pixel_size()[0];
                const x =
                    op.align === 'left'
                        ? op.x
                        : op.align === 'right'
                          ? op.x + op.w - w
                          : op.x + (op.w - w) / 2;
                cr.moveTo(x, op.y + i * op.lineHeight);
                PangoCairo.show_layout(cr, layout);
            });
            cr.restore();
        }
    }
}

function renderEditor(ed, file, w, h, dark = false) {
    const theme = dark
        ? {ink: [0.98, 0.98, 0.98, 1], paper: [0.14, 0.14, 0.14, 1], accent: [0.21, 0.52, 0.89, 1]}
        : {ink: [0.14, 0.15, 0.16, 1], paper: [1, 1, 1, 1], accent: [0.21, 0.52, 0.89, 1]};
    ed.setViewport(w, h);
    const surface = new Cairo.ImageSurface(Cairo.Format.ARGB32, w, h);
    const cr = new Cairo.Context(surface);
    setColor(cr, theme.paper);
    cr.paint();
    const view = ed.page.view;
    cr.scale(view.zoom, view.zoom);
    cr.translate(-view.x, -view.y);
    paintOps(cr, ed.render(theme, {grid: true}));
    cr.$dispose();
    surface.writeToPNG(file);
}

const out = ARGV[0] ?? '/tmp/drawpad-gallery';
const ed = new Editor({measure, onChange: () => {}});

// 1. Every catalog shape in a grid, labelled with its name; every third one tinted.
CATALOG.forEach((def, i) => {
    const col = i % 6,
        row = Math.floor(i / 6);
    ed.command('setTool', def.type);
    const x = 40 + col * 190,
        y = 40 + row * 170;
    ed.pointerDown(x, y, {button: 'left', time: i * 1000});
    ed.pointerMove(x + 140, y + 110, {button: 'left'});
    ed.pointerUp(x + 140, y + 110, {button: 'left', time: i * 1000 + 50});
    const item = ed.page.shapes[ed.page.shapes.length - 1];
    if (def.type !== 'step') item.text = def.name;
    if (i % 3 === 0) item.style.fill = 'tint';
});
ed.command('deselect');
renderEditor(ed, `${out}-shapes.png`, 1180, 560);

// 2. Connectors: every route and head kind between boxes, a rotated box, sketchy and a line jump.
const ed2 = new Editor({measure, onChange: () => {}});
const box = (x, y, text, extra = {}) => {
    ed2.command('setTool', 'rect');
    ed2.pointerDown(x, y, {button: 'left', time: 0});
    ed2.pointerMove(x + 120, y + 64, {button: 'left'});
    ed2.pointerUp(x + 120, y + 64, {button: 'left', time: 50});
    const item = ed2.page.shapes[ed2.page.shapes.length - 1];
    Object.assign(item, {text}, extra);
    return item;
};
const link = (a, b, route, endHead, startHead = 'none', label = '') => {
    ed2.command('setTool', 'arrow');
    const ax = a.x + a.w / 2,
        ay = a.y + a.h / 2,
        bx = b.x + b.w / 2,
        by = b.y + b.h / 2;
    ed2.pointerDown(ax, ay, {button: 'left', time: 0});
    ed2.pointerMove(bx, by, {button: 'left'});
    ed2.pointerUp(bx, by, {button: 'left', time: 50});
    const conn = ed2.page.shapes[ed2.page.shapes.length - 1];
    Object.assign(conn, {route, endHead, startHead, text: label});
    return conn;
};
const heads = ['arrow', 'open', 'triangle', 'diamond', 'circle', 'none'];
const routes = ['straight', 'elbow', 'curved'];
routes.forEach((route, r) => {
    heads.forEach((head, i) => {
        const a = box(40 + i * 190, 40 + r * 200, `${route}`);
        const b = box(100 + i * 190, 150 + r * 200, head);
        link(a, b, route, head, i === 0 ? 'circle' : 'none', i === 1 ? 'label' : '');
    });
});
const rotated = box(40, 640, 'rotated 30°');
rotated.rot = Math.PI / 6;
const target = box(280, 640, 'sketchy', {});
target.style.sketchy = true;
target.style.fill = 'tint';
link(rotated, target, 'straight', 'arrow');
const c1 = box(560, 620, 'A'),
    c2 = box(560, 760, 'B'),
    c3 = box(440, 690, 'C'),
    c4 = box(700, 690, 'D');
link(c1, c2, 'straight', 'arrow');
link(c3, c4, 'straight', 'arrow', 'none', 'jumps');
ed2.command('deselect');
ed2.selection = [rotated.id];
renderEditor(ed2, `${out}-connectors.png`, 1180, 860);

// 3. Each template, in dark mode.
for (const template of TEMPLATES) {
    const ed3 = new Editor({measure, onChange: () => {}});
    ed3.setViewport(1200, 760);
    ed3.command('applyTemplate', template.id);
    ed3.command('deselect');
    ed3.command('zoomFit');
    renderEditor(ed3, `${out}-template-${template.id}.png`, 1200, 760, true);
}

// 4. Mermaid import.
const ed4 = new Editor({measure, onChange: () => {}});
ed4.setViewport(1200, 700);
const result = ed4.command(
    'importMermaid',
    `flowchart LR
  user((User)) --> web[Web app]
  web -->|REST| api{{API gateway}}
  api --> auth[Auth service] --> users[(Users DB)]
  api -.->|async| queue>Order events]
  subgraph backend [Backend]
    auth
    users
  end`
);
ed4.command('deselect');
ed4.command('zoomFit');
renderEditor(ed4, `${out}-mermaid.png`, 1200, 700);
print(`mermaid import: ${JSON.stringify(result)}`);
print(`wrote ${out}-*.png`);
System.exit(0);
