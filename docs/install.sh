#!/bin/sh
# Install Ambiance, the GNOME Shell extension, for the current user:
#
#   curl -fsSL https://sandbranch.github.io/ambiance-gnome-shell-extension/install.sh | sh
#
# Downloads the latest release from GitHub, installs it with gnome-extensions,
# and turns it on from the next login. Nothing needs root. To remove it:
#   gnome-extensions uninstall ambiance@sandbranch.github.io
set -eu

uuid=ambiance@sandbranch.github.io
repo=sandbranch/ambiance-gnome-shell-extension

say() { printf '%s\n' "$*"; }
fail() { say "Ambiance: $*" >&2; exit 1; }

command -v gnome-extensions >/dev/null 2>&1 ||
    fail "gnome-extensions was not found. Ambiance needs GNOME Shell 48, 49 or 50."
command -v curl >/dev/null 2>&1 || fail "curl was not found."

shell=$(gnome-shell --version 2>/dev/null | grep -o '[0-9][0-9]*' | head -1 || true)
case "$shell" in
    48|49|50) ;;
    "") say "Could not tell which GNOME Shell this is; installing anyway." ;;
    *) fail "this is GNOME Shell $shell, and Ambiance supports 48 to 50." ;;
esac

# The sound plays in its own GJS process through GStreamer, whose base and
# good plugins GNOME Shell does not always bring along.
found() {
    for dir in /usr/lib64 /usr/lib /usr/lib/*-linux-gnu*; do
        [ -e "$dir/$1" ] && return 0
    done
    return 1
}
if ! found girepository-1.0/Gst-1.0.typelib ||
   ! found gstreamer-1.0/libgstaudiomixer.so ||
   ! found gstreamer-1.0/libgstopus.so ||
   ! found gstreamer-1.0/libgstautodetect.so; then
    say "Ambiance needs a few GStreamer packages that are not installed yet:"
    if command -v apt >/dev/null 2>&1; then
        say "  sudo apt install gir1.2-gstreamer-1.0 gstreamer1.0-plugins-base gstreamer1.0-plugins-good"
    elif command -v dnf >/dev/null 2>&1; then
        say "  sudo dnf install gstreamer1-plugins-base gstreamer1-plugins-good"
    elif command -v pacman >/dev/null 2>&1; then
        say "  sudo pacman -S gst-plugins-base-libs gst-plugins-base gst-plugins-good"
    else
        say "  GStreamer with its introspection data, and its base and good plugins."
    fi
    say "Installing Ambiance anyway; it plays once they are there."
    say ""
fi

url=$(curl -fsSL "https://api.github.com/repos/$repo/releases/latest" |
    grep -o '"browser_download_url": *"[^"]*\.shell-extension\.zip"' |
    head -1 | sed 's/.*"\(https[^"]*\)"/\1/')
[ -n "$url" ] || fail "could not find the latest release on GitHub."

dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
say "Downloading ${url##*/}"
curl -fsSL -o "$dir/ambiance.shell-extension.zip" "$url"
gnome-extensions install --force "$dir/ambiance.shell-extension.zip"

# gnome-extensions enable only knows extensions the running shell has loaded,
# and a new one is loaded at the next login. Adding it to the enabled list
# directly is what enable does, and works now.
enabled=$(gsettings get org.gnome.shell enabled-extensions)
case "$enabled" in
    *"'$uuid'"*) ;;
    "@as []"|"[]") gsettings set org.gnome.shell enabled-extensions "['$uuid']" ;;
    *) gsettings set org.gnome.shell enabled-extensions "${enabled%]}, '$uuid']" ;;
esac

say ""
say "Ambiance is installed. Log out and back in, then find it in the top bar."
