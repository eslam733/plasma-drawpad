import {flattenPath, rayOutlineIntersection, segmentIntersection} from './geometry.mjs';

function center(shape) {
    return [shape.x + shape.w / 2, shape.y + shape.h / 2];
}
function rotate(vx, vy, a) {
    return [vx * Math.cos(a) - vy * Math.sin(a), vx * Math.sin(a) + vy * Math.cos(a)];
}

export function anchorPoint(shape, anchor) {
    var c = center(shape);
    var local = {
        n: [shape.w / 2, 0],
        e: [shape.w, shape.h / 2],
        s: [shape.w / 2, shape.h],
        w: [0, shape.h / 2],
    }[anchor] || [shape.w / 2, shape.h / 2];
    return rotate(local[0] - shape.w / 2, local[1] - shape.h / 2, shape.rot || 0).map(function (v, i) {
        return v + c[i];
    });
}
export function anchorNormal(shape, anchor) {
    var n = {n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0]}[anchor] || [1, 0];
    return rotate(n[0], n[1], shape.rot || 0);
}

function resolveEnd(end, other, items, route) {
    var shape = end.shape && items[end.shape];
    if (!shape) {
        return [end.x || 0, end.y || 0, [0, 0]];
    }
    var c = center(shape);
    var anchor = end.anchor || 'auto';
    if (anchor === 'auto') {
        var hit = rayOutlineIntersection(shape, other[0], other[1], c[0], c[1]);
        var p = hit || c;
        var dx = p[0] - c[0],
            dy = p[1] - c[1];
        var len = Math.hypot(dx, dy);
        var nx = len ? dx / len : 1;
        var ny = len ? dy / len : 0;
        if (route === 'elbow') {
            if (Math.abs(nx) > Math.abs(ny)) {
                nx = nx > 0 ? 1 : -1;
                ny = 0;
            } else {
                nx = 0;
                ny = ny > 0 ? 1 : -1;
            }
        }
        return [p[0], p[1], [nx, ny]];
    }
    return anchorPoint(shape, anchor).concat([anchorNormal(shape, anchor)]);
}
export function resolveEnds(conn, itemsById) {
    var to =
        conn.to.shape && itemsById[conn.to.shape]
            ? center(itemsById[conn.to.shape])
            : [conn.to.x || 0, conn.to.y || 0];
    var from =
        conn.from.shape && itemsById[conn.from.shape]
            ? center(itemsById[conn.from.shape])
            : [conn.from.x || 0, conn.from.y || 0];
    var a = resolveEnd(conn.from, to, itemsById, conn.route);
    var b = resolveEnd(conn.to, from, itemsById, conn.route);
    return {x1: a[0], y1: a[1], x2: b[0], y2: b[1], n1: a[2], n2: b[2]};
}

function orthogonal(ends) {
    var a = [ends.x1, ends.y1],
        b = [ends.x2, ends.y2],
        n1 = ends.n1,
        n2 = ends.n2;
    var p1 = [a[0] + n1[0] * 16, a[1] + n1[1] * 16],
        p2 = [b[0] + n2[0] * 16, b[1] + n2[1] * 16];
    var horizontal = Math.abs(n1[0]) > 0.5;
    var middle = horizontal ? [p2[0], p1[1]] : [p1[0], p2[1]];
    var points = [a, p1, middle, p2, b];
    return points.filter(function (p, i) {
        return !i || p[0] !== points[i - 1][0] || p[1] !== points[i - 1][1];
    });
}
export function routePoints(conn, ends) {
    if (conn.route === 'curved') {
        var dist = Math.hypot(ends.x2 - ends.x1, ends.y2 - ends.y1);
        var ctrl = Math.min(120, dist * 0.4);
        var p1 = [ends.x1 + ends.n1[0] * ctrl, ends.y1 + ends.n1[1] * ctrl];
        var p2 = [ends.x2 + ends.n2[0] * ctrl, ends.y2 + ends.n2[1] * ctrl];
        return [
            ['M', ends.x1, ends.y1],
            ['C', p1[0], p1[1], p2[0], p2[1], ends.x2, ends.y2],
        ];
    }
    if (conn.route === 'elbow') {
        return orthogonal(ends);
    }
    return [
        [ends.x1, ends.y1],
        [ends.x2, ends.y2],
    ];
}
export function arrowHead(kind, tipX, tipY, angle, width) {
    var size = Math.max(7, width * 4);
    var left = [tipX - size * Math.cos(angle - 0.45), tipY - size * Math.sin(angle - 0.45)];
    var right = [tipX - size * Math.cos(angle + 0.45), tipY - size * Math.sin(angle + 0.45)];
    if (kind === 'none') {
        return {path: [], filled: false};
    }
    if (kind === 'open') {
        return {
            path: [
                ['M', left[0], left[1]],
                ['L', tipX, tipY],
                ['L', right[0], right[1]],
            ],
            filled: false,
        };
    }
    if (kind === 'circle') {
        return {
            path: [
                ['M', tipX - size / 2, tipY],
                [
                    'C',
                    tipX - size / 2,
                    tipY - size / 2,
                    tipX + size / 2,
                    tipY - size / 2,
                    tipX + size / 2,
                    tipY,
                ],
                [
                    'C',
                    tipX + size / 2,
                    tipY + size / 2,
                    tipX - size / 2,
                    tipY + size / 2,
                    tipX - size / 2,
                    tipY,
                ],
                ['Z'],
            ],
            filled: true,
        };
    }
    if (kind === 'diamond') {
        var back = [tipX - size * Math.cos(angle), tipY - size * Math.sin(angle)];
        return {
            path: [
                ['M', tipX, tipY],
                ['L', left[0], left[1]],
                ['L', back[0], back[1]],
                ['L', right[0], right[1]],
                ['Z'],
            ],
            filled: true,
        };
    }
    if (kind === 'triangle') {
        return {
            path: [
                ['M', tipX, tipY],
                ['L', left[0], left[1]],
                ['L', right[0], right[1]],
            ],
            filled: false,
        };
    }
    return {
        path: [['M', tipX, tipY], ['L', left[0], left[1]], ['L', right[0], right[1]], ['Z']],
        filled: true,
    };
}
export function connectorPath(conn, itemsById, jumpsOver) {
    var path = routePoints(conn, resolveEnds(conn, itemsById));
    if (conn.route === 'curved') {
        return path;
    }
    var points = path,
        result = [['M', points[0][0], points[0][1]]];
    for (var i = 1; i < points.length; i += 1) {
        var a = points[i - 1],
            b = points[i];
        var cuts = [];
        if (jumpsOver && jumpsOver.length) {
            jumpsOver.forEach(function (other) {
                var isSame =
                    other.length === points.length &&
                    other.every(function (pt, idx) {
                        return (
                            Math.abs(pt[0] - points[idx][0]) < 1e-4 && Math.abs(pt[1] - points[idx][1]) < 1e-4
                        );
                    });
                if (isSame) return;
                for (var j = 0; j + 1 < other.length; j += 1) {
                    var hit = segmentIntersection(a, b, other[j], other[j + 1]);
                    if (hit) {
                        var isEndpoint =
                            (Math.abs(hit[0] - a[0]) < 1e-4 && Math.abs(hit[1] - a[1]) < 1e-4) ||
                            (Math.abs(hit[0] - b[0]) < 1e-4 && Math.abs(hit[1] - b[1]) < 1e-4) ||
                            (Math.abs(hit[0] - other[j][0]) < 1e-4 &&
                                Math.abs(hit[1] - other[j][1]) < 1e-4) ||
                            (Math.abs(hit[0] - other[j + 1][0]) < 1e-4 &&
                                Math.abs(hit[1] - other[j + 1][1]) < 1e-4);
                        if (!isEndpoint) {
                            cuts.push(hit);
                        }
                    }
                }
            });
            cuts.sort(function (u, v) {
                return Math.hypot(u[0] - a[0], u[1] - a[1]) - Math.hypot(v[0] - a[0], v[1] - a[1]);
            });
        }
        cuts.forEach(function (hit) {
            var dx = b[0] - a[0],
                dy = b[1] - a[1],
                len = Math.hypot(dx, dy),
                nx = -dy / len,
                ny = dx / len;
            result.push(['L', hit[0] - (dx / len) * 5, hit[1] - (dy / len) * 5]);
            result.push([
                'C',
                hit[0] - nx * 5,
                hit[1] - ny * 5,
                hit[0] + nx * 5,
                hit[1] + ny * 5,
                hit[0] + (dx / len) * 5,
                hit[1] + (dy / len) * 5,
            ]);
        });
        result.push(['L', b[0], b[1]]);
    }
    return result;
}
export function labelPoint(conn, path) {
    var p = flattenPath(path)[0] || [],
        total = 0;
    for (var i = 0; i + 3 < p.length; i += 2) {
        total += Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]);
    }
    var half = total / 2;
    for (var j = 0; j + 3 < p.length; j += 2) {
        var len = Math.hypot(p[j + 2] - p[j], p[j + 3] - p[j + 1]);
        if (half <= len) {
            var t = len ? half / len : 0;
            return {x: p[j] + (p[j + 2] - p[j]) * t, y: p[j + 1] + (p[j + 3] - p[j + 1]) * t};
        }
        half -= len;
    }
    return {x: p[0] || 0, y: p[1] || 0};
}
