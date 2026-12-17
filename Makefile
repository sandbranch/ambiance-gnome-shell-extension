# Ambiance - build, install, and run from a checkout.
#
# extension/ is what gets packed: `gnome-extensions pack` puts metadata.json at
# the root of the bundle, which is what extensions.gnome.org requires.
# Everything outside it (docs, tools, this file) stays out of the bundle.

UUID      := ambiance@sandbranch.github.io
SOURCE    := extension
BUILD     := build
BUNDLE    := $(BUILD)/$(UUID).shell-extension.zip
INSTALLED := $(HOME)/.local/share/gnome-shell/extensions/$(UUID)
SCHEMA    := schemas/org.gnome.shell.extensions.ambiance.gschema.xml

# Directories that gnome-extensions pack does not know about on its own.
EXTRA     := --extra-source=lib --extra-source=engine --extra-source=icons \
             --extra-source=sounds

SOURCES   := $(shell find $(SOURCE) -type f -not -name '*.compiled' \
                 -not -path '$(SOURCE)/sounds/*')

.PHONY: all pack install uninstall enable disable schemas sounds pot lint clean help

all: pack

help:
	@echo 'make pack       build $(BUNDLE)'
	@echo 'make install    build and install for this user'
	@echo 'make enable     enable the installed extension'
	@echo 'make sounds     fetch and encode the recordings, if missing'
	@echo 'make pot        regenerate po/ambiance.pot from the sources'
	@echo 'make lint       run eslint, if it is installed'
	@echo 'make clean      remove build output'

pack: $(BUNDLE)

# extensions.gnome.org will not take a bundle over 5MB.
$(BUNDLE): $(SOURCES) | sounds $(BUILD)
	find $(SOURCE) -name 'gschemas.compiled' -delete
	gnome-extensions pack $(SOURCE) --schema=$(SCHEMA) $(EXTRA) \
		--gettext-domain=ambiance --out-dir=$(BUILD) --force
	@echo
	@printf 'bundle: %s  (extensions.gnome.org allows 5M)\n' \
		"$$(du -h $(BUNDLE) | cut -f1)"

$(BUILD):
	mkdir -p $(BUILD)

sounds:
	@[ -s $(SOURCE)/sounds/wind.opus ] || tools/fetch-sounds

install: pack
	gnome-extensions install $(BUNDLE) --force
	@echo
	@echo 'Installed to $(INSTALLED)'
	@echo 'GNOME Shell caches extension modules, so on Wayland log out and'
	@echo 'back in rather than disabling and re-enabling: a reload will keep'
	@echo 'running the code you just replaced.'

uninstall:
	gnome-extensions uninstall $(UUID) || true

enable:
	gnome-extensions enable $(UUID)

disable:
	gnome-extensions disable $(UUID)

# Compiling the schema in place lets the extension run from the checkout.
schemas:
	glib-compile-schemas $(SOURCE)/schemas

pot:
	mkdir -p po
	xgettext --from-code=UTF-8 --package-name=ambiance \
		--output=po/ambiance.pot \
		$(SOURCE)/*.js $(SOURCE)/lib/*.js
	@echo 'po/ambiance.pot regenerated'

lint:
	@command -v eslint >/dev/null 2>&1 \
		&& eslint $(SOURCE) \
		|| echo 'eslint is not installed; skipping'

clean:
	rm -rf $(BUILD)/*.zip
	rm -f $(SOURCE)/schemas/gschemas.compiled
