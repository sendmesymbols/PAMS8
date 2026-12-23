# PAMS8 - Military Standard 2525D Symbol Drawing Library

## Project Overview

PAMS8 is a TypeScript library for drawing **MIL-STD-2525D** tactical symbols on maps,
built on the **ArcGIS Maps SDK for JavaScript** (the `@arcgis/core` ES-module package).
It draws unit/equipment & installation symbols, tactical point/line/area/freehand
graphics, and layers a large suite of analysis, measurement, decluttering, and editing
engines on top. It runs in both **2D (MapView)** and **3D (SceneView)**.

## Status (as of June 2026)

- **Active development** on `master`. Last tagged checkpoint: `6971f1c "Before Huge changes"`.
- The library has grown well beyond the original symbol-drawing core into a full
  tactical-planning toolkit: measurement, proximity, drawing cues, MGRS grid,
  declutter (cluster/ladder/disperse/label-placement), visualization overlays,
  ~13 analysis engines, save/load + GeoJSON + PowerPoint export, undo/redo,
  selection/alignment, clipboard, templates, deployment builder, and a
  Ctrl+K command palette with modular settings widgets.
- **~160 symbol classes** live in `MS/Symbols/` (1007 catalog entries in `Symbols.json`).
- PAMS8 is consumed as a **library by multiple host applications** — public APIs must
  stay headless, engines must be individually tear-down-able
  (`SymbolEngine.destroy()` / `removeGlobalEventListener()`), and document-level draw
  events are scoped to the emitting view's container.

## Key Dependencies

| Dependency | Version | Notes |
| --- | --- | --- |
| `@arcgis/core` | **5.0.19** | ArcGIS Maps SDK for JS, consumed as an ES module (not the CDN/AMD build). Assets copied to `public/assets` via the `copy-assets` script. |
| `pptxgenjs` | 4.0.1, bundled | PowerPoint (.pptx) briefing export — offline browser bundle at `MS/ThirdParty/PptxGenJS/pptxgen.bundle.js`, injected as a `<script>` tag on first export (NOT the npm ES module), exposed as `window.PptxGenJS`. |
| `milsymbol.js` | bundled | Legacy JS lib for UEI symbols — loaded via `<script>` tag in `index.html`, exposed as `window.MS` (NOT an ES module). **Customized fork of v0.5.6** ("Edited by Abdul Razak, Sep 2016") — do NOT swap in the stock npm/dist build; local changes would be lost and the modern API differs (`ms.Symbol` vs `MS.symbol`). |
| `fabric.js` 4.5.0 | CDN | Canvas overlay (`#fabricCanvas`) for certain freehand/overlay drawing. |
| `tween.js` | bundled | Animation easing (loaded via script tag). |
| TypeScript | ^5.2.2 | |
| Vite | ^5.2.0 | Build tool + dev server; `vite-plugin-dts` emits declarations. |

## Build Configuration

- **Entry point**: `MS/Engines/SymbolEngine.ts`
- **Output directory**: `dist/MS`
- **Dev server**: `npm run dev` (Vite, port 3000) — runs `predev` → `copy-assets` first.
- **Build**: `npm run build` → `vite build && tsc -p tsconfig.build.json`.
  - Note: shipping happens through Vite. `tsc` runs against `tsconfig.build.json`
    and has pre-existing errors; when verifying a change, filter `tsc` output to the
    files you touched rather than treating the whole baseline as broken.

## Architecture

### Library Structure (`MS/`)

```
MS/
├── Data/                       # JSON metadata & defaults
│   ├── Symbols.json            # Symbol metadata (Class, Name, SymGeoType, ...)
│   ├── Settings.json           # Default settings tree (features, measurement, declutter, ...)
│   ├── Templates.json / *V3.json # Symbol templates & catalogs
│   ├── Orbat/                  # Unit compositions from SO's Handbook 2019 (RESTD): own + en units, strength,
│   │                          #   children (who is under whom), weapons → weapons.json (printed ranges + planRangeM),
│   │                          #   symbol keys; `node tools/orbat-test/run.mjs` checks it
│   └── ...
├── Engines/                    # Core + feature engines (see below)
│   ├── SymbolEngine.ts         # Central mediator / public API surface
│   ├── Mapper.ts               # Maps Symbols.json "Class" names → implementations
│   ├── MeasurementEngine.ts
│   ├── ProximityEngine.ts
│   ├── DrawingCueEngine.ts
│   ├── MGRSEngine.ts
│   ├── AnnotationEngine.ts
│   ├── EditEngine.ts
│   ├── SelectionEngine.ts  / SelectionActionPanel.ts
│   ├── ClipboardEngine.ts  / UndoRedoManager.ts / TemplateEngine.ts
│   ├── KeyboardShortcutManager.ts
│   ├── *SettingsManifest.ts / *SettingsWidget.ts  # Modular settings (self-register w/ Ctrl+K)
│   ├── Declutter/              # ClusterEngine, LadderEngine, MarkerDisperser,
│   │                          #   LabelPlacer, DeclutterEngine, SpatialIndex, PriorityResolver
│   ├── Visualization/VisualizationEngine.ts
│   ├── Analysis/              # LOS, WEZ, Trajectory, Buffer, Corridor, Flight, Effect,
│   │                          #   DeadGroundMapper, RoadNetwork, Trafficability, KeyTerrain,
│   │                          #   OpRanker, PosDefScorer, Peaks
│   ├── OCOKA/Ocoka.ts
│   ├── MissionPlanner/MissionPlannerEngine.ts
│   ├── DeploymentBuilder/DeploymentBuilderEngine.ts
│   ├── ImportExport/          # SerializationEngine, IOEngine, Plan
│   ├── Morphix/MorphixEngine.ts   # In-place symbol editor + updateSymbol() patch API
│   ├── AnalysisEngineRegistry.ts
│   └── Cue/MagneticCompass.ts
├── Symbols/                    # ~124 symbol implementations (.ts, many w/ legacy .js)
│   ├── TacticalPoint.ts        # Tactical point symbols (dots, text, etc.)
│   ├── UEISymbol.ts            # Unit Equipment & Installation symbols
│   ├── FreehandArea.ts / FreehandArrow.ts / ...
│   └── [Block, Breach, Boundary, AssemblyArea, AxisOfAdvance, Ambush, ...]
├── ThirdParty/
│   ├── MilSymbols/             # milsymbol.js + .d.ts + UEITypes.ts
│   ├── PptxGenJS/              # pptxgen.bundle.js — offline PowerPoint export, script-tag loaded
│   ├── Tacticals/              # Tactical-graphics generator (SIDCFormatter, constants, ...)
│   ├── MGRS/                   # mgrs grid conversion lib
│   └── TweenJS/                # tween animation
├── Support/                    # Cross-cutting helpers
│   ├── Amplifier.ts            # Symbol amplifier/modifier data
│   ├── DrawEssentials.ts       # Drawing params/config (SIZE, ANGLE, opacity, ...)
│   ├── GeoTools.ts             # Geographic utilities + geodesic chokepoint
│   │                           #   (supportsGeodesic / metersToMapUnits /
│   │                           #    geodesicCircle / geodesicSector)
│   ├── SIDC.ts  / SIDC/SIDC.ts # SIDC parsing
│   ├── SettingsBus.ts          # Central settings event bus
│   ├── SettingsMenu.ts / SettingsWidget.ts / CommandPalette.ts  # ⚙ menu + Ctrl+K palette
│   ├── EngineLogger.ts         # Emits `engine-log` CustomEvents → Engine Log panel
│   ├── Echelons.ts / Shapes.ts / Shapes3D.ts / MinefieldTextureFill3D.ts / utils.ts
├── Managers/
│   ├── GraphicsLayerManager.ts # Per-view layer singleton (LAYER_NAMES, SYMBOL_LAYER_IDS)
│   ├── ContextMenuManager.ts   # Right-click menu
│   ├── ThemeManager.ts         # UI theming (Ops Dark, Night Vision, ...)
│   └── MenuIcons.ts
├── Cache/LRUCache.ts
└── PlotPoint.ts
```

### Symbol Categories

1. **Unit Equipment & Installation (UEI)** — rendered via `milsymbol.js` (`window.MS`).
2. **Tactical Point Symbols** — `TacticalPoint.ts` (dots, text, etc.).
3. **Area / Line / Freehand Symbols** — individual classes in `MS/Symbols/`.

## Key Engines & Managers

- **SymbolEngine** — central entry point / mediator. Owns initialization, view
  switching (2D↔3D), the public API surface (`window.symbolEngine`), and wires up
  all sub-engines. Sub-engines exposed as properties: `measurementEngine`,
  `proximityEngine`, `selectionEngine`, `editEngine`, `serializationEngine`,
  `contextMenuManager`, `layerManager`, etc.
- **MeasurementEngine** — live distance, slant range (3D), area, true/magnetic/grid
  azimuth, march-time ETA, and optional road-following ETA. Loaded dynamically when
  `features.measurementEngine` is set.
- **ProximityEngine** — snap indicators to nearest vertex/coordinate while drawing.
- **DrawingCueEngine** — rubber band, coordinate readout, angular guides/protractor,
  distance rings, nearby highlight, adaptive rings, magnetic compass overlays.
- **GroundGuide** (`Engines/GroundGuide/`) — optional, off by default
  (`features.groundGuide`). Live "deployable terrain?" advice while drawing
  (ok / near / caution / partial / in), driven by a static **terrain bundle**
  (PNG tiles + `rules.json`) the host serves; built offline by
  `tools/terrain-pipeline/` into `MS/Data/terrain-bundle/` (git-ignored, multi-GB; `npm run dev` serves it at
  `/terrain-bundle`). Hot path is synchronous typed-array reads (no I/O on
  mouse-move); advise mode only listens, enforce mode vetoes in `drawSymEnd`.
  Tile fetch/decode and overlay painting run in an inline Web Worker
  (`groundGuide.useWorker`, falls back to the main thread automatically).
  Land-unit echelons (section → brigade) are judged on their **footprint** (frontage × depth, centred on
  the symbol; `groundGuide.footprint.*`, facing = fixed bearing / worst-of-4 / circle) rather than the click
  point, with an advisory intergap check against same-echelon symbols already on the map
  (`GroundGuideFootprint.ts`, table overridable via rules.json `echelons`).
  Advice names the reason, distance, nearest terrain and direction; an optional
  map overlay (`groundGuide.overlay.*`) paints go / near / caution / no-go per profile,
  and indicator lines (`groundGuide.indicators.*`) join the symbol to the contested terrain.
  The terrain bundle is clipped to the **official Survey of Pakistan boundary** (all of Jammu &
  Kashmir on Pakistan's side, built from NCGDB by `make_boundary.py`); `groundGuide.overlay.boundary`
  draws the outline the bundle ships.
  The card also lists **Important Tactical Ground (ITG) candidates** (G in GROTBC, not a letter of its own) from the
  bundle's `features/` (`GroundGuideFeatures.ts`, `guide.groundCandidates()`); the bundle only proposes candidates,
  and `symbolEngine.designateGround(target, 'ITG' | 'MITG')` lets the user designate it as an ordinary symbol:
  Imp Gr ("IG", `MS/Symbols/ImpGr.ts`, catalog key `00000160`, a local non-2525D symbol) or Vital Gr ("VG").
  B also carries **people round the cursor** (`population.*`, `GroundGuidePopulation.ts` / `GroundGuidePopulationView.ts` /
  `GroundGuidePopulationLayer.ts`): WorldPop 2026 from the bundle's population grid, shown in any of ten card styles
  kept side by side for comparison (`ground-guide-population-options.html`), a civil flag per mode, a People map layer
  and a Ground Brief block; `guide.populationAround()` for hosts. Estimates, not a census.
  T in GROTBC is **Trafficability**: the going engine (`going.*`, `card.*`, `GroundGuideGoing.ts`) gives the going dry
  and after rain; `traffic.*` (`GroundGuideTrafficability.ts` / `GroundGuideTrafficView.ts`) adds the road line, legend
  season controls, an overlay and (opt-in) verdict that follow the season, and the soil rule — all kept as options to compare.
  T also gives **speed** (`speed.*`, `GroundGuideSpeed.ts` / `GroundGuideSpeedView.ts`): cross-country and road km/h for the
  symbol's mover, day / night, dry / after rain, from `MS/Data/MovementSpeeds.json` (a starting proposal: Pakistani infantry
  table for foot; Tobler on slopes for foot, a factor per slope band for vehicles); movers come from the SIDC mobility amplifier,
  else Symbols.json `Mover` (vehicles also carry `VehCat` A / B / C), else the profile; five card styles S1–S5, `guide.speedAround()`.
  C in GROTBC is **Cover, Camouflage & Concealment** (`cover.*`, `GroundGuideCover.ts` / `GroundGuideCoverView.ts`):
  cover from direct / indirect fire and concealment from ground / aerial observation at the point (class split
  `grotbc.coverSplit`, raised by river and canal banks, `cc` local density beside it), the nearest better cover and a
  rose, in seven card styles kept to compare (`ground-guide-cover-options.html`); `guide.coverAround()` for hosts.
  The **G / R / B / W sections** (`sections.*`, `GroundGuideSections.ts` / `GroundGuideSectionsView.ts`) show the layers
  the card used to skip: terrain type, relief, slope, landform, high ground, named areas and water (GeoNames included);
  the route here with the rules check for the mode (class not recorded = not tankable until checked) and road network
  density round it (`GroundGuideRoadDensity.ts`, `guide.roadDensityAround()`: km/km², all-weather share, ways out; seven card
  styles D1–D7 in `GroundGuideRoadDensityView.ts`, compared in `ground-guide-road-density-options.html`); buildings, huts,
  services, security; the month's weather. Compact on the card by default, in full in the Brief; `guide.sectionsAround()`.
  G also works out, in the browser from the bundle's 30 m elevation, the way the slope faces, how broken the surface is
  and the **military crest** (a real top-to-foot profile, drawn by G3), and reads NCGDB dune fields (Soil_Line /
  Soil_Point), ground symbols and the sheet's own notes (Annotation_: "Jeepable", "Brackish"); O adds OSM power lines,
  pipelines and walls and the recorded dam structure (kinds 167–181, 205–207; see `15-ground-guide.md`).
  **V** shows / hides the **Gr Scope** rail (`GroundGuideScope.ts` view, `GroundGuideScopeScene.ts` pure scene,
  `groundGuide.scope.*`): a side window docked at the map's edge, not tied to the mouse, whose map shows the ground round
  the symbol being placed (else the selected symbol, the one just placed, the map centre) with range rings, the frontage
  for the echelon, clear ground and the GROTBC layers from the bundle, thinned per echelon; its legend lines are the
  layer switches. `guide.showScope()`, `guide.setScopeTarget(graphic)`.
  **Shift+V** switches the rail to its **AOR scale** (`groundGuide.aor.*`; `GroundGuideAor.ts` pure engine,
  `GroundGuideScopeAor.ts` rail view, `GroundGuideAorSheet.ts` D sheets): the area of ops read as an appreciation's Gr and
  Weather (AprDf headings, Vs72 marking). It gives three approaches ranked (the Extended View's `findAvenue` on a class grid that keeps
  canals and bridges), lines of def W X Y and Z through the MITG with roles and the frontage test, the MITG, bridges to
  demolish, the MSR and laterals, and NO-GO / SLOW-GO only; its country (`aorCountry`) counts slope classes as Mountains
  only where the ground within 5 km of the MITG rises 400 m or more (`reliefM`, IpbTemplates mountainTest; lower slopes are
  dune faces, DW pp 2-3, or broken ground: the Thar round Mithi reads Desert, Islamkot and Nagarparkar Plains). The AOR comes from Bdy symbols, a dragged box or the echelon
  frame; the MITG is a VG symbol, else the selected symbol or the map centre. Layout A/B/C, Trace/Dark and North/Threat up
  switch on the fly from the rail's foot. `guide.setScopeScale()`, `setAor()`, `aorReading()`, `aorText()`; `setAorDenial('X' | null)` marks the line of denial the higher comd gave on the trace, the Lines row, the D sheet and Copy as Text (not kept in the settings; the Aprc passes its own). Mockup:
  `ground-guide-aor-options.html`.
  **F** turns the **Extended View** on and off (user, 2026-11-12; it replaced the separate OCOKA lens, and the name OCOKA is
  not shown any more). It is NOT kept in the settings: it starts off, F or turning the guide off clears it, and nothing in it
  is worked out while it is off. F lasts for the kind of symbol it was opened on (`extended.lasts: symbol`): arming a
  different kind or cancelling the draw closes it (`once` / `kept` also offered); Shift+F keeps it on for every symbol; it
  rests (reads nothing) while a line or area is drawn. On, it adds to GROTBC (`groundGuide.extended.*`; `GroundGuideExtendedView.ts` the cards,
  `GroundGuideOcoka.ts` the pure engine, `GroundGuideOcokaRead.ts`, `GroundGuideThreat.ts`): Detail tabs **1 Obsn & Fd of
  Fire**, **2 Key Gr** (ITG candidates ranked: strong, higher, on an approach, toward the threat, in view; a round Key Gr map,
  the lead as a card, a height ladder), **3 Approaches**, all before the Legend (off: a dashed F tab says what it adds); a
  tile on the threat's side in O and C; a short block on the cursor card and F / J on its foot; the threat marker (the unit's
  front by default or dragged on the map, never enemy symbols; [ ] turn it). Sight is a chance (30 m elevation plus building
  density, crops by month, trees, bunds), weapon ranges come from `Rng` in `Symbols.json`, figures and rules from
  `MS/Data/OcokaDoctrine.json` (pamphlet figures and marked proposals), the month's visibility from the bundle's NOAA grid;
  enforce mode stays on the GROTBC rule. While placing, it draws on the map (`GroundGuideOcokaMap.ts`, `extended.map*`): the
  fire fan with dead (red) and screened (amber) ground, lines of sight to the ITG candidates, the threat's own view when it is
  a place, the approaches with chokepoints for the frontage, and a better position nearby that **J** takes
  (`guide.takeBetter()`). The Gr Scope rail gets its Extended mode (`GroundGuideScopeOcoka.ts`; legend rows 1 C O 2 3). The H
  chip adds the fields of fire and the better position; the map overlay (`extended.overlay`) paints all the threat may see
  (violet) or the view from the position (light blue) instead of the going. Copy as Text adds its lines under the GROTBC brief
  (`guide.extendedText()` for hosts). `guide.setExtended()`, `toggleExtended()`, `extendedAround()` (`map: true` returns the
  geometry); `node tools/ocoka-test/run.mjs` runs the engine's 44 checks.
  The overlay's **`ipb`** choice (`extended.overlay: ipb`, `extended.ipb.*`; `IPB_Plan.md` Phase 1) codes GO / SLOW-GO / NO-GO
  by the C&SC IPB book's criteria only (slope uphill along the movement, relief per km, BUA width / bypass, water vs the AVLB
  span, vegetation, roads in close country, season rules), never filled from GROTBC: what the bundle cannot tell is "not
  assessed". Book's marking (crosshatch / parallel lines) as one MediaLayer `ms-ground-guide-ipb`; only while F is on.
  Pure engine `GroundGuideIpb.ts`, painter `GroundGuideIpbMap.ts`, figures `MS/Data/IpbDoctrine.json` (D / T / E / U, page
  cited); `guide.ipbCodingAround()`, `ipbReasonAt()`; `node tools/ipb-test/run.mjs` runs its 43 checks. Obstacle symbols
  drawn on the map (minefields, DCB / AT ditch / wall, wire; lanes, breaches and bridges open them) join the coding as
  man-made NO-GO for the movers they stop (`IpbDoctrine coding.manMade.symbols`), part of the area's code key; own
  obstacles no own weapon reaches are named "not covered by own fire" (ATP 4-14).
  With F on, **`extended.ipb.apchs`** (Phase 2) reads the HQ's area facing the threat (Bde HQ: Bn avenues of Coy 500 m
  corridors, 2 km apart, 14 x 28 km; Div HQ: Bde of Bn 1.5 km, 6 km, 30 x 48 km; a Bn reads with the Bde row) for mobility
  corridors and avenues of approach: least-cost ways from strips of the area, an avenue = two corridors side by side,
  narrows, crossovers; drawn as the MS attack arrows (layer `ms-ground-guide-ipb-apch`), in tab 3 (replacing the single
  path), on the rail. Pure engine `GroundGuideIpbCorridors.ts`, map `GroundGuideIpbApchMap.ts`, tab 3
  `GroundGuideIpbApchView.ts`; `guide.ipbApproaches()`, `ipbApproachesAround()`; `node tools/ipb-test/corridors.mjs` (55 checks).
  On mountain ground (IpbTemplates `mountainTest`) each approach is typed from the 30 m elevation across it as a valley,
  nullah, ridge line or side slope (a fall within 1.5 km makes a ridge, a floor's sides are looked for out to 5 km so a broad
  valley like the Swat at Mingora reads as a valley) and whether a road or track runs along it (`mountainRoadAlong`, the class grid's roads within 200 m), with what MW s7 para 4 a p 78 says of it (LPs on the valley and ridge approaches of
  the En's options, p 52), and the difficult one of those read is marked as normally lightly held (p 79); tab 3 cards,
  Read As and Copy as Text (`mountainApproach`, `mtnHardestIndex`, IpbDoctrine `mountainApproach`; `node
  tools/ipb-test/mtnapch.mjs`, 20 checks).
  Review fixes (24 Nov 2026): the slope is judged along each way's own heading from the elevation (a cell coded for slope
  alone is passable; SLOW-GO, and a climb at the SLOW-GO figure, weigh the book's day ratio for the mover, GO over SLOW-GO
  km/h (vehicles 1.5, foot 1.67; 3 without the rates; user, 24 Nov 2026), a climb at NO-GO is impassable, diagonal steps judged by
  their components; a 'steep' narrows with its %), the free width is measured square to the way, strips are one avenue
  wide (Bde 5, Div 4 on open ground), two ways through one narrows are one avenue, the turning approach ranks first only
  while the way round is as good going (bonus 15-30 by cost), the book's day time is in the rank (8 points an hour) and the
  reasons (`hoursDay`, `steepPct`); the enemy's mover is read off his symbols in the area (`_enemyMoverIn`, armour when none).
  **Y** (`ipb.apchEnd`: `objective` default / `through` / `both`): approaches onto the objective's frontage by its echelon
  (your symbol in the en's options; the Threat marker place or the nearest en symbol ahead in yours), frontal and Lt / Rt
  flanking from an FUP `ipb.fupM` (1,100 m) short, flanks first, the last 3 km on their side, and (`ipb.turn`) a turning
  approach round the objective to a choke on the MSR behind it (road network MSR flag, `GroundGuideRoads.edgesIn`; bridge >
  defile > junction), ranked first; or the book's avenues through the area (they may pass the Posn); fire, decision,
  template and proforma follow them. The objective's frontage comes from the books by side, echelon and the ground at it
  (`GroundGuideFrontage.ts`, OcokaDoctrine `frontage.objective` over `frontage.rows`; `node tools/ipb-test/frontage.mjs`, 36
  checks; 24 Nov 2026): own Coy / Pl / Sec never extended (IBB S59 para 6 b p 326), a Bn 3000-5000 m in the plains (IBB S53
  para 4 c p 277), IBB's extended two-up row in the desert and mountains (DW pp 24, 56; MW pp 148, 150: no figure printed),
  IBB Annex V on a canal or ditch (x = yards); the En's own figures (IDD p 3 on the bund, IC s113 / s114 Foxland), the own row
  standing in where none is printed, said so. Tab 3's Read As and Copy as Text give the Obj frontage and the assault frontage
  by night with what the books say by day (IBB S47 para 17 a p 248; OOW2 s9 p 36; DW p 47; MW p 79), with book and page;
  never on map labels.
  Tab 3's **Create on Map** (Phase 3; `guide.createIpbOverlay('coo' | 'corridors' | 'apchs' | 'all')`) writes them as
  ordinary symbols via `loadSymbolFromJSON` (SymbolEngine passes `setCreator`, run as one undo step; making it again
  replaces the last set): No Go / Slow Go areas traced from the coding (`GroundGuideIpbShapes.ts`, `node
  tools/ipb-test/shapes.mjs` 11 checks), Mob Corridors lines, Main Attk / Sp Attk arrows (or Avenue of Apchs, `ipb.createAs`).
  Arrow heads keep their shape (`arrowHeadFrac` / `arrowTail`). The written symbols carry the whole route as CTRL_PTS (the
  curve) and the width on the ground as BASE_LN_PTS; Main Attk, Sp Attk and Avenue of Apchs read BASE_LN_PTS for their tail
  width (`GeoTools.tailFactorFromBaseLine`) and store the TAIL_FACTOR it gives.
  Phase 4: **fire corridors** (`ipb.fire`, `GroundGuideIpbFire.ts`): the other side's Posns on the map (catalogue `Rng`) over
  each avenue: under fire / screened / dead / out of range, gaps, killing area candidates; tab 1 tiles, map colouring and
  range rings (`ipb.mapFire`), rail line 1. **Proforma** (`ipb.proforma`, `GroundGuideIpbProforma.ts`, book p 21): rows a-l,
  this side's avenues and the other side's over the same area, suggested signs (median), user signs by click; tab 3.
  `node tools/ipb-test/fire.mjs` (21 checks).
  Tab 3's **Forms of Manoeuvre** (your options onto an Obj; `GroundGuideIpbForms.ts`, `node tools/ipb-test/forms.mjs` 9
  checks): the assailable-flank test off the coding beside each flank (`formsOfManoeuvre.reading`, E), then turning /
  double envelopment / envelopment / vertical / infiltration / penetration / frontal ranked with main and fixing approaches
  (OoW Vol II s6, MW p 79; frontal last, the user's rule). Tab 3's **Left or Right** (your options onto an Obj; `GroundGuideIpbCompare.ts`, `node tools/ipb-test/compare.mjs` 8
  checks): the left flanking approach against the right by the IC s15.12 b factors (`ownAttack.factors`, weights 0-3 the
  user sets, `ipb.lrWeights`), cells 0-100 with reasons, frontal for reference; unread factors score 0.5 and never decide.
  Phase 5: **decision support** (`ipb.decision`, `GroundGuideIpbDecision.ts`): the enemy's time along each avenue at the
  book's rates (p 18; earliest day + unassessed as GO, latest night + SLOW-GO; from the Threat marker's place), NAIs,
  TAIs (crossings, narrows under a corridor), DPs 2 h before each TAI (p 30, + `ipb.reactionH`; the Indian reserves by `ipb.reserveLadder`: `idd` IDD p 5, the default, or `gsp` GSP p 83) and a counter-attack DP
  before the depth localities; new tab **5 Decision** (time ladder, decision support picture, decisions, event matrix),
  map stars (`ipb.mapDecision`), rail line 5, Create on Map NAI / TAI / Decision Pt; **Annex A** weather (`annexA`: GSOD
  visibility, WorldClim temperature / wind; tiles Wx for Fire in tab 1, Wx for Mnvr in tab 3). `node
  tools/ipb-test/decision.mjs` (39 checks). COA 1 most likely / COA 2 most dangerous (`decisionPoints.coa`, E; ATP 2-01.3
  6-7..6-13) with the NAI that confirms each; entry NAIs are lines across the avenue (ATP 6-20). On foot the times add the MW p 81 climb (30-60 min per 300 m of ascent from
  the grid's elevation along the avenue; vehicles pay nothing), the same figure the Intelligent Deployment tab's moves pay.
  With F on the Gr Scope rail draws at the area read's scale (`scope.extScale: area`): centred on the area, the symbol and
  its rings where the symbol is (`ScopeFrame.spot`).
  Phase 6: **air** (`ipb.air`, `GroundGuideIpbAir.ts`; tab **4 Air** `GroundGuideIpbAirView.ts`): least-cost low-level air
  avenues (seen from the other side's Posns at the top of the band, masts, power lines, valleys, features along the flight),
  LZ (landing points of `lzClass` x `lzPoints`, slope 7° / 4° in mountains, 10 : 1 approach, existing helipads first) and DZ
  ranked, OPs over the enemy's LZs, AD sites for long-range / flank / bottom shots, flight profile, Wx for Air; map
  (`ipb.mapAir`), rail line 4, Create on Map 'air' (LLTR, LZ, DZ, SHORAD EZ, OP); figures `IpbDoctrine.json air` (US T
  figures to confirm); `guide.ipbAir()`; `node tools/ipb-test/air.mjs` (33 checks). Review fixes (24 Nov 2026): the 10 : 1
  approach test counts the ground rising beside the LZ; existing helipads / airfields are favoured for own LZs only; the
  other side's AD symbols on the map (`Rng.ad`, `hisAd`, cost `air.cost.ad`) are a cost on the air avenues. In mountains (27 Nov
  2026, `IpbDoctrine air.mountain`, MW pp 253-263; `node tools/ipb-test/mtnair.mjs`): own LZs masked from the En's view rank
  higher (p 255), dry barren ground / snow and LZs at 2500 m or more (E) are cautioned (pp 256, 263), each LZ's wind line says
  take off into the wind (p 255), and the Wx tiles carry MW's mountain weather notes by month and height (fog in the valleys
  till 0900-1000, poor visibility above 2000 m, snow over the tracks above 2500 m, slides, flash floods; `coding.season.
  mountainWx`, `mountainWxNotes`; carried in Copy as Text and the Aprc's para 10). **Airspace
  measures and gun-target lines** (`ipb.airspace`, `GroundGuideIpbAirspace.ts`, `node tools/ipb-test/airspace.mjs` 31 checks;
  24 Nov 2026): the 2525D ROZ / HIDACZ / ACA / engagement-zone symbols on the map read over each air avenue (share inside;
  what each means for the side that flies, `IpbDoctrine airspace`, FM 3-09 2024 App B pp B-9, B-20, B-27; joint definitions
  unverified) and own gun-target lines from PAA / artillery symbols to the targets (Obj and his Posns, or TAIs and the Threat),
  avenues crossing or within 500 m (E) flagged; tab 4 tile, rail row, text, dotted lines and ✕ marks on the map.
  **Wind** (`ipb.wind`, `GroundGuideWind.ts`, `node tools/ipb-test/wind.mjs` 34 checks; 24 Nov 2026): the bundle's wind grid
  (`grotbc.wind`: ERA5 1990-2019 normal, 0.25°, four hours a day, from the WeatherBench 2 copy; patched into the live bundle by
  `add_wind_to_bundle.py`, no rebuild) gives the usual direction, steadiness and day / night turn; in Annex A (direction beside
  WorldClim's speed, where smoke drifts: IBB p 109, OoW Vol II p 93), each LZ's run-in from downwind and departure upwind on its
  10 : 1 approaches (FM 3-21.38, T, unverified), each DZ's drift and proforma g (`IpbDoctrine wind`).
  **Doctrine review applied** (24 Nov 2026, `Doctrine_Review.md` R1-R64; `node tools/ipb-test/review.mjs` 27 checks): mountain
  foot rates and descent in the Decision tab (MW p 81, `_ipbMountain`), the En FUP as a TAI, the Indian reserves ladder (IDD
  p 5), the Indian Bde defence by IDD pp 2-5, `def-desert` / `def-mtn` templates (`desertTest`), firm desert LZs (DW p 66),
  image intensifiers nil in haze / fog (IBB p 13), MW mountain foot and mule figures, desert going after rain (MIB p 261),
  the M113's 60 % grade, 81 mm min 550 m, the AD triple Anza only; see 15-ground-guide.md for what stayed data only.
  Phase 7: **situation templates** (`ipb.template` auto | id | off, `GroundGuideIpbTemplate.ts`, tab 5 page 2
  `GroundGuideIpbTemplateView.ts`): a doctrinal template from `MS/Data/IpbTemplates.json` (IDP Bde CC, DSF Div BG, Strike
  Corps bridgehead, Mtn Div attack, Inf Bde / Inf Div defence; KYE-2019, OoW, DW, IBB figures with pages; Fig 6 / 7 readings
  unconfirmed) laid along the avenues, each element judged on its mover's IPB coding (tanks off NO-GO, guns off hills),
  moved to the nearest usable ground, known enemy symbols never moved; template phases; map (`ipb.mapTemplate`), rail row,
  Create on Map 'template'; `node tools/ipb-test/template.mjs` (33 checks).
  **X** (with F on) or the *Whose options* switch at the left of the Ground Detail's key bar turns the reading between the
  en's options against you (`readFor: defence`) and yours against the threat (`attack`). A mode key (F, Shift+F, X, [ ], J,
  V, Shift+V, H, P) shows the **key notice** at the foot of the screen for 5 s: the mode now and the keys that work in it
  (`card.keyNotice`, `GroundGuideKeyNotice.ts`). Map labels are drawn at 85 % opacity (`LABEL_OPACITY`; 50 % was too dim). With F on, dropping the symbol (or Esc) takes every Extended View product
  off the map until the next draw (a selected symbol still shows its reading). Every line, circle and area on both Extended View layers
  carries a small label (`ipb.labels`), decluttered per zoom; the threat marker docks on the threat's side clear of host bars.
  See `15-ground-guide.md`. `node tools/terrain-synth.mjs` makes a
  synthetic dev bundle.
- **MovementGuide** (`Engines/MovementGuide/`) — optional, off by default (`features.movementGuide`; top-bar Mov Guide).
  Nine cards, NOT tied to symbols: Cordon (click a town / draw area: platoon sectors, rooftop + side-road posts, road
  blocks, people inside), Picket (route picketing both sides / piqueting fewest posts, up-by times, check posts, clear
  first, casevac), Convoy (packets, SP/RP times, bounds at safe halts), Mines, Patrol (A* route out + different route in,
  night march chart via PlatoonGuide `patrolCard`), Ambush (sites + line/L/V layout), Rd Block (+ flanking positions),
  Infil (lanes through unseen ground + anti-infiltration posts), Water (key 9: the water obstacle as IBB Annex P types
  it, home vs far bank, tank / wheels / foot check, crossings, recce list; point / axis / reach; pure engine
  `MovementGuideWater.ts`, `node tools/movement-test/water.mjs`; a 350 px cursor card over water in three styles cycled
  with Q, and lenses Type / Section / Banks / Going / Crossings / Recce / Reach walked with 9 again; W is the Night March's). Own draw tool (`MovementGuideDraw.ts`); "Create on Map"
  makes ordinary symbols via `loadSymbolFromJSON`; Copy as Text per card. Pure engines `MovementGuideScan.ts` +
  `MovementGuidePlans.ts` (Node: `node tools/movement-test/run.mjs`, `plans.mjs`), bundle reader `MovementGuideProbe.ts`,
  figures `MS/Data/MovementDoctrine.json`. See `MS/Docs/17-movement-guide.md`.
- **PlatoonGuide** (`Engines/PlatoonGuide/`) — optional, off by default (`features.platoonGuide`). The field soldier's
  Ground card at a point (OCOKA_Roadmap.md ch. 8) for Team / Sec / Pl / Coy, read under the cursor (`platoonGuide.hover`,
  ⌖ button), while such a land unit is placed, on the selected one, or right-click "Pl Guide: Gr Card…"; a selected
  line gets the patrol route card (`patrolCard()`). Nothing covers the ground (user, 2026-11-13; views 1 2 3 of
  `platoon-guide-view-options.html`): the **halo** round the cursor (`PlatoonGuideHalo.ts`, `platoonGuide.cursor: halo`:
  way out on foot / veh as a ring, the answers in the direction they lie with a short word and distance (Wtr 340 m), the
  verdict above; on the map the same icons carry the same word under them (`GLYPH_CODE`: Wtr, IED, Amb, HLS, Hosp, Pol /
  Post / BOP / Fort / Cantt, BUA, PB, OP...; help is a lifebuoy, BUA a building) and the search radius is a dotted ring
  with its distance; the old
  350 px card `PlatoonGuideCard.ts` with the **bubble radar** `PlatoonGuideRadar.ts` is `cursor: card`; neither shows while
  the Ground Guide's card owns the cursor); the **answer bar** (`bar`): the **Pl Detail** (`PlatoonGuideDetail.ts`) folded
  to its tab row at the foot, every tab's answer at once; a tab click opens the Detail on it, each tab led by its big
  picture (Here: the radar, See: what you see, Danger: on the Rds round you, Help: nearest help, People: where the people
  are, a population-grid map with ring counts; Stop: where to stop, the bubble on its grid with each site coloured by the
  test that ruled it out, the PB, next best sites and the OP with its view; People also has rings to scale, a direction
  rose, density by distance and an ages waffle; Stop a PB checklist, the rule-out funnel and the OP's view rose; keys one
  item to a line), answer strip, tiles in columns that page (wheel or ‹ ›), never scroll; the **pin**: **A**, or the pointer
  onto the bar, holds the reading where the cursor last rested (a pin on the map) so the mouse can leave the map; A again
  walks the tabs, Shift+A back, Esc folds the Detail and lets the pin go, placing the symbol lets it go. Colours and sizes from
  GroundGuideTokens.ts, arrows and roses turn with the map (GroundGuideNorth). Bubble by echelon 300 m / 500 m / 1 km /
  2 km, widened by `platoonGuide.searchRadius` (x1.5 / x2 / x3, never past `bubble.maxM` 5 km); quick reads per move, full at rest (350 ms). Map layer `ms-platoon-guide`. Pure engine `PlatoonGuideRead.ts`
  (`node tools/platoon-test/run.mjs`, 99 checks), bundle reader `PlatoonGuideProbe.ts`, figures
  `MS/Data/PlatoonDoctrine.json` (R / E basis). **Side of the LoC / border** (`PlatoonGuideSide.ts`, `side.*`; review
  22 Nov 2026: the bundle holds Indian and IIOJ&K posts, police, cantonments): help, casevac, recorded HLS, supply and relay
  own side only; water, cover, HLS Gr, nearest Rd, PB and OP on the point's side; from admin.geojson `country` areas, near a
  line the boundary line itself, within 100 m of it not known (`node tools/platoon-test/side.mjs` on the real bundle).
  Bearings shown are grid: the sheets' Indian grid (sheets.json `grid`) else UTM (`plGridDeg`, `PlLeg.gridDeg`; spots keep
  true bearings for drawing). Also read (22 Nov 2026): crossings (`crossing.*`: bridge, ford, ferry, boat bridge, aqueduct,
  siphon; on the nearest canal / river first; the crossing nearest each patrol obstacle), the nearest foot track (`route`
  layer types 1 2 3 4 7, `track.*`; legs' `trackPct`) and the sheet's `note_going`; water figures (canal / river width, depth,
  banks; `river_reach` depth, current, wet span; lake, marsh, the `bank` layer) with a wade verdict from MovementDoctrine
  `water.ford`; comms (post office, telephone exchange, wireless station); dams / barrages / headworks as VPs; BUA outlines
  from settlements.geojson (`PlatoonGuideBua.ts`, parsed in `PlatoonGuideBuaWorker.ts`): nearest BUA to its edge, the PB
  test, outlines on the map (`node tools/platoon-test/bua.mjs`). The Movement Guide's Patrol card calls `patrolCard`: keep `PlProbe`,
  `plRulesFrom`, `PatrolCard`, `PlLeg`, `PlFootSpeeds` and `patrolCard` stable.
- **NightMarch** (`Engines/NightMarch/`) — optional, off by default (`features.nightMarch`; info bar 🌙 Nt March / ✎ / ⚙).
  The night march chart (OCOKA_Roadmap.md ch. 2): draw SP → turns → double-click FUP → click Obj; legs with grid /
  magnetic (`nightMarch.gmaDeg`) / mils bearings, paces (120 = 100 m), time by night, landmarks, check points on long legs;
  FUP + SL laid square to the axis with places, lamps, guides and marking stores; timings back from H (`nightMarch.hHour`);
  enemy night-sight / thermal rings round the Obj. Cursor card while drawing (`NightMarchCard.ts`: dial with drift cone, pace
  cord, Obj ruler) and on a finished route; chart docked at the foot (`NightMarchChartView.ts`) in six styles Chart / Strip /
  Cards / Trace / FUP / Clock, **W** walks pages then styles, Shift+W back, Esc closes. Terrain optional (`nightMarch.useTerrain`:
  reuses `patrolCard` + the Movement Guide scan; off = geometry on open ground). Pure engine `NightMarchRead.ts`
  (`node tools/nightmarch-test/run.mjs`, 52 checks), figures `MS/Data/NightMarchDoctrine.json` (R / E). See `MS/Docs/18-night-march.md`.
- **MovePlanner** (`Engines/MovePlanner/`) — optional, off by default (`features.movePlanner`; info bar 🚚 Mov Plan / ⚙).
  The old Mov Plan app (`Material/movplan`: Rd Mov, Mov & Assy, DI Mov = de-induction, Rly Mov, En Mov) rebuilt as one
  panel docked at the foot (**U** open / close, **Shift+U** next view, Esc): kinds as tabs, each with its own plan (JSON;
  kept in the browser, Save / Open). Road kinds: serials on routes (solved on the road network when up, else as clicked;
  drawn; a placed line; right-click "Mov Plan: Use as Route…"), TPP = vehs x 60 / flow + 2 min per 25 vehs, halts by
  running time or at 10 to odd hours, close-up halt at last light, harbours when the Day / Ni window closes, crossings and
  shared road resolved by strict priority corps > group > unit > OOM (lower waits until the other clears + 1 min, fed
  forward); views Mov Table, Graph (time-distance bands, night shaded), Matrix / block timings / assy area size, Flow
  (planning table), DI Progress and Reports (arm-wise, priority-wise, HMT). Rail: vehicles onto wagons by the rolling-stock
  table, trains within 72 C units / 2,000 t / 18 double MBFRs, night timetable (placed 45 min after last light, 90 min
  gap), stock required. Enemy: trains by formation type, queues at shared stations, induction matrix. Timeline puts columns
  on the map. Pure engines `MoveTime` / `MoveGeo` / `MoveRoad` / `MoveRail` / `MoveEnemy` / `MoveReports` /
  `MovePlannerModel` (`node tools/moveplan-test/run.mjs`, 70 checks); rules in `MS/Data/MoveDoctrine.json` (R = SO's Hbk Sec 9 /
  Staff Duties Vol II, O = old code, E = proposal). No terrain bundle. See `MS/Docs/19-move-planner.md`.
- **GunDeployment** (`Engines/GunDeployment/`) and **AdminArea** (`Engines/AdminArea/`) — two site finders, each optional and
  off by default (`features.gunDeployment` / `features.adminArea`; top bar 🎯 Gun Depl / 🏕 Admin Area, each with ⚙; Ctrl+K
  widgets; panels docked bottom left / right; built 17 Nov 2026). Pick where to look on the map; the finder lays the area
  (Bty 400 x 200 m / Regt 1000 x 1000 m; Unit Ech, BAA, DAA, RP, Amn / Sup / POL Pt, ADS by doctrine) over a lattice of
  places and ranks them with rows (value, tone, why, fix). Gun: room, level (plane fitted to the 30 m elevation), firm in
  the month, hidden from air, access, range (ORBAT `weapons.json`, planning range 90 %), behind the FDL (2/3 of the range
  forward), crest toward the target (FM 6-50 A1 / A2 from the elevation + what stands on it, A4 estimated, A3 / A5 named:
  need firing tables; the range low-angle fire clears it from), avoid. Admin: beyond the en gun (field / medium / mortar
  from `weapons.json` side en, his gun depth 0 by default), DAA behind the front by op (48 / 15-20 / 33 km), firm, flood /
  drainage (wet month = 100 mm rain, climate grid), room, air, class 50 road and off the main road, avoid, water, pucca
  building, evac road, people. Target / threat default to the Ground Guide's threat marker; the front is the FEBA / FLOT
  drawn on the map. Create on Map: PAA circular `25240502`; 2525D Regimental / Brigade / Division Support Area
  `25310500` / `25310600` / `25310700` (new, `____LabelledAreaBase`, no designation: it sat on the word) or the catalog
  point. Shared `Engines/SiteScan/` (pure `SiteScan.ts`, bundle `SiteProbe.ts` = own MovementGuideProbe + climate + OCOKA
  surface blockers, `SitePanel.ts`, `SiteMap.ts`); figures `MS/Data/GunDoctrine.json` / `AdminDoctrine.json` (R Pakistani
  book + page, U US doctrine, E proposal); `node tools/sitefinder-test/run.mjs` (52 checks). See
  `MS/Docs/20-gun-deployment-admin-area.md`. Every decision is justified with rule, book and page: doctrine figures carry
  `refs` (book, printed page, words; role rule / context) checked against the PDFs by `python tools/doctrine-refs/verify.py`
  (`--write` records `checked`); each check row carries `rules`; `site.why` says why it is chosen / below the one above;
  `rejectedWhy` gives the places left out with their rules; **Why not here?** reads any clicked place with the same scorer
  (`gunWhyNot` / `adminWhyNot`); Copy as Text is a decision record with numbered citations. Never cite a figure without
  its ref or mark it E. Everything that triggers a verdict is backed: a book rule, the data it read (`SiteScan.dataCatalog`:
  bundle layer + sources + dates, never "NCGDB"), the terrain rules (T: rules.json, soil rule, climate wet threshold), the
  user's inputs, or a named threshold in the doctrine JSON (`checks`, `scan`, `order`); none hidden in code. Bases: R / U /
  S (Pakistani book, US doctrine, civil standard: page + words, `calc` when worked out), M (method setting, not a military
  rule; shortcuts proved by tests), E (decision: `decided` + `searched`, shown "Decision, no book figure"). The US manuals
  and civil sources are kept in `Material/Literature/2. Online/` (git-ignored) so verify.py checks them locally (also .txt
  web pages); run.mjs fails if any figure is unbacked, undecided or unchecked. On mountain ground towed guns go **by
  section** (MW pp 240, 244; `mountains.bySection`, `areas.sec` 200 x 100 m): `gunTaskFor` / `findGunSites` put a Bty in
  two or three section sites 300 m-2 km apart (a Regt three such Btys), light (Pack How) and SP guns keep the
  conventional area; the 🎯 panel reads its circle as mountains by the 400 m in 5 km test, the Plan Builder's G by the
  fitted ground, and G adds one gun-area outline per section to the plan (`PlanArty.withGunSections`; Check my plan reads every section back, Arty reach takes the nearest section, AD cover counts each section); `node
  tools/sitefinder-test/gunsec.mjs` (19). On the same mountain test (`SiteScan.mountainGround`) the 🏕 admin finder adds
  MW's rows (AdminDoctrine `mountains`, MW s25 para 3 pp 264-265): Slides (a slope over 35° above the area fails, over
  25° warns where and when snow lies, p 281), Part way up (not the valley floor, p 9, nor the top), Rock / gravel,
  Helipad Gr (recorded, or a level patch of 4° or less within 3 km, p 256), Water for every kind (p 266) and Downwind (p 264, the
  lee side of the hill: the slope's facing against the month's usual wind from the bundle's wind grid); Slides read every 30 m cell;
  defensible ground is a note to confirm; `node tools/sitefinder-test/adminmtn.mjs` (26).
- **AoiCheck** (`Engines/AoiCheck/`), **CrossSection** (`Engines/CrossSection/`) and **Compare** (`Engines/Compare/`) — three
  terrain tools, each optional and off by default (`features.aoiCheck` / `crossSection` / `compare`; top bar 🗺 AOI Check,
  📈 X-Section, ⚖ Compare, each with ⚙; Ctrl+K widgets; built 17 Nov 2026), on the shared `Engines/SiteScan/`. AOI Check:
  pick an area or this view; fetches every manifest raster layer and each mover's dist layer tile by tile (finest zoom
  within `maxTiles` a layer, coarser said), counts missing / failed tiles and no-data pixels, checks the z10 feature and
  road tiles and the population / climate / visibility grids, and reports the share in the data's frame, the readings
  each gap blanks (Gr class and heights first), movers, build stamps and every source with date and licence (never
  "NCGDB": "1:50k map"); gap tiles painted red / amber. X-Section: a drawn / selected / right-clicked line ("X-Section…")
  read every 30 m by `SiteLine.profileLine` (height, going for the mover in the month, obstacles crossed or along, steep
  from rules.json slope classes, no-data gaps, seen by the threat marker), drawn by `CrossSectionChart.ts` with a hover
  read-out and map marker; the old `RouteProfileEngine` is untouched. Compare: up to four corridors / positions (A-D) under
  one mover, month and threat; rows with their "how", best / worst only past each row's smallest real difference,
  differences in words, "best on" tallies, no overall score (`CompareRead.ts`). Tests `node tools/sitefinder-test/tools.mjs`
  (40). See `MS/Docs/21-aoi-check-xsection-compare.md`.
- **GroundAppreciation** (`Engines/GroundAppreciation/`) — optional, off by default (`features.groundAppreciation`; top bar
  📝 Aprc with ⚙; Ctrl+K widget; built 22 Nov 2026; `Appreciation_Plan.md`, `MS/Docs/22-ground-appreciation.md`). The
  appreciation of the situation as one model (`AprcModel.ts`: parts, groups, numbered paragraphs; outline by kind via
  `registerOutline`: `def` from the AprDf specimen, `attk` from "Mechs of Aprc (Attk)", its paras 1-24, every ruled
  paragraph's prompts citing the book's sheet), drafted on **Read** from the ground (through the Ground Guide only:
  `guide.aorAround()` = the Gr Scope AOR reading on demand, the rail need not be open; sections, cover and the Extended
  View's sight at the MITG and on each approach), the symbols on the map (`planRecordsOf` → `readSymbols`) and the last
  Check my plan (`DeploymentBuilderEngine.planCheck`). Aprc never turns the guide on by itself (it is the user's switch):
  with it off, one click on **Turn on Ground Guide and read** turns it on and reads once the terrain data is in
  (`read({ waitGuide: true })`, up to 2 min; Read also waits while the guide is loading). Once a sheet holds a reading it
  is kept current: changing Defence / Attack reads again (a sheet never read only takes the new headings), H re-times
  the en options (re-reads a defence kept from an earlier session, else says why nothing changed); an attack read notes
  the obj / own start it assumed. `clear()` and `fromJSON()` drop a Read still running. A paragraph is GR / MAP / YOU JUDGE (a proposal) / YOURS (a ruled
  line); what the planner writes is his and is never overwritten (stale-marked when the reading changes); a proposal prints
  in the fair copy only once accepted; "Ref to whites" is never printed; the address block is titles and ruled lines, and
  the marking at head and foot of every page is a ruled line too (no marking text is held).
  Fair and draft copies (draft adds marks, basis, data and Confirm on Gr annexes). Exports: Word (`AprcDocx.ts`, zipped
  with the PowerPoint bundle's JSZip: no new dependency), PDF by print (`AprcHtml.ts`), text, JSON, and Briefing slides
  (`AprcDeck.ts`: full / decision / sand model, Ops room style `DECK_THEME` (user's pick of
  `ground-appreciation-slides-options.html`): dark slides with one frame, points with the para in the notes, the going bar,
  apch alone on its dark trace, lines of def ladder, strength bars, real previews; slides carry `sourceRef` + `sourceHash`,
  an edited slide is kept on a refresh). En options from `guide.ipbApproachesAround(..., { extras: true })` (avenues with his times from H at the book's
  rates, TAIs / DPs into the reactions table, Annex A weather, template phase names); a DP 1 tasks table from the lines of
  def (a Coy per BUA astride an apch: a working assumption, said so); tables typed into in the sheet (`cells`, `addRows`).
  ORBAT (`groundAppreciation.orbatUrl`): relative strength (Coys, all ranks, ATGM, mortars, ratio), own composition, Pls
  held against DP 1; Time Req (move in as a straight-line floor, posn prep IC s75 p 399, minefield p 439); his phases at
  each line of def with clock times from H (`groundAppreciation.hHour`, the sheet's H box); Coy grouping and tasks from
  Check my plan ("from incl X to incl Y"); the appreciation rides in the plan file (`pamsExtras.aprc` via
  `SerializationEngine.registerPlanExtra`). **Attack** (Kind select; `read({ at: obj, from: own start })`): the AOR read
  round the obj from own side (`aorAround` `from` / `away`; its sides mirrored to the attacker's Lt / Rt): apchs onto the obj
  with the book's heads, the obj's ITG heads, his localities on the lines facing the attk; the dir of attk from
  `ipbApproachesAround(start, { readFor: 'attack', objective })` (turning and flanks before frontal, Lt vs Rt weighed, FUP,
  blocking posn at his MSR choke); ratio own to en (3 : 1); Course A, AP-1 and the tasks tables from an attack Check my
  plan; decks by kind (`DECK_IDS`). Review fixes (23 Nov 2026): every draft carries its source (`src`: gr / map / plan / en /
  orbat / time), so a Read that cannot read the ground keeps the earlier reading (`keepUnread`) and an H change re-times
  only the times (`retime`); typed cells keyed by the row's first column (old "r,c" migrated); Cancel while reading, a
  Changed filter with "Before this Read", Undo (Ctrl+Z) for Clear / Give back / Open / kind, a message history (M);
  light times in `groundAppreciation.utcOffsetH` (5, PKT), never the browser's zone; JSON saved without pictures by
  default. Pure writers `AprcWrite.ts`; `node tools/aprc-test/run.mjs` (352 checks). The doctrine books (24 Nov 2026, `AprcBooks.ts`): gun deployment and quick-attack times, a Line of Denial, leading En option and contingencies, desert / mountain prompts, mules and porters, Adm and Log prompts and a casualty estimate from the ORBAT, each with book and page (`Doctrine_Review.md`). A third kind, **Withdrawal** (`wdr`, `outlineWdr`, `writeGroundWdr`, `writeTsWdr`): OoW Vol III's main decisions (pp 6-7) and factors (pp 7-16), what the plan must fix, Annexes P / Q for the sketch; its Limitations box (new posn, denied until, no rearward move before, clear of a line by, delay, by day). In the mountains the attack's climb is read from the 30 m elevation through `sectionsAround` (a typed climb overrides it); the line of denial is drawn on the para 6 trace and the slides, and passed to the guide (`guide.setAorDenial`) so the Gr Scope AOR trace marks it too; turning the Aprc off takes it back.
  **The two Aprc books** (24 Nov 2026; `AprcMechs.ts` pure, `writeMechs` at the end of every Read and on any sheet input):
  Understanding Aprc (Bn study guide, text layer) and Mechs of Aprc (Attk); a pamphlet's figure drives, the guide's beside it
  (user's ruling). The Aim's **Limitations** box (`setLimits`, `doc.limits`: as far fwd as tac feasible, no pen beyond a line,
  def at all costs, attrition, ready / captured by, max destr, at ni, bunkers ...) drafts the aim and lays the def
  (`layoutDef`: FDLs 5-8 km past the border, depth on the line of no pen; Coys up on IBB p 481 with the guide's table beside;
  screens, protective dets, C Pen / Res / Use of Armr DP heads), Course A as the book's paragraph and its analysis under the
  book's heads; a **Vis of En Op** para at the guide's linear model and the reactions table in prep / aslt / C attk phases;
  header **D Day** (date) and **Now** (D-time) for first / last lt, the moon, the time aval day / ni and essential timings
  (`setDDay`, `setNow`); the Time Req's standard list (specimen hours, OoW Vol I p 39 for a Bn's 36 h); the attack's apchs
  tested on the planning parameters (FUP in own area, BUA in Ph 1, MITG in Ph 1, En seen ...), capacity on the IPB widths, the
  Time Calc worked out in the book's 18 rows (reproduces both books' specimens) with the moon shift; an **ANX P: SKETCH** part
  listing the details to be marked against the map; the books' writing rules flagged (`styleNotes`). See
  `MS/Docs/22-ground-appreciation.md` "The two Aprc books".
  **The five books re-read** (28 Nov 2026, `Aprc_Review.md`; GSP-1947 Inf Div in Battle, IBB, OoW Vol I / II, MW, DW): a Bn's
  normal frontage is 3-5 km in the plains (IBB pp 276-277), IBB Annex U App 6 (4.5 / 6.5 km) its extended layouts, three Coys
  up to 4,115 m along water 24 m or more wide (IBB pp 331, 333; `wideWaterOn`); a Bde's depth 4-6 km and front against OoW
  Vol I Annex B (DCB: GSP-1947 p 119); a Bde's res not the guide's Bn res; the DP heads, the Vis and the Time Req by the AOR's
  country (`AprcBooks.groundKind` / `GROUND_DEF`: mountains MW, desert DW, M fd by hand in sand DW p 65 via `minesHours`); HAT
  in bulk on the main tk apch (IBB p 73); the attack's FUP / dir by ground (`AprcAttkIn.country`) and GSP-1947's attack,
  En res and withdrawal heads. `node tools/aprc-test/run.mjs` 407 checks.
  **The attack laid out as the IE** (28 Nov 2026; `Material/Literature/Sample IEs/8. Aprc - Attk`: the Req "write gist of aprc to
  incl fol" and its solution): REVIEW OF SIT 1-3, AIM 4, Gr and Weather 5 ITGs (the MITG with Definition ... Significance,
  5b the other ITGs in order of pri), 6 Apchs (`briefApchs`: only the pri apch, the dir of attk's first, with every head, the
  others Definition and Significance), 7 Deductions (a. basic, b. Attk Option-1 and Option-2 only the differences, c. common);
  En Sit 8 Def Possibilities (DP-1 against Option-1, DP-2 only the differences), 9 Cfm / Modify Attk Options, 10 Common; Own
  Sit 11-14 (str, assessment and aloc of tps for Option-1, common); Time and Space 15-18; Courses 19 A (adv, disadv), 20 B
  only the differences, 21 adopted, 22 En reactions; Plan 23 Msn, 24 Exec (gen outline, grouping / tasks, coord instrs);
  Anx P with the Req's eight items. Ids kept, so the writers fill the same paragraphs; the book's heads stay as prompts.
  **SZ Battle handout** (28 Nov 2026, `SZB_Review.md`; C&SC "Concept and Conduct of SZ Battle", ref SZB): the protective
  dets by the SZ's sector (`SZ_TEXT`, `SZ_BAND`: Kashmir no SZ battle, Punjab 2-5 km screens and an adv posn, desert 20-50 km
  C Tps on DLs), no delay lines in the mountains' Vis, the En's shallow 3 h / deep 6 h mnvr and his desert SZ clearance
  beside the guide's figures; Limitations *Inflicting cas (%)* and *While remaining a viable force* (`casPct`, `viable`).
  The Plan Builder lays a Div defence's SZ by its ground (`PlanSz.ts`, `securityZone.byGround`; to the IB from the guide's
  `borderLinesMerc()` via the host `borders()` hook; desert DLs and a BHOL), a Bn delay's *Technique* chip
  (Successive / Alternate, `bn-delay-alt`), desert KGs at dhars (`GroundGuideDhar.ts`, also the IPB fire's killing areas)
  and the **C Tps battle** plans (`PlanCtps.ts`: `bg-ctps-*` BG options 1-3, `cbtgp-ctps-opt1..3` Cbt Gp options 1-3,
  `ctpsOverride` drops the Bn main-defence rows); the AOR reading carries `sz` (`aorSz`), the templates `sz-desert`.
  `node tools/planbuilder-test/szb.mjs` (79).
- **Wargame** (`Engines/Wargame/`) — optional, off by default (`features.wargame`; top bar ♟ Wargame with ⚙; Ctrl+K;
  lazy, in `LAZY_ENGINES`; built 29 Nov 2026, `Wargame_Plan.md` phase 1, `MS/Docs/23-wargame.md`). The board for GeoCore's
  **wargame service** (`cmd/wargame` in D:\Projects\GeoCore, port 8748, tests 8749; contract 1 in its `docs/wargame.md`): the
  forecasting runs there and knows nothing of PAMS8. `WargameScenario.ts` (pure) gathers the scenario from `planRecordsOf`
  (units: unit symbols and posns with an echelon, as [lon, lat]; courses by `pbPlanId`), the last Check my plan (its rows are
  the course's gates), the Ground Guide's `ipbApproachesAround` (only while the guide is on) and the Aprc (H, D Day, delay),
  ORBAT ids only, and lists what is missing; `WargameClient.ts` talks HTTP (never throws, `X-API-Key`, `wargame:status` on
  document) and follows a run on its server-sent stream, polling when no event comes within `streamWaitMs`. Docked board
  (`WargameBoard.ts`), **Z** open / close, **Shift+Z** views (Board, Start, Finding), Esc: what the findings rest on ("Book rates, one
  run" ... "Steady at 1,000 runs"), Stop here, a tile per course (a failed gate stops it), the findings soonest decision
  first; Start: the scenario, the gaps, Runs Auto / 1 / a number, Run; lights for the service and for data and rules (the
  board hashes its own bundle, ORBAT and doctrine copies against the service's `info`). Phase 1 had one service model,
  `gate`; **phase 2** (30 Nov 2026) adds `light`, `weather`, `timespace` (En times along each approach, Own move deadlines
  with odds; moves from Check my plan's what-if), `reach` (bands), `capacity` (the En column's time past the narrows, SO's Hbk p 901), `queue` (waits at defiles), the
  road network (vehicle moves with no route go by road when quicker), the battle clock
  (`WargameClock.ts`, lanes En / Own moves / Weather / Light, GET `state?h=`), the Finding view (answer, why bars, proof,
  sample runs) and the map layer `ms-wargame` (`WargameMap.ts`); figures in `MS/Data/WargameDoctrine.json`
  (`doctrine.mjs`), the agreement check `tools/wargame-test/fixtures.mjs` with GeoCore's `TestAgreementFixtures`. Run ids and the last scenario ride in the plan file (`registerPlanExtra('wargame')`). `/wargame/` dev proxy to
  `WARGAME_URL` or :8748. `node tools/wargame-test/run.mjs` (135; with `WARGAME_TEST_URL` 153 against a running service).
  Example scenarios (`MS/Data/Wargame/Examples/`, `index.json`) are real plans: `exN.plan.json` placed on the map as
  ordinary symbols in one undo step (host `placePlan`, roles from drawEss `PB`; first course shown, the Start view's
  **On the map** chips switch the others) and `exN.json` built from it by Gather with each course gated by its own Check
  my plan; ex1-ex5 doctrinal plans from `PlanSolve` at real places with the En drawn (units, posns, Main / Sp / C Attk
  arrows), ex6-ex11 the user's own plans as drawn; Bde Def, 12 Bde Def and Div Def had no En: their copies add him one
  level up on the plan's own front (`frontOf`, `enDiv` / `enCorps`). Div Def (6,600 km²) needs GeoCore `wargame.yaml`
  `max_area_km2: 10000` (default 2500). Written by
  `node tools/wargame-test/make-examples.mjs`; Play list (`useExample(id)`, `clearExample()`, `showCourse()`). Gather
  reads a posn with its unit symbol as one unit, skips own alternates, takes En options only from his attack arrows and
  an attack check's per-axis rows as gates (`gatesFromCheck`). GeoCore's `scripts/wargame-play.ps1` plays them too.
  **Phase 3** (30 Nov 2026, seeing): GeoCore `internal/wargame/sight` (a port of `analyseSight` / `sightTo`) and the models
  `detect` (an OP's chance of seeing the En on each approach), `dronewatch`, `look` (where an OP is worth most before the
  first decision; proposes up to three high places) and `exposure` (Own moves in the En OPs' view). Gather reads Own OP /
  outpost / UAS points as each course's sensors (`SENSOR_KEYS`) and the En's OP points as his fixed posns (role `op`, in
  no option's force). The mean time to detect is the user's input (user, 30 Nov 2026: no book gives it), as are night
  reach and drone figures: `wargame.inputs` (`detect.meanTimeMin`, `detect.nightRangeM.<kind>`, `drone.<figure>`).
  Target heights are `WargameDoctrine.json sight.targetM` (E). `fixtures.mjs` adds 120 `sightTo` cases (no difference).
  **Phase 4** (1 Dec 2026, obstacles, reserve, supply): GeoCore models `obstacle` (each obstacle and the course's all
  together: the book's breach, IBB p 468, or the way round; "passes between them" when the panels leave gaps),
  `interdict` (bridges to blow, sets of up to 3 among the best 25, the cost to Own moves and supply), `reserve` (sites in
  depth, least worst time at 9 runs in 10), `release`, `supply` (rations / POL at 1st line from LSF p 23; other classes
  only on the user's `supply.<class>.stockT` / `rateTPerDay` / `supply.lift.*`: no book gives consumption by posture),
  `msr` (max flow / min cut on the road network, the weakest link and the way round) and `casevac` (LSF pp 47-50; load
  from `casevac.perDay` or `casevac.intensity` with ORBAT strengths), on a coarse whole-area grid (`grid.Coarse`) that
  keeps bridges (rules.json kind `crossing`) as gaps. Gather reads Own minefields / DCBs / wire (`OBSTACLE_KEYS`),
  bridges labelled Dml / reserved, the nearest supply point (`SUPPLY_KEYS`) and Medical Facility symbols; contract
  additive (an obstacle `line`, the `supply` object). Battle clock Supply lane; map styles for each. `run.mjs` 146, with
  the service 170; `doctrine.mjs` 172.
  **Phase 5** (1 Dec 2026, break my plan, courses compared, to the Aprc): GeoCore `finding/discovery.go` (fails-when:
  the smallest set of up to three conditions holding most failing runs, `discovery.*` M), levers on each move decision
  (`model/levers.go`: release earlier, the reserve at its best site, the bridges blown; shown only beyond the spread,
  `lever.*` M), model `aim` (each course against each En option: moves in time once seen, delayFor, reserve test;
  combat tests listed as not judged), `model.Measurer` and `POST /wargame/v1/compare` (gates first, measures apart,
  better only beyond the 8-in-10 ranges and the smallest real difference, maximin / regret, ranking and flip point only
  under the user's weights). PAMS8: Compare view (weights 0-3 per measure, none proposed), Fails when and Levers in the
  Finding view, Copy for the Aprc (`WargameFormat.aprcText`; a box to copy by hand when the clipboard is refused).
  **Phase 6** (1 Dec 2026, fires, air, AD, combat): a combat model runs only when every coefficient is cited and
  checked (`doctrine.Figure.Cited`); else it is off (`/info` `needsFigures`, a `f-needs-<model>` watch with no number;
  WargameDoctrine basis **N** = still needed, value null, `searched`). On: `fires` (time in each gun area's reach and
  each killing area, rounds at the ORBAT's `rofRpm` against its first line, `fires.shiftMin` 1 min FM 3-09.21 p B-11),
  `adcover` (air avenues seen within slant range / ceiling at both ends of the band), `airsupport` (SD Vol II pp
  12.1217-12.1221, IPB Annex A 5 km, held in haze / fog), `ratio` (Coys and tanks apart vs 3 : 1 IBB p 248, C attk 1 : 1
  AMP p 1.11). The library holds no kill rate, kill chance vs range or Lanchester coefficient; by the owner's ruling (1 Dec
  2026, "use whatever you have now") the rest run on the nearest figures, each stand-in an E decision said in the
  finding: `attrition` at LSF p 50 planning casualty rates (all-ranks ORBAT strength, intense in contact, the En at the
  same rates; the Lanchester path, `model.Alternatives`, waits for cited kill rates), `breakpoint` at TC 3-09.81 p 3-22
  (10 % neutralized, 30 % ineffective), `salvo` on the Stinger's 70 % (IBB p 81, the stand-in for other missiles, one
  aircraft a launcher, AD guns left out). Gather: gun areas / AD sites of built plans
  (`pbMeta.arty` / `.ad`), killing areas (25242300 / 25242302 / 25151300), `guide.ipbAir()` avenues (an LLTR only with
  its band). Air view, Losses and *Off: needs figures* tiles, Fires and Air lanes. Contract additive (`fires` items,
  `air.avenues`, `needsFigures`). `run.mjs` 160, with the service 199; `doctrine.mjs` 357.
  **Phase 7** (1 Dec 2026, a new report, an order, a branch): GeoCore `POST /runs/{id}/branch` (`run/branch.go`): a new
  run from a clock time of a run that has ended and is held, with a `report` (unit / kind seen within `errorM` at
  `seenAtH`, or the `option`; confirmed / likely / doubtful), `orders` (a unit to a place now, or a planned move set off
  now: `trigger.atH`, the move then a measure "in time n in 10 at that release") or a lever's `change`. Model `tracker`
  (M25) draws each run's En option from the priors; a report weighs the parent's runs (agree: the run's lead within the
  error then) and systematic resampling draws them again (`report.weight.likely` 0.25 / `.doubtful` 0.75, E: the books
  grade reports with no number); what has happened is kept (`model.Timed`), the rest drawn afresh on the branch run's
  stream. Only what the change touches is prepared / stated again (`model/scope.go`, per-model draw and outcome spans
  in every run); a report no run agrees with gives "No run agrees" and the reach from the sighting. After a report an
  option no run is on drops out of the moves' deadlines; a unit moved by a lever loses its drawn routes. Status
  `branch` (weighed, restated / reused / reprepared), finding set `changes`. PAMS8: the Report view (pick the place,
  drag an Own unit's handle to order it, set planned moves off), the branch's Board (what changed, Back to the parent),
  "Try it" on a lever, the decision alarm (`wargame.alarmMin` 30 min). `run.mjs` 169, with the service 218.
  **Open items settled and changes A, B, C built** (1 Dec 2026; every figure's `note` in WargameDoctrine.json says
  "Confirmed by the user"): **Send to the Aprc** puts the forecast into the Aprc sheet as drafted paragraphs
  (`GroundAppreciation.takeDrafts('wargame', …)`, pure `AprcModel.takeDrafts` / `keepTaken` / `dropDrafts`, source
  `wargame`; heading Wargame Forecast in COURSES before Course Adopted, a sub-paragraph per finding, each a proposal;
  `WargameFormat.aprcDrafts` gives the same words as `aprcText`); Gather checks **each built plan on its own**
  (`DeploymentBuilderEngine.checkCourse` → `PlanBuildTab.checkRecords`, headless, the tab's last check untouched;
  `BuildInput.checks`) so every course has its own gates and moves; chapters 18-23 in `MS/Docs/README.md`.
  `run.mjs` 180, aprc-test 427.
  **Phase 8** (1 Dec 2026, cells, batch, forecasts against results; every phase of `Wargame_Plan.md` now built):
  GeoCore roles per address (`api/access.go`: Blue / Red read only their own picture and runs, a game's truth runs
  White and admin only, tested at every address with every role), `internal/wargame/game` (one seeded truth = run 1 of
  a run of two; the game holds the En option; pictures from detect / exposure plus each cell's report delay; orders,
  White's clock, injects and rulings with a required reason, the record, per-cell streams), `internal/wargame/analyst`
  (batches, actuals, `GET /calibration` with proposals written for the user, never to a doctrine file). PAMS8: the
  board's **Cells** view (`WargameCells.ts`; the cell is `whoami`'s answer), the after-action table
  (`WargameFormat.afterAction`), the picture on the map (`pictureState`, unit `note`); the **Analyst** view (2 Dec
  2026, `WargameAnalyst.ts`): Batch (the parts as rows checked before sending, a row per variant with Open, a column
  per decision, what moves each decision; month varied = sent without D Day, said; an En option's prior varied, the
  options not varied share what is left: GeoCore `analyst.sharePriors`, the board's `WargameFormat.sharePriors`
  checks each combination first, variant `priors`), What happened (a box per ranged finding in its unit), Calibration
  (verdicts, proposals, Copy the report). `run.mjs` 247 (316 with the service), `doctrine.mjs` 373.
  **Rain odds** (2 Dec 2026, data gap 1 closed): the bundle's rain grid (`rain/`, `grotbc.rain`; pipeline `rain.py` from
  the NOAA GSOD daily records, `add_rain_to_bundle.py`; monthly `r10_MM` days of 10 mm or more, `wet_MM` wet ground = a
  rain day and the 2 after; `WargameDoctrine weather.rainDayMm` / `wetDaysAfter`, E on FM 5-33 p B-5 and ETCCDI R10mm).
  Ground "odds" with no `pWet` takes the month's `wet_MM` at the area's middle when the service's `info` bundle lists
  `grids: rain` (GeoCore validation, weather model; board Gather `rainOdds`, Analyst batch). `run.mjs` 251 (320 with the
  service), `doctrine.mjs` 383.
  **Bridge classes** (2 Dec 2026, data gap 4; the user: "use whatever you have, users can be asked about when certain
  bridge comes into question"): the map's class, the weak list (`network/weak_bridges.json` by pipeline
  `weak_bridges.py`, below class 50, `road.weakBridges`) and the planner's classes (scenario `bridges[]`: bridge
  symbols labelled Cl 60 / Class 40 / MLC 70, answers kept in `pamsExtras.wargame.bridges`, `wargame.bridgeClasses`)
  on the road network and the ground grid alike (`road.bridgeSnapM` 150 m); tracked columns refuse unrecorded bridges
  across country too; **Bridges to confirm** (`f-bridges`, finding `asks`, map style `ask`) asks for a bridge's class
  when it would give a tracked move a quicker way (`road.bridgeAskMin` 10 min) or its only way; the Finding view's
  Give the class box. `run.mjs` 257 (326 with the service), `doctrine.mjs` 394.
  **Drone figures** (2 Dec 2026, data gap 2; the user: Own and En): the ORBAT holds no drones; `WargameDoctrine.json
  drone.types` holds Searcher Mk I / Mk II and Heron (KYE-2019 pdf 202) and the RQ-11B Raven (ATP 3-90.5 p 8-27), and
  `drone.held` the En's UAV Bty 16 / Tp 8 (pdf 199). A drone whose label names a type takes the book's figures (a bare
  "Searcher" names no mark), a band at its low end for Own and its high end for the En (`drone.bandEnd` E); precedence
  `drone.<id>.<figure>` > book > `drone.<figure>` (Own) / `drone.en.<figure>` (En); height and reach stay the user's.
  The En's drone points go as scenario `enSensors` (contract additive, ids `ed1`...): GeoCore `dronewatch` v2 (control
  range, ceiling, launched where drawn, share of each Own move seen) and `exposure` (an observer for the share of the
  time on watch, `detect.meanTimeMin.drone`); the ground read takes them in. Board: `droneTypesFrom` / `droneTypeOf`
  (the service's word rule) read the local doctrine, the **drone** gap lists per drone only what the book leaves out,
  map styles `drone-en` / `drone-en-orbit`. `run.mjs` 272 (345 with the service), `doctrine.mjs` 590.
  **Phase 9** (3 Dec 2026, the Own attack timed, the En counter-attack; `23-wargame.md` "Phase 9"): GeoCore model
  `assault` times an attack course from H phase by phase: the leave from the Assy Area (a decision, the march on the
  ground with the plan check's spare), on / taken / reorganised per Obj at the books' single figures (PlanDoctrine
  `attack.*`: FUP 5 min, 3 min a 100 m, fighting 90 / 60 min or `ph1Hard` / `ph2Hard` with bunkers, reorg 40 min), a
  later phase's H2 and its gap (IBB p 176 c), done before first light by night (IC s68 p 334), the race against each En
  C Attk (not a fight) and the aim's `capturedBy` (nested Objs: the nearest centre). Gather reads `Course.attack` from
  each attack check's groups (Obj, FUP, SL, `after`, phase lines; axes from the arrowhead; assault units by role, label
  or the nearest two up; Assy by role, else a 2525D Assembly Area behind the FUP within 8 km, IBB p 180; an Obj from an
  En posn named "En ..."), the En's C Attk options from his C Attk arrows and his units within `attack.counter.fromM`
  beyond the last Obj, each `reaction: { from: 'H', echelon }` (WargameDoctrine `reaction.rowByEchelon`: a Coy or less
  GSP p 83 35-40 min, a Bn IDD p 5 2-4 h, a Bde 4-6 h, a Corps not timed), and `capturedBy` from the Aprc's `limits.by`.
  Board Start counts, clock legs, map `atk-*`, THE ATTACK in the Aprc text. ex2 / ex7 / ex9 carry it; the agreement
  `fixtures.mjs` adds 12 attack cases against `PlanAttack.attackTimes`. `run.mjs` 297 (370 with the service),
  `doctrine.mjs` 603.
  **Part C** (3 Dec 2026, the defence examples with their moves): the eight defence examples' courses checked with the
  terrain in the harness (dev only: receiver `tools/wargame-test/terrain-checks.mjs`, harness script
  `terrain-checks.browser.ts`, reports kept in `terrain-checks/<id>.json` with the plan file's sha256; the tab at its
  defaults, its tile cache raised to 1024 while it runs); `make-examples.mjs` takes each one's Own moves from the
  report's what-if and writes it twice (user: "both ... can be used"): `exN.json` gated geometry only (every course
  plays its moves) and `exN.terrain.json` gated by the terrain check (a course with a failed row is stopped); index
  `terrain`, `terrainFile`. Start view **Gates** chips, setting `wargame.exampleGates` (geometry default),
  `useExample(id, gates?)`, `WargameFormat.exampleFileFor`. Plan files unchanged; ex4 (a delay), ex8 (no unit for its
  Sup posns) and ex11 (moves blocked on the ground) have no moves. `run.mjs` 354 (427 with the service).
  **Phase 10** (3 Dec 2026, the Own withdrawal and delay timed; `23-wargame.md` "Phase 10"): GeoCore model `withdraw`
  (contract additive: `Course.withdrawal { kind night | day | delay, steps, groups, posns, bl, denyH, noMoveBeforeH }`,
  `EnOption.followUp { from }`): by night each group leaves at its step of the programme from last light
  (PlanDoctrine `withdrawal.programmeMin`, IBB s75 pp 379-380), moved with the Aprc's time of denial; by day and in a
  delay each posn is held until the En's lead is within its longest direct-fire weapon's reach (WargameDoctrine
  `withdrawal.holdRule`, E) or a phase line's DTG; walk to the EP, embus, drive through the passage points (queues at a
  shared one); the En follows on through the posns at the IPB rates (by night from **`wargame.wdrFollowUp`**: first light
  by default, the final abandonment, or when seen; by day and in a delay from H), his infantry on foot where his
  vehicles have no way on (E); clear of a line by a time (the line read run on past its ends, E) and the latest
  thin-out; the delay gained; `aim` judges `clearOfLineBy`. Gather reads a built withdrawal recipe's roles and its plan
  check's routes (`readWithdrawal`, `wdrKindOfRecipe`); THE WITHDRAWAL in the Aprc text. Examples ex12 (Bn by night),
  ex13 (Bde by night, its denial 2 h too late), ex14 (Bn by day); ex4's En moved to the front. A withdrawal or delay has
  no geometry gates (the tab checks one only with the terrain). `run.mjs` 414 (487 with the service), `doctrine.mjs` 635.
  **Phase 11** (3 Dec 2026, the water crossing and bridgehead; `23-wargame.md` "Phase 11"; Phases 12-14 follow, one
  session each): GeoCore `assault` v2 lifts a crossing's phases by M2 boat (PlanDoctrine `crossing.boat*`, Annex Q p 467:
  waves, the water line the phases at H's start line, a later phase marching on from its landing past the bund,
  `landingOn`) and model `crossing` times the engineers from the break-in (every phase at H has its Obj; the user's
  ruling, IBB S46 para 24 b p 240; Check my plan starts at H, said), the raft, the M2 bridge set for the bridge site's
  gap, the tanks by the Cl 50 bridge or raft, the lanes from H (`WargameDoctrine crossing.nextPlMin`, Annex Q para 4),
  each by the light of each minute (the moon worked out by `geo/moon.go`, moonlight while up and half lit,
  `light.moonlitFrac` E; no D Day = dark night; pro rata across a change, `crossing.proRata` E); findings `f-x-<c>-*`
  (boats, eng, raft, bridge, tanks, lanes, by H+3:30, before each En C Attk, before first light, site under observation).
  Contract additive (`Attack.crossing`: obstacle line / width / `bridgeWidthM`, places, bridges, holder, minefield,
  observers, bh). Gather `readCrossing` (a built crossing's roles and its check's reading of the water); THE CROSSING in
  the Aprc text; map `atk-boats`, `x-*`. Examples ex15 (Bn by night) and ex16 (Bde by moonlight through a minefield) on
  the UBDC, H on the water (`pivotRole: 'xTgt'`). Agreement `agree_cross_test.go` with `PlanCrossing` (0 min apart).
  `MovementGuideWater.chainLine` no longer folds a canal onto itself. `run.mjs` 451 (529 with the service), `doctrine.mjs` 658.
  **Phase 12** (3 Dec 2026, the advance to contact; `23-wargame.md` "Phase 12"): GeoCore model `advance` times a built
  advance (`Course.advance`: axes, SP, echelons front first with their units and places at H, bounds / RLs) on the
  ground stretch by stretch (WargameDoctrine `advance.rate` E: a road stretch at MoveDoctrine `road.speeds` with the
  `road.halts`, SD Vol II p 14.1402, else the IPB rate for the going), each echelon from where it is at H keeping its
  distance (`advance.order` E), the leading troops going on at bounds (`advance.boundHaltMin` input); contact with En posns
  (the ORBAT's longest direct-fire reach, else `advance.meetM` 2000 m E) and the En moving toward it, the rear elements up
  (IC s61 p 261), the water on the axis (C Tps hold the crossings alone; a bridge below Cl 50 or unrecorded holds the
  tracks and asks its class), the light; findings `f-adv-<c>-<axis>*`. Gather `readAdvance` (built `-advance-` recipes;
  the axis run on past its head to the nearest En on its line; flank guards not timed); on an advance En posns drawn hold their ground (`wayForce`:
  out of the En options' moving force). THE ADVANCE in the Aprc text; map `adv-*`. Examples ex17 (Armd Bde) and ex18 (Bn
  Adv Gd), fitted on the ground by the harness (`fitAdvances`, `/fits`, `terrain-checks/<id>.fit.json`, placed by
  `placerMerc`). Agreement `agree_adv_test.go` with `PlanAdvance.advanceSerial` (worst 0.11 min an hour). `run.mjs` 501
  (587 with the service), `doctrine.mjs` 705. When contact comes short of the axis's end the light finding races the
  contact; a range whose ends print alike is one figure (`spanWords`, `spanText`).
  **Phase 13** (3 Dec 2026, the covering troops' battle in the SZ; `23-wargame.md` "Phase 13"; SZB): a built C Tps plan
  (`bg-ctps-*`, `cbtgp-ctps-*`) is gathered as a delay with an `sz` block (`readCtps`: the mask posn, DL 1-3 as lines, the
  BHOL with its passage points, the KGs; each CAT / BG every DL in turn from its own, or every other in the narrow sector,
  its first leg on its drawn route; the plan check's what-if moves left out, said), a Div defence's SZ as its C Tps'
  delay beside the defence (named (L) / (R) facing the En; its Own moves timed against the En held, GeoCore timespace
  `szHeld`). GeoCore `withdraw` holds each DL by **`wargame.szHold`**: `turn` (default, 3 h from contact, SZB p 19 para
  31 a), `outflank` (his follow-up routed round the DL's quicker open end to PlanDoctrine `securityZone.ctps.enShallowDepthM`
  10-15 km, `sz.flankClearM` 500 m M), `reach` (Phase 10's); a DL's DTG overrides; the En's lead held at the DL's reach
  meanwhile (`sz.holdLead` E); findings `-dl<k>`, `-kg-<opt>`, `-bhol`, `-losses` (own only, LSF p 50) beside Phase
  10's `-g<k>-back` (the mask race) and `-delay-<opt>`. THE C TPS BATTLE in the Aprc text; Start view chips; map `sz-*`.
  Examples ex19 (BG), ex20 (Cbt Gp, `max_area_km2` 4000+), ex21 (Div def in the desert with its SZ); agreement
  `agree_sz_test.go` with `PlanCtps.ctpsRows`. The ORBAT gives the CATs' unit types no weapons (each DL's reach the posn
  itself). `run.mjs` 555 (656 with the service), `doctrine.mjs` 744.
  **Phase 14** (3 Dec 2026, an attack read from its symbols alone; `23-wargame.md` "Phase 14"; Phases 11-14 all built): a
  course with no Check my plan (hand-drawn, or a built `attk` recipe) has its attack read from its own symbols:
  `symbolsAttack` (the axes, Coy arrows merged, the after-rule, the echelon by PlanCheck's `attackEchelonOf` /
  `strengthOfSyms`) read by Phase 9's `readAttack` with `strict` on (the user: the arrow, an Obj within 2 km of its head,
  an FUP of its own within 4 km and an SL within 1.5 km all drawn, else the axis is left out and said, its followers too;
  units and Assy keep Phase 9's fallbacks); kind `attk`; no gates, said. Contract additive: `Attack.from: 'symbols'`,
  `leftOut[{ label, lacks }]`, `AttackPhase.read { units, sl, obj, assy? }`; GeoCore `assault` v3 timed alike, a watch
  `f-atk-<c>-read` first (how each phase was read, what was left out, the check's rows not judged; map `atk-read`), every
  other attack finding ending "Read from the symbols (no plan check)." Example ex22 (Plan 7 as drawn, an Assy Area
  added, no check). `run.mjs` 575 (684 with the service), `doctrine.mjs` 744.
  **Audit fixes** (4 Dec 2026; `23-wargame.md` "The audit of 4 Dec 2026"): Gather keeps a snapshot (`mapKey` of the plan,
  the settings, the Aprc, the guide, the plan check); once the map or a setting changes the Start view says what and Run
  waits for Gather again (`staleReasons`); the Board says what its run was gathered from. The Start view reads back what
  the run takes (`preflightRows`: H and zone with their source, D Day or the month taken, window, ground, visibility,
  data versions, gates per course, En priors, runs, seed). Steady needs `stream.steadyChecks` (1; 2 was measured on
  the 22 examples and moved nothing) checkpoints in a row agreeing on odds, deadlines, ranges, fails-when, why and
  levers (GeoCore); Auto at its cap is `capped`, "the cap, not steady". A course no gate judged is "Not checked", kept out of Compare's ranking unless asked (`rankUnchecked`). After
  a restart **Replay from the recorded inputs** (GeoCore `POST /runs/{id}/replay`). Tabs Start / Board / Compare /
  Report, Finding while open, More ▾ (Air, Cells, Analyst); text 14 / 13 px. `run.mjs` 596 (709 with the service),
  `doctrine.mjs` 747.
  **Ways on the map and Play** (4 Dec 2026; `23-wargame.md`): GeoCore `GET /runs/{id}/tracks` reads its own picture at
  every step of the window (the bands left out, `model.BandsOnly`) and sends each unit's way once (points where it turns,
  stops, starts or changes state; within 10 m of the picture). The map (`WargameMap`, pure `WargameTracks.ts`) draws every
  way dashed ahead and solid to the clock time, the clock's hours where it moves, an arrow at its end, the unit at its
  head, moved in place as the slider moves; the clock's ▶ Play runs it at `wargame.playSpeedH` (1 h a second; speeds
  15 min/s to 8 h/s), the En's areas read as it goes. `wargame.tracks`, `wargame.trackTimes`. The plan's own symbols do
  not move. `run.mjs` 608 (724 with the service).
  **The En attack timeline** (5 Dec 2026; `23-wargame.md`): a plan check's Own move ordered at one event of the En attack
  and done by another (`PlanWhatIf` trigger `orderedAt` / `dueBy`: readjustment E1 contact to E2 the En H, C Pen E3 the
  break-in to E4 Own forward Pls about to be overrun) goes as `from: { event }`, `needBy: { event, apch, fdl }`
  (`moveEvents`; `EnTimeline.at` = where the approach meets Own FDL), moves under shelling included; a check without
  one keeps `needBy.enAt`. GeoCore times the events per approach and run from the same PlanDoctrine figures
  (`model/timespace_events.go`; option matched within `WargameDoctrine events.fdlMatchM` 1,000 m, M) and the finding
  carries `events`; the board, the alarm and the Aprc say "Order at E1 contact" (`WargameFormat.decideWords`), the
  clock's En lane shows E1-E4. Agreement `fixtures.mjs` `events` with GeoCore `TestAgreementEvents` (24 cases, worst
  0.5 min). `run.mjs` 619, `doctrine.mjs` 750.
- **Deployment Mgr Intelligent Deployment tab** (was "Build"; `PlanBuilder_Plan.md`; Phases 0–8 built 15 Nov 2026: geometry, terrain fit, Auto /
  Compare / J) — on by default (`features.planBuilder`; it loads nothing until the tab is opened), `planBuilder.*`.
  J while the plan rests moves the worst posn to better ground (never leaving the plan worse), Shift+J takes it back;
  Check → Compare layouts shows every layout fitted at the same spot (`fitLayout`, `rankFits`, `nextBestSpot`).
  Phase 4: the what-if (`PlanWhatIf.ts`, `node tools/planbuilder-test/whatif.mjs`): routes on foot round NO-GO at the IPB
  rates to the alternates, a Sup posn per secondary approach and a C Pen posn on the main one (planned, dashed), each
  timed against the enemy's lead element, in the trigger table (Check, Copy as Text); his times start no nearer the FDL
  than his FUP (a threat marker inside it is his direction only) and his infantry pay the climb in the mountains (MW p 81);
  an own move no short detour gets round takes the least-cost way on the ground, as his approach does. "Moves in time" is laid
  out (each move with both times, Why, Fix; `Check.detail`) on the card, in the Check step and Copy as Text. Built-plan labels 7 pt
  (`planBuilder.labelSize`). **Enemy and ground** (`PlanContext.ts`, `PlanDoctrine.enemy` / `terrain`): En force Coy / Bn /
  Bde / Div (Auto one up in defence, 3 : 1) sizes the approaches (he attacks on the corridors of the level below, IPB p 7)
  and the force ratio; En type Inf / Mech / Armd sets his going, rates and FUP (IBB pp 201, 214); Ground Auto / Plains /
  Obstacle / Desert / Mountains (Auto read off the bundle where the plan rests) sets frontages (a Bn: normal 3-5 km in the plains, IBB p 277, an extended frontage there warns, IBB S59; extended in the desert and mountains, DW p 24, MW p 148; an obstacle IC s113; a desert attack by day twice the night assault frontage, DW p 47), gaps, flanks,
  foot rates and the layout tried first. Phase 5 **Check my plan** (`PlanCheck.ts`; the tab's Build a plan / Check my
  plan switch): reads the selected symbols, the last placement or all (`SerializationEngine.planRecordsOf`, Mgr
  `readDrawn`), maps roles (label, SIDC, size; planned = D line; outline; front from marker > enemy symbols > arcs /
  minefields / covering troops), runs the same rules check-only; `node tools/planbuilder-test/check.mjs` (86, on the
  12 Bde Def test fixture, Bn Def and Div Attk samples; the 12 Bde Def is off the Templates list, in tools/planbuilder-test/fixtures). The ground shapes a built plan (user's sketch, 15 Nov): a Battle Posn's echelon
  mark sits on its **rear** side (`BP_SHAPE`); posns move a short way up to higher ground and their curves (CTRL_PTS)
  follow it, off NO-GO and water (`fit.highGround`, `fit.outline`); an attack axis bends round NO-GO on foot (CTRL_PTS,
  BASE_LN_PTS width) and the assault's pace along it is timed. **ORBAT wired** (`PlanOrbat.ts`, `planBuilder.orbatUrl`): unit
  type chips (Std / Mtn / MIB / ABIB ... and the FC / Rangers Wings; 3-Coy types not offered on a Bn plan; a Coy or Pl plan
  takes the chosen type's rifle Coy or Pl, `unitForPlan`; a Bde plan the Inf Bde / IIBG / Indep Mech Inf Bde Gp), every own
  arm file read as one list (`mergeOwn`, 358 units) so a child in another arm's file is found, ranges from the unit's weapons, its ATGM pairs sited on
  the tank approaches + AT cover row, a mounted reserve for APC units, force ratio own Coys vs the en unit of Sec 13, the
  minefield in time (engr p 439); `node tools/planbuilder-test/orbat.mjs` (88). **Tanks in a Bn defence** (`PlanTanks.withDefTanks`, `Recipe.defTanks`, Tanks row 0-3 Sqns):
  leaguers beside the reserve (MIB p 68), the Sqns the C Pen force at tank rate (`PlanWhatIf` `tk-cpen-*` triggers), Tank leaguer row, counted in
  the force, read back by Check my plan (`pbMeta.defTanks`); Tps on a Coy Def; the first unit also to the Sup posns; Tank AT cover row with
  the gun at `atFramework.tankGunEffM` 2500 m (basis E: Sec 1, re-read unlocked on 19 Nov, prints a gun range only for the Al-Zarrar; IC s105 para 21c: tanks in defence counter-attack, AT weight only where inescapable) (`tanks.mjs` 86). The tank Sqn with an attack is the ORBAT's (`tankSqnOf`, 14 tanks, `Recipe.tankSqn`;
  counted in the force ratio; gun ranges are printed for 1 of 13 tanks, so the doctrine's stand) and the IABG / Armd Div are Bde / Div
  types. **Artillery** (`PlanArty.ts`, Arty row on Bn Def / Attk): a Regt or Bty from the ORBAT, its gun area (PAA) laid in GunDoctrine's
  band behind the FDL / FUP (`gunRulesFrom`), Arty reach (DF Tgts, his FUP; Obj and LOE) and Gun area on the bundle's `gun` going;
  read back by Check my plan (`pbMeta.arty`); on the crossings too (a Div bridgehead takes a Div Arty, one gun area a Regt,
  `ownDivArties`, `gunArea2`...); **G** while a Bn plan rests sites the gun area with `GunDeploymentFind.findGunAreas` on its own
  `SiteBundle` (Gun site row; `GunDeployment.ts` untouched); `node tools/planbuilder-test/arty.mjs` (41). **AD** (`PlanAD.ts`, AD row:
  an AD Bty / Regt as fire units sited round the VPs (in the desert the reserve first, DW p 63): bridges, gun areas, HQ, Assy, reserve; AD cover; `PlanDoctrine.ad` E; `ad.mjs` 21).
  **Air lift** (`PlanAvn.ts`: the Air Aslt Bn by the Air Aslt Sqn, waves and build-up; `PlanDoctrine.airAslt` E; `avn.mjs` 10).
  **AT on the Obj** (`PlanAttack.atOnObj`: an attack's ATGM pairs, the AT Coys grouped, facing his counter-attack ways in); G sites a crossing's gun areas too; `bn3-cross-two-up` (Lt Cdo).
  **Advance** (`PlanAdvance.ts`, OoW Vol II Fig 2: an Armd Bde advance to contact, echelon rows; on the ground the axis routed for tracks, its crossings and bridge classes, report lines and bounds, halting areas, the march timed by the Move Planner's road engine; RL apart and H set in the tab; Fig 2 read from the page text under the highlights; `advance.mjs` 42).
  Also a **Bn Adv Gd** (`bn-advance-one-up`: vanguard a Coy group, IBB Fig 12 night spacing, main guard 300-400 m back by night, flanks cleared 800 m by day, Bn HQ one bound behind the vanguard, tanks in it, who leads read from the country: IBB pp 133-150, MIB pp 81-84; `advance.bn.*`) and an **Armd Div on a broad front** (`div-advance-two-bde`: two Bdes on two axes, each routed and read, axes 3-8 km apart E: OoW Vol II pp 52-53, DW pp 35, 55; `advance.div.*`; `advanceKind`); halting areas sited on the ground right or left of the axis for cover, firm ground and entry (`siteHaltingAreas`, IBB p 160, OoW Vol II p 12, `advance.haScore` E). Second round of book gaps (24 Nov 2026, `node tools/planbuilder-test/gaps2.mjs`): a second obstacle beyond a bridgehead taken inside the BH line (OoW Vol II p 51, `crossing.secondObstacle`); an RR and its alternative in each forward locality of the Bn defences, row RR (IBB S8 pp 38-42, `atFramework.rr`); the Div Arty in groups behind each forward Bde on a Div defence (OoW Vol I p 83, `divArty`); AD sites on dominating features in the mountains (MW p 247, `adMountainRows`); the desert reserve share (DW p 26, row Reserve share judged in `groundNotes`); Mine gaps on the reserve's routes (OoW Vol I pp 38, 42) and the En quick attack 30-60 / 60-100 min from contact (MIB p 89) in the what-if; Check my plan runs `PlanMountain.layoutRows` on a plan built from a mountain recipe.
  **Inundation** (`PlanEngr.inundation` / `withInundation`, Inundate row on a Bn Def: engr table 20, pp 452-453). Engr Bn Coys
  shared out between Bns (`engrShare`, Engr Coys chips). **Engineers** (`PlanEngr.ts`, Engrs row on
  Bn / Coy Def and the crossings): an ORBAT engineer unit's Pls and MMLs in Mines in time (p 439), its bridging (AVLB, AM-50, ribbon,
  pp 427-432) as Engr bridging, ribbon rafts (pp 430-431) and its TAMs as Mech breach (p 451) on a crossing; **His Mf** on a Bn Attk
  (`withAttackMinefield`, `attackBreach`: Annex Q, the p 450 table, the engineers' Pls / TAMs, begun before H in the H-hour sum);
  `node tools/planbuilder-test/engr.mjs` (49). Fire lifts by the plan's own guns (`liftRings`); 3-Coy Bn Attk layouts (`bn3-attk-*`);
  AT groups by Pl on a Coy Def; the tank Sqn the phase 2 reserve; a Coy Screen by a Recce Sqn (`withRecceScreen`). 3-Coy Bn Def layouts for the Lt Cdo Bn (`bn3-def-two-up`, `bn3-def-three-up`,
  recipe `forCoys`; the tab shows the layouts for the type chosen, `_famIds`) and an **AT group** row on a Bn defence: 1-3 ATGM
  Coys of a LAT / HAT Bn grouped to it (`withAtGroup`, `pbMeta.atGroup`, read back by Check my plan). **Phase 6 attack** (`PlanAttack.ts`): Bn Attk
  right / left flank (BOF fixes the front) beside frontal (warned, ranked last unless no flank is feasible: user); finders
  for the FUP (dead ground), SL (linear feature, clear run, beyond the last lift), BOF (sees the Obj, off the axis), Assy
  Area (hidden, road, outside thermal sights); H-hour sum with fire lifts (IC s66); his MSR choke and weighed Lt vs Rt
  factors (`attack.compareWeights`); Day / Night with the Night March chart.
  **Two phases** (`PlanPhase.ts`, Task step Phases 1 / 2, `attack.phase2.*`): any Bn Attk layout gets Obj 2 behind Obj 1 (on a hostile
  posn drawn there, else his high ground, else 1.5 km behind), the follow-up C, D Coys round Obj 1's flank (not through it) to
  FUP 2 and onto Obj 2's flank (IBB p186), Obj 1 the firm base, the mortars stepped up, H2 timed from Obj 1 falling (Ph 2
  timing, IBB p176 c); **Ph 2 by** chips or **R** while placing: C, D Coys (no Bn reserve: tell Bde) or C Coy with D Coy the
  reserve; **P** while placing: one phase or two; Check my plan reads a later phase (an axis from beside another's Obj);
  `node tools/planbuilder-test/phase2.mjs` (127). **Phase lines and Ph 2 through** (28 Nov 2026, the user's traces and the IE
  solution): every phased attack (Bn, and a Div's PH-I / PH-II) draws PH-I, PH-II ... (`PlanPhaseLine.ts`, recipe slots
  `rule.phaseLine`): the Phase Line symbol across the whole attack beyond each phase's objectives, square to the direction of
  advance (IC s66 para 8 h p 309), a curve through 5 CTRL_PTS (DRAW_TYPE 2, `attack.phaseLine.*`), on the ground each point
  traced onto the road / track / canal in reach so the line turns with it (row "PH-I on the ground"); the H-hour sum's times
  ride on its ends (DTG "Comm H", EDTG "Compl by H+1:14"; `withPhaseTimes`). Phase 2 goes **through** Obj 1 by default
  (`attack.phase2.method`, U): FUP 2 on Obj 1's far side, PH-I its start line (no SL 2), the axis on to Obj 2, a **BOF (Ph 2)**
  of its own (`bof2`, the Req's "BOF for Ph 1 and Ph 2"); **round the flank** kept (Ph 2 from chips, **B** while placing,
  id `-2phf`). Check my plan reads a phase line as a later phase's SL and accepts "through".
  **Coy arrows** (on by default, `planBuilder.coyArrows`, the Coy arrows chips; `PlanCoyArrows.ts`): a Bn attack draws each
  phase's two assault Coys as their own Main Attack arrows (A, B Coy; C, D Coy; A, B again in Ph 3), side by side in the Bn's
  assault frontage (IBB S47 para 17 a p 248), each onto its own part of the Obj: CTRL_PTS a 3+ point centre line offset from
  the Bn axis (so MainAttack draws its curve and turns where the axis is laid round NO-GO), BASE_LN_PTS the width,
  HEAD_RATIO `attack.coyArrows.headRatio`; the Bn axis is kept for the sums (`noDraw`). Check my plan reads a pair as one axis
  (`mergeCoyArrows`: roles axisL / axisR, or two hand-drawn arrows side by side).
  **Bn defence obstacles as the user's trace** (28 Nov 2026, `PlanObstacles.ts`): the protective minefield (mixed AP + AT,
  25270707) wrapped round each forward Coy's curved front 200 m out (IC s111 p 651), 250 m deep (IC s107 p 596), patrol
  lanes between the panels (IC s74 para 18 a p 394), its open flank closed, the depth Coy's open flank too (para 19 c p 395),
  never beside the reserve; DRAW_TYPE 1 bends each panel with the posn (rule `wraps`, `standoff.protectiveWrap`); a **Screen**
  (25342203) 1 km ahead of the FDLs with a Pl of the depth Coy in its gap (rule `screenOf`; IBB S54 para 4 c pp 284-286, AMP
  p 1.2). Mines in time counts the panels' length. Screen.ts's kink now turns with its line. His **counter-attack** onto the last Obj (`PlanAttack.counterAttack`,
  `attack.counter.*`, IBB p189): ways in from his depth, dead ground named (LP and DF), a DF target on each, drawn on the map;
  `attack.mjs` (42). Save Plan keeps a built plan's roles (drawEss `PB`, `SerializationEngine.planDocument()`). **Tanks**
  (`PlanTanks.ts`, Task step None / Fire sp / Close sp, **T** while placing, `attack.tanks.*`): FUP (Tks) 2.5-3 km out (IBB p214),
  Close sp on its own axis converging on the Obj timed to the infantry's assault line (p187), Fire sp to fire posns by the BOF
  (p214 option a, night range 800 / 1600 m), who leads from his fields of fire (S35 pp 145-146), tank going on tracks;
  `node tools/planbuilder-test/tanks.mjs` (58).
  **Phase 8 ambush, patrol, recce** (`PlanSmallOps.ts`, figures `PlanDoctrine.smallOps`, recipes `pl-ambush-*`, `pl-patrol`,
  `pl-recce-*`; recipe `pivot`, `SMALL_TASKS`): wrapped over the Movement / Platoon Guide engines, their card APIs unchanged.
  Ambush: click the KZ on the road, aim up it toward him; the road read toward him (`roadAround` + `RouteScanner`), the spot
  scored and laid line / L / V (`MovementGuidePlans.ambushSiteAt`, the body of `ambushSites` for any station), better sites as
  blue rings; Target chips / **M** while placing. Patrol: click the SP, the second click is the Obj (the Mgr hands the aim
  point to `onGhost` / `prepareCommit`); `planPatrol` + `patrolCard` on routes straightened to night legs; FRV, bounds, the
  route card (legs pulled onto night features, `snapLegEnds`; bearings grid, mils, magnetic with `planBuilder.gmaDeg`).
  Recce: SP, then the NAI; OPs picked for what each adds to the view, routes in dead ground. **J** on an ambush takes the
  KZ to the better site (Mgr `moveAnchor`), Shift+J back. **Coy Screen** (`coy-screen`, IC s73 pp 378-381: click the Wdr RV,
  aim at the ground in front; posts on the ground that sees the main posn, no further forward than needed, laterally with
  intervals, covered ways back, 2525D Screen) and **Pl Area Ambush** (`pl-ambush-area`, IC s44 p 152: central site plus an
  outlying Sec ambush each way along the road). Check my plan reads a built ambush, patrol, recce, screen or crossing as
  drawn with the build's rows (`checkSmallOp`, `checkCrossing`). `node tools/planbuilder-test/smallops.mjs` (107).
  **Phase 7 crossing and bridgehead** (`PlanCrossing.ts`, figures `PlanDoctrine.crossing` from IBB S46-47 pp 231-246 and
  Annex Q pp 467-468, IC s70-71 pp 355-366; recipes `bn-cross-two-up`, `bde-cross-two-up` / `-four-bn`,
  `div-bridgehead-two-bde`): click H on the water, aim at the far bank; over the Movement Guide's Water engine (readWater /
  readReach, unchanged) the plan is re-laid along the obstacle (`ObstacleFrame`: x along it, y across from the bund), the
  bridge site moved to the narrowest, firmest place within 400 m, far-side ground that sees the crossing places found and
  the BH line reaching out for it (to 1.8 km, 2.5 km with four Bns, 6 km Div), boats / rafts / bridge / tanks timed from
  Annex Q by Light (Day / Moonlight / Dark night chips), the drift entry 2 x the width upstream. 2525D Assault Crossing
  `25271300` and Bridge `25271400` added to Symbols.json on the Bridge class; crossing places slide 150 m to better spots;
  the Mf chip adds his minefield 900-1000 m out with Breach lanes timed from Annex Q (`withMinefield`, `breachRow`). The
  mirror, **canal defence** (`bn-def-canal`, IC s85 pp 449-458, IBB S60-62 pp 328-339, Annex V p 483): laid along the canal (`canalPrep`),
  rows Canal / Higher bank / Bridges in sector / Marsh / Obstacle value. `node tools/planbuilder-test/crossing.mjs` (58).
  **Included 23-24 Nov 2026** (`PlanBuilder_Plan.md` "Included and enhanced"): every PlanDoctrine figure backed (D / R / calc
  refs checked by `verify.py`, E decided + searched, M settings; `recipes.mjs` fails on any unbacked one); **reverse slope**
  (`bn-def-rev-slope` / `coy-def-rev-slope`, `PlanRevSlope.ts`: crest on the 30 m elevation, FDL behind it within MG range,
  OPs / FPF on the crest, Fields of fire FDL to crest; IC s78 pp 429-431, IBB s69 pp 357-359; `revslope.mjs`); **withdrawal
  by night** (`bn-wdr-night`, `PlanWithdrawal.ts`: old HQ, aim back, new main posn; rear parties, RVs, EPs, routes back,
  intermediate posn beyond En field artillery and behind an obstacle (class grid + mapped canals / rivers), programme from
  last light; Check my plan `checkWithdrawal`; `withdrawal.mjs`; OoW Vol III re-read 28 Nov 2026, `OOW3_Review.md`, `oow3.mjs` 42: passage lanes and a contact point at every posn passed back through incl the new posn, Int Posn 2 and the new posn read on the ground (obstacle in front, view with the front's height over the ground ahead, flanks; the primary demolition belt on a river or canal within `withdrawal.beltWaterWithinM`), *Defiles on routes* (bridges, road crossings and foot NO-GO water on each route back, one shared crossing warns: pp 12, 28, 46, 55, 63), *Before daylight* (tonight's civil twilight at the posn against the programme and the drive back at `moves.vehNightKmh`: p 44), Check my plan reads a built `-w0` / `-w1r` variant as built; *Time and space* (`timeSpaceRow`, `oow3.mjs` 52): the depth old FDL to new posn at the En's contested rate (KYE 2019 `withdrawal.timeSpace.enAdvanceKmDay`, KYE now a PlanDoctrine source) against the delay ordered (tab *Delay* chips, `Recipe.wdrDelayH`) else the new posn's 36 h prep (OOW1 p 39), judged at the fastest, the hold more per posn when short; `oow3.mjs` 72: *Delay means* chip (Off by default) lays stay-behind parties, subsidiary belts and a road denial band (`withWdrOptions` means, `-m` id; pp 36, 56-57), *Civil population* (WorldPop people in the zone and routes through built-up areas, pp 68-70), *Weather* (the month's fog / haze / under-2 km days from the bundle's GSOD grid via `PlanGroundProbe.visibility`: a day withdrawal, p 9), *HQ by the artery* (a metalled road or signal centre within 1 km, p 65)); Coy Attk, Bde Def, Div Def, Bde Attk recipes; **Div Attk** and a **Bde on a ditch cum bund** (`bde-def-dcb`, three Bns up, `PlanDcb.ts`: GSP s26 pp 118-121) (27 Nov 2026, `div-attk-main-left` / `-main-right` / `-one-up`, pure `PlanDivAttack.ts`: GSP 1947 Inf Div in Battle s19 pp 84-91: two Bdes up with a main and a Sp attack on clear axes, the Div reserve behind the main attack, or one Bde up in mountains; rows Div formation (judged on the ground by `groundNotes`), Clear axes, Main attack, Div reserve, Tasks in Bns (two down: each Bde's Lt / Rt / Res Bn drawn, `divAttack.bnsInDiv` 9); Task-step chips Phases 1 / 2 (P: Ph 2 by the Div reserve from FUP C between OBJ A and B onto OBJ C, rows Div phases, FUP C from OBJ C, Ph 2 through the gap, Fresh reserve) and Prelim op (OBJ P on each FUP's ground cleared by the Res Bns, p 89), `PlanDivAttack.withDivOptions`; the Div defences carry the three echelons of s23 pp 104-109 and the Div reserve of p 122; `node tools/planbuilder-test/idb.mjs`, see `IDB_Review.md`); 28 Nov 2026 (`idb.mjs` 125 checks): **Bde Relief in Line** (`bde-relief`) and **Bde Passage of Lines** (`bde-passage`, `PlanRelief.ts`: GSP s29 pp 134-140, s20 pp 93-96), **Bn Anti-Heliborne** (`bn-anti-hb`, click the VP; `PlanAntiHb.ts` reads the likely landing areas round it, all round, with OP / obstacle / road block each, IAG and DAG: s28 pp 127-133; `antiHb.*` E), **Inf Div Advance** (`div-advance-inf`, `PlanAdvance.infDivAdvanceRows`: Annex H p 203 read from the scan, `advance.infDiv`; open country warns, p 76), withdrawal chips *Int posns* 2 / 1 / None and *New posn by* Fresh tps / Res Bde (`withWdrOptions`, GSP p 145; defaults as before), *Div approaches* on a Div obstacle defence (`PlanDcb.divApproachesRow`, p 119), the Div C Tps / SZ read `securityZone.divCtpsAheadM` / `divDepthM`; **three
  phases** (`threePhaseRecipe`, P cycles 1-2-3) and an Obj 2 the user marks; the tank Sqn's Assy area (MIB p 118; was "harbour") and its move; FUP (Tks)
  against the En ATGM range from the ORBAT; Corps bridging when the span passes the division's 84 m; the patrol's Night
  March chart. Plan Builder texts say En / Own, never his / he.
  **Layouts as the annexes draw them (27 Nov 2026,** user: "follow this layout in true sense"; `solve.mjs` checks the shapes): Bn two up = C Coy behind A, D Coy behind B, side by side, 3050 m deep (IBB Annex U App 6 p 481; was both on the axis); `bn-def-extended` (App 7: two Coys of three Pls up in a row, 600 m Pls 300 m apart, 800 m between Coys, slot `pls: three-up` / `plsAlways`); `bn-def-canal-three-up` (Annex V / App 8: three Coys 1070 m on the bank, 450 m gaps, D Coy + 2nd Line Force in depth, AA / BB dotted, Prot Dets beyond; layout via `isCanalLayout`) and `bn-def-at-ditch` (App 9, layout `ditch`, frontage from the forward Coys only); one Bn HQ (a recipe `hq` slot suppresses the solver's central HQ) and the click lands on it; posn outlines never curve into a neighbour. **Shaped to the ground, layout kept** (PlanShape.ts, `node tools/planbuilder-test/shape.mjs`; user, 27 Nov 2026: turning and stretching posns round features "messes up the whole layout", so that was taken out): posns keep the annex size and shape; each curve bends only by `fit.outline.scales`, off NO-GO / water / BUA and 40 m clear of the other posns' curves (`clearM`); a Vital / Imp Gr drawn on the map (`itgAt`, the tab reads them) brings the nearest posn within `fit.itg.reachM` (400 m; Coy plan 200 m) whole until it lies 100 m inside, and that move and the high-ground move are made only when the layout holds (forward gaps within the row, forward ahead of depth, a depth Coy still behind its Coy, depth within the row), else the Ground row says why. A canal layout lies along the water only when it runs at least `canal.acrossMinDeg` (45°) off the line to the threat; otherwise its Canal row fails ("runs toward the threat") and the plan is laid square to the threat.
  **Frontages by ground, cited (24 Nov 2026)**: own rows only (the Foxland rows of IC s113 / s114 and IDD are the En's):
  an obstacle Bn IBB Annex V 2750-4115 m (pp 483-485), a mountain Bn IBB's extended rows (MW prints no figure), a Coy 1200-1500
  m (AMP p 1.10), a Pl post 300 m (IBB Annex U App 7) with AMP p 1.3's 500 m most; the assault row by echelon
  (`attack.assaultRowByEch`: Coy 250 m, Bn two up 450-650 m, IBB S47 para 17 a p 248; Bde GSP p 86, desert p 87) judged by
  day and by night on every ground (`assaultFrontageCheck`: desert twice by day, DW p 47; mountains narrower, MW p 79; plains
  wider by day with no figure, OOW2 s9 p 36: warns, never fails); a Bde / Div beyond its row on extended ground warns
  (`frontageRowCheck`). No figure rests on the IBB p 277 margin tables ("Source: ARIB", a reader's note): check.mjs guards it. **Doctrine gaps (24 Nov 2026,** `Doctrine_Review.md`; `node tools/planbuilder-test/gaps.mjs`): `div-def-three-axes` (OOW1 Annex D), a Bn HQ in every Bn defence (IBB p 23), an AT Res in Bde / Div defences (OOW1 p 45), `groundNotes` (the mountain / desert / night / attack rules of MW, DW, MIB, IBB, OOW2 appended to rows, run last in the build, the fit and Check my plan), the mountain breach without lanes (MW pp 86, 106, 113), Mortars whole or split (IBB pp 54, 61), Coy RVs 200-500 yd (IBB p 381), crossing twin obstacle / regulated water / APC swim (IDD p 8, MIB pp 278-280). **Plan types (24 Nov 2026,** `Doctrine_Review.md`; `node tools/planbuilder-test/plantypes.mjs`, 78): `bn-delay` (`PlanDelay.ts`: DP 1-3 a 4.2 km hop apart, MIB pp 233-239, OOW3 p 29), `bn-wdr-day` (leap-frog through the depth, MIB pp 223-224, OOW3 pp 40-43), `bde-wdr-night` / `div-wdr-night` (`PlanWithdrawalFmn.ts`, OOW3 Annex P: two int posns, covering tps, flank guard, axes, Dml belt), mountain Bn Def ridge / penetrant / lateral / pass / valley and Bn Attk (Mtn) (`PlanMountain.ts`, MW pp 78-162), Bn Attk / Def (BUA) and the MIB Gp fixing force (`PlanBua.ts`, IBB S49 / S58, MIB s23 + Annex P); their rows through `PlanMountain.layoutRows` (build, fit, Check my plan). **Mountain Warfare re-read (27 Nov 2026,** `MW_Review.md`; `node tools/planbuilder-test/mw.mjs`): an uphill assault in mountains is timed on the slant with 1 h per 350 m of climb on the covering fire (MW Annex F pp 311-313; `HSum.uphill`); Ph 3 by recycled Coys warns (MW s17 p 210); Strong points and the mountain attack's Objective are read on the elevation (`readFeature`: each Coy posn's top is its Pl SP, overlooked by higher ground outside the own posns within 600 m, E; MW s12 para 9 p 152, s7 para 3 p 78). MW numbers its sections 1-25 straight through: cite s7 Attack, s8 Strong Point, s12 Defence. A mountain defence's row *Weapon angles* (PlanFit; Pl, Coy and Bn plans) judges each forward posn's angle onto the main approach, from the middle of its front edge, against the MG's 6° / 8.5° and the RR's 30° / 5° (MW p 221; RRs in the foothills, p 225), and *Rear area* (`PlanMountain.rearAreaRow`, MW s21 pp 232-237) names what of the rear area the plan holds and the infiltration measures to confirm; every mountain attack gets *Strong point drill* (groundNotes; MW s8 pp 101-121, warns by day, p 103). **Salient plans** (MW s9 / s14; `node tools/planbuilder-test/salient.mjs`): `bde-def-mtn-salient` (family Bde Def (Mtn): strong shoulders, the arch held lightly as Pl SPs, depth localities prepared (`cpen`, dashed), the Bde reserve central; rows Shoulders, Arch, Reserve central, Depth, Salient) and `bde-attk-mtn-salient` (Bde Attk (Mtn), MW Figure 4 p 131; Figure 5 the wedge `bde-attk-mtn-salient-wedge`, layout `salient-wedge`, rows Wedge, Flank fixed, Infiltration to the base, Reduce in parts: the arch fixed (`fix`, 2525D Fixation), the main and secondary attacks onto the base from both flanks, infiltration to the base (Infiltration Lane), three Assy Areas; rows Base or shoulder, Front fixed, Infiltration to the base, Assembly, Reserve per axis, Deception, Arty and DAA); figures `PlanDoctrine mountain.salient` (M). A formation's Reserve share counts its Bns only, never a Coy-size posn it draws. **Mountain Div** `div-def-mtn-valleys` (family Div Def (Mtn), layout `valleys`: a Bde on each valley, the reserve split into a group behind each, no armour, no SZ; rows Reserves split, Launch at once, Security zone; GSP s27 para 4 p 122, s39 para 11 p 176; MW pp 164, 169; `mountain.divValleys`). *Reserve reach* times every reserve slot to the posns in its `rule.reach.slots` and judges the slowest. In a mountain attack with AD, *AD on defiles* (`PlanAD.adDefileRows`, MW p 247) checks each narrow on the route to the FUP (`AttackFind.routeChokes`); *Mines in time* on mountain ground adds MW's pioneer rates (p 195) and the mine rules of pp 149-150, 171. Withdrawal checks (`withdrawal.mjs`, 37): int posn view and flanks, rear parties per approach (MG 457 m, OOW3 p 27), Coy check pts, BL, passage lanes through the int posn (OOW3 Annex Q, pp 19, 48, 67).
  **Map groups while placing** (5 Dec 2026, `PlanBuilder_Plan.md` "The map groups while placing"; the user's picks of
  `plan-builder-map-options.html`): a defence or attack placed with the terrain draws the ground round it in six groups,
  Shift+1 Fire, Shift+2 Key Gr, Shift+3 Apchs, Shift+6 Obs, Shift+7 Rds, Shift+8 Flanks (shown at first by task), **X** one
  side's approaches at a time, **Q** the labels, **`** all for now; ground dimmed while the mouse moves (layer
  `ms-plan-builder-map`), plan-relative lines, tags and verdicts at rest; obstacles green with a dark casing; the dock's
  On the map chips and the groups' fails / warns as ledger rows (hover lights the item). Pure `PlanMapGroups.ts` (rules
  reused: Approaches covered's reach, covered by fire ATP 2-01.3 p 4-15, crossing classes, fit.itg.reachM,
  fit.overlookedM), `planBuilder.map.groups.*`; `node tools/planbuilder-test/mapgroups.mjs` (73).
  **The plan's own labels** (5 Dec 2026, the user's pick A of `plan-builder-label-options.html`; `PlanBuilder_Plan.md`):
  one placer (`PlanMapGroups.placeLabel`, screen px, outward from the plan first, clear of the dock, unit symbols and the
  threat; leaders when moved; no room = left out, the dock lists it; placed again when the view rests): verdict discs on
  the posn outline's outer corner (`outerCorner`), one tag a posn with its late moves merged (`posnTag`, " +N"), a late
  move's chip with its minutes at its route's end, moves in time no number, zoomed out marks only (`wordsFit`);
  `planBuilder.map.labels.*` (merge, passMin, zoomOut, wordsMinGapPx). **Q** / the dock head's **Labels** / Check my
  plan's Hide the labels turn the words off (marks stay; the groups' tags go too). Same placer in Check my plan.
  **Evidence** (5 Dec 2026, `PlanBuilder_Plan.md` "Evidence and Compare that explains"): a Check may carry `ev`
  (data read, rule with book / page or PlanDoctrine path and basis, assumed, check on Gr, a place for the map; pure
  `PlanEvidence.ts`); the Check step's own **Evidence** tab shows the rows in two columns (the normal rows, the dock and
  the cursor cards unchanged; the Ground Guide G tab unchanged: user); Compare adds a Rank row (why each layout is
  placed), Assumed, map-lit cells and a **What differs** toggle. `node tools/verdict-coverage-test/run.mjs` (55).
  **En start and clear words** (5 Dec 2026, `PlanBuilder_Plan.md` "The En start and words that cannot be read two
  ways"): with no En marked (point, En front line / area, Ground Guide marker, enemy symbols) the En starts
  `planBuilder.threat.startKm` (1-12 km, 10 by default: the user) in front of Own FDL (chips in step 2 and Check my plan);
  a move's verdict carries its minutes (`PlanWhatIf.moveSpare`: "9 min spare", "in time by 7 min only", "6 min late");
  a posn with higher Gr in front is **Dominated**, the row **Dominating Gr** (was Overlooked / Exposure); a time on the
  straight line reads **Straight line** (not "Screen"). **The En attack timeline** (PlanDoctrine `moves.timeline`,
  `PlanWhatIf.enemyTimeline`): E1 contact (the En lead at the En FUP), E2 the En H (MIB p 89's quickest), E3 the
  break-in on Own FDL, E4 Own forward Pls about to be overrun (the En H + 1.5 h, IBB p 310 para 11 a; main approach);
  each Own move is ordered at one event and done by another (readjustment E1 to E2, IBB p 316 para 24, p 307 para 6;
  C Pen E3 to E4) and judged on that window (`windowVerdict`); the En start moves the clock, not the time a move has.
  **All round judged against the front** (5 Dec 2026, `node tools/planbuilder-test/allround.mjs` 47): a Bn laid all round
  fits where its flanks are open with no friendly troops near or the En may come from more than one side (IBB S54 para 8 b
  p 289); row **All round** (`PlanFit.allRoundRow`, `fit.allRound.*`): pass when an approach enters more than 60° off the
  front (`entryOffDeg`, 1,500 m out) or the marked En front comes level with the plan, warn on a clear front (it divides
  the firepower, para 8 d), grey when no approach is read. The desert lays **three up** first (`terrain.kinds.desert.
  firstLayout`; OOW1 s27 para 13 a p 82, IBB S59 para 7 c p 327): DW p 27's concentric circles are each strong point's
  all round, not a Bn ring (DW p 22: a front of localities with large gaps). Mountains: MW s12 para 7 p 151, prepared
  for every direction, occupied by the direction of attack. The extended layout is held to its own App 7 row
  (`bnFrontageCheck(..., rowUnit)`, also in Check my plan). The AT ditch layout (data shows no ditch) gets a row **AT
  ditch**, not checked. Auto ranks a defence layout off its own ground after the others whatever its counts
  (`PlanRecipes.offItsGround`: the AT ditch, a canal layout whose Canal row fails, all round whose All round row does not
  pass; a layout that skips checks has fewer chances to fail, seen on real ground); PlanEvidence's Rank row says why;
  chosen by hand it is placed. In every family a check a layout could not read that another layout fitted at the same
  spot failed is a **possible fail** (`PlanCoverage.possibleFails`, weighed as often as that layout failed it:
  `possibleFailWeights`), counted with the fails by `rankFits`; level on both, the fewer known fails go first; the Rank
  row shows "(+N possible)". A defence with no approach read keeps a **Moves in time** row, not checked (`withMoves`).
  Review fixes (23 Nov 2026), checked by `node tools/planbuilder-fixes/run.mjs` (18): the ground's kind needs class data
  (elevation alone is never "plains"); no approach found is grey, never a Pass; Check my plan faces each posn by its drawn
  open face and times the drawn Sup / C Pen posns; the alternate's move one way (foot rate x under-fire factor + settle);
  fit thresholds read `fit.*` doctrine paths. The Mgr: keep placing re-fits each copy, Esc restores the Templates
  options and says nothing was placed, a key notice says why a key does nothing, one threat (the tab's marker, else the
  Ground Guide's via the host's `threat`, else the enemy symbols with `threat.fromEnemySymbols`), an Options fold.
  Templates (was Samples) / Intelligent Deployment tabs in the Deployment Mgr; Intelligent Deployment = Task →
  Enemy → Place → Check → Create. **The En as a front** (27 Nov 2026, `PlanEnFront.ts` pure, `node
  tools/planbuilder-test/enfront.mjs` 46 checks): the Enemy step marks a point and / or an **En front line** or **En area**
  with its curves, knolls and salients (a SketchViewModel on the tab's layer, clicks or drag, reshape, clear; not saved
  with the session, carried on built graphics as `pbMeta.enFront`). A defence turns square to the part of it nearest the
  plan (`faceBearing`, Mgr `PlanEntry.faceBy`) and follows its curvature (user, 27 Nov 2026, "do 1 to 4 and turn the
  posns too"): the stand-off is the middle of the forward posns' as placed; each forward posn turns to face its own part
  of it (`shapeToFront`, ±`fit.enFront.turnMaxDeg`, its depth posn with it, never onto a neighbour: the one exception to
  the no-turn rule) and moves whole straight forward or back to that stand-off (the layout guard holding); then
  `frontEdges` bends its front edge (seven points, `edgeBendM`) onto the curve, rear side and echelon mark kept, and moves
  the forward Pl posts in Pl detail, and `fdlCurve` lays the FEBA along it (solver `turns`, `plShift`, `paths.fdl`;
  PlanFit step 0 and 1d; geometry mode `frontNudges`). Rows
  En front (across, depth, flank wrap, En salients MW p 126 para 3 b, own plan in a salient para 3 c) and Stand-off;
  the En approaches start on the front when no point is marked; an attack's FUP / SL / Assy / BOF are checked outside an En
  area; Check my plan reads the front marked, else the one the plan was built with. Doctrinal baseline plans (Bn / Coy Def two up, three up, one up, all round; Bn Attk
  frontal) from recipes (`MS/Data/Deployments/Recipes/`: slots with a geometry `seed` or `shape`, `rule` and
  `terrainRule`), figures in `MS/Data/PlanDoctrine.json` (frontages stay in `OcokaDoctrine.json`). Pure validator
  `PlanRecipes.ts` and solver `PlanSolve.ts` in `MS/Engines/DeploymentBuilder/` (`node tools/planbuilder-test/recipes.mjs`,
  `solve.mjs`); the tab (`PlanBuildTab.ts`, loaded only while on) hands a Plan document to the Mgr's own placement (ghost,
  aim, one undo step); graphics carry `pbRole` / `pbRecipe` / `pbPlanId`. Without the terrain every ground check is grey,
  never Pass. Terrain fit (`planBuilder.useTerrain`, pure `PlanFit.ts`; bundle reader `PlanGroundProbe.ts` = an own
  MovementGuideProbe + `findAvenue`; `node tools/planbuilder-test/fit.mjs`): quick ghost while the mouse moves, after
  `fit.restMs` at rest the fitted ghost (posns slid out of NO-GO; Auto = best layout), tank approaches from the threat
  marker in red, a verdict marker per posn (the card's icon on a dark disc, a tag naming the posn and its worst check outside its outline, the latest late move marked on its route: the user's pick M2) and the plan's card **docked full width at the map's foot** (user, 24 Nov 2026: at the cursor it hid the map and the plan; `_showCard` / `_dockCard`, like the Platoon Guide's bar, over the host's panels there, ▾ folds the ledger away; one height whatever it holds (user, 6 Dec 2026: the Ground Guide Detail's stops, 40 % of the map + 40 px, `planBuilder.dock.height`, its grip snaps to 50 / 60 %), every fail and warn down columns that page as the Detail's band (L / Shift+L, the wheel, ‹ ›; a new resting spot opens page 1), the chips fixed at its right; the Mgr's floating placing bar is hidden while it is up (`body.pb-docked`) and its step leads the dock's key row): the user's pick C "Ledger" of `plan-builder-card-options.html` (the fit score, every fail and warn as a row worst first with the first laid-out one open, a race for late moves, Why and Fix, passes counted, key caps; GroundGuideTokens sizes) beside the **Ground** (Auto shows what the terrain reads where the plan rests and why, `FittedLayout.detected`; a kind set by hand is flagged when the terrain reads otherwise) and **every layout's fit score** with its fail / warn count (Auto, the default, lit; Auto's pick marked beside one chosen by hand), all chips that work while the plan is armed, as do **E** (ground, Shift+E back) and **N** (layout, Shift+N back); moving the pointer onto the dock puts the plan back where it rested (Mgr `ghostSpot` / `restoreGhost`); the click fits again and places the fitted plan; a
  marked threat makes the plan face it and one click place it (`PlanEntry.faceAt`, Mgr `setPlacementHooks`). Coy =
  doctrine 1500 × 600–800 m. Symbols made as in 2525D: FEBA (FDL) `25140400`, LOA (LOE) `25140900`, FPF `25240703`,
  PAA (gun area) `25240501` / `25240502`; Security Zone local `00000161` (2525D has none); lettering is geometry (`MS/Support/StrokeFont.ts`).
- **MGRSEngine** — on-demand MGRS grid overlay (GZD / 100k / 10k / 1k) for 2D & 3D.
- **DeclutterEngine** (+ Cluster/Ladder/Disperse/LabelPlacer) — zoom-aware hiding,
  cluster badges, flag-halyard ladders, radial disperse, and Maplex-style label placement.
- **VisualizationEngine** — coverage rings, force-ratio grid, convex-hull footprints,
  2D layer glow/shadow effects, 3D extruded footprints, and 3D render settings (lift,
  drop-lines, quality/atmosphere/shadows).
- **Analysis engines** (registered via `AnalysisEngineRegistry`, surfaced in the
  Analysis Hub): LOS, Weapon Effect Zone, Trajectory, Buffer & Threat Rings, Corridor,
  UAV Flight, Effect, Dead Ground Mapper, Key Terrain, OP Ranker, Position
  Defensibility Scorer, Local Peaks, OCOKA, Mission Planner, plus Road Network +
  Trafficability (optional external road-network service; degrades to estimates offline).
- **EditEngine / SelectionEngine / ClipboardEngine / UndoRedoManager / TemplateEngine** —
  in-place editing, lasso/similar selection, align/distribute, copy-paste, undo/redo,
  reusable templates.
- **MorphixEngine** — SYM_GEO_TYPE-driven symbol editor + external `updateSymbol(graphic, patch)`
  patch API (Point/Line/Area use amplifier+drawEssentials; FPoint uses OPTIONS).
- **SerializationEngine (ImportExport)** — save/load plans, JSON & GeoJSON import/export,
  PowerPoint (.pptx) export.
- **ContextMenuManager** — right-click options for drawn graphics.
- **GraphicsLayerManager** — per-view singleton creating/owning all symbol layers.

## Settings System

- Defaults live in `MS/Data/Settings.json` (tree: `features`, `measurement`,
  `proximity`, `drawingCues`, `declutter`, `mgrs`, `visualization`, `analysis`, `ui`, ...).
- Settings flow through `SettingsBus` and reach `SymbolEngine.onSettingChanged(path, value)`.
- The legacy `#settingsPanel` / `#apiPanel` overlays in `index.html` dispatch
  `settingsChanged` CustomEvents (see the `settingMappings` table in `index.html`).
- Modern modular settings: each `*SettingsManifest.ts` + `*SettingsWidget.ts` pair
  self-registers (side-effect imports at the top of `SymbolEngine.ts`) with the
  **⚙ Settings menu** and the **Ctrl+K command palette** (`CommandPalette.ts`).

## Graphics Layers (`GraphicsLayerManager.LAYER_NAMES`)

- `FORCE` (`ForceSymbolsLayer`) — UEI / force symbols
- `TACT_PT` (`TacticalPointSymbolsLayer`) — tactical point symbols
- `TACT` (`TacticalSymbolsLayer`) — tactical line/area graphics
- `ANNOTATION_LAYER` — labels & text
- `SKETCH` — temporary sketch graphics
- `CLUSTER`, `LEADER_LINE`, `LADDER` — declutter overlays
- `LEGACY_MIL_SYMBOLS_LAYER_ID = "milSymbols"` — legacy milsymbol.js 3D pipeline.
  `SYMBOL_LAYER_IDS` is the canonical "every symbol layer" list (FORCE first for priority).

## Working with the Codebase

### Adding a New Symbol

New tactical line/area symbols should **extend `MS/Symbols/____TacticalSymbolBase.ts`**
(see `PhaseLine.ts` for the pilot migration): the base owns the interactive-draw
scaffold, the three `init()` placement modes, DrawEssentials assembly, event
emissions and cleanup — a subclass supplies its identity (config) and geometry
(`createSymbol()`). Most legacy classes still carry their own copy of that
scaffold; migrate them opportunistically when touching one.

1. Add metadata to `MS/Data/Symbols.json`:

```json
"KEY": {
    "Class": "SymbolClassName",
    "Name": "Display Name",
    "SymGeoType": "Point|FPoint|Polyline|Polygon",
    "Parameters": [...]
}
```

2. Create the symbol class in `MS/Symbols/` (TS; many legacy symbols also have a `.js`).
   - Constructor pattern `(view, isLine?)`, implement `init()`.
   - Emit `onDrawProgress` / `onDrawEnd` events.
3. `Mapper.ts` maps the `Class` name → implementation.

### Symbol Event System

Symbols emit `onDrawProgress` (during) and `onDrawEnd` (complete) — bubbled as
CustomEvents to `document` for `SymbolEngine` to catch.

### SIDC (Symbol Identification Code)

- Parsed by the `SIDC` class (`MS/Support/SIDC.ts`, also `MS/SIDC/SIDC.ts`).
- Format `PPASSSSHHAEEEEEE...`: PP coding scheme, A standard identity, SSSS symbol set,
  H status/HQ/modifier, A amplifier, E entity.

### Drawing Flow

1. User picks a symbol (Symbols.json metadata).
2. `SymbolEngine.initialize()` creates the instance via `Mapper`.
3. Symbol drives interactive drawing (`SketchViewModel` or direct handlers).
4. On completion the symbol emits `onDrawEnd`.
5. `SymbolEngine.drawSymEnd()` builds the final `Graphic` and adds it to the layer.
6. `AnnotationEngine` adds labels if applicable.

## Common Patterns

### Creating a Symbol Programmatically

```typescript
const symbolEngine = new SymbolEngine(() => activeView);
const amplifier = new Amplifier();
amplifier.SIDC = '10110201004100000000';

const drawEssentials = new DrawEssentials();
drawEssentials.SIZE = 60;

symbolEngine.initialize(drawEssentials, amplifier);
```

### Editing a Symbol via Morphix

```typescript
const state = symbolEngine.getSymbolState(graphic);          // { kind, sidc, options, ... }
symbolEngine.updateSymbol(graphic, { amplifier: { UNIQUE_DESIG: 'B/1-7' } });
// FPoint symbols patch OPTIONS instead: { options: { uniqueDesignation: 'B/1-7' } }
```

### Handling View Switch (2D ↔ 3D)

```typescript
reactiveUtils.watch(
  () => this._getView()?.type,
  (newType: string | undefined) => {
    symbolEngine.onViewChanged(newView);
  },
);
```

## Testing

The harness is `src/mapBoot.ts` + `src/main.ts` + `index.html`, which:

- Create 2D/3D views (`mapBoot.ts`, run by index.html before `main.ts` so the globe starts loading while MS/ is
  still fetched; it imports only `@arcgis/core` and JSON, never MS/ code) and instantiate `SymbolEngine`
  (`main.ts`, `window.symbolEngine`). Map service overlays join the map only once their service answers
  (`addWhenLoaded`): a layer still loading holds the view back (an unreachable server cost 21 s at startup).
- Provide the top info bar, **Settings panel**, **API Test panel**, **Analysis Hub**,
  **Engine Log panel**, measurement panel, and declutter perf HUD.
- Exercise autocomplete/search and the full public API.

## File Naming Conventions

- `.ts` — TypeScript implementations (newer / canonical).
- `.d.ts` — declaration files.
- `____` prefix — base/abstract classes (e.g. `____TacticalSymbolBase.ts`, the
  shared line/area draw scaffold that new symbol classes should extend).

## Important Notes

1. `@arcgis/core` is the **npm ES-module** SDK (v5.0.19); assets are copied to
   `public/assets` by the `copy-assets` script before dev/build.
2. `milsymbol.js` is loaded via a `<script>` tag (not ESM); access it via `window.MS`.
3. Symbol classes must emit global CustomEvents for `SymbolEngine` to catch them.
4. `dist/MS` holds the production build.
5. **Keep `index.html` + `src/main.ts` in sync** with new MS utilities/features — the
   API Test and Settings panels are the manual test surface. New engine settings
   should also register a `*SettingsWidget`/`*SettingsManifest` for the Ctrl+K palette.
6. Optional analysis features (road network / trafficability) rely on an external
   service and degrade gracefully to straight-line estimates when offline.
7. **Geodesic correctness**: live views report Web Mercator as wkid **102100** —
   never test `wkid === 3857` alone; use `GeoTools.supportsGeodesic()` /
   `GeoTools.isWebMercatorSR()`. Anything that converts real meters ↔ map units
   must go through `GeoTools.metersToMapUnits()` (cos-latitude corrected), and
   metric shapes (range rings/fans) through `geodesicCircle()`/`geodesicSector()`
   so they agree with the (geodesic) MeasurementEngine.
8. **Geometry operations go through `MS/Support/GeometryOps.ts`** (buffer, union, intersect, geodesic
   length / area / densify, nearest coordinate, ...): it wraps the ArcGIS `geometry/operators/*` modules
   with the old `geometryEngine` call shapes, loads the geodetic operators (SymbolEngine starts it) and
   answers from a Vincenty / cos-latitude fallback until they are ready. Never import the deprecated
   `geometry/geometryEngine` or `geometry/support/geodesicUtils`.
9. Never `btoa()` SVG that can carry label text (throws on non-Latin-1, e.g. Urdu) —
   use `Utils.svgToDataUrl()`. User-supplied text interpolated into `innerHTML`
   goes through `Utils.escapeHtml()`.
10. **Off-by-default engines load lazily** (`LAZY_ENGINES` in `SymbolEngine.ts`: Ground / Movement / Platoon Guide,
   Night March, Move Planner, Gun Deployment, Admin Area, AOI Check, X-Section, Compare, Aprc): SymbolEngine imports
   them with `import type` only and fetches the code when the feature is turned on, so a host that leaves them off
   never loads them. Their getters are null until created; code that turns one on and uses it at once waits:
   `se.toggleNightMarch(true); (await se.whenReady('nightMarch')).startDraw()`. A new optional engine goes in
   `LAZY_ENGINES` the same way (its `_initX` takes the class from `_lazyClass`); never import it statically.
