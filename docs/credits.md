# Credits

## Code

The audio engine is ported from Blanket by Rafael Mardojai CM,
GPL-3.0-or-later: https://github.com/rafaelmardojai/blanket

- `extension/lib/bins.js` from `blanket/audio/bins.py` (Copyright 2026)
- `extension/lib/player.js` from `blanket/main_player.py` and
  `blanket/sound.py` (Copyright 2020)

The idea of a panel menu of layered ambient sounds comes from Focusli
(`armonge/gnome-shell-extension-focusli`, GPL-3.0-or-later). No Focusli code
is used.

## Icons

`extension/icons/ambiance-symbolic.svg`, the panel icon, is Ambiance's own.

The sound icons are Blanket's (`data/resources/icons/scalable/emblems/` at
the commit below), under Blanket's GPL-3.0; they carry no licence of their
own. Ambiance strips their editor metadata with svgo, which leaves them
drawing the same. Blanket has no brown noise icon, so brown noise uses its
`blanket-sound-wave-symbolic.svg`.

## Sounds

Taken from Blanket at commit `89a0c289efc2fb3a6c0f302166011fb90798211e`
(`data/resources/sounds/`), where Porrumentzio edited several of them into
loops. Each licence below was checked on the source page on 2026-12-17.

Changes made by Ambiance, by `tools/fetch-sounds`: every sound is re-encoded
from Vorbis to Opus at 48 kbps. Birds, rain, stream and waves are also cut to
60 seconds, with their next 2 seconds crossfaded over their opening so the
loop is seamless.

| Sound | Author | Edited for Blanket by | Licence | Source |
| --- | --- | --- | --- | --- |
| Birds | kvgarlic | Porrumentzio | CC0 1.0 | https://freesound.org/people/kvgarlic/sounds/156826/ |
| Boat | Falcet | Porrumentzio | CC0 1.0 | https://freesound.org/people/Falcet/sounds/439365/ |
| City | gezortenplotz | Porrumentzio | CC BY 3.0 | https://freesound.org/people/gezortenplotz/sounds/44796/ |
| Coffee shop | stephan | | Public domain | https://soundbible.com/1664-Restaurant-Ambiance.html |
| Fireplace | ezwa | | Public domain | https://soundbible.com/1543-Fireplace.html |
| Rain | alex36917 | Porrumentzio | CC BY 4.0 | https://freesound.org/people/alex36917/sounds/524605/ |
| Storm | Digifish music | Porrumentzio | CC BY 4.0 | https://freesound.org/people/digifishmusic/sounds/41739/ |
| Stream | gluckose | | CC0 1.0 | https://freesound.org/people/gluckose/sounds/333987/ |
| Summer night | Lisa Redfern | | Public domain | https://soundbible.com/2083-Crickets-Chirping-At-Night.html |
| Train | SDLx | | CC BY 3.0 | https://freesound.org/people/SDLx/sounds/259988/ |
| Waves | Luftrum | Porrumentzio | CC BY 4.0 | https://freesound.org/people/Luftrum/sounds/48412/ |
| Wind | felix.blume | Porrumentzio | CC0 1.0 | https://freesound.org/people/felix.blume/sounds/217506/ |

Licence texts: CC BY 3.0 https://creativecommons.org/licenses/by/3.0/,
CC BY 4.0 https://creativecommons.org/licenses/by/4.0/,
CC0 1.0 https://creativecommons.org/publicdomain/zero/1.0/.
