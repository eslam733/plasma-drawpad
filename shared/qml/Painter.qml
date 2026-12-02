import QtQuick 2.15
import "../core/index.mjs" as Core

// Paints the shared core's display list with Canvas2D and turns mouse, wheel and
// keyboard input into Editor calls. Coordinates passed to the editor are in this
// item's pixels; the editor applies the page view (pan/zoom) itself.
Canvas {
    id: canvas

    property var pad
    property var ed: pad ? pad.ed : null
    property int rev: pad ? pad.rev : 0

    focus: true
    onRevChanged: requestPaint()
    onWidthChanged: resize()
    onHeightChanged: resize()

    // The dot grid lives on its own layer under the shapes. It is drawn once per zoom
    // level, one cell larger than the canvas, and panning only shifts it by the pan
    // offset modulo one cell; dragging a shape never repaints it. (Redrawing the grid
    // on every frame was most of the cost of dragging.)
    Canvas {
        id: gridLayer

        property string key: ""
        property real cell: 0
        property color dotColor: "transparent"

        z: -1
        visible: cell > 0

        onPaint: {
            var ctx = getContext("2d")
            ctx.reset()
            if (cell <= 0)
                return
            var dot = cell >= 24 ? 2 : 1.5
            ctx.fillStyle = dotColor
            for (var x = 0; x < width; x += cell) {
                for (var y = 0; y < height; y += cell)
                    ctx.fillRect(Math.round(x) - dot / 2, Math.round(y) - dot / 2, dot, dot)
            }
        }
    }

    function updateGrid() {
        var v = ed.page.view
        if (!pad.showGrid) {
            gridLayer.cell = 0
            gridLayer.key = "off"
            return
        }
        var cell = Core.gridSpacing(ed.gridSize, v.zoom) * v.zoom
        var ink = pad.theme.ink
        var key = [cell, width, height, ink.join(",")].join("|")
        if (key !== gridLayer.key) {
            gridLayer.key = key
            gridLayer.cell = cell
            gridLayer.dotColor = Qt.rgba(ink[0], ink[1], ink[2], 0.1)
            gridLayer.width = width + 2 * cell
            gridLayer.height = height + 2 * cell
            gridLayer.requestPaint()
        }
        // screen position of the first dot left of / above the canvas edge
        var phaseX = ((-v.x * v.zoom) % cell + cell) % cell
        var phaseY = ((-v.y * v.zoom) % cell + cell) % cell
        gridLayer.x = phaseX - cell
        gridLayer.y = phaseY - cell
    }

    // Keep the point under the canvas centre still when bars appear or wrap.
    function resize() {
        if (!ed || width <= 0 || height <= 0)
            return
        var v = ed.page.view
        if (ed.viewW > 0 && ed.viewH > 0) {
            v.x += (ed.viewW - width) / 2 / v.zoom
            v.y += (ed.viewH - height) / 2 / v.zoom
        }
        ed.setViewport(width, height)
        requestPaint()
    }

    function rgba(c) {
        var a = c[3] === undefined ? 1 : c[3]
        return "rgba(" + Math.round(c[0] * 255) + "," + Math.round(c[1] * 255) + "," + Math.round(c[2] * 255) + "," + a + ")"
    }

    function cssFont(size, bold) {
        return (bold ? "bold " : "") + size + "px \"" + pad.fontFamily + "\""
    }

    function tracePath(ctx, d) {
        ctx.beginPath()
        for (var i = 0; i < d.length; i++) {
            var s = d[i]
            if (s[0] === "M")
                ctx.moveTo(s[1], s[2])
            else if (s[0] === "L")
                ctx.lineTo(s[1], s[2])
            else if (s[0] === "C")
                ctx.bezierCurveTo(s[1], s[2], s[3], s[4], s[5], s[6])
            else if (s[0] === "Z")
                ctx.closePath()
        }
    }

    function paintText(ctx, op) {
        ctx.save()
        if (op.rot) {
            ctx.translate(op.cx, op.cy)
            ctx.rotate(op.rot)
            ctx.translate(-op.cx, -op.cy)
        }
        ctx.fillStyle = rgba(op.color)
        ctx.font = cssFont(op.size, op.bold)
        ctx.textAlign = op.align
        ctx.textBaseline = "top"
        var x = op.align === "left" ? op.x : op.align === "right" ? op.x + op.w : op.x + op.w / 2
        for (var k = 0; k < op.lines.length; k++)
            ctx.fillText(op.lines[k], x, op.y + k * op.lineHeight)
        ctx.restore()
    }

    function paintImage(ctx, op) {
        if (!isImageLoaded(op.src)) {
            loadImage(op.src)
            return
        }
        ctx.save()
        if (op.rot) {
            ctx.translate(op.x + op.w / 2, op.y + op.h / 2)
            ctx.rotate(op.rot)
            ctx.translate(-(op.x + op.w / 2), -(op.y + op.h / 2))
        }
        ctx.drawImage(op.src, op.x, op.y, op.w, op.h)
        ctx.restore()
    }

    function paintOps(ctx, ops) {
        for (var i = 0; i < ops.length; i++) {
            var op = ops[i]
            if (op.op === "path") {
                tracePath(ctx, op.d)
                if (op.fill) {
                    ctx.fillStyle = rgba(op.fill.color)
                    ctx.fill()
                }
                if (op.stroke) {
                    ctx.strokeStyle = rgba(op.stroke.color)
                    ctx.lineWidth = op.stroke.width
                    ctx.lineCap = op.stroke.cap || "round"
                    ctx.lineJoin = op.stroke.join || "round"
                    ctx.setLineDash(op.stroke.dash || [])
                    ctx.stroke()
                    ctx.setLineDash([])
                }
            } else if (op.op === "text") {
                paintText(ctx, op)
            } else if (op.op === "image") {
                paintImage(ctx, op)
            }
        }
    }

    onImageLoaded: requestPaint()

    onPaint: {
        var ctx = getContext("2d")
        ctx.reset()
        if (!ed)
            return
        updateGrid()
        var view = ed.page.view
        ctx.save()
        ctx.scale(view.zoom, view.zoom)
        ctx.translate(-view.x, -view.y)
        paintOps(ctx, ed.render(pad.theme, {grid: false}))
        ctx.restore()
    }

    // Input

    function pointerEvent(mouse, buttons) {
        var button = "left"
        if (buttons & Qt.MiddleButton)
            button = "middle"
        else if (buttons & Qt.RightButton)
            button = "right"
        return {
            button: button,
            shift: (mouse.modifiers & Qt.ShiftModifier) !== 0,
            ctrl: (mouse.modifiers & Qt.ControlModifier) !== 0,
            alt: (mouse.modifiers & Qt.AltModifier) !== 0,
            time: Date.now()
        }
    }

    MouseArea {
        id: mouseArea
        anchors.fill: parent
        acceptedButtons: Qt.LeftButton | Qt.MiddleButton | Qt.RightButton
        hoverEnabled: true
        cursorShape: {
            var tool = canvas.pad ? canvas.pad.activeTool : "select"
            if (tool === "hand")
                return Qt.OpenHandCursor
            if (tool === "text")
                return Qt.IBeamCursor
            if (tool === "select")
                return Qt.ArrowCursor
            return Qt.CrossCursor
        }

        onPressed: function (mouse) {
            canvas.forceActiveFocus()
            if (!canvas.ed)
                return
            // The core drops an open text edit on pointer down; keep what was typed.
            canvas.pad.commitOpenEdit()
            canvas.pad.beginGesture()
            canvas.ed.pointerDown(mouse.x, mouse.y, canvas.pointerEvent(mouse, mouse.button))
        }
        onPositionChanged: function (mouse) {
            if (canvas.ed)
                canvas.ed.pointerMove(mouse.x, mouse.y, canvas.pointerEvent(mouse, mouse.buttons))
        }
        onReleased: function (mouse) {
            if (!canvas.ed)
                return
            canvas.ed.pointerUp(mouse.x, mouse.y, canvas.pointerEvent(mouse, mouse.button))
            canvas.pad.endGesture()
        }
        onCanceled: {
            if (canvas.pad)
                canvas.pad.endGesture()
        }
        onWheel: function (wheel) {
            if (!canvas.ed)
                return
            var dx = wheel.pixelDelta.x !== 0 ? -wheel.pixelDelta.x : -wheel.angleDelta.x / 4
            var dy = wheel.pixelDelta.y !== 0 ? -wheel.pixelDelta.y : -wheel.angleDelta.y / 4
            var ev = {
                ctrl: (wheel.modifiers & Qt.ControlModifier) !== 0,
                shift: (wheel.modifiers & Qt.ShiftModifier) !== 0,
                time: Date.now()
            }
            if (ev.shift && !ev.ctrl && dx === 0) {
                dx = dy
                dy = 0
            }
            canvas.ed.wheel(wheel.x, wheel.y, dx, dy, ev)
        }
    }

    function keyName(event) {
        switch (event.key) {
        case Qt.Key_Delete: return "delete"
        case Qt.Key_Backspace: return "backspace"
        case Qt.Key_Escape: return "escape"
        case Qt.Key_Return:
        case Qt.Key_Enter: return "enter"
        case Qt.Key_F2: return "f2"
        case Qt.Key_Left: return "left"
        case Qt.Key_Right: return "right"
        case Qt.Key_Up: return "up"
        case Qt.Key_Down: return "down"
        case Qt.Key_Space: return "space"
        case Qt.Key_BracketLeft:
        case Qt.Key_BraceLeft: return "["
        case Qt.Key_BracketRight:
        case Qt.Key_BraceRight: return "]"
        case Qt.Key_Equal:
        case Qt.Key_Plus: return "="
        case Qt.Key_Minus:
        case Qt.Key_Underscore: return "-"
        case Qt.Key_Question: return "?"
        case Qt.Key_Slash: return (event.modifiers & Qt.ShiftModifier) ? "?" : "/"
        }
        if (event.key >= Qt.Key_A && event.key <= Qt.Key_Z)
            return String.fromCharCode(event.key).toLowerCase()
        if (event.key >= Qt.Key_0 && event.key <= Qt.Key_9)
            return String.fromCharCode(event.key)
        return ""
    }

    Keys.onPressed: function (event) {
        if (!ed)
            return
        var name = keyName(event)
        if (!name)
            return
        var ev = {
            shift: (event.modifiers & Qt.ShiftModifier) !== 0,
            ctrl: (event.modifiers & Qt.ControlModifier) !== 0,
            alt: (event.modifiers & Qt.AltModifier) !== 0,
            time: Date.now()
        }
        if (pad.hostKey(name, ev)) {
            event.accepted = true
            return
        }
        if (name === "space" && event.isAutoRepeat) {
            event.accepted = true
            return
        }
        if (ed.key(name, ev))
            event.accepted = true
    }

    Keys.onReleased: function (event) {
        if (!ed || event.isAutoRepeat)
            return
        var name = keyName(event)
        if (name)
            ed.keyUp(name)
    }
}
