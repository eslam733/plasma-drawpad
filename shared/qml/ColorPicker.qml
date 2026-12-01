import QtQuick 2.15
import QtQuick.Controls 2.15
import QtQuick.Layouts 1.15

// HSV color picker: saturation/value square, hue strip, hex field. Emits picked("#rrggbb").
Popup {
    id: picker

    property var pad
    property real hue: 0
    property real sat: 1
    property real val: 0.8
    readonly property color current: Qt.hsva(hue, sat, val, 1)

    signal picked(string hex)

    onClosed: pad.focusCanvas()

    width: 240
    padding: 10
    modal: true
    focus: true
    closePolicy: Popup.CloseOnEscape | Popup.CloseOnPressOutside

    background: Rectangle {
        color: pad.themePaper
        border.color: Qt.rgba(pad.uiTextColor.r, pad.uiTextColor.g, pad.uiTextColor.b, 0.3)
        radius: 6
    }

    function toHex(c) {
        function part(v) {
            var s = Math.round(v * 255).toString(16)
            return s.length < 2 ? "0" + s : s
        }
        return "#" + part(c.r) + part(c.g) + part(c.b)
    }

    function setFromHex(hex) {
        if (!/^#[0-9a-fA-F]{6}$/.test(hex))
            return false
        var r = parseInt(hex.slice(1, 3), 16) / 255
        var g = parseInt(hex.slice(3, 5), 16) / 255
        var b = parseInt(hex.slice(5, 7), 16) / 255
        var max = Math.max(r, g, b)
        var min = Math.min(r, g, b)
        var d = max - min
        var h = 0
        if (d > 0) {
            if (max === r)
                h = ((g - b) / d) % 6
            else if (max === g)
                h = (b - r) / d + 2
            else
                h = (r - g) / d + 4
            h = h / 6
            if (h < 0)
                h += 1
        }
        hue = h
        sat = max === 0 ? 0 : d / max
        val = max
        return true
    }

    function openWith(hex) {
        setFromHex(hex)
        hexField.text = toHex(current)
        open()
    }

    onCurrentChanged: {
        if (!hexField.activeFocus)
            hexField.text = toHex(current)
    }

    contentItem: ColumnLayout {
        spacing: 8

        Rectangle {
            id: square
            Layout.fillWidth: true
            Layout.preferredHeight: 150
            color: Qt.hsva(picker.hue, 1, 1, 1)
            radius: 3

            Rectangle {
                anchors.fill: parent
                radius: 3
                gradient: Gradient {
                    orientation: Gradient.Horizontal
                    GradientStop { position: 0; color: "white" }
                    GradientStop { position: 1; color: "#00ffffff" }
                }
            }
            Rectangle {
                anchors.fill: parent
                radius: 3
                gradient: Gradient {
                    GradientStop { position: 0; color: "#00000000" }
                    GradientStop { position: 1; color: "black" }
                }
            }
            Rectangle {
                width: 12
                height: 12
                radius: 6
                x: picker.sat * square.width - 6
                y: (1 - picker.val) * square.height - 6
                color: "transparent"
                border.color: picker.val > 0.5 ? "black" : "white"
                border.width: 2
            }
            MouseArea {
                anchors.fill: parent
                function pick(mouse) {
                    picker.sat = Math.max(0, Math.min(1, mouse.x / width))
                    picker.val = Math.max(0, Math.min(1, 1 - mouse.y / height))
                }
                onPressed: function (mouse) { pick(mouse) }
                onPositionChanged: function (mouse) { pick(mouse) }
            }
        }

        Rectangle {
            id: hueStrip
            Layout.fillWidth: true
            Layout.preferredHeight: 14
            radius: 3
            gradient: Gradient {
                orientation: Gradient.Horizontal
                GradientStop { position: 0.000; color: "#ff0000" }
                GradientStop { position: 0.167; color: "#ffff00" }
                GradientStop { position: 0.333; color: "#00ff00" }
                GradientStop { position: 0.500; color: "#00ffff" }
                GradientStop { position: 0.667; color: "#0000ff" }
                GradientStop { position: 0.833; color: "#ff00ff" }
                GradientStop { position: 1.000; color: "#ff0000" }
            }
            Rectangle {
                width: 4
                height: parent.height + 4
                y: -2
                x: picker.hue * hueStrip.width - 2
                color: "white"
                border.color: "black"
            }
            MouseArea {
                anchors.fill: parent
                function pick(mouse) {
                    picker.hue = Math.max(0, Math.min(1, mouse.x / width))
                }
                onPressed: function (mouse) { pick(mouse) }
                onPositionChanged: function (mouse) { pick(mouse) }
            }
        }

        RowLayout {
            spacing: 6
            Rectangle {
                width: 30
                height: 30
                radius: 4
                color: picker.current
                border.color: Qt.rgba(pad.uiTextColor.r, pad.uiTextColor.g, pad.uiTextColor.b, 0.3)
            }
            TextField {
                id: hexField
                Layout.fillWidth: true
                maximumLength: 7
                selectByMouse: true
                onTextEdited: picker.setFromHex(text)
                onAccepted: applyButton.clicked()
            }
            Button {
                id: applyButton
                text: "Use"
                onClicked: {
                    picker.picked(picker.toHex(picker.current))
                    picker.close()
                }
            }
        }
    }
}
