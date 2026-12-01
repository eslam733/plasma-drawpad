function escapeXml(value) {
    return String(value == null ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

function color(value) {
    var c = value || [0, 0, 0, 1];
    return (
        'rgb(' + Math.round(c[0] * 255) + ',' + Math.round(c[1] * 255) + ',' + Math.round(c[2] * 255) + ')'
    );
}

// Fill and stroke get separate opacity attributes: a single 'opacity' would also fade
// the border of a tinted shape.
function alpha(value, attribute) {
    return value && value.length > 3 && value[3] < 1 ? ' ' + attribute + '="' + value[3] + '"' : '';
}

function pathData(path) {
    return (path || [])
        .map(function (segment) {
            if (segment[0] === 'Z') {
                return 'Z';
            }
            return segment[0] + ' ' + segment.slice(1).join(' ');
        })
        .join(' ');
}

function transform(rot, cx, cy) {
    return rot ? ' transform="rotate(' + (rot * 180) / Math.PI + ' ' + cx + ' ' + cy + ')"' : '';
}

export function toSVG(input) {
    var ops = input && input.ops ? input.ops : [];
    var bounds = input && input.bounds ? input.bounds : {x: 0, y: 0, w: 1, h: 1};
    var out = [
        '<svg xmlns="http://www.w3.org/2000/svg" width="' +
            bounds.w +
            '" height="' +
            bounds.h +
            '" viewBox="' +
            bounds.x +
            ' ' +
            bounds.y +
            ' ' +
            bounds.w +
            ' ' +
            bounds.h +
            '">',
    ];
    ops.forEach(function (op) {
        if (op.op === 'path') {
            var attrs = ' d="' + pathData(op.d) + '"';
            if (op.fill) {
                attrs += ' fill="' + color(op.fill.color) + '"' + alpha(op.fill.color, 'fill-opacity');
            } else {
                attrs += ' fill="none"';
            }
            if (op.stroke) {
                attrs += ' stroke="' + color(op.stroke.color) + '"' + alpha(op.stroke.color, 'stroke-opacity');
                attrs +=
                    ' stroke-width="' +
                    op.stroke.width +
                    '" stroke-linecap="' +
                    (op.stroke.cap || 'round') +
                    '" stroke-linejoin="' +
                    (op.stroke.join || 'round') +
                    '"';
                if (op.stroke.dash) {
                    attrs += ' stroke-dasharray="' + op.stroke.dash.join(',') + '"';
                }
            }
            out.push('<path' + attrs + '/>');
        } else if (op.op === 'text') {
            var align = op.align || 'left';
            var anchor = align === 'center' ? 'middle' : align === 'right' ? 'end' : 'start';
            var x = align === 'center' ? op.x + op.w / 2 : align === 'right' ? op.x + op.w : op.x;
            var lineHeight = op.lineHeight || op.size || 14;
            var cx = op.cx == null ? x : op.cx;
            var cy = op.cy == null ? op.y : op.cy;
            var textAttrs =
                ' x="' +
                x +
                '" y="' +
                (op.y + lineHeight) +
                '" text-anchor="' +
                anchor +
                '" font-family="sans-serif" font-size="' +
                op.size +
                '"';
            if (op.bold) {
                textAttrs += ' font-weight="bold"';
            }
            textAttrs += transform(op.rot || 0, cx, cy);
            var tspans = (op.lines || [])
                .map(function (line, index) {
                    return (
                        '<tspan x="' +
                        x +
                        '" dy="' +
                        (index ? lineHeight : 0) +
                        '">' +
                        escapeXml(line) +
                        '</tspan>'
                    );
                })
                .join('');
            out.push('<text' + textAttrs + '>' + tspans + '</text>');
        } else if (op.op === 'image') {
            var imageCx = op.x + op.w / 2;
            var imageCy = op.y + op.h / 2;
            out.push(
                '<image href="' +
                    escapeXml(op.src) +
                    '" x="' +
                    op.x +
                    '" y="' +
                    op.y +
                    '" width="' +
                    op.w +
                    '" height="' +
                    op.h +
                    '"' +
                    transform(op.rot || 0, imageCx, imageCy) +
                    '/>'
            );
        }
    });
    out.push('</svg>');
    return out.join('');
}
