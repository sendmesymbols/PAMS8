# 15 · Ground Guide (deployable-terrain check)

Optional engine that tells the user, **while they draw**, whether the symbol is
on deployable land, near a no-go area (and how far), partly inside one, or
inside one. It is gated by `features.groundGuide` and needs a
**terrain bundle** — a folder of static tiles produced by the data pipeline in
`tools/terrain-pipeline` and served by the host app from any plain web server.
With no bundle configured the engine is dormant and existing hosts are unaffected.

**Where the bundle lives.** The pipeline writes it to `MS/Data/terrain-bundle` (git-ignored, several GB).
`npm run dev` serves that folder at `/terrain-bundle`, so the default `groundGuide.bundleUrl` works in the
harness with nothing to copy. A host app copies the folder to wherever it serves static files and sets
`groundGuide.bundleUrl` to that URL.

```
HOST SERVER  /terrain-bundle/ (static files)      BROWSER
  manifest.json  rules.json                        TileLoader  (fetch + decode, pan/zoom only)
  class/{z}/{x}/{y}.png                                 |
  dist_<profile>/{z}/{x}/{y}.png                   TileCache   (LRU of Uint8Array tiles)
                                                       |  synchronous read  <- every mouse move
                                                  GroundGuide
                                                    ProfileResolver  SIDC -> mobility profile
                                                    Sampler          geometry -> class, distance
                                                    Evaluator        samples + rules -> verdict
                                                    FeedbackUI       cursor badge + document events
```

The **hot path** (every `onDrawProgress`) never touches the network: it converts
the geometry to pixel indices and reads typed arrays already in memory. Tiles
that are not loaded yet contribute `unknown` samples and are requested in the
background; the **cold path** (view extent change) prefetches the tiles under
the viewport plus a margin.

---

## Public API

```ts
const gg = symbolEngine.groundGuide;          // GroundGuide | null

await gg.configure({ bundleUrl: '/terrain-bundle' });   // loads manifest + rules
gg.setOptions({ mode: 'advise', nearThresholdM: 250 });  // see GroundGuideOptions
gg.enable(); gg.disable();

const v = gg.evaluateGeometry(geometry, sidc);   // synchronous, from cached tiles
// v: { verdict, profile, profileLabel, classCode, className, distanceM, fraction, samples, unknown,
//      message,   <- headline: what is wrong and why
//      detail,    <- second line: what it means for this unit type / what is nearby
//      nearest }  <- { kind, classCode, className, distanceM, bearingDeg, compass } or null

gg.sampleAt(point)        // { classCode, distanceM | null } for the active profile
gg.resolveProfile(sidc)   // 'dismounted' | 'wheeled' | 'tracked' | 'vessel' | 'generic' | 'exempt'
gg.getManifest()          // bundle manifest or null

await gg.speedAround([lon, lat], { sidc })      // T Speed at a point (see "Speed (T)"); speedText() for Copy as Text
gg.moverFor(sidc)         // { key: 'a_tracked', label, cat: 'A', from: 'catalog' } — who moves
gg.speedTables            // the speed tables in force; gg.setSpeedTables(patch) overrides any part
```

### Verdicts

| verdict   | meaning |
|-----------|---------|
| `ok`      | every sample is on deployable terrain and farther than `nearThresholdM` from no-go |
| `near`    | deployable, but the nearest no-go pixel is within `nearThresholdM` (`distanceM` given); also a line/area whose share in no-go is below `partialFraction` ("touches no-go", `distanceM` = 0) |
| `caution` | on a "conditional" class for this profile (e.g. steep slope for wheeled) |
| `partial` | line/area: a share of samples (`fraction` ≥ `partialFraction`) is inside no-go |
| `in`      | point inside no-go, or line/area mostly inside |
| `unknown` | no tile coverage yet (loading, or outside the bundle's area) |
| `exempt`  | the symbol's profile is `exempt` (air, space, SIGINT, cyber …) |
| `off`     | engine disabled or no bundle configured |

### What the advice says

Every verdict explains itself — why, how far, what is near, and which way:

| situation | headline | detail |
|-----------|----------|--------|
| in no-go | `Permanent Water: NO-GO for Dismounted Force` | `Nearest suitable ground: Bare / desert, 314 m to the E` (or `No suitable ground within 1.1 km`) |
| close to no-go | `Permanent Water 120 m to the W` | `NO-GO for Dismounted Force` |
| line/area partly in | `Partially in Permanent Water (43%): NO-GO for Dismounted Force` | |
| touches no-go | `Encroaching on Permanent Water (2%): NO-GO for Wheeled Vehicle` | |
| difficult ground | `SLOW-GO: Built-Up Area` | `SLOW-GO terrain for Wheeled Vehicle. Nearest NO-GO: …` |
| suitable | `Suitable: Bare / Desert` | `Nearest NO-GO: Permanent water, 580 m to the W` (or `Clear of NO-GO terrain within 2.5 km`) |

The badge title above the headline uses the same words: *Suitable Position*, *Adjacent to …* /
*Encroaching on …*, *SLOW-GO Terrain*, *Partially Obstructed*, *Unsuitable Position*.

**The cursor card.** The coloured header gives the verdict, an **S** keycap with *Quick Fix* while the quick fix can
help, and the civil flag; its second line says **who the ground is judged for**: the mode's icon and name with the
echelon (`Dismounted Force · Battalion`), a *Set by Hand* tag when P chose the mode instead of the symbol, and the
season and light the going and speed are read for (`Dry, Nov · Day`). When the going overlay is fixed in the settings
to another mode, an amber line under the header says so (`Map colours show Tracked, not Dismounted Force`). Under it
the card is label-left rows split by hairlines (2026-11-07); Why has no label and takes the card's whole width.
Since 2026-11-06 the card is **minimal** by default (`card.cursor: minimal`): these rows and nothing else, so it stays
short while it follows the cursor; `card.cursor: full` brings back every section the switches below turn on.
With the Detail closed the minimal card reads only what its rows need (the going at the point, the cover, the road
for the mode, the ITG candidates and a pixel-only obstacle scan: about 2 ms more a move in central Lahore, measured 2026-11-07); the terrain
rays, road density and feature queries wait for the Detail.

| row | shows |
|-----|-------|
| *(Why, no label)* | the GO / SLOW-GO / NO-GO scale with the verdict's step lit, the deciding ground, and the rule owner's reason when the bundle gives one |
| **Key facts** | two cells: the going in the other season (*After Rain*, or *When Dry* in the wet) and the cover or concealment the mode needs most (`Cover · Direct Fire: None`), each a word with a dot in its colour |
| **Inside** | only while some of it is in NO-GO, with no label and the card's whole width: how much and in what, as `34% of the Frontage in Permanent Water` for an echelon (judged on its frontage) or `of the Shape in …` for a line or area (the commonest NO-GO class among the samples in it). An echelon gets the **frontage strip**: 16 small bars across the front, left to right as the unit faces (compass letter at each end), green or orange for SLOW-GO with red rising by the share of that block in NO-GO, so the card shows which end is in it (`footprint.front` / `frontEnds` on the verdict, from the samples the verdict already took). A line or area keeps the plain bar |
| **Nearest** | `card.nearest: ranked` (default, 2026-11-07): up to three different things round the point, most important first, each a coloured dot, its name, distance and direction, and why it matters in small type; one compass under the label (it turns with the map) carries the first as the needle and every one, the first included, as a dot in its list colour (2026-11-08: a red needle alone near north read as the compass's own north needle; a dot moved in by a clash goes further in near north, and the N is drawn last on a dark halo). The order: the ground that decides the verdict; an obstacle that is NO-GO for the mode; better cover when the field the mode needs is Poor or None here, and the nearest place when the civil flag is raised; the road for the mode, an obstacle that slows it, a strong ITG candidate; the nearest place; an ITG candidate or an obstacle that does not stop the mode. One of each kind, the same ground seen twice kept once, and the point's own class (already in Why) left out. Under a metre reads *Touching* / *At the Point*. `card.nearest: deciding` shows only the deciding ground, as before |
| **Inter Gap Rule** | footprint-judged echelons: the gap to the next same-echelon unit against the minimum |

In `enforce` mode a red strip closes the card ("Enforce Mode: A click here is refused. Hold Shift and
click to place it anyway."). The P / S keys are explained in the Legend, not on the card. A foot
cue names the **D** and **H** keys.

**The hint chip (H).** While drawing, **H** shrinks the card to a small chip by the cursor (2026-11-07: the user
sometimes wants to see the map under the symbol and only a hint of GO / NO-GO): the verdict colour and icon, one word
(*GO*, *SLOW-GO*, *NO-GO*, *NO-GO Near*), and the one figure that changes the decision (`29% Inside`, or
`180 m SW` with its arrow, or *Touching*, when NO-GO ground is close), a *Refused* tag in enforce mode, and a faint
**H** keycap. It stays a chip across moves and draws until **H** again brings the card back; `card.hint` starts the
session with the chip. H does nothing when no symbol is being drawn. A see-through card was considered and left out:
text over imagery stops being readable before the map under it becomes visible.

**Clear ground on the chip** (2026-11-08, the user picked the arrow chip from `ground-guide-card-concepts.html`). When
some of a point symbol is in NO-GO, the chip adds the way out: a solid pointer that turns with the map, then
`Clear Gr 382 m NE`, the nearest spot where all of the symbol (its footprint for an echelon) is out of NO-GO
(`NO-GO · 44% in · ➤ Clear Gr 382 m NE`; the share shortens to `% in` beside it). It is the S Quick Fix's own search
(`_findSnap`), so **S moves the symbol exactly there**; the spot can be GO or merely out of NO-GO (Marginal / SLOW-GO),
as for S. `No clear Gr in 5.1 km` when the search reaches its limit (`SNAP_MAX_PX`) with nothing; nothing while it waits
on tiles, and nothing for lines and areas (S is points only). The search costs 3–6 ms, so `_clearFor` runs it at most
every 120 ms while the cursor moves (`CLEAR_INTERVAL_MS`; in between, the spot already found is kept and only its
distance and direction follow the cursor), at once when the cursor has gone over half the way to the spot, and once
more when the cursor rests. Hosts get it as `GroundGuideVerdict.clear` (`GroundGuideClearGround`) on
`ground-guide-advice`; screen readers hear "Clear ground 382 m NE".

**The Ground Detail (D).** Everything else the engine reads is in a wide card docked at the foot of the map
(`GroundGuideDetail.ts`), opened with **D** while drawing, with a tab a GROTBC letter and a last **Legend** tab.
It **never scrolls** (2026-11-07: the tabs are switched by key while the mouse places the symbol). Under the tabs an
**answer strip** (`GroundGuideDetailSummary.ts`) opens with who the ground is judged for (mode, echelon, *From the
Symbol* or *Set by Hand (P)*, season and light, and the overlay warning), then the letter's answer and key facts on
one line (facts that do not fit the width are left to the tiles). Below it a band of fixed height holds the tab's
pictures, then its lists and notes, placed down columns first-fit (a short tile fills the space under a tall one; a
list taller than the band continues at the top of a later column). What does not fit the card's width goes to a next
page: **the same letter again turns the page**, wrapping from the last page to the first, and **Shift + the letter**
goes back a page (2026-11-08; the letter no longer closes the card); the footer shows `Page 1 of 2` and the keys.
Since 2026-11-08 the card **fills its width**: when a tab fits one page its tiles are shared out side by side over
every column there is room for (in order, the tallest column as short as it can be, a column up to 560 px), and a last
page with columns to spare does the same with its own tiles, so a short tab no longer leaves half the card empty.
Text is **12 px at the least** everywhere, from the shared type scale in `GroundGuideTokens.ts` (the runtime rule that
raised small text in the Detail is gone, 2026-11-08), and the pictures' own labels are drawn at 10.5 px on screen at
the least. Label / value lists have a hairline and air between rows, so a value that wraps stays one row; the G
list's **Going** is a small grid (a mode a row, *Dry* and *After Rain* a column).

| tab | tiles |
|-----|-------|
| **G** Ground | the slope cross-section with the military crest (or the schematic slope and band gauge), the soil (texture triangle, source, cone index, strength gauge), the ITG candidates, the terrain / relief / water rows |
| **R** Roads & Rail | the road as a sign with its record, road network density (gauge, ways-out rose, route classification bar, what the band means), the road line for the mode, the route rows with rail and air (the check for the mode is on the strip) |
| **O** Obstacles | obstacles round it (dial), the exits strip (what blocks each direction), the gap cross-section when a canal or reach is recorded, the obstacle rows (natural and man-made with their effect are on the strip) |
| **T** Trafficability | the going gauge (dry and after-rain markers), the movement rose, the time-to-range rose, the going map (north up), the way out, who can move here, who moves how fast, going by month, **W** the year's weather, speed (headline, day / night grid, strip to the road) and the month's weather figures (the dry and after-rain going are on the strip) |
| **B** Built-Up | people (radar and rings, density scale), people by direction, the 1 km people map, out from here, ages, places; where (tehsil, sheet, grid, border), buildings and services, protected sites, against the province (the civil flag is on the strip) |
| **C** Cover | the four tiles, the cover rose, the nearest cover per field, the four levels as meters, what the mode needs and the area round it, what else is mapped (underground, landform, buildings); the four levels and the better cover nearby are on the strip |
| **L** Legend (key **K**) | the mode as pills (one click judges or paints for it), the overlay key with the season and day / night switches, **Map Layers** switches (going overlay with its opacity, terrain data boundary, People layer, indicator lines, footprint outline), the NO-GO and SLOW-GO lists for the mode, the keys. There is no docked legend on the map any more: this tab is the legend, and D opens the card before a draw too |

A letter key (**G R O T B C**, and **K** for the Legend, since L is Lasso Select) opens the detail on that tab; the same
letter again turns the page (wrapping), Shift + the letter goes back. **D** and **Esc** close it; the **first Esc closes
only the Detail** (it is stopped before the draw tool sees it) and a second Esc reaches the draw tool as before.
Only the active tab is built on each cursor move. **Copy as Text** in its header copies every registered
section as plain lines for orders. The detail keeps the last draw's content until closed. API: `guide.showDetail(open,
tab?)`, `guide.isDetailOpen`, `guide.detailTab` (`showBrief()` / `isBriefOpen` still work). The old T key, which
stepped the T block's tabs, is now the Trafficability tab; a folded T block on the full cursor card counts as open
while the detail is.

**The Gr Scope rail (V).** A side window docked at the right edge of the map (`groundGuide.scope.side`: right or left),
**shown and hidden with V** at any time the guide is on, drawing or not (2026-11-08, approved from
`ground-guide-scope-window.html`). It has **nothing to do with the mouse**: it never follows the cursor, and the cursor
card and its H chip are separate and unchanged (the cursor card steps aside from the rail, as it does from the Detail).
Plain V is free in the app; Ctrl+V stays paste. The choice is remembered between sessions; while it is hidden a small
**V · Gr Scope** tab sits at that edge (`scope.tab`; click it to show the rail). The rail is 400 × 836 px, scaled down to
fit a shorter map, and **never scrolls**. While both are open the Ground Detail stops short of it.
- **What it reads**: the symbol **being placed**; with nothing being placed, the **one selected symbol** (SymbolEngine
  passes its selection, `guide.setScopeTarget(graphic)`); else the symbol **just placed** (until the map is panned more
  than a fifth of the screen); else the **map centre** (a reticle, no verdict). A placed symbol is judged as the audit
  judges it (a mode set by hand when it was placed is kept), with the clear ground the S search finds.
- **Top**: the verdict bar (the ladder colour and title the cursor card uses), who the ground is judged for (mode,
  echelon, season, month, day / night), what it reads with the frontage (`Placing · Frontage 525 m · Facing N`), then
  the answer: how much of the frontage is in NO-GO and in what (a share that rounds to 0 is written 1%, never clear),
  and the way out: `Clear Gr 200 m NW` with **S** while placing a point, `No clear Gr within 5.1 km: check on the
  ground`, or the NO-GO beside a Marginal position.
- **The map** is the window, the real ground round the spot for the echelon: Section 240 m each way (rings 50 / 100 /
  200 m), Pl 720 m (100 / 300 / 600), Coy 1.5 km (250 / 500 / 1000), Bn 3.6 km (1 / 2 / 3 km), Bde 10 km (3 / 6 / 9 km);
  a point with no frontage and the map centre read like a Coy, a line or area widens the map to hold it. The symbol is
  a white arrow for its facing (not a unit frame: not every symbol is one); the frontage is drawn for the echelon, its
  front edge in blocks red where it is in NO-GO (pale for some, strong for most); the clear ground is the frontage again,
  dashed green, with an arrow to it (a pointer at the edge when it is off the map). **No Inter Gap marks** on the rail.
  The map turns with a rotated view (north badge top left), with a scale bar.
- **The GROTBC layers** (`GroundGuideScopeScene.ts`, from the bundle's class layer and `features/`): **G** hills with
  their heights, ridgelines, ITG candidates as violet diamonds; **R** MSR white (cased), all-weather blue, fair-weather
  violet, minor grey, tracks dashed, railways, road numbers, bridges close in; **O** canals and rivers, power lines;
  **T** the going under everything (the guide's own NO-GO / SLOW-GO / Marginal classing for the mode; off: plain ground
  with NO-GO kept in blue-grey); **B** built-up hatched, towns and villages sized by people, the biggest named; **C**
  trees and orchards dotted, nullahs and dry beds.
- **Kept clear**: the wider the echelon, the less is drawn. Bn drops tracks; Bde keeps only MSR and all-weather roads;
  villages only below Bn; bridges to Coy; spot heights to Pl; junctions from Bn; ITG at most 6 drawn (strong first, then
  nearest; the legend gives the count); names a handful (the 3 biggest towns, the 2 highest points, road numbers),
  never one over another. A place or hill recorded twice (two sources) is drawn once.
- **Legend**: under the map only, one line per letter, each giving the nearest or biggest of each thing in view
  (`N-5 MSR Cl 70 383 m N`, `Jhelum 190k 2.3 km N`, `NO-GO Gr at the symbol`, the going shares). **Each line is that
  layer's switch**: click it to hide or show the layer (remembered).
- **With the Extended View on** (F; 2026-11-12) the same rail reads the same spot in its Extended mode, see *Extended
  View* below. Its foot shows **F Ext View** (off) or **F Close Ext** (on).
- API: `guide.showScope(open?)` (no argument toggles, as V does), `guide.isScopeOpen`, `guide.setScopeTarget(graphic |
  null)`; event `ground-guide-scope` `{ open }`.

**Visual review (2026-11-08, the user's picks from `ground-guide-visual-options.html`).** One type scale and one set of
colours for every Ground Guide surface live in `GroundGuideTokens.ts`: sizes 12 / 13.5 / 15.5 / 18 / 22 px, weights
400 / 600 / 750, labels `#c3cbd3`, stronger hairlines, no faded text, dark only.
- **Verdict ladder** (bar, chip, gauge, overlay, Legend key, indicator lines): *Suitable* green ✓, *Marginal* yellow
  outline triangle (Adjacent: the shape is on GO ground beside NO-GO, so the gauge lights **GO** with a
  `NO-GO 120 m NE` tag), *SLOW-GO* orange filled triangle, *Part NO-GO* hatched red outline octagon (Encroaching,
  Partially Obstructed), *NO-GO* deep red filled octagon with a cross, *Checking* grey. Red and green mean verdicts
  only: roads are white with a dark casing and the letters MSR, blue all-weather, violet fair-weather, dashed grey
  track; other units' footprints violet; natural obstacles blue-grey; letter badges and tabs neutral.
- **Cursor card**: the bar holds the verdict only (icon, 18 px title, `33% Inside`); mode, echelon, season, light
  and the civil flag's people count (written out) sit on a neutral line under it; Why opens with the gauge (one bar in
  three colours, a pointer over the lit step); labels are written to fit (two lines rather than cut); the footer is
  *D Detail · H Hint* (plus a lit *S Quick Fix* when it can help). With the Detail open the card opens on the side of
  the cursor that has room and never over the Detail; where no side has room it folds to the chip until there is.
- **Ground Detail**: every tab shows its letter, a short name and **its own answer** as a dot and a word (the open
  tab light, tabs neutral); who the ground is judged for has its own line under the tabs; each strip opens with the
  letter's **answer block** (22 px, in its verdict colour, judged for the mode), then the facts. One idea, one name:
  road crossings of the circle are **Rds out** (`15 in 7 Dirs`, R only); cross-country directions for the mode are
  **Open Dirs** (`6 of 8`, the same reading in O and T); R's route uses the road T found when the 1:50k map has none
  within 500 m; R's density callout judges for the mode. Read-only scales (slope band, people band) are rulers with a
  marker; *Who moves how fast* is a plain grid. Every round picture shares one frame (120 px, one ring, one N, a
  one-line key under it) but keeps its own shape; the Rds out rose's key says white MSR, blue all-weather, violet
  fair-weather. Group labels are sentence case; capitals only for GO, SLOW-GO, NO-GO, MSR, ITG.
- **Height**: drag the grip on the Detail's top edge to 40, 50 or 60 % of the window (remembered, 50 % to start;
  Up / Down on the focused grip); the card is never shorter than 440 px, so the band keeps the 220 px its tallest
  tiles need, and the height is the same on every tab.
- **Map labels**: none (the user first chose a dark plate, then had it removed the same day because it covered the
  ground; the line and its end marker in the verdict colour remain).

The distance layer only stores *how far* the nearest no-go is, not *what* it is,
so the guide searches the class tile around the deciding sample (a window of
±32 tile pixels, about ±1 km at the finest level) for the closest pixel of the
opposite kind. It reports that pixel's class and compass direction; the distance
comes from the pipeline's exact layer when it is below the layer cap. Beyond the
window, when the distance layer still has the no-go (2026-11-07), the guide walks down that layer from the point
(sixteen reads round it, a step of half the distance left) to the no-go's edge and takes the bearing from there,
naming the class from the pixels at the walk's end, so the card's Nearest keeps its compass (at z12 it agreed with
the pixel scan within 4°). Inside no-go, beyond the window, it says so ("No deployable ground within 1.1 km")
instead of guessing.
A shape that spans tiles still being fetched is judged on what is known and says
`Still loading terrain data`.

**While tiles load**, the cursor card does not blank out. When the tile under the cursor is missing, the
last real verdict of the draw stays up, but **grey**: the bar says *Checking* with `Last: Suitable` beside it, the
gauge lights nothing and the facts read "…" (2026-11-08; a verdict judged before all its tiles arrived is shown the
same way, unless what is known already puts NO-GO ground in the shape, which stays red), provided the cursor is within
80 screen pixels of where that verdict was given (measured on screen between the two map positions, so
panning is accounted for). With nothing close enough to show, the card keeps what it had and waits 200 ms
before saying `Terrain data loading…`, so a tile that arrives in a blink never flashes it. Outside the
bundle's bounds it says how far the nearest data is and which way ("Outside terrain data coverage,
nearest data 42 km NW").

### Echelon footprint

A unit is not a point: it holds **frontage** (width across its front), **depth** (to its rear)
and keeps an **intergap** to the next unit of the same echelon along the front. A land-unit symbol
(symbol set 10) with one of these echelons is therefore judged on the ground it covers, not on
its click point (`groundGuide.footprint.enabled`, on by default). Other echelons (team, squad,
regiment and above) stay a point.

| echelon (SIDC digits 9–10) | frontage | depth | intergap |
|----------------------------|----------|-------|----------|
| Section (13)   | 75–100 m       | none (a line) | 100–150 m |
| Platoon (14)   | 450–600 m      | none (a line) | 300 m |
| Company (15)   | 1200–1500 m    | 600–800 m     | 500 m |
| Battalion (16) | 3000–5000 m    | 2800–3000 m   | 1000–1200 m |
| Brigade (18)   | 10 000–12 000 m | 4000–6000 m  | 3000 m |

The footprint is centred on the symbol and sized in ground metres (converted to Web Mercator with
the cos-latitude factor). "Depth: none" means a line `frontage` long. `footprint.size` picks which
end of each range is used (`min` / `mid` default / `max`, the most cautious). The numbers live in
`GroundGuideFootprint.ts` (`ECHELON_FOOTPRINTS`) and a bundle's `rules.json` may override any of them:

```json
"echelons": { "14": { "name": "Platoon", "frontageM": [450, 600], "depthM": 0, "gapM": 300 } }
```

A placed symbol has no facing, so `footprint.facing` chooses how the footprint is oriented:

| facing | footprint |
|--------|-----------|
| `fixed` (default) | one rectangle whose frontage runs across `footprint.bearingDeg` (default 0° = north, so the frontage runs east–west) |
| `worst4` | the rectangle at 0°, 45°, 90° and 135°, keeping the worst verdict (a centred rectangle repeats every 180°, so these four cover every orientation in 45° steps) |
| `circle` | orientation-free disc whose diameter is the frontage (depth ignored) |

The footprint is sampled like any shape (edges every tile pixel, interior grid, capped at `maxSamples`),
so the existing rules apply: `fraction` ≥ 0.5 of the footprint in no-go → `in`, ≥ `partialFraction` →
`partial`, a sliver → `near` ("touches"), otherwise distance to no-go decides `near` / `ok`. The detail
line names the footprint: `Platoon footprint 520 m front, facing N`. With `enforce`, `in` and `partial`
therefore refuse a unit whose *footprint* straddles water even if its click point is dry.

`footprint.outline` draws the footprint on the map while placing (blue). The cursor card keeps clear of it
(2026-11-08): the usual spots beside the cursor first, then beside the frontage or clear of it above / below, and
only where none is clear the old spot. It is also in the verdict:

```ts
v.footprint: { code, echelon, frontageM, depthM, gapM, facingDeg | null, facing, ring: [x, y][] } | undefined
```

**Intergap check** (`footprint.spacing`, on by default, advisory only — it never changes the terrain
verdict and `enforce` never refuses on it). The guide compares the footprint with same-echelon,
same-side (friendly / hostile / neutral) point symbols already on the map (the force, tactical-point,
tactical and legacy layers; the symbol's SIDC decides echelon and side). The gap is the box-to-box
distance between the two footprints (0 when they touch or overlap); below the echelon's minimum
(the low end of its intergap range) the badge adds an amber line — `⚠ Only 120 m from the next
Platoon — keep at least 300 m between them` or `⚠ Overlaps a neighbouring Platoon footprint …` —
and the offending neighbours are outlined in orange. Under `worst4` the tightest of the four facings is
used; under `circle` the gap is centre distance minus the frontage.

The placed symbols are grouped by echelon and side once and reused for two seconds, not re-scanned on every
mouse move (the grouping is dropped when a draw starts or ends and at the start of an audit), so the check
costs the same however many symbols are on the map. A symbol judged after it was placed (an audit, a
re-check after a move, "Ground check…") is never counted as its own neighbour.

```ts
v.spacing: { status: 'ok' | 'tight' | 'overlap', minGapM, nearestGapM | null,
             conflicts: { at, gapM, ring }[], message | null } | undefined
```

The commit stamp (`attributes.groundGuide`) also records `echelon`, `frontageM`, `depthM` and `spacing`.

### Indicator lines

While drawing, a line on the map joins the symbol to the terrain that is the reason
for the advice (`groundGuide.indicators.enabled`, on by default). No text is written on the map
(2026-11-08: a label there covered the ground being judged; the cursor card names it and says how far):

| situation | line | end marker |
|-----------|------|------------|
| symbol too close to no-go (point, or the part of a shape nearest it) | red, dashed, to the nearest no-go edge | red ring |
| symbol inside no-go | **green**, dashed, to the nearest deployable ground (where it could move to) | green diamond |
| line/area partly or mostly in no-go (or touching it) | red, from the cursor to the nearest contested sample | red ring; the stretches of the line / area edge (or footprint outline) in no-go are drawn **solid red on a white casing**, plus red **×** on contested ground inside an area and on single samples too short to draw (at most 16) |
| deployable, caution, unknown | none | |

The edge is walked one tile pixel at a time (at most 1,200 points) and each run through no-go ground is
drawn from half a step before it to half a step after, so the colour stops where the ground does. That shows
where a line or area needs to move, not just how much of it is wrong.

The line has a white casing for contrast on imagery (a dark one under a yellow Marginal line). The graphics live on one ground-draped
`GraphicsLayer` (`ms-ground-guide-indicators`, `gg.indicatorLayer`) and are created once;
following the cursor only swaps geometry and toggles visibility, the same approach as
`ProximityEngine`, so no graphics are added or removed per move.

The geometry is also in the verdict, so a host can draw its own cue:

```ts
v.indicators: Array<{
  kind: 'no-go' | 'deployable' | 'contested',
  from: [x, y], to: [x, y],      // Web Mercator metres
  marks: [x, y][],               // contested samples of a line/area (decimated)
  stretches?: [x, y][][],        // contested only: runs of the edge that lie in no-go
  classCode, className, label
}>
```

`from` is the symbol for a point, the deciding sample for a shape that is merely close
to no-go, and the cursor (`view.toMap` of the last pointer position, falling back to the
shape's centroid) for a shape that is in no-go. `to` is the edge of the target, found by
the same ±32 px window search that names the nearest class.

### Map overlay

`groundGuide.overlay.enabled` (checkbox "Show terrain on map") paints the bundle on
the map so a planner can see where ground is available before placing anything.
It is a `BaseTileLayer` coloured client-side from the same tiles — no extra data —
and works in 2D and 3D (draped), sitting under the symbol layers.

| colour | meaning (for the chosen profile) |
|--------|----------------------------------|
| green  | Suitable |
| yellow | Marginal: suitable but within `nearThresholdM` of no-go |
| amber  | SLOW-GO |
| red    | NO-GO |
| clear  | no data / outside the bundle |

**The Legend.** While the overlay is on, or a terrain-bound symbol is being drawn, a card titled
*Legend* is docked bottom-left through the view's own UI (so it follows 2D / 3D switches). From top to
bottom:

- the **mode** the ground is judged for, with *Mode 2 / 5*, Previous / Next buttons and one icon per mode
  of the bundle. While drawing it is the draw's own mode, tagged *Auto · From Symbol* or *Set by Hand*,
  and the buttons do what P does. With nothing drawn it is the mode the overlay paints; under
  `overlay.profile: auto` the buttons change which mode that is until the next draw, and when the
  setting names a mode they change the setting (tagged *Set in Settings*);
- the overlay's four colours as a ramp (*Suitable*, *Marginal*, *SLOW-GO*, *NO-GO*) with
  `Marginal: Within 250 m of NO-GO` from the current `nearThresholdM`. The labels come from
  `OVERLAY_LEGEND`, so a host that renames the verdicts changes the card too;
- what counts as **NO-GO** and **SLOW-GO** for that mode, listed from the bundle's own rules
  (a vessel's NO-GO reads "Anywhere Off Permanent Water"). The ▾ button folds these lists away, and the
  choice is remembered in `localStorage` (`ms-ground-guide-legend-details`);
- the keys: **P** *Change Mode* (lit while a draw can change mode) and **S** *Quick Fix* (lit, in green,
  while the quick fix can help). They are left out for touch input and when `profileKey` / `snapKey` are off.

**Hints.** Nothing shows until a symbol is picked, so the guide says so once per browser (remembered in
`localStorage` under `ms.groundGuide.hintSeen`): "Ground Guide is on: pick a symbol and terrain advice
follows your cursor." Arming a symbol that is not terrain-bound (air, space, …) shows "This symbol is
not terrain-bound, so it gets no terrain advice." instead of leaving the missing card looking broken.

`groundGuide.overlay.boundary` ("Show official boundary", off by default) also draws the bundle's
`boundary.geojson`: the national outline (green), the provinces (grey), the Line of Control
(red, dashed) and the international borders (black). It is lines only, so it never hides the
terrain colours or your symbols. The file is written by the pipeline and named in
`manifest.boundary.file`; a bundle without one simply has nothing to draw. In the **official**
bundle (the pipeline's default) the whole of Jammu & Kashmir is on Pakistan's side, following the
Survey of Pakistan's *Pakistan Relief Map*, with the Line of Control shown as a line, not a limit;
`manifest.boundary.source` says which boundary built the bundle (`official`, `osm` or `custom`).
The engine draws exactly what the bundle contains and adds no geometry of its own.

`groundGuide.overlay.profile` chooses whose terrain is painted: `dismounted` (Dismounted Force),
`wheeled` (Wheeled Vehicle), `tracked` (Tracked Vehicle), `vessel` (Surface Vessel; water is green,
land red) or `generic` (Gr Based); `auto`
follows the symbol being drawn and keeps the last one when idle. Below the
bundle's minimum zoom nothing is drawn; above its maximum the finest tile is
over-zoomed. `gg.overlayLayer` exposes the layer. The overlay needs the guide
enabled and a bundle loaded, but works in any `mode`.

### Tile worker

Fetching and decoding a PNG tile costs about 3 ms of canvas readback and byte
loops, and painting an overlay tile about the same again — enough to saturate the
main thread while panning with the overlay on. With `groundGuide.useWorker` (default
on) that work runs in a Web Worker (`TerrainTileWorker`, bundled inline by Vite so
it needs no extra file on the host and works air-gapped). The worker also keeps its
own small decoded-tile cache so the guide and the overlay never decode a tile twice.

What moves and what does not:

- **Moves to the worker:** tile fetch + PNG decode (guide cold path), and the
  whole overlay tile (fetch, decode, paint).
- **Stays on the main thread:** the mouse-move verdict. It reads already-decoded
  typed arrays synchronously; a worker round trip there would add latency.

Measured with a message-channel responsiveness probe on 392 tile decodes / 120
overlay tiles (synthetic bundle): main thread busy **94 % → 31 %** (decode) and
**99 % → 20 %** (overlay paint). Wall-clock time improves only modestly
(about 8–18 %); the gain is that the map stays responsive, not raw throughput.

If a worker cannot start (no `Worker`, a CSP that forbids blob workers) or dies, every
call — including those already in flight — falls back to the main thread with
identical output (verified byte-for-byte), so enabling it cannot lose data.
`gg.tileWorkerActive` tells you which path is live; toggling `useWorker` at runtime
swaps the source without reloading the bundle. The painter
(`GroundGuideOverlayPaint.ts`) is a pure module shared by the worker and the fallback.

### Modes

- `off` — nothing is sampled.
- `advise` (default) — badge + events; the verdict is stamped on the graphic as
  `attributes.groundGuide = { verdict, profile, classCode, distanceM, fraction }`.
- `enforce` — as advise, plus `drawSymEnd` refuses to add a graphic whose verdict is in
  `blockOn` (default `['in','partial']`). A `ground-guide-blocked` event is dispatched
  so the host can show why. Plan load, paste and other programmatic placements
  (lifecycle suppressed, or carrying a pending id) are never checked or blocked.
  A refused draw is not re-armed, even in continuous creation mode.
  While drawing, the badge says when a click would be refused. On a refusal the guide itself
  shows a "Not placed" card at the cursor for five seconds (why, and what is nearby).
  **Shift-click places it anyway** (`groundGuide.allowOverride`, default on): the graphic is stamped
  `groundGuide.overridden = true`, a `ground-guide-override` event is dispatched, and the host can record
  a reason with `guide.annotateOverride(graphic, reason)` (stored as `groundGuide.reason`).
  With `allowOverride` off the block is final.
  The legacy milsymbol sketch path (`drawMilSymbolInteractively`) shows advice
  but is not enforced.

### Document events

| event                     | detail |
|---------------------------|--------|
| `ground-guide-advice`        | the current `GroundGuideVerdict` (including `indicators`), dispatched only when the verdict text changes |
| `ground-guide-clear`         | `{}` when the draw ends or is cancelled |
| `ground-guide-state-change`  | `{ state: 'enabled' \| 'disabled' \| 'ready' \| 'no-bundle', isEnabled }` |
| `ground-guide-blocked`       | `{ verdict, drawEssentials }` in enforce mode |
| `ground-guide-tiles`         | `{ loaded, pending, failed }` — cache stats, for HUDs/tests |
| `ground-guide-override`      | `{ verdict, drawEssentials }` — enforce mode, Shift-click placed it anyway |
| `ground-guide-audit`         | `GroundGuideAudit` — `openAudit()` re-judged every placed symbol |
| `ground-guide-recheck`       | `GroundGuideAudit` — symbols re-judged after a move or edit |
| `ground-guide-profile`       | `{ profile, overridden }` — the draw is now judged for this unit type (P key) |
| `ground-guide-snap`          | `GroundGuideSnapResult` — the quick fix moved the symbol (`moved: true`) or found nowhere to go (`reason`) |
| `ground-guide-access`        | `{ graphic, access }` — the way out by road after a placement (`traffic.access`; `GroundGuideAccess`) |

### Distance units

`groundGuide.units` (`metric` default, `imperial`, `nautical`; Settings: *Distance units*) chooses how
distances are written everywhere the guide writes one: the card, the messages, the overlay key, the
refusal card and the ground-guide-check panel. `metric` is m, then km from 1 km; `imperial` is yd, then
mi from 1 mile; `nautical` is m, then nm from half a nautical mile (a shorter distance is never quoted
in nm). One decimal under 10 of the big unit, none above. It is display only: the data,
`nearThresholdM` (the "Near (m)" setting), the event payloads and the stamp stay in metres, so a host
can format them its own way. The setting is read by `fmtDistance`, so it applies to every guide on
the page.

### Touch screens and 3D

When the last pointer move was a finger, the card is centred **above** the touch point (below it only
when there is no room above), so the hand never covers it, and it does not offer the S, P and Shift-click
shortcuts (in the card, the Legend or the spoken sentence), since there is no keyboard to press them on; the refusal
card says that placing a refused symbol anyway needs a keyboard. The card is at most as wide as the
viewport, so it fits a narrow phone. The mode can still be changed with the Legend's buttons, and both it and the quick fix are available
from code (`setProfileOverride()`, `snapToDeployable()`).

In 3D the sampling zoom comes from `view.resolution`, which a SceneView does report; the extent-based
fallback only runs for views that do not. Measured on a tilted scene (up to 70°) the local pixel size under
the cursor differs from it by up to about 2× near the centre and 4× toward the horizon, but the zoom is
clamped to the bundle's finest level there, and a finer zoom than the screen shows only costs a few more
tiles; it never loses accuracy, so no correction is made.

### Accessibility

The verdict never relies on colour alone: the card's header carries an icon and the verdict in words
("Unsuitable Position"), the overlay key and the ground-guide-check panel give every colour a text label,
and a refusal says so in the card. All header colours meet WCAG 2.1 AA contrast for their text (4.5:1;
the green bar is `#1c8247`, and the orange "Partially Obstructed" bar uses dark text like the amber
ones); the bar colours against the card background pass 3:1.

The card follows the cursor and is rebuilt as it moves, so it is hidden from assistive technology
(`aria-hidden`) and a separate visually hidden `role="status"` `aria-live="polite"` region speaks
instead: one short sentence (verdict, why, and the keys S / Shift-click that can change it), only once
the cursor has rested on a verdict for half a second and only when the sentence changes. The quick
fix's "no usable ground within …" message is spoken at once. Cards that outlive a draw use
`role="alert"` for a refusal and `role="status"` for everything else ("ready", "loading", "not
terrain-bound"). The ground-guide-check panel moves keyboard focus to its heading when it opens, returns
it to whatever opened it on close (Escape or ×), shows a visible focus ring on every control, keeps
its controls at least 28 px tall, reads its summary as a status and does not animate for
`prefers-reduced-motion`. The map overlay itself is colour only by nature; its key is the text
alternative.

### Quick fix: move to usable ground

While a **point** symbol is being drawn on ground the verdict rejects (`in`, `partial`, or anything
`blockOn` refuses in `enforce` mode) the card's header shows an **S** keycap with *Quick Fix* and the Legend lights its S key; pressing **S** places the
symbol at the nearest ground that passes. `snapToDeployable()` does the same from code. It searches
rings of candidate spots around the cursor (out to 160 tile pixels, 16 directions) with the same verdict
function that gates a commit, footprint included, and prefers a clean `ok` spot over a marginal
`near`/`caution` one if it is only a little further out. It then clicks that spot with real pointer
events, so the symbol's own draw end, the commit check and the stamp run as usual (Ctrl+Z undoes it).
Lines and areas are not moved. Turn it off with `groundGuide.snapKey`.

### Judging for a different mode

The unit type the ground is judged for (`dismounted`, `wheeled`, `tracked`, …) comes from the SIDC, which
does not always say how a unit moves: a mounted and a dismounted infantry platoon share one. While a
symbol is being drawn the Legend names the **mode** ("Dismounted Force · Auto · From Symbol"), and **P**,
the Legend's Previous / Next or a mode's icon (or `guide.cycleProfile(1 | -1)` /
`setProfileOverride(profile | null)`) judges it for another mode of the bundle, stepping in the Legend's
order; reaching the SIDC's own mode goes back to auto. The card, overlay, quick fix and the commit check all follow at once.
It is for **that one draw**: arming the next symbol starts from the SIDC again. The stamp records
`groundGuide.profileOverride = true` with the profile used, and the audit keeps judging that symbol for the
profile it was placed with (the panel says "chosen when placed"). Symbols that are not terrain-bound have
nothing to change. Turn the key off with `groundGuide.profileKey`; the `ground-guide-profile` event reports
each change.

### Symbols already on the map

The advice above only runs while drawing, so the stamp can go stale (a symbol moved, edited, loaded from
a plan). Three things keep it honest:

- **Check all placements** — `await guide.openAudit()` (Settings / Ctrl+K: *Check all placements*)
  re-judges every point, line and area in the symbol layers, anywhere on the map, refreshes each
  `attributes.groundGuide` and lists the ones in, partly in or touching no-go, worst first. Click a row
  to zoom to the symbol and flash it; the row opens to show what changed since it was placed, a
  Shift-click override with its reason, and any spacing breach. `guide.auditPlacements()` is the same
  without the panel and returns a `GroundGuideAudit` (`entries`, `problems`, counts of exempt / outside
  coverage / unchecked symbols); `ground-guide-audit` carries the result. Tiles for symbols outside the
  view are loaded in batches of 16, and each symbol is judged at a zoom that keeps its footprint within
  about 96 tile pixels, so the result does not depend on where the camera is.
- **Re-check on move / edit** — after an `EditEngine` `changeInSymbol` (move, rotate, scale, control
  points) or a Morphix edit, the affected symbols are judged again and their stamps updated. One that
  has ended up on bad ground gets a "Placement changed" card and an Engine Log line; a
  `ground-guide-recheck` event carries the result. An override survives while the symbol still needs it.
  Undo / redo does not trigger a re-check; run the audit.
- **Ground check…** — right-click a symbol while the guide is active. `guide.explain(graphic)` does
  the same from code and opens the panel on that symbol. Air and sea symbols say they are not
  terrain-bound.

### Important Tactical Ground (G)

A bundle built with the pipeline's `ground.py` step carries a terrain feature inventory (peaks, hills, knolls,
saddles, plateaus, depressions, main road junctions, ridgelines) in `features/`, and marks the features that pass
an objective test as **ITG candidates** (`it` 1 candidate, 2 strong candidate; `ig` the reason letters, labelled in
`rules.json grotbc.itg.reasons`). ITG and MITG sit under G (Ground) in GROTBC. The bundle only proposes; the user
designates.

- **On the card** (`itg.enabled`): while drawing, an *Important Tactical Ground* section lists the nearest
  candidates within `itg.radiusKm` of the point (or the cursor, for lines and areas), strongest first: name,
  kind and height, *ITG Candidate* or *Strong Candidate (Check as MITG)*, distance and direction, and the
  reasons. Under the reasons, two lines give what the pipeline measured on it (ground.py, DEM features only; added
  2026-11-06): what it commands, "Rises 85 m · Highest within 3 km · Sees 42 % to 5 km · MSR in view 1.2 km" (`rr`,
  `iso`, `vs`, `mv`), and what it is like to hold, "Slope 4° · MSR 2.1 km · Road or track 300 m · Scrub · Cover Poor,
  Concealment Fair (area) · Surveyed 1,234 m" (`sp`, `dr`, `dn`, `lc`, `cv`, `hs`). A missing `mv` / `dr` / `dn` on a
  DEM feature means none within 5 km and is said so; NCGDB features flagged as candidates (bridges, junctions) carry
  none of these. Feature tiles (z10, ~30 km) load in the background like terrain tiles; the card never waits on them.
- **From code**: `await guide.groundCandidates(point, { radiusKm, max, minLevel })` returns
  `GroundGuideItgCandidate[]` (`kind`, `kindLabel`, `name`, `level`, `reasons`, `reasonLabels`, `elevationM`,
  `lngLat`, `distanceM`, `bearingDeg`, `compass`, `attributes`, `traits`: the characteristics decoded).
- **Designate**: `symbolEngine.designateGround(candidateOrPoint, 'ITG' | 'MITG', { radiusM?, name? })` draws an
  area round it, named after the feature: **MITG** a **Vital Gr** (2525D control measure 25-242301, "VG"),
  **ITG** an **Imp Gr** ("IG", catalog key `00000160`: a PAMS8 local symbol, since 2525D has no Important Ground
  symbol; symbol set 00 like the Freehand symbols, so it never collides with a 2525D code). Both are ordinary
  symbols: saved, loaded, edited, exported and undone like any other, so no plan format change is needed, and
  both can be drawn by hand from the catalog (the card then lists the candidates under the cursor). The radius
  defaults to a plateau's own size, 250 m for a junction or crossing, 400 m otherwise.

Settings: `itg: { enabled: true, radiusKm: 3, max: 2, minLevel: 1 }` (Ctrl+K: *Important Tactical Ground*).

### Trafficability (T): road line, season controls, rain rule

T in GROTBC is **Trafficability**: the going for the mode cross-country, on tracks, roads and the MSR, dry and
after rain. The going itself (soil, cone index, season, the card sections A–H, the Ground Detail) is the going
engine's (`going.*`, `card.*`, GroundGuideGoing.ts). `traffic.*` adds the pieces on top of it, each an option so they
can be compared live before one set is chosen (GroundGuideTrafficability.ts, GroundGuideTrafficView.ts):

| Option | Default | What it does |
| --- | --- | --- |
| `traffic.road` | on | A **T · Road** band after the going sections: the nearest road the mode can use within `roadRadiusKm` (3 km), from the roads `traffic.roadSource` names. Tracks: a tankable road (tier `k` 3, class 60+). Wheels: an all-weather road (load code `A`, else not unmetalled), and a fair-weather road that is much nearer, marked SLOW-GO after rain. The MSR comes first when it is no more than half as far again. Foot: the nearest road or track; on GO ground the line adds "Or GO Cross-Country", so both options are shown and the user decides. A helicopter landing site gets a **Landing** line (slope band, power lines within 100 m, soft after rain). Also in the Ground Detail under R and T. |
| `traffic.pill` | on | A header pill when rain makes the going worse ("Rain: NO-GO"), or the season is wet ("After Rain: SLOW-GO"). |
| `traffic.dual` | off | A second GO / SLOW-GO / NO-GO scale under Why, for the other season. |
| `traffic.legend` | `label` | `none`; `label` a caption "T · Trafficability · Dry Season"; `season` adds a Dry / After Rain switch; `month` a month stepper with the month's rain at the map centre. The switch and stepper write `going.season` / `going.month`, so the card, the overlay and the settings panel follow. |
| `traffic.overlay` | off | The overlay paints the going for the season at the map centre (soil and wet ground included, the same rules as the card) instead of the ground classes alone. Painted in the tile worker from the class, soil (cone index or texture) and wet tiles; repainted when the season, month or rule changes or an `auto` season changes as the map moves. |
| `traffic.header` | `dry` | `season` (opt-in): a **point** on soil or wet ground that is SLOW-GO / NO-GO for the season gets that verdict in the header and the Why scale, and Enforce Mode refuses it. Only ever makes a verdict worse; lines and areas keep the class verdict. |
| `traffic.rain` | `cone` | How soil changes the going, everywhere (card sections, overlay, verdict): `cone` the rating cone index against the vehicle's (GO at VCI50, SLOW-GO at VCI1); `bearing` the texture's bearing for the season (`rules.json grotbc.soilBearing`: Poor lowers vehicles one step, Very Poor two and foot one); `words` the soil is described but never changes GO / SLOW-GO / NO-GO. |

| `traffic.block` | `band` | T as **one block** instead of the separate pieces (`off`: the Cross-Country and Movement sections and the Road band, as before). With a block on, those two going sections and the Road band are left out (the other card sections stay as set). `band` the going now in large type, then Why (soil, cone index against the vehicle's), Road (shield, name, distance, class tag, all-weather alternative) and Move (directions open); `gauge` one GO to NO-GO bar with sun and drop markers; `calendar` twelve months coloured by the going they leave, rain bars, this month outlined; `tiles` foot / wheels / tracks (and the mode placed) with dry and after-rain bars; `wayout` a line to the road coloured by the going crossed, ending in the road shield; `rose` the movement rose with the road marked on its rim (turns with the map); `ticker` one strip under the header; `tabs` Now / Rain / Road / Months, T cycles them while drawing. Compared side by side in `ground-guide-t-presentation.html`. |
| `traffic.where` | `afterWhy` | `afterWhy`; `grotbc` after the G sections, before B; `folded` one line (going, after rain, road) that **T** opens and closes while drawing (with `tabs`: closed, each tab, closed). The ticker always sits under the header. |

| `traffic.roadSource` | `network` | Where the road line's roads come from. `network`: the bundle's **routing network** (`network/gg/10/x/y.bin`, written by the pipeline's `network.py write_gg_roads`): the same edges, load classes, MSR, tankable and fair-weather flags GeoCore routes on and the map's roads layer draws, so the card, a route and the map name the same road the same way. OSM roads with the NCGDB classes attached, so roads the NCGDB does not map are found too. Residential, service and path edges are left out unless they are an MSR, tankable or load-classed (997 k edges, 38 MB for Pakistan; the largest tile is 1.9 MB). `ncgdb`: the NCGDB road lines of the feature tiles (`features/`, kind `road`), also the fallback for a bundle with no network. |
| `traffic.access` | on | **Way out by road** after a unit or vehicle is placed: one request to the road server (GeoCore, through RoadNetworkEngine) for the route to the nearest MSR within `accessRadiusKm` (15 km; else the nearest tankable road for tracks, all-weather road for wheels), as **Tracked Vehicle** (tracked, amphibious) or **Wheeled Vehicle** (wheeled, gun, AD, signals, road-bound, generic); foot, helicopter, vessel and rail get none. A short card says "3.4 km by Road · 6 min to N-5 (MSR)" and the weakest bridge or lowest load class on the way, or "No Road Out for Tracked Vehicle" with the roads that close it; the route is drawn dashed red for 8 s. The answer is kept on the symbol (`attributes.groundGuide.access`) and sent as `ground-guide-access`. Never while drawing; nothing without a road server (`setRouter()`). |
| `traffic.accessRadiusKm` | 15 | How far the way out looks for an MSR, km (1-30). |

**Performance.** The road line reads only tiles in memory on each mouse move (a bounding box per edge leaves a few
dozen edges to measure; well under a millisecond); tiles are typed-array views over one binary file each, fetched
in the background, 24 kept. The way out is one HTTP request per placement, nothing while drawing.

The card's MSR shield is red, as the roads layer draws the MSR (yellow there is a recorded class below 60).

`v.traffic` on the verdict carries `{ road, pending, pill, dual, block, where, open, tab }`; `road.main` / `road.alt` give the road
as the drawn styles need it (shield, name, tag, MSR, all-weather, distance, bearing). The going is `v.going`. Ctrl+K: *Trafficability (T)*.

### Speed (T): how fast the unit or vehicle moves here

The last open item of T. Speed is worked out in the browser from layers the bundle already ships (no pipeline step):
the ground class, the going for the season (the going engine's GO / SLOW-GO / NO-GO, soil and wet ground included),
the slope from `elev_hi` / `elev_lo` and the routing network's roads. The tables are **`MS/Data/MovementSpeeds.json`**,
a **starting proposal** to be corrected by the rule owner; a bundle may override any key in `rules.json grotbc.speed`,
and a host with `setSpeedTables(patch)` (deep merge; arrays replace). Code: `GroundGuideSpeed.ts` (pure logic),
`GroundGuideSpeedView.ts` (card and Brief).

**Who moves (the mover).** In order: `speed.mover` when set by hand; the unit type picked with **P** for this draw;
the SIDC's **mobility amplifier** (positions 9–10 of a land equipment SIDC: 31 wheeled limited cross-country → B
Road, 32 wheeled cross-country → B Truck, 33 tracked / 34 wheeled and tracked / 52 amphibious → A Tracks, 35 towed,
37 pack animals); the catalogue's **`Mover`** (MS/Data/Symbols.json); else the Ground Guide profile
(`byProfile`: dismounted → foot, tracked → A Tracks, wheeled → B Truck, gun / AD → towed, ...). Movers:

| Mover | Category | Covers |
| --- | --- | --- |
| `foot` | — | Infantry on foot, SOF, mountain infantry; rifles, MGs, grenade launchers |
| `pack` | — | Mules (mountain artillery) |
| `b_light` | B | Jeep, Land Cruiser, Hilux, motorcycle; recce units, ambulances |
| `b_truck` | B | Cross-country truck; motorised infantry and engineers |
| `b_truck_road` | B | Limited cross-country truck, bus |
| `b_heavy` | B | Tractor-trailer, tank transporter, missile and rocket carriers (TEL / TELAR, MLRS) |
| `towed` | — | Guns and trailers behind a B vehicle; field and AD artillery |
| `a_wheeled` | A | Wheeled APC, armoured car |
| `a_tracked` | A | MBT, tracked APC / IFV, SP gun, ARV, mine-clearing tank; armour, mechanised infantry |
| `c_tracked` | C | Dozer, excavator |
| `c_wheeled` | C | Crane, tractor, bridging and mine-laying equipment |

**Catalogue fields.** Vehicle entries in `MS/Data/Symbols.json` carry
`"VehCat": "A" | "B" | "C"` (A combat vehicle, B general purpose, C engineer plant: `Material/Veh`) and every
tagged entry `"Mover"`. Both are extra keys at the top of the entry, so nothing that reads the catalogue changes;
weapons and units carry `Mover` only. 91 entries are tagged. (`MS2` and `MS3` are outdated and not updated.)

**The arithmetic.** Speed at a spot = the mover's km/h on that kind of ground (`grounds`: open, fields, irrigated,
orchard, forest, firm desert, loose sand, dunes, rocky, riverbed, marsh, salt pan, built-up, snow, water gap; a ground
the mover has no figure for, such as `hill` or `road`, goes at its `open` speed), by **day or night**, × `slowGo` on
SLOW-GO ground, 0 on NO-GO, × `afterRain` after rain, × the **slope**, × height above sea level (foot and pack, from
3,050 m). Slope: **Tobler's walking formula** for foot and pack animals, scaled so flat ground gives the table and
fitted so a 20 % path gives the Pakistani table's mountain ascent and descent (2 / 3 km/h by day, 1 / 2 by night),
never faster than the table; vehicles take a **factor per slope band** (Level < 3°, Gentle < 7°, Sloping < 15°,
Moderate < 30°, Steep), from FM 5-33's gradability rule (factor = (gradability − slope) ÷ gradability: tanks and
M113 45 %, trucks 30 %, jeeps 28 %). Foot speeds on plains and desert are the Pakistani infantry marching table
(plains 4 / 3, desert firm 3 / 2.5, loose sand 2.5 / 2 km/h by day / night), harder ground FM 21-18's cross-country
2.4 / 1.6, snow ATP 3-90.97; a day's march is the table's 24-hour distances (plains 30–35 km with combat load, 40–45
without; desert 15–20 / 25–30; mountain 10–15 / 20–25), chosen by the bundle's terrain type. Height above 3,050 m (where
the table stops) takes about 10 % off per 914 m (USARIEM). Mules: FM 25-7, ATP 3-90.97 and the Yunnan record (5 km/h,
13–32 km a day). Columns: FM 55-30 (open column 40 km/h by day, blackout 16 at night; halts 10–15 min every 2 h).
Every figure's source and date is in the file's `sources`; no Pakistani or Indian vehicle or road movement table is
published, so those are `gaps` for the owner's staff tables.

**Roads.** The nearest road the mover would use (tankable first for tracks, all-weather first after rain), typed by
its road number (M- motorway, N- highway) or its class; its speed for **one vehicle alone** or **a column**
(`columns`: never faster than the road allows one vehicle, with halts for the rate in km in the hour), × `fairAfterRain`
on a fair-weather road after rain; and the minutes to reach it cross-country in a straight line at the speed here.

| Setting | Default | |
| --- | --- | --- |
| `speed.enabled` | on | Work out speed at all (card, Brief, `speedAround`). |
| `speed.card` | `line` | `off` (Brief only); `line` **S1** the speed now, up / down the slope, the road and the time to reach it, a day's march on foot; `grid` **S2** day / night × dry / after rain; `rose` **S3** minutes to cover `going.rangeKm` in eight directions, slope and ground taken along the way (turns with the map); `modes` **S4** foot / B truck / A tracked (and the mover) side by side; `road` **S5** a strip from here to the road, cross-country then the road speed. All kept to compare. |
| `speed.light` | `day` | `day` or `night` (blackout / night vision). The S2 grid and the Brief show both. |
| `speed.road` | `convoy` | `convoy` a column on the move (convoy march rates); `single` one vehicle alone. |
| `speed.load` | `combat` | Foot, a day's march with or without combat load. |
| `speed.mover` | `auto` | Or a mover key: judge every symbol as it. |
| `speed.legend` | on | A Speed caption and a Day / Night switch on the Legend. |

The block sits right after the T block (or the last T section when `traffic.block` is `off`). The Ground Detail has a
**T · Speed** section: the grid, the eight-direction rose and the lines Copy as Text gives. `v.speed` on the verdict
is a `GroundGuideSpeed` (mover, category, ground, slope, going, `kmh`, `up` / `down`, `grid`, `modes`, `road`,
`rays`, `dayKm`, `basis`). Ctrl+K: *Speed (T)*.

Safety first: a speed is never faster than its table, uphill is the speed a foot card leads with, and every figure is
an estimate for planning, not a march timing; check on the ground.

### People (B, civil considerations)

With a bundle that carries a population grid (`manifest.grotbc.population`, written by the pipeline's
`population.py`), the card gets a **B · Built-Up Areas · People** row for every mode: WorldPop 2026 people round the
cursor (100 m people summed to ~1 km cells; males 15–49, under 15 and 65+ as 1 km shares), the nearest named place
(bundle features 110–114, `wp`), and the province comparison (2020 population weighted density). Estimates
modelled from buildings, not a census; every view says so. The grid (~33 MB) loads once in the background when the
guide is on; readings are synchronous and cached per cell (`GroundGuidePopulation.ts`).

| Setting | Default | |
| --- | --- | --- |
| `population.card` | `scale` | How the row looks. Every style is built so they can be compared live (`ground-guide-population-options.html` shows them side by side): `line` (A), `scale` (B, six-step density scale), `rings` (C, 1 / 3 / 5 km target with places at their bearing), `ages` (D), `rose` (F, people by compass sector), `minimap` (G, 11 × 11 km of cells), `profile` (H, density by distance band), `icons` (I), `compare` (J, against the province), `block` (K, the whole civil block), `off`. |
| `population.flag` | `true` | Civil flag (E): a header pill and a strip when the unit type's threshold is met (`POPULATION_FLAGS`: gun / AD 200+ within 1 km, HLS 50+, signals 500+ within 2 km, wheeled / tracked 2,000+, road-bound 5,000+). Advisory: never changes the verdict. |
| `population.radiusKm` | `5` | Radius of the count, density class and age split. |
| `population.layer` / `layerOpacity` | `false` / `0.7` | The People map layer (L): every cell coloured by class (Empty, Sparse, Rural, Dense Rural, Town, Urban; B-family colours, never the verdict colours), with a key in the view's corner. |
| `population.enabled` | `true` | Off = the grid is never fetched. |

The Ground Detail (D key, B tab) draws **B · Built-Up Areas · Civil Considerations** (rings to 10 km, age, eight named
places, province comparison, sources with dates) through `registerBriefSection`, and Copy as Text includes it.
API: `guide.populationAround(pointOrLngLat, { radiusKm })` → `GroundGuidePopulationReading | null`,
`guide.populationText(point)` → the Copy as Text lines. `v.population` on a live verdict carries
`{ reading, style, flag }`. Ctrl+K: *People*. Test panel: Ground Guide → People (B).

### Cover, Camouflage & Concealment (C)

With a bundle whose `rules.json grotbc` carries `coverSplit` (bundle v2), the card gets a **C · Cover &
Concealment** section for every mode: what the ground at the point gives against **direct fire, indirect fire, ground
observation and aerial observation**, each None / Poor / Fair / Good. The four levels come from the class under the
symbol (`coverSplit.byClass[class]`), raised by a river or canal bank within 75 m (`bank` layer + `grotbc.banks`;
the owner's rule of 2026-11-04: banks give cover and are deployment lines, shown as a *Deployment Line* tag). The
local cover and concealment density from the `cc` layer is shown beside them, never mixed in. The search looks out
to `cover.radiusM` for the nearest Fair or better of each kind and shades an eight-sector rose. The mode's main need is
marked (`COVER_FOCUS`: foot, direct fire; vehicles, ground observation; guns, AD and signals sites, the air; none for
landing sites, rail and vessels), and when it is short a line says where better is ("Dismounted Force needs Direct
Fire: None · Good 94 m N (Built-up area)"). The levels are the rule owner's **starting proposal**; every view says
"Proposal". Code: `GroundGuideCover.ts` (pure: decode, split, scan) and `GroundGuideCoverView.ts` (card styles, Brief).

**The spot, not the area (decided 2026-11-05, safety first).** The four levels describe the spot under the symbol. The
`cc` concealment value comes from the NCGDB vegetation-symbol density of the surrounding km² (`classify.py
cover_layers`), so a road or track through trees reads Good there although the road itself is open. The levels are
therefore **never raised** by `cc`, so the guide never tells a planner that a vehicle on an open road is hidden. They
are **never lowered** by it either, because `cc` does not know bunds or banks and would undo the owner's rules. When the
area conceals better than the spot, `v.cover.around` is set. The card then says "Concealed round it, not on this spot:
Good 31 m S (Tree cover)". On a road, track or railway (classes 28, 34–38) it adds that a canopy over the road may screen
it from the air, to be checked on the ground.

**Underground and enclosed cover (added 2026-11-06).** Every C style ends with an *Underground* line when a mapped
cave, bunker, trench, road tunnel or railway tunnel (feature kinds 85, 62, 63, 28, 29) lies within 5 km: the nearest of
each kind, up to three ("Underground · Trench 858 m NE"). The Brief always has the line ("none mapped within 5 km" when
there is none). They are points on the map, so they never change the four levels. `v.cover.shelters`.

**Lie of the ground and buildings (added 2026-11-06).** Every C style also ends with a *Ground* line (the landform at the point and the nearest closed depression within 2 km with its depth, kind 165: where dead ground may be) and a *Buildings* line (building density and height at the point, `bld`). Both sit beside the levels and never change them. `v.cover.form`, `v.cover.built`.

| Setting | Default | |
| --- | --- | --- |
| `cover.card` | `lines` | How the section looks. Every style is built so they can be compared live (`ground-guide-cover-options.html` shows them side by side): `lines` (C1, four lines with a meter and what gives each), `grid` (C2, cover beside concealment as four tiles), `summary` (C3, one line), `icons` (C4, shield and eye), `nearest` (C5, here or the nearest Fair or better of each kind), `rose` (C6, eight wedges by the best cover for the mode's need), `block` (C7, all of it), `off` (the Brief still has it). |
| `cover.where` | `grotbc` | `grotbc`: last on the card, after B. `afterWhy`: under Why (after T when T is there too). |
| `cover.radiusM` | `500` | How far the nearest and the rose look (100 to 2,000 m). |
| `cover.focus` | `true` | Mark the mode's main need and say where better is. |
| `cover.enabled` | `true` | Off = the `cc` / `bank` tiles are never fetched and nothing is shown. |

The Ground Detail (D key, C tab) draws **C · Cover, Camouflage & Concealment** in full (four lines, local density, bank, rose
and nearest list) through `registerBriefSection`, and Copy as Text includes it. API:
`guide.coverAround(pointOrLngLat, { profile, radiusM })` → `GroundGuideCover | null` (read at the bundle's finest zoom,
waits for the tiles), `guide.coverText(point)` → the Copy as Text lines. `v.cover` on a live verdict carries the same
object. Ctrl+K: *cover*. Test panel: Ground Guide → Cover & Concealment (C).

### Ground, Roads, Buildings & Weather (G R B W sections)

Since 2026-11-05 the card also reads the bundle layers it used to skip. Every label comes from `rules.json` codebooks
and `features/index.json`, and every threshold that decides something comes from `rules.json`. Code:
`GroundGuideSections.ts` (pure reading) and `GroundGuideSectionsView.ts` (card, Brief, Copy as Text).

| Section | Card line (`compact`, the default) | More rows (`lines` style and the Ground Detail) | Data |
| --- | --- | --- | --- |
| **G Ground** | Terrain type · elevation · slope in degrees and band (Level, Gentle, Sloping, Moderate, Steep) · landform | Nearest change of terrain type along 8 rays; the highest ground nearby with its height above the point; the named area (plains, plateaus, deserts, valleys, hill ranges, forests, regions); water sources (`grotbc.water.kinds` + wells); the nearest named river, canal or stream | `terrain`, `elev_hi` / `elev_lo` (3 × 3 gradient), `landform`; features 100–102, 150–164 with `e`, 152 / 150 / 157 / 151 / 158 names (NCGDB and GeoNames `D:\Imagery\PK.txt`), 1–9, 155, lines 202 / 203, 153 / 154 |
| **R Roads** | The route at the point, or the nearest within 500 m: type · load class · MSR, then the **check for the mode** · road density band; a second small line (added 2026-11-06) with the ways across the railway and the transport hubs when there are any | Nearest crossing (bridge, ford, ferry), railway station or line (10 km), airfield or helipad (15 km); **Rail Xing**: the nearest level crossing (vehicles cross here) and railway bridge (trains and foot only) within 2 km from the class layer, and railway tunnel (10 km); **Transport**: the nearest bus stand and toll plaza (10 km); **road network density** (km/km², all-weather share, ways out by direction; the Brief adds the make-up: all-weather, tracks, MSR and tankable km) | `route` (type, tier, MSR bit); `grotbc.tankable`; features 20–30, 50, 40–47, 29, 139, 142, line 201; classes 43 and 50; routing network `network/gg` for the density |
| **B Buildings** | Building density · kacha huts per km² · nearest service | Footprint size and height; temporary huts; nearest health, police, school, government office (5 km); security installations (posts, forts, border posts, cantonments) | `bld` (density, size, GHSL height), `hut`; features 70–72, 77, 136, 147, 149, 60–69 |
| **W Weather** | The month: highest / lowest temperature, rain, wind | The year: rain and monsoon share, frost months, months of 40° and over, wet months | Climate grid `tmin`, `tmax`, `prec`, `wind`, `prec_year`, `monsoon_pct` (WorldClim 1970–2000; one cell is about 9 km) |

**The check for the mode follows the rules and puts safety first.** For a Tracked Vehicle on a road:
- class 60 and over: "Tankable"
- class 50 to 59: "Al-Zarrar only, not Al-Khalid or T-80"
- below class 50: "not tankable"
- **class not recorded: "treat as not tankable until checked"**
- on a track: "no load class; check bridges and culverts"

For wheels, guns, AD and signals: metalled surfaces are "all-weather", and unmetalled ones get "Fair-weather surface:
SLOW-GO after rain". A Rail-Bound symbol is told whether it is on a railway. The check is advisory and never changes the
verdict. The slope is read at the map zoom; on an overview tile it is a mean, so the card says "about".

| Setting | Default | |
| --- | --- | --- |
| `sections.ground` / `roads` / `buildings` / `weather` | all `true` | Each section on or off. |
| `sections.style` | `compact` | `compact`: one line a section on the card. `lines`: a few rows a section. `brief`: only in the Ground Detail. The Detail always shows every row. Compact is the default because the card follows the cursor; the full rows add about 400 px. |
| `sections.detail` | on | (added 2026-11-06) Under each **one-line** G, R, O, B and W section, a small muted grid of what the line leaves out, so the card carries everything "A few rows" and the Brief show while keeping the one line. G: change of terrain, high ground, named area, water, river, ridge, **going for foot / wheeled / tracked** dry and after rain (GO / SLOW-GO / NO-GO in their colours), **soil** with its cone index against the mode's. R: named road and route, what is recorded on it, crossing, rail, ways across the railway, transport, air (the rail / transport second line is folded into it). O: canal, river reach, dam, levee, closures. B: building size and height, temporary huts, services, security, place, landmarks, utilities, admin, map sheet, border, **ages** (under 15, 15 to 64, 65+, men 15 to 49). W: the year and the wet months. Off: the one line alone, as before. **Added later on 2026-11-06 (the former Partly rows):** G **Land** (the ground class at the point, with the `cc` concealment of the area round it), **Trees** (nearest tree cover, orchard or forest within 3 km), **Lake** (nearest named lake, else permanent water), **Wet** (wet ground here or the nearest, `wet` codes 1-4), **Riverbed** (nearest dry riverbed / nullah); R **Choke** (the two nearest chokepoints on an MSR within 10 km, features flagged `ig` C), **Junction** (nearest junction of main roads with its `mx` ways out, and the nearest named chowk), **Fuel** (nearest petrol pump, 15 km); O River adds discharge (`dc`, cusecs) and wet span (`ws`), **Bank** (bank at the point, `bank` layer), **Flood** (wet ground with the wet months; mapped, not live), **Snow** (nearest snow / ice with the frost months); B Landmarks include banks (kind 148). These rows are in "A few rows" and the Brief too. **And the former Data-only kinds (2026-11-06):** G **Marsh** (nearest named marsh / lake bed, 10 km); R **Culvert**, **KM** (the nearest road and railway km stone within 2 km with a recorded reading, else "no reading recorded"), runways in **Air** with `rw` / `rd`; O **Canal Xing** (aqueducts, siphons, canal km stone); B **Vet** (veterinary hospital, 10 km), **Lodging** (rest house / hotel, 10 km), **Industry** (mines, mine shafts, kilns, chimneys, 5 km), **Deserted** (deserted site), boundary pillars in **Border**, air firing / bombing targets in **Security**. Every feature kind in the bundle is now read. Adds about 450 px to the card where the data is rich (Murree). |
| `sections.radiusKm` | `3` | How far the high ground, water, crossings, security and terrain-change searches look. Services look at least 5 km, stations 10 km, airfields 15 km and named areas 10 km. |
| `sections.roadDensity` | `true` | Road network density in the R section (below). |
| `sections.roadDensityKm` | `5` | Radius of the density circle (0.5–10 km). 5 km is about a battalion to brigade area; at 2 km most circles outside towns hold no road. |
| `sections.roadDensityStyle` | `rows` | How the card shows it (all built, to compare in `ground-guide-road-density-options.html`): `rows` D1 Density and Ways out rows (in one-line R: "road density dense"), `chip` D2 band chip only, `gauge` D3 0–3 km/km² bar, `rose` D4 ways-out rose (MSR / all-weather / fair-weather), `makeup` D5 bar of all-weather and track km with MSR and tankable km, `sentence` D6 one sentence, `brief` D7 Ground Detail only. Code `GroundGuideRoadDensityView.ts`. |
| `sections.roadDensityLead` | `afterRain` | When tracks lift the total a band: `afterRain` leads with the all-weather band (safe), `dry` with the band for every road, `both` shows two chips. |

**Road network density (R, Road Connectivity; added 2026-11-05).** `GroundGuideRoads.densityAround` clips every edge
of the routing network (`network/gg`, the same edges the T road line names and GeoCore routes on) to a circle round the
point and sums the kilometres: all-weather and fair-weather (tracks, paths and edges flagged fair-weather), MSR and
tankable. `GroundGuideRoadDensity.ts` turns that into km/km² and a band, and counts the **ways out**: where roads cross
the circle, crossings closer than 250 m along it merged into one, listed by direction with the all-weather ones apart.
Town streets, service roads and footpaths are not in these tiles (network.py `GG_SKIP_CLAZZ`), so a town reads as its
through roads.

| Band | km/km² | Meaning on the card |
| --- | --- | --- |
| No Roads | 0 | Cross-country only. |
| Sparse | under 0.25 | Movement canalised; each road a likely chokepoint. |
| Moderate | 0.25–0.75 | Some choice of route; alternatives limited. |
| Dense | 0.75–1.5 | Room to disperse and switch axes. |
| Very Dense | 1.5 and over | Built-up road grid: many routes, channelled and slow. |

The bands are a proposal from the bundle itself (1,500 random 5 km circles over the tiles that hold a road: median
0.15, 75th percentile 0.57, 90th 1.17, 99th 2.95 km/km²); `rules.json grotbc.roadDensity.bands` overrides them by key
when the bundle ships it. **Safety first:** when tracks and fair-weather roads lift the total into a higher band than
the all-weather roads alone, the card leads with the lower one, marked "after rain", and shows both figures. Read
from tiles in memory on the hot path; `guide.roadDensityAround(point, { radiusKm })` waits for them. Spot checks:
Cholistan No Roads; rural Gujranwala Dense 1.0; Kharian Dense 1.2 with 29 km of MSR; Lahore Very Dense. The Ground
Brief's R block "Road Network Density" always shows the rows with the make-up, the ways-out rose and what the band
means, whatever the card style. The defaults (D1, after rain) stand until the owner picks from the options page.

**Added 2026-11-06 (`sections.obstacles` and more rows):**

- **O Obstacles.** The card line names the nearest man-made and natural obstacle (classes whose `grotbc` letters
  carry O, split by `classes[c].origin`) with its effect for the mode (the profile's NO-GO / SLOW-GO lists), and wet
  ground at the point (`wet`). Crossings carry O but are left out: they are the way over an obstacle. More rows: the
  nearest canal with width, depth and bank height (line 202 `w`, `dp`, `b`); the river reach with bed, depth and
  current (146); dam, barrage or headworks; levee (123); roads closed by season or with landslide sites.
- **R.** The nearest road's record: load code, width, condition, closure, landslides, defence road. Its named route
  comes from `routes.json` (from, to, length, MSR). A missing record is said as "not recorded" / "no closure recorded",
  never as "good" or "open".
- **G.** Adds the nearest ridgeline (204: crest, length).
- **B.** Adds:
  - the nearest named settlement and its size class (thresholds of `settlements.py`; a city, district HQ or town whose
    figure is below a town keeps its kind);
  - landmarks, protected sites first (mosque, shrine, temple, church, eidgah, graveyard), then markets, mills,
    industrial areas, camps and parks;
  - utilities (grid station, mast, booster, exchange, wireless, oil and gas);
  - the admin area (`admin.geojson`) and the 1:50k / 1:250k sheet (`sheets.json`);
  - the distance to the international boundary, LoC or LAC (`boundaries.geojson`).
- **W.** The Brief says plainly that fog and visibility are not in the data.

`GroundGuidePlaceData.ts` loads `admin.geojson`, `boundaries.geojson`, `sheets.json` and `routes.json` once, in the
background. It never reads the corps AOR layer or corps operational lines, which the bundle marks sensitive.

The GeoNames codes the bundle lacked are mapped in `tools/terrain-pipeline/scripts/grotbc.py` (`GN_KINDS`, new kinds
123–127):
- levee (T.LEV)
- industrial area (L.INDS)
- camp (S.CMP, refugee and mining camps)
- named vegetation (V.CULT, V.OCH, V.GROVE, V.SCRB)
- park (L.PRK, S.GDN)
- mud flats, lake beds, islands, barracks, sugar and oil mills, tidal creeks, ancient sites, monuments, diplomatic
  facilities (existing kinds)

That is 1,566 points. They show on the card once the feature tiles are rebuilt (`grotbc.py --only features`, then
`ground.py`, then copying into the bundle); the engine already reads the new kinds.

**The data the bundle had but did not use (added later on 2026-11-06).**

- **G from the DEM** (the bundle's 30 m `elev_hi` / `elev_lo`, read in the browser like the slope; no new tile layer):
  - **Faces**: the way the slope faces, from a ~90 m gradient, with "forward slope to the NE, reverse slope to the SW".
    Not shown on level ground (under 2°).
  - **Mil crest**: walk up the slope to its top, then down a profile from the top to the foot (where it levels under 3°
    for two steps, 3 km at most). The military crest is the highest profile point from which a man standing (2 m) sees
    every point down to the foot. The card says whether the point is on it, above it (the slope below is partly dead
    ground) or below it (the foot is in view), with the top, the foot and the drop. A slope of under 15 m drop gives
    nothing. On a level hill top the steepest fall of 10 m within 150 m is read. G3 (relief) draws this real profile with
    MC and the dead ground marked.
  - **Surface**: how broken the ground is, from a plane fitted to 5 x 5 elevations 30 m apart (residual under 1 m
    Smooth, 2.5 Uneven, 5 Broken, else Very broken; a proposal). GLO-30 is a surface model, so trees and roofs count;
    the card says so. Finest zoom only.
- **G from NCGDB layers not read before** (`grotbc.py`, kinds 167–181):
  - **Dunes**: Soil_Line's dune lines and Soil_Point's dune symbols summed per ~2 km cell (`dune_field`: spacing `sp`,
    axis `or`, parallel `oc`, star / other dune symbols `sd` / `ds`), 29,551 cells. The card: "Dune lines every 280 m ·
    running NNW–SSE · move along them, not across".
  - **Marked**: scree, broken rocky ground, stony waste, quarries, earth slides, moraines (points and Soil_Line 1),
    crevasses (Glacier_Line 4), ice pinnacles, sand plains.
  - **Map notes**: the sheet's own text (Annotation_) that says something about going, water, vegetation or ground:
    "Jeepable", "Motorable in fair weather", "Track follows bed", "Brackish", "Undrinkable", "Fairly dense pine",
    "Grass 2 metres high", "Scree" (21,882 notes). The nearest of each kind within 2 km, as written.
  - Dam reservoirs (Reservoir_Pakmap) on the lakes; solar power stations (Misc_Polygon_Feature) in B utilities;
    province / district / tehsil seats (Places 1–3, `hq`) on the B place row; named river lines (River_Line).
- **O**: the dam row adds what HeadWorks_Pakmap records (river, length, height, gates, spans, load class; these
  fields were in the layer but not read). **Lines**: the nearest power line (kV), pipeline and wall / fence within
  2 km, from OpenStreetMap (205–207).
- **OSM** also adds fords, hospitals / clinics and fuel stations onto the existing kinds (`src: osm`), skipped within
  400 m of the same kind.
- `boundaries.geojson` gains the 80 km and 300 km lines (Trans_80KM_Line, Trans_300KM_Line), marked sensitive; the
  border row never reads sensitive lines.
- **Grid reference (B Grid row, Where style).** Mil_Grid holds the sheets' own grid lines: the Indian grid, zone I
  north of GridLine (GRID-I / GRID-II, about 28–29°N) and IIa south of it ("Sec Grid" = the other zone carried
  across), in metres. `grotbc.py military_grid()` fits the Lambert conformal conic (one parallel, Everest 1830,
  EPSG 24371 / 24372 parameters) to every line's value with an affine correction per zone and axis, which takes up the
  datum shift: rms 0.3–1.2 m over 128,000 samples. The fit goes into `sheets.json` `grid`;
  `GroundGuidePlaceData.gridAt()` does the same sum in the browser: "GR 603 451 · Indian grid zone I: 3,160,312 E,
  1,045,101 N".
- **Wind arrows (G Wind row, kind 182).** The NCGDB's point `Angle` turns a symbol clockwise: bridge symbols then lie
  along their road (94 % within 15° round Lahore). With that rule the wind arrows' axis agrees with the dune lines
  round them (79 % of 471 within 20°). The arrow symbol's own drawing is not in the geodatabase, so which end the wind
  blows from is not known: the card gives the axis only ("Along NNW–SSE · which end it blows from is not recorded").
- **Countries** go into `admin.geojson` (`layer: country`, the NCGDB's own names, e.g. IIOJ&K); the B Admin row names
  the country when it is not Pakistan.
- **Limit_Line**: types 1 and 2 are the outlines of water, cultivation, burial grounds and sand already read as
  polygons, but the water outlines carry names nothing else has (nalas, mandas, nawars such as Kalanchi Nawar): those
  are added as river lines (for the G River row) when no river or canal line has the name. Type 6 is the Lal Suhanra
  national park boundary (kind 208), named first on the B Landmarks row within 10 km.
- Left out, and why: Mask (556 small white masks drawn behind map text, about 50 m long: no ground meaning), Contour
  (the DEM is used instead), Canal_Polygon (8 polygons, no widths filled), HeadWorks_Pak (all 74 lie within 3 km of a
  HeadWorks_Pakmap point). The 0.25 m imagery in `D:\Imagery\PK\B` is not used.

**Per-section card styles (2026-11-06).** Every style is built and switchable, as with T and C, so the owner can pick
at the end (`ground-guide-sections-options.html` draws them with the engine's own code; open it from the dev server).
`sections.gStyle`, `rStyle`, `oStyle`, `bStyle`, `wStyle`: `auto` (follow `sections.style`; the default), `line`,
`rows`, `off`, and two drawn looks each:

| Section | Drawn look 3 | Drawn look 4 |
| --- | --- | --- |
| G | `relief`: the point on a drawn slope (valley floor to crest), slope band gauge, high ground marked | `chips`: terrain, height, slope band, landform, high ground, water, named area |
| R | `shield`: the road as a sign (number, from - to, length) with load, condition and closure chips | `verdict`: the rules check for the mode in large type, the route under it |
| O | `tiles`: natural beside man-made, each bordered by its effect for the mode | `gap`: the nearest canal or river reach drawn to width, depth and bank height |
| B | `where`: tehsil, district, sheet and border first (red under 10 km) | `protected`: worship, graves, health and schools first (no-strike, collateral) |
| W | `year`: twelve months of temperature range and rain, this month outlined | `icons`: high / low, rain and wind as large figures |

The drawn looks are in `GroundGuideSectionsStyles.ts`; R keeps the road-density block (its own setting) in every look.

API: `guide.sectionsAround(pointOrLngLat, { profile, radiusKm })` → `GroundGuideSections | null`, read at the bundle's
finest zoom with every section on; `guide.sectionsText(point)` → Copy as Text lines. `v.sections` on a live verdict.
`guide.roadDensityAround(pointOrLngLat, { radiusKm })` → `RoadDensityReading | null` (null when the bundle has no
routing network). Test panel: Ground Guide → Ground, Roads, Buildings & Weather → *Log ground at centre*, and *Log*
beside *Density circle* for the road density alone.

#### Crossings from the sheet, bridges per section, satellite road (R; added 2026-11-10)

The 1:50k crossing layers record only the symbol (bridge, foot bridge, ferry, ford). The pipeline
(`grotbc.py crossing_labels`) now adds what the crossing's own name and the sheet's text beside it say:

| Attr | Meaning | From |
| --- | --- | --- |
| `bt` | type words: temporary, suspension, cantilever, wooden, rope, iron, masonry, natural, snow, boats, overhead, underpass, railway, foot, viaduct, causeway | name ("Wooden bridge", "FB", "Causeway") and the sheet's text ("Temporary wooden foot bridge", "Bridge of boats") |
| `bs` | `u/c` (under construction) or `disused` | text |
| `su` | months in use as written ("Oct-Apr"): ferries, fords, bridges of boats | text |
| `bo` | boats of a ferry | text ("Ferry (2 boats)") |
| `lb` | 1 = the crossing is placed at the label: no symbol of that kind within 1.5 km, so it is a few hundred metres out | text |
| `nb` (road lines) | bridges recorded on the road section (`NO_OF_BRS`, 7,085 sections) | Pakmap roads |

A label is tied to the nearest crossing **of a fitting kind** within 600 m (labels sit ~400 m from their symbol on the
sheets); when two are about as near it is tied only if one is of the label's own kind ("Foot bridge" → the foot bridge),
else it is left alone. A label with nothing fitting within 1.5 km becomes its own crossing (`lb` 1); between 600 m and
1.5 km nothing is guessed. Canal names that contain "ford" / "br" (Fordwah, 8-BR minor, Chak 17-8 BR) and hotels are
skipped. A culvert named "Foot bridge" keeps its name but takes no type. Build of 2026-11-10 (v2k): 692 types from
own names; of the sheet's ~4,000 crossing labels 1,731 tied (55 of them by kind), 486 ambiguous (left), 655 too far to
tie (left), 933 new at the label (mostly foot bridges and causeways). In the bundle: 2,208 crossings with a type,
282 ferries with boats, 27 with months, 8 with a status; 7,637 road lines with `nb`.
Number-only names ("25", "1") stay in the data as they are; the card never shows a number as a name.

**Satellite road (HeiGIT Planet, PlanetScope 2020 / 2024).** `network.py` joins the HeiGIT arterial roads on the OSM
way id (97.8 % of its 40,107 ways are in the routing graph; 81–93 % of motorway to secondary km covered) and packs
surface 2024, width class (< 3.5 m light vehicles only, 3.5–5.5 m one lane heavy, > 5.5 m two lanes heavy), paved
since 2020 and the passability score into the edge's `pad` (GeoCore requires the field name and ignores the value)
and a last `hg` array of the GGR1 tiles. **It never raises a road**: the map's record and class stay what decides.
Build v2k: 186,234 edges (67,246 km) carry it; 4,389 km unpaved in 2024, 1,488 km under 3.5 m, 7,467 km paved since
2020 (`network.json stats.satellite`).

**On the card** (`GroundGuideSections.ts` / `GroundGuideSectionsView.ts`, `GroundGuideTrafficability.ts`):

- R **Crossing** row: the type as the sheet gives it, then boats, season, status and what it means for vehicles,
  safety first: "Suspension Br 1.2 km NE · Check before vehicles cross", "Ferry 3 km E · 2 boats · in use Nov to Apr",
  "Causeway 800 m S · Under water in floods · at map label, ±500 m", "Br 2 km N · U/C · Not open: under construction".
  Foot, rope and railway bridges say "Foot only" / "Trains and foot only". Chokepoints and Culvert use the same label.
- R **Recorded** row: "... · 7 Brs on this section" when `nb` is recorded.
- R **Sat 2024** row: "Unpaved: SLOW-GO after rain · under 3.5 m: light veh only · N-55, 120 m E"; when the satellite and
  the map's route layer disagree under the point it says "map says metalled: check on the ground" and picks neither.
- T **road line**, vehicle modes: "· Unpaved by Sat 2024" / "· Under 3.5 m by Sat" after the road's class.

Licence: the HeiGIT Planet data is **non-commercial**, with PlanetScope derivatives; redistribution is subject to
Planet Labs terms (sources.lock `heigit_planet_roads` restriction, LICENSES sharing note).

**`D:\Imagery\Misc` review (2026-11-10).** Gauged before ingesting; only the Planet roads went in.

| Folder | What / date | Verdict |
| --- | --- | --- |
| Planet Road Surface, Width, and Passability | HeiGIT, PlanetScope 2020–2024, 40,107 arterial ways; publisher 89.2 % accurate; agrees with all 11,644 OSM-paved ways it classified | **Ingested** (network `pad`, cautions only) |
| Road Surface Data | HeiGIT Mapillary street photos, HDX snapshot 2024-11-07; predictions on only 21,712 of 1.42 M ways, photos 2013–2024; disagrees with OSM on 8 % of paved and 36 % of unpaved (publisher: over-predicts unpaved) | Not ingested: sparse, older, overlaps Planet |
| Airports, Buildings, Education, Financial, Health, POI, Populated Places, Railways, Roads, Sea Ports, Waterways | HOT exports of OSM, Geofabrik 2026-10-12 (STAC metadata); the pipeline's OSM extract is 2026-10-28 | Not ingested: same source, older; take any theme from the 2026-10-28 extract |
| Subnational Administrative Boundaries | OCHA COD-AB (WFP), boundaries 2022-09, reviewed 2024-09; 7 / 160 / 577 units; AJK and GB only for Kashmir | Not ingested: the bundle keeps the official Survey of Pakistan boundary |
| Trees | CTrees above-ground biomass 2025, 100 m, int16 × 10 Mg/ha | Not ingested: biomass, not canopy cover or height; would only be a hint (same open decision as the canopy height model) |
| Rainfall, Rainfall for Pakistan, NVDI | WFP CHIRPS rainfall and MODIS NDVI by province / division, dekadal, to 2026-10-21 / 10-11 | Not ingested: area averages that go stale; the climate layer is finer |
| Copernicus Vegetation Index Anomaly | JRC GDO fAPAR anomaly, dekadal 2026, 1/12° (~9 km) | Not ingested: too coarse |
| Waterways (PDF, saved Wikipedia page) | Reference documents; the saved page's `.php` files are its scripts and styles | Reference only |
| Bridges Big Dataset | `pakistan_bridge_dataset.zip` (7.44 GB, finished 2026-11-11 00:52; zip entries dated 2024-09-04 and 2025-07-02): a YOLO oriented-box training set, 5,181 PNG chips of 1000 × 1000 px (train 3,627 / val 1,036 / test 518) with one label file each, **one class ("bridge")**, 1.09 boxes per image. The PNGs carry no coordinates (no geotransform, no text chunks) and the labels no type or load class. No byte-identical images, but 1,079 label files are identical across splits and their images differ only in colour (mean pixel difference 5–29 against 54 for unrelated chips): the same scenes recoloured in train and test. Two `labels/*.cache` files are Python pickles (not opened) | Not ingested: nothing to place on the map. **Removed 2026-11-11** at the owner's request (sent to the Recycle Bin) |

Duplicates: `Railways of Pakistan` holds a copy of the waterways export (`hotosm_pak_waterways_osm_shp.zip` and its
metadata are byte-identical to the ones in `Waterways of Pakistan`; its waterways KML holds the same 45,776 features).
Within each HOT folder the GeoJSON, KML, SHP and GPKG zips hold the same features (counts match; the buildings SHP has
one feature fewer than the GPKG). `Rainfall/pak-rainfall-subnat-5ytd.csv` and `NVDI/pak-ndvi-subnat-5ytd.csv` are the
last five years of the `-full` files, and `Rainfall for Pakistan` is the same WFP figures in the HDX HAPI layout.

Rebuild order: a `grotbc.py --only features` rebuild must be followed by `ground.py`, then **`kmz.py --bundle`**, or the
7 Div overlay items are lost. The v2k build (2026-11-10, `work/run_v2k.sh`) missed it; v2l (2026-11-11,
`work/run_v2l.sh`) repackaged and put them back (1,157 points, 1,005 lines), and wrote `work/changed_20261111.txt`, the
bundle files written since before v2k, for the other machine. `sources.lock geonames_pk` now records `D:/Imagery/PK.txt`
as it is (230,753 rows: the 2025-12-22 dump plus the 809 overlay rows of `pk_kmz.py`, which grotbc skips).

#### Imagery and check points (started 2026-11-11)

The owner's 0.25 m imagery (`E:\Data From 477`, restricted) is not built into the bundle: it is the **truth** the
candidate sources are measured against first. Nothing from it or from a candidate goes into the bundle until the check
points show where it is right (safety first: a source that sees trees that are not there would overstate concealment).
Steps (`make imagery-index imagery-checkpoints`, then people label, then `make imagery-accuracy LABELS=...`):

1. **Index** (`scripts/imagery_index.py` → `work/imagery/index.json`, `latest.json`, `footprints.gpkg`, `summary.txt`):
   1,937 sheet GeoTIFFs read (header plus the coarsest overview, about 2 minutes); 253 ArcGIS mosaic-dataset overview
   copies (`*_DataSet`, `*.Overviews`) skipped. **1,777 unique sheets** after 158 copies dropped: 30 exact copies (the
   same file in a province folder and the Eastern 80 km folder), 119 same-year alternates (kept the one with less empty
   area), 9 older years (the newest kept). Imagery years: 2023 848 sheets, 2024 693, 2025 85, 2022 78, 2012–2021 73.
   Mostly 0.24–0.27 m; 41 at 0.30 m, 25 at 0.47–0.59 m, 6 at 0.13 m. Problems found: `Balochistan\39A15-24(2024).tif`
   corrupt; `Gilgit Baltistan\43M9-25(2021).tif` has a broken pyramid file (an `.autolock` beside it: the build was
   cut short), so it is not read; 4 Eastern sheets are in Web Mercator (handled); 5 Balochistan sheets (31J16, 31O13,
   35B3, 35B5, 35B6) have no CRS tag but a geotransform in degrees (taken as WGS84, flagged); 30 files have malformed
   names (`40L13-25(2023.tif`, `44I10-(2024)z20.tif`, `35B6-25N2023).tif`, `.38O8-24(2023).tif`), all read; 11 chosen
   sheets are more than 20 % empty. The `.xml` sidecars hold only the 2025 pyramid-build date; the year in the file name
   is the only imagery date.
2. **Check points** (`scripts/imagery_checkpoints.py` → `work/imagery/checkpoints/`): 640 random points, 80 in each of
   eight kinds of ground (about 75 kept after chips that are more than 30 % empty are dropped) by the bundle's class layer (trees, crop, open, desert, rock / hill, built-up, water, mapped
   tracks), one per sheet and kind, in the latest sheet. Each has two chips (the 38 m bundle cell at ~0.5 m in a 120 m
   square, and 480 m round it at ~2 m) and what every source says there: the bundle's class, `cc` and route layers;
   ESA WorldCover 2021; CTrees biomass 2025; Meta / WRI canopy height **v2** (2026, imagery dated per patch, 2018–2019
   at the first Pakistan points) and v1 to compare.
3. **Labels**: `work/imagery/checkpoints/label.html` opens from disk (or the dev server); it shows only the chips, never
   what the sources say, so the labels are not led by them. Per point: what mostly covers the cell, tree crowns in it
   (none, under 10, 10–30, 30–60, over 60 %), any road or track, or "can't tell". Keys 1–8, Q–T, A–F, Z / X; it saves
   in the browser; Export writes `labels.json` (complete points only). About 1–2 s a point. Several people can label;
   points they disagree on are listed, not averaged.
   **Pre-fill (owner's choice, 2026-11-11):** every point carries a first guess made by looking at its chip
   (`guesses.txt` → `scripts/imagery_prefill.py` → `prefill.js`; 636 guesses: bare 175, crop 122, built-up 80, trees 70,
   shrub 67, open 49, rock 41, water 31, one "can't tell" for a cloud). The page shows a guess dashed, never as an
   answer: **Enter** accepts the guesses still open on the point, a key replaces one. Each label records the answers that
   were a guess accepted unchanged (`guessKept`), and `imagery_accuracy.py` reports that share beside the scores,
   because a pre-fill can lead people to agree with it. The guesses belong to this `points.json` (seed 20261111).
4. **Scores** (`scripts/imagery_accuracy.py` → `work/imagery/accuracy.md`): per source and kind of ground, how often it
   agrees; for trees, the share of real trees found and the share of **false trees** (the error that would overstate
   concealment); for roads and tracks, mapped-and-seen, mapped-but-not-seen, seen-but-not-mapped.

**Results (2026-11-11, 631 labelled points, `work/imagery/accuracy.md`).** The owner confirmed all 636 points (5
"can't tell"); 1,750 of 1,893 answers were the pre-filled guess accepted, 131 were changed (mostly "no track" →
"footpath / Tr", 62). So the scores compare each source with what the guesser and the owner both read in the 2023–25
imagery, not with an independent survey.

| Question | Finding |
| --- | --- |
| Tree crowns on 10 % or more of the cell (C) | Bundle tree class finds 29 % of such cells; 27 % of its tree cells have fewer. WorldCover finds 52 % (26 % false), canopy map v2 49 % (25 % false), v1 39 % (21 % false), CTrees 62 % but **60 % false** (not to be used). Canopy map v2 is graded: share of the cell 3 m or taller 60 % + → 92 % of cells have crowns, 30–59 % → 81 %, 10–29 % → 67 %, 1–9 % → 47 %, 0 → 14 %. Where the bundle says trees but WorldCover and v2 both say none, 6 of 7 cells had none. The `cc` layer does not follow crowns (cc 50–74 has crowns in 42 % of cells, cc 25–49 in 46 %). |
| Cover (G) | Bundle class agrees 48.5 %, WorldCover 57.7 %. `sand` cells are mostly shrub (21 of 33), `open_land` is a mix (bare 19, shrub 18, rock 13, open 9), `wetland` mostly dry (9 of 11), a third of `water_permanent` dry (9 of 27), `tree_cover` half crop fields with tree lines (23 of 73). |
| Roads and tracks (R) | A mapped route in the cell was seen in 49 of 91 cells; 37 more were seen one cell away from a mapped route (positions off by about a cell). 112 cells had a road or track mapped nowhere near: 97 footpaths / tracks, 10 unmetalled, 5 metalled. |

Proposed from these (not built until the owner chooses): C1 canopy map v2 as a graded "tree crowns" hint on the card
with the measured odds and "check on the ground", never raising concealment; C2 "trees may be gone" where the bundle
says trees and both other sources say none (lowers what the card may overstate; small sample); G1 a shrub class from
WorldCover instead of `open_land` / `sand` where it sees shrub (needs a class and rules change, full rebuild); R1 a
track finder trained on the imagery (days of work and GPU time). CTrees is dropped.

Sources are tagged in `sources.lock` with `stage: candidate` (`imagery_477`, `ctrees_agb`, `chm_meta_wri_v2`,
`chm_meta_wri_v1`): dated and located, but left out of the bundle's manifest and LICENSES (`package.py in_bundle`) until
one passes and a product reads it. Then the regeneration: a tree / shrub layer folded into `cc` (C, aerial
concealment, as a hint unless the scores say otherwise), land-cover fixes (false cropland in the desert), and track
positions (R), followed by the usual partial rebuild and `kmz.py`.

### Extended View (F)

User, 2026-11-12: the separate OCOKA lens of 2026-11-10 is gone and its name with it. GROTBC stays the one picture; much
of what the lens gave was already in it, so the rest is **added** to it while **F** is on. F turns the Extended View on
and off at any time the guide is on (drawing or not); it is **not kept** in the settings: it starts off, and turning the
Ground Guide off (Ctrl+G, or `features.groundGuide`) clears it. **Nothing in it is worked out while it is off**: no sight
reading, no fan, no approaches, no better position, no threat marker.

**How long it lasts** (user, 2026-11-12: "intuitive, save the computer, be less annoying"; `extended.lasts`):

| | |
| --- | --- |
| **F** (`lasts: symbol`, the default) | On for the symbol being placed **and the next of its kind** (same catalogue entry: a Pl and a Coy of tanks are one kind, so stamping several, or continuous placing, keeps it). It closes itself when you **arm a different kind of symbol** (the card says *Ext View closed: a new symbol*), when you **cancel the draw** (Esc; a re-pick in the palette within 0.4 s is judged as a new arm instead), on **F**, and with the guide. Pressed with nothing being placed (reading the rail) it takes the first kind armed after. |
| `lasts: once` | As above, and placing the symbol closes it too. |
| `lasts: kept` | On until F or the guide goes off, for every symbol. |
| **Shift+F** | Kept on for every symbol until F, whatever `lasts` says (the card's foot reads *F Ext View · Kept*). |
| Lines and areas | It **rests**: nothing is read and nothing drawn while a line or area is drawn (the card says *Rests on lines and areas*), and it comes back with the next point symbol. The rail rests too on a selected line or area. |

The card's foot always shows where it stands (F plain: off; lit: on for this kind; *· Kept*), and the Detail's footer gives
the way out (F close, ⇧F keep it on).

With it on:

- **The Ground Detail** gains three tabs **before the Legend**: **1 Obsn & Fd of Fire**, **2 Key Gr**, **3 Approaches**
  (their tab buttons carry a blue top edge). **O** gains a tile *Obs Toward the Threat* (the nearest NO-GO toward the
  threat, whether fire covers it, how much of the arc it lies across, the nearest SLOW-GO) and **C** a tile *Concealment
  in Crops* (the month's crop mix); both captions carry an *F · Ext View* tag. While it is off a dashed **F Ext View** tab
  stands where the three will be, saying what it adds, and a click on it turns it on. F off on one of its tabs goes back
  to the tab before it.
- **The cursor card** keeps its GROTBC rows and gains one short block: the threat and the weapon, then *Fd of Fire*
  (with *Threat sees / may see* when the threat's place probably sees the spot), the lead *Key Gr*, and the first
  *Apch*. The foot always shows **F Ext View** (lit while on); **J Better 240 m N** joins it once a better position is
  worked out, and **X Yours** / **X En's** says what X turns the IPB reading to (the block's head says *En's options* or
  *Your options*).
- **The map** gets the yellow threat marker, the fire fan, the lines of sight, the threat's view, the approaches and the
  better position (*On the map*, below), and the overlay paints what can be seen (`extended.overlay`).
- **The Gr Scope rail** (V) reads in its Extended mode (below); its foot shows **F Ext View** off, **F Close Ext** on.
- **The H chip** gives the fields of fire and points to the better position; **Copy as Text** adds the Extended View's
  lines under the GROTBC brief.

**Keys.** GROTBC keeps its keys. **F** on / off (for this kind of symbol, above), **Shift+F** on and kept. With it on: **1 2 3** open its tabs (again for the next page, Shift
back), **[** and **]** turn the threat by 15 degrees (Shift: 45), **J** takes the better position the map shows, the way S
takes clear ground, **X** turns the IPB reading over (below). With it off the digits, brackets, J and X are left to the
app (plain X is free on the map; E stays the app's Edit Control Points). `extended.keys: false` takes F away.

**Whose options** (2026-11-14; user: "is it showing me the options available to enemy for the symbol being drawn? ... what
if I want to see my options against threat?"). By default (`ipb.readFor: defence`) the IPB reading shows **the enemy's
options against you**: his avenues toward the position (red), your fire on them, decision support, his air avenues and the
LZs he may use, and his attack template. **X**, or the switch at the left of the Ground Detail's key bar (**X** *En's
options* / *Your options*, the side shown lit), turns it to **your options against the threat** (`attack`): your avenues
toward it (blue), his fire on them, your air, his defence template. The choice is kept in the settings;
`guide.setReadFor('defence' | 'attack')`, `guide.toggleReadFor(to?)`. (It first sat as a tile at the top of tab 3; the user
moved it to the key bar to save space, 2026-11-14.)

**Map groups** (2026-11-20, user: "When F is pressed, map gets too messy ... show it to the user on demand when a shortcut
key is pressed"). Everything F draws belongs to one group, numbered as its Detail tab, so one digit is one topic: the digit
opens the tab, **Shift + the digit** shows or hides that group on the map.
- **1 Fire** (on by default): the fire fan with dead (red) and screened (amber) ground, the threat's view and its line to
  the Posn; with 3 on as well, the fire along the approaches and the other side's ranges.
- **2 Key Gr** (on by default): lines of sight to the ITG candidates, the better Posn (J).
- **3 Gr Apchs**: the approaches (or the single approach path with the IPB avenues off) with their corridors, narrows and
  crossings, crossovers, the Obj, FUPs, the MSR choke and the area read.
- **4 Air**: air approaches, LZ / DZ, AD sites and reach, OPs over the LZs, masts and towers.
- **5 Decision**: NAIs, TAIs, decision points and the situation template.

**`** (backquote) shows every group for now (not kept; Shift + a digit then leaves the rest shown and takes that one off);
**Q** turns the map labels off and back (`extended.ipb.labels`). The groups are kept in the settings
(`extended.layerFire / layerKeyGr / layerApchs / layerAir / layerDecision`); the `map*` switches still say what may be drawn
at all. Nothing is worked out less: the tabs read the same, only the map is quieter. Shift + a digit no longer pages back
in the Ext tabs (the digit again walks forward and wraps). The keys are told where the user looks: the key notice when F
opens lists them with the groups on now, and each map key's notice says what the map shows; the cursor card's foot shows
**⇧ 1 2 3 4 5 Map** with the groups on lit; the Ground Detail's key bar has a clickable **⇧ Map** switch (1 Fire ... 5
Decision, ` All, Q Labels) beside X and Y; the Legend tab lists the keys. API: `guide.mapGroups()`, `setMapGroup(group,
on?)`, `showAllMap(on?)`, `toggleMapLabels(on?)`; event `ground-guide-map-groups`.

**Where the approaches end** (`extended.ipb.apchEnd`, **Y** with F on, Shift+Y back, or the *Y Onto Obj / Through / Both*
switch in the Ground Detail's key bar; 2026-11-14, user: "Why its always passing the target it is attacking on?", then
"make new one as default, keep in mind that it does not need to end up on symbol, every symbol have echelon and each echelon
have frontage"). The C&SC IPB book draws avenues through the area of interest regardless of objectives, so the book's
avenues ran past the Posn to the far edge of the area read. Now:
- `objective` (default): **approaches onto the objective's frontage**. The objective is a frontage x depth box by its
  echelon (the footprint table, `footprint.size`; rules.json `echelons` overrides): in the en's options your symbol (Pl
  450-600 m, Coy 1.2-1.5 km x 600-800 m...); in yours the Threat marker when it is a place (its size taken as your
  echelon's, marked *taken*), else the nearest en symbol ahead in the area read (its own echelon). Without an echelon in the
  table the corridor width is taken. Three ways in, each ending on the middle of an edge, not on the symbol: **frontal**
  (square on the front), **left** and **right flank** (onto each end of the frontage), each from an **FUP** `ipb.fupM`
  short (1,100 m; IBB pp 173-174: 1,000-1,200 m by night), then a straight assault. The ground round the objective out to
  0.85 FUP distances is kept out of the approach, and a flank approach keeps to its own side for the last stretch (at least
  3 km, twice the FUP distance), so it swings round instead of skirting the front (OoW Vol II s6). Ranked flanks first
  (user: frontal attack is dangerous with a small chance of success; your own frontal one says so), then going, room,
  narrows, cost and an assault across NO-GO. In the en's options he sets out from the Threat marker when it is a place in
  the area, else from the area's edge; in yours you set out across your symbol's frontage. They often share the best ground
  most of the way: the best keeps its whole arrow, the others are drawn from where they branch off (`splitAt`). Labels say
  how each comes on (*En Apch A · onto your Rt flank*, *Own Apch B · Lt flanking*), the box is labelled *Obj: your Pl ·
  530 m* and each FUP *FUP A*. Fire, decision support, the template, the proforma and Create on Map then work on these
  approaches (distances run along the way from where it sets out). With no objective (your options, no place, no en symbol
  ahead) the book's avenues are shown with a note saying how to give one.
- **Turning approach** (`ipb.turn`, on; 2026-11-15, user: "add the MSR choke turning approach too"): a fourth approach goes
  round the objective, clear of its ground (up to twice the FUP distance), to a **choke on the MSR behind it** to block it
  (OoW Vol II s6 turning movement; IBB S35 p 140: block well in the en rear; user: flanking that chokes the en MSR is
  encouraged), ranked first. The MSR is the bundle's road network (`GroundGuideRoads.edgesIn`, the network's MSR flag) 0.5 to
  8 km behind the objective and within 6 km of its line; without one the main tankable road (said *no MSR on record*); without
  a network a bridge or ford of the coding (*no MSR in the area read*). On it, by worth: a bridge or ford (the coding's
  crossing), a defile (NO-GO within 200 m both sides, a proposal), a junction with another metalled road, else the MSR
  itself; 1.5 to 5 km behind preferred, near the objective's line. The area read is lengthened behind the objective to hold
  8 km of its rear (in steps of a quarter of its width). In the en's options it is his way round you onto **your** MSR
  (*En Apch A · Turning: onto your MSR*); in yours *Turning: block his MSR*. The map draws the stretch of MSR and the choke
  (a crossed ring, *Your MSR choke · Br on MSR Daska - Pasrur*). Verified at Sialkot (Pl, threat N): the bridge on MSR
  Daska - Pasrur 3.9 km behind, the turning approach ranked first, ending 19 m from it.
- `through`: the book's avenues through the whole area read (they may pass the Posn: a bypass into depth is an option too).
- `both`: the book's avenues and the approaches onto the objective; the approaches take the next letters.
Engine: step 7 / section 9 of `GroundGuideIpbCorridors.ts` (`objective` argument, `onto` result), the same sampled coding
and cost; one more least-cost field per approach, each stopping once its FUP is reached (about 100 ms in the app for a Bde
frame). The coding is kept per area (two areas: this side's and the other side's for the proforma), so moving the cursor
only traces the approaches again. `guide.cycleApchEnd(1 | -1 | 'objective' | 'through' | 'both')`. Checks: `node
tools/ipb-test/corridors.mjs` (43: 18 for the approaches, three for the turning one (ends on the choke and ranks first,
goes round at least 1.2 km clear, a choke right behind the objective is refused with a reason), and three found, flanks ranked first, ends on the front edge and each
end of the frontage, FUPs placed, keep-out respected, last 3 km on its side, distances along the way, the book's avenues
unchanged, a lake off a flank, setting out from a place, no room at the area's edge, a Bde frame in time). Verified in the
app (3D, Pl, threat N): Rt flank on the main trunk, Lt flank branching 4.5 km out, frontal 1.7 km out; your options against a
Threat marker place.

**Obstacles you draw join the coding** (2026-11-23; user: "Obstacles you draw: minefields and AT ditches don't yet feed
into the GO / SLOW-GO / NO-GO coding... I want to do these"). The obstacle symbols on the map inside the area read go into
the IPB coding as man-made obstacles (IPB p 10: minefields, tank ditches, barriers are NO-GO), so the approaches route round
them, a gap or lane shows as a narrows, and the fire, decision, template and proforma follow. Who each symbol stops is a
table in `IpbDoctrine.json` `coding.manMade.symbols` (E, decided and searched): the seven minefield types, mined area, UXO,
decoy mined areas, the obstacle line and fortified line stop everyone (AT-only minefields, DCB and AT wall stop armour and
mech, not men on foot; the nine wire types stop men, not vehicles); lanes (`lanes`: Safe Lane, Breach, Bridge, Assault
Crossing, Bridge - gap) clear the cells they cross. Sides (`coding.manMade.sides`, E): an obstacle stops whoever crosses it,
whichever side laid it; a lane is used only by the side that made it (its identity digit); a decoy minefield works only on
the other side. Block / Turn / Fix / Disrupt, obstacle zones and bypass marks are intentions, not obstacles: left out. Lines
are burnt three cells (90 m) wide so a 30 m sample cannot slip between two cells; areas by point-in-polygon. The obstacles
are part of the area's coding key (a new or moved obstacle recodes the area). The cards: a note *N obstacles from the map
coded NO-GO (M not for this mover), K lanes through*, a Read As row *Obstacles* naming each (*Minefield - AT: stops armour,
mech*), Copy as Text the same. **Covered by fire** (ATP 2-01.3 para 4-14, `coding.manMade.coveredByFire`): in the en's
options each own obstacle is checked against own Posns' weapon reach (catalogue `Rng`, as the fire corridors): *NOT covered
by own fire* when none reaches it (still coded NO-GO as the book says; the note adds "an obstacle not covered by fire is only
a delay"). Engine `IpbObstacle.stops / lane / halfCells` (`GroundGuideIpb.ts`), reader `GroundGuide._ipbObstacles` /
`_ipbObstacleNotes`, view `obstacles`. Checks: `node tools/ipb-test/run.mjs` (43: an AT ditch stops armour not infantry and
wire the other way round; a lane through a minefield is GO whichever order they come in). Verified in the app (3D,
Sialkot, Pl, threat N): two 5 km AT minefields 3 km in front of the Pl were read, the frontal approach lengthened from 15.6
to 17.5 km going round them, the note said both were not covered by the Pl's 300 m.

**The climb on foot in the Decision tab** (2026-11-23). The enemy's (or your) times along each avenue add the Mountain
Warfare figure, 30 to 60 minutes per 300 m of ascent (MW p 81; `IpbDoctrine rates.mountain`, now with its ref): the
ascent is read from the grid's 30 m elevation every 100 m along the avenue (`_aaAlong` `riseM` per stretch) and charged
at 30 min per 300 m at his earliest and 60 at his latest (`DecRates.climbMinPer300`, foot only; vehicles pay nothing),
wherever the ground is: on the plains the rise is a few metres and costs nothing. Descents are not charged (E: the book's
descent figure is for 600 m). The same figure the Intelligent Deployment tab's own moves pay (`PlanDoctrine
terrain.kinds.mountain.ascentMinPer300m` 45, its midpoint), so both tools agree. Tab 5's *Rates & Times* gets a *Climb*
row with each avenue's ascent. Checks: `node tools/ipb-test/decision.mjs` (25: 600 m of climb adds 60 min at the earliest
and 120 at the latest; vehicles pay nothing). Verified in the app (Sialkot, your options on foot): 30-60 min per 300 m,
A climbs 75 m, B 67 m.

**The rail at the area read's scale** (`scope.extScale`, `area` default | `spot`; 2026-11-23, user: "Gr Scope rail: its
IPB view still draws at the spot scale, not over the whole area read"). With F on and the IPB avenues read, the rail's
frame is centred on the area read and sized to hold all of it (the approaches, the objective and FUPs, the MSR choke, NAIs
/ TAIs / DPs, air routes and LZs), while the symbol, its range rings and its frontage are drawn where the symbol is
(`ScopeFrame.spot`, ground metres from the frame's centre; the reading, fan and better Posn stay the symbol's). `spot`
keeps the ground round the symbol as without F. Verified in the app: a 7 x 24.5 km Bn area, radius 20 km, the symbol 3.6 km
south of the frame's centre, approaches A and B, the bridge, DZ / LZ, AD sites and the 9 km rings all on the rail.

**Courses of action and line NAIs** (tab 5, the en's options; 2026-11-23; ATP 2-01.3 paras 6-7 to 6-13, 6-20). **COA 1
most likely** is the avenue his template is laid along, else the best going; **COA 2 most dangerous** is, of the others,
the one that hurts you most: his turning approach onto your MSR (+3), less under your fire than COA 1 (+2), the fastest
through the area (+1) (`decisionPoints.coa`, E decided and searched: no book scores "most dangerous"). Each COA names the
NAI that confirms it (the first on its avenue); every NAI carries the COA its avenue belongs to (the event matrix's
*Confirms* column; the map labels *NAI n · COA 2*, and *COA 1 most likely* / *COA 2 most dangerous* at the avenues' heads).
An **entry NAI is a line** across the avenue as wide as it is there (at most 1.5 spacings; ATP 6-20: an NAI may be a point,
a line or an area), drawn with ticks at its ends and written by Create on Map as a thin NAI area; crossings and narrows stay
point NAIs. The *Courses of Action* tile sits after the time ladder in tab 5; Copy as Text carries it. Checks: `node
tools/ipb-test/decision.mjs` (31; 39 since the doctrine review). Verified in the app (Sialkot, Pl, threat N): COA 1 A (best going, H+0:53), COA 2 D
(2 % under your fire, fastest, H+0:37), entry NAIs 3,000 m lines, NAI 4 confirms COA 2. The template's own avenue is not yet
carried to the COA (COA 1 is the best going, which is where the template lead is laid anyway).

**Forms of Manoeuvre** (tab 3, your options onto an objective; 2026-11-23; OoW Vol II s6 pp 19-21, MW p 79). The forms
the ground offers against the objective, ranked, each with the approach the main strength takes and the one that fixes
his front, and why (`GroundGuideIpbForms.ts`). The test is the book's **assailable flank**, read off the IPB coding in a
band beside each flank of the objective (`formsOfManoeuvre.reading`, E: 1.5 km across, one FUP distance deep each way;
open when at most 30 % NO-GO, no man-made obstacle, no other locality of his — the template's elements, his symbols —
within 1 km, and a flank approach onto it). Then: **turning movement** when the turning approach reaches the MSR choke
(leads: your rule); **double envelopment** when both flanks are open and own echelon is not below his; **envelopment** onto
the better open flank (less of his fire), the frontal approach as the auxiliary manoeuvre that fixes him; **vertical
envelopment** when tab 4 finds LZs behind him; **infiltration** on foot by a way he may watch no more than 30 % of (OoW Vol
II s11); **penetration** when no flank is open (the book: the most commonly applied form; needs preponderance, break-out
to the inner flanks); **frontal attack** last, for reference (dangerous, a small chance of success; MW p 79: only if
unavoidable). Forms not possible here are listed greyed with why. The tile *Forms of Manoeuvre · Turning movement* sits
before *Left or Right* in tab 3; Copy as Text carries it. Checks: `node tools/ipb-test/forms.mjs` (9). Verified in the app
(Sialkot plain, your options, the Threat marker on the en): both flanks open, turning (A) leads, double envelopment C + B,
envelopment by C with D fixing, vertical (LZs behind), infiltration by C, penetration, frontal.

**Left or Right** (tab 3, your options onto an objective; 2026-11-23; user, 14 Nov: "can go right/left approach by weighing
different factors"). The left flanking approach against the right, factor by factor: the IPB book's own-attack factors
(`IpbDoctrine ownAttack.factors`, IC s15.12 b: choke the en MSR (your rule, weight 3), FUP cover, obstacles FUP to the
Obj, distance FUP to the Obj, the route to the FUP, the fire base, going, surprise), each weighed 0-3 (the doctrine's
weights; click a chip to set yours, kept in `extended.ipb.lrWeights`). Each cell is 0-100 with its reason on hover, read
off the approaches onto the objective and his fire on them (`GroundGuideIpbCompare.ts`, `coding.ownAttack.reading`, E):
the MSR factor credits the side the turning approach goes round (frontal never), FUP cover is his fire at the FUP, the
route is the share of the way under his fire, surprise the share he may not watch, going the GO share, obstacles the
NO-GO share of the assault and the narrows. The fire base is not read here (no BOF is sited in the Ext View: the
Intelligent Deployment tab does that) and scores 0.5 both sides, as does anything not read, so it never decides; left and
right within 3 points are level. Frontal is scored for reference only (IC s15.12 b: it may be safely discarded). Copy as
Text carries the table. Checks: `node tools/ipb-test/compare.mjs` (8). Verified in the app (Sialkot, your options, the
Threat marker on the en): *Left or Right · Left by 16 points* (left C 87, right B 71, frontal D 66; the turning approach went
round the left to the MSR choke); setting the MSR weight to 0 levelled them at 84.

**Key notice** (`card.keyNotice`, on; 2026-11-14, user: "X key and all the available keys, we can give user a notification
bottom center on the screen about modes, keys and what will they do, 5 seconds"). When a key changes a mode, a card at the
foot of the screen, in the middle, says the mode now and what it shows, then the keys that work in it and what each does,
for 5 s; the next key replaces it. **F** / **Shift+F** (*Ext View on · this symbol* / *every symbol* / *off*, with 1-5, X, [ ],
J, F, Shift+F), **X** (*En's options against you* / *Your options against the threat*, with 3 Apchs, 1 fire, 4 air, 5
decision), **[ ]** (*Threat N 15°*), **J** (*Placed at the better Posn 180 m NE*, or amber *No better Posn to take here*),
**V** / **Shift+V** (the Gr Scope rail and its scale), **H** (the chip) and **P** (the mode judged). It never takes a click
and docks clear of the host's bars and the Ground Detail: from 56 px over the bottom edge it walks up until the map shows
under the whole card (above the Detail when that is open). `GroundGuideKeyNotice.ts`. Off: the cursor card's flash and the
one-line chip as before.

**After the placement** (2026-11-14; user: "when I drop symbol, approaches and other F elements on map, should vanish
away"). The drop (or Esc) takes every Extended View product off the map: the fan, lines of sight, approaches and better
position, the IPB avenues with their fire, decision support, air and template, and the overlay's paint (the going paint
comes back if it is on). Nothing of it is drawn again while nothing is being placed, whatever the map does. F itself stays
on for the next of the same kind (`extended.lasts`), the readings stay worked out, and the next draw's first move on the
map brings them back at once. The threat marker stays at the map's edge, to set the threat before the next draw. Selecting
a point symbol with F on still shows its reading on it until the selection is cleared. (Earlier the same day the placed
symbol held the products still; the user asked for them to go.)

**Echelon changed mid-draw** (2026-11-14; user: "if you change its echelon, it still says same echelon in detail"). A
re-arm while placing (the dock's Echelon, Identity or a parameter) is judged again at once with the new symbol (the card,
the Detail's *For ... · Bn · from the symbol*, the frontage), not when the cursor next moves. Tab 3 names the symbol's
echelon beside the HQ row it reads with (*Bde HQ (your Pl)*; a Pl, Coy and Bn read with the Bde HQ row, book p 7).

**Enforce mode** stays on the GROTBC GO / NO-GO rule. An Extended View reading is a judgement and never blocks a
placement; the card's verdict bar is the GROTBC verdict.

**The threat** (`extended.threat`): `front` (the default) is the unit's front, `footprint.bearingDeg`; `bearing` uses
`extended.bearingDeg`; `point` judges toward `extended.at` (a place on the map) from wherever the symbol is; `allRound`
every direction. It is NOT read from enemy symbols. The yellow **Threat marker** (`GroundGuideThreat.ts`, a DOM handle
over the view, shown only with the Extended View on or the rail at its AOR scale) shows it: docked at the edge of the map
on the threat's side (north at the top, east at the right...) it gives the bearing; dragged onto the map it sets `point`; a
double-click returns it to the front. It docks clear of whatever the host lays over the map there (a top bar, the symbol
dock, the Gr Scope rail, the Engine Log): from the edge it walks in until the map's own surface shows under the whole marker
(`document.elementsFromPoint`), checked again every second while shown (2026-11-14: it was hidden under the app's top bar). `extended.sectorDeg`
(30 to 180) is the arc judged. The threat's place is kept in the settings (the Movement and Platoon Guides read it).

**How sight is judged** (`GroundGuideOcoka.ts`, the OCOKA engine: pure, no imports; `GroundGuideOcokaRead.ts` assembles the
reading; the code keeps the doctrine's name, the screen does not). A 30 m elevation cannot show towns, crops, bunds or
walls and is itself good to about a metre, so a point is seen with a *chance*: the share of the target that clears the
terrain horizon (soft over 1 m), times the chance that nothing mapped stands in the line. Buildings come from the bundle's
building layer (density, footprint, height), tall crops from the month's crop mix, trees, bunds, walls and orchards from
their ground class (`OcokaDoctrine.json` `surfaceBlockers`, `cropCalendar`: proposals to correct). Nothing is random.
Three figures are given: on the ground alone (the upper bound), expected, and sure (80 % or more). `extended.surface:
false` judges on the ground alone. The cards say "may be seen" and "check on the ground".

| Tab | What it gives |
| --- | --- |
| 1 Obsn & Fd of Fire | For the symbol's weapon (`Rng`: direct fire at a standing man, or anti-armour at a vehicle; small arms 300 m when it has none; indirect and air-defence weapons "need an observer"). Good / Marginal / Poor on two tests, the lower stands: the clear distance to the first dead or screened ground (270 m good, 100 m marginal, 200 m the minimum for a primary task) and the share of the weapon's range that is seen (50 % / 20 %). Dead ground (terrain) is told apart from screened ground (crops, buildings, trees). Tiles: the viewshed picture, the seen share by range band, the threat's view, the better position, Obsn (country by how far the view reaches, share of the ground within `extended.radiusKm` that may be seen, what overlooks the point and from what share of the directions), weather and light (the month's visibility; `speed.light: night` reads the coming night as moonlight or starlight and the weapon's night sight on an ordinary, a haze and a fog day). |
| 2 Key Gr | The ITG candidates within the radius **ranked** (`rankKeyGround`): strong candidates, ground higher than the Posn, ground within 1 km of an approach (*Overlooks Apch 1 · 526 m*) or its narrows (*Covers the narrows*), ground toward the threat and ground in view of the Posn rank higher, nearer ground a little; the bundle's dominance and MSR-in-view add a little. The weights are a proposal. The answer names the **lead candidate** with why it leads; tiles: a round **Key Gr map** (north up, turned with the map, scaled just past the farthest candidate: the Posn, rings, the threat's arc, the approaches with chokepoints, a line of sight to each candidate coloured by the chance, the highest Gr ▲, the candidates numbered by rank), the **ranked list** (the lead as a card with its reasons as chips and the bundle's measures, the others two lines each), and **Heights Against the Posn** (the Posn on the middle line, the highest Gr and each candidate above or below it). Candidates only: the commander designates ITG / MITG (`designateGround`). |
| 3 Approaches | The approaches from the threat, with their chokepoints for the formation's frontage (On the map, below), then the straight ways out to 2 km in 24 directions for the mode: GO, SLOW-GO (half the way or more), or stopped by NO-GO, and what stops them. |

**On the map** (2026-11-11; `GroundGuideOcokaMap.ts`, layer `ms-ground-guide-ocoka` titled *Ground Guide Extended View*,
draped on the ground; geometry from `ocokaSight()` / `ocokaPlan()` in `GroundGuideOcokaRead.ts`). While a symbol is being
placed with the Extended View on, the reading is drawn where it applies, each product with its own switch:

| Product | Switch | What is drawn |
| --- | --- | --- |
| Fire fan | `extended.mapFan` | The arc toward the threat out to the weapon's range (yellow outline). Inside it **dead ground is red** (the terrain hides it) and **screened ground amber** (crops, buildings, trees probably hide it); ground left clear is ground that may be seen. |
| Lines of sight | `extended.mapSight` | From the position to each ITG candidate: green when it is probably in view, amber dashed when it may be, red with a cross where the line is lost. |
| Threat's view | `extended.mapEnemy` | Only when the threat is a place (the marker dragged onto the map): a 40 degree wedge from it toward the position, the ground it may see in violet, and its line to the position, with a cross where that line is lost. Its eye is a vehicle commander's (2.4 m): the higher eye sees more, so the threat is never understated. |
| Approaches | `extended.mapApproaches` | The cheapest way in for the mode from the threat's place (or, with only a direction, from a start up to 5 km out on that bearing: the card says "From N", not "From marker"). SLOW-GO ground costs three times GO, ground narrower than the frontage up to four times more, NO-GO is never crossed. Width is twice the distance to the nearest NO-GO ground. A second approach is drawn (dashed) when it shares less than 60 % with the first and costs at most 2.2 times as much. **Chokepoints** (diamonds) are where the passable ground is narrower than the frontage: "Gap in Permanent water 85 m", or the bridge or ford itself. |
| Better position | `extended.mapBetter` | A green ring and a line to it when a position within 300 m (12 bearings every 60 m, on ground the mode can use) has clearly better fields of fire toward the same threat for the same weapon: a better grade, or 15 points more of the range seen. **J** places the symbol there (`guide.takeBetter()`), refused if the GROTBC rule does not accept that ground. |

The frontage is the echelon's (`footprint.*`, section to brigade); a symbol without one is judged at 100 m. The fan, the
lines and the threat's view follow the cursor (at most every 60 ms); the approaches and the better position are worked
out once the cursor has rested for 220 ms. All of it is the same chance as the cards: a clear patch in the fan *may* be
seen, "unlikely to see" is not "cannot see". Check on the ground.

**The H chip** (`extChip()` in `GroundGuideExtendedView.ts`, `hintParts()` in `GroundGuideBadge.ts`). The chip keeps its
GO / SLOW-GO / NO-GO word and colour: it is the rule, and the one enforce mode applies. With the Extended View on, on
ground the mode can use, the figure beside the word is the fields of fire for the weapon (`Fd of Fire Poor`; the country
when the weapon needs an observer), with `· Threat sees` when the threat's place probably sees the spot, and the pointer
is to the better position (`Better Posn 240 m N`, which J takes). On NO-GO ground the share inside and the way to clear
ground come first, as with it off.

**The map overlay** (`extended.overlay`, with `overlay.enabled`; `ocokaViewshed()` in `GroundGuideOcokaRead.ts`, drawn by
`GroundGuideOcokaMap.showOverlay()`). With the Extended View on, the overlay paints what can be seen instead of the going:

| `extended.overlay` | What is painted |
| --- | --- |
| `auto` (default) | `threat` when the threat is a place, else `view`. |
| `threat` | **All the ground the threat may see** from the marker's place out to `extended.radiusKm`, in violet, inside a dashed circle. What is not painted is out of its view: covered ground, and covered approaches where it joins up. Read for a vehicle commander's eye (2.4 m, never understated) looking for the mode's unit (a vehicle for tracked and amphibious modes, else a standing man). It does not follow the cursor and shows whether or not a symbol is being placed; it is worked out again only for a new place, radius, month or tile. Nothing is painted when the threat is only a direction. With it on, the threat's 40 degree wedge toward the position is not drawn (its line to the position still is). |
| `view` | **All the ground that may be seen from the position** being placed, in light blue (green is lost on green hills), out to the same radius, for the unit's own eye and a standing man. Gone while the cursor moves, drawn where it rests (220 ms), cleared when nothing is being placed. |
| `going` | The GROTBC paint of GO / Marginal / SLOW-GO / NO-GO ground, as with the Extended View off. |
| `ipb` | **The IPB coding**: GO / SLOW-GO / NO-GO by the C&SC IPB book's criteria only, marked as the book marks it (see *IPB coding* below). |

Ground is painted where it is seen with an even chance or better, in slices a ray wide (rays half a degree apart or
finer). Cost: about 11 ms for the view from the position (once per rest); the threat's view is the same sum, once per
change. Unpainted ground is *unlikely* to be seen, not safe. The Detail's Threat's View tile names the violet.

**IPB coding** (`extended.overlay: ipb`; added 2026-11-14, Phase 1 of `IPB_Plan.md`). The combined obstacle overlay of the
C&SC Quetta *Intelligence Preparation of the Battlefield* book, coded from the bundle by the book's criteria and nothing
else. GROTBC's going is never used to fill a gap (user decision 1): what the bundle cannot tell is **not assessed**, said
so, and never painted as GO. Pure engine `GroundGuideIpb.ts` (no imports, runs in Node), painted by `GroundGuideIpbMap.ts`,
figures in `MS/Data/IpbDoctrine.json` (basis D = the book or a Pakistani pamphlet with its page, T = typical public figure,
E = my rule to read the bundle, U = user decision; the file carries a handling note, keep it under the same terms).

| Criterion | What makes it NO-GO / SLOW-GO | Who it applies to |
| --- | --- | --- |
| Slope (IPB pp 10-11) | Uphill along the movement over 60 m: 45 % or more NO-GO, 30-45 % SLOW-GO; GO is under 30° (written in degrees, decision 5). Downhill 30° or more is not classed by the book. With an all-round threat the steepest slope counts. | all |
| Relief (pp 10-11) | Height range in a 1 km window: 100-200 m per km SLOW-GO, 200-400 m NO-GO; over 400 m not classed. | all |
| Built-up area (p 9) | Wider than 500 m square to the movement, or no easy bypass on either flank (7 samples 250 m beyond each edge mostly water, wetland or BUA): NO-GO. | armour |
| Water (pp 9-11) | Narrowest width across the water wider than the AVLB span (`ipb.avlbSpanM`, 18 m, basis T, decision 6): NO-GO; narrower: SLOW-GO with bank height not assessed; bridge / ford cells SLOW-GO; seasonal water and one-cell lines (canals, drains) not assessed. | all |
| Vegetation (pp 10-11) | Trees and orchards are not assessed (trunk thickness and spacing are not in the bundle) unless the roads settle it: roads negate vegetation (pp 11-12). | armour, mech |
| Roads in close country (pp 10-12) | Per km of window side: 2 hard Rds or more GO, 1 hard Rd or 2 Trs SLOW-GO, fewer NO-GO. | armour |
| Man-made obstacles (p 9) | Polygons and lines passed in (`obstacles`); not yet read from map symbols. | all |
| Season (Desert / Mountain Warfare) | Rann of Kutch June-November, above 2500 m in winter (Nov-Apr), snow slopes over 35°: NO-GO (`ipb.season: coding`) or a note only (`notes`). | all |

Precedence (p 10): the worst class any tested criterion gives. A cell that tests GO but carries a not-assessed part is
not assessed; one with a not-classed slope or relief is not classed. The water table is never in the bundle, so it is
always on the not-assessed list.

**Marking** (`ipb.paint`). `hatch` (default) is the book's (p 7): **crosshatch** on light red for NO-GO, **parallel lines** on
light orange for SLOW-GO, grey **dots** for not assessed (also over SLOW-GO cells with a not-assessed part), short violet
**dashes** for not classed, GO left clear. `soft` is a plain tint, `atp` ATP 2-01.3's green (restricted / severely
restricted). One georeferenced picture (an ArcGIS `MediaLayer`, id `ms-ground-guide-ipb`, at the bottom of the operational
layers under every symbol), the same in 2D and 3D; at most 2048 px a side.

**What is read and when.** Only with the Extended View on (F): it is worked out round the spot being placed, else the map
centre, out to `extended.radiusKm` plus a 1.2 km margin, again only when the centre moves a third of the radius, the tiles
or the settings change; the last coding is reused for the same key. F off (or the guide off) removes the layer and drops
the coding. Direction of movement (`ipb.readFor`): `defence` (default) codes the ground for the enemy coming toward you
(threat bearing + 180°), `attack` for your own move toward the threat; an all-round threat has no direction. Mover
(`ipb.mover`): `auto` reads for armour in defence (the worst case the book's armour criteria guard against) and the
symbol's own mover in attack; or `armour` / `mech` / `dismounted`.

**Cost**: about 40 ms for a 4 km radius at Phillora (Node and browser agree: NO-GO 3 %, SLOW-GO under 1 %, GO 96 %, not
assessed under 1 %, decided mostly by BUA, water and roads); 65 ms in the app for a 5 km radius (310 cells wide); 700 x 700
cells about 60 ms.

**API.** `await guide.ipbCodingAround(pointOrLngLat, { radiusKm, mover, readFor, month, season, avlbSpanM, threatDeg })` →
`{ summary, stats, reasons, mover, moveDeg, ms }` for a host (works with F off too; waits for the tiles);
`guide.ipbReasonAt(pointOrLngLat)` → the reasons at a cell of the coding on the map, each with the book's page
(`BUA 710 m wide: NO-GO for armour (over 500 m, IPB p 9)`). Event `ground-guide-ipb` `{ summary, stats, ms, mover, moveDeg }`.
Settings `groundGuide.extended.ipb.*` (Ctrl+K *Extended View (F)*). Test panel: Ground Guide → *IPB coding* in the overlay
list, *Log IPB coding at centre*. Checks: `node tools/ipb-test/run.mjs` (40: one synthetic case per criterion, precedence,
reasons, cost, and the real area at Phillora; `--no-real` skips the bundle).

**Not yet** (after Phase 7 in `IPB_Plan.md`): the rail's wider IPB map, man-made obstacles from map symbols, the COA 1 /
COA 2 split, linear NAIs, own attack Left or Right (§5a v2.1), the Forms of Manoeuvre tile.

**IPB avenues of approach** (`extended.ipb.apchs`, on by default; added 2026-11-14, Phase 2 of `IPB_Plan.md`). With the
Extended View on, the HQ's area facing the threat is coded by the book (as above) and read for **mobility corridors two
levels down and avenues of approach one level down** (book p 7), drawn on the map as the MS attack arrows, in tab 3 and on
the rail. Pure engine `GroundGuideIpbCorridors.ts` (no DOM; `findCorridors`, `attackArrow`, `simplifyLine`), map
`GroundGuideIpbApchMap.ts` (layer `ms-ground-guide-ipb-apch`, just above the coding, under every symbol), tab 3
`GroundGuideIpbApchView.ts`, figures and rules in `IpbDoctrine.json` `corridors` (`hqRows`, `frames`, `method`).

| HQ (`ipb.hq`, `auto` from the symbol's echelon) | Avenues for | Corridors (width) | Corridors of one avenue at most | Area read |
| --- | --- | --- | --- | --- |
| Bn and smaller (no row in the book or ATP: the Bde row, said on the card) | Bn | Coy (500 m) | 2 km | 7 x 18 km |
| Bde (and no symbol) | Bn | Coy (500 m) | 2 km | 14 x 28 km |
| Div and above | Bde | Bn (1.5 km) | 6 km | 30 x 48 km |

Widths and spacing: book p 12 and ATP 2-01.3 Table 4-2 (basis D). The area is the HQ's frame facing the threat from the
spot (the symbol being placed, else the rail's spot, else the map centre), with a lead beyond it toward the threat; Bn and
Bde as the AOR scale's frames, the Div frame a proposal (E). Its anchor snaps to a quarter of its frontage, so a new area
is read only when the spot moves that far, or the threat, HQ, month or options change. An all-round threat has no
direction: the card says so and nothing is drawn.

How it is read (`IpbDoctrine.json corridors.method`, basis E unless said):
1. **Obstacles**: NO-GO, SLOW-GO, not classed and not assessed ground narrow a corridor; water lines whose width is not
   recorded and crossings are crossed, not narrowings (as on the AOR scale). Patches under a quarter of the corridor width
   squared are left out (a corridor is relatively free of obstacles, not empty of them).
2. **Free width**: the run of ground free of the obstacles kept, across the axis, at each 30 m sample (60 m for a Div HQ;
   there a crossing in the block wins, then any NO-GO, so a river is never lost between samples).
3. **The ways**: one least-cost field from the start edge (GO 1, SLOW-GO and not assessed 3, NO-GO never crossed, ground
   nearer an obstacle than half a corridor width up to 3 times dearer); the cheapest way back from each strip of the end
   edge (strips two spacings wide; the strip's middle where costs are all but equal). In open ground they run straight and
   apart; where the ground canalises they meet at the same gaps and bridges, and a way within half the spacing of one kept
   for 60 % of its length is the same avenue. A way that cannot reach the end edge stops where it was stopped.
4. **Corridors along each way**: an **avenue** holds two corridor widths side by side over 60 % of its length (book p 12:
   a viable avenue has two or more corridors); one width: a **lone corridor** (grey, not an avenue); less: none. Where less
   than one width fits is a **narrows**, at its narrowest (a crossing wins; stretches under a corridor width apart are
   one): crossing (the bridge or ford's own width), SLOW-GO, or a gap between obstacles.
5. **Crossover**: neighbouring avenues joined across by one free run, the deepest such stretch; none when they are
   joined nearly all the way (one open area).
6. **Ranking** (until the proforma, Phase 4): share of the area run, GO %, corridors side by side, narrows, being stopped,
   cost against the cheapest. The best is drawn as the main attack (solid, the inner line in its head, `25151403`
   shape), the others as supporting attacks (dashed); red for the enemy's (`ipb.readFor: defence`), blue for own (`attack`).
   Lettered A, B, C by rank; corridors A1, A2 left to right as the mover sees.

**Tab 3** (replaces the single approach path while `ipb.apchs` is on; off brings it back): the answer (`En Apchs for a Bn ·
Bde HQ`, the count, the best going), facts (narrowest, crossings, corridors, area read, water lines, crossover), and the
tiles *Gr Overlay, Mob Corridors & Apchs* (the area north up, the coding under the arrows, corridors, narrows,
crossovers, the spot and the threat's side), *Width Along Each Apch* (free width down the area against one and two
corridor widths, narrows as amber dots), *Apchs* (a card each: role, room, GO, length, chips, narrows; crossovers),
*Read As* (HQ row, widths and spacing with their source, area, mover, coding, the Bn note), then *Straight Ways Out*.
**Rail**: line 3 says the best avenue and the narrowest narrows; its map draws the arrows, corridors and narrows at the
spot's scale (the threat's line to the spot stays). **Copy as Text**: the avenues paragraph under 3 Approaches.
**Map switches** (declutter): `ipb.mapCorridors` (the corridors inside each avenue), `ipb.labels`.

**Labels on the map** (`ipb.labels`, for both Extended View layers; 2026-11-14, user: "label every line and circle on map
with little label"): `auto` puts a short label on every line, circle and area: *Area read · Bde HQ (your Pl) · 14 x 28
km*, *En Apch A (best)*, *Mob Cor A1*, *Narrows 290 m* / *Crossing 64 m*, *Crossover A-B*, each Posn's *range 1.8 km* ring,
the longest *Under fire* / *Screened* / *Dead Gr* / *Out of range* stretch of each avenue, *NAI n*, *TAI n*, *DP n*, *En Air
Apch n*, *LZ n* / *DZ n*, *AD n reach 5.0 km*, *OP over LZ n*, the template's *En ...* elements, *Moved 1.8 km* and
*Doctrine's place*; on the placing layer *Fd of fire 300 m*, *Dead Gr*, *Screened*, *Threat's view · n % seen*, *LOS ITG n:
in view / may be seen / no LOS*, *Threat may see you / no LOS to you*, *Apch n · n % GO*, *Choke n m*, *Better Posn n m (J)*
and the overlay's share seen. `all` adds times, widths, lengths and the obstructions; `off` none. Labels are decluttered for
the zoom (`declutter()` in `GroundGuideIpbApchMap.ts`): taken by rank (avenues and the better Posn first, objectives,
narrows and DPs next, out of range and doctrine's places last), a label that would overlap one already placed is left out,
and a new zoom step draws them again, so zooming in shows more. Every label is drawn at 50 % opacity, pill and text together
(`LABEL_OPACITY` in `GroundGuideIpbApchMap.ts`; user, 2026-11-14: "dim the labels on map 50% opaque"), so the ground,
avenues and rings under them still show. With `extended.overlay: ipb` the painted coding is the whole area read (the
same coding the avenues were found on). The single path's red line is not drawn while the avenues are on.

**Cost**: a Bde area (14 x 28 km) about 130 ms coding + 100 to 280 ms corridors; a Div area (30 x 48 km) about 200 to 380 ms
coding + 150 to 180 ms corridors (Node and browser), on the main thread once per area, never per mouse move, nothing with
F off. **API**: `guide.ipbApproaches()` (the reading shown, or null), `await guide.ipbApproachesAround(pointOrLngLat, { sidc,
hq, readFor, threatDeg, mover, month })` (any point, works with F off, waits for the tiles), event `ground-guide-ipb-apchs`
`{ side, hq, aaFor, mcFor, avenues, notes, ms }`. Settings `groundGuide.extended.ipb.{apchs, hq, mapCorridors, labels}`.
Test panel: *Log IPB Apchs at centre*. Checks: `node tools/ipb-test/corridors.mjs` (22: open plain, a river with one
bridge and with none, gaps of 3 km / 650 m / 300 m, small patches, a SLOW-GO band, a wall with an opening (crossover), a
water line, the arrow, cost, and real areas at Phillora (Bde) and Demo 2 (Div)).

**Validation so far** (2026-11-14): Phillora, Bde HQ, threat E: four avenues in open plain, straight, one with narrows at
Sohdhereki. Demo 2 (610 Corps, `Material/plans/overlays`), Div HQ, threat NE (their enemy avenues head about 235°): their
NO-GO towns and canal belts sit on ours; our southern avenue runs beside their southern enemy avenue; their northern chain
of enemy avenues is not found (our northern strip's way repeats the central one); their three corridor lines run across
the enemy's axis and do not compare. A known limit: where the data has few crossings on a NO-GO canal, every way
funnels to them.

**IPB Create on Map** (added 2026-11-14, Phase 3 of `IPB_Plan.md` §6.8). Tab 3's *Create on Map* tile (and
`guide.createIpbOverlay(kind)`) writes the reading shown as ordinary symbols through `SymbolEngine.loadSymbolFromJSON`:
saved with the plan, exported to GeoJSON and PowerPoint, edited and selected like any other.

| Button / `kind` | Symbols | Source |
| --- | --- | --- |
| COO (`coo`) | **No Go Area** `25120203` and **Slow Go Area** `25120202`, sharp-edged polygons (`DRAW_TYPE: 2`), friend | The coding of the area read, as outlines (`GroundGuideIpbShapes.ts`) |
| Mob Corridors (`corridors`) | **Mob Corridors** `25110101` with the corridor unit's echelon (Coy `15`, Bn `16`), no label | The corridors drawn inside each avenue, and lone corridors |
| En / Own Apchs (`apchs`) | **Main Attk** `25151403` for the best going, **Sp Attk** `25151404` for the others: the route whole as `CTRL_PTS` (the curve), its width on the ground as `BASE_LN_PTS` (a base line across the tail), `HEAD_RATIO` in proportion, lettered A, B... ; or the **Avenue of Apchs** `25120204` with `ipb.createAs: avenue` | The viable avenues |
| All three (`all`) | All of the above | |

The enemy's corridors and avenues are hostile (red), own and the COO friend. The COO outlines (`ipbAreas`): the class's
cells inside the area read (bridges and fords are passages, never SLOW-GO areas), patches a cell apart joined, patches
smaller than a quarter of the corridor width squared left out (as for the corridors), at most 80 NO-GO and 60 SLOW-GO
areas, largest first; each patch's outer edge traced along the cell edges (cells touching at a corner stay one patch;
holes are not drawn) and simplified to at most 40 corners. Lines are cut to 6 or 7 points for the symbols. Making a
product again **replaces** the set made before (when still on the map), and each Create on Map, removal included, is **one
undo step** (`SymbolEngine.runUndoGroup`; Ctrl+Z). Narrows and crossovers have no symbol and are not written. The plan
saves overlays per layer, so the old system's overlay names (COO, En AAs) are not kept; the undo label and the Engine Log
name the set. Event `ground-guide-ipb-created` `{ kind, made, by, replaced }`; `guide.ipbSymbols(kind)` gives the items
without making them. Setting `extended.ipb.createAs`. Test panel: *Create IPB on Map (all)*. Checks:
`node tools/ipb-test/shapes.mjs` (11: a square, two touching at a corner, a ring, a small patch, a gap of one cell, a
bridge in SLOW-GO, the frame cut, a round lake, ring simplifying, cost). Verified in the app (3D): 78 symbols for a Bde
area in 0.22 s (63 No Go, 3 Slow Go, 8 corridors, 1 Main Attk, 3 Sp Attk), one undo step, replace, undo and redo, plan and
GeoJSON export of every one.

**Arrow heads** (user, 2026-11-14: "the arrow head of the Approach symbol is stretched and looks ugly"). The head no longer
takes a fixed 15 % of the arrow's length (MainAttack.ts's `HEAD_RATIO` default, a needle on a 20-30 km avenue): its length
is 2.5 times its half-width (head about 1.25 times as long as it is wide), its half-width 1.9 times the shaft's at the neck,
kept between 2.5 % and 15 % of the length (`arrowHeadFrac(tail)` in `GroundGuideIpbCorridors.ts`). An arrow is drawn at
least 8 % of its length wide at the back, no wider than 1.2 spacings (`arrowTail`); the corridors inside keep their own
width; the centre line's bends are rounded (Chaikin) before the outline is built.

**Width and curve of the symbols Create on Map writes** (2026-11-15; user: "BASE_LINE_PTS (control width) and CTRL_PTs
(curves), they allow you to make curves in the existing symbols"). The MS line and arrow symbols run a curve through every
control point (GSAP's bezier, type "thru"), so each route is sent whole: resampled evenly along its length (up to 24 points
for an approach, 16 for a corridor, 20 for an air route, at least 600 m apart) with every turn sharper than 30 degrees kept
where it is (an FUP's turn into the assault), no longer thinned to 6-8 points. The width on the ground (its corridors side by
side) goes as `BASE_LN_PTS`, a base line across the tail. Main Attk, Sp Attk and Avenue of Apchs used to take their width
only from `TAIL_FACTOR` (a share of the arrow's length) and ignored `BASE_LN_PTS`; they now read it when it is given
(`GeoTools.tailFactorFromBaseLine`: half-width = `TAIL_FACTOR` x (length still to go + length / 2.4), a two-point arrow
`TAIL_FACTOR` x its length, solved for `TAIL_FACTOR`) and store the `TAIL_FACTOR` it gives, so saving, loading and editing are
as before; a host whose symbols do not read it still gets the same `TAIL_FACTOR`. The air route (Low Level Transit Route)
already took its 600 m width from `BASE_LN_PTS`. Verified in the app: four approaches written with 24-25 control points,
tails 1,498 m against 1,500 m on the ground, tips on the routes' ends; a Main Attk given `TAIL_FACTOR` 0.2 and a 3 km base
line drew a 3,000 m tail.

**IPB fire corridors** (`extended.ipb.fire`, on; added 2026-11-14, Phase 4 of `IPB_Plan.md` §6.3). With the avenues read,
how much of each the **other side's Posns on the map** cover with direct fire: own Posns on the enemy's avenues (defence),
the enemy's on own avenues (attack). Pure engine `GroundGuideIpbFire.ts` (`fireCoverage`).
- **Posns**: land units and equipment (symbol sets 10, 15) of that side inside the area read (1 km margin), at most 16;
  for own Posns also the symbol being placed. Range from the catalogue's `Rng`: anti-armour against an armoured or
  mechanized mover, else direct fire (small arms 300 m when none); observation reach `Rng.obs`, else 3 km (E). Eye 2.4 m for
  equipment and anti-armour, else 1.6 m; target 2.4 m (a vehicle), 1.7 m for a dismounted mover.
- **Coverage**: each Posn casts one fan (all round, rays no coarser than its range allows) out to its reach, traced once
  with the Extended View's sight (30 m elevation plus buildings, crops and trees as a chance). Each avenue is sampled every
  100 m: **under fire** (inside a weapon's effective range, an even chance or better of being seen), **screened** (the ground
  shows it, something on it blocks), **dead** (the ground hides it), **out of range**; **may be watched** within any reach.
- **Gaps**: runs of one kind not under fire, 300 m or more (pieces under 200 m join the run before), named by where they
  lie: where to put mines, a direct-fire task or an OP.
- **Nearest** (2026-11-14; user: "Coverage Along Each Apch is always out of range? is it a bug?"): how close the nearest
  Posn comes to each avenue's centre line, and which. Not a bug: while placing a lone Pl the only own Posn is the symbol
  itself (Infantry, 300 m), and the Bde HQ's avenues it reads with pass hundreds of metres to kilometres away, so the
  whole avenue is honestly out of range. An avenue wholly out of range now says why instead of naming the gap: the
  ribbon *out of range: 737 m from This Posn, reach 300 m*, the fact *out of reach: This Posn 300 m, nearest Apch A 737 m
  away*, the tile's note (the only own Posn is this symbol; place own Posns, ATGMs and tanks along the avenues), and Copy
  as Text. A Posn whose catalogue entry has no `Rng` is marked as small arms (300 m) there.
- **Killing area candidates** (OoW Vol I pp 42-45): narrows under fire, then covered stretches of 1 km or more, at most
  three per avenue; the commander designates engagement areas.
- **Tab 1** opens with *Fire Corridors & Killing Areas* (the area, the avenues coloured by fire, the Posns' range rings, the
  candidates numbered), *Coverage Along Each Apch* (a ribbon per avenue, its worst gap named) and *Killing Area
  Candidates*; with no Posns a tile says so. A fact *Apchs Under Fire* (A 64% · B 48%). The Posn's own tiles follow.
- **Map** (`ipb.mapFire`): each avenue coloured along its centre (green under fire, red dead, amber screened, out of range
  thin and faint) and each Posn's effective range as a dashed yellow ring. **Rail** line 1: the least covered avenue and its
  gap. **Copy as Text**: the fire paragraph under 1 Obsn & Fd of Fire.
- **Cost**: about 20 ms for 4 Posns over 3 avenues in the app; 10 Posns over 3 avenues 20 ms in Node. Worked out again only
  when the area, the Posns (their places and ranges) or the spot (100 m) change; nothing with F off.

**IPB proforma** (`extended.ipb.proforma`, on; Phase 4, `IPB_Plan.md` §6.5; book p 21). In tab 3 after the avenue cards:
two groups, the side read first (its avenues A to D) and the **other side's avenues over the same area** second (read a
moment later: its own coding and corridors, about half a second); headings `ipb.pfHead1` / `pfHead2` (the book leaves them
blank; blank = En / Own by the side). Pure engine `GroundGuideIpbProforma.ts` (`proforma`, `PF_ROWS`).

| Row | Measured on each avenue | Better for its user |
| --- | --- | --- |
| a Obsn & fire | share under the other side's direct fire (the fire corridors) | less |
| b Cover & concealment | trees, orchards and built-up ground in a band one avenue wide | more |
| c Obstacles / vertical | narrows plus water lines crossed | fewer |
| d Important tactical Gr | ITG candidates within 1 km | you judge (who holds them) |
| e Manoeuvre space | corridors side by side, then the median free width | more |
| f Ease of movement | GO share (the shorter wins a tie) | more |
| g NBC effects | (not in the reading) | you judge |
| h Rds & LOC | share with a metalled road within 300 m | more |
| h Sigs | share of 3 km legs a 3 m mast sees along (on the ground alone) | more |
| j Surveillance | share the other side may watch from its Posns | less |
| k Unconventional warfare | built-up share of the band | you judge |
| l Others | | you judge |

Suggested signs (E): within the group, at or better than the median +, worse −; all equal, one avenue, or no data
(no Posns of the other side): ?. The user's click cycles the sign: +, −, ?, back to the suggestion (solid border: yours,
dashed: suggested; kept until the area changes). Totals are + less −, the lead named in the caption, with the book's note 2
(the weights cannot be quantified: a rough guide). The table fits one Detail column (short row labels, the full label and
what was measured on hover). Copy as Text gives every row with its measure. The avenues keep their letters (by the going);
the proforma does not re-letter them.

Checks: `node tools/ipb-test/fire.mjs` (21: coverage on a plain against the range, out-of-range gaps, dead ground behind a
ridge, screening by a wood, the nearest Posn (308 m with a 300 m reach out of range all along, 250 m in range, none),
watch beyond range, killing areas, cost, and the proforma's signs, user signs, one avenue, no
Posns, two groups). Verified in the app (3D): four own Posns, three enemy avenues, the map colouring and rings, tab 1's
tiles, the proforma with both groups and a flipped sign, rail line 1, Copy as Text.

**IPB rates, event template and decision support** (`extended.ipb.decision`, on; added 2026-11-14, Phase 5 of
`IPB_Plan.md` §6.6, §6.7). Pure engine `GroundGuideIpbDecision.ts` (`decide`, `decRatesFrom`, `hPlus`, `annexA`).
- **Time along each avenue** at the book's rates (p 18; `IpbDoctrine.json rates`): vehicles (armour, mech) GO 24 / 24,
  SLOW-GO 16 / 8, NO-GO 1 / 0.1 km/h day / night; foot 4 / 3.2, 2.4 / 1.6, 1 / 0.1. The going under the centre line every
  100 m from the coding. From the enemy's start: the **Threat marker's place** (the way in to each avenue at GO), else the
  area's edge (times as H+ from his arrival). Two times everywhere, so the defender never counts on him being slower:
  **earliest** at day rates with ground the book could not assess taken as GO, **latest** at night rates with it as SLOW-GO.
- **NAIs** (event template, pp 23-28): where each avenue enters the area, its narrows and crossings, and where avenues meet
  (crossover), numbered by the earliest time, each with what shows there and its earliest and latest time.
- **TAIs** (pp 28-29): on the avenues, crossings (denied, he needs bridging) and narrows under a corridor's width
  (blocked, he cannot pass deployed); two per avenue at most, numbered by time.
- **Decision points**: for each TAI where he is still 2 h short of it at his earliest (p 30; `IpbDoctrine
  decisionPoints.interdict.leadH`) plus the own action's time (`ipb.reactionH`); a **counter-attack DP** per avenue where he
  is the counter-attack's time short of the depth localities (the rearmost own Posn within 3 km of the avenue): Coy 30 min
  for a Bn reading, Bn 1 h for a Bde HQ, none for a Div HQ (OoW Vol I p 54: it goes in while the depth still holds). A DP
  that falls before he enters the area lies **beyond it**, on the way in from the Threat marker (or at the edge), with its
  distance: a matter for the higher HQ's NAIs; one before he starts is "before H, on the plan". With H hour set
  (`ipb.hHour`, "HH:MM") DPs get clock times. Own avenues (Read for: Attack) get the times only.
- **Tab 5 Decision** (key **5**; 4 is kept for Air): the answer (the first DP, when and where), facts (TAIs, the
  counter-attack DP, NAIs, rates, times from), and tiles *Time Ladder* (each avenue's earliest solid and latest dashed down
  its length, the area read shaded, night shaded with H hour, NAI rings, TAI squares, DP stars), *Decision Support · In the
  Area* (avenues, NAIs, TAIs, DPs; one beyond the area with its distance), *Decisions* (DP, when and where, the decision
  falling due: a suggestion, the commander's), *Event Matrix* (NAI, avenue, what shows, earliest, latest), *Rates & Times*,
  *Create on Map* (NAIs; TAIs & DPs; both).
- **Map** (`ipb.mapDecision`): NAIs as dashed rings, TAIs as gold boxes along the avenue, DPs as numbered stars (gold to
  interdict, blue for the counter-attack); a DP beyond the area labelled with its distance. **Rail** line 5: the first DP
  and TAI; its map draws the TAIs and DPs. **Copy as Text**: the 5 Decision paragraph (times, NAIs, TAIs, DPs).
- **Create on Map** (`createIpbOverlay('event' | 'dst' | 'decision')`): Named Area of Interest `25120200` (round areas),
  Tgt Area of Interest `25120201` (boxes along the avenue), Decision Pt `25130700` (points), friend, numbered; one undo step.

**Annex A weather** (book pp 19-20; `annexA`). For the area's middle and the month: visibility from the bundle's GSOD grid
(monthly mean, % of days under 2 km, fog; coded on the mean, the shares said beside it), temperature (heat limits on the
mean maximum, cold on the mean minimum, NBC on the mean), wind chill (at the mean minimum and wind), surface wind and wind
below 16 m (the monthly mean, not gusts) from WorldClim; rainfall rate and snow depth are not in the bundle (the month's
rain is said); ceiling, cloud, humidity and stability: "get from Met". Tiles *Wx for Fire* in tab 1 (anti-tank, fire
support, recce rows) and *Wx for Mnvr* in tab 3 (tracked, dismounted, NBC rows); read again when a weather grid arrives.

Checks: `node tools/ipb-test/decision.mjs` (23: the book's rates, GO / SLOW-GO / unassessed stretches, the threat's lead,
NAIs, TAIs, a DP beyond the area, one before H, the reaction time, the counter-attack DP, foot rates, and Annex A rows).
Verified in the app (3D): threat placed 19 km out, three avenues, 7 NAIs, 2 TAIs, 4 DPs (two before H, two counter-attack),
key 5, every tab 5 tile, the map stars, rail line 5, Create on Map (9 NAIs, 2 TAIs, 4 DPs, one undo step), Annex A with the
November visibility (mean 3.5 km, 15 % of days under 2 km) once the grid arrived.

**IPB air avenues, LZ / DZ and AD sites** (`extended.ipb.air`, on; added 2026-11-14, Phase 6 of `IPB_Plan.md` §6.4; book
s2 para 1 pp 5-6, Fig 1 p 8). With the avenues read, the same area is read for low-level flight. Pure engine
`GroundGuideIpbAir.ts` (`airIpb`, `airRulesFrom`; no DOM), tab 4 `GroundGuideIpbAirView.ts`, drawn in the avenues' layer
(`ms-ground-guide-ipb-apch`). Figures in `IpbDoctrine.json air`: the book's factors (D), flight heights FM 3-04.203, landing
point sizes, slope and the 10 : 1 approach FM 3-21.38, personnel DZ DAFMAN 13-217, AD reach for MANPADS / 35 mm (all T: US
public figures until Army Aviation and AD give ours), mountain helipads 4° (D, MW p 256), the enemy's heliborne use and OPs
over landing areas (D, OoW Vol I pp 61-63, MW p 258), the cost weights (E).

- **Whose.** Defence (Read for): the enemy's air avenues into own depth, his likely LZs behind the spot (from 1 km forward
  of it to the rear edge), watched by own Posns (and the symbol being placed); own AD sites from 6 km forward of the spot.
  Own attack: own air avenues to the objective (the Threat marker's place, else the middle of the enemy's side), LZs from
  2 km beyond the spot, watched by the enemy's Posns and the Threat marker; the enemy's likely AD sites beyond the spot.
- **Air avenues.** Least cost on a 150 m grid from the area's start edge to LZ 1, 2 and 3 (else the objective): each cell
  costs its length, + 4 x the chance the other side sees an aircraft at the **top** of the band (`analyseSight` fans from
  each eye, 6 km; never understated), + 2 within 300 m of a mast, wind tower, chimney, overhead tank or watch tower (feature
  heights where recorded, else 40 / 30 / 40 / 20 / 15 m, E), + 2 on a power line (feature line or the power line corridor
  class), + 1 x the built-up share, + 1 where the elevation is missing; x 0.85 in a valley (15 m below the ground 1 km
  round) and x 0.85 along a river, canal, railway or numbered / MSR road within 30° of the flight. A way that shares more
  than 60 % of its length (within 500 m) with one kept is worked again round it; none longer than 1.6 x the best. Each has
  its length, % in view, the features followed (1 km or more, by name), valleys, wires crossed, obstructions near, BUA.
- **Flight profile** of each: ground, the highest obstacle beside it (trees 10-15 m, BUA 8 m, power line corridors 20 m,
  E), the band above it, red where in view, crests.
- **LZ.** `ipb.lzPoints` landing points of size `ipb.lzClass` (FM 3-21.38: 25 / 35 / 50 / 80 / 100 / 125 m; default 4 of
  size 4 = Mi-17 class, a 160 m square) on ground a helicopter can land on (open, crops, bare, salt pan, dry bed, gentle
  slope, irrigated crops, tracks; snow, sand, rock and 7-15° ground with a caution), slope the 90th percentile of the 30 m
  cells: 7° (4° where the ground 1 km round rises 200 m or more, MW p 256), up to 15° with a caution; at least one of 8
  directions clear by **10 : 1** (an obstacle h high at least 10 h from the edge, measured from the square's edge and taken
  half a cell short). No room for all the points: single landing points, said so. Existing helipads, airfields, air bases,
  landing strips and grounds, airports, runways and road runways in the zone come first (placed on the site, cautioned: size
  and state not recorded). Ranked by concealment (the chance the other side sees a landed helicopter, 4 m, crops, trees and
  buildings as a chance: In view 0.5 or more, May be seen 0.2, Hidden), nearness to the objective, slope, approaches; a slope
  over the limit always ranks below those within it. 1.2 km apart, five kept. For the enemy's LZs, an **OP** over each: the
  highest ground within 3 km that sees it (terrain and solid obstacles, so never overstated).
- **DZ.** 550 m square (one jumper, T), 90 % clear, no water, the same slope rule; three, 1.5 km apart.
- **AD sites.** Every 500 m on the defender's side, scored on the ground's line of sight (trees and buildings solid) to an
  aircraft at the **bottom** of the band (5 m at least: AD coverage never overstated) within 5 km, every 400 m of each air
  avenue: seen length, **long-range** (the flight within 30° of straight at the site, beyond 40 % of the range), **flank**
  (60-120° across, within 60 %), **bottom** (the site 20 m or more below a crest the flight crosses). Four kept, 1.5 km
  apart.
- **Tab 4 Air** (key 4; Decision moved to 5 when the tab was planned): the answer (Air 1 → LZ n, length, % in view), facts;
  tiles *Air Apchs, LZ / DZ, AD Sites* (the area with the coding, air avenues, LZ / DZ squares, AD reach, OPs, masts),
  *Flight Profile*, *Air Apchs Ranked*, *LZ Ranked* (with cautions, clear approach directions, the OP), *DZ Ranked*, *AD
  Sites*, *Wx for Air* (Annex A airborne, rotary wing and AD rows), *Read As*, *Create on Map*. Rail line 4 (`XH`): the
  leading air avenue and AD 1. Copy as Text: section *4 Air*.
- **Map** (`ipb.mapAir`): air avenues magenta (enemy) or sky blue (own), long dashes with a chevron at the end, LZ / DZ
  squares (DZ dashed), AD sites as the AD dome with a dotted 5 km ring, OPs over the enemy's LZs (top three) with a line to
  each, masts and towers as small spikes; labels Air n, LZ / DZ n, AD n.
- **Create on Map** (tab 4, `guide.createIpbOverlay('air')`, Test panel *Create IPB Air on Map*): air avenues as Low Level
  Transit Routes (25170200, 600 m wide, E), LZ (25242304) and DZ (25060000) squares, the AD sites' reach as SHORAD engagement
  zones (25171900), OPs (25160100) over the enemy's LZs; the air avenues and LZs in the reading side's colour, AD and OPs in
  the other side's; one undo step, made again replaces.
- **Settings**: `air`, `mapAir`, `airBand` (`noe` 0-8 m, `contour` 8-24 m default, `low` 24-61 m above obstacles), `lzClass`
  (1-6), `lzPoints` (1-12). API `guide.ipbAir()`.
- **Airspace measures and gun-target lines** (`extended.ipb.airspace`, on; added 2026-11-24; pure engine
  `GroundGuideIpbAirspace.ts`, `airspaceRead`, `node tools/ipb-test/airspace.mjs` 31 checks): the 2525D airspace control
  symbols on the map (ROZ 25171000 / 25251001, UA ROZ 25171200, A2A ROZ 25171100, HIDACZ 25170900, ACA 25251002, WEZ / FEZ /
  JEZ / MEZ / LOMEZ / HIMEZ / SHORADEZ 25171300-25171900; `IpbDoctrine airspace.symbols`) read over each air avenue: the
  share inside, and what each means for the side that flies (`airspace.effects`, E on FM 3-09 2024 App B): its own ROZ is
  restricted (reserved for artillery launch and target areas, UAS, weapon-free zones; B-92 p B-27), its HIDACZ needs
  clearance (JP 3-52, not on disk), its ACA is safe from its own surface fires (B-27 p B-9), its engagement zones are its
  AD's; the other side's engagement zones are a threat like his AD sites, his ROZ / HIDACZ / ACA bind nobody and show where
  his guns and UAS work. Gun-target lines from own PAA symbols (range taken as the 155 mm howitzer's, IBB p 120) and own
  artillery / mortar / rocket symbols with a catalogue `Rng.ind` to the targets own fire falls on (own attack: the Obj and
  his Posns in range; his attack: the TAIs of tab 5 and the Threat marker; nearest 16 pairs), each avenue that crosses one
  flagged with the crossing point and its distance from the guns (FM 3-09 B-60 p B-20: the PAA is the base for GTLs and
  areas for aircraft to avoid; separation lateral / altitude / time with the ALO, B-28, no figure), within 500 m named near
  it (E). Tab 4 tile (per avenue, zones, GTLs, notes), rail row, Copy as Text; on the map the GTLs dotted in the range
  colour with a ✕ mark at each crossing and a word on each zone an avenue runs through. Nothing is filled from the terrain.
- **Wind** (`extended.ipb.wind`, on; added 2026-11-24; pure `GroundGuideWind.ts`, `node tools/ipb-test/wind.mjs` 34
  checks): the bundle's wind grid (`grotbc.wind`, `wind/wind.json` + `wind.bin`, 1.9 MB: ERA5 1990-2019 normal at 0.25°,
  mean u / v and mean speed at 00 / 06 / 12 / 18 UTC = 05 / 11 / 17 / 23 PKT per month, read from Google's WeatherBench 2
  copy, no account; sources.lock `era5_wind`), loaded only when a reading asks for it. Gives where the wind usually comes
  from, its steadiness (|mean vector| / mean speed: under 0.3 "variable", nothing decided; from 0.6 "steady"; E) and a
  day / night turn of 90° or more (E). Annex A keeps WorldClim's mean speed for the limits and adds the direction (NBC
  rows: where smoke and agents drift, IBB p 109, OoW Vol II p 93) plus a Wind line in each Wx tile; each LZ is read for
  landing and taking off into the wind (FM 3-21.38, T, page unverified: run in from the downwind sector, leave by the
  upwind one, on its approaches clear by 10 : 1; light under 3 kt any clear approach, E); each DZ names the drift and the
  release side (E, no drift distance); proforma g gives each avenue's heading against the wind (behind it, into it,
  across it; the user signs it). A normal, not a forecast: valley winds narrower than 28 km are not in it, no gusts.
  Added to the live bundle in place by `tools/terrain-pipeline/scripts/add_wind_to_bundle.py` (no rebuild);
  `fetch_era5_wind.py` + `wind.py` (Makefile `era5wind`, `wind`) keep it in a full build.
- **Doctrine review applied** (24 Nov 2026, `Doctrine_Review.md` Ground Guide R1-R64; `node tools/ipb-test/review.mjs` 27
  checks, decision.mjs 39, template.mjs 33; every new ref found on its page by `tools/doctrine-refs/verify.py --write`,
  IpbDoctrine / OcokaDoctrine now read IBB from the Literature copy, printed + 17). Decision tab: men on foot in mountains
  (ground within 5 km rising 400 m, `_ipbMountain`) move at MW p 81's 3 km/h by day, 0.5 by night, and pay the descent
  (30-60 min per 600 m) as well as the climb everywhere; the En FUP on each approach onto the Obj is an NAI and a TAI
  (OoW Vol I p 51); reading the En defence (X: your options) adds the Indian reserves ladder (Bn 1 h, Bde 2-4 h, Div 4-6 h,
  Corps 12-16 h after the decision: IDD p 5) as a tile and a note; the counter-attack DP names the cues of the En main
  effort (OoW Vol I p 54); counter-attack minutes cited to IBB p 306. Templates: the Indian Bde defence by IDD pp 2-5
  (BOPs and a screen ahead of the obstacle, two Bns on it 5 km apart, a depth Bn 1.5 km behind, the Bde reserve 2-4 h; the
  same 33 / 50 / 17 as Fig 6, placed as IDD has it), a security-zone phase, the strike bridgehead 8 km wide by 6 deep as
  PlanDoctrine (own OoW II p 50 size taken for the En: E) with a second break-out from Br H 2 (DW p 12), new `def-desert`
  (nodal points, DW pp 14-18; picked when half the ground round is desert, `desertTest`) and `def-mtn` (MW p 84), an
  infiltration group in `mtn-attk`. Air: firm desert flats rank higher for LZs (DW p 66), the En heliborne landing named
  with its size and own counter-measures (OoW Vol I p 62, IBB pp 126, 343-344), the wrong MW p 256 helipad cite dropped.
  Coding: wet snow slides on 15-20 degrees noted (MW p 282), the Rann's salt lakes NO-GO for tracks all year (MIB p 262,
  data), dunes and sand named (DW p 54). Night sights: image intensifiers nil on a haze or fog day, thermal unchanged in
  haze (IBB pp 10-13); IBB App 4's devices marked the En's (Indian), own GP/NVB-4A without a range. Speeds: MW's mountain
  foot rule (about 1.2 km/h up a 20 % climb), no after-rain slowing on desert, sand and dunes (MIB p 261), tracked slope
  factors refitted to the M113's 60 % (MIB p 323), MW's mule loads and days. Symbols.json: 81 mm minimum 550 m (IBB p 57),
  the AD missile triple one weapon (Anza Mk-1, IBB p 82). Bundle rules (rules.yaml and the live rules.json, no re-tiling):
  the MIB symbol judged tracked, salt-pan ground cover (DW p 8), the dune / sand reasons cited; dunes kept NO-GO for wheels
  (safety first, said why). Kept on purpose: the AVLB 18 m as the water threshold (a 24 m ditch is doctrine from IBB p 331,
  the stricter 18 m kept), dune ground concealment at 2 (DW p 8 says considerable). Data only (not read by an engine yet):
  desert mist 50-100 m (MIB p 261), desert and mountain observation rows, snow and ice thicknesses (MW pp 68-74), typical
  canal bridge classes (IBB p 330); the AOR names demolition approval (OoW I p 43), headworks to deny and the Thar lines of
  defence (DW p 4) as text, not as map features. Blocked: R64 (SO's Hbk Sec 12 FLOT / bomb line pages missing).

Cost: 50-350 ms per area (one eye or none: about 120 ms; the Threat marker as an eye with a Bde area: 355 ms), with the
fire, once per area or Posn change; nothing while F is off. Checks: `node tools/ipb-test/air.mjs` (29: an LZ on a plain,
its size, the way to it, no eyes, a DZ, a ridge that hides the flight, a mast avoided, a canal followed, a power line
counted, LZ on a terrace in a 10° slope, slope cautions and ranking, 10 : 1 in a clearing (500 m passes, 240 m only a single
point, 150 m none), mountains 4°, an existing helipad first, the OP over an enemy LZ, AD seen length and shots, AD only on
the defender's side, a bottom shot below a ridge, in view / hidden behind a hill, a Bde area in time, alternatives).
Verified in the app: Phillora (defence and own attack, 2D and 3D: three air avenues along the Degh Nala, five LZs, three
DZs, four AD sites on own side), Muzaffarabad (valleys 47-67 %, bottom shots, single landing points with the 4° rule), tab 4
both pages, rail line 4, Create on Map (3 routes, 5 LZ, 3 DZ, 4 SHORAD zones, 4 OPs; one undo), F off clears it.

**IPB situation templates** (`extended.ipb.template`, `auto`; added 2026-11-14, Phase 7 of `IPB_Plan.md` §6.7; book s3 para 2
pp 22-23, 32). A doctrinal template (the enemy's deployment without terrain or weather) laid along the avenues of the area
read and checked on the ground: "the possible absurdities of tanks in swamps and artillery on hilltops ... do not adjust
known positions" (p 23). Pure engine `GroundGuideIpbTemplate.ts` (`layTemplate`, `pickTemplate`), tab 5 page 2
`GroundGuideIpbTemplateView.ts`, drawn in the avenues' layer. Library `MS/Data/IpbTemplates.json` (figures only, with
pages; a handling note: KYE-2019 is SECRET):

| Template | Fits (Auto) | Elements | Sources |
| --- | --- | --- | --- |
| `idp-bde` IDP op, Bde CC | Defence, Bde HQ | Obj 1 the position, Obj 2 the depth, FUP 1.1 km short (IBB p 203), two assault Bn gps 600 m either side, armour regt gp 3 km back, Sp Attk Bn gp on Apch 2, follow-up Bn gp 4.5 km, assy area 7 km (IBB p 173: 1-5 mi), Fd Regt 9 km and 2 km off the axis, the crossing site | KYE p 69, p 216; IBB pp 173, 203; OoW II s6 |
| `dsf-div` DSF op, Div-size BG | Defence, Div HQ | Bde CCs on Apch 1 and 2, Armd Bde, reserve Bde CC, two assy areas, Div Arty, objectives, crossing | KYE pp 68, 74, 216 |
| `strike-bh` Strike Corps bridgehead | named only | Br H 1 and 2 at the first crossing of Apch 1 and 2 (6 x 8 km boxes, NO-GO share said), RAPID and Inf Div 4 km short, Armd Div 20 km short | OoW II s14; DW pp 10-13; KYE pp 91-92; Fig 7 (unconfirmed) |
| `mtn-attk` Mtn Div attack | Defence, ground within 5 km rising 400 m or more | Bde on the main axis, Bde outflanking on Apch 2, Mtn Arty | KYE p 217; MW pp 79-84 |
| `def-bde` Inf Bde defence on an obstacle | Own attack, Bde HQ | two forward Coy localities on the FDL (the first crossing of the leading own avenue beyond the spot, else the Threat marker, else a third of the way out), main def Bn 4 km beyond, depth Bn 7 km, C Pen / C Attk armour 9 km, Fd Regt 11 km | Fig 6 (unconfirmed); KYE pp 216-217, 361 |
| `def-div` Inf Div / RAPID(D) defence | Own attack, Div HQ | forward Bdes on Apch 1 and 2, depth Bde 10 km, armour reserve 15 km, Div Arty 18 km | KYE pp 216-217; Fig 6 (unconfirmed) |

- **Judging**: armour and mech on the IPB coding for that mover, dismounted on the dismounted coding (each worked out once
  per area for the template's movers), guns on the mech coding and never high on a hill (in the upper 40 % of ground that
  rises 30 m or more within 1 km, E). More than a quarter of the footprint NO-GO: moved to the nearest usable ground within
  3 km (rings outward). An enemy land unit already on the map within 1.5 km takes the place of an element of its kind
  (armour for tanks, mech or armour for mech, inf or mech for inf, guns for guns) and is never moved. Outside the area read:
  placed, not judged. Objectives and crossings fixed. A missing Apch 2: placed beside Apch 1, said so; no avenue at all:
  laid along the threat's direction, said so.
- **Tab 5 page 2**: *Situation Template* (the area, avenues, doctrine's place as a hollow ring, the ground's as the enemy's
  diamond with A / M / I / G, a dashed line between, objectives, assy areas, FUP, bridgeheads), *Template Check* (each
  element: fixed / ok / moved / known / outside / no Gr / no place, with why; hover for its basis and source), *Template
  Phases* (Indian offensive: mobilisation from M (KYE pp 342-343), Pivot Corps DSF / IDP and Proactive Ops 8-12 IBGs, SZ
  24-48 h, two lodgements and an 8 x 6 km bridgehead in one night, break-out at first light, advance 24-30 / 25 / 8-10 km a
  day, 72 h self-contained, 7-10 days; Indian defence: mobilisation, aggressive domination, hold, reserves 4-6 h), *Templates*
  (Auto, each template, Off; kept in the settings), *Create on Map*. Rail line 5 gets a row *Tpl <name>: n moved*. Copy as
  Text: in *5 Decision*.
- **Map** (`ipb.mapTemplate`): the elements as the enemy's diamonds ringed amber when moved, blue when known, a dashed line
  from doctrine's place; objectives and assy areas as dashed rings, the FUP as a line square to the avenue, bridgehead boxes;
  labels for objectives and moved / known elements (all with labels `all`).
- **Create on Map** (`guide.createIpbOverlay('template')`, Test panel *Create IPB Template on Map*): hostile Obj Areas
  (25151700), FUP (25140302) square to the avenue, Assy Areas (25150200), Bridgehead Lines (25141400) round the boxes, units as
  their symbols with the echelon (Inf 10121100, MIB 10121102, Armr 10120500, Fd Arty 10130301); one undo step, made again
  replaces.
- **Unconfirmed**: the Fig 6 and Fig 7 readings (figure images, no text layer) are marked `confirmed: false` in the library
  and said in the Templates tile until the user confirms them. Templates are rough approximations, not fact (p 32).

Checks: `node tools/ipb-test/template.mjs` (33 since the doctrine review; 27 at first: doctrinal places on open ground, the FUP distance, the assault Bn gps either
side, the Sp Attk on Apch 2, fixed objectives, no crossing, tanks out of a swamp to GO with the inf left where it is, guns
off a hill, a known symbol kept and only for its kind, a missing Apch 2, the crossing site, a 6 x 8 km bridgehead with its
NO-GO share, the break-out force outside the area, a defence template beyond the FDL, the Auto picks, unconfirmed flags,
sources, time). Verified in the app: Phillora (all fit), Lahore (the armour regt moved 1.8 km NW off 63 % NO-GO built-up
ground; tab 5 page 2 in 3D; Create on Map 10 symbols in 2D, one undo), Muzaffarabad (the Mtn Div template, the guns moved
750 m off 96 % NO-GO slopes).

**Copy as Text** (`extendedText()` in `GroundGuideExtendedView.ts`). With the Extended View on, the Detail's Copy as Text
gives the GROTBC brief, then the Extended View's lines for orders: the head (position and height, month and light, the
GROTBC verdict, the threat and how far off it is when it is a place, the weapon with the kind of figure behind its range:
doctrine, catalogue, typical, estimate; the target, the eye, the frontage); **1 Obsn & Fd of Fire** (country, view, the
three seen figures, what overlooks the position, grade and what holds it down, clear distance, seen / dead / screened,
the seen share by range band, the two tests, the night and the night sight, the month's visibility); **Threat's View**
and **Better Posn** when there are any (the latter with the warning that cover there is not compared); **Obs Toward the
Threat**; **Concealment in Crops**; **2 Key Gr** (the highest ground, every candidate in rank order with why);
**3 Approaches** (every approach with every chokepoint and its distance from the position, then the straight ways out).
`await guide.extendedText(point, { sidc, profile, radiusKm, threatDeg, frontageM })` returns the same lines to a host for
any point (works with F off too), with the approaches, the threat's view and the better position worked out
(`frontageM` 100 m when not given).

**In the Gr Scope rail** (V; `GroundGuideScopeOcoka.ts` turns the products into the rail's frame, `GroundGuideScope.ts`
draws them, `extScopeText()` gives the words). With the Extended View on, the rail reads the same spot as before (the
symbol being placed, else the selected symbol, the one just placed, the map centre), so **a symbol already on the map
gets its fan, its dead ground and the approaches to it without being placed again**: select it. What changes on the rail:

- **The bar keeps the GROTBC verdict** (colour and title): an Extended View reading is never a GO / NO-GO.
- **Under it** a third line: the *Ext View* tag, the threat (`Threat NE 67° (marker) · 90° arc`) and the weapon with its range.
- **The answer**: the fields of fire for the weapon in their grade's colour (`Fd of Fire Poor · clear 191 m`; the country
  and the view when the weapon needs an observer), then the better position (`Better Posn 240 m N: Fd of Fire Marginal`,
  with **J** while placing a point), then whether the threat is likely to see the spot.
- **The map** holds the weapon's fan: a spot with no echelon gets the closest level that still holds the range (300 m
  small arms: the Pl's 720 m map; a tank's 2 km: the Bn's 3.6 km), an echelon keeps its own level, widened if the fan
  needs it. The going is not coloured (that is T's): plain ground with NO-GO in blue-grey. On it the fan with dead (red)
  and screened (amber) ground, the lines of sight to the ITG candidates, the threat's view in violet and its line to
  the spot, the approaches (the second dashed) with a diamond at each chokepoint, the better position as a green ring,
  and the threat as a yellow marker, or a yellow pointer at the edge with its distance when it is off the map. The
  frontage, the rings and the clear ground are drawn as in GROTBC.
- **The legend** has five lines, each its layer's switch (remembered apart from the GROTBC switches), badged with the key
  that opens the matching Detail tab: **1** seen / dead / screened shares of the weapon's range and the country (the
  fan); **C** the cover letter's two fields and the month's crops (trees and built-up ground on the map); **O** the
  nearest NO-GO toward the threat and whether it is covered by fire (NO-GO ground and water); **2** the lead Key Gr and
  the highest ground (hills, ITG diamonds, ridgelines, the lines of sight); **3** the approach's length and where it
  narrows for the frontage (approaches, chokepoints, the threat and its view, the main roads drawn thin).
- For a spot that is not being placed the fan and the threat's view are worked out at once and the approaches a quarter
  of a second after the spot has come to rest (the map centre moves with every pan). The map centre is not a position:
  no better position is offered for it. A redraw of the rail costs about 13 to 21 ms with the Extended View against 17
  to 20 ms without.

**Cost** (measured 2026-11-10 and 11): the reading takes about 1.5 ms per mouse move; in the app a move costs about 5 to 6 ms
with the Extended View against 4 ms without (card redraw included). The fan, lines and threat's view cost about 6 ms a
draw (7 ms at the 90th percentile), the approaches and better position about 18 ms once per rest (threat 6 km off, card
redraw included). The viewshed picture (6 to 8 ms) is only traced while the Detail shows tab 1. A reading is kept per 30 m
cell. With the Extended View off none of it runs.

**API.** `guide.extended`, `guide.extendedKept`, `guide.setExtended(on, { keep })`, `guide.toggleExtended()`, `guide.setThreat({ threat, bearingDeg, at,
sectorDeg })`, `guide.turnThreat(deg)`, `await guide.extendedAround(pointOrLngLat, { sidc, profile, radiusKm, threatDeg,
picture, map, frontageM })` → `GroundGuideOcoka | null` (waits for the tiles; `map: true` adds `sight` and `plan`, the map
products as Web Mercator geometry, for a host that draws them itself), `await guide.extendedText(point, opts)` → the
Extended View's lines, `guide.takeBetter()` (J), `guide.setRangeLookup(fn)` for a host with its own catalogue. Events
`ground-guide-extended` `{ on, kept, why }` (why: `key`, `symbol`, `cancel`, `placed`, `guide`) and `ground-guide-better` `{ at, distanceM, compass, grade, from }`; `v.extended` (on /
off; null without its keys) and `v.ext` (the reading, with `sight` / `plan` once worked out) on a live verdict. Settings:
`groundGuide.extended.*` (Ctrl+K group *Extended View (F)*). Test panel: Ground Guide → Extended View (F) → *Turn on / off*,
*Log Ext View at centre*.

The data behind it:

- **`Rng` in `MS/Data/Symbols.json`** (90 entries: small arms, MGs, grenade launchers, AD guns and missiles, anti-tank guns,
  recoilless rifles, howitzers, mortars, rocket launchers, anti-tank rockets and missiles, tanks, APC, infantry / armour /
  anti-tank / artillery / mortar / AD units, sensor radar). Read it with `SymbolMetadataService.getByKey(key)?.Rng`.
  `dir`, `at`, `ind`, `ad` are `[min, eff, max]` metres (direct fire vs troops, vs armour, indirect, vs aircraft); `nv` is the
  weapon's night-sight range `{ moon, star, ti }`, `nvObs` the crew's best night observation range, `obs` a sensor's reach.
  `eff` is the figure to plan own fire on, `max` what to assume can reach you. `b` is the basis of the weakest figure:
  **D** read from a pamphlet in `Material/` (IC, IBB), **C** from `WeaponEqptV3.json`, **T** a typical public figure,
  **E** my estimate; `s` says where each figure comes from. T and E are for the planner to correct, they are not doctrine.
- **`MS/Data/OcokaDoctrine.json`**: everything that is not one symbol's own range: the pamphlets' ground-appreciation headings
  (fire position, observation, cover from fire, cover from view, cover from NVDs and surveillance radars, obstacles,
  approaches), field-of-fire minima (100 / 200 m, 270-500 m desirable), country classes by field of fire (close 400-500 m, very
  close 100-200 m), night-vision ranges, stand-offs, frontages and depths, canal / ditch / anti-tank ditch dimensions,
  reverse slope, surface blockers, a crop calendar (a proposal), threat sets, the threat-axis option and 19 judgement rules.
  The D figures come from Pakistan Army pamphlets: the file carries a handling note, keep it under the same terms.
- **Not in the bundle:** Ditch Cum Bund lines and anti-tank ditches (the NCGDB feed has only the bund class), enemy-placed
  obstacles, and the enemy's direction. The Extended View reads obstacle symbols from the map and the planner sets the threat axis.
- **Visibility grid** (`visibility/visibility.json` + `.bin` in the bundle, manifest `grotbc.visibility`, source `gsod`):
  NOAA NCEI Global Summary of the Day, 2016-2025 (2025 stops on 24 Aug), 174 stations, on the climate grid (5 arc-minutes,
  `int16`, 49 layers). Per month `vis_mean_NN` (0.1 km, capped at 16 km), `lt2km_NN` (% of days under 2 km), `haze_NN` (% of
  days with a view of 3 km or less and no fog / rain / snow / hail / thunder flag: a proxy that also catches dust and smoke),
  `fog_NN` (% of days with the fog flag), plus `dist` (km to the nearest usable station, read it: over 100 km is a guess,
  and Gilgit-Baltistan and the far south-west of Balochistan are over 150 km). GSOD gives a daily mean view, so short fog
  episodes are understated. Daylight and moonlight are calculated, not stored. **Licence:** NCEI allows non-commercial use
  and says that for non-U.S. locations the data or any derived product shall not be provided to other users or used for
  the re-export of commercial services: keep this layer inside the already restricted bundle, and leave it out of a bundle
  that goes to another party (`package.py --visibility <missing folder>`, or delete `work/visibility`). Rebuild, from
  `tools/terrain-pipeline`: `scripts/fetch_gsod.py --years 2016-2025 --workers 3`, then `scripts/visibility.py`, then
  `scripts/add_visibility_to_bundle.py --bundle ../../MS/Data/terrain-bundle --backup work/backup/manifest_20261110.json`.
- **Test program** (`tools/ocoka-test/`, see its README): runs the library's own engine (`GroundGuideOcoka.ts`) in Node, with
  33 checks (`node tools/ocoka-test/run.mjs`): synthetic cases with a known answer, sun and moon, nine real sites, cost, and
  an independent line-of-sight check (99.3 % agreement); plus an interactive page.
- **Ranges that differ from the doctrine** in `WeaponEqptV3.json` (left unchanged): G-3 274 m (doctrine 300 m effective,
  400-500 m confident), 106 mm RR 1300-1400 m (2000 m direct, 7600 m indirect), GLHMG 600 m (800 m on emplacements, 1750 m on
  troops), RPG-7 500 m (180-275 m to destroy a tank), 81 mm mortar 4100-4200 m (4550 m), 120 mm mortar 6747 m (5700 m POF,
  6602 m Brandt), 105 mm how 11000 m (11274 m), 130 mm gun 27150 m (27478 m).

### Gr Scope AOR scale (Shift+V)

User, 2026-11-11 (from the mockup `ground-guide-aor-options.html`, "add all with the user able to switch it on the fly").
**Shift+V** switches the Gr Scope rail between **Spot** (the rail above: the ground round one symbol) and **AOR**: the area
of ops read as the *Gr and Weather* factor of a defence appreciation, in the headings of `Material/AprDf.pdf` and the
marking of `Material/Vs72.docx`. It is a plan to check on the ground, never a fact: what the bundle cannot know is left
blank (`____`) or listed under Confirm on Gr.

**What it reads.**
- **The MITG:** a VG (Vital Gr, `designateGround(..., 'MITG')`) symbol on the map, else the selected or placed symbol, else
  the map centre (snapped to 250 m). `guide.setAorAnchor(point | null)` overrides it.
- **The threat:** the Extended View's threat. A place (the threat marker, which also shows in the AOR scale), else a bearing, else the
  unit's front.
- **The outline** (`aor.source`):
  - `boundaries`: the nearest Boundary symbol (2525D set 25, entity 110100) on each side of the MITG, cut to the echelon's
    depth.
  - `box`: a box dragged on the map (Draw in the rail, `guide.drawAorBox()`). The drag does not pan; Esc cancels.
  - `echelon`: a frame facing the threat: Coy 2 x 4 km, Bn 7 x 12 km, Bde 14 x 18 km forward of the MITG (a proposal).

  A missing box or pair of bdys falls back to the frame, and the rail says so.

**What it gives** (`GroundGuideAor.ts`, pure):
- **Three approaches** (Lt, Cen, Rt as the defender faces the threat), from starts forward of the AOR (`aor.leadKm`, or
  round the threat's place) to the MITG.
  - The search is the Extended View's own: NO-GO is never crossed, SLOW-GO is dearer, and ground narrower than the threat's
    corridor is dearer still. The corridor is two echelons up (`aor.corridorM`; 0 gives Coy 1 km, Bn 2 km, Bde 4 km).
  - It runs on the finest class tiles at 1 to 4 pixels a cell. A cell takes its highest-rank class, so a canal stays a line
    and a bridge stays a gap in it.
  - Each approach gets: where it crosses the border (`boundaries.geojson`: WB, LOC, international) and what it is near
    there; the places it passes through; the water it crosses, with the nearest bridge; the roads along it; and the BUA
    and tree share of a 1 km band.
  - Its capacity is the gap across it between NO-GO areas big enough to matter (a quarter of the corridor, squared).
    Canals and streams are crossings, not narrowings.
  - Rank: shortest past the border and least friction first.
- **Lines of def:**
  - W, X and Y are cuts square to the axis where a BUA is astride each approach. They are scored on a water line or ridge
    across two approaches, a metalled lateral, and a forward bonus.
  - Z is the cut through the MITG.
  - Roles: FDLs on the first line with a BUA or obstacle on every approach, a screen in front, depth 2 km or more behind,
    and the strong point on Z.
  - The FDLs' frontage between the bdys is tested against IBB's Bn three coys up (6.5 km; Coy 2 km, Bde 12 km). In the
    echelon frame the rail says the frame sets it.
- **MITG:** the road through it, and the MSR within 1.5 km.
- **Demolition:** bridges within 1 km of where an approach crosses water. None carries a load class in this bundle.
- **Laterals:** metalled roads of class 30 and up that touch two approaches.
- **Going:** GO / SLOW-GO / NO-GO shares in the AOR, NO-GO areas in it and beyond it, and the country (Canal plains, Plains,
  Riverine, Desert, Mountains, Built-up), from the class shares (`aorCountry`). Slope classes (sloping 7-15°, moderate,
  steep, escarpment) over 15 % make Mountains only where the ground within 5 km of the MITG also rises 400 m or more
  (IpbTemplates `mountainTest`, E, the same test as the IPB templates, the gun / admin finders and the Plan Builder;
  `reliefM` read from the bundle's elevation two zooms below the finest, `_aorRelief`). On lower ground the slopes are
  dune faces (dunes 50-300 ft, a vertical slip face: DW pp 2-3) or broken ground and the other classes decide (28 Nov
  2026: the Thar round Mithi read Mountains, its ground rising 73 m, and Islamkot at 72 m; the Karoonjhar hills at
  Nagarparkar, 307 m, read Plains). Without elevation the classes alone decide, as before. The reading carries `reliefM`; the Aprc's Gen Description prints it.
  `node tools/ipb-test/desert.mjs` G4.

**The rail.** Every option of the mockup is kept. They switch on the fly from the rail's foot, and also from the settings,
Ctrl+K and the API.
- **A Deductions:** six lines under the map (Going, Apchs, Lines, MITG, Dml, MSR), each line its layer's switch.
- **B Sand model:** a 397 x 520 map with names and roles on it, and three lines.
- **C Appreciation:** a small map and AprDf's tables.
- **Trace or Dark.** Trace is Vs72's marking on a talc colour: NO-GO crisscross, SLOW-GO parallel lines, green natural,
  black artificial.
- **N↑ or T↑:** north up (turns with the view) or threat up (as a sand model faces the enemy).

The mode line switches the source (Bdys / Box / Ech, with Draw for the box). Lines are cut at the bdys and lettered front to
rear. The reading is worked out once per AOR, 260 ms after the map rests. At Phillora a Bn AOR takes about 0.45 s: cells
77 ms, approaches 300 ms, lines 26 ms (`reading.msParts`).

**D** (with the AOR scale shown) opens the approach sheets beside the rail (`GroundGuideAorSheet.ts`):
- one tab per approach, under AprDf's twelve sub-heads (Obsn points to the Extended View, F then 1);
- ITGs & Ded: the MITG, the ITGs on the FDLs and depth, the priority of approaches and of combinations, the lines with their
  roles, DP 1, the frontage and the prelim dml;
- Confirm.

**Copy as Text** gives the paragraph in AprDf's numbering: 6 Apchs, 7 ITGs, 8 Obs, 11 Deductions. The GROTBC letters still
open the Ground Detail, and Esc closes the sheets first.

**API.**
- `guide.scopeScale`, `setScopeScale('spot' | 'aor')`, `setAor(patch)`, `setAorAnchor(point | null)`, `drawAorBox()`,
  `aorReading()`, `aorText()`.
- Event `ground-guide-aor` `{ reading }`. `ground-guide-scope` carries `scale`.

**Settings** (`groundGuide.aor`):
- `keys`, `scale`;
- `layout` (`deductions` | `model` | `appreciation`), `style` (`trace` | `dark`), `orient` (`north` | `threat`);
- `source` (`echelon` | `boundaries` | `box`), `box` ([w, s, e, n]), `echelon` (`auto` | `coy` | `bn` | `bde`);
- `leadKm`, `corridorM`, `profile` (the threat's mover, `tracked`).

The layer switches are kept in the rail's own store (`ms-gg-scope`).

**Checked at Phillora** (Vs72's own ground), with the threat placed near Arnia and the Bn frame:
- the Cen approach starts at Arnia;
- the Lt approach runs through Khokhar, Budhe and Saidanwali to Phillaurah;
- bias Lt;
- MSR Sialkot – Nainkot 70A1, 0.9 km off; the road through the MITG is Chawinda – Sabaz Pir 30A1;
- none of the 47 bridges in the AOR has a class.

**Open:**
- DCB is not in the bundle (Vs72's lines W and X follow it).
- The frame sizes and corridor widths are proposals.
- Not checked in 3D with a rotated view, or against a second exercise.

### When the terrain data is unavailable

`guide.status` is `{ state, error, retryInMs }` with `state` one of `disabled`, `no-bundle-url`,
`loading`, `ready`, `failed`; `ground-guide-state-change` carries the same `error`. When a draw is armed
while there is no data, the guide shows a card once per cause ("Ground Guide paused": why, and
whether a retry is coming) instead of staying silent, and a "ready" card when the data arrives after
that. A load that failed for a reason that may pass (server unreachable, HTTP 5xx / 408 / 429) is
retried automatically after 4, 15 and 45 seconds; a 404, a non-JSON answer or an invalid bundle is not,
because asking again will not help. `guide.retry()` (Settings: *Retry loading*) tries again at once and
resets the schedule.

### Settings (`MS/Data/Settings.json`)

```json
"features": { "groundGuide": false },
"groundGuide": {
  "mode": "advise",
  "overlay": { "enabled": false, "profile": "auto", "opacity": 0.6 },
  "indicators": { "enabled": true },
  "footprint": { "enabled": true, "facing": "fixed", "bearingDeg": 0, "size": "mid", "outline": true, "spacing": true },
  "bundleUrl": "/terrain-bundle",
  "nearThresholdM": 250,
  "partialFraction": 0.2,
  "blockOn": ["in", "partial"],
  "allowOverride": true,
  "showBadge": true,
  "units": "metric",
  "snapKey": true,
  "profileKey": true,
  "logVerdicts": true,
  "cacheTiles": 512,
  "prefetchMarginTiles": 1,
  "maxSamples": 400,
  "useWorker": true,
  "itg": { "enabled": true, "radiusKm": 3, "max": 2, "minLevel": 1 },
  "card": { "cursor": "minimal", "briefKey": true, "...": "the A-H card sections, shown only with cursor: full" },
  "scope": { "enabled": true, "side": "right", "tab": true, "topPx": 54 }
}
```

`scope`: the Gr Scope rail. `enabled` (V shows and hides it; off: no rail, no V key), `side` (the edge of the map it
docks to), `tab` (the `V · Gr Scope` tab at that edge while it is hidden), `topPx` (room left free above it for the
host's toolbar; it also docks inside any `view.padding` the host sets). `aor`: the rail's AOR scale (Shift+V); see
"Gr Scope AOR scale" above.

`groundGuide.*` is read live: changing `bundleUrl` reloads the bundle, the rest applies on the next mouse move.

Every value is validated. One that is not valid for its setting (`"units": "yards"`, `"mode": "enforse"`,
a `blockOn` entry that is not a verdict, an `overlay.profile` the bundle does not have, a string where a
switch is expected) is ignored and the previous value stays; a number outside its range is moved into it.
`guide.setOptions(patch)` returns the list of these (`{ path, value, reason }`), and each distinct set
is written once to the Engine Log, so a typo in a settings file does not fail silently. An overlay profile
chosen before the bundle was known is checked when it loads and falls back to `auto` if it is not there.

Registered in the ⚙ Settings menu and the Ctrl+K palette as **Ground Guide**. **Ctrl+G** switches the guide on and off
from the keyboard (`SymbolEngine.toggleGroundGuide()`, the same as `features.groundGuide`, published on the settings bus so
every panel stays in step), with a toast at the foot of the screen that says the new state and whether the terrain data
is ready, loading or unavailable.

**Keys** while the guide is on (handled by the guide itself, listed in the harness's Show Shortcuts and the Legend tab):
**V** Gr Scope rail (any time) · **Shift+V** its Spot / AOR scale (in AOR, **D** the approach sheets) · **D** Ground Detail, **G R O T B C** its tabs, **K** its Legend, **Esc** closes it ·
**F** Extended View (with it on: **1-5** its tabs, **[ ]** turn the threat, **J** better Posn, **X** the en's / your options, **Y** where the Apchs end) ·
while drawing **S** Quick Fix, **P** change the mode, **H** shrink the cursor card to a chip, **Shift**-click to place
against an Enforce refusal.

---

## Terrain bundle format (v1)

A bundle is a folder. Everything is a static file; the host serves it like any
asset. Nothing in the bundle is executable.

```
terrain-bundle/
  manifest.json
  rules.json
  LICENSES.txt
  class/{z}/{x}/{y}.png
  dist_dismounted/{z}/{x}/{y}.png
  dist_wheeled/{z}/{x}/{y}.png
  dist_tracked/{z}/{x}/{y}.png
  dist_vessel/{z}/{x}/{y}.png
  dist_generic/{z}/{x}/{y}.png
```

### Tiles

- Scheme: **Web Mercator XYZ** (EPSG:3857 / wkid 102100), 256×256, origin top-left,
  the same `z/x/y` numbering as OSM/ArcGIS basemap tiles. `y` grows southward.
- Format: **PNG, 8-bit greyscale, opaque**, no `gAMA`, `sRGB`, `iCCP` or `tRNS` chunks
  (browsers would otherwise colour-manage the values). Palette or RGB PNGs are
  accepted as long as R carries the value and there is no alpha.
- A tile that does not exist means **no coverage** — the reader records it and never
  re-requests it in the session. That is an HTTP 404, **or any response that is not an
  image** (hosts with an SPA fallback, such as the Vite dev server, answer a missing
  file with `200 text/html`).
- Levels: `manifest.zoom.min` … `manifest.zoom.max`. The engine picks the level
  closest to the view's resolution, never finer than `max`.

**`class` layer** — value = terrain class code (table below). `255` = nodata.
Overviews use **nearest-neighbour** so codes stay valid.

**`dist_<profile>` layers** — value × `manifest.distScaleM` = metres from the pixel
centre to the nearest pixel that is **no-go for that profile**, computed on a
metric grid (true metres, not Web Mercator units). `0` = inside no-go,
`254` = ≥ cap (`254 × distScaleM`), `255` = nodata. Overviews use **MIN** so a coarse
pixel never claims to be farther from no-go than any fine pixel it covers.

### `manifest.json`

```json
{
  "format": "pams-terrain-bundle",
  "version": 1,
  "name": "Pakistan deployable terrain",
  "crs": "EPSG:3857",
  "tileSize": 256,
  "zoom": { "min": 8, "max": 12 },
  "bounds": [60.8, 23.6, 77.9, 37.1],
  "distScaleM": 10,
  "layers": { "class": "class", "dist": "dist_{profile}" },
  "profiles": ["dismounted", "wheeled", "tracked", "vessel", "generic"],
  "built": "2026-10-29T00:00:00Z",
  "pipelineVersion": "0.1.0",
  "rulesVersion": "2026.10",
  "sources": [
    { "id": "worldcover", "name": "ESA WorldCover 2021 v200", "licence": "CC-BY-4.0", "sha256": "…" }
  ]
}
```

`bounds` is `[west, south, east, north]` in WGS84 degrees (for the official bundle about
60.8, 23.7, 79.4, 37.1: it reaches 79.4°E because Jammu & Kashmir is included). An optional
`"boundary": { "source", "file", "note" }` names the boundary used and the drawable
`boundary.geojson`. The engine returns
`unknown` outside it without fetching.

### `rules.json`

```json
{
  "version": "2026.10",
  "classes": {
    "0":  { "name": "open_land",        "label": "Open land" },
    "1":  { "name": "tree_cover",       "label": "Tree cover" },
    "2":  { "name": "cropland",         "label": "Cropland" },
    "3":  { "name": "built_up",         "label": "Built-up area" },
    "4":  { "name": "water_permanent",  "label": "Permanent water" },
    "5":  { "name": "water_seasonal",   "label": "Seasonal water / flood zone" },
    "6":  { "name": "wetland",          "label": "Wetland / marsh" },
    "7":  { "name": "mangrove",         "label": "Mangrove" },
    "8":  { "name": "snow_ice",         "label": "Snow / ice / glacier" },
    "9":  { "name": "steep_slope",      "label": "Steep slope (>30°)" },
    "10": { "name": "moderate_slope",   "label": "Moderate slope (15–30°)" },
    "11": { "name": "restricted",       "label": "Restricted / protected area" },
    "12": { "name": "bare_desert",      "label": "Bare / desert" },
    "13": { "name": "sand",             "label": "Sand" },
    "14": { "name": "dunes",            "label": "Sand dunes" },
    "15": { "name": "rocky_ground",     "label": "Rocky ground / scree / stony waste" },
    "16": { "name": "salt_pan",         "label": "Salt pan" },
    "17": { "name": "dry_riverbed",     "label": "Dry riverbed / nullah" },
    "255": { "name": "nodata",          "label": "No data" }
  },
  "profiles": {
    "dismounted": { "label": "Dismounted Force", "nogo": [4, 8, 11],                   "caution": [5, 6, 7, 9, 14, 15, 16] },
    "wheeled":    { "label": "Wheeled Vehicle",  "nogo": [4, 5, 6, 7, 8, 9, 11, 14],   "caution": [1, 3, 10, 13, 15, 16, 17] },
    "tracked":    { "label": "Tracked Vehicle",  "nogo": [4, 6, 7, 8, 9, 11],          "caution": [3, 5, 10, 14, 15, 16] },
    "vessel":     { "label": "Surface Vessel",   "requires": [4],                      "caution": [5] },
    "generic":    { "label": "Gr Based",         "nogo": [4],                          "caution": [6, 7, 14] },
    "exempt":     { "label": "Not Terrain-Bound" }
  },
  "profileOverrides": {
    "symbolSets": { "10": "wheeled" },
    "entities":   { "10:1211": "dismounted" }
  }
}
```

- A profile with `requires` treats every class **not** in `requires` as no-go
  (vessels need water). Its `dist_` layer is the distance to the nearest non-water
  pixel, i.e. distance to shore.
- `why` (per profile) and `note` (per class) are optional: one sentence each, in the rule owner's
  words. `profiles.<p>.why` maps a class code to why that ground is no-go or difficult for that
  profile (`"tracked": { "why": { "6": "…" } }`); `classes.<code>.note` is the fallback when a
  profile has no `why` for it. The guide looks up the class that decides the verdict (for "close
  to no-go", the nearest no-go) and shows the sentence under the verdict in the badge, in the
  "Not placed" card and in the ground-guide-check panel (`GroundGuideVerdict.reason`,
  `GroundGuideAuditEntry.rule`). It never writes any text of its own, so a bundle without them just has
  no reason line. `rules.yaml` takes `why:` under a profile and `classes.yaml` a `note:`;
  `scripts/profiles.py` copies both through. The synthetic dev bundle carries a few
  clearly-marked sample sentences so the line can be seen.
- `profileOverrides` is optional and overrides the defaults compiled into
  `MS/Engines/GroundGuide/GroundGuideProfiles.ts`. Keys: 2-digit 2525D symbol set,
  or `symbolSet:entityPrefix` matched against the 6-digit entity code.
- Class codes are **stable identifiers**: never renumber; append new ones. Classes 13–17
  (sand, dunes, rocky ground, salt pan, dry riverbed) exist only in **hybrid** bundles,
  where the NCGDB topographic geodatabase supplies terrain WorldCover cannot tell apart; an
  open-data bundle simply never contains them. The engine needs no change: it reads class
  names and profile rules from `rules.json`. Their no-go / caution entries are a starting
  proposal for the domain owner to correct.
- A hybrid bundle's `manifest.json` has `"hybrid": true` and `"restricted": true`, and its
  `LICENSES.txt` carries the data owner's restriction. See `tools/terrain-pipeline/README.md`
  ("Hybrid data") for what each source contributes and how it was assessed.

## Terrain bundle v2 (GROTBC)

Bundle v2 keeps the v1 format (`manifest.version` stays `1`, so the engine reads it with no change) and
adds `dataVersion: 2`, a `grotbc` block in the manifest, and more data, organised by the staff headings
**G**round, **R**elief, **O**bstacles, **T**actical features, **B**oundaries & built-up,
**C**over & concealment. The card that presents it by heading is the next piece of work:
[16 Ground Guide card: GROTBC handover](MS/Docs/16-ground-guide-grotbc-card.md) has the decisions, style guide and the full
data contract.

- **Classes 18–50** are appended (codes 0–17 unchanged): slope bands 3–7° and 7–15°, canals, distributaries,
  drains, irrigated cropland, embankments and bunds, cuttings, cliffs, railways, walled orchards, orchards,
  forest, graveyards, power line corridors, metalled roads by load class (60+, 50–59, below 50, not recorded),
  unmetalled roads, bridges by load class, railway and foot bridges, fords / ferries, perennial streams, dry
  nullahs, walls / fences and level crossings. Each class in `rules.json` carries `note` (shown under the
  verdict), `grotbc` (heading letters), `origin` (natural / man-made) and `kind`.
- **Crossings are gaps in the obstacles.** A road or railway over a river polygon, or at a true line
  intersection with a canal or stream, becomes the bridge of its load class; a road along a canal bank or beside
  a railway does not.
- **Fourteen modes:** the five v1 modes plus Gun Position (`gun`), Air Defence Site (`ad`), Helicopter Landing
  Site (`hls`), Signals / EW Site (`signals`), Amphibious (`amphibious`), Mountain / Pack Transport (`pack`),
  Over-Snow (`oversnow`), Road-Bound Wheeled (`roadbound`) and Rail-Bound (`rail`). The bundle's
  `profileOverrides` pick them from the SIDC: field artillery, missiles and mortars → Gun Position, air defence →
  Air Defence Site, signal and EW units → Signals / EW Site, amphibious → Amphibious, trains → Rail-Bound,
  tractor-trailers → Road-Bound Wheeled, helicopter landing sites and landing zones → Helicopter Landing Site.
- **Tankable** = load class 60 or more (carries Al-Khalid, T-80UD, T-80 and Al-Zarrar); 50–59 carries Al-Zarrar
  only. The numbers live in `rules.json grotbc.tanks` / `grotbc.tankable`.
- **Marginal band:** thin lines (`rules.json marginalIgnore`: distributaries, drains, walls, railways, bunds,
  crossings …) are NO-GO on the line itself but do not make the ground beside them Marginal; the
  nearest-NO-GO search ignores them too, so the class it names and the distance agree. Road- and rail-bound
  modes have no Marginal band (`marginal: false`).
- **Auxiliary layers** (`route`, `landform`, `cc`, `wet`, `elev_hi` / `elev_lo`), **features**
  (`features/10/{x}/{y}.json`: water sources by kind, crossings, helipads, airfields, stations, passes, posts,
  settlements, spot heights …, plus named roads, railways, canals and rivers), `admin.geojson`,
  `boundaries.geojson` and `sheets.json`. The engine does not read them yet.

### Default symbol-set → profile mapping (MS, overridable)

Order: the bundle's entity overrides (`rules.json profileOverrides.entities`, longest prefix first), then the
mobility amplifier (land equipment), then the built-in entity defaults, then the symbol-set overrides and defaults.
Until 6 Nov 2026 land-equipment tanks and APCs were judged as wheeled; the Speed block already used tracks for them.

| 2525D symbol set | profile |
|------------------|---------|
| 01 Air, 02 Air missile, 05 Space, 06 Space missile | exempt |
| 10 Land unit, 11 Land civilian | wheeled (entity overrides: infantry → dismounted, armour/mech → tracked) |
| 15 Land equipment | wheeled; tracked for APC (120103/04), tank (1202), ARV (1203), mine-clearing tank (130902) and dozer (1311); the SIDC's mobility amplifier (positions 9–10) when set: 31 / 32 / 34 wheeled, 33 tracked, 35 gun (towed), 36 rail, 37 pack, 41 / 42 over-snow, 51 vessel, 52 amphibious |
| 20 Land installation | generic |
| 25 Control measure | generic |
| 27 Dismounted individual | dismounted |
| 30 Sea surface, 36 Mine warfare | vessel |
| 35 Sea subsurface | vessel |
| 40 Activities, 50–54 SIGINT, 60 Cyberspace | exempt |

---

## Sampling rules

- **Point**: one sample at the point — or, for a land-unit echelon with a footprint (see
  "Echelon footprint"), the footprint rectangle / line / disc sampled as an area / line.
- **Polyline**: every vertex plus points along each segment every
  one tile pixel (Web Mercator units at the sampling zoom), capped at
  `maxSamples` (default 400) by widening the step.
- **Polygon**: ring vertices and edges as above, plus a grid over the bounding box
  filtered by point-in-polygon, same cap.
- Geometry in WGS84 (SceneView) is converted with `webMercatorUtils.lngLatToXY`;
  any other spatial reference yields `unknown`.
- Aggregation (first match wins): `fraction` = the IN share of the known samples, **area-weighted for an
  area** (`samplePointsWeighted`: the interior grid's equal cells weigh 1, the edge samples 0, so a stream on
  the edge no longer counts as much as the whole middle; edge samples still find NO-GO, and a share found on
  the edge alone reads "<1%"); a line's evenly spaced samples give length shares. An estimate from samples,
  not a measured area. Point: any IN → `in`. Multi-sample: `fraction ≥ 0.5` → `in`;
  `≥ partialFraction` → `partial`; any IN below that → `near` ("touches");
  any CAUTION → `caution`; min distance < `nearThresholdM` → `near`; else `ok`.
  All samples unknown → `unknown`.
- **Coverage** (review of 4 Dec 2026): a verdict carries `assessed` (share of samples with data) and, when some
  had none, `coverage` = { loading, outside (beyond the bounds or a tile the bundle lacks), nodata (no data in the
  tile, e.g. beyond the boundary the bundle is clipped to), partial }. Shares in the headline then say "of the Part
  Read". A shape with part of it outside the data or with no data there (`partial`) is never GO or suitable: a clear
  reading becomes `unknown` "Not Assessed in Full: 54% Read"; any other verdict names the share not assessed.
  Enforce mode refuses (Shift overrides) a shape still loading, part loading, or partly outside the data; a shape
  wholly outside the data is placed as before (the guide has nothing to say there). The stamp keeps `assessed`.
- **No rule for a profile**: `compileProfile` flags `noRule` (it used to return empty sets: every class passed).
  The verdict is `unknown` "No rule for … in the terrain data: not assessed", the overlay paints nothing for it,
  and loading a bundle whose manifest lists a profile rules.json has no rule for logs it in the Engine Log.
  `node tools/verdict-coverage-test/run.mjs` checks both (24 checks, with the Plan Builder's side).
- The sampling zoom follows the view resolution (clamped to the bundle's levels);
  in a view that cannot report one (3D without an extent) it uses the finest level.
  A feature narrower than a screen pixel at the current zoom is therefore only
  seen through the distance layer's MIN overviews (`distanceM` ≈ 0), as `near`.
- Measured on the synthetic bundle (tiles warm, including the nearest-terrain
  search): point 0.05 ms, 300-vertex 4 km area 0.24 ms per mouse move.

## Open decisions (rules, not code)

- Control measures (symbol set 25: boundaries, phase lines, areas) default to the
  `generic` profile (only permanent water is no-go), so a boundary along a river
  reads `near`/`partial`. If that is noise for planners, set
  `"symbolSets": {"25": "exempt"}` in `profileOverrides`.
- The echelon frontage / depth / intergap table is the one supplied by the domain owner; the
  Battalion intergap was written "100–1200 m" and is read as 1000–1200 m. Squad, team, regiment,
  division and above have no footprint yet. A footprint is centred on the symbol (the symbol is
  not taken to mark the front edge), and no per-symbol facing is stored, so orientation is the
  `footprint.facing` setting.
- Which classes are no-go versus caution for each mobility profile is the table in
  `rules.json` (`tools/terrain-pipeline/rules.yaml`); the defaults are a starting
  proposal for the domain owner to correct, not doctrine.

## Reproducing the data

See `tools/terrain-pipeline/README.md`. One command (`make bundle`) runs
fetch → grid → derive → grotbc → classify → profiles → tile → validate → package against
pinned source versions and `rules.yaml`; the emitted `manifest.json` records
every source hash so a bundle can be traced back to its inputs.
`node tools/terrain-synth.mjs` writes a small **synthetic** bundle (1,644 tiles,
about 2 MB, ~45 s) to `public/terrain-bundle/` (git-ignored) for development and
tests without real data. Its manifest carries `synthetic: true` and a
`landmarks.json` of known coordinates with their expected class. Never ship it.

`npm run dev` serves `/terrain-bundle` from the real bundle in `MS/Data/terrain-bundle`, **except** for any
file that also exists under `public/terrain-bundle/`: the synthetic bundle wins file by file, so while that
folder exists the harness shows synthetic data instead of the real data. **Delete `public/terrain-bundle/`
when you are done with the synthetic bundle.** (This is decided per request, so no restart is needed after
adding or deleting it.) Tile URLs carry the bundle's `built` stamp (`…/12/2877/1637.png?v=…`), so tiles the
browser cached for one bundle are not reused for another served from the same address.

In the harness: tick **Ground Guide** in the Settings panel (bundle URL
defaults to `/terrain-bundle`), then draw a symbol over the synthetic area around
69.35°E 30.35°N.


### Approach engines, review fixes (24 Nov 2026)

Ground (`GroundGuideIpbCorridors.ts`, `corridors.mjs` 55 checks): SLOW-GO's routing weight is the book's day ratio for the mover (GO over SLOW-GO km/h, IPB p 18: vehicles 1.5, foot 1.67; 3 without the rates; user, 24 Nov 2026); slope judged along each way's own heading from the elevation (`elev` arg; a cell coded for slope alone is passable, a climb at the SLOW-GO figure three times dearer, at NO-GO impassable, diagonal steps by their components; a `steep` narrows with `slopePct`); free width measured square to the way; strips one avenue wide (Bde 5, Div 4 on open ground); two ways through one narrows merge; the turning approach's bonus 15-30 by its cost ratio; the book's day time (`rates` arg, `hoursDay`) in the rank and reasons; the guide reads the enemy's mover off his symbols in the area (`_enemyMoverIn`). Air (`GroundGuideIpbAir.ts`, `air.mjs` 33 checks): terrain rise in the 10 : 1 approach test; existing sites favoured for own LZs only; the other side's AD symbols (`hisAd`, `Rng.ad`, `air.cost.ad` 3 E) a cost on the avenues, rings on the tab's picture, `adPct` per route.


### Objective and assault frontages by ground (24 Nov 2026)

The approaches' objective box takes its frontage x depth from the books by side, echelon and the ground at it (`GroundGuideFrontage.ts`; OcokaDoctrine `frontage.objective`, rows in `frontage.rows` with refs checked by verify.py; `tools/ipb-test/frontage.mjs` 36 checks). Ground: mountains (IpbTemplates mountainTest), an obstacle across half the front within 1.5 km, desert (desertTest), else plains. Own: Coy / Pl / Sec never extended (IBB S59 para 6 b p 326); Bn 3000-5000 m in the plains (IBB S53 para 4 c p 277), the extended two-up row 4500 m in the desert and mountains (DW pp 24, 56; MW pp 148, 150), 2750-4115 m on a canal or ditch (IBB Annex V pp 483-485, x = yards); Bde 10-12 km (OOW1), 8-10 km on a ditch cum bund (GSP p 119). En: IDD p 3 on the bund, IC s113 Foxland elsewhere; the own row stands in where none is printed and says so. The assault frontage by night (IBB S47 para 17 a p 248 own; IC s114 p 684 his) with the day rule (OOW2 s9 p 36; DW p 47; MW p 79) shows in tab 3 Read As and Copy as Text, never on map labels.
