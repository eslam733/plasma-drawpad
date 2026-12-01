import QtQuick
import QtQuick.Controls
import "../shared/qml" as Shared

// Driven by test/undo_keys.py with real key events: Ctrl+Z must reach the canvas after
// using the style bar, undo page deletion, and keep the view. Not a standalone test.
ApplicationWindow {
    id: win
    width: 1100; height: 760; visible: true
    property var files: ({})

    Shared.DrawPad {
        id: pad
        anchors.fill: parent
        host: QtObject {
            property string dataDir: "/mem"
            property string picturesDir: "/mem"
            property string documentsDir: "/mem"
            function readFile(p, cb) { cb(win.files[p] || "") }
            function writeFile(p, t, cb, expected) { win.files[p] = t; if (cb) cb(true) }
            function listDir(p, cb) { cb([]) }
            function removeFile(p, cb) { if (cb) cb(true) }
            function mkdir(p, cb) { if (cb) cb(true) }
            function copyText(t) {}
            function readClipboardText(cb) { cb("") }
            function copyImage(i) {}
        }
    }

    function box(x1, y1, x2, y2, t) {
        pad.ed.command("setTool", "rect")
        pad.ed.pointerDown(x1, y1, {button: "left", time: t})
        pad.ed.pointerMove(x2, y2, {button: "left"})
        pad.ed.pointerUp(x2, y2, {button: "left", time: t + 50})
        pad.ed.command("setTool", "select")
    }
    function find(item, test) {
        if (test(item)) return item
        for (var i = 0; i < item.children.length; i++) {
            var f = find(item.children[i], test)
            if (f) return f
        }
        return null
    }
    function step(name) {
        if (name === "setup") {
            box(100, 100, 260, 200, 1000)
            box(400, 100, 560, 200, 3000)
            pad.ed.command("zoomIn")
            // use the font size box the way a user does: open it, pick a size
            var combo = find(pad, function (i) { return i.model !== undefined && i.popup !== undefined && i.currentIndex !== undefined && i.count === 5 })
            pad.ed.selection = [pad.ed.page.shapes[0].id]
            combo.popup.open()
            combo.activated(3)
            combo.popup.close()
        } else if (name === "pages") {
            pad.ed.command("addPage", "Notes")
            box(100, 300, 260, 400, 9000)
            pad.deletePage(1)
        }
        return state()
    }
    function state() {
        var focus = win.activeFocusItem
        return JSON.stringify({
            pages: pad.ed.doc.pages.map(function (p) { return p.name + ":" + p.shapes.length }),
            page: pad.ed.pageIndex,
            zoom: Math.round(pad.ed.page.view.zoom * 100),
            fontSize: pad.ed.page.shapes.length ? (pad.ed.page.shapes[0].style.fontSize || 14) : null,
            focusOnCanvas: !!focus && focus.paintOps !== undefined,
            status: pad.statusText
        })
    }
}
