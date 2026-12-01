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

        themeInk: PlasmaCore.Theme.viewTextColor
        themePaper: PlasmaCore.Theme.viewBackgroundColor
        accentColor: PlasmaCore.Theme.highlightColor
        uiTextColor: PlasmaCore.Theme.textColor
        fontFamily: PlasmaCore.Theme.defaultFont.family

        showPinButton: true
        pinned: plasmoid.configuration.pinned
        showGrid: plasmoid.configuration.showGrid

        currentDrawing: plasmoid.configuration.currentDrawing || "My drawing"
        paperMode: plasmoid.configuration.paperMode || "auto"
        legacyJson: plasmoid.configuration.shapesJson
        hostName: "plasma5"

        onPinToggled: plasmoid.configuration.pinned = !plasmoid.configuration.pinned
        onGridToggled: plasmoid.configuration.showGrid = on
        onPaperModeChosen: plasmoid.configuration.paperMode = mode
        onLegacyMigrated: plasmoid.configuration.shapesJson = ""
        onShowRequested: plasmoid.expanded = true
        onHideRequested: plasmoid.expanded = false
        onToggleRequested: plasmoid.expanded = !plasmoid.expanded

        onCurrentDrawingChanged: {
            plasmoid.configuration.currentDrawing = currentDrawing
        }
    }
}
