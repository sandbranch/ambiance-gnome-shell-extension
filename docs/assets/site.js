// Ambiance's menu, for the website: the extension's recordings and icons,
// mixed with Web Audio the way the engine mixes them with GStreamer. Each
// sound's volume is linear and the master volume is cubed, as in the engine;
// switching a sound on starts a paused mix, as in the extension.

const RECORDINGS = [
    ['birds', 'Birds', 'kvgarlic', 'CC0 1.0', 'https://freesound.org/people/kvgarlic/sounds/156826/'],
    ['boat', 'Boat', 'Falcet', 'CC0 1.0', 'https://freesound.org/people/Falcet/sounds/439365/'],
    ['city', 'City', 'gezortenplotz', 'CC BY 3.0', 'https://freesound.org/people/gezortenplotz/sounds/44796/'],
    ['coffee-shop', 'Coffee Shop', 'stephan', 'Public domain', 'https://soundbible.com/1664-Restaurant-Ambiance.html'],
    ['fireplace', 'Fireplace', 'ezwa', 'Public domain', 'https://soundbible.com/1543-Fireplace.html'],
    ['rain', 'Rain', 'alex36917', 'CC BY 4.0', 'https://freesound.org/people/alex36917/sounds/524605/'],
    ['storm', 'Storm', 'Digifish music', 'CC BY 4.0', 'https://freesound.org/people/digifishmusic/sounds/41739/'],
    ['stream', 'Stream', 'gluckose', 'CC0 1.0', 'https://freesound.org/people/gluckose/sounds/333987/'],
    ['summer-night', 'Summer Night', 'Lisa Redfern', 'Public domain', 'https://soundbible.com/2083-Crickets-Chirping-At-Night.html'],
    ['train', 'Train', 'SDLx', 'CC BY 3.0', 'https://freesound.org/people/SDLx/sounds/259988/'],
    ['waves', 'Waves', 'Luftrum', 'CC BY 4.0', 'https://freesound.org/people/Luftrum/sounds/48412/'],
    ['wind', 'Wind', 'felix.blume', 'CC0 1.0', 'https://freesound.org/people/felix.blume/sounds/217506/'],
];
const NOISES = [
    ['white-noise', 'White Noise'],
    ['pink-noise', 'Pink Noise'],
    ['brown-noise', 'Brown Noise'],
];
const LICENCES = {
    'CC0 1.0': 'https://creativecommons.org/publicdomain/zero/1.0/',
    'CC BY 3.0': 'https://creativecommons.org/licenses/by/3.0/',
    'CC BY 4.0': 'https://creativecommons.org/licenses/by/4.0/',
};

// A sound the extension has no saved volume for plays at half.
const DEFAULT_VOLUME = 0.5;
const NOISE_SECONDS = 8;
const RAMP = 0.06;

const $ = id => document.getElementById(id);
const icon = (src, size) =>
    `<span class="icon" style="--src:url(${src})${size ? `;width:${size}px;height:${size}px` : ''}" aria-hidden="true"></span>`;

let context = null;
let master = null;
let playing = false;
const sounds = new Map();

for (const [id, title] of [...RECORDINGS, ...NOISES]) {
    sounds.set(id, {
        id, title,
        noise: id.endsWith('-noise'),
        on: false,
        volume: DEFAULT_VOLUME,
        failed: false,
        buffer: null,
        loading: null,
        source: null,
        gain: null,
        tile: null,
    });
}

/* ---- The menu ---- */

function paintSlider(input) {
    input.style.setProperty('--fill', `${input.value * 100}%`);
}

function buildMenu() {
    const grid = $('grid');
    for (const sound of sounds.values()) {
        const tile = document.createElement('div');
        tile.className = 'sound';
        tile.innerHTML =
            `<button type="button" aria-pressed="false">${icon(`assets/icons/${sound.id}-symbolic.svg`)}<span>${sound.title}</span></button>` +
            `<input type="range" min="0" max="1" step="0.01" value="${sound.volume}" aria-label="${sound.title} volume">`;
        const [button, slider] = tile.children;
        button.addEventListener('click', () => setOn(sound, !sound.on));
        slider.addEventListener('input', () => {
            paintSlider(slider);
            setVolume(sound, Number(slider.value));
        });
        paintSlider(slider);
        sound.tile = tile;
        grid.append(tile);
    }

    const masterSlider = $('master');
    paintSlider(masterSlider);
    masterSlider.addEventListener('input', () => {
        paintSlider(masterSlider);
        if (master)
            master.gain.setTargetAtTime(cube(masterSlider.value), context.currentTime, 0.02);
        sync();
    });

    $('play').addEventListener('click', () => setPlaying(!playing));

    const panelIcon = $('panel-icon');
    panelIcon.addEventListener('click', () => {
        const open = $('menu').hidden;
        $('menu').hidden = !open;
        panelIcon.setAttribute('aria-expanded', String(open));
    });
}

function cube(value) {
    return Number(value) ** 3;
}

/* Everything the menu shows follows from the state here, as the extension's
 * menu follows what the engine reports. */
function sync() {
    for (const sound of sounds.values()) {
        const button = sound.tile.querySelector('button');
        button.setAttribute('aria-pressed', String(sound.on && !sound.failed));
        button.disabled = sound.failed;
        sound.tile.classList.toggle('failed', sound.failed);
        sound.tile.classList.toggle('loading', Boolean(sound.loading) && sound.on);
    }

    const play = $('play');
    play.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    play.innerHTML = icon(playing ? 'assets/media/pause.svg' : 'assets/media/play.svg');

    const audible = playing && Number($('master').value) > 0 &&
        [...sounds.values()].some(s => s.on && s.volume > 0 && !s.failed);
    $('panel-icon').classList.toggle('idle', !audible);
}

/* ---- Sound ---- */

function ensureContext() {
    if (context)
        return;
    context = new AudioContext();
    master = context.createGain();
    master.gain.value = cube($('master').value);
    master.connect(context.destination);
}

async function load(sound) {
    if (sound.buffer)
        return sound.buffer;
    if (!sound.loading) {
        sound.loading = sound.noise
            ? Promise.resolve(makeNoise(sound.id))
            : fetch(`assets/sounds/${sound.id}.opus`)
                .then(response => {
                    if (!response.ok)
                        throw new Error(`${response.status}`);
                    return response.arrayBuffer();
                })
                .then(data => context.decodeAudioData(data));
    }
    try {
        sound.buffer = await sound.loading;
    } catch (e) {
        console.error(`Ambiance: could not play ${sound.id}: ${e.message}`);
        sound.failed = true;
        note('This browser could not play some of the recordings. The noises still work, and the extension itself plays them all.');
    }
    sound.loading = null;
    return sound.buffer;
}

function note(text) {
    $('menu-note').textContent = text;
    $('menu-note').hidden = false;
}

async function setOn(sound, on) {
    if (sound.failed)
        return;
    sound.on = on;
    ensureContext();
    if (on && !playing)
        setPlaying(true);
    sync();

    if (on) {
        await load(sound);
        sync();
        if (sound.on && sound.buffer && !sound.source)
            start(sound);
    } else {
        stop(sound);
    }
}

function setVolume(sound, volume) {
    sound.volume = volume;
    if (sound.gain)
        sound.gain.gain.setTargetAtTime(volume, context.currentTime, 0.02);
    sync();
}

function setPlaying(value) {
    playing = value;
    ensureContext();
    if (playing)
        context.resume();
    else
        context.suspend();
    sync();
}

function start(sound) {
    const now = context.currentTime;
    sound.gain = context.createGain();
    sound.gain.gain.setValueAtTime(0, now);
    sound.gain.gain.linearRampToValueAtTime(sound.volume, now + RAMP);
    sound.gain.connect(master);

    sound.source = context.createBufferSource();
    sound.source.buffer = sound.buffer;
    sound.source.loop = true;
    sound.source.connect(sound.gain);
    // Each recording starts somewhere new, as a branch joining the engine's
    // mix does not start in step with the others either.
    sound.source.start(now, Math.random() * sound.buffer.duration);
}

function stop(sound) {
    if (!sound.source)
        return;
    const {source, gain} = sound;
    const now = context.currentTime;
    gain.gain.setValueAtTime(gain.gain.value, now);
    gain.gain.linearRampToValueAtTime(0, now + RAMP);
    source.stop(now + RAMP);
    source.onended = () => gain.disconnect();
    sound.source = null;
    sound.gain = null;
}

/* The extension generates noise as it plays (GStreamer's audiotestsrc). Here
 * it is a few seconds of it, made once, whose end is faded into its start so
 * the loop has no seam. */
function makeNoise(id) {
    const rate = context.sampleRate;
    const length = NOISE_SECONDS * rate;
    const fade = Math.floor(0.5 * rate);
    const raw = new Float32Array(length + fade);

    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
    for (let i = 0; i < raw.length; i++) {
        const white = Math.random() * 2 - 1;
        if (id === 'white-noise') {
            raw[i] = white;
        } else if (id === 'pink-noise') {
            // Paul Kellet's refined filter.
            b0 = 0.99886 * b0 + white * 0.0555179;
            b1 = 0.99332 * b1 + white * 0.0750759;
            b2 = 0.96900 * b2 + white * 0.1538520;
            b3 = 0.86650 * b3 + white * 0.3104856;
            b4 = 0.55000 * b4 + white * 0.5329522;
            b5 = -0.7616 * b5 - white * 0.0168980;
            raw[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
            b6 = white * 0.115926;
        } else {
            // Integrated white noise, leaking slowly back to zero.
            last = (last + 0.02 * white) / 1.02;
            raw[i] = last;
        }
    }

    const out = raw.slice(0, length);
    for (let i = 0; i < fade; i++) {
        const t = i / fade;
        out[i] = raw[length + i] * Math.cos(t * Math.PI / 2) + raw[i] * Math.sin(t * Math.PI / 2);
    }

    let power = 0;
    for (const x of out)
        power += x * x;
    const gain = 0.12 / Math.sqrt(power / length);
    for (let i = 0; i < length; i++)
        out[i] *= gain;

    const buffer = context.createBuffer(1, length, rate);
    buffer.copyToChannel(out, 0);
    return buffer;
}

/* ---- The rest of the page ---- */

function buildCredits() {
    const rows = RECORDINGS.map(([id, title, author, licence, source]) => {
        const licenceCell = LICENCES[licence] ? `<a href="${LICENCES[licence]}">${licence}</a>` : licence;
        return `<tr><td>${icon(`assets/icons/${id}-symbolic.svg`)}${title}</td>` +
            `<td><a href="${source}">${author}</a></td><td>${licenceCell}</td></tr>`;
    });
    rows.push(...NOISES.map(([id, title]) =>
        `<tr><td>${icon(`assets/icons/${id}-symbolic.svg`)}${title}</td><td>Generated as it plays</td><td></td></tr>`));
    $('credits').innerHTML = rows.join('');
}

/* GNOME's clock: "Dec 18  14:52". */
function tickClock() {
    const now = new Date();
    const month = now.toLocaleDateString('en-US', {month: 'short'});
    const time = now.toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit'});
    $('clock').textContent = `${month} ${now.getDate()}\u2002${time}`;
}

for (const button of document.querySelectorAll('[data-copy]')) {
    button.addEventListener('click', async () => {
        const text = button.previousElementSibling.textContent;
        try {
            await navigator.clipboard.writeText(text);
            button.textContent = 'Copied';
        } catch {
            button.textContent = 'Select and copy';
        }
        setTimeout(() => (button.textContent = 'Copy'), 1600);
    });
}

buildMenu();
buildCredits();
sync();
tickClock();
setInterval(tickClock, 15000);
