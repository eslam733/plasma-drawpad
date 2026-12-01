import {rng, roughen} from '../../shared/core/sketch.mjs';
function assert(value, message) {
    if (!value) {
        throw new Error(message);
    }
}
export var tests = [
    {
        name: 'seeded rng is deterministic',
        fn: function () {
            var a = rng('x'),
                b = rng('x');
            assert(a() === b() && a() === b(), 'rng');
        },
    },
    {
        name: 'roughen returns two paths',
        fn: function () {
            var p = [
                ['M', 0, 0],
                ['L', 20, 0],
                ['L', 20, 20],
            ];
            var r = roughen(p, 'shape');
            assert(r.length === 2 && r[0].length === 3, 'roughen');
        },
    },
    {
        name: 'roughen is deterministic',
        fn: function () {
            var p = [
                ['M', 0, 0],
                ['L', 20, 0],
            ];
            assert(JSON.stringify(roughen(p, 'a')) === JSON.stringify(roughen(p, 'a')), 'rough determinism');
        },
    },
];
