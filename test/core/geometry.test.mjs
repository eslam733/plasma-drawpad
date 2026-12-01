import {
    itemBounds,
    hitItem,
    ellipsePath,
    flattenPath,
    pointInPolygon,
    rayOutlineIntersection,
} from '../../shared/core/geometry.mjs';
function assert(value, message) {
    if (!value) {
        throw new Error(message);
    }
}
function box(rot) {
    return {type: 'rect', x: 10, y: 10, w: 80, h: 40, rot: rot, style: {radius: 0}};
}
export var tests = [
    {
        name: 'approximates ellipses with closed cubic paths',
        fn: function () {
            var p = ellipsePath(0, 0, 10, 5);
            assert(p.length === 6 && p[5][0] === 'Z', 'ellipse');
        },
    },
    {
        name: 'flattens cubic paths',
        fn: function () {
            assert(flattenPath(ellipsePath(0, 0, 10, 5)).length === 1, 'flatten');
        },
    },
    {
        name: 'computes rotated bounds',
        fn: function () {
            var b = itemBounds(box(Math.PI / 2));
            assert(b.w > 39 && b.h > 79, 'rotated bounds');
        },
    },
    {
        name: 'hits the inside of rotated boxes',
        fn: function () {
            assert(hitItem(box(Math.PI / 2), 30, 50, 1), 'rotated hit');
        },
    },
    {
        name: 'tests polygons',
        fn: function () {
            assert(pointInPolygon(5, 5, [0, 0, 10, 0, 10, 10, 0, 10]), 'polygon');
        },
    },
    {
        name: 'clips rays to rotated outlines',
        fn: function () {
            var p = rayOutlineIntersection(box(Math.PI / 4), 0, 30, 50, 30);
            assert(p && p[0] > 0, 'ray');
        },
    },
    {
        name: 'hits pen strokes',
        fn: function () {
            assert(hitItem({type: 'pen', points: [0, 0, 10, 0]}, 5, 1, 2), 'pen');
        },
    },
    {
        name: 'bounds pen points',
        fn: function () {
            var b = itemBounds({type: 'pen', points: [2, 3, 8, 11]});
            assert(b.x === 2 && b.h === 8, 'pen bounds');
        },
    },
    {
        name: 'hits free connectors',
        fn: function () {
            assert(
                hitItem({type: 'connector', from: {x: 0, y: 0}, to: {x: 10, y: 0}}, 5, 1, 2),
                'connector hit'
            );
        },
    },
];
