import QtQuick 2.15
import QtQuick.Layouts 1.15
import org.kde.plasma.plasmoid 2.0
import org.kde.plasma.core 2.0 as PlasmaCore
import "shared/qml" as Shared

Item {
    id: root

    Plasmoid.icon: Qt.resolvedUrl("../icons/drawpad.svg")
    Plasmoid.toolTipMainText: i18n("Draw Pad")
    Plasmoid.toolTipSubText: i18n("Sketch a system design")
    Plasmoid.hideOnWindowDeactivate: !plasmoid.configuration.pinned

    HostPlasma5 {
        id: hostService
    }

    Plasmoid.fullRepresentation: Shared.DrawPad {
        Layout.minimumWidth: PlasmaCore.Units.gridUnit * 24
        Layout.minimumHeight: PlasmaCore.Units.gridUnit * 18
        Layout.preferredWidth: PlasmaCore.Units.gridUnit * 48
        Layout.preferredHeight: PlasmaCore.Units.gridUnit * 34

        host: hostService

        inkColor: PlasmaCore.Theme.viewTextColor
        paperColor: PlasmaCore.Theme.viewBackgroundColor
        accentColor: PlasmaCore.Theme.highlightColor
        uiTextColor: PlasmaCore.Theme.textColor
        fontFamily: PlasmaCore.Theme.defaultFont.family

        showPinButton: true
        pinned: plasmoid.configuration.pinned
        showGrid: plasmoid.configuration.showGrid

        currentDrawing: plasmoid.configuration.currentDrawing || "My drawing"

        onPinToggled: plasmoid.configuration.pinned = !plasmoid.configuration.pinned
        onGridToggled: plasmoid.configuration.showGrid = on

        Component.onCompleted: {
            if (plasmoid.configuration.shapesJson) {
                // Migrate v1 shapesJson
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
