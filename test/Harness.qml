import QtQuick 2.15
import QtQuick.Window 2.15
import "../shared"
import "config.js" as Config

// Drives DrawPad through its pointer API, then exports a PNG and quits.
// Run instructions are in README.md (it reads the export dir and theme from test/config.js).
Window {
    width: 900; height: 700; visible: true
    readonly property bool dark: Config.dark

    Rectangle {
        id: background
        anchors.fill: parent
        color: dark ? "#202326" : "#eff0f1"

        DrawPad {
            id: pad
            anchors.fill: parent
            anchors.margins: 8
        exportDir: Config.outDir
        inkColor: dark ? "#fcfcfc" : "#232629"
        paperColor: dark ? "#1b1e20" : "#ffffff"
        onExported: function (path, ok) {
            console.log("EXPORTED", path, ok, "shapes:", shapes.length, "undo:", undoStack.length)
            pad.statusText = ""; pad.selectedIndex = -1
            background.grabToImage(function (r) { r.saveToFile(Config.outDir + "/ui.png"); Qt.quit() })
        }
        }
    }

    function drag(tool, x1, y1, x2, y2, mods) {
        pad.tool = tool
        pad.pointerPress(x1, y1, 0)
        pad.pointerMove((x1 + x2) / 2, (y1 + y2) / 2, mods || 0)
        pad.pointerMove(x2, y2, mods || 0)
        pad.pointerRelease()
    }


    Timer {
        running: true; interval: 400
        onTriggered: {
            drag("ellipse", 32, 224, 128, 288)                    // 0 client
            drag("rect", 224, 208, 352, 304)                      // 1 gateway
            pad.colorKey = "#0090ff"; pad.filled = true
            drag("rect", 448, 96, 592, 176)                       // 2 auth
            drag("rect", 448, 336, 592, 416)                      // 3 orders
            pad.colorKey = "#30a46c"
            drag("db", 688, 80, 800, 192)                         // 4 users db
            drag("db", 688, 320, 800, 432)                        // 5 orders db
            pad.colorKey = "ink"; pad.filled = false
            drag("arrow", 128, 256, 224, 256)                     // 6
            drag("arrow", 352, 240, 448, 144)                     // 7
            drag("arrow", 352, 272, 448, 368)                     // 8
            drag("arrow", 592, 128, 688, 128)                     // 9
            drag("arrow", 592, 384, 688, 384)                     // 10
            pad.dashed = true; pad.colorKey = "#f76b15"
            drag("rect", 448, 496, 592, 560)                      // 11 queue
            drag("arrow", 520, 416, 520, 496)                     // 12 async
            pad.dashed = false; pad.colorKey = "#8e4ec6"
            drag("diamond", 224, 432, 352, 528)                   // 13
            pad.colorKey = "ink"
            pad.tool = "pen"; pad.pointerPress(40, 560, 0)
            for (var k = 0; k < 40; k++) pad.pointerMove(40 + k * 4, 560 + Math.sin(k / 3) * 10, 0)
            pad.pointerRelease()                                  // 14
            var labels = [[0,"Client"],[1,"API Gateway"],[2,"Auth Service"],[3,"Order Service"],[4,"Users DB"],[5,"Orders DB"],[6,"HTTPS"],[8,"REST"],[11,"Kafka: order.created"],[12,"async"],[13,"Rate limit?"]]
            for (var i = 0; i < labels.length; i++) { pad.beginLabelEdit(labels[i][0]); pad.editorSetText(labels[i][1]); pad.commitText() }
            pad.tool = "text"; pad.pointerPress(32, 32, 0); pad.editorSetText("Checkout flow v1"); pad.commitText()
            // move test: shift the diamond by one grid cell right, then undo/redo it
            pad.tool = "select"; pad.pointerPress(288, 480, 0); pad.pointerMove(304, 480, 0); pad.pointerRelease()
            pad.undo(); pad.redo()
            // eraser test: draw a stray line and erase it
            drag("line", 640, 512, 800, 512); var before = pad.shapes.length
            pad.tool = "eraser"; pad.pointerPress(720, 512, 0); pad.pointerRelease()
            console.log("erase ok:", pad.shapes.length === before - 1)
            // persistence round-trip
            var json = JSON.stringify(pad.shapes); pad.load(json)
            console.log("reload ok:", JSON.stringify(pad.shapes) === json)
            pad.tool = "select"; pad.selectedIndex = 2
            pad.exportPng()
        }
    }
}
