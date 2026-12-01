import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {DrawPad} from './pad.js';

const Indicator = GObject.registerClass(
class Indicator extends PanelMenu.Button {
    constructor(extension) {
        super(0.5, 'Draw Pad');

        this.add_child(new St.Icon({
            gicon: Gio.icon_new_for_string(`${extension.path}/icons/drawpad-symbolic.svg`),
            style_class: 'system-status-icon',
        }));

        const item = new PopupMenu.PopupBaseMenuItem({
            reactive: false,
            can_focus: false,
            style_class: 'drawpad-item',
        });
        this._pad = new DrawPad(extension.getSettings());
        item.add_child(this._pad);
        this.menu.addMenuItem(item);

        this.menu.connectObject('open-state-changed', (menu, open) => {
            if (open)
                this._pad.focusCanvas();
            else
                this._pad.finishEditing();
        }, this);
    }
});

export default class DrawPadExtension extends Extension {
    enable() {
        this._indicator = new Indicator(this);
        Main.panel.addToStatusArea(this.uuid, this._indicator);
    }

    disable() {
        this._indicator.destroy();
        this._indicator = null;
    }
}
