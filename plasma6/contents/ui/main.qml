import QtQuick 2.15
import QtQuick.Layouts 1.15
import org.kde.plasma.plasmoid 2.0
import org.kde.kirigami 2.20 as Kirigami
import "shared/qml" as Shared

Item {
    id: root

    Plasmoid.icon: Qt.resolvedUrl("../icons/drawpad.svg")
    Plasmoid.toolTipMainText: i18n("Draw Pad")
    Plasmoid.toolTipSubText: i18n("Sketch a system design")
    Plasmoid.hideOnWindowDeactivate: !plasmoid.configuration.pinned

    HostPlasma6 {
        id: hostService
    }

    Plasmoid.fullRepresentation: Shared.DrawPad {
        Layout.minimumWidth: Kirigami.Units.gridUnit * 24
        Layout.minimumHeight: Kirigami.Units.gridUnit * 18
        Layout.preferredWidth: Kirigami.Units.gridUnit * 48
        Layout.preferredHeight: Kirigami.Units.gridUnit * 34

        host: hostService

        inkColor: Kirigami.Theme.viewTextColor
        paperColor: Kirigami.Theme.viewBackgroundColor
        accentColor: Kirigami.Theme.highlightColor
        uiTextColor: Kirigami.Theme.textColor
        fontFamily: Kirigami.Theme.defaultFont.family

        showPinButton: true
        pinned: plasmoid.configuration.pinned
        showGrid: plasmoid.configuration.showGrid

        currentDrawing: plasmoid.configuration.currentDrawing || "My drawing"

        onPinToggled: plasmoid.configuration.pinned = !plasmoid.configuration.pinned
        onGridToggled: plasmoid.configuration.showGrid = on

        Component.onCompleted: {
            if (plasmoid.configuration.shapesJson) {
                var json = plasmoid.configuration.shapesJson
                hostService.writeFile(hostService.dataDir + "/drawpad/drawings/My drawing.drawpad", json, function() {
                    plasmoid.configuration.shapesJson = ""
                })
            }
        }

        onCurrentDrawingChanged: {
            plasmoid.configuration.currentDrawing = currentDrawing
        }
    }
}
