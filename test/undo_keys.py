"""Real key events against test/UndoKeys.qml (PySide6): python test/undo_keys.py"""
import json, sys
from pathlib import Path
from PySide6.QtCore import QCoreApplication, Qt, QTimer, QUrl, QMetaObject, Q_ARG, Q_RETURN_ARG
from PySide6.QtGui import QGuiApplication
from PySide6.QtQml import QQmlApplicationEngine
from PySide6.QtTest import QTest

app = QGuiApplication(sys.argv)
engine = QQmlApplicationEngine()
engine.warnings.connect(lambda ws: [print("WARN", w.toString()) for w in ws])
engine.load(QUrl.fromLocalFile(str(Path(__file__).with_name("UndoKeys.qml"))))
win = engine.rootObjects()[0]
failures = []

def call(name, arg=None):
    if arg is None:
        out = QMetaObject.invokeMethod(win, "state", Q_RETURN_ARG("QVariant"))
    else:
        out = QMetaObject.invokeMethod(win, "step", Q_RETURN_ARG("QVariant"), Q_ARG("QVariant", arg))
    return json.loads(out)

def ctrl_z():
    QTest.keyClick(win, Qt.Key_Z, Qt.ControlModifier)
    QTest.qWait(50)
    return call("state")

def check(ok, what):
    print(("ok   " if ok else "FAIL ") + what)
    if not ok:
        failures.append(what)

def run():
    QTest.qWait(400)
    s = call("step", "setup")
    QTest.qWait(100)  # the pad hands focus back on the next event loop turn
    s = call("state")
    check(s["focusOnCanvas"], "focus is back on the canvas after picking a font size")
    check(s["fontSize"] == 24, f"font size changed to 24 (is {s['fontSize']})")
    zoom = s["zoom"]
    s = ctrl_z()
    check(s["fontSize"] == 14, f"Ctrl+Z after the font size box undoes the size (is {s['fontSize']})")
    check(s["zoom"] == zoom, f"Ctrl+Z keeps the zoom ({zoom}% -> {s['zoom']}%)")
    s = call("step", "pages")
    check(s["pages"] == ["Page 1:2"], f"page deleted ({s['pages']})")
    check("Ctrl+Z" in s["status"], f"status explains undo ({s['status']!r})")
    s = ctrl_z()
    check(s["pages"] == ["Page 1:2", "Notes:1"], f"Ctrl+Z brings the deleted page back with its box ({s['pages']})")
    s = ctrl_z()
    check(s["pages"] == ["Page 1:2", "Notes:0"], f"next Ctrl+Z undoes the box on Notes ({s['pages']}, page {s['page']})")
    QTest.keyClick(win, Qt.Key_Z, Qt.ControlModifier | Qt.ShiftModifier)
    QTest.qWait(50)
    s = call("state")
    check(s["pages"] == ["Page 1:2", "Notes:1"], f"Ctrl+Shift+Z redoes it ({s['pages']})")
    print("PASS" if not failures else f"FAIL {len(failures)}")
    app.exit(1 if failures else 0)

QTimer.singleShot(300, run)
sys.exit(app.exec())
