import QtQuick 2.15
import QtQuick.Controls 2.15
import QtQuick.Layouts 1.15
import "../core/index.mjs" as Core

// The ☰ menu: drawings, templates, Mermaid import, export and copy, view options
// and the shortcut list, plus the small dialogs those need.
IconButton {
    id: menuButton

    property var pad

    glyph: "menu"
    tip: "Menu"
    onClicked: menu.popup(menuButton, 0, menuButton.height)

    Menu {
        id: menu
        onClosed: menuButton.pad.focusCanvas()

        Menu {
            title: "Drawings"

            Instantiator {
                model: menuButton.pad.drawings
                delegate: MenuItem {
                    text: modelData
                    checkable: true
                    checked: modelData === menuButton.pad.currentDrawing
                    onTriggered: menuButton.pad.openDrawing(modelData)
                }
                onObjectAdded: function (index, object) { drawingsMenu.insertItem(index, object) }
                onObjectRemoved: function (index, object) { drawingsMenu.removeItem(object) }
            }
            MenuSeparator {}
            MenuItem {
                text: "New drawing…"
                onTriggered: nameDialog.ask("New drawing", "", function (name) { menuButton.pad.newDrawing(name) })
            }
            MenuItem {
                text: "Rename “" + menuButton.pad.currentDrawing + "”…"
                onTriggered: nameDialog.ask("Rename drawing", menuButton.pad.currentDrawing, function (name) {
                    menuButton.pad.renameDrawing(name)
                })
            }
            MenuItem {
                text: "Delete “" + menuButton.pad.currentDrawing + "”…"
                onTriggered: confirmDialog.open()
            }

            id: drawingsMenu
        }

        Menu {
            title: "Templates"
            Instantiator {
                model: Core.TEMPLATES
                delegate: MenuItem {
                    text: modelData.name
                    onTriggered: menuButton.pad.applyTemplate(modelData.id)
                }
                onObjectAdded: function (index, object) { templatesMenu.insertItem(index, object) }
                onObjectRemoved: function (index, object) { templatesMenu.removeItem(object) }
            }
            id: templatesMenu
        }

        Menu {
            title: "Page"
            MenuItem {
                text: "Add page"
                onTriggered: menuButton.pad.ed.command("addPage", "Page " + (menuButton.pad.ed.doc.pages.length + 1))
            }
            MenuItem {
                text: "Rename page…"
                onTriggered: nameDialog.ask("Rename page", menuButton.pad.ed.page.name, function (name) {
                    menuButton.pad.ed.command("renamePage", {index: menuButton.pad.ed.pageIndex, name: name})
                })
            }
            MenuItem {
                text: "Delete this page"
                enabled: {
                    menuButton.pad.rev
                    return !!menuButton.pad.ed && menuButton.pad.ed.doc.pages.length > 1
                }
                onTriggered: menuButton.pad.deletePage(menuButton.pad.ed.pageIndex)
            }
            MenuItem {
                text: "Clear this page"
                enabled: {
                    menuButton.pad.rev
                    return !!menuButton.pad.ed && menuButton.pad.ed.page.shapes.length > 0
                }
                onTriggered: menuButton.pad.clearPage()
            }
        }

        MenuItem {
            text: "Import Mermaid…"
            onTriggered: mermaidDialog.open()
        }

        MenuSeparator {}

        Menu {
            title: "Export"
            MenuItem { text: "PNG to Pictures (Ctrl+S)"; onTriggered: menuButton.pad.exportPng(false) }
            MenuItem {
                text: "Selection as PNG"
                enabled: menuButton.pad.hasSelection
                onTriggered: menuButton.pad.exportPng(true)
            }
            MenuItem { text: "SVG to Pictures (Ctrl+Shift+S)"; onTriggered: menuButton.pad.exportSvg() }
            MenuItem { text: "Mermaid to Documents/Draw Pad"; onTriggered: menuButton.pad.exportMermaid() }
        }
        Menu {
            title: "Copy"
            MenuItem { text: "As PNG (Ctrl+Shift+C)"; onTriggered: menuButton.pad.copyPng() }
            MenuItem { text: "As SVG"; onTriggered: menuButton.pad.copySvg() }
            MenuItem { text: "As Mermaid"; onTriggered: menuButton.pad.copyMermaid() }
        }

        MenuSeparator {}

        MenuItem {
            text: "Show grid (G)"
            checkable: true
            checked: menuButton.pad.showGrid
            onTriggered: menuButton.pad.toggleGrid()
        }
        MenuItem {
            text: "Snap to grid"
            checkable: true
            checked: {
                menuButton.pad.rev
                return !!(menuButton.pad.ed && menuButton.pad.ed.snapToGrid)
            }
            onTriggered: menuButton.pad.toggleSnap()
        }
        Menu {
            title: "Paper"
            Repeater {
                model: [["auto", "Follow theme"], ["light", "Light"], ["dark", "Dark"]]
                delegate: MenuItem {
                    text: modelData[1]
                    checkable: true
                    checked: menuButton.pad.paperMode === modelData[0]
                    onTriggered: menuButton.pad.setPaperMode(modelData[0])
                }
            }
        }
        MenuItem {
            text: "Keyboard shortcuts (?)"
            onTriggered: menuButton.pad.showShortcuts()
        }
    }

    Popup {
        id: nameDialog
        onClosed: menuButton.pad.focusCanvas()

        property var callback: null

        function ask(title, value, cb) {
            nameTitle.text = title
            nameField.text = value
            callback = cb
            open()
        }

        parent: Overlay.overlay
        x: Math.round((parent.width - width) / 2)
        y: Math.round((parent.height - height) / 3)
        width: 300
        padding: 12
        modal: true
        focus: true
        background: Rectangle {
            color: menuButton.pad.themePaper
            border.color: Qt.rgba(menuButton.pad.uiTextColor.r, menuButton.pad.uiTextColor.g, menuButton.pad.uiTextColor.b, 0.3)
            radius: 6
        }
        contentItem: ColumnLayout {
            spacing: 8
            Label { id: nameTitle; font.bold: true }
            TextField {
                id: nameField
                Layout.fillWidth: true
                selectByMouse: true
                validator: RegularExpressionValidator { regularExpression: /[A-Za-z0-9 _-]{1,64}/ }
                onAccepted: nameOk.clicked()
            }
            RowLayout {
                Item { Layout.fillWidth: true }
                Button { text: "Cancel"; onClicked: nameDialog.close() }
                Button {
                    id: nameOk
                    text: "OK"
                    enabled: nameField.text.trim().length > 0
                    onClicked: {
                        var cb = nameDialog.callback
                        nameDialog.close()
                        if (cb)
                            cb(nameField.text.trim())
                    }
                }
            }
        }
        onOpened: {
            nameField.forceActiveFocus()
            nameField.selectAll()
        }
    }

    Popup {
        id: confirmDialog
        onClosed: menuButton.pad.focusCanvas()
        parent: Overlay.overlay
        x: Math.round((parent.width - width) / 2)
        y: Math.round((parent.height - height) / 3)
        width: 320
        padding: 12
        modal: true
        background: Rectangle {
            color: menuButton.pad.themePaper
            border.color: Qt.rgba(menuButton.pad.uiTextColor.r, menuButton.pad.uiTextColor.g, menuButton.pad.uiTextColor.b, 0.3)
            radius: 6
        }
        contentItem: ColumnLayout {
            spacing: 8
            Label {
                Layout.fillWidth: true
                wrapMode: Text.Wrap
                text: "Delete “" + menuButton.pad.currentDrawing + "”? This removes its file and cannot be undone."
            }
            RowLayout {
                Item { Layout.fillWidth: true }
                Button { text: "Cancel"; onClicked: confirmDialog.close() }
                Button {
                    text: "Delete"
                    onClicked: {
                        confirmDialog.close()
                        menuButton.pad.deleteDrawing()
                    }
                }
            }
        }
    }

    Popup {
        id: mermaidDialog
        onClosed: menuButton.pad.focusCanvas()
        parent: Overlay.overlay
        x: Math.round((parent.width - width) / 2)
        y: Math.round((parent.height - height) / 4)
        width: Math.min(520, parent.width - 40)
        height: Math.min(380, parent.height - 40)
        padding: 12
        modal: true
        focus: true
        background: Rectangle {
            color: menuButton.pad.themePaper
            border.color: Qt.rgba(menuButton.pad.uiTextColor.r, menuButton.pad.uiTextColor.g, menuButton.pad.uiTextColor.b, 0.3)
            radius: 6
        }
        contentItem: ColumnLayout {
            spacing: 8
            Label { text: "Paste a Mermaid flowchart"; font.bold: true }
            ScrollView {
                Layout.fillWidth: true
                Layout.fillHeight: true
                TextArea {
                    id: mermaidText
                    selectByMouse: true
                    font.family: "monospace"
                    placeholderText: "flowchart LR\n  web[Web app] --> api{{API}}\n  api --> db[(Database)]"
                }
            }
            Label {
                id: mermaidError
                Layout.fillWidth: true
                wrapMode: Text.Wrap
                color: "#e5484d"
                visible: text.length > 0
            }
            RowLayout {
                Item { Layout.fillWidth: true }
                Button { text: "Cancel"; onClicked: mermaidDialog.close() }
                Button {
                    text: "Import"
                    onClicked: {
                        var result = menuButton.pad.importMermaid(mermaidText.text)
                        if (result && result.ok && !result.error) {
                            mermaidDialog.close()
                        } else {
                            mermaidError.text = result && result.error ? result.error : "Nothing could be imported."
                        }
                    }
                }
            }
        }
        onOpened: {
            mermaidError.text = ""
            mermaidText.forceActiveFocus()
        }
    }
}
