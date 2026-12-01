import QtQuick 2.15

Canvas {
    id: canvas
    property var ed
    property var theme
    property bool showGrid: true

    onWidthChanged: if (ed) { ed.setViewport(width, height); requestPaint() }
    onHeightChanged: if (ed) { ed.setViewport(width, height); requestPaint() }

    function paintOps(ctx, ops) {
        for (var i = 0; i < ops.length; i++) {
            var op = ops[i]
            if (op.op === 'path') {
                ctx.beginPath()
                for (var j = 0; j < op.d.length; j++) {
                    var s = op.d[j]
                    if (s[0] === 'M') ctx.moveTo(s[1], s[2])
                    else if (s[0] === 'L') ctx.lineTo(s[1], s[2])
                    else if (s[0] === 'C') ctx.bezierCurveTo(s[1], s[2], s[3], s[4], s[5], s[6])
                    else if (s[0] === 'Z') ctx.closePath()
                }
                if (op.fill) {
                    var fc = op.fill.color
                    ctx.fillStyle = "rgba(" + Math.round(fc[0]*255) + "," + Math.round(fc[1]*255) + "," + Math.round(fc[2]*255) + "," + (fc[3]!==undefined?fc[3]:1) + ")"
                    ctx.fill()
                }
                if (op.stroke) {
                    var sc = op.stroke.color
                    ctx.strokeStyle = "rgba(" + Math.round(sc[0]*255) + "," + Math.round(sc[1]*255) + "," + Math.round(sc[2]*255) + "," + (sc[3]!==undefined?sc[3]:1) + ")"
                    ctx.lineWidth = op.stroke.width
                    ctx.lineCap = op.stroke.cap || "round"
                    ctx.lineJoin = op.stroke.join || "round"
                    ctx.setLineDash(op.stroke.dash || [])
                    ctx.stroke()
                }
            } else if (op.op === 'text') {
                ctx.save()
                if (op.rot) {
                    ctx.translate(op.cx, op.cy)
                    ctx.rotate(op.rot)
                    ctx.translate(-op.cx, -op.cy)
                }
                var tc = op.color
                ctx.fillStyle = "rgba(" + Math.round(tc[0]*255) + "," + Math.round(tc[1]*255) + "," + Math.round(tc[2]*255) + "," + (tc[3]!==undefined?tc[3]:1) + ")"
                ctx.font = (op.bold ? "bold " : "") + op.size + "px sans-serif"
                ctx.textAlign = op.align
                ctx.textBaseline = "top"
                var tx = op.align === 'left' ? op.x : (op.align === 'right' ? op.x + op.w : op.x + op.w / 2)
                for (var k = 0; k < op.lines.length; k++) {
                    ctx.fillText(op.lines[k], tx, op.y + k * op.lineHeight)
                }
                ctx.restore()
            } else if (op.op === 'image') {
                ctx.save()
                if (op.rot) {
                    ctx.translate(op.x + op.w/2, op.y + op.h/2)
                    ctx.rotate(op.rot)
                    ctx.translate(-(op.x + op.w/2), -(op.y + op.h/2))
                }
                if (canvas.isImageLoaded(op.src)) {
                    ctx.drawImage(op.src, op.x, op.y, op.w, op.h)
                } else {
                    canvas.loadImage(op.src)
                }
                ctx.restore()
            }
        }
    }

    onImageLoaded: requestPaint()

    onPaint: {
        if (!ed) return
        var ctx = getContext("2d")
        ctx.reset()
        var view = ed.page.view
        ctx.save()
        ctx.scale(view.zoom, view.zoom)
        ctx.translate(-view.x, -view.y)
        var ops = ed.render(theme, {grid: showGrid})
        paintOps(ctx, ops)
        ctx.restore()
    }

    MouseArea {
        anchors.fill: parent
        acceptedButtons: Qt.LeftButton | Qt.MiddleButton | Qt.RightButton
        hoverEnabled: true

        function getButton(mouse) {
            if (mouse.button === Qt.LeftButton) return 'left'
            if (mouse.button === Qt.MiddleButton) return 'middle'
            if (mouse.button === Qt.RightButton) return 'right'
            return 'left'
        }

        function getMods(mouse) {
            var mods = 0
            if (mouse.modifiers & Qt.ShiftModifier) mods |= 1
            if (mouse.modifiers & Qt.ControlModifier) mods |= 2
            if (mouse.modifiers & Qt.AltModifier) mods |= 4
            return mods
        }

        onPressed: function(mouse) {
            pad.forceActiveFocus()
            if (ed) ed.pointerDown(mouse.x, mouse.y, {button: getButton(mouse), time: Date.now(), mods: getMods(mouse)})
        }
        onPositionChanged: function(mouse) {
            if (ed) ed.pointerMove(mouse.x, mouse.y, {button: getButton(mouse), time: Date.now(), mods: getMods(mouse)})
        }
        onReleased: function(mouse) {
            if (ed) ed.pointerUp(mouse.x, mouse.y, {button: getButton(mouse), time: Date.now(), mods: getMods(mouse)})
        }
        onWheel: function(wheel) {
            if (ed) {
                var dx = wheel.angleDelta.x ? -wheel.angleDelta.x / 8 : 0
                var dy = wheel.angleDelta.y ? -wheel.angleDelta.y / 8 : 0
                ed.wheel(wheel.x, wheel.y, dx, dy, {time: Date.now(), mods: getMods(wheel)})
            }
        }
    }

    Keys.onPressed: function(event) {
        if (!ed) return
        var name = ""
        var isShift = event.modifiers & Qt.ShiftModifier
        var isCtrl = event.modifiers & Qt.ControlModifier

        if (event.key === Qt.Key_Backspace || event.key === Qt.Key_Delete) name = "Del/Bksp"
        else if (event.key === Qt.Key_Escape) name = "Esc"
        else if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter || event.key === Qt.Key_F2) name = "Enter/F2"
        else if (event.key === Qt.Key_Left) name = "ArrowLeft"
        else if (event.key === Qt.Key_Right) name = "ArrowRight"
        else if (event.key === Qt.Key_Up) name = "ArrowUp"
        else if (event.key === Qt.Key_Down) name = "ArrowDown"
        else if (event.key >= Qt.Key_A && event.key <= Qt.Key_Z) {
            name = String.fromCharCode(event.key)
            if (isCtrl && isShift) name = "Ctrl+Shift+" + name
            else if (isCtrl) name = "Ctrl+" + name
        }
        else if (event.key === Qt.Key_Equal || event.key === Qt.Key_Plus) name = "Ctrl+="
        else if (event.key === Qt.Key_Minus) name = "Ctrl+-"
        else if (event.key === Qt.Key_0) name = "Ctrl+0"
        else if (event.key === Qt.Key_1) name = "Ctrl+1"
        else if (event.key === Qt.Key_BracketRight) name = "Ctrl+]"
        else if (event.key === Qt.Key_BracketLeft) name = "Ctrl+["
        else if (event.key === Qt.Key_Question || event.key === Qt.Key_Slash) name = "?"

        if (name === "Ctrl+S") { pad.exportPng(); event.accepted = true; return }
        if (name === "Ctrl+Shift+S") { pad.exportSvg(); event.accepted = true; return }
        if (name === "Ctrl+Shift+C") { pad.copyPng(); event.accepted = true; return }
        if (name === "Ctrl+C" || name === "Ctrl+X") {
            var res = ed.key(name, {mods: isShift ? 1 : 0})
            if (res && pad.host) pad.host.copyText(res)
            event.accepted = true; return
        }
        if (name === "Ctrl+V") {
            if (pad.host) pad.host.readClipboardText(function(text) {
                if (text) ed.command('paste', text)
            })
            event.accepted = true; return
        }

        if (name) {
            if (ed.key(name, {mods: isShift ? 1 : 0})) {
                event.accepted = true
            }
        }
    }

    Keys.onReleased: function(event) {
        if (!ed) return
        var name = ""
        if (event.key >= Qt.Key_A && event.key <= Qt.Key_Z) name = String.fromCharCode(event.key)
        if (name) ed.keyUp(name)
    }
}
