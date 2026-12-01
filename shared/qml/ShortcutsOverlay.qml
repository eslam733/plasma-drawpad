import QtQuick 2.15
import QtQuick.Controls 2.15
import QtQuick.Layouts 1.15
import "../core/index.mjs" as Core

// Keyboard shortcut list (press ? on the canvas, or Menu > Keyboard shortcuts).
Popup {
    id: overlay

    onClosed: overlay.pad.focusCanvas()

    property var pad

    parent: Overlay.overlay
    x: Math.round((parent.width - width) / 2)
    y: Math.round((parent.height - height) / 2)
    width: Math.min(460, parent.width - 32)
    height: Math.min(520, parent.height - 32)
    padding: 12
    modal: true
    focus: true
    closePolicy: Popup.CloseOnEscape | Popup.CloseOnPressOutside

    background: Rectangle {
        color: pad.themePaper
        border.color: Qt.rgba(pad.uiTextColor.r, pad.uiTextColor.g, pad.uiTextColor.b, 0.3)
        radius: 6
    }

    contentItem: ColumnLayout {
        spacing: 6

        RowLayout {
            Label {
                text: "Keyboard shortcuts"
                font.bold: true
                font.pixelSize: 16
                color: pad.uiTextColor
                Layout.fillWidth: true
            }
            ToolButton {
                text: "✕"
                onClicked: overlay.close()
            }
        }

        ScrollView {
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true

            ColumnLayout {
                width: overlay.availableWidth
                spacing: 2

                Repeater {
                    model: Core.SHORTCUTS
                    delegate: RowLayout {
                        Layout.fillWidth: true
                        spacing: 12
                        Label {
                            text: modelData.keys
                            font.bold: true
                            color: pad.uiTextColor
                            horizontalAlignment: Text.AlignRight
                            Layout.preferredWidth: 140
                        }
                        Label {
                            text: modelData.action
                            color: pad.uiTextColor
                            Layout.fillWidth: true
                            wrapMode: Text.Wrap
                        }
                    }
                }
            }
        }
    }
}
