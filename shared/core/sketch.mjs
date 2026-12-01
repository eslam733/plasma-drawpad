import {flattenPath} from './geometry.mjs';

function hash(seed) {
    var h = 2166136261;
    String(seed)
        .split('')
        .forEach(function (ch) {
            h ^= ch.charCodeAt(0);
            h = Math.imul(h, 16777619);
        });
    return h >>> 0;
}
export function rng(seed) {
    var state = hash(seed);
    return function () {
        state += 0x6d2b79f5;
        var t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
export function roughen(path, seed, amount) {
    var random = rng(seed),
        scale = amount == null ? 1.2 : amount,
        subpaths = flattenPath(path);
    var result = [[], []];
    for (var k = 0; k < 2; k += 1) {
        subpaths.forEach(function (lines) {
            if (lines.length >= 2) {
                result[k].push(['M', lines[0], lines[1]]);
                for (var i = 2; i < lines.length; i += 2) {
                    result[k].push([
                        'L',
                        lines[i] + (random() - 0.5) * scale,
                        lines[i + 1] + (random() - 0.5) * scale,
                    ]);
                }
            }
        });
    }
    return result;
}
