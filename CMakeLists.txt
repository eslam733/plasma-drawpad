cmake_minimum_required(VERSION 3.21)
project(drawpad VERSION 1.1 LANGUAGES CXX)

# Standalone Draw Pad app (used for the Flatpak). The Plasma widgets are packaged by build.sh.
set(APP_ID io.github.eslam733.DrawPad)

find_package(Qt6 6.5 REQUIRED COMPONENTS Gui Quick QuickControls2)
qt_standard_project_setup(REQUIRES 6.5)
include(GNUInstallDirs)

qt_add_executable(drawpad app/main.cpp)
qt_add_qml_module(drawpad
    URI DrawPad
    QML_FILES app/Main.qml shared/DrawPad.qml shared/Glyph.qml
)
target_compile_definitions(drawpad PRIVATE APP_ID="${APP_ID}")
target_link_libraries(drawpad PRIVATE Qt6::Gui Qt6::Quick Qt6::QuickControls2)

install(TARGETS drawpad RUNTIME DESTINATION ${CMAKE_INSTALL_BINDIR})
install(FILES flatpak/${APP_ID}.desktop DESTINATION ${CMAKE_INSTALL_DATADIR}/applications)
install(FILES flatpak/${APP_ID}.metainfo.xml DESTINATION ${CMAKE_INSTALL_DATADIR}/metainfo)
install(FILES icons/io.github.eslam733.drawpad.svg DESTINATION ${CMAKE_INSTALL_DATADIR}/icons/hicolor/scalable/apps RENAME ${APP_ID}.svg)
