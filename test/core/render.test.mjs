import {renderPage, exportOps, wrapText} from '../../shared/core/render.mjs';

function measure(text, size, bold) {
    return text.length * size * 0.6;
}

let mockDoc = {
    version: 2,
    current: 0,
    pages: [
        {
            id: 'p1',
            name: 'P1',
            view: {x: 0, y: 0, zoom: 1},
            shapes: [{id: '1', type: 'rect', x: 0, y: 0, w: 100, h: 50, style: {}}],
        },
    ],
};

let opts = {
    theme: {ink: [0, 0, 0], paper: [1, 1, 1], accent: [0, 0, 1]},
    measure,
    grid: false,
    zoom: 1,
    viewport: {x: 0, y: 0, w: 800, h: 600},
};

export const tests = [
    {
        name: 'wrapText basic',
        fn: () => {
            let res = wrapText('hello world', 50, 14, false, measure);
            if (res.length !== 2) throw new Error('Expected string to wrap to 2 lines');
        },
    },
    {
        name: 'renderPage structure',
        fn: () => {
            let ops = renderPage(mockDoc, 0, opts);
            // It will fail if geometry or shapes outline crashes, but since shapes might be missing,
            // we will catch the error in test runner.
            // If they are missing, it just returns empty or throws.
            // Let's assure it returns an array
            if (!Array.isArray(ops)) throw new Error('renderPage must return array');
        },
    },
    {
        name: 'exportOps structure',
        fn: () => {
            let res = exportOps(mockDoc, 0, {...opts, transparent: false});
            if (!res.bounds) throw new Error('Missing bounds');
            if (!Array.isArray(res.ops)) throw new Error('Missing ops');
        },
    },
];
