import QtQuick 2.15
import QtQuick.Controls 2.15
import QtQuick.Layouts 1.15
import QtQuick.Window 2.15
import "../core/index.mjs" as Core

// The Draw Pad UI shared by the Plasma 5/6 widgets and the standalone app.
// The host passes a 'host' object for files and the clipboard (see HostPlasma5.qml,
// HostPlasma6.qml, app/host.h) plus its theme colors.
FocusScope {
    id: pad

    // From the host
    property var host: null
    property color themeInk: "#232629"
    property color themePaper: "#fcfcfc"
    property color accentColor: "#3daee9"
    property color uiTextColor: themeInk
    property string fontFamily: "sans-serif"
    property bool showPinButton: false
    property bool pinned: false
    property bool showGrid: true
    property string paperMode: "auto"
    property string currentDrawing: "My drawing"
    property string legacyJson: ""
    property string hostName: "qml"

    signal pinToggled()
    signal gridToggled(bool on)
    signal paperModeChosen(string mode)
    signal legacyMigrated()
    signal showRequested()
    signal hideRequested()
    signal toggleRequested()
    signal exported(string path, bool ok)

    // Colors actually used for drawing
    readonly property color inkColor: paperMode === "light" ? "#232629" : paperMode === "dark" ? "#f2f2f2" : themeInk
    readonly property color paperColor: paperMode === "light" ? "#ffffff" : paperMode === "dark" ? "#1e1f22" : themePaper
    readonly property var theme: ({
        ink: [inkColor.r, inkColor.g, inkColor.b, 1],
        paper: [paperColor.r, paperColor.g, paperColor.b, 1],
        accent: [accentColor.r, accentColor.g, accentColor.b, 1]
    })

    // Editor state mirrored for bindings: every core change bumps 'rev'.
    property var ed: null
    property int rev: 0
    property string activeTool: "select"
    property bool hasSelection: false
    property var drawings: []
    property string statusText: ""

    // Storage bookkeeping
    property string lastJson: ""
    property bool loading: false
    property bool dirty: false
    property bool gestureActive: false
    property bool reloadPending: false

    readonly property string drawpadDir: host ? host.dataDir + "/drawpad" : ""
    readonly property string drawingsDir: drawpadDir + "/drawings"
    readonly property string controlDir: drawpadDir + "/control"

    onShowGridChanged: rev++
    onThemeChanged: rev++

    TextMetrics {
        id: metrics
        font.family: pad.fontFamily
    }

    function measure(text, size, bold) {
        metrics.font.pixelSize = size
        metrics.font.bold = !!bold
        metrics.text = text
        return metrics.advanceWidth
    }

    Component.onCompleted: {
        ed = new Core.Editor({measure: measure, onChange: onEditorChange})
        canvas.resize()
        if (host) {
            host.mkdir(drawingsDir)
            host.mkdir(controlDir)
        }
        openDrawing(currentDrawing)
        refreshDrawings()
    }

    function onEditorChange(kind) {
        rev++
        activeTool = ed.tool
        hasSelection = ed.selection.length > 0
        if (kind === "edit") {
            if (ed.editing)
                textEditor.begin(ed.editing)
            else
                textEditor.finish()
        }
        if (kind === "status" && ed.showShortcuts) {
            ed.showShortcuts = false
            shortcuts.open()
        }
        if ((kind === "doc" || kind === "view") && !loading) {
            if (kind === "doc")
                dirty = true
            saveTimer.restart()
        }
        stateTimer.restart()
    }

    // Pages: deleting and clearing are undoable, so they say so instead of asking first.
    function deletePage(index) {
        if (!ed || ed.doc.pages.length < 2)
            return
        var name = ed.doc.pages[index].name
        ed.command("deletePage", index)
        showStatus("Deleted page “" + name + "” · Ctrl+Z brings it back")
    }

    function clearPage() {
        if (!ed || ed.page.shapes.length === 0)
            return
        ed.command("clear")
        showStatus("Cleared “" + ed.page.name + "” · Ctrl+Z brings it back")
    }

    function showStatus(text) {
        statusText = text
        statusTimer.restart()
    }

    Timer {
        id: statusTimer
        interval: 4000
        onTriggered: pad.statusText = ""
    }

    // Drawings

    function drawingPath(name) {
        return drawingsDir + "/" + name + ".drawpad"
    }

    function refreshDrawings() {
        if (!host)
            return
        host.listDir(drawingsDir, function (files) {
            var names = []
            for (var i = 0; i < files.length; i++) {
                if (files[i].slice(-8) === ".drawpad")
                    names.push(files[i].slice(0, -8))
            }
            if (names.indexOf(currentDrawing) < 0)
                names.push(currentDrawing)
            names.sort()
            drawings = names
        })
    }

    // keepView: the open drawing changed on disk. The view stays, and the change is one
    // undoable step (Ctrl+Z goes back to what the pad showed before).
    function applyLoaded(json, keepView) {
        loading = true
        if (keepView) {
            ed.load(json, {keepHistory: true})
        } else {
            ed.load(json)
            if (ed.page.shapes.length > 0) {
                ed.command("zoomFit")
                ed.command("deselect")
            }
        }
        loading = false
        dirty = false
        rev++
        stateTimer.restart()
    }

    // 'page' (optional) is applied once the file is loaded; the Plasma host reads files asynchronously.
    function openDrawing(name, page) {
        commitOpenEdit()
        flushBeforeSwitch()
        currentDrawing = name
        lastJson = ""
        if (!host) {
            applyLoaded("", false)
            return
        }
        host.readFile(drawingPath(name), function (content) {
            if (content) {
                lastJson = content
                applyLoaded(content, false)
                if (page !== undefined && page !== null)
                    ed.command("switchPage", page)
                return
            }
            if (legacyJson && legacyJson !== "[]") {
                // First run after updating from v1: the old drawing lived in the widget settings.
                applyLoaded(legacyJson, false)
                dirty = true
                saveNow()
                legacyMigrated()
                showStatus("Moved your previous drawing into “" + name + "”")
                return
            }
            applyLoaded("", false)
        })
    }

    function newDrawing(name) {
        if (drawings.indexOf(name) >= 0) {
            openDrawing(name)
            return
        }
        commitOpenEdit()
        flushBeforeSwitch()
        currentDrawing = name
        applyLoaded("", false)
        lastJson = ""
        dirty = true
        saveNow()
        refreshDrawings()
    }

    function renameDrawing(name) {
        if (!host || name === currentDrawing)
            return
        var oldPath = drawingPath(currentDrawing)
        flushBeforeSwitch()
        currentDrawing = name
        // nothing of the new name is on disk yet, so the save must write it
        lastJson = ""
        dirty = true
        saveNow()
        host.removeFile(oldPath)
        refreshDrawings()
    }

    function deleteDrawing() {
        if (!host)
            return
        host.removeFile(drawingPath(currentDrawing))
        dirty = false
        var others = drawings.filter(function (d) { return d !== currentDrawing })
        currentDrawing = others.length > 0 ? others[0] : "My drawing"
        openDrawing(currentDrawing)
        refreshDrawings()
    }

    // Saves only real local changes, and never over a newer version on disk: if the
    // file changed since we last read or wrote it (an agent or another pad edited
    // it), that version is loaded instead.
    //
    // Hosts read and write asynchronously, so saves run one at a time ('saving'), the
    // pad counts as saved only once the write is confirmed, and a save that cannot run
    // now is retried rather than dropped (otherwise 'dirty' could stay set with no save
    // coming, which also blocks reloading outside changes).
    property bool saving: false
    property bool saveAgain: false

    function saveNow() {
        if (!host)
            return
        if (loading) {
            if (dirty)
                saveTimer.restart()
            return
        }
        if (saving) {
            saveAgain = true
            return
        }
        var json = Core.stringifyDoc(ed.doc)
        if (json === lastJson) {
            dirty = false
            return
        }
        var name = currentDrawing
        var expected = lastJson
        saving = true
        host.readFile(drawingPath(name), function (disk) {
            // switched drawings meanwhile: still save the edits to the drawing they belong to
            var current = name === currentDrawing
            if (current && disk && disk !== expected && disk !== json) {
                finishSave()
                lastJson = disk
                applyLoaded(disk, true)
                showStatus("Reloaded: this drawing was changed outside the pad")
                return
            }
            // replace the file only if it still holds what we read: an outside write that
            // lands between the read and this write is never overwritten
            host.writeFile(drawingPath(name), json, function (ok, reason) {
                if (reason === "changed") {
                    finishSave()
                    if (current && name === currentDrawing)
                        reloadAfterConflict(name)
                    return
                }
                if (!ok)
                    showStatus("Could not save " + name)
                if (current && name === currentDrawing && ok) {
                    lastJson = json
                    if (Core.stringifyDoc(ed.doc) === json)
                        dirty = false
                }
                finishSave()
                if (drawings.indexOf(name) < 0)
                    refreshDrawings()
            }, disk || "")
        })
    }

    function reloadAfterConflict(name) {
        host.readFile(drawingPath(name), function (disk) {
            if (name !== currentDrawing || !disk)
                return
            lastJson = disk
            applyLoaded(disk, true)
            showStatus("Reloaded: this drawing was changed outside the pad")
        })
    }

    // Edits to a drawing we are switching away from while a save is running; written
    // to that drawing as soon as the running save finishes (writes never overlap).
    property var pendingFlush: null

    function flushBeforeSwitch() {
        if (!host || !dirty)
            return
        if (saving)
            pendingFlush = {name: currentDrawing, json: Core.stringifyDoc(ed.doc)}
        else
            saveNow()
    }

    function finishSave() {
        if (pendingFlush) {
            var flush = pendingFlush
            pendingFlush = null
            host.writeFile(drawingPath(flush.name), flush.json, function (ok) {
                if (!ok)
                    showStatus("Could not save " + flush.name)
                finishSave()
            })
            return
        }
        saving = false
        if (saveAgain || dirty) {
            saveAgain = false
            saveTimer.restart()
        }
    }

    Timer {
        id: saveTimer
        interval: 500
        onTriggered: {
            if (pad.gestureActive || textEditor.visible)
                restart()
            else
                pad.saveNow()
        }
    }

    // Reload when another program (an AI agent through MCP, another pad) changes the
    // open drawing on disk.
    Timer {
        id: watchTimer
        interval: 1000
        running: pad.host !== null
        repeat: true
        onTriggered: pad.checkDisk()
    }

    // 'done' (optional) runs after the check, whether or not anything was reloaded.
    function checkDisk(done) {
        var finish = done || function () {}
        if (!host || loading || dirty || saving) {
            finish()
            return
        }
        var name = currentDrawing
        host.readFile(drawingPath(name), function (disk) {
            if (disk && name === currentDrawing && disk !== lastJson) {
                if (gestureActive || textEditor.visible) {
                    reloadPending = true
                } else {
                    lastJson = disk
                    applyLoaded(disk, true)
                }
            }
            finish()
        })
    }

    function beginGesture() {
        gestureActive = true
    }

    function endGesture() {
        gestureActive = false
        if (reloadPending) {
            reloadPending = false
            checkDisk()
        }
    }

    // Give keys back to the canvas once a menu or dialog closes. Deferred, and skipped
    // when focus moved into another text field (a dialog opened from a menu).
    function focusCanvas() {
        Qt.callLater(function () {
            var item = pad.Window.activeFocusItem
            if (item && item !== textEditor && item.visible && item.cursorPosition !== undefined)
                return
            canvas.forceActiveFocus()
        })
    }

    // Text editing

    function commitOpenEdit() {
        if (ed && ed.editing && textEditor.visible) {
            var text = textEditor.text
            textEditor.finish()
            ed.command("commitText", text)
            canvas.forceActiveFocus()
        }
    }

    function cancelEdit() {
        if (ed && ed.editing) {
            textEditor.finish()
            ed.command("cancelText")
        }
        canvas.forceActiveFocus()
    }

    // Commands used by the menus and shortcuts

    function applyTemplate(id) {
        ed.command("applyTemplate", id)
        ed.command("zoomFit")
    }

    function importMermaid(text) {
        var result = ed.command("importMermaid", text)
        if (result && result.ok)
            ed.command("zoomFit")
        return result
    }

    function toggleGrid() {
        showGrid = !showGrid
        gridToggled(showGrid)
        stateTimer.restart()
    }

    function toggleSnap() {
        ed.snapToGrid = !ed.snapToGrid
        rev++
        stateTimer.restart()
    }

    function setPaperMode(mode) {
        paperMode = mode
        paperModeChosen(mode)
        stateTimer.restart()
    }

    function showShortcuts() {
        shortcuts.open()
    }

    // Keys the host handles before the core: clipboard, exports, grid, shortcut list.
    function hostKey(name, ev) {
        if (ev.ctrl && name === "c") {
            copySelection(false)
            return true
        }
        if (ev.ctrl && name === "x") {
            copySelection(true)
            return true
        }
        if (ev.ctrl && name === "v") {
            pasteClipboard()
            return true
        }
        if (ev.ctrl && ev.shift && name === "s") {
            exportSvg()
            return true
        }
        if (ev.ctrl && name === "s") {
            exportPng(false)
            return true
        }
        if (ev.ctrl && ev.shift && name === "c") {
            copyPng()
            return true
        }
        if (!ev.ctrl && !ev.alt && name === "g") {
            toggleGrid()
            return true
        }
        if (!ev.ctrl && name === "?") {
            shortcuts.open()
            return true
        }
        return false
    }

    function copySelection(cut) {
        var json = ed.command(cut ? "cut" : "copy")
        if (json && host)
            host.copyText(json)
    }

    function pasteClipboard() {
        if (!host) {
            ed.command("paste")
            return
        }
        host.readClipboardText(function (text) {
            ed.command("paste", text || undefined)
        })
    }

    // Exports

    property var pendingExport: null

    function renderExport(selectionOnly, transparent, done) {
        var result = ed.command("exportOps", {selectionOnly: selectionOnly, transparent: transparent, theme: theme})
        pendingExport = {ops: result.ops, bounds: result.bounds, done: done}
        exportCanvas.width = Math.max(1, Math.ceil(result.bounds.w))
        exportCanvas.height = Math.max(1, Math.ceil(result.bounds.h))
        exportCanvas.requestPaint()
    }

    Canvas {
        id: exportCanvas
        visible: false
        onPaint: {
            var ctx = getContext("2d")
            ctx.reset()
            if (!pad.pendingExport)
                return
            var b = pad.pendingExport.bounds
            ctx.save()
            ctx.translate(-b.x, -b.y)
            canvas.paintOps(ctx, pad.pendingExport.ops)
            ctx.restore()
        }
        onPainted: {
            if (!pad.pendingExport)
                return
            var job = pad.pendingExport
            pad.pendingExport = null
            exportCanvas.grabToImage(function (image) {
                job.done(image)
            })
        }
    }

    function timestamp() {
        return Qt.formatDateTime(new Date(), "yyyyMMdd-hhmmss")
    }

    function exportPng(selectionOnly, path) {
        if (!host)
            return
        var target = path || host.picturesDir + "/" + currentDrawing + "-" + timestamp() + ".png"
        renderExport(selectionOnly, false, function (image) {
            var ok = image.saveToFile(target)
            showStatus(ok ? "Saved " + target.replace(/^.*\//, "") : "Could not save the PNG")
            exported(target, ok)
        })
    }

    function copyPng() {
        if (!host)
            return
        renderExport(false, false, function (image) {
            host.copyImage(image.image)
            showStatus("Copied the drawing as an image")
        })
    }

    function svgText() {
        return ed.command("exportSVG", {theme: theme})
    }

    function exportSvg() {
        if (!host)
            return
        var target = host.picturesDir + "/" + currentDrawing + "-" + timestamp() + ".svg"
        host.writeFile(target, svgText(), function (ok) {
            showStatus(ok ? "Saved " + target.replace(/^.*\//, "") : "Could not save the SVG")
        })
    }

    function copySvg() {
        if (host) {
            host.copyText(svgText())
            showStatus("Copied the drawing as SVG")
        }
    }

    function exportMermaid() {
        if (!host)
            return
        var dir = host.documentsDir + "/Draw Pad"
        host.mkdir(dir)
        var target = dir + "/" + currentDrawing + ".mmd"
        host.writeFile(target, ed.command("exportMermaid"), function (ok) {
            showStatus(ok ? "Saved " + target.replace(/^.*\//, "") : "Could not save the Mermaid file")
        })
    }

    function copyMermaid() {
        if (host) {
            host.copyText(ed.command("exportMermaid"))
            showStatus("Copied the page as Mermaid")
        }
    }

    // Live control channel (see docs/v2-design.md, 'Full control')

    function writeState() {
        if (!host || !ed)
            return
        var state = {
            host: hostName,
            pid: 0,
            drawing: currentDrawing,
            page: ed.pageIndex,
            pages: ed.doc.pages.length,
            tool: ed.tool,
            selection: ed.selection,
            view: ed.page.view,
            viewport: {w: canvas.width, h: canvas.height},
            grid: showGrid,
            snap: ed.snapToGrid,
            theme: paperMode,
            visible: pad.visible,
            // unsaved local edits and what is holding them (an agent can wait or retry)
            unsaved: dirty || saving,
            time: Date.now()
        }
        host.writeFile(drawpadDir + "/state.json", JSON.stringify(state), function () {})
    }

    Timer {
        id: stateTimer
        interval: 300
        onTriggered: pad.writeState()
    }

    // Heartbeat so clients can tell the pad is still running.
    Timer {
        interval: 5000
        running: pad.host !== null
        repeat: true
        onTriggered: pad.writeState()
    }

    property bool controlBusy: false

    Timer {
        id: controlTimer
        interval: 300
        running: pad.host !== null
        repeat: true
        onTriggered: pad.pollControl()
    }

    Connections {
        target: pad.host
        ignoreUnknownSignals: true
        function onControlDirChanged() {
            pad.pollControl()
        }
    }

    function pollControl() {
        if (!host || controlBusy)
            return
        controlBusy = true
        host.listDir(controlDir, function (files) {
            var commands = files.filter(function (f) {
                return f.indexOf("cmd-") === 0 && f.slice(-5) === ".json"
            })
            commands.sort()
            if (commands.length === 0) {
                controlBusy = false
                return
            }
            // an agent often writes the file and then sends commands: load its version first
            checkDisk(function () {
                processCommands(commands, 0)
            })
        })
    }

    function processCommands(names, index) {
        if (index >= names.length) {
            controlBusy = false
            if (names.length > 0)
                writeState()
            return
        }
        var path = controlDir + "/" + names[index]
        host.readFile(path, function (content) {
            var result = runControl(content)
            host.removeFile(path)
            if (result.id) {
                var resultPath = controlDir + "/result-" + result.id + ".json"
                host.writeFile(resultPath, JSON.stringify(result), function () {
                    processCommands(names, index + 1)
                })
            } else {
                processCommands(names, index + 1)
            }
        })
    }

    function runControl(content) {
        var cmd
        try {
            cmd = JSON.parse(content)
        } catch (e) {
            return {id: null, ok: false, error: "Invalid command file"}
        }
        var result = {id: cmd.id, ok: true}
        try {
            if (cmd.drawing && cmd.drawing !== currentDrawing && cmd.kind === "editor") {
                return {id: cmd.id, ok: false, error: "Draw Pad has “" + currentDrawing + "” open, not “" + cmd.drawing + "”"}
            }
            if (cmd.kind === "editor")
                result.value = runEditorControl(cmd.command, cmd.arg)
            else if (cmd.kind === "ui")
                result.value = runUiControl(cmd.command, cmd.arg)
            else
                result = {id: cmd.id, ok: false, error: "Unknown kind " + cmd.kind}
        } catch (e) {
            result = {id: cmd.id, ok: false, error: String(e)}
        }
        return result
    }

    function runEditorControl(command, arg) {
        if (command === "key")
            return ed.key(arg.name, arg)
        if (command === "select") {
            ed.selection = Array.isArray(arg) ? arg : []
            onEditorChange("selection")
            return ed.selection
        }
        if (command === "setTool")
            return ed.command("setTool", arg)
        var value = ed.command(command, arg)
        return value === undefined ? true : value
    }

    function runUiControl(command, arg) {
        switch (command) {
        case "ping":
            return "pong"
        case "show":
            showRequested()
            if (arg && arg.drawing && arg.drawing !== currentDrawing)
                openDrawing(arg.drawing, arg.page)
            else if (arg && arg.page !== undefined && arg.page !== null)
                ed.command("switchPage", arg.page)
            return true
        case "hide":
            hideRequested()
            return true
        case "toggle":
            toggleRequested()
            return true
        case "openDrawing":
            showRequested()
            openDrawing(typeof arg === "string" ? arg : arg.name, arg ? arg.page : undefined)
            return true
        case "toggleGrid":
            toggleGrid()
            return showGrid
        case "toggleSnap":
            toggleSnap()
            return ed.snapToGrid
        case "setTheme":
            setPaperMode(arg)
            return paperMode
        case "showShortcuts":
            shortcuts.open()
            return true
        case "exportPng":
            exportPng(false, typeof arg === "string" ? arg : arg && arg.path)
            return true
        case "copyPng":
            copyPng()
            return true
        case "copySvg":
            copySvg()
            return true
        }
        throw new Error("Unknown ui command " + command)
    }

    // Layout

    ColumnLayout {
        anchors.fill: parent
        anchors.margins: 6
        spacing: 4

        RowLayout {
            Layout.fillWidth: true
            spacing: 4

            Toolbar {
                pad: pad
                Layout.fillWidth: true
            }
            ZoomControls {
                pad: pad
                Layout.alignment: Qt.AlignTop
            }
            IconButton {
                visible: pad.showPinButton
                glyph: "pin"
                tip: pad.pinned ? "Unpin (close when clicking elsewhere)" : "Pin (keep open while working elsewhere)"
                active: pad.pinned
                Layout.alignment: Qt.AlignTop
                onClicked: pad.pinToggled()
            }
            MainMenu {
                pad: pad
                Layout.alignment: Qt.AlignTop
            }
        }

        StyleBar {
            pad: pad
            Layout.fillWidth: true
        }

        Rectangle {
            id: frame
            Layout.fillWidth: true
            Layout.fillHeight: true
            color: pad.paperColor
            radius: 4
            border.color: Qt.rgba(pad.uiTextColor.r, pad.uiTextColor.g, pad.uiTextColor.b, 0.15)
            clip: true

            Painter {
                id: canvas
                anchors.fill: parent
                anchors.margins: 1
                pad: pad
            }

            TextEditor {
                id: textEditor
                pad: pad
            }

            // Floats over the canvas so selecting never resizes (and shifts) the view.
            Rectangle {
                id: selectionPill
                visible: pad.hasSelection && !textEditor.visible
                anchors.horizontalCenter: parent.horizontalCenter
                anchors.bottom: parent.bottom
                anchors.bottomMargin: 8
                width: selectionBar.width + 12
                height: selectionBar.height + 8
                radius: 6
                color: pad.themePaper
                border.color: Qt.rgba(pad.uiTextColor.r, pad.uiTextColor.g, pad.uiTextColor.b, 0.25)

                SelectionBar {
                    id: selectionBar
                    pad: pad
                    anchors.centerIn: parent
                    width: Math.min(frame.width - 28, 660)
                }
            }

            Label {
                anchors.centerIn: parent
                visible: {
                    pad.rev
                    return pad.ed !== null && pad.ed.page.shapes.length === 0 && !textEditor.visible
                }
                horizontalAlignment: Text.AlignHCenter
                color: Qt.rgba(pad.uiTextColor.r, pad.uiTextColor.g, pad.uiTextColor.b, 0.45)
                text: "Drag to draw a box · B for a database · A for an arrow\nDouble-click a shape to label it · Menu ☰ for templates and Mermaid"
            }
        }

        RowLayout {
            Layout.fillWidth: true
            spacing: 4

            PageTabs {
                pad: pad
                Layout.fillWidth: true
            }
            Label {
                text: pad.statusText
                color: Qt.rgba(pad.uiTextColor.r, pad.uiTextColor.g, pad.uiTextColor.b, 0.7)
                font.pixelSize: 12
                elide: Text.ElideLeft
                Layout.maximumWidth: 320
            }
        }
    }

    ShortcutsOverlay {
        id: shortcuts
        pad: pad
    }
}
