import QtQuick
import QtQuick.Controls
import QtCore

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
        property string shapesJson: "[]"
        property bool showGrid: true
        property alias windowWidth: window.width
        property alias windowHeight: window.height
    }

    DrawPad {
        anchors.fill: parent
        anchors.margins: 8

        inkColor: window.palette.text
        paperColor: window.palette.base
        accentColor: window.palette.highlight
        uiTextColor: window.palette.windowText
        fontFamily: Qt.application.font.family
        exportDir: decodeURIComponent(StandardPaths.writableLocation(StandardPaths.PicturesLocation).toString().replace(/^file:\/\//, ""))

        showGrid: store.showGrid
        onGridToggled: on => store.showGrid = on
        onPersist: json => store.shapesJson = json

        Component.onCompleted: load(store.shapesJson)
    }
}
