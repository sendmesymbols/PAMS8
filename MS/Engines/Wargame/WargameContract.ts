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
 * (the service knows the eye and reach of each but a drone, whose figures are the user's inputs). label and orbit
 * are additive; orbit is the place a drone watches over (at is its launch site).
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

export interface Move {
  id: string;
  unit: string;
  to: LonLat;
  label: string;
  trigger: { kind: string; needBy?: { enAt?: LonLat; option?: string }; atH?: number };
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
}

export interface EnOption {
  id: string;
  label: string;
  prior?: number | null;
  force: string[];
  avenue?: { line: LonLat[]; widthM?: number[] };
  onto?: LonLat;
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
  units: Array<{ id: string; label: string; side: 'own' | 'en'; at: LonLat; state: string; move?: string }>;
  lanes: { en: LaneItem[]; own: LaneItem[]; fires: LaneItem[]; air: LaneItem[]; supply: LaneItem[]; weather: LaneItem[]; light: LaneItem[] };
  basedOn: number;
}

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
  defaultMaxRuns: number;
  source: string;
}

export interface BundleVersion { name: string; built: string; dataVersion: number; network?: string; profiles: string[] }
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
  models: string[];
  stream: StreamSettings;
  versions: { bundle?: BundleVersion; orbat?: OrbatVersion; doctrine?: DoctrineVersion };
}

export interface RunListItem { run: string; name: string; kind: string; status: RunStatusWord; createdAt: string; basedOn: number; parent: string | null }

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
  courses: Array<{ id: string; label: string; run: string; failed: boolean; why?: string }>;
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
