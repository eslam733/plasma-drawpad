import QtQuick 2.15
import QtQuick.Controls 2.15
import QtQuick.Layouts 1.15

// One tab per page. Click switches, double-click renames, right-click offers
// rename, move and delete; '+' adds a page.
Flow {
    id: tabs

    property var pad
    property var ed: pad ? pad.ed : null
    property var pages: {
        pad.rev
        return ed ? ed.doc.pages.map(function (p) { return p.name }) : []
    }
    property int current: {
        pad.rev
        return ed ? ed.pageIndex : 0
    }
    property int menuIndex: -1

    spacing: 2

    function run(command, arg) {
        if (ed)
            ed.command(command, arg)
    }

    function startRename(index) {
        menuIndex = index
        renameField.text = pages[index]
        renameDialog.open()
    }

    // Plain items rather than ToolButtons: the KDE desktop style paints a ToolButton's
    // label inside its background, so a custom background would hide the page name.
    Repeater {
        model: tabs.pages
        delegate: Rectangle {
            id: tab

            property bool selected: index === tabs.current

            width: tabLabel.implicitWidth + 20
            height: 28
            radius: 4
            color: selected ? Qt.rgba(pad.accentColor.r, pad.accentColor.g, pad.accentColor.b, 0.18)
                            : tabMouse.containsMouse ? Qt.rgba(pad.uiTextColor.r, pad.uiTextColor.g, pad.uiTextColor.b, 0.08)
                                                     : "transparent"

            Label {
                id: tabLabel
                anchors.centerIn: parent
                text: modelData
                font.pixelSize: 12
                font.bold: tab.selected
                color: pad.uiTextColor
            }

            MouseArea {
                id: tabMouse
                anchors.fill: parent
                hoverEnabled: true
                acceptedButtons: Qt.LeftButton | Qt.RightButton
                onClicked: function (mouse) {
                    if (mouse.button === Qt.RightButton) {
                        tabs.menuIndex = index
                        pageMenu.popup()
                    } else {
                        tabs.run("switchPage", index)
                    }
                }
                onDoubleClicked: function (mouse) {
                    if (mouse.button === Qt.LeftButton)
                        tabs.startRename(index)
                }
            }
        }
    }

    IconButton {
        height: 28
        glyph: "plus"
        tip: "Add page"
        onClicked: tabs.run("addPage", "Page " + (tabs.pages.length + 1))
    }

    Menu {
        id: pageMenu
        onClosed: tabs.pad.focusCanvas()
        MenuItem {
            text: "Rename…"
            onTriggered: tabs.startRename(tabs.menuIndex)
        }
        MenuItem {
            text: "Move left"
            enabled: tabs.menuIndex > 0
            onTriggered: tabs.run("movePage", {from: tabs.menuIndex, to: tabs.menuIndex - 1})
        }
        MenuItem {
            text: "Move right"
            enabled: tabs.menuIndex < tabs.pages.length - 1
            onTriggered: tabs.run("movePage", {from: tabs.menuIndex, to: tabs.menuIndex + 1})
        }
        MenuSeparator {}
        MenuItem {
            text: "Delete page"
            enabled: tabs.pages.length > 1
            onTriggered: tabs.run("deletePage", tabs.menuIndex)
        }
    }

    Popup {
        id: renameDialog
        onClosed: tabs.pad.focusCanvas()
        width: 220
        padding: 8
        modal: true
        focus: true
        y: -height - 4
        background: Rectangle {
            color: pad.themePaper
            border.color: Qt.rgba(pad.uiTextColor.r, pad.uiTextColor.g, pad.uiTextColor.b, 0.3)
            radius: 6
        }
        contentItem: RowLayout {
            TextField {
                id: renameField
                Layout.fillWidth: true
                selectByMouse: true
                onAccepted: renameButton.clicked()
            }
            Button {
                id: renameButton
                text: "Rename"
                onClicked: {
                    if (renameField.text.trim().length > 0)
                        tabs.run("renamePage", {index: tabs.menuIndex, name: renameField.text.trim()})
                    renameDialog.close()
                }
            }
        }
        onOpened: {
            renameField.forceActiveFocus()
            renameField.selectAll()
        }
    }
}
