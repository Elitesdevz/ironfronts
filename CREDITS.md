# Credits

This file records third-party attributions, asset provenance, and license details for assets used by Ironfronts. Preserve any license notices required when redistributing the listed assets or adaptations. Bundled license texts remain beside relevant assets.

## Original Ironfronts artwork

### Land army models and effects

`public/models/land/` contains the project's original Blender-authored infantry,
armored car, tank, artillery and transport ship, including rigs, animation, material textures and
combat effect flipbooks. No third-party model or texture is used by this set.
Editable sources live in `material/land-armies/`; see
[the asset guide](material/land-armies/README.md) for regeneration and budgets.

Older imported Soldier GLB animations and Animated Tank Pack FBX files were removed because the active model pipeline uses the editable sources in `material/land-armies/`.

---

### Original interface artwork

`src/ui/assets/icons/ironfronts/` contains artwork authored for Ironfronts under the repository licence. The icons include resource markers, map modes, overlay controls, and common UI actions.

#### Painted WW2 RTS button icons

**Source:** Original Ironfronts assets prepared on 2026-09-08. The four unit
buttons are 256 px derivatives of the established Ironfronts unit portraits
listed below. The building and command illustrations were generated with
OpenAI's built-in image generator. They are not copied from 0 A.D., Call of
War, or another third party and carry the same licence as this repository.

**Prompt direction:** realistic historical-strategy illustration on true
transparent alpha; hand-painted gouache and opaque watercolor, believable
WW2 construction and proportions, strong silhouettes, muted olive/khaki/
gunmetal/brick colors, visible brushwork, and softly broken edges. Command
prompts requested sober military objects and field-map marks. Building prompts
requested ground-level wartime architecture rather than toy-like isometric
facilities. Their selected silhouettes use infantry and rifle racks for the
barracks, an emerging tank for the tank plant, and a field gun plus shells for
the ordnance works so each remains identifiable at 64 px. Every prompt
prohibited text, frames, badges, glossy gold, thick
cartoon outlines, and mobile-game rendering. The direction was informed by
the official [0 A.D. icon showcase](https://play0ad.com/team-blog-icon-showcase/)
and the role clarity of the official [Call of War unit roster](https://wiki.callofwar.com/wiki/UNITS/),
without using either game's artwork as generator input.

**Modification:** the 320 px portrait derivatives and 1254-1536 px generator
outputs were high-quality bicubic downscaled without changing aspect ratio,
centered on 256x256 transparent RGBA canvases for runtime use.

| Runtime file | Slot |
|---|---|
| `src/ui/assets/icons/ironfronts/unit-armored-car-icon.png` | Armored-car production button |
| `src/ui/assets/icons/ironfronts/unit-light-tank-icon.png` | Light-tank production button |
| `src/ui/assets/icons/ironfronts/unit-medium-tank-icon.png` | Medium-tank production button |
| `src/ui/assets/icons/ironfronts/unit-artillery-icon.png` | Generated artillery production button |
| `src/ui/assets/icons/ironfronts/structure-barracks-icon.png` | Barracks build button |
| `src/ui/assets/icons/ironfronts/structure-tank-plant-icon.png` | Tank-plant build button |
| `src/ui/assets/icons/ironfronts/structure-ordnance-icon.png` | Ordnance-works build button |
| `src/ui/assets/icons/ironfronts/command-move.png` | Move command |
| `src/ui/assets/icons/ironfronts/command-attack.png` | Attack command |
| `src/ui/assets/icons/ironfronts/command-retreat.png` | Retreat command |
| `src/ui/assets/icons/ironfronts/command-split.png` | Split command |
| `src/ui/assets/icons/ironfronts/command-stop.png` | Stop command |

#### Command sidebar icons

OpenAI's built-in image generator produced the five sidebar icons for Ironfronts. The transparent artwork was trimmed and downscaled onto 128 × 128 px canvases.

Each icon used this prompt with the corresponding subject from the table.

> Create one square game UI icon for the Ironfronts WWII strategy game's sidebar. [Subject] Center a single balanced silhouette occupying most of the square with ample even transparent margins. Hand-painted strategy game inventory art, gently three-quarter front view, restrained weathered materials, warm ivory and aged brass highlights, confident dark outlines and strong contrast against olive-charcoal. Distinct simple forms must read clearly at 28 pixels. No frame, no backdrop, no floor, no shadow outside the silhouette, no text, no numbers, no logos, no watermark. Isolated on a truly transparent background.

| Runtime file | Subject |
|---|---|
| `src/ui/assets/icons/ironfronts/nav-technology.png` | A vintage machined steel cog with a compact brass engineer’s drafting compass in front |
| `src/ui/assets/icons/ironfronts/nav-diplomacy.png` | A single pale tan folded diplomatic envelope with a deep red circular wax seal |
| `src/ui/assets/icons/ironfronts/nav-trade.png` | A small olive-brown wooden cargo crate with two compact brushed-brass arrows pointing in opposite directions in front |
| `src/ui/assets/icons/ironfronts/nav-economy.png` | A small stack of antique brass coins with one large coin resting against the front at an angle |
| `src/ui/assets/icons/ironfronts/nav-objectives.png` | A compact 1940s olive and brass field clipboard holding a pale sheet with two bold checkmarks |

#### Strategic army-counter art

**Source:** Original Ironfronts assets generated with OpenAI's built-in image
generator on 2026-09-08 and prepared for this project. They are not copied from
0 A.D., Call of War, or any other third party and carry the same licence as the
Ironfronts repository.

**Backplate prompt direction:** a compact front-facing WW2 military map counter
made from worn gunmetal and field-green enamel, aged brass rim, a recessed
condition channel, restrained hand-painted texture, no unit symbol, no number,
no text, no insignia, no glossy mobile-game rendering, and a genuinely
transparent exterior.

**Silhouette prompt direction:** one historically plausible WW2 unit per image,
side/profile view with realistic proportions and a strong field-manual stencil
outline. The six subjects were an infantry rifleman, combat engineer with
entrenching tool, armoured reconnaissance car, light tank, medium tank, and
towed field gun. Bone paint and charcoal line work only; no badges, labels,
frames, scenery, modern equipment, exaggerated cartoon shapes, or watermark.

**Modification:** four generator outputs contained a rendered transparency
checker. `scripts/assets/prepare-army-marker-silhouettes.mjs` separates warm bone paint
and charcoal line work from that neutral checker, retains the connected subject,
and Lanczos-downscales each result to a true-alpha 96x96 stencil. The six
individual sprites are packed into a 576x96 runtime atlas in exact shader order.
The painted surface stays separate from live silhouettes, per-type amounts,
owner colour, condition, selection, engagement, and fog-of-war state.

| Runtime file | Slot |
|---|---|
| `src/ui/assets/army-unit-silhouettes.png` | Six-cell WebGPU silhouette atlas |
| `src/ui/assets/icons/ironfronts/marker-infantry.png` | Infantry counter silhouette |
| `src/ui/assets/icons/ironfronts/marker-engineer.png` | Engineer counter silhouette |
| `src/ui/assets/icons/ironfronts/marker-armored-car.png` | Armoured-car counter silhouette |
| `src/ui/assets/icons/ironfronts/marker-light-tank.png` | Light-tank counter silhouette |
| `src/ui/assets/icons/ironfronts/marker-medium-tank.png` | Medium-tank counter silhouette |
| `src/ui/assets/icons/ironfronts/marker-artillery.png` | Artillery counter silhouette |

#### Irregular field-command UI skins

**Source:** Original Ironfronts assets generated with OpenAI's built-in image
generator on 2026-09-09. The existing Ironfronts counter plate was supplied as
a material/palette reference only. No 0 A.D. or Call of War artwork was copied.

**Direction:** replace generic square UI fills with readable, genuinely
transparent, hand-painted field-command objects: a winged army cartouche, a
vertical composition shield, an arched unit-card frame, a scalable stitched
panel surround, a wide control medallion, a dedicated building plaque, a
production-queue slot, and a low action ribbon. All use
soot iron, chipped field-green enamel or leather, oxidised brass, bone edge
wear, realistic 1930s-1940s proportions, and restrained historical-RTS craft.
Every prompt explicitly excluded text, numbers, icons, flags, insignia, logos,
watermarks, scenery, square corners, glossy mobile-game rendering, and fantasy
ornament.

Generated source images are temporary inputs and are not stored in the repository.
`scripts/assets/prepare-generated-ui-skins.mjs` alpha-trims and premultiplied-alpha
Lanczos-downscales the committed assets without changing their aspect. It also
derives the enclosed alpha mask used by the arched unit cards.

| Runtime file | Use |
|---|---|
| `src/ui/assets/skins/army-counter-cartouche.png` | WebGPU strategic army counter and DOM fallback |
| `src/ui/assets/skins/army-roster-plaque.png` | WebGPU close-zoom six-type composition roster |
| `src/ui/assets/skins/army-unit-card-frame.png` | Arched army-detail portrait surround |
| `src/ui/assets/skins/army-unit-card-mask.png` | Generated outer silhouette for portrait-card clipping |
| `src/ui/assets/skins/hud-panel-frame.png` | Nine-slice top bar, panels, notices, and dialogs |
| `src/ui/assets/skins/hud-control-plate.png` | Wide fixed-aspect command and icon controls |
| `src/ui/assets/skins/hud-building-plaque.png` | Larger facility and unit-production controls |
| `src/ui/assets/skins/hud-queue-slot.png` | Unit and construction queue portraits with a progress groove |
| `src/ui/assets/skins/hud-action-ribbon.png` | Nine-slice text actions, status rows, and tooltips |

#### Painterly unit portraits & facility / stance art

**Source: User-provided Ironfronts assets.** Painterly WW2 unit portraits,
facility building art and order-stance emblems generated by the project owner
(OpenAI image tool) for Ironfronts. Not from 0 A.D. or any other third party;
same licence as the Ironfronts repository.

**Modification:** each ~1240 px, ~1.7 MB source PNG was alpha-trimmed and
Lanczos-downscaled with Pillow — portraits to 384 px, icons to 256 px
(90–210 KB each). Regenerate larger from the originals if ever needed.

| Runtime file | Slot | Wired? |
|---|---|---|
| `src/ui/assets/units/infantry.png` | Infantry composition portrait | yes (raster beats the SVG) |
| `src/ui/assets/units/armored-car.png` | Armoured-car portrait | yes |
| `src/ui/assets/units/light-tank.png` | Light-tank portrait | yes |
| `src/ui/assets/units/medium-tank.png` | Medium-tank portrait | yes |
| `src/ui/assets/units/artillery.png` | Artillery portrait | yes |
| `src/ui/assets/icons/ironfronts/stance-attack.png` | `stance-attack` (three swords) | yes — army-panel stance row (2026-09-12) |
| `src/ui/assets/icons/ironfronts/stance-attack-defend.png` | `stance-attack-defend` (crossed swords + shield) | yes — balanced/default stance |
| `src/ui/assets/icons/ironfronts/stance-defend.png` | `stance-defend` (shield + planted spears) | yes |
| `src/ui/assets/icons/ironfronts/stance-retreat.png` | `stance-retreat` (soldier + fall-back arrow) | yes |
| `src/ui/assets/icons/ironfronts/stance-defend-retreat.png` | `stance-defend-retreat` (double shield + fall-back arrow) | yes |

#### Militia, fleet, aircraft and facility portraits

OpenAI's built-in image generator produced these original Ironfronts portraits. The transparent images were alpha-trimmed and downscaled onto 256 × 256 px canvases.

Each prompt began with the following shared direction and ended with the subject in the table.

> Ironfronts WWII strategy game inventory portrait, a single isolated subject painted in realistic gouache and opaque watercolor with bold readable forms, gently weathered material, warm light and muted olive, khaki and gunmetal. Square icon composition, enough clear space around all edges, strong silhouette legible at 30 pixels, no background, no ground or water plane, no frame, no external shadow, no flags, no lettering, no logos, true transparent alpha.

| Runtime file | Subject |
|---|---|
| `src/ui/assets/units/militia.png` | A single territorial militia infantryman in a worn khaki field coat and soft brown wool cap, clutching a simple old rifle across his chest, dusty olive scarf, a civilian-turned-soldier silhouette |
| `src/ui/assets/units/commandos.png` | A single WWII-era commando with a dark green beret, brown field webbing and an olive jacket, carrying a compact period submachine gun across the chest, focused expression |
| `src/ui/assets/units/battleship.png` | A heavy WWII-era battleship from a three-quarter front quarter view with sweeping gray hull, imposing large main turrets, layered superstructure and deep brass-gray weathering |
| `src/ui/assets/units/destroyer.png` | A fast WWII-era destroyer from a three-quarter front quarter view, distinctly lean narrow swept gray hull, two small gun turrets, tall mast and two modest funnels, compact silhouette of a light escort |
| `src/ui/assets/units/submarine.png` | A WWII-era submarine surfaced in three-quarter front quarter view, rounded long dark matte steel hull, prominent conning tower, compact periscope and broad readable silhouette |
| `src/ui/assets/units/transport.png` | A WWII-era troop transport ship in three-quarter front quarter view, high dark olive cargo hull, light deckhouse, one tall funnel and small deck cranes, a clearly unarmed merchant silhouette |
| `src/ui/assets/units/fighter.png` | A single olive-green WWII-era single-engine propeller fighter aircraft with compact elliptical wings, viewed from above and front, strong clean diagonal airframe silhouette |
| `src/ui/assets/units/bomber.png` | A single WWII-era twin-engine propeller bomber in weathered gray-green, broad wings and twin engine nacelles, viewed from slightly above and front, strong heavy airframe silhouette |
| `src/ui/assets/icons/ironfronts/structure-industry-icon.png` | A compact WWII-era factory complex from a ground-level three-quarter view, dark brick workshops with sawtooth roofs, one tall smokestack and a broad industrial entry |
| `src/ui/assets/icons/ironfronts/structure-missile-icon.png` | A compact late-WWII-era fortified launch facility from a ground-level three-quarter view, broad low concrete bunker with an upright historical rocket beside the bunker, clearly distinct from a conventional factory |

---
#### War-room menu repair kit

**Source:** Original Ironfronts assets generated with OpenAI's built-in image
generator on 2026-09-09. They replace low-resolution source-sheet crops that
were stretched or screen-blended at runtime. No third-party game artwork was
used.

**Direction:** clean transparent 1930s-1940s dossier hardware with the same
blackened iron, worn field green, old brass, and restrained paper wear as the
in-game command surfaces. The set contains a scalable equipment rail, a torn
cloth-and-paper map surround with an open centre, one corner fastener, a brass
compass rose, and a faint repeatable plotting grid. Prompts excluded text,
labels, scenery, black crop backgrounds, checkerboards, glossy rendering, and
fantasy ornament.


`scripts/assets/prepare-generated-ui-skins.mjs` alpha-trims and premultiplied-alpha
resizes this set into `public/menu/kit`. Its `--despill-red-edges` mode removes
the generator's semi-transparent red edge matte without changing opaque brass
or paper. CSS uses nine-slice framing and repeatable overlays rather than
stretching the whole source image.

| Runtime file | Use |
|---|---|
| `public/menu/kit/edge-strip.png` | Nine-sliced dossier top/bottom equipment rail |
| `public/menu/kit/torn-paper-frame.png` | Nine-sliced campaign-map surround |
| `public/menu/kit/corner-fastener.png` | Dossier corner hardware |
| `public/menu/kit/compass-marker.png` | Campaign-map compass overlay |
| `public/menu/kit/map-grid.png` | Repeating transparent plotting grid |

#### `public/ui/diplomatic-cable-watermark.png`

Original Ironfronts project artwork generated with OpenAI's built-in image
generation tool on 2026-09-07. The prompt requested a transparent, distressed
two-colour 1939 field-envelope and radio-arc watermark in the HUD's brass and
cream palette. Used decoratively in the diplomacy drawer header; no control or
game state depends on the image.

#### `water.png`

**Source: User-provided Ironfronts asset.** A painterly water-drop-in-a-bowl
raster supplied by the project owner for the `water` / `resource-water` icon
slot (`src/ui/icons.ts`). It is **not** from 0 A.D. or any other third party
and carries the same licence as the Ironfronts repository.

**Modification:** the supplied 1254×1254 source (~1 MB) was box-downsampled to
128×128 (~16 KB) for runtime — it is only ever drawn as a ~14–24 px icon.
Regenerate from the original with `scripts/`-style tooling if a larger size is
ever needed.

## Third-party visual and interface assets

### 0 A.D. — session UI icons

**Project:** 0 A.D. (Wildfire Games) — <https://github.com/0ad/0ad>
**Licence:** CC BY-SA 3.0 (0 A.D. art assets) —
<https://creativecommons.org/licenses/by-sa/3.0/>
**Attribution:** © Wildfire Games and 0 A.D. contributors.

Vendored under `src/ui/assets/icons/0ad/` (bundled by Vite). Each file is
copied unmodified from `0ad/0ad` at ref `master`, from
`binaries/data/mods/public/art/textures/ui/session/icons/`. The
`binaries/data/mods/*/art` tree is CC BY-SA 3.0 per that repo's
`binaries/data/mods/public/art/LICENSE.txt` and top-level `LICENSE.txt`.

| Vendored file | Upstream source path | Used in Ironfronts for |
|---|---|---|
| `food.png` | `resources/food.png` | Food resource |
| `metal.png` | `resources/metal.png` | Metal resource · metal-ore map marker |
| `stone.png` | `resources/stone.png` | Stone/rock deposit map marker |
| `population.png` | `resources/population.png` | Manpower resource |
| `economics.png` | `economics.png` | Funds resource · Economy dock button |
| `production.png` | `production.png` | Industry resource · Tank-plant facility chip |
| `diplomacy.png` | `diplomacy.png` | Diplomacy map mode · Diplomacy dock button |
| `objectives.png` | `objectives.png` | Objectives dock button |
| `attack-request.png` | `attack-request.png` | Attack-order request marker |
| `heal.png` | `heal.png` | Health / medical stat |
| `upgrade.png` | `upgrade.png` | Upgrade action (reserved) |
| `focus-attacked.png` | `focus-attacked.png` | "Force under attack" notification + click-to-focus |
| `focus-rally.png` | `focus-rally.png` | Rally-point indicator (province card) |

CC BY-SA 3.0 is share-alike: these icons remain under CC BY-SA 3.0 as
distributed here. If Ironfronts ships a formal credits screen, these must be
listed there too.

---

### 0 A.D. — session cursors

Vendored under `public/cursors/` (served as-is), copied unmodified from
`0ad/0ad` at `master`, `binaries/data/mods/public/art/textures/cursors/`.
Same CC BY-SA 3.0 art licence. Hotspot (x y, from the upstream `.txt`
sidecar) noted for the CSS `cursor: url(...) x y` fallback.

| Vendored file | Upstream source path | Hotspot | Used in Ironfronts for |
|---|---|---|---|
| `action-attack.png` | `cursors/action-attack.png` | 1 1 | Cursor over a valid attack target |
| `action-attack-move.png` | `cursors/action-attack-move.png` | 1 1 | Cursor for attack-move (reserved) |
| `action-capture.png` | `cursors/action-capture.png` | 1 1 | Cursor over a capturable province (reserved) |
| `action-garrison.png` | `cursors/action-garrison.png` | 1 1 | Cursor over a garrisonable target (reserved) |
| `cursor-rally.png` | `cursors/cursor-rally.png` | 5 31 | Cursor while placing a rally point |
| `cursor-no.png` | `cursors/cursor-no.png` | 13 14 | Cursor over an invalid / disallowed target |

---

### Menu icons from game-icons.net

Icons in this folder are from [game-icons.net](https://game-icons.net) (via the [game-icons/icons](https://github.com/game-icons/icons) repository), licensed [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).

- `laurels.svg`, `globe.svg`, `cog.svg` — Lorc
- `history.svg` (anticlockwise-rotation), `chat-bubble.svg`, `megaphone.svg` (acoustic-megaphone) — Delapouite

Backgrounds stripped and fill recolored to `currentColor` for use as CSS mask icons; no other changes.

## Country flags

Ironfronts resolves a flag per in-game country through `src/ui/flags.ts`
(`resolveFlagUrl(name)` / `createFlag(...)`). This document records what art each
entity gets and why.

The game partitions the 1939 world into 200 selectable countries. Only some are sovereign 1939 belligerents; many are gameplay subdivisions (US, Brazilian, and Australian states; Soviet regions; and Chinese cliques) that never had a separate national flag. **Every country has a flag chit.** A subdivision uses the flag of its historical sovereign or administering power, so it is identifiable without claiming it had an independent flag.

### Resolution rules

| Entity kind | Flag shown |
|---|---|
| Sovereign / period state | Its own 1939-era flag |
| Protectorate with a documented local flag | Its documented period flag |
| Colony / mandate without a useful distinct period flag | Flag of the power that administered it in 1939 |
| Gameplay subdivision | Flag of its historical sovereign or administering power |
| Unknown input (not a country in this scenario) | Colour standard |

**Deliberate exception: Germany.** Every other sovereign belligerent gets its
1939-era flag, but Germany maps to `de.svg` — the modern black-red-gold
flag-icons flag, not the period (swastika) one — since displaying the
historical Nazi flag as ordinary in-game UI chrome serves no purpose here.

### Vendored period flags

All files below are in the **public domain** (PD-old: pre-1929 designs and/or
government works whose copyright has expired). Each is vendored verbatim from
Wikimedia Commons into `src/ui/assets/flags/` with a source + licence comment in
the file. Retrieved 2026-08-30 via `commons.wikimedia.org/wiki/Special:FilePath/`.

| File | Entity | Design / era | Commons source |
|---|---|---|---|
| `it-1861-1946.svg` | Italy, Libya | Kingdom of Italy tricolour with Savoy arms | `File:Flag of Italy (1861–1946).svg` |
| `su-1936-1955.svg` | (Soviet-territory entities, if mapped) | USSR state flag 1936–1955 | `File:Flag of the Soviet Union (1936–1955).svg` |
| `gr-1935-1970.svg` | Greece | Royalist land flag (blue field, white cross), restored 1935 | `File:Flag of Greece (1822–1978).svg` |
| `yu-1918-1941.svg` | Yugoslavia | Kingdom of Yugoslavia blue-white-red | `File:Flag of the Kingdom of Yugoslavia.svg` |
| `eg-1922-1958.svg` | Egypt | Kingdom of Egypt (green, crescent + 3 stars) | `File:Flag of Egypt (1922–1958).svg` |
| `iq-1921-1959.svg` | Iraq | Kingdom of Iraq 1921–1959 | `File:Flag of Iraq (1921–1959).svg` |
| `ir-1925-1979.svg` | Persia | Imperial state flag with Lion and Sun | `File:State Flag of Iran (1933-1964).svg` |
| `za-1928-1994.svg` | South Africa | Union of South Africa 1928–1994 ("oranje-blanje-blou") | `File:Flag of South Africa (1928–1994).svg` |
| `et-empire.svg` | Ethiopia | Ethiopian Empire, Lion of Judah | `File:Flag of Ethiopia (1897-1974).svg` |
| `cn-roc.svg` | Nationalist China | Republic of China, "Blue Sky with a White Sun" | `File:Flag of the Republic of China.svg` |
| `manchukuo.svg` | Manchukuo | Japanese puppet state 1932–1945 | `File:Flag of Manchukuo.svg` |

### Additional period-correct variants integrated from the historical-flags branch

These assets were retained while keeping the newer centralized 200-country registry:

| File | In-game use | Historical treatment |
|---|---|---|
| `es-1938-1945.svg` | Spain, Río de Oro | Nationalist state flag, 1938–1945 |
| `af-1931-1973.svg` | Afghanistan | Kingdom of Afghanistan |
| `lt-1918-1940.svg` | Lithuania | Independent Lithuania tricolour |
| `np-pre1962.svg` | Nepal | Pre-1962 double-pennon flag |
| `sy-1930-1958.svg` | Syria | Syrian Republic flag |
| `tibet-1916-1951.svg` | Tibet | Historical Tibetan flag |
| `ph-1936-1985.svg` | Philippines | Period geometry and colour treatment |
| `brunei-1906-1959.svg` | Brunei | 1906–1959 protected-state flag |
| `mengjiang-1939-1945.svg` | Mengjiang | Seven-stripe flag adopted 1 September 1939 |
| `ve-1930-2006.svg` | Venezuela | Seven-star 1930 design |
| `bo-1851.svg` | Bolivia | Red-yellow-green tricolour |
| `om-muscat.svg` | Oman | Muscat plain-red period flag |
| `pe-civil.svg` | Peru | Period-valid civil/national flag |
| `tn.svg` | Tunisia | Long-standing Tunisian design |

The source and reusable licence are embedded in each historical SVG. Some are public domain and some are CC BY-SA; retain those comments when optimizing or transforming the files.

The project also vendors flat SVG country art from [flag-icons](https://github.com/lipis/flag-icons), version 7.5.0, under its MIT licence. The licence text is included as src/ui/assets/flags/FLAG-ICONS-LICENSE.txt. The existing period-specific art remains preferred for historical entities. The remaining flat flag-icons art is a compact visual identifier; small emblems and star counts can differ from the period version at the icon sizes used by the UI.

### Country coverage

France: Algeria, Tunisia, French West/Central African regions, Madagascar, Syria, Indochina, Tahiti, and New Caledonia.
United Kingdom: British African, Indian, South-East Asian, and Pacific territories. Belgium: Belgian Congo. Portugal: Portuguese African territories. Italy: Libya, Somalia, and Eritrea. US, Canadian, Brazilian, Argentine, Australian, Japanese, Dutch East Indies, and Soviet regional entries use their corresponding national flag.

There are no scenario-country gaps: the test suite checks every name in the authoritative 200-country world roster has both a mapping and a vendored SVG.

### Research provenance

The entity categorisation (sovereign / colony / fictional) and candidate flags
were produced by a Codex (`gpt-5.3-codex`, medium effort, read-only) research
pass over the exact 200-country roster, then spot-checked against Wikimedia Commons and the bundled Flag Icons source
before vendoring. Notable corrections during review: Codex's Ethiopia and
Romania Commons links pointed at modern files; the period files above were used
instead. Low-confidence rows (Communist China, the cliques, Tibet, Syria, and
Burma) now use the parent flag stated in the country coverage rule above.

## Music

Ironfronts uses music from the **0 A.D. soundtrack** by Wildfire Games and its music contributors.

### License

The official 0 A.D. music page states that the soundtrack is released under the
**Creative Commons Attribution-ShareAlike 3.0 Unported (CC BY-SA 3.0)** license.

- Official soundtrack page: https://play0ad.com/media/music/
- License: https://creativecommons.org/licenses/by-sa/3.0/
- Official May 2015 MP3 archive:
  https://play0ad.com/wp-content/uploads/2015/06/0-AD-Music_updated_May2015.zip

The soundtrack assets remain under CC BY-SA 3.0. This notice does not relicense
Ironfronts source code.

When redistributing these tracks or adaptations of them, preserve attribution
and comply with the ShareAlike terms of CC BY-SA 3.0.

### Archive used for the Ironfronts soundtrack catalog

The supplied `0-AD-Music_updated_May2015.zip` contains:

- 31 MP3 tracks
- approximately 89.63 MiB total audio
- approximately 97.2 minutes total runtime
- archive SHA-256: `b04049a17fe33ff5ff87bf243dd81d4b2790e9d68e76f44cf459a1ce63407cea`
- 128 kbps MP3 for 30 tracks
- 160 kbps MP3 for `Cisalpine_Gaul.mp3`

The MP3 files only contain basic album/title ID3 metadata, so this document
preserves creator attribution separately.

### Primary music credits

The soundtrack is led by **Omri Lahav**. Known primary-artist exceptions and
collaborations in this 31-track set include:

- **Jeff Willet** — First Sighting; Elusive Predator
- **Mike Skalandunas** — Tavern in the Mist
- **Omri Lahav & Shlomi Nogay** — Valley of the Nile

0 A.D. release notes also credit Jeff Willet with percussion on Celtica and
The Hellespont, and credit additional performers on various recordings.

### Ironfronts music grouping

#### Menu

- Calm Before the Storm
- Honor Bound

#### Match opening

- First Sighting

#### Relaxed / peace rotation

- Ammon-Ra
- An Old Warhorse Goes to Pasture
- Celtic Pride
- Celtica
- Cisalpine Gaul
- Dried Tears
- Eastern Dreams
- Elysian Fields
- Forging a City-State
- Harsh Lands, Rugged People
- Harvest Festival
- Highland Mist
- In the Shadow of Olympus
- Juno Protect You
- Land Between the Two Seas
- Mediterranean Waves
- Peaks of Atlas
- Sands of Time
- Tavern in the Mist
- The Hellespont
- The Road Ahead
- Valley of the Nile
- Water's Edge

> Ironfronts intentionally places **Dried Tears** in the relaxed rotation to
> follow the selected soundtrack design. In 0 A.D. it was historically used as
> a defeat cue.

#### War / battle rotation

- Elusive Predator
- Helen Leaves Sparta
- Karmic Confluence
- Rise of Macedon

### Runtime source policy

During development, tracks that still exist in the archived public
`0ad/0ad` GitHub mirror are streamed from commit
`61a3b9507d974084e6badb88a0826bd89a6d5b8b` so playback is deterministic
and does not follow a moving branch.

The current archived mirror no longer contains **First Sighting** or
**Elusive Predator**. The music catalog therefore also supports same-origin
MP3 files under `public/audio/music/`. Once the May 2015 archive is vendored,
those two tracks (and optionally all tracks) should be served locally rather
than depending on an external mirror.

## Sound effects and ambience

### 0 A.D. interface sound effects

Three active cues are copied unmodified from the 0 A.D. public audio tree:

| Vendored file | Upstream source path | Used in Ironfronts for |
|---|---|---|
| `0ad-army-select.ogg` | `interface/select/building/sel_universal_1.ogg` | Army selection |
| `0ad-move-order.ogg` | `interface/ui/rally_click_01.ogg` | Move-order confirmation |
| `0ad-close-battle.ogg` | `attack/weapon/sword_attack_08.ogg` | Close-combat cue |

`alarmattackunit_1.ogg` comes from `audio/interface/alarm/alarmattackunit_1.ogg` and plays the under-attack alert. The upstream audio asset tree is licensed CC BY-SA 3.0 (see its `audio/LICENSE.txt`). The source and CC BY-SA 3.0 notice are recorded in [`0ad-AUDIO-CREDITS.txt`](public/audio/sfx/0ad-AUDIO-CREDITS.txt) and [`0ad-AUDIO-LICENSE.txt`](public/audio/sfx/0ad-AUDIO-LICENSE.txt).

### Other sound effects and ambience

#### Kenney UI Audio — CC0 1.0

Ironfronts currently uses three UI samples from **Kenney's UI SFX Set**:

- `public/audio/sfx/ui-click.wav` — original `click1.wav`
- `public/audio/sfx/ui-hover.wav` — original `rollover2.wav`
- `public/audio/sfx/ui-switch.wav` — original `switch14.wav`

Original author: **Kenney Vleugels (Kenney.nl)**  
License: **Creative Commons Zero (CC0 1.0 Universal)**  
Original source: https://kenney.nl/assets/ui-audio

The WAV copies were vendored from the CC0 mirror
`Calinou/kenney-ui-audio` at commit
`8c3d81b9159d058c444f89d12d518276b0b09345`. That mirror documents the
WAVs as lossless conversions of Kenney's original OGG files.

Attribution is not required by CC0, but is preserved here.

#### Ylmir — Rain (loopable) — CC0 1.0

`public/audio/ambience/rain.ogg` is from **Rain (loopable)** by **Ylmir**,
published on OpenGameArt.org.

License: **Creative Commons Zero (CC0 1.0 Universal)**  
Original source: https://opengameart.org/content/rain-loopable

The vendored file is the 45-second `3.ogg` variant from the original
`Rain OGG.zip` pack, re-encoded from 160 kbps to 96 kbps Vorbis with no
other modification. It was copied from
`halogenandtoast/ArkhamHorror` at commit
`7cca20a30a271a1386041a5381622ae46ab0f26d`, which preserves the original
source and CC0 license notice.

The rain loop is intentionally non-spatial: rainfall should surround the
listener rather than sound like a single point emitter. Directional events such
as thunder are routed separately and can use HRTF spatialization.

#### Spring Spring — map/paper movement — CC0 1.0

The dossier movement now uses the two **Opening and Closing a Map Sounds**
recordings published by Spring Spring (Julie Damsgaard / Spring Enterprises):

- `public/audio/sfx/dossier-open.wav` — original `snd_use_map.wav`
- `public/audio/sfx/dossier-close.wav` — original `snd_close_map.wav`

License: **Creative Commons Zero (CC0 1.0 Universal)**  
Original source: https://opengameart.org/content/opening-and-closing-a-map-sounds

The copies were vendored from `Brandon-Valley/NationalParkAfterDark` at
commit `3380da9e4bdcc86c52b70e36e205260f1139ba71`.

#### Kenney Interface Sounds — order confirmation — CC0 1.0

`public/audio/sfx/order-confirm.wav` is Kenney's
`confirmation_002.wav` from the **Interface Sounds** pack.

Author: **Kenney Vleugels (Kenney.nl)**  
License: **Creative Commons Zero (CC0 1.0 Universal)**  
Original source: https://kenney.nl/assets/interface-sounds

The file was vendored from `Calinou/kenney-interface-sounds` at commit
`4596a49eaf5a533948d49a47467f606bcdea70ff`.

Ironfronts layers a very quiet low-frequency generated thump underneath this
sample for the Begin/Resume/confirm action so an order feels mechanical and
weighty rather than like a generic web-button click.

#### SketchMan3 — wind whoosh loop — CC0 1.0

`public/audio/ambience/wind.ogg` is **wind whoosh loop** by SketchMan3.

License: **Creative Commons Zero (CC0 1.0 Universal)**  
Original source: https://opengameart.org/content/wind-whoosh-loop

The author describes it as a looped/EQ'd section of the CC0
`Loopable Dungeon Ambience` recording. The copy used here was vendored from
`pacsui/grapple_thing` at commit
`b659aacd272b09db090b0d53ee80a5102cbb2e45`.

Wind is a quiet non-spatial world bed and begins when the rendered world is
ready.

#### jasinski / qubodup — coastal waves — CC0 1.0

`public/audio/ambience/ocean-waves.wav` is the first **Beach Ocean Waves**
recording by jasinski, submitted to OpenGameArt by qubodup. The source pack
contains four short beach-wave recordings and is published under CC0.

License: **Creative Commons Zero (CC0 1.0 Universal)**  
Original source: https://opengameart.org/content/beach-ocean-waves

The WAV copy was vendored from `AdamSmif/Goonie-Golf` at commit
`d51cfa36096caf45fd1a7c161ca8ce61472e082a`, where it is stored as
`wave_01_cc0-18363__jasinski__alkaibeach.wav`. Its source blob SHA is
`f73ce52739ba332e01a2c0a6aa90bbdec2bdaafb`.

Ironfronts currently fades this coast recording in only when the camera target
is open water and the camera is below regional overview distance. A later
spatial pass can replace that binary trigger with distance-to-coast HRTF
emitters and a richer multi-wave bed.

#### rubberduck — thunder — CC0 1.0

`public/audio/sfx/weather-thunder.ogg` is
`sfx100v2_thunder_01.ogg` from rubberduck's **100 CC0 SFX #2** pack.

License: **Creative Commons Zero (CC0 1.0 Universal)**  
Original source: https://opengameart.org/content/100-cc0-sfx-2

The file was vendored from `pegross/card-crafter` at commit
`82c11e0a3bae1fbd8ed741c00dba91d3afc078e6`.

Thunder is the first sampled effect routed through an HRTF `PannerNode`.
The weather diagnostics panel exposes a Thunder Preview button so headphone
users can verify the directional effect independently of the rain toggle.
