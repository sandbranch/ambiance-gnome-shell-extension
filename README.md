# Ambiance

<p align="center"><img src="docs/assets/menu.png" width="400" alt="Ambiance's menu open from the GNOME top bar: play and volume at the top, and a grid of sounds below with Rain and Wind switched on"></p>

**A GNOME Shell extension that layers ambient sounds from the top bar: rain,
wind, waves, a fireplace, a coffee shop, brown, pink and white noise. Turn up
as many as you like, each at its own volume, and leave the mix running while
you work.**

It is the idea of [Blanket](https://github.com/rafaelmardojai/blanket), the
lovely GTK app, living one click away in the panel instead of in a window, so
it never shows up in Alt+Tab and never gets closed by accident. The audio
engine and the recordings come from Blanket.

A few things it does that are worth knowing:

- **It keeps playing on the lock screen.** Lock up, walk away, come back to
  the same rain.
- **Sound runs in its own process,** not inside GNOME Shell. If a recording
  or a codec ever misbehaves, the sound stops; your desktop does not.
- **Noise is generated as it plays,** so brown, pink and white noise never
  loop and take no space at all.
- **It remembers your mix** between sessions.

This is **GNOME Shell only**: made for versions 48 to 50, and so far tested
on 50.

## Get it

Ambiance is not on [extensions.gnome.org](https://extensions.gnome.org/) yet,
so for now it is built from source. You need `git`, `make`, `curl`, `ffmpeg`
and `bc` (on Ubuntu or Debian: `sudo apt install git make curl ffmpeg bc`).
Then:

```
git clone https://github.com/sandbranch/ambiance-gnome-shell-extension.git
cd ambiance-gnome-shell-extension
make install
```

The first build downloads Blanket's recordings and re-encodes them, which
takes a few seconds. Then:

1. **Log out and back in.** GNOME Shell only notices new extensions in a
   fresh session.
2. Turn Ambiance on, in the **Extensions** app or with:

   ```
   gnome-extensions enable ambiance@sandbranch.github.io
   ```

3. Click the little hill-shaped waveform in the top bar and pick some sounds.

Playing needs GStreamer's base and good plugins
(`gstreamer1.0-plugins-base` and `gstreamer1.0-plugins-good` on Ubuntu and
Debian). Most desktops have both already; if Ambiance's menu stays silent,
check those first.

## The sounds

Twelve recordings from Blanket, made small enough to ship (Opus, and the four
long ones cut to a seamless minute), plus three kinds of noise synthesised
live. Every recording is CC0, public domain or Creative Commons Attribution;
who made each one, where it came from and what was changed is in
[docs/credits.md](docs/credits.md).

## Licence

GPL-3.0-or-later, the same as Blanket, whose audio engine Ambiance ports to
GJS. See [LICENSE](LICENSE) and [docs/credits.md](docs/credits.md).
