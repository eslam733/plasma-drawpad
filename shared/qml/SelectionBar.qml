import QtQuick 2.15
import QtQuick.Controls 2.15

// Actions for the current selection: align, distribute, group, layer order, lock,
// rotate, duplicate and delete. DrawPad floats it over the bottom of the canvas.
Flow {
    id: bar

    property var pad
    property var ed: pad ? pad.ed : null
    property int count: {
        pad.rev
        return ed ? ed.selection.length : 0
    }
    property bool anyLocked: {
        pad.rev
        if (!ed)
            return false
        var shapes = ed.page.shapes
        for (var i = 0; i < shapes.length; i++) {
            if (shapes[i].locked && ed.selection.indexOf(shapes[i].id) >= 0)
                return true
        }
        return false
    }

    spacing: 2

    function run(command, arg) {
        if (ed)
            ed.command(command, arg)
    }

    Repeater {
        model: [
            ["align-left", "left", "Align left edges"],
            ["align-hcenter", "hcenter", "Align centers horizontally"],
            ["align-right", "right", "Align right edges"],
            ["align-top", "top", "Align top edges"],
            ["align-vcenter", "vcenter", "Align centers vertically"],
            ["align-bottom", "bottom", "Align bottom edges"]
        ]
        delegate: IconButton {
            glyph: modelData[0]
            tip: modelData[2]
            enabled: bar.count >= 2
            onClicked: bar.run("align", modelData[1])
        }
    }

    IconButton {
        glyph: "dist-h"
        tip: "Distribute horizontally"
        enabled: bar.count >= 3
        onClicked: bar.run("distribute", "h")
    }
    IconButton {
        glyph: "dist-v"
        tip: "Distribute vertically"
        enabled: bar.count >= 3
        onClicked: bar.run("distribute", "v")
    }

    Item { width: 8; height: 30 }

    IconButton {
        glyph: "group"
        tip: "Group (Ctrl+G)"
        enabled: bar.count >= 2
        onClicked: bar.run("group")
    }
    IconButton {
        glyph: "ungroup"
        tip: "Ungroup (Ctrl+Shift+G)"
        onClicked: bar.run("ungroup")
    }
    IconButton {
        glyph: "front"
        tip: "Bring to front (Ctrl+Shift+])"
        onClicked: bar.run("front")
    }
    IconButton {
        glyph: "back"
        tip: "Send to back (Ctrl+Shift+[)"
        onClicked: bar.run("back")
    }
    IconButton {
        glyph: bar.anyLocked ? "unlock" : "lock"
        tip: bar.anyLocked ? "Unlock (Ctrl+L)" : "Lock (Ctrl+L)"
        active: bar.anyLocked
        onClicked: bar.run(bar.anyLocked ? "unlock" : "lock")
    }
    IconButton {
        glyph: "rot-left"
        tip: "Rotate 15° left"
        onClicked: bar.run("rotate", -15)
    }
    IconButton {
        glyph: "rot-right"
        tip: "Rotate 15° right"
        onClicked: bar.run("rotate", 15)
    }
    IconButton {
        glyph: "duplicate"
        tip: "Duplicate (Ctrl+D)"
        onClicked: bar.run("duplicate")
    }
    IconButton {
        glyph: "clear"
        tip: "Delete (Del)"
        onClicked: bar.run("delete")
    }

    Text {
        height: 30
        leftPadding: 6
        verticalAlignment: Text.AlignVCenter
        text: bar.count + " selected"
        color: Qt.rgba(pad.uiTextColor.r, pad.uiTextColor.g, pad.uiTextColor.b, 0.6)
        font.pixelSize: 12
    }
}
