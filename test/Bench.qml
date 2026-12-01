import QtQuick 2.15
import QtQuick.Window 2.15
import "../shared/qml" as Shared

// Measures a shape drag: core pointerMove + QML bindings per move, render() per move,
// and painting one frame of the display list. Run with qmlscene; prints BENCH lines.
Window {
    width: 1600; height: 900; visible: true

    Shared.DrawPad {
        id: pad
        anchors.fill: parent
        host: null
    }

    Canvas {
        id: probe
        width: 1580; height: 760
        property var ops: []
        property var runs: []
        property real took: 0
        renderTarget: Canvas.Image
        onPaint: {
            if (ops.length === 0)
                return
            var ctx = getContext("2d")
            var t = Date.now()
            for (var i = 0; i < 10; i++) {
                ctx.reset()
                ctx.fillStyle = "#1e1f22"
                ctx.fillRect(0, 0, width, height)
                ctx.save()
                ctx.scale(2, 2)
                ctx.translate(-pad.ed.page.view.x, -pad.ed.page.view.y)
                painter().paintOps(ctx, ops)
                ctx.restore()
            }
            took = (Date.now() - t) / 10
            console.log("BENCH paint one frame (ms):", took.toFixed(1), runs[0].label, renderTarget === Canvas.FramebufferObject ? "fbo" : "image")
            runs.shift()
            if (runs.length === 0) {
                Qt.quit()
                return
            }
            ops = runs[0].ops
            Qt.callLater(requestPaint)
        }
    }

    function painter() {
        function find(item) {
            if (item.paintOps !== undefined) return item
            for (var i = 0; i < item.children.length; i++) {
                var f = find(item.children[i]); if (f) return f
            }
            return null
        }
        return find(pad)
    }

    Timer {
        running: true; interval: 600
        onTriggered: {
            var ed = pad.ed
            ed.command("applyTemplate", "microservices")
            ed.command("zoomFit")
            ed.command("deselect")
            var target = ed.page.shapes.filter(function (s) { return s.type !== "connector" })[2]
            var p = ed.worldToScreen(target.x + target.w / 2, target.y + target.h / 2)
            ed.pointerDown(p.x, p.y, {button: "left", time: 0})
            var t = Date.now()
            for (var i = 1; i <= 100; i++)
                ed.pointerMove(p.x + i * 3, p.y + i, {button: "left"})
            console.log("BENCH pointerMove + bindings per move (ms):", ((Date.now() - t) / 100).toFixed(2))
            t = Date.now()
            var ops
            for (var j = 0; j < 100; j++)
                ops = ed.render(pad.theme, {grid: true})
            console.log("BENCH render() per move with grid (ms):", ((Date.now() - t) / 100).toFixed(2), "ops:", ops.length)
            t = Date.now()
            for (var g = 0; g < 100; g++)
                ed.render(pad.theme, {grid: false})
            console.log("BENCH render() per move, grid on its own layer (ms):", ((Date.now() - t) / 100).toFixed(2))
            t = Date.now()
            pad.rev++
            for (var k = 0; k < 100; k++) pad.rev++
            console.log("BENCH rev++ bindings alone (ms):", ((Date.now() - t) / 100).toFixed(2))
            ed.pointerUp(p.x + 300, p.y + 100, {button: "left", time: 500})
            var noGrid = ed.render(pad.theme, {grid: false})
            probe.runs = [{label: "grid+shapes", ops: ops}, {label: "shapes only", ops: noGrid}, {label: "grid only", ops: [ops[0]]}]
            probe.ops = ops
            probe.requestPaint()
        }
    }
}
