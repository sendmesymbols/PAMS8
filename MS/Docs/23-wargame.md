# 23 · Wargame board

The Wargame board sends the plan on the map to GeoCore's **wargame service** and lists the **findings** that come back
as the runs stream in. The service does the forecasting; PAMS8 only gathers the scenario, sends it and shows the
answers. The service's contract, setup and models are in GeoCore's `docs/wargame.md`; the full plan is
`Wargame_Plan.md` at the repository root.

Status: **phase 1** (29 Nov 2026). The scenario, the service, the board and the run record. The one model, `gate`,
turns each course's Check my plan rows into findings and stops a course with a failed gate. Decide-by times, the
battle clock, bands on the map and the other models come in later phases without changing the board's shape.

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
Picking one loads it as the gathered scenario (its dataset keys set from `wargame.dataset`), draws it on the Wargame's own
overlay layer `ms-wargame-example` (`WargameExampleScene.ts` pure, `WargameExampleMap.ts` the painter: units as 2525D
icons from their ORBAT id, side, echelon, HQ role and confidence (an En unit only likely or templated is drawn planned),
own units in some courses only marked "Course B", the area dashed, the En options' avenues as red arrows with their
share, own moves dashed blue, minefields, demolitions and OPs) and fits the map to it above the open board. They are
never ordinary symbols: Gather never reads them and the map's own symbols are left alone. Run plays it. Gather again,
"The plan on the map" or turning the Wargame off takes the drawing away.
Five ship: Bn defence two / three up in the plains, Bn attack Lt / Rt / frontal, canal defence, desert delay, mountain
defence ridge / valley. Their units and gates are invented for practice at real places, each gate citing a book page
PAMS8 itself cites; some course in most of them fails a gate so the stop shows. Hosts: `wargame.listExamples()`,
`wargame.useExample(id)`. GeoCore's `scripts/wargame-play.ps1 <file>` plays the same files from a terminal.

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
- ORBAT **ids** only, never ORBAT content; dropped when no ORBAT dataset is set.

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
| `MS/Engines/Wargame/WargameFormat.ts` | Odds, clock times, what the findings rest on, the data-match light (pure) |
| `MS/Engines/Wargame/WargameClient.ts` | HTTP: info, validate, runs, status, findings, stop, cancel; the stream with polling as the fallback |
| `MS/Engines/Wargame/WargameBoard.ts` | The docked board and its views |
| `MS/Engines/WargameSettingsManifest.ts`, `WargameSettingsWidget.ts` | Settings, Ctrl+K |
| `MS/Engines/Wargame/WargameExampleScene.ts` | An example scenario as features to draw: units with a 2525D SIDC, area, avenues, moves, obstacles (pure) |
| `MS/Engines/Wargame/WargameExampleMap.ts` | Paints those features on the `ms-wargame-example` overlay layer |
| `MS/Data/Wargame/Examples/` | Example scenarios (contract 1) and their `index.json`, offered in the Start view's Play list |

## Tests

`node tools/wargame-test/run.mjs` (86 checks; the example scenes too): the builder on the plan samples (`MS/Data/Deployments/Plans/Own`,
`tools/planbuilder-test/fixtures`) and on a built plan with an invented check, approach and limits; movers; the
blocking gaps; the formatting and the data-match light. With `WARGAME_TEST_URL` (for example
`http://127.0.0.1:8749/wargame`) it also sends the scenario to a running service: validate, an invalid one with its
paths, a run of 1 (book rates, no odds, the gates as findings with proof) and a run of 37 streamed to its end (96
checks).
