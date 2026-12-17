# The panel, then the menu open with rain and wind on, into build/.
# Silent: master volume 0.
#   tools/try-shell tools/shell/screenshot.sh

A="Main.panel.statusArea['ambiance@sandbranch.github.io']"
sleep 3
echo "state: $(shell_eval "Main.extensionManager.lookup('ambiance@sandbranch.github.io')?.state")"
echo "error: $(shell_eval "String(Main.extensionManager.lookup('ambiance@sandbranch.github.io')?.error ?? '')")"
shell_eval "$A._engine.volume = 0" >/dev/null
shell_shot build/shell-panel.png
shell_eval "$A.menu.open()" >/dev/null
for s in rain wind; do
    shell_eval "{const b = $A._tiles.get('$s')._toggle; b.checked = true; b.emit('clicked', 1);}" >/dev/null
done
sleep 1
# The engine stays at 0; only the slider is drawn where a listener would have it.
shell_eval "$A._volume.sync(0.7)" >/dev/null
shell_shot build/shell-menu.png
echo 'build/shell-panel.png, build/shell-menu.png'
shell_log | grep -i ambiance | grep -v 'unsafe-mode\|Using Wayland' || true
