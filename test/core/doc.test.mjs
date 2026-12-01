import {emptyDoc, normalizeItem, parseDoc, History} from '../../shared/core/doc.mjs';

function assert(value, message) {
    if (!value) {
        throw new Error(message);
    }
}
export var tests = [
    {
        name: 'creates an empty document',
        fn: function () {
            var d = emptyDoc();
            assert(d.version === 2 && d.pages.length === 1, 'empty doc');
        },
    },
    {
        name: 'normalizes common fields',
        fn: function () {
            var i = normalizeItem({type: 'rect'});
            assert(i.id && i.style.width === 1.5 && i.group === null, 'normalization');
        },
    },
    {
        name: 'migrates every v1 item kind',
        fn: function () {
            var v = ['rect', 'ellipse', 'diamond', 'db', 'line', 'arrow', 'pen', 'text'].map(function (t) {
                return t === 'pen'
                    ? {t: t, p: [0, 0, 1, 1]}
                    : t === 'text'
                      ? {t: t, text: 'x'}
                      : {t: t, x1: 1, y1: 2, x2: 4, y2: 6};
            });
            var d = parseDoc(v);
            assert(d.pages[0].shapes.length === 8 && d.pages[0].shapes[5].endHead === 'arrow', 'migration');
        },
    },
    {
        name: 'rejects garbage documents',
        fn: function () {
            assert(parseDoc('{bad').version === 2, 'garbage');
        },
    },
    {
        name: 'limits and undoes history',
        fn: function () {
            var h = new History(2),
                d = emptyDoc();
            h.checkpoint(d);
            h.checkpoint(d);
            h.checkpoint(d);
            assert(h.past.length === 2 && h.undo(d) && h.canRedo, 'history');
        },
    },
    {
        name: 'redoes and clears history',
        fn: function () {
            var h = new History(),
                d = emptyDoc();
            h.checkpoint(d);
            var old = h.undo(d);
            assert(old && h.redo(d) && h.canUndo, 'redo');
            h.clear();
            assert(!h.canUndo && !h.canRedo, 'clear');
        },
    },
    {
        name: 'normalizes missing page lists',
        fn: function () {
            var d = parseDoc({version: 2, pages: []});
            assert(d.pages.length === 1, 'page fallback');
        },
    },
];
