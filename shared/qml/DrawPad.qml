import QtQuick 2.15
import QtQuick.Controls 2.15
import QtQuick.Layouts 1.15
import "../core/index.mjs" as Core

FocusScope {
    id: pad
    focus: true

    property var host

    property color inkColor: "#232629"
    property color paperColor: "#fcfcfc"
    property color accentColor: "#3daee9"
    property color uiTextColor: inkColor
    property string fontFamily: "sans-serif"
    property bool showPinButton: false
    property bool pinned: false
    property bool showGrid: true
    signal pinToggled()
    signal gridToggled(bool on)
    signal exported(string path, bool ok)

    property var ed: null
    property var theme: ({
        ink: [inkColor.r, inkColor.g, inkColor.b, inkColor.a],
        paper: [paperColor.r, paperColor.g, paperColor.b, paperColor.a],
        accent: [accentColor.r, accentColor.g, accentColor.b, accentColor.a]
    })

    property string currentDrawing: "My drawing"
    property var drawings: []

    property string activeTool: ed ? ed.tool : "select"
    property var selection: ed ? ed.selection : []
    property bool hasSelection: selection.length > 0

    Component.onCompleted: {
        ed = new Core.Editor({
            measure: function(text, size, bold) {
                textMeasurer.font.pixelSize = size
                textMeasurer.font.bold = bold
                textMeasurer.text = text
                return textMeasurer.implicitWidth
            },
            onChange: function() {
                canvas.requestPaint()
                activeTool = ed.tool
                selection = ed.selection
                hasSelection = ed.selection.length > 0
                scheduleSave()
                scheduleState()
            }
        })
        loadDrawing(currentDrawing)
        if (host) {
            host.listDir(host.dataDir + "/drawpad/drawings", function(files) {
                var list = []
                for (var i = 0; i < files.length; i++) {
                    if (files[i].endsWith(".drawpad")) list.push(files[i].replace(".drawpad", ""))
                }
                drawings = list
            })
        }
    }

    Text {
        id: textMeasurer
        visible: false
        font.family: pad.fontFamily
    }

    Timer {
        id: saveTimer
        interval: 500
        onTriggered: {
            if (host && ed) {
                var json = Core.stringifyDoc(ed.doc)
                host.writeFile(host.dataDir + "/drawpad/drawings/" + currentDrawing + ".drawpad", json, function(ok) {})
            }
        }
    }
    function scheduleSave() { saveTimer.restart() }

    Timer {
        id: stateTimer
        interval: 300
        onTriggered: {
            if (host && ed) {
                var state = {
                    host: "qml",
                    pid: 0,
                    drawing: currentDrawing,
                    page: ed.pageIndex,
                    pages: ed.doc.pages.length,
                    tool: ed.tool,
                    selection: ed.selection,
                    view: ed.page.view,
                    viewport: {w: canvas.width, h: canvas.height},
                    grid: showGrid,
                    snap: ed.snap,
                    theme: "light",
                    visible: true,
                    time: Date.now()
                }
                host.writeFile(host.dataDir + "/drawpad/state.json", JSON.stringify(state), function(){})
            }
        }
    }
    function scheduleState() { stateTimer.restart() }

    function loadDrawing(name) {
        currentDrawing = name
        if (host) {
            host.readFile(host.dataDir + "/drawpad/drawings/" + name + ".drawpad", function(content) {
                if (content) {
                    ed.load(content)
                } else {
                    ed.doc = Core.emptyDoc()
                    ed.pageIndex = 0
                    ed._updateDoc()
                }
                canvas.requestPaint()
            })
        }
    }

    function exportPng() {
        if (!host || !ed) return
        var res = Core.exportOps(ed.doc, ed.pageIndex, {theme: theme, measure: ed.measure})
        exportCanvas.width = res.bounds.w
        exportCanvas.height = res.bounds.h
        exportCanvas.ops = res.ops
        exportCanvas.requestPaint()
        exportCanvas.grabToImage(function(result) {
            var path = host.picturesDir + "/" + currentDrawing + ".png"
            // host.copyImage might be needed? The contract says export to ~/Pictures
            // We can save it using result.saveToFile
            result.saveToFile(path)
            pad.exported(path, true)
        })
    }

    function copyPng() {
        if (!host || !ed) return
        var res = Core.exportOps(ed.doc, ed.pageIndex, {theme: theme, measure: ed.measure})
        exportCanvas.width = res.bounds.w
        exportCanvas.height = res.bounds.h
        exportCanvas.ops = res.ops
        exportCanvas.requestPaint()
        exportCanvas.grabToImage(function(result) {
            host.copyImage(result.url)
        })
    }

    function exportSvg() {
        if (!host || !ed) return
        var res = Core.exportOps(ed.doc, ed.pageIndex, {theme: theme, measure: ed.measure})
        var svg = Core.toSVG(res)
        var path = host.picturesDir + "/" + currentDrawing + ".svg"
        host.writeFile(path, svg, function(ok) { pad.exported(path, ok) })
    }

    function copySvg() {
        if (!host || !ed) return
        var res = Core.exportOps(ed.doc, ed.pageIndex, {theme: theme, measure: ed.measure})
        var svg = Core.toSVG(res)
        host.copyText(svg)
    }


    Canvas {
        id: exportCanvas
        visible: false
        property var ops: []
        onPaint: {
            var ctx = getContext("2d")
            ctx.reset()
            canvas.paintOps(ctx, ops)
        }
    }

    Painter {
        id: canvas
        anchors.fill: parent
        ed: pad.ed
        theme: pad.theme
        showGrid: pad.showGrid
    }

    TextEditor {
        id: textEditor
        ed: pad.ed
        visible: ed && ed.editing
    }

    ColumnLayout {
        anchors.fill: parent
        anchors.margins: 8
        spacing: 8

        RowLayout {
            Layout.fillWidth: true
            spacing: 8

            Toolbar {
                ed: pad.ed
                activeTool: pad.activeTool
            }

            Item { Layout.fillWidth: true }

            MainMenu {
                id: mainMenu
                pad: pad
            }
        }

        RowLayout {
            Layout.fillWidth: true
            visible: pad.hasSelection
            SelectionBar {
                ed: pad.ed
            }
            StyleBar {
                ed: pad.ed
            }
        }

        Item { Layout.fillHeight: true }

        RowLayout {
            Layout.fillWidth: true
            PageTabs {
                ed: pad.ed
            }
            Item { Layout.fillWidth: true }
            ZoomControls {
                ed: pad.ed
            }
        }
    }

    function exportMermaid() {
        if (!host || !ed) return
        var dir = host.documentsDir + "/Draw Pad"
        host.mkdir(dir)
        var mmd = Core.toMermaid(ed.page.shapes)
        var path = dir + "/" + currentDrawing + ".mmd"
        host.writeFile(path, mmd, function(ok) { pad.exported(path, ok) })
    }

    Timer {
        id: controlTimer
        interval: 400
        running: true
        repeat: true
        onTriggered: {
            if (!host) return
            host.listDir(host.dataDir + "/drawpad/control", function(files) {
                var cmds = []
                for (var i = 0; i < files.length; i++) {
                    if (files[i].startsWith("cmd-") && files[i].endsWith(".json")) {
                        cmds.push(files[i])
                    }
                }
                if (cmds.length > 0) {
                    cmds.sort()
                    processCmd(cmds[0])
                }
            })
        }
    }

    function processCmd(filename) {
        var path = host.dataDir + "/drawpad/control/" + filename
        host.readFile(path, function(content) {
            if (!content) return
            try {
                var cmd = JSON.parse(content)
                var result = { id: cmd.id, ok: true }
                if (cmd.kind === 'editor') {
                    if (cmd.command === 'key') {
                        result.value = ed.key(cmd.arg.name, cmd.arg)
                    } else if (cmd.command === 'select') {
                        ed.selection = cmd.arg
                    } else {
                        result.value = ed.command(cmd.command, cmd.arg)
                    }
                } else if (cmd.kind === 'ui') {
                    if (cmd.command === 'show') pad.visible = true
                    else if (cmd.command === 'hide') pad.visible = false
                    else if (cmd.command === 'toggle') pad.visible = !pad.visible
                    else if (cmd.command === 'openDrawing') loadDrawing(cmd.arg)
                    else if (cmd.command === 'toggleGrid') showGrid = !showGrid
                    else if (cmd.command === 'toggleSnap') ed.command('toggleSnap')
                    else if (cmd.command === 'setTheme') { /* TODO */ }
                    else if (cmd.command === 'showShortcuts') shortcutsOverlay.visible = true
                    else if (cmd.command === 'exportPng') exportPng() // arg path ignored for now
                    else if (cmd.command === 'copyPng') copyPng()
                    else if (cmd.command === 'copySvg') copySvg()
                    else if (cmd.command === 'ping') result.value = "pong"
                }
                host.writeFile(host.dataDir + "/drawpad/control/result-" + cmd.id + ".json", JSON.stringify(result), function() {
                    host.removeFile(path)
                })
            } catch (e) {
                host.removeFile(path)
            }
        })
    }

    Connections {
        target: host || null
        ignoreUnknownSignals: true
        function onControlDirChanged() {
            controlTimer.triggered()
        }
    }
}
