#include <QGuiApplication>
#include <QIcon>
#include <QQmlApplicationEngine>
#include <QQuickStyle>

int main(int argc, char *argv[])
{
    QGuiApplication app(argc, argv);
    QGuiApplication::setOrganizationName(QStringLiteral("eslam733"));
    QGuiApplication::setApplicationName(QStringLiteral("drawpad"));
    QGuiApplication::setApplicationDisplayName(QStringLiteral("Draw Pad"));
    QGuiApplication::setApplicationVersion(QStringLiteral("1.2"));
    QGuiApplication::setDesktopFileName(QStringLiteral(APP_ID));
    QGuiApplication::setWindowIcon(QIcon::fromTheme(QStringLiteral(APP_ID)));

    // Fusion follows the system light/dark preference on both GNOME and KDE.
    if (qEnvironmentVariableIsEmpty("QT_QUICK_CONTROLS_STYLE"))
        QQuickStyle::setStyle(QStringLiteral("Fusion"));

    QQmlApplicationEngine engine;
    QObject::connect(&engine, &QQmlApplicationEngine::objectCreationFailed, &app,
                     [] { QCoreApplication::exit(1); }, Qt::QueuedConnection);
    engine.loadFromModule("DrawPad", "Main");
    return app.exec();
}
