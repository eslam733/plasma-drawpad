// Renders a sample architecture with the GNOME extension's model and renderer.
// Run: gjs -m test/gnome-render.js /tmp/out.png
import Cairo from 'cairo';
import System from 'system';

import {Drawing, hit, handlesOf, constrain, isWorthKeeping} from '../gnome/drawpad@eslam733.github.io/model.js';
import {paintDrawing, textWidth, LABEL_SIZE} from '../gnome/drawpad@eslam733.github.io/render.js';

const box = (t, c, x1, y1, x2, y2, extra = {}) => ({t, c, w: 2, f: false, d: false, x1, y1, x2, y2, ...extra});
const shapes = [
    box('ellipse', 'ink', 32, 224, 128, 288, {label: 'Client'}),
    box('rect', 'ink', 224, 208, 352, 304, {label: 'API Gateway'}),
    box('rect', '#0090ff', 448, 96, 592, 176, {f: true, label: 'Auth Service'}),
    box('rect', '#0090ff', 448, 336, 592, 416, {f: true, label: 'Order Service'}),
    box('db', '#30a46c', 688, 80, 800, 192, {f: true, label: 'Users DB'}),
    box('db', '#30a46c', 688, 320, 800, 432, {f: true, label: 'Orders DB'}),
    box('arrow', 'ink', 128, 256, 224, 256, {label: 'HTTPS'}),
    box('arrow', 'ink', 352, 240, 448, 144),
    box('arrow', 'ink', 352, 272, 448, 368, {label: 'REST'}),
    box('arrow', 'ink', 592, 128, 688, 128),
    box('arrow', 'ink', 592, 384, 688, 384),
    box('rect', '#f76b15', 448, 496, 592, 560, {d: true, label: 'Kafka: order.created'}),
    box('arrow', '#f76b15', 520, 416, 520, 496, {d: true, label: 'async'}),
    box('diamond', '#8e4ec6', 240, 432, 368, 528, {label: 'Rate limit?'}),
    {t: 'pen', c: 'ink', w: 2, p: Array.from({length: 80}, (_, k) => k % 2 ? 580 + Math.sin(k / 6) * 10 : 40 + k * 2)},
    {t: 'text', c: 'ink', s: 16, x: 32, y: 32, text: 'Checkout flow v1'},
];

let failures = 0;
const check = (name, ok) => {
    print(`${ok ? 'ok  ' : 'FAIL'} ${name}`);
    if (!ok)
        failures++;
};

const d = new Drawing(JSON.stringify(shapes));
check('load', d.shapes.length === shapes.length);
check('hit box', d.hitIndex(500, 130, textWidth, LABEL_SIZE) === 2);
check('hit arrow', hit(shapes[6], 170, 257, textWidth, LABEL_SIZE));
check('miss empty space', d.hitIndex(650, 280, textWidth, LABEL_SIZE) === -1);
check('box handles', handlesOf(shapes[1]).length === 4);
check('shift squares a box', (([x, y]) => x - 10 === y - 10)(constrain({t: 'rect', x1: 10, y1: 10}, 50, 30)));
check('tiny box is dropped', !isWorthKeeping(box('rect', 'ink', 0, 0, 3, 3)));
d.checkpoint();
d.shapes.pop();
check('undo', d.undo() && d.shapes.length === shapes.length);
check('redo', d.redo() && d.shapes.length === shapes.length - 1);
check('bad json loads empty', new Drawing('{oops').shapes.length === 0);

for (const [name, ink, paper] of [['light', [0.14, 0.15, 0.16, 1], [1, 1, 1, 1]], ['dark', [0.98, 0.98, 0.98, 1], [0.14, 0.14, 0.14, 1]]]) {
    const surface = new Cairo.ImageSurface(Cairo.Format.ARGB32, 840, 600);
    const cr = new Cairo.Context(surface);
    paintDrawing(cr, shapes, {width: 840, height: 600, ink, paper, accent: [0.21, 0.52, 0.89, 1],
        grid: true, gridSize: 16, draft: null, selected: 2, editing: -1});
    cr.$dispose();
    surface.writeToPNG(`${ARGV[0]}-${name}.png`);
}
print(failures ? `${failures} failed` : 'all passed');
System.exit(failures ? 1 : 0);
