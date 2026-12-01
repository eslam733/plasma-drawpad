import {
    anchorPoint,
    anchorNormal,
    resolveEnds,
    routePoints,
    connectorPath,
    arrowHead,
} from '../../shared/core/connectors.mjs';
function assert(value, message) {
    if (!value) {
        throw new Error(message);
    }
}
var a = {type: 'rect', x: 0, y: 0, w: 80, h: 50, rot: Math.PI / 6, style: {radius: 0}};
var b = {type: 'rect', x: 180, y: 80, w: 80, h: 50, rot: 0, style: {radius: 0}};
export var tests = [
    {
        name: 'anchors use rotated outline sides',
        fn: function () {
            var p = anchorPoint(a, 'n'),
                n = anchorNormal(a, 'n');
            assert(p[1] < 10 && n[1] < 0, 'anchor');
        },
    },
    {
        name: 'resolves bound and free ends',
        fn: function () {
            var e = resolveEnds({from: {shape: 'a', anchor: 'auto'}, to: {x: 300, y: 100}}, {a: a});
            assert(e.x1 > 0 && e.x2 === 300, 'ends');
        },
    },
    {
        name: 'routes every orthogonal side pairing',
        fn: function () {
            ['n', 'e', 's', 'w'].forEach(function (x) {
                ['n', 'e', 's', 'w'].forEach(function (y) {
                    var p = routePoints(
                        {route: 'elbow'},
                        {x1: 0, y1: 0, x2: 100, y2: 100, n1: anchorNormal(a, x), n2: anchorNormal(a, y)}
                    );
                    assert(p.length <= 5 && p.length >= 2, x + y);
                });
            });
        },
    },
    {
        name: 'creates cubic curved routes',
        fn: function () {
            assert(
                routePoints(
                    {route: 'curved'},
                    {x1: 0, y1: 0, x2: 10, y2: 10, n1: [1, 0], n2: [-1, 0]}
                )[1][0] === 'C',
                'curve'
            );
        },
    },
    {
        name: 'inserts line jumps over earlier connectors',
        fn: function () {
            var c = {route: 'straight', from: {x: 0, y: 0}, to: {x: 100, y: 0}};
            var p = connectorPath(c, {}, [
                [
                    [50, -20],
                    [50, 20],
                ],
            ]);
            assert(
                p.some(function (s) {
                    return s[0] === 'C';
                }),
                'jump'
            );
        },
    },
    {
        name: 'never jumps over its own segments or endpoints',
        fn: function () {
            var c = {route: 'elbow', from: {x: 0, y: 0}, to: {x: 100, y: 100}};
            var p = connectorPath(c, {}, [
                [
                    [0, 0],
                    [100, 0],
                    [100, 100],
                ],
                [
                    [100, 0],
                    [200, 0],
                ],
            ]);
            assert(
                !p.some(function (s) {
                    return s[0] === 'C';
                }),
                'no jump'
            );
        },
    },
    {
        name: 'builds distinct arrowhead kinds',
        fn: function () {
            var kinds = ['none', 'arrow', 'open', 'triangle', 'diamond', 'circle'];
            var paths = kinds.map(function (k) {
                return JSON.stringify(arrowHead(k, 0, 0, 0, 2).path);
            });
            assert(new Set(paths).size === 6, 'heads');
        },
    },
    {
        name: 'routes a straight connector',
        fn: function () {
            var p = routePoints({route: 'straight'}, {x1: 0, y1: 0, x2: 20, y2: 0, n1: [1, 0], n2: [-1, 0]});
            assert(p.length === 2 && p[1][0] === 20, 'route');
        },
    },
];
