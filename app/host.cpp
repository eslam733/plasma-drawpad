#include "host.h"
#include <QStandardPaths>
#include <QFile>
#include <QSaveFile>
#include <QDir>
#include <QGuiApplication>
#include <QClipboard>
#include <QUrl>
#include <QImage>
#include <QJSEngine>

HostApp::HostApp(QObject* parent) : QObject(parent) {
    mkdir(dataDir() + "/drawpad/drawings");
    QString ctrl = dataDir() + "/drawpad/control";
    mkdir(ctrl);
    m_watcher.addPath(ctrl);
    connect(&m_watcher, &QFileSystemWatcher::directoryChanged, this, &HostApp::controlDirChanged);
}

QString HostApp::dataDir() const {
    return QStandardPaths::writableLocation(QStandardPaths::AppDataLocation);
}

QString HostApp::picturesDir() const {
    return QStandardPaths::writableLocation(QStandardPaths::PicturesLocation);
}

QString HostApp::documentsDir() const {
    return QStandardPaths::writableLocation(QStandardPaths::DocumentsLocation);
}

void HostApp::readFile(const QString& path, QJSValue cb) {
    QFile file(path);
    if (file.open(QIODevice::ReadOnly | QIODevice::Text)) {
        cb.call(QJSValueList() << QString::fromUtf8(file.readAll()));
    } else {
        cb.call(QJSValueList() << QJSValue(QJSValue::NullValue));
    }
}

void HostApp::writeFile(const QString& path, const QString& text, QJSValue cb) {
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
    QJSValue array = cb.engine()->newArray(files.size());
    for (int i = 0; i < files.size(); ++i) {
        array.setProperty(i, files[i]);
    }
    cb.call(QJSValueList() << array);
}

void HostApp::removeFile(const QString& path) {
    QFile::remove(path);
}

void HostApp::mkdir(const QString& path) {
    QDir().mkpath(path);
}

void HostApp::copyText(const QString& text) {
    QGuiApplication::clipboard()->setText(text);
}

void HostApp::readClipboardText(QJSValue cb) {
    cb.call(QJSValueList() << QGuiApplication::clipboard()->text());
}

void HostApp::copyImage(const QVariant& imageOrUrl) {
    if (imageOrUrl.canConvert<QImage>()) {
        QGuiApplication::clipboard()->setImage(imageOrUrl.value<QImage>());
    } else if (imageOrUrl.type() == QVariant::String) {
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
