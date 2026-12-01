import QtQuick
import QtQuick.Controls
import QtCore
import DrawPad.Host 1.0
import "qml" as Shared

ApplicationWindow {
    id: window
    width: 1100
    height: 760
    minimumWidth: 520
    minimumHeight: 400
    visible: true
    title: "Draw Pad"

    Settings {
        id: store
        property string shapesJson: ""
        property string currentDrawing: "My drawing"
        property bool showGrid: true
        property alias windowWidth: window.width
        property alias windowHeight: window.height
    }

    Shared.DrawPad {
        anchors.fill: parent
        anchors.margins: 8

        host: HostApp

        inkColor: window.palette.text
        paperColor: window.palette.base
        accentColor: window.palette.highlight
        uiTextColor: window.palette.windowText
        fontFamily: Qt.application.font.family

        showGrid: store.showGrid
        currentDrawing: store.currentDrawing

        onGridToggled: function(on) { store.showGrid = on }

        Component.onCompleted: {
            if (store.shapesJson) {
                var json = store.shapesJson
                HostApp.writeFile(HostApp.dataDir + "/drawpad/drawings/My drawing.drawpad", json, function() {
                    store.shapesJson = ""
                })
            }
        }

        onCurrentDrawingChanged: {
            store.currentDrawing = currentDrawing
        }
    }
}
