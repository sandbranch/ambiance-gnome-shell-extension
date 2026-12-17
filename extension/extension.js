/* Ambiance - layer ambient sounds from the GNOME panel.
 *
 * Copyright 2026 David
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <http://www.gnu.org/licenses/>.
 */

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {Indicator} from './lib/indicator.js';
import {Engine} from './lib/remote.js';

export default class AmbianceExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._engine = new Engine(this.path, this._settings,
            () => this._indicator?.sync());
        this._indicator = new Indicator(this, this._engine);
        Main.panel.addToStatusArea(this.uuid, this._indicator);

        this._sessionId = Main.sessionMode.connect('updated',
            () => this._syncSession());
        this._syncSession();

        this._engine.start();
    }

    /* Ambiance runs on the lock screen so the sound can carry on there, but
     * its menu has no business being opened by whoever is at the keyboard. */
    _syncSession() {
        const locked = Main.sessionMode.isLocked;
        if (locked)
            this._indicator.menu.close();
        this._indicator.visible = !locked;
    }

    disable() {
        Main.sessionMode.disconnect(this._sessionId);
        this._sessionId = 0;

        this._indicator.destroy();
        this._indicator = null;

        /* Releases rather than stops the engine: see ambiance-engine.js. */
        this._engine.stop();
        this._engine = null;
        this._settings = null;
    }
}
