#!@GJS@ -m
/* Ambiance - the audio engine, a process of its own.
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

/* Decoding happens here rather than in GNOME Shell, so a bad file or a codec
 * fault ends this process and not the session.
 *
 * The extension starts it with `gjs -m` and owns it from Claim to Release.
 * A released engine keeps playing for RELEASE_GRACE seconds and then exits,
 * unless Claim comes first. A new one waits START_GRACE seconds to be
 * claimed, so one started by an extension that was disabled before the engine
 * reached the bus does not run on with nobody to release it. That is for the lock screen: locking disables
 * every extension that does not run there, and GNOME Shell disables and
 * re-enables every extension enabled after those to keep their order, so
 * Ambiance sees disable() and enable() back to back. Killing the engine in
 * disable() would cut the sound at every lock; this way it carries on, and
 * an extension that really is disabled still leaves nothing running.
 *
 * It also exits when GNOME Shell leaves the bus, so a crashed shell does not
 * leave the sound playing with nothing to stop it. */

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GLibUnix from 'gi://GLibUnix';
import Gst from 'gi://Gst';
import System from 'system';

import {Wave} from '../lib/bins.js';
import {BUS_NAME, INTERFACE, OBJECT_PATH} from '../lib/dbus.js';
import {Player} from '../lib/player.js';

const RELEASE_GRACE = 2;
const START_GRACE = 10;

/* Named as Blanket names them, so each sound's icon is <id>-symbolic.svg. */
const NOISES = {
    'white-noise': Wave.WHITE_NOISE,
    'pink-noise': Wave.PINK_NOISE,
    'brown-noise': Wave.BROWN_NOISE,
};

class Engine {
    constructor(loop) {
        this._loop = loop;
        this._releaseId = 0;
        this._player = new Player();

        for (const [id, wave] of Object.entries(NOISES))
            this._player.add(id, {wave});
        for (const [id, uri] of this._recordings())
            this._player.add(id, {uri});

        this._dbus = Gio.DBusExportedObject.wrapJSObject(INTERFACE, this);
        this._expireIn(START_GRACE);
    }

    /* Every .opus file in the extension's sounds/, by name. */
    _recordings() {
        const dir = Gio.File.new_for_uri(import.meta.url)
            .get_parent().get_parent().get_child('sounds');
        const found = [];

        let children;
        try {
            children = dir.enumerate_children('standard::name',
                Gio.FileQueryInfoFlags.NONE, null);
        } catch (e) {
            console.error(`Ambiance: no sounds in ${dir.get_path()}: ${e.message}`);
            return found;
        }

        for (const info of children) {
            const name = info.get_name();
            if (name.endsWith('.opus'))
                found.push([name.slice(0, -5), dir.get_child(name).get_uri()]);
        }
        return found.sort();
    }

    export(connection) {
        this._dbus.export(connection, OBJECT_PATH);
    }

    /* Reached from a release running out, a signal, losing the bus name or
     * GNOME Shell leaving the bus, often more than one on the way out. */
    quit() {
        if (this._quitting)
            return;
        this._quitting = true;

        this.Claim();
        this._dbus.unexport();
        this._player.destroy();
        this._loop.quit();
    }

    _sound(id) {
        const sound = this._player.get(id);
        if (!sound) {
            throw new GLib.Error(Gio.DBusError, Gio.DBusError.INVALID_ARGS,
                `No sound called ${id}`);
        }
        return sound;
    }

    _soundsChanged() {
        this._dbus.emit_property_changed('Sounds',
            new GLib.Variant('a(sbdb)', this.Sounds));
    }

    Claim() {
        if (this._releaseId) {
            GLib.Source.remove(this._releaseId);
            this._releaseId = 0;
        }
    }

    Release() {
        this._expireIn(RELEASE_GRACE);
    }

    _expireIn(seconds) {
        this.Claim();
        this._releaseId = GLib.timeout_add_seconds(
            GLib.PRIORITY_DEFAULT, seconds, () => {
                this._releaseId = 0;
                this.quit();
                return GLib.SOURCE_REMOVE;
            });
    }

    SetVolume(id, volume) {
        this._sound(id).volume = Math.min(Math.max(volume, 0), 1);
        this._soundsChanged();
    }

    SetPlaying(id, playing) {
        this._sound(id).playing = playing;
        this._soundsChanged();
    }

    get Playing() {
        return this._player.playing;
    }

    set Playing(playing) {
        if (playing === this._player.playing)
            return;

        if (playing)
            this._player.play();
        else
            this._player.pause();
        this._dbus.emit_property_changed('Playing',
            new GLib.Variant('b', playing));
    }

    get Volume() {
        return this._player.volume;
    }

    set Volume(volume) {
        this._player.volume = Math.min(Math.max(volume, 0), 1);
        this._dbus.emit_property_changed('Volume',
            new GLib.Variant('d', this._player.volume));
    }

    get Sounds() {
        return this._player.sounds.map(s => [s.id, s.playing, s.volume, s.failed]);
    }
}

Gst.init(null);

const loop = new GLib.MainLoop(null, false);
const engine = new Engine(loop);

/* The newest engine takes the name and an older one, left over from a shell
 * that did not stop it, loses it and exits. */
Gio.bus_own_name(Gio.BusType.SESSION, BUS_NAME,
    Gio.BusNameOwnerFlags.ALLOW_REPLACEMENT | Gio.BusNameOwnerFlags.REPLACE,
    connection => engine.export(connection),
    null,
    () => engine.quit());

Gio.bus_watch_name(Gio.BusType.SESSION, 'org.gnome.Shell',
    Gio.BusNameWatcherFlags.NONE, null, () => engine.quit());

const SIGINT = 2, SIGTERM = 15;
for (const signal of [SIGINT, SIGTERM]) {
    GLibUnix.signal_add(GLib.PRIORITY_DEFAULT, signal, () => {
        engine.quit();
        return GLib.SOURCE_REMOVE;
    });
}

loop.run();
System.exit(0);
