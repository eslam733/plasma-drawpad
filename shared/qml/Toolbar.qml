import QtQuick 2.15
import QtQuick.Controls 2.15

// Drawing tools, the full shape library, and undo/redo.
Flow {
    id: toolbar

    property var pad
    property var ed: pad ? pad.ed : null
    property string activeTool: pad ? pad.activeTool : "select"
    property bool canUndo: {
        pad.rev
        return !!(ed && ed.history.canUndo)
    }
    property bool canRedo: {
        pad.rev
        return !!(ed && ed.history.canRedo)
    }

    spacing: 2

    function setTool(name) {
        if (ed)
            ed.command("setTool", name)
    }

    Repeater {
        model: [
            ["select", "select", "Select (V)"],
            ["hand", "hand", "Pan (H, or hold Space)"],
            ["pen", "pen", "Pen (P)"],
            ["line", "line", "Line (L)"],
            ["arrow", "arrow", "Arrow (A)"],
            ["text", "text", "Text (T)"],
            ["eraser", "eraser", "Eraser (E)"]
        ]
        delegate: IconButton {
            glyph: modelData[1]
            tip: modelData[2]
            active: toolbar.activeTool === modelData[0]
            onClicked: toolbar.setTool(modelData[0])
        }
    }

    Rectangle {
        width: 1
        height: 30
        color: Qt.rgba(pad.uiTextColor.r, pad.uiTextColor.g, pad.uiTextColor.b, 0.2)
    }

    Repeater {
        model: [
            ["rect", "rect", "Box (R)"],
            ["ellipse", "ellipse", "Ellipse (O)"],
            ["diamond", "diamond", "Diamond (D)"],
            ["db", "db", "Database (B)"],
            ["note", "note", "Sticky note (N)"],
            ["frame", "frame", "Frame (F)"]
        ]
        delegate: IconButton {
            glyph: modelData[1]
            tip: modelData[2]
            active: toolbar.activeTool === modelData[0]
            onClicked: toolbar.setTool(modelData[0])
        }
    }

    IconButton {
        id: shapesButton
        glyph: "shapes"
        tip: "All shapes: queue, cache, load balancer, cloud, actor, server…"
        active: shapeLibrary.opened || ["select", "hand", "pen", "line", "arrow", "text", "eraser", "rect", "ellipse",
                                         "diamond", "db", "note", "frame"].indexOf(toolbar.activeTool) < 0
        onClicked: shapeLibrary.open()

        ShapeLibrary {
            id: shapeLibrary
            pad: toolbar.pad
            y: shapesButton.height + 4
        }
    }

    Rectangle {
        width: 1
        height: 30
        color: Qt.rgba(pad.uiTextColor.r, pad.uiTextColor.g, pad.uiTextColor.b, 0.2)
    }

    IconButton {
        glyph: "undo"
        tip: "Undo (Ctrl+Z)"
        enabled: toolbar.canUndo
        onClicked: if (toolbar.ed) toolbar.ed.command("undo")
    }
    IconButton {
        glyph: "redo"
        tip: "Redo (Ctrl+Shift+Z)"
        enabled: toolbar.canRedo
        onClicked: if (toolbar.ed) toolbar.ed.command("redo")
    }
}
