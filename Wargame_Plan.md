# Wargame: a forecasting service in GeoCore and its board in PAMS8

Status: **Phases 1 to 5 built and committed (30 Nov - 1 Dec 2026); Phase 6 built and committed 1 Dec 2026;
Phase 7 built and committed 1 Dec 2026 (GeoCore 865c2949); open items settled and changes A, B, C built 1 Dec 2026
(section 15); Phase 8 built 1 Dec 2026 and committed 2 Dec 2026 (GeoCore 94aff768, PAMS8 450e44e); every open
choice settled by the user 2 Dec 2026 (section 15); the board's Analyst view (batch, what happened, calibration) built 2 Dec
2026; a batch may vary an En option's prior since 2 Dec 2026 (section 15); data gap 1 (daily rain odds) closed 2 Dec 2026 by
the bundle's rain grid, and data gap 4 (bridge classes) the same day by every source on hand and asks; data gap 2 (drone
figures) built 2 Dec 2026 from KYE-2019 and ATP 3-90.5, with the En's drones on the map (section 15).** Phases 1 to 8
are built. **Phase 9 (the Own attack timed, the En counter-attack) planned 2 Dec 2026 after Example 7 was played
through, its choices settled the same day (section 15), built 3 Dec 2026; part C (the defence examples' moves) built
the same day; both committed 3 Dec 2026 (PAMS8 84d225c, GeoCore 22303c16). Phase 10 (the withdrawal timed) planned 3 Dec
2026, its choices settled the same day (section 15), built 3 Dec 2026: the night withdrawal, the day withdrawal and the
delay, examples 12-14 (see "Phase 10 as built"); committed 3 Dec 2026 (PAMS8 dcc4835, GeoCore fd6a4b8f). The ORBAT
brief's roll-up (section 15 item 5) fixed the same day while the user was out, on "take sensible decisions": weapons and
vehicles counted apart, only ex14 changes. Phases 11 to 14 (the operations still not timed) asked for by the user 3 Dec
2026, one session each; Phase 11 (the water crossing and bridgehead) planned, its choices settled and built 3 Dec 2026
(see "Phase 11 as built"), committed the same day in both repositories, not pushed; Phase 12 (the advance to
contact) planned, its choices settled and built 3 Dec 2026 (see "Phase 12 as built"), committed the same day in both
repositories, not pushed; Phase 13 (the C Tps / SZ battle) planned and its choices settled 3 Dec 2026
while Phase 12 was being built, built the same day (see "Phase 13 as built"), committed in both repositories, not
pushed; Phase 14 (an attack read from its symbols alone, no Check my plan) planned, its choices settled and built 3 Dec
2026 (see "Phase 14 as built"), committed in both repositories (GeoCore 844f60cb), not pushed: Phases 11 to 14 are all
built.** Phase 1 GeoCore d4f0db95, PAMS8 fe5f5ba; Phase 2 GeoCore 54d62dc9; Phase 3 GeoCore
8f55eab8; Phases 2-3 PAMS8 46ef97e; Phase 4 GeoCore 6053c20f, PAMS8 f6ecb5f; Phase 5 GeoCore 4150cab1, PAMS8 ce8125d.
What changed from this plan in each phase is in its done list (section 11).
Written to be followed by a building agent, phase by phase.

Mockup: Design canvas "Wargame Interface", nine boards (the board, start a run, one decision opened, courses
compared, feature list, a new report, White cell, air and drones, sample scenario). Every figure on it is invented.

Related: `PlanBuilder_Plan.md`, `Appreciation_Plan.md`, `IPB_Plan.md`, `15-ground-guide.md` (bundle format from
line 2111), `Games.txt` (plan evaluation notes), GeoCore `README.md` and `ROADMAP.md`.

**Handling.** The ORBAT is restricted and some doctrine sources are classified. Nothing from `MS/Data/Orbat/`, the
doctrine JSON files or the books goes into a test fixture that leaves the machine, a log line, an error message
returned over HTTP, a commit to a public remote, or any outside service. Fixtures are invented. See section 13.

---

## 0. For the building agent: how to use this plan

1. Read sections 1 to 5 fully before writing code. Sections 6 to 10 are reference for the phase in hand.
2. Build **one phase at a time** (section 11). A phase is done only when its acceptance list passes. Do not start
   the next phase in the same change.
3. Two repositories:
   - `D:\Projects\GeoCore` (Go, module `geocore`): the service. It must build and pass its tests **with no file
     from PAMS8 present**.
   - `D:\Projects\PAMS8` (TypeScript): the board. Edit `MS/`, `src/`, `index.html`, `tools/`, docs. Never `MS2/`
     or `MS3/`.
4. Rules that override convenience:
   - **Do not change the behaviour of anything already built** in either repository. The Ground Guide, Extended
     View, Plan Builder, Check my plan, Aprc, the guides, the site finders, GeoCore's map, tile and routing
     services stay as they are. Additive exports are listed in section 15 and need the user's OK first.
   - **No new third-party dependency** in either repository without asking. Go: standard library plus the three
     modules already in `go.mod`. PAMS8: nothing new.
   - **Never restart or stop the GeoCore that is running on port 8738.** The wargame service is a different
     process on a different port. Test on 8749.
   - **Commit or push only when the user asks.** Stage only files you wrote.
   - Every figure a verdict rests on has a rule with book and page, or a recorded decision. See section 14.
   - Texts say **En** and **Own**, never "he" or "his". Never show "NCGDB" (say "1:50k map").
5. Stop and ask the user when: a book figure cannot be found; a model needs data the files do not hold (section 15
   lists the known gaps); an additive change to an existing engine is needed; a choice would change the contract
   in section 5 after phase 1 has shipped.
6. Go is not on the system PATH. Prefix it: `C:\Users\Legion\sdk\go1.27.3\go\bin`.

---

## 1. Goal

Give the commander and the planning officer **forecasts with their causes**, on the real ground, from the plan
already on the map:

- when each decision must be taken at the latest, and how surely the move behind it is in time;
- what conditions break the plan;
- which change improves it, and by how much;
- how the courses differ against each En option;
- what a new report changes, mid-move.

One scenario goes in. One kind of result comes out, the **finding**: answer, decide by, why, proof, fix.

### What it is not

- Not a replacement for any existing PAMS8 tool. It reads their output.
- Not a predictor of battle outcomes. Combat figures are ranges from a fitted model, marked as such, and stay
  switched off until their figures are cited (phase 6).
- Not an overall score. Measures are kept apart; a failed gate is never ranked.
- Not an exercise driver the size of JTLS. Two-sided play with cells is the last phase and is small.

---

## 2. Rulings (user, 29 Nov 2026). Binding.

1. Everything already built stays in PAMS8.
2. GeoCore has **no dependency on PAMS8**. Other applications will use the service.
3. The Ground Guide and the other tools are not touched.
4. GeoCore reads every JSON file, the ORBAT, the rules and the terrain bundle **by path**.
5. Predictive analysis and forecasting live in GeoCore. They are long-running processes.
6. The same inputs give the same outputs in both projects. Do not build a second copy of a PAMS8 tool "to compare".
   One cheap agreement check is allowed (section 12).
7. The system should be comprehensive: drones and air, Red / Blue teams and a White cell, re-planning on a new
   report, unit relocation, modern equations, the spatial data in every model.

8. Confirmed the same day: port 8748 (tests on 8749), the key Z, roads from the bundle's network files, triangular
   sampling with one draw per unit per run (section 15).
9. **The number of runs is the user's to set, from 1 upward, and results are streamed** as the runs complete
   ("why not 1 run and stream results? runs should be configurable"). This replaces my earlier "2,000 runs, first
   findings at 500". See sections 5.4 and 8.4.

My advice the user has seen and not rejected: a new binary in the same Go module; job-style HTTP; strong equations
first, combat later and marked indicative, cells last.

---

## 3. What exists and what is missing

### 3.1 GeoCore (surveyed 29 Nov 2026)

Reusable:

| Package | Use |
|---|---|
| `cmd/geocore` (`config.go`, `serve.go`, `example_test.go`) | The patterns to mirror: YAML with `KnownFields(true)`, env and flags, `log/slog`, `signal.NotifyContext`, 10 s graceful shutdown, the example-file test |
| `internal/military` | `Load`, `Record`, flag and crossing constants, `Config.Resolve`, `Spec.Blocks` / `Slows` / `Why` for road restrictions |
| `internal/crs`, `internal/webmerc` | lon/lat to Web Mercator and tile arithmetic |
| `internal/server` | Conventions only: `{"error":{"code","message","details":[]}}`, CORS, gzip. `authorize`, `writeJSON`, `jsonError` are private: copy the shape, do not export them |
| `internal/vector`, `internal/notation` | Geometry operations, MGRS |
| `internal/tilebuild/status.go` | The temp-file-then-rename write to copy |

Missing, to be written new under `internal/wargame/`:

- a reader for the terrain bundle (`manifest.json`, z/x/y PNG tiles, grids, feature tiles, `network/` files);
- least-cost path and time fields on a raster grid;
- line of sight and viewshed;
- a job store and queue with progress, cancel and results;
- caller roles (GeoCore's auth is allow or deny only);
- its own config file and example test.

Not available as assumed: `routing.Solution` gives an edge **count**, not the edge list; `*Graph` cannot be reached
from a `*Service`; there is no bbox edge query. So the wargame builds its own road graph from the bundle's
`network/edges.bin`, `nodes.bin` and `geom.bin` (section 6.4). This also means it needs only the bundle, not the
file geodatabase.

`ROADMAP.md` lists geoprocessing under "Explicitly out of scope". The owner has decided otherwise for this service
(ruling 5). Phase 1 updates `ROADMAP.md` and `README.md` to say so.

### 3.2 PAMS8 (surveyed 29 Nov 2026)

Reused through existing public calls only:

| Need | Call |
|---|---|
| Symbols on the map | `serializationEngine.planRecordsOf()` then `readSymbols(records)` (`PlanCheck.ts`): side, echelon, label, points (Web Mercator) |
| A course | Graphics sharing `attrs.pbPlanId` (`pbRole`, `pbRecipe`, `pbMeta` beside it) |
| Gates | `DeploymentBuilderEngine.planCheck` (the last `CheckReport`: `rows: Check[]` with `st`, `reason`, `detail`) |
| Own moves and triggers | `CheckReport.whatIf` (`WhatIfResult.triggers`, `sups`, `cpen`) |
| En options | `guide.ipbApproachesAround(point, { readFor, threatDeg, extras: true })`: `aas[]` (line, widths, narrows), `decision` (NAIs, TAIs, DPs, COAs) |
| Success | `groundAppreciation.limits()` (`AprcLimits`), `options.hHour`, `options.utcOffsetH` |
| Threat | SymbolEngine host hook, as Aprc gets it (`threat: () => this._threatLngLat()`) |
| ORBAT ids | `PlanOrbat.unitForPlan`, `brief` |
| Talking to a server | The `RoadNetworkEngine._esri` / `health` pattern: `AbortController`, timeout, never throws, status event |
| Drawing | `SiteScan/SiteMap.ts` (`draw(MapSpec)`), or a hand-rolled layer like `GroundGuideIpbApchMap.ts` |
| Look | `GroundGuideTokens.ts` (`FS`, `SURFACE`, `TEXT`, `LINE`, `ACCENT`, `ensureTokensCss()`) |
| Docked panel | `MovePlannerPanel.ts` (fixed at the foot, tabs), `SitePanel.watchFootDock` |
| Key notice | `GroundGuideKeyNotice` |

Gaps found:

- There is no public way to put a tool-drafted paragraph into the Aprc (`setText` marks text as the planner's own).
  Closed 1 Dec 2026 by change A (`GroundAppreciation.takeDrafts`).
- `planCheck` holds only the last check, so only one course has gates until a per-course call exists. Closed 1 Dec
  2026 by change B (`DeploymentBuilderEngine.checkCourse`).
- There is no public "En symbols in an area" helper; filter `readSymbols` output yourself, as Aprc does.
- `RoadNetworkEngine` sends no token. The wargame client must.

### 3.3 Data (surveyed 29 Nov 2026)

The bundle, ORBAT and doctrine formats are specified in section 6 with the TypeScript decoder to read beside each.
Known gaps that limit models are in section 15.

---

## 4. Architecture

```
PAMS8 (browser)                               GeoCore machine
+-----------------------------+   HTTP/JSON   +--------------------------------------+
| existing tools (unchanged)  |               | geocore   :8738  tiles, routes       |
| Wargame board  (new, lazy)  | <-----------> | wargame   :8748  scenarios, runs     |
|  gathers scenario, sends,   |               |   reads by path: terrain bundle,     |
|  draws findings             |               |   ORBAT folder, doctrine folder      |
+-----------------------------+               |   keeps: runs_dir/<run>/...          |
                                              +--------------------------------------+
```

- Two processes on the server. A long run never slows tiles or routes.
- The scenario names datasets by a configured key (`"bundle": "pk"`), never by path.
- The board works when the service is out of reach: it says so and nothing else in PAMS8 changes.
- Both can run on one laptop with no network.

### 4.1 GeoCore layout (new files only)

```
cmd/wargame/                 main.go  config.go  serve.go  example_test.go
wargame.example.yaml
docs/wargame.md              the contract and the operator's guide (GeoCore stands alone)
internal/wargame/
  contract/    scenario.go finding.go state.go validate.go version.go    JSON types, contract number
  data/bundle/ manifest.go tiles.go rules.go grids.go features.go roads.go version.go
  data/orbat/  orbat.go
  data/doctrine/ doctrine.go speeds.go
  geo/         merc.go sun.go geom.go
  grid/        window.go cost.go chamfer.go astar.go field.go
  sight/       los.go viewshed.go
  move/        rates.go offroad.go road.go column.go queue.go
  sample/      rng.go dist.go
  model/       model.go registry.go  +  one file per model (section 7)
  run/         engine.go store.go branch.go state.go
  finding/     decide.go why.go discovery.go levers.go compare.go
  api/         server.go handlers.go auth.go errors.go
  testbundle/  a Go helper that writes a small synthetic bundle, ORBAT and doctrine set (invented figures)
```

### 4.2 PAMS8 layout (new files only)

```
MS/Engines/Wargame/
  Wargame.ts              default export; lifecycle, host hooks, keys
  WargameContract.ts      types mirroring contract 1 (pure)
  WargameScenario.ts      builds the scenario from records, check, approaches, limits (pure)
  WargameFormat.ts        findings to words, odds as "n in 10", clock times (pure)
  WargameClient.ts        HTTP: info, validate, run, poll, findings, state, branch, compare
  WargameBoard.ts         the docked board and its views
  WargameMap.ts           bands, routes, decision points, drone orbits
  WargameClock.ts         the battle clock and lanes
MS/Engines/WargameSettingsManifest.ts
MS/Engines/WargameSettingsWidget.ts
MS/Data/WargameDoctrine.json     the figures the models add (section 14)
tools/wargame-test/run.mjs  doctrine.mjs  fixtures.mjs
MS/Docs/23-wargame.md
```

---

## 5. The contract

Contract number **1**. Additive changes keep the number; anything else raises it. The service answers
`/wargame/v1/...` for contract 1. All positions are `[lon, lat]` WGS84. All times inside a run are **hours from H**
as numbers (`-1.0` is H minus 1 hour). Errors use GeoCore's shape:
`{"error":{"code":400,"message":"...","details":["..."]}}`. Error text never contains file paths or data values.

### 5.1 Addresses

| Method and path | Purpose | Phase |
|---|---|---|
| `GET /healthz`, `GET /readyz` | Liveness; ready when data is loaded. Open | 1 |
| `GET /wargame/v1/info` | Service, contract, models, and the version of every dataset | 1 |
| `GET /wargame/v1/schema` | JSON Schema of the scenario and the finding | 1 |
| `POST /wargame/v1/scenarios/validate` | Problems in a scenario, no run | 1 |
| `POST /wargame/v1/runs` | Start a run. `202` with `{run, status}` | 1 |
| `GET /wargame/v1/runs` | List runs (name, kind, when, status, parent) | 1 |
| `GET /wargame/v1/runs/{id}` | Status, stage, runs done, how many runs the findings rest on, whether they are steady | 1 |
| `GET /wargame/v1/runs/{id}/events` | The stream: stage, progress and each new set of findings as it is ready | 1 |
| `POST /wargame/v1/runs/{id}/stop` | Stop here and keep the findings reached so far (`done`, not `cancelled`) | 1 |
| `DELETE /wargame/v1/runs/{id}` | Cancel a running run; delete a finished one | 1 |
| `GET /wargame/v1/runs/{id}/findings` | All findings, soonest decision first | 1 |
| `GET /wargame/v1/runs/{id}/findings/{fid}` | One finding in full: proof, levers, sample runs | 2 |
| `GET /wargame/v1/runs/{id}/state?h=3.0` | The picture at a clock time: bands, positions, lanes | 2 |
| `POST /wargame/v1/compare` | Runs compared: gates, measures, course by En option, regret, flip point | 5 |
| `POST /wargame/v1/runs/{id}/branch` | A new run from a clock time with a report, order, inject or change | 7 |
| `POST /wargame/v1/games` and `/games/{id}/orders`, `/clock`, `/injects`, `/overrules`; `GET /games/{id}/picture`, `/events` | Two-sided play | 8 |
| `POST /wargame/v1/batches` | Analyst batch: planned variations of one scenario | 8 |
| `POST /wargame/v1/runs/{id}/actuals` | What happened, for the forecast-against-results record | 8 |

Results are **streamed**. `GET /runs/{id}/events` is a server-sent event stream (`text/event-stream`, no write
timeout on this address, a comment line every 15 s to keep it open). Events, each with a rising `rev`:

| Event | Data |
|---|---|
| `stage` | `{stage, done, of}` |
| `findings` | `{rev, basedOn, steady, findings: [...]}`: the whole current set, replacing the last |
| `end` | `{status}` |

A client that connects late receives the current `stage` and the latest `findings` first, then live events. A
client that reconnects sends `Last-Event-ID` and is treated the same way. Polling `GET /runs/{id}` and
`GET /runs/{id}/findings` gives the same content and is the fallback where a proxy buffers the stream; the board
falls back by itself when no event arrives within `streamWaitMs`.

### 5.2 `info`

```json
{ "service": "geocore-wargame", "version": "0.1.0", "contract": 1,
  "data": {
    "bundles":  { "pk": { "name": "...", "built": "2026-...", "dataVersion": 2, "network": "<sha prefix>" } },
    "orbats":   { "pk": { "version": 3, "stamp": "<sha256 of the file set>" } },
    "doctrine": { "pams": { "files": { "IpbDoctrine.json": { "version": "...", "stamp": "<sha256>" } } } } },
  "models": [ { "id": "timespace", "version": "1", "trust": "strong", "enabled": true } ],
  "limits": { "maxRuns": 10000, "maxAreaKm2": 2500 } }
```

The board compares these with what it loaded itself (bundle `built`, `network.json` `dataVersion`, ORBAT
`index.json` version, each doctrine file's version) and shows **data and rules match** or names what differs.

### 5.3 Scenario

```json
{ "contract": 1,
  "name": "Bn Def two up",
  "kind": "def",
  "data": { "bundle": "pk", "orbat": "pk", "doctrine": "pams" },
  "area": { "ring": [[lon, lat], "..."] },
  "clock": { "hLocal": "05:30", "dDay": "2026-12-04", "utcOffsetH": 5, "month": 12, "fromH": -6, "toH": 24 },
  "conditions": { "ground": "dry", "pWet": null, "visibility": "odds" },
  "units": [
    { "id": "u1", "side": "own", "label": "A Coy", "sidc": "...", "echelon": "15", "mover": "dismounted",
      "orbatUnit": "inf-...", "at": [lon, lat], "outline": [[lon, lat], "..."], "role": "fwdL" },
    { "id": "e1", "side": "en", "label": "Tk Sqn", "echelon": "15", "mover": "tracked", "orbatUnit": "en-...",
      "at": [lon, lat], "confidence": "likely", "seenAtH": -2.0 } ],
  "courses": [
    { "id": "A", "label": "Two up", "planId": "<pbPlanId>", "units": ["u1", "u2", "u3", "u4"],
      "gates": [ { "name": "Reserve reach", "st": "warn", "reason": "..." } ],
      "moves": [ { "id": "m1", "unit": "u4", "to": [lon, lat], "label": "Reserve to C Pen 2",
                   "trigger": { "kind": "decision", "needBy": { "enAt": [lon, lat], "option": "o2" } },
                   "route": null, "mounted": false } ],
      "obstacles":   [ { "id": "ob1", "kind": "minefield", "ring": ["..."], "state": "built" } ],
      "demolitions": [ { "id": "d1", "label": "Bridge B", "at": [lon, lat], "state": "reserved" } ],
      "sensors":     [ { "id": "s1", "kind": "op", "at": [lon, lat], "eyeM": 1.6 } ],
      "fires":       [],
      "supply":      null } ],
  "enOptions": [
    { "id": "o1", "label": "Apch 1", "prior": 0.6, "force": ["e1", "e2"],
      "avenue": { "line": [[lon, lat], "..."], "widthM": [900, 700, "..."] }, "onto": [lon, lat] } ],
  "success": [
    { "id": "s1", "kind": "holdUntil", "line": [[lon, lat], "..."], "untilH": 24 },
    { "id": "s2", "kind": "lossesBelow", "side": "own", "pct": 20 } ],
  "inputs": [ { "path": "detect.meanTimeMin.op", "value": 6, "reason": "commander's figure" } ] }
```

Rules:

- `kind`: `def`, `attk`, `wdr`, `delay`, `adv`.
- `mover` uses the bundle's profile ids (`dismounted`, `wheeled`, `tracked`, ...). Unknown ids fail validation.
- `confidence` on an En unit: `confirmed`, `likely`, `templated`. It sets the spread of where that unit starts.
- `conditions.ground`: `dry`, `wet` or `odds`. `odds` needs `pWet`, unless the bundle carries the rain grid (section
  15, gap 1, closed 2 Dec 2026): then a null `pWet` takes the month's share of wet-ground days at the area's middle.
- `success.kind`: `holdUntil`, `lossesBelow`, `noPenBeyond`, `delayFor`, `capturedBy`, `reserveUncommittedUntil`,
  `clearOfLineBy`. Unknown kinds fail validation.
- `inputs` are the user's own figures. Each appears in every proof that used it, marked **Your input**.
- The scenario carries ORBAT **ids**, never ORBAT content.
- Validation returns every problem at once, each with the JSON path.

### 5.4 Run request and status

```json
POST /runs   { "scenario": { "..." }, "options": { "runs": "auto", "maxRuns": 5000, "seed": 7, "course": null,
                                                 "models": null } }
GET  /runs/{id}
{ "run": "r-0014", "status": "running", "stage": "runs", "stages": ["read", "ways", "sight", "runs"],
  "done": 340, "of": null, "basedOn": 300, "steady": false, "rev": 6, "startedAt": "...", "parent": null,
  "seed": 7, "versions": { "...as info.data..." } }
```

`status`: `queued`, `running`, `done`, `failed`, `cancelled`.

`options.runs` is the user's:

- **a whole number from 1** up to the server's `max_runs`: exactly that many runs;
- **`"auto"`** (the default): run until the findings are steady, or `maxRuns` is reached (section 8.4).

`basedOn` is the number of runs the current findings rest on. `steady` is true when further runs have stopped
changing them. `of` is null for `auto`.

### 5.5 Finding

```json
{ "id": "f-reserve-cpen2", "kind": "decision", "model": "timespace", "trust": "strong", "course": "A",
  "title": "Release the reserve to C Pen 2",
  "answer": { "text": "In time 8 in 10 if released by H+2:10.", "odds": { "n": 8, "of": 10 },
              "range": [35, 50], "unit": "min" },
  "decideByH": 2.17,
  "why": [ { "driver": "reserve.route.wetTrack", "text": "The wet stretch of track", "share": 0.55 } ],
  "failsWhen": { "text": "En leads on Apch 2, Bridge B stands and the release is after H+2:20.",
                 "conditions": [ { "input": "enOption", "is": "o2" } ], "coverage": 0.82, "density": 0.9 },
  "fix": [ { "id": "x1", "text": "Release at H+1:55", "odds": { "n": 9, "of": 10 }, "cost": "...",
             "change": { "moves": [ { "id": "m1", "releaseAtH": 1.92 } ] } } ],
  "proof": [
    { "kind": "rule",  "basis": "R", "text": "...", "book": "<source id>", "page": "<page>", "quote": "..." },
    { "kind": "model", "basis": "U", "text": "Sampled arrival times", "equation": "...", "paper": "..." },
    { "kind": "data",  "text": "30 m elevation", "layer": "elev_hi/elev_lo", "dataDate": "..." },
    { "kind": "input", "text": "Your input: ...", "path": "..." },
    { "kind": "decision", "basis": "E", "text": "...", "decided": "...", "searched": "..." } ],
  "map": { "lines": [], "polys": [], "marks": [] },
  "runs": { "n": 2000, "seed": 7, "sample": [12, 480, 1733] } }
```

- `kind`: `decision`, `watch`, `failsWhen`, `measure`, `gate`.
- `trust`: `strong`, `fitted`, `judgement`, `tool`. It is the weakest trust among the models the finding rests on.
- `odds` are always "n in 10" or "n in 20" from the run share, rounded to the nearest whole n. Never a percentage
  with decimals.
- `odds`, `range`, `why` shares and `failsWhen` are **null until enough runs exist** to state them
  (`stream.oddsFromRuns`, a method setting). Below that the answer gives the book-rate time and deadline only, and
  its text says "at book rates, one run" or "from n runs, odds not yet shown". A finding never shows odds from a
  handful of runs.
- A finding with no `proof` entry of kind `rule`, `data` or `decision` fails the service's own test.

### 5.6 State at a clock time

```json
{ "h": 3.0, "light": "night", "weather": { "vis": "fog likely" },
  "bands": [ { "side": "en", "option": "o1", "likely": [[lon, lat], "..."], "possible": [[lon, lat], "..."] } ],
  "units": [ { "id": "u4", "at": [lon, lat], "state": "moving", "move": "m1" } ],
  "lanes": { "en": [], "own": [], "fires": [], "air": [], "supply": [], "weather": [], "light": [] } }
```

`likely` holds the middle half of runs, `possible` 9 runs in 10. With a role (phase 8) the state is that side's
picture, not the truth.

---

## 6. Data readers (Go)

Write each reader from this specification. The TypeScript file named beside it is the reference to read, not code
to translate line by line. All tile and grid readers are safe for concurrent use and hold a byte-capped cache.

### 6.1 Bundle

- `manifest.json`: require `format == "pams-terrain-bundle"`, `version == 1`, `tileSize > 0`, `zoom.max >= zoom.min`,
  four `bounds` (W, S, E, N degrees), `distScaleM > 0`, `profiles` an array. Keep `built`, `dataVersion`,
  `sources[]` (id, name, dataDate, released, licence) for proofs. Reference: `GroundGuide.ts` `_validate`.
- Tiles: `<layer>/{z}/{x}/{y}.png`, Web Mercator XYZ, y grows south, 256 px, 8-bit greyscale (accept RGB or
  palette and take R). A missing file means no coverage, not an error. Reference: `TerrainTileCache.ts`
  (`mercatorToTilePixel`, `tileUrl`).
- Analyses read at `zoom.max` (13, about 16 m at 30° N). When the area needs more cells than `grid_max_cells`
  (config, default 12 million), step down one zoom and say so in the finding's proof.

| Layer | Decode | Reference |
|---|---|---|
| `class` | code, key of `rules.json` `classes`; 255 no data | `GroundGuide._read` |
| `dist_<profile>` | metres = v × `distScaleM`; 0 inside NO-GO; 254 at or beyond the cap; 255 no data | `MovementGuideProbe.distAt` |
| `elev_hi`, `elev_lo` | metres = hi × 256 + lo − 500; hi 255 no data | `GroundGuideOcoka.buildGrid` |
| `route` | bit 7 MSR; bits 5-6 load tier; bits 0-4 type | `GroundGuideSections.ts` |
| `cc` | concealment v >> 4; cover v & 15 | `decodeCc` |
| `wet` | 0 normal .. 5 permanent water | `wetStep` |
| `soil`, `rci_dry`, `rci_wet` | texture / cone index with flags | `decodeSoil`, `decodeRci` |
| `bld` | density v & 7; size (v >> 3) & 7; height v >> 6 | `sightTables` |
| `bank`, `hut`, `terrain`, `landform` | codebooks in `rules.json` `grotbc.layers` | as named in the survey |

- `rules.json`: `classes`, `profiles` (`nogo`, `caution`, `requires`, `marginal`), `marginalIgnore`, `grotbc.*`
  (`tankable`, `soilStrength`, `banks`, `coverSplit`, `layers`). Going for a class and profile: in `nogo` → NO-GO;
  in `caution` → SLOW-GO; with `requires`, anything not listed → NO-GO; else GO. Reference: `classStep`.
- Grids (`climate/`, `visibility/`, `wind/`, `population/`): header JSON plus raw little-endian binary,
  `layers × rows × cols`, row 0 north, value = raw / layer scale. Climate and visibility: int16, no data −32768,
  1/12°, on the manifest bounds. Wind: int16 at grid points, 0.25°, scale 100, bilinear. Population: uint16, no data
  65535, own bounds. References: `ClimateGrid`, `parseVisibility`, `parseWind`, `GroundGuidePopulation.ts`.
- Feature tiles `features/10/{x}/{y}.json`: `{q: 4096, p: [[kind, qx, qy, attrs?]], l: [[kind, [qx0, qy0, ...],
  attrs?]]}`, tile-local, y down. Kinds 20-32 are crossings (20 bridge, 26 ford, 25 ferry ...); 202 canal, 203
  river. Reference: `GroundGuideFeatures.ts` `_decode`.

### 6.2 ORBAT

Folder with `index.json`, `weapons.json` and unit files. Read `units[]` (`id`, `side`, `echelon`, `strength`,
`children[]` with `role`, `count`, `unit`; `weapons[]` with `count` and `weapon` id; `vehicles[]`) and
`weapons[]` (`id`, `type`, `planRangeM {min, eff, max, plan}`). Merge own files with first id winning, as
`PlanOrbat.mergeOwn` does. Provide `Brief(id)`: Coys, Pls per Coy, weapons with counts and ranges, vehicles,
whether mounted. Never log or return unit rows; findings name a unit by the label the scenario gave it.

### 6.3 Doctrine

A figure is `{value?, basis, src, refs?[{book, page, quote, role, checked}], decided?, searched?, calc?, note?}`.
The reader:

- reads a figure by file and dotted path (`IpbDoctrine.json`, `rates.vehicleKmh.go`);
- returns the value **with** its basis and first `rule` ref, so a model cannot use a figure without carrying its
  proof;
- fails a model's `Prepare` when a required figure is missing, with the path named;
- treats basis letters per file (`basisCodes` / `basisKey`), mapping them to the proof kinds of section 5.5.

Files read: `MovementSpeeds.json`, `IpbDoctrine.json`, `OcokaDoctrine.json`, `PlanDoctrine.json`,
`MoveDoctrine.json`, `GunDoctrine.json`, `AdminDoctrine.json`, `WargameDoctrine.json`. Only the last is new.

### 6.4 Roads

From `network/`: `network.json` (must be `format: "pams-road-network"`, `version: 2`, `edge.bytes: 52`),
`edges.bin` (52-byte little-endian records, layout in `internal/military` and `network.py` lines 55-63, including
`src`, `dst`, `km`, `kmh`, `clazz`, `flags`, `load`, `tier`, `xing`, `close`, `width`, `g0`, `gn`), `nodes.bin`
(float32 lon, lat per node), `geom.bin` (float32 lon, lat inner vertices), `names.json`.

Build an adjacency graph in memory once per bundle. Restrictions reuse `military.Spec` where a `military.Record`
can be filled from the same bytes. Route solving is plain Dijkstra or A* limited to the scenario area plus a
margin (config `road_margin_km`, default 30); a supply route may ask for the whole graph.

---

## 7. Models

Every model is a plug-in:

```go
type Model interface {
    ID() string
    Version() string
    Trust() contract.Trust           // strong | fitted | judgement | tool
    Needs() []string                 // model ids that must run first
    Prepare(ctx context.Context, w *World, s *contract.Scenario) (Prepared, error) // once: ways, viewsheds
    Sample(r *sample.Stream, p Prepared, d *Draw)      // per run: the sampled inputs, each with a name
    Evaluate(p Prepared, d *Draw, o *Outcome)          // per run: outcomes
    Findings(ctx context.Context, a *Aggregate) []contract.Finding
}
```

`Sample` records every sampled input by name. Sections 9.2 and 9.3 need those names.

Each entry below gives: the question, the method, its figures, its trust, and its tests. "Figure" means a path in a
doctrine file; where the path is new it goes in `WargameDoctrine.json` under section 14's rules.

### Phase 2: movement and time

**M1 `timespace`. Who arrives first, and how surely.** Trust: strong.
- A way is a list of segments, each with length, going (GO / SLOW-GO), slope and whether it is road.
- Time along a way: `T = T0 + Σ L_k / v_k + Σ delays`. `v_k` comes from the mover's rate for that going and for
  the light at the moment the segment is entered (`MovementSpeeds.json` movers, `IpbDoctrine.json` `rates`). Foot
  movers in mountains add the climb and descent minutes of `IpbDoctrine.json` `rates.mountain`.
- Sampling: each rate is a range in the books. Per run and per unit draw one quantile `u` and take every segment's
  rate at that quantile of a triangular distribution over the range. The mode is the planning figure where one is
  printed, else the middle. One draw per unit keeps a slow unit slow all the way.
- An own move also adds the reaction time from order to movement and the settle time at the new position
  (existing figures in `PlanDoctrine.json` `moves`; reference `PlanWhatIf.ts`).
- In time: `releaseH + D_own <= T_en(needBy)`. The **decision deadline** is the latest release time for which
  the share of runs in time is at least `decide.inTimeAt` (new figure, a method setting).
- Tests: on a flat synthetic bundle the mean time equals length over the modal rate; widening a range widens the
  spread and never moves a deterministic input; night after last light uses night rates; deadline falls when the
  En rate rises.

**M2 `reach`. Where could the En be now.** Trust: strong.
- A time field (Dijkstra, eight neighbours) from the sighting over the cost grid, with roads burnt in as fast
  cells. Two fields: the fastest book rate and the modal rate. The band at time `t` is the set of cells reached.
- Tests: on open flat ground the band is a disc of radius rate × time within one cell; a river with one bridge
  delays the far bank until the bridge is reached.

**M3 `capacity`. How much force an approach carries.** Trust: strong.
- Elements abreast = least free width along the avenue ÷ the frontage of the element (`OcokaDoctrine.json`
  `frontage`). Time for a column to pass a narrows = (column length + gaps) ÷ rate. On roads use the Move
  Planner's time-past-a-point rule (`MoveDoctrine.json`).
- Tests: halving the width halves the elements abreast; a longer column takes proportionally longer.

**M4 `queue`. Waiting at defiles.** Trust: strong.
- For each bridge, narrows or shared road: arrivals over time against the service rate. Wait = backlog ÷ rate.
  Priority between columns follows the Move Planner's order.
- Tests: no wait when arrivals are below the rate; the wait grows linearly with the excess.

**M5 `weather`. Going and sight by the month's odds.** Trust: fitted.
- Visibility: per run draw fog, haze or clear from the bundle's visibility grid shares for the month at the area's
  centre. Fog and haze cut sensor ranges and hold air (figures in `OcokaDoctrine.json`, `IpbDoctrine.json`
  `annexA`).
- Ground: `dry` or `wet` as the scenario says; `odds` uses the scenario's `pWet`, else the rain grid's `wet_MM` (section
  15, gap 1). Wet uses the
  `afterRain` factors of `MovementSpeeds.json` and the wet cone index layer.
- Tests: the share of fog runs matches the grid value within sampling error; a wet run is never faster.

**M6 `light`. Day and night.** Trust: strong.
- First and last light from date, latitude and longitude (the NOAA solar position equations, civil twilight) with
  the scenario's UTC offset. Never use the machine's time zone.
- Tests: known dates at a known latitude within two minutes of published tables.

### Phase 3: seeing and being seen

**M7 `detect`. Will a sensor see the target.** Trust: fitted.
- Along the target's way, at each step: is it within the sensor's range for the light and visibility, and what is
  the chance of an unbroken line of sight (section 8.3). Detection is a rate: `λ(t) = P_los(t) / τ`, where `τ` is
  the mean time to detect a target in clear view. `P(detected by t) = 1 − exp(−∫ λ dt)`.
- Figures: ranges from `OcokaDoctrine.json`; `τ` per sensor and target kind is new (`detect.meanTimeMin.*`).
- Tests: no line of sight gives zero; longer exposure never lowers the chance; a closer OP never does worse.

**M8 `dronewatch`. Time on station and what is covered.** Trust: strong (arithmetic and geometry).
- On station = endurance − 2 × distance ÷ cruise speed − launch and recovery. With `n` airframes, the gap per
  cycle follows. Ground seen = viewshed from the orbit height within the sensor's reach.
- Figures: drone endurance, speed, height and reach come from the scenario's `inputs` or the ORBAT; when absent the
  finding says which figure is missing and gives no number (section 15, gap 2).

**M9 `look`. Which NAI is worth an OP or a flight.** Trust: fitted.
- Value of knowing the En option by time `t`: `Σ_o p(o) · best outcome given o − best outcome not knowing`.
  Multiply by the chance that the sensor shows it by `t` (M7). Rank the candidates.

**M10 `exposure`. When the En sees an Own move.** M7 with the sides exchanged. Trust: fitted.

### Phase 4: obstacles, reserve, supply

**M11 `obstacle`. Delay bought.** Trust: fitted.
- Delay = min(breach time by the means the En holds, time round the obstacle on the cost grid) − the time without
  it. Breach times are book ranges (`PlanDoctrine.json` `crossing`, engineer tables). State whether the obstacle
  is covered by own fire (from the gates).

**M12 `interdict`. Which bridges to blow.** Trust: strong.
- Candidates: crossings on the En's ways. Choose up to `k` to make the En's quickest time, over all options, as
  long as possible. Rank candidates by single-removal gain, then try every set of size up to 3 among the best 25;
  greedy beyond that. Show the cost to own reserve and supply routes with the same set removed.
- Method reference: Israeli and Wood, "Shortest-path network interdiction", Networks 40 (2), 2002.

**M13 `reserve`. Where the reserve sits.** Trust: strong.
- Candidates on a lattice over usable ground (going for the mover, room, cover). For each, the time to every task
  position at 9 runs in 10. Choose the least worst-case time. Show the best five with what each gives up.

**M14 `release`.** The deadline of M1 for each reserve move. Trust: strong.

**M15 `supply`. Days in hand.** Trust: strong (arithmetic); its consumption rates are book figures.
- Per unit and per class of supply: `S(t+Δ) = S(t) − rate(posture, intensity) · Δ + delivered`. Delivered = lift
  × payload × trips, trip time from M1 on roads. Report the first class and unit to fall below half, and when.

**M16 `msr`. The weakest link.** Trust: strong.
- Maximum flow from the supply source to the units over the road graph, capacities from class and width
  (`MoveDoctrine.json`). The minimum cut is the weakest link. Give the way round it and its extra time.

**M17 `casevac`.** Load and time against the evacuation limits. Trust: fitted. Until phase 6 the casualty load is a
scenario input.

### Phase 6: fire, combat, air (off until their figures are cited)

**M18 `ratio`. Combat power on each frontage, hour by hour.** Trust: fitted.
**M19 `attrition`. Losses.** Trust: fitted. Time-stepped heterogeneous Lanchester difference equations, direct and
indirect fire apart, modified by terrain, light and weather. The loss per step is drawn from a Poisson distribution
round the equation's value so that losses are whole.
**M20 `breakpoint`.** Trust: judgement. The commander's casualty limit from the success tests stands in.
**M21 `fires`.** Time under fire in each killing area, shift time, ammunition. Trust: strong.
**M22 `adcover`.** Share of each air avenue seen by the air defence within its reach. Trust: strong.
**M23 `salvo`.** What gets through a defence that can engage a given number at once (Hughes, "A salvo model of
warships in missile combat", Naval Research Logistics 42, 1995). Trust: judgement until hit figures exist.
**M24 `airsupport`.** Time from request, sorties, weather hold. Trust: fitted.

Rule for this phase: each coefficient is a figure in `WargameDoctrine.json` with a book or paper and page. A model
whose figures are not all cited stays `enabled: false` and the board shows "needs figures", never a number. I have
not verified any combat coefficient; none is to be taken from memory.

### Phase 7: change

**M25 `tracker`. En option odds after a report.** Trust: fitted. Section 9.5.

---

## 8. The run engine

### 8.1 Stages

`read` (data, validation) → `ways` (cost grids, own and En ways, road routes) → `sight` (viewsheds for sensors) →
`runs` (run 0 at book rates, then sampling and evaluation, with findings published at each checkpoint: section
8.4a). Progress is reported per stage; `runs` reports runs done.

### 8.2 Grids and ways

- Window: the scenario area plus a margin, assembled from tiles at one zoom into flat arrays (class, elevation,
  distance to NO-GO for each mover present).
- Cost per cell for a mover: 1 on GO, `slowCost` on SLOW-GO, impassable on NO-GO, raised near NO-GO when the
  clearance is under half the frontage. Reference and default figures: `findAvenue` in `GroundGuideOcoka.ts`
  (lines 950-1174) and the corridor cost in `GroundGuideIpbCorridors.ts` (lines 427-519).
- A* with eight neighbours, no corner cutting between two NO-GO cells, start and goal snapped to passable ground
  within four cells.
- Ground metres per cell = cell size × cos(latitude). Never treat Web Mercator units as metres.
- A way given in the scenario (an IPB avenue, a drawn route) is used as given and only timed.

### 8.3 Line of sight

- A ray stepped one cell at a time over bilinear elevation, with earth curvature and refraction
  (`k = 0.13`, `R = 6371008.8 m`).
- Sight is a chance: terrain clearance within a 1 m tolerance, times the chance of passing each surface blocker
  (crops by month, trees, buildings from `bld`) from `OcokaDoctrine.json` `surfaceBlockers`.
- Reference: `analyseSight` and `sightTo` in `GroundGuideOcoka.ts` (lines 337-540), `sightTables` (211-243).
- A viewshed is that ray to every cell within range, computed once per sensor in the `sight` stage.

### 8.4 Sampling

- Generator: `math/rand/v2` PCG. The stream for (seed, run index, model id) is derived by hashing the three, so
  the result does not depend on the number of workers or on which models ran.
- Distributions: triangular over a book range; Bernoulli for states; Poisson for counts. Each choice is a named
  method setting in `WargameDoctrine.json`.
- Levers and branches use **the same seeds** as the run they are compared with, so a difference is the change and
  not the dice.
- With `n` runs a share near one half is known to about `1 / sqrt(n)`; the finding rounds odds to whole tenths
  for that reason.

### 8.4a One run first, then the stream

- **Run 0 is the book-rate run.** Every range is taken at its planning figure (the mode), every state at its most
  likely value, no dice. It is computed first and its findings are published at once. It answers "what do the
  books say": times, deadlines, the picture on the clock. It carries no odds. With `runs: 1` this is the whole
  result, and it must agree with the times the existing PAMS8 tools print for the same ways and rates.
- **Then the sampled runs**, published at checkpoints: after 10, 30, 100, 300, 1,000 runs and every 1,000 after
  (`stream.checkpoints`, a method setting). At each checkpoint the whole finding set is recomputed from runs
  0..n−1 **in run-index order**, whatever order the workers finished them in, and sent as one `findings` event.
- **Steady.** A checkpoint is steady when, against the one before it, no finding's odds moved by more than one
  tenth and no deadline moved by more than `stream.steadyMin` minutes, and at least `stream.steadyFromRuns` runs
  exist. `auto` stops at the first steady checkpoint, or at `maxRuns`.
- **Stop here.** `POST /runs/{id}/stop` ends the run after the batch in hand and keeps the last published
  findings. The run is `done`, with `basedOn` saying how many runs it rests on.
- A lever, a branch and a comparison use as many runs as the run they are compared with, with the same seeds.
- The figures `stream.oddsFromRuns`, `stream.checkpoints`, `stream.steadyMin`, `stream.steadyFromRuns` and the
  default `maxRuns` are method settings in `WargameDoctrine.json` (basis M), with the reasoning written beside
  each. Propose values and state them to the user in phase 2; do not bury them in code.

### 8.5 Work and storage

- A worker pool of cores − 1. One job at a time by default (`max_jobs`); others queue.
- Cancel through `context`; checked between batches of runs.
- `runs_dir/<run>/`: `scenario.json`, `meta.json` (status, stage, seed, versions, parent), `draws.bin` and
  `outcomes.bin` (per-run arrays), `findings.json`, `events.jsonl`. Every write is temp file then rename.
- On start, a run found `running` on disk is marked `failed: interrupted`.
- The run record is the audit trail: inputs, seed, data versions, who asked, every overrule and inject.

---

## 9. From runs to findings

### 9.1 Decisions

A finding of kind `decision` exists for each own move with a trigger, each reserved demolition, each supply lift.
Its deadline comes from M1 (or the model that owns it). Findings are sorted by `decideByH`.

### 9.2 Why

For the outcome of a finding (the margin in minutes, or in time yes / no) and each sampled input: sort the runs by
the input, cut into ten bins, and take the variance of the bin means over the total variance. Report the three
largest as shares that add to at most 1, with "everything else" as the rest. Name each driver in words through a
table of input names.

### 9.3 Fails when

Among the runs that fail a success test, find the smallest set of conditions that holds most of them: a tree of
depth at most three on the sampled inputs, chosen to maximise coverage (share of failed runs inside) while density
(share of runs inside that fail) stays above `discovery.minDensity`. Report the conditions in words with both
shares.

### 9.4 Fix

Each finding kind has a fixed list of candidate changes (release earlier in steps; another route; another start
position from M13; blow or keep a bridge; add a sensor from M9). Each is evaluated with the same seeds. A lever is
shown only when it improves the odds by more than the run-to-run spread, with its cost in words.

### 9.5 Branching and a new report

A run's particles are its individual runs. To branch at clock time `h`:

1. take each parent run's state at `h`;
2. weight it by how well it agrees with the report (the reported kind of force within the report's position error;
   "likely" and "doubtful" leave weight on runs that disagree, by figures in `WargameDoctrine.json`
   `report.weight.*`);
3. resample the runs by weight (the bootstrap particle filter: Gordon, Salmond and Smith, 1993);
4. continue each from `h` with fresh draws for what has not yet happened.

The En option odds after the report are the shares of the resampled runs. "What changed" is the difference between
the parent's findings and the branch's: deadlines that moved, odds that moved, units that can still be in time.
An order (move a unit), an inject and a lever are the same operation with a different delta.

### 9.6 Comparing courses

1. **Gates first.** A course with a failed gate is listed as failed and not ranked.
2. **Measures kept apart**, one row each, with how it is worked out. "Better" is marked only where the two
   courses' ranges do not overlap at the 8-in-10 level.
3. **Course by En option.** The share of runs meeting the aim. Mark each course's worst option. Name the course
   that is safest against the worst (maximin), the best for each option, and the largest regret (Savage).
4. **Weights, only when the user sets them** (0 to 3 per measure). Show the ranking and the weight ratio at which
   it flips. The service never proposes weights.
5. **The difference in words**, built from 2 and 3.

---

## 10. The board in PAMS8

- Optional, off by default: `features.wargame`. Lazy: an entry in `LAZY_ENGINES`, `import type` only in
  `SymbolEngine.ts`. Follow the Aprc engine as the worked example (`_initGroundAppreciation`,
  `toggleGroundAppreciation`, the `onSettingChanged` branches, `destroy`, `onViewChanged`).
- Settings block `wargame`: `serverUrl` (default `/wargame`), `apiKey` (empty), `timeoutMs`, `pollMs`,
  `streamWaitMs`, `runs` (`"auto"` or any whole number from 1), `maxRuns`, `seed`, `inTimeShown` ("n in 10"),
  `dataset` (`bundle`, `orbat`, `doctrine` keys). The Start view has the same Runs control: Auto, 1 (book rates),
  or a number typed in.
- While a run streams, the board shows what it rests on, for example "Book rates, one run", "From 300 runs, still
  tightening" or "Steady at 1,000 runs", and a **Stop here** button. Findings are replaced in place as each set
  arrives; a deadline or odds that changed since the last set is marked for a few seconds.
  Manifest and widget pair, registered with the Ctrl+K palette.
- Top bar: a split button "Wargame" with its gear, wired with `initSiteFinderToggle` in `src/main.ts`.
  `vite.config.ts`: a `/wargame` proxy to `WARGAME_URL` or `http://localhost:8748`.
- Keys, only while the feature is on: **Z** opens and closes the board, **Shift+Z** walks its views, **Esc**
  closes. Z is free today (checked 29 Nov 2026). One window key listener in capture phase that ignores typing
  targets and Ctrl / Meta / Alt, removed on disable. A mode key shows the key notice.
- The board is docked at the map's foot (as the Move Planner's panel) and never covers the plan unasked. Views:
  **Board** (tiles, decisions, clock), **Start** (the scenario gathered, what is missing, Run), **Finding**,
  **Compare**, **Report** (phase 7), **Air** (phase 6), **Cells** (phase 8).
- It never turns another engine on. With the Ground Guide off it says "No En options: turn on the Ground Guide,
  or draw an approach" and offers both.
- The map layer `ms-wargame`: bands, routes, decision points, orbits. Web Mercator in, 2D and 3D. Rebuilt on
  `onViewChanged`. Cleared on disable.
- Colours and sizes from `GroundGuideTokens.ts`. Map labels follow the guide's label rules.
- Client: one request function shaped like `RoadNetworkEngine._esri`: `AbortController`, timeout, never throws,
  returns `{ok, data}` or `{ok: false, reason}`. The key goes in `X-API-Key`. A status event
  `wargame:status` on `document`.
- The scenario builder is pure (`WargameScenario.ts`): it takes records, the last check, the approaches view, the
  limits and the options, and returns the scenario plus a list of what is missing. It converts Web Mercator to
  lon/lat itself. Node tests cover it.
- Every text that carries user or symbol labels into HTML goes through `Utils.escapeHtml()`.
- A run number and its scenario ride in the plan file through `registerPlanExtra('wargame', ...)`, so a saved plan
  reopens with its runs listed. Findings are fetched again from the service, never stored in the plan.

---

## 11. Phases

Each phase lists what is built, in which repository, and what must be true to call it done. "Go checks" means
`go vet ./... && go test ./... -count=1` in GeoCore with all existing tests still passing. "PAMS8 checks" means
`node tools/wargame-test/run.mjs` passing, `tsc -p tsconfig.build.json` showing no error in touched files, and
`vite build` succeeding.

### Phase 1: scenario, service, the board, run record

GeoCore:
- `cmd/wargame` with `wargame.example.yaml` and its example test (every key present; the example loads).
  Config keys: `listen`, `tls`, `auth` (`api_keys`, `allow_ips`, `roles`), `data` (`bundles`, `orbats`,
  `doctrine`: key to path), `runs_dir`, `max_jobs`, `workers`, `tile_cache_mb`, `grid_max_cells`,
  `road_margin_km`, `max_runs`, `max_area_km2`, `cors_origins`, `log`, timeouts.
- `contract/` types, the JSON Schema, validation that reports every problem.
- `data/` readers for the manifest, rules, tiles, grids, ORBAT, doctrine; version stamps.
- `run/` store and queue; `api/` with `info`, `schema`, `validate`, `runs` (start, list, status, cancel, stop),
  `findings`, and the `events` stream with run 0 published first (section 8.4a).
- One model, `gate`: it turns the course's gates into findings (kind `gate`) and stops a course with a failed
  gate. This proves the whole path without any equation.
- `testbundle/` helper; `docs/wargame.md`; `README.md` and `ROADMAP.md` updated.

PAMS8:
- The engine, settings, top-bar button, key, client, the Start and Board views (tiles and the decision list render
  what the service returns), the data-match light, `tools/wargame-test/run.mjs`, `MS/Docs/23-wargame.md`, a
  `CLAUDE.md` entry.

Done when:
- GeoCore builds and passes Go checks with PAMS8 absent (use the synthetic bundle).
- `wargame serve` on 8749 answers `info` with the real bundle, ORBAT and doctrine paths configured.
- An invalid scenario returns all its problems with paths; no file path appears in any response.
- The same scenario and seed give byte-identical `findings.json` twice, and with 1 and 8 workers, **at every
  checkpoint** and at the end.
- `runs: 1` returns the book-rate findings with no odds. `runs: 37` runs exactly 37.
- The stream delivers `stage`, then `findings` with rising `rev`, then `end`; a client connecting half way gets
  the current stage and latest findings first; with the stream blocked, polling returns the same content.
- A stopped run is `done` with the last published findings and the right `basedOn`.
- A cancelled run stops within two seconds and is marked `cancelled`.
- In the PAMS8 harness: feature off loads no wargame code (check the network panel); on, the board gathers a
  built Bn defence, shows what is missing, runs, and lists the gate findings; with the service stopped the board
  says so and every other tool works.
- PAMS8 checks pass.

### Phase 2: time and space, reach, capacity, weather, light

GeoCore: `geo/sun.go`, `grid/`, `move/`, `sample/`, roads graph, models M1 to M6, `state` endpoint, finding detail
endpoint, the `why` shares.
PAMS8: map bands, the battle clock with lanes En / Own moves / Weather / Light, the Finding view (answer, why,
proof), `WargameDoctrine.json` with the figures these models add, `tools/wargame-test/doctrine.mjs`.

Done when:
- Every model test named in section 7 passes on the synthetic bundle.
- On the real bundle (test gated by `WARGAME_TEST_BUNDLE`), an En avenue from `ipbApproachesAround` is timed and
  the book-rate time printed by the Decision tab lies inside the run's range.
- The agreement check of section 12 passes for ways and rates.
- A deadline finding opens with at least one `rule`, one `data` and one `model` proof row.
- ~~With `runs: 1`, the En arrival time equals the book-rate time the Decision tab prints for the same avenue, to
  the minute.~~ **Changed by the owner, 30 Nov 2026:** the service reads the going itself from the bundle's class
  layer ("Service reads the ground"), not the Decision tab's IPB coding, so the two are not equal to the minute. The
  check is that the service's book-rate time lies inside the Decision tab's earliest-latest range for the same
  approach.
- An `auto` run of a Bn scenario reaches steady; record how many runs it took and the wall time to run 0, to the
  first odds and to steady in `docs/wargame.md` (no target is promised here).

**Phase 2 as built (30 Nov 2026).**
- Model tests: `go test ./internal/wargame/...` (geo, grid, move, model, finding, run): first and last light within two
  minutes of published tables (timeanddate.com, Lahore, Quetta, Karachi); on flat ground the time is length over the
  modal rate; a wider range widens the spread and never moves run 0; night after last light; a wet run never faster;
  the deadline falls when the En comes faster; the band is a disc of rate x time within a cell; a river with one
  bridge delays the far bank; halving the width halves the elements abreast; a longer column takes proportionally
  longer; no wait below a defile's rate, linear above; the fog share matches the grid within sampling error.
- Real bundle, in the harness: the Bn Def sample with the Ground Guide's four approaches and Check my plan's three
  what-if moves. Every En time lay inside the Decision tab's range (A 1.32 h in 1.08-1.38, B 1.42 in 1.17-1.47, C 1.68
  in 1.42-1.71, D 1.45 in 1.20-1.50; H 05:30 in mid November, first light H+0:38).
- Agreement check: 42 ways and 12 rate cases, no difference (`fixtures.mjs`, `TestAgreementFixtures`).
- Deadline findings carry rule (IPB p 18 rates), data (the bundle), model (the sampling) and decision rows.
- `auto` on the Bn Def sample: run 0 after 1.4 s, first odds at 100 runs after 1.7 s, steady at 300 runs after 1.8 s
  (in `docs/wargame.md`).
- The road graph (built 30 Nov 2026 at the owner's word, not left to phase 4): the bundle's `network/` read by the
  service (`data/bundle/roads.go`); a vehicle move with no route given tries the roads and takes the quicker at the
  column speeds of SO's Hbk p 901 (`MoveDoctrine.json road.speeds`), each road's state judged from the network
  (`WargameDoctrine road.state`, E), tracked columns refusing bridges below class 50 or of unrecorded class (E, gap 4).
- The time past a point: `MoveDoctrine.json road.tpp`, `road.speeds` and `road.density.specimen` now cite SO's Hbk pp
  901, 903 and SD Vol II pp 14.1405, 14.1418 (checked by `verify.py`; the Move Planner reads only their values), so the
  En column's time past the narrows is given where his units name an ORBAT id, and the waits at a shared defile are
  worked out run by run. A defile is shared only by options with different units (the same units on two approaches
  are alternatives).
- What the old Mov Plan code (`Material/movplan`) and the books say of the figures to confirm: no notice or reaction
  time in the code; SD Vol II Ch 11 (PDF p 432, Degree of Notice) makes the time from order to moving off the unit's
  notice to move, a figure per occasion (so `move.reactionMin` stays a scenario input, 0 by default); the old code
  takes first and last light as sunrise and sunset (MoveDoctrine `light`, sun 0.833 degrees below) while the Aprc
  takes civil twilight (the owner chose civil twilight for the wargame, 30 Nov 2026); the stream pacing and the
  in-time share are method settings no book covers.
- Added on the way: a model that cannot prepare is left out with a finding saying why (the run goes on); the why
  shares name only the inputs a finding depends on and only above the binning's noise; options with the same force
  share one reach band; the light with no D Day takes the 15th of the month in a fixed year and says how far the times
  move over the month.

### Phase 3: seeing

GeoCore: `sight/`, M7 to M10. PAMS8: sensors gathered from OP symbols and scenario inputs, the "where to look"
finding, exposure on own moves.
Done when: section 7 tests pass; a viewshed from a hill on the synthetic bundle matches a hand-built expectation;
the agreement check passes for line of sight; a missing drone figure yields a finding that names the figure and
gives no number.

**Phase 3 as built (30 Nov 2026).**
- Gap 6, the owner's ruling (30 Nov 2026): **the mean time to detect is a scenario input** (`detect.meanTimeMin` or
  `detect.meanTimeMin.<kind>`, minutes). No book in the library gives it, and the published search model (NVESD,
  DTIC ADA442798) refuses automated reads, so it could not be read and checked. Without it M7, M9 and M10 give the
  time in view and name the input, with no odds.
- Gap 2: the ORBAT holds no drones, so every drone figure is an input (`drone.<id>.<figure>`, else `drone.<figure>`:
  `enduranceH`, `cruiseKmh`, `launchMin`, `turnMin`, `airframes`, `heightM`, `reachM`). M8 names each missing one
  and shows nothing that needs it. M8 is arithmetic, so its trust is strong.
- GeoCore `internal/wargame/sight`: `Surface.To` and `Surface.Viewshed`, a port of `analyseSight` / `sightTo`, with
  chances rounded to 1/250 as the browser keeps them; `TablesFrom` reads OcokaDoctrine `surfaceBlockers` and
  `cropCalendar`, through a new doctrine reader `Block` for tables backed figure by figure. The window also reads
  the `bld` layer.
- Tests: the viewshed from an OP north of the synthetic hill against an analytic cone worked out by hand (99 % of
  cells or more agree); no line of sight gives zero; a closer OP and a shorter tau never do worse; the time in view
  never falls as the cut-off moves later; the drone arithmetic; the missing tau and drone figures named with no
  number.
- Agreement check (section 12): 120 lines of sight on invented hills, woods, crops and buildings: no difference.
- Added on the way:
  - The contract's sensor gains optional `label` and `orbit` (a drone's watch point; `at` is its launch site).
  - A sensor's night reach is an input (`detect.nightRangeM.<kind>`). Without one it sees nothing at night: the
    book's devices differ too much to pick one.
  - M9 says so when the course's first decision falls before the En moves.
  - M10 looks from the En's fixed posns only (En OP points gathered as units in no option's force) and never
    invents one.
  - Target heights: `WargameDoctrine.json sight.targetM`, man 1.7 m and vehicle 2.4 m (E: the browser's figures).
- PAMS8: Gather reads Own OP / outpost / UAS points as sensors (`SENSOR_KEYS`) and the En's OPs as his posns. The
  board's Sensors count. `wargame.inputs` carries your figures. The map styles cover seen stretches, exposed moves,
  OPs, proposed sites and drones.
- OcokaDoctrine `observation.eyeHeightM`, `observation.dayRangeM` and `visibilityRules.assumedView` were basis E
  with no `decided` / `searched`, so the service refused them. Backed at the owner's word (30 Nov 2026), values
  unchanged: no book or US manual in the library prints them (full-text search, recorded in `searched`). Live run
  on the real bundle: `run.mjs` 153 of 153. Unlabelled sensors are named by kind ("OP s1", "UAV d1").

### Phase 4: obstacles, reserve, supply

GeoCore: M11 to M17, the road graph's maximum flow. PAMS8: obstacles and demolitions gathered from symbols
(minefields, ditches, bridges marked for demolition), supply lane, reserve candidates on the map.
Done when: tests pass; removing the only bridge on the synthetic bundle makes the far bank unreachable by vehicles
and the finding says so; the reserve location never lies on NO-GO for its mover; a supply stock never goes
negative (it stops at zero with a "ran out at" time).

**Phase 4 as built (1 Dec 2026).**
- GeoCore models `obstacle` (M11), `interdict` (M12), `reserve` (M13), `release` (M14), `supply` (M15), `msr` (M16),
  `casevac` (M17), registered and on. The acceptance list passes (`internal/wargame/model/phase4_test.go`): the only
  bridge blown leaves the far bank "unreachable for his tracked vehicles"; the reserve's sites never stand on NO-GO
  (even with the reserve itself on the river); a stock stops at zero with "ran out at H-3:36". All GeoCore tests pass.
- The whole-area searches run on a coarse grid (`grid.Coarse`, at most 160,000 cells; a crossing keeps its gap in the
  water, a canal stays a line) with A* (`grid.LeastTime`, `LeastTimeP` with a step penalty). A bridge is a class of
  kind `crossing` named a bridge in `rules.json` (the bundle's classes 39-44; `Rules.Bridge`, `Class.Kind` added). The
  synthetic bundle's bridge is now class 3 (a crossing) instead of open ground; earlier tests are unchanged.
- Choices made on the way (each in `WargameDoctrine.json` with its backing, or named as fixed in the service):
  - The En sets off at H (as M1 times him); an option with no `onto` is taken on to the Own posn nearest the end of
    its approach within 3 km (`ground.ontoNearestOwnM`, M): the drawn arrows end short of their objective.
  - Breach time (`obstacle.breachRange`, E): between the book's baby-viper and no-viper figures for the light, its
    planning figure the quickest. Kinds with no book breach time (ditch, wire) are timed by the way round only.
  - Obstacles are read one by one and **all together** (the course's system: a minefield costs the breach on entry,
    the rest are not crossed). Real data showed why: the Plan Builder's protective panels have gaps, and the En's
    quickest way passes between them; the finding says so and advises closing or covering the gaps.
  - `interdict.maxBridges` 3 (M), `interdict.littleMin` 5 min (M: a set gaining less "buys little").
  - The reserve's sites stay in depth (no nearer the En than the course's forward posns); with no move planned its
    tasks are the posns of its own echelon, never an HQ.
  - Supply: rations and POL at 1st line are LSF p 23 (`supply.rationsDays`, `supply.polReserveKm`, R, checked by
    verify.py); no book gives a consumption rate by posture (gap 5), so every other class runs only on the user's
    `supply.<class>.stockT` / `rateTPerDay` and `supply.lift.*`; the finding names what is missing.
  - MSR: a road's flow is the TPP rule's density x speed (MoveDoctrine); a narrow road carries half
    (`msr.narrowShare`, E); of equal roads in the minimum cut a bridge is named first.
  - Casevac: LSF p 47 (four hours to expert treatment, twelve to surgery), p 48 (an ADS evacuates 75 a day), p 50
    (battle casualty rates by arm and intensity, 0.10 % sick); expert treatment taken at the ADS (`casevac.expertAt`,
    E, the stricter test). The load is `casevac.perDay`, or the book's rates on the units' ORBAT strengths with the
    user's `casevac.intensity` (1-3).
- Contract 1, additive only: an obstacle may be a `line` (ditch, wire) and carry a `label`; a course's `supply` is
  `{ source: {at, label}, medical: [{at, label, kind}] }`.
- Found on the way and fixed: the doctrine reader dropped every ref whose `checked` is verify.py's object (the files
  it writes now), so proofs from those files lost book, page and quote; `Ref.Checked` now keeps either form.
- PAMS8: Gather reads Own minefields (2525D 2707xx, 270800), DCBs / AT ditches (2902xx) and wire (2903xx) as obstacles
  (decoys and the En's left out, said so), bridge symbols labelled Dml / demolish / reserved as demolitions, the
  nearest supply point (else admin area, else depot) as the source and Medical Facility symbols as ADS / FTC / RAP by
  their label. The board's Start view counts Obstacles, Sup sources and Medical; the battle clock has a Supply lane;
  the map draws obstacles, bridges to blow, the reserve's sites, the supply route and weakest link, casevac runs.
- Examples rewritten (`make-examples.mjs`, now with the month pinned to November for plans without a D Day so the
  files do not change with the calendar): they carry their obstacles, supply sources and the Phase 3 sensors the
  earlier rewrite left out; nothing else changed.
- Tests: GeoCore `go test ./internal/wargame/... ./cmd/wargame/`; PAMS8 `run.mjs` 146, with the service 170;
  `doctrine.mjs` 172. Real data, 40 runs: Bn Def 1.4 s, Canal Def 2.7 s, Div Def 1.1 s.
- The user's figures for supply and casualties are inputs by design; Phase 4 adds no new additive change to an
  existing engine. The choices above (`ground.ontoNearestOwnM` 3 km, `obstacle.breachRange`, `casevac.expertAt`,
  `msr.narrowShare`) were confirmed by the user on 2 Dec 2026 ("Accept all").

### Phase 5: break my plan, courses compared, to the Aprc

GeoCore: `finding/discovery.go`, `levers.go`, `compare.go`, the `compare` endpoint. PAMS8: Compare view, levers in
the Finding view, "Copy for the Aprc" as text.
Done when: on a synthetic scenario built to fail under one known condition, "fails when" names that condition; a
lever is shown only when it beats the spread; a course with a failed gate never appears in a ranking; with all
weights equal and one course better on every measure, that course ranks first and no flip point is shown.

**Phase 5 as built (1 Dec 2026).** All four acceptance checks pass (GeoCore `model/phase5_test.go`,
`finding/phase5_test.go`, `run/phase5_test.go`).
- GeoCore `finding/discovery.go`: `FailsWhen` (boxes of up to three conditions, a value or a decile cut each, beam
  search, coverage kept above density `discovery.minDensity` 0.8, coverage `minCoverage` 0.5, `minFails` 10),
  `Spread` and `Beats` (a lever beats the base share by more than `lever.spreadSE` 2 standard errors). Run 0 (book
  rates) is left out of both.
- Fails-when on every move decision (late when released at its deadline) and on the new `aim` finding (failing
  against the course's worst option); conditions in words ("the ground is wet", "the En's Tk Sqn moves fast: the
  fastest 30 % of runs").
- Levers (`model/levers.go`, in the decision's `fix` with `change`): release earlier (the smallest of 10, 20, 30 min
  that beats the spread), the reserve at its M13 site, the M12 bridges blown. "Another route" and "add a sensor"
  are not levers yet: the first needs a second way per move, the second belongs to the aim, not to a move.
- New model `aim` (fitted): per course and En option, run by run, the parts of the aim the runs can judge (moves in
  time when released once the course's sensors see the En on that option, at H without them; `delayFor` after the
  course's obstacles; `reserveUncommittedUntil`). Combat tests are listed as not judged. Timespace now also records
  each move against each option (`move.<id>.en.<opt>.H`).
- `model.Measurer`: `decideBy`, `reserveWorst`, `obstacleDelay`, `supplyHalf`, `casevacWorst`, and the aim table;
  `finding/compare.go` and `run.Manager.Compare`; `POST /wargame/v1/compare` (contract additive: `CompareRequest`,
  `Compare`). Gates first; better only beyond the 8-in-10 ranges and the smallest real difference (the run's
  `stream.steadyMin` for times, a tenth for shares: real data showed a 1 min edge on a planning figure being called
  better and ranking a course); maximin, best per option, Savage regret; ranking and flip point only under the
  user's weights; a tie said so.
- PAMS8: a Compare view (Shift+Z walks to it; Board, Compare and the Finding view link to it): measures with a
  weight selector each (none set until the user sets one), the aim table, the ranking and its flip point; the Finding
  view shows Fails when and the Levers; "Copy for the Aprc" (`WargameFormat.aprcText`: decisions soonest first with
  local times, fails-when and levers; what to watch; the courses compared; a forecast, not a result) to the clipboard,
  or shown in a box to copy by hand when the clipboard is refused.
- Settings `discovery.*` and `lever.*` in `WargameDoctrine.json` (M; confirmed by the user 1 Dec 2026).
- Real data: the canal and plains Bn defence examples compared (2.7 s and 1.4 s for 300 runs); the examples carry no
  moves and no aim test, so their comparison rests on the obstacle and reserve measures.
- Change A (the Aprc taking the text as drafted paragraphs) built 1 Dec 2026: see section 15.

### Phase 6: combat, fires, air and air defence

GeoCore: M18 to M24, each behind `enabled`. PAMS8: the Air view, the Fires and Air lanes, losses tile.
Done when: every coefficient has a cited figure checked by `verify.py`, or its model is off and the board shows
"needs figures"; losses are whole numbers and never exceed strength; with equal forces and equal coefficients the
two sides' mean losses agree within sampling error; every combat finding carries trust `fitted` or `judgement`
and the words "not yet checked against results".

**Phase 6 as built (1 Dec 2026).** All four acceptance checks pass (GeoCore `model/phase6_test.go`,
`run/phase6_test.go`).
- The rule made code: `doctrine.Figure.Cited` (a rule, every reference with page and quote, `checked` ok); a figured
  model returns `model.NeedsFigures` from Prepare; the engine turns it into one `watch` finding `f-needs-<model>`
  naming the figures and where they were searched, with no odds, range or number; `GET /info` lists the model
  `enabled: false` with `needsFigures` (contract additive). New basis **N** in `WargameDoctrine.json`: a figure still
  needed (value null, `searched`); `doctrine.mjs` checks it.
- **On:** `fires` (M21, strong: time in each fire unit's reach and in each killing area, rounds at the handbook's
  normal and intense rates against the first line, all from the ORBAT rows with their SO's Handbook pages; shift
  1 min, FM 3-09.21 p B-11, U), `adcover` (M22, strong: share of each air avenue seen within slant range and ceiling
  at both ends of its band, the longest gap), `airsupport` (M24, fitted: SD Vol II pp 12.1217-12.1221 request
  timings, IPB Annex A pdf 19 visibility; sorties need a figure and say so), `ratio` (M18, fitted: Coys and tanks
  counted apart against PlanDoctrine `enemy.ratio` 3 : 1 and `combat.ratio.counterAttack` 1 : 1, AMP p 1.11).
- First built **off** (needs figures): `attrition` (M19), `breakpoint` (M20), `salvo` (M23). Three researchers read the
  whole library (Pakistani books, SO's Handbook, KYE, the US manuals): no kill rate, kill chance against range,
  Lanchester coefficient, light / weather factor on fire, combat-power weights between arms, or AD weapon with both a
  kill chance and a number engaged at once. Their searches are in each N figure's `searched`.
- **Owner's ruling, 1 Dec 2026: "use whatever you have now"** (asked whether losses might run on the user's own figures).
  This changes the rule for phase 6: a combat model runs on the nearest figures the library holds, each stand-in a
  decision (E, `decided` naming the ruling) said in the finding. Now on: `attrition` at the book's planning casualty
  rates (LSF p 50, all-ranks ORBAT strength x the rate for the arm and intensity for each hour in contact; intensity
  `combat.contactIntensity` intense unless `casevac.intensity`; the En at the same rates, `combat.enAtOwnRates`; losses
  by time in contact, not by fire), the Lanchester path kept for when kill rates are cited (`model.Alternatives`: on
  when one set of figures is all cited); `breakpoint` at TC 3-09.81 p 3-22 (10 % neutralizes, 30 % ineffective, U),
  the success test first; `salvo` on the Stinger's 70 % (IBB p 81, R), the same as the stand-in for other missiles
  (`air.salvo.pkStandIn`, E), one aircraft a launcher (`air.salvo.perLauncher`, E), AD guns left out. Tests
  (`TestLossesAtBookRates`, `TestBookMarksAndStop`, `TestSalvoStandIn`); `run.mjs` 160, with the service 199;
  `doctrine.mjs` 357. Real data: Own loses 3 of 141 all ranks by H+24 at the intense rate; an RBS-70 lets 1 of 4 through.
- Changes from this plan: M18 counts companies and tanks apart (no cited weights) and is judged at the En's arrival
  and for an Own move onto that place, not hour by hour (the En's force is timed by its lead only); M21's ammunition is
  shown at the normal and the intense rate (no book says which rate a killing area is fired at); M24 is timed from a
  request at H (`air.requestH`), the flight from the airfield is the user's `air.flightMin`; M23's figures are keyed by
  ORBAT weapon id; the casualty limit of M20 ends the fight in M19 when reached.
- Contract 1, additive: a course's `fires` items (`guns`, `mortars`, `ad`, `killingArea`), the scenario's
  `air.avenues` (side, line, `bandM`), `ModelInfo.needsFigures`. The ORBAT reader keeps more of each weapon row (rates,
  ammunition scales, ceiling, cruise speed, section and pages).
- PAMS8: Gather reads gun areas and AD sites of built plans (`pbMeta.arty` / `.ad`), killing areas (25242300, 25242302,
  25151300), the Ground Guide's IPB air avenues (an LLTR drawn only with their band); the Air view, the Losses tile,
  the *Off: needs figures* tile, Fires and Air lanes, map styles. `run.mjs` 160 (197 with the service), `doctrine.mjs`
  322. Real data: 30 runs of a phase 6 scenario on the Bn Def sample in 1.6 s.
- Confirmed by the user 1 Dec 2026: `fires.shiftMin` and the breakpoint marks (US figures: no Pakistani book gives
  them) and the stand-ins under the owner's ruling (intense contact, the En at Own rates, the Stinger's kill chance for
  every missile, one aircraft a launcher) stand; each is still replaced as soon as a book gives the figure.

### Phase 7: new report, branch, move a unit, tracker

GeoCore: `run/branch.go`, M25, the `branch` endpoint, finding differences. PAMS8: the Report view, "move a unit and
see" (drag, then a branch with that order), the decision alarm (a notice when a deadline is within a set time of
the board's clock).
Done when: a branch with no delta reproduces the parent's findings; a "confirmed" report on option 2 moves the
odds toward option 2 and never away; a report consistent with no parent run returns "no run agrees with this
report" and the reach from the sighting instead of an empty result; only findings that depend on the delta are
recomputed (assert by counting model calls).

**Phase 7 as built (1 Dec 2026).** All four acceptance checks pass (GeoCore `run/phase7_test.go`:
`TestBranchWithNoDeltaReproducesParent`, `TestReportMovesOddsTowardItsOption`, `TestReportNoRunAgreesGivesReach`,
`TestBranchRecomputesOnlyWhatTheChangeTouches`; `api/branch_test.go`).
- GeoCore `POST /wargame/v1/runs/{id}/branch` (contract 1, additive: `BranchRequest`, `Report`, `Order`, `LeverChange`;
  the run status's `branch` with `weighed` and the models restated, reused and prepared again; the finding set's
  `changes`; the scenario's `reports` and `nowH`). A branch is an ordinary run with a `parent`: status, stream, state,
  finding detail and compare all work on it. Only a run that has ended and is still held can be branched (409 else).
- M25 `tracker` (fitted): each run draws the option the En takes from the priors (equal when none), run 0 the most
  likely. A report weighs each sampled run: it agrees when its option's force holds the unit or kind seen and its lead,
  where that run times him, is within the report's error at the time seen (before H at the lead's own place or the
  approach's start; an option with no approach only at the lead's own place). Systematic resampling (Kitagawa 1996)
  by weight; run 0 continues run 0 with the most likely option after the report. Its finding "En options after the
  report" gives each option n in 10 with what it was, the runs that agree and the effective number of runs (Kish).
- What has already happened is kept (`model.Timed`): the En lead's speed once past H, an Own unit's once an order
  released its move before the branch's clock; every input a model does not classify is kept with the run (taken as
  already happened). Fresh draws come from the branch run's own stream (seed, index, model), so a replay is the parent.
- Only what the change touches is worked out again: `model/scope.go` gives each model the scenario parts its Prepare
  reads, those only its findings read (`now`, `reports`) and the models its findings use; a model not listed reads
  everything. Per run, a model whose inputs and whose needs' are the parent run's, not prepared again, takes its
  outcomes from it (the engine records where each model's inputs and outcomes sit in every run).
- Changes from this plan: an order or a lever releases a move at a time (`trigger.atH`): the move is then a measure,
  "in time n in 10 at that release", with when it is late, no longer a decision. After a report, an option no run is
  left on no longer sets a move's deadline (a move to beat only that option has nothing left to beat); before any
  report every option counts, as before. A unit a lever or order puts somewhere new has its planned moves' drawn routes
  dropped (found on the ground from the new place): without it "the reserve at its best site" changed nothing, since
  a given route is timed as given. A deadline before the branch's clock says what releasing now gives. A lever is tried
  from the window's start (a plan change, not one made mid-move).
- Figures: `WargameDoctrine.json report.weight.likely` 0.25 and `report.weight.doubtful` 0.75 (E: the books grade
  reports, SO's Handbook Sec 8 p 806 and SD Vol II p 8.819, A-F and 1-6, with no number for any grade; no table of
  probability words is in the library); confirmed keeps 0 by the grade's meaning. The scenario's inputs of those paths
  replace them.
- PAMS8: the Report view (who was seen, the option, the place picked on the map with its error, when seen, how sure,
  the words as sent; orders by dragging an Own unit's handle on the map or picking its new place; planned moves set
  off now; Run the branch), the branch's Board (what it is, Back to the parent, the options before and after, the
  changes, what was worked out again; rows that changed flash), "Try it" on a lever, the decision alarm
  (`wargame.alarmMin`, 30 min: a notice once as a deadline comes within it, the board lists the decisions due and marks
  those passed), Copy for the Aprc says what a branch changed. `run.mjs` 169, with the service 218.
- Real data: a run of 150 and six branches in 2.6 s. In the harness on Example 1: a confirmed report on Sp Attk put
  every run on it (70 of 199 agree; was 4 in 10); a dragged RR made an order branch; on the test plan "Try it" on the
  reserve's best site gave the lever's own 6 min and moved the deadline 33 min later.
- Confirmed by the user 1 Dec 2026: the report weights 0.25 / 0.75 (kept) and the alarm's 30 min default.

### Phase 8: cells, analyst batch, forecast against results

GeoCore: roles from `auth.roles` carried in the request context; `games` (one seeded truth advanced on a game
clock; each side's picture from M7 detections with the delay a report takes); orders, injects, overrules with a
required reason; server-sent events for cells; `batches`; `actuals` and the calibration report.
PAMS8: the Cells view (Blue, Red, White), the after-action table.
Done when: a Blue key can never read the truth or Red's picture (test every address with every role); every
overrule and inject is in the run record with who and why; the calibration report states for each forecast kind
how often the actual fell inside the 8-in-10 range; a proposed change to a spread is written as a proposal for
the user and never applied to a doctrine file by the service.

**Phase 8 as built (1 Dec 2026).** All four acceptance checks pass (GeoCore `api/game_test.go`,
`analyst/analyst_test.go`).
- Roles per address (`api/access.go`): every run records its role (`meta.json` `role`, `game`, `batch`); Blue and
  Red read only the runs they made; a game's truth runs only White and admin (404 to anyone else, as no such run);
  a key with no role acts as a planner; with no keys (loopback) every caller is admin. `GET /whoami`. The test sends
  **every address with every role** and checks a Blue key never reads Red's report, White's reasons, the truth run,
  the truth's option, Red's runs or keys (and a Red key Blue's), with positive checks that White's record holds every
  one of those patterns (so the check can fail).
- `games` (`internal/wargame/game`): the truth is run 1 of a run of two of the scenario as the orders have made it,
  with the game's seed (draws per model stream and by name: an order leaves the En's pace and the conditions as
  drawn). **Changes from this plan:** the truth's En option is the game's, not the tracker's draw (a prior of 0 cannot
  pin the tracker; timespace and the sight models work out every option in every run): given, drawn once from the
  priors with the seed, Red's choice at or before H, or White's ruling. Red orders only the option (moving his units
  otherwise is not modelled, said so). Blue sees the En lead only through the course's sensors (`det.c.*`, detect) and
  Red sees Own units only on the move through its posts (`exp.*`, exposure); static Own posns reach Red only by
  White's report or ruling (said in the picture); only the En's lead is moved. The report delay is White's figure
  per cell (`reportDelayMin`, 0 when not given, said in every picture: no book gives one). A `conditions` inject
  works the truth out again from H (the models read conditions for the whole window). After a restart the truth is
  worked out again on first use.
- Orders, injects, overrules (each inject and overrule needs `why`), clock (forward only; sightings reach a cell as
  `seen` entries in the step), end; the record with who and why and the request as given; per-cell server-sent
  streams numbered by the cell's own entries (no gap shows a hidden entry), White's stream the record.
- `batches` (`internal/wargame/analyst`): every combination (at most 64) of `conditions.*`, `clock.hLocal`,
  `clock.month`, `enOptions.<id>.prior`, `inputs.<path>`, `seed`; each variant validated first; a table of each
  decision's deadline and odds per variant.
- `actuals` (per finding, against its 8-in-10 range, in its unit) and `GET /calibration`: per forecast kind the share
  inside against 0.8, a two-sided binomial test (`calibration.minActuals` 10, `calibration.alpha` 0.05, M, in
  `WargameDoctrine.json`), proposals (widen / narrow / shift later / shift earlier, with what the findings rest on)
  written to `runs_dir/calibration/proposals.json`; the test checks the doctrine files stay byte for byte the same.
- PAMS8: the **Cells** view (`WargameCells.ts`, the board's seventh view): the cell is the service's answer for the
  key; a cell's picture and its orders (Blue: Move unit… and a click, planned moves set off; Red: the option);
  White: a new game from the scenario gathered, the truth or either cell's picture, the clock (+15 min to +2 h, to a
  time), inject and ruling forms (the reason required before sending), End; the after-action table from the record
  with a summary (the option and who set it, when each cell first had the other side, injects and rulings). The map
  layer draws the picture (what was known at the start faded, a sighting with its time). Client `whoami`, `games`,
  `createGame`, `picture`, `record`, `gameOrders`, `gameClock`, `gameInject`, `gameOverrule`, `gameEnd`,
  `followGame` (stream, polling as fallback).
- Tests: GeoCore all pass; `run.mjs` 193, with the service 251 (a game made, the truth, clock, inject, end);
  `doctrine.mjs` 373. Real data (Example 1, the harness): a game made from the board, the truth in about 2 s, a Blue
  order by click worked out again, the clock, an inject, the end and the after-action table.
- Confirmed by the user on 2 Dec 2026 ("Accept all"): `calibration.minActuals` 10 and `alpha` 0.05 (M); no default
  report delay (0 unless White sets one); Red orders the option only, up to H; a `conditions` inject re-plays from H;
  static Own posns reach Red only by White's report or ruling; the truth's En option is the game's, not the tracker's.
- **The Analyst view (2 Dec 2026, the user: "Yes, build it")**: the board's eighth view (`WargameAnalyst.ts`; client
  `startBatch`, `batches`, `batch`, `actuals`, `recordActuals`, `calibration`; pure helpers in `WargameFormat.ts`).
  Batch: the parts as rows, parsed and checked before sending (values it cannot read, a part twice, more than 64,
  ground "odds" without its odds), runs each, followed until every variant ends; a row per variant in words with
  Open (the run on the Board), a column per decision (earliest / latest, minutes apart), what moves each decision
  (mean deadline per value of each part). What happened: the runs that ended, each ranged finding with a box in its
  own unit (H+2:30, a local time, h:mm), nothing sent while a value is wrong. Calibration: the kinds with their
  verdicts, the proposals for the user, Copy the report. **Changes from this plan**: when the month is varied on a
  scenario with a D Day, the board sends the batch without the D Day and with D Day's month (the service refuses a
  month that disagrees with the D Day, and needs a month without one), and says so; an En option's prior is not
  offered (section 15). `run.mjs` 236, with the service 303; no service change.

### Phase 9: the Own attack timed, the En counter-attack (planned 2 Dec 2026, built 3 Dec 2026)

**Why.** Example 7 (an own Bn attack as drawn) was played through on the live service on 2 Dec 2026. The run works and
every view opens, but an attack course carries no Own move (Check my plan's what-if is a defence's: an attack check
returns axes, FUPs, SLs and Objs in `groups`, no `whatIf`) and no En option (Gather takes them from En attack arrows
or the Ground Guide's approaches; an En in defence draws neither). So timespace, exposure, the reserve, the tracker,
the aim and Report / branch say nothing about the attack, and the aim lists "an objective captured by a time" as not
judged ("needs the Own attack's timing"). The findings were the plan check's gates, the light, the weather and the
rations. Every example is also built geometry only, so no example carries an Own move, defences included (part C).

**What it answers** (times from H, the clock's H):
1. When the assault Coys must leave the Assy Area at the latest to cross the SL at H, with the odds (a decision).
2. When they are on each Obj, when it is fought through (taken) and when the last is reorganised (ranges).
3. By night: the attack and its reorganisation end before daylight (IC s68 para 13 b p 334, the rule the plan check's
   H-hour sum and the Aprc's Time Calc already apply), with the odds against the light model's first light.
4. A later phase: H2 from Obj 1 taken, and the gap the En has to react against `attack.phase2.maxGapMin` (IBB p 176 c).
5. The En counter-attack: which depth posn or reserve, when it reaches each Obj (the books' reaction times, then the
   way on the ground), and whether the Obj is reorganised before it arrives.
6. The aim: the Obj captured by the time the Aprc gives (`capturedBy`).

**Contract** (additive; contract stays 1; each with a schema test; GeoCore `docs/wargame.md` updated):
- `Course.attack?: { night: boolean | null; phases: AttackPhase[] }` with `AttackPhase { id; label; units: string[];
  after?: string; assy?: LonLat; fup: LonLat[]; sl: LonLat[]; axis: LonLat[]; obj: LonLat[]; objLabel: string;
  bunkers?: boolean }` (`fup` and `obj` rings or one point; `axis` tail to head). Validation names the path at fault:
  an axis under 2 points, a unit not in the course, an `after` naming no phase, a cycle.
- `EnOption.reaction?: { from: 'H'; echelon: string }`: the option sets off after H by the reaction row for its
  force's echelon. `avenue` becomes optional for an option with `onto` and a `reaction`: the service finds the way
  from its lead's place to `onto` for the lead's mover, as it routes an Own move with no route. An option without
  `reaction` sets off at H, as now.
- `capturedBy {at, byH}` exists; `at` is matched to the phase whose Obj holds it, else the nearest Obj within 1 km (M).
- No new finding shape. New model id `assault`; the clock's Own moves lane carries its legs.

**GeoCore**
- Model `assault` (new; trust strong, book rates and arithmetic on the ground as timespace; needs light, weather,
  timespace). Prepare, per phase: the way Assy → FUP for the units' mover (on foot unless every unit is mounted) on
  the class grid; FUP → SL → Obj along the axis as drawn to the Obj's near edge; the SLOW-GO share and, in mountains,
  the climb of the assault stretch. Figures from `PlanDoctrine.json` with their proof, never copied: `attack.fupMin`
  (IC s66 para 13 f p 312), `attack.assaultMinPer100m` (Understanding Aprc Sec I p 20), `attack.fightOnObjMin.ph1 /
  .ph2` (p 21), `attack.reorgMin` (p 24), `attack.phase2.fupMin`, `attack.phase2.maxGapMin`,
  `terrain.kinds.mountain.uphillCoverMinPer350m` (MW Annex F). The bunkered figures (2 h, 1.5 h) are in
  `fightOnObjMin`'s `src` only: add `ph1Hard` / `ph2Hard` with the same ref (verify.py) before use. The approach
  march at the Own rates timespace uses, by the light.
  Sample: one approach-march quantile per unit per run (as timespace); wet ground and visibility from weather. The
  assault pace, the fighting and the reorganisation are the books' single figures (no spread: choice 3); SLOW-GO, wet
  ground and the climb set their time.
  Evaluate, per run and phase in order: phase 1 crosses the SL at H; a later phase's H2 = the previous Obj taken +
  the move to its FUP + `phase2.fupMin`; on the Obj = SL crossed + the assault; taken = + the fighting; reorganised =
  + `reorgMin` (last phase). The latest leave from the Assy Area to be at the SL by H is solved as timespace's
  `latestRelease` (the light changes the rate). Outcomes `atk.<phase>.leaveH`, `.onObjH`, `.takenH`, `.reorgH`.
  Findings: (a) decision **Leave the Assy Area by** (decideByH at `decide.inTimeAt`, the march's spread as the why);
  (b) measure per phase, on / taken / reorganised with 8-in-10 ranges; (c) by night, **Done before first light** n in
  10 and the hours of dark left; (d) a later phase, H2 and the gap against `maxGapMin`; (e) per counter-attack
  option, **Reorganised before the En C Attk** n in 10 with its arrival range (an option with no way says so).
  State: each leg on the Own moves lane and the assault units' places along their way at the clock time.
- `timespace`: an option with `reaction` sets off at a sampled time from the ladder already in `IpbDoctrine.json
  decisionPoints.reserveLadder` (IDD p 5: Bn 1 h, Bde 2-4 h, Div 4-6 h of the attack); a Coy or less in depth by GSP
  p 83 (35-40 min of the attack; choice 2); Corps (12-16 h of the decision) is not used without a decision time and
  says so. Span draws, the middle in the book run. An option with no avenue is routed from its lead. `Happened` holds
  the En's draw once the clock passes the option's start, not H.
- `aim`: `capturedBy` judged as the share of runs whose Obj at `at` is taken by `byH`; dropped from `notJudgedWords`
  when the course has an attack. The counter-attack is a race, not a fight: whether the Obj holds is not judged (said).
- Tests on the synthetic bundle: hand-worked times on a straight axis (night foot rate, 5 min in the FUP, 3 min a
  100 m, 90 min, 40 min); SLOW-GO on the assault stretch slows it; the leave-by moves earlier by the march's added
  time; two phases chain; a Bde reaction of 2-4 h gives arrivals inside 2 h + the way and 4 h + the way at book
  rates; capturedBy shares; same bytes at 1 and 8 workers; a defence scenario's findings unchanged byte for byte on
  the same seed (nothing built before changes).

**PAMS8**
- Gather (`WargameScenario.ts`): a course whose check is an attack (or, with no check, whose symbols hold an FUP and
  an attack arrow) gets `attack` from the check's `groups` (axis, Obj, FUP, SL, `phase` / `after`). The Assy Area: the
  built role `assy`, else the 2525D Assembly Area behind the FUP within `attack.assyPreferM`. The assault units: a
  Coy arrow's or a built role's Coys, else the two Own units nearest the FUP not in the BOF or the reserve and not
  taken by another phase (two Coys assault: IBB S47 para 17 a p 248), said in Taken as. `night` from the Aprc
  limitations, else the built plan's meta, else not known (the service reads the light at H); `bunkers` from the Aprc.
- En counter options (choice 1): each drawn C Attk arrow (with `reaction`), and each En unit or posn not attacked
  that lies within `attack.counter.fromM` beyond the last Obj from the attack's side, with its echelon and mover;
  priors equal unless given; "C Attk by <unit> from <compass word>".
- Success: the Aprc's `limits.by` (an attack's area captured by, a D-time) to `capturedBy`, `at` the last Obj, `byH`
  from D Day and H; listed as missing when D Day is not set.
- Board: Start counts Attack phases and C Attk options; the battle clock draws the legs; map styles for the legs and
  the C Attk ways; Copy for the Aprc and Send to the Aprc carry the attack findings (Wargame Forecast, as now).
- Examples: re-run `make-examples.mjs`; ex2, ex7 and ex9 carry their attack and counter options (geometry is enough:
  the service reads the ground).
- Agreement (`fixtures.mjs`, ruling 6): `PlanAttack.attackTimes` on the invented grid against the service's book run:
  the leave before H, on the Obj and done, each within 1 min an hour.
- Docs: `23-wargame.md` "The attack", the CLAUDE.md Wargame line.

**Done when:** Example 7 on the real bundle gives a Leave the Assy Area decision with odds, on / taken / reorganised
for every phase, the night finding, a race against at least one C Attk option, and capturedBy judged when the Aprc
gives a time; a C Attk option can be reported and branched; GeoCore passes with no PAMS8 file present; `run.mjs`,
`doctrine.mjs` and `fixtures.mjs` pass; the harness shows no console error; a defence scenario's findings are the
same as before on the same seed.

**Phase 9 as built (3 Dec 2026).** Every "done when" item passes: GeoCore `go test ./internal/wargame/...` with no
PAMS8 file present (the agreement test skips without `WARGAME_PARITY_FIXTURES`); `run.mjs` 297 (370 with the
service), `doctrine.mjs` 603, `fixtures.mjs` with 12 attack cases (worst 0.7 min an hour); the defence examples'
scenarios byte for byte the same; no console error but the GeoCore road service's known 500. ex7 on the real bundle
(H 05:30, by night): on / taken / reorganised per phase, the gap before H2 (1 h 14 min, 0 in 10 within 1 h), done
before first light 0 in 10 (first light H+0:37), the race against the En depth Coy 0 in 10, "captured by 0900"
judged; the depth Coy's C Attk reported confirmed at H+0:30 and branched (299 of 299 weighed runs agree). The Leave
the Assy Area decision (8 in 10) came once a 2525D Assembly Area was drawn behind the FUP; ex7 as drawn has none, so
its leave is a watch that says so. What changed from the plan:
- `capturedBy` comes from the Aprc's `limits.by` read as a D-time with H on D Day; at the deepest Obj. With nested
  Objs (a Pl inside a Coy posn) the Obj whose centre is nearest wins (`capturedPhase`; first built on the outer one).
- The Assy Area: the built role, else a 2525D Assembly Area behind the FUP within `attack.assyFromObjM`'s top (8 km,
  IBB s42 para 1 c p 180; the plan named `assyPreferM`, which PlanDoctrine does not have), else the assault units'
  middle when it lies behind the FUP; else none, said.
- No check, no attack: the fallback of reading an attack from the symbols alone (FUP + arrow) was not built; Gather
  says the plan check is missing.
- The examples' copies add an En reserve behind the Obj where the plan drew none (ex7 a depth Coy, ex9 the Bde
  reserve as a Bn) so each has a counter-attack to race; ex2's priors stay equal.
- A later phase follows one phase (`after` names one); two phases side by side are one Coy each (IBB S47 para 17 a).
- The race: ties (the En arriving the minute the Obj is ready) count as in time; the text says "Reorganised on En A
  Coy before En Depth Coy arrives".
- An Obj taken from an En posn is named "En A Coy", "En Pl 3": ex7's Own Coys have the same names.
- The agreement leaves out two known differences of method: the H-hour sum reads the SLOW-GO share along the whole
  axis (the service from the SL to the Obj's edge) and leaves out the fighting before phase 2 (only phase 1 is
  compared); and one of data: the plan check's night foot rate is 3 km/h (IBB p 18), the wargame's the IPB book's
  3.2 km/h, so the cases set the IPB rates to the plan check's.
- GeoCore: `setFight` split out of `preparePhase`; ranges read "the same to the minute in 8 runs in 10" when both ends
  agree; a label that already says En is not doubled ("En Depth Coy", not "the En's En Depth Coy").
- The board's cite line on a finding row names each book page once.

**Part C (built 3 Dec 2026): the defence examples with their moves.** The examples' checks run geometry only, so no
Check my plan what-if and no Own move. Rebuild the scenarios in the harness with the terrain on (Gather's
`checkCourse`), by a dev-only script that writes `exN.json`; the plan files stay as they are.

**Part C as built.** Deviations from the line above, each for a reason:
- The harness does not write files, so the work is split: the harness script `tools/wargame-test/terrain-checks.browser.ts`
  runs the checks (`PlanBuildTab.checkRecords` on each course's symbols and the En's, what `checkCourse` does, read again
  until no tile is pending and two reads agree) and sends each report to a receiver on 127.0.0.1
  (`terrain-checks.mjs`, a token, localhost origins only, only the defence examples' ids), which keeps it in
  `tools/wargame-test/terrain-checks/<id>.json` with the plan file's sha256 and the bundle's build stamp;
  `make-examples.mjs` builds the scenarios from those, so the examples stay written by one script and a plan changed
  since is said and built geometry only.
- The tab must be at its defaults (En Auto / Auto, Ground Auto, no threat marker, no En front) or the script refuses;
  the placement's id is taken off the symbol ids so a second run gives the same bytes (it did).
- The Div Def plan reads about 370 terrain tiles and the tab keeps 256, so its reads never settled: the script raises
  the tab's tile cache to 1024 while it runs and puts it back after. The tab itself is unchanged.
- With the terrain every course that has moves fails a row (Fields of fire, Moves in time, Approaches covered, AT
  cover, Frontage) and the service stops it, so its moves are never played. Asked, the user chose both ("both 1 and 2,
  option can be changed or can be used both, if applicable"): each defence example is written twice from the same
  plan and moves, `exN.json` gated geometry only (the default: every course plays its moves) and `exN.terrain.json`
  gated by the terrain check; the Start view's Gates chips and `wargame.exampleGates` switch them.
- ex4 (a delay: a withdrawal check has no what-if), ex8 (its two Sup posns name no unit free to move) and ex11 (both
  Sup moves blocked on the ground) carry no moves; the other five carry 18. ex2 / ex7 / ex9 (attacks) are not changed.
- Checks: `run.mjs` 354 (427 with the service), `doctrine.mjs` 603; both variants of ex1 played on the real bundle
  (geometry only: four move deadlines; with the terrain: both courses stopped with their failed rows).

### Phase 10: the withdrawal timed (planned 3 Dec 2026; its choices settled the same day, section 15)

**Settled 3 Dec 2026** (section 15): the follow-up's start is a setting (`wargame.wdrFollowUp`: `firstLight`, the
default; `abandon`; `seen`); the IPB book rates; the Aprc's denial anchors the programme, else last light; and all
three now: the night withdrawal, the day withdrawal and the delay. What the day withdrawal and the delay add is under
"The day withdrawal and the delay" below; where it and the text above differ, it wins.

**Why.** A withdrawal course goes to the service today as a defence: Gather sets the kind from the check's task
(`attack` or else `def`), the plan check's what-if is a defence's (a withdrawal check has none: `checkWithdrawal`
returns `reading: { paths, times, routes, confirm }`, no `whatIf`), and the En options are attacks onto the old posn
from H. So nothing times the move back, the aim lists "clear of a line by a time" as not judged ("needs the
withdrawal's timing"), and the Aprc's Wdr limitations (posn denied until, no rearward move before, all troops clear of
a line by: OoW Vol III p 19 para 17) reach the service only as `delayFor`. The plan check already works the programme
out once, at book figures, with no spread: `PlanWithdrawal.findWithdrawal` gives the programme from last light (IBB s75
para 11 pp 379-380: echelons L+15, control points L+105, depth Coys L+135, rear parties in L+165, denial L+180), the
routes back on foot round NO-GO with their time at the night foot rate, the defiles on them, the passage points of the
intermediate posns and the new posn, and a Before daylight row (the rear parties out at the time of final abandonment,
then the drive to the next posn at 8 km/h blacked out, IPB p 18, against tonight's darkness: OoW Vol III p 44 para 1).
No example is a withdrawal (ex4 is a delay, gated as a defence). (So it stood when planned; see "Phase 10 as built".)

**What it answers** (times from H; the programme on the clock by last light on D Day from the light model):
1. The programme on the clock: each step at its time, the Aprc's essential timings beside it, and a conflict named (a
   rearward move before the no-move-before time or before last light, the denial after first light, the final
   abandonment before the denial).
2. Each group back (the depth Coys and Bn HQ, the forward Coys, the rear parties; in a formation each Bn or Bde and its
   rear party): leave at its step, on foot along its route to its EP (the night foot rate on the ground, SLOW-GO, the
   climb in mountains), embus, drive to its posn (by road where quicker, the night vehicle rate), through the passage
   points of each posn it passes; when it is in, with 8-in-10 ranges. Where two groups' ways share a defile or a
   passage point, the second waits (first come first served, the column's time past a point).
3. Before daylight: the rear parties in before first light n in 10, and the dark left (the night finding of Phase 9).
4. Clear of the line by (`clearOfLineBy`): the last group past the line by the time given, n in 10.
5. The En's follow-up (choices 1 and 2): when it sets off and when it reaches the old FDL, each bridge on the routes
   back, each intermediate posn and the new posn; the race at each (the rear parties past and the bridge blown before
   the En arrives; the intermediate posn's troops through before the En closes): a race, not a fight, as Phase 9's.
6. Time and space (`delayFor` as now, the follow-up's option ending at the new posn): the En at the new posn no sooner
   than the delay given, against the new posn ready (prep from the Aprc: deny + delay − 36 h, OOW1 s8 para 7 p 39).

**Contract** (additive; contract stays 1; each with a schema test; GeoCore `docs/wargame.md` updated):
- `Course.withdrawal?: { night: boolean; steps: WdrStep[]; groups: WdrGroup[]; posns: WdrPosn[]; bl?: LonLat[];
  denyH?: number; noMoveBeforeH?: number }`. `WdrStep { id; label; atMin; ref }`: minutes from last light on D Day
  (the light model's), PlanWithdrawal's `times` with ids (`echelons`, `controlPoints`, `depthWithdraw`, `rearPartyIn`,
  `thinOut`, `denial`, `finalAbandonment`). `WdrGroup { id; label; units: string[]; leave: string (a step id); foot:
  LonLat[] (tail at the posn); ep?: LonLat; to: string (a posn id); mounted?: boolean }`. `WdrPosn { id; label; ring:
  LonLat[]; passage: LonLat[]; contact?: LonLat; held?: string[] }` in order back, the new posn last. `denyH` /
  `noMoveBeforeH`: the Aprc's times as hours from H. Validation names the path at fault: a step id twice, a group
  leaving at no step, a unit not in the course, a posn named by no group, a foot route under 2 points.
- `EnOption.followUp?: { from: 'abandon' | 'seen' | 'firstLight' }`: the option follows the withdrawal: it sets off
  then (choice 1) and the service routes it on from its avenue's end through the intermediate posns to the new posn
  for its lead's mover, as it routes a reacting option.
- `clearOfLineBy {line, byH}` exists; Gather sends it. Kind `wdr` exists. No new finding shape. New model id
  `withdraw`; the clock's Own moves lane carries its legs, the En lane the follow-up.

**GeoCore**
- Model `withdraw` (new; trust strong, book rates and arithmetic on the ground as timespace and assault; needs light,
  weather, timespace, capacity). Prepare, per group: the foot route as drawn, read on the class grid for the dismounted
  mover (SLOW-GO share, NO-GO crossed said, the climb in mountains); the drive EP → posn the least-cost way for its
  mover, by road where quicker at book rates (timespace's rule); the defiles each way crosses (the bridge classes of
  the class layer, a crossing of foot NO-GO water) and the passage points it passes. Figures from `PlanDoctrine.json`
  with their proof, never copied: `withdrawal.programmeMin` (IBB pp 379-380), `withdrawal.thinOutBeforeDenialMin`;
  the rates from `IpbDoctrine.json` as timespace reads them (foot by night, vehicles blacked out 8 km/h, IPB p 18); the
  column time past a point from the capacity model (MoveDoctrine `road.tpp`). An embussing time: searched in IBB s75,
  IC s91-92, MIB pp 223-231 and SO's Hbk Sec 9 before building; none printed: an E figure with `decided` and
  `searched`.
  Sample: one march quantile per group per run (as timespace); wet ground and visibility from weather. The programme's
  minutes are the book's single figures (no spread), anchored as choice 3.
  Evaluate, per run: L = last light on D Day; each step at L + its minutes (or on the denial, choice 3); each group
  leaves at its step, foot leg, embus, drive leg; shared defiles and passage points queue (`Waits`, the queue model's
  rule, Own columns); outcomes `wdr.<group>.leaveH`, `.epH`, `.inH`, `.past.<line>H`, `wdr.lastInH`.
  Findings: (a) measure **The programme on the clock** (the steps with clock times, the Aprc's essential timings, each
  conflict named with the rule: OoW Vol III p 19 para 17, p 13 para 10 c (2), IC s90 para 15 p 478); (b) measure per
  group, **In at** with 8-in-10 ranges and where it waited; (c) **Done before first light** n in 10 and the dark left;
  (d) per follow-up option, **Through before the En** at each bridge and intermediate posn n in 10 with its arrival
  range (a bridge: the last group over it before the En reaches it; "blown after the last troops are over", OOW3 p 55
  paras 2-3, p 64 para 10 b); (e) a decision only where one exists: **Thin out by** when the Aprc gives a clear-by time
  (the latest denial that still clears the line by then, at `decide.inTimeAt`).
  State: each group's legs on the Own moves lane and its place along its way at the clock time; the follow-up's lead
  on the En lane.
- `timespace`: an option with `followUp` sets off at the run's withdrawal time for its `from` (`abandon`: the final
  abandonment; `seen`: the first time the exposure model gives an En observer sight of a withdrawal leg, needs
  `detect.meanTimeMin`, else said and `abandon`; `firstLight`: the next first light after the final abandonment) and
  moves on to the new posn at its book rates (choice 2). `Happened` holds the draw once the clock passes its start.
- `exposure` reads the withdrawal's legs as Own moves (the En posns and drones as observers), so a leg seen is named.
- `aim`: `clearOfLineBy` judged as the share of runs whose last group is past the line by `byH`, on a course with a
  withdrawal; dropped from `notJudgedWords` there. Whether the intermediate posn holds the En is a fight: not judged
  (said).
- Tests on the synthetic bundle: hand-worked times on a straight route (the programme at its minutes from a known last
  light, a 1.5 km walk at the night foot rate, the drive at 8 km/h); SLOW-GO slows the walk; two groups on one bridge
  queue by the column time; the denial anchor moves every step by the same minutes; before first light flips when the
  new posn is moved back; `clearOfLineBy` shares; a follow-up from abandonment reaches the bridge after the last group
  only when the gap allows; same bytes at 1 and 8 workers; defence and attack scenarios' findings the same byte for byte
  on the same seed.

**PAMS8**
- Gather (`WargameScenario.ts`): a course whose check is a night withdrawal (`checkWithdrawal`, or the built plan's
  recipe `bn-wdr-night` / `bde-wdr-night` / `div-wdr-night`) gets kind `wdr` and `withdrawal` from the check's reading:
  `times` to steps (their ids by the programme's keys), the groups by role (Bn: `depth` + `hq` at `depthWithdraw`, each
  forward Coy at `denial` with its route `rtX` and EP `epX`, the rear parties `rpX` at `finalAbandonment` to `epRp`;
  a formation: each Bn or Bde, its rear party, the reserve), the posns (`intPosn`, `intPosn2`, `newMain` with their
  `pp*` and `ct*`), the BL; the units by the built role's unit symbol, else the Own unit inside the posn (said in Taken
  as). A withdrawal drawn by hand with no check: Gather says the plan check is missing (as Phase 9).
- The Aprc's Wdr limitations: `deny` and `noMovBefore` (D-times) to `denyH` / `noMoveBeforeH`; `clearLine` + `clearBy`
  to `clearOfLineBy` with the line drawn on the map whose label is the name given (a phase line, the BL, `clrLine`),
  else listed as missing ("draw the line named"); `delayH` to `delayFor` as now. Each said when D Day or H is not set.
- En options: those read now (his arrows, the Ground Guide's approaches) carry `followUp` on a `wdr` course.
- Board: Start counts the withdrawal's groups and posns; the battle clock draws the legs and the follow-up; map
  styles for the legs, the EPs, the passage points and the race places; Copy for the Aprc and Send to the Aprc carry
  the withdrawal findings (THE WITHDRAWAL in the Aprc text, as THE ATTACK).
- Examples: choice 4. The new ones are doctrinal plans from `PlanSolve` at real places with the En drawn and the Aprc's
  limitations in the example; written by `make-examples.mjs` (geometry and, with the harness, terrain gates as part C).
- Agreement (`fixtures.mjs`, ruling 6): `PlanWithdrawal`'s routes back (`routes[].min`) and its Before daylight end
  time on the invented grid against the service's book run, each within 1 min an hour (the IPB night foot rate set to
  the plan check's, as Phase 9).
- Docs: `23-wargame.md` "The withdrawal", the CLAUDE.md Wargame line.

**Done when:** a Bn withdrawal by night on the real bundle gives the programme on the clock with the Aprc's essential
timings, each group in at with ranges, the defile and passage waits, done before first light n in 10, `clearOfLineBy`
judged when the Aprc gives a line and a time, and a race at each bridge and intermediate posn against at least one
follow-up option; a follow-up option can be reported and branched; GeoCore passes with no PAMS8 file present;
`run.mjs`, `doctrine.mjs` and `fixtures.mjs` pass; the harness shows no console error; the defence and attack
examples' findings are the same as before on the same seed.

**The day withdrawal and the delay** (choice 4: all three now). Neither has a programme: the books leave each posn's
hold to the higher Comd (OOW3 s6 para 6 a p 29; MIB s28 para 13 d p 238: phase lines with a stated time; MIB s27 para 16
p 223 and OOW3 s8 pp 40-43 for the day withdrawal's leap-frog, no times printed). The hold rule (E, `decided` and
`searched` in WargameDoctrine): **a posn is held until the En's lead is within the reach of its own longest direct-fire
weapon** (the ORBAT's planning range for the posn's unit; none: the En at the posn), then the group moves back; a time
stated for the posn (a phase line's DTG, the Aprc's delay) holds it until then instead. No fighting is judged (a fight,
not judged: Phase 6), so the delay gained is the En's march between the posns at the book rates, never more: the plan
check's Time and space row keeps KYE-2019's contested rate beside it.
- Contract: `Course.withdrawal.kind: 'night' | 'day' | 'delay'` (with `night` kept for the light); a group carries
  `hold?: { posn: string; untilH?: number }` in place of `leave` for the day and delay kinds (the posn it holds before
  moving, a stated time when given); `WdrPosn.reachM?` the reach the service is given (else its ORBAT unit's). A delay
  on alternate posns: Gp 1 from DP 1 through DP 2 (held by Gp 2) to DP 3, Gp 2 then back from DP 2 (MIB s28 para 5 b
  p 233; SZB p 15 para 27 b).
- `EnOption.followUp.from` adds `'H'`: the option's own start; for the day withdrawal and the delay the En advances
  through the posns as he comes, routed on to the last posn.
- `withdraw` evaluates the hold kinds per run in order back: the En's lead along the option (timespace's profile) gives
  the time it is within each posn's reach; the group leaves then (or at its stated time), moves by day (foot by day,
  vehicles 16 km/h, IPB p 18; mounted where the group is) through the next posn's passage points; outcomes as above
  plus `wdr.<group>.leftH`. Findings: per posn **Back before the En closes** (the group in, or through the next posn's
  passage points, before the En's lead is within that posn's reach) n in 10 with the margin; the delay gained (the En
  from the first posn's reach to past the last, ranges) against `delayFor`; by day the legs in the En's view (exposure).
- Gather: `bn-wdr-day` (groups: each forward Coy holding its posn, back through `ppA` / `ppB` to `freshA` / `freshB`;
  the depth Coys holding the fresh posns, back through the int posn's `ppI*` to `newMain`) and `bn-delay` (successive:
  the Bn on DP 1, then DP 2, then DP 3; alternate: Gp 1 and Gp 2 as above); a phase line's DTG (`PL DP 2` 1400) to
  `untilH` when H is set. ex4 keeps its course ids and gets `kind: 'delay'` with its withdrawal; a Bn withdrawal by day
  example is added beside the night ones.

**Phase 10 as built (3 Dec 2026).** Every "done when" item passes: GeoCore `go test ./internal/wargame/...` with no
PAMS8 file present (`model/phase10_test.go`, `run/phase10_test.go` the same bytes at 1 and 8 workers,
`contract/withdrawal_test.go`; `model/agree_withdraw_test.go` on the `fixtures.mjs` cases); ex12 on the real bundle
gives the programme on the clock anchored on the Aprc's denial, each group in with ranges, the races at the Int Posn's
passage points and the bridges against both follow-up options, done before first light 10 in 10 and clear of the BL
judged; a follow-up option reported and branched (ex12, the second option confirmed at H+14: 115 of 299 runs agree);
`run.mjs` 414 (487 with the service), `doctrine.mjs` 635; the board in the harness with no new console error; the
defence and attack examples' findings the same on the same seed (only `f-aim-*` placed after `f-break-*` in ex1, ex3
and ex5's geometry files: `aim` now needs `withdraw` and runs one wave later). Deviations, each for a reason:
- **The contract.** `withdrawal.kind` replaces `night` (the kind says it); a posn's `held` became `units`; a group
  carries `via` (the posns it passes through, in order), so the service routes it through their passage points as
  the plan has it. Outcomes are per course: `wdr.<course>.g.<group>.{leaveH, epH, throughH, inH, waitMin, heldH}`,
  `wdr.<course>.en.<option>.{startH, endH, reach.<posn>H, closeH}`, `wdr.<course>.lastInH`.
- **`withdraw` needs** light, weather, timespace and assault (not capacity: the column's time past a point is read from
  `MoveDoctrine road.tpp` directly). The embussing time is WargameDoctrine `withdrawal.embusMin` 10 min (E: IBB s75,
  IC s91-92, MIB pp 223-231, SO's Hbk Sec 9 searched, none printed).
- **`seen` with no En observer** falls back to first light, not to the final abandonment: the setting's default and
  the safer reading (the En learns of it at first light at the latest), said in the finding.
- **More findings** than listed: a race per passage point and per bridge on the ways back (`-race-<option>-pl<k>`) and
  `-view` (the legs in the En's view, from `exposure`'s observers).
- **The line run on** (E, 3 Dec 2026): ex12's BL is drawn across the Bn's front only, and A Coy's drive back by road
  passes beyond its end, so "Never clear" was wrong. A `clearOfLineBy` line is read run on past its ends along its end
  legs, as far as the area's diagonal; the map shows it as drawn.
- **The En's infantry on foot** (E, 3 Dec 2026): in ex14 the En's tracked MIB has no way on over a canal whose bridge
  has no class recorded, so nothing after the approach was timed. Where the lead's vehicles have no way on to a posn,
  the option's first unit on foot goes on on foot from the last place the vehicles reached, at the En's foot rates;
  with none, the follow-up is timed to where it stopped, said.
- **ex4.** Its En was drawn behind the delay posns (the Own side); his units and arrows now come from the front, and
  its terrain checks were made again. Its geometry gates were a defence's (Frontage failed): a withdrawal or delay has
  no check without the ground (`PlanBuildTab._smallReport` reads one only with the terrain), so the geometry files of
  ex4 and ex12-14 carry no gates; their terrain files carry the check's own rows (ex4 17 pass / 3 warn / 3 unchecked,
  ex12 17 / 4, ex13 48 / 10, ex14 14 / 3; no fail).
- **`checkWithdrawal` read as drawn** returned its routes in the plan frame, not world metres; Gather took them for
  the wrong place. Fixed in `PlanWithdrawal.ts`.
- **Examples** (seed 7): ex12 clears its BL at H+5:36 by H+6:30 (the programme 54 min to spare); ex13 at H+10:01
  against H+8:00 on both courses, its denial 2 h 01 min too late (kept: the example shows a timing that does not work);
  ex14 every group back before the En closes, 9-45 min to spare (20 min to 2 h 30 min since the ORBAT fix below); ex4 the En's Recce Sqn from DP 1 to DP 3 in about
  29 min against the 12 h ordered (the march only, as the hold rule says).
- **The ORBAT brief, fixed 3 Dec 2026** (after the Phase 10 commit, while the user was out, on the user's "take
  sensible decisions"; section 15 item 5). GeoCore `data/orbat` counted a unit's own weapons and vehicles when it
  listed either, else its children's. A Mech Inf rifle Coy (and about 34 units in all) lists its vehicles but holds its
  weapons in its Pls, so its brief had no weapon and a posn it held was "held until the En is at it" (ex14). Weapons
  and vehicles now roll up apart (`walkHolding`): the unit's own of each when it lists any, else its children's, never
  counting again what it lists itself; a unit that lists both is as before. Played on every example (seed 7): only ex14
  changes, both its files: its holds at the GL HMG's 1,750 m, A Coy leaves at H+0:08 instead of H+0:28, B Coy's last
  leg back has 1 h 11 min to spare instead of 9 min (every group 20 min to 2 h 30 min). A group holding a posn of its
  own label now "holds its posn", not "A Coy holds A Coy". Tests in `orbat_test.go` (invented data) and
  `TestWdrHoldsItsPosn`.

### Phases 11 to 14: the operations still not timed (the user, 3 Dec 2026)

After Phase 10 the Wargame times a defence, an attack and a withdrawal or delay. The Intelligent Deployment tab builds
more than that. The user, asked which to time next: "lets do it all, one by one, Do one, create a new seesion and do
next. Keep going". Order: **Phase 11** the water crossing and bridgehead, **Phase 12** the advance to contact,
**Phase 13** the covering troops / security zone battle, **Phase 14** an attack read from its symbols alone (no Check
my plan). Each phase is built in its own session, committed in both repositories (not pushed) before the next session
starts (the user's pick, 3 Dec 2026).

### Phase 11: the water crossing and the bridgehead (planned and its choices settled 3 Dec 2026)

**Why.** A crossing built by the Intelligent Deployment tab (`bn-cross-two-up`, `bn3-cross-two-up`,
`bde-cross-two-up`, `bde-cross-four-bn`, `div-bridgehead-two-bde`) is read by Gather as no attack at all: its Check
my plan is `task: 'crossing'` with no `groups`, so `readAttack` returns nothing, and an attack course over the water
would in any case walk the assault Coys across it at the assault's pace, and march a later phase's Coys from the home
bank across water the going grid calls NO-GO. The plan check has its Annex Q timeline (boats, rafts, bridge, tanks,
lanes) for one light chosen by a chip, with the engineers starting at H, and nothing races it against the En.

**What it answers** (times from H; H is the first wave entering the water, IBB S46 para 25 p 240):
1. When each phase's units are across (the boats' waves), on the Obj, taken and reorganised (Phase 9 as built, with
   the water leg in place of the assault's pace over the gap).
2. When the engineers start (the break-in taken: the user's ruling below), when the rafts are ready (the RRs and
   jeeps across), when the bridge is open, when the first tank and a tank Sqn are across, when the vehicle lanes
   through the En minefield are open.
3. The bridge by the time the lanes are needed (IBB Fig 21: after 3-3½ h), with the odds.
4. Against each En counter-attack: the RRs, the first tank and a tank Sqn across before the En reaches the Obj
   (IC s71 para 17 p 365: AT weapons across as early as possible), with the odds and the margin.
5. The bridge open and the tanks across before first light (OoW Vol II s14 p 52: the bridgehead and the induction in
   one night; IBB S47 paras 14-15 p 247: some daylight is used at the start or the end), with the odds.
6. How long the bridge site works under the En's observation: the far-bank ground that sees it (the plan check's
   observers) until the Obj holding it is taken; ground beyond the bridgehead sees it throughout.
7. The aim: the bridgehead captured by the Aprc's time (`capturedBy`, Phase 9, at the deepest Obj).

**Choices, settled by the user on 3 Dec 2026** (asked the same day; build to them):
1. **When the engineers start the bridge and the rafts: once the break-in is taken** (every phase that goes in at H
   has taken its Obj: the crossing places are then clear of the En's aimed small-arms fire, IBB S46 para 24 b p 240;
   IBB Fig 21 "Engrs would start works as soon as possible after H hr"). Check my plan starts them at H: the finding
   says so. The vehicle lanes through the En minefield in front of the obstacle are begun at H, as the plan check has
   them (the minefield is on the home side, IBB S47 para 6).
2. **The light column: the service works out the moon.** Annex Q gives each time by day, moonlight and dark night.
   The light model adds the moon (a low-precision lunar position after Meeus, from D Day, the place and the UTC
   offset): at night the column is moonlight while the moon is up and at least half lit (`light.moonlitFrac` 0.5,
   E: no book gives a threshold), else dark; by day, day. Without a D Day every night hour is dark night (IC s70
   para 3 d p 355: the operation is in darkness; PlanDoctrine `crossing.light` "dark"). Work that runs from one
   column into another goes on pro rata (each minute does 1 / the column's time of the work; E).
3. **Commits**: each phase committed in both repositories before the next session starts (above).

**Contract** (additive; contract stays 1; a schema test; GeoCore `docs/wargame.md` updated):
- `Attack.crossing?: Crossing` with `Crossing { obstacle: { line: LonLat[]; widthM?: number; widthFrom?: string;
  label?: string }; places?: LonLat[]; bridges?: LonLat[]; holder?: 'infDiv' | 'armdDiv' | 'corps';
  minefield?: { depthM: number }; observers?: LonLat[]; bh?: LonLat[] }`. `widthFrom` says where the width came from
  ("map", "type", "recce", "input"); `holder` whose bridging (Annex Q para 1; default by the plan: a Div bridgehead the
  armoured division's, else the infantry division's). Validation names the path at fault: a line under 2 points, a
  width not above 0, a holder not in the list, a minefield depth not above 0.
- New model id `crossing`. Outcomes `x.<course>.{engH, raftH, bridgeH, tank1H, tanksH, lanesH}` and per phase
  `atk.<course>.<phase>.acrossH`. No new finding shape.

**GeoCore**
- `assault` (version 2): a course whose attack has a crossing reads the boat figures (PlanDoctrine `crossing.boat.*`,
  `boatsPerBn`, `coyMen`, `bnHqMen`, `boat.perDiv`): the round trip 10 min per 30 m of gap (Annex Q para 3 p 467),
  22 boats a leading Bn of 12 men (48 a division), a Coy 130, a Bn 4 Coys and its HQ of 60 (the ORBAT's all-ranks
  strength when the unit gives one). The phases' units are lifted in phase order, every unit of a phase in the same
  waves; a unit is across half a round trip after its wave sets off. A phase whose axis crosses the obstacle goes over
  by boat: its assault stretch starts where the axis is half the width past the line (the water is not read as
  NO-GO), and its time to the far bank is its wave's. A later phase whose units start on the home side marches from
  its landing place (the crossing place nearest its way, else the axis's crossing) once across:
  arrive = max(the Obj before taken, across + the march). A defence, an attack and a withdrawal without a crossing:
  the same findings, byte for byte, on the same seed.
- `light`: the moon (`MoonAt(h)`: altitude and lit share), read by `crossing`; the light's own findings and state
  unchanged.
- `crossing` (new; trust strong; needs light, weather, timespace, assault): the engineers start when every phase at
  H has taken its Obj (per run, from assault's outcomes); the 3 Pontoon OBM raft (RRs, jeeps; Annex Q para 3) is
  ready after its build, the M2 bridge (Cl 9) for the span of the gap and `bridges.seatsM` after the time of the set
  that spans it (paras 1-2), longer than the division holds (84 m) said as Corps bridging; tanks over the Cl 50 bridge
  when the holder holds its span, else by the Class 50 OBM raft (the first tank half a trip after the build, a Sqn of
  `sqnTanks` one tank a trip); the lanes through the En minefield (`crossing.minefield`) at Annex Q para 4 (hours by
  the light for the first 108 m, 100 min each further 108 m) from H; each by the column of the light at each moment,
  pro rata. Findings: **Across** (waves, the book run), **Engineers start**, **Rafts ready**, **Bridge open**,
  **Tanks across** (8-in-10 ranges), **Bridge by H+3½** (IBB Fig 21, n in 10), per C Attk option **RRs / first tank
  / tank Sqn across before the En C Attk** (n in 10 with the margin against the option's arrival at the Obj it goes
  onto), **Bridge and tanks across before first light** (n in 10), **Bridge site under observation** (from H to the
  Obj holding each observer taken; beyond the bridgehead throughout). State: the waves, the work, the raft, the
  bridge and the tanks on the Own moves lane.
- Tests on the synthetic bundle: a straight canal, hand-worked waves (2 Coys in one wave, C Coy in the second), the
  water leg in place of the pace, the engineers starting at Obj 1 taken, a bridge time across dark into moonlight pro
  rata, the Cl 50 raft for an infantry division, the lanes, the race and first-light tests, the moon against a known
  date (full moon up at midnight, new moon down), same bytes at 1 and 8 workers, every Phase 9 and 10 test unchanged.

**PAMS8**
- Gather (`WargameScenario.ts`, `readCrossing`): a course whose check is `task: 'crossing'` (else whose built recipe
  is a crossing) gets an `attack` from its built roles: each axis (`axA`, `axB`, `axC`, `ax1`-`ax3`) with its unit by
  role (`aCoy`, `bCoy`, `cCoy`, `bn1`-`bn3`, `bde1`, `bde2`), its Obj (`obj1`-`obj3` nearest its head; a division's
  PL 1 box, `ph1a` / `ph1b`, closed), its FUP (the FUP nearest its tail), the SL (`sl`, the water line), its Assy
  (the Assy Area nearest the unit); a later phase follows the phase whose Obj is nearest its tail. `crossing` from the
  check's reading (`crossing.obstacle.line` and `widthM`, places, bridges, observers outside or inside, BH) and the
  En minefield role (`enMf`, its depth across the obstacle); with no reading the SL stands for the obstacle and the
  width is `crossing.widthM` from `wargame.inputs`, else listed as missing. Light: no plan chip is sent (the service
  reads the moon). The C Attk options and `capturedBy` as Phase 9.
- Board: Start counts the crossing (width, places, bridges); the battle clock carries the waves and the engineers'
  work; map styles for the crossing places, the bridge sites and the observers; Copy for the Aprc and Send to the Aprc
  carry THE CROSSING.
- Examples: a Bn crossing and a Bde crossing at a real canal, each with the En on the far bank and his reserve
  behind; terrain-checked in the harness (part C's script) so the check's reading carries the width.
- Agreement (`fixtures.mjs`): Annex Q's arithmetic as PlanCrossing does it (waves, the raft, the bridge set and its
  time, the Cl 50 raft) against the service's book run for the same width and column.
- Docs: `23-wargame.md` "The crossing", the CLAUDE.md Wargame line, GeoCore `docs/wargame.md`.

**Done when:** the Bn crossing example on the real bundle gives the waves, the water leg, the engineers' start at
Obj 1 taken, the raft, the bridge and the tanks with their column, the race against at least one C Attk option and
the first-light test; GeoCore passes with no PAMS8 file present; `run.mjs`, `doctrine.mjs` and `fixtures.mjs` pass;
the harness shows no console error; every earlier example's findings are the same on the same seed.

**Phase 11 as built (3 Dec 2026).** Built as planned; done when met: ex15 (Bn, UBDC, dark night) gives 22 boats in
waves, the water leg, the engineers once OBJ 1 is taken (H+1:37), the raft (H+2:07), the M2 195 m set for the 150 m gap
at the bridge site (H+7:04), the tanks by the Cl 50 raft (first H+4:14, a Sqn H+21:07), the race against the En AFV Sqn
and the first-light test; ex16 (Bde, moonlight, two courses) the bridge by moonlight and the lanes through a 966 m
minefield (H+18:20). GeoCore `go test ./internal/wargame/...` passes on the synthetic bundle alone; `run.mjs` 451 (529
with the service), `doctrine.mjs` 658, `fixtures.mjs` 8 crossings; the harness board with ex15 shows its findings with
no console error but the offline Road Network service's; every earlier example (25 files) gives the same findings,
byte for byte, on GeoCore's last commit and on this build (seed 7, one run). What changed from the plan:
1. **The gap at the bridge site** is its own figure (`obstacle.bridgeWidthM`; `PlanCrossing` returns each bridge's
   `widthM`): the check moves the bridge to the narrowest, firmest place within 400 m, which can be wider or narrower
   than where the boats cross (ex15: 31 m at the crossing, 150 m at the bridge site).
2. **The landing walks out past the bund** (`landingOn`, M, within 400 m): the class grid draws the water and its bund
   wider than the width read, so the first landing point lay inside them and a later phase's march went round by a
   bridge (C Coy 4.2 km); now the first cell the mover can stand on. Unchanged on dry ground (test).
3. **`MovementGuideWater.chainLine`** folded a canal onto itself (the probe hands out fresh wrappers each call); lines
   are told apart by their points now. The water card and the crossing plans are otherwise unchanged (`water.mjs`,
   `crossing.mjs` pass).
4. **H on the water**: `make-examples.mjs` places a crossing plan on its `xTgt` role (`pivotRole`), not the Bn HQ
   (which put H 800 m off the canal and the check found no water). ex15 has one C Attk option (priors `[1]`).
5. **The lanes' next Pl** is `WargameDoctrine crossing.nextPlMin` (100 min, R, IBB Annex Q para 4 b-c p 468), read by
   the service; the plan check keeps its own 100.
6. **The agreement** (`agree_cross_test.go`) compares the boats and the engineers' work begun at H in each light
   (`workTimes`, `lanesDone`: the one place the model works them) with the plan check's on 8 synthetic crossings
   (24-135 m, with and without a minefield, day / moonlight / dark night): 0.000 min apart. The model's start at the
   break-in and its pro rata light are its rulings on top, tested in `phase11_test.go`.
7. Findings name each Obj once and count the observers per Obj taken.

### Phase 12: the advance to contact (planned and its choices settled 3 Dec 2026)

**Why.** An advance built by the Intelligent Deployment tab (`bde-advance-armd` the Armd Bde of OoW Vol II Fig 2,
`bn-advance-one-up` a Bn as the Adv Gd, `div-advance-inf` an Inf Div on one axis, `div-advance-two-bde` an Armd Div on
two axes) is read by Gather as gates only: its Check my plan is `task: 'advance'` with rows and no groups, so no course
gets a move, nothing is timed and nothing meets the En. The plan check has its own march (`PlanAdvance.advanceMarch`:
the Move Planner's road engine on the axis as if it were a good road, columns with tanks at 25 / 20 km/h, the road
rules' halts, from the tab's H chip and today's light), the bounds on the water ahead, the report lines on the lateral
roads, the halting areas and the water crossed with its bridge classes; nothing races it against the En or the light.

**What it answers** (times from H; H is the Van Gd's head at the SP, as the plan check counts it; every echelon moves
at H from where the plan lays it):
1. **The march**: each echelon's head (the C Tps, the Van Gd, the Main Gd, the Main Body; a Bn's vanguard, tanks, Bn HQ,
   mortars and main guard; an Inf Div's mobile troops, leading Pl, Van Gd, Main Gd and Div Tac; each Bde of a Div's two
   axes with its C Tps and Regt groups, and the follow-up Bde) at each bound, each report line and the end of the axis,
   with 8-in-10 ranges; the road rules' halts on the way.
2. **Contact**: when and where the leading troops (the C Tps, else the Van Gd) first come within the En's reach: an En
   unit or posn on the map (the reach of its longest direct-fire weapon in the ORBAT, as Phase 10's hold rule reads an
   Own posn's; none known: at the posn itself, said), or the lead of an En option moving along his approach (a meeting
   engagement); then when the Van Gd is there. A race, not a fight: what happens at contact is not judged.
3. **The rear elements up**: the Main Gd's and the Main Body's heads at the edge of the En's reach after contact (IC
   s61 para 7 p 261: when the forward elements meet the En the rear elements close in, still out of the En's direct
   fire), with the time after contact.
4. **The water crossed**: each water feature on the axis (read by the service from the bundle's class grid, as the plan
   check's Crossings row reads it), when the C Tps are at it (the mobile troops seize the bridges and defiles ahead, OoW
   Vol II s4 para 2) and when the Van Gd is, so how long the C Tps hold it alone; a bridge that stops the tanks
   (below Cl 50, or its class not recorded: Phase 4's strict table) holds the tracked echelons there, and the finding
   asks for its class (Bridges to confirm, as data gap 4).
5. **By day**: the leading troops at the last bound before last light (by night, before first light), n in 10 (the plan
   check warns when a serial runs on past the light).

**Choices, settled by the user on 3 Dec 2026: the proposed one in each of 1 to 3** (asked the same day; build to them):
1. **The rate along the axis.** Proposed: **the ground, stretch by stretch**: on a road stretch the column's road speed
   (MoveDoctrine `road.speeds`, SO's Hbk p 901: with tanks 25 / 20 km/h), across country the IPB book's rates for the
   echelon's mover over the going (GO, SLOW-GO; NO-GO stops it), wet ground and the light, as every move in the wargame
   (the 30 Nov ruling: the service reads the ground); the road rules' halts as the plan check has them; the plan
   check's road march kept beside it in the finding. Else: **as the plan check**: the whole axis at the good road's
   speed for columns with tanks, only the light changing it (the tab's March row to the minute).
2. **Contact.** Proposed: **the En units and posns on the map and the En options moving toward the advance** (a meeting
   engagement: the two leads within the reach of the En lead's weapons, else within `advance.meetM`, M). Else: the En
   units and posns only (an option's force taken where it is drawn), or no contact (the advance timed to its last bound).
3. **At a bound.** Proposed: **the leading troops go on**: the bounds and report lines are times on the way (IC s58
   paras 4-6 pp 242-243 print no time for securing a bound), a halt at each bound only as the user's input
   (`wargame.inputs` `advance.boundHaltMin`, as the 30 Nov ruling made the mean time to detect an input), the echelons
   behind halting with the leading troops so the column keeps its gaps. Else: the Van Gd halts at each bound until the
   Main Gd's head is at the bound behind (moving by bounds), with no figure.

**Contract** (additive; contract stays 1; a schema test; GeoCore `docs/wargame.md` updated):
- `Course.advance?: Advance` with `Advance { axes: AdvanceAxis[] }`, `AdvanceAxis { id; label?; line: LonLat[] (tail to
  head, the route as drawn); sp: LonLat; echelons: AdvanceEchelon[] (front first); lines?: AdvanceLine[] }`,
  `AdvanceEchelon { id; label; role?; units: string[]; at: LonLat (its head at H) }`, `AdvanceLine { id; label; kind:
  'bound' | 'rl'; line: LonLat[] }`. The scenario's kind `adv` (already in contract 1). Validation names the path at
  fault: an axis line under 2 points, no echelon, an echelon with no unit or a unit not in the course, a line under 2
  points, a kind not in the list, two axes with one id.
- New model id `advance`. Outcomes `adv.<course>.<axis>.<echelon>.<line>H`, `.endH`; `adv.<course>.<axis>.{contactH,
  contactAlongM, vanH, upH.<echelon>}`; per crossing `adv.<course>.<axis>.x<k>.{ctpsH, vanH}`. No new finding shape.

**GeoCore**
- `advance` (new; trust strong; needs light, weather, timespace): each axis read under its line (`move.ReadWay`, the
  going for each echelon's mover; road stretches at `road.speeds` by the road's state, `allTypes` for a tracked mover,
  else `exclTanks`); each echelon starts at H where its `at` projects onto the line; the bounds and report lines where
  they cross it (else the nearest point); the halts after each `road.halts.short.runMin` of running (every
  `long.every`-th long), a bound halt when the input is given. One draw per echelon per run (ruling 8), wet from the
  weather. Contact by stepping the clock a minute at a time over the leading echelon's profile against each En unit not
  in an option's force (its reach) and each option's lead along his avenue (timespace's profile; his lead's reach else
  `advance.meetM`). The water on the axis from the class grid (rules.json kind `water` / `crossing`), joined across gaps
  of 60 m as the plan check joins them. Findings: **The march on the axis** (`f-adv-<c>-<axis>`, measure: the leading
  echelon at each line, the others beside it, the plan check's road march for comparison), **Contact**
  (`f-adv-<c>-<axis>-contact`, measure, the place named by the En met), **Rear elements up** (`-up`), **The water
  crossed** (`-x`, with the asks), **Before last light** (`-light`, n in 10); `f-adv-<c>` (a watch) when the advance
  cannot be timed. State: each echelon's leg on the Own moves lane, the contact on the En lane.
- `Window` takes in the axes and the lines.
- Tests on the synthetic bundle: hand-worked times on a straight axis (GO, a road stretch, SLOW-GO), the halt after
  110 min, contact with an En posn at its reach and with a moving option head-on and across the axis, the rear elements
  up, a crossing held alone by the C Tps, a bridge of unrecorded class holding the tracks, before last light, the bound
  halt input; the same bytes at 1 and 8 workers; every Phase 9-11 test unchanged.

**PAMS8**
- Gather (`WargameScenario.ts`, `readAdvance`): a course whose built recipe is an advance (`-advance-` in the id) gets
  `advance` from its symbols' roles: each axis (`axis`, `axisL`, `axisR`: its CTRL_PTS, turned so the head is the end
  toward the C Tps), the SP, the echelons (the course's units by role, each on the axis nearest it within 2 km, in order
  along it, front first; the flank guards 15-20 km out are not timed: their routes are not drawn, said), the bounds
  `bd1`-`bd4` and report lines `rl1`-`rl4` (bounds and report lines of a Div's two axes: none, as the plan check says).
  The scenario's kind `adv`. Start counts *Advance axes* and *Echelons*. No advance is read from symbols alone (Phase 14
  reads an attack from symbols alone; an advance drawn by hand is said).
- Board: the battle clock's Own lane carries each echelon's march, the En lane the contact; map styles `adv-axis`,
  `adv-line`, `adv-contact`, `adv-x`; Copy for the Aprc and Send to the Aprc carry THE ADVANCE as its own heading.
- Examples: an Armd Bde advance to contact (ex17) and a Bn Adv Gd (ex18) at real places, each with an En posn ahead
  and an En option moving toward it; terrain-checked in the harness (part C's script, which then reads the advances).
- Agreement (`fixtures.mjs`): the plan check's march (`advanceMarch`'s serial through `MoveRoad.simulate`, by day,
  by night and across last light) against the service's march on an axis that is all road at the same speeds: the
  head at each point within 1 min an hour.
- Docs: `23-wargame.md` "Phase 12", the CLAUDE.md Wargame line, GeoCore `docs/wargame.md`.

**Done when:** the Armd Bde example on the real bundle gives each echelon at each bound, the contact with the En posn
and the meeting with the moving option, the rear elements up, the water crossed and the light test; GeoCore passes
with no PAMS8 file present; `run.mjs`, `doctrine.mjs`, `fixtures.mjs` and `advance.mjs` pass; the harness shows no
console error but the offline Road Network service's; every earlier example (29 files) gives the same findings, byte
for byte, on the same seed.

**Phase 12 as built (3 Dec 2026).** Built as planned, to the user's three choices; done when met: ex17 (Armd Bde, Kasur
toward Khem Karan) gives each echelon on the axis, the C Tps within reach of the En Coy posn beyond the canal 9.0 km past
the SP at H+0:06 with the Van Gd there at H+0:27, the Main Gd and Main Body up at H+0:37 and H+0:40, the canal's bridge of
unrecorded class holding the tracked column with its class asked, and the light test; ex18 (Bn Adv Gd, Pasrur toward
Chawinda) the report lines at H+0:01 to H+0:15 and contact with the En Pl at H+0:08. In both the C Tps or the tanks meet
the posn before the En armour moving up, so the meeting engagement is played by GeoCore's tests, not by an example.
GeoCore `go test ./internal/wargame/...` passes on the synthetic bundle alone; `run.mjs` 501 (587 with the service),
`doctrine.mjs` 705, `fixtures.mjs` 10 advances (worst 0.11 min an hour against `TestAgreementAdvance`), `advance.mjs` 60;
the harness board with ex17 shows its findings with no console error but the offline Road Network service's; every
earlier example (29 files) gives the same findings, byte for byte, on GeoCore's last commit and on this build (seed 7,
one run). What changed from the plan:
1. **The examples are fitted on the ground as the tab fits them.** Laid straight from the recipe, the axes crossed water
   with no bridge and held every echelon. `make-examples.mjs` writes a fit request per advance, the harness
   (`terrain-checks.browser.ts` `fitAdvances`) fits it with the tab's `_fitOne` (the axis routed for tracks, bounds on
   the water ahead, report lines on the lateral roads) and posts it to the receiver's `/fits`; `make-examples.mjs`
   places the fitted items in the tab's frame (`placerMerc`, Web Mercator round the anchor as `PlanFit.toWorld`).
2. **En posns hold their ground** (Gather `wayForce`): every En unit went into the options' moving force, so a posn was
   never met where it stood. On an advance a unit read with an outline is left out of it, unless no other En unit is
   left to move (said).
3. **A foe whose reach is not known** is met within `advance.meetM` (2000 m, E), as a moving lead of unknown reach is;
   the plan had "at the posn itself", which never reached a point foe.
4. **The road halts cite their book.** `MoveDoctrine road.halts` was R with no page, so the service's doctrine check
   refused it and the columns marched without halts: it now carries SD Vol II p 14.1402 (checked by `verify.py`, PDF p
   722) and the long halt its source (the old Mov Plan code). Only the advance reads them; the Move Planner reads the
   values, which are unchanged (`moveplan-test` 70).
5. **No advance is read from symbols alone, and nothing says so**: an advance drawn by hand (no built recipe) is simply
   not read (the plan had it said).
6. **Bounds** are unchecked in both examples' terrain checks: the fitted axes meet no water ahead of the leading troops
   where the tab lays bounds. `PlanAdvance.advanceSerial` is exported for the agreement (the March row's serial,
   unchanged).
7. **The run-on ends at the nearest En on the axis's line** (3 Dec 2026, after ex17 was played on the board; PAMS8 and
   GeoCore debc5c78): run on 2 km past the farthest En, ex17's axis crossed two canals beyond the En Coy posn (14.6 and
   20.1 km past the SP) that no echelon reaches, and the water finding listed them as holding the column. Gather ends
   the run-on at the nearest En within 2 km of the line (a posn's near edge), 2 km past the farthest only when none is
   that near, 10 km with none. The permanent water 10.4 km past the SP stays (between the axis's head and the posn);
   contact, the march and the rear elements up are unchanged; ex18 is not run on and is unchanged. The water finding's
   8 in 10 prints one figure when both ends round to the same minute ("22 min", was "22-22 min").
8. **The light finding says why** (3 Dec 2026, ex17 on the board; PAMS8 docs and GeoCore): "does not reach the end of
   Axis at book rates: not before last light ... Before last light in 0 in 10 runs" read as if the C Tps were slow; they
   are held at the canal. The finding now names the crossing that holds the leading troops (else the book rates), gives
   the contact's time against the light, and puts the runs' share in words (in no run / in every run / n runs in 10,
   GeoCore `lightOddsWords`). No other finding changes.
9. **Contact comes first; one figure; no blank rate** (3 Dec 2026, ex18 on the board): when contact comes short of the
   end of the axis (or the last bound) the light finding races the contact, the leading troops not timed on through the
   En (ex18's Tks had been timed to the end at H+0:17 through the En Pl met at H+0:08). An 8-in-10 range whose ends print
   alike is one figure in every finding and on the board (GeoCore `spanWords` / `betweenWords`, PAMS8
   `WargameFormat.spanText`); the losses finding names no rate when no unit is counted (was "(LSF p 50:  a day)").
   `run.mjs` 555 (656 with the service, after Phase 13).

### Phase 13: the covering troops (C Tps) / security zone battle timed (planned 3 Dec 2026)

**Why.** The Intelligent Deployment tab builds the C Tps battle at BG level (`bg-ctps-two-up`, `-three-up`, `-narrow`:
SZB p 17 para 28 b options 1-3) and at Cbt Gp level (`cbtgp-ctps-opt1` / `-opt2` / `-opt3`: pp 16-17 para 28 a), and a
Div defence lays its SZ in front of the FDL by the ground (`PlanSz`: the C Tps per forward Bde, in the desert DLs to a
BHOL; `div-def-two-up`, `div-def-three-axes`). Gather reads every one of them as a defence (the recipes' task is
`defence`): the CATs are "posns" the En attacks from H, the DLs, the mask posn, the fall-back routes, the BHOL and its
passage points are not read, and nothing times the fall back. The plan check's own Delay row (`PlanCtps.ctpsRows`)
counts DLs x 3 h / 6 h (SZB p 19 para 31) against the delay ordered, with no ground, no En and no light.

**What it answers** (times from H; H is the En's lead at the start of his approach, as for a delay):
1. **The mask posn**: the tk tp ambushes the En's leading Sqn gp and joins the CAT on DL 1 (SZB p 19 para 32 c): back
   before the En is within DL 1's reach, n in 10, with the margin.
2. **Each DL**: contact (the En's lead within the CATs' reach), held until it falls back (choice 1), each CAT back along
   its fall-back route to the next DL (by day, mounted, the IPB rates on the ground, SZB pp 20-21 para 32 l: the route's
   going and cover named) before the En's lead is within the next DL's reach, n in 10, with the margin; alternate DLs
   (the narrow option, two BGs of a Cbt Gp) leap-frog as Phase 10's alternate delay.
3. **The killing grounds**: the time the En's lead spends in each KG under the posns ahead and astride (the `fires`
   model's killing-area time, SZB p 13 para 25 e).
4. **The BHOL and the passage**: the last CAT through the passage points to the RV before the En's lead is within the
   reach of the BHOL (the holding unit's screens, SZB pp 21-22 para 35, Fig 4), n in 10; two CATs at one passage point
   queue (Phase 10's rule).
5. **The delay gained**: the En's lead from DL 1 to the BHOL, ranges, against the delay ordered (the Aprc's Limitations,
   `delayFor`; SZB p 26 para 41 f "delay the en for 48 hrs ..."), and the main defence's time to get ready.
6. **Losses** (choice 3).

**Choices, settled by the user on 3 Dec 2026** (build to them; do not reopen):
1. **How long a DL holds: a setting with all three rules, the book's turn the default** (user: "Default is 1, add all
   others in options. Make the description in options clear and crisp"). Setting `wargame.szHold`, offered in the
   board's Start view and the Ctrl+K widget with one short line each:
   - `turn` (default) **Book's turn: a DL holds 3 h from contact.** The time the En's shallow manoeuvre takes to turn
     it (SZB p 19 para 31 a; the CATs fall back when outflanked by his follow-up Regt gp, p 20 para 32 f); the deep
     manoeuvre's 6 h (para 31 b) given beside as the most a DL can give; the En's lead is held at the DL's reach
     meanwhile (his frontal pressure, pp 7-8 para 15).
   - `outflank` **Outflanking routed: a DL holds until the En gets round it.** His follow-up force is routed from his
     lead at contact round the DL's nearer open end, outside the CATs' reach, on the class grid at his mover's rates, to
     the shallow manoeuvre's depth behind the DL (10-15 km, SZB p 19 para 31 a); the DL falls back when it arrives (E:
     the force, the flank and the depth are the service's reading, said in the finding).
   - `reach` **March only: a DL holds until the En is within its reach.** Phase 10's hold rule; the delay is his march
     between the DLs (ex4 gave 29 min against 12 h).
   Under every rule a time stated for a DL (a phase line's DTG, the Aprc) overrides.
2. **What is read as a C Tps battle: the C Tps plans and a Div defence's SZ.** The six BG / Cbt Gp recipes as their own
   course (kind `delay`), and a Div defence's C Tps on its DLs to the BHOL (desert) or its screen ahead of the FDL
   (plains), the En reaching the FDL later by the delay they gain.
3. **Losses: own losses only.** The C Tps' losses over the hours each CAT is in contact at the attrition stand-in's
   rates (LSF p 50, the owner's ruling of 1 Dec 2026) against "while remaining a viable force" (the breakpoint's 30 %,
   TC 3-09.81 p 3-22; SZB p 4 para 8); the % of casualties inflicted on the En is a fight, not judged (data gap 3).

**Contract** (additive; contract stays 1; schema tests; GeoCore `docs/wargame.md`):
- `WdrHold.rule?: 'reach' | 'turn' | 'outflank'` (absent = `reach`, Phase 10 unchanged; Gather sends the setting
  for a C Tps group); `turnH` from WargameDoctrine `sz.turnH.shallow` 3 / `.deep` 6 and `sz.shallowDepthM` 10-15 km
  (SZB p 19 para 31, R).
- `WdrPosn.line?: LonLat[]`: a DL or the BHOL as a line; a group taking post on it takes the point where its route
  meets it (else its nearest point).
- `WdrGroup.role?: 'mask' | 'cat' | 'ctps'`; `Withdrawal.technique?: 'successive' | 'alternate'`; `Withdrawal.sz?:
  { bhol: string (a posn id); kgs?: string[] (killing areas by id) }`.
- A defence course may carry `withdrawal` (kind `delay`) for its C Tps (choice 2): its En options are held at each DL
  as the C Tps course's are, then go on to the FDL.
- Outcomes as Phase 10's, plus `wdr.<course>.dl.<posn>.{contactH, fallH, turnedH}`, `wdr.<course>.gainedH`.

**GeoCore**
- `withdraw` (Phase 10's model): the `turn` and `outflank` holds; the En option's lead held at each held DL's reach
  until it falls back (only under those two, so every Phase 10 test and example stays the same byte for byte); DL
  lines; the mask
  posn's race; BHOL passage; findings **Mask posn back** (`f-wdr-<c>-mask`), **DL n: held, fell back, back before
  the En** (`-dl<k>`), **Through the BHOL** (`-bhol`), **Delay gained** (`-gained`, against `delayFor`).
- `fires`: the C Tps' KGs as killing areas (time of the En's lead in each). `attrition` (choice 3): own losses over the
  contact windows.
- Tests on the synthetic bundle: hand-worked holds (3 h from contact), a fall-back route at the day rate, the mask posn
  just in time and just late, alternate DLs, two CATs queuing at one passage point, the delay gained against
  `delayFor`, a stated DL time overriding, each of the three hold rules on one scenario; the same bytes at 1 and 8
  workers; every Phase 9-12 test unchanged.

**PAMS8**
- Gather (`readCtps` beside `readWithdrawal`): a course whose recipe is `bg-ctps-*` / `cbtgp-ctps-*` gets kind `delay`
  and a withdrawal: posns DL 1 (round the forward CATs), DL 2, DL 3 (lines), the BHOL (line, its `pp*`, the `rv`);
  groups the forward CATs (or BGs) holding DL 1 back along `rtA` / `rtB` to DL 2 and on, the depth / reserve CAT, the
  mask tp (`mask`) holding its point to DL 1; KGs (`kg*`) to the fires model; units by role, else the Own unit inside.
  A Div defence (choice 2): its `ctps` points, `dl` lines and `bhol` as the C Tps' withdrawal on the defence course.
  The Aprc's `delayH`, `casPct`, `viable` as now. Setting `wargame.szHold` (`turn` default, `outflank`, `reach`) in
  Settings.json, the manifest and the Start view's chips, each with its one-line description.
- Board: Start counts DLs, CATs; the clock's Own lane the holds and fall backs, the En lane his lead held at each DL;
  map styles `sz-dl`, `sz-mask`, `sz-bhol`; THE C TPS BATTLE in the Aprc text.
- Examples (numbers after Phase 12's ex17 / ex18): ex19 a BG C Tps battle (two up, the desert), ex20 a Cbt Gp
  option 1, ex21 a Div defence in the desert with its SZ; real places, the En drawn; geometry and terrain files as
  part C.
- Agreement (`fixtures.mjs`): `PlanCtps`'s Delay row (DLs x 3 h) against the service with the En's march set to nil.
- Docs: `23-wargame.md` "Phase 13", the CLAUDE.md Wargame line.

**Done when:** the BG example on the real bundle gives the mask posn's race, each DL held and fallen back with its
margin, the KG times, the passage through the BHOL and the delay gained against the delay ordered; GeoCore passes with no
PAMS8 file present; `run.mjs`, `doctrine.mjs`, `fixtures.mjs` pass; every earlier example gives the same findings, byte
for byte, on the same seed.

**Phase 13 as built (3 Dec 2026).** Built as planned, to the user's three choices; done when met: ex19 (a BG two up,
Cholistan opposite Khajuwala) at book rates gives the mask posn back to DL 1 at H+0:37 with 0 min to spare, DL 1, 2 and
3 each held 3 h from contact (H+0:37, H+3:59, H+7:17) with each CAT's margin back to the next (0-13 min to spare; two
late, the posn's fire masked while they come through), the En 3 h 08 min in KG 1 on each option, the last CAT through
the BHOL at H+10:43, 15 min after the En is at it, and 9 h 57 min gained, 1 h 32 min short of the 12 h ordered (the
DLs' holds 9 h of it); ex20 (a Cbt Gp, option 1) meets its 8 h; ex21 (a Div defence in the Thar with its SZ) holds the
En on three DLs, brings him on to the end of his approach 1.9 km past the BHOL at H+10:43, and times the defence's own
move against him held (release by H+10:20). GeoCore `go test ./internal/wargame/...` passes on the synthetic bundle
alone (TestSZAlternateDLs, TestSZQueueAtOnePassagePoint, TestSZMaskRace, TestCoveringTroopsDeterministic at 1 and 8
workers), and TestAgreementCoveringTroops against `fixtures.mjs`'s 4 C Tps cases (to the minute); `run.mjs` 554 (653
with the service: ex19 under each of the three rules, ex21), `doctrine.mjs` 744, aprc-test 427, `szb.mjs` 79; every
earlier example (33 files) gives the same findings, byte for byte, on GeoCore's last commit and on this build (seed 7,
one run and 20 runs). What changed from the plan:
1. **The contract carries the rule once per course**: `Withdrawal.sz { hold, level, technique, bhol, kgs }` (kgs are
   areas, not ids), not `WdrHold.rule`; `WdrPosn.kind` (dl, bhol, mask, screen, fdl) and `line`; `WdrGroup.role` (mask,
   cat, bg, ctps) and `route`. A hold's `untilH` (a DL's DTG) overrides the rule. Outcomes `held.<posn>Min` and
   `gainedH` per En option.
2. **Findings by Phase 10's ids where they say the same**: the mask posn's race is its group's `-g<k>-back` (not
   `-mask`); the delay gained is `-delay-<opt>`, with the DLs' share and the delay ordered (not `-gained`); new are
   `-dl<k>`, `-kg-<opt>`, `-bhol` and `-losses`.
3. **The KGs are timed in `withdraw`**, on the En's held way (the holds inside a KG counted), not in `fires`: the fires
   model reads the approach unheld, and its "does not pass through it" for a KG on another approach stands beside.
4. **The outflanking rule's figures**: the follow-up goes round the quicker of the DL's two open ends (both are routed; the plan
   said the nearer) `sz.flankClearM` 500 m (M) outside its reach, to the shallow manoeuvre's depth, `PlanDoctrine securityZone.ctps.enShallowDepthM` 10-15 km (D,
   SZB p 19 para 31 a; added beside `enShallowH`, checked by `verify.py`). Each En option is held at a DL on its own; the
   DL falls back at the soonest (`sz.eachOption`, E); the En's lead is held at the DL's reach (`sz.holdLead`, E).
5. **A C Tps plan's what-if moves are left out, said**: the plan check reads the C Tps plan as a defence, so its Sup /
   C Pen moves are a defence's, not the CATs'; a Div defence keeps its own and they are timed against the En held
   (timespace `szHeld`).
6. **Bodies of one name told apart**: a Div defence draws a C Tps per forward Bde; Gather names them (L) / (R) facing the
   En (numbered from the left when more than two), the units too, so the losses and moves name each.
7. **The En's approach on past the last posn**: drawn on to the FDL (ex21), its end is named in the follow-up finding,
   later by the DLs' holds (`szPastLastM` 100 m, M: wording only).
8. **No new clock lanes**: each body's legs and the En's lead held show on Phase 10's lanes (`currentGroups`).
9. **Data gap, not fixed**: the ORBAT gives the MIB Coy and the Tk Sqn (the CATs' unit types) no weapons, so a DL's
   reach is the posn itself and each race is tight (0-3 min); the ex19 delay misses 12 h by the march, not the holds.
   The lead of both En options is the same unit in ex19 and ex21 (Gather's lead choice, as before Phase 13).

### Phase 14: an attack read from its symbols alone (planned 3 Dec 2026)

**Why.** Phase 9 times an attack only from a Check my plan: `readAttack` takes the check's `groups` (each axis with its
Obj, FUP, SL and the phase it follows) and its `planEch`. With no check there is no attack: an attack drawn by hand
gathered before Check my plan is run on it, a built attack gathered while the Intelligent Deployment tab has not been
opened this session (change B's `checkCourse` then has nothing to run), or a hand-drawn plan whose last check was made
on other symbols. Gather then sends a course with no attack, no C Attk option, no `capturedBy`, kind `def`: ex7's plan
gathered with no check gives nothing to time (tried 3 Dec 2026: "No plan check yet", "No En options", "No test of the
aim"). Phase 12 left an advance drawn by hand unread and unsaid (its point 5).

**What it answers** (as Phase 9, for an attack read from the symbols): the leave from the Assy Area, on / taken /
reorganised per Obj, the night test, a later phase's gap, the race against each En C Attk, `capturedBy`; and, said in
the findings, that the attack was read from the symbols with no plan check: what each phase was read from (the Obj at
the arrowhead, the FUP and SL drawn or taken, the assault units by label or the nearest), and that no gate stops the
course (the check's rows are not judged: force ratio, Objectives, FUP from the Obj, SL square to the axis, SL between
FUP and Obj, BOF on a flank, BOF range, On the ground, frontage).

**Choices, settled by the user on 3 Dec 2026** (asked the same day; build to them):
1. **What must be drawn: the arrow, its Obj, an FUP and an SL** (the user, 3 Dec 2026, over the proposed "arrow onto an
   Obj" with Phase 9's fallbacks). An axis read from the symbols is timed only with an Own Main / Sp Attk arrow whose
   arrowhead is on or within 2 km of an Obj (an En posn or a 2525D Objective), an FUP drawn within 4 km of its start
   (a later phase its own, not the phase before's) and an SL drawn across it within 1.5 km (a later phase: an SL or a
   phase line, as the check takes PH-I as Ph 2's start line, IC s66 para 8 h p 309). An axis lacking any of them is
   left out and said, and so is a phase that follows one left out. The assault units (by label, else the nearest) and
   the Assy Area (drawn, else the units' middle behind the FUP, else the march not timed) keep Phase 9's fallbacks:
   the choice named only the arrow, the Obj, the FUP and the SL.
2. **Gates: none, said** (the proposed one). The course plays ungated; one finding per course says the attack was read
   from the symbols, what each phase was read from, what was left out, and that the check's rows were not judged;
   every attack finding of that course ends "Read from the symbols (no plan check)."
3. **A hand-drawn advance: said only** (the proposed one). An Own arrow with no Obj within 2 km of its arrowhead is left
   out of the attack, said, with "an advance drawn by hand is not timed: build it in the Intelligent Deployment tab".
4. **The example: Plan 7 from its symbols** (the proposed one): ex22, the user's Bn Attk as drawn (ex7's plan, the En
   Depth Coy added) gathered with no plan check, a 2525D Assembly Area added behind the FUP so the leave is timed.

**Contract** (additive; contract stays 1; a schema test; GeoCore `docs/wargame.md` updated):
- `Attack.from?: 'check' | 'symbols'` (absent = `check`: every earlier scenario unchanged).
- `AttackPhase.read?: { units: 'role' | 'label' | 'nearest'; sl: 'sl' | 'phaseLine'; obj: 'objective' | 'posn';
  assy?: 'drawn' | 'units' }`, set only on a symbols read: how each piece was found (no `fup`: under choice 1 every
  phase read has an FUP drawn; `assy` absent = no Assy Area, the march not timed).
- `Attack.leftOut?: [{ label, lacks: ('obj' | 'fup' | 'sl' | 'units' | 'phase')[] }]`: the axes left out, so the service
  can say them. Validation names the path at fault: a `from`, `read` or `lacks` value not in its list, a blank label.
- No new outcome. New finding `f-atk-<c>-read` (a watch); no new finding shape.

**GeoCore**
- `assault`: for a course whose attack is `from: 'symbols'`, a watch **The attack read from its symbols** (what each
  phase was read from, in words from `read`; that the course has no plan check, so no gate stops it and the check's
  rows are not judged; Check my plan to judge them), its proof an E decision (the user's choice, its date) and the
  matching rules as a method; each attack finding of that course ends "Read from the symbols (no plan check)." Nothing
  else changes: the timings are the same model on the same phases. A scenario without `from` gives the same findings,
  byte for byte.
- Tests on the synthetic bundle: a symbols-read attack gives the same timings as the same attack with `from` absent,
  the read finding and the closing words; validation; every Phase 9-13 test unchanged.

**PAMS8**
- Gather (`WargameScenario.ts`): `symbolsAttack` builds a check-like object from a course's own symbols by the
  check's matching rules (PlanCheck `checkAttack`): each Own Main / Sp Attk arrow (and the direction arrows the check
  reads), Coy arrows side by side merged into the Bn axis they make (`mergeCoyArrows`, exported), the head the
  arrowhead (the last point, as drawn); an axis that starts within 1.5 km of another's Obj and goes deeper follows it
  (IBB p 186, the check's rule); the plan's echelon by the check's strength rule (PlanDoctrine `enemy.levels`, the
  level whose units add up to the most). `readAttack` then reads them as a check's (Obj at the head within 2 km, the FUP
  nearest the tail within 4 km, the SL within 1.5 km, phase lines, units by role, label or the nearest, the Assy Area,
  night from the Aprc). Only for a course with no check of its own and none to borrow, and only a hand-drawn course or
  a built attack recipe (never a defence, withdrawal, C Tps, crossing or advance plan). Kind `attk`. The notes say it.
- Board: the Start view says "read from the symbols (no plan check)" on the course; Copy for the Aprc carries the
  read finding with THE ATTACK.
- Docs: `23-wargame.md` "Phase 14", the CLAUDE.md Wargame line, the `make-examples.mjs` header.

**Examples**: a hand-drawn attack gathered with no plan check (choice 4).

**Tests**: `run.mjs`: ex7's and ex9's plans read from their symbols give the phases, units, FUPs, SLs and Objs the
check gives (the flipped axis read from its arrowhead); a merged pair of Coy arrows; a phase from the axis beside
another's Obj; a defence / built withdrawal / advance never read as an attack; the `read` codes; kind `attk`; the C Attk
options and `capturedBy`. With the service (`WARGAME_TEST_URL`): the example's read finding, timings and race.

**Done when:** the hand-drawn example on the real bundle gives on / taken / reorganised per Obj, the race against the
En C Attk and the read finding; GeoCore passes with no PAMS8 file present; `run.mjs`, `doctrine.mjs`, `fixtures.mjs`
pass; `tsc` adds no error in the files touched; every earlier example (ex1-ex21, `.json` and `.terrain.json`) gives the
same findings, byte for byte, on the same seed, at 1 run and at 20 runs, against GeoCore's last commit.

**Phase 14 as built (3 Dec 2026).** Built to the user's four choices; done when met: ex22 (Plan 7 as drawn, an Assy Area
drawn 2 km behind its FUP, no plan check) at book rates says Leave the Assy Area by H-2:01 (Atk1) and H-1:42 (Atk2),
3.8 km on foot by night in 1 h 24 min with the spare; A Coy on En A Coy at H+1:03, taken at H+2:33, reorganised at
H+3:13 (B Coy H+1:02, H+2:32, H+3:12); the reorganisation 2 h 34 min after first light (H+0:37); the En Depth Coy's
C Attk at H+1:00, 2 h 13 min before the Obj is reorganised; the read finding says how each phase was read and that Atk3
is left out (no FUP of its own within 4 km of its tail); every other attack finding ends "Read from the symbols (no
plan check)."; the course plays with no gates. Checked on a scratch service on 8749 built from the tree, then stopped.
GeoCore `go test ./internal/wargame/...` passes with no PAMS8 file (TestAttackFromSymbols in `contract`,
TestAttackFromSymbolsTimedAlike and TestAttackFromSymbolsNoAssy in `model`; the agreement tests skip without
`WARGAME_PARITY_FIXTURES` and pass with it); `run.mjs` 575 (684 with the service), `doctrine.mjs` 744, `fixtures.mjs`
pass; `tsc` adds no error in the files touched; ex1-ex21 (39 files) give the same findings, byte for byte, on GeoCore
2f59f963 and on this build (seed 7, one run and 20 runs: 78 of 78). What changed from the plan:
1. **The contract's `read` codes**: no `fup` (under choice 1 every phase read has its own FUP drawn); `sl` is `sl` |
   `phaseLine` (no `none`, for the same reason); `assy?` (`drawn` | `units`, absent = the march not timed) added, so the
   read finding can say it. `Attack.leftOut[{ label, lacks }]` added (lacks `obj` | `fup` | `sl` | `units` | `phase`) so
   the service says what was left out and why. Assault model version 3.
2. **No separate groups builder**: `symbolsAttack` makes a check-shaped object from the course's own symbols (the
   axes, the merged Coy arrows, the after-rule, the echelon) and Phase 9's `readAttack` reads it with `strict` on, so
   one reader serves both. Strict: the Obj within 2 km of the head, an FUP of the axis's own within 4 km of its tail
   (a check lets a later phase use the one before's), an SL within 1.5 km (a later phase also a phase line); a
   follower of an axis left out is left out (`phase`); units and the Assy Area keep Phase 9's fallbacks. The units
   lack names the echelon below the plan's.
3. **The echelon shared with the check**: PlanCheck exports `attackEchelonOf` and `strengthOfSyms`, and `checkAttack`
   uses `attackEchelonOf` too, so the two reads cannot differ; the levels come from PlanDoctrine `enemy.levels`
   (`attackFiguresFrom`), Phase 9's defaults when absent, said in a note.
4. **Which courses**: a course with no check of its own, hand-drawn (no plan id) or a built attack recipe (`attk` in
   its id: never a crossing, advance, defence or withdrawal recipe). The kind is `attk` when a course is read so and no
   check gives a task. A course none of whose axes can be read gets a note and no attack.
5. **Where it shows**: the read finding leads the course's attack measures, its map lines the axes read (style
   `atk-read`, dotted Own); the Start view's tile "Attack phases, read from the symbols (no plan check)"
   (`counts.atkFromSymbols`); Copy for the Aprc puts the read finding first under THE ATTACK.
6. **A strict read differs from a check where choice 1 says so**: ex9's plan read from its symbols leaves Axis 4 out
   (no FUP of its own), which its check keeps; ex7's plan read so gives the same phases, units, FUPs, SLs and Objs as
   its check, Atk3 left out. `run.mjs`'s "every course gated by its own plan check" now passes a course read from the
   symbols only with no gates.

---

## 12. Testing

- **Go unit tests** beside the code, on the synthetic bundle from `testbundle/`. No test needs PAMS8.
- **Real-data tests** gated by `WARGAME_TEST_BUNDLE`, `WARGAME_TEST_ORBAT`, `WARGAME_TEST_DOCTRINE`; skipped when
  unset. They print counts and times only, never data.
- **Determinism test**: same scenario and seed, twice, and with 1 and 8 workers: identical bytes at every
  checkpoint. A run of `n` and the first `n` runs of a longer run with the same seed give the same findings.
- **The one agreement check** (ruling 6). `tools/wargame-test/fixtures.mjs` in PAMS8 runs the pure TypeScript
  functions on a small invented grid and writes cases to a folder: `findAvenue` (ways and their cost), the spot
  speed, `sightTo`. A Go test reads the folder named by `WARGAME_PARITY_FIXTURES` and requires the same way length
  within one cell per hundred, the same speed within 1 %, the same sight chance within 0.02. Skipped when unset.
  This is the only place the two are compared.
- **PAMS8 pure tests**: `tools/wargame-test/run.mjs` (scenario builder on the plan fixtures in
  `tools/planbuilder-test/fixtures`, formatting, contract types) and `doctrine.mjs` (section 14).
- **Harness check** after each PAMS8 change: turn the feature on in the dev harness, run, read the console for
  errors, confirm the other engines still open. After editing `index.html`, syntax-check its inline scripts.

---

## 13. Security and handling

- The service holds plans and reads the ORBAT. Access control is on from phase 1: keys and allowed addresses as
  GeoCore does, plus `auth.roles` (`planner`, `blue`, `red`, `white`, `analyst`, `admin`). With no key configured
  it listens on `127.0.0.1` only and refuses to start on another address.
- A scenario names datasets by key. No request field is ever used as a file path.
- Logs carry run ids, stages, counts and times. Never unit rows, strengths, ranges, positions or key values.
- Error messages name the JSON path at fault, never a file path or a data value.
- Fixtures and the synthetic bundle are invented. Do not copy rows from the real ORBAT or doctrine into tests.
- Runs are kept under `runs_dir`; deleting a run deletes its folder. The folder is not served.

---

## 14. Figures and their backing

- Movement rates, frontages, ranges, engineer times and the like are **read from the existing doctrine files**.
  They are not copied into a new file.
- Figures the models add go in `MS/Data/WargameDoctrine.json`, in the same shape as `GunDoctrine.json`:
  `{value, basis, src, refs[{book, page, quote, role, checked}], decided, searched, calc}` with `basisCodes`
  R (Pakistani book), U (US doctrine or a published paper), S (civil standard), M (method setting, not a military
  rule), E (decision: `decided` + `searched`, shown as "Decision, no book figure").
- `python tools/doctrine-refs/verify.py MS/Data/WargameDoctrine.json` must pass; `--write` records `checked`.
- `tools/wargame-test/doctrine.mjs` fails on any figure with no basis, an R / U / S figure with no ref, an E figure
  with no `decided` and `searched`, or an unchecked ref.
- A model cannot read a figure without its proof (section 6.3), so an unbacked figure cannot reach a finding.
- Where a pamphlet prints a figure and a model computes one, **the pamphlet's figure drives and the model's is
  shown beside it**.
- The trust label of a model is fixed in its code and reviewed with the user; it is not a setting.

---

## 15. Open items. Ask the user; do not decide alone.

Data gaps:

1. **Daily rain odds.** **Closed 2 Dec 2026 (user: "Yes, build it").** The bundle now carries a rain grid
   (`rain/`, `grotbc.rain`; `tools/terrain-pipeline/scripts/rain.py` from the NOAA GSOD daily station records the
   visibility grid uses, patched in by `add_rain_to_bundle.py`): per month the share of days with 10 mm or more
   (`r10_MM`) and with wet ground, a rain day and the 2 days after (`wet_MM`). `WargameDoctrine.json weather.rainDayMm`
   10 and `weather.wetDaysAfter` 2 are decisions (E): FM 5-33 p B-5 says moderate or greater rain degrades the going
   but gives no amount or drying time; ETCCDI R10mm counts days of 10 mm or more. GeoCore: `info` bundle `grids`;
   ground "odds" with no `pWet` is valid for a bundle with the grid; the weather model reads `wet_MM` at the area's
   middle and cites it. A `pWet` the user gives still wins.
2. **Drone and air defence figures.** Endurance, cruise speed, sensor reach, and how many targets a weapon engages
   at once. Check the ORBAT first; if absent, they are scenario inputs. **Built 2 Dec 2026** (the user: Own and En).
   The ORBAT holds no drones. `WargameDoctrine.json drone.types` holds the types the books describe: Searcher Mk I,
   Searcher Mk II and Heron (KYE-2019 pdf 202: control range, endurance, cruise speed, ceiling, a thermal sensor) and
   the RQ-11B Raven (ATP 3-90.5 p 8-27: endurance, range, height); `drone.held` the En's UAV Bty of 16 and Tp of 8
   (KYE pdf 199). A drone whose label names a type takes the book's figures; a bare "Searcher" names no mark and is
   asked for it. A band is read at its low end for an Own drone and its high end for the En's (`drone.bandEnd` E, the
   end worse for Own); `drone.nightReach` E (a thermal sensor sees by night to its day reach). Precedence:
   `drone.<id>.<figure>` > the book > `drone.<figure>` (Own) or `drone.en.<figure>` (En). The En's drones on the map
   go as scenario `enSensors` (contract additive): `dronewatch` (version 2) times them on station as launched where
   drawn and reads the share of each Own move's way they see; `exposure` counts them as observers for the share of
   the time they are on watch. Orbit height and sensor reach stay inputs: no book gives them. US manuals with more
   types (Shadow, Gray Eagle, Raven's cruise speed in FMI 3-04.155) are not in the library and are not cited. "Targets
   at once" stays the E stand-in `air.salvo.perLauncher` 1, confirmed by the user 1 Dec 2026.
3. **Hit and kill chances.** The ORBAT has ranges only. Combat models stay off until figures with sources exist.
   **Searched again 2 Dec 2026, nothing to build.** The models already run on marked stand-ins (the owner's ruling,
   1 Dec 2026: "use whatever you have now"). A web search of open US doctrine (field manuals, joint publications)
   found no kill rate, Lanchester coefficient, hit chance against range, night / haze / fog / posture factor or
   sortie rate: kill rates appear only in DTIC study reports, which are not doctrine, and FM 3-50 / FM 7-92 say only
   that smoke, fog and dark nights degrade sights. ATP 5-0.2-1 (2020, downloaded with the user's OK, kept in
   `Material/Literature/2. Online`) was the one lead for `combat.power`: its Fig 2-5 (p 41) is a blank form of
   strengths and weaknesses, paras 2-123 and 2-134 call the comparison subjective, and its table 2-12 (p 44) repeats
   the 3 : 1 and 1 : 1 the ratio model already takes from IBB p 248 and AMP p 1.11. Each N figure's `searched` in
   `WargameDoctrine.json` records it. `combat.power`, `direct`, `indirect`, `factor.*` and `air.sorties` stay N.
4. **Bridge load classes** are recorded for few bridges. A crossing of unknown class is "not known" for vehicles,
   never passable by default. **Built 2 Dec 2026** (the user: "use whatever you have, users can be asked about when
   certain bridge comes into question"): the map's record, the weak list (`network/weak_bridges.json`, below class 50,
   `road.weakBridges` E) and the planner's classes (scenario `bridges[]`: bridge symbols labelled with a class, answers
   on the board) on the road network and the ground grid alike; tracked columns refuse unrecorded bridges across
   country too; a bridge whose class would give a tracked move a quicker way (`road.bridgeAskMin` 10 min) or its only
   way is asked about in **Bridges to confirm** (finding `asks`, contract additive). No outside source fills the rest:
   OSM 2 weight limits in 32,204 bridges, NHA's inventory not published, the 1967 code's Class AA only in some areas.
5. **Supply consumption rates** by posture. Look in the logistics books already in the library; cite or ask.
   **Closed 1 Dec 2026 (Phase 4).** Rations and POL at 1st line are LSF p 23 (`supply.rationsDays`,
   `supply.polReserveKm`, R, checked by verify.py). No book in the library gives a consumption rate by posture, so
   every other class runs only on the user's `supply.<class>.stockT` / `rateTPerDay` and `supply.lift.*`, and the
   finding names what is missing.
6. **Detection times.** `detect.meanTimeMin.*` has no book figure I know of. Search the books and published
   models; record the decision. **Closed 30 Nov 2026 (Phase 3), the owner's ruling: the mean time to detect is a
   scenario input** (`detect.meanTimeMin` or `detect.meanTimeMin.<kind>`, minutes). No book in the library gives
   it, and the published search model (NVESD, DTIC ADA442798) refuses automated reads. Without it M7, M9 and M10
   give the time in view and name the input, with no odds.

Additive changes to existing code, each needing the user's OK (all three given and built 1 Dec 2026):

- A. A public method on `GroundAppreciation` to receive wargame-drafted paragraphs marked as such. **Built:**
  `GroundAppreciation.takeDrafts('wargame', items, { basis })` / `dropDrafts('wargame')` (pure `AprcModel.takeDrafts`,
  `keepTaken`, `dropDrafts`; source `wargame`). The board's **Send to the Aprc** (`Wargame.sendToAprc`,
  `WargameFormat.aprcDrafts`: the same words as Copy for the Aprc) puts them under a **Wargame Forecast** heading in
  COURSES, just before Course Adopted: what it rests on, then Decisions / The Aim against Each En Option / To Watch /
  Courses Compared with a sub-paragraph per finding (keyed by its id). Each is a proposal (YOU JUDGE): the fair copy
  prints it only once accepted. Sending again replaces the drafts and marks what changed; an acceptance holds only
  while the words are the same; the planner's words are never overwritten (stale, "Wargame forecast changed since");
  a Read keeps them; Undo takes a send back. The button is off while the Aprc is off (the board never turns it on).
  `tools/aprc-test/run.mjs` 427 (20 new).
- B. A per-course Check my plan call, so every course has gates. **Built:** `DeploymentBuilderEngine.checkCourse(planId)`
  runs `PlanBuildTab.checkRecords` headless on the plan's symbols plus those drawn by hand (no other plan's), with the
  tab's En, ground, threat and front as set; the tab's own last check and map products are untouched. Gather calls it
  for every built plan (`WargameHost.checkCourse`, `BuildInput.checks` / `checkWhy`): each course takes its own
  check's gates and what-if moves (made by one of its own units); a course whose check could not run falls back to the
  last check when it was made on it, else is listed with the reason ("the Intelligent Deployment tab has not been
  opened this session": its doctrine and terrain reader load there). Without the hook the scenario is as before.
  `tools/wargame-test/run.mjs` 180 (11 new).
- C. A row for chapter 23 in `MS/Docs/README.md` (documentation only). **Done**, with the rows for chapters 18-22 that
  were missing too.

Open items settled by the user on 1 Dec 2026 (each marked in its `note` in `WargameDoctrine.json`): the report weights
0.25 / 0.75 kept; the alarm 30 min; and, "Accept all", `stream.*`, `decide.inTimeAt` 0.8, `discovery.*`, `lever.*`,
`fires.shiftMin`, the breakpoint marks and the combat stand-ins.

Settled by the user on 2 Dec 2026: `road.snapM` 2 km kept; "Accept all" for the Phase 4 choices
(`ground.ontoNearestOwnM`, `obstacle.breachRange`, `casevac.expertAt`, `msr.narrowShare`) and for the Phase 8 choices
(the calibration's `minActuals` and `alpha`, no default report delay, Red orders the option only, a `conditions`
inject re-plays from H, static Own posns reach Red only through White, the truth's En option held by the game). No
choice in phases 1 to 8 is open now (Phase 9's, below, were settled on 2 Dec 2026). Of the data gaps above only gap 3 remains (the N figures), and each stand-in gives
way when a book gives a figure.

Found while building the Analyst view (2 Dec 2026): varying an En option's prior in a batch could not work (every
combination run, priors that do not add to 1 refused when every option has one, and with only some given the
tracker and the game count the options alike). **Fixed 2 Dec 2026 at the user's word ("Yes, fix it"):** GeoCore
`analyst.sharePriors`, after each combination's varied priors are set, gives the options not varied what is left, in
proportion to the priors the scenario gives them (alike when any of them has none); refused with the variant named:
varied priors over 1, every option varied and not adding to 1 (within 0.01), an option left at 0 (the tracker and the
game read a 0 as no priors given). Each variant carries `priors` (contract additive). The board offers each option's
prior when the scenario has two or more, checks every combination the same way before sending (`WargameFormat.
sharePriors`), says who shares, and names what the others ran on in the variant's row.

Phase 9 choices, **settled by the user on 2 Dec 2026: the proposed one in each of 1 to 4.** Build to them:

1. **Who counter-attacks.** Proposed: each C Attk arrow drawn, and each En unit or posn not attacked within
   `attack.counter.fromM` (4 km, E) beyond the last Obj. Else: the drawn arrows only.
2. **When the En sets off.** Proposed: from H by the reserve ladder (IDD p 5: Bn 1 h, Bde 2-4 h, Div 4-6 h of the
   attack), a Coy or less in depth by GSP p 83 (35-40 min of the attack). Else: from the moment Own is first seen
   (earlier, needs a sensor), or the `gsp` ladder throughout.
3. **Spread on the assault, the fighting and the reorganisation.** Proposed: the books' single figures, no spread
   (the march, the ground, wet ground and the light still spread the times). Else: a band (an E figure).
4. **Order of work.** Proposed: Phase 9, then part C (the defence examples' moves), then Phase 10 (the withdrawal).

Phase 10 choices (3 Dec 2026), **settled by the user the same day:** 1 "make it an option, make 2nd default option"
(a setting `wargame.wdrFollowUp`, first light the default, at abandonment and seen-or-first-light offered); 2 the
proposed (IPB book rates); 3 the proposed (the Aprc's denial, else last light); 4 the other: **all three now** (the
day withdrawal and the delay with the hold rule, E). Build to them:

1. **When the En follows up.** Proposed: at the time of final abandonment (the En learns at once: the case the plan
   must survive, never overstating the time gained), or earlier where an En posn or drone sees a withdrawal leg (the
   exposure model, with `detect.meanTimeMin` given). Else: at first light after the final abandonment (the rear
   parties deny the En knowledge until then: OOW3 s9 para 5 p 45, IC s92 para 13 p 488), or the earlier of seen and
   first light.
2. **The follow-up's rate.** Proposed: the IPB book rates along the approaches (as every En option now); the
   intermediate posns and covering troops are what slow it (a fight, not judged), KYE-2019's contested km a day kept
   beside as the plan check's Time and space row. Else: KYE-2019's contested rate (Armd Div 24-30 km, Inf Div 25 km,
   Mtn Div 8-10 km a day).
3. **The programme's anchor.** Proposed: the Aprc's time of denial when given, every step kept at its minutes before
   or after the denial; else last light on D Day plus the programme (IBB pp 379-380: denial L+180). Else: always last
   light plus the programme, the Aprc's denial only checked against it.
4. **What Phase 10 covers.** Proposed: the night withdrawal (Bn, Bde, Div) with two new examples, a Bn and a Bde
   withdrawal by night at real places; the day withdrawal and the delay (ex4) in a Phase 11, since each posn's hold
   needs a rule the books give no figure for. Else: all three now, each posn held until the En is within its weapons'
   reach (an E rule).

Open after Phase 10 (3 Dec 2026), **settled the same day:**

5. **The ORBAT brief's roll-up** (GeoCore `internal/wargame/data/orbat`, `walkHolding`, older than Phase 10).
   **Settled 3 Dec 2026: the proposal built** while the user was out, on the user's "commit it, start a new fresh
   claude session and do what is left. I will be out, so take sensible decisions". Measured again after the fix: only
   ex14 changes, as below; tests in `orbat_test.go` with invented data. Reverse it only at the user's word. The
   question as it stood: a unit counted its own weapons and vehicles when it listed either, else its children's. About
   34 units list their vehicles but hold their weapons in their children (the Mech Inf rifle Coy in its Pls), so their
   brief had no weapon: the hold rule then held the posn until the En was at it, and any other model reading weapons
   from such a unit saw none. Proposed: count weapons and vehicles apart (own when listed, else the children's, each on its
   own). Measured on every example (seed 7): only ex14 changes, its holds at the GL HMG's 1,750 m (A Coy leaves at
   H+0:08 instead of H+0:28, the last back with 1 h 11 min to spare instead of 9 min). Else: leave the brief as it is
   and give a posn's reach in the scenario (`reachM`).

Phase 12 choices (3 Dec 2026), **settled by the user the same day: the proposed one in each** ("The ground",
"Posns and moving En", "Go on, halt as input"): 1 the rate along the axis is the ground stretch by stretch (road
speeds on the road, the IPB rates across country, wet and light; the road rules' halts; the plan check's road march
beside it); 2 contact with the En units and posns on the map (their longest direct-fire weapon's reach) and with the
En options moving toward the advance (a meeting engagement); 3 the leading troops go on at a bound, a bound halt only
as the user's input `advance.boundHaltMin`. See "Phase 12".

Phase 13 choices (3 Dec 2026), **settled by the user the same day**: 1 how long a DL holds is a setting with all three
rules, the book's turn the default (user: "Default is 1, add all others in options. Make the description in options
clear and crisp"): `wargame.szHold` `turn` (a DL holds 3 h from contact, SZB p 19 para 31 a), `outflank` (until the
En's follow-up force, routed round the DL on the ground, gets round it), `reach` (Phase 10's rule, his march only); a
time stated for a DL overrides each; 2 the six BG / Cbt Gp C Tps plans as their own course and a Div defence's SZ (its
C Tps on the DLs to the BHOL, its screen in the plains), the En reaching the FDL later by the delay they gain; 3 own
losses only (the attrition stand-in over each CAT's hours in contact against "while remaining a viable force"), the
casualties inflicted on the En not judged. See "Phase 13".

Choices confirmed by the user on 29 Nov 2026 ("Yes, they stand"). Build to them; do not reopen them:

- The service's default port 8748, test port 8749.
- The key Z for the board.
- Roads from the bundle's own network files, not GeoCore's routing service.
- Triangular sampling over book ranges with one draw per unit per run.
- ~~Default 2,000 runs with first findings at 500.~~ Replaced the same day by the user: the number of runs is
  configurable from 1, the default is `auto`, and results are streamed from the first run (ruling 9).

---

## 16. Risks

| Risk | What limits it |
|---|---|
| Combat odds read as fact | Trust labels on every figure; combat off until cited; "runs, not battles" on the tile |
| A templated En gives a templated answer | Confidence per En unit widens the spread; "where to look" says what would narrow it |
| Setup takes too long to be used | The scenario is gathered from the map; the Start view lists only what is missing |
| The two code bases disagree | One agreement check on ways, speed and sight (section 12) |
| Scope grows without end | Eight phases, each with a "done" list; cells last |
| A long run starves the map service | Separate process; one job at a time by default |
| Restricted data leaks | Section 13; ids only in the scenario; invented fixtures |
| Results cannot be reproduced | Seed, data versions and inputs kept with every run |
