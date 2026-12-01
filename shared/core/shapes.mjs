import {ellipsePath, arcPath} from './geometry.mjs';

function rect(w, h, style) {
    var r = Math.min(style.radius || 0, w / 2, h / 2);
    if (!r) {
        return [['M', 0, 0], ['L', w, 0], ['L', w, h], ['L', 0, h], ['Z']];
    }
    return [
        ['M', r, 0],
        ['L', w - r, 0],
        ['C', w - r / 2, 0, w, r / 2, w, r],
        ['L', w, h - r],
        ['C', w, h - r / 2, w - r / 2, h, w - r, h],
        ['L', r, h],
        ['C', r / 2, h, 0, h - r / 2, 0, h - r],
        ['L', 0, r],
        ['C', 0, r / 2, r / 2, 0, r, 0],
        ['Z'],
    ];
}

function line(x1, y1, x2, y2) {
    return [
        ['M', x1, y1],
        ['L', x2, y2],
    ];
}
function polygon(points) {
    var p = [['M', points[0], points[1]]];
    for (var i = 2; i < points.length; i += 2) {
        p.push(['L', points[i], points[i + 1]]);
    }
    p.push(['Z']);
    return p;
}
function ellipse(w, h) {
    return ellipsePath(w / 2, h / 2, w / 2, h / 2);
}

function cylinder(w, h, horizontal) {
    var d = horizontal ? Math.min(w / 4, h / 2) : Math.min(h / 4, w / 2);
    if (horizontal) {
        var leftArc = arcPath(d, h / 2, d, h / 2, Math.PI / 2, 1.5 * Math.PI);
        var rightArc = arcPath(w - d, h / 2, d, h / 2, -Math.PI / 2, Math.PI / 2);
        var pathH = [leftArc[0]];
        for (var i = 1; i < leftArc.length; i++) pathH.push(leftArc[i]);
        pathH.push(['L', w - d, 0]);
        for (var j = 1; j < rightArc.length; j++) pathH.push(rightArc[j]);
        pathH.push(['Z']);
        return pathH;
    }
    var topArc = arcPath(w / 2, d, w / 2, d, Math.PI, 2 * Math.PI);
    var bottomArc = arcPath(w / 2, h - d, w / 2, d, 0, Math.PI);
    var pathV = [topArc[0]];
    for (var k = 1; k < topArc.length; k++) pathV.push(topArc[k]);
    pathV.push(['L', w, h - d]);
    for (var l = 1; l < bottomArc.length; l++) pathV.push(bottomArc[l]);
    pathV.push(['Z']);
    return pathV;
}

function textBox(w, h) {
    return {x: w * 0.12, y: h * 0.2, w: w * 0.76, h: h * 0.6};
}
function def(type, name, key, size, outline, details, box, valign, defaults, keepAspect) {
    return {
        type: type,
        name: name,
        key: key,
        size: size,
        outline: outline,
        details:
            details ||
            function () {
                return [];
            },
        textBox: box || textBox,
        textValign: valign || 'middle',
        defaults: defaults || {},
        keepAspect: !!keepAspect,
    };
}

function cloud(w, h) {
    return [
        ['M', w * 0.18, h * 0.72],
        ['C', 0, h * 0.72, 0, h * 0.38, w * 0.25, h * 0.38],
        ['C', w * 0.28, 0, w * 0.7, 0, w * 0.72, h * 0.34],
        ['C', w, h * 0.3, w, h * 0.75, w * 0.78, h * 0.75],
        ['L', w * 0.18, h * 0.72],
        ['Z'],
    ];
}
function actor(w, h) {
    var r = Math.min(w, h) * 0.13,
        cx = w / 2,
        head = h * 0.16;
    return ellipsePath(cx, head, r, r).concat(
        line(cx, head + r, cx, h * 0.65),
        line(cx, h * 0.34, w * 0.25, h * 0.5),
        line(cx, h * 0.34, w * 0.75, h * 0.5),
        line(cx, h * 0.65, w * 0.25, h * 0.9),
        line(cx, h * 0.65, w * 0.75, h * 0.9)
    );
}
function actorOutline(w, h) {
    return ellipsePath(w / 2, h * 0.16, Math.min(w, h) * 0.13, Math.min(w, h) * 0.13);
}
function actorDetails(w, h) {
    return [
        line(w / 2, h * 0.28, w / 2, h * 0.65),
        line(w / 2, h * 0.36, w * 0.25, h * 0.5),
        line(w / 2, h * 0.36, w * 0.75, h * 0.5),
        line(w / 2, h * 0.65, w * 0.25, h * 0.9),
        line(w / 2, h * 0.65, w * 0.75, h * 0.9),
    ];
}
function standardBox(w, h) {
    return rect(w, h, {radius: 8});
}

// The load balancer's fan icon: centre and size that keep it 8 px inside any box.
function balancerIcon(w, h) {
    var r = Math.max(2, Math.min(h * 0.25, w * 0.12, h * 0.5 - 8));
    return {cx: Math.max(w * 0.2, 8 + r), cy: h * 0.5, r: r};
}

export var CATALOG = [
    def('rect', 'Rectangle', 'R', [160, 96], standardBox),
    def('ellipse', 'Ellipse', 'O', [160, 96], ellipse),
    def('diamond', 'Diamond', 'D', [160, 112], function (w, h) {
        return polygon([w / 2, 0, w, h / 2, w / 2, h, 0, h / 2]);
    }),
    def(
        'db',
        'Database',
        'B',
        [160, 112],
        function (w, h) {
            return cylinder(w, h, false);
        },
        function (w, h) {
            return [arcPath(w / 2, Math.min(h / 4, w / 2), w / 2, Math.min(h / 4, w / 2), 0, Math.PI)];
        },
        function (w, h) {
            // below the front rim, so the label never crosses it
            var d = Math.min(h / 4, w / 2);
            return {x: w * 0.1, y: 2 * d, w: w * 0.8, h: Math.max(h - 2.5 * d, h * 0.3)};
        }
    ),
    def(
        'queue',
        'Queue',
        null,
        [160, 80],
        function (w, h) {
            return cylinder(w, h, true);
        },
        function (w, h) {
            return [
                arcPath(
                    Math.min(w / 4, h / 2),
                    h / 2,
                    Math.min(w / 4, h / 2),
                    h / 2,
                    -Math.PI / 2,
                    Math.PI / 2
                ),
            ];
        }
    ),
    def(
        'cache',
        'Cache',
        null,
        [160, 96],
        function (w, h) {
            return cylinder(w, h, false);
        },
        function (w, h) {
            return [
                polygon([
                    w * 0.8,
                    h * 0.1,
                    w * 0.7,
                    h * 0.25,
                    w * 0.8,
                    h * 0.25,
                    w * 0.7,
                    h * 0.4,
                    w * 0.9,
                    h * 0.2,
                    w * 0.8,
                    h * 0.2,
                ]),
            ];
        },
        function (w, h) {
            return {x: w * 0.1, y: h * 0.3, w: w * 0.6, h: h * 0.6};
        }
    ),
    def(
        'loadbalancer',
        'Load balancer',
        null,
        [180, 80],
        function (w, h) {
            return rect(w, h, {radius: 14});
        },
        function (w, h) {
            var icon = balancerIcon(w, h),
                cx = icon.cx,
                cy = icon.cy,
                r = icon.r;
            return [
                line(cx, cy, cx - r * 0.7, cy + r * 0.7),
                line(cx, cy, cx, cy + r),
                line(cx, cy, cx + r * 0.7, cy + r * 0.7),
                line(cx - r * 0.7, cy + r * 0.7, cx - r, cy + r * 0.4),
                line(cx - r * 0.7, cy + r * 0.7, cx - r * 0.4, cy + r * 0.4),
                line(cx, cy + r, cx - r * 0.2, cy + r * 0.7),
                line(cx, cy + r, cx + r * 0.2, cy + r * 0.7),
                line(cx + r * 0.7, cy + r * 0.7, cx + r * 0.4, cy + r * 0.4),
                line(cx + r * 0.7, cy + r * 0.7, cx + r, cy + r * 0.4),
            ];
        },
        function (w, h) {
            var icon = balancerIcon(w, h);
            var left = Math.max(w * 0.35, icon.cx + icon.r + 6);
            return {x: left, y: h * 0.1, w: Math.max(10, w * 0.95 - left), h: h * 0.8};
        }
    ),
    def('cloud', 'Cloud', null, [160, 96], cloud),
    def(
        'actor',
        'Actor',
        null,
        [96, 144],
        actorOutline,
        actorDetails,
        function (w, h) {
            return {x: 0, y: h * 0.92, w: w, h: h * 0.08};
        },
        'below',
        {},
        true
    ),
    def(
        'server',
        'Server',
        null,
        [180, 96],
        standardBox,
        function (w, h) {
            return [
                line(w * 0.1, h * 0.3, w * 0.3, h * 0.3),
                line(w * 0.1, h * 0.5, w * 0.3, h * 0.5),
                line(w * 0.1, h * 0.7, w * 0.3, h * 0.7),
                ellipsePath(w * 0.2, h * 0.2, 2, 2),
                ellipsePath(w * 0.2, h * 0.4, 2, 2),
                ellipsePath(w * 0.2, h * 0.6, 2, 2),
            ];
        },
        function (w, h) {
            return {x: w * 0.35, y: h * 0.1, w: w * 0.6, h: h * 0.8};
        }
    ),
    def('browser', 'Browser', null, [180, 112], standardBox, function (w, h) {
        return [
            line(0, h * 0.25, w, h * 0.25),
            ellipsePath(w * 0.1, h * 0.12, 3, 3),
            ellipsePath(w * 0.15, h * 0.12, 3, 3),
            ellipsePath(w * 0.2, h * 0.12, 3, 3),
            rect(w * 0.3, h * 0.12, {radius: 3}).map(function (s) {
                if (s[0] === 'Z') {
                    return s;
                }
                var r = s.slice();
                for (var i = 1; i < r.length; i += 2) {
                    r[i] += w * 0.3;
                    r[i + 1] += h * 0.06;
                }
                return r;
            }),
        ];
    }),
    def(
        'phone',
        'Phone',
        null,
        [88, 160],
        function (w, h) {
            return rect(w, h, {radius: 14});
        },
        function (w, h) {
            return [line(w * 0.35, h * 0.06, w * 0.65, h * 0.06), line(w * 0.3, h * 0.94, w * 0.7, h * 0.94)];
        },
        textBox,
        'middle',
        {},
        true
    ),
    def(
        'frame',
        'Frame',
        'F',
        [320, 200],
        function (w, h) {
            return rect(w, h, {radius: 4});
        },
        function (w, h, style, item, measure) {
            var tw = 80;
            if (item && item.text && measure) {
                var size = (style && style.fontSize) || 14;
                tw = Math.max(80, measure(item.text, size, style && style.bold) + 32);
            }
            return [[['M', 0, 0], ['L', tw, 0], ['L', tw, 24], ['L', 0, 24], ['Z']]];
        },
        function (w, h, style, item, measure) {
            var tw = 80;
            if (item && item.text && measure) {
                var size = (style && style.fontSize) || 14;
                tw = Math.max(80, measure(item.text, size, style && style.bold) + 32);
            }
            return {x: 0, y: 0, w: tw, h: 24};
        },
        'top',
        {dash: 'dashed'}
    ),
    def(
        'note',
        'Sticky note',
        'N',
        [160, 128],
        function (w, h) {
            return polygon([0, 0, w * 0.76, 0, w, h * 0.24, w, h, 0, h]);
        },
        function (w, h) {
            return [line(w * 0.76, 0, w * 0.76, h * 0.24), line(w * 0.76, h * 0.24, w, h * 0.24)];
        },
        textBox,
        'top',
        {fill: 'solid', fillColor: '#fde68a'}
    ),
    def('document', 'Document', null, [160, 128], function (w, h) {
        return [
            ['M', 0, 0],
            ['L', w, 0],
            ['L', w, h * 0.82],
            ['C', w * 0.75, h, w * 0.5, h * 0.64, w * 0.25, h * 0.82],
            ['C', w * 0.16, h * 0.9, w * 0.08, h * 0.9, 0, h * 0.82],
            ['Z'],
        ];
    }),
    def('hexagon', 'Hexagon', null, [160, 112], function (w, h) {
        return polygon([w * 0.2, 0, w * 0.8, 0, w, h / 2, w * 0.8, h, w * 0.2, h, 0, h / 2]);
    }),
    def('parallelogram', 'Parallelogram', null, [160, 96], function (w, h) {
        var s = w * 0.18;
        return polygon([s, 0, w, 0, w - s, h, 0, h]);
    }),
    def(
        'step',
        'Step',
        null,
        [96, 96],
        function (w, h) {
            return ellipse(w, h);
        },
        null,
        textBox,
        'middle',
        {},
        true
    ),
];

export function shapeDef(type) {
    for (var i = 0; i < CATALOG.length; i += 1) {
        if (CATALOG[i].type === type) {
            return CATALOG[i];
        }
    }
    return null;
}
