import QtQuick 2.15
import QtQuick.Controls 2.15

// Zoom out, current zoom (click for 100%), zoom in, fit content.
Row {
    id: zoom

    property var pad
    property var ed: pad ? pad.ed : null
    property real level: {
        pad.rev
        return ed ? ed.page.view.zoom : 1
    }

    spacing: 2

    function run(command) {
        if (ed)
            ed.command(command)
    }

    IconButton {
        glyph: "minus"
        tip: "Zoom out (Ctrl+-)"
        onClicked: zoom.run("zoomOut")
    }
    Rectangle {
        width: 50
        height: 30
        radius: 4
        color: percentMouse.containsMouse ? Qt.rgba(pad.uiTextColor.r, pad.uiTextColor.g, pad.uiTextColor.b, 0.08) : "transparent"

        Label {
            anchors.centerIn: parent
            text: Math.round(zoom.level * 100) + "%"
            font.pixelSize: 12
            color: pad.uiTextColor
        }
        MouseArea {
            id: percentMouse
            anchors.fill: parent
            hoverEnabled: true
            onClicked: zoom.run("zoomReset")
        }
        ToolTip.visible: percentMouse.containsMouse
        ToolTip.text: "Actual size (Ctrl+0)"
        ToolTip.delay: 500
    }
    IconButton {
        glyph: "plus"
        tip: "Zoom in (Ctrl+=)"
        onClicked: zoom.run("zoomIn")
    }
    IconButton {
        glyph: "fit"
        tip: "Fit to content (Ctrl+1)"
        onClicked: zoom.run("zoomFit")
    }
}
