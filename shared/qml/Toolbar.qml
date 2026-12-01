import QtQuick 2.15
import QtQuick.Controls 2.15
import QtQuick.Layouts 1.15

Flow {
    id: toolbar
    property var ed
    property string activeTool: ""
    spacing: 4

    function btn(toolId, iconName) {
        return { tool: toolId, icon: iconName }
    }

    Repeater {
        model: [
            btn("select", "select"), btn("hand", "hand"), btn("pen", "pen"),
            btn("line", "line"), btn("arrow", "arrow"), btn("text", "text"), btn("eraser", "eraser")
        ]
        ToolButton {
            checked: activeTool === modelData.tool
            onClicked: if (ed) ed.command('setTool', modelData.tool)
            contentItem: Glyph { kind: modelData.icon; color: parent.checked ? pad.accentColor : pad.uiTextColor }
        }
    }

    Rectangle { width: 1; height: 24; color: pad.uiTextColor; opacity: 0.2 }

    Repeater {
        model: [
            btn("rect", "rect"), btn("ellipse", "ellipse"), btn("diamond", "diamond"),
            btn("db", "db"), btn("note", "note"), btn("frame", "frame")
        ]
        ToolButton {
            checked: activeTool === modelData.tool
            onClicked: if (ed) ed.command('setTool', modelData.tool)
            contentItem: Glyph { kind: modelData.icon; color: parent.checked ? pad.accentColor : pad.uiTextColor }
        }
    }

    ToolButton {
        id: shapesBtn
        text: "Shapes▾"
        contentItem: Row {
            spacing: 2
            Glyph { kind: "shapes"; color: shapesBtn.checked ? pad.accentColor : pad.uiTextColor }
            Text { text: "▾"; color: shapesBtn.checked ? pad.accentColor : pad.uiTextColor; anchors.verticalCenter: parent.verticalCenter }
        }
        onClicked: shapeLib.open()
    }

    Rectangle { width: 1; height: 24; color: pad.uiTextColor; opacity: 0.2 }

    ToolButton {
        onClicked: if (ed) ed.command('undo')
        contentItem: Glyph { kind: "undo"; color: pad.uiTextColor }
    }
    ToolButton {
        onClicked: if (ed) ed.command('redo')
        contentItem: Glyph { kind: "redo"; color: pad.uiTextColor }
    }

    ShapeLibrary {
        id: shapeLib
        ed: toolbar.ed
        x: shapesBtn.x
        y: shapesBtn.y + shapesBtn.height
    }
}
