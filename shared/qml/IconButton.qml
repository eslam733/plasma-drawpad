import QtQuick 2.15
import QtQuick.Controls 2.15

// A compact icon button with a tooltip; 'active' shows it as the current choice.
ToolButton {
    id: button

    property string glyph: ""
    property string tip: ""
    property bool active: false
    property real glyphLineWidth: 1.5
    property color glyphColor: active ? pad.accentColor : pad.uiTextColor

    implicitWidth: 30
    implicitHeight: 30
    padding: 4
    checkable: false
    focusPolicy: Qt.NoFocus
    hoverEnabled: true

    background: Rectangle {
        radius: 4
        color: button.active ? Qt.rgba(pad.accentColor.r, pad.accentColor.g, pad.accentColor.b, 0.18)
                             : button.hovered ? Qt.rgba(pad.uiTextColor.r, pad.uiTextColor.g, pad.uiTextColor.b, 0.08)
                                              : "transparent"
    }

    contentItem: Glyph {
        kind: button.glyph
        color: button.enabled ? button.glyphColor : Qt.rgba(pad.uiTextColor.r, pad.uiTextColor.g, pad.uiTextColor.b, 0.35)
        lineWidth: button.glyphLineWidth
    }

    ToolTip.visible: hovered && tip.length > 0
    ToolTip.text: tip
    ToolTip.delay: 500
}
