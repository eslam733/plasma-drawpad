import QtQuick 2.15
import "../core/glyphs.mjs" as Glyphs

// Monochrome toolbar icons drawn in code, so the pad looks the same in a
// Plasma panel and in the standalone app on any desktop and icon theme.
Canvas {
    id: glyph
    property string kind: ""
    property color color: "black"
    property real lineWidth: 1.5   // used by the "width" glyph

    implicitWidth: 22
    implicitHeight: 22

    onKindChanged: requestPaint()
    onColorChanged: requestPaint()
    onLineWidthChanged: requestPaint()
    onWidthChanged: requestPaint()
    onHeightChanged: requestPaint()

    onPaint: {
        var ctx = getContext("2d")
        ctx.reset()
        var s = Math.min(width, height) / Glyphs.GLYPH_SIZE
        ctx.save()
        ctx.translate((width - Glyphs.GLYPH_SIZE * s) / 2, (height - Glyphs.GLYPH_SIZE * s) / 2)
        ctx.scale(s, s)
        Glyphs.drawGlyph(ctx, kind, color.toString(), lineWidth)
        ctx.restore()
    }
}
