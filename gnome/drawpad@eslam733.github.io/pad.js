import Cairo from 'cairo';
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {
    Drawing, isBox, isLine, handlesOf, translate, constrain, isWorthKeeping,
} from './model.js';
import {
    paintDrawing, drawGlyph, textWidth, releaseTextLayout, LABEL_SIZE, TEXT_SIZE,
} from './render.js';

const CANVAS_WIDTH = 760;
const CANVAS_HEIGHT = 480;
const GRID = 16;
const ACCENT = [0.21, 0.52, 0.89, 1];
const PALETTE = ['ink', '#e5484d', '#f76b15', '#d6a10b', '#30a46c', '#0090ff', '#8e4ec6', '#8b8d98'];
const WIDTHS = [1.5, 2.5, 4];
const TOOLS = [
    ['select', 'v', 'Select, move and resize (V). Double-click a shape to label it'],
    ['pen', 'p', 'Pen (P)'],
    ['line', 'l', 'Line (L). Hold Shift for 45° steps'],
    ['arrow', 'a', 'Arrow (A). Hold Shift for 45° steps'],
    ['rect', 'r', 'Box (R). Hold Shift for a square'],
    ['ellipse', 'o', 'Ellipse (O)'],
    ['diamond', 'd', 'Diamond (D)'],
    ['db', 'b', 'Database (B)'],
    ['text', 't', 'Text (T). Click inside a shape to label it'],
    ['eraser', 'e', 'Eraser (E)'],
];

function themeColor(c) {
    return [c.red / 255, c.green / 255, c.blue / 255, c.alpha / 255];
}

const GlyphButton = GObject.registerClass(
class GlyphButton extends St.Button {
    constructor(kind, tip) {
        super({style_class: 'drawpad-button', can_focus: true, accessible_name: tip});
        this.tip = tip;
        this._kind = kind;
        this.strokeWidth = 1.5;
        this._area = new St.DrawingArea({width: 22, height: 22});
        this._area.connect('repaint', area => {
            const cr = area.get_context();
            const color = themeColor(area.get_theme_node().get_foreground_color());
            drawGlyph(cr, this._kind, color, 22, this.strokeWidth);
            cr.$dispose();
        });
        this.set_child(this._area);
    }

    redraw() {
        this._area.queue_repaint();
    }
});

export const DrawPad = GObject.registerClass(
class DrawPad extends St.BoxLayout {
    constructor(settings) {
        super({style_class: 'drawpad'});
        this.layout_manager.orientation = Clutter.Orientation.VERTICAL;

        this._settings = settings;
        this._drawing = new Drawing(settings.get_string('drawing'));
        this._tool = 'rect';
        this._color = 'ink';
        this._width = 2.5;
        this._filled = false;
        this._dashed = false;
        this._snap = true;
        this._selected = -1;
        this._editing = null;
        this._draft = null;
        this._gesture = null;
        this._grab = null;
        this._statusTimeout = 0;
        this._lastPress = null;

        this.add_child(this._buildToolbar());
        this.add_child(this._buildCanvas());
        this.add_child(this._buildStyleBar());

        this._gridChangedId = settings.connect('changed::show-grid', () => {
            this._gridButton.checked = settings.get_boolean('show-grid');
            this._canvas.queue_repaint();
        });
        this.connect('destroy', () => this._onDestroy());
        this._syncButtons();
    }

    focusCanvas() {
        this._canvas.grab_key_focus();
    }

    finishEditing() {
        this._commitText();
        this._endGesture();
    }

    // UI

    _buildToolbar() {
        const bar = new St.BoxLayout({style_class: 'drawpad-bar'});
        this._toolButtons = new Map();
        for (const [name, , tip] of TOOLS) {
            const button = this._addButton(bar, name, tip, () => this._setTool(name));
            this._toolButtons.set(name, button);
        }
        bar.add_child(new St.Widget({x_expand: true}));
        this._undoButton = this._addButton(bar, 'undo', 'Undo (Ctrl+Z)', () => this._undo());
        this._redoButton = this._addButton(bar, 'redo', 'Redo (Ctrl+Shift+Z)', () => this._redo());
        this._clearButton = this._addButton(bar, 'clear', 'Clear everything (Ctrl+Z brings it back)', () => this._clear());
        this._addButton(bar, 'save', 'Save as PNG in Pictures (Ctrl+S)', () => this._savePng());
        return bar;
    }

    _buildCanvas() {
        const frame = new St.Widget({
            style_class: 'drawpad-frame',
            layout_manager: new Clutter.FixedLayout(),
        });
        this._canvas = new St.DrawingArea({
            style_class: 'drawpad-canvas',
            width: CANVAS_WIDTH,
            height: CANVAS_HEIGHT,
            reactive: true,
            can_focus: true,
        });
        this._canvas.connect('repaint', () => this._paint());
        this._canvas.connect('style-changed', () => this._syncInkSwatch());
        this._canvas.connect('button-press-event', (actor, event) => this._onPress(event));
        this._canvas.connect('motion-event', (actor, event) => this._onMotion(event));
        this._canvas.connect('button-release-event', () => this._onRelease());
        this._canvas.connect('key-press-event', (actor, event) => this._onKey(event));
        frame.add_child(this._canvas);

        this._entry = new St.Entry({style_class: 'drawpad-entry', visible: false});
        const text = this._entry.clutter_text;
        text.connect('activate', () => this._commitText());
        text.connect('key-focus-out', () => this._commitText());
        text.connect('key-press-event', (actor, event) => {
            if (event.get_key_symbol() !== Clutter.KEY_Escape)
                return Clutter.EVENT_PROPAGATE;
            this._cancelText();
            return Clutter.EVENT_STOP;
        });
        frame.add_child(this._entry);
        return frame;
    }

    _buildStyleBar() {
        const bar = new St.BoxLayout({style_class: 'drawpad-bar'});
        this._swatches = new Map();
        for (const key of PALETTE) {
            const swatch = new St.Button({
                style_class: 'drawpad-swatch',
                accessible_name: key === 'ink' ? 'Text color' : key,
            });
            if (key !== 'ink')
                swatch.set_style(`background-color: ${key};`);
            swatch.connect('clicked', () => {
                this._color = key;
                this._applyStyle('c', key);
                this._syncButtons();
            });
            this._swatches.set(key, swatch);
            bar.add_child(swatch);
        }

        this._widthButton = this._addButton(bar, 'width', 'Stroke width', () => {
            this._width = WIDTHS[(WIDTHS.indexOf(this._width) + 1) % WIDTHS.length];
            this._applyStyle('w', this._width);
            this._syncButtons();
        });
        this._fillButton = this._addButton(bar, 'fill', 'Tinted fill', () => {
            this._filled = !this._filled;
            this._applyStyle('f', this._filled);
            this._syncButtons();
        });
        this._dashButton = this._addButton(bar, 'dashed', 'Dashed lines, for async calls', () => {
            this._dashed = !this._dashed;
            this._applyStyle('d', this._dashed);
            this._syncButtons();
        });
        this._gridButton = this._addButton(bar, 'grid', 'Show grid (G)', () => this._toggleGrid());
        this._snapButton = this._addButton(bar, 'snap', 'Snap to grid', () => {
            this._snap = !this._snap;
            this._syncButtons();
        });

        this._status = new St.Button({
            style_class: 'drawpad-status',
            x_expand: true,
            x_align: Clutter.ActorAlign.END,
            label: '',
        });
        this._status.connect('clicked', () => {
            if (this._savedDir)
                Gio.AppInfo.launch_default_for_uri(GLib.filename_to_uri(this._savedDir, null), null);
        });
        bar.add_child(this._status);
        return bar;
    }

    _addButton(bar, kind, tip, callback) {
        const button = new GlyphButton(kind, tip);
        button.connect('clicked', () => {
            callback();
            this.focusCanvas();
        });
        button.connect('notify::hover', () => {
            if (!this._statusTimeout)
                this._status.label = button.hover ? button.tip : '';
        });
        bar.add_child(button);
        return button;
    }

    _syncButtons() {
        for (const [name, button] of this._toolButtons)
            button.checked = name === this._tool;
        for (const [key, swatch] of this._swatches)
            swatch.checked = key === this._color;
        this._widthButton.strokeWidth = this._width;
        this._widthButton.redraw();
        this._fillButton.checked = this._filled;
        this._dashButton.checked = this._dashed;
        this._gridButton.checked = this._settings.get_boolean('show-grid');
        this._snapButton.checked = this._snap;
        this._undoButton.reactive = this._drawing.canUndo;
        this._redoButton.reactive = this._drawing.canRedo;
        this._clearButton.reactive = this._drawing.shapes.length > 0;
    }

    _syncInkSwatch() {
        if (!this._swatches)
            return;
        const [r, g, b] = themeColor(this._canvas.get_theme_node().get_foreground_color());
        const rgb = [r, g, b].map(v => Math.round(v * 255)).join(', ');
        this._swatches.get('ink').set_style(`background-color: rgb(${rgb});`);
    }

    _showStatus(text, savedDir = null) {
        this._savedDir = savedDir;
        this._status.label = text;
        if (this._statusTimeout)
            GLib.source_remove(this._statusTimeout);
        this._statusTimeout = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 5, () => {
            this._statusTimeout = 0;
            this._status.label = '';
            this._savedDir = null;
            return GLib.SOURCE_REMOVE;
        });
    }

    // Painting

    _colors() {
        const node = this._canvas.get_theme_node();
        const [, paper] = node.lookup_color('-drawpad-paper', false);
        return {
            ink: themeColor(node.get_foreground_color()),
            paper: themeColor(paper),
        };
    }

    _paint() {
        const cr = this._canvas.get_context();
        paintDrawing(cr, this._drawing.shapes, {
            ...this._colors(),
            width: CANVAS_WIDTH,
            height: CANVAS_HEIGHT,
            accent: ACCENT,
            grid: this._settings.get_boolean('show-grid'),
            gridSize: GRID,
            draft: this._draft,
            selected: this._selected,
            editing: this._editing?.index ?? -1,
        });
        cr.$dispose();
    }

    _savePng() {
        this._commitText();
        const dir = GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_PICTURES) ?? GLib.get_home_dir();
        const name = `drawpad-${GLib.DateTime.new_now_local().format('%Y%m%d-%H%M%S')}.png`;
        const surface = new Cairo.ImageSurface(Cairo.Format.ARGB32, CANVAS_WIDTH, CANVAS_HEIGHT);
        const cr = new Cairo.Context(surface);
        paintDrawing(cr, this._drawing.shapes, {
            ...this._colors(),
            width: CANVAS_WIDTH,
            height: CANVAS_HEIGHT,
            accent: ACCENT,
            grid: false,
            gridSize: GRID,
            draft: null,
            selected: -1,
            editing: -1,
        });
        cr.$dispose();
        try {
            GLib.mkdir_with_parents(dir, 0o755);
            surface.writeToPNG(GLib.build_filenamev([dir, name]));
            this._showStatus(`Saved ${name}. Click to open the folder`, dir);
        } catch (e) {
            this._showStatus(`Could not save: ${e.message}`);
        }
    }

    // Document changes

    _changed() {
        this._settings.set_string('drawing', this._drawing.toJSON());
        this._syncButtons();
        this._canvas.queue_repaint();
    }

    _undo() {
        this._cancelText();
        if (this._drawing.undo()) {
            this._selected = -1;
            this._changed();
        }
    }

    _redo() {
        this._cancelText();
        if (this._drawing.redo()) {
            this._selected = -1;
            this._changed();
        }
    }

    _clear() {
        if (!this._drawing.shapes.length)
            return;
        this._cancelText();
        this._drawing.checkpoint();
        this._drawing.shapes = [];
        this._selected = -1;
        this._changed();
    }

    _deleteSelected() {
        if (this._selected < 0)
            return;
        this._drawing.checkpoint();
        this._drawing.shapes.splice(this._selected, 1);
        this._selected = -1;
        this._changed();
    }

    _duplicateSelected() {
        if (this._selected < 0)
            return;
        this._drawing.checkpoint();
        const copy = JSON.parse(JSON.stringify(this._drawing.shapes[this._selected]));
        translate(copy, GRID, GRID);
        this._drawing.shapes.push(copy);
        this._selected = this._drawing.shapes.length - 1;
        this._changed();
    }

    // The style controls also restyle the selected shape.
    _applyStyle(field, value) {
        const s = this._drawing.shapes[this._selected];
        if (!s || s.t === 'text' && field !== 'c')
            return;
        if (field === 'f' && !isBox(s))
            return;
        this._drawing.checkpoint();
        s[field] = value;
        this._changed();
    }

    _setTool(name) {
        this._commitText();
        this._tool = name;
        if (name !== 'select')
            this._selected = -1;
        this._syncButtons();
        this._canvas.queue_repaint();
    }

    _toggleGrid() {
        this._settings.set_boolean('show-grid', !this._settings.get_boolean('show-grid'));
    }

    // Pointer

    _snapValue(v) {
        return this._snap ? Math.round(v / GRID) * GRID : v;
    }

    _eventPoint(event) {
        const [x, y] = event.get_coords();
        const [, cx, cy] = this._canvas.transform_stage_point(x, y);
        return [cx, cy];
    }

    _hitIndex(x, y) {
        return this._drawing.hitIndex(x, y, textWidth, LABEL_SIZE);
    }

    _onPress(event) {
        if (event.get_button() !== Clutter.BUTTON_PRIMARY)
            return Clutter.EVENT_PROPAGATE;
        const [x, y] = this._eventPoint(event);
        const doubleClick = this._isDoubleClick(x, y, event.get_time());
        if (this._editing && !doubleClick) {
            this._commitText();
            return Clutter.EVENT_STOP;
        }
        this.focusCanvas();

        if (doubleClick) {
            this._draft = null;
            this._endGesture();
            const i = this._hitIndex(x, y);
            if (i >= 0 && this._tool !== 'pen' && this._tool !== 'eraser')
                this._editShape(i);
            return Clutter.EVENT_STOP;
        }

        const before = this._drawing.toJSON();
        const sx = this._snapValue(x), sy = this._snapValue(y);
        switch (this._tool) {
        case 'select': {
            const selected = this._drawing.shapes[this._selected];
            const handle = selected && handlesOf(selected)
                .find(h => Math.abs(x - h.x) <= 7 && Math.abs(y - h.y) <= 7);
            if (handle) {
                this._gesture = {mode: 'handle', handle, before, dirty: false};
                break;
            }
            this._selected = this._hitIndex(x, y);
            if (this._selected >= 0) {
                const orig = JSON.parse(JSON.stringify(this._drawing.shapes[this._selected]));
                this._gesture = {mode: 'move', x, y, orig, before, dirty: false};
            }
            break;
        }
        case 'eraser':
            this._selected = -1;
            this._gesture = {mode: 'erase', before, dirty: false};
            this._eraseAt(x, y);
            break;
        case 'text': {
            this._selected = -1;
            const box = this._drawing.boxAt(x, y);
            if (box >= 0)
                this._beginLabelEdit(box);
            else
                this._beginTextEdit(-1, sx, sy);
            return Clutter.EVENT_STOP;
        }
        case 'pen':
            this._selected = -1;
            this._draft = {t: 'pen', c: this._color, w: this._width, p: [x, y]};
            break;
        default:
            this._selected = -1;
            this._draft = {
                t: this._tool, c: this._color, w: this._width, f: this._filled, d: this._dashed,
                x1: sx, y1: sy, x2: sx, y2: sy,
            };
        }
        if (this._draft || this._gesture)
            this._grab = global.stage.grab(this._canvas);
        this._canvas.queue_repaint();
        return Clutter.EVENT_STOP;
    }

    _isDoubleClick(x, y, time) {
        const settings = Clutter.Settings.get_default();
        const last = this._lastPress;
        const isDouble = !!last &&
            time - last.time <= settings.double_click_time &&
            Math.hypot(x - last.x, y - last.y) <= settings.double_click_distance;
        this._lastPress = isDouble ? null : {x, y, time};
        return isDouble;
    }

    _onMotion(event) {
        if (!this._draft && !this._gesture)
            return Clutter.EVENT_PROPAGATE;
        const [x, y] = this._eventPoint(event);
        const shift = (event.get_state() & Clutter.ModifierType.SHIFT_MASK) !== 0;

        if (this._draft?.t === 'pen') {
            const p = this._draft.p;
            if (Math.hypot(x - p[p.length - 2], y - p[p.length - 1]) >= 2)
                p.push(x, y);
        } else if (this._draft) {
            let [x2, y2] = [this._snapValue(x), this._snapValue(y)];
            if (shift)
                [x2, y2] = constrain(this._draft, x2, y2);
            this._draft.x2 = x2;
            this._draft.y2 = y2;
        } else if (this._gesture.mode === 'move') {
            const dx = this._snapValue(x - this._gesture.x);
            const dy = this._snapValue(y - this._gesture.y);
            if (dx === 0 && dy === 0 && !this._gesture.dirty)
                return Clutter.EVENT_STOP;
            this._markDirty();
            const moved = JSON.parse(JSON.stringify(this._gesture.orig));
            translate(moved, dx, dy);
            this._drawing.shapes[this._selected] = moved;
        } else if (this._gesture.mode === 'handle') {
            this._markDirty();
            const s = this._drawing.shapes[this._selected];
            s[this._gesture.handle.fx] = this._snapValue(x);
            s[this._gesture.handle.fy] = this._snapValue(y);
        } else if (this._gesture.mode === 'erase') {
            this._eraseAt(x, y);
        }
        this._canvas.queue_repaint();
        return Clutter.EVENT_STOP;
    }

    _onRelease() {
        const draft = this._draft;
        const dirty = this._gesture?.dirty;
        this._draft = null;
        this._endGesture();
        if (draft && isWorthKeeping(draft)) {
            this._drawing.checkpoint();
            this._drawing.shapes.push(draft);
            this._changed();
        } else if (dirty) {
            this._changed();
        } else {
            this._canvas.queue_repaint();
        }
        return Clutter.EVENT_STOP;
    }

    _endGesture() {
        this._gesture = null;
        this._grab?.dismiss();
        this._grab = null;
    }

    _markDirty() {
        if (this._gesture.dirty)
            return;
        this._drawing.checkpoint(this._gesture.before);
        this._gesture.dirty = true;
    }

    _eraseAt(x, y) {
        const i = this._hitIndex(x, y);
        if (i < 0)
            return;
        this._markDirty();
        this._drawing.shapes.splice(i, 1);
    }

    // Keyboard

    _onKey(event) {
        const sym = event.get_key_symbol();
        const state = event.get_state();
        const ctrl = (state & Clutter.ModifierType.CONTROL_MASK) !== 0;
        const shift = (state & Clutter.ModifierType.SHIFT_MASK) !== 0;
        const key = String.fromCodePoint(Clutter.keysym_to_unicode(sym) || 0).toLowerCase();

        if (ctrl) {
            if (key === 'z')
                shift ? this._redo() : this._undo();
            else if (key === 'y')
                this._redo();
            else if (key === 'd')
                this._duplicateSelected();
            else if (key === 's')
                this._savePng();
            else
                return Clutter.EVENT_PROPAGATE;
            return Clutter.EVENT_STOP;
        }

        if (sym === Clutter.KEY_Delete || sym === Clutter.KEY_BackSpace) {
            this._deleteSelected();
        } else if ((sym === Clutter.KEY_Return || sym === Clutter.KEY_F2) && this._selected >= 0) {
            this._editShape(this._selected);
        } else if (key === 'g') {
            this._toggleGrid();
        } else {
            const tool = TOOLS.find(([, shortcut]) => shortcut === key);
            if (!tool)
                return Clutter.EVENT_PROPAGATE;
            this._setTool(tool[0]);
        }
        return Clutter.EVENT_STOP;
    }

    // Text and labels

    _editShape(i) {
        const s = this._drawing.shapes[i];
        if (s.t === 'text')
            this._beginTextEdit(i, s.x, s.y);
        else if (isBox(s) || isLine(s))
            this._beginLabelEdit(i);
    }

    _beginLabelEdit(index) {
        const s = this._drawing.shapes[index];
        this._openEntry({mode: 'label', index}, s.label ?? '', (s.x1 + s.x2) / 2, (s.y1 + s.y2) / 2, true);
    }

    _beginTextEdit(index, x, y) {
        const text = index >= 0 ? this._drawing.shapes[index].text : '';
        this._openEntry({mode: 'text', index, x, y}, text, x, y, false);
    }

    _openEntry(editing, text, x, y, centered) {
        this._editing = editing;
        this._entry.text = text;
        this._entry.hint_text = editing.mode === 'label' ? 'Label…' : 'Text…';
        this._entry.show();
        const [, width] = this._entry.get_preferred_width(-1);
        const [, height] = this._entry.get_preferred_height(width);
        const w = Math.max(160, width);
        this._entry.set_size(w, height);
        this._entry.set_position(
            Math.round(Math.min(Math.max(centered ? x - w / 2 : x, 0), CANVAS_WIDTH - w)),
            Math.round(Math.min(Math.max(centered ? y - height / 2 : y, 0), CANVAS_HEIGHT - height)));
        this._entry.grab_key_focus();
        this._entry.clutter_text.set_selection(0, -1);
        this._canvas.queue_repaint();
    }

    _commitText() {
        const editing = this._editing;
        if (!editing)
            return;
        this._editing = null;
        const text = this._entry.text.trim();
        this._entry.hide();

        const shapes = this._drawing.shapes;
        const s = shapes[editing.index];
        if (editing.mode === 'label') {
            if ((s.label ?? '') !== text) {
                this._drawing.checkpoint();
                s.label = text;
                this._changed();
            }
        } else if (s) {
            if (!text) {
                this._drawing.checkpoint();
                shapes.splice(editing.index, 1);
                this._selected = -1;
                this._changed();
            } else if (text !== s.text) {
                this._drawing.checkpoint();
                s.text = text;
                this._changed();
            }
        } else if (text) {
            this._drawing.checkpoint();
            shapes.push({t: 'text', c: this._color, s: TEXT_SIZE, x: editing.x, y: editing.y, text});
            this._changed();
        }
        this._canvas.queue_repaint();
        if (this.mapped)
            this.focusCanvas();
    }

    _cancelText() {
        if (!this._editing)
            return;
        this._editing = null;
        this._entry.hide();
        this._canvas.queue_repaint();
        this.focusCanvas();
    }

    _onDestroy() {
        this._endGesture();
        if (this._statusTimeout)
            GLib.source_remove(this._statusTimeout);
        this._statusTimeout = 0;
        this._settings.disconnect(this._gridChangedId);
        this._settings = null;
        releaseTextLayout();
    }
});
