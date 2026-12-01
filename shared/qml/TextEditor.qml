import QtQuick 2.15
import QtQuick.Controls 2.15

// Multi-line editor shown over the canvas while the core asks for text (ed.editing).
// Enter commits, Shift+Enter adds a line, Esc cancels.
TextArea {
    id: area

    property var pad
    property var editing: null

    visible: editing !== null
    x: editing ? editing.rect.x : 0
    y: editing ? editing.rect.y : 0
    width: editing ? Math.max(120, editing.rect.w) : 120
    height: editing ? Math.max(contentHeight + topPadding + bottomPadding, editing.rect.h) : 32
    padding: 4
    wrapMode: TextEdit.Wrap
    selectByMouse: true
    font.family: pad ? pad.fontFamily : "sans-serif"
    font.pixelSize: editing ? editing.fontSize * (pad && pad.ed ? pad.ed.page.view.zoom : 1) : 14
    font.bold: editing ? editing.bold : false
    horizontalAlignment: {
        if (!editing)
            return TextEdit.AlignLeft
        if (editing.align === "center")
            return TextEdit.AlignHCenter
        if (editing.align === "right")
            return TextEdit.AlignRight
        return TextEdit.AlignLeft
    }
    color: pad ? pad.inkColor : "black"
    background: Rectangle {
        color: pad ? pad.paperColor : "white"
        border.color: pad ? pad.accentColor : "steelblue"
        border.width: 1.5
        radius: 3
    }

    // Set by the pad when the core starts an edit; keeps the typed text separate
    // from the binding so typing is not overwritten.
    function begin(request) {
        editing = request
        text = request.text || ""
        forceActiveFocus()
        selectAll()
    }

    function finish() {
        editing = null
    }

    Keys.onPressed: function (event) {
        if (event.key === Qt.Key_Escape) {
            pad.cancelEdit()
            event.accepted = true
            return
        }
        if ((event.key === Qt.Key_Return || event.key === Qt.Key_Enter) && !(event.modifiers & Qt.ShiftModifier)) {
            pad.commitOpenEdit()
            event.accepted = true
        }
    }
}
