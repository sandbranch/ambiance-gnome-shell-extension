# A fresh start comes up paused, whatever was saved, with the saved mix kept
# for the play button. Silent: master volume 0.
#   tools/try-shell tools/shell/start-paused.sh

U="'ambiance@sandbranch.github.io'"
A="Main.panel.statusArea[$U]"
S="$A._engine._settings"
running() { gdbus call --session --dest org.freedesktop.DBus --object-path /org/freedesktop/DBus \
    --method org.freedesktop.DBus.NameHasOwner io.github.sandbranch.Ambiance; }
FAILED=0
check() { if [ "$2" = "$3" ]; then echo "PASS  $1"; else echo "FAIL  $1: $2, wanted $3"; FAILED=1; fi; }
sleep 3
shell_eval "$A._engine.volume = 0" >/dev/null; sleep 0.3
shell_eval "{const b = $A._tiles.get('stream')._toggle; b.checked = true; b.emit('clicked', 1);}" >/dev/null; sleep 1
check "playing before the restart" "$(shell_eval "$A._engine.playing")" "(true, 'true')"
check "saved as playing" "$(shell_eval "$S.get_boolean('playing')")" "(true, 'true')"
# A real disable: the engine exits after its grace, as at log-out
shell_eval "Main.extensionManager.disableExtension($U)" >/dev/null; sleep 3.5
check "the engine is gone" "$(running)" "(false,)"
shell_eval "Main.extensionManager.enableExtension($U)" >/dev/null; sleep 3
check "a fresh engine comes up paused" "$(shell_eval "$A._engine.playing")" "(true, 'false')"
check "the mix is kept" "$(shell_eval "$A._engine.sounds.filter(s => s.playing).map(s => s.id).join()")" "(true, '\"stream\"')"
check "the volume is kept" "$(shell_eval "$A._engine.volume")" "(true, '0')"
shell_eval "$A._engine.playing = true" >/dev/null; sleep 1
check "the play button starts it" "$(shell_eval "$A._engine.playing")" "(true, 'true')"
exit $FAILED
