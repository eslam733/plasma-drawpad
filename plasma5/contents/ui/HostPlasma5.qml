import QtQuick 2.15
import Qt.labs.platform 1.1 as Platform
import org.kde.plasma.core 2.0 as PlasmaCore
import org.kde.kquickcontrolsaddons 2.0 as KQuickAddons

Item {
    id: host
    function stripFile(url) { return decodeURIComponent(url.toString().replace(/^file:\/\//, "")) }
    property string dataDir: stripFile(Platform.StandardPaths.writableLocation(Platform.StandardPaths.GenericDataLocation))
    property string picturesDir: stripFile(Platform.StandardPaths.writableLocation(Platform.StandardPaths.PicturesLocation))
    property string documentsDir: stripFile(Platform.StandardPaths.writableLocation(Platform.StandardPaths.DocumentsLocation))

    PlasmaCore.DataSource {
        id: execEngine
        engine: "executable"
        connectedSources: []
        onNewData: function(sourceName, data) {
            var cb = callbacks[sourceName]
            if (cb) {
                cb(data["stdout"], data["exit code"])
                delete callbacks[sourceName]
                disconnectSource(sourceName)
            }
        }
    }

    property var callbacks: ({})
    property int commandCount: 0

    // The executable engine keys sources by their command line and skips one that is
    // already connected, so every command gets a unique trailing shell comment.
    function runCmd(cmd, cb) {
        commandCount += 1
        var source = cmd + " # " + commandCount
        callbacks[source] = cb || function () {}
        execEngine.connectSource(source)
    }

    function quote(path) {
        return "'" + String(path).replace(/'/g, "'\\''") + "'"
    }

    // Qt.btoa encodes the text as UTF-8 before base64 (Qt 5.15 and Qt 6), which is
    // what the file needs; converting to UTF-8 first would encode it twice.
    function utf8Base64(text) {
        return Qt.btoa(text)
    }

    function readFile(path, cb) {
        runCmd("cat " + quote(path), function (out, code) {
            cb(code === 0 ? out : null)
        })
    }

    // Writes in base64 chunks (a whole drawing can exceed the command line limit),
    // then renames into place so readers never see a half-written file.
    // With 'expected' (a string), the file is replaced only if it still holds exactly
    // that ("" = it must not exist yet); otherwise nothing is written and cb gets
    // (false, "changed"). The check runs in the same command as the rename.
    function writeFile(path, text, cb, expected) {
        var data = utf8Base64(text)
        var tmp = path + ".tmp"
        var chunkSize = 48000
        var chunks = []
        for (var i = 0; i < data.length; i += chunkSize)
            chunks.push(data.slice(i, i + chunkSize))
        if (chunks.length === 0)
            chunks.push("")
        writeChunk(0)

        function writeChunk(index) {
            // the first chunk also creates the folder, so a write never races a separate mkdir
            var prefix = index === 0 ? "mkdir -p " + quote(path.replace(/\/[^\/]*$/, "")) + " && " : ""
            var redirect = index === 0 ? " > " : " >> "
            runCmd(prefix + "printf %s '" + chunks[index] + "' | base64 -d" + redirect + quote(tmp), function (out, code) {
                if (code !== 0) {
                    if (cb)
                        cb(false)
                    return
                }
                if (index + 1 < chunks.length) {
                    writeChunk(index + 1)
                    return
                }
                var check = ""
                if (typeof expected === "string") {
                    check = expected === ""
                        ? "[ ! -e " + quote(path) + " ]"
                        : "[ \"$(md5sum < " + quote(path) + " | cut -c1-32)\" = " + Qt.md5(expected) + " ]"
                    check += " || { rm -f " + quote(tmp) + "; exit 3; }; "
                }
                runCmd(check + "mv " + quote(tmp) + " " + quote(path), function (out2, code2) {
                    if (cb)
                        cb(code2 === 0, code2 === 3 ? "changed" : "")
                })
            })
        }
    }

    function listDir(path, cb) {
        runCmd("ls -1 " + quote(path), function(out, code) {
            if (code === 0) {
                cb(out.split('\n').filter(function(x) { return x.length > 0 }))
            } else {
                cb([])
            }
        })
    }

    function removeFile(path) {
        runCmd("rm -f " + quote(path))
    }

    function mkdir(path, cb) {
        runCmd("mkdir -p " + quote(path), function (out, code) {
            if (cb)
                cb(code === 0)
        })
    }

    KQuickAddons.Clipboard {
        id: clipboard
    }

    function copyText(text) {
        clipboard.content = text
    }

    function readClipboardText(cb) {
        cb(clipboard.content)
    }

    function copyImage(url) {
        clipboard.content = url
    }

    Component.onCompleted: {
        mkdir(dataDir + "/drawpad/drawings")
        mkdir(dataDir + "/drawpad/control")
    }
}
