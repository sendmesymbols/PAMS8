// WargameContract.ts -- the wargame service's contract number 1, as TypeScript types (pure: no imports).
// The service is GeoCore's `wargame` program (docs/wargame.md there); this file mirrors its JSON and nothing else.
// Positions are [lon, lat] WGS 84; times inside a run are hours from H.

export const CONTRACT = 1;

export type LonLat = [number, number];
export type ScenarioKind = 'def' | 'attk' | 'wdr' | 'delay' | 'adv';
export type GateState = 'pass' | 'warn' | 'fail' | 'unchecked';
export type Trust = 'strong' | 'fitted' | 'judgement' | 'tool';
export type RunStatusWord = 'queued' | 'running' | 'done' | 'failed' | 'cancelled';
export type FindingKind = 'decision' | 'watch' | 'failsWhen' | 'measure' | 'gate';

export interface Scenario {
  contract: 1;
  name: string;
  kind: ScenarioKind;
  data: { bundle: string; orbat?: string; doctrine?: string };
  area: { ring: LonLat[] };
  clock: { hLocal: string; dDay?: string; utcOffsetH: number; month?: number; fromH: number; toH: number };
  conditions: { ground: 'dry' | 'wet' | 'odds'; pWet: number | null; visibility: 'odds' | 'clear' | 'haze' | 'fog' };
  units: ScenarioUnit[];
  courses: Course[];
  enOptions: EnOption[];
  success: Success[];
  inputs?: UserInput[];
  /** Phase 6 (additive): the air avenues named, for the air defence and air support models. */
  air?: { avenues: AirAvenue[] };
  /** Phase 7 (additive): the reports a branch applied, oldest first, and the clock time of the latest branch. */
  reports?: Report[];
  nowH?: number;
  /** 2 Dec 2026 (additive): bridges whose military load class the planner gives (a bridge symbol carrying its class, or an answer to an ask). */
  bridges?: BridgeClass[];
  /**
   * 2 Dec 2026 (additive, data gap 2): the En's drones on the map, outside any course (kind drone). One with no orbit
   * watches over where it is drawn, taken as launched there (the longest it can stay, the safe side for Own).
   */
  enSensors?: Sensor[];
}

/** A bridge whose load class the planner gives; the service takes it for the road bridge nearest it (WargameDoctrine road.bridgeSnapM). */
export interface BridgeClass {
  id: string;
  label?: string;
  at: LonLat;
  class: number;
  source?: 'recce' | 'answer';
}

/** A question a finding puts to the planner (2 Dec 2026): kind bridgeClass, a bridge of unrecorded class that decides a move. */
export interface Ask {
  kind: 'bridgeClass' | string;
  id: string;
  label: string;
  at: LonLat;
  why: string;
  savesMin?: number;
  moves?: string[];
}

/**
 * Phase 7: a new report of the En: a unit (or kind of force, a mover id) seen within errorM metres of `at` at
 * `seenAtH`, or the option he is on, graded confirmed / likely / doubtful.
 */
export interface Report {
  unit?: string;
  kind?: string;
  option?: string;
  at?: LonLat;
  errorM?: number;
  seenAtH?: number;
  confidence: 'confirmed' | 'likely' | 'doubtful';
  text?: string;
}

/** Phase 7: an order given at the branch's clock time: move an Own unit there now, or set a planned move off now. */
export interface Order {
  unit?: string;
  to?: LonLat;
  move?: string;
  mounted?: boolean;
  route?: LonLat[];
  label?: string;
}

/** Phase 7: a lever's change as a finding's fix gives it. */
export interface LeverChange {
  moves?: Array<{ id: string; releaseAtH: number }>;
  units?: Array<{ id: string; at: LonLat }>;
  demolitions?: Array<{ label?: string; at: LonLat }>;
}

/** Phase 7: POST /runs/{id}/branch. */
export interface BranchRequest {
  atH: number;
  label?: string;
  course?: string;
  report?: Report;
  orders?: Order[];
  change?: LeverChange;
}

/** Phase 7: what a branch changed, in its run status. */
export interface BranchInfo {
  atH: number;
  label?: string;
  course?: string;
  report?: Report;
  orders?: Order[];
  change?: LeverChange;
  /** What the report did to the parent's runs. */
  weighed?: {
    agree: number;
    of: number;
    effective: number;
    noneAgree: boolean;
    options: Array<{ id: string; label: string; before: number; after: number }>;
  };
  restated: string[];
  reused: string[];
  reprepared: string[];
}

/** Phase 7: one difference between a branch's findings and its parent's. */
export interface FindingChange {
  finding: string;
  title: string;
  what: 'deadline' | 'odds' | 'order' | 'passed' | 'new' | 'gone';
  before?: number;
  after?: number;
  text: string;
}

/**
 * Phase 6: a low-level way through the air one side's aircraft may fly (the Ground Guide's IPB air avenues, or a Low
 * Level Transit Route drawn on the map), with the band of heights above the ground it is flown in.
 */
export interface AirAvenue {
  id: string;
  label?: string;
  side: 'own' | 'en';
  line: LonLat[];
  bandM: [number, number];
  to?: LonLat;
}

/**
 * Phase 6: one of a course's fire units or fire areas: a gun area or mortar line (guns, mortars), an AD fire unit (ad)
 * or a killing area (killingArea, a ring). A fire unit names its weapon by ORBAT id and how many it holds (the plan's
 * own allocation), or its ORBAT unit.
 */
export interface Fire {
  id: string;
  kind: 'guns' | 'mortars' | 'ad' | 'killingArea';
  label?: string;
  at?: LonLat;
  ring?: LonLat[];
  weapon?: string;
  count?: number;
  orbatUnit?: string;
}

export interface ScenarioUnit {
  id: string;
  side: 'own' | 'en';
  label: string;
  sidc?: string;
  echelon?: string;
  mover: string;
  orbatUnit?: string;
  at: LonLat;
  outline?: LonLat[];
  role?: string;
  confidence?: 'confirmed' | 'likely' | 'templated';
  seenAtH?: number;
}

/**
 * Phase 3: an OP, post, patrol or drone the course places. kind: op, post, binocular, patrol, sentry, eye or drone
 * (the service knows the eye and reach of each; a drone's figures come from the book when its label names a type in
 * WargameDoctrine.json drone.types, else from the user's inputs). label and orbit are additive; orbit is the place a
 * drone watches over (at is its launch site).
 */
export interface Sensor {
  id: string;
  kind: string;
  label?: string;
  at: LonLat;
  eyeM?: number;
  orbit?: LonLat;
}

export interface Gate {
  name: string;
  st: GateState;
  reason: string;
  detail?: { head?: string; items?: string[]; why?: string; fix?: string[] };
  refs?: Array<{ book: string; page?: string; quote?: string }>;
}

/** The events of the En attack on an approach (the plan check's timeline, PlanWhatIf.enemyTimeline). */
export type EnEventId = 'E1' | 'E2' | 'E3' | 'E4';

export interface Move {
  id: string;
  unit: string;
  to: LonLat;
  label: string;
  /**
   * needBy.enAt: done before the En reaches the place. needBy.event with from.event (5 Dec 2026, additive): ordered at
   * one event of the En attack on the approach and done by another, the plan check's timeline (E1 contact, E2 the En H,
   * E3 the break-in on Own FDL, E4 Own forward Pls about to be overrun); fdl where the approach meets Own FDL.
   */
  trigger: { kind: string; needBy?: { enAt?: LonLat; option?: string; event?: EnEventId; apch?: string; fdl?: LonLat }; atH?: number; from?: { event: EnEventId } };
  route: LonLat[] | null;
  mounted?: boolean;
}

/**
 * An obstacle the course holds: an area (ring) or, phase 4 (additive), a line (a ditch, a wire fence). kind
 * "minefield" (or any kind naming mines) gets the book's breach time; others are timed by the way round only.
 */
export interface Obstacle {
  id: string;
  kind: string;
  label?: string;
  ring?: LonLat[];
  line?: LonLat[];
  state: string;
}

/** A bridge or culvert the course prepares for demolition; the service matches it to a bridge on the ground. */
export interface Demolition {
  id: string;
  label: string;
  at: LonLat;
  state: string;
}

/** Phase 4 (additive): a place on the map, and for a medical site its kind. */
export interface Site {
  at: LonLat;
  label?: string;
  kind?: 'ads' | 'ftc' | 'rap' | 'other';
}

/**
 * Phase 4 (additive): where the course is supplied from and its medical sites. The figures (stocks, rates, lift,
 * casualty load) are the user's inputs: supply.<class>.stockT, supply.<class>.rateTPerDay, supply.lift.*, casevac.*.
 */
export interface Supply {
  source?: Site;
  medical?: Site[];
}

export interface Course {
  id: string;
  label: string;
  planId?: string;
  units: string[];
  gates: Gate[];
  moves: Move[];
  obstacles: Obstacle[];
  demolitions: Demolition[];
  sensors: Sensor[];
  fires: Fire[];
  supply: Supply | null;
  /** Phase 9 (additive): the course's attack, phase by phase, from its Check my plan. */
  attack?: Attack;
  /** Phase 10 (additive): the course's withdrawal or delay, from its Check my plan. */
  withdrawal?: Withdrawal;
  /** Phase 12 (additive): the course's advance to contact, from its Check my plan. */
  advance?: Advance;
}

/**
 * Phase 12: an Own advance to contact. H is the leading echelon's head at the SP of the first axis; every echelon moves
 * at H from where the plan lays it (`at`), along its axis, at the going for its mover (the user: "The ground").
 */
export interface Advance {
  axes: AdvanceAxis[];
}

/** One axis: its route as drawn (tail to head), its SP, its echelons (front first), the bounds and report lines on it. */
export interface AdvanceAxis {
  id: string;
  label?: string;
  line: LonLat[];
  sp: LonLat;
  echelons: AdvanceEchelon[];
  lines?: AdvanceLine[];
}

/** A body that moves together on the axis (C Tps, Van Gd, Main Gd, Main Body ...): its units and its head at H. */
export interface AdvanceEchelon {
  id: string;
  label: string;
  /** The plan's role for it (ctps, vanGd, mainGd, mainBody ...). */
  role?: string;
  units: string[];
  at: LonLat;
}

/** A bound or a report line across the axis. */
export interface AdvanceLine {
  id: string;
  label: string;
  kind: 'bound' | 'rl';
  line: LonLat[];
}

/**
 * Phase 10: an Own withdrawal. `night`: a programme of steps in minutes from last light on D Day (IBB s75 para 11 pp
 * 379-380), anchored on the time of denial when `denyH` is given; each group leaves at its step. `day` and `delay`: each
 * group holds a posn until the En's lead is within that posn's reach (or until the time stated), then goes back. Every
 * group walks its foot route to its EP, embusses and drives through the passage points of the posns it passes.
 */
export interface Withdrawal {
  kind: 'night' | 'day' | 'delay';
  steps?: WdrStep[];
  groups: WdrGroup[];
  /** In order back. */
  posns: WdrPosn[];
  bl?: LonLat[];
  /** The higher Comd's essential timings (OoW Vol III p 19 para 17), hours from H. */
  denyH?: number;
  noMoveBeforeH?: number;
  /** Phase 13 (additive): the covering troops' battle in the SZ (a delay): each DL held by the rule set. */
  sz?: WdrSZ;
}

/**
 * Phase 13: the covering troops' battle (SZB, C&SC 2010). Each posn of kind `dl` is held by `hold`: `turn` the book's
 * 3 h from contact (SZB p 19 para 31 a), `outflank` until the En's follow-up gets round it, `reach` until the En is
 * within its reach (march only); a time stated for a DL overrides each.
 */
export interface WdrSZ {
  hold: 'turn' | 'outflank' | 'reach';
  level?: 'bg' | 'cbtgp' | 'div';
  technique?: 'successive' | 'alternate';
  /** The posn the C Tps hand the battle over at (kind bhol). */
  bhol?: string;
  kgs?: WdrArea[];
}

export interface WdrArea { id: string; label: string; ring: LonLat[] }

export interface WdrStep { id: string; label: string; atMin: number; ref?: string }

export interface WdrGroup {
  id: string;
  label: string;
  units: string[];
  /** Night: the step it leaves at. */
  leave?: string;
  /** Day and delay: the posn it holds before going back, and the time it holds it until (hours from H) when stated. */
  hold?: { posn: string; untilH?: number };
  /** Its route back on foot, from the posn. */
  foot?: LonLat[];
  ep?: LonLat;
  to: string;
  via?: string[];
  mounted?: boolean;
  /** Phase 13: what the group is in the covering troops' battle. */
  role?: 'mask' | 'cat' | 'bg' | 'ctps';
  /** Phase 13: its fall-back route as drawn (the service cuts it to the stretch from the posn held to the next). */
  route?: LonLat[];
}

export interface WdrPosn {
  id: string;
  label: string;
  /** A ring or one point. */
  ring: LonLat[];
  passage?: LonLat[];
  contact?: LonLat;
  units?: string[];
  /** The reach a hold is judged on (the posn's longest direct-fire weapon); absent: read from its units' ORBAT. */
  reachM?: number;
  /** Phase 13: what the posn is (a DL is held by the sz rule). */
  kind?: 'dl' | 'bhol' | 'mask' | 'screen' | 'fdl' | 'rv';
  /** Phase 13: a DL, the BHOL or a screen drawn as a line (`ring` then holds its middle). */
  line?: LonLat[];
}

/**
 * Phase 9: an Own attack. `night` true / false as the plan or the Aprc says, null when not known (the service reads the
 * light at H). Phases with no `after` cross their SL at H; a later phase goes in once the Obj of the phase it follows
 * is taken.
 */
export interface Attack {
  night: boolean | null;
  phases: AttackPhase[];
  /** Phase 11 (additive): the water obstacle the attack crosses, from a crossing plan's check. */
  crossing?: Crossing;
  /**
   * Phase 14 (additive): how the attack was read: from a Check my plan (none: the same) or from its symbols alone. Read
   * from the symbols, the service adds a finding that says so and closes every attack finding of the course with
   * "Read from the symbols (no plan check)."
   */
  from?: 'check' | 'symbols';
  /** Phase 14: the arrows drawn and not read, with what each lacks (an advance: no Obj near its head). */
  leftOut?: AttackLeftOut[];
}

/** Phase 14: an arrow left out of an attack read from its symbols. */
export interface AttackLeftOut {
  label: string;
  lacks: ('obj' | 'fup' | 'sl' | 'units' | 'phase')[];
}

/** Phase 14: how one phase of an attack read from its symbols was found. */
export interface PhaseRead {
  /** By role (`pbRole`), named on the arrow's label, or the nearest to the axis's start. */
  units: 'role' | 'label' | 'nearest';
  /** An SL drawn, or a phase line as a later phase's SL. */
  sl: 'sl' | 'phaseLine';
  /** An Obj drawn, or an En posn. */
  obj: 'objective' | 'posn';
  /** An Assembly Area drawn, or where the units stand; none: no Assy Area. */
  assy?: 'drawn' | 'units';
}

/**
 * Phase 11: an attack across a water obstacle (IBB S46-47 and Annex Q pp 467-468; IC s70-71). A phase whose FUP is on
 * the home bank and its Obj on the far one goes by boat at H; the service times the boats' waves, the engineers' rafts,
 * bridge and lanes from the break-in, and the tanks across.
 */
export interface Crossing {
  obstacle: CrossObstacle;
  /** The assault crossing places. */
  places?: LonLat[];
  /** The bridge (and raft) sites. */
  bridges?: LonLat[];
  /** Whose bridging (Annex Q para 1); none: the infantry division's. */
  holder?: 'infDiv' | 'armdDiv' | 'corps';
  /** The En minefield in front of the obstacle (IBB S47 para 6): the vehicle lanes are breached through it. */
  minefield?: { depthM: number };
  /** Far-bank places that see the crossing places or the bridge (the plan check's reading). */
  observers?: LonLat[];
  /** The bridgehead line as laid. */
  bh?: LonLat[];
}

export interface CrossObstacle {
  line: LonLat[];
  /** The width of the water where the attack crosses (the widest crossing place): the boats work across it. */
  widthM?: number;
  /** The gap at the bridge site (the widest site): the bridge and the rafts work across it; none: `widthM`. */
  bridgeWidthM?: number;
  widthFrom?: string;
  label?: string;
}

export interface AttackPhase {
  id: string;
  label: string;
  /** The assault units (ids of the course's units). */
  units: string[];
  after?: string;
  /** Where the march to the FUP starts (the Assy Area); none: the phase is timed from H at the SL. */
  assy?: LonLat;
  /** A ring or one point. */
  fup: LonLat[];
  sl?: LonLat[];
  /** Tail to head. */
  axis: LonLat[];
  /** A ring or one point. */
  obj: LonLat[];
  objLabel?: string;
  /** A tough area with bunkers: the books' longer fighting on the Obj. */
  bunkers?: boolean;
  /** Phase 14 (additive): how the phase was read from the symbols (only when the attack's `from` is 'symbols'). */
  read?: PhaseRead;
}

export interface EnOption {
  id: string;
  label: string;
  prior?: number | null;
  force: string[];
  avenue?: { line: LonLat[]; widthM?: number[] };
  onto?: LonLat;
  /**
   * Phase 9 (additive): the option counter-attacks: it sets off after H by the books' reaction time for its force's
   * echelon (`echelon` given, else the largest in its force). With `onto` and no avenue the service routes it from its
   * lead's place.
   */
  reaction?: { from: 'H'; echelon?: string };
  /**
   * Phase 10 (additive): the option follows an Own withdrawal: it sets off at H, at the final abandonment, at the next
   * first light after it, or when the En sees the withdrawal (else at first light), and goes on from its avenue's end
   * through the course's posns.
   */
  followUp?: { from: 'H' | 'abandon' | 'firstLight' | 'seen' };
}

export interface Success {
  id: string;
  kind: 'holdUntil' | 'lossesBelow' | 'noPenBeyond' | 'delayFor' | 'capturedBy' | 'reserveUncommittedUntil' | 'clearOfLineBy';
  line?: LonLat[];
  at?: LonLat;
  side?: 'own' | 'en';
  pct?: number;
  untilH?: number;
  byH?: number;
  forH?: number;
}

export interface UserInput { path: string; value: unknown; reason: string }

export interface RunOptions {
  runs: 'auto' | number;
  maxRuns?: number;
  seed?: number;
  course?: string | null;
  models?: string[] | null;
}

export interface Odds { n: number; of: number }

export interface Proof {
  kind: 'rule' | 'model' | 'data' | 'input' | 'decision';
  basis?: string;
  text: string;
  book?: string;
  page?: string;
  quote?: string;
  equation?: string;
  paper?: string;
  layer?: string;
  dataDate?: string;
  path?: string;
  decided?: string;
  searched?: string;
}

export interface Finding {
  id: string;
  kind: FindingKind;
  model: string;
  trust: Trust;
  course: string | null;
  title: string;
  answer: { text: string; odds: Odds | null; range: [number, number] | null; unit: string };
  decideByH: number | null;
  why: Array<{ driver: string; text: string; share: number }> | null;
  failsWhen: { text: string; conditions: unknown[]; coverage: number; density: number } | null;
  fix: Array<{ id: string; text: string; odds: Odds | null; cost: string; change: unknown }>;
  proof: Proof[];
  map: MapSpec;
  runs: { n: number; seed: number; sample: number[] };
  gate?: { name: string; st: GateState };
  /** 2 Dec 2026 (additive): what the planner can answer to firm the finding up. */
  asks?: Ask[];
  /**
   * 5 Dec 2026 (additive): an Own move ordered at one event of the En attack and done by another, the approach, and when
   * each comes at book rates (hours from H); decideByH is fromH unless the move must be ordered before its event.
   */
  events?: { from: EnEventId; by: EnEventId; apch?: string; fromH?: number | null; byH?: number | null };
}

/** What a finding draws: lines, areas and marks, all [lon, lat]. */
export interface MapSpec {
  lines: Array<{ line: LonLat[]; label?: string; style?: string }>;
  polys: Array<{ ring: LonLat[]; label?: string; style?: string }>;
  marks: Array<{ at: LonLat; label?: string; style?: string }>;
}

/** One span on a battle-clock lane (fromH == toH: a moment). */
export interface LaneItem { fromH: number; toH: number; text: string; kind?: string; finding?: string; range?: [number, number] | null }

/** GET /runs/{id}/state?h=: the picture at a clock time (phase 2). */
export interface RunState {
  h: number;
  clock: string;
  light: 'day' | 'night' | '';
  weather: { vis?: string; ground?: string };
  bands: Array<{ side: 'own' | 'en'; option?: string; label: string; likely: LonLat[]; possible: LonLat[] }>;
  /** note (PAMS8 only, phase 8): what the cell knows of the unit, shown on the map in place of its state. */
  units: Array<{ id: string; label: string; side: 'own' | 'en'; at: LonLat; state: string; move?: string; note?: string }>;
  lanes: { en: LaneItem[]; own: LaneItem[]; fires: LaneItem[]; air: LaneItem[]; supply: LaneItem[]; weather: LaneItem[]; light: LaneItem[] };
  basedOn: number;
}

/**
 * GET /runs/{id}/tracks (4 Dec 2026, additive): each unit's way over the run's window, read from the picture GET state
 * gives at every step (the book run; the bands left out), a point kept where the way turns, the unit stops or starts or
 * its state changes. Between two points the unit goes straight at an even pace (within toleranceM of the picture).
 */
export interface RunTracks {
  fromH: number;
  toH: number;
  stepH: number;
  toleranceM: number;
  tracks: Track[];
  basedOn: number;
}

/** One unit on one move over a stretch of the window it is in the picture. */
export interface Track { id: string; label: string; side: 'own' | 'en'; move?: string; points: TrackPoint[] }

/** Where the unit is at a clock time and its state there (waiting, moving, arrived, en route). */
export interface TrackPoint { h: number; at: LonLat; state: string }

/** GET /runs/{id}/findings/{fid}: one finding in full with its sample runs (phase 2). */
export interface FindingDetail {
  finding: Finding;
  basedOn: number;
  samples: Array<{ run: number; draws: Record<string, number>; outcomes: Record<string, number> }>;
  inputs: string[];
}

export interface CourseState { id: string; label: string; stopped: boolean; why?: string }

export interface FindingSet {
  rev: number;
  basedOn: number;
  steady: boolean;
  book: boolean;
  findings: Finding[];
  courses: CourseState[];
  /** Phase 7 (additive): on a branch, what differs from the parent's findings. */
  changes?: FindingChange[];
}

export interface StreamSettings {
  oddsFromRuns: number;
  checkpoints: number[];
  every: number;
  steadyMin: number;
  steadyFromRuns: number;
  /** 4 Dec 2026 (additive): checkpoints in a row that must each agree with the set before (odds, deadlines, ranges, fails-when, why, fixes). */
  steadyChecks?: number;
  defaultMaxRuns: number;
  source: string;
}

export interface BundleVersion { name: string; built: string; dataVersion: number; network?: string; profiles: string[]; /** The grids it carries (2 Dec 2026, additive): `rain` lets ground "odds" leave pWet out. */ grids?: string[] }
export interface OrbatVersion { version: number; stamp: string }
export interface DoctrineVersion { files: Record<string, { version: string; stamp: string }> }

export interface RunStatus {
  run: string;
  name: string;
  kind: string;
  status: RunStatusWord;
  stage: string;
  stages: string[];
  done: number;
  of: number | null;
  basedOn: number;
  steady: boolean;
  rev: number;
  runs: 'auto' | number;
  maxRuns: number;
  seed: number;
  workers: number;
  stopped: boolean;
  message?: string;
  startedAt?: string;
  endedAt?: string;
  createdAt: string;
  parent: string | null;
  /** Phase 7 (additive): what the branch changed from its parent. */
  branch?: BranchInfo;
  /** 4 Dec 2026 (additive): Runs auto reached its cap before a set was steady: the findings rest on the cap. */
  capped?: boolean;
  /** 4 Dec 2026 (additive): the one course the run played (options.course). */
  course?: string | null;
  /** 4 Dec 2026 (additive): the run whose recorded scenario, seed and options this run replays (POST /runs/{id}/replay). */
  replayOf?: string | null;
  models: string[];
  stream: StreamSettings;
  versions: { bundle?: BundleVersion; orbat?: OrbatVersion; doctrine?: DoctrineVersion };
}

/** batch: 7 Dec 2026, the analyst batch the run is a variant of (GeoCore RunListItem.batch, phase 8), when it is one. */
export interface RunListItem { run: string; name: string; kind: string; status: RunStatusWord; createdAt: string; basedOn: number; parent: string | null; batch?: string }

export interface Info {
  service: string;
  version: string;
  contract: number;
  ready: boolean;
  data: {
    bundles: Record<string, BundleVersion>;
    orbats: Record<string, OrbatVersion>;
    doctrine: Record<string, DoctrineVersion>;
  };
  /** needsFigures (phase 6, additive): the figures a combat model rests on that the loaded doctrine does not cite. */
  models: Array<{ id: string; version: string; trust: Trust; enabled: boolean; needsFigures?: string[] }>;
  limits: { maxRuns: number; maxAreaKm2: number };
}

export interface Problem { path: string; message: string }
export interface ValidateResult { valid: boolean; problems: Problem[] }

export interface StageEvent { stage: string; done: number; of: number | null }
export interface EndEvent { status: RunStatusWord; message?: string }

/**
 * Phase 5: the courses of one or more runs side by side (POST /compare). Gates first (a course with a failed gate is
 * listed and never ranked), each measure apart with how it is worked out ("better" only beyond the 8-in-10 ranges),
 * the course by En option table (the safest course, the largest regret), and a ranking with its flip point only
 * when the user set weights.
 */
export interface CompareResult {
  runs: string[];
  basedOn: number;
  /**
   * 4 Dec 2026 (additive): `unchecked`: no gate judged the course (no plan check), so it is not "passed"; `ranked`: it is
   * in the measures, the by-option table and the ranking (not failed, and checked unless rankUnchecked was asked).
   */
  courses: Array<{ id: string; label: string; run: string; failed: boolean; why?: string; unchecked?: boolean; ranked?: boolean }>;
  measures: CompareMeasure[];
  byOption: ByOption | null;
  weights: WeightResult | null;
  text: string;
}

export interface CompareMeasure {
  id: string;
  label: string;
  unit: string;
  better: 'higher' | 'lower';
  how: string;
  cells: Array<{ course: string; value: number | null; range: [number, number] | null; text: string; better: boolean }>;
  best?: string;
}

export interface ByOption {
  options: Array<{ id: string; label: string; prior: number | null }>;
  rows: Array<{ course: string; shares: Record<string, number | null>; worst?: string; regret: number }>;
  maximin?: string;
  bestFor: Record<string, string>;
  minRegret?: string;
  notJudged: string[];
  aim: string;
}

export interface WeightResult {
  given: Record<string, number>;
  ranking: Array<{ course: string; score: number }>;
  flip: { measure: string; course: string; from: number; to: number; text: string } | null;
  text: string;
}

// ── Phase 8 (contract 1, additive): two-sided play with cells, the analyst's batch, forecasts against results ──

/** The cells of a game: Blue and Red play from pictures of their own; White sees the truth and runs the game. */
export type Cell = 'blue' | 'red' | 'white';

/** GET /whoami: the role of this key and the cell it plays. */
export interface WhoAmI { role: string; cell: Cell | ''; by: string; restricted: boolean }

/** POST /games. */
export interface GameRequest {
  name?: string;
  scenario: Scenario;
  course?: string;
  seed?: number;
  option?: string;
  reportDelayMin?: { blue?: number; red?: number };
  startH?: number;
}

/** GET /games/{id} and a line of GET /games. */
export interface GameStatus {
  game: string;
  name: string;
  status: 'open' | 'ended';
  course: string;
  clockH: number;
  clock: string;
  fromH: number;
  toH: number;
  createdAt: string;
  endedAt?: string;
  /** The truth is being worked out again after an order or an inject: the clock waits. */
  working: boolean;
  you?: Cell | '';
  reportDelayMin: Record<string, number>;
}

/** One entry of a game's record (a cell sees its own, numbered by itself, without White's reasons). */
export interface GameEntry {
  rev: number;
  kind: 'create' | 'clock' | 'order' | 'inject' | 'overrule' | 'seen' | 'truth' | 'end' | string;
  atH: number;
  clock: string;
  at: string;
  by?: string;
  role?: string;
  side?: string;
  text: string;
  why?: string;
  data?: unknown;
}

/** POST /games/{id}/orders: Blue's to Own units, Red's choice of the En option; White's for either (side). */
export interface GameOrders { side?: 'blue' | 'red'; orders?: Order[]; option?: string; label?: string }

/** POST /games/{id}/injects (White): a report to a cell, or a change of conditions. why is required. */
export interface GameInject {
  kind: 'report' | 'conditions';
  to?: 'blue' | 'red' | 'both';
  text?: string;
  at?: LonLat;
  unit?: string;
  option?: string;
  ground?: 'dry' | 'wet';
  visibility?: 'odds' | 'clear' | 'haze' | 'fog';
  why: string;
}

/** POST /games/{id}/overrules (White): a cell has seen / not seen a unit of the other side, or the En's option. */
export interface GameOverrule {
  kind: 'seen' | 'unseen' | 'option';
  side?: 'blue' | 'red';
  unit?: string;
  option?: string;
  fromH?: number;
  untilH?: number;
  why: string;
}

/** A unit in a picture. side is the scenario's: own is Blue, en is Red. */
export interface PictureUnit {
  id: string;
  label: string;
  side: 'own' | 'en';
  at: LonLat;
  state: string;
  source: 'own' | 'sensor' | 'report' | 'overrule' | 'truth' | string;
  move?: string;
  option?: string;
  seenAtH?: number;
  reportedAtH?: number;
  asAtH?: number;
}

/** A report a cell has: a sighting by its sensors (or White's ruling), or a report White injected. */
export interface GameReport { atH: number; clock: string; from: 'sensor' | 'white' | string; text: string; at?: LonLat; unit?: string; option?: string }

/** GET /games/{id}/picture?side=&h=: a cell's picture (never past the game clock), or the truth. */
export interface Picture {
  game: string;
  side: 'blue' | 'red' | 'truth';
  h: number;
  clock: string;
  light?: 'day' | 'night' | '';
  weather?: { vis?: string; ground?: string };
  units: PictureUnit[];
  reports: GameReport[];
  lanes: RunState['lanes'];
  bands?: RunState['bands'];
  option?: string;
  notes: string[];
  working: boolean;
}

/** GET /games/{id}/record (White; an analyst once the game has ended). */
export interface GameRecord {
  game: GameStatus;
  seed: number;
  option: string;
  optionBy: string;
  truths: string[];
  entries: GameEntry[];
  firstSeen: Record<string, number | null>;
  overrules: GameOverrule[];
}

// ── Phase 8, the analyst's side: a batch of variations, what happened, forecasts against results ──

/** A batch runs at most this many combinations (GeoCore contract.MaxBatchVariants). */
export const MAX_BATCH_VARIANTS = 64;

/**
 * The parts of a scenario a batch may vary (GeoCore contract.BatchPaths): enOptions.<id>.prior an option's prior,
 * inputs.<path> one of the user's own figures, seed the run options' seed.
 */
export const BATCH_PATHS = ['conditions.ground', 'conditions.visibility', 'conditions.pWet', 'clock.hLocal', 'clock.month',
  'enOptions.<id>.prior', 'inputs.<path>', 'seed'] as const;

/** One part varied and the values it takes. */
export interface BatchVary { path: string; values: unknown[] }

/** POST /batches: planned variations of one scenario, every combination run. */
export interface BatchRequest { name?: string; scenario: Scenario; options?: RunOptions; vary: BatchVary[] }

/**
 * One combination of the values and its run. priors: every En option's prior as the variant runs, when the batch
 * varies a prior (the varied keep their values, the others share what is left).
 */
export interface BatchVariant { label: string; values: Record<string, unknown>; priors?: Record<string, number>; run: string; status: RunStatusWord | 'not started' | 'deleted' | string }

/** One decision finding in one variant (empty where the variant has no such finding or no findings yet). */
export interface BatchCell { decideByH?: number; odds?: Odds; text?: string }

/** One decision finding across the variants, cells in variant order. */
export interface BatchRow { finding: string; title: string; cells: BatchCell[] }

/** GET /batches/{id} (a line of GET /batches has no table). */
export interface Batch {
  batch: string;
  name: string;
  createdAt: string;
  vary: BatchVary[];
  variants: BatchVariant[];
  table?: BatchRow[];
}

/** One value that happened, in the unit of the finding's 8-in-10 range. */
export interface ActualIn { finding: string; value: number; note?: string }

/** A value that happened, against the finding's range: below, inside or above. */
export interface Actual {
  run: string;
  finding: string;
  title: string;
  /** The forecast kind: the finding's model and kind ("timespace/decision"). */
  kind: string;
  unit: string;
  value: number;
  range: [number, number];
  where: 'below' | 'inside' | 'above';
  note?: string;
  by?: string;
  at: string;
}

/** One forecast kind's record. */
export interface CalibrationKind {
  kind: string;
  unit: string;
  n: number;
  inside: number;
  below: number;
  above: number;
  /** inside / n. */
  share: number;
  /** 0.8: the range is the middle 8 runs in 10. */
  expected: number;
  /** The two-sided binomial chance of a share this far from 0.8, were the ranges right. */
  p: number;
  verdict: 'too few' | 'as forecast' | 'too narrow' | 'too wide' | string;
  text: string;
}

/** A change to a spread the record suggests: for the user to decide, never applied by the service. */
export interface Proposal {
  kind: string;
  change: 'widen' | 'narrow' | 'shift later' | 'shift earlier' | string;
  text: string;
  restsOn: string[];
  status: string;
  at: string;
}

/** GET /calibration: over every run this key may read. */
export interface Calibration {
  kinds: CalibrationKind[];
  proposals: Proposal[];
  minActuals: number;
  notes: string[];
}
