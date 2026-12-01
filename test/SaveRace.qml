import QtQuick 2.15
import QtQuick.Window 2.15
import "../shared/qml" as Shared

// Saving against a host that answers reads and writes after random delays (like the
// Plasma host): edits while saves are in flight, an outside write (an agent) landing
// during a save, and switching drawings right after an edit. Prints PASS or FAIL lines.
// Run: qmlscene test/SaveRace.qml
Window {
    id: win
    width: 900; height: 600; visible: true

    property var disk: ({})
    property var queue: []
    property int seed: 1
    property int round: 0
    property int rounds: 25
    property int failures: 0

    function rand() {
        seed = (seed * 1103515245 + 12345) % 2147483648
        return seed / 2147483648
    }
    function later(fn) {
        queue.push({due: Date.now() + Math.floor(rand() * 60), fn: fn})
    }
    function path(name) { return "/data/drawpad/drawings/" + name + ".drawpad" }
    function doc(texts) {
        var shapes = texts.map(function (t, i) {
            return {type: "rect", id: "s" + t, x: i * 200, y: 0, w: 160, h: 96, text: t}
        })
        return JSON.stringify({version: 2, current: 0, pages: [{id: "p", name: "Page 1", shapes: shapes, view: {x: 0, y: 0, zoom: 1}}]})
    }
    function texts(json) {
        if (!json) return []
        return JSON.parse(json).pages[0].shapes.map(function (s) { return s.text })
    }
    function check(ok, message) {
        if (!ok) {
            failures++
            console.log("FAIL round", round, message)
        }
    }

    Timer {
        interval: 2; repeat: true; running: true
        onTriggered: {
            var now = Date.now()
            var due = win.queue.filter(function (e) { return e.due <= now })
            win.queue = win.queue.filter(function (e) { return e.due > now })
            due.forEach(function (e) { e.fn() })
        }
    }

    Shared.DrawPad {
        id: pad
        anchors.fill: parent
        currentDrawing: "A"
        host: QtObject {
            property string dataDir: "/data"
            property string picturesDir: "/data"
            property string documentsDir: "/data"
            function readFile(p, cb) { var v = win.disk[p] || ""; win.later(function () { cb(v) }) }
            function writeFile(p, text, cb, expected) {
                win.later(function () {
                    // like the real hosts: the 'still unchanged' check happens with the write
                    if (typeof expected === "string" && (win.disk[p] || "") !== expected) {
                        if (cb) cb(false, "changed")
                        return
                    }
                    win.disk[p] = text
                    if (cb) cb(true)
                })
            }
            function listDir(p, cb) {
                var out = []
                for (var k in win.disk) if (k.indexOf(p + "/") === 0) out.push(k.slice(p.length + 1))
                win.later(function () { cb(out) })
            }
            function removeFile(p, cb) { win.later(function () { delete win.disk[p]; if (cb) cb(true) }) }
            function mkdir(p, cb) { if (cb) cb(true) }
            function copyText(t) {}
            function readClipboardText(cb) { cb("") }
            function copyImage(i) {}
        }
    }

    function addShape(text) {
        var ed = pad.ed
        ed.checkpoint()
        ed.page.shapes.push({type: "rect", id: "s" + text, x: ed.page.shapes.length * 200, y: 300, w: 160, h: 96,
                             text: text, style: {}, locked: false, group: null, rot: 0})
        ed.onChange("doc")
    }

    // One round: open A, make edits, let an agent rewrite A mid-save, edit more, switch to B
    // right after an edit, then check the files once everything settles.
    property int stepNo: 0
    Timer {
        id: stepper
        interval: 40; repeat: true; running: false
        onTriggered: {
            var r = win.round
            win.stepNo++
            switch (win.stepNo) {
            case 1: win.addShape("local1-" + r); break
            case 3: win.addShape("local2-" + r); break
            case 5: pad.saveNow(); break
            case 6: win.disk[win.path("A")] = win.doc(["AGENT-" + r]); break
            case 9: win.addShape("local3-" + r); break
            case 40: win.addShape("beforeSwitch-" + r); pad.openDrawing("B"); break
            case 90: win.finishRound(); break
            }
        }
    }

    function finishRound() {
        stepper.stop()
        var a = texts(disk[path("A")])
        var agent = "AGENT-" + round
        check(a.indexOf(agent) >= 0, "the agent's change to A was overwritten: A has " + JSON.stringify(a))
        check(a.indexOf("beforeSwitch-" + round) >= 0,
              "the edit made just before switching drawings was lost: A has " + JSON.stringify(a))
        check(!pad.saving, "a save is still marked in progress")
        check(pad.currentDrawing === "B", "did not switch to B")
        if (++round >= rounds) {
            renameCheck.start()
            return
        }
        startRound()
    }

    // Renaming a drawing that has no unsaved edits must keep its content under the new name.
    Timer {
        id: renameCheck
        interval: 600
        property int phase: 0
        onTriggered: {
            if (phase === 0) {
                phase = 1
                pad.renameDrawing("B2")
                start()
                return
            }
            var b2 = win.texts(win.disk[win.path("B2")])
            win.check(b2.indexOf("other") >= 0, "renaming lost the drawing: B2 has " + JSON.stringify(b2))
            win.check(win.disk[win.path("B")] === undefined, "the old name was not removed")
            console.log(win.failures === 0 ? "PASS " + win.rounds + " rounds and rename" : "FAIL " + win.failures + " checks")
            Qt.quit()
        }
    }

    function startRound() {
        seed = round * 7919 + 13
        disk[path("A")] = doc(["start-" + round])
        disk[path("B")] = doc(["other"])
        pad.openDrawing("A")
        stepNo = 0
        stepper.start()
    }

    Timer {
        interval: 400; running: true
        onTriggered: win.startRound()
    }
}
