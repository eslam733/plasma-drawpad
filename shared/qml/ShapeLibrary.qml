import QtQuick 2.15
import QtQuick.Controls 2.15
import "../core/index.mjs" as Core

Popup {
    id: popup

    onClosed: popup.pad.focusCanvas()
    property var pad
    property var ed: pad ? pad.ed : null
    width: 320
    height: 400
    padding: 8
    modal: true
    focus: true
    closePolicy: Popup.CloseOnEscape | Popup.CloseOnPressOutside

    background: Rectangle {
        color: popup.pad.themePaper
        border.color: Qt.rgba(popup.pad.uiTextColor.r, popup.pad.uiTextColor.g, popup.pad.uiTextColor.b, 0.3)
        border.width: 1
        radius: 4
    }

    ScrollView {
        anchors.fill: parent
        clip: true

        Flow {
            width: parent.width
            spacing: 8

            Repeater {
                model: Core.CATALOG
                delegate: ItemDelegate {
                    width: 90
                    height: 90
                    onClicked: {
                        if (ed) ed.command('setTool', modelData.type)
                        popup.close()
                    }

                    Column {
                        anchors.centerIn: parent
                        spacing: 4
                        Canvas {
                            property color strokeColor: popup.pad.uiTextColor
                            onStrokeColorChanged: requestPaint()
                            width: 40
                            height: 40
                            anchors.horizontalCenter: parent.horizontalCenter
                            
                            function drawPath(ctx, d) {
                                ctx.beginPath()
                                for (var j = 0; j < d.length; j++) {
                                    var s = d[j]
                                    if (s[0] === 'M') ctx.moveTo(s[1], s[2])
                                    else if (s[0] === 'L') ctx.lineTo(s[1], s[2])
                                    else if (s[0] === 'C') ctx.bezierCurveTo(s[1], s[2], s[3], s[4], s[5], s[6])
                                    else if (s[0] === 'Z') ctx.closePath()
                                }
                                ctx.stroke()
                            }

                            onPaint: {
                                var ctx = getContext("2d")
                                ctx.reset()
                                ctx.strokeStyle = strokeColor.toString()
                                ctx.lineWidth = 1.5
                                var style = Core.DEFAULT_STYLE
                                var w = modelData.size[0], h = modelData.size[1]
                                var s = Math.min(36 / w, 36 / h)
                                ctx.translate((40 - w * s) / 2, (40 - h * s) / 2)
                                ctx.scale(s, s)
                                
                                var path = modelData.outline(w, h, style)
                                drawPath(ctx, path)
                                var details = modelData.details(w, h, style)
                                for (var i = 0; i < details.length; i++) {
                                    drawPath(ctx, details[i])
                                }
                            }
                        }
                        Text {
                            text: modelData.name
                            color: popup.pad.uiTextColor
                            font.pixelSize: 10
                            anchors.horizontalCenter: parent.horizontalCenter
                            horizontalAlignment: Text.AlignHCenter
                            wrapMode: Text.WordWrap
                            width: 80
                        }
                    }
                }
            }
        }
    }
}
