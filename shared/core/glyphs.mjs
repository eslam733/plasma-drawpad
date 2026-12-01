// Toolbar icons drawn in code with a small subset of the HTML canvas API
// (beginPath, moveTo, lineTo, bezierCurveTo, arc, rect, closePath, stroke, fill,
// setLineDash, save/restore/translate/scale, strokeStyle, fillStyle, lineWidth,
// lineCap, lineJoin, globalAlpha), so the QML Canvas and the GNOME Cairo adapter
// draw identical icons. Coordinates are in a 22x22 box. ES5 style for Qt 5.15.

export var GLYPH_SIZE = 22;

function poly(ctx, pts, closed) {
    ctx.beginPath();
    ctx.moveTo(pts[0], pts[1]);
    for (var i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
    if (closed) ctx.closePath();
}

function halfEllipse(ctx, cx, cy, rx, ry, a0, a1) {
    for (var k = 0; k <= 16; k++) {
        var a = a0 + ((a1 - a0) * k) / 16;
        var x = cx + rx * Math.cos(a),
            y = cy + ry * Math.sin(a);
        if (k === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
    }
}

function roundedRect(ctx, x, y, w, h, r) {
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.arc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
    ctx.lineTo(x + w, y + h - r);
    ctx.arc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
    ctx.lineTo(x + r, y + h);
    ctx.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
    ctx.lineTo(x, y + r);
    ctx.arc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
    ctx.closePath();
}

function ellipse(ctx, x, y, w, h) {
    var k = 0.5523,
        rx = w / 2,
        ry = h / 2,
        cx = x + rx,
        cy = y + ry;
    ctx.moveTo(cx + rx, cy);
    ctx.bezierCurveTo(cx + rx, cy + ry * k, cx + rx * k, cy + ry, cx, cy + ry);
    ctx.bezierCurveTo(cx - rx * k, cy + ry, cx - rx, cy + ry * k, cx - rx, cy);
    ctx.bezierCurveTo(cx - rx, cy - ry * k, cx - rx * k, cy - ry, cx, cy - ry);
    ctx.bezierCurveTo(cx + rx * k, cy - ry, cx + rx, cy - ry * k, cx + rx, cy);
    ctx.closePath();
}

// Draws glyph 'kind' in 'color' (a CSS colour string). 'lineWidth' only matters
// for the "width" glyph, which previews a stroke width.
export function drawGlyph(ctx, kind, color, lineWidth) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = 1;
    switch (kind) {
        case 'select':
            poly(ctx, [6, 3, 6, 18, 10, 14, 13, 20, 15.5, 19, 12.5, 13, 18, 13], true);
            ctx.stroke();
            break;
        case 'hand':
            poly(ctx, [11, 10, 11, 3, 14, 3, 14, 10], false);
            ctx.stroke();
            poly(ctx, [14, 10, 14, 5, 17, 5, 17, 11], false);
            ctx.stroke();
            poly(ctx, [17, 11, 17, 7, 20, 7, 20, 14, 16, 20, 9, 20, 6, 14, 8, 10, 11, 13], false);
            ctx.stroke();
            break;
        case 'pen':
            ctx.beginPath();
            ctx.moveTo(3, 17);
            ctx.bezierCurveTo(6, 10, 9, 10, 10, 13);
            ctx.bezierCurveTo(11, 16, 14, 16, 15, 12);
            ctx.stroke();
            poly(ctx, [14, 9, 18, 5, 20, 7, 16, 11], true);
            ctx.stroke();
            break;
        case 'line':
            poly(ctx, [4, 18, 18, 4], false);
            ctx.stroke();
            break;
        case 'arrow':
            poly(ctx, [4, 18, 16, 6], false);
            ctx.stroke();
            poly(ctx, [18.5, 3.5, 11.5, 5, 17, 10.5], true);
            ctx.fill();
            break;
        case 'rect':
            ctx.beginPath();
            roundedRect(ctx, 3.5, 5.5, 15, 11, 2);
            ctx.stroke();
            break;
        case 'ellipse':
            ctx.beginPath();
            ellipse(ctx, 3, 5.5, 16, 11);
            ctx.stroke();
            break;
        case 'diamond':
            poly(ctx, [11, 3, 19, 11, 11, 19, 3, 11], true);
            ctx.stroke();
            break;
        case 'db':
            ctx.beginPath();
            ellipse(ctx, 4, 3.5, 14, 5);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(4, 6);
            ctx.lineTo(4, 16);
            ctx.moveTo(18, 6);
            ctx.lineTo(18, 16);
            halfEllipse(ctx, 11, 16, 7, 2.5, 0, Math.PI);
            ctx.stroke();
            break;
        case 'note':
            poly(ctx, [4, 4, 14, 4, 18, 8, 18, 18, 4, 18], true);
            ctx.stroke();
            poly(ctx, [14, 4, 14, 8, 18, 8], false);
            ctx.stroke();
            break;
        case 'frame':
            ctx.beginPath();
            ctx.setLineDash([3, 2]);
            ctx.rect(3, 3, 16, 16);
            ctx.stroke();
            ctx.setLineDash([]);
            poly(ctx, [3, 8, 10, 8, 10, 3], false);
            ctx.stroke();
            break;
        case 'shapes':
            poly(ctx, [4, 4, 10, 4, 10, 10, 4, 10], true);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(15, 7, 3, 0, Math.PI * 2);
            ctx.stroke();
            poly(ctx, [7, 12, 11, 18, 3, 18], true);
            ctx.stroke();
            poly(ctx, [14, 14, 18, 14, 16, 18], true);
            ctx.fill();
            break;
        case 'text':
            poly(ctx, [5, 6, 5, 4, 17, 4, 17, 6], false);
            ctx.stroke();
            poly(ctx, [11, 4, 11, 18], false);
            ctx.stroke();
            poly(ctx, [8.5, 18, 13.5, 18], false);
            ctx.stroke();
            break;
        case 'eraser':
            poly(ctx, [3.5, 13, 11, 5.5, 17.5, 12, 10, 19.5, 6.5, 19.5, 3.5, 16.5], true);
            ctx.stroke();
            poly(ctx, [7, 9.5, 14, 16.5], false);
            ctx.stroke();
            poly(ctx, [10, 19.5, 19, 19.5], false);
            ctx.stroke();
            break;
        case 'undo':
        case 'redo':
            if (kind === 'redo') {
                ctx.translate(22, 0);
                ctx.scale(-1, 1);
            }
            ctx.beginPath();
            ctx.moveTo(6, 9);
            ctx.lineTo(13, 9);
            ctx.bezierCurveTo(20, 9, 20, 18, 13, 18);
            ctx.lineTo(8, 18);
            ctx.stroke();
            poly(ctx, [9, 5, 5, 9, 9, 13], false);
            ctx.stroke();
            break;
        case 'menu':
            poly(ctx, [4, 6, 18, 6], false);
            ctx.stroke();
            poly(ctx, [4, 11, 18, 11], false);
            ctx.stroke();
            poly(ctx, [4, 16, 18, 16], false);
            ctx.stroke();
            break;
        case 'clear':
            poly(ctx, [4, 6, 18, 6], false);
            ctx.stroke();
            poly(ctx, [9, 6, 9, 3.5, 13, 3.5, 13, 6], false);
            ctx.stroke();
            poly(ctx, [5.5, 6, 6.5, 19, 15.5, 19, 16.5, 6], false);
            ctx.stroke();
            poly(ctx, [9.5, 9.5, 9.5, 15.5], false);
            ctx.stroke();
            poly(ctx, [12.5, 9.5, 12.5, 15.5], false);
            ctx.stroke();
            break;
        case 'save':
            poly(ctx, [11, 3, 11, 13], false);
            ctx.stroke();
            poly(ctx, [7, 9.5, 11, 13.5, 15, 9.5], false);
            ctx.stroke();
            poly(ctx, [4, 14, 4, 18.5, 18, 18.5, 18, 14], false);
            ctx.stroke();
            break;
        case 'fill':
            ctx.beginPath();
            roundedRect(ctx, 3.5, 5.5, 15, 11, 2);
            ctx.stroke();
            ctx.globalAlpha = 0.45;
            ctx.beginPath();
            roundedRect(ctx, 3.5, 5.5, 15, 11, 2);
            ctx.fill();
            break;
        case 'dashed':
            ctx.beginPath();
            for (var x = 3; x < 19; x += 6) {
                ctx.moveTo(x, 11);
                ctx.lineTo(Math.min(x + 3, 19), 11);
            }
            ctx.stroke();
            break;
        case 'width':
            ctx.lineWidth = lineWidth * 1.4;
            poly(ctx, [4, 11, 18, 11], false);
            ctx.stroke();
            break;
        case 'grid':
            for (var gx = 5; gx <= 17; gx += 6)
                for (var gy = 5; gy <= 17; gy += 6) {
                    ctx.beginPath();
                    ctx.arc(gx, gy, 1.4, 0, Math.PI * 2);
                    ctx.fill();
                }
            break;
        case 'snap':
            ctx.globalAlpha = 0.5;
            for (var sx = 4; sx <= 18; sx += 7)
                for (var sy = 4; sy <= 18; sy += 7) {
                    ctx.beginPath();
                    ctx.arc(sx, sy, 1, 0, Math.PI * 2);
                    ctx.fill();
                }
            ctx.globalAlpha = 1;
            ctx.beginPath();
            ctx.rect(4, 4, 14, 14);
            ctx.stroke();
            break;
        case 'pin':
            poly(ctx, [8, 3.5, 14, 3.5, 13, 9, 16, 12.5, 6, 12.5, 9, 9], true);
            ctx.stroke();
            poly(ctx, [11, 12.5, 11, 19], false);
            ctx.stroke();
            break;
        case 'fill-none':
            ctx.beginPath();
            roundedRect(ctx, 3.5, 5.5, 15, 11, 2);
            ctx.stroke();
            break;
        case 'fill-tint':
            ctx.globalAlpha = 0.3;
            ctx.beginPath();
            roundedRect(ctx, 3.5, 5.5, 15, 11, 2);
            ctx.fill();
            ctx.globalAlpha = 1;
            ctx.stroke();
            break;
        case 'fill-solid':
            ctx.beginPath();
            roundedRect(ctx, 3.5, 5.5, 15, 11, 2);
            ctx.fill();
            ctx.stroke();
            break;
        case 'solid':
            poly(ctx, [3, 11, 19, 11], false);
            ctx.stroke();
            break;
        case 'dotted':
            for (var dx = 4; dx <= 18; dx += 4) {
                ctx.beginPath();
                ctx.arc(dx, 11, 1, 0, Math.PI * 2);
                ctx.fill();
            }
            break;
        case 'sketchy':
            ctx.beginPath();
            ctx.moveTo(3, 13);
            ctx.bezierCurveTo(7, 8, 9, 15, 12, 10);
            ctx.bezierCurveTo(14, 7, 17, 12, 19, 9);
            ctx.stroke();
            ctx.globalAlpha = 0.5;
            ctx.beginPath();
            ctx.moveTo(3, 14.5);
            ctx.bezierCurveTo(7, 9.5, 9, 16.5, 12, 11.5);
            ctx.bezierCurveTo(14, 8.5, 17, 13.5, 19, 10.5);
            ctx.stroke();
            break;
        case 'bold':
            ctx.lineWidth = 2.6;
            poly(ctx, [7, 4, 7, 18], false);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(7, 4);
            ctx.lineTo(12, 4);
            ctx.bezierCurveTo(16, 4, 16, 10.5, 12, 10.5);
            ctx.lineTo(7, 10.5);
            ctx.moveTo(12, 10.5);
            ctx.bezierCurveTo(17, 10.5, 17, 18, 12, 18);
            ctx.lineTo(7, 18);
            ctx.stroke();
            break;
        case 'text-left':
        case 'text-center':
        case 'text-right':
            var widths = [14, 10, 14, 8];
            for (var row = 0; row < 4; row++) {
                var lw = widths[row];
                var x0 = kind === 'text-left' ? 4 : kind === 'text-right' ? 18 - lw : 11 - lw / 2;
                poly(ctx, [x0, 5 + row * 4, x0 + lw, 5 + row * 4], false);
                ctx.stroke();
            }
            break;
        case 'align-left':
        case 'align-hcenter':
        case 'align-right':
            var ax = kind === 'align-left' ? 4 : kind === 'align-right' ? 18 : 11;
            poly(ctx, [ax, 3, ax, 19], false);
            ctx.stroke();
            var bars = [
                [12, 6],
                [8, 13],
            ];
            for (var b = 0; b < bars.length; b++) {
                var bw = bars[b][0];
                var bx = kind === 'align-left' ? 5.5 : kind === 'align-right' ? 16.5 - bw : 11 - bw / 2;
                ctx.beginPath();
                ctx.rect(bx, bars[b][1], bw, 4);
                ctx.stroke();
            }
            break;
        case 'align-top':
        case 'align-vcenter':
        case 'align-bottom':
            var ay = kind === 'align-top' ? 4 : kind === 'align-bottom' ? 18 : 11;
            poly(ctx, [3, ay, 19, ay], false);
            ctx.stroke();
            var cols = [
                [12, 6],
                [8, 13],
            ];
            for (var c = 0; c < cols.length; c++) {
                var ch = cols[c][0];
                var cy = kind === 'align-top' ? 5.5 : kind === 'align-bottom' ? 16.5 - ch : 11 - ch / 2;
                ctx.beginPath();
                ctx.rect(cols[c][1], cy, 4, ch);
                ctx.stroke();
            }
            break;
        case 'dist-h':
            for (var hx = 3; hx <= 15; hx += 6) {
                ctx.beginPath();
                ctx.rect(hx, 7, 4, 8);
                ctx.stroke();
            }
            break;
        case 'dist-v':
            for (var vy = 3; vy <= 15; vy += 6) {
                ctx.beginPath();
                ctx.rect(7, vy, 8, 4);
                ctx.stroke();
            }
            break;
        case 'group':
        case 'ungroup':
            if (kind === 'group') {
                ctx.setLineDash([2, 2]);
                ctx.beginPath();
                ctx.rect(2.5, 2.5, 17, 17);
                ctx.stroke();
                ctx.setLineDash([]);
            }
            ctx.beginPath();
            ctx.rect(5, 5, 7, 6);
            ctx.stroke();
            ctx.beginPath();
            ctx.rect(10, 11, 7, 6);
            ctx.stroke();
            break;
        case 'front':
        case 'back':
            ctx.globalAlpha = kind === 'front' ? 0.45 : 1;
            ctx.beginPath();
            ctx.rect(4, 4, 10, 8);
            kind === 'back' ? ctx.fill() : ctx.stroke();
            ctx.globalAlpha = kind === 'front' ? 1 : 0.45;
            ctx.beginPath();
            ctx.rect(8, 10, 10, 8);
            kind === 'front' ? ctx.fill() : ctx.stroke();
            break;
        case 'lock':
        case 'unlock':
            ctx.beginPath();
            roundedRect(ctx, 5, 10, 12, 9, 1.5);
            ctx.stroke();
            ctx.beginPath();
            if (kind === 'lock') {
                ctx.moveTo(7.5, 10);
                ctx.lineTo(7.5, 7);
                ctx.arc(11, 7, 3.5, Math.PI, 0, false);
                ctx.lineTo(14.5, 10);
            } else {
                ctx.moveTo(7.5, 10);
                ctx.lineTo(7.5, 7);
                ctx.arc(11, 7, 3.5, Math.PI, -0.3, false);
            }
            ctx.stroke();
            break;
        case 'rot-left':
        case 'rot-right':
            if (kind === 'rot-right') {
                ctx.translate(22, 0);
                ctx.scale(-1, 1);
            }
            ctx.beginPath();
            ctx.arc(11, 12, 6, -Math.PI * 0.8, Math.PI * 0.6, false);
            ctx.stroke();
            poly(ctx, [3.5, 4, 6.2, 8.5, 10.5, 6], false);
            ctx.stroke();
            break;
        case 'close':
            poly(ctx, [6, 6, 16, 16], false);
            ctx.stroke();
            poly(ctx, [16, 6, 6, 16], false);
            ctx.stroke();
            break;
        case 'minus':
            poly(ctx, [5, 11, 17, 11], false);
            ctx.stroke();
            break;
        case 'plus':
            poly(ctx, [5, 11, 17, 11], false);
            ctx.stroke();
            poly(ctx, [11, 5, 11, 17], false);
            ctx.stroke();
            break;
        case 'fit':
            poly(ctx, [3, 8, 3, 3, 8, 3], false);
            ctx.stroke();
            poly(ctx, [14, 3, 19, 3, 19, 8], false);
            ctx.stroke();
            poly(ctx, [19, 14, 19, 19, 14, 19], false);
            ctx.stroke();
            poly(ctx, [8, 19, 3, 19, 3, 14], false);
            ctx.stroke();
            break;
        case 'route-straight':
            poly(ctx, [4, 18, 18, 4], false);
            ctx.stroke();
            break;
        case 'route-elbow':
            poly(ctx, [4, 18, 4, 11, 18, 11, 18, 4], false);
            ctx.stroke();
            break;
        case 'route-curved':
            ctx.beginPath();
            ctx.moveTo(4, 18);
            ctx.bezierCurveTo(4, 6, 18, 16, 18, 4);
            ctx.stroke();
            break;
        case 'duplicate':
            ctx.beginPath();
            roundedRect(ctx, 3.5, 3.5, 11, 11, 1.5);
            ctx.stroke();
            ctx.beginPath();
            roundedRect(ctx, 7.5, 7.5, 11, 11, 1.5);
            ctx.stroke();
            break;
        case 'color':
            ctx.beginPath();
            ctx.arc(11, 11, 7.5, 0, Math.PI * 2);
            ctx.stroke();
            var hues = ['#e5484d', '#f76b15', '#30a46c', '#0090ff'];
            for (var hq = 0; hq < 4; hq++) {
                ctx.fillStyle = hues[hq];
                ctx.beginPath();
                ctx.moveTo(11, 11);
                ctx.arc(11, 11, 6, (hq * Math.PI) / 2, ((hq + 1) * Math.PI) / 2, false);
                ctx.closePath();
                ctx.fill();
            }
            break;
    }
    ctx.restore();
}
