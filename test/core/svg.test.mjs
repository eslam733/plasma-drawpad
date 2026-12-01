import {toSVG} from '../../shared/core/svg.mjs';

export var tests = [
    {
        name: 'serializes paths with colors and dashes',
        fn: function () {
            var svg = toSVG({
                bounds: {x: 0, y: 0, w: 100, h: 80},
                ops: [
                    {
                        op: 'path',
                        d: [['M', 0, 0], ['L', 10, 20], ['Z']],
                        stroke: {color: [1, 0, 0, 0.5], width: 2, dash: [4, 2], cap: 'round', join: 'round'},
                        fill: null,
                    },
                ],
            });
            if (
                svg.indexOf('<svg') < 0 ||
                svg.indexOf('stroke-dasharray="4,2"') < 0 ||
                svg.indexOf('opacity="0.5"') < 0
            ) {
                throw new Error('path SVG mismatch');
            }
        },
    },
    {
        name: 'escapes multiline text and emits images',
        fn: function () {
            var svg = toSVG({
                bounds: {x: 0, y: 0, w: 200, h: 100},
                ops: [
                    {
                        op: 'text',
                        x: 1,
                        y: 2,
                        w: 80,
                        lines: ['<safe>', 'two'],
                        size: 14,
                        lineHeight: 16,
                        align: 'center',
                        bold: true,
                    },
                    {op: 'image', src: 'data:image/png;base64,a&b', x: 0, y: 0, w: 10, h: 10, rot: 1},
                ],
            });
            if (
                svg.indexOf('&lt;safe&gt;') < 0 ||
                svg.indexOf('<tspan') < 0 ||
                svg.indexOf('<image') < 0 ||
                svg.indexOf('&amp;') < 0
            ) {
                throw new Error('text/image SVG mismatch');
            }
        },
    },
];
