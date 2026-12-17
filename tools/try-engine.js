#!/usr/bin/env -S gjs -m
/* Run the engine from a terminal, no shell restart.
 *
 *   tools/try-engine.js                a scripted session, aloud
 *   tools/try-engine.js --loop FILE    with FILE as the looped sound in it
 *   tools/try-engine.js --hold         keep the last mix playing until Ctrl+C
 *   tools/try-engine.js --play FILE    loop FILE alone at full volume until
 *                                      Ctrl+C, printing each time it wraps
 *   tools/try-engine.js --meter ...    print the mix's loudness four times a
 *                                      second instead of playing it
 *
 * FILE is a path or a URI. Every line carries the time since start.
 */

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GLibUnix from 'gi://GLibUnix';
import Gst from 'gi://Gst';
import System from 'system';

import {Wave} from '../extension/lib/bins.js';
import {Player} from '../extension/lib/player.js';

Gst.init(null);

const args = [...ARGV];
const option = name => {
    const i = args.indexOf(name);
    return i >= 0 ? Gio.File.new_for_commandline_arg(args[i + 1]).get_uri() : null;
};
const meter = args.includes('--meter');
const hold = args.includes('--hold');
const loopUri = option('--loop');
const playUri = option('--play');

/* fakesink has to keep to the clock, or the mix would run as fast as the CPU
 * allows and the steps below, timed in real seconds, would land anywhere. */
const sink = meter
    ? Gst.parse_bin_from_description(
        'level interval=250000000 ! fakesink sync=true', true)
    : null;

const player = new Player({sink});
const loop = new GLib.MainLoop(null, false);
const start = GLib.get_monotonic_time();

function log(text) {
    const t = (GLib.get_monotonic_time() - start) / 1e6;
    print(`${t.toFixed(2).padStart(6)}  ${text}`);
}

function stop() {
    player.destroy();
    loop.quit();
}

player.pipeline.get_bus().connect('message::element', (_bus, message) => {
    const structure = message.get_structure();

    if (structure.get_name() === 'GstBinForwarded') {
        const forwarded = structure.get_value('message');
        if (forwarded.type === Gst.MessageType.SEGMENT_DONE)
            log('  wrapped to the start');
    } else if (structure.get_name() === 'level') {
        /* The rms field is a GValueArray, which GJS hands over opaque. */
        const rms = structure.to_string().match(/rms=\(GValueArray\)< ([-\d.e]+)/);
        const db = Number(rms?.[1] ?? -Infinity);
        log(`${db.toFixed(1).padStart(7)} dB  ${'#'.repeat(Math.max(0, Math.round((db + 60) / 2)))}`);
    }
});

const session = [
    [0, 'brown noise at 0.5', () => {
        player.add('brown', {wave: Wave.BROWN_NOISE});
        player.get('brown').volume = 0.5;
        player.get('brown').playing = true;
        player.play();
    }],
    [2, 'pink noise joins at 0.5', () => {
        player.add('pink', {wave: Wave.PINK_NOISE});
        player.get('pink').volume = 0.5;
        player.get('pink').playing = true;
    }],
    [4, 'brown and pink to 0, branches kept for now', () => {
        player.get('brown').volume = 0;
        player.get('pink').playing = false;
    }],
    [5, 'looped file at 0.5', () => {
        if (!loopUri) {
            log('  skipped, no --loop given');
            return;
        }
        player.add('file', {uri: loopUri});
        player.get('file').volume = 0.5;
        player.get('file').playing = true;
    }],
    [7, 'a file that does not exist', () => {
        player.add('missing', {uri: 'file:///nonexistent/ambiance.ogg'});
        player.get('missing').playing = true;
    }],
    [10, 'branches still attached', () => {
        for (const sound of player.sounds)
            log(`  ${sound.id}: ${sound.branch ? 'attached' : 'released'}${sound.failed ? ', failed' : ''}`);
    }],
    [12, hold ? 'holding, Ctrl+C to stop' : 'done', () => {
        if (!hold)
            stop();
    }],
];

const listen = [
    [0, `${playUri}, Ctrl+C to stop`, () => {
        player.add('file', {uri: playUri});
        player.get('file').playing = true;
        player.play();
    }],
];

for (const [at, text, run] of playUri ? listen : session) {
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, at * 1000, () => {
        log(text);
        run();
        return GLib.SOURCE_REMOVE;
    });
}

GLibUnix.signal_add(GLib.PRIORITY_DEFAULT, 2 /* SIGINT */, () => {
    stop();
    return GLib.SOURCE_REMOVE;
});

loop.run();
System.exit(0);
