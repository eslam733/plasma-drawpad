import QtQuick 2.15
import QtQuick.Controls 2.15
import QtQuick.Layouts 1.15
import "../core/index.mjs" as Core

Popup {
    id: popup
    width: 400
    height: 500
    modal: true
    focus: true
    closePolicy: Popup.CloseOnEscape | Popup.CloseOnPressOutside

    background: Rectangle {
        color: pad.paperColor
        border.color: pad.uiTextColor
        border.width: 1
        radius: 4
    }

    ScrollView {
        anchors.fill: parent
        clip: true

        ColumnLayout {
            width: parent.width
            spacing: 4

            Text {
                text: "Keyboard Shortcuts"
                font.bold: true
                font.pixelSize: 16
                color: pad.uiTextColor
                Layout.alignment: Qt.AlignHCenter
                Layout.margins: 8
            }

            Repeater {
                model: Core.SHORTCUTS
                RowLayout {
                    Layout.fillWidth: true
                    Layout.margins: 4
                    Text {
                        text: modelData.keys
                        font.bold: true
                        color: pad.uiTextColor
                        Layout.preferredWidth: 150
                        horizontalAlignment: Text.AlignRight
                    }
                    Text {
                        text: modelData.action
                        color: pad.uiTextColor
                        Layout.fillWidth: true
                    }
                }
            }
        }
    }
}
