#pragma once
#include <QObject>
#include <QString>
#include <QStringList>
#include <QVariant>
#include <QJSValue>
#include <QFileSystemWatcher>

class QJSEngine;

class HostApp : public QObject {
    Q_OBJECT
    Q_PROPERTY(QString dataDir READ dataDir CONSTANT)
    Q_PROPERTY(QString picturesDir READ picturesDir CONSTANT)
    Q_PROPERTY(QString documentsDir READ documentsDir CONSTANT)

public:
    explicit HostApp(QJSEngine* engine, QObject* parent = nullptr);

    QString dataDir() const;
    QString picturesDir() const;
    QString documentsDir() const;

    Q_INVOKABLE void readFile(const QString& path, QJSValue cb);
    // With 'expected' (a string) the file is replaced only if it still holds exactly that
    // ("" = must not exist); otherwise cb gets (false, "changed").
    Q_INVOKABLE void writeFile(const QString& path, const QString& text, QJSValue cb, QJSValue expected = QJSValue());
    Q_INVOKABLE void listDir(const QString& path, QJSValue cb);
    Q_INVOKABLE void removeFile(const QString& path, QJSValue cb = QJSValue());
    Q_INVOKABLE void mkdir(const QString& path, QJSValue cb = QJSValue());

    Q_INVOKABLE void copyText(const QString& text);
    Q_INVOKABLE void readClipboardText(QJSValue cb);
    Q_INVOKABLE void copyImage(const QVariant& imageOrUrl);

signals:
    void controlDirChanged();

private:
    QJSEngine* m_engine;
    QFileSystemWatcher m_watcher;
};
