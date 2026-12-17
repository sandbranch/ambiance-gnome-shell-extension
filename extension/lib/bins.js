/* Ambiance - one GStreamer branch per sound, feeding a shared mixer.
 *
 * Copyright 2026 David
 *
 * Ported to GJS from Blanket's blanket/audio/bins.py,
 * Copyright (C) 2026 Rafael Mardojai CM, GPL-3.0-or-later.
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

/* A sound whose duration is not known yet cannot be looped, so wait for it. */
const LOOP_RETRY_INTERVAL = 200;
const LOOP_RETRIES = 25;

/* Every branch reaches the mixer in this format. audiomixer does not convert
 * between formats, so a file recorded at another rate has to be resampled on
 * its way in; mixing at the rate the sounds already use keeps the resamplers
 * idle in the common case. */
const MIX_CAPS =
    'audio/x-raw,format=F32LE,rate=44100,channels=2,layout=interleaved';

/* audiotestsrc's wave enum, by value: GJS will not accept the nick strings
 * that Python's gi converts for you. From `gst-inspect-1.0 audiotestsrc`,
 * GStreamer 1.28. */
export const Wave = {
    WHITE_NOISE: 5,
    PINK_NOISE: 6,
    BROWN_NOISE: 10,
};

/* GStreamer's own linear/cubic conversion lives in GstAudio, and pulling that
 * typelib in is the single most reported way Focusli failed to start ("Typelib
 * file for namespace 'GstAudio' not found"). It is two lines of arithmetic, so
 * it is done here and the engine needs nothing but Gst itself. */
export function cubicToLinear(value) {
    return value ** 3;
}

export function linearToCubic(value) {
    return value ** (1 / 3);
}

/* Shared tail of every branch: whatever produces audio is linked into
 * audioconvert -> audioresample -> capsfilter -> volume, and the volume
 * element's src pad is ghosted as the bin's own. Returns the elements the
 * caller still needs to reach. */
function buildBranch(bin) {
    const convert = Gst.ElementFactory.make('audioconvert', null);
    const resample = Gst.ElementFactory.make('audioresample', null);
    const caps = Gst.ElementFactory.make('capsfilter', null);
    const volume = Gst.ElementFactory.make('volume', null);

    if (!convert || !resample || !caps || !volume)
        return null;

    caps.set_property('caps', Gst.Caps.from_string(MIX_CAPS));

    for (const element of [convert, resample, caps, volume])
        bin.add(element);

    convert.link(resample);
    resample.link(caps);
    caps.link(volume);

    const volPad = volume.get_static_pad('src');
    if (!volPad)
        return null;
    bin.add_pad(Gst.GhostPad.new('src', volPad));

    return {convert, volume};
}

/* A file played on an endless loop.
 *
 * The branch has no sink of its own, so the pipeline never posts SEGMENT_DONE
 * for it and the usual bus-message approach does not work. The event is caught
 * as it leaves the branch instead, on a pad probe. */
export class LoopBin {
    constructor(uri) {
        this.bin = new Gst.Bin();
        this.ok = false;

        this._uri = uri;
        this._looping = false;
        this._retryId = 0;
        this._idleIds = new Set();

        const decoder = Gst.ElementFactory.make('uridecodebin', null);
        if (!decoder) {
            console.error(`Ambiance: could not create uridecodebin for ${uri}`);
            return;
        }
        decoder.set_property('uri', uri);
        this.bin.add(decoder);

        const parts = buildBranch(this.bin);
        if (!parts) {
            console.error(`Ambiance: could not build the branch for ${uri}`);
            return;
        }

        this._convert = parts.convert;
        this._volume = parts.volume;

        /* uridecodebin only grows its src pad once it knows what it decoded. */
        decoder.connect('pad-added', (_decoder, pad) => this._onPadAdded(pad));
        this.ok = true;
    }

    get volume() {
        return this._volume.get_property('volume');
    }

    set volume(value) {
        this._volume.set_property('volume', value);
    }

    _onPadAdded(pad) {
        const sinkPad = this._convert.get_static_pad('sink');
        if (sinkPad && !sinkPad.is_linked())
            pad.link(sinkPad);

        const srcPad = this.bin.get_static_pad('src');
        if (!srcPad)
            return;

        /* Seeking before the caps are negotiated fails, so wait for data. */
        srcPad.add_probe(Gst.PadProbeType.BUFFER, () => {
            this._defer(() => this._startLoop(0));
            return Gst.PadProbeReturn.REMOVE;
        });
        srcPad.add_probe(Gst.PadProbeType.EVENT_DOWNSTREAM,
            (_pad, info) => this._onBranchEvent(info));
    }

    _onBranchEvent(info) {
        const event = info.get_event();
        if (!event)
            return Gst.PadProbeReturn.OK;

        if (event.type === Gst.EventType.SEGMENT_DONE) {
            this._defer(() => this._restartLoop(0));
            return Gst.PadProbeReturn.DROP;
        }

        /* Letting EOS through would end the whole shared pipeline. */
        if (event.type === Gst.EventType.EOS)
            return Gst.PadProbeReturn.DROP;

        return Gst.PadProbeReturn.OK;
    }

    _startLoop(attempt) {
        if (this._looping)
            return;

        if (this._seek(true))
            this._looping = true;
        else
            this._retry(a => this._startLoop(a), attempt);
    }

    _restartLoop(attempt) {
        if (!this._seek(false))
            this._retry(a => this._restartLoop(a), attempt);
    }

    /* Try again later when the duration is not known yet. Retrying from the
     * idle callback itself would only spin the main loop, and a sound whose
     * duration never resolves would spin it forever. */
    _retry(callback, attempt) {
        if (attempt >= LOOP_RETRIES) {
            console.error(
                `Ambiance: could not loop ${this._uri}, its duration is unknown`);
            return;
        }

        this._retryId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT, LOOP_RETRY_INTERVAL, () => {
                this._retryId = 0;
                callback(attempt + 1);
                return GLib.SOURCE_REMOVE;
            });
    }

    _seek(flush) {
        /* The segment has to be given an explicit end: seeking before the
         * duration is known would leave an empty one, looping on itself. */
        const [known, duration] = this.bin.query_duration(Gst.Format.TIME);
        if (!known || duration <= 0)
            return false;

        let flags = Gst.SeekFlags.SEGMENT;
        if (flush)
            flags |= Gst.SeekFlags.FLUSH;

        return this.bin.seek(1.0, Gst.Format.TIME, flags,
            Gst.SeekType.SET, 0, Gst.SeekType.SET, duration);
    }

    /* States cannot be changed from a streaming thread, so the pad probes hand
     * back here. Every source is tracked: the shell tears an extension down
     * without warning and a stray timeout would outlive it. */
    _defer(fn) {
        const id = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._idleIds.delete(id);
            fn();
            return GLib.SOURCE_REMOVE;
        });
        this._idleIds.add(id);
    }

    destroy() {
        if (this._retryId) {
            GLib.Source.remove(this._retryId);
            this._retryId = 0;
        }
        for (const id of this._idleIds)
            GLib.Source.remove(id);
        this._idleIds.clear();
    }
}

/* Noise synthesised as it plays: no file, no decoder, no looping to get right. */
export class NoiseBin {
    constructor(wave) {
        this.bin = new Gst.Bin();
        this.ok = false;

        const noise = Gst.ElementFactory.make('audiotestsrc', null);
        if (!noise) {
            console.error('Ambiance: could not create audiotestsrc');
            return;
        }
        noise.set_property('freq', 100);
        noise.set_property('wave', wave);
        this.bin.add(noise);

        const parts = buildBranch(this.bin);
        if (!parts) {
            console.error('Ambiance: could not build the noise branch');
            return;
        }

        noise.link(parts.convert);
        this._volume = parts.volume;
        this.ok = true;
    }

    get volume() {
        return this._volume.get_property('volume');
    }

    set volume(value) {
        this._volume.set_property('volume', value);
    }

    destroy() {
    }
}
