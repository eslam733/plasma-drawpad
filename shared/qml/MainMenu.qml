import QtQuick 2.15
import QtQuick.Controls 2.15
import QtQuick.Layouts 1.15

ToolButton {
    id: menuBtn
    property var pad
    contentItem: Glyph { kind: "menu"; color: pad.uiTextColor }

    onClicked: menu.open()

    Menu {
        id: menu
        y: menuBtn.height

        Menu {
            title: "Drawings"
            Instantiator {
                model: pad.drawings
                MenuItem {
                    text: modelData
                    onTriggered: pad.loadDrawing(modelData)
                }
            }
            MenuSeparator {}
            MenuItem { text: "New"; onTriggered: pad.loadDrawing("Drawing " + Date.now()) }
            MenuItem { text: "Delete"; onTriggered: {
                if (pad.host) pad.host.removeFile(pad.host.dataDir + "/drawpad/drawings/" + pad.currentDrawing + ".drawpad")
                pad.loadDrawing("My drawing")
            }}
        }

        Menu {
            title: "Templates"
            MenuItem { text: "Three Tier"; onTriggered: pad.ed.command("applyTemplate", "three-tier") }
            MenuItem { text: "Microservices"; onTriggered: pad.ed.command("applyTemplate", "microservices") }
            MenuItem { text: "Event Driven"; onTriggered: pad.ed.command("applyTemplate", "event-driven") }
            MenuItem { text: "CQRS"; onTriggered: pad.ed.command("applyTemplate", "cqrs") }
        }

        MenuItem { text: "Import Mermaid..."; onTriggered: mermaidDialog.open() }
        
        Menu {
            title: "Export"
            MenuItem { text: "Export PNG"; onTriggered: pad.exportPng() }
            MenuItem { text: "Export SVG"; onTriggered: pad.exportSvg() }
            MenuItem { text: "Export Mermaid"; onTriggered: pad.exportMermaid() }
        }

        MenuItem { text: "Copy PNG"; onTriggered: pad.copyPng() }
        MenuItem { text: "Copy SVG"; onTriggered: pad.copySvg() }

        MenuSeparator {}

        MenuItem { text: "Toggle Grid"; onTriggered: pad.showGrid = !pad.showGrid }
        MenuItem { text: "Toggle Snap"; onTriggered: pad.ed.command("toggleSnap") }
        MenuItem { text: "Shortcuts"; onTriggered: shortcutsOverlay.visible = true }
    }

    Popup {
        id: mermaidDialog
        width: 400; height: 300
        modal: true
        anchors.centerIn: Overlay.overlay
        ColumnLayout {
            anchors.fill: parent
            TextArea {
                id: mermaidText
                Layout.fillWidth: true
                Layout.fillHeight: true
            }
            RowLayout {
                Button { text: "Import"; onClicked: { pad.ed.command("importMermaid", mermaidText.text); mermaidDialog.close() } }
                Button { text: "Cancel"; onClicked: mermaidDialog.close() }
            }
        }
    }

    ShortcutsOverlay {
        id: shortcutsOverlay
        anchors.centerIn: Overlay.overlay
        visible: false
    }
}
