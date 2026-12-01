import QtQuick 2.15
import QtQuick.Controls 2.15

Item {
    id: overlay
    property var ed
    anchors.fill: parent

    TextArea {
        id: textArea
        visible: ed && ed.editing
        text: ed && ed.editing ? ed.editing.text : ""
        x: ed && ed.editing ? ed.editing.rect.x : 0
        y: ed && ed.editing ? ed.editing.rect.y : 0
        width: ed && ed.editing ? ed.editing.rect.w : 100
        height: ed && ed.editing ? ed.editing.rect.h : 30
        wrapMode: TextArea.Wrap
        font.pixelSize: ed && ed.editing ? ed.editing.style.fontSize : 14
        font.bold: ed && ed.editing ? ed.editing.style.bold : false
        horizontalAlignment: ed && ed.editing ? (ed.editing.style.align === 'center' ? Text.AlignHCenter : (ed.editing.style.align === 'right' ? Text.AlignRight : Text.AlignLeft)) : Text.AlignLeft
        background: Rectangle { color: "transparent"; border.color: pad.accentColor }
        color: pad.uiTextColor

        onVisibleChanged: {
            if (visible) {
                forceActiveFocus()
                cursorPosition = text.length
            }
        }

        Keys.onPressed: function(event) {
            if (event.key === Qt.Key_Escape) {
                if (ed) ed.command("cancel")
                event.accepted = true
            } else if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter) {
                if (event.modifiers & Qt.ShiftModifier) {
                    // newline allowed
                } else {
                    if (ed) ed.command("commitText", text)
                    event.accepted = true
                }
            }
        }
    }
}
