/* Ambiance - the one pipeline every sound plays through.
 *
 * Copyright 2026 David
 *
 * Ported to GJS from Blanket's blanket/main_player.py and blanket/sound.py,
 * Copyright (C) 2020 Rafael Mardojai CM, GPL-3.0-or-later.
 * See docs/credits.md.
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

import GLib from 'gi://GLib';
import Gst from 'gi://Gst';

import {LoopBin, NoiseBin, cubicToLinear, linearToCubic} from './bins.js';

/* Seconds a silent sound keeps its decoder before it is released, so turning
 * a sound down and back up is instant but an idle one costs nothing. */
const DETACH_DELAY = 5;

/* One sound in the mix. Its branch exists only while it is audible, or for
 * DETACH_DELAY seconds after. */
class Sound {
    constructor(player, id, source) {
        this.id = id;
        this.failed = false;

        this._player = player;
        this._source = source;
        this._playing = false;
        this._volume = 1;
        this._branch = null;
        this._mixerPad = null;
        this._detachId = 0;
    }

    get playing() {
        return this._playing;
    }

    set playing(value) {
        this._playing = value;
        this.update();
    }

    /* Linear, 0 to 1, straight onto the branch's volume element. */
    get volume() {
        return this._volume;
    }

    set volume(value) {
        this._volume = value;
        this.update();
    }

    get audible() {
        return this._playing && this._volume > 0 && !this.failed;
    }

    get branch() {
        return this._branch;
    }

    update() {
        if (!this._player.playing)
            return;

        if (this.audible)
            this._up();
        else
            this._down();
    }

    _up() {
        this._cancelDetach();
        if (!this._branch)
            this._attach();
        if (this._branch)
            this._branch.volume = this._volume;
    }

    _down() {
        if (!this._branch)
            return;

        this._branch.volume = 0;
        if (!this._detachId) {
            this._detachId = GLib.timeout_add_seconds(
                GLib.PRIORITY_DEFAULT, DETACH_DELAY, () => {
                    this._detachId = 0;
                    this.release();
                    return GLib.SOURCE_REMOVE;
                });
        }
    }

    _attach() {
        const branch = this._source.uri
            ? new LoopBin(this._source.uri)
            : new NoiseBin(this._source.wave);

        if (!branch.ok) {
            branch.destroy();
            this.failed = true;
            return;
        }

        this._mixerPad = this._player.attach(branch);
        if (this._mixerPad)
            this._branch = branch;
        else
            this.failed = true;
    }

    release() {
        this._cancelDetach();
        if (!this._branch)
            return;

        this._player.detach(this._branch, this._mixerPad);
        this._branch = null;
        this._mixerPad = null;
    }

    _cancelDetach() {
        if (this._detachId) {
            GLib.Source.remove(this._detachId);
            this._detachId = 0;
        }
    }
}

/* All sounds are branches into one audiomixer, decoded into one stream and
 * sent to one sink. */
export class Player {
    /* `sink` replaces autoaudiosink, so tools/ can record the mix to a file
     * and measure it rather than listen to it. */
    constructor({sink = null} = {}) {
        this.playing = false;

        this._sounds = new Map();
        this._branches = 0;
        this._recoverId = 0;
        this._tearingDown = false;

        this.pipeline = Gst.Pipeline.new('ambiance');
        this._mixer = Gst.ElementFactory.make('audiomixer', null);
        const convert = Gst.ElementFactory.make('audioconvert', null);
        const resample = Gst.ElementFactory.make('audioresample', null);
        this._master = Gst.ElementFactory.make('volume', null);
        sink ??= Gst.ElementFactory.make('autoaudiosink', null);

        if (!this._mixer || !convert || !resample || !this._master || !sink)
            throw new Error('Could not create the GStreamer playback elements');

        for (const element of [this._mixer, convert, resample, this._master, sink])
            this.pipeline.add(element);

        this._mixer.link(convert);
        convert.link(resample);
        resample.link(this._master);
        this._master.link(sink);

        this._bus = this.pipeline.get_bus();
        this._bus.add_signal_watch();
        this._busIds = [
            this._bus.connect('message::error',
                (_bus, message) => this._onError(message)),
            this._bus.connect('message::element',
                (_bus, message) => this._onElement(message)),
        ];
    }

    /* Master volume is cubic, the way a volume slider is expected to feel. */
    get volume() {
        return linearToCubic(this._master.get_property('volume'));
    }

    set volume(value) {
        this._master.set_property('volume', cubicToLinear(value));
    }

    /* `source` is {wave} for synthesised noise or {uri} for a looped file. */
    add(id, source) {
        const sound = new Sound(this, id, source);
        this._sounds.set(id, sound);
        return sound;
    }

    get(id) {
        return this._sounds.get(id);
    }

    get sounds() {
        return [...this._sounds.values()];
    }

    play() {
        this.playing = true;
        this._sync();
        for (const sound of this._sounds.values())
            sound.update();
    }

    pause() {
        this.playing = false;
        this._sync();
    }

    attach(branch) {
        this.pipeline.add(branch.bin);

        const mixerPad = this._mixer.request_pad_simple('sink_%u');
        const srcPad = branch.bin.get_static_pad('src');
        if (!mixerPad || !srcPad) {
            this.pipeline.remove(branch.bin);
            branch.destroy();
            return null;
        }

        /* The mixer works in running time, so a branch joining a pipeline that
         * has already advanced would be mixed in the past and dropped. */
        srcPad.set_offset(this._branchOffset());
        srcPad.link(mixerPad);

        this._branches++;
        this._sync();
        branch.bin.sync_state_with_parent();
        branch.start();

        return mixerPad;
    }

    /* Blanket blocks the branch with an idle probe first, but a probe runs on
     * a streaming thread and GJS will not call into JavaScript from one. A
     * branch is only a source, so stopping it is enough: once it is in NULL
     * nothing pushes into the mixer pad, and that pad can go. */
    detach(branch, mixerPad) {
        branch.bin.set_state(Gst.State.NULL);
        branch.bin.get_static_pad('src').unlink(mixerPad);
        this._mixer.release_request_pad(mixerPad);
        this.pipeline.remove(branch.bin);
        branch.destroy();

        this._branches--;
        this._sync();
    }

    _branchOffset() {
        const [, state] = this.pipeline.get_state(0);
        let offset;

        if (state === Gst.State.PLAYING)
            offset = this.pipeline.get_current_running_time();
        else if (state === Gst.State.PAUSED)
            offset = this.pipeline.get_start_time();
        else
            return 0;

        /* GST_CLOCK_TIME_NONE is 2^64 - 1, which a JS number cannot hold, and
         * GJS warns on every read of the constant. A real running time is far
         * below 2^53. */
        return offset < Number.MAX_SAFE_INTEGER ? offset : 0;
    }

    _sync() {
        if (this._tearingDown)
            return;

        let state;
        /* An audiomixer with no pads never prerolls, and would leave the next
         * branch attached stuck with it. */
        if (this._branches === 0)
            state = Gst.State.NULL;
        else if (this.playing)
            state = Gst.State.PLAYING;
        else
            state = Gst.State.PAUSED;

        this.pipeline.set_state(state);
    }

    _onElement(message) {
        if (message.get_structure().get_name() !== 'GstBinForwarded')
            return;

        const forwarded = message.get_structure().get_value('message');
        if (forwarded.type === Gst.MessageType.SEGMENT_DONE)
            this._branchOf(message.src)?.segmentDone();
    }

    _onError(message) {
        /* Still queued on the bus from a branch that has since been removed. */
        if (!this._inPipeline(message.src))
            return;

        /* Every sound shares this pipeline, so one unreadable file would
         * otherwise take the whole mix down with it. */
        const branch = this._branchOf(message.src);
        const sound = this.sounds.find(s => branch && s.branch === branch);
        if (sound)
            sound.failed = true;

        /* One fault posts several errors, the first saying what went wrong;
         * one recovery covers them all. */
        if (!this._recoverId) {
            const [error, debug] = message.parse_error();
            console.error(`Ambiance: playback failed: ${error.message}\n${debug}`);

            this._recoverId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
                this._recoverId = 0;
                this._recover();
                return GLib.SOURCE_REMOVE;
            });
        }
    }

    /* GStreamer will not resume a pipeline that reported an error, so it goes
     * through NULL and the surviving sounds are attached again. The whole
     * pipeline goes down first: detaching branches one by one would block on
     * threads the stalled mixer still holds. */
    _recover() {
        this._releaseAll();

        for (const sound of this._sounds.values())
            sound.update();
    }

    _inPipeline(element) {
        for (; element; element = element.get_parent()) {
            if (element === this.pipeline)
                return true;
        }
        return false;
    }

    _branchOf(element) {
        const branches = this.sounds.map(s => s.branch).filter(b => b);
        for (; element; element = element.get_parent()) {
            const branch = branches.find(b => b.bin === element);
            if (branch)
                return branch;
        }
        return null;
    }

    /* With the pipeline in NULL every release tears its branch down at once,
     * and none of them may bring the pipeline back up on the way. */
    _releaseAll() {
        this._tearingDown = true;
        this.pipeline.set_state(Gst.State.NULL);

        for (const sound of this._sounds.values())
            sound.release();

        this._branches = 0;
        this._tearingDown = false;
    }

    destroy() {
        this._releaseAll();
        this._sounds.clear();

        if (this._recoverId) {
            GLib.Source.remove(this._recoverId);
            this._recoverId = 0;
        }

        for (const id of this._busIds)
            this._bus.disconnect(id);
        this._bus.remove_signal_watch();
    }
}
