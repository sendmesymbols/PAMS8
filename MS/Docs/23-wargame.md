# 23 · Wargame board

The Wargame board sends the plan on the map to GeoCore's **wargame service** and lists the **findings** that come back
as the runs stream in. The service does the forecasting; PAMS8 only gathers the scenario, sends it and shows the
answers. The service's contract, setup and models are in GeoCore's `docs/wargame.md`; the full plan is
`Wargame_Plan.md` at the repository root.

Status: **phase 2** (30 Nov 2026). Phase 1 gave the scenario, the service, the board and the run record with one
model, `gate`. Phase 2 adds time and space on the service (light, weather, the En's time along each approach, Own
move deadlines with their odds, where the En could be, what an approach carries, columns meeting at a defile) and on
the board the battle clock, the Finding view and the map layer `ms-wargame`.

## Turning it on

- Off by default: `features.wargame`. Top bar **♟ Wargame** turns it on and opens the board; its ⚙ opens the settings
  (also Ctrl+K → Wargame). `symbolEngine.toggleWargame(true)`, then `(await symbolEngine.whenReady('wargame'))`.
- Lazy like the other optional engines: with the feature off no code under `MS/Engines/Wargame/` is loaded (only the
  settings widget and its manifest, which register with the palette).
- It never turns another engine on by itself. With the Ground Guide off, the Start view says "No En options: turn on
  the Ground Guide, or draw an approach" and offers a button for the first.

Keys, only while the feature is on: **Z** opens and closes the board, **Shift+Z** walks its views (opening it first),
**Esc** closes it. Typing in a field, and Ctrl / Alt / Meta, leave the keys alone. A key notice says what each did.

## The service

| Setting | Default | Meaning |
|---|---|---|
| `wargame.serverUrl` | `/wargame` | Through the dev server's proxy (`vite.config.ts`: `/wargame/` → `WARGAME_URL`, else `http://localhost:8748`), or the service's own address such as `http://host:8748/wargame` (its `cors_origins` must then name this page) |
| `wargame.apiKey` | empty | Sent as `X-API-Key` when set |
| `wargame.timeoutMs`, `pollMs`, `streamWaitMs` | 15000, 1500, 5000 | Request timeout; polling period; fall back to polling when no stream event arrives within this |
| `wargame.dataset` | `pk` / `pk` / `pams` | The service's keys for the bundle, ORBAT and doctrine set |

Run it beside the dev server (GeoCore): `wargame serve -bundle pk=D:\Projects\PAMS8\MS\Data\terrain-bundle
-orbat pk=D:\Projects\PAMS8\MS\Data\Orbat\PK -doctrine pams=D:\Projects\PAMS8\MS\Data`. The service listens on
127.0.0.1:8748 by default and never touches geocore's 8738.

Every call is shaped like `RoadNetworkEngine._esri`: a timeout, never throws, `{ ok, data }` or `{ ok: false, reason }`.
Availability changes are a `wargame:status` event on `document` (`{ state, info, reason }`). With the service out of
reach the board says so ("The wargame service is not answering ...") and nothing else in PAMS8 changes. Each opening
of the board asks the service again.

## The board

Docked at the map's foot like the Move Planner's panel (`data-ms-dock="foot"`). Two lights in its head: **Service**
(on / not answering) and **Data and rules** (match / differ / not checked).

**Data and rules light.** The board compares the service's `info` with its own copies, read from
`wargame.local` (`bundleUrl`, `orbatUrl`, `doctrineUrl`): the bundle's `built` and `dataVersion`, the road network
stamp (`network.json` `dataVersion`), the ORBAT stamp (SHA-256 over the file set, worked out exactly as the service
does) and each doctrine file's SHA-256. A copy the board could not read is "not checked", never a match; with the
service gone the light goes grey.

**Board view.** What the findings rest on ("Book rates, one run", "From 30 runs, odds not yet shown", "From 300 runs,
still tightening", "Steady at 1,000 runs"), the run's state and id, **Stop here** (end after the batch in hand, keep
the findings) and Cancel while it runs. A tile per course with its gates counted, a failed gate marking the course
stopped ("not played further, never ranked"). Then the findings, soonest decision first: a chip (gate state or kind),
title, the answer in the service's words, decide-by as H+h:mm with the local time, odds when the service gives them
("8 in 10", never made up here), the trust and the books a gate cites, the fixes. A finding whose answer, odds or
deadline changed since the last set is marked for a few seconds.

**Start view.** The scenario gathered from the map: Own and En units, courses, gates, En options; what is
**needed before a run** (blocking) and what is **missing** (the run goes without it), and what was **taken as**
(assumed movers, the month, which course got the gates). The service's own problems, each with its JSON path, when it
refuses the scenario. **Runs**: Auto (until steady), 1 (book rates), or a number typed in; the seed. **Run** validates
with the service, starts the run, and switches to the Board view while the findings stream in.

**Examples.** The **Play** list at the head of the Start view offers the example scenarios in
`MS/Data/Wargame/Examples/` (listed by its `index.json`; `wargame.local.examplesUrl`) beside "The plan on the map".
Each example is a **real plan**: `exN.plan.json` (a Plan document as Save Plan writes it) and `exN.json` (the scenario
built from that same plan). Picking one places the plan on the map as **ordinary symbols** in one undo step (host
`placePlan`: SerializationEngine `loadPlanSymbolsFromData`, each symbol's drawEss `PB` put back as pbRole / pbRecipe /
pbPlanId / pbMeta / deploymentName), the first course shown and the others hidden (the Start view's **On the map**
chips switch them), fits the map to it above the board, and takes the scenario file as the gathered scenario (dataset
keys from `wargame.dataset`). Run plays it; **Gather again** reads the symbols as they then stand on the map (moved or
edited), through the same Gather. "The plan on the map" or another example takes the example's symbols off again.
Eleven ship, written by `node tools/wargame-test/make-examples.mjs`:
- **ex1-ex5, doctrinal plans at real places**: each course is the Intelligent Deployment tab's own plan
  (`PlanSolve.solveRecipe` on a recipe: Bn HQ, or the objective for an attack, on the place, facing the En; labels at
  `planBuilder.labelSize`), each with its own pbPlanId: Bn defence two up / three up with a Tk Sqn (Sialkot sector),
  Bn attack left flank / right flank / frontal (east of Kharian), canal defence three up on the bank / with depth (east
  of Lahore), Bn delay successive / alternate (Cholistan), mountain defence on the ridge / astride the valley (north of
  Kotli). The En is drawn as hostile unit symbols (likely / templated with the planned status), posns, and Main Attk /
  Sp Attk / C Attk arrows on his ways in (CTRL_PTS the centre line, BASE_LN_PTS the width); his units carry ORBAT ids.
- **ex6-ex11, your own plans as drawn**: `MS/Data/Deployments/Plans/Own` Bn Def, Bn Attk, Bde Def, Bde Attk, Div Def
  and the 12 Bde Def fixture. Three of them were drawn without the En (Bde Def, 12 Bde Def, Div Def): the example's copy
  adds him, one level up (PlanDoctrine `enemy.defaultUp`): an Inf Div (two Inf Bdes up, an Armd Regt behind) against a
  Bde, a Corps (two Inf Divs up, an IAB and an Armd Div behind) against the Div, his arrows on the corridors of the level
  below (`enemy.corridorM`), the main effort on the left forward posn (the example's judgement). He is laid on the plan's
  own front (`frontOf`: square to the line the forward posns make, on the side away from the depth; their furthest
  point is the forward edge). The template files themselves are not changed. Div Def's area is about 69 x 96 km
  (6,600 km²): it needs the service's `max_area_km2` at 10000 (GeoCore's `wargame.yaml`; the default is 2500).
Every course is gated by **its own Check my plan** (`PlanCheck.checkPlan` on that course's symbols and the En's,
geometry only: no terrain, so the ground rows read "not checked"); the En options' priors and the tests of the aim are
the example's own. Hosts: `wargame.listExamples()`, `wargame.useExample(id)`, `wargame.clearExample()`,
`wargame.showCourse(planId, on)`. GeoCore's `scripts/wargame-play.ps1 <file>` plays the same scenario files.
The eight defence examples were also checked **with the terrain** (part C, below): their Own moves are that check's
what-if, and each comes in two files, `exN.json` gated geometry only (every course plays) and `exN.terrain.json`
gated by the terrain check (a course with a failed row is stopped). The Start view's **Gates** chips (Geometry only /
With the terrain) switch between them for the example in play; `wargame.exampleGates` sets which one an example
opens with (default `geometry`); `wargame.useExample(id, gates?)` takes either.

**What Gather reads** (`WargameScenario.buildScenario`), refined on the real plans: a Battle Posn with its unit symbol
inside is one unit (the symbol, with the posn's outline), an Own posn with the planned status (an alternate) holds
nobody and is left out; the En options drawn on the map are his attack arrows only (Main Attk, Sp Attk, Multi Head,
Avenue of Apchs, Mob Corridors, C Attk: `EN_WAY_KEYS`), never his phase lines, start lines or FUPs; an attack check's
per-axis rows (FUP from the Obj, SL, BOF, assault frontage ...) become gates named after the axis (`gatesFromCheck`).
Check my plan reads an En posn drawn inside the Obj as that Obj (one objective, not two).

## How the scenario is gathered (`WargameScenario.ts`, pure)

- **Units**: the symbols of `SerializationEngine.planRecordsOf()` read by `PlanCheck.readSymbols`. A unit symbol
  (2525D symbol sets 10 / 11 / 15) or a position with an echelon (a Battle Posn). A position's outline goes with it
  and its point is the middle. Web Mercator is turned into `[lon, lat]` here.
- **Movers**: from the 2525D entity (armour and mechanised infantry tracked, motorised wheeled, infantry on foot), a
  tank role tracked, else on foot for Own and tracked for the En (the Plan Builder's "armour when none"), said in
  the notes. A mover the bundle lacks (the service's `info` lists them) is replaced and said so.
- **En units** carry a confidence: `templated` for a planned / anticipated symbol, else `likely`; never `confirmed`.
- **Courses**: one per built plan (graphics sharing `pbPlanId`, labelled with the deployment's name); with none, the
  Own units as drawn. Units outside a built plan are left out of the courses, said so.
- **Gates**: the rows of the last Check my plan (`DeploymentBuilderEngine.planCheck`), with their laid-out detail
  (headline, items, why, fixes), for the course that was checked. Only the last check can be read (plan section 15,
  item B), so other courses are listed as having none.
- **En options**: the Ground Guide's approaches (`ipbApproachesAround(centre, { readFor, extras: true })`) when the
  guide is on, viable ones only, with a width at every vertex; else En lines drawn on the map. Priors are not made up.
- **Success**: the Aprc limits' delay (`delayFor`); others come with their models.
- **Area**: a box round the units and the approaches with `areaMarginM` (3 km), refused before sending when larger
  than the service's `maxAreaKm2`.
- **Clock**: H, D Day and the zone from the Aprc when it is on, else `wargame.hLocal`, `dDay`, `utcOffsetH`; with no
  D Day the month is today's, said so.
- **Ground**: `wargame.ground` dry, after rain or by the month's odds. By the odds with `wargame.pWet` set, the runs
  are wet with that chance; with it empty the service takes the month's share of wet-ground days at the area's
  middle from the bundle's rain grid when its `info` lists the grid (`grids` has `rain`; said in the notes), and
  Gather blocks only when the service's bundle carries no rain grid. See "Rain odds" below.
- ORBAT **ids** only, never ORBAT content; dropped when no ORBAT dataset is set.

## Phase 2: deadlines, the battle clock, the Finding view, the map

**Own moves.** Gather takes the last Check my plan's what-if (`check.whatIf.triggers`): each Sup / C Pen move with a
route becomes a move of the checked course, its route turned from plan metres to [lon, lat] through the check's frame
(`planToWorld`, PlanFit.toWorld's three lines), the unit the trigger names, and a deadline to beat the En at the
route's end on whichever approach brings him there first. Moves under shelling (no En arrival) and blocked routes are
left out, said so. The service works out each move's deadline: the latest release that 8 runs in 10 make in time.

**Approaches.** The Ground Guide's lines come as `[x, y]` (MercXY); `toLonLat` takes them and `{x, y}` alike, and an
approach's objective point is its `hitAt` (its `onto` is a word). (Phase 1 read only `{x, y}` and sent NaN lines when
the guide was on: fixed 30 Nov 2026.)

**Battle clock** (`WargameClock.ts`, on the Board view once a run has findings): the window fromH-toH as lanes En, Own
moves, Weather, Light (night / day from the service's first and last light) with a slider for the clock time. The
board asks the service for the picture at that time (`GET /runs/{id}/state?h=`) once the slider rests, and again as
each new set of findings arrives. A lane item that belongs to a finding opens it.

**Finding view** (Shift+Z or a click on a finding): the answer, decide by (with local time), odds, the range in 8 runs
in 10, the runs it rests on, its trust; **why it spreads** as bars (the inputs that drive it, everything else); **what it
rests on**, row by row as Book / Data / Method / Your input / Decision with book and page, layer and date, decided and
searched; the fixes; and the sample runs' values (`GET /runs/{id}/findings/{fid}`).

**Map** (`WargameMap.ts`, layer `ms-wargame`, Show / Hide on map): the En bands at the clock time (filled: likely,
dashed: possible), where the units are then (waiting, moving, arrived), and the open finding's ways and marks. 2D and
3D; follows the host's view switch; cleared when the feature is turned off.

**Figures** (`MS/Data/WargameDoctrine.json`, read by the service): the stream's pacing (`stream.*`, basis M, the values
the service ran on in phase 1, confirmed by you on 1 Dec 2026), `decide.inTimeAt` 0.8 (M, confirmed the same day), `move.reactionMin` 0 (E: no book
figure for order to moving off; your own goes in the scenario's inputs), `light.twilightZenithDeg` 96 (E: first and
last light as civil twilight, as the Aprc), and the method choices the service makes reading ways (`way.*`, M).
`node tools/wargame-test/doctrine.mjs` checks every figure is backed; `python tools/doctrine-refs/verify.py
MS/Data/WargameDoctrine.json` passes.

**Roads** (30 Nov 2026): the service reads the bundle's road network. A vehicle move with no route given goes by road
when that is quicker, at the column speeds of SO's Hbk p 901; the En column's time past the narrows follows the
time-past-a-point rule (MoveDoctrine `road.tpp`, now citing SO's Hbk p 901 and SD Vol II) when his units carry ORBAT
ids, and columns of different units meeting at a defile wait their turn. The board's own moves come with the
what-if's routes, so they are timed as given.

**The agreement check** (`tools/wargame-test/fixtures.mjs`): runs this repository's own `findAvenue` and the Decision
tab's `decRatesFrom` / `decide` on invented grids and going and writes the cases for GeoCore's
`TestAgreementFixtures` (same ways within one cell per hundred, same times within 1 %). 30 Nov 2026: 42 ways and 12
rate cases, no difference.

## Phase 3: seeing (30 Nov 2026)

**Sensors from the map.** Gather reads the Own OP and outpost points (2525D `25160100`, `25160200`, `25160202`,
`25160206` as an **op**: 3 m eye, optical reach; `25160204`, `25160205` as a **post**: standing eye, binoculars) and
drones (`25182000`, `01110300`, `01110400`) as each course's `sensors` (`SENSOR_KEYS` in `WargameScenario.ts`). One
built into a plan (`pbPlanId`) goes to that plan's course; one drawn by hand goes to every course. The En's OP points
become En units with `role: 'op'` and no option's force: they are his fixed posns that look at the Own moves. The
En's drone points (the same three codes, hostile) go as the scenario's `enSensors` (ids `ed1`, `ed2` ...; data gap 2,
2 Dec 2026): each watches the Own moves from where it is drawn. The Start view counts the Own Sensors; the notes count
the En drones.

**Your figures** (`wargame.inputs` in the settings, sent with every scenario and shown as "Your input" in every proof
that uses one): `detect.meanTimeMin` (or `detect.meanTimeMin.op` / `.post` ...), the mean time to spot a target in
clear view, which no book gives (you chose a scenario input, 30 Nov 2026); `detect.nightRangeM.<kind>`, a night
sight's reach (without one a sensor sees nothing at night); `detect.rangeM.<kind>` to override a day reach; a drone's
figures `enduranceH`, `cruiseKmh`, `launchMin`, `turnMin`, `airframes`, `heightM`, `reachM` (and `rangeKm`, its control
range, `ceilingM`). Without the mean time to detect the sight findings give the time in view and no odds, and Gather
says so; `detect.meanTimeMin.drone` is the En drones' own.

**Drones the books describe** (data gap 2, 2 Dec 2026). The ORBAT holds no drones, but `WargameDoctrine.json
drone.types` holds the types the books give figures for: **Searcher Mk I**, **Searcher Mk II** and **Heron** (KYE-2019:
control range, endurance, cruise speed, ceiling) and the **RQ-11B Raven** (ATP 3-90.5: endurance, range, height). Write
the type in the drone's label (Heron, Searcher Mk II, Raven) and it takes the book's figures; a bare "Searcher" names no
mark, and the notes ask for it. A book band is read at its low end for an Own drone and its high end for the En's (the
end worse for Own). Each figure is taken from, in order: `drone.<id>.<figure>` (one drone, over the book), the book,
then `drone.<figure>` for Own drones or `drone.en.<figure>` for the En's. The orbit height and sensor reach are always
yours: no book gives them. Gather lists, drone by drone, only the figures still missing after the book (gap **drone**,
not blocking). An En drone with no orbit is taken as launched where it is drawn (the longest it can stay, the safe
side for Own); one whose orbit lies beyond its control range is not watched; a height over its ceiling is capped.
The finding beside an En drone whose airframes are not given says what the En holds (a UAV Bty of 16, a Tp of 8).

**What the service reads** (GeoCore `internal/wargame/sight` and the models `detect`, `dronewatch`, `look`,
`exposure`; see GeoCore `docs/wargame.md`): line of sight as a chance over the 30 m elevation with the earth's curvature
and refraction 0.13, screened by OcokaDoctrine's `surfaceBlockers` and the month's tall crops (`cropCalendar`), a man
1.7 m and a vehicle 2.4 m (`WargameDoctrine.json sight.targetM`, E: the browser's own figures); each OP's chance of
seeing the En on each approach before he ends it; where an OP is worth most before the course's first decision (its
own OPs and up to three high places the service proposes near its units); a drone's time on station, gap per cycle
and the share of each approach it sees (an En drone: the share of each Own move's way); and how long each Own move is
in the En OPs' and En drones' view (a drone counted for the share of the time it is on watch).

**Map** (`WargameMap.ts`): the stretches of an approach an Own sensor sees (amber), the stretches of an Own move the
En sees (orange, dashed), Own OPs (blue triangles), sites proposed for an OP (hollow circles), En OPs (red triangles),
a drone's launch site and orbit (squares; red for the En's drones, `drone-en` / `drone-en-orbit`).

**Agreement** (`fixtures.mjs`): 120 lines of sight on invented hills, woods, crops and buildings, `sightTo` with
`sightTables` against the service's `sight.To`: no difference (30 Nov 2026).

**Backed (user, 30 Nov 2026).** OcokaDoctrine's `observation.eyeHeightM`, `observation.dayRangeM` and
`visibilityRules.assumedView` were basis E with no `decided` / `searched`, so the service refused them. They now carry
`decided`, `why` and `searched` (the books and US manuals were searched in full text; none prints these figures),
values unchanged. With them the live run reads the OPs on the real bundle: `run.mjs` with the service 153 of 153.

## Phase 4: obstacles, reserve, supply (1 Dec 2026)

**From the map** (`WargameScenario.ts`): Own minefields and mined areas (2525D `2707xx`, `270800`: kind `minefield`,
an area), DCBs and AT ditches (`2902xx`: `ditch`, a line), wire (`2903xx`: `wire`) and obstacle lines (`290100`)
become the course's `obstacles` (`OBSTACLE_KEYS`; drawn planned = `planned`, else `built`; decoys and the En's
obstacles are left out, said so). A bridge symbol (`25271400`, `25271100`, `20110701`) whose label says Dml, demolish,
blow or reserved is a `demolition` (`reserved` when it says so). The course's supply `source` is the nearest Own
supply or replenishment point (Gen Sup Pt, Replenishment Pt / Sta, R3P, POL Pt, Ammo Sup / Transfer Pt), else admin
or support area (BAA, DAA, RSA, BSA, DSA), else depot; a Medical Facility (`20121412`) is a medical site, its kind
from its label (FTC / hospital, RAP / aid post, else ADS). One built into a plan goes to that plan's course; one drawn
by hand to every course. The Start view counts Obstacles, Sup sources and Medical.

**Your figures** (`wargame.inputs`): `supply.<class>.stockT` and `supply.<class>.rateTPerDay` (tonnes; ammo, water,
anything), `supply.lift.vehicles`, `supply.lift.payloadT`, `supply.lift.turnMin`; `casevac.perDay`, or
`casevac.intensity` (1 low, 2 moderate, 3 intense) with the units' ORBAT strengths (else `casevac.strength`, all
ranks); `obstacle.breachH` to replace the book's breach time; `interdict.maxBridges`. No book in the library gives a
consumption rate by posture, so supply other than rations and POL runs only on yours; Gather's notes say what is
missing.

**What the service reads** (GeoCore models `obstacle`, `interdict`, `reserve`, `release`, `supply`, `msr`,
`casevac`; GeoCore `docs/wargame.md`): what each obstacle holds the En on his quickest way (the shorter of the book's
breach, IBB Annex Q p 468, and the way round) and what the course's obstacles hold him **together** (or that his way
passes between them: close or cover the gaps); which bridges to blow to make his quickest option latest, with the cost
to the Own moves and the supply route; where the reserve sits best (in depth, on going it can use, the least worst
time to its tasks at 9 runs in 10) and its release deadlines; days in hand (rations and POL at 1st line from LSF p 23;
other classes on your figures, a stock stopping at zero with the time it ran out); the supply roads' weakest link
(maximum flow and minimum cut over the road network, the way round and its extra time); the casualty load against what
the ADSs evacuate (LSF p 48) and the slowest run to the ADS and FTC against the four and twelve hours of LSF p 47.

**Battle clock**: a Supply lane (a stock below half, a stock out). **Map** (`WargameMap.ts`): Own obstacles (brown),
bridges to blow (red X) and other candidates (grey squares), the En's way after the demolitions (red, dotted) and
through or round the obstacles (red, dash-dot), the reserve's best sites (hollow blue circles) and where it is now, its
tasks (hollow diamonds), the supply source (green square), route (green) and the way round its weakest link (green,
dashed) with the link itself (amber X), medical sites (rose crosses) and casevac runs.

**Examples**: `make-examples.mjs` rewrote the examples with their obstacles and supply sources (and the Phase 3
sensors the earlier rewrite left out); a plan with no D Day is read in November, so the files no longer change with
the calendar.

## Phase 5: break my plan, courses compared, to the Aprc (1 Dec 2026)

**Fails when.** A move's decision, once odds are shown, says when it is late if released at its deadline: the smallest
set of conditions (at most three) that holds most of the late runs, for example "Late when released at H+2:10 if the
ground is wet: 9 in 10 of the late runs are such runs, and 10 in 10 of such runs are late." The aim finding says the
same for the course's worst En option. Shown in the Finding view and in the Aprc text.

**Levers.** Under it, the changes worked out on the same runs that make the move surer at the same deadline, each
shown only when it beats the run-to-run spread: release earlier (10, 20 or 30 min), the reserve at its best site,
the bridges to blow. Each says its odds and what it costs.

**The aim** (service model `aim`). For each course and each En option, the share of runs in which the moves are in
time once the course's sensors see the En on that option (at H without sensors), the delay the Aprc limits ask for is
imposed, and the reserve need not move before the time set. Holding a line, no penetration and losses wait for the
combat models (phase 6), and the finding says so.

**Compare** (a new view, also from the Board's *Compare courses*). The courses of the run side by side: a course with
a failed gate is listed and never ranked; each measure a row with how it is worked out (first decision due by,
reserve's slowest task, delay the obstacles buy, first stock below half, slowest casualty run, meets the aim on its
worst option), the better course in bold only when its whole 8-in-10 range beats the others by more than the
smallest real difference (5 min, a tenth); the aim against each En option with the safest course (maximin) and the
largest regret; a weight 0-3 per measure that you set (none is proposed): only then the ranking and the weight at
which it would flip. The difference in words heads the view.

**Copy for the Aprc.** On the Board and in Compare: the decisions soonest first with their local times, when they
fail and their levers, what to watch, and the courses compared, as plain lettered lines headed "WARGAME FORECAST
(what it rests on)". It goes to the clipboard; when the browser refuses the clipboard the text is shown in a box to
copy by hand. Paste it into the Aprc paragraph and make it your own: the Aprc marks pasted text as yours. To have the
Aprc hold it as the wargame's draft instead, use **Send to the Aprc** (below).

## Phase 6: fires, air, air defence and combat (1 Dec 2026)

**The rule.** A combat model runs only when every coefficient it uses is a figure with a book or paper and page,
checked by `verify.py`. Until then the service lists it off with the figures it needs, the board shows **Needs
figures** and names them, and no number is ever given. A figure still to be found stays in `WargameDoctrine.json`
with basis **N** (value null, `searched` saying where it was looked for and what was found). Every combat finding is
fitted or judgement and ends "Not yet checked against results."

**What is on, and on what figures:**

- **Fires** (strong). How long the En's lead on each approach is within reach of each gun area (between the gun's
  minimum and its planning range) and inside each killing area, run by run; the rounds that takes at the handbook's
  normal and intense rates against the guns' first line, all from the ORBAT (SO's Handbook Sec 2 / Sec 6 pages); a
  shift between killing areas at 1 min (FM 3-09.21 p B-11, US: no Pakistani book gives one). Fires lane on the clock.
- **AD cover** (strong). The share of each air avenue the course's AD fire units see within slant range and ceiling,
  at the bottom and the top of the band it is flown in, and the longest stretch none sees; the En's AD units the
  ORBAT names against Own avenues.
- **Close air support** (fitted). From a request at H: air alert 5-10 min, ground alert 8-12 min plus the flight,
  available up to 45 min plus the flight, emergency within 4 h, pre-planned by 1500 hours the day before (SD Vol II
  pp 12.1217-12.1221); held on a day of haze or fog (a view of 3 km or less) against the 5 km the IPB's Annex A gives
  close air support. Sorties: no figure, said so. Air lane on the clock.
- **Force ratio** (fitted). On each approach, from the En's arrival: his force against the Own posns he falls on, Coys
  and tanks **counted apart** (no book weighs a tank Sqn against a Coy), against the usual 3 : 1 an attacker keeps
  (IBB p 248); an Own move onto that place against the 1 : 1 the books give a counter-attack (AMP p 1.11).

**Losses, casualty limit and salvo: on what the library holds** (your ruling, 1 Dec 2026: "use whatever you have
now"). No book or paper in the library gives a kill rate, a kill chance against range, a Lanchester coefficient or a
light or weather factor on fire (each kept as a needed figure, basis N, with where it was searched), so:

- **Losses** run at the book's planning casualty rates: each unit's all-ranks strength (ORBAT) times the rate for its
  arm and the intensity (LSF p 50: infantry 2.4 %, armour 2.0 % a day intense) for every hour in contact, from the
  En's arrival; intense unless you give `casevac.intensity` (a decision); the En at the same rates (no book gives his).
  Losses by the time in contact, not by fire: they do not depend on the other side's numbers, and a day's planning
  average understates an assault. The Lanchester equations by weapon type (built and tested) take over when kill rates
  are cited. A unit the ORBAT gives no strength is named and not counted.
- **Casualty limit**: when each side is neutralized (10 %) and when it reaches its limit, your success test's, else the
  30 % that renders a unit ineffective (TC 3-09.81 p 3-22, US: no Pakistani book gives a breakpoint). A side at its
  limit stops: the fight ends.
- **Salvo** (what gets through the AD, with your `air.raid`): one aircraft a launcher at a time (a decision), the
  Stinger's 70 % kill chance (IBB p 81) for the Stinger and as the stand-in for every other missile (Anza, RBS-70,
  FN-6, QW-II: named in the finding); AD guns left out, no book gives their kill chance.

Each stand-in is a decision in `WargameDoctrine.json` naming your ruling; trust is judgement, and every combat finding
ends "Not yet checked against results."

**On the board.** The **Air** view (Shift+Z walks to it): the air avenues gathered, the AD fire units, which air models
are on or need figures, and their findings. The Board has a **Losses** tile (the losses findings, or *Needs figures*
with the coefficients named) and an *Off: needs figures* tile. The battle clock has **Fires** and **Air** lanes. The
Start view counts gun areas, AD fire units, killing areas and air avenues.

**What Gather reads.** A built plan's gun areas (`pbRole` gunArea..., with the unit and gun its `pbMeta.arty` carries;
a Div Arty's Regts one each, a Bty's sections sharing its guns) and AD fire units (`ad1`..., the FU's longest-reaching
weapon from `pbMeta.ad`); a gun area or AD site with no such record is left out and said so. Killing grounds, killing
zones and engagement areas drawn by Own (25242300, 25242302, 25151300). The air avenues of the Ground Guide's IPB air
reading (`guide.ipbAir()`: Extended View on, its air reading on) with the band it flew them in; a Low Level Transit
Route drawn is read only with that band, else named as missing. Your inputs: `air.flightMin`, `air.requestH`,
`air.raid` (the salvo model, when its figures exist).

## Phase 7: a new report, an order, a branch (1 Dec 2026)

The **Report** view (Shift+Z walks to it; also "Another report…" on a branch's Board) sends a **branch** of the run on
the board at the battle clock's time (GeoCore `POST /runs/{id}/branch`, see its `docs/wargame.md`). Nothing is sent
until **Run the branch**; with nothing set it is a replay (the same findings).

- **Report.** Who was seen (the En, one of his units, or a kind of force), the option he is on, where (Pick on the map,
  one click; Esc stops picking) within how many metres, when seen, how sure (confirmed / likely / doubtful), the words
  as sent. The service weighs every run of the parent by whether it puts that force there then and draws the runs
  again by weight; the En options' odds after the report are the shares of the runs drawn. A confirmed report leaves no
  weight on a run that disagrees; likely and doubtful leave `WargameDoctrine.json report.weight.likely` /
  `report.weight.doubtful` (0.25 / 0.75, a decision: the books grade reports, A-F and 1-6, and give no number; kept by
  you on 1 Dec 2026).
- **Orders.** "Drag units on the map" shows the course's Own units as handles on the `ms-wargame` layer: drag one to
  its new place (the map does not pan while a handle is held), or press "Move …" and click the place. Planned moves can
  be set off now. An order is released at the clock time: the move is then in time or late at that release (a measure),
  not a decision.
- **The branch's Board** says what it is ("Branch of r-0017 at H+1:00: Rpt 14 (a report)"), has **Back to** its parent,
  gives each option's odds before and after, the runs that agree, then **what changed**: deadlines that moved (green
  later, amber earlier), odds that moved by a tenth, decisions an order released, deadlines the clock has passed,
  findings new or gone; rows that changed flash. A report no run agrees with says so and shows where the force could be
  from the sighting. "Worked out again" names the models the change touched (the others carry over unchanged).
- **Try it** on a lever (Finding view) plays the lever's change as a branch from the window's start, on the same seeds,
  and the Board says what it changed. A unit moved by a lever has its planned moves found on the ground from its new
  place (the plan's drawn route started where it was).
- **Decision alarm.** When the battle clock comes within `wargame.alarmMin` (30 min, confirmed 1 Dec 2026; 0 off) of a decision's deadline a
  notice names it once (moving the clock back arms it again); the Board lists the decisions due and the rows say "Due
  in n min" or "Deadline passed at the clock".
- After a report, an option no run is left on no longer sets a move's deadline ("After the report no run has the En on
  Apch 2: the move is timed against Apch 4 only"); a move that was to beat only that option has nothing left to beat.
- **Copy for the Aprc** on a branch adds what it is, the options after the report and what changed.

## Send to the Aprc and each course's gates (1 Dec 2026)

Changes A and B of the plan, with the open figures settled the same day (each figure's `note` in
`WargameDoctrine.json` says so: the stream's pacing, `decide.inTimeAt`, `discovery.*`, `lever.*`, the report weights,
the alarm, `fires.shiftMin`, the breakpoint marks and the combat stand-ins, which still give way to a book figure).

- **Send to the Aprc** (beside Copy for the Aprc on the Board and in Compare; off while the Aprc is off: the board
  never turns it on). The same words as the text, as paragraphs in the Aprc sheet under a **Wargame Forecast** heading
  in COURSES, just before Course Adopted: *What It Rests On* (the run, its seed, "runs, not battles"), then *Decisions
  (Soonest First)*, *The Aim against Each En Option*, *To Watch* and *Courses Compared*, a sub-paragraph per finding.
  Each is a proposal marked YOU JUDGE: the fair copy prints it only once you accept it. Sending again replaces them:
  what changed is marked (and an acceptance of changed words goes), a finding no longer sent goes unless you wrote in
  it, and your own words are never overwritten (they are marked "Wargame forecast changed since"). A Read keeps the
  forecast where it is; Undo in the sheet takes a send back. Host API: `groundAppreciation.takeDrafts('wargame',
  items, { basis })`, `dropDrafts('wargame')`; the board's `wargame.sendToAprc()`.
- **Each course its own gates.** Gather runs Check my plan on every built plan on the map by itself
  (`deploymentBuilderEngine.checkCourse(planId)`: the plan's symbols and those drawn by hand, never another plan's,
  with the Intelligent Deployment tab's En, ground, threat and front as set; the tab's own last check is not changed).
  Each course takes its own check's gates and what-if moves. A course whose check could not run says why: usually
  that the Intelligent Deployment tab has not been opened this session (its doctrine and terrain reader load there);
  open it once and Gather again. The course the last check was made on still takes that check's gates.

## Phase 8: cells, the analyst's batch, forecasts against results (1 Dec 2026)

The **Cells** view (the board's seventh view; Shift+Z walks to it) plays a game GeoCore's service holds (see its
`docs/wargame.md`). Which cell this key plays is the service's answer (`whoami`): Blue, Red or White by the key's
role; on a service with no keys every caller is admin and plays White. The board shows what the service gives the key
and nothing more.

- **White** makes a game from the scenario gathered (Start): the course Blue plays, the En's option (or drawn from
  the priors), a seed (the same seed and scenario give the same truth), each cell's report delay (your figure: how
  long a sighting takes to reach the cell; no book gives one), where the clock starts. White sees the truth or either
  cell's picture, moves the clock (+15 min, +30 min, +1 h, +2 h, or to a time; forward only), injects a report to a
  cell or a change of conditions, rules that a cell has seen or not seen a unit (or the En's option), and ends the
  game. An inject and a ruling are not sent without their reason; the cells are not told of a ruling, only what it
  does to their picture.
- **Blue** sees its own course's units, the En as known at the start (faded on the map) until his lead is reported,
  then the lead where he was when the report left; it orders units (Move … then a click on the map, or a planned move
  set off) at the game clock, and the truth is worked out again. **Red** sees its own force and the Own units its
  posts have seen on the move, and chooses the En's option at or before H.
- **After action**: White's record (an analyst's once the game has ended) as a table, every entry with the clock,
  who (cell and key), what and why, under a summary: the option and who set it, when each cell first had a report of
  the other side, the injects and rulings given. A cell has its own log instead.
- The map layer shows the picture shown in the view, and the orders not yet sent.
- What it rests on is said in the picture's notes: the report delay, the sensors (no `detect.meanTimeMin` in the
  scenario's inputs means Blue's sensors report nothing), only the En's lead moved.

The **Analyst** view (the board's eighth view, after Cells; `WargameAnalyst.ts`, built 2 Dec 2026) is the analyst's
side of the service: the batch (`POST /batches`), what happened (`POST /runs/{id}/actuals`) and the calibration report
(`GET /calibration`). What a key may do is the service's answer: a batch needs a planner, analyst or admin; what
happened and the report a planner, analyst, White or admin. Three sections:

- **Batch** varies the scenario gathered (Start). Each part is a row: Ground (dry, wet, odds), Visibility (odds,
  clear, haze, fog), Odds of wet ground (shares or per cent), H (local times), Month (1 to 12 or Jan, Feb ...; a run
  as 1..12), Seed (whole numbers or a run 1..10) and your own figures (`inputs.<path>`: the scenario's own are listed,
  "Another of your figures…" takes any path). Every combination of the values is a run, at most 64, run one after
  another with **Runs each** (auto or a number; the Start view's setting when empty) and the board's seed. The form
  says what it would send before anything goes: the combinations, a value it cannot read, a part varied twice, more
  than 64, ground "odds" without the odds of wet ground (only when the service's bundle carries no rain grid). When
  the month is varied on a scenario with a D Day, the
  batch goes without the D Day (a month must agree with it) and with D Day's month for the scenario as sent; the
  service then works first and last light out for the middle of each month; the form says so. Each En option's
  **prior** is offered when the scenario has two options or more (shares or per cent; 20 %, 50 %, 80 % filled in): in
  each variant the options not varied share what the varied priors leave, in proportion to the priors the scenario
  gives them (alike when any of them has none), so the priors always add to 1; the form says who shares and checks
  every combination before sending (varied priors over 100 %, every option varied and not adding to 100 %, an option
  left at 0 %: the service reads a 0 as no priors given). A variant's row then says what the others ran on ("Prior:
  Apch 1 20 % · others Apch 2 80 %", from the variant's `priors`). The batch is followed
  until every variant ends: a row per variant in words ("Ground wet · Month Jul") with its run, status and **Open**
  (the run on the Board), a column per decision with its decide-by time and odds, the earliest marked red and the
  latest green, how far apart they are; local times only where the variant sets H itself (the batch does not carry
  its scenario's H). **What moves each decision**: for each part varied, the mean deadline over the variants with
  each of its values, biggest move first (in a full batch every other part takes each of its values alike; a part
  that moves it less than a minute is left out). The table lists decisions only, as the service gives it.
- **What happened** lists the runs this key may read that have ended (the Board's own run chosen first) and, for the
  chosen run, each finding with an 8-in-10 range: the range, a box for what happened, a note, and what was recorded
  (inside, below or above the range). Times from H as H+2:30, H-0:45 or 2.5, or the local time (H's local time;
  the time inside the scenario's window nearest H; "+1d" for the next day); durations in minutes or h:mm. Nothing is
  sent while a value cannot be read (the row says why); a new value for a finding replaces the one recorded.
- **Calibration** reads the report over every run this key may read: per forecast kind the values recorded, inside /
  below / above, the share inside against the 80 % expected and the verdict (too few, as forecast, too narrow, too
  wide), with the method settings; and the **proposals** (widen, narrow, shift later, shift earlier) with what the
  findings rest on, for you to decide. **Copy the report** gives it as text (a box to copy by hand when the clipboard
  is refused). The service writes the proposals to its calibration folder and changes no doctrine file; neither does
  the board.

The calibration's method settings are `WargameDoctrine.json calibration.minActuals` (10) and `calibration.alpha`
(0.05), confirmed by the user on 2 Dec 2026.

## Rain odds (2 Dec 2026)

Data gap 1 of the plan (daily rain odds) closed: the bundle carries a **rain grid** (`rain/rain.json` + `rain.bin`,
`grotbc.rain`), built by `tools/terrain-pipeline/scripts/rain.py` from the same NOAA GSOD daily station records as the
visibility grid (2016-2025) and patched into the live bundle by `add_rain_to_bundle.py`, no rebuild. Per month it
holds `r10_MM`, the share of days with 10 mm of rain or more, and `wet_MM`, the share of days with wet ground: a rain
day and the 2 days after it. A station that flags rain but seldom gives its amount (Lahore and Sialkot airports,
Larkana, Layyah, Mithi ...) is left out, so it does not read as dry; 135 stations are used, inverse-distance from the
nearest 4 within 300 km, no height correction.

- The rule: FM 5-33 p B-5, "Light showers seldom affect trafficability ... moderate or greater rain will degrade it",
  with no amount and no drying time; `WargameDoctrine.json weather.rainDayMm` (10, ETCCDI R10mm taken as moderate
  rain) and `weather.wetDaysAfter` (2) are decisions (E) with where they were searched. The grid's header states the
  rule it was built by; the service says so when the doctrine file differs.
- GeoCore: `info` lists each bundle's `grids`; validation takes ground "odds" with no `pWet` only for a bundle with
  the rain grid; the weather model reads `wet_MM` at the area's middle and cites the grid (stations, years, nearest
  station) and the two figures. A scenario `pWet` still wins.
- The board: Gather (`rainOdds`) and the Analyst batch check follow the service's `grids`.
- Checks on the data (stations.json): July wet ground on 50 % of Lahore's days (10 mm or more on 21 %), 67 % at
  Islamabad (Chaklala), 17-20 % at Karachi; December 7 % or less on the plains.

## Bridge classes (2 Dec 2026)

Data gap 4 of the plan. The user's ruling: "use whatever you have, users can be asked about when certain bridge
comes into question". In the live bundle 79 % of bridge edges on the road network have no recorded class (most
motorway bridges among them); OSM gives 2 weight limits in 32,204 road bridges and NHA's inventory is not published,
so the wargame uses every source it has and asks for the rest.

- **Sources, in order:** the class the 1:50k map records on the road a bridge carries; the **weak list**
  (`network/weak_bridges.json`, pipeline `weak_bridges.py`, run by `package.py` or on its own: 557 bridges whose
  sheet words say wooden, suspension, temporary, rope, snow, natural, boats, foot, under construction or disused, plus
  30 OSM suspension / floating / boardwalk / low water crossings), taken as below class 50 whatever the road says
  (`WargameDoctrine road.weakBridges`, E); the planner's classes, which win over both: a bridge symbol whose label
  gives its class (`Cl 60`, `Class 40`, `MLC 70`; either side) and the answers given on the board.
- **One rule by road and across country:** a tracked column refuses a bridge below class 50 or of unrecorded class on
  the road network and on the ground grid (the bundle's own rules make an unrecorded bridge SLOW-GO for tracks; the
  wargame refuses it by default, gap 4). Each point takes the road bridge nearest it within `road.bridgeSnapM` (150 m).
  Wheeled columns are not held to the class.
- **Asked when in question:** each tracked move is routed again as if the unrecorded bridges carried it; a bridge on
  that way is asked about when the way is quicker by `road.bridgeAskMin` (10 min) or more, or is the move's only way.
  The finding **Bridges to confirm** (`f-bridges`) names each bridge (its own name, else the road it carries), what it
  saves which move, and marks it on the map (`ask` style). Its Finding view has a **Give the class** box per bridge:
  Set keeps the class with the plan (`pamsExtras.wargame.bridges`) and Gather sends it from the next run as scenario
  `bridges[]` (source `answer`); an empty box takes it back. `wargame.bridgeClasses` holds classes known beforehand.
- On the real bundle (the canal example with a unit set to tracked, moves of about 16 km): asks on five of eight
  headings, such as "Bridge on Lahore - Wahga (saves A Coy 16 min by road)"; moves that used to cross unrecorded
  bridges across country now have no way until their classes are given.

## Phase 9: the Own attack timed, the En counter-attack (3 Dec 2026)

Example 7 (an Own Bn attack as drawn) played on 2 Dec 2026 gave only the plan check's gates, the light, the weather and
the rations: an attack course carried no Own move and no En option. Phase 9 times the attack from H, phase by phase,
and races it against the En's counter-attacks. The user's choices (2 Dec 2026): the C Attk options from the arrows
drawn plus the En posns in depth within `attack.counter.fromM`; the reaction counted from H on the IDD ladder, a Coy
or less by GSP p 83; the books' single figures for the assault, the fighting and the reorganisation.

**What it answers** (times from H; H is crossing the first phase's SL):
- **Leave the Assy Area by** (decision, `f-atk-<course>-<phase>-leave`): the latest leave to be at the SL by H, solved
  as timespace's latest release (the march on the ground at the Own rates by the light, plus the plan check's spare
  `attack.spareFactor`, the time in the FUP and the walk to the SL), at `decide.inTimeAt` (8 in 10). With no Assy Area
  it is a watch that says the march is not timed.
- **On the Obj, taken, reorganised** (measure per phase, `f-atk-<course>-<phase>`): the assault to the Obj's near edge
  along the axis at `attack.assaultMinPer100m` (Understanding Aprc p 20; slowed by the SLOW-GO share at the day ratio,
  by wet ground, and in the mountains by the slant and the climb, MW Annex F), the fighting `attack.fightOnObjMin`
  (p 21; `ph1Hard` / `ph2Hard` when the Aprc says bunkers, or the walk through the Obj when longer) and on the last Obj
  `attack.reorgMin` (p 24), with 8-in-10 ranges ("the same to the minute" when both ends agree).
- **A later phase** (`-gap`): H2 = the Obj before it taken + the march to its FUP + `attack.phase2.fupMin` + the walk to
  its SL; the gap against `attack.phase2.maxGapMin` (IBB p 176 c).
- **Done before first light** (`f-atk-<course>-night`), by night: the last Obj reorganised before first light (IC s68
  para 13 b p 334), n in 10, with the hours of dark left or how far into daylight it runs.
- **Before the En C Attk** (`f-atk-<course>-catk-<option>`): for each counter-attack option, the Obj it is onto taken
  (reorganised, on the last) before the En arrives, n in 10, with the En's arrival range. A race, not a fight: whether
  the Obj holds is not judged, and the finding says so.
- **The aim**: `capturedBy` judged as the share of runs whose Obj at `at` is taken by `byH`; matched to the phase whose
  Obj holds the point (nested Objs: the nearest centre), else the nearest Obj within 1 km.

**Gather** (`WargameScenario.ts`, a course whose Check my plan is an attack):
- The phases from the check's groups: each axis with its Obj (the En posn or the plan's Obj within 2 km of the head),
  FUP, SL (a built role's, else the SL, or for a later phase the phase line, nearest the axis's start within 1.5 km,
  never inside the Obj) and `after` (the check's, else the phase lines crossed). An axis is read from its first point
  to its arrowhead as drawn. An Obj taken from an En posn is named as the En's ("En A Coy", "En Pl 3"): the plan's
  own Coys carry the same names.
- The assault units: a built role's or the Coys named in the axis label, else the nearest units of the level below
  the plan's to each axis's start, two up, one each where phases go in side by side (IBB S47 para 17 a p 248); said in
  the notes.
- The Assy Area of a first phase: the built role `assy`, else a 2525D Assembly Area (`25150200`) behind the FUP within
  `attack.assyFromObjM`'s top (8 km, IBB s42 para 1 c p 180), else the assault units' middle when it lies behind the
  FUP; else none, said ("Draw a 2525D Assembly Area behind the FUP to time them").
- `night` from the Aprc's limitations, else the built plan's meta, else not known (the light at H decides); `bunkers`
  from the Aprc.
- The En's counter-attacks: each C Attk arrow drawn (`25340600`, its force the En unit at its tail) and each En unit
  not attacked within `attack.counter.fromM` (4 km) beyond the last Obj from the attack's side ("C Attk by En Depth Coy
  from E"); each with `reaction: { from: 'H', echelon }`; none found is listed as missing (not blocking).
- `capturedBy` from the Aprc's `limits.by` (a D-time such as 0900 or 0600 D+1) and H on D Day, at the deepest Obj;
  listed as missing when it is not a D-time, H is not set, or it is not after H.
- With no Check my plan the attack is read from its symbols alone, under a stricter rule, and said (Phase 14 below).

**The reaction** (`WargameDoctrine.json reaction.rowByEchelon`, E): a Coy or less sets off 35-40 min after H (GSP 1947
Inf Div in Battle s19 para 4 e p 83, a committed Coy from the depth localities); a Bn 2-4 h (IDD p 5, the Bde reserve);
a Regt or Bde 4-6 h (IDD p 5, the Div reserve); a Div or Corps (IDD p 5, 12-16 h from the decision to employ it) is not
timed without such a decision and says so. An echelon not known is taken as a Coy (`reaction.unknownEchelon`: the
soonest, on the side of safety). The middle of the range in the book run. An option with no avenue is routed on the
ground from its lead's place to `onto`, as an Own move with no route is.

**Contract** (additive, contract stays 1): `Course.attack { night, phases: AttackPhase[] }`, `AttackPhase { id, label,
units, after?, assy?, fup, sl?, axis, obj, objLabel?, bunkers? }`, `EnOption.reaction { from: 'H', echelon? }`
(`avenue` optional for an option with `onto` and a reaction). New model `assault` (trust strong; needs light, weather,
timespace). Defence scenarios carry no attack and no reaction: their findings are unchanged.

**The board**: Start counts Attack phases and C Attk options; the battle clock's Own moves lane draws each phase's
legs (the leave decision, the march to the FUP, the assault, the fighting, the reorganisation); the map styles
`atk-march` (dashed), `atk-assault` (thick), `atk-fup` (hollow square), `atk-obj` (hollow diamond) and the En's way in
`en-way`; Copy for the Aprc and Send to the Aprc carry THE ATTACK as its own heading after the decisions, a
paragraph per finding. A C Attk option can be reported and branched like any En option (Report view).

**Examples**: ex2, ex7 and ex9 carry their attack and counter-attacks. Their copies add an En reserve behind the Obj
where the plan drew none (ex7 a depth Coy, ex9 the Bde reserve as a Bn). ex7 has no Assy Area as drawn, so its leave
is a watch until one is drawn.

**Agreement** (`fixtures.mjs`, 12 attack cases on invented going): `PlanAttack.attackTimes` against the service's book
run, the leave before H, on the Obj and done, within 1.5 min or 1 min an hour (worst 0.7 min an hour). Known
differences of method, not compared: the H-hour sum reads the assault's SLOW-GO share along the whole axis, the
service from the SL to the Obj's edge; the H-hour sum leaves out the fighting before phase 2, so only phase 1 is
compared; the plan check's night foot rate is 3 km/h (IBB p 18), the wargame's the IPB book's.

**ex7 on the real bundle** (H 05:30, by night, 300 runs): A and B Coy on En A Coy at H+1:03 and H+1:02, taken at
H+2:33 / H+2:32, reorganised H+3:12; C Coy's Atk3 after Atk1 crosses its SL at H+3:47, the gap 1 h 14 min against the
books' 1 h (0 in 10); reorganised on En Pl 3 at H+5:33, first light at H+0:37 (0 in 10 before it); En Depth Coy
arrives at H+1:00, 2 h 11 min before the Obj is reorganised (0 in 10); "captured by 0900" (H+3:30) judged at En Pl 3.

## Part C: the defence examples with their moves (3 Dec 2026)

Until now every example was gated by Check my plan without the ground (Node has no terrain bundle), so no course had
a what-if and no example carried an Own move. Part C checks each defence example's courses **with the terrain** in
the harness, keeps the reports, and builds the examples from them. Two dev-only tools, neither part of the library:

1. `node tools/wargame-test/terrain-checks.mjs [--port 6591]`: a receiver on 127.0.0.1 that prints a token and the
   line to run in the harness console. It takes a request only with that token, from a page on localhost, only for an
   example of `index.json` that is not an attack, and writes `tools/wargame-test/terrain-checks/<id>.json`; it stops
   once every one is in (eleven since Phase 10: the eight defences and delay and the three withdrawals).
2. In the harness (`npm run dev`, the terrain bundle served, `planBuilder.useTerrain` on):
   `await (await import('/tools/wargame-test/terrain-checks.browser.ts')).run({ to, token })`. It opens the
   Intelligent Deployment tab (refused unless En force, En type and Ground are Auto, with no threat marker and no En
   front: the examples must not depend on what was set), places each example as the Play list does, checks each
   course on its own symbols and the En's (`PlanBuildTab.checkRecords`, the same as Gather's `checkCourse`), reads it
   again until no terrain tile is pending and two reads agree, takes the placement's id off the symbol ids (so a
   second run gives the same bytes) and sends the report with the plan file's sha256 and the bundle's build stamp.
   A Div plan reads about 370 terrain tiles, more than the tab keeps (256), so the tab's tile cache holds 1024
   (`cacheTiles`) while this runs and its own size after.
3. `node tools/wargame-test/make-examples.mjs`: an example whose report matches its plan file (`planSha`; a changed
   plan is said and built geometry only) takes its Own moves from the report's what-if (the Sup / C Pen moves on the
   routes found on the ground, `buildScenario` as Gather does) and is written twice, from the same plan and moves:
   `exN.json` gated geometry only, as before, and `exN.terrain.json` gated by the terrain check (the name ends
   "(gates with the terrain)"). Only the gates and the name differ. `index.json` gives `terrain: { checked, bundle }`
   and `terrainFile`. The plan files are not changed; the attacks are not checked with the terrain (their moves are
   the attack's own, Phase 9).

**Why two** (the user, 3 Dec 2026: "both ... can be used"): with the terrain, every course that has moves fails a row
(Fields of fire, Moves in time, Approaches covered, AT cover, Frontage), and the service stops a course with a failed
gate, so its moves would never be played. Geometry only (the default) plays every course's moves; With the terrain
shows which courses the ground rules out, and why.

| Example | Own moves | Failed rows with the terrain |
|---|---|---|
| ex1 Bn def plains | A 2, B 2 | A: Fields of fire, Moves in time; B: Approaches covered, Fields of fire, Moves in time |
| ex3 canal def | A 2, B 2 | A: Fields of fire, Moves in time; B: Moves in time |
| ex4 desert delay | none: a delay's check is a withdrawal, with no what-if (Phase 10 times it) | none (since 3 Dec 2026 read as a delay, and no geometry gates: see Phase 10) |
| ex5 mountain def | A 3, B 2 | A: Fields of fire, Moves in time; B: Fields of fire |
| ex6 own Bn Def | 3 | Frontage, Approaches covered, AT cover, Moves in time |
| ex8 own Bde Def | none: the check plans two Sup posns but names no unit free to move to them | Approaches covered, Fields of fire, AT cover |
| ex10 own 12 Bde Def | 2 | Frontage, Approaches covered, Fields of fire, AT cover, Moves in time |
| ex11 own Div Def | none: both Sup moves found no way on the ground (blocked) | as ex10 |
| ex12 Bn wdr by night | none: the withdrawal is the course's own (Phase 10) | none |
| ex13 Bde wdr by night | as ex12 | none |
| ex14 Bn wdr by day | as ex12 | none |

Played on the real bundle (ex1, 300 runs): geometry only, both courses play, with four move deadlines ("D Coy to
Sup 1: in time 8 in 10 if released by H-0:33"); with the terrain, both are stopped ("Failed gate: Fields of fire,
Moves in time").

## Phase 10: the Own withdrawal and delay timed (3 Dec 2026)

Until now a withdrawal or delay course carried its plan check's gates and nothing more: no example was a withdrawal
and ex4's delay was played as a defence. Phase 10 times the withdrawal by night, by day and the delay, and the En's
follow-up. The user's choices (3 Dec 2026): when the En follows a night withdrawal is a setting, first light by default;
his follow-up at the IPB book's rates; the programme anchored on the Aprc's time of denial, else last light; all three
kinds now. No fight is judged: the En moves at the book's rates, and a hold ends when he is within reach.

**What it answers** (service model `withdraw`, findings `f-wdr-<course>-...`; GeoCore `docs/wargame.md` "The Own
withdrawal and delay"):
- **The programme on the clock** (by night): the steps from last light on D Day (`PlanDoctrine withdrawal.programmeMin`,
  IBB s75 para 11 pp 379-380), moved with the Aprc's time of denial when given, and the conflicts with its other
  timings (no rearward move before, the denial after first light, the last of the move in daylight: OoW Vol III p 19
  para 17, p 44).
- **Each group in** (leave, EP, through the Int Posn's passage points, in), with 8-in-10 ranges; **through a passage
  point before the En**, and two columns through one point queued (`MoveDoctrine road.tpp`).
- **By day and in a delay** each group holds its posn until the En's lead is within the posn's reach, its longest
  direct-fire weapon in the ORBAT (`WargameDoctrine withdrawal.holdRule`, E; `directFireTypes`, M), or until a phase
  line's DTG beside it; **back before the En closes** (a race, not a fight); **the delay gained**: the En's march from
  the first posn's reach to the last posn, against the Aprc's delay.
- **The En follows**: by night from the setting's time (below), by day and in a delay from H (he is in contact); on from
  his avenue's end through each posn at the IPB rates. Where the lead's vehicles have no way on (a bridge of unrecorded
  class for tracks, NO-GO), his first unit on foot goes on on foot (E: a follow-up is made by the force).
- **Clear of the line by** (the Aprc's Wdr limitation "clear by", OoW Vol III p 19 para 17 c): the last troops' crossing
  and the **latest thin-out** that still meets it (a decision, with the programme's spare or how late it is). The line
  is read run on past its ends (E: a BL is drawn across the Bn's front only); the map shows it as drawn.
- **Done before first light** and **in the En's view on the way back**.

**Gather** (`WargameScenario.ts`): a course whose built plan is a withdrawal recipe (`bn-wdr-night`, `bde-wdr-night`,
`div-wdr-night`, `bn-wdr-day`, `bn-delay`, with the tab's variants; `wdrKindOfRecipe`) gets `withdrawal` from its symbols'
roles (the posns in order back; by day each Coy's own and fresh posns; a delay's DP 1 round the Coys on it), its routes
back (the plan check's, laid round NO-GO on the ground, else as drawn), EPs, passage and contact points (each with the
posn nearest it within 1.5 km) and rear parties. By night the groups leave at their steps: the forward Coys at the time
of denial, the depth and the HQ at the depth's step, the rear parties at the final abandonment (30 min after the
forward troops are clear, MIB s27 p 223), the covering troops mounted; the programme from PlanDoctrine
(`withdrawalFiguresFrom`; without it the same defaults, said). The Aprc's *denied until*, *no move before* and *clear by*
become `denyH`, `noMoveBeforeH` and `clearOfLineBy` (the line named, else the withdrawal's clear line or BL, said; a
line named but not drawn, or a time that is not a D-time, is listed, never guessed). The scenario's kind is `wdr` or
`delay`. Start counts *Wdr groups* and *Wdr posns*.

**Setting** `wargame.wdrFollowUp` (Ctrl+K, Conditions): *At first light* (the default: the rear parties have kept the En
from knowing, OoW Vol III p 45), *At the final abandonment*, *When the En sees it* (first light at the latest; with none
of his posns or drones on the map, first light, said).

**The board**: the battle clock's Own lane carries each group's walk to the EP and its drive, the En lane the
follow-up; map styles `wdr-foot` (blue dashed), `wdr-drive` (blue), `wdr-en` (red short dash), `wdr-clear` (amber long
dash), `wdr-ep` (blue square), `wdr-pp` (hollow blue circle), `wdr-br` (hollow grey square). Copy for the Aprc and Send
to the Aprc carry THE WITHDRAWAL as its own heading; the thin-out goes with the decisions.

**Examples** (`make-examples.mjs`, all at the plan check's defaults, gated with the terrain in `exN.terrain.json`):

| Example | Plan | Played (seed 7) |
|---|---|---|
| ex12 Bn wdr by night (Sialkot, back toward Daska) | `bn-wdr-night`: an Int Posn, the new posn about 25 km back | clear of the BL at H+5:36 by H+6:30, the programme 54 min to spare |
| ex13 Bde wdr by night (Shakargarh, back toward Narowal) | `bde-wdr-night`: two Int Posns (OoW Vol III Annex P) against one | clear at H+10:01 against H+8:00: the denial 2 h 01 min too late on both courses |
| ex14 Bn wdr by day (Kasur) | `bn-wdr-day`: the leap-frog, a 4 h delay ordered | every group back before the En closes, 20 min to 2 h 30 min to spare (9-45 min before the ORBAT fix below); the En's MIB tracks are held at a canal and the En's Inf Bn goes on on foot |
| ex4 desert delay (Cholistan) | `bn-delay`, successive and alternate | the En's Recce Sqn from DP 1 to DP 3 in about 29 min against 12 h: the march only |

**ex4 changed** (3 Dec 2026): its En was drawn behind the delay posns, on the Own side; his units and arrows now come
from the front, and the terrain checks were made again. Its old geometry file carried a defence's gates
(Frontage failed): a withdrawal or delay has no check without the ground (the tab reads one only with the terrain,
`PlanBuildTab._smallReport`; `PlanCheck` alone reads it as a defence), so the geometry files of ex4 and ex12-ex14 have
no gates and their terrain files the check's own rows.

**Fixed on the way**: `checkWithdrawal` read as drawn returned its routes in the plan frame, not world metres, so Gather
took them for the wrong place; they now go back in world metres (`PlanWithdrawal.ts`).

**Fixed 3 Dec 2026, the ORBAT brief** (made while the user was out, on the user's "take sensible decisions"; GeoCore
`data/orbat`, `walkHolding`): the brief counted a unit's own weapons and vehicles when it listed either, else its
children's. A Mech Inf rifle Coy lists its vehicles but holds its weapons in its Pls, so its brief had none and its posn
was "held until the En is at it" (ex14). Weapons and vehicles now roll up apart: the unit's own of each when it lists
any, else its children's; what it lists itself is never counted again, and a unit that lists both is as before. Played
on every example (seed 7), only ex14 changes (both its files): its holds at the GL HMG's 1,750 m, A Coy leaving at H+0:08
instead of H+0:28, B Coy's last leg back with 1 h 11 min to spare instead of 9 min. A group holding a posn of its own
label now "holds its posn" (was "A Coy holds A Coy"). The example files are unchanged: the service reads the ORBAT.

## Phase 11: the water crossing and the bridgehead (3 Dec 2026)

Until now a crossing built by the Intelligent Deployment tab (`bn-cross-two-up`, `bn3-cross-two-up`, `bde-cross-two-up`,
`bde-cross-four-bn`, `div-bridgehead-two-bde`) was read by Gather as no attack at all: its Check my plan is
`task: 'crossing'` with no groups. Phase 11 times it: the boats' waves, the engineers, the rafts, the bridge, the tanks
and the vehicle lanes, raced against the En's counter-attacks and first light. The user's choices (3 Dec 2026): the
engineers start the rafts and the bridge **once the break-in is taken** (every phase that goes in at H has taken its
Obj: the crossing places are then clear of the En's aimed small-arms fire, IBB S46 para 24 b p 240; Check my plan
starts them at H, and the finding says so), the vehicle lanes through the En minefield are begun at H; the service
**works out the moon** (a night minute is moonlight while the moon is up and at least half lit,
`WargameDoctrine light.moonlitFrac` 0.5, E; without a D Day every minute is dark night, IC s70 para 3 d p 355); a job
that runs from one light into another goes on **pro rata** (`crossing.proRata`, E). No fight is judged.

**What it answers** (service models `assault` version 2 and `crossing`, findings `f-x-<course>-...`; GeoCore
`docs/wargame.md` "The water crossing"):
- **Across by boat** (`f-x-<c>-boats`): the M2 assault boats (`PlanDoctrine crossing.boatsPerBn` a leading Bn, at most
  `boat.perDiv`), the men a wave, the round trip over the width (Annex Q para 3 p 467), each load in its wave and when it
  lands. The phases at H enter the water at H (the water line is their start line) and assault from the far bank; a
  later phase's units cross in their wave and march on from the landing on the far bank once the Obj before is taken.
- **Engineers start**, **Rafts ready** (the RRs and jeeps first, IC s71 para 18 p 366), **Bridge open** (the M2 set
  that spans the gap at the bridge site and its seats; longer than the division holds said as Corps bridging),
  **Tanks across** (the Cl 50 bridge when the holder holds its span, else the Class 50 raft one tank a trip),
  **Vehicle lanes** (Annex Q para 4 p 468: the first Pl's 108 m by the light, the next Pl 100 min after,
  `WargameDoctrine crossing.nextPlMin`, R): each with the light it was worked in.
- **Bridge by H+3:30** (IBB Fig 21 p 239), **Tanks across before the En C Attk** per option (the RRs, the first tank
  and a tank Sqn against his arrival: IC s71 para 17 p 365; a race, not a fight), **Bridge and tanks across before
  first light** (OoW Vol II s14 p 52; IBB S47 paras 14-15 p 247) and **Bridge site under observation** (the far-bank
  places the plan check found, each until the Obj it lies in is taken; those beyond the bridgehead throughout).

**Gather** (`WargameScenario.ts`, `readCrossing`): a course whose check is a crossing (else whose built recipe is one)
gets an `attack` from its built roles: each axis with its unit by role (`crossUnitRoles`: A / B / C Coy, the Bns, the
Bdes), its Obj (nearest the axis's head), FUP, the water line as its start line and its Assy Area; a later phase
follows the phase whose Obj is nearest its tail. `crossing` comes from the check's reading: the obstacle line and
width, the **gap at the bridge site** (`obstacle.bridgeWidthM`; `PlanCrossing` now returns each bridge's `widthM`),
the crossing places, bridges, observers, the bridgehead line and the En minefield's depth across the obstacle; whose
bridging by the plan (an armoured division's for a Div bridgehead, else the infantry division's). What it cannot read
is listed, never guessed: no Obj drawn (a Div bridgehead laid by phase lines), the water not read (the check needs the
terrain), the width not read (`wargame.inputs` `crossing.widthM`). No light is sent: the service reads the moon.
Start counts *Crossings*.

**The board**: the battle clock's Own lane carries *Across by boat*, *Engineers: <raft>*, *Engineers: <bridge>* and
*Tanks across*; map styles `atk-boats` (blue short dash), `x-obstacle` (the water line), `x-bridge` (blue square),
`x-place` (hollow blue circle), `x-obs` (hollow red circle). Copy for the Aprc and Send to the Aprc carry THE CROSSING
as its own heading.

**Examples** (`make-examples.mjs`; the plan placed with H on the water, `pivotRole: 'xTgt'`; terrain-checked in the
harness so the check's reading carries the width, and both files carry it; the geometry file has no gates):

| Example | Plan | Played (seed 7, book run) |
|---|---|---|
| ex15 Bn crossing by night (UBDC, Khem Karan - Amritsar) | `bn-cross-two-up`: A, B Coys at H onto the bund, C Coy to the depth Obj | 22 boats; engineers at H+1:37 (OBJ 1 taken); raft H+2:07; the M2 195 m set (150 m gap at the bridge site) open H+7:04; tanks by the Cl 50 raft, first H+4:14, a Sqn H+21:07; the En AFV Sqn at H+0:44 |
| ex16 Bde crossing by moonlight (UBDC, SW of Amritsar) | `bde-cross-two-up` against `bde-cross-four-bn`, both through a 966 m En minefield | 44 boats; engineers at H+1:35; bridge H+4:35 by moonlight; the lanes (9 Pls in turn) open H+18:20, so the raft's first load and the tanks wait for them; the En Armd Regt at H+3:19 |

**Changed from the plan on the way**:
- **The landing moved out past the bund.** The first landing point lies half the width and 30 m past the line; where
  the class grid draws the water and its bund wider than the width read, it fell inside them and C Coy's march went
  round by a bridge (4.2 km). The landing now walks out across the far bank to the first cell the mover can stand on
  (`landingOn`, within 400 m, M); with dry ground it is unchanged.
- **The obstacle line folded on itself** (`MovementGuideWater.chainLine`): the probe hands out a fresh wrapper for
  each line on every call, so a canal chained onto itself; lines are now told apart by their points.
- **Each Obj named once** ("once OBJ 1 is taken", not "OBJ 1 and OBJ 1") and the observers counted per Obj taken
  ("3 taken with OBJ 1 at H+1:37").
- **ex15 has one C Attk option** (its priors `[1]`).
- **The agreement** compares the engineers' work begun at H in each light against the plan check's, not the model's
  own start and pro rata light (its rulings on top); `workTimes` and `lanesDone` are the one place both are worked.

## Phase 12: the advance to contact (3 Dec 2026)

Until now an advance built by the Intelligent Deployment tab (`bde-advance-armd` the Armd Bde of OoW Vol II Fig 2,
`bn-advance-one-up` a Bn as the Adv Gd, `div-advance-inf` an Inf Div on one axis, `div-advance-two-bde` an Armd Div on
two axes) was read by Gather as gates only: its Check my plan is `task: 'advance'` with rows and no groups, so nothing
was timed and nothing met the En. Phase 12 times it from H to contact. The user's choices (3 Dec 2026): the rate along
the axis is **the ground**, stretch by stretch (`WargameDoctrine advance.rate`, E: a road stretch at the column's road
speed with the road rules' halts, any other at the IPB rate for the mover over the going, wet ground and the light; the
plan check's March row times the whole axis as a good road); contact is **with the En posns on the map and the En
moving toward the advance** (`advance.contact`, E); **the leading troops go on at a bound** (`advance.boundHalt`, E:
IC s58 para 4 p 242 prints no time for securing one), a halt there only as the user's input `wargame.inputs`
`advance.boundHaltMin`. A race, not a fight: what happens at contact is not judged.

**What it answers** (service model `advance`, findings `f-adv-<course>-<axis>...`; GeoCore `docs/wargame.md` "The advance
to contact"):
- **The march on the axis** (`f-adv-<c>-<axis>`): each echelon (the C Tps, the Van Gd, the Main Gd, the Main Body; a
  Bn's tanks, vanguard, ATGMs, Bn HQ, mortars and main guard) from where it is at H, the leading one at each bound and
  report line and the end, how much of the axis is on roads, the halts (10 min after each 110 min running, SD Vol II p
  14.1402; every third a 30 min long halt, the old Mov Plan code). Each echelon keeps at least its distance at H behind
  the one ahead (`advance.order`, E).
- **Contact** (`-contact`): when and where the leading troops first come within the reach of an En unit or posn (its
  longest direct-fire weapon in the ORBAT; not known: `advance.meetM` 2000 m, E, said), or meet the lead of an En option
  moving toward them; then when the Van Gd is there.
- **Rear elements up** (`-up`): each echelon behind at the edge of the En's reach and how long after contact (IC s61
  para 7 p 261).
- **The water crossed** (`-x`): each water feature on the axis, when the C Tps are at it and when the Van Gd is, so how
  long the C Tps hold it alone (OoW Vol II s4 p 10); a bridge a tracked column refuses (below Cl 50 or its class not
  recorded) holds the tracked echelons there and asks for its class (the Finding view's Give the class box).
- **The light** (`-light`): the leading troops' last bound before the next change of light, else how far along they are.
  When contact comes short of it the race is the contact's (what happens at contact is not judged, so the leading troops
  are not timed on through the En); when they never get there it says why (the crossing that holds them, else the book
  rates); the runs' share is in words: in no run, in every run, else n runs in 10.

**Gather** (`WargameScenario.ts`, `readAdvance`, `isAdvanceRecipe`): a course whose built recipe is an advance gets
`advance` from its symbols' roles: each axis as the tab routed it (its CTRL_PTS, read from the end toward the leading
troops as the head; as built it ends at the leading troops, so Gather runs it straight on past the head to the nearest
En on its line, within 2 km of it (a posn's near edge: the leading troops meet the En there, and the water beyond is not
theirs to cross), else 2 km past the farthest En ahead, or 10 km with no En, said), the SP (else the leading echelon's place), the echelons in order
along the axis front first (each unit on the axis nearest it within 2 km; the flank guards are not timed, their routes
are not drawn, said), the bounds and report lines on the axis each crosses. An armoured advance's units with no mover in
the symbol go tracked (said). **On an advance an En posn drawn holds its ground** (`wayForce`): a unit read with an
outline is left out of the En options' moving force, so the advance meets it where it stands; all stay in the force only
when no other En unit is left to move. The scenario's kind `adv`; Start counts *Advance axes* and *Echelons*. No advance
is read from symbols alone: an advance drawn by hand (no built recipe) is not timed; since Phase 14 an Own arrow drawn
with no Obj within 2 km of its head is left out of a symbols-read attack and said so ("an advance drawn by hand is not
timed: build it in the Intelligent Deployment tab").

**The board**: the battle clock's Own lane carries each echelon's march, the En lane the contact; map styles `adv-axis`
(blue long dash), `adv-line` (grey), `adv-contact` (hollow red diamond), `adv-en` (red circle), `adv-x` (blue-green
square). Copy for the Aprc and Send to the Aprc carry THE ADVANCE as its own heading.

**Examples**, laid on the ground as the tab lays them: `make-examples.mjs` writes each plan's fit request
(`terrain-checks/<id>.fit-request.json`); the harness (`fitAdvances` in `terrain-checks.browser.ts`) fits it with the
tab's own `_fitOne` (the axis routed for tracks, the bounds on the water ahead, report lines on the lateral roads,
halting areas) and posts it to the receiver's `/fits` (`terrain-checks/<id>.fit.json`); `make-examples.mjs` then places
the fitted items in the tab's frame (`placerMerc`) and the terrain check reads them as an advance. Both files carry no
geometry gates (an advance is read with the terrain):

| Example | Plan | Played (seed 7, book run) |
|---|---|---|
| ex17 Armd Bde advance to contact (Kasur, toward Khem Karan) | `bde-advance-armd`: C Tps, Van Gd, Main Gd, Main Body; an En Coy posn beyond a canal about 10 km ahead, an En Armd Regt moving up | the C Tps within reach of the En Coy 9.0 km past the SP at H+0:06, the Van Gd there at H+0:27; Main Gd H+0:37, Main Body H+0:40; the canal's bridge of unrecorded class holds the tracked column (its class asked); 9 gates pass, Bounds unchecked (no water ahead on the fitted axis) |
| ex18 Bn as the Adv Gd (Pasrur, toward Chawinda) | `bn-advance-one-up`: Tks, Van Gd, ATGM, Bn HQ, 81 mm Mor, Main Gd; an En Pl posn about 5 km up the axis, an En Armd Sqn moving down it | RL 1-4 at H+0:01 to H+0:15; the tanks within reach of the En Pl 3.2 km past the SP at H+0:08, the Van Gd 45 min after; the Main Gd up at H+1:28; 12 gates pass, Bounds unchecked |

**Changed from the plan on the way**:
- **The examples are fitted on the ground** (above): straight axes from the recipe crossed water with no bridge and
  every echelon was held at it.
- **En posns hold their ground** (`wayForce`): Gather put every En unit into the options' force, so a posn was never met
  where it stood and ex17 had no contact.
- **A foe of unknown reach** is met within `advance.meetM`, as a moving lead of unknown reach: "reached at it" meant a
  point foe was never reached. `WargameDoctrine advance.meetM` and `contact` say so.
- **The road halts cite their book**: `MoveDoctrine road.halts` carries SD Vol II p 14.1402 (verify.py: found, PDF p
  722) and the long halt its source (the old code); before, the service's doctrine check refused them and the columns
  marched without halts. Only the advance reads them.
- **The agreement** (`fixtures.mjs` `advances`, GeoCore `TestAgreementAdvance`): `PlanAdvance.advanceSerial` is
  exported for it (the serial the March row moves, unchanged); 10 invented marches, worst 0.11 min an hour.
- **The run-on ends at the nearest En on the axis's line** (3 Dec 2026, after ex17 was played on the board): run on 2 km
  past the farthest En (the Armd Regt moving up), ex17's axis crossed two canals beyond the En Coy posn, 14.6 and 20.1 km
  past the SP, which no echelon reaches, and the water finding listed them as holding the column. Gather now ends the
  run-on at the nearest En within 2 km of its line (the posn's near edge); 2 km past the farthest only when none is that
  near (an En off to a flank), 10 km with none. The permanent water 10.4 km past the SP stays: it lies between the axis's
  head and the posn. ex18's axis as fitted runs 6.7 km past its leading troops, so it is taken as drawn (not run on) and
  is unchanged. The water finding's 8 in 10 prints one figure when both ends round to the same minute ("22 min", was
  "22-22 min"; GeoCore `aloneWords`).
- **The light finding says why** (3 Dec 2026, ex17 on the board): it read "C Tps does not reach the end of Axis at book
  rates: not before last light (H+10:27). Before last light in 0 in 10 runs.", though the C Tps are held at the canal,
  not slow. It now names the crossing that holds them (else the book rates), the contact's time against the light, and
  the runs' share in words: "In no run is C Tps at the end of Axis before last light." / "In every run ..." / "... in n
  runs in 10" ("fewer than 1" or "more than 9" where the share rounds to 0 or 10 but some runs differ; GeoCore
  `lightOddsWords`). ex17 now reads "C Tps does not reach the end of Axis: held at the canal 9.3 km past the SP (a bridge
  of unrecorded class). Contact 9.0 km past the SP at H+0:06, 10 h 21 min before last light (H+10:27). In no run is C
  Tps at the end of Axis before last light."; no other finding changes.
- **Contact comes first; one figure; no blank rate** (3 Dec 2026, ex18 on the board): ex18's axis as drawn runs 3.5 km
  on past the contact with the En Pl, and the light finding timed the Tks to its end at H+0:17, after contact at H+0:08:
  through the En. When contact comes short of the end (or the last bound) the light finding now races the contact:
  "Contact comes first: Tks (Van Gd) within reach of En Pl 3.2 km past the SP at H+0:08 at book rates, 10 h 15 min before
  last light (H+10:23) (the same to the minute in 8 runs in 10). That is short of the end of Axis (6.7 km past the SP);
  what happens at contact is not judged, so Tks (Van Gd) is not timed on to it. In every run contact comes before last
  light." ex17 reads the same way, the canal beyond its contact still named ("Beyond the contact the canal 9.3 km past
  the SP holds C Tps besides"). An 8-in-10 range whose ends print alike is one figure everywhere ("at H+0:13", "the same
  to the minute", "H+0:17"; was "between H+0:13 and H+0:13", "H+0:13-H+0:13", "H+0:17 to H+0:17"): GeoCore `spanWords`
  / `betweenWords` in the En's approach, force ratio, losses, obstacle, queue, salvo, withdrawal and Compare texts, and
  the board's range tile, the battle clock's tooltip and the after-action table (`WargameFormat.spanText`). The losses
  finding names no rate when no unit of either side is counted ("(LSF p 50)", was "(LSF p 50:  a day)"). All 33 example
  files played at 300 runs: no doubled range is left.

## Phase 13: the covering troops' battle in the security zone (3 Dec 2026)

Until now the C Tps plans the Intelligent Deployment tab builds (a BG's `bg-ctps-two-up` / `-three-up` / `-narrow`, SZB
p 17 para 28 b options 1-3; a Cbt Gp's `cbtgp-ctps-opt1` / `-opt2` / `-opt3`, pp 16-17 para 28 a) and a Div defence's SZ
(`PlanSz`: the C Tps per forward Bde, in the desert on DLs to a BHOL) were read by Gather as defences: the CATs were
posns the En attacks from H, and the mask posn, the DLs, the fall-back routes, the BHOL and its passage points were not
read. Phase 13 times the battle as a delay (Phase 10's `withdraw` model with an `sz` block). The user's choices (3 Dec
2026): **how long a DL holds is a setting** with three rules, the book's turn the default; **the six C Tps plans as their
own course and a Div defence's SZ**; **own losses only**.

**Setting** `wargame.szHold` (Ctrl+K, Conditions; the Start view's chips under the DLs count, each with its line):
- *Book's turn: a DL holds 3 h from contact.* (`turn`, the default) the time the En's shallow manoeuvre takes to turn
  it (SZB p 19 para 31 a; the CATs fall back when his follow-up is about to outflank them, p 20 para 32 f); the deep
  manoeuvre's 6 h given beside as the most a DL can give.
- *Outflanking routed: a DL holds until the En gets round it.* (`outflank`) his follow-up force is routed from where
  his lead is held round the quicker of the DL's two open ends (`sz.flankClearM` 500 m, M, outside its reach) on the ground at his
  rates, to the shallow manoeuvre's depth behind it (PlanDoctrine `securityZone.ctps.enShallowDepthM` 10-15 km, SZB p 19
  para 31 a); the DL falls back when it gets there.
- *March only: a DL holds until the En is within its reach.* (`reach`) Phase 10's rule: the delay is his march.

A DL's phase-line DTG holds it until then under every rule. While a DL holds, each En option's lead is held where it is
first within the DL's reach (`sz.holdLead`, E); the DL falls back at the soonest any option turns it (`sz.eachOption`,
E). No fighting is judged.

**What Gather reads** (`readCtps`): a course whose recipe is `bg-ctps-*` / `cbtgp-ctps-*` becomes kind `delay` with a
withdrawal: the mask posn (its Tk Tp back to DL 1, p 19 para 32 c), DL 1-3 as lines, the BHOL as a line with its
passage points (pp 21-22 para 35), the KGs; each CAT (a Cbt Gp's BGs) holds every DL from the one it stands on in turn
(successive, pp 14-15), or every other one in the narrow sector (alternate, p 16), its first leg along its drawn
fall-back route, then through the BHOL; the BG / Cbt Gp HQ goes back with the body nearest it; bodies shown on foot are
taken as tracked (the C Tps are mobile troops, p 17 para 28 b-c), said. The plan check reads a C Tps plan as a defence,
so its what-if Sup / C Pen moves are left out, said. A Div defence (`div-def-*` with `ctps` units) keeps its kind and its
moves and gets the C Tps' withdrawal beside them: on DLs to the BHOL in the desert, else a screen ahead of the FDL held
until the En is within its reach (SZB p 3 para 6); its C Tps, one per forward Bde, are named (L) / (R) facing the En;
its Own moves are timed against the En as the C Tps hold him (GeoCore timespace `szHeld`).

**What it answers** (service model `withdraw`, findings `f-wdr-<course>-...`; GeoCore `docs/wargame.md` "The covering
troops' battle"):
- **The mask posn's race** (its group's `-g<k>-back`) and **each CAT back to the next DL** (`-g<k>-back`): when it is in,
  and the margin before the En is within the next posn's reach; late, the posn's fire is masked while it comes through.
- **Each DL** (`-dl<k>`): contact, the fall back, the time held under the rule set, each En option's hold.
- **The killing grounds** (`-kg-<option>`): the En's time in each KG on his held way (SZB p 13 para 25 e), the holds at
  a DL inside one counted.
- **Through the BHOL** (`-bhol`): the last body through before the En is within its reach, the handover (pp 21-22 para
  35); two bodies at one passage point queue.
- **The delay gained** (`-delay-<option>`): the En's lead from the first posn to the BHOL, the DLs' share and the rest his
  march, against the delay ordered (`delayFor`).
- **The En follows** (`-en-<option>`): his lead at each posn; drawn on past the last (a Div defence's, to its FDL), its
  end too, later by the DLs' holds.
- **The C Tps' own losses** (`-losses`): each body's hours in contact at the book's planning rates (LSF p 50, the
  owner's ruling of 1 Dec 2026) against the ineffective mark (30 %, TC 3-09.81 p 3-22); the casualties inflicted on the
  En are a fight, not judged.

THE C TPS BATTLE in the Aprc text and Send to the Aprc holds a course's withdraw findings when it has a DL, KG, BHOL
or losses finding; a plain withdrawal keeps THE WITHDRAWAL. Map styles `sz-dl`, `sz-bhol`, `sz-flank` (the En
follow-up's way round), `sz-kg`. The battle clock shows each body's legs and the En's lead held on Phase 10's lanes.

**Examples** (terrain checks as part C; their geometry files carry no gates, a C Tps plan is read with the terrain):

| Example | Plan | Played (seed 7, book run) |
|---|---|---|
| ex19 BG C Tps battle (Cholistan, opposite Khajuwala) | `bg-ctps-two-up`: the Tk Tp in the mask posn, A and B CATs on DL 1, C CAT in depth, the BHOL with two passage points; an Armd Regt and an MIB lead an IAB | the mask posn back at H+0:37, 0 min to spare; DL 1-3 each held 3 h; 3 h 08 min in KG 1; the last CAT through the BHOL at H+10:43, 15 min late; 9 h 57 min gained against the 12 h ordered |
| ex20 Cbt Gp C Tps battle, option 1 (Cholistan, south-east of Derawar Fort) | `cbtgp-ctps-opt1`: the heavy BG on the main armour approach, a BG on the secondary, a BG in reserve, three DLs 9 km apart; two Armd Bdes lead an Armd Div | meets its 8 h (the service's `max_area_km2` must be 4000 or more) |
| ex21 Div defence in the desert with its SZ (Thar, east of Chachro) | `div-def-two-up` with the Ground chip on Desert, the IB 35 km ahead: the C Tps per forward Bde on DL 1 by the IB, three DLs to the BHOL; a RAPID and an IAB lead an Armd Div | DL 1-3 held, the En on to the FDL at H+10:43; the Div reserve's move released by H+10:20 |

**Changed from the plan on the way**:
- The rule rides once per course (`Withdrawal.sz.hold`), not per hold; the mask posn's race and the delay gained are
  Phase 10's findings (`-g<k>-back`, `-delay-<option>`), not new ids; the KGs are timed in `withdraw`, not `fires`.
- The ORBAT gives the CATs' unit types (MIB Coy, Tk Sqn) no weapons, so a DL's reach is the posn itself and each race is
  tight (0-3 min): a data gap, not fixed.
- See `Wargame_Plan.md` "Phase 13 as built" for the whole list.

## Phase 14: an attack read from its symbols alone (3 Dec 2026)

Phase 9 times an attack only from a Check my plan (its groups: each axis with its Obj, FUP, SL and the phase it
follows). With no check (an attack drawn by hand and gathered before Check my plan is run on it, or a built attack
gathered while the Intelligent Deployment tab has not been opened this session) the course had no attack, no C Attk
option and no `capturedBy`. Phase 14 reads the attack from the course's own symbols, by the check's matching rules made
stricter. The user's choices (3 Dec 2026): **the arrow, its Obj, an FUP and an SL must all be drawn**; **no gates,
said**; **an advance drawn by hand said only**; **Plan 7 from its symbols as the example**.

**What Gather reads** (`symbolsAttack`, then Phase 9's `readAttack` with `strict` on): only for a course with no check
of its own, hand-drawn (no plan id) or a built attack recipe (`attk` in its id; never a crossing, advance, defence or
withdrawal). Each Own Main / Sp Attk arrow (and the direction arrows the check reads), Coy arrows side by side merged
into the Bn axis they make (`mergeCoyArrows`), the head the arrowhead; an axis whose tail is within 1.5 km of another's
Obj and goes deeper follows it (IBB p 186, the check's rule); the plan's echelon by the check's own strength rule
(PlanCheck `attackEchelonOf(strengthOfSyms(...))`, levels from PlanDoctrine `enemy.levels`). An axis is timed only with
an Obj within 2 km of its head (an En posn or a 2525D Objective), an FUP of its own within 4 km of its tail (a check lets
a later phase use the one before's) and an SL within 1.5 km (a later phase may start on a phase line, IC s66 para 8 h
p 309); one lacking any is left out and said, and so is a phase that follows one left out. The assault units (by role,
by label, else the nearest) and the Assy Area (drawn, else the units' middle behind the FUP, else
the march not timed) keep Phase 9's fallbacks. The kind is `attk` when a course is read so and no check gives a task; a
course none of whose axes can be read gets a note and no attack. The contract (additive): `Attack.from: 'symbols'`,
`Attack.leftOut[{ label, lacks }]`, `AttackPhase.read { units, sl, obj, assy? }`.

**What it answers** (service model `assault` v3): everything Phase 9 answers, timed alike (the same model on the same
phases), and a watch **Read from the symbols (no plan check)** (`f-atk-<course>-read`) leading the course's attack
measures: how each phase was read (the Obj an En posn or an Objective, the FUP and SL drawn or a phase line, the units
by role, label or the nearest, the Assy Area drawn or from the units), what was left out and why, and that the course
has no gates and the check's rows (force ratio, the ground, the FUP from the Obj, the SL square to the axis, the BOF, the
H-hour sum) are not judged: Run Check my plan on it to judge it. Its proof is the user's decision (E, 3 Dec 2026). Every
other attack finding of that course ends "Read from the symbols (no plan check)." Its map lines are the axes read
(style `atk-read`, dotted Own). The Start view shows the tile *Attack phases, read from the symbols (no plan check)*;
Copy for the Aprc and Send to the Aprc put the read finding first under THE ATTACK.

**Example**:

| Example | Plan | Played (seed 7, book run) |
|---|---|---|
| ex22 Bn Attk read from its symbols (Plan 7, no plan check) | the user's Bn Attk as drawn, the En Depth Coy added, a 2525D Assembly Area drawn 2 km behind the FUP; gathered with no Check my plan, so no gates | leave the Assy Area by H-2:01 (Atk1) and H-1:42 (Atk2); A Coy on En A Coy at H+1:03, taken H+2:33, reorganised H+3:13; reorganised 2 h 34 min after first light; the En Depth Coy's C Attk at H+1:00, 2 h 13 min before the Obj is reorganised; Atk3 left out (no FUP of its own within 4 km of its tail) |

**Changed from the plan on the way**: the `read` codes carry no `fup` (every phase read has its FUP drawn) and add
`assy`; `Attack.leftOut` added so the service can say what was left out; one reader (`readAttack`, strict) instead of a
separate groups builder; a strict read differs from a check where the rule says so (ex9's plan leaves Axis 4 out: no FUP
of its own). See `Wargame_Plan.md` "Phase 14 as built" for the whole list.

## The audit of 4 Dec 2026: the snapshot, the readback, steady, not checked, replay, the tabs

A static review of the board found six things; all are fixed here and in GeoCore.

**The snapshot a run is gathered from** (`Wargame.ts`, `WargameFormat.mapKey` / `staleReasons`). Gather keeps what the
scenario was read from: a key of the plan on the map (each record's id, its drawEss and pb* attributes, in id order;
showing or hiding a symbol leaves it alone), the settings that feed the scenario (dataset, H, D Day, zone, window,
ground, visibility, area margin, your figures, bridge classes, En follow-up, DL hold; H, D Day and the zone as Gather
takes them, the Aprc's first), the Aprc's limits, whether the Ground Guide was on, and the plan check it read (by
identity: a new Check my plan is a new object). An example as written minds only its own symbols and the dataset.
While the board is open on Start or Board the inputs are compared every 2 s (and on a setting change, on opening and
on a change of view); when they differ the Start view says what changed ("symbols on the map were added, moved,
edited or removed", "settings changed: H, ground", "Check my plan was run again" ...), **Run is refused until Gather
again**, and `run()` returns null. The Board view says what the run on it was gathered from and when ("Run r-0031:
gathered at 14:05 from the plan on the map (12 Own, 9 En units, 2 courses)") and, once the map has moved on, "The map
has changed since: these findings are for the plan as it was". A run of an earlier session says it plays the scenario
kept with the run.

**The readback before Run** (`WargameFormat.preflightRows`, the Start view's "What the run takes"): H with its zone
and where each came from (the Aprc's, your setting, the default: H by default flagged); D Day, or "None: the month is
taken as December" (flagged: light, moon and the month's odds are read for the month); the window in H and local
time; ground and visibility (dry by default flagged); the data with its versions (bundle built, ORBAT version, doctrine
files) and whether they are the same as PAMS8's copies (flagged when not read or not the same); the gates of each
course ("Not checked: no gate judged it (no plan check). Not ranked in Compare unless you ask.", flagged; a failed gate
flagged); the En options with their priors (none given: shared equally; some: the rest share what is left); the runs
and seed; your figures and bridge classes. While stale it is headed "as gathered, before the changes above".

**Steady, and the cap** (GeoCore `run/engine.go`, `WargameDoctrine.json stream.steadyChecks`, basis M). Two sets agree
only when every output a decision rests on agrees: the same findings, the odds and lever odds within a tenth, the
deadline and clock-time range ends within `steadyMin` (5 min; other ranges within a tenth of the larger value),
fails-when on the same inputs with coverage within a tenth, every why share within a tenth, the same levers. A set
is steady once its checkpoint agrees with the one before (`steadyChecks` 1): with the default checkpoints, at 300
runs at the earliest, as before. Two in a row was tried and measured: on all 22 examples at seed 7 the wider test with
one agreement already ran on the two examples where the old test (odds and deadlines only) stopped early (ex5's
fails-when, ex13's why still moving at 300; now 3,000 and 2,000 runs), and a second check stopped every example one
checkpoint later (ex5 at the cap) without moving any odds, deadline, range, why, fails-when or lever in the 1,052
findings; `steadyChecks` 2 stays a setting for a user who wants it. Runs auto that reaches its cap first ends with `capped: true`: the board says "From 5,000 runs:
the cap, not steady" and "Ended at Auto's cap of 5,000 runs before the findings were steady", and a Not steady note
says the odds, ranges and levers may still move. A finished set that is not steady says "not steady" (it said only
"From n runs").

**Not checked is not passed** (GeoCore `finding/compare.go`; the board's `compareStanding`). A course no gate judged
(no Check my plan, a hand-drawn attack read from its symbols) is played, and its tile says "Not checked: no plan check
gates it" (it said "In play"). Compare keeps it apart, by default out of the measures, tables and ranking ("Not
checked, kept apart"), and **Rank them too** asks the service to rank it with the rest (`rankUnchecked`), still marked
"(not checked)" and headed "Ranked although not checked", with **Keep them apart** to go back. Copy for the Aprc takes
the service's words, which say the same.

**After a restart** (GeoCore `POST /runs/{id}/replay`, `WargameClient.replay`). The service keeps a run's findings and
record on disk but its runs in memory; after a restart the clock's picture, the sample runs and Compare answer 409.
Each says so ("Not held by the service ... the findings and record, not its runs: Compare cannot be read") with
**Replay from the recorded inputs**: a new run of the recorded scenario, seed, models and course over the runs the
findings rest on, so the same findings, with its runs held; it joins the run list as "(replay of r-0031)" and the
board follows it. The service refuses a branch, a game's truth, a run still going and one whose data changed since
(each data set named), and the board shows its reason.

**The tabs and the text.** The tab row keeps the main path: **Start** (review), **Board** (the forecast), **Compare**,
**Report** (rehearse a report as a branch); **Finding** shows while a finding is open; **More ▾** holds Air, Cells
and Analyst, each with a line on what it is for, and shows the one open. Shift+Z walks them in that order; Esc closes
the menu before the board. The board's text is 14 px (was 13), supporting text 13 px in #c9d1d9 (was 12 px in
#b8c1ca), tables 13 px, chips and keys 12.5 px, the clock's lanes 13 px and its axis 12 px.

Tests: `run.mjs` 596 (709 with the service; the service checks: Auto capped at 20 runs says so, its replay gives the
same findings and holds its runs, a replay of no such run is 404), `doctrine.mjs` 747. GeoCore: `run/audit_test.go`,
`run/steady_test.go`, `api_test.go TestReplayRoute`. A run of a given number still gives the same findings bytes: only
the `steady` flag and where Runs auto stops changed, and at 1 and 20 runs (below `steadyFromRuns`) no set is steady
either way. Where Runs auto stops was measured on all 22 examples under the old test, the wider test with one
agreement and with two (above).

## Ways on the map and Play (4 Dec 2026)

The user asked whether the map moves with the clock, and for spatial tracks to watch how things unfold. Until now the
map drew the units only as dots at the clock time, the plan's own symbols staying where they were drawn, and a way
only in the open finding.

**The tracks** (GeoCore `GET /runs/{id}/tracks`, `WargameClient.tracks`, `RunTracks` in the contract). For the run on
the board the service reads its own picture (`state`) at every step of the window and sends each unit's way once: its
places at the clock times where the way turns, the unit stops or starts or its state changes. It is the picture the
clock shows, not a second model of the moves (checked at every seventh step, within 10 m and in the same state). The
board reads them once for the runs a set rests on (`_readTracks`, again when a set rests on more) and the map draws
(`WargameMap`, pure helpers in `WargameTracks.ts`):

- every unit's way faint and dashed, Own blue and En red, solid where the unit has been by the clock time, an arrow at
  its end (`endBearing`);
- the clock's hours (as on its axis) along each way where the unit is moving then (`tickMarks`; none where it waits or
  has arrived, so the marks never pile up at a place);
- the unit's dot and label at the head (`trackAt`), bigger while it moves, faint while it waits, as before.

The slider moves the heads and the solid parts at once, in place (no graphic is added); the En's likely and possible
areas follow when the slider rests, as before. A service without `GET tracks` (8748 before the swap) answers 404 and
the map draws the dots from the picture as before. The Cells view keeps its own picture and draws no tracks.

**Play** (the clock's ▶ Play / ❚❚ Pause and its speed list, `wargame.playSpeedH`, 1 clock hour a second by default;
15 min/s to 8 h/s). Play runs the clock from where it is, from the window's start once at its end, frame by frame
(`playStep`: a slow frame keeps the pace, a hidden tab counts as a second at most), the units riding their ways; the
board patches only the clock about ten times a second, and reads the picture again for the En's areas as soon as the
last one is in (no more often than every 400 ms; the clock's words say "playing · the En's areas as read at H+3:10").
Moving the slider, closing the board or another run stops it; stopping reads the picture at the clock time and checks
the decision alarm, which Play leaves alone while it runs. It plays in the Finding view too, the finding's lines with
the units moving over them.

What it does not do: the plan's own symbols on the map do not move (the wargame's dots and ways are its own layer);
moving a symbol by hand changes nothing in a finished run (the Start view says the map changed, and Run waits for
Gather), and an Own unit is moved in a run only as an order in the Report view (a branch).

Settings: `wargame.tracks` (Ways on the map, on), `wargame.trackTimes` (the clock's hours along the ways, on),
`wargame.playSpeedH` (1). Tests: `run.mjs` 608 (724 with the service), of them 12 offline (where a track puts its
unit, the way gone, the hours only where it moves, the arrow, Play's step, the clock's Play and speeds) and 3 with the
service (the tracks over the window for the runs a set rests on, every unit of the picture on its track at the clock
times read, 404 for no such run); GeoCore `run/tracks_test.go`, and the tracks address in the access test of every
role.

## The En attack timeline (5 Dec 2026)

The Intelligent Deployment tab times each Own move of a defence against the En attack as a timeline of named events
(PlanDoctrine `moves.timeline`, `PlanWhatIf.enemyTimeline` / `windowVerdict`): ordered at one event and done by
another, not raced against the En reaching the place. The wargame now times them the same way.

- **The events**, per approach, from the En start: **E1 contact**, the En lead at the En FUP distance short of Own FDL
  (`attack.fupFromObjM` on foot, `attack.tankFupFromObjM` in vehicles, the near end; IBB pp 201, 214;
  `moves.timeline.contactAt`, E); **E2 the En H**, E1 + the quick attack (`enemy.quickAttackMin`, MIB p 89: a Coy
  30-60 min, a Bn 60-100 min); **E3 the break-in on Own FDL**, E2 + the assault from the En FUP (on foot
  `moves.enemyAssaultMinPer100m`, IC p 684, plus the MW climb in the mountains; vehicles at the En rate); **E4 Own
  forward Pls about to be overrun**, the En H + 1.5 h (`cpen.decisionH`, IBB p 310 para 11 a), never before E3.
- **Which moves**: the readjustment to the alternates and the Sup posns E1 to E2 (IBB p 316 para 24, p 307 para 6),
  the C Pen E3 to E4 (p 307). Moves under shelling (`shell-`) are timed too now: they have the readjustment's window.
- **Gather** (`WargameScenario.ts`, `moveEvents`): for every what-if trigger with `orderedAt` and `dueBy` (E1-E4, the
  earlier first) the move goes as `from: { event }`, `needBy: { event, apch, fdl }`, `fdl` where that approach meets
  Own FDL (`EnTimeline.at`, plan metres, through the check's frame). A check without a timeline (or with E0) keeps
  `needBy.enAt`; the notes say which moves went which way, how many were under shelling, and any without an `fdl` (a
  check from before 5 Dec 2026: check the plan again).
- **The service** (GeoCore contract 1, additive; `model/timespace_events.go`): its own clock per approach, run by run,
  from the same PlanDoctrine figures: the En lead's speed to his FUP at the IPB rates for the going (the plan check
  uses its own approach rate, so E1 can differ by the rates; the windows are the same figures), the quick attack drawn
  over the MIB range (its low end in the book run), the assault pace over IC's 2-4 min a 100 m. The option is the
  approach's when its way passes within `WargameDoctrine events.fdlMatchM` (1,000 m, M) of `fdl`, else every timed
  option, the one leaving the least spare governing the run. In time when the ordering event + reaction + the move +
  settling in is no later than the event it is done by.
- **Findings** name both events ("Ordered at E1 contact on A1 (H+0:40 at book rates), done by E2 the En H (H+1:10):
  in time 8 in 10; 12 min spare ..."), the quick attack and E4 rules with their pages, and "The En start moves this
  clock, not the time the move has"; when 8 runs in 10 need the move ordered before its event, they say by when and
  that it is before the event that orders it. The finding carries `events` (`from`, `by`, `apch`, `fromH`, `byH`).
  The map mark reads "E1 / E2 here". Fails-when says "Late when ordered at E1 contact if ..."; the release lever
  becomes "Order it n min before E1 contact" (advice, no Try it); blowing bridges is not offered (it puts both events
  back alike).
- **The board** (`WargameFormat.decideWords`): the row and the Finding view read "Order at E1 contact H+0:40" (or
  "Decide by, before E1 contact"), the alarm "..., at E1 contact on A1, H+0:40 (06:10) at book rates", the Aprc's
  DECISIONS "Order it at E1 contact on A1, ...". The battle clock's En lane shows each governing approach's E1-E4 as
  moments (kind `event`, amber), opening the move's finding. After a report the events are timed on the options still
  played; an order releases the move at its clock time and is judged against the event it is done by; `aim`,
  `exposure` and `reserve` read the move at its ordering event.

Agreement: `fixtures.mjs` writes 24 `events` cases (PlanWhatIf.enemyTimeline on straight approaches: on foot and in
vehicles, a Coy and a Bn, GO, SLOW-GO and half and half, some marked inside the En FUP distance) and GeoCore's
`TestAgreementEvents` requires E1-E4 within 1 min (worst 0.5 min, the plan check's rounding). Tests: `run.mjs` 619 (11
new: the evented moves gathered, shelled ones timed, E0 or a wrong-way pair raced, the notes, `moveEvents`,
`decideWords`, the alarm and the Aprc; 735 with the service: ex21's Own move is now read in its evented form);
`doctrine.mjs` 750; GeoCore `model/events_test.go`, `contract/events_test.go`.

Examples: the harness terrain checks were run again on 5 Dec 2026 (`terrain-checks/*.json` now carry each check's
timeline) and `make-examples.mjs` rebuilt all 22, so the defences' Own moves go evented: ex1 9, ex3 7, ex5 5, ex6 3,
ex10 2, ex21 1 (none left on `needBy.enAt`). ex6 and ex10 are stopped by their Frontage gate, as before, so their moves
are not played. The rebuild also takes the Intelligent Deployment check as it stood that day (rows such as "Moves in
time (not checked)"). Played at 200 runs: ex1 nine moves on E1 / E2; ex5's five late in the mountains (moves of 1 h
46 min and more against the Bn's 60 min quick attack); ex21's at E1 H+10:37, as the C Tps hold the En on the DLs (the
event clock reads `szHeld`).

## The fixes of 7 Dec 2026

A read of both sides against this chapter and GeoCore's `docs/wargame.md` ("The fixes of 7 Dec 2026" there for the
service). On the board:
- A run left behind no longer draws on the board: everything that follows a run (the stream, polling, the picture at a
  clock time, a resume) checks it is still the run followed. Back to the parent clears the branch's map and keeps the
  clock inside the parent's window.
- H, the zone and the window come from the run on the board (its own scenario's clock, kept per run, a replay and a
  branch taking their source's), not from the setting as it is now: the clock, the alarm, the Aprc text and Send to
  the Aprc agree with the run.
- The plan file keeps the run on the board (not always the newest), each kept run's snapshot and clock, and the
  Compare weights and Rank not checked.
- A stream that goes quiet after its first event falls back to polling (45 s, or `streamWaitMs` if longer), as one
  that never answers did.
- Gather pressed twice runs once; changing Runs no longer resets the runs list on every other setting.
- `fromH`, `toH` and `pWet` are kept in range; `pWet` is sent only with ground "odds". The Ctrl+K widget gains the
  window, the odds of wet ground, the area margin, the time-outs and the dataset keys; `inTimeShown` (never read) is
  gone from Settings.json.
- "En option priors are not set" is said only when two or more options have none (it was the else of the detect test).
- Map: Own moves and the En's ways, needs, narrows, defiles, sightings, reports, the possible reach and a report's
  error each have their own style (several fell back to the default); the clock's hold leg its own colour.
- The branch block names what was read again (`reprepared`); "Not held by the service" also covers a run the service
  let go to make room (`held_runs`).
- The outflanking rule's words: the En's follow-up goes round the quicker of a DL's two open ends (both are routed; the
  words said "nearer").

## The plan file

The run ids and the last scenario ride in the plan file (`pamsExtras.wargame` through
`SerializationEngine.registerPlanExtra('wargame', ...)`); a plan reopened with the board on picks up its last run
from the service. Findings are never stored in the plan.

## Files

| File | What |
|---|---|
| `MS/Engines/Wargame/Wargame.ts` | The engine: lifecycle, host hooks, keys, gather, run, follow, plan extra |
| `MS/Engines/Wargame/WargameContract.ts` | Contract 1 as TypeScript types (pure) |
| `MS/Engines/Wargame/WargameScenario.ts` | The scenario from the map, with what is missing (pure) |
| `MS/Engines/Wargame/WargameFormat.ts` | Odds, clock times, what the findings rest on, the data-match light, the snapshot key and why it is stale, the readback before Run (pure) |
| `MS/Engines/Wargame/WargameClient.ts` | HTTP: info, validate, runs, status, findings, stop, cancel, compare, branch, replay; the stream with polling as the fallback |
| `MS/Engines/Wargame/WargameBoard.ts` | The docked board and its views (Start, Board, Compare, Report; Finding while one is open; Air, Cells, Analyst under More) |
| `MS/Engines/Wargame/WargameCells.ts` | Phase 8: the Cells view's state and actions (two-sided play) |
| `MS/Engines/Wargame/WargameAnalyst.ts` | Phase 8: the Analyst view's state and actions (batch, what happened, calibration) |
| `MS/Engines/Wargame/WargameClock.ts` | The battle clock: lanes, the clock-time slider, Play and its speed (pure HTML) |
| `MS/Engines/Wargame/WargameMap.ts` | The map layer `ms-wargame`: bands, units at the clock time, the open finding; Phase 7 the Own units to drag, a report's place and error, orders not yet sent, one click to pick a place; 4 Dec 2026 every unit's way, solid to the clock time, moved in place |
| `MS/Engines/Wargame/WargameTracks.ts` | 4 Dec 2026: where a track puts its unit at a clock time, the way gone, the hours along it, the arrow's bearing, Play's step (pure) |
| `MS/Data/WargameDoctrine.json` | The figures the service's models add (section 14 of the plan) |
| `tools/wargame-test/doctrine.mjs`, `fixtures.mjs` | Every wargame figure backed; the agreement check's cases |
| `MS/Engines/WargameSettingsManifest.ts`, `WargameSettingsWidget.ts` | Settings, Ctrl+K |
| `MS/Data/Wargame/Examples/` | Example plans (`exN.plan.json`) and their scenarios (`exN.json`; a defence example also `exN.terrain.json`, gated by the terrain check), with `index.json`, offered in the Start view's Play list |
| `tools/wargame-test/make-examples.mjs` | Writes the examples: doctrinal plans at real places and your own plans, gated by Check my plan per course; a defence example's moves from its terrain check |
| `tools/wargame-test/terrain-checks.mjs`, `terrain-checks.browser.ts`, `terrain-checks/` | Part C, dev only: the receiver, the harness script, and the examples' Check my plan reports with the terrain (the defences, the withdrawals, since Phase 11 the crossings, read as crossings, and since Phase 12 the advances); for an advance also its fit on the ground (`fitAdvances`, `/fits`, `<id>.fit.json` from `<id>.fit-request.json`) |

## Tests

`node tools/wargame-test/run.mjs` (160 checks; Phase 6: gun areas and AD sites gathered with their plan's unit and weapon, killing areas, the air avenues and an LLTR without a band named as missing; every example's plan read back by Gather gives its scenario's units and courses; Phase 3: sensors, En OPs and your inputs gathered; Phase 4: obstacles, demolitions, the supply source and medical sites gathered, decoys and the En's obstacles left out; Phase 5: the Aprc text): the builder on the plan samples (`MS/Data/Deployments/Plans/Own`,
`tools/planbuilder-test/fixtures`) and on a built plan with an invented check, approach and limits; movers; the
blocking gaps; the formatting and the data-match light. With `WARGAME_TEST_URL` (for example
`http://127.0.0.1:8749/wargame`) it also sends the scenario to a running service: validate, an invalid one with its
paths, a run of 1 (book rates, no odds, the gates as findings with proof), a run of 37 streamed to its end, the
state at H+1 and one finding in full, and (Phase 3) a scenario with an OP, an En OP and the mean time to detect played
to its sight findings, and (Phase 4) a scenario with an Own minefield, a Sup P, an ADS and your supply and casualty
figures played to its phase 4 findings, then (Phase 5) compared with and without a weight, a weight out of range
refused, a run it does not have 404, and (Phase 6) the combat models off with their figures named, a scenario with a
gun area, an AD fire unit, a killing zone and an air avenue played to its fires, AD cover and air support findings,
losses at the book's rates, the casualty limit's marks and the salvo on the Stinger's kill chance (199 checks). `node tools/wargame-test/doctrine.mjs` (357) checks the
wargame's figures, the needed (N) ones and the phase 6 figures the service reads; `node tools/wargame-test/fixtures.mjs <folder>` writes the agreement check's cases.

Phase 7 in `run.mjs`: the decision alarm (due within the set time, passed, a watch never alarms), a branch in words,
shares as n in 10, the tones of the changes, a report in words, the Aprc text of a branch; with the service, a run with
two approaches and the reserve's move branched six ways: a replay (the same findings, nothing worked out again), a
confirmed report on an option (every run on it, the move timed against it only), an order setting the move off
(released, gate / light / weather carried over), a report no run agrees with (the reach from the sighting), a likely
report (toward its option, not all the way), a bad request and a missing run.

Phase 8, the Analyst view, in `run.mjs` (247 checks; 316 with the service): the values a batch takes read part by
part (a word it does not take said, a value twice kept once, runs of months and seeds), a part varied twice, a part
a batch may not vary, more than 64 combinations and ground "odds" without its odds said before sending, a prior
offered per option with the others sharing what is left (in proportion, alike, over 100 %, every option varied, an
option left at 0, each combination checked, sent only when every one works), a variant in words (with the priors the
others ran on), the batch table (earliest and latest, minutes apart, a decision only some variants have
yet, local times only where H is varied), what moves each decision (a part that moves it under a minute left out),
what happened in each unit (H+2:30, a local time nearest H, +1d, h:mm), the rows a run offers, the calibration rows
and the report as text; the controller against a fake service (a Blue key asks for neither side, a batch not sent
while a value is wrong, sent as parsed with the runs each, D Day left out only when the month is varied, a variant
opened on the Board, nothing recorded while a value is wrong, the clipboard refused). With the service: a batch from
the board's form played to its end, the table and what moves each decision, ground "odds" with no odds taken on a
bundle with the rain grid (refused without it) as the board says,
a value typed as the board takes it recorded inside its range, the report counting it.

Phase 9 in `run.mjs` (297 checks; 370 with the service): the attack figures from PlanDoctrine.json, the D-time
reading the Aprc uses; on ex7 the three phases (Atk3 after Atk1 beyond the phase line, onto the En Pl 3), one Coy each
where phases go in side by side, an axis read from its arrowhead, night from the Aprc, no Assy Area said, a 2525D
Assembly Area behind the FUP taken, the depth Coy counter-attacking from H as a Coy, "captured by 0900" at the deepest
Obj, one not after H said and not sent; ex2's roles, Assy by role, the C Attk arrow drawn and the depth Coy; ex9's
Bde attack by its Bns; the defence examples with no attack and no reaction; the attack in the Aprc text and in Send to
the Aprc. `doctrine.mjs` 603. GeoCore: `model/phase9_test.go` (hand-worked times on a straight axis, SLOW-GO slows the
assault, an Assy Area farther back leaves earlier, two phases chain, the reaction ladder, the race and capturedBy,
capturedBy with nested Objs), `model/agree_attack_test.go` (the agreement), `run/phase9_test.go` (the same bytes at 1
and 8 workers), `contract/attack_test.go` (the schema and every path at fault); the earlier phases' tests unchanged
(a defence's findings as before). A C Attk option reported and branched was played on the live service (ex7, the depth Coy's C Attk
confirmed at H+0:30: 299 of 299 weighed runs agree; assault and timespace stated again, the light and weather reused).

Part C in `run.mjs` (354 checks; 427 with the service): every defence example checked with the terrain and no attack;
each one's terrain checks made on its plan file as it is (planSha), at the tab's defaults, with the plan file's ids;
its two files the same but for the gates and the name; the geometry gates Check my plan without the ground on each
course (Node), the terrain gates the stored report's rows; its Own moves one per what-if trigger with a route (not
under shelling, not blocked), ending where the route ends; every course of ex1, ex3, ex5, ex6 and ex10 with moves
(18 in all); the file picked by the gates (`WargameFormat.exampleFileFor`).

Phase 10 in `run.mjs` (414 checks; 487 with the service): the withdrawal figures from PlanDoctrine and none from an
empty document; the kind from the recipe id; a Bn by night (the programme in order, thin out before the denial, the
final abandonment 30 min after the forward troops are clear, each group at its step, every group through the Int
Posn's passage and contact points, the walkers' routes and EPs, the Cov Pl driving, the Aprc's denied until and no
move before as hours from H, "clear by" on the BL when no line is named, the follow-up by the setting, a line not on the
map and a time that is not a D-time listed, the programme without the figures); a Bn by day (six groups through eight
posns, each Coy back through the depth to its fresh posn and on, the follow-up from H); a delay (DP 1 to DP 3 hop by
hop, a phase line's DTG holding DP 2, alternate posns, a Gp with no unit symbol said); a Bde by night (two Int Posns,
the final abandonment after the longest walk back); the defence and attack examples with no withdrawal; THE
WITHDRAWAL in the Aprc text and in Send to the Aprc; the eleven examples that are not attacks checked with the terrain,
a withdrawal or delay read as one (its own rows) with no geometry gates. `doctrine.mjs` 635. GeoCore:
`model/phase10_test.go`, `model/agree_withdraw_test.go` (the agreement with `PlanWithdrawal` on the `fixtures.mjs`
cases), `run/phase10_test.go`, `contract/withdrawal_test.go`.

Phase 11 in `run.mjs` (451 checks; 529 with the service): a built crossing gathered as an attack with its crossing
(the axes and their units by role, the Objs, FUPs, the water line as the start line, the check's width, bridge-site
gap, places, bridges, observers and bridgehead, the En minefield's depth, whose bridging; the obstacle line never folded back), no crossing guessed without the plan check, a check with no reading
or no width listed as missing, the crossing examples with no geometry gates and their terrain checks read as
crossings, THE CROSSING in the Aprc text; with the service, ex15's book run (the boats, the engineers "once OBJ 1 is
taken", the raft, the bridge, the tanks, first light; C Coy's march from the landing under 1 km; A Coy entering the
water at H). `doctrine.mjs` 658. `fixtures.mjs` writes 8 crossings (PlanCrossing through `PlanFit.fitLayout` on a
synthetic canal 24, 60, 90 and 135 m wide, with and without the En minefield, by day, moonlight and dark night, on an
invented crossing block). GeoCore: `model/phase11_test.go` (hand-worked waves, the water leg, the engineers at Obj 1
taken, a job across dark into moonlight pro rata, the Cl 50 raft for an infantry division, the lanes, the races and
first light, the landing past the bund), `geo/moon_test.go` (the moon at known eclipses), `model/agree_cross_test.go`
(the agreement: boats, raft, bridge, tanks and lanes within 0.5 min; 0.000 min apart on the 8 cases),
`run/phase11_test.go` (the same bytes at 1 and 8 workers), `contract/crossing_test.go`. Every earlier example (25
files) gives the same findings, byte for byte, on GeoCore's last commit and on this build (seed 7, one run).

Phase 12 in `run.mjs` (501 checks; 587 with the service): an advance recipe by its id; a built Armd Bde advance
gathered with its axis (tail to head, run on past the head to the nearest En on its line, an En arrow beyond it not
taken, the arrow alone to its head, 2 km past an En 3.3 km off the line, 10 km with none, said; an axis drawn on past
the leading troops taken as drawn), SP, echelons front first by role, bound and report line; the flank guards
not timed, said; an armoured advance's C Tps with no mover tracked; a Bn Adv Gd's order of march (the tanks tracked,
the Van Gd on foot); an Armd Div on two axes, each unit on one axis at most; no axis on the map listed; the earlier
examples carry no advance; an En posn drawn held out of the En options' moving force on an advance, and kept in it
when no other En unit is left to move; the two advance examples
(their fits routed, their echelons, ex18's report lines on the roads), read by the terrain check as advances (Axis
route, Going and Crossings on the axis pass) with no geometry gates; THE ADVANCE in the Aprc text; with the service,
ex17's and ex18's book runs (the march, contact with the En posn by the leading troops, the rear elements up, the light;
ex17's canal bridge of unrecorded class holding the tracks with its ask, and no water listed beyond the En Coy posn).
`doctrine.mjs` 705. `fixtures.mjs` writes 10
advances (`PlanAdvance.advanceSerial` through `MoveRoad.simulate` on invented straight axes 15-160 km, by day, by
night and across last light). `advance.mjs` 60, `moveplan-test/run.mjs` 70 unchanged. GeoCore: `model/phase12_test.go`
(the march by hand on GO, a road stretch and SLOW-GO, the halts, contact with a posn at its reach and one of unknown
reach, a moving En met, an unrecorded bridge holding the tracks, the bound halt input, by night, no advance drawing
nothing; `TestAdvanceAloneWords`: one figure when the 8 in 10 is one minute; `TestAdvanceLightOddsWords`: the runs at the
end (or in contact) before the light in words, never "in 0 in 10 runs"; `TestSpanWords`: one figure for a one-minute
range, no blank losses rate; the posn test also reads the light racing the contact), `model/agree_adv_test.go` (the agreement: the head at each point within 1 min an hour; worst 0.11),
`run/phase12_test.go` (the same bytes at 1 and 8 workers), `contract/advance_test.go`. Every earlier example (29
files) gives the same findings, byte for byte, on GeoCore's last commit and on this build (seed 7, one run).

Phase 13 in `run.mjs` (554 checks; 653 with the service): the level from the recipe id; `wargame.szHold` worded as the
setting words it; a BG two up laid and gathered (the sz block, the posns in order back, the mask Tp to DL 1, each CAT
DL 1-2-3 then the BHOL, first legs on the drawn routes, the BG HQ with the nearest CAT, the notes); the narrow sector on
alternate DLs; a Cbt Gp (no mask); a DL's DTG holding it until then (with no H, said); `holdSz`; a Div defence in the
desert (the SZ beside the defence, (L) / (R) facing the En); ex19's what-if moves left out and ex21's kept; THE C TPS
BATTLE in the Aprc text and Send to the Aprc; the three examples read by the terrain check as C Tps battles; with the
service, ex19's book run (the mask race, each DL 3 h, every CAT's margin, the KG, the BHOL, the delay against 12 h, the
losses) and under `outflank` and `reach`, ex21's (each DL, the En to the end of his approach, the defence's move timed).
`doctrine.mjs` 744. `fixtures.mjs` writes 4 C Tps cases (the plan check's Delay row on 1-4 DLs). GeoCore:
`model/phase13_test.go` (alternate DLs, two CATs queuing at one passage point, the mask posn's race),
`model/agree_sz_test.go` (the agreement with `PlanCtps.ctpsRows`, to the minute), `run/phase13_test.go` (the same bytes
at 1 and 8 workers), `contract/withdrawal_test.go`, `move/move_test.go` (holds on a way). Every earlier example (33
files) gives the same findings, byte for byte, on GeoCore's last commit and on this build (seed 7, one run and 20 runs).

Phase 14 in `run.mjs` (575 checks; 684 with the service): ex7's plan read from its symbols gives the phases, units,
FUPs, SLs and Objs its check gives, Atk3 left out; ex9's leaves Axis 4 out (no FUP of its own); a pair of Coy arrows
merged into one axis; a later phase from beside another's Obj; an arrow with no Obj, no FUP, no SL or no units left out
with its lack, and its follower with it; a defence, a built withdrawal and an advance never read as an attack; the
`read` codes, `from`, `leftOut`, the kind `attk`, the C Attk options and `capturedBy`; ex22 with no gates; with the
service, ex22's book run (the read finding, the leave, on / taken / reorganised, the race, the closing words) and ex7's
words unchanged. `doctrine.mjs` 744, `fixtures.mjs` unchanged. GeoCore: `contract/symbols_test.go` (a symbols read
round-trips, a check read carries no `read`, each bad value named at its path), `model/phase14_test.go` (a symbols read
timed exactly as the check read, the read finding first, every other finding the check's plus the closing words; no
Assy Area). Every earlier example (39 files) gives the same findings, byte for byte, on GeoCore's last commit and on
this build (seed 7, one run and 20 runs).
