#include "host.h"
#include <QStandardPaths>
#include <QFile>
#include <QSaveFile>
#include <QDir>
#include <QFileInfo>
#include <QGuiApplication>
#include <QClipboard>
#include <QUrl>
#include <QImage>
#include <QJSEngine>

HostApp::HostApp(QJSEngine* engine, QObject* parent) : QObject(parent), m_engine(engine) {
    mkdir(dataDir() + "/drawpad/drawings");
    QString ctrl = dataDir() + "/drawpad/control";
    mkdir(ctrl);
    m_watcher.addPath(ctrl);
    connect(&m_watcher, &QFileSystemWatcher::directoryChanged, this, &HostApp::controlDirChanged);
}

// $XDG_DATA_HOME, shared with the Plasma widget, the GNOME extension and the MCP server.
QString HostApp::dataDir() const {
    return QStandardPaths::writableLocation(QStandardPaths::GenericDataLocation);
}

QString HostApp::picturesDir() const {
    return QStandardPaths::writableLocation(QStandardPaths::PicturesLocation);
}

QString HostApp::documentsDir() const {
    return QStandardPaths::writableLocation(QStandardPaths::DocumentsLocation);
}

void HostApp::readFile(const QString& path, QJSValue cb) {
    QFile file(path);
    if (!cb.isCallable()) return;
    if (file.open(QIODevice::ReadOnly | QIODevice::Text)) {
        cb.call(QJSValueList() << QString::fromUtf8(file.readAll()));
    } else {
        cb.call(QJSValueList() << QString());
    }
}

void HostApp::writeFile(const QString& path, const QString& text, QJSValue cb, QJSValue expected) {
    if (expected.isString()) {
        const QByteArray want = expected.toString().toUtf8();
        QFile current(path);
        bool unchanged = want.isEmpty() ? !current.exists() : (current.open(QIODevice::ReadOnly) && current.readAll() == want);
        if (!unchanged) {
            if (cb.isCallable()) cb.call(QJSValueList() << false << QStringLiteral("changed"));
            return;
        }
    }
    QDir().mkpath(QFileInfo(path).absolutePath());
    QSaveFile file(path);
    if (file.open(QIODevice::WriteOnly | QIODevice::Text)) {
        file.write(text.toUtf8());
        bool ok = file.commit();
        if (cb.isCallable()) cb.call(QJSValueList() << ok);
    } else {
        if (cb.isCallable()) cb.call(QJSValueList() << false);
    }
}

void HostApp::listDir(const QString& path, QJSValue cb) {
    QDir dir(path);
    QStringList files = dir.entryList(QDir::Files);
    if (cb.isCallable())
        cb.call(QJSValueList() << m_engine->toScriptValue(files));
}

void HostApp::removeFile(const QString& path, QJSValue cb) {
    bool ok = QFile::remove(path);
    if (cb.isCallable()) cb.call(QJSValueList() << ok);
}

void HostApp::mkdir(const QString& path, QJSValue cb) {
    bool ok = QDir().mkpath(path);
    if (cb.isCallable()) cb.call(QJSValueList() << ok);
}

void HostApp::copyText(const QString& text) {
    QGuiApplication::clipboard()->setText(text);
}

void HostApp::readClipboardText(QJSValue cb) {
    if (cb.isCallable()) cb.call(QJSValueList() << QGuiApplication::clipboard()->text());
}

// Takes ItemGrabResult.image (a QImage) or a data:image URL.
void HostApp::copyImage(const QVariant& imageOrUrl) {
    if (imageOrUrl.metaType().id() == QMetaType::QImage) {
        QGuiApplication::clipboard()->setImage(imageOrUrl.value<QImage>());
    } else if (imageOrUrl.metaType().id() == QMetaType::QString) {
        QString str = imageOrUrl.toString();
        if (str.startsWith("data:image")) {
            int idx = str.indexOf(",");
            if (idx > 0) {
                QByteArray b64 = str.mid(idx + 1).toUtf8();
                QImage img;
                img.loadFromData(QByteArray::fromBase64(b64));
                QGuiApplication::clipboard()->setImage(img);
            }
        }
    }
}
