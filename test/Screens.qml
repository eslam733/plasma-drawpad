import QtQuick 2.15
import QtQuick.Window 2.15
import "../shared/qml" as Shared
import "config.js" as Config

// Renders the README and store screenshots: Config.outDir/screenshot[-dark].png.
Window {
    width: 1280; height: 800; visible: true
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
            accentColor: "#3daee9"
            showPinButton: true
            host: QtObject {
                property string dataDir: Config.outDir
                property string picturesDir: Config.outDir
                property string documentsDir: Config.outDir
                function readFile(p, cb) { cb(files[p] || "") }
                function writeFile(p, t, cb, e) { files[p] = t; if (cb) cb(true) }
                function listDir(p, cb) { cb([]) }
                function removeFile(p, cb) { if (cb) cb(true) }
                function mkdir(p, cb) { if (cb) cb(true) }
                function copyText(t) {}
                function readClipboardText(cb) { cb("") }
                function copyImage(i) {}
            }
        }
    }

    Timer {
        running: true; interval: 600
        onTriggered: {
            var ed = pad.ed
            ed.command("renamePage", {index: 0, name: "Architecture"})
            ed.command("applyTemplate", "microservices")
            ed.command("addPage", "Data flow")
            ed.command("switchPage", 0)
            ed.command("deselect")
            ed.command("zoomFit")
            // one selected service shows the selection handles and the selection bar
            var orders = ed.page.shapes.filter(function (s) { return s.text === "Orders" })[0]
            if (orders)
                ed.selection = [orders.id]
            pad.rev++
            shot.start()
        }
    }
    Timer {
        id: shot
        interval: 500
        onTriggered: {
            var ed = pad.ed
            var keep = ed.selection
            ed.selection = []
            ed.command("zoomFit")
            ed.selection = keep
            pad.rev++
            console.log("SHOT viewport", ed.viewW, ed.viewH, "view", JSON.stringify(ed.page.view))
            grab.start()
        }
    }
    Timer {
        id: grab
        interval: 400
        onTriggered: background.grabToImage(function (r) {
            r.saveToFile(Config.outDir + (dark ? "/screenshot-dark.png" : "/screenshot.png"))
            Qt.quit()
        })
    }
}
