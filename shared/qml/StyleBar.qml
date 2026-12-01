import QtQuick 2.15
import QtQuick.Controls 2.15
import QtQuick.Layouts 1.15

RowLayout {
    property var ed
    spacing: 4

    Repeater {
        model: ["ink", "#e53935", "#00796b", "#1e88e5", "#fbc02d"]
        Rectangle {
            width: 20; height: 20
            color: modelData === "ink" ? pad.inkColor : modelData
            border.color: pad.uiTextColor
            MouseArea {
                anchors.fill: parent
                onClicked: if (ed) ed.command("setStyle", {stroke: modelData})
            }
        }
    }

    Button {
        text: "Color..."
        onClicked: colorPicker.open()
    }

    Popup {
        id: colorPicker
        width: 200; height: 250
        modal: true
        focus: true
        background: Rectangle { color: pad.paperColor; border.color: pad.uiTextColor }
        ColumnLayout {
            anchors.fill: parent
            anchors.margins: 8
            Rectangle {
                id: hsvSquare
                Layout.fillWidth: true
                Layout.fillHeight: true
                color: Qt.hsva(hueSlider.value, 1, 1, 1)
                Rectangle {
                    anchors.fill: parent
                    gradient: Gradient {
                        GradientStop { position: 0.0; color: "white" }
                        GradientStop { position: 1.0; color: "transparent" }
                    }
                    rotation: -90
                }
                Rectangle {
                    anchors.fill: parent
                    gradient: Gradient {
                        GradientStop { position: 0.0; color: "transparent" }
                        GradientStop { position: 1.0; color: "black" }
                    }
                }
                MouseArea {
                    anchors.fill: parent
                    onPositionChanged: function(mouse) {
                        sat = Math.max(0, Math.min(1, mouse.x / width))
                        val = Math.max(0, Math.min(1, 1 - mouse.y / height))
                        updateColor()
                    }
                }
                property real sat: 1
                property real val: 1
                function updateColor() {
                    var c = Qt.hsva(hueSlider.value, sat, val, 1)
                    hexField.text = c.toString()
                }
            }
            Slider {
                id: hueSlider
                Layout.fillWidth: true
                from: 0; to: 1
                onValueChanged: hsvSquare.updateColor()
            }
            RowLayout {
                TextField {
                    id: hexField
                    Layout.fillWidth: true
                    text: "#000000"
                }
                Button {
                    text: "OK"
                    onClicked: {
                        if (ed) ed.command("setStyle", {stroke: hexField.text})
                        colorPicker.close()
                    }
                }
            }
        }
    }

    ComboBox {
        model: ["none", "tint", "solid"]
        onActivated: function(index) { if (ed) ed.command("setStyle", {fill: model[index]}) }
    }

    ComboBox {
        model: [1.5, 2.5, 4]
        onActivated: function(index) { if (ed) ed.command("setStyle", {width: model[index]}) }
    }

    ComboBox {
        model: ["solid", "dashed", "dotted"]
        onActivated: function(index) { if (ed) ed.command("setStyle", {dash: model[index]}) }
    }

    Slider {
        from: 0.1; to: 1.0; value: 1.0
        width: 60
        onValueChanged: if (ed) ed.command("setStyle", {opacity: value})
    }

    CheckBox {
        text: "Sketchy"
        onClicked: if (ed) ed.command("setStyle", {sketchy: checked})
    }

    ComboBox {
        model: [0, 4, 8, 16]
        onActivated: function(index) { if (ed) ed.command("setStyle", {radius: model[index]}) }
    }

    ComboBox {
        model: [12, 14, 18, 24, 32]
        onActivated: function(index) { if (ed) ed.command("setStyle", {fontSize: model[index]}) }
    }

    CheckBox {
        text: "B"
        font.bold: true
        onClicked: if (ed) ed.command("setStyle", {bold: checked})
    }

    ComboBox {
        model: ["left", "center", "right"]
        onActivated: function(index) { if (ed) ed.command("setStyle", {align: model[index]}) }
    }

    // connector properties
    ComboBox {
        model: ["straight", "elbow", "curved"]
        onActivated: function(index) { if (ed) ed.command("setConnector", {route: model[index]}) }
    }
    ComboBox {
        model: ["none", "arrow", "open", "triangle", "diamond", "circle"]
        onActivated: function(index) { if (ed) ed.command("setConnector", {startHead: model[index]}) }
    }
    ComboBox {
        model: ["none", "arrow", "open", "triangle", "diamond", "circle"]
        onActivated: function(index) { if (ed) ed.command("setConnector", {endHead: model[index]}) }
    }
}
