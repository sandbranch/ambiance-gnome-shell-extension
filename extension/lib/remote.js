/* Ambiance - the extension's side of the engine: starting or claiming it,
 * giving it the saved mix, and saving what it plays.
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

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {BUS_NAME, INTERFACE, OBJECT_PATH} from './dbus.js';

const EngineProxy = Gio.DBusProxy.makeProxyWrapper(INTERFACE);

/* An engine that dies as it starts would otherwise be started for ever. */
const MAX_STARTS = 3;

const DEFAULT_VOLUME = 0.5;

/* The engine is the one source of truth for what is playing: the menu asks it
 * for changes, and draws and saves only what it reports back. */
export class Engine {
    constructor(extensionPath, settings, onChanged) {
        this._script = GLib.build_filenamev(
            [extensionPath, 'engine', 'ambiance-engine.js']);
        this._settings = settings;
        this._onChanged = onChanged;
        this._proxy = null;
        this._ready = false;
        this._starts = 0;
        this._watchId = 0;
        this._changedId = 0;
    }

    start() {
        /* Called back at once either way: appeared if an engine is already
         * running (left playing through a lock, say), vanished if not. */
        this._watchId = Gio.bus_watch_name(Gio.BusType.SESSION, BUS_NAME,
            Gio.BusNameWatcherFlags.NONE,
            () => this._onAppeared().catch(e => console.error(`Ambiance: ${e.message}`)),
            () => this._onVanished());
    }

    stop() {
        if (this._watchId) {
            Gio.bus_unwatch_name(this._watchId);
            this._watchId = 0;
        }

        if (this._proxy) {
            this._disconnect();
            this._proxy.ReleaseAsync().catch(() => {});
            this._proxy = null;
        }
        this._ready = false;
    }

    /* Not connected yet while the saved mix is still being restored. */
    _disconnect() {
        if (this._changedId) {
            this._proxy.disconnect(this._changedId);
            this._changedId = 0;
        }
    }

    get ready() {
        return this._ready;
    }

    /* [{id, playing, volume, failed}], in the engine's order. */
    get sounds() {
        if (!this._ready)
            return [];
        return this._proxy.Sounds.map(([id, playing, volume, failed]) =>
            ({id, playing, volume, failed}));
    }

    get playing() {
        return this._ready && this._proxy.Playing;
    }

    set playing(value) {
        if (this._ready)
            this._proxy.Playing = value;
    }

    get volume() {
        return this._ready ? this._proxy.Volume : this._settings.get_double('volume');
    }

    set volume(value) {
        if (this._ready)
            this._proxy.Volume = value;
    }

    setSoundPlaying(id, playing) {
        if (!this._ready)
            return;

        this._proxy.SetPlayingAsync(id, playing).catch(logFailure);
        /* Switching a sound on is asking to hear it. */
        if (playing && !this._proxy.Playing)
            this._proxy.Playing = true;
    }

    setSoundVolume(id, volume) {
        if (this._ready)
            this._proxy.SetVolumeAsync(id, volume).catch(logFailure);
    }

    _onVanished() {
        if (this._proxy) {
            this._disconnect();
            this._proxy = null;
            this._ready = false;
            this._onChanged();
        }

        if (this._starts >= MAX_STARTS) {
            console.error('Ambiance: the engine keeps stopping; not starting it again');
            return;
        }

        this._starts++;
        try {
            /* GSubprocess reaps the child itself when it exits. */
            Gio.Subprocess.new(['gjs', '-m', this._script],
                Gio.SubprocessFlags.NONE);
        } catch (e) {
            console.error(`Ambiance: could not start the engine: ${e.message}`);
        }
    }

    async _onAppeared() {
        const proxy = await EngineProxy.newAsync(
            Gio.DBus.session, BUS_NAME, OBJECT_PATH);
        if (!this._watchId)
            return;

        this._proxy = proxy;
        await proxy.ClaimAsync();
        if (this._proxy !== proxy)
            return;

        /* Every call below makes the engine report a change. Saving those as
         * they arrive would overwrite the saved mix with the half of it
         * restored so far, so nothing is saved until all of it is back. */
        const on = this._settings.get_strv('sounds-on');
        const volumes = this._settings.get_value('sound-volumes').deepUnpack();
        await Promise.all(proxy.Sounds.flatMap(([id]) => [
            proxy.SetVolumeAsync(id, volumes[id] ?? DEFAULT_VOLUME),
            proxy.SetPlayingAsync(id, on.includes(id)),
        ]));
        proxy.Volume = this._settings.get_double('volume');
        /* An engine this enable started (a login, say) comes up paused, with
         * the saved mix ready for the play button. One already running was
         * left playing or paused through a lock, and stays as it was. */
        proxy.Playing = this._starts === 0 && this._settings.get_boolean('playing');

        if (this._proxy !== proxy)
            return;

        this._changedId = proxy.connect('g-properties-changed', () => {
            this._save();
            this._onChanged();
        });
        this._ready = true;
        this._onChanged();
    }

    _save() {
        const sounds = this.sounds;
        this._settings.set_strv('sounds-on',
            sounds.filter(s => s.playing).map(s => s.id));
        this._settings.set_value('sound-volumes', new GLib.Variant('a{sd}',
            Object.fromEntries(sounds.map(s => [s.id, s.volume]))));
        this._settings.set_double('volume', this._proxy.Volume);
        this._settings.set_boolean('playing', this._proxy.Playing);
    }
}

function logFailure(e) {
    console.error(`Ambiance: the engine refused a change: ${e.message}`);
}
