import {shapeDef} from './shapes.mjs';

var KAPPA = 0.5522847498;

export function ellipsePath(cx, cy, rx, ry) {
    var kx = rx * KAPPA,
        ky = ry * KAPPA;
    return [
        ['M', cx + rx, cy],
        ['C', cx + rx, cy + ky, cx + kx, cy + ry, cx, cy + ry],
        ['C', cx - kx, cy + ry, cx - rx, cy + ky, cx - rx, cy],
        ['C', cx - rx, cy - ky, cx - kx, cy - ry, cx, cy - ry],
        ['C', cx + kx, cy - ry, cx + rx, cy - ky, cx + rx, cy],
        ['Z'],
    ];
}

export function arcPath(cx, cy, rx, ry, a0, a1) {
    var count = Math.max(1, Math.ceil(Math.abs(a1 - a0) / (Math.PI / 2)));
    var step = (a1 - a0) / count;
    var path = [];
    for (var i = 0; i < count; i += 1) {
        var a = a0 + i * step;
        var b = a + step;
        var t = (4 / 3) * Math.tan(step / 4);
        var p0 = [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
        var p3 = [cx + rx * Math.cos(b), cy + ry * Math.sin(b)];
        if (!i) {
            path.push(['M', p0[0], p0[1]]);
        }
        path.push([
            'C',
            p0[0] - t * rx * Math.sin(a),
            p0[1] + t * ry * Math.cos(a),
            p3[0] + t * rx * Math.sin(b),
            p3[1] - t * ry * Math.cos(b),
            p3[0],
            p3[1],
        ]);
    }
    return path;
}

export function transformPath(path, fn) {
    return path.map(function (s) {
        if (s[0] === 'Z') {
            return ['Z'];
        }
        var r = s.slice();
        for (var i = 1; i < r.length; i += 2) {
            var p = fn(r[i], r[i + 1]);
            r[i] = p[0];
            r[i + 1] = p[1];
        }
        return r;
    });
}
export function translatePath(path, dx, dy) {
    return transformPath(path, function (x, y) {
        return [x + dx, y + dy];
    });
}
export function rotatePath(path, cx, cy, a) {
    return transformPath(path, function (x, y) {
        var c = Math.cos(a),
            s = Math.sin(a);
        return [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c];
    });
}
export function scalePath(path, sx, sy) {
    return transformPath(path, function (x, y) {
        return [x * sx, y * sy];
    });
}

export function flattenPath(path, tolerance) {
    var out = [];
    var line = [];
    var flat = tolerance == null ? 0.5 : tolerance;
    function add(x, y) {
        if (!line.length || Math.hypot(x - line[line.length - 2], y - line[line.length - 1]) > flat / 4) {
            line.push(x, y);
        }
    }
    function cubic(p0, p1, p2, p3, depth) {
        var chord = Math.hypot(p3[0] - p0[0], p3[1] - p0[1]);
        var net =
            Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) +
            Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) +
            Math.hypot(p3[0] - p2[0], p3[1] - p2[1]);
        if (depth > 10 || net - chord <= flat) {
            add(p3[0], p3[1]);
            return;
        }
        var q = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2],
            r = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2],
            u = [(p2[0] + p3[0]) / 2, (p2[1] + p3[1]) / 2],
            s = [(q[0] + r[0]) / 2, (q[1] + r[1]) / 2],
            t = [(r[0] + u[0]) / 2, (r[1] + u[1]) / 2],
            m = [(s[0] + t[0]) / 2, (s[1] + t[1]) / 2];
        cubic(p0, q, s, m, depth + 1);
        cubic(m, t, u, p3, depth + 1);
    }
    path.forEach(function (s) {
        if (s[0] === 'M') {
            if (line.length) {
                out.push(line);
                line = [];
            }
            add(s[1], s[2]);
        } else if (s[0] === 'L') {
            add(s[1], s[2]);
        } else if (s[0] === 'C') {
            var p = [line[line.length - 2], line[line.length - 1]];
            cubic(p, [s[1], s[2]], [s[3], s[4]], [s[5], s[6]], 0);
        } else if (s[0] === 'Z' && line.length) {
            add(line[0], line[1]);
            out.push(line);
            line = [];
        }
    });
    if (line.length) {
        out.push(line);
    }
    return out;
}

export function pathBounds(path) {
    var p = flattenPath(path);
    var b = {x: Infinity, y: Infinity, w: 0, h: 0};
    p.forEach(function (line) {
        for (var i = 0; i < line.length; i += 2) {
            b.x = Math.min(b.x, line[i]);
            b.y = Math.min(b.y, line[i + 1]);
            b.w = Math.max(b.w, line[i]);
            b.h = Math.max(b.h, line[i + 1]);
        }
    });
    if (!isFinite(b.x)) {
        return {x: 0, y: 0, w: 0, h: 0};
    }
    return {x: b.x, y: b.y, w: b.w - b.x, h: b.h - b.y};
}

function localOutline(item) {
    var def = shapeDef(item.type);
    return def ? def.outline(item.w || 0, item.h || 0, item.style || {}) : [];
}
export function itemOutlineWorld(item) {
    if (
        !item ||
        item.type === 'pen' ||
        item.type === 'connector' ||
        item.type === 'text' ||
        item.type === 'image'
    ) {
        return [];
    }
    var p = translatePath(localOutline(item), item.x || 0, item.y || 0);
    return rotatePath(p, (item.x || 0) + (item.w || 0) / 2, (item.y || 0) + (item.h || 0) / 2, item.rot || 0);
}
export function itemBounds(item, measure, itemsById) {
    if (item.type === 'connector' && itemsById) {
        var c = item;
        var a = c.from.shape && itemsById[c.from.shape] ? itemsById[c.from.shape] : c.from;
        var b = c.to.shape && itemsById[c.to.shape] ? itemsById[c.to.shape] : c.to;
        var ax = a.x + (a.w || 0) / 2,
            ay = a.y + (a.h || 0) / 2,
            bx = b.x + (b.w || 0) / 2,
            by = b.y + (b.h || 0) / 2;
        return {x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(ax - bx), h: Math.abs(ay - by)};
    }
    if (item.type === 'pen') {
        var points = item.points || [];
        var path = [];
        for (var i = 0; i + 1 < points.length; i += 2) {
            path.push([i ? 'L' : 'M', points[i], points[i + 1]]);
        }
        return pathBounds(path);
    }
    if (item.type === 'text' || item.type === 'image') {
        var p = {x: item.x || 0, y: item.y || 0, w: item.w || 0, h: item.h || 0};
        return pathBounds(
            rotatePath(
                [
                    ['M', p.x, p.y],
                    ['L', p.x + p.w, p.y],
                    ['L', p.x + p.w, p.y + p.h],
                    ['L', p.x, p.y + p.h],
                    ['Z'],
                ],
                p.x + p.w / 2,
                p.y + p.h / 2,
                item.rot || 0
            )
        );
    }
    return pathBounds(itemOutlineWorld(item));
}
export function pointInPolygon(x, y, poly) {
    var inside = false;
    for (var i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
        var cross =
            poly[i + 1] > y !== poly[j + 1] > y &&
            x < ((poly[j] - poly[i]) * (y - poly[i + 1])) / (poly[j + 1] - poly[i + 1]) + poly[i];
        if (cross) {
            inside = !inside;
        }
    }
    return inside;
}
export function segDist(px, py, ax, ay, bx, by) {
    var dx = bx - ax,
        dy = by - ay,
        d = dx * dx + dy * dy;
    var t = d ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / d)) : 0;
    return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
export function segmentIntersection(a, b, c, d) {
    var den = (d[1] - c[1]) * (b[0] - a[0]) - (d[0] - c[0]) * (b[1] - a[1]);
    if (Math.abs(den) < 1e-8) {
        return null;
    }
    var u = ((d[0] - c[0]) * (a[1] - c[1]) - (d[1] - c[1]) * (a[0] - c[0])) / den;
    var v = ((b[0] - a[0]) * (a[1] - c[1]) - (b[1] - a[1]) * (a[0] - c[0])) / den;
    return u >= 0 && u <= 1 && v >= 0 && v <= 1 ? [a[0] + u * (b[0] - a[0]), a[1] + u * (b[1] - a[1])] : null;
}
export function hitItem(item, x, y, tol, measure) {
    var t = tol == null ? 4 : tol;
    if (item.type === 'pen' || item.type === 'connector') {
        var points = item.points || [];
        for (var i = 0; i + 3 < points.length; i += 2) {
            if (segDist(x, y, points[i], points[i + 1], points[i + 2], points[i + 3]) <= t) {
                return true;
            }
        }
        if (item.type === 'connector' && item.from && item.to && !item.from.shape && !item.to.shape) {
            return segDist(x, y, item.from.x, item.from.y, item.to.x, item.to.y) <= t;
        }
        return false;
    }
    var b = itemBounds(item, measure);
    if (
        (item.type === 'text' || item.type === 'image') &&
        x >= b.x - t &&
        x <= b.x + b.w + t &&
        y >= b.y - t &&
        y <= b.y + b.h + t
    ) {
        return true;
    }
    var poly = flattenPath(itemOutlineWorld(item))[0] || [];
    return (
        pointInPolygon(x, y, poly) ||
        poly.some(function (_, i) {
            return (
                i % 2 === 0 &&
                segDist(
                    x,
                    y,
                    poly[i],
                    poly[i + 1],
                    poly[(i + 2) % poly.length],
                    poly[(i + 3) % poly.length]
                ) <= t
            );
        })
    );
}
export function rayOutlineIntersection(item, fromX, fromY, toX, toY) {
    var p = [fromX, fromY],
        q = [toX, toY],
        lines = flattenPath(itemOutlineWorld(item)),
        best = null,
        dist = Infinity;
    lines.forEach(function (line) {
        for (var i = 0; i + 3 < line.length; i += 2) {
            var hit = segmentIntersection(p, q, [line[i], line[i + 1]], [line[i + 2], line[i + 3]]);
            if (hit) {
                var d = Math.hypot(hit[0] - fromX, hit[1] - fromY);
                if (d < dist) {
                    best = hit;
                    dist = d;
                }
            }
        }
    });
    return best;
}
export function rectsIntersect(a, b) {
    return a.x <= b.x + b.w && a.x + a.w >= b.x && a.y <= b.y + b.h && a.y + a.h >= b.y;
}
export function rectContains(a, b) {
    return b.x >= a.x && b.y >= a.y && b.x + b.w <= a.x + a.w && b.y + b.h <= a.y + a.h;
}
export function unionRects(a, b) {
    var x = Math.min(a.x, b.x),
        y = Math.min(a.y, b.y),
        r = Math.max(a.x + a.w, b.x + b.w),
        d = Math.max(a.y + a.h, b.y + b.h);
    return {x: x, y: y, w: r - x, h: d - y};
}
export function snap(v, grid) {
    return grid ? Math.round(v / grid) * grid : v;
}
