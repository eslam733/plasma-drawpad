import QtQuick 2.15
import QtQuick.Controls 2.15
import QtQuick.Layouts 1.15

RowLayout {
    property var ed
    spacing: 4

    function btn(text, cmd, arg) {
        return { text: text, cmd: cmd, arg: arg }
    }

    Repeater {
        model: [
            btn("Group", "group"), btn("Ungroup", "ungroup"),
            btn("Front", "arrange", "front"), btn("Back", "arrange", "back"),
            btn("Lock", "toggleLock"),
            btn("Rot-15", "rotate", -15 * Math.PI / 180), btn("Rot+15", "rotate", 15 * Math.PI / 180),
            btn("Delete", "delete")
        ]
        Button {
            text: modelData.text
            onClicked: if (ed) ed.command(modelData.cmd, modelData.arg)
        }
    }

    ComboBox {
        model: ["Align", "left", "hcenter", "right", "top", "vcenter", "bottom"]
        onActivated: function(index) {
            if (index > 0 && ed) {
                ed.command("align", model[index])
                currentIndex = 0
            }
        }
    }

    ComboBox {
        model: ["Distribute", "h", "v"]
        onActivated: function(index) {
            if (index > 0 && ed) {
                ed.command("distribute", model[index])
                currentIndex = 0
            }
        }
    }
}
