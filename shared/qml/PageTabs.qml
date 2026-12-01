import QtQuick 2.15
import QtQuick.Controls 2.15
import QtQuick.Layouts 1.15

RowLayout {
    property var ed
    spacing: 4

    Repeater {
        model: ed ? ed.doc.pages.length : 0
        Button {
            text: ed.doc.pages[index].name
            checked: ed.pageIndex === index
            onClicked: if (ed) ed.command("switchPage", index)
            onDoubleClicked: {
                renameField.text = ed.doc.pages[index].name
                renameField.pageIndex = index
                renamePopup.open()
            }
        }
    }

    Button {
        text: "+"
        onClicked: if (ed) ed.command("addPage")
    }

    Popup {
        id: renamePopup
        width: 150; height: 38
        anchors.centerIn: parent
        background: Rectangle { color: pad.paperColor; border.color: pad.uiTextColor }
        contentItem: TextInput {
            id: renameField
            color: pad.uiTextColor
            verticalAlignment: TextInput.AlignVCenter
            property int pageIndex: -1
            onAccepted: {
                if (ed) ed.command("renamePage", {index: pageIndex, name: text})
                renamePopup.close()
            }
        }
        onOpened: renameField.forceActiveFocus()
    }
}
