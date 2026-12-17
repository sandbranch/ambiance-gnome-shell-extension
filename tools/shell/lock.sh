# The lock screen, the hard way: Ambiance re-enabled mid-session behind a
# user-only extension, so locking really disables and re-enables it. The
# engine must keep its PID and keep playing. Silent: master volume 0.
#   tools/try-shell tools/shell/lock.sh

U="'ambiance@sandbranch.github.io'"
A="Main.panel.statusArea[$U]"
pid() { gdbus call --session --dest org.freedesktop.DBus --object-path /org/freedesktop/DBus --method org.freedesktop.DBus.GetConnectionUnixProcessID io.github.sandbranch.Ambiance 2>&1; }
sleep 3
echo "order at login: $(shell_eval "JSON.stringify(Main.extensionManager._extensionOrder)")"
shell_eval "Main.extensionManager.disableExtension($U)" >/dev/null; sleep 0.5
shell_eval "Main.extensionManager.enableExtension($U)" >/dev/null; sleep 2
echo "order after re-enabling mid-session: $(shell_eval "JSON.stringify(Main.extensionManager._extensionOrder)")"
shell_eval "$A._engine.volume = 0" >/dev/null; sleep 0.3
shell_eval "{const b = $A._tiles.get('stream')._toggle; b.checked = true; b.emit('clicked', 1);}" >/dev/null; sleep 1
shell_eval "global._ambianceBefore = $A" >/dev/null
echo "before lock: engine $(pid), playing $(shell_eval "$A._engine.playing")"
shell_eval "Main.screenShield.lock(false)" >/dev/null; sleep 3
echo "locked: same indicator object $(shell_eval "global._ambianceBefore === $A"), indicator visible $(shell_eval "$A.visible"), engine $(pid)"
shell_eval "Main.screenShield.deactivate(false)" >/dev/null; sleep 3
echo "unlocked: same indicator object $(shell_eval "global._ambianceBefore === $A"), visible $(shell_eval "$A.visible"), engine $(pid), playing $(shell_eval "$A._engine.playing"), on $(shell_eval "JSON.stringify($A._engine.sounds.filter(s => s.playing).map(s => s.id))")"
shell_eval "Main.extensionManager.disableExtension($U)" >/dev/null; sleep 3.5
echo "after a real disable: engine $(pid)"
