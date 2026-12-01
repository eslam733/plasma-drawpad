import QtQuick 2.15
import QtQuick.Layouts 1.15
import QtQuick.Controls 2.15 as QQC2

// A small vector sketch pad for system design diagrams.
// Shapes are plain JSON objects so the whole drawing persists as one string:
//   box-like  {t: rect|ellipse|diamond|db, c, w, f, d, x1, y1, x2, y2, label}
//   line-like {t: line|arrow,              c, w, d, x1, y1, x2, y2, label}
//   pen       {t: pen,  c, w, p: [x, y, x, y, ...]}
//   text      {t: text, c, s, x, y, text}
// c is a palette color or "ink" (follows the theme text color).
FocusScope {
    id: pad
    focus: true

    // ---- provided by the host ----
    property color inkColor: "#232629"
    property color paperColor: "#fcfcfc"
    property color accentColor: "#3daee9"
    property color uiTextColor: inkColor
    property string fontFamily: "sans-serif"
    property string exportDir: ""
    property bool showPinButton: false
    property bool pinned: false
    property bool showGrid: true
    signal pinToggled()
    signal gridToggled(bool on)
    signal persist(string json)
    signal exported(string path, bool ok)

    // ---- document ----
    property var shapes: []
    property var undoStack: []
    property var redoStack: []
    readonly property int historyLimit: 100

    // ---- tool state ----
    property string tool: "rect"
    property string colorKey: "ink"
    property real strokeWidth: 2
    property bool filled: false
    property bool dashed: false
    property bool snapToGrid: true
    readonly property int gridSize: 16
    readonly property int labelSize: 14
    readonly property int textSize: 16

    property var draft: null
    property var gesture: null
    property int selectedIndex: -1
    property int editingIndex: -1
    property bool exporting: false
    property string pendingExportPath: ""
    property string statusText: ""

    readonly property var paletteKeys: ["ink", "#e5484d", "#f76b15", "#d6a10b", "#30a46c", "#0090ff", "#8e4ec6", "#8b8d98"]
    readonly property var widths: [1.5, 2.5, 4]
    readonly property var boxTypes: ["rect", "ellipse", "diamond", "db"]
    readonly property var lineTypes: ["line", "arrow"]
    readonly property var tools: [
        { name: "select",  key: Qt.Key_V, tip: "Select, move, resize (V) · double-click to label" },
        { name: "pen",     key: Qt.Key_P, tip: "Pen (P)" },
        { name: "line",    key: Qt.Key_L, tip: "Line (L) · Shift snaps to 45°" },
        { name: "arrow",   key: Qt.Key_A, tip: "Arrow (A) · Shift snaps to 45°" },
        { name: "rect",    key: Qt.Key_R, tip: "Box / service (R) · Shift for square" },
        { name: "ellipse", key: Qt.Key_O, tip: "Ellipse / client (O)" },
        { name: "diamond", key: Qt.Key_D, tip: "Diamond / decision (D)" },
        { name: "db",      key: Qt.Key_B, tip: "Database / storage (B)" },
        { name: "text",    key: Qt.Key_T, tip: "Text (T) · click a shape to label it" },
        { name: "eraser",  key: Qt.Key_E, tip: "Eraser (E)" }
    ]

    // ================= document / history =================

    function load(json) {
        var parsed = []
        try { parsed = JSON.parse(json || "[]") } catch (e) { parsed = [] }
        shapes = Array.isArray(parsed) ? parsed : []
        undoStack = []
        redoStack = []
        selectedIndex = -1
        canvas.requestPaint()
    }

    function changed() {
        canvas.requestPaint()
        persist(JSON.stringify(shapes))
    }

    function pushSnapshot(json) {
        var stack = undoStack.concat([json])
        if (stack.length > historyLimit)
            stack.shift()
        undoStack = stack
        redoStack = []
    }

    function pushUndo() { pushSnapshot(JSON.stringify(shapes)) }

    function markDirty(g) {
        if (g.dirty)
            return
        pushSnapshot(g.before)
        g.dirty = true
    }

    function undo() {
        if (!undoStack.length)
            return
        cancelText()
        var stack = undoStack.slice()
        redoStack = redoStack.concat([JSON.stringify(shapes)])
        shapes = JSON.parse(stack.pop())
        undoStack = stack
        selectedIndex = -1
        changed()
    }

    function redo() {
        if (!redoStack.length)
            return
        cancelText()
        var stack = redoStack.slice()
        undoStack = undoStack.concat([JSON.stringify(shapes)])
        shapes = JSON.parse(stack.pop())
        redoStack = stack
        selectedIndex = -1
        changed()
    }

    function clearAll() {
        if (!shapes.length)
            return
        cancelText()
        pushUndo()
        shapes = []
        selectedIndex = -1
        changed()
        flash("Cleared · Ctrl+Z to undo")
    }

    function deleteSelected() {
        if (selectedIndex < 0)
            return
        pushUndo()
        shapes.splice(selectedIndex, 1)
        selectedIndex = -1
        changed()
    }

    function duplicateSelected() {
        if (selectedIndex < 0)
            return
        pushUndo()
        var copy = clone(shapes[selectedIndex])
        translate(copy, gridSize, gridSize)
        shapes.push(copy)
        selectedIndex = shapes.length - 1
        changed()
    }

    // Style controls change the next shape, and the selected one if any.
    function applyStyle(field, value) {
        if (selectedIndex < 0)
            return
        var s = shapes[selectedIndex]
        if (field === "f" && !isBox(s)) return
        if (field === "d" && !isBox(s) && !isLine(s)) return
        if ((field === "w" || field === "d" || field === "f") && s.t === "text") return
        pushUndo()
        s[field] = value
        changed()
    }

    function setGrid(on) {
        showGrid = on
        gridToggled(on)
    }

    function editShape(i) {
        var s = shapes[i]
        if (s.t === "text")
            beginTextEdit(i, s.x, s.y)
        else if (isBox(s) || isLine(s))
            beginLabelEdit(i)
    }

    function flash(text) {
        statusText = text
        statusTimer.restart()
    }

    function exportPng() {
        if (!exportDir) {
            flash("No Pictures folder found")
            return
        }
        cancelText()
        pendingExportPath = exportDir + "/drawpad-" + Qt.formatDateTime(new Date(), "yyyyMMdd-hhmmss") + ".png"
        exporting = true
        canvas.requestPaint()
    }

    // ================= geometry helpers =================

    function isBox(s) { return boxTypes.indexOf(s.t) >= 0 }
    function isLine(s) { return lineTypes.indexOf(s.t) >= 0 }
    function clone(o) { return JSON.parse(JSON.stringify(o)) }
    function snap(v) { return snapToGrid ? Math.round(v / gridSize) * gridSize : v }
    function colorOf(key) { return key === "ink" ? inkColor.toString() : key }
    function cssFont(size) { return size + "px \"" + fontFamily + "\"" }

    function rgba(c, a) {
        return "rgba(" + Math.round(c.r * 255) + "," + Math.round(c.g * 255) + "," + Math.round(c.b * 255) + "," + a + ")"
    }

    function norm(s) {
        return { x: Math.min(s.x1, s.x2), y: Math.min(s.y1, s.y2), w: Math.abs(s.x2 - s.x1), h: Math.abs(s.y2 - s.y1) }
    }

    function inRect(x, y, r, tol) {
        return x >= r.x - tol && x <= r.x + r.w + tol && y >= r.y - tol && y <= r.y + r.h + tol
    }

    function segDist(px, py, ax, ay, bx, by) {
        var dx = bx - ax, dy = by - ay
        var len2 = dx * dx + dy * dy
        var t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2))
        var cx = ax + t * dx - px, cy = ay + t * dy - py
        return Math.sqrt(cx * cx + cy * cy)
    }

    function textWidth(text, size) {
        var ctx = canvas.getContext("2d")
        if (!ctx)
            return text.length * size * 0.6
        ctx.font = cssFont(size)
        return ctx.measureText(text).width
    }

    function bbox(s) {
        if (isBox(s) || isLine(s))
            return norm(s)
        if (s.t === "text")
            return { x: s.x, y: s.y, w: textWidth(s.text, s.s), h: s.s * 1.3 }
        var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
        for (var i = 0; i < s.p.length; i += 2) {
            minX = Math.min(minX, s.p[i]); maxX = Math.max(maxX, s.p[i])
            minY = Math.min(minY, s.p[i + 1]); maxY = Math.max(maxY, s.p[i + 1])
        }
        return { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
    }

    function lineLabelBox(s) {
        var w = textWidth(s.label, labelSize) + 10, h = labelSize + 8
        return { x: (s.x1 + s.x2) / 2 - w / 2, y: (s.y1 + s.y2) / 2 - h / 2, w: w, h: h }
    }

    function hit(s, x, y) {
        var tol = 6 + (s.w || 0) / 2
        if (isLine(s))
            return segDist(x, y, s.x1, s.y1, s.x2, s.y2) <= tol || (!!s.label && inRect(x, y, lineLabelBox(s), 2))
        if (s.t === "pen") {
            if (s.p.length === 2)
                return Math.abs(x - s.p[0]) <= tol && Math.abs(y - s.p[1]) <= tol
            for (var i = 0; i + 3 < s.p.length; i += 2) {
                if (segDist(x, y, s.p[i], s.p[i + 1], s.p[i + 2], s.p[i + 3]) <= tol)
                    return true
            }
            return false
        }
        return inRect(x, y, bbox(s), 4)
    }

    function hitIndex(x, y) {
        for (var i = shapes.length - 1; i >= 0; i--) {
            if (hit(shapes[i], x, y))
                return i
        }
        return -1
    }

    function boxAt(x, y) {
        for (var i = shapes.length - 1; i >= 0; i--) {
            if (isBox(shapes[i]) && inRect(x, y, norm(shapes[i]), 0))
                return i
        }
        return -1
    }

    function handlesOf(s) {
        if (isLine(s))
            return [{ fx: "x1", fy: "y1", x: s.x1, y: s.y1 }, { fx: "x2", fy: "y2", x: s.x2, y: s.y2 }]
        if (isBox(s))
            return [{ fx: "x1", fy: "y1", x: s.x1, y: s.y1 }, { fx: "x2", fy: "y1", x: s.x2, y: s.y1 },
                    { fx: "x1", fy: "y2", x: s.x1, y: s.y2 }, { fx: "x2", fy: "y2", x: s.x2, y: s.y2 }]
        return []
    }

    function translate(s, dx, dy) {
        if (s.t === "pen") {
            for (var i = 0; i < s.p.length; i += 2) {
                s.p[i] += dx
                s.p[i + 1] += dy
            }
        } else if (s.t === "text") {
            s.x += dx
            s.y += dy
        } else {
            s.x1 += dx; s.x2 += dx
            s.y1 += dy; s.y2 += dy
        }
    }

    // Shift: lines snap to 45° steps, boxes become squares.
    function constrain(s, x, y, shift) {
        if (!shift)
            return [x, y]
        var dx = x - s.x1, dy = y - s.y1
        if (isLine(s)) {
            var step = Math.PI / 4
            var angle = Math.round(Math.atan2(dy, dx) / step) * step
            var len = Math.sqrt(dx * dx + dy * dy)
            return [s.x1 + Math.cos(angle) * len, s.y1 + Math.sin(angle) * len]
        }
        var m = Math.max(Math.abs(dx), Math.abs(dy))
        return [s.x1 + (dx < 0 ? -m : m), s.y1 + (dy < 0 ? -m : m)]
    }

    // ================= pointer handling =================

    function pointerPress(x, y, modifiers) {
        pad.forceActiveFocus()
        if (editor.visible) {
            commitText()
            return
        }
        var sx = snap(x), sy = snap(y)
        if (tool === "select") {
            if (selectedIndex >= 0) {
                var handles = handlesOf(shapes[selectedIndex])
                for (var h = 0; h < handles.length; h++) {
                    if (Math.abs(x - handles[h].x) <= 7 && Math.abs(y - handles[h].y) <= 7) {
                        gesture = { mode: "handle", handle: handles[h], dirty: false, before: JSON.stringify(shapes) }
                        return
                    }
                }
            }
            selectedIndex = hitIndex(x, y)
            if (selectedIndex >= 0)
                gesture = { mode: "move", sx: x, sy: y, orig: clone(shapes[selectedIndex]), dirty: false, before: JSON.stringify(shapes) }
            canvas.requestPaint()
            return
        }
        selectedIndex = -1
        if (tool === "eraser") {
            gesture = { mode: "erase", dirty: false, before: JSON.stringify(shapes) }
            eraseAt(x, y)
            return
        }
        if (tool === "text") {
            var box = boxAt(x, y)
            if (box >= 0)
                beginLabelEdit(box)
            else
                beginTextEdit(-1, sx, sy)
            return
        }
        if (tool === "pen")
            draft = { t: "pen", c: colorKey, w: strokeWidth, p: [x, y] }
        else
            draft = { t: tool, c: colorKey, w: strokeWidth, f: filled, d: dashed, x1: sx, y1: sy, x2: sx, y2: sy }
        canvas.requestPaint()
    }

    function pointerMove(x, y, modifiers) {
        if (draft) {
            if (draft.t === "pen") {
                var p = draft.p
                var dx = x - p[p.length - 2], dy = y - p[p.length - 1]
                if (dx * dx + dy * dy >= 4)
                    p.push(x, y)
            } else {
                var c = constrain(draft, snap(x), snap(y), modifiers & Qt.ShiftModifier)
                draft.x2 = c[0]
                draft.y2 = c[1]
            }
            canvas.requestPaint()
            return
        }
        if (!gesture)
            return
        if (gesture.mode === "move") {
            var mx = x - gesture.sx, my = y - gesture.sy
            if (snapToGrid) {
                mx = Math.round(mx / gridSize) * gridSize
                my = Math.round(my / gridSize) * gridSize
            }
            if (mx === 0 && my === 0 && !gesture.dirty)
                return
            markDirty(gesture)
            var moved = clone(gesture.orig)
            translate(moved, mx, my)
            shapes[selectedIndex] = moved
        } else if (gesture.mode === "handle") {
            markDirty(gesture)
            var s = shapes[selectedIndex]
            s[gesture.handle.fx] = snap(x)
            s[gesture.handle.fy] = snap(y)
        } else if (gesture.mode === "erase") {
            eraseAt(x, y)
        }
        canvas.requestPaint()
    }

    function pointerRelease() {
        if (draft) {
            var keep
            if (draft.t === "pen")
                keep = draft.p.length >= 2
            else if (isLine(draft))
                keep = Math.abs(draft.x2 - draft.x1) + Math.abs(draft.y2 - draft.y1) >= 6
            else
                keep = Math.abs(draft.x2 - draft.x1) >= 6 && Math.abs(draft.y2 - draft.y1) >= 6
            var shape = draft
            draft = null
            if (keep) {
                pushUndo()
                shapes.push(shape)
                changed()
            } else {
                canvas.requestPaint()
            }
            return
        }
        if (gesture) {
            var dirty = gesture.dirty
            gesture = null
            if (dirty)
                changed()
            else
                canvas.requestPaint()
        }
    }

    function pointerDoubleClick(x, y) {
        if (tool === "pen" || tool === "eraser")
            return
        var i = hitIndex(x, y)
        if (i >= 0)
            editShape(i)
    }

    function eraseAt(x, y) {
        var i = hitIndex(x, y)
        if (i < 0)
            return
        markDirty(gesture)
        shapes.splice(i, 1)
        canvas.requestPaint()
    }

    // ================= text editing =================

    function beginLabelEdit(i) {
        var s = shapes[i]
        editor.mode = "label"
        editor.targetIndex = i
        editor.text = s.label || ""
        editor.font.pixelSize = labelSize
        editor.centerX = (s.x1 + s.x2) / 2
        editor.centerY = (s.y1 + s.y2) / 2
        editor.anchorX = NaN
        openEditor(i)
    }

    function beginTextEdit(i, x, y) {
        editor.mode = "text"
        editor.targetIndex = i
        editor.text = i >= 0 ? shapes[i].text : ""
        editor.font.pixelSize = i >= 0 ? shapes[i].s : textSize
        editor.anchorX = x
        editor.anchorY = y
        openEditor(i)
    }

    function openEditor(i) {
        editingIndex = i
        editor.visible = true
        editor.forceActiveFocus()
        editor.selectAll()
        canvas.requestPaint()
    }

    function commitText() {
        if (!editor.visible)
            return
        editor.visible = false
        var txt = editor.text.trim()
        var i = editor.targetIndex
        if (editor.mode === "label") {
            if ((shapes[i].label || "") !== txt) {
                pushUndo()
                shapes[i].label = txt
                changed()
            }
        } else if (i >= 0) {
            if (txt === "") {
                pushUndo()
                shapes.splice(i, 1)
                selectedIndex = -1
                changed()
            } else if (txt !== shapes[i].text) {
                pushUndo()
                shapes[i].text = txt
                changed()
            }
        } else if (txt !== "") {
            pushUndo()
            shapes.push({ t: "text", c: colorKey, s: textSize, x: editor.anchorX, y: editor.anchorY, text: txt })
            changed()
        }
        editingIndex = -1
        canvas.requestPaint()
        pad.forceActiveFocus()
    }

    function editorSetText(text) { editor.text = text }

    function cancelText() {
        if (!editor.visible)
            return
        editor.visible = false
        editingIndex = -1
        canvas.requestPaint()
        pad.forceActiveFocus()
    }

    // ================= painting =================

    function ellipsePts(cx, cy, rx, ry, a0, a1, n) {
        var pts = []
        for (var k = 0; k <= n; k++) {
            var a = a0 + (a1 - a0) * k / n
            pts.push(cx + rx * Math.cos(a), cy + ry * Math.sin(a))
        }
        return pts
    }

    function roundRectPts(x, y, w, h, r) {
        r = Math.min(r, w / 2, h / 2)
        return ellipsePts(x + w - r, y + r, r, r, -Math.PI / 2, 0, 5)
            .concat(ellipsePts(x + w - r, y + h - r, r, r, 0, Math.PI / 2, 5))
            .concat(ellipsePts(x + r, y + h - r, r, r, Math.PI / 2, Math.PI, 5))
            .concat(ellipsePts(x + r, y + r, r, r, Math.PI, Math.PI * 1.5, 5))
    }

    function dbGeometry(r) {
        var ry = Math.max(3, Math.min(r.h * 0.14, r.w * 0.22, 16))
        return { cx: r.x + r.w / 2, rx: r.w / 2, ry: ry, top: r.y + ry, bottom: r.y + r.h - ry }
    }

    // Stroke parts and the fill outline for box-like shapes.
    function outline(s) {
        var r = norm(s), cx = r.x + r.w / 2, cy = r.y + r.h / 2
        if (s.t === "rect")
            return { parts: [{ pts: roundRectPts(r.x, r.y, r.w, r.h, 8), closed: true }] }
        if (s.t === "ellipse")
            return { parts: [{ pts: ellipsePts(cx, cy, r.w / 2, r.h / 2, 0, Math.PI * 2, 64), closed: true }] }
        if (s.t === "diamond")
            return { parts: [{ pts: [cx, r.y, r.x + r.w, cy, cx, r.y + r.h, r.x, cy], closed: true }] }
        var g = dbGeometry(r)
        return {
            parts: [
                { pts: ellipsePts(g.cx, g.top, g.rx, g.ry, 0, Math.PI * 2, 48), closed: true },
                { pts: [r.x, g.top, r.x, g.bottom], closed: false },
                { pts: [r.x + r.w, g.top, r.x + r.w, g.bottom], closed: false },
                { pts: ellipsePts(g.cx, g.bottom, g.rx, g.ry, 0, Math.PI, 24), closed: false }
            ],
            fill: ellipsePts(g.cx, g.top, g.rx, g.ry, Math.PI, Math.PI * 2, 24)
                .concat(ellipsePts(g.cx, g.bottom, g.rx, g.ry, 0, Math.PI, 24))
        }
    }

    function tracePoly(ctx, pts, closed) {
        ctx.beginPath()
        ctx.moveTo(pts[0], pts[1])
        for (var i = 2; i < pts.length; i += 2)
            ctx.lineTo(pts[i], pts[i + 1])
        if (closed)
            ctx.closePath()
    }

    // Context2D in Qt 5 has no setLineDash, so dashes are laid out by hand.
    function strokePoly(ctx, pts, closed, dashed) {
        if (!dashed) {
            tracePoly(ctx, pts, closed)
            ctx.stroke()
            return
        }
        var dash = 6 + ctx.lineWidth * 2, gap = 5 + ctx.lineWidth * 1.5
        var list = pts.slice()
        if (closed)
            list.push(pts[0], pts[1])
        var on = true, remaining = dash
        ctx.beginPath()
        for (var i = 0; i + 3 < list.length; i += 2) {
            var ax = list[i], ay = list[i + 1], bx = list[i + 2], by = list[i + 3]
            var len = Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay))
            if (len === 0)
                continue
            var ux = (bx - ax) / len, uy = (by - ay) / len, pos = 0
            while (pos < len) {
                var step = Math.min(remaining, len - pos)
                if (on) {
                    ctx.moveTo(ax + ux * pos, ay + uy * pos)
                    ctx.lineTo(ax + ux * (pos + step), ay + uy * (pos + step))
                }
                pos += step
                remaining -= step
                if (remaining <= 0.0001) {
                    on = !on
                    remaining = on ? dash : gap
                }
            }
        }
        ctx.stroke()
    }

    function wrapText(ctx, text, maxWidth) {
        var words = text.split(/\s+/), lines = [], line = ""
        for (var i = 0; i < words.length; i++) {
            var candidate = line ? line + " " + words[i] : words[i]
            if (line && ctx.measureText(candidate).width > maxWidth) {
                lines.push(line)
                line = words[i]
            } else {
                line = candidate
            }
        }
        if (line)
            lines.push(line)
        return lines
    }

    function drawBoxLabel(ctx, s, color) {
        var r = norm(s)
        var cy = r.y + r.h / 2
        if (s.t === "db")
            cy += dbGeometry(r).ry / 2
        var inset = s.t === "diamond" ? r.w * 0.25 : 8
        ctx.font = cssFont(labelSize)
        ctx.textAlign = "center"
        ctx.textBaseline = "middle"
        ctx.fillStyle = color
        var lines = wrapText(ctx, s.label, Math.max(20, r.w - inset * 2))
        var lh = labelSize * 1.25
        var y0 = cy - (lines.length - 1) * lh / 2
        for (var i = 0; i < lines.length; i++)
            ctx.fillText(lines[i], r.x + r.w / 2, y0 + i * lh)
    }

    function drawLineLabel(ctx, s, color) {
        var b = lineLabelBox(s)
        ctx.fillStyle = paperColor.toString()
        ctx.fillRect(b.x, b.y, b.w, b.h)
        ctx.font = cssFont(labelSize)
        ctx.textAlign = "center"
        ctx.textBaseline = "middle"
        ctx.fillStyle = color
        ctx.fillText(s.label, b.x + b.w / 2, b.y + b.h / 2)
    }

    function drawShape(ctx, s, hideLabel) {
        var color = colorOf(s.c)
        ctx.strokeStyle = color
        ctx.fillStyle = color
        ctx.lineWidth = s.w || 2
        ctx.lineCap = "round"
        ctx.lineJoin = "round"

        if (s.t === "pen") {
            var p = s.p
            ctx.beginPath()
            if (p.length === 2) {
                ctx.arc(p[0], p[1], ctx.lineWidth / 2 + 0.5, 0, Math.PI * 2)
                ctx.fill()
                return
            }
            ctx.moveTo(p[0], p[1])
            for (var i = 2; i + 3 < p.length; i += 2)
                ctx.quadraticCurveTo(p[i], p[i + 1], (p[i] + p[i + 2]) / 2, (p[i + 1] + p[i + 3]) / 2)
            ctx.lineTo(p[p.length - 2], p[p.length - 1])
            ctx.stroke()
            return
        }

        if (s.t === "text") {
            ctx.font = cssFont(s.s)
            ctx.textAlign = "left"
            ctx.textBaseline = "top"
            ctx.fillText(s.text, s.x, s.y)
            return
        }

        if (isLine(s)) {
            strokePoly(ctx, [s.x1, s.y1, s.x2, s.y2], false, s.d)
            if (s.t === "arrow") {
                var angle = Math.atan2(s.y2 - s.y1, s.x2 - s.x1)
                var size = 9 + ctx.lineWidth * 2, spread = 0.42
                ctx.beginPath()
                ctx.moveTo(s.x2, s.y2)
                ctx.lineTo(s.x2 - size * Math.cos(angle - spread), s.y2 - size * Math.sin(angle - spread))
                ctx.lineTo(s.x2 - size * Math.cos(angle + spread), s.y2 - size * Math.sin(angle + spread))
                ctx.closePath()
                ctx.fill()
            }
            if (s.label && !hideLabel)
                drawLineLabel(ctx, s, color)
            return
        }

        var shape = outline(s)
        if (s.f) {
            ctx.save()
            ctx.globalAlpha = 0.16
            tracePoly(ctx, shape.fill || shape.parts[0].pts, true)
            ctx.fill()
            ctx.restore()
        }
        for (var k = 0; k < shape.parts.length; k++)
            strokePoly(ctx, shape.parts[k].pts, shape.parts[k].closed, s.d)
        if (s.label && !hideLabel)
            drawBoxLabel(ctx, s, color)
    }

    function drawSelection(ctx, s) {
        var b = bbox(s)
        ctx.strokeStyle = accentColor.toString()
        ctx.lineWidth = 1
        if (!isLine(s))
            strokePoly(ctx, [b.x - 5, b.y - 5, b.x + b.w + 5, b.y - 5, b.x + b.w + 5, b.y + b.h + 5, b.x - 5, b.y + b.h + 5], true, true)
        var handles = handlesOf(s)
        for (var i = 0; i < handles.length; i++) {
            ctx.fillStyle = paperColor.toString()
            ctx.fillRect(handles[i].x - 4, handles[i].y - 4, 8, 8)
            ctx.strokeRect(handles[i].x - 4, handles[i].y - 4, 8, 8)
        }
    }

    // ================= keyboard =================

    Keys.onPressed: function (event) {
        var ctrl = event.modifiers & Qt.ControlModifier
        var shift = event.modifiers & Qt.ShiftModifier
        if (ctrl && event.key === Qt.Key_Z) { shift ? redo() : undo(); event.accepted = true; return }
        if (ctrl && event.key === Qt.Key_Y) { redo(); event.accepted = true; return }
        if (ctrl && event.key === Qt.Key_D) { duplicateSelected(); event.accepted = true; return }
        if (ctrl && event.key === Qt.Key_S) { exportPng(); event.accepted = true; return }
        if (ctrl || (event.modifiers & Qt.AltModifier))
            return
        if (event.key === Qt.Key_Delete || event.key === Qt.Key_Backspace) { deleteSelected(); event.accepted = true; return }
        if (event.key === Qt.Key_Escape && selectedIndex >= 0) { selectedIndex = -1; canvas.requestPaint(); event.accepted = true; return }
        if ((event.key === Qt.Key_Return || event.key === Qt.Key_F2) && selectedIndex >= 0) {
            editShape(selectedIndex)
            event.accepted = true
            return
        }
        if (event.key === Qt.Key_G) { setGrid(!showGrid); event.accepted = true; return }
        for (var i = 0; i < tools.length; i++) {
            if (tools[i].key === event.key) {
                tool = tools[i].name
                if (tool !== "select")
                    selectedIndex = -1
                canvas.requestPaint()
                event.accepted = true
                return
            }
        }
    }

    Timer {
        id: statusTimer
        interval: 4000
        onTriggered: pad.statusText = ""
    }

    // ================= layout =================

    ColumnLayout {
        anchors.fill: parent
        spacing: 6

        Flow {
            Layout.fillWidth: true
            spacing: 2

            Repeater {
                model: pad.tools
                delegate: QQC2.ToolButton {
                    contentItem: Glyph {
                        kind: modelData.name
                        color: pad.uiTextColor
                    }
                    checkable: true
                    checked: pad.tool === modelData.name
                    onClicked: {
                        pad.tool = modelData.name
                        // clicking the active tool would uncheck it; keep it bound to pad.tool
                        checked = Qt.binding(function () { return pad.tool === modelData.name })
                        if (pad.tool !== "select")
                            pad.selectedIndex = -1
                        canvas.requestPaint()
                        pad.forceActiveFocus()
                    }
                    QQC2.ToolTip.text: modelData.tip
                    QQC2.ToolTip.visible: hovered
                    QQC2.ToolTip.delay: 500
                }
            }

            Item { width: 10; height: 1 }

            QQC2.ToolButton {
                contentItem: Glyph {
                    kind: "undo"
                    color: pad.uiTextColor
                }
                enabled: pad.undoStack.length > 0
                onClicked: pad.undo()
                QQC2.ToolTip.text: "Undo (Ctrl+Z)"
                QQC2.ToolTip.visible: hovered
                QQC2.ToolTip.delay: 500
            }
            QQC2.ToolButton {
                contentItem: Glyph {
                    kind: "redo"
                    color: pad.uiTextColor
                }
                enabled: pad.redoStack.length > 0
                onClicked: pad.redo()
                QQC2.ToolTip.text: "Redo (Ctrl+Shift+Z)"
                QQC2.ToolTip.visible: hovered
                QQC2.ToolTip.delay: 500
            }
            QQC2.ToolButton {
                contentItem: Glyph {
                    kind: "clear"
                    color: pad.uiTextColor
                }
                enabled: pad.shapes.length > 0
                onClicked: pad.clearAll()
                QQC2.ToolTip.text: "Clear everything (undoable)"
                QQC2.ToolTip.visible: hovered
                QQC2.ToolTip.delay: 500
            }
            QQC2.ToolButton {
                contentItem: Glyph {
                    kind: "save"
                    color: pad.uiTextColor
                }
                onClicked: pad.exportPng()
                QQC2.ToolTip.text: "Save PNG to Pictures (Ctrl+S)"
                QQC2.ToolTip.visible: hovered
                QQC2.ToolTip.delay: 500
            }
        }

        Rectangle {
            Layout.fillWidth: true
            Layout.fillHeight: true
            color: pad.paperColor
            border.color: Qt.rgba(pad.inkColor.r, pad.inkColor.g, pad.inkColor.b, 0.15)
            radius: 4
            clip: true

            Canvas {
                id: canvas
                anchors.fill: parent
                anchors.margins: 1

                onPaint: {
                    var ctx = getContext("2d")
                    ctx.reset()
                    ctx.fillStyle = pad.paperColor.toString()
                    ctx.fillRect(0, 0, width, height)
                    if (pad.showGrid && !pad.exporting) {
                        ctx.fillStyle = pad.rgba(pad.inkColor, 0.22)
                        for (var gx = pad.gridSize; gx < width; gx += pad.gridSize)
                            for (var gy = pad.gridSize; gy < height; gy += pad.gridSize)
                                ctx.fillRect(gx - 0.75, gy - 0.75, 1.5, 1.5)
                    }
                    for (var i = 0; i < pad.shapes.length; i++) {
                        var s = pad.shapes[i]
                        if (i === pad.editingIndex && s.t === "text")
                            continue
                        pad.drawShape(ctx, s, i === pad.editingIndex)
                    }
                    if (pad.draft)
                        pad.drawShape(ctx, pad.draft, false)
                    if (!pad.exporting && pad.selectedIndex >= 0 && pad.selectedIndex < pad.shapes.length)
                        pad.drawSelection(ctx, pad.shapes[pad.selectedIndex])
                }

                // Canvas.save() crashes on Qt 5.15, so grab the rendered item instead.
                onPainted: {
                    if (!pad.exporting)
                        return
                    var path = pad.pendingExportPath
                    canvas.grabToImage(function (result) {
                        var ok = result.saveToFile(path)
                        pad.exporting = false
                        pad.flash(ok ? "Saved " + path.replace(/^.*\//, "") + " · click to open folder"
                                     : "Could not save " + path)
                        pad.exported(path, ok)
                        canvas.requestPaint()
                    })
                }

                onWidthChanged: requestPaint()
                onHeightChanged: requestPaint()
            }

            MouseArea {
                anchors.fill: canvas
                hoverEnabled: false
                acceptedButtons: Qt.LeftButton
                cursorShape: pad.tool === "select" ? Qt.ArrowCursor
                           : pad.tool === "text" ? Qt.IBeamCursor
                           : pad.tool === "eraser" ? Qt.PointingHandCursor
                           : Qt.CrossCursor
                onPressed: function (mouse) { pad.pointerPress(mouse.x, mouse.y, mouse.modifiers) }
                onPositionChanged: function (mouse) { pad.pointerMove(mouse.x, mouse.y, mouse.modifiers) }
                onReleased: pad.pointerRelease()
                onCanceled: pad.pointerRelease()
                onDoubleClicked: function (mouse) { pad.pointerDoubleClick(mouse.x, mouse.y) }
            }

            QQC2.TextField {
                id: editor
                property string mode: "text"
                property int targetIndex: -1
                property real anchorX: 0
                property real anchorY: 0
                property real centerX: 0
                property real centerY: 0

                visible: false
                z: 10
                width: Math.max(140, contentWidth + leftPadding + rightPadding + 20)
                x: isNaN(anchorX) || mode === "label" ? centerX - width / 2 + canvas.x : anchorX - leftPadding + canvas.x
                y: mode === "label" ? centerY - height / 2 + canvas.y : anchorY - topPadding + canvas.y
                font.family: pad.fontFamily
                placeholderText: mode === "label" ? "Label…" : "Text…"

                onAccepted: pad.commitText()
                Keys.onEscapePressed: pad.cancelText()
                onActiveFocusChanged: if (!activeFocus && visible) pad.commitText()
            }

            QQC2.Label {
                anchors.centerIn: parent
                visible: pad.shapes.length === 0 && !pad.draft && !editor.visible
                text: "Drag to draw a box · B for a database · A for an arrow\nDouble-click any shape or arrow to label it"
                horizontalAlignment: Text.AlignHCenter
                opacity: 0.45
            }
        }

        RowLayout {
            Layout.fillWidth: true
            spacing: 2

            Repeater {
                model: pad.paletteKeys
                delegate: Rectangle {
                    width: 18
                    height: 18
                    radius: 9
                    color: pad.colorOf(modelData)
                    border.width: pad.colorKey === modelData ? 2 : 1
                    border.color: pad.colorKey === modelData ? pad.accentColor : Qt.rgba(pad.inkColor.r, pad.inkColor.g, pad.inkColor.b, 0.25)
                    Layout.rightMargin: 2

                    MouseArea {
                        anchors.fill: parent
                        anchors.margins: -2
                        cursorShape: Qt.PointingHandCursor
                        onClicked: {
                            pad.colorKey = modelData
                            pad.applyStyle("c", modelData)
                            pad.forceActiveFocus()
                        }
                    }
                }
            }

            Item { width: 8; height: 1 }

            QQC2.ToolButton {
                contentItem: Glyph {
                    kind: "width"
                    lineWidth: pad.strokeWidth
                    color: pad.uiTextColor
                }
                onClicked: {
                    pad.strokeWidth = pad.widths[(pad.widths.indexOf(pad.strokeWidth) + 1) % pad.widths.length]
                    pad.applyStyle("w", pad.strokeWidth)
                    pad.forceActiveFocus()
                }
                QQC2.ToolTip.text: "Stroke width: " + ["thin", "medium", "bold"][pad.widths.indexOf(pad.strokeWidth)] + " (click to change)"
                QQC2.ToolTip.visible: hovered
                QQC2.ToolTip.delay: 500
            }
            QQC2.ToolButton {
                contentItem: Glyph {
                    kind: "fill"
                    color: pad.uiTextColor
                }
                checkable: true
                checked: pad.filled
                onClicked: {
                    pad.filled = checked
                    pad.applyStyle("f", checked)
                    pad.forceActiveFocus()
                }
                QQC2.ToolTip.text: "Tinted fill for shapes"
                QQC2.ToolTip.visible: hovered
                QQC2.ToolTip.delay: 500
            }
            QQC2.ToolButton {
                contentItem: Glyph {
                    kind: "dashed"
                    color: pad.uiTextColor
                }
                checkable: true
                checked: pad.dashed
                onClicked: {
                    pad.dashed = checked
                    pad.applyStyle("d", checked)
                    pad.forceActiveFocus()
                }
                QQC2.ToolTip.text: "Dashed (async calls, optional parts)"
                QQC2.ToolTip.visible: hovered
                QQC2.ToolTip.delay: 500
            }

            Item { width: 8; height: 1 }

            QQC2.ToolButton {
                contentItem: Glyph {
                    kind: "grid"
                    color: pad.uiTextColor
                }
                checkable: true
                checked: pad.showGrid
                onClicked: {
                    pad.setGrid(checked)
                    pad.forceActiveFocus()
                }
                QQC2.ToolTip.text: "Show grid (G)"
                QQC2.ToolTip.visible: hovered
                QQC2.ToolTip.delay: 500
            }
            QQC2.ToolButton {
                contentItem: Glyph {
                    kind: "snap"
                    color: pad.uiTextColor
                }
                checkable: true
                checked: pad.snapToGrid
                onClicked: {
                    pad.snapToGrid = checked
                    pad.forceActiveFocus()
                }
                QQC2.ToolTip.text: "Snap to grid"
                QQC2.ToolTip.visible: hovered
                QQC2.ToolTip.delay: 500
            }

            QQC2.ToolButton {
                visible: pad.showPinButton
                contentItem: Glyph {
                    kind: "pin"
                    color: pad.uiTextColor
                }
                checkable: true
                checked: pad.pinned
                onClicked: pad.pinToggled()
                QQC2.ToolTip.text: "Keep open while you work in other windows"
                QQC2.ToolTip.visible: hovered
                QQC2.ToolTip.delay: 500
            }

            QQC2.Label {
                Layout.fillWidth: true
                horizontalAlignment: Text.AlignRight
                elide: Text.ElideLeft
                text: pad.statusText
                opacity: 0.7

                MouseArea {
                    anchors.fill: parent
                    enabled: pad.statusText.indexOf("Saved") === 0
                    cursorShape: enabled ? Qt.PointingHandCursor : Qt.ArrowCursor
                    onClicked: Qt.openUrlExternally("file://" + pad.exportDir)
                }
            }
        }
    }

    onShowGridChanged: canvas.requestPaint()
    onInkColorChanged: canvas.requestPaint()
    onPaperColorChanged: canvas.requestPaint()
}
