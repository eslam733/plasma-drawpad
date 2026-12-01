cmake_minimum_required(VERSION 3.21)
project(drawpad VERSION 2.0 LANGUAGES CXX)

set(APP_ID io.github.eslam733.plasma-drawpad)

find_package(Qt6 6.5 REQUIRED COMPONENTS Core Gui Qml Quick QuickControls2)
qt_standard_project_setup(REQUIRES 6.5)
include(GNUInstallDirs)

qt_add_executable(drawpad app/main.cpp app/host.cpp)

file(GLOB QML_FILES shared/qml/*.qml)
file(GLOB CORE_FILES shared/core/*.mjs)

foreach(qml ${QML_FILES})
    get_filename_component(name ${qml} NAME)
    set_source_files_properties(${qml} PROPERTIES QT_RESOURCE_ALIAS "qml/${name}")
endforeach()

foreach(mjs ${CORE_FILES})
    get_filename_component(name ${mjs} NAME)
    set_source_files_properties(${mjs} PROPERTIES QT_RESOURCE_ALIAS "core/${name}")
endforeach()

set_source_files_properties(app/Main.qml PROPERTIES QT_RESOURCE_ALIAS "Main.qml")

qt_add_qml_module(drawpad
    URI DrawPad
    QML_FILES app/Main.qml ${QML_FILES}
    RESOURCES ${CORE_FILES}
)
target_compile_definitions(drawpad PRIVATE APP_ID="${APP_ID}")
target_link_libraries(drawpad PRIVATE Qt6::Core Qt6::Gui Qt6::Qml Qt6::Quick Qt6::QuickControls2)

install(TARGETS drawpad RUNTIME DESTINATION ${CMAKE_INSTALL_BINDIR})
install(FILES flatpak/${APP_ID}.desktop DESTINATION ${CMAKE_INSTALL_DATADIR}/applications)
install(FILES flatpak/${APP_ID}.metainfo.xml DESTINATION ${CMAKE_INSTALL_DATADIR}/metainfo)
install(FILES icons/io.github.eslam733.drawpad.svg DESTINATION ${CMAKE_INSTALL_DATADIR}/icons/hicolor/scalable/apps RENAME ${APP_ID}.svg)
