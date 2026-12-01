import QtQuick 2.15
import QtQuick.Window 2.15
import "../shared/qml" as Shared
import "config.js" as Config

Window {
    width: 900; height: 700; visible: true
    readonly property bool dark: Config.dark

    Rectangle {
        id: background
        anchors.fill: parent
        color: dark ? "#202326" : "#eff0f1"

        Shared.DrawPad {
            id: pad
            anchors.fill: parent
            anchors.margins: 8
            
            inkColor: dark ? "#fcfcfc" : "#232629"
            paperColor: dark ? "#1b1e20" : "#ffffff"
            
            host: QtObject {
                property string dataDir: Config.outDir
                property string picturesDir: Config.outDir
                property string documentsDir: Config.outDir
                function readFile(path, cb) { cb(null) }
                function writeFile(path, text, cb) { cb(true) }
                function listDir(path, cb) { cb([]) }
                function removeFile(path) {}
                function mkdir(path) {}
                function copyText(text) {}
                function readClipboardText(cb) { cb("") }
                function copyImage(img) {}
            }
            
            onExported: function (path, ok) {
                console.log("EXPORTED", path, ok)
                background.grabToImage(function (r) { r.saveToFile(Config.outDir + "/ui.png"); Qt.quit() })
            }
        }
    }

    Timer {
        running: true; interval: 400
        onTriggered: {
            if (pad.ed) {
                // Box 1
                pad.ed.command("setTool", "rect")
                pad.ed.pointerDown(100, 100, {button: 'left', time: 0})
                pad.ed.pointerUp(100, 100, {button: 'left', time: 50})

                // Box 2
                pad.ed.command("setTool", "ellipse")
                pad.ed.pointerDown(300, 100, {button: 'left', time: 100})
                pad.ed.pointerUp(300, 100, {button: 'left', time: 150})

                // Bound arrow
                pad.ed.command("setTool", "arrow")
                pad.ed.pointerDown(100, 100, {button: 'left', time: 200})
                pad.ed.pointerMove(300, 100, {button: 'left'})
                pad.ed.pointerUp(300, 100, {button: 'left', time: 300})

                // Template
                pad.ed.command("applyTemplate", "microservices")
                pad.exportPng()
            }
        }
    }
}
