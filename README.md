# <img src="docs/assets/ambiance.svg" width="40" height="40" alt="" align="top"> Ambiance

<p align="center"><img src="docs/assets/menu.jpg" width="720" alt="Ambiance's menu open from the GNOME top bar over a bluebell wood: play and volume at the top, a grid of sounds below with Birds, Stream and Wind switched on at different volumes"></p>

**Ambiance layers ambient sounds from the GNOME top bar: rain, birds, a
stream, a fireplace, a train, a coffee shop and six more, plus white, pink
and brown noise. Turn on as many as you like, each at its own volume.**

It's the idea of [Blanket](https://github.com/rafaelmardojai/blanket), the
lovely GTK app, moved out of a window and into the top bar. The sounds are
one click away whatever you're doing, there's no window to find in Alt+Tab,
and the mix carries on while the screen is locked. It remembers what you
had on for next time.

**[Try the menu in your browser](https://sandbranch.github.io/ambiance-gnome-shell-extension/)**.
It plays the same recordings, so you can build a mix before you install
anything.

## Install

You need GNOME Shell 48, 49 or 50; it has been tested on 50. Ambiance isn't
on extensions.gnome.org yet; until it is, any of these works.

### One line in a terminal

```sh
curl -fsSL https://sandbranch.github.io/ambiance-gnome-shell-extension/install.sh | sh
```

It downloads the latest release, installs it for you alone (no password)
and turns it on. If your system is missing a GStreamer package Ambiance
needs, it says which. Then **log out and back in**: GNOME Shell only picks
up new extensions in a fresh session. Running the same line again updates
Ambiance. [The script](docs/install.sh) is short if you'd like to read it
first.

### A .deb for Ubuntu and Debian

Download `gnome-shell-extension-ambiance_…_all.deb` from the [latest
release](https://github.com/sandbranch/ambiance-gnome-shell-extension/releases/latest)
and open it with your software installer, or:

```sh
sudo apt install ./gnome-shell-extension-ambiance_*_all.deb
```

That installs Ambiance for every user on the computer, along with anything
it needs. Log out and back in, then turn it on in the **Extensions** app.

### From source

```sh
git clone https://github.com/sandbranch/ambiance-gnome-shell-extension.git
cd ambiance-gnome-shell-extension
make install
```

The first build downloads Blanket's recordings and re-encodes them, so it
needs `curl`, `ffmpeg` and `bc`. Then log out and back in, and turn it on in
**Extensions**.

### What it needs

Ambiance plays through GStreamer's base and good plugins. Most desktops have
them already, and the .deb installs them by itself. With the other two ways,
make sure of these:

```sh
sudo apt install gir1.2-gstreamer-1.0 gstreamer1.0-plugins-base gstreamer1.0-plugins-good   # Debian, Ubuntu
sudo dnf install gstreamer1-plugins-base gstreamer1-plugins-good                           # Fedora
sudo pacman -S gst-plugins-base-libs gst-plugins-base gst-plugins-good                     # Arch
```

## Using it

Click the icon in the top bar, a little waveform under a sun. Click a sound
to switch it on or off, and drag the slider under it to set how loud it is.
The play button at the top pauses and resumes the whole mix; the slider next
to it is the volume of everything together.

- **Switching a sound on starts the mix** if it was paused.
- **The icon fades** when there's nothing to hear.
- **Your mix is remembered** from one session to the next: which sounds were
  on, how loud each was, and whether it was playing.

## The sounds

Twelve recordings, the ones Blanket ships, and three kinds of noise.

| | | |
|---|---|---|
| Birds | Boat | City |
| Coffee Shop | Fireplace | Rain |
| Storm | Stream | Summer Night |
| Train | Waves | Wind |
| White Noise | Pink Noise | Brown Noise |

The recordings are re-encoded to Opus to keep Ambiance small, and the four
long ones are cut to a minute with the end faded into the start, so the loop
doesn't show. Each is CC0, public domain or Creative Commons Attribution.
Who recorded each one, where it came from and what was changed is in
[docs/credits.md](docs/credits.md).

The noises are generated as they play, so they never repeat and take no
space.

## Things to know

- **It keeps playing while the screen is locked.** The menu hides while
  locked, so nobody at the keyboard can change it.
- **The sound runs in its own small process**, not inside GNOME Shell. A bad
  recording or a codec fault can only stop the sound, never the desktop.
  When Ambiance is turned off, that process ends within two seconds.
- **It plays through your default output**, whichever one is chosen in
  **Settings → Sound**.
- **It has been tested on GNOME Shell 50 only.** It is written for 48 and 49
  too, without anything those versions lack, but nobody has run it there
  yet. Reports are welcome.

## When something's off

**Ambiance isn't in the top bar after installing.** Log out and back in.
GNOME Shell never loads a new extension into a running session.

**The menu says "Starting…" and stays that way.** The sound process didn't
start, most often because a GStreamer package is missing (see
[What it needs](#what-it-needs)). Its messages are in the journal:
`journalctl --user -b | grep Ambiance`.

**A sound is greyed out.** That recording couldn't be played. The other
sounds carry on. Please
[open an issue](https://github.com/sandbranch/ambiance-gnome-shell-extension/issues)
with the journal lines above.

**Everything is on but it's silent.** Check that the volume slider at the
top of the menu is up, and that the output chosen in **Settings → Sound** is
the one you're listening to.

## How it works

The extension draws the menu and starts a small GJS program that plays the
sound with GStreamer. The two talk over D-Bus. That program's engine is a
port of Blanket's: one mixer, with a branch for each sound that's on, the
recordings looping seamlessly and the noises synthesised.

When the screen locks, GNOME may turn extensions off and on again. Ambiance
lets go of the sound process for two seconds rather than stopping it, and
takes it back when it's turned on again, so the sound doesn't drop. If it
isn't turned back on, the process ends.

## Thanks

To [Blanket](https://github.com/rafaelmardojai/blanket) by Rafael Mardojai
CM. Ambiance's sound engine is a port of Blanket's, and the recordings and
sound icons are Blanket's; the people who made each recording are credited in
[docs/credits.md](docs/credits.md). The idea of a top bar menu of ambient
sounds comes from Focusli.

The wallpaper in the screenshot is *Bluebells Suspended in Time* by mendhak,
from Ubuntu's wallpaper contest, under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

## Licence

GPL-3.0-or-later, the same as Blanket. See [LICENSE](LICENSE).
