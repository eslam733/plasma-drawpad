import QtQuick
import QtQuick.Layouts
import QtCore
import org.kde.plasma.plasmoid
import org.kde.plasma.core as PlasmaCore
import org.kde.kirigami as Kirigami

PlasmoidItem {
    id: root

    // bundled so the panel icon works even when only the widget is installed (e.g. from the KDE Store)
    Plasmoid.icon: Qt.resolvedUrl("../icons/drawpad.svg")
    toolTipMainText: i18n("Draw Pad")
    toolTipSubText: i18n("Sketch a system design")
    hideOnWindowDeactivate: !Plasmoid.configuration.pinned

    fullRepresentation: DrawPad {
        Layout.minimumWidth: Kirigami.Units.gridUnit * 24
        Layout.minimumHeight: Kirigami.Units.gridUnit * 18
        Layout.preferredWidth: Kirigami.Units.gridUnit * 48
        Layout.preferredHeight: Kirigami.Units.gridUnit * 34

        Kirigami.Theme.colorSet: Kirigami.Theme.View
        Kirigami.Theme.inherit: false
        inkColor: Kirigami.Theme.textColor
        paperColor: Kirigami.Theme.backgroundColor
        accentColor: Kirigami.Theme.highlightColor
        uiTextColor: Kirigami.Theme.textColor
        fontFamily: Kirigami.Theme.defaultFont.family
        exportDir: decodeURIComponent(StandardPaths.writableLocation(StandardPaths.PicturesLocation).toString().replace(/^file:\/\//, ""))

        showPinButton: true
        pinned: Plasmoid.configuration.pinned
        showGrid: Plasmoid.configuration.showGrid

        onPinToggled: Plasmoid.configuration.pinned = !Plasmoid.configuration.pinned
        onGridToggled: on => Plasmoid.configuration.showGrid = on
        onPersist: json => Plasmoid.configuration.shapesJson = json

        Component.onCompleted: load(Plasmoid.configuration.shapesJson)
    }
}
