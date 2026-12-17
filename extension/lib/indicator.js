/* Ambiance - the panel button and its menu: play, master volume, and a grid
 * of sounds, each a toggle with its own volume.
 *
 * Copyright 2026 David
 *
 * The grid follows the layout of Blanket's window, by Rafael Mardojai CM.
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

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {Slider} from 'resource:///org/gnome/shell/ui/slider.js';

const COLUMNS = 4;

/* A slider that reports only what the user does to it. Values the engine
 * reports back are set without being sent again: the master volume goes
 * through a cube and a cube root on the way, and an echo that differs in the
 * last bit would otherwise go round for ever. While the handle is held, the
 * engine's reports of earlier positions are not applied at all, or they would
 * pull it back under the pointer. */
const VolumeSlider = GObject.registerClass(
class AmbianceVolumeSlider extends Slider {
    _init(value, onChange) {
        super._init(value);
        this._syncing = false;
        this._held = false;

        this.connect('notify::value', () => {
            if (!this._syncing)
                onChange(this.value);
        });
        this.connect('drag-begin', () => (this._held = true));
        this.connect('drag-end', () => (this._held = false));
    }

    sync(value) {
        if (this._held)
            return;

        this._syncing = true;
        this.value = value;
        this._syncing = false;
    }
});

const TITLES = {
    'birds': () => _('Birds'),
    'boat': () => _('Boat'),
    'city': () => _('City'),
    'coffee-shop': () => _('Coffee Shop'),
    'fireplace': () => _('Fireplace'),
    'rain': () => _('Rain'),
    'storm': () => _('Storm'),
    'stream': () => _('Stream'),
    'summer-night': () => _('Summer Night'),
    'train': () => _('Train'),
    'waves': () => _('Waves'),
    'wind': () => _('Wind'),
    'white-noise': () => _('White Noise'),
    'pink-noise': () => _('Pink Noise'),
    'brown-noise': () => _('Brown Noise'),
};

/* One sound: a toggle showing its icon and name, and its volume under it. */
const Tile = GObject.registerClass(
class AmbianceTile extends St.BoxLayout {
    _init(sound, iconDir, engine) {
        super._init({
            style_class: 'ambiance-tile',
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
        });

        this._id = sound.id;

        const face = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL});
        face.add_child(new St.Icon({
            gicon: Gio.FileIcon.new(iconDir.get_child(`${sound.id}-symbolic.svg`)),
            fallback_icon_name: 'audio-x-generic-symbolic',
            style_class: 'ambiance-tile-icon',
        }));
        face.add_child(new St.Label({
            text: TITLES[sound.id]?.() ?? sound.id,
            style_class: 'ambiance-tile-title',
        }));

        this._toggle = new St.Button({
            style_class: 'ambiance-tile-button',
            toggle_mode: true,
            can_focus: true,
            child: face,
        });
        this._toggle.connect('clicked',
            () => engine.setSoundPlaying(this._id, this._toggle.checked));
        this.add_child(this._toggle);

        this._slider = new VolumeSlider(sound.volume,
            value => engine.setSoundVolume(this._id, value));
        this._slider.add_style_class_name('ambiance-tile-slider');
        this._slider.accessible_name = TITLES[sound.id]?.() ?? sound.id;
        this.add_child(this._slider);

        this.update(sound);
    }

    update(sound) {
        this._toggle.checked = sound.playing;
        this._toggle.reactive = !sound.failed;
        if (sound.failed)
            this.add_style_class_name('ambiance-tile-failed');
        this._slider.sync(sound.volume);
    }
});

export const Indicator = GObject.registerClass(
class AmbianceIndicator extends PanelMenu.Button {
    _init(extension, engine) {
        super._init(0.5, _('Ambiance'));

        this._engine = engine;
        this._iconDir = extension.dir.get_child('icons');
        this._tiles = new Map();

        this._icon = new St.Icon({
            gicon: Gio.FileIcon.new(this._iconDir.get_child('ambiance-symbolic.svg')),
            style_class: 'system-status-icon',
        });
        this.add_child(this._icon);

        const header = new PopupMenu.PopupBaseMenuItem({
            reactive: false,
            can_focus: false,
            style_class: 'ambiance-header',
        });
        this._playIcon = new St.Icon({icon_name: 'media-playback-start-symbolic'});
        this._playButton = new St.Button({
            style_class: 'icon-button',
            can_focus: true,
            child: this._playIcon,
        });
        this._playButton.connect('clicked',
            () => (engine.playing = !engine.playing));
        header.add_child(this._playButton);

        header.add_child(new St.Icon({
            icon_name: 'audio-volume-high-symbolic',
            style_class: 'popup-menu-icon',
        }));
        this._volume = new VolumeSlider(engine.volume,
            value => (engine.volume = value));
        this._volume.accessible_name = _('Volume');
        header.add_child(this._volume);
        this.menu.addMenuItem(header);

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        const body = new PopupMenu.PopupBaseMenuItem({
            reactive: false,
            can_focus: false,
        });
        this._grid = new St.Widget({
            layout_manager: new Clutter.GridLayout({column_homogeneous: true}),
            x_expand: true,
        });
        body.add_child(this._grid);
        this.menu.addMenuItem(body);

        this._waiting = new St.Label({
            text: _('Starting…'),
            style_class: 'ambiance-waiting',
        });
        this._grid.layout_manager.attach(this._waiting, 0, 0, COLUMNS, 1);

        this.sync();
    }

    /* Called whenever the engine reports a change. */
    sync() {
        const engine = this._engine;
        const sounds = engine.sounds;

        this._waiting.visible = !engine.ready;
        this._playButton.reactive = engine.ready;
        this._playIcon.icon_name = engine.playing
            ? 'media-playback-pause-symbolic'
            : 'media-playback-start-symbolic';
        this._playButton.accessible_name = engine.playing ? _('Pause') : _('Play');
        this._volume.sync(engine.volume);

        /* Nothing to hear: the panel icon says so by fading. */
        if (engine.playing && sounds.some(s => s.playing && s.volume > 0))
            this._icon.remove_style_class_name('ambiance-idle');
        else
            this._icon.add_style_class_name('ambiance-idle');

        if (!this._tiles.size && sounds.length)
            this._buildTiles(sounds);
        for (const sound of sounds)
            this._tiles.get(sound.id)?.update(sound);
    }

    /* The recordings first, as Blanket has them, and the noises after. */
    _buildTiles(sounds) {
        const noise = s => s.id.endsWith('-noise');
        const ordered = [...sounds.filter(s => !noise(s)), ...sounds.filter(noise)];

        ordered.forEach((sound, i) => {
            const tile = new Tile(sound, this._iconDir, this._engine);
            this._grid.layout_manager.attach(tile,
                i % COLUMNS, 1 + Math.floor(i / COLUMNS), 1, 1);
            this._tiles.set(sound.id, tile);
        });
    }
});
