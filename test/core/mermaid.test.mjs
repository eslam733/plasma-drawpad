import {parseMermaid, toMermaid} from '../../shared/core/mermaid.mjs';

export var tests = [
    {
        name: 'parses shapes, labels, chains and direction',
        fn: function () {
            var result = parseMermaid(
                'flowchart LR\nA[API] -->|reads| B[(DB)]\nB ==> C{Choice}',
                function () {
                    return 'x' + Math.random();
                }
            );
            if (result.error || result.items.length !== 5) {
                throw new Error('mermaid parse failed');
            }
            if (
                !result.items.some(function (item) {
                    return item.type === 'db';
                })
            ) {
                throw new Error('db shape missing');
            }
            if (
                !result.items.some(function (item) {
                    return item.type === 'diamond';
                })
            ) {
                throw new Error('diamond missing');
            }
        },
    },
    {
        name: 'reports malformed lines and continues',
        fn: function () {
            var result = parseMermaid('flowchart TD\nA[ok] --> B\nnot valid %%%\nB --> C', function () {
                return 'z';
            });
            if (!result.error || result.items.length < 3) {
                throw new Error('malformed line handling failed');
            }
        },
    },
    {
        name: 'exports boxes and bound connectors',
        fn: function () {
            var result = parseMermaid('graph TD\nA[One] --> B[Two]', function () {
                return 'q' + Math.random();
            });
            var text = toMermaid(result.items);
            if (text.indexOf('flowchart LR') !== 0 || text.indexOf('-->') < 0) {
                throw new Error('mermaid export failed');
            }
        },
    },
    {
        name: 'parses flag nodes with spaces',
        fn: function () {
            var result = parseMermaid('flowchart TD\nA -.-> B>Order events]', function () {
                return 'm';
            });
            if (result.error || result.items.length !== 3) {
                throw new Error('flag node parsing failed: ' + result.error);
            }
            if (result.items[1].text !== 'Order events' && result.items[2].text !== 'Order events') {
                throw new Error('flag node text wrong');
            }
        },
    },
    {
        name: 'parses subgraph titles and single members',
        fn: function () {
            var result = parseMermaid(
                'flowchart TD\nsubgraph backend [Backend Title]\n A\n B\nend',
                function () {
                    return 'm';
                }
            );
            if (result.error || result.items.length !== 3) {
                throw new Error('subgraph parsing failed: ' + result.error);
            }
            var frame = result.items.find(i => i.type === 'frame');
            if (!frame || frame.text !== 'Backend Title') {
                throw new Error('subgraph title wrong');
            }
        },
    },
    {
        name: 'spaces siblings and ranks without overlap',
        fn: function () {
            var result = parseMermaid(
                'flowchart LR\n a[A] --> b[(DB)]\n a --> c[Rect]\n a --> d{Choice}',
                function () {
                    return 'm' + Math.random();
                }
            );
            if (result.error) {
                throw new Error('parse failed: ' + result.error);
            }
            var boxes = result.items.filter(function (i) {
                return i.type !== 'connector';
            });
            for (var i = 0; i < boxes.length; i += 1) {
                for (var j = i + 1; j < boxes.length; j += 1) {
                    var b1 = boxes[i];
                    var b2 = boxes[j];
                    var intersect = !(
                        b1.x + b1.w <= b2.x ||
                        b2.x + b2.w <= b1.x ||
                        b1.y + b1.h <= b2.y ||
                        b2.y + b2.h <= b1.y
                    );
                    if (intersect) {
                        throw new Error('boxes intersect: ' + b1.text + ' and ' + b2.text);
                    }
                }
            }
            var a = boxes.find(function (b) {
                return b.text === 'A';
            });
            var others = boxes.filter(function (b) {
                return b.text !== 'A';
            });
            others.forEach(function (b) {
                var gap = b.x - (a.x + a.w);
                if (gap < 120) {
                    throw new Error('rank gap too small: ' + gap);
                }
            });
        },
    },
];
