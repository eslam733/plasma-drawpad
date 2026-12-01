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
        property string paperMode: "auto"
        property alias windowWidth: window.width
        property alias windowHeight: window.height
    }

    Shared.DrawPad {
        anchors.fill: parent
        anchors.margins: 8

        host: HostApp

        themeInk: window.palette.text
        themePaper: window.palette.base
        accentColor: window.palette.highlight
        uiTextColor: window.palette.windowText
        fontFamily: Qt.application.font.family

        showGrid: store.showGrid
        currentDrawing: store.currentDrawing
        paperMode: store.paperMode
        legacyJson: store.shapesJson
        hostName: "app"

        onGridToggled: function(on) { store.showGrid = on }
        onPaperModeChosen: function(mode) { store.paperMode = mode }
        onLegacyMigrated: store.shapesJson = ""
        onShowRequested: { window.show(); window.raise(); window.requestActivate() }
        onHideRequested: window.showMinimized()
        onToggleRequested: window.visibility === Window.Minimized ? (window.showNormal(), window.raise(), window.requestActivate()) : window.showMinimized()

        onCurrentDrawingChanged: {
            store.currentDrawing = currentDrawing
        }
    }
}
