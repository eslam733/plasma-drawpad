// The Draw Pad UI for GNOME Shell: toolbars, canvas, pages, menus and dialogs around
// the shared editor core (core/*.mjs, the same code the Plasma widget and app run).
import Cairo from 'cairo';
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import PangoCairo from 'gi://PangoCairo';
import St from 'gi://St';

import * as Slider from 'resource:///org/gnome/shell/ui/slider.js';

import {CATALOG, Editor, SHORTCUTS, TEMPLATES, gridSpacing} from './core/index.mjs';
import {Glyph, ShapePreview, font, paintOps, rgba, vbox} from './widgets.js';

const ACCENT = [0.21, 0.52, 0.89, 1];
const SWATCHES = ['ink', '#e5484d', '#f76b15', '#d6a10b', '#30a46c', '#0090ff', '#8e4ec6', '#8b8d98'];
const EXTRA_COLORS = [
    '#000000',
    '#5f6368',
    '#ffffff',
    '#b42318',
    '#c2410c',
    '#a16207',
    '#15803d',
    '#0e7490',
    '#1d4ed8',
    '#6d28d9',
    '#be185d',
    '#fda4af',
    '#fdba74',
    '#fde68a',
    '#86efac',
    '#93c5fd',
];
const HEADS = ['none', 'arrow', 'open', 'triangle', 'diamond', 'circle'];
const FONT_SIZES = [12, 14, 18, 24, 32];
const TOOLS = [
    ['select', 'Select (V)'],
    ['hand', 'Pan (H, or hold Space)'],
    ['pen', 'Pen (P)'],
    ['line', 'Line (L)'],
    ['arrow', 'Arrow (A)'],
    ['text', 'Text (T)'],
    ['eraser', 'Eraser (E)'],
];
const SHAPE_TOOLS = [
    ['rect', 'Box (R)'],
    ['ellipse', 'Ellipse (O)'],
    ['diamond', 'Diamond (D)'],
    ['db', 'Database (B)'],
    ['note', 'Sticky note (N)'],
    ['frame', 'Frame (F)'],
];
const NAME_PATTERN = /^[A-Za-z0-9 _-]{1,64}$/;

function readBytes(path) {
    return new Promise(resolve => {
        Gio.File.new_for_path(path).load_contents_async(null, (file, res) => {
            try {
                const [, bytes] = file.load_contents_finish(res);
                resolve(bytes);
            } catch {
                resolve(null);
            }
        });
    });
}

async function readText(path) {
    const bytes = await readBytes(path);
    return bytes === null ? null : new TextDecoder().decode(bytes);
}

// Reads text plus the file's entity tag, which writeText() can use to replace the
// file only if it is still that version. Missing file: {text: null, etag: null}.
function readVersion(path) {
    return new Promise(resolve => {
        Gio.File.new_for_path(path).load_contents_async(null, (file, res) => {
            try {
                const [, bytes, etag] = file.load_contents_finish(res);
                resolve({text: new TextDecoder().decode(bytes), etag});
            } catch {
                resolve({text: null, etag: null});
            }
        });
    });
}

// Atomic (GIO writes a temporary file and renames it); creates the folder first.
// With an etag, GIO refuses to replace a file that changed since it was read: the
// promise then resolves to 'changed'. Otherwise it resolves to true or false.
function writeBytes(path, bytes, etag = null) {
    return new Promise(resolve => {
        const file = Gio.File.new_for_path(path);
        try {
            file.get_parent().make_directory_with_parents(null);
        } catch {
            // already there
        }
        file.replace_contents_bytes_async(
            new GLib.Bytes(bytes),
            etag,
            false,
            Gio.FileCreateFlags.REPLACE_DESTINATION,
            null,
            (f, res) => {
                try {
                    f.replace_contents_finish(res);
                    resolve(true);
                } catch (error) {
                    resolve(
                        error.matches(Gio.io_error_quark(), Gio.IOErrorEnum.WRONG_ETAG) ? 'changed' : false
                    );
                }
            }
        );
    });
}

function writeText(path, text, etag = null) {
    return writeBytes(path, new TextEncoder().encode(text), etag);
}

function removeFile(path) {
    return new Promise(resolve => {
        Gio.File.new_for_path(path).delete_async(GLib.PRIORITY_DEFAULT, null, (file, res) => {
            try {
                resolve(file.delete_finish(res));
            } catch {
                resolve(false);
            }
        });
    });
}

function listFiles(dir) {
    const names = [];
    try {
        const children = Gio.File.new_for_path(dir).enumerate_children(
            'standard::name',
            Gio.FileQueryInfoFlags.NONE,
            null
        );
        let info;
        while ((info = children.next_file(null))) names.push(info.get_name());
        children.close(null);
    } catch {
        // missing folder: no files
    }
    return names;
}

function timestamp() {
    return GLib.DateTime.new_now_local().format('%Y%m%d-%H%M%S');
}

export const DrawPad = GObject.registerClass(
    {
        Signals: {
            'show-requested': {},
            'hide-requested': {},
            'toggle-requested': {},
        },
    },
    class DrawPad extends St.BoxLayout {
        constructor(settings, size) {
            super({style_class: 'drawpad'});
            this.layout_manager.orientation = Clutter.Orientation.VERTICAL;
            this._settings = settings;
            this._size = size;
            this._timeouts = new Map();
            this._monitors = [];
            this._grab = null;
            this._disposed = false;
            this._dirty = false;
            this._loading = false;
            this._lastJson = '';
            this._reloadPending = false;
            this._controlBusy = false;
            this._shown = false;
            this._overlay = null;
            this._lastTab = {index: -1, time: 0};
            this._syncing = false;

            const dataDir = GLib.build_filenamev([GLib.get_user_data_dir(), 'drawpad']);
            this._drawingsDir = GLib.build_filenamev([dataDir, 'drawings']);
            this._controlDir = GLib.build_filenamev([dataDir, 'control']);
            this._statePath = GLib.build_filenamev([dataDir, 'state.json']);
            for (const dir of [this._drawingsDir, this._controlDir]) GLib.mkdir_with_parents(dir, 0o755);

            this._layout = Pango.Layout.new(PangoCairo.FontMap.get_default().create_context());
            this._editor = new Editor({
                measure: (text, fontSize, bold) => this._measure(text, fontSize, bold),
                onChange: kind => this._changed(kind),
            });
            this._editor.snapToGrid = settings.get_boolean('snap');

            this._buildUi();
            this._watch();
            this._openDrawing(this._name());
            this._heartbeat = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 5, () => {
                this._writeState();
                this._pollControl();
                return GLib.SOURCE_CONTINUE;
            });
            this.connect('destroy', () => this._dispose());
        }

        get editor() {
            return this._editor;
        }

        // Called by the extension when the panel menu opens or closes.
        setShown(shown) {
            this._shown = shown;
            if (shown) {
                this._sync();
                this.focusCanvas();
            } else this.finishEditing();
            this._later('state', 100, () => this._writeState());
        }

        // Escape is caught by the panel menu before it reaches the pad (see extension.js).
        // Returns true when the pad used it: closing a panel or dialog, cancelling a label
        // edit, or clearing the selection. Otherwise the menu closes as usual.
        handleEscape() {
            if (this._closeOverlay()) return true;
            if (this._editor.editing) {
                this._cancelText();
                return true;
            }
            if (this._editor.selection.length > 0 || this._grab) return this._editor.key('escape', {});
            return false;
        }

        focusCanvas() {
            this._canvas.grab_key_focus();
        }

        finishEditing() {
            this._commitText();
            this._endGrab();
            if (this._dirty) this._saveNow();
        }

        // ---- timers: every source is tracked so disable() never leaves one behind

        _later(name, ms, callback) {
            this._cancel(name);
            const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
                this._timeouts.delete(name);
                callback();
                return GLib.SOURCE_REMOVE;
            });
            this._timeouts.set(name, id);
        }

        _cancel(name) {
            const id = this._timeouts.get(name);
            if (id) GLib.source_remove(id);
            this._timeouts.delete(name);
        }

        // ---- building the UI

        _buildUi() {
            this._hint = '';
            this.add_child(this._buildTopBar());
            this.add_child(this._buildStyleBar());
            this.add_child(this._buildFrame());
            this.add_child(this._buildBottomBar());
            this._sync();
        }

        _iconButton(kind, tip, callback, styleClass = 'drawpad-icon') {
            const glyph = new Glyph(kind);
            const button = new St.Button({
                style_class: styleClass,
                child: glyph,
                can_focus: false,
                accessible_name: tip,
            });
            button.glyph = glyph;
            button.tip = tip;
            button.connect('clicked', () => {
                callback();
                if (!this._overlay) this.focusCanvas();
            });
            button.connect('notify::hover', () => this._setHint(button.hover ? button.tip : ''));
            return button;
        }

        _textButton(label, tip, callback, styleClass = 'drawpad-text-button') {
            const button = new St.Button({
                label,
                style_class: styleClass,
                can_focus: false,
                accessible_name: tip,
            });
            button.tip = tip;
            button.connect('clicked', () => {
                callback();
                if (!this._overlay) this.focusCanvas();
            });
            button.connect('notify::hover', () => this._setHint(button.hover ? button.tip : ''));
            return button;
        }

        _separator() {
            return new St.Widget({style_class: 'drawpad-separator', y_align: Clutter.ActorAlign.CENTER});
        }

        _setEnabled(button, enabled) {
            button.reactive = enabled;
            if (enabled) button.remove_style_pseudo_class('insensitive');
            else button.add_style_pseudo_class('insensitive');
        }

        _buildTopBar() {
            const bar = new St.BoxLayout({style_class: 'drawpad-bar'});
            this._toolButtons = new Map();
            const addTools = list => {
                for (const [tool, tip] of list) {
                    const button = this._iconButton(tool, tip, () => this._run('setTool', tool));
                    this._toolButtons.set(tool, button);
                    bar.add_child(button);
                }
            };
            addTools(TOOLS);
            bar.add_child(this._separator());
            addTools(SHAPE_TOOLS);
            this._shapesButton = this._iconButton('shapes', 'More shapes', () =>
                this._toggleOverlay('library')
            );
            bar.add_child(this._shapesButton);
            bar.add_child(this._separator());
            this._undoButton = this._iconButton('undo', 'Undo (Ctrl+Z)', () => this._run('undo'));
            this._redoButton = this._iconButton('redo', 'Redo (Ctrl+Shift+Z)', () => this._run('redo'));
            bar.add_child(this._undoButton);
            bar.add_child(this._redoButton);
            bar.add_child(new St.Widget({x_expand: true}));
            bar.add_child(this._iconButton('minus', 'Zoom out (Ctrl+-)', () => this._run('zoomOut')));
            this._zoomButton = this._textButton('100%', 'Actual size (Ctrl+0)', () => this._run('zoomReset'));
            this._zoomButton.add_style_class_name('drawpad-zoom');
            bar.add_child(this._zoomButton);
            bar.add_child(this._iconButton('plus', 'Zoom in (Ctrl+=)', () => this._run('zoomIn')));
            bar.add_child(this._iconButton('fit', 'Fit to content (Ctrl+1)', () => this._run('zoomFit')));
            this._menuButton = this._iconButton('menu', 'Menu', () => this._toggleOverlay('menu'));
            bar.add_child(this._menuButton);
            return bar;
        }

        _buildStyleBar() {
            const bar = new St.BoxLayout({style_class: 'drawpad-bar'});
            this._styleRow = bar;
            this._swatches = [];
            for (const color of SWATCHES) {
                const swatch = new St.Button({
                    style_class: 'drawpad-swatch',
                    can_focus: false,
                    accessible_name: color,
                });
                swatch.swatchColor = color;
                swatch.tip = color === 'ink' ? 'Ink (follows the paper)' : color;
                swatch.connect('clicked', () => {
                    this._setStyle({stroke: color});
                    this.focusCanvas();
                });
                swatch.connect('notify::hover', () => this._setHint(swatch.hover ? swatch.tip : ''));
                this._swatches.push(swatch);
                bar.add_child(swatch);
            }
            this._customColor = this._iconButton('color', 'Custom colour', () =>
                this._toggleOverlay('colors')
            );
            bar.add_child(this._customColor);
            bar.add_child(this._separator());

            this._styleButtons = [];
            const addChoice = (key, value, glyph, tip, width) => {
                const button = this._iconButton(glyph, tip, () => this._setStyle({[key]: value}));
                if (width) button.glyph.lineWidth = width;
                this._styleButtons.push({button, key, value});
                bar.add_child(button);
            };
            addChoice('fill', 'none', 'fill-none', 'No fill');
            addChoice('fill', 'tint', 'fill-tint', 'Tinted fill');
            addChoice('fill', 'solid', 'fill-solid', 'Solid fill');
            bar.add_child(this._separator());
            for (const width of [1.5, 2.5, 4])
                addChoice('width', width, 'width', `Line width ${width}`, width);
            addChoice('dash', 'solid', 'solid', 'Solid line');
            addChoice('dash', 'dashed', 'dashed', 'Dashed line');
            addChoice('dash', 'dotted', 'dotted', 'Dotted line');
            this._sketchyButton = this._iconButton('sketchy', 'Hand-drawn look', () =>
                this._setStyle({sketchy: !this._currentStyle().sketchy})
            );
            bar.add_child(this._sketchyButton);

            this._opacity = new Slider.Slider(1);
            this._opacity.add_style_class_name('drawpad-opacity');
            this._opacity.set({width: 90, x_expand: false, y_align: Clutter.ActorAlign.CENTER});
            this._opacity.accessible_name = 'Opacity';
            this._opacity.connect('notify::value', () => {
                if (!this._syncing)
                    this._setStyle({opacity: Math.max(0.1, Math.round(this._opacity.value * 20) / 20)});
            });
            this._opacity.connect('notify::hover', () => this._setHint(this._opacity.hover ? 'Opacity' : ''));
            bar.add_child(this._opacity);
            bar.add_child(this._separator());

            this._fontButton = this._textButton('14', 'Text size (click for the next size)', () => {
                const current = this._currentStyle().fontSize || 14;
                const next = FONT_SIZES[(FONT_SIZES.indexOf(current) + 1) % FONT_SIZES.length];
                this._setStyle({fontSize: next});
            });
            bar.add_child(this._fontButton);
            this._boldButton = this._iconButton('bold', 'Bold', () =>
                this._setStyle({bold: !this._currentStyle().bold})
            );
            bar.add_child(this._boldButton);
            for (const [align, glyph, tip] of [
                ['left', 'text-left', 'Align text left'],
                ['center', 'text-center', 'Center text'],
                ['right', 'text-right', 'Align text right'],
            ])
                addChoice('align', align, glyph, tip);

            this._connectorBox = new St.BoxLayout({style_class: 'drawpad-bar'});
            this._connectorBox.add_child(this._separator());
            this._routeButtons = [];
            for (const [route, glyph, tip] of [
                ['straight', 'route-straight', 'Straight connector'],
                ['elbow', 'route-elbow', 'Elbow connector'],
                ['curved', 'route-curved', 'Curved connector'],
            ]) {
                const button = this._iconButton(glyph, tip, () => this._setConnector({route}));
                this._routeButtons.push({button, route});
                this._connectorBox.add_child(button);
            }
            this._startHead = this._textButton('', 'Start arrowhead (click to change)', () =>
                this._setConnector({startHead: this._nextHead(this._connectorValue('startHead'))})
            );
            this._endHead = this._textButton('', 'End arrowhead (click to change)', () =>
                this._setConnector({endHead: this._nextHead(this._connectorValue('endHead'))})
            );
            this._connectorBox.add_child(this._startHead);
            this._connectorBox.add_child(this._endHead);
            bar.add_child(this._connectorBox);
            // the connector options move to a second row when they would widen the popup
            this._styleBars = vbox({style_class: 'drawpad-bar'});
            this._styleBars.add_child(bar);
            return this._styleBars;
        }

        _buildFrame() {
            this._frame = new St.Widget({
                layout_manager: new Clutter.FixedLayout(),
                style_class: 'drawpad-frame',
                width: this._size.width,
                height: this._size.height,
            });
            this._canvas = new St.DrawingArea({
                width: this._size.width,
                height: this._size.height,
                reactive: true,
                can_focus: true,
                style_class: 'drawpad-canvas',
            });
            this._canvas.connect('repaint', () => this._paint());
            this._canvas.connect('button-press-event', (actor, event) => this._press(event));
            this._canvas.connect('motion-event', (actor, event) => this._motion(event));
            this._canvas.connect('button-release-event', (actor, event) => this._release(event));
            this._canvas.connect('scroll-event', (actor, event) => this._scroll(event));
            this._canvas.connect('key-press-event', (actor, event) => this._keyPress(event));
            this._canvas.connect('key-release-event', (actor, event) => this._keyRelease(event));
            this._canvas.connect('style-changed', () => this._themeChanged());
            this._editor.setViewport(this._size.width, this._size.height);
            this._frame.add_child(this._canvas);

            this._emptyHint = new St.Label({
                style_class: 'drawpad-empty-hint',
                text: 'Drag to draw a box · B for a database · A for an arrow\nDouble-click a shape to label it · Menu for templates and Mermaid',
            });
            this._emptyHint.clutter_text.line_alignment = Pango.Alignment.CENTER;
            this._frame.add_child(this._emptyHint);

            this._entry = new St.Entry({style_class: 'drawpad-entry', visible: false});
            const text = this._entry.clutter_text;
            text.single_line_mode = false;
            // Enter commits through 'activate', which ClutterText emits after the input method
            // has delivered the letters typed before it; a key-press handler would see Enter
            // first and commit without them. Shift+Enter is not bound, so it inserts a newline.
            text.activatable = true;
            text.line_wrap = true;
            text.connect('activate', () => this._commitText());
            text.connect('key-press-event', (actor, event) => {
                if (event.get_key_symbol() === Clutter.KEY_Escape) {
                    this._cancelText();
                    return Clutter.EVENT_STOP;
                }
                return Clutter.EVENT_PROPAGATE;
            });
            this._frame.add_child(this._entry);

            this._selectionBar = this._buildSelectionBar();
            this._frame.add_child(this._selectionBar);
            return this._frame;
        }

        _buildSelectionBar() {
            const bar = new St.BoxLayout({style_class: 'drawpad-bar drawpad-floating', visible: false});
            this._alignButtons = [];
            for (const [glyph, how, tip] of [
                ['align-left', 'left', 'Align left edges'],
                ['align-hcenter', 'hcenter', 'Align centres horizontally'],
                ['align-right', 'right', 'Align right edges'],
                ['align-top', 'top', 'Align top edges'],
                ['align-vcenter', 'vcenter', 'Align centres vertically'],
                ['align-bottom', 'bottom', 'Align bottom edges'],
            ]) {
                const button = this._iconButton(glyph, tip, () => this._run('align', how));
                this._alignButtons.push(button);
                bar.add_child(button);
            }
            this._distributeButtons = [
                this._iconButton('dist-h', 'Distribute horizontally', () => this._run('distribute', 'h')),
                this._iconButton('dist-v', 'Distribute vertically', () => this._run('distribute', 'v')),
            ];
            for (const button of this._distributeButtons) bar.add_child(button);
            bar.add_child(this._separator());
            for (const [glyph, command, arg, tip] of [
                ['group', 'group', undefined, 'Group (Ctrl+G)'],
                ['ungroup', 'ungroup', undefined, 'Ungroup (Ctrl+Shift+G)'],
                ['front', 'front', undefined, 'Bring to front (Ctrl+Shift+])'],
                ['back', 'back', undefined, 'Send to back (Ctrl+Shift+[)'],
            ])
                bar.add_child(this._iconButton(glyph, tip, () => this._run(command, arg)));
            this._lockButton = this._iconButton('lock', 'Lock (Ctrl+L)', () =>
                this._run(this._anyLocked() ? 'unlock' : 'lock')
            );
            bar.add_child(this._lockButton);
            bar.add_child(this._iconButton('rot-left', 'Rotate 15° left', () => this._run('rotate', -15)));
            bar.add_child(this._iconButton('rot-right', 'Rotate 15° right', () => this._run('rotate', 15)));
            bar.add_child(this._iconButton('duplicate', 'Duplicate (Ctrl+D)', () => this._run('duplicate')));
            bar.add_child(this._iconButton('clear', 'Delete (Del)', () => this._run('delete')));
            this._selectionCount = new St.Label({
                style_class: 'drawpad-dim',
                y_align: Clutter.ActorAlign.CENTER,
            });
            bar.add_child(this._selectionCount);
            return bar;
        }

        _buildBottomBar() {
            const bar = new St.BoxLayout({style_class: 'drawpad-bar'});
            this._tabs = new St.BoxLayout({style_class: 'drawpad-tabs'});
            bar.add_child(this._tabs);
            bar.add_child(
                this._iconButton('plus', 'Add page', () =>
                    this._run('addPage', `Page ${this._editor.doc.pages.length + 1}`)
                )
            );
            bar.add_child(new St.Widget({x_expand: true}));
            this._status = new St.Label({style_class: 'drawpad-status', y_align: Clutter.ActorAlign.CENTER});
            bar.add_child(this._status);
            return bar;
        }

        // Rebuilt only when pages are added, removed or renamed, never from a tab's own
        // click (switching pages just moves the checked state).
        _rebuildTabs() {
            const pages = this._editor.doc.pages;
            const names = pages.map(p => p.name).join('\n');
            if (names === this._tabsKey) {
                this._tabs.get_children().forEach((tab, i) => (tab.checked = i === this._editor.pageIndex));
                return;
            }
            this._tabsKey = names;
            this._tabs.destroy_all_children();
            pages.forEach((page, index) => {
                const content = new St.BoxLayout({style_class: 'drawpad-tab-content'});
                content.add_child(new St.Label({text: page.name, y_align: Clutter.ActorAlign.CENTER}));
                if (pages.length > 1) {
                    // × deletes the page; Ctrl+Z brings it back
                    const close = new St.Button({
                        child: new Glyph('close', 12),
                        style_class: 'drawpad-tab-close',
                        can_focus: false,
                        accessible_name: `Delete page ${page.name}`,
                    });
                    close.connect('clicked', () => {
                        this._deletePage(index);
                        this.focusCanvas();
                    });
                    close.connect('notify::hover', () =>
                        this._setHint(close.hover ? 'Delete page (Ctrl+Z brings it back)' : '')
                    );
                    content.add_child(close);
                }
                const tab = new St.Button({
                    child: content,
                    style_class: 'drawpad-tab',
                    can_focus: false,
                    button_mask: St.ButtonMask.ONE | St.ButtonMask.THREE,
                });
                tab.checked = index === this._editor.pageIndex;
                tab.connect('clicked', (button, mouseButton) => {
                    if (mouseButton === Clutter.BUTTON_SECONDARY) {
                        this._openOverlay('page', index);
                        return;
                    }
                    const now = GLib.get_monotonic_time() / 1000;
                    const double = this._lastTab.index === index && now - this._lastTab.time < 400;
                    this._lastTab = {index, time: now};
                    if (double)
                        this._askName('Rename page', page.name, name =>
                            this._run('renamePage', {index, name})
                        );
                    else {
                        this._run('switchPage', index);
                        this.focusCanvas();
                    }
                });
                tab.connect('notify::hover', () =>
                    this._setHint(tab.hover ? 'Double-click to rename, right-click for more' : '')
                );
                this._tabs.add_child(tab);
            });
        }

        // ---- overlays: menu, shape library, colours, page actions, dialogs, shortcuts

        _toggleOverlay(kind, arg) {
            if (this._overlay && this._overlay.kind === kind) this._closeOverlay();
            else this._openOverlay(kind, arg);
        }

        _openOverlay(kind, arg) {
            this._closeOverlay();
            this._commitText();
            let panel;
            if (kind === 'menu') panel = this._buildMenuPanel();
            else if (kind === 'library') panel = this._buildLibraryPanel();
            else if (kind === 'colors') panel = this._buildColorPanel();
            else if (kind === 'page') panel = this._buildPagePanel(arg);
            else if (kind === 'shortcuts') panel = this._buildShortcutsPanel();
            else if (kind === 'dialog') panel = arg;
            if (!panel) return;
            panel.add_style_class_name('drawpad-panel');
            panel.reactive = true;
            this._overlay = {kind, panel};
            this._frame.add_child(panel);
            this._placeOverlay();
            if (panel.focusTarget) panel.focusTarget.grab_key_focus();
            else this.focusCanvas();
        }

        _placeOverlay() {
            if (!this._overlay) return;
            const {kind, panel} = this._overlay;
            const [, width] = panel.get_preferred_width(-1);
            const [, height] = panel.get_preferred_height(width);
            const fw = this._size.width,
                fh = this._size.height;
            let x = (fw - width) / 2,
                y = (fh - height) / 2;
            if (kind === 'menu') (x = fw - width - 6), (y = 6);
            else if (kind === 'library' || kind === 'colors') (x = 6), (y = 6);
            else if (kind === 'page') (x = 6), (y = fh - height - 6);
            else if (kind === 'dialog') y = Math.max(6, fh / 3 - height / 2);
            panel.set_position(Math.max(0, Math.round(x)), Math.max(0, Math.round(y)));
        }

        _closeOverlay() {
            if (!this._overlay) return false;
            const {panel} = this._overlay;
            this._overlay = null;
            panel.destroy();
            this.focusCanvas();
            return true;
        }

        _heading(text) {
            return new St.Label({text, style_class: 'drawpad-heading'});
        }

        _menuItem(label, callback, {checked = false, enabled = true} = {}) {
            const button = new St.Button({
                child: new St.Label({
                    text: `${checked ? '✓ ' : '    '}${label}`,
                    x_align: Clutter.ActorAlign.START,
                    x_expand: true,
                }),
                style_class: 'drawpad-menu-item',
                can_focus: false,
                x_expand: true,
            });
            this._setEnabled(button, enabled);
            button.connect('clicked', () => {
                this._closeOverlay();
                callback();
            });
            return button;
        }

        _buildMenuPanel() {
            const panel = new St.BoxLayout({style_class: 'drawpad-menu'});
            const drawings = vbox({style_class: 'drawpad-menu-column'});
            drawings.add_child(this._heading('Drawings'));
            for (const name of this._listDrawings())
                drawings.add_child(
                    this._menuItem(name, () => this._openDrawing(name), {checked: name === this._name()})
                );
            drawings.add_child(
                this._menuItem('New drawing…', () =>
                    this._askName('New drawing', '', name => this._newDrawing(name))
                )
            );
            drawings.add_child(
                this._menuItem('Rename…', () =>
                    this._askName('Rename drawing', this._name(), name => this._renameDrawing(name))
                )
            );
            drawings.add_child(this._menuItem('Delete…', () => this._confirmDelete()));
            drawings.add_child(this._heading('Templates'));
            for (const template of TEMPLATES)
                drawings.add_child(this._menuItem(template.name, () => this._applyTemplate(template.id)));
            panel.add_child(drawings);

            const files = vbox({style_class: 'drawpad-menu-column'});
            files.add_child(this._heading('Import'));
            files.add_child(this._menuItem('Mermaid flowchart…', () => this._askMermaid()));
            files.add_child(this._heading('Export'));
            files.add_child(this._menuItem('PNG to Pictures (Ctrl+S)', () => this._exportPng(false)));
            files.add_child(
                this._menuItem('Selection as PNG', () => this._exportPng(true), {
                    enabled: this._editor.selection.length > 0,
                })
            );
            files.add_child(this._menuItem('SVG to Pictures (Ctrl+Shift+S)', () => this._exportSvg()));
            files.add_child(this._menuItem('Mermaid to Documents', () => this._exportMermaid()));
            files.add_child(this._heading('Copy'));
            files.add_child(this._menuItem('As PNG (Ctrl+Shift+C)', () => this._copyPng()));
            files.add_child(this._menuItem('As SVG', () => this._copySvg()));
            files.add_child(this._menuItem('As Mermaid', () => this._copyMermaid()));
            panel.add_child(files);

            const view = vbox({style_class: 'drawpad-menu-column'});
            view.add_child(this._heading('View'));
            view.add_child(
                this._menuItem('Show grid (G)', () => this._toggleGrid(), {
                    checked: this._settings.get_boolean('show-grid'),
                })
            );
            view.add_child(
                this._menuItem('Snap to grid', () => this._toggleSnap(), {checked: this._editor.snapToGrid})
            );
            view.add_child(this._heading('Paper'));
            const paper = this._settings.get_string('paper');
            for (const [mode, label] of [
                ['auto', 'Follow theme'],
                ['light', 'Light'],
                ['dark', 'Dark'],
            ])
                view.add_child(this._menuItem(label, () => this._setPaper(mode), {checked: paper === mode}));
            view.add_child(this._heading('Page'));
            view.add_child(
                this._menuItem('Add page', () =>
                    this._run('addPage', `Page ${this._editor.doc.pages.length + 1}`)
                )
            );
            view.add_child(
                this._menuItem('Rename page…', () =>
                    this._askName('Rename page', this._editor.page.name, name =>
                        this._run('renamePage', {index: this._editor.pageIndex, name})
                    )
                )
            );
            view.add_child(
                this._menuItem('Delete this page', () => this._deletePage(this._editor.pageIndex), {
                    enabled: this._editor.doc.pages.length > 1,
                })
            );
            view.add_child(
                this._menuItem('Clear this page', () => this._clearPage(), {
                    enabled: this._editor.page.shapes.length > 0,
                })
            );
            view.add_child(this._heading('Help'));
            view.add_child(this._menuItem('Keyboard shortcuts (?)', () => this._openOverlay('shortcuts')));
            panel.add_child(view);
            return panel;
        }

        _buildLibraryPanel() {
            const panel = vbox();
            panel.add_child(this._heading('Shapes'));
            let row = null;
            CATALOG.forEach((def, i) => {
                if (i % 6 === 0) {
                    row = new St.BoxLayout({style_class: 'drawpad-bar'});
                    panel.add_child(row);
                }
                const cell = vbox({style_class: 'drawpad-shape-cell'});
                cell.add_child(new ShapePreview(def));
                cell.add_child(
                    new St.Label({
                        text: def.name,
                        style_class: 'drawpad-shape-name',
                        x_align: Clutter.ActorAlign.CENTER,
                    })
                );
                const button = new St.Button({child: cell, style_class: 'drawpad-shape', can_focus: false});
                button.connect('clicked', () => {
                    this._run('setTool', def.type);
                    this._closeOverlay();
                });
                button.connect('notify::hover', () =>
                    this._setHint(button.hover ? `${def.name}${def.key ? ` (${def.key})` : ''}` : '')
                );
                row.add_child(button);
            });
            return panel;
        }

        _buildColorPanel() {
            const panel = vbox();
            panel.add_child(this._heading('Colour'));
            for (let r = 0; r < EXTRA_COLORS.length; r += 8) {
                const row = new St.BoxLayout({style_class: 'drawpad-bar'});
                for (const color of EXTRA_COLORS.slice(r, r + 8)) {
                    const swatch = new St.Button({
                        style_class: 'drawpad-swatch',
                        can_focus: false,
                        style: `background-color: ${color};`,
                    });
                    swatch.connect('clicked', () => {
                        this._setStyle({stroke: color});
                        this._closeOverlay();
                    });
                    row.add_child(swatch);
                }
                panel.add_child(row);
            }
            const row = new St.BoxLayout({style_class: 'drawpad-bar'});
            const current = this._currentStyle().stroke;
            const entry = new St.Entry({
                style_class: 'drawpad-dialog-entry',
                hint_text: '#rrggbb',
                text: current && current !== 'ink' ? current : '',
                can_focus: true,
                x_expand: true,
            });
            const apply = () => {
                const value = entry.text.trim();
                if (/^#[0-9a-fA-F]{6}$/.test(value)) {
                    this._setStyle({stroke: value.toLowerCase()});
                    this._closeOverlay();
                } else {
                    entry.add_style_pseudo_class('error');
                }
            };
            this._dialogKeys(entry, apply);
            row.add_child(entry);
            row.add_child(this._dialogButton('Use', apply, true));
            panel.add_child(row);
            panel.focusTarget = entry;
            return panel;
        }

        _buildPagePanel(index) {
            const pages = this._editor.doc.pages;
            const panel = vbox();
            panel.add_child(this._heading(pages[index] ? pages[index].name : 'Page'));
            panel.add_child(
                this._menuItem('Rename…', () =>
                    this._askName('Rename page', pages[index].name, name =>
                        this._run('renamePage', {index, name})
                    )
                )
            );
            panel.add_child(
                this._menuItem('Move left', () => this._run('movePage', {from: index, to: index - 1}), {
                    enabled: index > 0,
                })
            );
            panel.add_child(
                this._menuItem('Move right', () => this._run('movePage', {from: index, to: index + 1}), {
                    enabled: index < pages.length - 1,
                })
            );
            panel.add_child(
                this._menuItem('Delete page', () => this._deletePage(index), {
                    enabled: pages.length > 1,
                })
            );
            return panel;
        }

        _buildShortcutsPanel() {
            const panel = vbox();
            const header = new St.BoxLayout();
            header.add_child(
                new St.Label({text: 'Keyboard shortcuts', style_class: 'drawpad-title', x_expand: true})
            );
            header.add_child(this._iconButton('close', 'Close (Esc)', () => this._closeOverlay()));
            panel.add_child(header);
            const columns = new St.BoxLayout({style_class: 'drawpad-shortcut-columns'});
            const perColumn = Math.ceil(SHORTCUTS.length / 3);
            for (let c = 0; c < 3; c++) {
                const column = vbox({style_class: 'drawpad-menu-column'});
                for (const shortcut of SHORTCUTS.slice(c * perColumn, (c + 1) * perColumn)) {
                    const row = new St.BoxLayout();
                    row.add_child(new St.Label({text: shortcut.keys, style_class: 'drawpad-key'}));
                    row.add_child(new St.Label({text: shortcut.action, style_class: 'drawpad-dim'}));
                    column.add_child(row);
                }
                columns.add_child(column);
            }
            panel.add_child(columns);
            return panel;
        }

        _dialogButton(label, callback, primary = false) {
            const button = new St.Button({
                label,
                style_class: primary ? 'drawpad-dialog-button default' : 'drawpad-dialog-button',
                can_focus: true,
            });
            button.connect('clicked', callback);
            return button;
        }

        // Enter accepts through 'activate' (in order with the input method, see the label
        // editor); the multi-line Mermaid box uses Ctrl+Enter, deferred for the same reason.
        _dialogKeys(entry, accept) {
            const text = entry.clutter_text;
            if (!entry.multiline) text.connect('activate', () => accept());
            text.connect('key-press-event', (actor, event) => {
                const symbol = event.get_key_symbol();
                if (symbol === Clutter.KEY_Escape) {
                    this._closeOverlay();
                    return Clutter.EVENT_STOP;
                }
                const enter = symbol === Clutter.KEY_Return || symbol === Clutter.KEY_KP_Enter;
                if (enter && entry.multiline && event.get_state() & Clutter.ModifierType.CONTROL_MASK) {
                    this._later('accept', 80, accept);
                    return Clutter.EVENT_STOP;
                }
                entry.remove_style_pseudo_class('error');
                return Clutter.EVENT_PROPAGATE;
            });
        }

        _dialog(title, {text = '', hint = '', multiline = false, message = '', okLabel = 'OK', onAccept}) {
            const panel = vbox({style_class: 'drawpad-dialog'});
            panel.add_child(new St.Label({text: title, style_class: 'drawpad-title'}));
            let entry = null;
            if (message) {
                const label = new St.Label({text: message, style_class: 'drawpad-message'});
                label.clutter_text.line_wrap = true;
                panel.add_child(label);
            }
            const error = new St.Label({style_class: 'drawpad-error', visible: false});
            if (onAccept && message === '') {
                entry = new St.Entry({
                    style_class: multiline ? 'drawpad-dialog-entry multiline' : 'drawpad-dialog-entry',
                    text,
                    hint_text: hint,
                    can_focus: true,
                    x_expand: true,
                });
                entry.multiline = multiline;
                if (multiline) {
                    entry.clutter_text.single_line_mode = false;
                    entry.clutter_text.activatable = false;
                    entry.clutter_text.line_wrap = true;
                }
                panel.add_child(entry);
                panel.focusTarget = entry;
            }
            panel.add_child(error);
            const accept = () => {
                const problem = onAccept(entry ? entry.text : null);
                if (problem) {
                    error.text = problem;
                    error.show();
                    this._placeOverlay();
                } else if (this._overlay && this._overlay.panel === panel) {
                    this._closeOverlay();
                }
            };
            if (entry) this._dialogKeys(entry, accept);
            const buttons = new St.BoxLayout({
                style_class: 'drawpad-dialog-buttons',
                x_align: Clutter.ActorAlign.END,
            });
            buttons.add_child(this._dialogButton('Cancel', () => this._closeOverlay()));
            buttons.add_child(this._dialogButton(okLabel, accept, true));
            panel.add_child(buttons);
            this._openOverlay('dialog', panel);
            if (entry) entry.clutter_text.set_selection(0, -1);
        }

        _askName(title, current, done) {
            this._dialog(title, {
                text: current,
                hint: 'Name',
                onAccept: value => {
                    const name = (value || '').trim();
                    if (!NAME_PATTERN.test(name)) return 'Use letters, numbers, spaces, - and _ (up to 64).';
                    done(name);
                    return null;
                },
            });
        }

        _askMermaid() {
            this._dialog('Paste a Mermaid flowchart (Ctrl+Enter to import)', {
                hint: 'flowchart LR\n  web[Web app] --> api{{API}}\n  api --> db[(Database)]',
                multiline: true,
                okLabel: 'Import',
                onAccept: value => {
                    const result = this._editor.command('importMermaid', value || '');
                    if (!result || !result.ok || result.error)
                        return (result && result.error) || 'Nothing could be imported.';
                    this._editor.command('zoomFit');
                    return null;
                },
            });
        }

        _confirmDelete() {
            const name = this._name();
            this._dialog(`Delete “${name}”?`, {
                message: 'This removes its file and cannot be undone.',
                okLabel: 'Delete',
                onAccept: () => {
                    this._deleteDrawing();
                    return null;
                },
            });
        }

        // ---- reflecting editor state in the bars

        _selectedItems() {
            const ids = this._editor.selection;
            return this._editor.page.shapes.filter(item => ids.includes(item.id));
        }

        _currentStyle() {
            const items = this._selectedItems();
            return items.length === 1 ? items[0].style || {} : this._editor.style || {};
        }

        _selectedConnector() {
            return this._selectedItems().find(item => item.type === 'connector') || null;
        }

        _connectorValue(key) {
            const connector = this._selectedConnector();
            if (connector) return connector[key];
            const value = this._editor.style[key];
            if (value) return value;
            if (key === 'route') return 'straight';
            if (key === 'startHead') return 'none';
            return this._editor.tool === 'line' ? 'none' : 'arrow';
        }

        _nextHead(head) {
            return HEADS[(HEADS.indexOf(head) + 1) % HEADS.length];
        }

        _anyLocked() {
            return this._selectedItems().some(item => item.locked);
        }

        _setStyle(change) {
            this._run('setStyle', change);
        }

        _setConnector(change) {
            this._run('setConnector', change);
        }

        _sync() {
            const ed = this._editor;
            this._syncing = true;
            for (const [tool, button] of this._toolButtons) button.checked = tool === ed.tool;
            this._shapesButton.checked =
                !this._toolButtons.has(ed.tool) && CATALOG.some(def => def.type === ed.tool);
            this._setEnabled(this._undoButton, ed.history.canUndo);
            this._setEnabled(this._redoButton, ed.history.canRedo);
            this._zoomButton.label = `${Math.round(ed.page.view.zoom * 100)}%`;

            const style = this._currentStyle();
            const ink = this._theme().ink;
            for (const swatch of this._swatches) {
                const color =
                    swatch.swatchColor === 'ink'
                        ? `rgb(${Math.round(ink[0] * 255)}, ${Math.round(ink[1] * 255)}, ${Math.round(ink[2] * 255)})`
                        : swatch.swatchColor;
                swatch.set_style(`background-color: ${color};`);
                swatch.checked = (style.stroke || 'ink') === swatch.swatchColor;
            }
            this._customColor.checked = !!style.stroke && !SWATCHES.includes(style.stroke);
            for (const {button, key, value} of this._styleButtons) button.checked = style[key] === value;
            this._sketchyButton.checked = !!style.sketchy;
            this._boldButton.checked = !!style.bold;
            this._opacity.value = style.opacity === undefined ? 1 : style.opacity;
            this._fontButton.label = `${style.fontSize || 14}px`;

            const connectorMode = !!this._selectedConnector() || ed.tool === 'line' || ed.tool === 'arrow';
            this._connectorBox.visible = connectorMode;
            if (connectorMode && this.get_stage()) this._placeConnectorBox();
            if (connectorMode) {
                const route = this._connectorValue('route');
                for (const {button, route: r} of this._routeButtons) button.checked = r === route;
                this._startHead.label = `◂ ${this._connectorValue('startHead')}`;
                this._endHead.label = `${this._connectorValue('endHead')} ▸`;
            }

            // measuring needs the theme, which St only has once the pad is on the stage
            const onStage = !!this.get_stage();
            const count = ed.selection.length;
            this._selectionBar.visible = count > 0 && !this._entry.visible;
            if (this._selectionBar.visible && onStage) {
                for (const button of this._alignButtons) this._setEnabled(button, count >= 2);
                for (const button of this._distributeButtons) this._setEnabled(button, count >= 3);
                const locked = this._anyLocked();
                this._lockButton.glyph.kind = locked ? 'unlock' : 'lock';
                this._lockButton.tip = locked ? 'Unlock (Ctrl+L)' : 'Lock (Ctrl+L)';
                this._selectionCount.text = `${count} selected`;
                const [, width] = this._selectionBar.get_preferred_width(-1);
                const [, height] = this._selectionBar.get_preferred_height(width);
                this._selectionBar.set_position(
                    Math.round((this._size.width - width) / 2),
                    Math.round(this._size.height - height - 8)
                );
            }

            const empty = ed.page.shapes.length === 0 && !this._entry.visible;
            this._emptyHint.visible = empty;
            if (empty && onStage) {
                const [, width] = this._emptyHint.get_preferred_width(-1);
                const [, height] = this._emptyHint.get_preferred_height(width);
                this._emptyHint.set_position(
                    Math.round((this._size.width - width) / 2),
                    Math.round((this._size.height - height) / 2)
                );
            }
            this._rebuildTabs();
            this._syncing = false;
        }

        // Measured in place (St needs widgets on the stage to measure them), then moved
        // only when the row it belongs in changes.
        _placeConnectorBox() {
            const box = this._connectorBox;
            const parent = box.get_parent();
            const [, boxWidth] = box.get_preferred_width(-1);
            let [, rowWidth] = this._styleRow.get_preferred_width(-1);
            if (parent === this._styleRow) rowWidth -= boxWidth;
            const target = rowWidth + boxWidth <= this._size.width ? this._styleRow : this._styleBars;
            if (target === parent) return;
            parent.remove_child(box);
            target.add_child(box);
        }

        // Deleting and clearing are undoable, so they say so instead of asking first.
        _deletePage(index) {
            const pages = this._editor.doc.pages;
            if (pages.length < 2 || !pages[index]) return;
            const name = pages[index].name;
            this._run('deletePage', index);
            this._flash(`Deleted page “${name}” · Ctrl+Z brings it back`);
        }

        _clearPage() {
            if (this._editor.page.shapes.length === 0) return;
            this._run('clear');
            this._flash(`Cleared “${this._editor.page.name}” · Ctrl+Z brings it back`);
        }

        _setHint(text) {
            this._hint = text;
            this._showStatus();
        }

        _flash(text) {
            this._message = text;
            this._showStatus();
            this._later('status', 4000, () => {
                this._message = '';
                this._showStatus();
            });
        }

        _showStatus() {
            this._status.text = this._hint || this._message || '';
        }

        // ---- canvas painting and theme

        _themeChanged() {
            this._canvas.queue_repaint();
            if (this._toolButtons) this._sync();
        }

        // 'auto' follows the shell theme: ink is the text colour, paper is dark or light to match.
        _theme() {
            const paper = this._settings.get_string('paper');
            if (paper === 'light') return {ink: [0.14, 0.15, 0.16, 1], paper: [1, 1, 1, 1], accent: ACCENT};
            if (paper === 'dark')
                return {ink: [0.95, 0.95, 0.95, 1], paper: [0.12, 0.12, 0.13, 1], accent: ACCENT};
            // peek: _sync() also runs before the pad is on the stage and styled
            const node = this._canvas.peek_theme_node();
            const fg = node ? rgba(node.get_foreground_color()) : [0.95, 0.95, 0.95, 1];
            const light = 0.299 * fg[0] + 0.587 * fg[1] + 0.114 * fg[2] > 0.5;
            return {
                ink: [fg[0], fg[1], fg[2], 1],
                paper: light ? [0.12, 0.12, 0.13, 1] : [1, 1, 1, 1],
                accent: ACCENT,
            };
        }

        _measure(text, fontSize, bold = false) {
            this._layout.set_font_description(font(fontSize, bold));
            this._layout.set_text(text || '', -1);
            return this._layout.get_pixel_size()[0];
        }

        _paint() {
            const cr = this._canvas.get_context();
            const theme = this._theme();
            cr.setSourceRGBA(...theme.paper);
            cr.paint();
            const view = this._editor.page.view;
            if (this._settings.get_boolean('show-grid')) this._paintGrid(cr, view, theme);
            cr.scale(view.zoom, view.zoom);
            cr.translate(-view.x, -view.y);
            paintOps(cr, this._editor.render(theme, {grid: false}));
            cr.$dispose();
        }

        // One rectangle per dot in screen pixels: far fewer calls than the core's grid path.
        _paintGrid(cr, view, theme) {
            const cell = gridSpacing(this._editor.gridSize, view.zoom) * view.zoom;
            const dot = cell >= 24 ? 2 : 1.5;
            const startX = (((-view.x * view.zoom) % cell) + cell) % cell;
            const startY = (((-view.y * view.zoom) % cell) + cell) % cell;
            for (let x = startX; x < this._size.width; x += cell) {
                for (let y = startY; y < this._size.height; y += cell)
                    cr.rectangle(Math.round(x) - dot / 2, Math.round(y) - dot / 2, dot, dot);
            }
            cr.setSourceRGBA(theme.ink[0], theme.ink[1], theme.ink[2], 0.1);
            cr.fill();
        }

        // ---- input

        _point(event) {
            const [stageX, stageY] = event.get_coords();
            const [, x, y] = this._canvas.transform_stage_point(stageX, stageY);
            return [x, y];
        }

        _event(event, button) {
            const state = event.get_state();
            return {
                button,
                shift: !!(state & Clutter.ModifierType.SHIFT_MASK),
                ctrl: !!(state & Clutter.ModifierType.CONTROL_MASK),
                alt: !!(state & Clutter.ModifierType.MOD1_MASK),
                time: event.get_time(),
            };
        }

        _press(event) {
            const number = event.get_button();
            if (number !== Clutter.BUTTON_PRIMARY && number !== Clutter.BUTTON_MIDDLE)
                return Clutter.EVENT_PROPAGATE;
            if (this._closeOverlay()) return Clutter.EVENT_STOP;
            this._commitText();
            this.focusCanvas();
            const [x, y] = this._point(event);
            this._pressButton = number === Clutter.BUTTON_MIDDLE ? 'middle' : 'left';
            this._editor.pointerDown(x, y, this._event(event, this._pressButton));
            this._endGrab();
            this._grab = global.stage.grab(this._canvas);
            return Clutter.EVENT_STOP;
        }

        _motion(event) {
            const [x, y] = this._point(event);
            this._editor.pointerMove(x, y, this._event(event, this._grab ? this._pressButton : 'none'));
            return Clutter.EVENT_STOP;
        }

        _release(event) {
            if (!this._grab) return Clutter.EVENT_PROPAGATE;
            const [x, y] = this._point(event);
            this._editor.pointerUp(x, y, this._event(event, this._pressButton));
            this._endGrab();
            if (this._reloadPending) {
                this._reloadPending = false;
                this._checkDisk();
            }
            return Clutter.EVENT_STOP;
        }

        _scroll(event) {
            const [x, y] = this._point(event);
            let dx = 0,
                dy = 0;
            const direction = event.get_scroll_direction();
            if (direction === Clutter.ScrollDirection.SMOOTH) {
                const [sx, sy] = event.get_scroll_delta();
                dx = sx * 30;
                dy = sy * 30;
            } else if (direction === Clutter.ScrollDirection.UP) dy = -30;
            else if (direction === Clutter.ScrollDirection.DOWN) dy = 30;
            else if (direction === Clutter.ScrollDirection.LEFT) dx = -30;
            else if (direction === Clutter.ScrollDirection.RIGHT) dx = 30;
            const ev = this._event(event, 'none');
            if (ev.shift && !dx) [dx, dy] = [dy, 0];
            this._editor.wheel(x, y, dx, dy, ev);
            return Clutter.EVENT_STOP;
        }

        _keyName(symbol) {
            const names = {
                [Clutter.KEY_Delete]: 'delete',
                [Clutter.KEY_BackSpace]: 'backspace',
                [Clutter.KEY_Escape]: 'escape',
                [Clutter.KEY_Return]: 'enter',
                [Clutter.KEY_KP_Enter]: 'enter',
                [Clutter.KEY_F2]: 'f2',
                [Clutter.KEY_Left]: 'left',
                [Clutter.KEY_Right]: 'right',
                [Clutter.KEY_Up]: 'up',
                [Clutter.KEY_Down]: 'down',
                [Clutter.KEY_space]: 'space',
                [Clutter.KEY_Shift_L]: 'shift',
                [Clutter.KEY_Shift_R]: 'shift',
            };
            if (names[symbol]) return names[symbol];
            const code = Clutter.keysym_to_unicode(symbol);
            return code ? String.fromCodePoint(code).toLowerCase() : '';
        }

        _keyPress(event) {
            const state = event.get_state();
            const name = this._keyName(event.get_key_symbol());
            const ev = {
                ctrl: !!(state & Clutter.ModifierType.CONTROL_MASK),
                shift: !!(state & Clutter.ModifierType.SHIFT_MASK),
                alt: !!(state & Clutter.ModifierType.MOD1_MASK),
            };
            if (!name) return Clutter.EVENT_PROPAGATE;
            if (name === 'escape' && this._closeOverlay()) return Clutter.EVENT_STOP;
            if (this._hostKey(name, ev)) return Clutter.EVENT_STOP;
            return this._editor.key(name, ev) ? Clutter.EVENT_STOP : Clutter.EVENT_PROPAGATE;
        }

        _keyRelease(event) {
            const name = this._keyName(event.get_key_symbol());
            if (name) this._editor.keyUp(name, {});
            return Clutter.EVENT_PROPAGATE;
        }

        // Keys the host handles before the core: clipboard, exports, grid, shortcut list.
        _hostKey(name, ev) {
            if (ev.ctrl && ev.shift && name === 's') this._exportSvg();
            else if (ev.ctrl && name === 's') this._exportPng(false);
            else if (ev.ctrl && ev.shift && name === 'c') this._copyPng();
            else if (ev.ctrl && name === 'c') this._copyText(this._editor.command('copy'));
            else if (ev.ctrl && name === 'x') this._copyText(this._editor.command('cut'));
            else if (ev.ctrl && name === 'v') this._paste();
            else if (!ev.ctrl && !ev.alt && name === 'g') this._toggleGrid();
            else if (!ev.ctrl && name === '?') this._openOverlay('shortcuts');
            else return false;
            return true;
        }

        _endGrab() {
            if (this._grab) this._grab.dismiss();
            this._grab = null;
        }

        // ---- text editing

        _changed(kind) {
            if (this._disposed || !this._canvas) return;
            if (kind === 'edit') this._syncEntry();
            if (kind === 'status' && this._editor.showShortcuts) {
                this._editor.showShortcuts = false;
                this._openOverlay('shortcuts');
            }
            if ((kind === 'doc' || kind === 'view') && !this._loading) {
                if (kind === 'doc') this._dirty = true;
                this._queueSave();
            }
            this._canvas.queue_repaint();
            this._sync();
            this._later('state', 300, () => this._writeState());
        }

        _syncEntry() {
            const request = this._editor.editing;
            if (!request) {
                this._entry.hide();
                return;
            }
            const zoom = this._editor.page.view.zoom;
            this._entry.set_style(
                `font-size: ${Math.round(request.fontSize * zoom)}px; font-weight: ${request.bold ? 'bold' : 'normal'};`
            );
            this._entry.clutter_text.line_alignment =
                request.align === 'left'
                    ? Pango.Alignment.LEFT
                    : request.align === 'right'
                      ? Pango.Alignment.RIGHT
                      : Pango.Alignment.CENTER;
            this._entry.text = request.text || '';
            this._entry.set_position(Math.round(request.rect.x), Math.round(request.rect.y));
            this._entry.set_size(
                Math.max(140, Math.round(request.rect.w)),
                Math.max(36, Math.round(request.rect.h))
            );
            this._entry.show();
            this._entry.grab_key_focus();
            this._entry.clutter_text.set_selection(0, -1);
        }

        _commitText() {
            if (this._editor.editing && this._entry.visible) {
                const text = this._entry.text;
                this._entry.hide();
                this._editor.command('commitText', text);
                this.focusCanvas();
            }
        }

        _cancelText() {
            if (this._editor.editing) {
                this._entry.hide();
                this._editor.command('cancelText');
            }
            this.focusCanvas();
        }

        // ---- commands

        _run(name, arg) {
            return this._editor.command(name, arg);
        }

        _applyTemplate(id) {
            this._run('applyTemplate', id);
            this._run('zoomFit');
        }

        _toggleGrid() {
            this._settings.set_boolean('show-grid', !this._settings.get_boolean('show-grid'));
            this._canvas.queue_repaint();
            this._later('state', 300, () => this._writeState());
        }

        _toggleSnap() {
            this._editor.snapToGrid = !this._editor.snapToGrid;
            this._settings.set_boolean('snap', this._editor.snapToGrid);
            this._later('state', 300, () => this._writeState());
        }

        _setPaper(mode) {
            this._settings.set_string('paper', ['light', 'dark'].includes(mode) ? mode : 'auto');
            this._themeChanged();
            this._later('state', 300, () => this._writeState());
        }

        // ---- drawings on disk

        _name() {
            return this._settings.get_string('current-drawing') || 'My drawing';
        }

        _path(name) {
            return GLib.build_filenamev([this._drawingsDir, `${name}.drawpad`]);
        }

        _listDrawings() {
            const names = listFiles(this._drawingsDir)
                .filter(file => file.endsWith('.drawpad'))
                .map(file => file.slice(0, -8));
            if (!names.includes(this._name())) names.push(this._name());
            return names.sort();
        }

        _applyLoaded(json, keepView) {
            const ed = this._editor;
            this._loading = true;
            // keepView: the open drawing changed on disk; the view stays and the change is
            // one undoable step
            if (keepView) {
                ed.load(json || '', {keepHistory: true});
            } else {
                ed.load(json || '');
                if (ed.page.shapes.length > 0) {
                    ed.command('zoomFit');
                    ed.command('deselect');
                }
            }
            this._loading = false;
            this._dirty = false;
            this._canvas.queue_repaint();
            this._sync();
            this._later('state', 300, () => this._writeState());
        }

        async _openDrawing(name, page) {
            this._commitText();
            await this._saveBeforeSwitch();
            this._settings.set_string('current-drawing', name);
            this._lastJson = '';
            const content = await readText(this._path(name));
            if (this._disposed || name !== this._name()) return;
            if (content) {
                this._lastJson = content;
                this._applyLoaded(content, false);
                if (page !== undefined && page !== null) this._run('switchPage', page);
                return;
            }
            const legacy = this._settings.get_string('drawing');
            if (legacy && legacy !== '[]') {
                // First run after updating from v1: the drawing lived in GSettings.
                this._applyLoaded(legacy, false);
                this._dirty = true;
                await this._saveNow();
                this._settings.set_string('drawing', '[]');
                this._flash(`Moved your previous drawing into “${name}”`);
                return;
            }
            this._applyLoaded('', false);
        }

        async _newDrawing(name) {
            if (this._listDrawings().includes(name)) {
                await this._openDrawing(name);
                return;
            }
            this._commitText();
            await this._saveBeforeSwitch();
            this._settings.set_string('current-drawing', name);
            this._applyLoaded('', false);
            this._lastJson = '';
            this._dirty = true;
            await this._saveNow();
        }

        async _renameDrawing(name) {
            const old = this._name();
            if (name === old) return;
            await this._saveBeforeSwitch();
            this._settings.set_string('current-drawing', name);
            this._lastJson = '';
            this._dirty = true;
            await this._saveNow();
            // only drop the old file once the drawing is safely under its new name
            if ((await readText(this._path(name))) !== null) await removeFile(this._path(old));
            else this._flash(`Could not rename to ${name}`);
        }

        async _deleteDrawing() {
            const name = this._name();
            await removeFile(this._path(name));
            this._dirty = false;
            const others = this._listDrawings().filter(d => d !== name);
            await this._openDrawing(others.length > 0 ? others[0] : 'My drawing');
        }

        _queueSave() {
            this._later('save', 500, () => {
                if (this._grab || this._entry.visible) this._queueSave();
                else this._saveNow();
            });
        }

        // Saves only real local changes, and never over a newer version on disk: if the
        // file changed since we last read or wrote it (an agent or another pad edited it),
        // that version is loaded instead. Saves run one at a time, the write is conditional
        // on the version just read (GIO etag), the pad counts as saved only once the write
        // succeeded, and edits are always saved to the drawing they were made in.
        async _saveNow() {
            if (this._disposed) return;
            if (this._loading) {
                if (this._dirty) this._queueSave();
                return;
            }
            if (this._saving) {
                this._saveAgain = true;
                return;
            }
            this._cancel('save');
            const json = this._editor.toJSON();
            if (json === this._lastJson) {
                this._dirty = false;
                return;
            }
            const name = this._name();
            const expected = this._lastJson;
            this._saving = true;
            let done;
            this._saveDone = new Promise(resolve => (done = resolve));
            try {
                const disk = await readVersion(this._path(name));
                if (this._disposed) return;
                const current = name === this._name();
                if (current && disk.text && disk.text !== expected && disk.text !== json) {
                    this._lastJson = disk.text;
                    this._applyLoaded(disk.text, true);
                    this._flash('Reloaded: this drawing was changed outside the pad');
                    return;
                }
                // Check again right before writing: the etag alone cannot tell apart two
                // writes within one filesystem timestamp tick.
                const again = await readText(this._path(name));
                if (this._disposed) return;
                const written =
                    again !== disk.text ? 'changed' : await writeText(this._path(name), json, disk.etag);
                if (this._disposed) return;
                if (written === 'changed') {
                    if (name === this._name()) await this._reloadAfterConflict(name);
                } else if (!written) {
                    this._flash(`Could not save ${name}`);
                } else if (name === this._name()) {
                    this._lastJson = json;
                    if (this._editor.toJSON() === json) this._dirty = false;
                }
            } finally {
                this._saving = false;
                done();
                if (!this._disposed && (this._saveAgain || this._dirty)) {
                    this._saveAgain = false;
                    this._queueSave();
                }
            }
        }

        async _reloadAfterConflict(name) {
            const disk = await readText(this._path(name));
            if (this._disposed || name !== this._name() || !disk) return;
            this._lastJson = disk;
            this._applyLoaded(disk, true);
            this._flash('Reloaded: this drawing was changed outside the pad');
        }

        // Before switching drawings: let a running save finish, then save what is left.
        async _saveBeforeSwitch() {
            if (this._saving) await this._saveDone;
            if (this._dirty) await this._saveNow();
        }

        async _checkDisk() {
            if (this._loading || this._dirty || this._saving || this._disposed) return;
            const name = this._name();
            const disk = await readText(this._path(name));
            if (this._disposed || !disk || name !== this._name() || disk === this._lastJson) return;
            if (this._grab || this._entry.visible) {
                this._reloadPending = true;
                return;
            }
            this._lastJson = disk;
            this._applyLoaded(disk, true);
        }

        // ---- watching files: drawing changes and the live control queue

        // File monitors pick up an agent's edits and commands at once. Creating one can
        // fail (for example when the system's inotify limit is used up); then the pad
        // checks the drawing and the control folder once a second instead.
        _watch() {
            try {
                const drawings = Gio.File.new_for_path(this._drawingsDir).monitor_directory(
                    Gio.FileMonitorFlags.NONE,
                    null
                );
                drawings.connect('changed', (monitor, file) => {
                    if (file.get_basename() === `${this._name()}.drawpad`)
                        this._later('disk', 150, () => this._checkDisk());
                });
                this._monitors.push(drawings);
                const control = Gio.File.new_for_path(this._controlDir).monitor_directory(
                    Gio.FileMonitorFlags.NONE,
                    null
                );
                control.connect('changed', (monitor, file) => {
                    if (file.get_basename().startsWith('cmd-'))
                        this._later('control', 30, () => this._pollControl());
                });
                this._monitors.push(control);
            } catch (error) {
                console.warn(
                    `Draw Pad: watching files failed (${error.message}); checking once a second instead`
                );
                for (const monitor of this._monitors) monitor.cancel();
                this._monitors = [];
                this._poll = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => {
                    this._checkDisk();
                    this._pollControl();
                    return GLib.SOURCE_CONTINUE;
                });
            }
        }

        async _pollControl() {
            if (this._controlBusy || this._disposed) return;
            this._controlBusy = true;
            try {
                const names = listFiles(this._controlDir)
                    .filter(file => file.startsWith('cmd-') && file.endsWith('.json'))
                    .sort();
                // an agent often writes the file and then sends commands: load its version first
                if (names.length > 0) await this._checkDisk();
                for (const file of names) {
                    const path = GLib.build_filenamev([this._controlDir, file]);
                    const content = await readText(path);
                    if (this._disposed) return;
                    if (content === null) continue;
                    const result = this._runControl(content);
                    await removeFile(path);
                    if (result.id)
                        await writeText(
                            GLib.build_filenamev([this._controlDir, `result-${result.id}.json`]),
                            JSON.stringify(result)
                        );
                }
                if (names.length > 0) this._writeState();
            } finally {
                this._controlBusy = false;
            }
        }

        _runControl(content) {
            let command;
            try {
                command = JSON.parse(content);
            } catch {
                return {id: null, ok: false, error: 'Invalid command file'};
            }
            try {
                if (command.kind === 'editor') {
                    if (command.drawing && command.drawing !== this._name())
                        return {
                            id: command.id,
                            ok: false,
                            error: `Draw Pad has “${this._name()}” open, not “${command.drawing}”`,
                        };
                    return {
                        id: command.id,
                        ok: true,
                        value: this._runEditorControl(command.command, command.arg),
                    };
                }
                if (command.kind === 'ui')
                    return {
                        id: command.id,
                        ok: true,
                        value: this._runUiControl(command.command, command.arg),
                    };
                return {id: command.id, ok: false, error: `Unknown kind ${command.kind}`};
            } catch (error) {
                return {id: command.id, ok: false, error: String(error.message || error)};
            }
        }

        _runEditorControl(command, arg) {
            const ed = this._editor;
            if (command === 'key') return ed.key(arg.name, arg);
            if (command === 'select') {
                ed.selection = Array.isArray(arg) ? arg : [];
                this._changed('selection');
                return ed.selection;
            }
            const value = ed.command(command, arg);
            return value === undefined ? true : value;
        }

        _runUiControl(command, arg) {
            switch (command) {
                case 'ping':
                    return 'pong';
                case 'show':
                    this.emit('show-requested');
                    if (arg && arg.drawing && arg.drawing !== this._name())
                        this._openDrawing(arg.drawing, arg.page);
                    else if (arg && arg.page !== undefined && arg.page !== null)
                        this._run('switchPage', arg.page);
                    return true;
                case 'hide':
                    this.emit('hide-requested');
                    return true;
                case 'toggle':
                    this.emit('toggle-requested');
                    return true;
                case 'openDrawing':
                    this.emit('show-requested');
                    this._openDrawing(typeof arg === 'string' ? arg : arg.name, arg ? arg.page : undefined);
                    return true;
                case 'toggleGrid':
                    this._toggleGrid();
                    return this._settings.get_boolean('show-grid');
                case 'toggleSnap':
                    this._toggleSnap();
                    return this._editor.snapToGrid;
                case 'setTheme':
                    this._setPaper(arg);
                    return this._settings.get_string('paper');
                case 'showShortcuts':
                    this.emit('show-requested');
                    this._openOverlay('shortcuts');
                    return true;
                case 'exportPng':
                    return this._exportPng(false, typeof arg === 'string' ? arg : arg && arg.path);
                case 'copyPng':
                    this._copyPng();
                    return true;
                case 'copySvg':
                    this._copySvg();
                    return true;
            }
            throw new Error(`Unknown ui command ${command}`);
        }

        _writeState() {
            if (this._disposed) return;
            const ed = this._editor;
            const state = {
                host: 'gnome',
                pid: 0,
                drawing: this._name(),
                page: ed.pageIndex,
                pages: ed.doc.pages.length,
                tool: ed.tool,
                selection: ed.selection,
                view: ed.page.view,
                viewport: {w: this._size.width, h: this._size.height},
                grid: this._settings.get_boolean('show-grid'),
                snap: ed.snapToGrid,
                theme: this._settings.get_string('paper'),
                visible: this._shown,
                time: Date.now(),
            };
            writeText(this._statePath, JSON.stringify(state));
        }

        // ---- export and clipboard

        _renderPng(selectionOnly) {
            const data = this._run('exportOps', {selectionOnly, transparent: false, theme: this._theme()});
            const width = Math.max(1, Math.ceil(data.bounds.w)),
                height = Math.max(1, Math.ceil(data.bounds.h));
            const surface = new Cairo.ImageSurface(Cairo.Format.ARGB32, width, height);
            const cr = new Cairo.Context(surface);
            cr.translate(-data.bounds.x, -data.bounds.y);
            paintOps(cr, data.ops);
            cr.$dispose();
            return surface;
        }

        _picturesPath(extension) {
            const dir =
                GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_PICTURES) || GLib.get_home_dir();
            return GLib.build_filenamev([dir, `${this._name()}-${timestamp()}.${extension}`]);
        }

        _exportPng(selectionOnly, path) {
            const target = path || this._picturesPath('png');
            try {
                GLib.mkdir_with_parents(GLib.path_get_dirname(target), 0o755);
                this._renderPng(selectionOnly).writeToPNG(target);
                this._flash(`Saved ${GLib.path_get_basename(target)}`);
                return target;
            } catch (error) {
                this._flash('Could not save the PNG');
                throw error;
            }
        }

        async _exportSvg() {
            const target = this._picturesPath('svg');
            const ok = await writeText(target, this._run('exportSVG', {theme: this._theme()}));
            this._flash(ok ? `Saved ${GLib.path_get_basename(target)}` : 'Could not save the SVG');
        }

        async _exportMermaid() {
            const dir = GLib.build_filenamev([
                GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_DOCUMENTS) || GLib.get_home_dir(),
                'Draw Pad',
            ]);
            const target = GLib.build_filenamev([dir, `${this._name()}.mmd`]);
            const ok = await writeText(target, this._run('exportMermaid'));
            this._flash(ok ? `Saved ${GLib.path_get_basename(target)}` : 'Could not save the Mermaid file');
        }

        _copyText(text) {
            if (text) St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, text);
        }

        _paste() {
            St.Clipboard.get_default().get_text(St.ClipboardType.CLIPBOARD, (clipboard, text) => {
                if (!this._disposed) this._run('paste', text || undefined);
            });
        }

        // Cairo in GJS only writes PNGs to files, so the image goes through the cache folder.
        async _copyPng() {
            const path = GLib.build_filenamev([GLib.get_user_cache_dir(), 'drawpad', 'clipboard.png']);
            GLib.mkdir_with_parents(GLib.path_get_dirname(path), 0o755);
            this._renderPng(false).writeToPNG(path);
            const bytes = await readBytes(path);
            if (this._disposed || !bytes) return;
            St.Clipboard.get_default().set_content(
                St.ClipboardType.CLIPBOARD,
                'image/png',
                new GLib.Bytes(bytes)
            );
            this._flash('Copied the drawing as an image');
        }

        _copySvg() {
            this._copyText(this._run('exportSVG', {theme: this._theme()}));
            this._flash('Copied the drawing as SVG');
        }

        _copyMermaid() {
            this._copyText(this._run('exportMermaid'));
            this._flash('Copied the page as Mermaid');
        }

        // ---- teardown

        _dispose() {
            if (this._disposed) return;
            this._disposed = true;
            if (this._editor.editing && this._entry.visible)
                this._editor.command('commitText', this._entry.text);
            this._endGrab();
            if (this._dirty) {
                // last chance to keep unsaved edits; a synchronous write, as the pad is going away
                try {
                    const json = this._editor.toJSON();
                    if (json !== this._lastJson) GLib.file_set_contents(this._path(this._name()), json);
                } catch {
                    // nothing more to do while shutting down
                }
            }
            for (const id of this._timeouts.values()) GLib.source_remove(id);
            this._timeouts.clear();
            if (this._heartbeat) GLib.source_remove(this._heartbeat);
            this._heartbeat = 0;
            if (this._poll) GLib.source_remove(this._poll);
            this._poll = 0;
            for (const monitor of this._monitors) monitor.cancel();
            this._monitors = [];
            this._layout = null;
            this._settings = null;
        }
    }
);
