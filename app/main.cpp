#include <QGuiApplication>
#include <QIcon>
#include <QQmlApplicationEngine>
#include <QQuickStyle>
#include "host.h"

int main(int argc, char *argv[])
{
    QGuiApplication app(argc, argv);
    QGuiApplication::setOrganizationName(QStringLiteral("eslam733"));
    QGuiApplication::setApplicationName(QStringLiteral("drawpad"));
    QGuiApplication::setApplicationDisplayName(QStringLiteral("Draw Pad"));
    QGuiApplication::setApplicationVersion(QStringLiteral("2.0"));
    QGuiApplication::setDesktopFileName(QStringLiteral(APP_ID));
    QGuiApplication::setWindowIcon(QIcon::fromTheme(QStringLiteral(APP_ID)));

    if (qEnvironmentVariableIsEmpty("QT_QUICK_CONTROLS_STYLE"))
        QQuickStyle::setStyle(QStringLiteral("Fusion"));

    qmlRegisterSingletonType<HostApp>("DrawPad.Host", 1, 0, "HostApp", [](QQmlEngine*, QJSEngine* js) -> QObject* {
        return new HostApp(js);
    });

    QQmlApplicationEngine engine;
    QObject::connect(&engine, &QQmlApplicationEngine::objectCreationFailed, &app,
                     [] { QCoreApplication::exit(1); }, Qt::QueuedConnection);
    engine.loadFromModule("DrawPad", "Main");
    return app.exec();
}
