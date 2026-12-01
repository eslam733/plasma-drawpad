import {CATALOG, shapeDef} from '../../shared/core/shapes.mjs';
import {pathBounds} from '../../shared/core/geometry.mjs';
function assert(value, message) {
    if (!value) {
        throw new Error(message);
    }
}
export var tests = [
    {
        name: 'contains all catalog types',
        fn: function () {
            assert(CATALOG.length === 18 && shapeDef('phone'), 'catalog');
        },
    },
    {
        name: 'every catalog outline is closed and positive',
        fn: function () {
            CATALOG.forEach(function (d) {
                var p = d.outline(160, 100, {});
                assert(p[p.length - 1][0] === 'Z', d.type + ' open');
                var b = pathBounds(p);
                assert(b.w > 0 && b.h > 0, d.type + ' bounds');
            });
        },
    },
    {
        name: 'every catalog has text placement',
        fn: function () {
            CATALOG.forEach(function (d) {
                var b = d.textBox(160, 100);
                assert(b.w > 0 && b.h > 0, d.type + ' text');
            });
        },
    },
    {
        name: 'detail paths are present for specialist shapes',
        fn: function () {
            ['db', 'cache', 'server', 'browser', 'phone', 'note'].forEach(function (t) {
                assert(shapeDef(t).details(160, 100, {}).length > 0, t + ' detail');
            });
        },
    },
    {
        name: 'db and queue cylinder details',
        fn: function () {
            var dbDet = shapeDef('db').details(100, 100, {});
            assert(dbDet[0][0][0] === 'M' && dbDet[0][dbDet[0].length - 1][0] === 'C', 'db detail is arc');
            var qDet = shapeDef('queue').details(100, 100, {});
            assert(qDet[0][0][0] === 'M' && qDet[0][qDet[0].length - 1][0] === 'C', 'queue detail is arc');

            var d = Math.min(100 / 4, 100 / 2); // 25
            var pts = qDet[0];
            for (var i = 0; i < pts.length; i++) {
                var pt = pts[i];
                for (var j = 1; j < pt.length; j += 2) {
                    assert(pt[j] >= 0 && pt[j] <= 2 * d, 'queue rim x-extent must stay within left 2*rx');
                }
            }
        },
    },
    {
        name: 'specialist shapes avoid text overlap',
        fn: function () {
            var cacheBox = shapeDef('cache').textBox(100, 100);
            assert(cacheBox.x > 0 && cacheBox.y > 0, 'cache box');
            var lbBox = shapeDef('loadbalancer').textBox(100, 100);
            assert(lbBox.x > 20, 'lb box shifted right');
            var serverBox = shapeDef('server').textBox(100, 100);
            assert(serverBox.x > 20, 'server box shifted right');
        },
    },
    {
        name: 'frame has proper top tab',
        fn: function () {
            var fakeMeasure = function () {
                return 50;
            };
            var tb = shapeDef('frame').textBox(200, 200, {}, {text: 'Title'}, fakeMeasure);
            assert(tb.h === 24, 'frame tab height');
            assert(tb.w >= 80, 'frame tab width minimum');
        },
    },
];
