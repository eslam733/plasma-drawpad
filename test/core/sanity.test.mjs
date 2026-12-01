// Geometry sanity checks that catch drawings that look wrong even when other tests pass:
// NaN coordinates, shapes drawing outside their own box, connectors flying off-canvas,
// and cylinder rims bulging the wrong way.
import {Editor, CATALOG, flattenPath} from '../../shared/core/index.mjs';

const THEME = {ink: [0, 0, 0, 1], paper: [1, 1, 1, 1], accent: [0, 0, 1, 1]};
const measure = (text, size) => String(text).length * size * 0.55;

function points(path) {
    const out = [];
    for (const seg of path) {
        for (let i = 1; i + 1 < seg.length; i += 2) out.push([seg[i], seg[i + 1]]);
    }
    return out;
}

// flattenPath returns polylines as flat [x, y, x, y, ...] arrays; turn one into [x, y] pairs.
function onCurve(polyline) {
    const out = [];
    for (let i = 0; i + 1 < polyline.length; i += 2) out.push([polyline[i], polyline[i + 1]]);
    return out;
}

function assert(condition, message) {
    if (!condition) throw new Error(message);
}

function checkFinite(ops, label) {
    for (const op of ops) {
        if (op.op === 'path') {
            for (const [x, y] of points(op.d))
                assert(Number.isFinite(x) && Number.isFinite(y), `${label}: path has a non-finite point`);
        } else if (op.op === 'text') {
            assert(
                Number.isFinite(op.x) && Number.isFinite(op.y),
                `${label}: text "${op.lines.join(' ')}" at non-finite position`
            );
        }
    }
}

function within(path, box, tol, label) {
    for (const [x, y] of points(path)) {
        assert(
            x >= box.x - tol && x <= box.x + box.w + tol && y >= box.y - tol && y <= box.y + box.h + tol,
            `${label}: point (${x.toFixed(1)}, ${y.toFixed(1)}) outside (${box.x}, ${box.y}, ${box.w}, ${box.h})`
        );
    }
}

function newEditor() {
    const ed = new Editor({measure, onChange: () => {}});
    ed.setViewport(1200, 900);
    return ed;
}

function drag(ed, tool, x1, y1, x2, y2) {
    ed.command('setTool', tool);
    ed.pointerDown(x1, y1, {button: 'left', time: 0});
    ed.pointerMove(x2, y2, {button: 'left'});
    ed.pointerUp(x2, y2, {button: 'left', time: 50});
    return ed.page.shapes[ed.page.shapes.length - 1];
}

function connectorScene(route, withLabel) {
    const ed = newEditor();
    const a = drag(ed, 'rect', 100, 100, 220, 164);
    const b = drag(ed, 'rect', 400, 300, 520, 364);
    const c = drag(ed, 'arrow', 160, 132, 460, 332);
    c.route = route;
    c.startHead = 'circle';
    c.text = withLabel ? 'REST' : '';
    return {ed, a, b, c};
}

export const tests = [];

for (const def of CATALOG) {
    tests.push({
        name: `sanity: ${def.type} outline and details stay inside its box`,
        fn() {
            const w = 160,
                h = 112;
            const box = {x: 0, y: 0, w, h};
            within(def.outline(w, h, {}), box, 1.5, `${def.type} outline`);
            for (const detail of def.details(w, h, {})) within(detail, box, 1.5, `${def.type} detail`);
            const tb = def.textBox(w, h);
            assert(tb.w > 0 && tb.h > 0, `${def.type}: empty text box`);
        },
    });
}

tests.push({
    name: 'sanity: db cylinder top bulges up, front rim and bottom bulge down',
    fn() {
        const def = CATALOG.find(d => d.type === 'db');
        const w = 160,
            h = 112;
        const outline = flattenPath(def.outline(w, h, {})).flatMap(onCurve);
        const topMid = outline.filter(([x]) => Math.abs(x - w / 2) < 8).map(([, y]) => y);
        assert(
            Math.min(...topMid) <= 2,
            'db outline must reach the top edge at the middle (upper half of top ellipse)'
        );
        assert(
            Math.max(...topMid) >= h - 2,
            'db outline must reach the bottom edge at the middle (lower half of bottom ellipse)'
        );
        const rim = def
            .details(w, h, {})
            .map(d => flattenPath(d).flatMap(onCurve))
            .find(pts => pts.length > 2);
        assert(rim, 'db needs a front rim detail');
        const rimMid = rim.filter(([x]) => Math.abs(x - w / 2) < 8).map(([, y]) => y);
        const rimEnds = rim.filter(([x]) => x < 4 || x > w - 4).map(([, y]) => y);
        assert(Math.min(...rimMid) > Math.max(...rimEnds), 'db front rim must bulge down in the middle');
    },
});

tests.push({
    name: 'sanity: queue cylinder left rim bulges right',
    fn() {
        const def = CATALOG.find(d => d.type === 'queue');
        const w = 160,
            h = 80;
        const rim = def
            .details(w, h, {})
            .map(d => flattenPath(d).flatMap(onCurve))
            .find(pts => pts.length > 2);
        assert(rim, 'queue needs a rim detail');
        const rimMid = rim.filter(([, y]) => Math.abs(y - h / 2) < 6).map(([x]) => x);
        const rimEnds = rim.filter(([, y]) => y < 4 || y > h - 4).map(([x]) => x);
        assert(Math.min(...rimMid) > Math.max(...rimEnds), 'queue rim must bulge right in the middle');
    },
});

for (const route of ['straight', 'elbow', 'curved']) {
    for (const label of [false, true]) {
        tests.push({
            name: `sanity: ${route} connector${label ? ' with label' : ''} stays near its shapes, no NaN`,
            fn() {
                const {ed, a, b, c} = connectorScene(route, label);
                const region = {x: a.x - 80, y: a.y - 80, w: b.x + b.w - a.x + 160, h: b.y + b.h - a.y + 160};
                for (const selected of [[], [c.id]]) {
                    ed.selection = selected;
                    const ops = ed.render(THEME, {grid: false});
                    checkFinite(ops, `${route}${label ? ' label' : ''} sel=${selected.length}`);
                    for (const op of ops) {
                        if (op.op === 'path') within(op.d, region, 0, `${route} op`);
                        if (op.op === 'text') within([['M', op.x, op.y]], region, 0, `${route} label`);
                    }
                }
            },
        });
    }
}

tests.push({
    name: 'sanity: every catalog shape renders finite ops, selected and not',
    fn() {
        const ed = newEditor();
        CATALOG.forEach((def, i) => {
            const item = drag(
                ed,
                def.type,
                40 + (i % 6) * 190,
                40 + Math.floor(i / 6) * 170,
                180 + (i % 6) * 190,
                150 + Math.floor(i / 6) * 170
            );
            item.text = def.name;
        });
        checkFinite(ed.render(THEME, {grid: true}), 'catalog');
        ed.command('selectAll');
        checkFinite(ed.render(THEME, {grid: true}), 'catalog selected');
    },
});

tests.push({
    name: 'sanity: zoom to fit centres connected shapes far from the origin',
    fn() {
        const {ed} = connectorScene('elbow', false);
        for (const s of ed.page.shapes) {
            s.x += 2000;
            s.y += 1500;
        }
        ed.command('deselect');
        ed.command('zoomFit');
        const v = ed.page.view;
        const shapes = ed.page.shapes.filter(s => s.type !== 'connector');
        const minX = Math.min(...shapes.map(s => s.x)),
            maxX = Math.max(...shapes.map(s => s.x + s.w));
        const minY = Math.min(...shapes.map(s => s.y)),
            maxY = Math.max(...shapes.map(s => s.y + s.h));
        const left = (minX - v.x) * v.zoom,
            right = ed.viewW - (maxX - v.x) * v.zoom;
        const top = (minY - v.y) * v.zoom,
            bottom = ed.viewH - (maxY - v.y) * v.zoom;
        assert(
            Math.abs(left - right) < 2 && Math.abs(top - bottom) < 2,
            `fit is off-centre: left ${left.toFixed(1)} right ${right.toFixed(1)} top ${top.toFixed(1)} bottom ${bottom.toFixed(1)}`
        );
    },
});

tests.push({
    name: 'sanity: new connectors use the chosen route and arrowheads',
    fn() {
        const ed = newEditor();
        drag(ed, 'arrow', 100, 100, 300, 200);
        let c = ed.page.shapes[ed.page.shapes.length - 1];
        assert(
            c.route === 'straight' && c.startHead === 'none' && c.endHead === 'arrow',
            'arrow defaults changed'
        );
        ed.command('deselect');
        ed.command('setConnector', {route: 'elbow', startHead: 'circle', endHead: 'triangle'});
        drag(ed, 'arrow', 100, 300, 300, 400);
        c = ed.page.shapes[ed.page.shapes.length - 1];
        assert(c.route === 'elbow', `route is ${c.route}, expected elbow`);
        assert(c.startHead === 'circle' && c.endHead === 'triangle', `heads are ${c.startHead}/${c.endHead}`);
    },
});

tests.push({
    name: 'sanity: database label sits below the front rim',
    fn() {
        for (const [w, h] of [
            [160, 112],
            [160, 80],
            [100, 160],
        ]) {
            const def = CATALOG.find(d => d.type === 'db');
            const rimBottom = Math.max(...points(def.details(w, h, {})[0]).map(p => p[1]));
            const tb = def.textBox(w, h);
            assert(
                tb.y >= rimBottom - 0.5,
                `${w}x${h}: text box top ${tb.y} is above the rim bottom ${rimBottom}`
            );
            assert(tb.y + tb.h <= h + 0.5 && tb.h > 0, `${w}x${h}: text box leaves the shape`);
        }
    },
});

tests.push({
    name: 'sanity: load balancer icon stays 8 px inside the box and clear of the label',
    fn() {
        const def = CATALOG.find(d => d.name === 'Load balancer');
        for (const [w, h] of [
            [180, 80],
            [100, 160],
            [60, 40],
            [300, 60],
        ]) {
            const xs = [];
            for (const path of def.details(w, h, {})) {
                for (const [x, y] of points(path)) {
                    assert(
                        x >= 8 - 1e-6 && x <= w - 8 + 1e-6 && y >= 8 - 1e-6 && y <= h - 8 + 1e-6,
                        `${w}x${h}: icon point (${x.toFixed(1)}, ${y.toFixed(1)}) is within 8 px of the edge`
                    );
                    xs.push(x);
                }
            }
            const tb = def.textBox(w, h);
            assert(
                tb.x >= Math.max(...xs),
                `${w}x${h}: label box starts at ${tb.x.toFixed(1)}, inside the icon`
            );
        }
    },
});

tests.push({
    name: 'sanity: grid stays a few thousand dots at 10% zoom',
    fn() {
        const ed = newEditor();
        ed.setViewport(1896, 884);
        ed.page.view.zoom = 0.1;
        const ops = ed.render(THEME, {grid: true});
        const grid = ops[0];
        const dots = grid.d.filter(seg => seg[0] === 'M').length;
        assert(dots < 20000, `grid has ${dots} dots at 10% zoom`);
        ed.page.view.zoom = 1;
        const full = ed.render(THEME, {grid: true})[0].d.filter(seg => seg[0] === 'M').length;
        assert(full > 1000, `grid at 100% should keep every 16 px dot, has ${full}`);
    },
});

tests.push({
    name: 'sanity: zoom to fit before the canvas has a size waits for it',
    fn() {
        const ed = new Editor({measure, onChange: () => {}});
        ed.setViewport(0, 0);
        drag(ed, 'rect', 100, 100, 260, 200);
        ed.command('zoomFit');
        assert(ed.page.view.zoom > 0.5, `fit with no canvas set zoom to ${ed.page.view.zoom}`);
        ed.setViewport(1000, 700);
        assert(
            ed.page.view.zoom > 1,
            `fit did not run once the canvas was sized (zoom ${ed.page.view.zoom})`
        );
    },
});

tests.push({
    name: 'sanity: dragging a selection keeps its layout; only the grabbed item snaps; Alt moves freely',
    fn() {
        const ed = newEditor();
        const a = drag(ed, 'rect', 100, 100, 260, 200);
        const b = drag(ed, 'rect', 400, 100, 560, 200);
        // off-grid positions, as Mermaid or an agent produce
        a.x = 103;
        a.y = 101;
        b.x = 411;
        b.y = 107;
        ed.command('setTool', 'select');
        ed.selection = [a.id, b.id];
        const grab = ed.worldToScreen(a.x + 20, a.y + 20);
        ed.pointerDown(grab.x, grab.y, {button: 'left', time: 1000});
        ed.pointerMove(grab.x + 37, grab.y + 21, {button: 'left'});
        ed.pointerUp(grab.x + 37, grab.y + 21, {button: 'left', time: 1100});
        assert(a.x % 16 === 0 && a.y % 16 === 0, `grabbed item should land on the grid, is at ${a.x},${a.y}`);
        assert(
            b.x - a.x === 308 && b.y - a.y === 6,
            `selection layout changed: offset ${b.x - a.x},${b.y - a.y}`
        );

        const ax = a.x,
            ay = a.y;
        const grab2 = ed.worldToScreen(a.x + 20, a.y + 20);
        ed.pointerDown(grab2.x, grab2.y, {button: 'left', time: 3000});
        ed.pointerMove(grab2.x + 5, grab2.y + 3, {button: 'left', alt: true});
        ed.pointerUp(grab2.x + 5, grab2.y + 3, {button: 'left', alt: true, time: 3100});
        assert(
            Math.abs(a.x - ax - 5) < 1e-6 && Math.abs(a.y - ay - 3) < 1e-6,
            `Alt drag should move freely, moved ${a.x - ax},${a.y - ay}`
        );
    },
});

tests.push({
    name: 'sanity: undo keeps the current pan and zoom',
    fn() {
        const ed = newEditor();
        drag(ed, 'rect', 100, 100, 260, 200);
        ed.command('zoomIn');
        ed.page.view.x = 300;
        const view = JSON.stringify(ed.page.view);
        ed.key('z', {ctrl: true});
        assert(ed.page.shapes.length === 0, 'undo did not remove the box');
        assert(
            JSON.stringify(ed.page.view) === view,
            `undo moved the view to ${JSON.stringify(ed.page.view)}`
        );
    },
});

tests.push({
    name: 'sanity: undoing a new page while on it shows a page that exists',
    fn() {
        const ed = newEditor();
        drag(ed, 'rect', 100, 100, 260, 200);
        ed.command('addPage', 'Notes');
        ed.key('z', {ctrl: true});
        assert(
            ed.doc.pages.length === 1 && ed.pageIndex === 0,
            `page ${ed.pageIndex} of ${ed.doc.pages.length}`
        );
        ed.render(THEME, {grid: true});
        ed.key('y', {ctrl: true});
        assert(ed.doc.pages.length === 2, 'redo did not bring the page back');
    },
});

tests.push({
    name: 'sanity: undo shows the page it changed and drops selections of removed items',
    fn() {
        const ed = newEditor();
        drag(ed, 'rect', 100, 100, 260, 200);
        ed.command('addPage', 'Notes');
        ed.command('switchPage', 0);
        drag(ed, 'rect', 400, 100, 560, 200);
        const box = ed.page.shapes[1];
        ed.selection = [box.id];
        ed.command('switchPage', 1);
        ed.key('z', {ctrl: true});
        assert(ed.pageIndex === 0, `undo changed page 0 but shows page ${ed.pageIndex}`);
        assert(ed.page.shapes.length === 1 && ed.selection.length === 0, `stale selection ${ed.selection}`);
    },
});

tests.push({
    name: 'sanity: an outside change is one undoable step, not a history reset',
    fn() {
        const ed = newEditor();
        drag(ed, 'rect', 100, 100, 260, 200);
        const outside = JSON.parse(ed.toJSON());
        outside.pages[0].shapes.push(
            Object.assign({}, outside.pages[0].shapes[0], {id: 'agent', x: 600, text: 'AGENT'})
        );
        ed.load(JSON.stringify(outside), {keepHistory: true});
        assert(ed.page.shapes.length === 2, 'outside change not loaded');
        ed.key('z', {ctrl: true});
        assert(ed.page.shapes.length === 1, 'Ctrl+Z should undo the outside change first');
        ed.key('z', {ctrl: true});
        assert(ed.page.shapes.length === 0, 'Ctrl+Z should then undo the box');
        ed.load(ed.toJSON(), {keepHistory: true});
        assert(
            !ed.history.canUndo || ed.history.past.length === 0,
            'reloading identical content added an undo step'
        );
    },
});
