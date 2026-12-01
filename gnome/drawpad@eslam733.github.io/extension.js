import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {DrawPad} from './pad.js';

// Canvas size: about half the primary monitor, within sensible bounds.
function canvasSize() {
    const monitor = Main.layoutManager.primaryMonitor;
    const width = monitor ? monitor.width : 1600;
    const height = monitor ? monitor.height : 900;
    return {
        width: Math.round(Math.min(1180, Math.max(720, width * 0.58))),
        height: Math.round(Math.min(720, Math.max(380, height * 0.56))),
    };
}

const Indicator = GObject.registerClass(
    class Indicator extends PanelMenu.Button {
        constructor(extension) {
            super(0.5, 'Draw Pad');

            this.add_child(
                new St.Icon({
                    gicon: Gio.icon_new_for_string(`${extension.path}/icons/drawpad-symbolic.svg`),
                    style_class: 'system-status-icon',
                })
            );

            const item = new PopupMenu.PopupBaseMenuItem({
                reactive: false,
                can_focus: false,
                style_class: 'drawpad-item',
            });
            this._pad = new DrawPad(extension.getSettings(), canvasSize());
            item.add_child(this._pad);
            this.menu.addMenuItem(item);

            // An AI agent (through the MCP server) can ask the pad to show or hide itself.
            this._pad.connectObject(
                'show-requested',
                () => this.menu.open(),
                'hide-requested',
                () => this.menu.close(),
                'toggle-requested',
                () => this.menu.toggle(),
                this
            );
            this.menu.connectObject('open-state-changed', (menu, open) => this._pad.setShown(open), this);

            // The panel's menu manager closes the menu on Escape in the capture phase, before
            // the pad sees the key. Connected here, before addToStatusArea() adds the manager's
            // handler, this runs first and lets the pad use Escape when it has something to cancel.
            this.menu.actor.connectObject(
                'captured-event',
                (actor, event) => {
                    if (
                        event.type() === Clutter.EventType.KEY_PRESS &&
                        event.get_key_symbol() === Clutter.KEY_Escape &&
                        this._pad.handleEscape()
                    )
                        return Clutter.EVENT_STOP;
                    return Clutter.EVENT_PROPAGATE;
                },
                this
            );
        }
    }
);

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
