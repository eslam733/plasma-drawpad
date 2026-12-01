import QtQuick 2.15
import "../../shared/core/index.mjs" as Core

// Loads the shared core in the QML engine and drives it a little, so syntax the
// Qt 5.15 engine cannot parse shows up here. Run with a Qt 5 qmlscene (see README).
Item {
    Component.onCompleted: {
        var ed = new Core.Editor({ measure: function (t, s) { return String(t).length * s * 0.55; }, onChange: function () {} });
        ed.setViewport(800, 600);
        ed.command('applyTemplate', 'microservices');
        ed.command('zoomFit');
        var ops = ed.render({ ink: [0, 0, 0, 1], paper: [1, 1, 1, 1], accent: [0, 0, 1, 1] }, { grid: true });
        var svg = ed.command('exportSVG', {});
        var mermaid = ed.command('importMermaid', 'flowchart LR\n a[A] --> b[(B)]');
        console.log('QT5 CORE OK', Core.CATALOG.length, 'shapes', ops.length, 'ops', svg.length, 'svg chars', JSON.stringify(mermaid));
        Qt.quit();
    }
}
