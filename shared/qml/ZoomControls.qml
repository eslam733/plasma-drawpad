import QtQuick 2.15
import QtQuick.Controls 2.15
import QtQuick.Layouts 1.15

RowLayout {
    property var ed
    spacing: 4

    Button {
        text: "-"
        onClicked: if (ed) ed.command("zoomOut")
    }
    Button {
        text: ed ? Math.round(ed.page.view.zoom * 100) + "%" : "100%"
        onClicked: if (ed) ed.command("zoom100")
    }
    Button {
        text: "+"
        onClicked: if (ed) ed.command("zoomIn")
    }
    Button {
        text: "Fit"
        onClicked: if (ed) ed.command("zoomFit")
    }
}
