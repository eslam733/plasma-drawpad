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

        themeInk: Kirigami.Theme.viewTextColor
        themePaper: Kirigami.Theme.viewBackgroundColor
        accentColor: Kirigami.Theme.highlightColor
        uiTextColor: Kirigami.Theme.textColor
        fontFamily: Kirigami.Theme.defaultFont.family

        showPinButton: true
        pinned: plasmoid.configuration.pinned
        showGrid: plasmoid.configuration.showGrid

        currentDrawing: plasmoid.configuration.currentDrawing || "My drawing"
        paperMode: plasmoid.configuration.paperMode || "auto"
        legacyJson: plasmoid.configuration.shapesJson
        hostName: "plasma6"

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
