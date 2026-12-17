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
 * its way in. The shipped sounds are Opus, which always decodes at 48 kHz,
 * and so does the usual PipeWire graph: mixing there keeps the resamplers
 * idle in the common case. */
const MIX_CAPS =
    'audio/x-raw,format=F32LE,rate=48000,channels=2,layout=interleaved';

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

/* GJS refuses to run JavaScript on a GStreamer streaming thread, so nothing
 * here may use pad-added handlers or pad probes, which is how Blanket does
 * it. gst_parse links the decoder's pads in C instead, and a branch learns
 * that its loop ended from a bus message, which arrives on the main loop.
 *
 * Unlinked pads are not ghosted automatically: that would also ghost
 * audioconvert's sink, which is unlinked until the decoder has a pad, and the
 * delayed link would then find nothing to link to. */
function makeBranch(source) {
    let bin;
    try {
        bin = Gst.parse_bin_from_description(
            `${source} ! audioconvert ! audioresample ! ` +
            `capsfilter caps=${MIX_CAPS} ! volume name=volume`, false);
    } catch (e) {
        console.error(`Ambiance: could not build a branch: ${e.message}`);
        return null;
    }

    const volume = bin.get_by_name('volume');
    bin.add_pad(Gst.GhostPad.new('src', volume.get_static_pad('src')));
    return {bin, volume};
}

class Branch {
    get ok() {
        return this.bin !== null;
    }

    get volume() {
        return this._volume.get_property('volume');
    }

    set volume(value) {
        this._volume.set_property('volume', value);
    }

    start() {
    }

    segmentDone() {
    }

    destroy() {
    }
}

/* A file played on an endless loop, by segment seeks: at the end of each
 * segment the decoder pauses instead of sending EOS, and a non-flushing seek
 * back to the start carries on without a gap in the mix. */
export class LoopBin extends Branch {
    constructor(uri) {
        super();
        this._uri = uri;
        this._retryId = 0;

        const parts = makeBranch('uridecodebin name=decoder');
        this.bin = parts?.bin ?? null;
        if (!parts)
            return;

        this._volume = parts.volume;
        this.bin.get_by_name('decoder').set_property('uri', uri);

        /* A bin keeps its children's SEGMENT_DONE to itself until every one of
         * them has finished, and the pipeline does the same across branches,
         * so with two loops of different lengths neither would ever be told.
         * Forwarded, each branch hears about its own. */
        this.bin.set_property('message-forward', true);
    }

    /* Called once the branch is in the pipeline. */
    start() {
        this._seekUntilDone(true, 0);
    }

    segmentDone() {
        this._seekUntilDone(false, 0);
    }

    _seekUntilDone(flush, attempt) {
        if (this._seek(flush))
            return;

        if (attempt >= LOOP_RETRIES) {
            console.error(
                `Ambiance: could not loop ${this._uri}, its duration is unknown`);
            return;
        }

        this._retryId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT, LOOP_RETRY_INTERVAL, () => {
                this._retryId = 0;
                this._seekUntilDone(flush, attempt + 1);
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

    destroy() {
        if (this._retryId) {
            GLib.Source.remove(this._retryId);
            this._retryId = 0;
        }
    }
}

/* Noise synthesised as it plays: no file, no decoder, no looping to get right. */
export class NoiseBin extends Branch {
    constructor(wave) {
        super();
        const parts = makeBranch(`audiotestsrc freq=100 wave=${wave}`);
        this.bin = parts?.bin ?? null;
        this._volume = parts?.volume;
    }
}
