import QtQuick 2.15
import QtQuick.Controls 2.15
import QtQuick.Layouts 1.15

// Style controls. They show the style of the single selected item (or the style for
// new items when nothing is selected) and change both through the setStyle command.
// None of them keeps keyboard focus, so shortcuts such as Ctrl+Z keep reaching the canvas.
Flow {
    id: bar

    property var pad
    property var ed: pad ? pad.ed : null
    property var style: {
        pad.rev
        return currentStyle()
    }
    property var connector: {
        pad.rev
        return selectedConnector()
    }
    property bool connectorMode: connector !== null || pad.activeTool === "line" || pad.activeTool === "arrow"

    readonly property var swatches: ["ink", "#e5484d", "#f76b15", "#d6a10b", "#30a46c", "#0090ff", "#8e4ec6", "#8b8d98"]
    readonly property var heads: ["none", "arrow", "open", "triangle", "diamond", "circle"]

    spacing: 2

    function selectedItems() {
        if (!ed)
            return []
        var out = []
        var shapes = ed.page.shapes
        for (var i = 0; i < shapes.length; i++) {
            if (ed.selection.indexOf(shapes[i].id) >= 0)
                out.push(shapes[i])
        }
        return out
    }

    function currentStyle() {
        if (!ed)
            return {}
        var items = selectedItems()
        return items.length === 1 ? items[0].style : ed.style
    }

    function selectedConnector() {
        var items = selectedItems()
        for (var i = 0; i < items.length; i++) {
            if (items[i].type === "connector")
                return items[i]
        }
        return null
    }

    function setStyle(change) {
        if (ed)
            ed.command("setStyle", change)
    }

    function setConnector(change) {
        if (ed)
            ed.command("setConnector", change)
    }

    function swatchColor(key) {
        return key === "ink" ? pad.inkColor : key
    }

    // Colors
    Repeater {
        model: bar.swatches
        delegate: Rectangle {
            width: 22
            height: 22
            radius: 11
            y: 4
            color: bar.swatchColor(modelData)
            border.width: bar.style.stroke === modelData ? 2.5 : 1
            border.color: bar.style.stroke === modelData ? pad.accentColor : Qt.rgba(pad.uiTextColor.r, pad.uiTextColor.g, pad.uiTextColor.b, 0.3)

            MouseArea {
                anchors.fill: parent
                anchors.margins: -2
                cursorShape: Qt.PointingHandCursor
                onClicked: bar.setStyle({stroke: modelData})
            }
        }
    }

    IconButton {
        glyph: "color"
        tip: "Custom color"
        active: bar.swatches.indexOf(bar.style.stroke) < 0
        onClicked: colorPicker.openWith(bar.style.stroke === "ink" ? pad.inkColor.toString() : bar.style.stroke)
    }

    Item { width: 8; height: 30 }

    // Fill
    Repeater {
        model: [["none", "fill-none", "No fill"], ["tint", "fill-tint", "Tinted fill"], ["solid", "fill-solid", "Solid fill"]]
        delegate: IconButton {
            glyph: modelData[1]
            tip: modelData[2]
            active: bar.style.fill === modelData[0]
            onClicked: bar.setStyle({fill: modelData[0]})
        }
    }

    Item { width: 8; height: 30 }

    // Stroke width and dash
    Repeater {
        model: [1.5, 2.5, 4]
        delegate: IconButton {
            glyph: "width"
            glyphLineWidth: modelData
            tip: ["Thin", "Medium", "Bold"][index] + " line"
            active: bar.style.width === modelData
            onClicked: bar.setStyle({width: modelData})
        }
    }
    Repeater {
        model: [["solid", "solid", "Solid line"], ["dashed", "dashed", "Dashed line"], ["dotted", "dotted", "Dotted line"]]
        delegate: IconButton {
            glyph: modelData[1]
            tip: modelData[2]
            active: bar.style.dash === modelData[0]
            onClicked: bar.setStyle({dash: modelData[0]})
        }
    }

    IconButton {
        glyph: "sketchy"
        tip: "Hand-drawn look"
        active: !!bar.style.sketchy
        onClicked: bar.setStyle({sketchy: !bar.style.sketchy})
    }

    Slider {
        focusPolicy: Qt.NoFocus
        onPressedChanged: if (!pressed) bar.pad.focusCanvas()
        id: opacitySlider
        width: 70
        height: 30
        from: 0.1
        to: 1
        value: bar.style.opacity === undefined ? 1 : bar.style.opacity
        onMoved: bar.setStyle({opacity: Math.round(value * 20) / 20})
        ToolTip.visible: hovered
        ToolTip.text: "Opacity " + Math.round(value * 100) + "%"
    }

    Item { width: 8; height: 30 }

    // Text
    ComboBox {
        focusPolicy: Qt.NoFocus
        popup.onClosed: bar.pad.focusCanvas()
        id: fontSize
        width: 84
        height: 30
        model: [12, 14, 18, 24, 32]
        currentIndex: Math.max(0, model.indexOf(bar.style.fontSize || 14))
        onActivated: function (index) {
            bar.setStyle({fontSize: model[index]})
        }
        ToolTip.visible: hovered
        ToolTip.text: "Text size"
    }
    IconButton {
        glyph: "bold"
        tip: "Bold text"
        active: !!bar.style.bold
        onClicked: bar.setStyle({bold: !bar.style.bold})
    }
    Repeater {
        model: [["left", "text-left"], ["center", "text-center"], ["right", "text-right"]]
        delegate: IconButton {
            glyph: modelData[1]
            tip: "Align text " + modelData[0]
            active: (bar.style.align || "center") === modelData[0]
            onClicked: bar.setStyle({align: modelData[0]})
        }
    }

    // Connectors: route and arrowheads, shown while drawing or editing a connector
    Item { width: 8; height: 30; visible: bar.connectorMode }
    Repeater {
        model: [["straight", "route-straight", "Straight"], ["elbow", "route-elbow", "Elbow"], ["curved", "route-curved", "Curved"]]
        delegate: IconButton {
            visible: bar.connectorMode
            glyph: modelData[1]
            tip: modelData[2] + " connector"
            active: (bar.connector ? bar.connector.route : (bar.ed && bar.ed.style.route) || "straight") === modelData[0]
            onClicked: bar.setConnector({route: modelData[0]})
        }
    }
    ComboBox {
        focusPolicy: Qt.NoFocus
        popup.onClosed: bar.pad.focusCanvas()
        visible: bar.connectorMode
        width: 118
        height: 30
        model: bar.heads
        currentIndex: Math.max(0, model.indexOf(bar.connector ? bar.connector.startHead : (bar.ed && bar.ed.style.startHead) || "none"))
        onActivated: function (index) {
            bar.setConnector({startHead: model[index]})
        }
        ToolTip.visible: hovered
        ToolTip.text: "Start arrowhead"
    }
    ComboBox {
        focusPolicy: Qt.NoFocus
        popup.onClosed: bar.pad.focusCanvas()
        visible: bar.connectorMode
        width: 118
        height: 30
        model: bar.heads
        currentIndex: Math.max(0, model.indexOf(bar.connector ? bar.connector.endHead : (bar.ed && bar.ed.style.endHead) || (bar.pad.activeTool === "line" ? "none" : "arrow")))
        onActivated: function (index) {
            bar.setConnector({endHead: model[index]})
        }
        ToolTip.visible: hovered
        ToolTip.text: "End arrowhead"
    }

    ColorPicker {
        id: colorPicker
        pad: bar.pad
        onPicked: function (hex) {
            bar.setStyle({stroke: hex})
        }
    }
}
