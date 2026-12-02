import QtQuick 2.15
import QtQuick.Window 2.15
import "../shared/qml" as Shared
import "config.js" as Config

// Loads DrawPad with an in-memory host, draws a small diagram, then writes
// ui.png (the whole window) and the PNG export into Config.outDir.
Window {
    width: 1000; height: 720; visible: true
    readonly property bool dark: Config.dark

    property var files: ({})

    Rectangle {
        id: background
        anchors.fill: parent
        color: dark ? "#202326" : "#eff0f1"

        Shared.DrawPad {
            id: pad
            anchors.fill: parent
            anchors.margins: 8

            themeInk: dark ? "#fcfcfc" : "#232629"
            themePaper: dark ? "#1b1e20" : "#ffffff"
            uiTextColor: dark ? "#fcfcfc" : "#232629"
            showPinButton: true
            hostName: "harness"

            host: QtObject {
                property string dataDir: Config.outDir
                property string picturesDir: Config.outDir
                property string documentsDir: Config.outDir
                function readFile(path, cb) { cb(files[path] || "") }
                function writeFile(path, text, cb) { files[path] = text; if (cb) cb(true) }
                function listDir(path, cb) {
                    var out = []
                    for (var k in files)
                        if (k.indexOf(path + "/") === 0)
                            out.push(k.slice(path.length + 1))
                    cb(out)
                }
                function removeFile(path, cb) { delete files[path]; if (cb) cb(true) }
                function mkdir(path, cb) { if (cb) cb(true) }
                function copyText(text) {}
                function readClipboardText(cb) { cb("") }
                function copyImage(img) {}
            }

            onExported: function (path, ok) {
                console.log("EXPORTED", path, ok, pad.ed.viewW, pad.ed.viewH)
                if (!ok)
                    console.log("FAIL export")
                background.grabToImage(function (r) {
                    r.saveToFile(Config.outDir + "/ui.png")
                    Qt.quit()
                })
            }
        }
    }

    function findPainter(item) {
        if (item.paintOps !== undefined)
            return item
        for (var i = 0; i < item.children.length; i++) {
            var found = findPainter(item.children[i])
            if (found)
                return found
        }
        return null
    }

    Timer {
        running: true; interval: 500
        onTriggered: {
            var ed = pad.ed
            if (!ed) {
                console.log("FAIL no editor")
                Qt.quit()
                return
            }
            ed.command("applyTemplate", "microservices")
            ed.command("addPage", "Notes")
            ed.command("switchPage", 0)
            ed.command("selectAll")
            ed.command("zoomFit")
            if (!pad.hasSelection)
                console.log("FAIL selection bar state")
            // the editor must know the canvas's real size (fit, centring and zoom use it)
            var canvas = findPainter(pad)
            if (Math.round(ed.viewW) !== Math.round(canvas.width) || Math.round(ed.viewH) !== Math.round(canvas.height))
                console.log("FAIL editor viewport", ed.viewW, ed.viewH, "but canvas is", canvas.width, canvas.height)
            console.log("VIEW", ed.viewW, ed.viewH, JSON.stringify(ed.page.view))
            pad.exportPng(false, Config.outDir + "/export.png")
        }
    }
}
