import QtQuick 2.15
import QtQuick.Layouts 1.15
import Qt.labs.platform 1.1 as Platform
import org.kde.plasma.plasmoid 2.0
import org.kde.plasma.core 2.0 as PlasmaCore

Item {
    id: root

    // bundled so the panel icon works even when only the widget is installed (e.g. from the KDE Store)
    Plasmoid.icon: Qt.resolvedUrl("../icons/drawpad.svg")
    Plasmoid.toolTipMainText: i18n("Draw Pad")
    Plasmoid.toolTipSubText: i18n("Sketch a system design")
    Plasmoid.hideOnWindowDeactivate: !plasmoid.configuration.pinned

    Plasmoid.fullRepresentation: DrawPad {
        Layout.minimumWidth: PlasmaCore.Units.gridUnit * 24
        Layout.minimumHeight: PlasmaCore.Units.gridUnit * 18
        Layout.preferredWidth: PlasmaCore.Units.gridUnit * 48
        Layout.preferredHeight: PlasmaCore.Units.gridUnit * 34

        inkColor: PlasmaCore.Theme.viewTextColor
        paperColor: PlasmaCore.Theme.viewBackgroundColor
        accentColor: PlasmaCore.Theme.highlightColor
        uiTextColor: PlasmaCore.Theme.textColor
        fontFamily: PlasmaCore.Theme.defaultFont.family
        exportDir: decodeURIComponent(Platform.StandardPaths.writableLocation(Platform.StandardPaths.PicturesLocation).toString().replace(/^file:\/\//, ""))

        showPinButton: true
        pinned: plasmoid.configuration.pinned
        showGrid: plasmoid.configuration.showGrid

        onPinToggled: plasmoid.configuration.pinned = !plasmoid.configuration.pinned
        onGridToggled: plasmoid.configuration.showGrid = on
        onPersist: plasmoid.configuration.shapesJson = json

        Component.onCompleted: load(plasmoid.configuration.shapesJson)
    }
}
