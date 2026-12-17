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
 * fault ends this process and not the session, and the mix keeps playing
 * while the extension's UI is torn down for the lock screen.
 *
 * The extension starts it with `gjs -m` and a pipe on stdin, and it exits
 * when that pipe closes: if the shell goes away without stopping it, the
 * sound stops with it. */

import Gio from 'gi://Gio';
import GioUnix from 'gi://GioUnix';
import GLib from 'gi://GLib';
import GLibUnix from 'gi://GLibUnix';
import Gst from 'gi://Gst';
import System from 'system';

import {Wave} from '../lib/bins.js';
import {Player} from '../lib/player.js';

const BUS_NAME = 'io.github.sandbranch.Ambiance';
const OBJECT_PATH = '/io/github/sandbranch/Ambiance';

const INTERFACE = `
<node>
  <interface name="io.github.sandbranch.Ambiance1">
    <method name="SetVolume">
      <arg name="sound" type="s" direction="in"/>
      <arg name="volume" type="d" direction="in"/>
    </method>
    <method name="SetPlaying">
      <arg name="sound" type="s" direction="in"/>
      <arg name="playing" type="b" direction="in"/>
    </method>
    <property name="Playing" type="b" access="readwrite"/>
    <property name="Volume" type="d" access="readwrite"/>
    <!-- id, playing, volume, failed -->
    <property name="Sounds" type="a(sbdb)" access="read"/>
  </interface>
</node>`;

const NOISES = {
    white: Wave.WHITE_NOISE,
    pink: Wave.PINK_NOISE,
    brown: Wave.BROWN_NOISE,
};

class Engine {
    constructor(loop) {
        this._loop = loop;
        this._player = new Player();

        for (const [id, wave] of Object.entries(NOISES))
            this._player.add(id, {wave});
        for (const [id, uri] of this._recordings())
            this._player.add(id, {uri});

        this._dbus = Gio.DBusExportedObject.wrapJSObject(INTERFACE, this);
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

    /* Reached from stdin closing, a signal or the bus name going, often more
     * than one of them on the way out. */
    quit() {
        if (this._quitting)
            return;
        this._quitting = true;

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

const stdin = new GioUnix.InputStream({fd: 0, closeFd: false});
const watchStdin = () => stdin.read_bytes_async(64, GLib.PRIORITY_DEFAULT, null,
    (_stream, result) => {
        let bytes = null;
        try {
            bytes = stdin.read_bytes_finish(result);
        } catch (e) {
            console.error(`Ambiance: reading stdin failed: ${e.message}`);
        }

        if (bytes?.get_size())
            watchStdin();
        else
            engine.quit();
    });
watchStdin();

for (const signal of [2 /* SIGINT */, 15 /* SIGTERM */]) {
    GLibUnix.signal_add(GLib.PRIORITY_DEFAULT, signal, () => {
        engine.quit();
        return GLib.SOURCE_REMOVE;
    });
}

loop.run();
System.exit(0);
