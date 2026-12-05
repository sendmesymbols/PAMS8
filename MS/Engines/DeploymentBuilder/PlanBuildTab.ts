/**
 * PlanBuildTab.ts — the Deployment Mgr's Build tab (PlanBuilder_Plan.md; Phase 1 geometry, Phase 2 terrain fit).
 *
 * Task → Enemy → Place → Check → Create. The tab picks a recipe (MS/Data/Deployments/Recipes), lays it out with the
 * pure solver (PlanSolve.ts) and hands the result to the Deployment Mgr as a plan document, so placing it is the
 * Mgr's own flow: the ghost follows the cursor, one Ctrl+Z takes it back, Last placement repositions or removes it.
 *
 * With the terrain bundle (`planBuilder.useTerrain`): while the mouse moves the ghost is the quick layout at doctrinal
 * spacing; when it rests (`planBuilder.fit.restMs`) the plan is fitted to the ground there (PlanFit.ts: posns slide
 * out of NO-GO, the ground, fields of fire, flanks, approaches and the killing ground are read, Auto ranks the
 * layouts), the ghost becomes the fitted plan, a card at the cursor gives the ranking and the worst check, and the
 * approaches are drawn. The click fits once more at exactly that spot and places the fitted plan. With a threat
 * marker the plan turns to face it as it moves and one click places it. Without the bundle (switched off or missing)
 * nothing is loaded and every ground check stays grey.
 *
 * Loaded only while `features.planBuilder` is on (dynamic import from DeploymentBuilderEngine); destroy() leaves
 * nothing behind (probe, worker, layer, card, listeners).
 */
import Graphic from '@arcgis/core/Graphic';
import GraphicsLayer from '@arcgis/core/layers/GraphicsLayer';
import Polyline from '@arcgis/core/geometry/Polyline';
import Polygon from '@arcgis/core/geometry/Polygon';
import SimpleFillSymbol from '@arcgis/core/symbols/SimpleFillSymbol';
import SketchViewModel from '@arcgis/core/widgets/Sketch/SketchViewModel';
import Point from '@arcgis/core/geometry/Point';
import SimpleMarkerSymbol from '@arcgis/core/symbols/SimpleMarkerSymbol';
import SimpleLineSymbol from '@arcgis/core/symbols/SimpleLineSymbol';
import TextSymbol from '@arcgis/core/symbols/TextSymbol';
import PictureMarkerSymbol from '@arcgis/core/symbols/PictureMarkerSymbol';
import type MapView from '@arcgis/core/views/MapView';
import type SceneView from '@arcgis/core/views/SceneView';
import Plan from '../ImportExport/Plan.ts';
import Utils from '../../Support/utils.ts';
import symbolMeta from '../../Data/Symbols.json';
import planDoctrine from '../../Data/PlanDoctrine.json';
import nightMarchDoctrine from '../../Data/NightMarchDoctrine.json';
import { nmRulesFrom } from '../NightMarch/NightMarchRead';
import ocokaDoctrine from '../../Data/OcokaDoctrine.json';
import { doctrineAt, resolveRange, validateRecipe, validateFamilies, type Recipe, type DoctrineSet } from './PlanRecipes';
import { clipLine, readMapGroups, startGroups, startWhose, groupState, declutterTags, placeLabel, edgePoint, outerCorner, outward, posnTag, wordsFit, type Box, MAP_GROUPS, GROUP_OF_DIGIT, GROUP_SHORT, type MapGroupId, type Whose, type MapGroupsRead, type MapInput, type MgFigs, type MgHigh, type MgItem, type MgApch, type MgCrossing, type MgPosn, type GroupSt } from './PlanMapGroups';
import ipbDoctrine from '../../Data/IpbDoctrine.json';
import { solveRecipe, toPlanDocument, planText, detailLines, type SolveResult, type CheckState, type SlotResult, type Check, type XY, type EvAt } from './PlanSolve';
import { aheadWhy, BASIS_WORD, belowWhy, coverText, differs, evidenceLines, evidenceOf, fittedAgainst, rankWhy } from './PlanEvidence';
import { withMoves, triggerLines, enemyStartWords, moveSpare, moveHas, timelineWords, type WhatIfResult } from './PlanWhatIf';
import { STRAIGHT_WORD } from './PlanCoverage';
import { fitLayout, frontNudges, isScreen, nextBestSpot, openOf, rankFits, scoreRowState, SCORE_ROWS, toLocal, toWorld, type FitFrame, type FittedLayout, type FitLayoutInput, type GroundAvenue } from './PlanFit';
import { facePoint, frontPoint, frontValid, simplifyFront, type EnFront, type EnFrontKind } from './PlanEnFront';
import { PlanGroundProbe } from './PlanGroundProbe';
import { applyContext, groundNotes, defaultEnemy, echelonLabel, enemyFupM, enemyProfile, firstLayout, levelOf, terrainLabel, ENEMY_TYPES, TERRAIN_KINDS, type EnemySpec, type EnemyType, type TerrainKind, type TerrainSpec } from './PlanContext';
import { checkPlan, checkText, readSymbols, reportWorld, type CheckReport, type PosnKind } from './PlanCheck';
import { twoPhaseRecipe, threePhaseRecipe } from './PlanPhase';
import { withPhaseTimes } from './PlanPhaseLine';
import { panelsLengthM } from './PlanObstacles';
import { withDivOptions } from './PlanDivAttack';
import { addTankTimes, defTankRows, withDefTanks, withTanks, type TankMode } from './PlanTanks';
import { artyOnPlan, artyRows, gunRole, mountainGunRows, ownArtyTypes, ownDivArties, withArty, withGunSections, type ArtyDoctrine, type ArtyType, type GunSections } from './PlanArty';
import { adOnPlan, adRows, ownAdTypes, vpsOf, withAd, type AdType } from './PlanAD';
import { airLiftOf, airLiftRow } from './PlanAvn';
import { advanceRows, checkAdvance, marchFromOrbat, CROSSING } from './PlanAdvance';
import moveDoctrine from '../../Data/MoveDoctrine.json';
import { bridgeKinds, engrShare, engrText, inundation, INUND_SOILS, ownEngrTypes, soilWord, withInundation, type EngrType, type InundSoil } from './PlanEngr';
import { findGunSites, gunRulesFrom, gunTaskFor, gunWeapons, type Front, type GunTask, type GunWeapon } from '../GunDeployment/GunDeploymentFind';
import { SiteBundle } from '../SiteScan/SiteProbe';
import { dataCatalog, seasonFor, type Tone } from '../SiteScan/SiteScan';
import gunDoctrine from '../../Data/GunDoctrine.json';
import { OWN_ORBAT_FILES, brief, doctrineForUnit, enUnitFor, forceFromOrbat, mergeOwn, minefieldRow, secondLineRow, ownAtTypes, ownBdeTypes, ownBnTypes, ownDivTypes, ownUnitFor, recceSqnOf, sizeText, tankSqnOf, tankSqnText, typeFits, unitForPlan, unitLine, withAtGroup, type AtType, type OrbatSet, type OwnType, type TankSqn, type UnitBrief } from './PlanOrbat';
import { atgmExtras } from './PlanFit';
import { attackBreach, attackTimes, hRelText, hSumRow, phase2Row, withAttackMinefield } from './PlanAttack';
import { withRecceScreen, checkSmallOp, solveSmall, type Mover } from './PlanSmallOps';
import { SMALL_TASKS, isCanalLayout } from './PlanRecipes';
import { rulesFrom as movRulesFrom } from '../MovementGuide/MovementGuideScan';
import { plRulesFrom, type PlFootSpeeds } from '../PlatoonGuide/PlatoonGuideRead';
import movementDoctrine from '../../Data/MovementDoctrine.json';
import platoonDoctrine from '../../Data/PlatoonDoctrine.json';
import movementSpeeds from '../../Data/MovementSpeeds.json';
import { waterRulesFrom } from '../MovementGuide/MovementGuideWater';
import { checkCrossing, hRel as hClock, withMinefield, type Light } from './PlanCrossing';
import { withdrawalGeom, checkWithdrawal } from './PlanWithdrawal';
import { withDelayTechnique } from './PlanDelay';
import { isFmnWithdrawal, withWdrOptions } from './PlanWithdrawalFmn';
import { layoutRows } from './PlanMountain';
import { szRows } from './PlanSz';
import { ctpsOverride, isCtpsLayout } from './PlanCtps';
import type { PlanEntry, PlacementHooks, PlacementEnd, DrawnRead } from './DeploymentBuilderEngine';
import * as webMercatorUtils from '@arcgis/core/geometry/support/webMercatorUtils';
import * as reactiveUtils from '@arcgis/core/core/reactiveUtils';
import { GeoTools } from '../../Support/GeoTools';
import { getSetting, setSetting } from '../../Support/SettingsBus';

export interface BuildTabHost {
  /** Place this plan document through the Deployment Mgr's placement flow; `replaceLast`: it replaces the last built plan (one undo step). */
  place(entry: PlanEntry, doc: any, opts?: { replaceLast?: boolean }): void;
  /** The Ground Guide's threat marker (Web Mercator) while the guide is on and has one; else null. */
  threat?(): XY | null;
  /** The IB / WB / LoC lines the Ground Guide read from the bundle (Web Mercator); null while the guide is off or still loading. */
  borders?(): XY[][] | null;
  /** The last built plan this session, while some of it is still on the map; else null. */
  lastBuilt?(): { name: string; count: number } | null;
  /** How many symbols are selected on the map (Check my plan's default scope). */
  selectedCount?(): number;
  log(msg: string, ok: boolean): void;
  view(): MapView | SceneView | null;
  container(): HTMLElement | null;
  hooks(h: PlacementHooks | null): void;
  /** Swap the plan being placed (the fitted layout) and redraw the ghost where it was. */
  replace(doc: any, redraw: boolean): void;
  /** The plan on the map as plan records, for Check my plan (nothing is changed). */
  readDrawn?(scope: 'selected' | 'last' | 'all'): DrawnRead;
  /** Move the pivot of the plan being placed (Web Mercator): J takes an ambush to its better site. False: not moved. */
  moveAnchor?(xy: XY): boolean;
  /** A slot in the Mgr's tab bar for the Build a plan / Check my plan switch; none: the switch gets a row of its own. */
  aside?(): HTMLElement | null;
  /** Where the ghost is drawn now (opaque), to put it back there with restoreGhost; null while not placing. */
  ghostSpot?(): unknown;
  /** Draw the ghost again at a spot ghostSpot() gave (the pointer went onto the dock). False: not put back. */
  restoreGhost?(spot: unknown): boolean;
}

/** Roles a posn can be set to in Check my plan (a click walks them). */
const ROLE_CYCLE: PosnKind[] = ['fwd', 'depth', 'res', 'cpen', 'alt', 'ignore'];
const ROLE_LABEL: Record<PosnKind, string> = { fwd: 'Fwd', depth: 'Depth', res: 'Res', cpen: 'C Pen', alt: 'Alt', sup: 'Sup posn', sub: 'Inside', outline: 'Outline', dummy: 'Dummy', ignore: 'Left out' };
const EN_ECHELONS = ['15', '16', '18', '21'];
/** Slot kinds that are a sub-unit's posn (a Coy of a Bn plan). */
const FOOTPRINT_ROLES = new Set(['fwd', 'depth', 'res', 'round']);

interface Family { id: string; name: string; task: string; echelon: string; unit?: string; recipes: string[] }
/** One layout fitted at one spot. */
type Fitted = FittedLayout & { doc: ReturnType<typeof toPlanDocument>; whatIf?: WhatIfResult };

const DEFAULT_RECIPES_URL = '/MS/Data/Deployments/Recipes';
const DEFAULT_ORBAT_URL = '/MS/Data/Orbat/PK';
const TASKS: { id: string; label: string }[] = [
  { id: 'defence', label: 'Defence' },
  { id: 'attack', label: 'Attack' },
  { id: 'ambush', label: 'Ambush' },
  { id: 'patrol', label: 'Patrol' },
  { id: 'recce', label: 'Recce' },
  { id: 'crossing', label: 'Crossing' },
  { id: 'advance', label: 'Advance' },
  { id: 'withdrawal', label: 'Withdrawal' },
];
const STEPS = ['Task', 'Enemy', 'Place', 'Check', 'Create'];
const LAYOUT_LABEL: Record<string, string> = {
  'two-up': 'Two up', 'three-up': 'Three up', 'one-up': 'One up', 'all-round': 'All round', canal: 'Canal', 'canal-three-up': 'Canal, three up', ditch: 'AT ditch', extended: 'Extended', 'rev-slope': 'Reverse slope', night: 'By night', frontal: 'Frontal',
  'left-flank': 'Lt flank', 'right-flank': 'Rt flank',
  line: 'Line', l: 'L', v: 'V', patrol: 'Out and back', 'two-ops': 'Two OPs', 'three-ops': 'Three OPs', 'four-bn': 'Four Bns', 'armd-lead': 'Armd Bde leading', 'two-bde': 'Two Bdes', area: 'Area', screen: 'Screen', 'three-axes': 'Three axes', 'main-left': 'Two up, main Lt', 'main-right': 'Two up, main Rt', relief: 'Relief in line', passage: 'Passage of lines', 'anti-hb': 'Anti-heliborne', 'inf-div': 'Inf Div, one axis', delay: 'Delay', 'by-day': 'By day', ridge: 'Ridge', salient: 'Salient', mobile: 'Mobile def', infiltration: 'Infiltration', valleys: 'Valleys', 'salient-wedge': 'Salient, wedge',
};
const MOVER_LABEL: Record<Mover, string> = { wheeled: 'Wheeled', tracked: 'Tanks', dismounted: 'On foot' };
const MOVERS: Mover[] = ['wheeled', 'tracked', 'dismounted'];
/** The Movement Guide's foot speeds (MovementSpeeds.json movers.foot), as its own cards read them. */
const footSpeeds = (): PlFootSpeeds => {
  const f = (movementSpeeds as any).movers?.foot ?? {};
  return { ground: f.ground ?? { open: [4, 3] }, road: f.road?.track ?? [4, 3], toblerA: Array.isArray(f.slope?.a) ? f.slope.a[0] : 3.5, toblerB: typeof f.slope?.b === 'number' ? f.slope.b : 0.05 };
};
/** A recipe id without the two-phase suffix (PlanPhase.twoPhaseRecipe adds -2ph). */
const baseId = (id: string) => id.replace(/-ad$/, '').replace(/-gun$/, '').replace(/-inu$/, '').replace(/-rcs$/, '').replace(/-en$/, '').replace(/-mf$/, '').replace(/-tk[cf]$/, '').replace(/-tkd\d$/, '').replace(/-amf$/, '').replace(/-3ph$/, '').replace(/-2ph1?f?$/, '').replace(/-pre$/, '').replace(/-w[012]r?m?$/, '').replace(/-alt$/, '');
const WORD: Record<CheckState, string> = { pass: 'Pass', warn: 'Warn', fail: 'Fail', unchecked: 'Not checked' };
const RGB: Record<CheckState, [number, number, number]> = { pass: [47, 168, 98], warn: [238, 138, 31], fail: [229, 72, 77], unchecked: [127, 136, 147] };
const esc = (s: unknown) => Utils.escapeHtml(String(s ?? ''));
/** Line icons for the tab (a 14 px grid, drawn in currentColor). */
const ICONS: Record<string, string> = {
  check: '<path d="M3 7.4l2.5 2.5L11 4.4"/>',
  warn: '<path d="M7 3.2v4.6"/><path d="M7 10.5v.1"/>',
  x: '<path d="M4.2 4.2l5.6 5.6M9.8 4.2l-5.6 5.6"/>',
  dash: '<path d="M4 7h6"/>',
  aim: '<circle cx="7" cy="7" r="4.3"/><path d="M7 1.2v2.6M7 10.2v2.6M1.2 7h2.6M10.2 7h2.6"/>',
  pin: '<path d="M7 12.6s3.9-3.5 3.9-6.6a3.9 3.9 0 0 0-7.8 0c0 3.1 3.9 6.6 3.9 6.6z"/><circle cx="7" cy="6" r="1.3"/>',
  copy: '<rect x="4.6" y="4.6" width="7.2" height="7.2" rx="1.6"/><path d="M9.4 4.6V3.4a1.2 1.2 0 0 0-1.2-1.2H3.4a1.2 1.2 0 0 0-1.2 1.2v4.8a1.2 1.2 0 0 0 1.2 1.2h1.2"/>',
  next: '<path d="M3 7h8M7.8 3.8L11 7l-3.2 3.2"/>',
  scan: '<circle cx="6.2" cy="6.2" r="3.9"/><path d="M9.1 9.1l3 3"/>',
  layers: '<path d="M7 2l5 2.6-5 2.6-5-2.6z"/><path d="M2 7.2l5 2.6 5-2.6"/><path d="M2 9.8l5 2.6 5-2.6"/>',
};
const icon = (k: string, cls = ''): string => `<svg class="pb-ic${cls ? ` ${cls}` : ''}" viewBox="0 0 14 14" aria-hidden="true">${ICONS[k] ?? ''}</svg>`;
const VERDICT_ICON: Record<CheckState, string> = { pass: 'check', warn: 'warn', fail: 'x', unchecked: 'dash' };
/** A verdict: its word and an icon besides the colour. */
const pillHtml = (st: CheckState, word?: string): string => `<span class="pb-pill pb-${st}">${icon(VERDICT_ICON[st], 'pb-ic-sm')}${esc(word ?? WORD[st])}</span>`;
/** Fails, then warnings, then not checked, then passes; the doctrine order kept within each. */
const worstFirst = <T extends { st: CheckState }>(rows: T[]): T[] => (['fail', 'warn', 'unchecked', 'pass'] as CheckState[]).flatMap((s) => rows.filter((r) => r.st === s));
interface BtnOpts { kind?: 'primary' | 'ghost'; sm?: boolean; icon?: string; after?: boolean; armed?: boolean; title?: string }
/** A button of the tab: primary (one per screen), secondary (the default) or ghost; armed = waiting for a click on the map. */
const btn = (label: string, data: string, o: BtnOpts = {}): string =>
  `<button type="button" class="pb-btn${o.kind ? ` pb-btn--${o.kind}` : ''}${o.sm ? ' pb-btn--sm' : ''}${o.armed ? ' is-armed' : ''}" data-pb="${esc(data)}"${o.title ? ` title="${esc(o.title)}"` : ''}>`
  + (o.armed ? '<i class="pb-pulse" aria-hidden="true"></i>' : o.icon && !o.after ? icon(o.icon) : '')
  + `<span>${esc(label)}</span>${o.icon && o.after && !o.armed ? icon(o.icon) : ''}</button>`;
/** One of a few as a segmented control. Auto, when given, leads behind a divider; the value it picked carries a dashed ring. */
interface SegItem { on: boolean; label: string; data: string; title?: string; disabled?: boolean; picked?: boolean }
const seg = (items: SegItem[], o: { auto?: SegItem; sm?: boolean; label?: string } = {}): string => {
  const b = (i: SegItem) => {
    const title = i.picked ? `Auto picked ${i.label}${i.title ? `. ${i.title}` : ''}` : i.title;
    return `<button type="button" data-pb="${esc(i.data)}" aria-pressed="${i.on}"${i.picked ? ' class="pb-autopick"' : ''}${i.disabled ? ' aria-disabled="true"' : ''}${title ? ` title="${esc(title)}"` : ''}>${esc(i.label)}</button>`;
  };
  return `<div class="pb-seg${o.sm ? ' pb-seg--sm' : ''}" role="group"${o.label ? ` aria-label="${esc(o.label)}"` : ''}>`
    + `${o.auto ? `${b(o.auto)}<span class="pb-sep" aria-hidden="true"></span>` : ''}${items.map(b).join('')}</div>`;
};
/** A labelled row of the tab: its label, then its controls. */
const row = (label: string, inner: string): string => `<div class="pb-row"><span>${esc(label)}</span><div class="pb-chips">${inner}</div></div>`;
/** "M while placing", with the key as a key. */
const keyHint = (k: string): string => `<span class="pb-keyhint"><kbd>${esc(k)}</kbd> while placing</span>`;
/**
 * A unit's facts laid out (unitLine in one line is kept for Copy as Text): the name and strength, each weapon with its
 * range ("range ?" where weapons.json has none), the source and what the extraction lacks.
 */
const unitFacts = (b: UnitBrief): string => {
  const km = (m: number | null) => (m === null ? null : m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`);
  const wpn = (n: number, name: string, r: number | null) => `<span class="pb-wpn"><span class="n">${n}</span><span class="x">×</span>${esc(name)}`
    + `${km(r) ? `<span class="r">${km(r)}</span>` : '<span class="q" title="No range in weapons.json">range ?</span>'}</span>`;
  const ws = [...b.atgm, ...b.rr, ...b.mortars].map((x) => wpn(x.count, x.name.replace(/ Wpn Sys| Launcher/g, ''), x.rangeM));
  if (b.mgCount) ws.push(wpn(b.mgCount, 'MG1A3', b.mgEffM));
  const head = [b.strength ? `${b.strength.toLocaleString('en-GB')} all ranks` : null, sizeText(b),
    b.mounted ? `mounted (${b.apcs} APCs)` : null].filter(Boolean).join(' · ');
  const notes = b.notes.filter((n) => !/no range in weapons\.json/.test(n));
  return `<div class="pb-facts"><div><b>${esc(b.name)}</b>${esc(head)}</div>${ws.length ? `<div class="pb-wpns">${ws.join('')}</div>` : ''}`
    + `<div class="pb-src">${esc(b.src)}${notes.length ? ` · <span class="q">${esc(notes.join('; '))}</span>` : ''}</div></div>`;
};
/** A check's reason in the panel: its headline, one line per item, why and the fixes when it carries them. */
const reasonHtml = (c: Check): string => {
  const d = c.detail;
  if (!d) return `<div class="pb-ck-why">${esc(c.reason)}</div>`;
  const items = d.items?.length ? `<ul class="pb-det-items">${d.items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
  const why = d.why && c.st !== 'pass' ? `<div class="pb-det-why"><b>Why</b> ${esc(d.why)}</div>` : '';
  const fix = d.fix?.length && c.st !== 'pass' ? `<div class="pb-det-fix"><b>Fix</b><ul>${d.fix.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : '';
  return `<div class="pb-det-head">${esc(d.head)}</div>${items}${why}${fix}`;
};
/** A check as a row that leads with its verdict: the name, then the reason under it. */
const ckRow = (st: CheckState, name: string, body: string, word?: string): string => `<li class="pb-ck"><div>${pillHtml(st, word)}</div><div><div class="pb-ck-name">${esc(name)}</div>${body}</div></li>`;
/** Checks as rows, the worst first. */
/**
 * What the 0-100 number is (review of 4 Dec 2026): a relative index of the checks, for ranking layouts at one spot, never
 * a probability or an approval. Its tooltip everywhere it is shown.
 */
/** The En start km at most: the ground read round a plan reaches about 12 km (PlanGroundProbe.avenues). */
const START_KM_MAX = 12;
const FIT_INDEX_TIP = 'Fit index: a relative index of this plan\'s checks where it rests (pass 1; warn, not checked and a time on the straight line only \u00bd; fail 0; weighted by PlanDoctrine.scoreWeights), to rank layouts at one spot. Not a probability and not an approval of the plan: read the fails, warns and the checks not done.';
/** An attack's Fit index is its weighed factors (PlanAttack.attackFactors), not the defence's score card. */
const FIT_INDEX_TIP_ATTACK = 'Fit index (attack): the weighed factors where the plan rests (form of attack, the En MSR choke, going, FUP and approach hidden, the BOF\'s view, the SL, the time from the Assy Area; a warn or a factor not read \u00bd; weighted by PlanDoctrine.attack.compareWeights), to rank layouts at one spot. Not a probability and not an approval of the plan: read the fails, warns and the checks not done.';
const fitIndexTip = (task?: string): string => (task === 'attack' ? FIT_INDEX_TIP_ATTACK : FIT_INDEX_TIP);
/** How Auto ranks the layouts of a task (PlanFit.rankFits), in words. */
const autoRule = (task?: string): string => task === 'attack'
  ? 'fewest fails and possible fails together (a check not read here that another layout failed at this spot), then fewer of them known, then a flank before frontal (the user\'s rule), then the higher fit index (the weighed factors: warnings count inside it)'
  : 'fewest fails and possible fails together (a check not read here that another layout failed at this spot), then fewer of them known, then fewest warns and checks not done together (a known warn before an unknown), then the higher fit index; a layout whose own ground is not shown here (all round on a clear front, a canal layout off a canal, an AT ditch) after the others';
const ckList = (rows: Check[]): string => `<ul class="pb-checks">${worstFirst(rows).map((c) => ckRow(c.st, c.name, reasonHtml(c), c.word)).join('')}</ul>`;
/** A row of plain text under a check's name. */
const whyHtml = (s: string): string => `<div class="pb-ck-why">${esc(s)}</div>`;
let previewSeq = 0;
/**
 * Run `fn` once the browser has painted what was just put on screen ("Fitting n layouts…"): after the next frame, or
 * after 50 ms when no frame comes (a hidden page), so a synchronous fit never starts before the busy line shows.
 */
const afterPaint = (fn: () => void): void => {
  let done = false;
  const go = () => { if (done) return; done = true; setTimeout(fn, 0); };
  requestAnimationFrame(go);
  setTimeout(go, 50);
};
/**
 * The verdict ladder's icons on the cursor card and the map markers (GroundGuideTokens: a tick, a filled triangle, an
 * octagon with a cross, three dots), so a verdict reads by its shape as well as its colour.
 */
const ICON_BODY: Record<CheckState, string> = {
  pass: '<circle cx="8" cy="8" r="7" fill="#2fa862"/><path d="M4.6 8.3l2.2 2.2 4.6-4.8" fill="none" stroke="#0f1d15" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  warn: '<path d="M8 1.6l7 12.5H1z" fill="#ee8a1f" stroke="#ee8a1f" stroke-width="1.2" stroke-linejoin="round"/><path d="M8 6.1v3.5" stroke="#21170a" stroke-width="1.8" stroke-linecap="round"/><circle cx="8" cy="11.9" r="1" fill="#21170a"/>',
  fail: '<path d="M5.1 1h5.8L15 5.1v5.8L10.9 15H5.1L1 10.9V5.1z" fill="#e5484d"/><path d="M5.6 5.6l4.8 4.8M10.4 5.6l-4.8 4.8" stroke="#fff5f5" stroke-width="1.9" stroke-linecap="round"/>',
  unchecked: '<circle cx="8" cy="8" r="6.6" fill="none" stroke="#7f8893" stroke-width="1.4"/><circle cx="5" cy="8" r="1.15" fill="#c3cbd3"/><circle cx="8" cy="8" r="1.15" fill="#c3cbd3"/><circle cx="11" cy="8" r="1.15" fill="#c3cbd3"/>',
};
const cardIcon = (st: CheckState) => `<svg class="pb-ic" viewBox="0 0 16 16" aria-hidden="true">${ICON_BODY[st]}</svg>`;
/** A key as key caps (Shift J: two caps). */
const kbd = (k: string) => k.split(/[ +]/).filter(Boolean).map((x) => `<kbd>${esc(x)}</kbd>`).join('');
/** A reason cut to one line for the ledger: up to its first aside, at most about 140 characters. */
const oneLine = (s: string) => {
  const cut = s.search(/ \(|; /);
  const t = cut > 30 ? s.slice(0, cut) : s;
  return t.length > 140 ? `${t.slice(0, 137).replace(/\s+\S*$/, '')}…` : t;
};
/** A trigger's short line, "B Coy → alt (shelled): 19 vs 60 min" (PlanWhatIf.movesDetail: the move, the time it has): drawn as a race. */
const RACE = /^(.+?): (\d+) vs (\d+) min$/;

/**
 * One check as a row of the cursor card's ledger (the user's pick C, plan-builder-card-options.html): the verdict as icon
 * and word, the check and where (a posn, or the plan), its head or reason in one line. The first, worst row opens: its
 * moves as a race (own minutes against the En's, the late part red) or its short lines, a one-line why and the first two
 * fixes; the rest is in the Check step.
 */
const ledgerRow = (c: Check & { name: string }, open: boolean): string => {
  const d = c.detail;
  const [where, what] = c.name.includes(': ') ? [c.name.slice(0, c.name.indexOf(': ')), c.name.slice(c.name.indexOf(': ') + 2)] : ['Plan', c.name];
  const head = `<div class="pb-c-lh"><span class="pb-c-vb pb-${c.st}">${cardIcon(c.st)}${esc(c.word ?? WORD[c.st])}</span><span class="pb-c-n">${esc(what)} <span>· ${esc(where)}</span></span><span class="pb-c-x">${esc(d?.head ?? oneLine(c.reason))}</span></div>`;
  if (!open || !d) return `<div class="pb-c-lr">${head}</div>`;
  const lines = d.short ?? d.items ?? [];
  const race = lines.map((x) => RACE.exec(x));
  let body = '';
  if (lines.length && race.every((m) => !!m)) {
    const rows = (race as RegExpExecArray[]).slice(0, 3);
    const max = Math.max(...rows.flatMap((m) => [Number(m[2]), Number(m[3])])) * 1.08 || 1;
    const pc = (v: number) => `${((100 * v) / max).toFixed(1)}%`;
    // in time but under the margin a pass wants (PlanDoctrine moves.margin: the time it has 2 x the move, E) reads amber
    const k = Number((planDoctrine as any).moves?.margin?.warnBelow) || 2;
    body = `<div class="pb-c-race"><span></span><span></span><span class="pb-c-rh">min: move / time it has</span>${rows.map((m) => {
      const own = Number(m[2]), en = Number(m[3]), late = own > en;
      const bar = late ? `<i class="o" style="width:${pc(en)}"></i><i class="lt" style="left:${pc(en)};width:${pc(own - en)}"></i>` : `<i class="o" style="width:${pc(own)}"></i><i class="sp" style="left:${pc(own)};width:${pc(en - own)}"></i>`;
      return `<span class="wh">${esc(m[1])}</span><span class="bar">${bar}<i class="en" style="left:calc(${pc(en)} - 1px)"></i></span><span class="mm">${own} / ${en}</span><span class="rs pb-${late ? 'fail' : en < k * own ? 'warn' : 'pass'}" title="${esc(late ? `${own - en} min late: the move takes ${own} min, it has ${en}` : en < k * own ? `In time by ${en - own} min only: a pass wants the time it has to be ${k} x the move (moves.margin, E)` : `${en - own} min spare`)}">${late ? `${own - en} late` : `${en - own} spare`}</span>`;
    }).join('')}${lines.length > 3 ? `<span class="more">${lines.length - 3} more in the Check step</span>` : ''}</div>`;
  } else if (lines.length) body = `<ul class="pb-c-items">${lines.slice(0, 3).map((x) => `<li>${esc(x)}</li>`).join('')}${lines.length > 3 ? `<li class="more">${lines.length - 3} more in the Check step</li>` : ''}</ul>`;
  const why = d.whyShort || d.why ? `<span class="k">Why</span><div class="v">${esc(d.whyShort ?? d.why)}</div>` : '';
  const fix = d.fix?.length ? `<span class="k">Fix</span><div class="v"><ol>${d.fix.slice(0, 2).map((x, i) => `<li><b>${i + 1}</b><span>${esc(x)}</span></li>`).join('')}</ol>${d.fix.length > 2 ? `<span class="more">${d.fix.length - 2} more in the Check step</span>` : ''}</div>` : '';
  return `<div class="pb-c-lr">${head}<div class="pb-c-open">${body}${why || fix ? `<div class="pb-c-wf">${why}${fix}</div>` : ''}</div></div>`;
};
/**
 * The dock's height (the user, 6 Dec 2026: "fix its size, it jumps back and forth in size as content grows and shrinks
 * ... height can also be copied from Ground Guide"): the Ground Guide Detail's stops and formula (GroundGuideDetail
 * HEIGHT_STOPS, _px): a share of the map's height plus DOCK_EXTRA_PX, never under DOCK_MIN_PX (the dock's head and key
 * row are about 100 px, the Detail's chrome 220: its 480 would leave the dock as tall as before), never past the map.
 * planBuilder.dock.height picks the stop (the lowest, 0.4, by default: the user asked for it shorter); the grip on the
 * dock's top edge snaps to the others.
 */
const DOCK_STOPS = [0.4, 0.5, 0.6] as const;
const DOCK_EXTRA_PX = 40;
const DOCK_MIN_PX = 320;
/** The ledger's columns, as the Ground Guide Detail's band lays its tiles (COL_MIN / COL_MAX): a hairline between two. */
const DOCK_COL_MIN = 262;
const DOCK_COL_MAX = 560;
const DOCK_COL_GAP = 1;
/**
 * Split heights `h` (in order) into `n` columns so the tallest is as short as it can be (GroundGuideDetail's
 * balanceColumns, `gap` between two tiles of a column). The index each column starts at, and that tallest height.
 */
function balanceDock(h: number[], n: number, gap: number): { starts: number[]; max: number } {
  const k = h.length;
  const pre = [0];
  for (const x of h) pre.push(pre[pre.length - 1] + x);
  const colH = (a: number, b: number) => pre[b] - pre[a] + gap * (b - a - 1);
  const best: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(k + 1).fill(Infinity));
  const cut: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(k + 1).fill(0));
  for (let i = 1; i <= k; i++) best[1][i] = colH(0, i);
  for (let j = 2; j <= n; j++) {
    for (let i = j; i <= k; i++) {
      for (let s = j - 1; s < i; s++) {
        const m = Math.max(best[j - 1][s], colH(s, i));
        if (m < best[j][i]) { best[j][i] = m; cut[j][i] = s; }
      }
    }
  }
  const starts: number[] = [];
  let i = k;
  for (let j = n; j >= 1; j--) { const s = j === 1 ? 0 : cut[j][i]; starts.unshift(s); i = s; }
  return { starts, max: best[n][k] };
}
const fmtM = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 10) * 10} m`);
/** A fit move in words: out of NO-GO, or up to higher ground. */
const slideWord = (s: { label: string; distM: number; why?: string; riseM?: number }) => (s.why === 'high' ? `${esc(s.label)} up ${fmtM(s.distM)} to ground ${s.riseM} m higher` : `${esc(s.label)} slid ${fmtM(s.distM)} out of NO-GO`);
const MERC = { wkid: 102100 };
// ── the map groups while placing (PlanMapGroups) as graphics ─────────────────────────────────────────────────────
/** The bundle's feature kinds read as heights for Key Gr and as crossings for Obs (GroundGuideSections `high`, `crossing`). */
const HIGH_KINDS = new Set(['trig_station', 'spot_height', 'bench_mark', 'mountain', 'peak', 'hill', 'knoll', 'plateau']);
const CROSS_KINDS = new Set(['bridge', 'bridge_iron', 'boat_bridge', 'viaduct', 'ford', 'ferry', 'foot_bridge']);
const WATER_KINDS = new Set(['canal', 'river']);
/** The road classes drawn across the reach (with the MSRs), and the class drawn within half of it (OSM classes of the network). */
const MAIN_RD = /^(motorway|trunk|primary|secondary)/;
const MINOR_RD = /^tertiary/;
/** A point feature's name on the map: a spot height or trig point by its height alone ("Pt"). */
const PT_KINDS = new Set(['trig_station', 'spot_height', 'bench_mark']);
/** The class grid's crossing classes (rules.json 39-45, PlanAdvance CROSSING) as a short word for the map. */
const CROSS_SHORT: Record<number, string> = { 39: 'Br Cl 60+', 40: 'Br Cl 50-59', 41: 'Br below Cl 50', 42: 'Br Cl not recorded', 43: 'Rly br', 44: 'Foot br', 45: 'Ford / ferry' };
/** The slots the map groups read as posns (their outlines); HQ, Obj, FUP, BOF and Assy come from the items. */
const POSN_KINDS = new Set(['fwd', 'depth', 'res', 'round', 'cpen']);
/** A plan item's role as the place the map groups read: HQ, Obj (Obj 2), FUP, BOF, Assy; null: not one. */
const placeKind = (role: string): string | null => (role === 'hq' || /Hq$/.test(role) ? 'hq'
  : role === 'obj2' ? 'obj2' : /^obj(\d|[A-Z])?$/.test(role) ? 'obj' : /^fup/.test(role) ? 'fup' : /^bof/.test(role) ? 'bof' : /^assy/.test(role) ? 'assy' : null);
const centreOf = (pts: XY[]): XY => ({ x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length });
/**
 * Which side of the straight line a -> b a way runs (plan metres): 250 m or more off it to the left or right names it a
 * Lt or Rt approach, else frontal. A name for the map, not a rule.
 */
const apchSide = (path: XY[], a: XY, b: XY): string => {
  const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1;
  let off = 0;
  for (const p of path) { const o = (dx * (p.y - a.y) - dy * (p.x - a.x)) / L; if (Math.abs(o) > Math.abs(off)) off = o; }
  return off >= 250 ? 'Lt apch' : off <= -250 ? 'Rt apch' : 'Frontal apch';
};
/** The symbols on the map the groups read (Web Mercator), once per placement. */
type MapSyms = { itg: { at: XY; name: string; mark: 'VG' | 'IG' }[]; units: { at: XY; label: string }[]; bdys: { pts: XY[]; name: string | null }[]; obstacles: { pts: XY[]; name: string; stops: string[]; side: 'own' | 'enemy' | 'other' }[] };
type C3 = [number, number, number];
/** The map groups' colours (the user's picks: obstacles green with a dark casing; GroundGuideTokens hues). */
const MGC: Record<string, C3> = { en: [255, 107, 111], own: [142, 193, 234], green: [47, 168, 98], casing: [14, 18, 22], gold: [240, 196, 90], msr: [255, 170, 80], grey: [176, 184, 192], white: [225, 230, 235], light: [255, 236, 140], amber: [238, 138, 31] };
const ST_RGB: Record<GroupSt, C3> = { pass: [47, 168, 98], warn: [238, 138, 31], fail: [229, 72, 77], unchecked: [127, 136, 147], info: [176, 184, 192] };
type MgAttrs = { kind: string; group: MapGroupId; item: string; rel: boolean };
const mgPath = (pts: XY[], W: (p: XY) => XY) => new Polyline({ paths: [pts.map((p) => { const w = W(p); return [w.x, w.y]; })], spatialReference: MERC });
const mgLine = (pts: XY[], W: (p: XY) => XY, c: C3, a: number, width: number, style: string, at: MgAttrs) =>
  new Graphic({ geometry: mgPath(pts, W), symbol: new SimpleLineSymbol({ color: [...c, a] as any, width, style: style as any, cap: 'round', join: 'round' }), attributes: at });
const mgMark = (p: XY, W: (p: XY) => XY, style: string, size: number, fill: number[], line: number[], lw: number, at: MgAttrs) => {
  const w = W(p);
  return new Graphic({ geometry: new Point({ x: w.x, y: w.y, spatialReference: MERC }), symbol: new SimpleMarkerSymbol({ style: style as any, size, color: fill as any, outline: { color: line as any, width: lw } }), attributes: at });
};
/** An item of PlanMapGroups as graphics, by its style (plan metres to world through W). */
function mgGraphics(it: MgItem, W: (p: XY) => XY, whose: Whose): Graphic[] {
  const at: MgAttrs = { kind: 'mg', group: it.group, item: it.id, rel: it.rel };
  const cas = MGC.casing, st = it.st ?? 'info';
  const p = it.pts;
  if (!p.length) return [];
  switch (it.style) {
    case 'apch-en': case 'apch-en-main': case 'apch-own': case 'apch-own-main': {
      const c = it.style.startsWith('apch-en') ? MGC.en : MGC.own, main = it.style.endsWith('-main');
      return [mgLine(p, W, cas, 0.55, main ? 5.5 : 4, 'solid', at), mgLine(p, W, c, main ? 0.92 : 0.75, main ? 3 : 2, main ? 'solid' : 'dash', at)];
    }
    case 'choke': return [mgMark(p[0], W, 'circle', 11, [0, 0, 0, 0], [...(whose === 'en' ? MGC.en : MGC.own), 1], 2, at)];
    case 'water': return [mgLine(p, W, cas, 0.85, 5.5, 'solid', at), mgLine(p, W, MGC.green, 1, 2.5, 'solid', at)];
    case 'obs-own': case 'obs-en': {
      const dash = it.style === 'obs-en' ? 'dash' : 'solid';
      if (p.length < 2) return [mgMark(p[0], W, 'x', 11, [...MGC.green, 1], [...MGC.green, 1], 2.5, at)];
      return [mgLine(p, W, MGC.green, 0.35, 8, 'solid', at), mgLine(p, W, cas, 0.85, 4.5, 'solid', at), mgLine(p, W, MGC.green, 1, 2.5, dash, at)];
    }
    case 'crossing': return [mgMark(p[0], W, 'square', 8, [...MGC.green, 0.95], [...cas, 0.9], 1.2, at)];
    case 'crossing-en': case 'crossing-own': return [mgMark(p[0], W, 'diamond', 13, [...ST_RGB[st], 0.9], [...cas, 0.95], 1.5, at)];
    case 'keygr': return [mgMark(p[0], W, 'triangle', 12, [...MGC.gold, 0.9], [...cas, 0.95], 1.2, at)];
    case 'keygr-map': return [mgMark(p[0], W, 'triangle', 15, [...MGC.gold, 1], [...MGC.white, 0.95], 1.5, at)];
    case 'rd-msr': return [mgLine(p, W, cas, 0.8, 5, 'solid', at), mgLine(p, W, MGC.msr, 0.95, 3, 'solid', at)];
    case 'rd-en-msr': return [mgLine(p, W, cas, 0.6, 4.5, 'solid', at), mgLine(p, W, MGC.en, 0.9, 2.5, 'dash', at)];
    case 'rd-lat': return [mgLine(p, W, cas, 0.6, 4, 'solid', at), mgLine(p, W, MGC.gold, 0.9, 2, 'solid', at)];
    case 'rd': return [mgLine(p, W, MGC.grey, 0.75, 1.6, 'solid', at)];
    case 'rd-tr': return [mgLine(p, W, MGC.grey, 0.7, 1.2, 'dash', at)];
    case 'tie': return [mgLine(p, W, MGC.light, 0.9, 1.5, 'short-dot', at)];
    case 'bdy': return [mgLine(p, W, cas, 0.5, 3.5, 'solid', at), mgLine(p, W, MGC.white, 0.85, 1.8, 'long-dash-dot', at)];
    case 'gap-ok': return [mgLine(p, W, MGC.green, 0.9, 2, 'short-dash', at)];
    case 'gap-open': return [mgLine(p, W, MGC.amber, 0.95, 2, 'short-dash', at)];
    case 'flank-open': return [mgMark(p[0], W, 'x', 13, [...MGC.amber, 1], [...MGC.amber, 1], 2.5, at)];
    case 'fire-arc': {
      const ring = p.map((q) => { const w = W(q); return [w.x, w.y]; });
      return [new Graphic({ geometry: new Polygon({ rings: [ring], spatialReference: MERC }), symbol: new SimpleFillSymbol({ color: [...MGC.gold, 0.08] as any, outline: { color: [...MGC.gold, 0.5] as any, width: 1 } }), attributes: at })];
    }
    case 'dead': return [mgMark(p[0], W, 'x', 7, [255, 138, 141, 0.9], [255, 138, 141, 0.9], 1.5, at)];
    case 'kg': return [mgMark(p[0], W, 'diamond', 12, [...MGC.gold, 0.35], [...MGC.gold, 1], 2, at)];
    default: return p.length > 1 ? [mgLine(p, W, MGC.grey, 0.8, 1.5, 'solid', at)] : [mgMark(p[0], W, 'circle', 8, [...MGC.grey, 0.8], [...cas, 0.9], 1, at)];
  }
}
/** Where an item's tag sits (plan metres): a third of the way along a line (an approach from the En end), at a point, an area's middle. */
const tagAnchor = (it: MgItem): XY => (it.shape === 'line' ? it.pts[Math.floor((it.pts.length - 1) * 0.35)] : it.shape === 'area' ? centreOf(it.pts) : it.pts[0]);
/** A tag's text colour: its verdict when it has one, else its group's hue. */
const tagRgb = (it: MgItem, whose: Whose): C3 => {
  if (it.st === 'fail') return [255, 138, 141];
  if (it.st === 'warn') return [255, 180, 107];
  if (it.group === 'apch') return whose === 'en' ? [255, 179, 181] : [200, 225, 250];
  if (it.group === 'obs') return [150, 220, 170];
  if (it.group === 'keygr' || it.group === 'fire') return [255, 214, 120];
  if (it.group === 'rds') return [255, 196, 120];
  return [220, 224, 228];
};
/** The approximate box of a tag on the screen (px), for the declutter: 8.5 px bold text from 6 px right of the anchor. */
const tagBox = (s: { x: number; y: number }, text: string) => ({ x0: s.x + 3, y0: s.y - 8, x1: s.x + 9 + text.length * 5.6, y1: s.y + 8 });
function tagGraphic(it: MgItem, W: (p: XY) => XY, whose: Whose): Graphic {
  const w = W(tagAnchor(it));
  return new Graphic({ geometry: new Point({ x: w.x, y: w.y, spatialReference: MERC }), symbol: new TextSymbol({ text: ` ${it.tag} `, color: tagRgb(it, whose) as any, haloColor: [20, 24, 29], haloSize: 1, backgroundColor: [20, 24, 29, 0.85], horizontalAlignment: 'left', verticalAlignment: 'middle', xoffset: 6, font: { size: 8.5, weight: 'bold' } }), attributes: { kind: 'mg-tag', group: it.group, item: it.id, rel: true } });
}
/** The item a dock row points at, lit on the map while the pointer is on the row. */
function lightGraphics(it: MgItem, W: (p: XY) => XY): Graphic[] {
  const at = { kind: 'mg-light', group: it.group, item: it.id, rel: true };
  const L = MGC.light;
  if (it.shape === 'point') return it.pts.map((p) => { const w = W(p); return new Graphic({ geometry: new Point({ x: w.x, y: w.y, spatialReference: MERC }), symbol: new SimpleMarkerSymbol({ style: 'circle', size: 24, color: [0, 0, 0, 0], outline: { color: [...L, 0.95] as any, width: 3 } }), attributes: at }); });
  const pts = it.shape === 'area' ? [...it.pts, it.pts[0]] : it.pts;
  return [new Graphic({ geometry: mgPath(pts, W), symbol: new SimpleLineSymbol({ color: [...L, 0.45] as any, width: 9, cap: 'round', join: 'round' }), attributes: at }),
    new Graphic({ geometry: mgPath(pts, W), symbol: new SimpleLineSymbol({ color: [...L, 0.95] as any, width: 2, cap: 'round', join: 'round' }), attributes: at })];
}

/** A verdict's text colour on the dark marker and tag (GroundGuideTokens TONE text). */
const TEXT_RGB: Record<CheckState, [number, number, number]> = { pass: [116, 220, 163], warn: [255, 180, 107], fail: [255, 138, 141], unchecked: [195, 203, 211] };
const markerUrl: Partial<Record<CheckState, string>> = {};
/**
 * A verdict's disc (the user's pick M2 of plan-builder-card-options.html): the card's icon on a dark disc ringed in the
 * verdict's colour, so the shape says Fail or Warn without the colour. Laid out with the tags by _drawLabels.
 */
const discUrl = (st: CheckState): string => (markerUrl[st] ??= Utils.svgToDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><circle cx="16" cy="16" r="14" fill="#14181d" fill-opacity="0.92" stroke="rgb(${RGB[st].join(',')})" stroke-width="2.5"/><g transform="translate(8 7.6)">${ICON_BODY[st]}</g></svg>`));
/** The plan's labels as pictures (one look in 2D and 3D), measured in the same font (planBuilder.map.labels; the user's pick A, 5 Dec 2026). */
const LABEL_FONT_PX = 12;
const LABEL_FAMILY = `'Segoe UI', system-ui, Arial, sans-serif`;
let labelCtx: CanvasRenderingContext2D | null | undefined;
const textPx = (t: string): number => {
  if (labelCtx === undefined) labelCtx = document.createElement('canvas').getContext('2d');
  if (!labelCtx) return Math.ceil(t.length * 6.8);
  labelCtx.font = `700 ${LABEL_FONT_PX}px ${LABEL_FAMILY}`;
  return Math.ceil(labelCtx.measureText(t).width);
};
const xmlEsc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const labelUrls = new Map<string, string>();
const rgba = (c: number[], a = 1) => `rgba(${c.join(',')},${a})`;
const svgText = (x: number, h: number, fill: string, text: string) => `<text x="${x}" y="${(h / 2 + LABEL_FONT_PX * 0.36).toFixed(1)}" fill="${fill}" font-family="${LABEL_FAMILY}" font-size="${LABEL_FONT_PX}" font-weight="700">${xmlEsc(text)}</text>`;
/** A posn's tag: its words on a dark box edged in the verdict's colour (the dock's look); w × h px. */
function tagUrl(text: string, st: CheckState, w: number, h: number): string {
  const key = `t|${st}|${w}|${h}|${text}`;
  let u = labelUrls.get(key);
  if (!u) labelUrls.set(key, (u = Utils.svgToDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="4" fill="#14181d" fill-opacity="0.94" stroke="${rgba(RGB[st], 0.8)}"/>${svgText(7, h, rgba(TEXT_RGB[st]), text)}</svg>`)));
  return u;
}
/** A late move's chip at its route's end: the verdict's icon and its minutes ("44 min"), or the icon alone; w × h px. */
function chipUrl(text: string, st: CheckState, w: number, h: number): string {
  const key = `c|${st}|${w}|${h}|${text}`;
  let u = labelUrls.get(key);
  if (!u) labelUrls.set(key, (u = Utils.svgToDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="${(h - 2) / 2}" fill="#14181d" fill-opacity="0.95" stroke="${rgba(RGB[st])}" stroke-width="2"/><g transform="translate(${text ? 4 : (w - 14) / 2} ${(h - 14) / 2}) scale(0.875)">${ICON_BODY[st]}</g>${text ? svgText(21, h, '#f1f3f6', text) : ''}</svg>`)));
  return u;
}
/**
 * A verdict for the placer (world points): a posn's disc on its outline's outer corner with the posn's one tag, or a late
 * move's chip at its route's end (a tag of its own only when no posn names it). `rank` orders them, fails first.
 */
interface LabelMark { key: string; kind: 'disc' | 'chip'; st: CheckState; at: XY; tag: string | null; chip: string; rank: number }
/** What the placer lays out: the marks, the plan's middle (the labels go away from it), the posns' middles, the unit symbols, small minutes for moves in time. */
interface LabelSpec { kind: 'status' | 'check'; marks: LabelMark[]; mid: XY; posns: XY[]; icons: XY[]; small: { at: XY; text: string }[] }
const TAG_H = 19, CHIP_H = 20, DISC_PX = 24;
/** Copy as Text for a crossing: the timeline from H, the bridge sites, his observers outside the bridgehead. */
const crossLines = (c: NonNullable<FittedLayout['fit']['crossing']>): string[] => [
  ...c.times.map((t) => `  ${hClock(t.atMin).padEnd(10)} ${t.label}`),
  ...c.bridges.map((b) => `  Bridge site: ${b.why}${b.movedM >= 100 ? ` (moved ${Math.round(b.movedM)} m)` : ''}`),
  `  Far side that sees the crossing places: ${c.observers.length} places, ${c.observers.filter((o) => !o.inside).length} outside the bridgehead`,
];
/** The GMA (deg, E +) route cards and night legs give magnetic bearings with (planBuilder.gmaDeg); null: grid and mils. */
const gmaOf = (v: unknown): number | null => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
/** A grid bearing as a route card gives it: grid degrees, mils (6400 to the circle) and magnetic when the GMA is set. */
const brgText = (gridDeg: number, gma: number | null): string => {
  const mils = String(Math.round((((gridDeg % 360) + 360) % 360) * 6400 / 360) % 6400).padStart(4, '0');
  const mag = gma === null ? null : Math.round(((((gridDeg - gma) % 360) + 360) % 360));
  return `${Math.round(gridDeg)} deg grid, ${mils} mils${mag === null ? '' : `, ${mag} deg mag`}`;
};
/** Copy as Text for an ambush, patrol or recce: the site and better sites, the route card, the OPs. */
/** The patrol's Night March chart as text: the march, then each leg (NightMarchRead on the route out). */
const nightLines = (s: NonNullable<FittedLayout['fit']['small']>, gma: number | null): string[] => {
  const n = s.night;
  if (!n) return [];
  return [`  Night March chart on the way out (${n.grid}): ${n.lengthM} m, ${n.paces} paces, ${n.moveMin} min on the move, ${n.marchMin} min with the Night March halts${n.thermalAtM !== null ? `; inside the En thermal sights ${n.thermalAtM ? `from ${n.thermalAtM} m` : 'the whole way'}` : ''}${n.nightAtM !== null ? `, the En night sights ${n.nightAtM ? `from ${n.nightAtM} m` : 'the whole way'}` : ''}`,
    ...n.legs.map((l) => `  Chart leg ${l.i}: ${brgText(l.gridDeg, gma)}, ${l.distM} m, ${l.paces} paces, ${l.min} min${l.sight !== 'none' ? ` (${l.sight} sights)` : ''}`),
    ...n.checks.map((c) => `  Chart: ${c}`)];
};
/** Copy as Text for a withdrawal: the programme from last light, the routes back. */
const wdrLines = (w: NonNullable<FittedLayout['fit']['withdrawal']>): string[] => [
  ...(w.times.length ? ['  PROGRAMME FROM LAST LIGHT (L), IBB s75 para 11 pp 379-380'] : []),
  ...w.times.map((t) => `  ${(t.atMin < 0 ? `L-${Math.abs(t.atMin)}` : `L+${t.atMin}`).padEnd(7)} ${t.label}`),
  ...w.routes.map((r) => `  ${r.label}: ${r.lengthM} m, ${r.min} min by ${r.by ?? 'night'}${r.seenPct !== null ? `, ${r.seenPct} % in the En view` : ''}`),
];
const smallLines = (s: NonNullable<FittedLayout['fit']['small']>, gma: number | null = null): string[] => {
  if (s.task === 'ambush') return [
    `  Site ${s.site?.score ?? '?'} / 100, laid as ${s.site?.shape ?? '?'} (the ground suits ${s.site?.groundShape ?? '?'})`,
    ...(s.site?.parts ?? []).map((p) => `    ${p.ok ? '+' : '-'} ${p.what} (${p.pts})`),
    ...(s.better ?? []).map((b) => `  Better site ${Math.abs(b.alongM)} m ${b.alongM < 0 ? 'up the Rd toward the En' : 'down the Rd'}: scores ${b.score} (${b.shape})`),
    ...(s.outlying ?? []).map((o) => `  ${o.label}: ${Math.abs(o.alongM)} m ${o.alongM < 0 ? 'up the Rd toward the En' : 'down the Rd'}, site ${o.score} / 100, sees ${o.seenPct} % of its stretch`),
  ];
  if (s.task === 'patrol') return [...nightLines(s, gma), ...(s.grid ? [`  Bearings grid (${s.grid})${gma === null ? '' : `, magnetic with GMA ${gma}`}`] : []), ...(s.legs ?? []).map((l) => `  ${l.way} leg ${l.i}: ${brgText(l.gridDeg, gma)}, ${l.distM} m, ${l.paces} paces, ${l.minDay} min by day / ${l.minNight} by night${l.feature ? `, ends at ${l.feature}` : ''}`)];
  return (s.ops ?? []).map((o) => `  ${o.label}: sees ${o.seenPct} % of ${s.screen ? 'the ground the En would watch you from' : 'the NAI'}, ${o.riseM === 0 ? 'level with' : o.riseM > 0 ? `${o.riseM} m above` : `${-o.riseM} m below`} it, ${o.cover ? 'in cover' : 'in the open'}`);
};

export class PlanBuildTab {
  private _box: HTMLElement;
  private _host: BuildTabHost;
  /** The host's slot in its tab bar for the mode switch (null: the switch gets a row of its own). */
  private _aside: HTMLElement | null = null;
  /** The types these layouts cannot use (a Bn not of four Coys, an AT Bn for a Coy plan): folded behind "+N not offered" until opened. */
  private _allTypes = false;
  private _settings: Record<string, any> = {};
  private _doc: DoctrineSet = { plan: planDoctrine as any, ocoka: ocokaDoctrine as any };
  private _families: Family[] = [];
  private _recipes = new Map<string, Recipe>();
  private _loadState: 'idle' | 'loading' | 'ready' | 'failed' = 'idle';
  private _loadError = '';
  private _recipesUrl = '';

  private _step = 1;
  private _task = 'defence';
  private _familyId = '';
  private _recipeId = '';
  /** Auto ranks the layouts where the plan rests and takes the best: the default (the user, 24 Nov 2026). */
  private _auto = true;
  private _detail: 'coy' | 'pl' = 'coy';
  private _alternates: 'visible' | 'hidden' | 'none' = 'hidden';
  private _altFromSettings = true;
  private _msg = '';
  private _result: SolveResult | null = null;
  private _destroyed = false;

  // terrain
  private _probe: PlanGroundProbe | null = null;
  private _probeState: 'off' | 'loading' | 'ready' | 'missing' = 'off';
  private _probeUrl = '';
  /** The bundle url found missing: not asked again until the url changes or the user asks (Retry in the footer). */
  private _probeMissingUrl = '';
  /** The threat marked in this tab (null: the Ground Guide's marker, else the enemy symbols when the setting says so). */
  private _ownThreat: XY | null = null;
  /**
   * The En front line or area drawn in this tab (Web Mercator; PlanEnFront), beside or instead of the point: a defence
   * faces it and follows its curvature, an attack's FUP, SL, assembly and BOF are checked to lie outside it.
   */
  private _enFront: EnFront | null = null;
  /** The sketch that draws or reshapes the En front (on the tab's layer); what it is doing now. */
  private _sketch: SketchViewModel | null = null;
  private _frontTool: 'line' | 'area' | 'edit' | null = null;
  /** Obj 2 of a two-phase attack marked by the user on the map (Web Mercator); it stands over any posn drawn or high ground. */
  private _obj2At: XY | null = null;
  private _armingObj2: { remove(): void } | null = null;
  /** The enemy symbols' side read for the threat (threat.fromEnemySymbols), kept a moment so a render does not re-read the map. */
  private _enemyThreat: { at: XY | null; n: number; t: number } | null = null;
  /** The panel is open (false: the map products are hidden with it). */
  private _visible = true;
  private _arming: { remove(): void } | null = null;
  private _armKey: ((e: KeyboardEvent) => void) | null = null;
  private _layer: GraphicsLayer | null = null;
  private _card: HTMLElement | null = null;
  // placement
  private _placing: { entry: PlanEntry; baseDoc: any; swapped: boolean } | null = null;
  private _restTimer: ReturnType<typeof setTimeout> | null = null;
  private _rest: { anchor: XY; bearing: number; screen: { x: number; y: number } | null; cursor?: XY | null } | null = null;
  private _ranked: Fitted[] = [];
  /** The last fit (at rest or on the click): what the Check step and Copy as Text show. */
  private _lastFit: Fitted | null = null;
  /** J's moves for this rest (plan metres by role), and the posns J has moved already. */
  private _manual: Record<string, XY> = {};
  private _jMoved = new Set<string>();
  private _jKey: ((e: KeyboardEvent) => void) | null = null;
  private _jNote = '';
  /** An ambush's KZ before each J (Shift+J goes back); the note the next rest shows after a J. */
  private _ambushFrom: XY[] = [];
  private _noteNext = '';
  /** Check step: this plan, or every layout of the family fitted at the same spot. */
  private _checkView: 'plan' | 'compare' | 'evidence' = 'plan';
  /** Compare's What differs (D2): on, and the two layouts it sets side by side (indexes in the ranked list). */
  private _cmpDiff = false;
  private _cmpPick: [number, number] = [0, 1];
  /** The places the Evidence view and Compare can light on the map, by key (filled as the Check step renders). */
  private _evAt = new Map<string, { at: EvAt; frame: FitFrame | null }>();
  private _hlTimer: ReturnType<typeof setTimeout> | null = null;
  private _compare: Fitted[] | null = null;
  /** The last fit's routes kept on the map after the placement (Check step). */
  private _routesShown = false;
  // the enemy and the ground (PlanContext): 'auto' = the doctrinal default / read off the bundle
  private _enEch: string = 'auto';
  private _enType: 'auto' | EnemyType = 'auto';
  private _ground: 'auto' | TerrainKind = 'auto';
  /** An attack by night: night rates, the Night March chart from the Assy Area to the FUP. */
  private _night = false;
  /** An attack in one or two phases (PlanPhase: Obj 2, the follow-up Coys round Obj 1, H2). */
  private _phases: 1 | 2 | 3 = 1;
  /** Tanks with the attack (PlanTanks): none, in the fire support role, or in close support (armour heavy). T cycles it while placing. */
  private _tanks: TankMode = 'none';
  /** Phase 2 by both follow-up Coys (no Bn reserve) or by C Coy with D Coy kept as the reserve; null: the doctrine's default. R flips it while placing. */
  private _ph2Coys: 1 | 2 | null = null;
  /** How phase 2 goes in, chosen by the user (null: attack.phase2.method). */
  private _ph2Method: 'through' | 'flank' | null = null;
  /** A Bn attack's arrows a Coy each (PlanCoyArrows), chosen by the user (null: planBuilder.coyArrows, on unless false). */
  private _coyArrowsSet: boolean | null = null;
  private _ph2 = new Map<string, Recipe>();
  /** Hostile units and posns on the map (Web Mercator), read once per placement for a two-phase attack's Obj 2. */
  private _enemyAt: XY[] | null = null;
  /** ITG designated on the map (Vital Gr / Imp Gr symbols, Web Mercator), read once per placement: posns beside them wrap them. */
  private _itgAt: { at: XY; label: string }[] | null = null;
  // ── the map groups while placing (PlanMapGroups; the user's picks, 5 Dec 2026) ──
  /** The groups shown (Shift + 1 2 3 6 7 8), set for the task they were first shown for (planBuilder.map.groups.start). */
  private _groups = new Set<MapGroupId>();
  private _groupsTask = '';
  /** X: whose approaches show, the En's onto Own or Own onto the En (one side at a time, the user's pick). */
  private _whose: Whose = 'en';
  /**
   * Q or the dock's Labels: the plan's words on the map (each posn's tag, the chips' minutes, the map groups' tags); off
   * leaves the marks (discs, chips) and the dock still lists every verdict. Not kept.
   */
  private _labels = true;
  /** What the placer laid out last (placed again when the view comes to rest after a zoom or pan) and the boxes it took (the map groups' tags keep off them). */
  private _labelSpec: LabelSpec | null = null;
  private _labelBoxes: Box[] = [];
  private _labelSeq = 0;
  private _statWatch: { view: any; h: { remove(): void } } | null = null;

  /** `: every group shown for now (not kept; ` again goes back). */
  private _allNow = false;
  private _mapLayer: GraphicsLayer | null = null;
  private _mapRead: MapGroupsRead | null = null;
  private _mapReadFit: Fitted | null = null;
  private _mapReadWhose: Whose | null = null;
  /** A read ran while tiles were on their way: read again when they arrive. */
  private _mapPending = false;
  private _mapTimer: ReturnType<typeof setTimeout> | null = null;
  /** The dock row whose item is lit. */
  private _lit: string | null = null;
  private _mapSyms: MapSyms | null = null;
  private _nmRules = nmRulesFrom(nightMarchDoctrine);
  // ambush, patrol, recce (PlanSmallOps over the Movement / Platoon Guides)
  private _movRules = movRulesFrom(movementDoctrine);
  /** A crossing (PlanCrossing): the Water engine's rules and the light the Annex Q times are taken for. */
  private _waterRules = waterRulesFrom(movementDoctrine);
  private _light: Light = 'dark';
  /** A crossing: his minefield assumed in front of the obstacle (IBB S47 para 6: the home side drawn back, Breach lanes). */
  private _mfCross = false;
  /** An attack: his protective minefield in front of the Obj (Annex Q: lanes breached before H). */
  private _mfAttk = false;
  /** A Div attack's preliminary operation on his outposts (PlanDivAttack.withDivOptions; GSP 1947 s19 para 13 d p 89). */
  private _divPrelim = false;
  /** A formation withdrawal's intermediate posns and who prepares a Div's new posn (PlanWithdrawalFmn.withWdrOptions; GSP 1947 p 145). */
  private _wdrIntPosns: 0 | 1 | 2 = 2;
  private _wdrNewPosnBy: 'fresh' | 'res' = 'fresh';
  /** A withdrawal: the delay the higher Comd orders, hours; null = the new posn's prep (PlanWithdrawalFmn.timeSpaceRow). */
  private _wdrDelayH: number | null = null;
  /** A Bde / Div withdrawal: lay the delay means (stay-behind parties, subsidiary belts, road denial band; withWdrOptions). */
  private _wdrMeans = false;
  /** A Bn delay: successive posns (MIB's normal method) or alternate posns, two groups leap-frogging (PlanDelay.withDelayTechnique). */
  private _delayTech: 'successive' | 'alternate' = 'successive';
  private _plRules = plRulesFrom(platoonDoctrine);
  private _speeds = footSpeeds();
  /** An ambush's target: wheeled, tanks or on foot (M walks it while placing). */
  private _mover: Mover = 'wheeled';
  /** The cursor while aiming (Web Mercator): a patrol's Obj, a recce's NAI. */
  private _cursor: XY | null = null;
  // the ORBAT (MS/Data/Orbat/PK): what the unit holds, the enemy's units, the engineer rates; null: not loaded
  private _orbat: OrbatSet | null = null;
  /**
   * The own unit type chosen (an ORBAT Bn-sized type: Mtn Inf Bn, MIB, a Rangers Wing ...); null: the family's. A Bn plan
   * is laid for it, a Coy plan for its rifle Coy and a Pl plan for that Coy's rifle Pl (PlanOrbat.unitForPlan).
   */
  private _unitId: string | null = null;
  /** The Bde type chosen for a Bde plan (Inf Bde, IIBG, Indep Mech Inf Bde Gp, IABG); null: the Inf Bde. */
  private _bdeId: string | null = null;
  /** The Div type chosen for a Div plan (Inf Div, Armd Div); null: the Inf Div. */
  private _divId: string | null = null;
  /** Tank Sqns grouped to a Bn defence (0 to 3 of an Armr Regt's Sqns): their leaguers beside the reserve (MIB p 68), the C Pen force at the tank rate. */
  private _defTanks = 0;
  /** The engineers with a defence (the minefield) or a crossing (bridging, the breach): an ORBAT unit; null: the doctrine's (one Fd Coy, Annex Q). */
  private _engrId: string | null = null;
  private _engrCache: EngrType[] | null = null;
  private get _engrTypes(): EngrType[] { return this._orbat ? (this._engrCache ??= ownEngrTypes(this._orbat)) : []; }
  /** How many of an engineer Bn's Coys go to this plan (0: the whole Bn): the rest go to the other Bns. */
  private _engrCoys = 0;
  private get _engr(): EngrType | null {
    const e = this._engrId ? this._engrTypes.find((x) => x.id === this._engrId) ?? null : null;
    return e && this._engrCoys ? engrShare(e, this._engrCoys) : e;
  }
  /** A Coy screen held by a Recce Sqn (its AFV Tps the posts) instead of a rifle Coy. */
  private _recceScreen = false;
  /** The artillery with a Bn plan (an ORBAT Regt or Bty: Fd, Med, Med (SP), Mtn, Hy); null: none drawn. */
  private _artyId: string | null = null;
  private _artyCache: ArtyType[] | null = null;
  private get _artyTypes(): ArtyType[] { return this._orbat ? (this._artyCache ??= ownArtyTypes(this._orbat)) : []; }
  private _divArtyCache: ArtyType[] | null = null;
  /** The AD over the plan's vulnerable points (an ORBAT AD Bty, or Regt with a Div plan); null: none drawn. */
  private _adId: string | null = null;
  private _adCache: AdType[] | null = null;
  /**
   * G while the plan rests: the gun area sited by the Gun Deployment finder (its own bundle reader, as the Gun Deployment
   * tool opens it); the row it gives, for the recipe it was sited on; a run waiting for tiles.
   */
  private _gunBundle: SiteBundle | null = null;
  private _gunBundleUrl = '';
  private _gunWeapons: GunWeapon[] | null = null;
  /** G's result: the Gun site row; on mountain ground the section sites for each gun-area role (world metres). */
  private _gunSite: { key: string; row: Check; secs?: { role: string; name: string; rings: [number, number][][]; labels?: string[] }[] } | null = null;
  private _gunWanted = false;
  private readonly _gunR = gunRulesFrom(gunDoctrine as any);
  /** An inundation belt in front of a Bn defence (0: none), the water fed in, the soil (PlanEngr.inundation). */
  private _inundYds: 0 | 300 | 500 | 1000 = 0;
  private _cusecs: 50 | 100 | 150 = 100;
  /** An advance: report lines at least this far apart (km), the march's H (the user, 19 Nov 2026: settable, these defaults). */
  private _rlApartKm: 1 | 2 | 3 = 1;
  private _hAt: 'first' | 'last' | 'now' = 'first';
  private _soil: InundSoil = ((s: string) => (INUND_SOILS as readonly string[]).includes(s) ? (s as InundSoil) : 'loam')(String((planDoctrine as any).inundation?.soilDefault?.value ?? 'loam'));
  /**
   * The artillery a plan may take: a Regt or Bty with a Coy, Bn or Bde defence or attack and a Bn or Bde crossing; a Div Arty (its
   * Regts, one gun area each) with a Div crossing; none with the rest.
   */
  private _artyList(r: Recipe): ArtyType[] {
    if (!this._orbat) return [];
    if (r.task === 'crossing' || (r.task === 'defence' && r.echelon === '21')) return r.echelon === '21' ? (this._divArtyCache ??= ownDivArties(this._orbat, this._artyTypes)) : this._artyTypes;
    return ['15', '16', '18'].includes(r.echelon) && (r.task === 'defence' || r.task === 'attack') ? this._artyTypes : [];
  }
  /** The Gun Deployment doctrine's figures the gun area is laid by (GunDoctrine.json). */
  private _artyDoc: ArtyDoctrine = (() => {
    const R = gunRulesFrom(gunDoctrine as any);
    const pct = (v: number) => `${Math.round(v * 100)} %`;
    return {
      defMinM: R.front.def.minM.value, attkMinM: R.front.attk.minM.value, defMaxFrac: R.front.def.maxFrac.value, attkMaxFrac: R.front.attk.maxFrac.value,
      regtM: [R.areas.regt.frontM.value, R.areas.regt.depthM.value], btyM: [R.areas.bty.frontM.value, R.areas.bty.depthM.value],
      room: [R.room.okShare.value, R.room.minShare.value],
      src: { band: `GunDoctrine front: at least ${(R.front.def.minM.value / 1000).toFixed(1)} km behind in defence (${R.front.def.minM.basis}), ${(R.front.attk.minM.value / 1000).toFixed(1)} km in an attack (${R.front.attk.minM.basis}), at most ${pct(R.front.def.maxFrac.value)} of the planning range (${R.front.def.maxFrac.basis})`, area: `gun area ${R.areas.regt.frontM.value} x ${R.areas.regt.depthM.value} m a Regt (${R.areas.regt.frontM.basis}), ${R.areas.bty.frontM.value} x ${R.areas.bty.depthM.value} m a Bty (${R.areas.bty.frontM.basis}; GunDoctrine areas)` },
    };
  })();
  /** The Bn-sized types the ORBAT offers, and the AT Bns whose Coys can be grouped (read once per load). */
  private _typesCache: OwnType[] | null = null;
  private get _types(): OwnType[] { return this._orbat ? (this._typesCache ??= ownBnTypes(this._orbat)) : []; }
  private _atCache: AtType[] | null = null;
  private get _atTypes(): AtType[] { return this._orbat ? (this._atCache ??= ownAtTypes(this._orbat)) : []; }
  /** The AT Bn whose ATGM Coys are grouped to a Bn defence (an ORBAT id: LAT, HAT); null: none. */
  private _atId: string | null = null;
  /** How many of its Coys are grouped (1 to its 3). */
  private _atCoys = 1;
  /** Where the plan last rested or was placed (anchor, bearing, aim): Compare and Copy as Text fit there again after a chip changes. */
  private _lastSpot: { anchor: XY; bearing: number; cursor: XY | null } | null = null;
  /** The fit and result before this placement (a cancel puts them back), and the fit of the last copy placed in it. */
  private _preFit: { fit: Fitted | null; result: SolveResult | null } | null = null;
  private _placedFit: Fitted | null = null;
  /** G's bundle reader opening (configure in flight). */
  private _gunPending: Promise<SiteBundle | null> | null = null;
  /** A second Place while the last built plan is on the map replaces it (default) or adds another. */
  private _replaceLast = true;
  /** Copy as Text could not reach the clipboard: the text shown to select by hand. */
  private _fallbackText: string | null = null;
  /** Recipes loaded of all (the loading line). */
  private _loadCount = { done: 0, total: 0 };
  /** Compare is fitting (a frame is given to paint "Fitting n layouts…" first). */
  private _compareBusy = false;
  /** The Options fold is open. */
  private _optsOpen = false;
  /** The key notice at the foot of the screen while placing. */
  private _note: HTMLElement | null = null;
  private _noteTimer: ReturnType<typeof setTimeout> | null = null;
  private _noteHideTimer: ReturnType<typeof setTimeout> | null = null;
  // Check my plan (Phase 5)
  private _mode: 'build' | 'check' = 'build';
  private _checkScope: 'selected' | 'last' | 'all' = 'selected';
  /** The user picked the scope (else it follows what there is: the selection, else the last placement). */
  private _scopeChosen = false;
  private _checkRecs: DrawnRead['records'] | null = null;
  private _checkNote = '';
  private _checkKinds: Record<string, PosnKind> = {};
  private _check: CheckReport | null = null;
  private _checkTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(box: HTMLElement, host: BuildTabHost) {
    this._box = box;
    this._host = host;
    this._box.addEventListener('click', this._onClick);
    this._box.addEventListener('change', this._onChange);
    this._box.addEventListener('mouseover', this._onHover);
    this._aside = host.aside?.() ?? null;
    this._aside?.addEventListener('click', this._onClick);
  }

  /** The last Check my plan report, or null (read by the Aprc engine for Own Sit, Courses and the Plan). */
  public get lastCheck(): CheckReport | null {
    return this._check;
  }

  public setSettings(settings: Record<string, any>): void {
    const prevOrbat = this._orbatUrl();
    const prevArrows = this._coyArrows;
    this._settings = settings ?? {};
    // the map groups read the ground again with the new reach / heights (planBuilder.map.groups)
    this._mapReadFit = null;
    // planBuilder.coyArrows switched (and no chip chosen): the plan drawn again with or without the Coy arrows
    if (this._loadState === 'ready' && this._coyArrows !== prevArrows) this._solve();
    const create = this._settings.alternates?.create;
    if (this._altFromSettings && (create === 'visible' || create === 'hidden' || create === 'none')) this._alternates = create;
    const url = String(this._settings.recipesUrl || DEFAULT_RECIPES_URL).replace(/\/+$/, '');
    if (url !== this._recipesUrl) { this._recipesUrl = url; this._loadState = 'idle'; }
    // a new ORBAT url: the ORBAT read again (the recipes stay)
    else if (this._loadState === 'ready' && this._orbatUrl() !== prevOrbat) void this._loadOrbat().then(() => { if (!this._destroyed) { this._solve(); this._render(); } });
    if (this._settings.useTerrain === false) this._closeProbe();
    // Auto switched off: the chosen layout stands
    if (!this._autoOn) this._auto = false;
    this._enemyThreat = null;
    if (this._box.isConnected && !this._box.hidden) this.shown();
    else this._redrawMap();
    // planBuilder.dock.height changed (Ctrl+K): the dock up now takes it
    const dockBox = this._card ? this._host.container() : null;
    if (this._card && dockBox) this._dockCard(this._card, dockBox);
  }

  /** Auto may rank the layouts (planBuilder.auto.enabled). */
  private get _autoOn(): boolean { return this._settings.auto?.enabled !== false; }

  private _orbatUrl(): string { return String(this._settings?.orbatUrl || DEFAULT_ORBAT_URL).replace(/\/+$/, ''); }

  /** The tab came into view: load the recipes (and the terrain bundle when it is wanted) once, then draw. */
  public shown(): void {
    if (this._loadState === 'idle') void this._load();
    if (this._settings.useTerrain !== false) void this._openProbe();
    this._render();
  }

  /**
   * The map switched between 2D and 3D: the overlay layer moves to the new view with what it showed (the threat marker,
   * Check my plan's rings, routes shown): its graphics are in Web Mercator and draw in either.
   */
  public viewChanged(): void {
    const old = this._layer;
    const gs = old ? old.graphics.toArray() : [];
    if (old) { old.graphics.removeAll(); old.destroy(); }
    this._layer = null;
    const oldMap = this._mapLayer;
    const gm = oldMap ? oldMap.graphics.toArray() : [];
    if (oldMap) { oldMap.graphics.removeAll(); oldMap.destroy(); }
    this._mapLayer = null;
    this._disarm();
    try { this._sketch?.destroy(); } catch { /* gone */ }
    this._sketch = null;
    this._frontTool = null;
    const layer = this._layerOn();
    if (layer && gs.length) layer.addMany(gs);
    if (gm.length) this._mapLayerOn()?.addMany(gm);
    this._drawThreat();
  }

  /** The Mgr panel closed (false) or opened (true): the tab's map products hide and come back with it. */
  public setVisible(on: boolean): void {
    this._visible = on;
    if (!on) { this._disarm(); this._hideNote(); }
    if (this._layer) this._layer.visible = on;
    if (this._mapLayer) this._mapLayer.visible = on;
  }

  public destroy(): void {
    this._destroyed = true;
    this._removeNote();
    this._box.removeEventListener('click', this._onClick);
    this._box.removeEventListener('change', this._onChange);
    this._box.removeEventListener('mouseover', this._onHover);
    if (this._hlTimer) clearTimeout(this._hlTimer);
    this._box.innerHTML = '';
    this._aside?.removeEventListener('click', this._onClick);
    if (this._aside) this._aside.innerHTML = '';
    this._aside = null;
    this._endPlacing();
    this._disarm();
    if (this._checkTimer) clearTimeout(this._checkTimer);
    this._checkTimer = null;
    this._closeProbe();
    try { this._sketch?.destroy(); } catch { /* gone */ }
    this._sketch = null;
    this._layer?.destroy();
    this._layer = null;
    if (this._mapTimer) clearTimeout(this._mapTimer);
    this._mapLayer?.destroy();
    this._mapLayer = null;
    this._removeCard();
    this._statWatch?.h.remove();
    this._statWatch = null;
  }

  // ── recipes ──────────────────────────────────────────────────────────────────────────────────────────────────
  private async _load(): Promise<void> {
    this._loadState = 'loading';
    this._render();
    const base = this._recipesUrl || DEFAULT_RECIPES_URL;
    try {
      const get = async (u: string) => {
        const r = await fetch(u);
        if (!r.ok) throw new Error(`HTTP ${r.status} for ${u}`);
        return r.json();
      };
      const index = await get(`${base}/index.json`);
      const fams: Family[] = Array.isArray(index?.families) ? index.families : [];
      // every recipe at once, the count on the loading line
      const ids = [...new Set(fams.flatMap((f) => f.recipes ?? []))];
      this._loadCount = { done: 0, total: ids.length };
      this._render();
      let painted = 0;
      const got = await Promise.all(ids.map(async (id) => {
        try { return (await get(`${base}/${id}.json`)) as Recipe; }
        catch (e) { this._host.log(`Recipe ${id}: ${e instanceof Error ? e.message : String(e)}`, false); return null; }
        finally {
          this._loadCount.done++;
          // one render a frame at most
          if (!painted && !this._destroyed) painted = requestAnimationFrame(() => { painted = 0; if (this._loadState === 'loading') this._render(); });
        }
      }));
      if (painted) cancelAnimationFrame(painted);
      const loaded = got.filter((r): r is Recipe => !!r);
      if (this._destroyed) return;
      const good: Recipe[] = [];
      for (const r of loaded) {
        const bad = validateRecipe(r, { doc: this._doc, symbols: symbolMeta as any, file: `${r?.id}.json` }).filter((i) => i.level === 'fail');
        if (bad.length) this._host.log(`Recipe ${r?.id} left out: ${bad.map((b) => b.msg).join('; ')}`, false);
        else good.push(r);
      }
      for (const i of validateFamilies(good).filter((x) => x.level === 'fail')) this._host.log(`Recipes: ${i.msg}`, false);
      this._recipes = new Map(good.map((r) => [r.id, r]));
      this._families = fams.map((f) => ({ ...f, recipes: (f.recipes ?? []).filter((id) => this._recipes.has(id)) })).filter((f) => f.recipes.length);
      await this._loadOrbat();
      if (this._destroyed) return;
      this._loadState = 'ready';
      this._host.log(`Intelligent Deployment: ${good.length} recipes in ${this._families.length} families`, true);
      this._pickDefaults();
    } catch (e) {
      this._loadState = 'failed';
      this._loadError = e instanceof Error ? e.message : String(e);
      this._host.log(`Intelligent Deployment: recipes not loaded (${this._loadError})`, false);
    }
    this._render();
  }

  /**
   * The ORBAT files: every own arm as one list (a Bde's Sig Coy or Armr Regt is in another arm's file), the enemy,
   * the weapons, the engineer tables. inf.json, en.json and weapons.json must be there; an arm file that is missing
   * is said and left out. No ORBAT at all: the doctrine figures stand, said so.
   */
  private async _loadOrbat(): Promise<void> {
    const base = this._orbatUrl();
    this._typesCache = null;
    this._atCache = null;
    this._artyCache = null;
    this._divArtyCache = null;
    this._adCache = null;
    this._engrCache = null;
    this._ph2.clear();
    try {
      const get = async (f: string) => { const r = await fetch(`${base}/${f}`); if (!r.ok) throw new Error(`HTTP ${r.status} for ${f}`); return r.json(); };
      const [inf, ...arms] = OWN_ORBAT_FILES;
      const [infDoc, en, weapons, ...armDocs] = await Promise.all([get(inf), get('en.json'), get('weapons.json'), ...arms.map((f) => get(f).catch(() => null))]);
      const missing = arms.filter((_, i) => !armDocs[i]);
      const engr = armDocs[arms.indexOf('engr.json')], avn = armDocs[arms.indexOf('avn.json')];
      this._orbat = { own: mergeOwn([infDoc?.units, ...armDocs.map((d) => d?.units)]), en: en?.units ?? [], weapons: weapons?.weapons ?? [], engrData: engr?.engrData ?? [], avnData: avn?.avnData ?? [] };
      this._host.log(`Intelligent Deployment: ORBAT ${this._orbat.own.length} own units of ${OWN_ORBAT_FILES.length - missing.length} arms and ${this._orbat.en.length} enemy units${missing.length ? ` (not found: ${missing.join(', ')})` : ''}`, true);
    } catch (e) {
      this._orbat = null;
      this._host.log(`Intelligent Deployment: no ORBAT at ${base} (${e instanceof Error ? e.message : String(e)}): doctrine figures only`, false);
    }
  }

  /** What a layout wants of its unit: a Bn plan its Coys (4), a Coy plan its Pls (3); 0: nothing to count. */
  private _needOf(recipe: Recipe): number {
    if (recipe.echelon !== '16' && recipe.echelon !== '15') return 0;
    const sub = recipe.echelon === '16' ? '15' : '14';
    return recipe.forCoys ?? (recipe.slots.filter((s) => s.echelon === sub && FOOTPRINT_ROLES.has(s.kind)).length || (recipe.echelon === '16' ? 4 : 3));
  }

  /**
   * The layouts of a family the unit type can use. A Bn family holds layouts for four Coys and for three (Lt Cdo): the
   * ones shown are for the type chosen, else for four. Other families show every layout.
   */
  private _famIds(fam: Family | undefined): string[] {
    if (!fam) return [];
    if (fam.echelon !== '16') return fam.recipes;
    const need = (id: string) => { const r = this._recipes.get(id); return r ? this._needOf(r) : 4; };
    const counts = new Set(fam.recipes.map(need));
    if (counts.size < 2) return fam.recipes;
    const t = this._unitId ? this._types.find((x) => x.id === this._unitId) : null;
    const want = t && counts.has(t.coys) ? t.coys : need(fam.recipes.find((id) => !this._recipes.get(id)?.forCoys) ?? fam.recipes[0]);
    return fam.recipes.filter((id) => need(id) === want);
  }

  /** The Coy counts a family's layouts are for (a Bn family: 4, and 3 where it has 3-Coy layouts). */
  private _famNeeds(fam: Family | undefined): Set<number> {
    return new Set((fam?.recipes ?? []).map((id) => { const r = this._recipes.get(id); return r ? this._needOf(r) : 4; }));
  }

  /**
   * The own unit the recipe is laid for (ORBAT): the type chosen (a Bn plan the type itself, a Coy or Pl plan its rifle
   * Coy or Pl; a Bde plan the Bde type), else the family's, else the standard one. A type these layouts cannot use
   * (a 3-Coy Bn for a 4-Coy layout) is not taken.
   */
  private _unit(recipe: Recipe | null | undefined): UnitBrief | null {
    if (!recipe || !this._orbat) return null;
    const fam = this._families.find((f) => f.recipes.includes(baseId(recipe.id)));
    const preferred = recipe.screenBy ? 'armr-recce-sqn' : recipe.unit ?? fam?.unit;
    const t = this._unitId && !recipe.screenBy ? this._types.find((x) => x.id === this._unitId) : null;
    const type = t && typeFits(t, recipe.echelon, this._needOf(recipe)) ? t.id : null;
    const b = brief(this._orbat, unitForPlan(this._orbat, recipe.echelon, { type, bde: this._bdeId, div: this._divId, preferred })) ?? brief(this._orbat, ownUnitFor(recipe.echelon, preferred));
    // a Bn defence groups AT Coys, a Coy defence ATGM Pls
    return this._atGrouped(recipe) ? withAtGroup(this._orbat, b, this._atId, this._atCoys, recipe!.echelon === '15') : b;
  }

  /** The AT grouping applies to a Bn defence: LAT / HAT Coys grouped to it add their ATGM pairs on the tank approaches. */
  private _atGrouped(recipe: Recipe | null | undefined): boolean {
    return !!this._atId && !!recipe && (((recipe.echelon === '16' || recipe.echelon === '15') && recipe.task === 'defence') || (recipe.echelon === '16' && recipe.task === 'attack'));
  }

  /** The enemy's unit in the ORBAT for the recipe's enemy (Sec 13). */
  private _enUnit(recipe: Recipe, kind: TerrainKind | null): UnitBrief | null {
    if (!this._orbat) return null;
    const e = this._enemyFor(recipe, kind);
    return brief(this._orbat, enUnitFor(e.echelon, e.type, kind));
  }

  /** The doctrine with the unit's own weapon ranges (ORBAT), and the symbol catalogue. */
  private _ctx(recipe: Recipe | null | undefined) {
    return { doc: doctrineForUnit(this._doc, this._unit(recipe)), symbols: symbolMeta as any };
  }

  /** The recipe for an id (with or without the two-phase suffix): the two-phase version when Phases is 2. */
  private _rcp(id: string): Recipe | undefined {
    const t = this._rcpBase(id);
    const a = t && this._artyId ? this._artyList(t).find((x) => x.id === this._artyId) : null;
    let g = t;
    if (t && a) {
      const key = `${t.id}:gun:${a.id}`;
      g = this._ph2.get(key);
      if (!g) { g = withArty(t, this._doc, artyOnPlan(a, t.task, this._artyDoc)); this._ph2.set(key, g); }
    }
    // AD round its vulnerable points, the gun areas among them (PlanAD), last
    const d = g && this._adId ? this._adList(g).find((x) => x.id === this._adId) : null;
    if (!g || !d) return g;
    // sited for the ground set in the tab (the desert has its own order of VPs, DW p 63); Auto: the plains order until read
    const adGround = this._ground === 'auto' ? null : this._ground;
    const dk = `${g.id}:ad:${d.id}:${adGround ?? 'auto'}`;
    let x = this._ph2.get(dk);
    if (!x) { x = withAd(g, this._doc, adOnPlan(d, this._doc, adGround)); this._ph2.set(dk, x); }
    return x;
  }

  /**
   * The AD a plan may take: its Btys with a Bn or Bde plan, its Regts with a Div plan; none with a plan that has no
   * vulnerable point (a bridge, a gun area, an HQ, an Assy area, a reserve) or is not a defence, attack or crossing.
   */
  private _adList(r: Recipe): AdType[] {
    if (!this._orbat || !['defence', 'attack', 'crossing'].includes(r.task) || !['16', '18', '21'].includes(r.echelon)) return [];
    const all = (this._adCache ??= ownAdTypes(this._orbat, this._doc));
    if (!vpsOf(r, this._doc).length && !this._artyId) return [];
    return all.filter((t) => (r.echelon === '21' ? t.unit === 'regt' : t.unit === 'bty'));
  }

  /** The recipe with the choices that change its slots, before the artillery: his minefield, tanks, two phases. */
  private _rcpBase(id: string): Recipe | undefined {
    const base = this._recipes.get(baseId(id));
    // a Coy screen by a Recce Sqn (PlanSmallOps.withRecceScreen), cached
    if (base?.layout === 'screen' && this._recceScreen && this._orbat) {
      const sq = recceSqnOf(this._orbat);
      if (!sq) return base;
      const key = `${base.id}:rcs`;
      let v = this._ph2.get(key);
      if (!v) { v = withRecceScreen(base, this._doc, sq); this._ph2.set(key, v); }
      return v;
    }
    // an advance: its march serials from the ORBAT and the Move Planner's road rules (PlanAdvance.marchFromOrbat), the
    // report lines' spacing and the march's H as set
    // a Bde / Div withdrawal: its intermediate posns and who prepares the new posn (PlanWithdrawalFmn.withWdrOptions), cached
    // and the delay the higher Comd orders (Recipe.wdrDelayH; OOW3 p 10 para 6 c)
    // a C Tps battle with the delay the higher Comd orders (PlanCtps Delay row; SZ Battle p 26 para 41 f), cached
    if (base && isCtpsLayout(base.layout) && this._wdrDelayH !== null) {
      const key = `${base.id}:delay:${this._wdrDelayH}`;
      let v = this._ph2.get(key);
      if (!v) { v = { ...base, wdrDelayH: this._wdrDelayH }; this._ph2.set(key, v); }
      return v;
    }
    // a Bn delay on alternate posns (PlanDelay.withDelayTechnique), cached
    if (base?.layout === 'delay' && this._delayTech === 'alternate') {
      const key = `${base.id}:alt`;
      let v = this._ph2.get(key);
      if (!v) { v = withDelayTechnique(base, 'alternate'); this._ph2.set(key, v); }
      return v;
    }
    if (base?.task === 'withdrawal' && base.layout !== 'delay' && base.layout !== 'by-day') {
      let v: Recipe = base;
      if (isFmnWithdrawal(base) && (this._wdrIntPosns !== 2 || this._wdrMeans || (this._wdrNewPosnBy === 'res' && base.echelon === '21'))) {
        const key = `${base.id}:wdr:${this._wdrIntPosns}:${this._wdrNewPosnBy}:${this._wdrMeans ? 'm' : ''}`;
        let w = this._ph2.get(key);
        if (!w) { w = withWdrOptions(base, this._doc, { intPosns: this._wdrIntPosns, newPosnBy: this._wdrNewPosnBy, means: this._wdrMeans }); this._ph2.set(key, w); }
        v = w;
      }
      if (this._wdrDelayH !== null) {
        const key = `${v.id}:delay:${this._wdrDelayH}`;
        let d = this._ph2.get(key);
        if (!d) { d = { ...v, wdrDelayH: this._wdrDelayH }; this._ph2.set(key, d); }
        v = d;
      }
      if (v !== base) return v;
    }
    if (base?.task === 'advance') {
      if (!this._orbat) return { ...base, advance: { rlApartM: this._rlApartKm * 1000, hAt: this._hAt } };
      const key = `${base.id}:mv:${this._rlApartKm}:${this._hAt}`;
      let v = this._ph2.get(key);
      if (!v) { const m = marchFromOrbat(this._orbat, moveDoctrine); v = { ...base, ...(m ? { march: m } : {}), advance: { rlApartM: this._rlApartKm * 1000, hAt: this._hAt } }; this._ph2.set(key, v); }
      return v;
    }
    // a crossing with his minefield assumed (PlanCrossing.withMinefield), cached like the attack's variants
    if (base?.task === 'crossing') {
      let m: Recipe = base;
      if (this._mfCross) {
        const key = `${base.id}:mf`;
        m = this._ph2.get(key) ?? withMinefield(base, this._doc);
        this._ph2.set(key, m);
      }
      const e = this._engr;
      if (!e || !this._orbat) return m;
      const ek = `${m.id}:en:${e.id}:${this._engrCoys}`;
      let x = this._ph2.get(ek);
      if (!x) { x = { ...m, id: `${m.id}-en`, name: `${m.name}, ${e.name}`, engr: { ...e, kinds: bridgeKinds(this._orbat.engrData ?? []) } }; this._ph2.set(ek, x); }
      return x;
    }
    // tank Sqns grouped to a Bn defence (PlanTanks.withDefTanks), cached like the attack's variants
    if (base?.task === 'defence' && (base.echelon === '16' || base.echelon === '15')) {
      let d: Recipe = base;
      if (this._defTanks && this._tankSqn) {
        const key = `${base.id}:dt${this._defTanks}`;
        d = this._ph2.get(key) ?? withDefTanks(base, this._doc, this._defTanks, this._tankSqn);
        this._ph2.set(key, d);
      }
      // an inundation belt in front of a Bn defence (PlanEngr.withInundation)
      if (!this._inundYds || base.echelon !== '16') return d;
      const ik = `${d.id}:inu:${this._inundYds}:${this._cusecs}:${this._soil}`;
      let u = this._ph2.get(ik);
      if (!u) { u = withInundation(d, this._doc, { beltYds: this._inundYds, cusecs: this._cusecs, soil: this._soil }); this._ph2.set(ik, u); }
      return u;
    }
    // a Div attack: the preliminary operation and Ph 2 by the Div reserve (PlanDivAttack.withDivOptions), cached
    if (base?.task === 'attack' && base.echelon === '21') {
      const ph: 1 | 2 = this._phases >= 2 ? 2 : 1;
      if (ph === 1 && !this._divPrelim) return base;
      const key = `${base.id}:div:${ph}:${this._divPrelim}`;
      let v = this._ph2.get(key);
      if (!v) { v = withDivOptions(base, this._doc, { phases: ph, prelim: this._divPrelim }); this._ph2.set(key, v); }
      return v;
    }
    // a 3-Coy attack (Lt Cdo) has no Coy left for a second phase: one phase
    // phases are laid with Coys of a Bn (PlanPhase: C, D Coys round Obj 1): a Coy or Bde attack, and a 3-Coy Bn, in one phase
    const phases = base?.forCoys === 3 || (base && base.echelon !== '16') ? 1 : this._phases;
    if (!base || base.task !== 'attack' || (phases < 2 && this._tanks === 'none' && !this._mfAttk)) return base;
    const e = this._mfAttk ? this._engr : null;
    const coys = this._coys, how = this._ph2How, key = `${base.id}:${phases}:${coys}:${how}:${this._tanks}:${this._mfAttk}:${e?.id ?? ''}:${this._engrCoys}`;
    let t = this._ph2.get(key);
    if (!t) {
      t = phases === 2 ? twoPhaseRecipe(base, this._doc, undefined, coys, how) : phases === 3 ? threePhaseRecipe(twoPhaseRecipe(base, this._doc, undefined, coys, how), this._doc) : base;
      // his minefield in front of the Obj, then tanks with phase 1 (PlanTanks), after the second phase is laid
      if (this._mfAttk) t = withAttackMinefield(t, this._doc);
      t = withTanks(t, this._doc, this._tanks, this._tankSqn);
      // the engineers who breach it (their Pls, TAMs; the p 450 table)
      if (e && this._orbat) t = { ...t, id: `${t.id}-en`, engr: { ...e, kinds: bridgeKinds(this._orbat.engrData ?? []), engrData: this._orbat.engrData } as any };
      this._ph2.set(key, t);
    }
    return t;
  }

  /** The tank Sqn with an attack, from the ORBAT's Armr Regt (null: not loaded; the doctrine's Sqn without counts). */
  private get _tankSqn(): TankSqn | null { return this._orbat ? tankSqnOf(this._orbat) : null; }

  private _tanksWord(m: TankMode = this._tanks): string {
    return m === 'close' ? 'tanks in close sp (armour heavy)' : m === 'fire' ? 'tanks in fire sp (infantry heavy)' : 'no tanks';
  }

  /** T while placing (or the Tanks chips): no tanks, fire sp, close sp. */
  private _setTanks(m: TankMode): void {
    this._tanks = m;
    this._swapPlan(`T: ${this._tanksWord(m)}`);
  }

  /** Phase 2's follow-up Coys: the user's choice, else attack.phase2.coys. */
  private get _coys(): 1 | 2 {
    return this._ph2Coys ?? (Number(doctrineAt(this._doc, 'attack.phase2.coys')) === 1 ? 1 : 2);
  }

  private _coysWord(c: 1 | 2 = this._coys): string { return c === 2 ? 'C, D Coys (no Bn reserve)' : 'C Coy, D Coy the reserve'; }

  /** How phase 2 goes in: the user's choice, else attack.phase2.method (through Obj 1 over PH-I, the user's traces). */
  private get _ph2How(): 'through' | 'flank' {
    return this._ph2Method ?? (String(doctrineAt(this._doc, 'attack.phase2.method') ?? 'through') === 'flank' ? 'flank' : 'through');
  }
  private _howWord(m: 'through' | 'flank' = this._ph2How): string { return m === 'through' ? 'through Obj 1 over PH-I' : 'round Obj 1 onto the flank'; }

  /** A Bn attack's arrows a Coy each: the user's choice, else planBuilder.coyArrows (on unless false). */
  private get _coyArrows(): boolean { return this._coyArrowsSet ?? this._settings.coyArrows !== false; }

  /** The Coy arrows chips: an arrow a Coy (the traces) or the one Bn axis. */
  private _setCoyArrows(on: boolean): void {
    this._coyArrowsSet = on;
    this._swapPlan(on ? 'Coy arrows: an arrow a Coy' : 'Coy arrows off: one Bn axis a phase');
  }

  /** B while placing (or the Ph 2 from chips): phase 2 through Obj 1 over the phase line, or round its flank. */
  private _setPh2How(m: 'through' | 'flank'): void {
    this._ph2Method = m;
    this._swapPlan(`B: phase 2 ${this._howWord(m)}`);
  }

  /** An attack is being built (the P key applies). */
  private get _isAttack(): boolean { return this._recipes.get(baseId(this._recipeId))?.task === 'attack'; }

  /** A crossing is being built (PlanCrossing). */
  private get _isCrossing(): boolean { return this._recipes.get(baseId(this._recipeId))?.task === 'crossing'; }
  /** An advance to contact is being built (PlanAdvance): aimed along the axis. */
  private get _isAdvance(): boolean { return this._recipes.get(baseId(this._recipeId))?.task === 'advance'; }
  private get _isWithdrawal(): boolean { return this._recipes.get(baseId(this._recipeId))?.task === 'withdrawal'; }

  /** An ambush, patrol or recce is being built (PlanSmallOps; the M key, the aim point). */
  private get _isSmall(): boolean { return SMALL_TASKS.includes(this._recipes.get(baseId(this._recipeId))?.task ?? ''); }
  private get _smallTask(): string { return this._isSmall ? this._recipes.get(baseId(this._recipeId))!.task : ''; }
  /** The recce laid as a screen (IC s73): the click is the Wdr RV in the main posn. */
  private get _isScreen(): boolean { return this._isSmall && this._recipes.get(baseId(this._recipeId))?.layout === 'screen'; }

  /** A patrol's Obj or a recce's NAI follows the cursor while aiming: the aimed distance, ground metres. */
  private _aimM(anchor: XY, cursor: XY | null): number | null {
    if (!cursor || this._smallTask === 'ambush') return null;
    const d = GeoTools.mapUnitsToMeters(Math.hypot(cursor.x - anchor.x, cursor.y - anchor.y), new Point({ x: anchor.x, y: anchor.y, spatialReference: MERC }));
    return d > 50 ? d : null;
  }

  /** M while placing (or the Target chips): the ambush's target. */
  private _setMover(m: Mover): void {
    this._mover = m;
    this._swapPlan(`M: target ${MOVER_LABEL[m].toLowerCase()}`);
  }

  /** A two-phase attack is being built (the R key and the card's hint apply). */
  private get _isPh2(): boolean { return this._phases >= 2 && this._isAttack && this._result?.recipe?.echelon === '16' && !this._result?.recipe?.forCoys; }

  /**
   * R while placing (or the Ph 2 by chips): phase 2 by both follow-up Coys or by C Coy with D Coy kept as the reserve.
   * The plan is solved again; while placing, the ghost is swapped for the new one and, at rest, fitted again on the spot.
   */
  private _setCoys(c: 1 | 2): void {
    this._ph2Coys = c;
    this._swapPlan(`R: phase 2 by ${this._coysWord(c)}`);
  }

  /** P while placing (or the Phases chips): an attack in one phase or two, swapped on the fly. */
  private _setPhases(n: 1 | 2 | 3): void {
    this._phases = n;
    this._swapPlan(n === 2 ? `P: two phases, Ph 2 by ${this._coysWord()}` : 'P: one phase, a reserve kept');
  }

  /** The plan solved again after a choice; while placing, the ghost swapped and, at rest, fitted again on the spot. */
  private _swapPlan(note: string): void {
    this._solve();
    const p = this._placing, res = this._result;
    if (!p || !res) return;
    const out = this._docFor(res);
    p.baseDoc = out.doc;
    Object.assign(p.entry, { roles: out.roles, hidden: out.hidden, recipe: res.recipe.id, name: `${res.recipe.name} (built)` });
    this._jNote = note;
    if (this._rest && this._terrain) { this._manual = {}; this._jMoved.clear(); this._fitAtRest(); return; }
    this._host.replace(out.doc, false);
    p.swapped = false;
    this._showCard(this._rest?.screen ?? null, `<div class="pb-card-dim">${esc(this._jNote)}</div>`);
  }

  /** Hostile units and posns drawn on the map, for Obj 2 (read once per placement). */
  private _enemyPosns(): XY[] {
    if (this._enemyAt) return this._enemyAt;
    try {
      const rd = this._host.readDrawn?.('all');
      const syms = rd ? readSymbols(rd.records) : [];
      this._enemyAt = syms.filter((x) => x.side === 'enemy' && !x.pbRole && x.pts.length && (x.key.startsWith('10') || /^251512/.test(x.key)))
        .map((x) => ({ x: x.pts.reduce((a, q) => a + q.x, 0) / x.pts.length, y: x.pts.reduce((a, q) => a + q.y, 0) / x.pts.length }));
    } catch { this._enemyAt = []; }
    return this._enemyAt;
  }

  /** The ITG designated on the map: Vital Gr (25242301) and Imp Gr (00000160) symbols, not the plan's own (read once per placement). */
  private _itgPosns(): { at: XY; label: string }[] {
    if (this._itgAt) return this._itgAt;
    try {
      const rd = this._host.readDrawn?.('all');
      const syms = rd ? readSymbols(rd.records) : [];
      this._itgAt = syms.filter((x) => !x.pbRole && x.pts.length && (x.key === '25242301' || x.key === '00000160'))
        .map((x) => ({ at: { x: x.pts.reduce((a, q) => a + q.x, 0) / x.pts.length, y: x.pts.reduce((a, q) => a + q.y, 0) / x.pts.length }, label: `${x.key === '25242301' ? 'VG' : 'IG'}${x.label ? ` ${x.label}` : ''}` }));
    } catch { this._itgAt = []; }
    return this._itgAt;
  }

  /**
   * The Operation or Unit changed: the choices that do not apply to the new task go back to their defaults; those
   * that do stay (Day / Night between two attacks, or an attack and a patrol; an attack's tanks between Bn families).
   */
  private _resetForTask(task: string, prevTask: string, familyChanged: boolean): void {
    if (task !== 'attack') { this._tanks = 'none'; this._phases = 1; this._ph2Coys = null; this._ph2Method = null; this._mfAttk = false; this._divPrelim = false; }
    if (task !== 'attack' && task !== 'patrol' && task !== 'ambush') this._night = false;
    if (task !== 'crossing') { this._light = 'dark'; this._mfCross = false; }
    if (task !== 'ambush') this._mover = 'wheeled';
    if (task !== 'recce') this._recceScreen = false;
    if (task !== prevTask) { this._engrId = null; this._engrCoys = 0; this._atId = null; this._atCoys = 1; this._inundYds = 0; }
    if (familyChanged) { this._defTanks = 0; this._atCoys = 1; this._engrCoys = 0; this._inundYds = 0; }
    this._compare = null;
  }

  private _pickDefaults(): void {
    const fams = this._families.filter((f) => f.task === this._task);
    if (!fams.some((f) => f.id === this._familyId)) this._familyId = fams[0]?.id ?? '';
    const fam = this._families.find((f) => f.id === this._familyId);
    const ids = this._famIds(fam);
    if (fam && !ids.includes(this._recipeId)) this._recipeId = ids[0] ?? '';
    if (fam && ids.length < 2) this._auto = false;
    this._solve();
  }

  private _solve(): void {
    // a Compare made for the old choices is stale: it is fitted again (Compare here) where the plan last rested
    this._compare = null;
    const r = this._rcp(this._recipeId);
    if (!r) { this._result = null; this._lastFit = null; return; }
    // ambush, patrol, recce: laid by the solver's shapes; no enemy force, ground kind or ORBAT rows
    if (SMALL_TASKS.includes(r.task)) { this._result = solveSmall(r, this._ctx(r), this._opts(), null); this._lastFit = null; return; }
    // an advance to contact: laid by its shapes; the echelons' distances against Fig 2 (PlanAdvance)
    if (r.task === 'advance') {
      const res = solveRecipe(r, this._ctx(r), this._opts());
      res.rows = [...res.rows, ...advanceRows(res.items, this._doc, this._hAt)];
      this._result = res; this._lastFit = null; return;
    }
    // a crossing: laid by its shapes (PlanCrossing re-lays it along the obstacle); no enemy force or ORBAT rows
    if (r.task === 'crossing') {
      const res = solveRecipe(r, this._ctx(r), this._opts());
      // its artillery's reach without the ground (PlanArty)
      if (r.arty || r.ad) res.rows = [...res.rows, ...artyRows(res.items, r, null), ...adRows(res.items, r)];
      this._result = res; this._lastFit = null; return;
    }
    const unit = this._unit(r), ctx = this._ctx(r);
    const opts = { ...this._opts(), mountedReserve: !!unit?.mounted, ground: this._ground !== 'auto' ? this._ground : 'plains' as const };
    let res = solveRecipe(r, ctx, opts);
    // the unit's other ATGM pairs (ORBAT): without the ground, on the open flanks of the FDL
    const extras = r.task === 'attack' ? [] : atgmExtras(res, r, unit, null, null, ctx.doc);
    if (extras.length) res = solveRecipe(r, ctx, { ...opts, extraPoints: extras });
    this._result = this._withContext(res);
    this._lastFit = null;
  }

  /** Both sides' strengths from the ORBAT, for the force ratio. */
  private _force(recipe: Recipe, kind: TerrainKind | null) {
    return forceFromOrbat(this._unit(recipe), this._enUnit(recipe, kind), recipe.tanks || recipe.defTanks ? this._tankSqn : null, recipe.defTanks ?? 1, recipe.defTanksUnit === 'Tp');
  }

  /** The artillery's and the AD's rows without the ground: Arty reach (his FUP for his type in defence), AD cover. */
  private _artyGeomRows(res: SolveResult): Check[] {
    const ad = res.recipe.ad ? adRows(res.items, res.recipe) : [];
    if (!res.recipe.arty) return ad;
    const kind = this._ground === 'auto' ? null : this._ground;
    const fup = res.recipe.task === 'attack' ? null : enemyFupM(this._doc, this._enemyFor(res.recipe, kind).type)[0];
    return [...artyRows(res.items, res.recipe, fup), ...ad];
  }

  /** An attack by the Air Aslt Bn: its lift by the Air Aslt Sqn (PlanAvn), waves and build-up on the LZ. */
  private _liftRows(res: SolveResult): Check[] {
    if (!this._orbat || res.recipe.task !== 'attack') return [];
    const l = airLiftOf(this._orbat, this._unit(res.recipe)?.id, this._doc);
    return l ? [airLiftRow(l)] : [];
  }

  /** A Rangers / FC Wing or a Mjd Bn as the plan's unit: what the book lets it do (GSP 1947 pp 73-74, PlanOrbat.secondLineRow). */
  private _secondLineRows(res: SolveResult): Check[] {
    if (!this._orbat) return [];
    const row = secondLineRow(this._unit(res.recipe), res.recipe.task, this._enemyFor(res.recipe, this._ground === 'auto' ? null : this._ground).type);
    return row ? [row] : [];
  }

  /** The rows the ORBAT adds to a defence: the protective minefield in time (engineer rates). */
  private _orbatRows(res: SolveResult): Check[] {
    if (!this._orbat || res.recipe.task === 'attack') return [];
    // the protective minefield wrapped round the localities (PlanObstacles): its panels' length, front and flanks
    const panels = res.items.filter((i) => i.role === 'atMines' || i.role === 'mfDepth');
    const wrapped = res.recipe.slots.some((s) => (s.rule as any)?.wraps);
    const mfLen = wrapped && panels.length ? panelsLengthM(panels) : 0;
    const m0 = minefieldRow(this._orbat, this._doc, mfLen || res.frontageM, this._unit(res.recipe), this._engr, mfLen ? 'front and flanks' : 'front');
    // the inundation belt in time (pp 452-453): beside the minefield, on the ground or not
    const inu = res.recipe.inund ? inundation(this._orbat.engrData ?? [], res.frontageM, this._engr, res.recipe.inund)?.row ?? null : null;
    const mm = [m0, inu].filter((x): x is Check => !!x);
    // tank Sqns and artillery without the ground; a fitted plan has had them from PlanFit already (on the ground)
    if (res.mode === 'terrain') return mm;
    return [...mm,...(res.recipe.defTanks ? defTankRows(res.items, res.recipe, null, null, this._doc, null) : []), ...this._artyGeomRows(res)];
  }

  /** The enemy for a recipe: the user's echelon / type over the doctrinal default (PlanContext.defaultEnemy). */
  private _enemyFor(recipe: Recipe, kind: TerrainKind | null): EnemySpec {
    const d = defaultEnemy(this._doc, recipe.echelon, kind, recipe.task);
    const user = this._enEch !== 'auto' || this._enType !== 'auto';
    return { echelon: this._enEch !== 'auto' ? this._enEch : d.echelon, type: this._enType !== 'auto' ? this._enType : d.type, source: user ? 'user' : 'default' };
  }

  /** Geometry mode (and before a fit): the ground as set, or plains assumed; the enemy and force rows. */
  private _withContext(res: SolveResult): SolveResult {
    const r = res.recipe;
    const t: TerrainSpec = this._ground !== 'auto' ? { kind: this._ground, source: 'user' } : { kind: 'plains', source: 'assumed', why: this._terrain ? 'read where the plan rests, once it is placed' : 'no terrain data' };
    const rows = applyContext(res.rows, this._doc, r.echelon, r.task, res.frontageM, r.slots.filter((s) => s.kind === 'fwd').length, this._enemyFor(r, t.kind), t, this._force(r, t.kind), r.task === 'attack' ? this._night : null, r.frontageRow);
    // the SZ by its ground (SZB p 3): grey while the IB is not read
    if (res.sz) rows.push(...szRows(res.sz, t.source));
    const h = r.task === 'attack' ? attackTimes(res, null, null, this._doc, t.kind, this._night, null) : null;
    const tk = h && r.tanks ? addTankTimes(h, res, null, null, this._doc, this._night, r.tanks, null) : [];
    const p2 = h ? phase2Row(h, this._doc) : null;
    const brR = r.task === 'attack' ? attackBreach(r as any, this._doc, this._night, this._orbat?.engrData, t.kind)?.row ?? null : null;
    // a phased attack's phase lines carry the times from the H-hour sum (commencing, completing by)
    return { ...res, items: h ? withPhaseTimes(res.items, h) : res.items, rows: ctpsOverride(groundNotes([...rows, ...layoutRows(res.items, r, this._doc),...this._orbatRows(res), ...this._secondLineRows(res), ...(r.task === 'attack' ? this._artyGeomRows(res) : []), ...this._liftRows(res),...(brR ? [brR] : []), ...(h ? [hSumRow(h, this._doc)] : []), ...(p2 ? [p2] : []), ...tk], this._doc, t.kind, r.task, r.echelon, r.task === 'attack' ? this._night : null), r) };
  }

  // ── terrain ──────────────────────────────────────────────────────────────────────────────────────────────────
  private get _terrain(): boolean { return this._probeState === 'ready' && !!this._probe?.ready; }

  private async _openProbe(force = false): Promise<void> {
    const url = String(this._settings.bundleUrl || '/terrain-bundle').replace(/\/+$/, '');
    if (this._probe && this._probeUrl === url && this._probeState !== 'off') return;
    // found missing at this url already: asked again only when the url changes or the user asks (Retry)
    if (!force && this._probeState === 'missing' && this._probeMissingUrl === url) return;
    this._closeProbe();
    this._probeUrl = url;
    this._probeState = 'loading';
    const probe = new PlanGroundProbe(() => this._onGroundChanged());
    this._probe = probe;
    // at least 256 tiles: each posn reads sight on its own 3 x 3-tile grid (four layers), and a Bde plan's posns lie
    // in different tiles; with 64 the grids evicted each other and never finished loading
    const ok = await probe.configure(url, { cacheTiles: Math.max(Number(this._settings.cacheTiles) || 0, 256), useWorker: this._settings.useWorker !== false });
    if (this._probe !== probe || this._destroyed) { probe.destroy(); return; }
    if (ok) { this._probeState = 'ready'; this._probeMissingUrl = ''; this._host.log(`Intelligent Deployment: terrain bundle at ${url} (${probe.dataLine()})`, true); }
    else { this._probeState = 'missing'; this._probeMissingUrl = url; probe.destroy(); this._probe = null; this._host.log(`Intelligent Deployment: no terrain bundle at ${url}: geometry only`, false); }
    this._render();
  }

  private _closeProbe(): void {
    this._probe?.destroy();
    this._probe = null;
    // G's reader goes with it
    this._gunBundle?.destroy();
    this._gunBundle = null;
    this._gunBundleUrl = '';
    this._gunPending = null;
    this._gunWanted = false;
    // a missing bundle stays known as missing (no new request on every show); a closed one is just off
    if (this._probeState !== 'missing') this._probeState = 'off';
    this._probeUrl = '';
  }

  /** Tiles arrived: a fit that met loading ground runs again where the mouse rests. */
  private _onGroundChanged(): void {
    if (this._rest && this._placing && this._ranked.some((f) => f.fit.pending)) this._fitAtRest();
    // the map groups read roads, features or heights still on their way: read them again once tiles stop coming
    else if (this._placing && this._rest && !this._restTimer && this._mapPending && this._lastFit) {
      if (this._mapTimer) clearTimeout(this._mapTimer);
      this._mapTimer = setTimeout(() => {
        this._mapTimer = null;
        const f = this._lastFit;
        if (!f || !this._placing || this._restTimer || !this._rest) return;
        this._mapReadFit = null;
        this._drawGroups(f);
        this._showCard(null, this._cardHtml(this._ranked));
      }, 300);
    }
    // Check my plan: tiles that arrived after the check are read again (once they stop coming)
    if (this._mode === 'check' && this._checkRecs && this._check) {
      if (this._checkTimer) clearTimeout(this._checkTimer);
      // an ambush, patrol, recce, crossing or advance is read again as drawn by its own rows, not as a defence / attack
      const own = [...SMALL_TASKS, 'crossing', 'advance'].includes(String(this._check.task));
      this._checkTimer = setTimeout(() => { this._checkTimer = null; if (own) this._readAndCheck(); else this._runCheck(); }, 300);
    }
  }

  // ── the threat marker ────────────────────────────────────────────────────────────────────────────────────────
  /**
   * The threat the plan is laid against, and where it comes from: the marker set in this tab, else the Ground Guide's
   * threat marker (one marker for every engine, as the Gun Deployment and Admin Area tools read it), else with
   * `planBuilder.threat.fromEnemySymbols` the side of the enemy symbols nearest the map's centre; else none.
   */
  private _threatInfo(withEnemy = true): { at: XY; from: 'tab' | 'guide' | 'enemy' | 'front'; word: string } | null {
    const fw = this._frontWord();
    if (this._ownThreat) return { at: this._ownThreat, from: 'tab', word: `the threat marked in this tab${fw ? ` and ${fw}` : ''}` };
    let g: XY | null = null;
    try { g = this._host.threat?.() ?? null; } catch { g = null; }
    if (g) return { at: g, from: 'guide', word: `the Ground Guide's threat marker${fw ? ` and ${fw}` : ''}` };
    const fr = this._front;
    if (fr) return { at: frontPoint(fr), from: 'front', word: fw };
    if (!withEnemy || this._settings.threat?.fromEnemySymbols !== true) return null;
    const e = this._enemySide();
    return e.at ? { at: e.at, from: 'enemy', word: `the enemy symbols on the map (${e.n} near the centre of the view)` } : null;
  }

  /** The point the plan faces / is checked against (see _threatInfo). */
  private get _threat(): XY | null { return this._threatInfo()?.at ?? null; }

  /** The En front drawn here, when it is a usable line or area. */
  private get _front(): EnFront | null { return frontValid(this._enFront) ? this._enFront : null; }
  private _frontWord(): string { const f = this._front; return f ? (f.kind === 'area' ? 'the En area marked' : 'the En front line marked') : ''; }

  /**
   * Where the En starts from as a point (his approaches begin there): the point marked here, else the Ground Guide's,
   * else (with no front drawn and the setting on) the enemy symbols. Null with only a front: the fit starts his
   * approaches on the front straight ahead of the plan.
   */
  private _startPoint(withEnemy = true): XY | null {
    const th = this._threatInfo(withEnemy);
    return th && th.from !== 'front' ? th.at : null;
  }

  /**
   * The enemy symbols' side: the hostile symbol nearest the centre of the view and those within 5 km of it, averaged
   * (Web Mercator). Read again at most every 2 s.
   */
  private _enemySide(): { at: XY | null; n: number } {
    const now = Date.now();
    if (this._enemyThreat && now - this._enemyThreat.t < 2000) return this._enemyThreat;
    let at: XY | null = null, n = 0;
    try {
      const rd = this._host.readDrawn?.('all');
      const all = (rd ? readSymbols(rd.records) : []).filter((x) => x.side === 'enemy' && !x.pbRole && x.pts.length)
        .map((x) => ({ x: x.pts.reduce((a, q) => a + q.x, 0) / x.pts.length, y: x.pts.reduce((a, q) => a + q.y, 0) / x.pts.length }));
      const c = this._host.view()?.center;
      const ctr = c ? this._merc(c) : null;
      if (all.length) {
        const near = ctr ? all.reduce((b, q) => (Math.hypot(q.x - ctr.x, q.y - ctr.y) < Math.hypot(b.x - ctr.x, b.y - ctr.y) ? q : b)) : all[0];
        const r = GeoTools.metersToMapUnits(5000, new Point({ x: near.x, y: near.y, spatialReference: MERC }));
        const grp = all.filter((q) => Math.hypot(q.x - near.x, q.y - near.y) <= r);
        n = grp.length;
        at = { x: grp.reduce((a, q) => a + q.x, 0) / n, y: grp.reduce((a, q) => a + q.y, 0) / n };
      }
    } catch { at = null; n = 0; }
    this._enemyThreat = { at, n, t: now };
    return this._enemyThreat;
  }

  private _arm(): void {
    const view = this._host.view();
    if (!view) return;
    this._disarm();
    this._msg = 'Click on the map where the enemy comes from (Esc to stop).';
    this._arming = view.on('click', (evt: any) => {
      evt.stopPropagation?.();
      const mp = evt.mapPoint;
      if (mp) this._ownThreat = this._merc(mp);
      this._disarm();
      this._msg = this._ownThreat ? (this._mode === 'check' ? 'Threat marked: the plan is checked against it.' : this._front ? 'Threat marked: the En approaches start there; the plan faces the En front.' : 'Threat marked: the plan faces it, and one click places it.') : '';
      this._afterThreat();
    });
    this._armKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { this._disarm(); this._msg = ''; this._render(); } };
    document.addEventListener('keydown', this._armKey);
  }
  // ── the En front line / area ──────────────────────────────────────────────────────────────────────────────────
  /** The sketch on the tab's layer (made again after a 2D / 3D switch). */
  private _sketchOn(): SketchViewModel | null {
    const view = this._host.view();
    const layer = this._layerOn();
    if (!view || !layer) return null;
    if (this._sketch && (this._sketch.view !== view || this._sketch.layer !== layer)) { try { this._sketch.destroy(); } catch { /* gone */ } this._sketch = null; }
    if (!this._sketch) {
      const red = [229, 72, 77];
      this._sketch = new SketchViewModel({
        view: view as any, layer,
        polylineSymbol: new SimpleLineSymbol({ color: [...red, 0.95], width: 3 }) as any,
        polygonSymbol: new SimpleFillSymbol({ color: [...red, 0.14], outline: { color: [...red, 0.95], width: 2.5 } }) as any,
        defaultCreateOptions: { mode: 'hybrid' } as any,
        defaultUpdateOptions: { tool: 'reshape', toggleToolOnClick: false, enableRotation: false, enableScaling: false } as any,
      } as any);
      this._sketch.on('create', (e: any) => {
        if (e.state === 'cancel') { this._frontTool = null; this._msg = ''; this._render(); return; }
        if (e.state !== 'complete') return;
        const kind = this._frontTool === 'area' ? 'area' : 'line';
        layer.remove(e.graphic);
        this._frontTool = null;
        this._takeFront(e.graphic?.geometry, kind);
      });
      this._sketch.on('update', (e: any) => {
        if (e.state !== 'complete') return;
        const gr = e.graphics?.[0];
        const kind: EnFrontKind = this._enFront?.kind ?? 'line';
        this._frontTool = null;
        this._takeFront(gr?.geometry, kind);
      });
    }
    return this._sketch;
  }

  /** Draw the En front: a line along his front, or an area round his posns; clicks and drags (curves), double-click ends. */
  private _drawFront(kind: 'line' | 'area'): void {
    const sk = this._sketchOn();
    if (!sk) return;
    this._disarm();
    this._frontTool = kind;
    this._msg = kind === 'area'
      ? 'Draw the En area round the En posns: click each corner, or hold the mouse down and drag for curves, knolls and salients; double-click to finish (Esc stops).'
      : 'Draw the En front line: click along the En FDLs, or hold the mouse down and drag for curves; double-click to finish (Esc stops).';
    try { sk.create(kind === 'area' ? 'polygon' : 'polyline', { mode: 'hybrid' } as any); } catch { this._frontTool = null; this._msg = 'The map cannot draw here.'; }
    this._render();
  }

  /** Reshape the En front drawn: drag its points (Enter or a click off it ends). */
  private _editFront(): void {
    const f = this._front;
    const sk = this._sketchOn();
    const layer = this._layerOn();
    if (!f || !sk || !layer) return;
    this._disarm();
    const gr = layer.graphics.find((g) => g.attributes?.kind === 'threat' && g.attributes?.front === 'shape');
    if (!gr) return;
    this._frontTool = 'edit';
    this._msg = 'Drag the points of the En front to reshape it; click off it or press Enter to finish.';
    void sk.update(gr as any, { tool: 'reshape' } as any).catch(() => { this._frontTool = null; });
    this._render();
  }

  /** A drawn line / polygon taken as the En front (Web Mercator, simplified to 10 m and at most 200 points). */
  private _takeFront(geom: any, kind: EnFrontKind): void {
    const raw: number[][] = (kind === 'area' ? geom?.rings?.[0] : geom?.paths?.[0]) ?? [];
    const sr = geom?.spatialReference;
    let pts = raw.map((c) => this._merc({ x: c[0], y: c[1], spatialReference: sr }));
    if (kind === 'area' && pts.length > 3 && pts[0].x === pts[pts.length - 1].x && pts[0].y === pts[pts.length - 1].y) pts = pts.slice(0, -1);
    const f: EnFront = { kind, pts };
    if (!frontValid(f)) { this._msg = kind === 'area' ? 'An En area needs three points or more.' : 'An En front line needs two points or more.'; this._drawThreat(); this._render(); return; }
    this._enFront = simplifyFront(f, 10, 200);
    this._msg = `${kind === 'area' ? 'En area' : 'En front line'} marked: ${this._mode === 'check' ? 'the plan is checked against it' : 'a defence faces it and follows its curvature; an attack keeps its FUP, SL, assembly and BOF outside it'}.`;
    this._afterThreat();
  }

  private _clearFront(): void {
    this._enFront = null;
    try { this._sketch?.cancel(); } catch { /* idle */ }
    this._frontTool = null;
    this._msg = '';
    this._afterThreat();
  }

  /** The threat or the front changed: draw it, check again, fit again where the plan rests. */
  private _afterThreat(): void {
    this._drawThreat();
    if (this._mode === 'check' && this._checkRecs) this._runCheck();
    else if (this._placing && this._rest && this._terrain) this._fitAtRest();
    this._render();
  }

  /** Mark Obj 2 of a two-phase attack on the map: the next click sets it (Esc stops). */
  private _armObj2(): void {
    const view = this._host.view();
    if (!view) return;
    this._disarm();
    this._msg = 'Click on the map where Obj 2 is (Esc to stop).';
    this._armingObj2 = view.on('click', (evt: any) => {
      evt.stopPropagation?.();
      const mp = evt.mapPoint;
      if (mp) this._obj2At = this._merc(mp);
      this._disarm();
      this._msg = this._obj2At ? 'Obj 2 marked: phase 2 is laid onto it.' : '';
      this._drawThreat();
      if (this._rest && this._terrain) this._fitAtRest();
      this._render();
    });
    this._armKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { this._disarm(); this._msg = ''; this._render(); } };
    document.addEventListener('keydown', this._armKey);
  }
  private _disarm(): void {
    if (this._frontTool) { this._frontTool = null; try { this._sketch?.cancel(); } catch { /* idle */ } }
    this._arming?.remove();
    this._arming = null;
    this._armingObj2?.remove();
    this._armingObj2 = null;
    if (this._armKey) document.removeEventListener('keydown', this._armKey);
    this._armKey = null;
  }
  /** A map point in Web Mercator: geographic (WGS84 / NAD83) converted, any Web Mercator wkid as it is. */
  private _merc(p: any): XY {
    const sr = p?.spatialReference;
    if (sr && !GeoTools.isWebMercatorSR(sr) && (sr.isWGS84 || sr.isGeographic || sr.wkid === 4326 || sr.wkid === 4269)) {
      const [x, y] = webMercatorUtils.lngLatToXY(p.x, Math.max(-85.0511287798, Math.min(85.0511287798, p.y)));
      return { x, y };
    }
    return { x: p.x, y: p.y };
  }

  private _layerOn(): GraphicsLayer | null {
    const view = this._host.view();
    if (!view?.map) return null;
    if (!this._layer || !view.map.layers.includes(this._layer)) {
      this._layer?.destroy();
      this._layer = new GraphicsLayer({ id: 'ms-plan-builder', listMode: 'hide', title: 'Plan Builder', visible: this._visible });
      view.map.add(this._layer);
    }
    return this._layer;
  }
  private _drawThreat(): void {
    const layer = this._layerOn();
    if (!layer) return;
    layer.graphics.removeMany(layer.graphics.filter((g) => g.attributes?.kind === 'threat').toArray());
    // Obj 2 marked by the user (a two-phase attack)
    if (this._obj2At) {
      const o2 = new Point({ x: this._obj2At.x, y: this._obj2At.y, spatialReference: MERC });
      layer.addMany([
        new Graphic({ geometry: o2, symbol: new SimpleMarkerSymbol({ style: 'square', size: 14, color: [142, 193, 234, 0.85], outline: { color: [20, 24, 29], width: 1.5 } }), attributes: { kind: 'threat' } }),
        new Graphic({ geometry: o2, symbol: new TextSymbol({ text: 'Obj 2', color: [200, 225, 250], haloColor: [20, 24, 29], haloSize: 1.5, yoffset: 13, font: { size: 10, weight: 'bold' } }), attributes: { kind: 'threat' } }),
      ]);
    }
    // the En front line / area drawn here (red, his side), labelled at its middle
    const fr = this._front;
    if (fr) {
      const ring = fr.pts.map((p) => [p.x, p.y]);
      const red = [229, 72, 77];
      const geometry = fr.kind === 'area' ? new Polygon({ rings: [[...ring, ring[0]]], spatialReference: MERC }) : new Polyline({ paths: [ring], spatialReference: MERC });
      const symbol = fr.kind === 'area'
        ? new SimpleFillSymbol({ style: 'backward-diagonal', color: [...red, 0.55], outline: { color: [...red, 0.95], width: 2.5 } })
        : new SimpleLineSymbol({ color: [...red, 0.95], width: 3 });
      const mid = frontPoint(fr);
      layer.addMany([
        new Graphic({ geometry, symbol, attributes: { kind: 'threat', front: 'shape' } }),
        new Graphic({ geometry: new Point({ x: mid.x, y: mid.y, spatialReference: MERC }), symbol: new TextSymbol({ text: fr.kind === 'area' ? 'En area' : 'En front', color: [255, 208, 209], haloColor: [20, 24, 29], haloSize: 1.5, font: { size: 10, weight: 'bold' } }), attributes: { kind: 'threat', front: 'label' } }),
      ]);
    }
    // only the tab's own marker is drawn here: the Ground Guide draws its own, the enemy symbols are on the map
    if (!this._ownThreat) return;
    const at = new Point({ x: this._ownThreat.x, y: this._ownThreat.y, spatialReference: MERC });
    layer.addMany([
      new Graphic({ geometry: at, symbol: new SimpleMarkerSymbol({ style: 'diamond', size: 16, color: [229, 72, 77, 0.85], outline: { color: [20, 24, 29], width: 1.5 } }), attributes: { kind: 'threat' } }),
      new Graphic({ geometry: at, symbol: new TextSymbol({ text: 'Threat', color: [255, 208, 209], haloColor: [20, 24, 29], haloSize: 1.5, yoffset: 14, font: { size: 10, weight: 'bold' } }), attributes: { kind: 'threat' } }),
    ]);
  }

  // ── the key notice (foot of the screen while placing) ────────────────────────────────────────────────────────
  /** The mode now (or why a key did nothing) and the keys that work, for 5 s at the foot of the screen. Never takes a click. */
  private _showNote(c: { mode: string; text?: string; keys?: [string, string][]; warn?: boolean }, ms = 5000): void {
    if (typeof document === 'undefined' || this._destroyed || !this._visible) return;
    if (!this._note) {
      this._note = document.createElement('div');
      this._note.className = 'pb-keynote';
      this._note.setAttribute('role', 'status');
      this._note.setAttribute('aria-live', 'polite');
      document.body.appendChild(this._note);
    }
    const el = this._note;
    const keys = c.keys?.length
      ? `<div class="pb-keynote-k">${c.keys.map(([k, what]) => `<span>${k.split(' ').map((x) => `<kbd>${esc(x)}</kbd>`).join('')}${esc(what)}</span>`).join('')}</div>`
      : '';
    el.innerHTML = `<div class="pb-keynote-h"><span class="pb-keynote-m${c.warn ? ' is-warn' : ''}">${esc(c.mode)}</span>${c.text ? `<span class="pb-keynote-t">${esc(c.text)}</span>` : ''}</div>${keys}`;
    if (this._noteHideTimer) clearTimeout(this._noteHideTimer);
    this._noteHideTimer = null;
    el.style.display = 'block';
    this._dockNote(el);
    void el.offsetWidth;
    el.classList.add('is-on');
    if (this._noteTimer) clearTimeout(this._noteTimer);
    this._noteTimer = setTimeout(() => this._hideNote(), ms);
  }

  private _hideNote(): void {
    if (this._noteTimer) clearTimeout(this._noteTimer);
    this._noteTimer = null;
    const el = this._note;
    if (!el || !el.classList.contains('is-on')) return;
    el.classList.remove('is-on');
    this._noteHideTimer = setTimeout(() => { this._noteHideTimer = null; if (!el.classList.contains('is-on')) el.style.display = 'none'; }, 220);
  }

  private _removeNote(): void {
    if (this._noteTimer) clearTimeout(this._noteTimer);
    if (this._noteHideTimer) clearTimeout(this._noteHideTimer);
    this._noteTimer = this._noteHideTimer = null;
    this._note?.remove();
    this._note = null;
  }

  /** Dock above whatever covers the foot of the map in the middle (the Mgr's bottom bar, info bars): walk up until the map shows. */
  private _dockNote(el: HTMLElement): void {
    const W = window.innerWidth, H = window.innerHeight;
    el.style.bottom = '56px';
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || typeof document.elementsFromPoint !== 'function') return;
    const free = (x: number, y: number): boolean => {
      if (x < 0 || y < 0 || x >= W || y >= H) return false;
      // the plan's dock counts as covering the map: the notice sits above it
      const top = document.elementsFromPoint(x, y).find((e) => e !== el && !el.contains(e));
      if (!top || top === document.body || top === document.documentElement) return true;
      return !!top.closest('.esri-view-surface');
    };
    const cx = W / 2;
    for (let b = 56; b <= H - r.height - 72; b += 8) {
      const y0 = H - b - r.height - 4, y1 = H - b + 4;
      const xs = [cx - r.width / 2 - 4, cx, cx + r.width / 2 + 4];
      if (xs.every((x) => free(x, y0) && free(x, y1) && free(x, (y0 + y1) / 2))) { el.style.bottom = `${b}px`; return; }
    }
  }

  // ── options (planBuilder.* through the settings bus: the Ctrl+K widget shows the same) ─────────────────────────────
  /** Set one planBuilder setting: the bus sends it to SymbolEngine, which hands the tab its settings again. */
  private _setOpt(path: string, raw: string): void {
    const keys = path.split('.').filter(Boolean);
    if (!keys.length) return;
    let v: unknown = raw;
    if (raw === 'true' || raw === 'false') v = raw === 'true';
    else if (path === 'gmaDeg') v = raw.trim() === '' || !Number.isFinite(Number(raw)) ? null : Math.max(-30, Math.min(30, Number(raw)));
    else if (path === 'labelSize') v = Math.max(5, Math.min(16, Math.round(Number(raw) || 7)));
    else if (path === 'fit.restMs') v = Math.max(150, Math.min(1500, Math.round(Number(raw) || 350)));
    else if (path === 'auto.maxLayouts') v = Math.max(1, Math.min(12, Math.round(Number(raw) || 6)));
    else if (path === 'threat.startKm') v = Math.max(1, Math.min(START_KM_MAX, Math.round(Number(raw) || 10)));
    try { setSetting(['planBuilder', ...keys], v); }
    catch { /* no settings bus (a host without window.symbolEngine): set here only */ }
    // laid over the tab's copy at once (a host without the bus, or one that answers later, still sees it)
    const next = JSON.parse(JSON.stringify(this._settings ?? {}));
    let node = next;
    for (const k of keys.slice(0, -1)) node = node[k] = node[k] && typeof node[k] === 'object' ? node[k] : {};
    node[keys[keys.length - 1]] = v;
    if (path === 'alternates.create') this._altFromSettings = true;
    this.setSettings(next);
    if (path === 'alternates.create' || path === 'labelSize' || path === 'threat.startKm') this._solve();
    this._render();
  }

  /** A number or text box in the Options fold changed. */
  private _onChange = (e: Event): void => {
    const t = e.target as HTMLInputElement | null;
    const path = t?.dataset?.pbOpt;
    if (!t || !path) return;
    this._setOpt(path, t.type === 'checkbox' ? String(t.checked) : t.value);
  };

  /**
   * Where the En starts when nothing is marked, metres in front of Own FDL: planBuilder.threat.startKm (the user's figure,
   * 10 km by default: the user, 5 Dec 2026), 1 to START_KM_MAX km (the ground read reaches about 12 km from the plan).
   */
  private _enStartM(): number {
    const km = Number(this._optVal('threat.startKm'));
    return (Number.isFinite(km) && km > 0 ? Math.max(1, Math.min(START_KM_MAX, km)) : 10) * 1000;
  }

  /** The En start km chips, shown while nothing is marked: the figure the race starts from, said in words. */
  private _startKmRow(sm = false): string {
    const cur = Math.round(this._enStartM() / 1000);
    const chips = [...new Set([2, 5, 8, 10, 12, cur])].sort((a, b) => a - b);
    const bar = `<div class="pb-seg${sm ? ' pb-seg--sm' : ''}" role="group" aria-label="En start, km in front of Own FDL">${chips.map((k) => `<button type="button" data-pb="opt:threat.startKm" data-v="${k}" aria-pressed="${k === cur}" title="With no En marked, the En starts ${k} km in front of Own FDL, on the main approach">${k} km</button>`).join('')}</div>`;
    return `${row('En start', bar)}<p class="pb-p pb-dim">No En marked: the En is taken to start <b>${cur} km in front of Own FDL</b> (the middle of the forward posns' front), on the main approach; Moves in time races the Own moves against the En from there. Mark where the En is for real times.</p>`;
  }

  /** The value of a planBuilder setting now (the bus first, else the tab's copy). */
  private _optVal(path: string): unknown {
    let v: unknown;
    try { v = getSetting(['planBuilder', ...path.split('.')]); } catch { v = undefined; }
    if (v !== undefined) return v;
    return path.split('.').reduce<any>((n, k) => (n == null ? undefined : n[k]), this._settings);
  }

  /**
   * Options: the settings with no control elsewhere in the tab (they stay in the Ctrl+K widget too), folded. Each goes
   * through the settings bus.
   */
  private _optionsRow(): string {
    const v = (p: string) => this._optVal(p);
    // the toggles are two buttons, each carrying its value in data-v
    const two = (p: string, label: string, def: boolean, title: string) => {
      const on = (v(p) ?? def) !== false;
      return `<div class="pb-seg pb-seg--sm" role="group" aria-label="${esc(label)}"><button type="button" data-pb="opt:${esc(p)}" data-v="true" aria-pressed="${on}" title="${esc(title)}">On</button><button type="button" data-pb="opt:${esc(p)}" data-v="false" aria-pressed="${!on}" title="${esc(title)}">Off</button></div>`;
    };
    const pick = (p: string, label: string, def: string, items: [string, string, string?][]) => {
      const cur = String(v(p) ?? def);
      return `<div class="pb-seg pb-seg--sm" role="group" aria-label="${esc(label)}">${items.map(([val, l, title]) => `<button type="button" data-pb="opt:${esc(p)}" data-v="${esc(val)}" aria-pressed="${cur === val}"${title ? ` title="${esc(title)}"` : ''}>${esc(l)}</button>`).join('')}</div>`;
    };
    const num = (p: string, label: string, def: number | '', min: number, max: number, step: number, unit: string, title: string) => {
      const cur = v(p);
      const val = cur === null || cur === undefined ? def : Number(cur);
      return `<label class="pb-opt-num" title="${esc(title)}"><input type="number" data-pb-opt="${esc(p)}" value="${esc(val)}" min="${min}" max="${max}" step="${step}" aria-label="${esc(label)}"/><span>${esc(unit)}</span></label>`;
    };
    const body = this._optsOpen ? `<div class="pb-opts-body">
      ${row('Auto', two('auto.enabled', 'Auto', true, 'Auto fits the layouts of the family where the plan rests and takes the best (needs the terrain)') + num('auto.maxLayouts', 'Most layouts', 6, 1, 12, 1, 'layouts at most', 'Auto fits at most this many layouts at a rest (the chosen one first)'))}
      ${row('Rest', num('fit.restMs', 'Rest before the fit', 350, 150, 1500, 50, 'ms before the fit', 'How long the mouse stays still before the plan is fitted to the Gr'))}
      ${row('En symbols', two('threat.fromEnemySymbols', 'Threat from en symbols', false, 'With no threat marker (here or the Ground Guide\'s), the plan faces the enemy symbols nearest the centre of the view'))}
      ${row('Alt on ghost', two('alternates.show', 'Alternates on the ghost', false, 'Draw the alternates (created hidden) on the ghost while placing'))}
      ${row('Alt created', pick('alternates.create', 'Alternates created', 'hidden', [['hidden', 'Hidden'], ['visible', 'Shown'], ['none', 'None']]))}
      ${row('Rule lines', pick('map.ruleLines', 'Rule lines', 'selected', [['selected', 'Fail / warn', 'Verdict rings only on the posns that fail or warn'], ['all', 'All', 'A verdict ring on every posn, the fire-lift rings'], ['none', 'None', 'No verdict rings or fire-lift rings']]))}
      ${row('Apch bands', two('map.approachBands', 'Approach bands', true, 'The En approaches drawn on the map with their chokes'))}
      ${row('Labels', num('labelSize', 'Label size', 7, 5, 16, 1, 'pt on built plans', 'Text size of the designations a built plan writes'))}
      ${row('GMA', num('gmaDeg', 'GMA', '', -30, 30, 0.1, '° E +, empty: grid only', 'The grid-magnetic angle from the map sheet: route cards and night legs then give magnetic bearings too'))}
    </div>` : '';
    return `<div class="pb-opts"><button type="button" class="pb-more" data-pb="opts" aria-expanded="${this._optsOpen}">${this._optsOpen ? 'Hide the options' : 'Options'}</button>${body}</div>`;
  }

  /** Check my plan's scope until the user picks one: the selection, else the last placement this session, else the selection. */
  private _defaultScope(): void {
    if (this._scopeChosen) return;
    let sel = 0, last = false;
    try { sel = this._host.selectedCount?.() ?? 0; } catch { sel = 0; }
    try { last = (this._host.readDrawn?.('last').records.length ?? 0) > 0; } catch { last = false; }
    this._checkScope = sel > 0 ? 'selected' : last ? 'last' : 'selected';
  }

  // ── actions ──────────────────────────────────────────────────────────────────────────────────────────────────
  /** Hovering a Compare cell or an Evidence row's On map lights its ground (no zoom; a click zooms). */
  private _onHover = (e: MouseEvent): void => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-pbmap]');
    if (t?.dataset.pbmap) this._highlight(t.dataset.pbmap, false);
  };

  /** A place the Evidence view or Compare points to, registered for the map under a short key. */
  private _mapKey(at: EvAt | null | undefined, frame: FitFrame | null): string | null {
    if (!at || !at.pts.length || (at.frame === 'plan' && !frame)) return null;
    const k = `m${this._evAt.size}`;
    this._evAt.set(k, { at, frame });
    return k;
  }

  /**
   * Light the ground a check is about (yellow, over the plan) for a few seconds; `zoom` also brings it into view. Plan
   * metres go through the fit's frame; world points are Web Mercator already.
   */
  private _highlight(key: string, zoom: boolean): void {
    const hit = this._evAt.get(key);
    const layer = this._layerOn();
    if (!hit || !layer) return;
    layer.graphics.removeMany(layer.graphics.filter((g) => g.attributes?.kind === 'evhl').toArray());
    const w = hit.at.pts.map((p) => (hit.at.frame === 'plan' ? toWorld(hit.frame!, p) : p));
    const gold: [number, number, number] = [255, 210, 122];
    const gs: Graphic[] = [];
    let geom: Polygon | Polyline | Point;
    if (hit.at.kind === 'area' && w.length >= 3) {
      geom = new Polygon({ rings: [[...w.map((p) => [p.x, p.y]), [w[0].x, w[0].y]]], spatialReference: MERC });
      gs.push(new Graphic({ geometry: geom, symbol: new SimpleFillSymbol({ color: [...gold, 0.16], outline: { color: [...gold, 1], width: 3 } }), attributes: { kind: 'evhl' } }));
    } else if (hit.at.kind === 'line' && w.length >= 2) {
      geom = new Polyline({ paths: [w.map((p) => [p.x, p.y])], spatialReference: MERC });
      gs.push(new Graphic({ geometry: geom, symbol: new SimpleLineSymbol({ color: [20, 24, 29, 0.85], width: 8 }), attributes: { kind: 'evhl' } }));
      gs.push(new Graphic({ geometry: geom, symbol: new SimpleLineSymbol({ color: [...gold, 1], width: 4 }), attributes: { kind: 'evhl' } }));
    } else {
      geom = new Point({ x: w[0].x, y: w[0].y, spatialReference: MERC });
      gs.push(new Graphic({ geometry: geom, symbol: new SimpleMarkerSymbol({ style: 'circle', size: 22, color: [0, 0, 0, 0], outline: { color: [...gold, 1], width: 3 } }), attributes: { kind: 'evhl' } }));
    }
    if (hit.at.label) {
      const c = w.reduce((a, p) => ({ x: a.x + p.x / w.length, y: a.y + p.y / w.length }), { x: 0, y: 0 });
      gs.push(new Graphic({ geometry: new Point({ x: c.x, y: c.y, spatialReference: MERC }), symbol: new TextSymbol({ text: hit.at.label, color: [...gold, 1], haloColor: [20, 24, 29], haloSize: 2, yoffset: 16, font: { size: 11, weight: 'bold' } }), attributes: { kind: 'evhl' } }));
    }
    layer.addMany(gs);
    if (this._hlTimer) clearTimeout(this._hlTimer);
    this._hlTimer = setTimeout(() => {
      this._hlTimer = null;
      const l = this._layer;
      if (l) l.graphics.removeMany(l.graphics.filter((g) => g.attributes?.kind === 'evhl').toArray());
    }, zoom ? 12000 : 6000);
    if (zoom) {
      const view = this._host.view() as any;
      const target = geom.type === 'point' ? geom : geom.extent?.clone().expand(2.5);
      if (view?.goTo && target) view.goTo(geom.type === 'point' ? { target, scale: Math.min(view.scale ?? 25000, 25000) } : target).catch(() => undefined);
    }
  }

  private _onClick = (e: MouseEvent): void => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-pb]');
    if (!t) return;
    // a control that does not apply here says why (its tooltip) instead of doing nothing
    if (t.getAttribute('aria-disabled') === 'true') {
      this._msg = (t.getAttribute('title') ?? '').replace(/^Auto picked [^.]*\. /, '') || 'Not available for this plan.';
      this._fallbackText = null;
      this._render();
      return;
    }
    const [act, val] = (t.dataset.pb ?? '').split(':');
    this._msg = '';
    this._fallbackText = null;
    switch (act) {
      case 'step': this._step = Number(val) || 1; break;
      case 'task': {
        if (!TASKS.some((x) => x.id === val)) break;
        const prev = this._task, prevFam = this._familyId;
        this._task = val; this._auto = this._autoOn; this._pickDefaults();
        this._resetForTask(val, prev, this._familyId !== prevFam);
        this._solve();
        break;
      }
      case 'family': {
        const changed = val !== this._familyId;
        this._familyId = val; this._recipeId = ''; this._auto = this._autoOn;
        this._resetForTask(this._task, this._task, changed);
        this._pickDefaults();
        break;
      }
      // while the plan is armed the ghost follows at once (and is fitted again where it rests), as the dock's chips do
      case 'layout': if (this._placing) { this._setLayout(val); return; } this._recipeId = val; this._auto = false; this._solve(); break;
      case 'auto':
        if (this._placing && this._autoOn && this._terrain) { this._setLayout('auto'); return; }
        if (!this._autoOn) { this._msg = 'Auto is switched off in the Options (Auto ranks the layouts).'; break; }
        if (!this._terrain) { this._msg = 'Auto ranks the layouts on the ground: it needs terrain data.'; break; }
        this._auto = true; break;
      case 'moreTypes': this._allTypes = !this._allTypes; break;
      case 'detail': this._detail = val === 'pl' ? 'pl' : 'coy'; this._solve(); break;
      case 'alt': this._alternates = (val as any) || 'hidden'; this._altFromSettings = false; this._solve(); break;
      case 'threat': this._arm(); break;
      case 'obj2': this._armObj2(); break;
      case 'clearObj2': this._obj2At = null; this._drawThreat(); if (this._rest && this._terrain) this._fitAtRest(); this._render(); break;
      case 'clearThreat': this._ownThreat = null; this._disarm(); this._drawThreat(); if (this._mode === 'check' && this._checkRecs) this._runCheck(); break;
      case 'frontLine': this._drawFront('line'); return;
      case 'frontArea': this._drawFront('area'); return;
      case 'editFront': this._editFront(); return;
      case 'clearFront': this._clearFront(); return;
      case 'mode':
        this._mode = val === 'check' ? 'check' : 'build';
        if (this._mode === 'check') this._defaultScope();
        if (this._mode === 'build') { this._clearProducts(); if (this._lastFit && this._step === 4) this._drawProducts(this._lastFit as Fitted); }
        else if (this._check) this._drawCheck(this._check);
        break;
      case 'enEch': this._enEch = val || 'auto'; this._solve(); if (this._mode === 'check' && this._checkRecs) this._runCheck(); break;
      case 'enType': this._enType = (val as any) || 'auto'; this._solve(); if (this._mode === 'check' && this._checkRecs) this._runCheck(); break;
      case 'night': this._night = val === 'on'; this._solve(); break;
      case 'phases': this._setPhases(val === '3' ? 3 : val === '2' ? 2 : 1); break;
      case 'delayTech': this._delayTech = val === 'alternate' ? 'alternate' : 'successive'; this._swapPlan(this._delayTech === 'alternate' ? 'Alternate posns: Gp 1 on DP 1, Gp 2 prepares DP 2, they leap-frog (MIB p 233; SZ Battle pp 15-16)' : 'Successive posns: the Bn\'s normal method on a wide front (MIB pp 232-233)'); break;
      case 'wdrIp': this._wdrIntPosns = val === '0' ? 0 : val === '1' ? 1 : 2; this._swapPlan(`Intermediate posns: ${this._wdrIntPosns}`); break;
      case 'wdrDelay': {
        this._wdrDelayH = val === 'prep' ? null : Number(val) || null;
        const ct = isCtpsLayout(this._rcp(this._recipeId)?.layout);
        this._swapPlan(this._wdrDelayH === null ? (ct ? 'No delay set: the Delay row gives the hours the DLs buy (SZ Battle p 19)' : 'Time and space against the new posn\'s preparation (OOW1 p 39)') : `Delay ordered: ${this._wdrDelayH} h (${ct ? 'SZ Battle p 26 para 41 f' : 'OOW3 p 10 para 6 c'})`);
        break;
      }
      case 'wdrMeans': this._wdrMeans = val === 'on'; this._swapPlan(this._wdrMeans ? 'Delay means laid: stay-behind parties, subsidiary belts, a road denial band (OOW3 pp 36, 56-57)' : 'Delay means left to the confirm list'); break;
      case 'wdrNew': this._wdrNewPosnBy = val === 'res' ? 'res' : 'fresh'; this._swapPlan(this._wdrNewPosnBy === 'res' ? 'The reserve Bde prepares and holds the new posn (GSP 1947 p 145)' : 'Fresh troops prepare the new posn (OOW3 p 39)'); break;
      case 'prelim': this._divPrelim = val === 'on'; this._swapPlan(this._divPrelim ? 'Prelim op: his outposts on the ground of the FUPs cleared first by each leading Bde\'s Res Bn' : 'No preliminary operation'); break;
      case 'ph2Coys': this._setCoys(val === '1' ? 1 : 2); break;
      case 'ph2How': this._setPh2How(val === 'flank' ? 'flank' : 'through'); break;
      case 'coyArrows': this._setCoyArrows(val !== 'off'); break;
      case 'tanks': this._setTanks(val === 'close' || val === 'fire' ? val : 'none'); break;
      case 'mover': this._setMover(MOVERS.includes(val as Mover) ? (val as Mover) : 'wheeled'); break;
      case 'mf': {
        const on = val === 'on';
        if (this._isCrossing) this._mfCross = on; else this._mfAttk = on;
        this._swapPlan(on ? (this._isCrossing ? 'The En minefield assumed: the home side drawn back, a lane to each crossing place' : 'The En minefield assumed in front of the Obj: a lane for each assault Coy, breached before H') : 'No minefield known');
        break;
      }
      case 'light': this._light = val === 'day' || val === 'moon' ? val : 'dark'; this._swapPlan(`Light: ${this._light === 'moon' ? 'moonlight' : this._light === 'dark' ? 'dark night' : 'day'}`); break;
      case 'ground':
        if (this._placing && this._mode !== 'check') { this._setGround((val as any) || 'auto'); return; }
        this._ground = (val as any) || 'auto'; this._solve(); if (this._mode === 'check' && this._checkRecs) this._runCheck(); break;
      case 'checkScope': this._checkScope = (val as any) || 'selected'; this._scopeChosen = true; break;
      case 'checkRun': this._defaultScope(); this._readAndCheck(); return;
      case 'role': {
        const p = this._check?.posns.find((x) => x.id === val);
        if (!p) break;
        const i = ROLE_CYCLE.indexOf(p.kind);
        this._checkKinds = { ...this._checkKinds, [val]: ROLE_CYCLE[(i + 1) % ROLE_CYCLE.length] };
        this._runCheck();
        break;
      }
      case 'checkCopy': void this._copyCheck(); return;
      case 'checkClear': this._check = null; this._checkRecs = null; this._checkKinds = {}; this._clearProducts(); break;
      case 'unitType': this._unitId = val || null; this._pickDefaults(); break;
      case 'bdeType': this._bdeId = val || null; this._solve(); break;
      case 'divType': this._divId = val || null; this._solve(); break;
      case 'atType': this._atId = val || null; this._solve(); break;
      case 'arty': this._artyId = val || null; this._solve(); break;
      case 'ad': this._adId = val || null; this._solve(); break;
      case 'inund': this._inundYds = (Number(val) || 0) as 0 | 300 | 500 | 1000; this._solve(); break;
      case 'rlApart': this._rlApartKm = (Number(val) || 1) as 1 | 2 | 3; this._solve(); break;
      case 'hAt': this._hAt = val === 'last' || val === 'now' ? val : 'first'; this._solve(); break;
      case 'cusecs': this._cusecs = (Number(val) || 100) as 50 | 100 | 150; this._solve(); break;
      case 'soil': this._soil = (INUND_SOILS.includes(val as InundSoil) ? val : 'loam') as InundSoil; this._solve(); break;
      case 'recceScreen': this._recceScreen = val === 'on'; this._solve(); break;
      case 'engr': this._engrId = val || null; this._engrCoys = 0; this._solve(); break;
      case 'engrCoys': this._engrCoys = Math.max(0, Number(val) || 0); this._solve(); break;
      case 'defTanks': this._defTanks = Math.max(0, Math.min(3, Number(val) || 0)); this._solve(); break;
      case 'atCoys': this._atCoys = Math.max(1, Math.min(3, Number(val) || 1)); this._solve(); break;
      case 'retry': this._loadState = 'idle'; this.shown(); return;
      case 'probeRetry': void this._openProbe(true); break;
      case 'place': this._place(); return;
      case 'copy': void this._copy(); return;
      case 'refit': if (!this._refitAtSpot()) this._msg = 'Nothing to fit again: place the plan, or rest it on the map while placing.'; break;
      case 'replaceLast': this._replaceLast = val !== 'add'; break;
      case 'opts': this._optsOpen = !this._optsOpen; break;
      case 'opt': this._setOpt(val, t.dataset.v ?? ''); return;
      case 'checkView':
        this._checkView = val === 'compare' ? 'compare' : val === 'evidence' ? 'evidence' : 'plan';
        if (this._checkView === 'compare' && !this._compare) { this._startCompare(); return; }
        break;
      case 'cmpDiff': this._cmpDiff = !this._cmpDiff; break;
      case 'cmpA': case 'cmpB': {
        const i = Number(val);
        if (!Number.isFinite(i)) break;
        if (act === 'cmpA') this._cmpPick = [i, this._cmpPick[1] === i ? this._cmpPick[0] : this._cmpPick[1]];
        else this._cmpPick = [this._cmpPick[0] === i ? this._cmpPick[1] : this._cmpPick[0], i];
        break;
      }
      case 'evMap': this._highlight(val, true); return;
      case 'copyEvidence': void this._copyEvidence(); return;
      case 'compareRun': this._startCompare(); return;
      case 'routes': this._toggleRoutes(); break;
      case 'labels': this._toggleLabels(false); break;

      case 'useLayout':
        this._recipeId = baseId(val); this._auto = false; this._solve();
        this._msg = 'That layout is chosen: Place on Map lays it.';
        break;
    }
    this._render();
  };

  private _opts() {
    return { detail: this._detail, alternates: this._alternates, coyArrows: this._coyArrows } as const;
  }

  /** The plan document for a solved layout, its pivot and roles. */
  private _docFor(res: SolveResult) {
    return toPlanDocument(res, Plan.createSymbol as any, Plan.createOverlay as any, Date.now(), { aimAtOwnSide: res.recipe.task === 'attack', labelSize: Number(this._settings.labelSize) || 7 });
  }

  private _place(): void {
    const res = this._result;
    if (!res) return;
    this._disarm();
    const out = this._docFor(res);
    const th = this._threatInfo();
    const faces = !!th && res.recipe.task !== 'attack' && res.recipe.task !== 'crossing' && res.recipe.task !== 'advance' && res.recipe.task !== 'withdrawal' && !SMALL_TASKS.includes(res.recipe.task);
    // with an En front drawn the plan turns square to the part of it nearest the cursor (a window as wide as the plan)
    const fr = this._front;
    const win = Math.max(1000, res.frontageM || 0);
    const entry: PlanEntry = {
      id: `built-${res.recipe.id}-${Date.now().toString(36)}`,
      name: `${res.recipe.name} (built)`,
      category: 'built',
      file: '',
      description: `Built from the recipe ${res.recipe.id}; laid by doctrinal spacing${this._terrain ? ', fitted to the ground where it lands' : ', ground not checked'}`,
      pivot: out.pivotId ?? undefined,
      hidden: out.hidden,
      roles: out.roles,
      recipe: res.recipe.id,
      rotate: true,
      // a defence faces the threat (this tab's marker, the Ground Guide's, or the enemy symbols: one click); an attack
      // is aimed from the objective toward the own side; an ambush up the road toward him, a patrol at its Obj, a recce
      // at its NAI (the second click)
      faceAt: faces ? { ...th!.at } : undefined,
      faceBy: faces && fr ? (a: XY) => facePoint(fr, a, win) : undefined,
      // geometry mode: the ground as set (none when Auto: nothing was read), the enemy and unit it was laid for
      meta: this._meta(res.recipe, this._ground === 'auto' ? null : this._ground, null, this._enemyFor(res.recipe, this._ground === 'auto' ? null : this._ground), this._unit(res.recipe)?.id ?? null),
      // the alternates (created hidden) on the ghost only when planBuilder.alternates.show is on
      ghostShowsHidden: this._settings.alternates?.show === true,
    };
    this._placing = { entry, baseDoc: out.doc, swapped: false };
    // the map groups: shown first by task (a defence Apchs + Obs, an attack + Rds), whose apchs by task; kept while
    // the task stays the same
    if (this._groupsTask !== res.recipe.task) {
      const st = this._mgSet.start;
      this._groups = new Set(st === 'all' ? MAP_GROUPS.map((g) => g.id) : st === 'none' ? [] : startGroups(res.recipe.task));
      this._whose = startWhose(res.recipe.task);
      this._groupsTask = res.recipe.task;
    }
    this._allNow = false;
    this._mapSyms = null;
    this._mapRead = null;
    this._mapReadFit = null;
    this._preFit = { fit: this._lastFit, result: this._result };
    this._placedFit = null;
    this._ranked = [];
    this._manual = {};
    this._jMoved.clear();
    // J / Shift+J, G, R, P, T, M while placing (capture phase: the placement is modal, so it is ours, not another guide's)
    if (this._jKey) document.removeEventListener('keydown', this._jKey, true);
    this._jKey = (e: KeyboardEvent) => this._placingKey(e);
    document.addEventListener('keydown', this._jKey, true);
    this._cursor = null;
    this._host.hooks({
      onGhost: (anchor, bearing, phase, screen, cursor) => this._onGhost(anchor, bearing, phase, screen, cursor ?? null),
      prepareCommit: (anchor, bearing, cursor) => this._prepareCommit(anchor, bearing, cursor ?? null),
      onEnd: (info) => this._endPlacing(info),
      prompt: (phase) => this._prompt(phase),
    });
    const last = this._host.lastBuilt?.() ?? null;
    this._host.place(entry, out.doc, { replaceLast: !!last && this._replaceLast });
    this._showNote({ mode: `Placing ${res.recipe.name}${last && this._replaceLast ? ` (replaces ${last.name})` : ''}`, text: faces ? `Faces ${fr ? this._frontWord() : th!.word}${fr && res.recipe.task === 'defence' ? ', following its curve' : ''}` : this._prompt('anchor').text, keys: this._keysFor() });
  }

  /**
   * The steps a placement says (the Mgr's bottom bar and status line, and the card): the plan's own first and second
   * click, as the Enemy step tells them.
   */
  private _prompt(phase: 'anchor' | 'bearing'): { step: string; text: string } {
    const r = this._result?.recipe;
    const task = r?.task ?? '';
    const faces = !!this._placing?.entry.faceAt;
    if (phase === 'anchor') {
      if (faces) return { step: 'Place the plan', text: `Click where the HQ goes: it faces ${this._front ? this._frontWord() : this._threatInfo()?.word ?? 'the threat'}` };
      const first = task === 'crossing' ? 'Click H on the water'
        : task === 'advance' ? 'Click the SP of the advance'
          : task === 'withdrawal' ? (r?.layout === 'delay' ? 'Click the Bn HQ on the first delaying posn' : `Click the ${r?.echelon === '21' ? 'Div' : r?.echelon === '18' ? 'Bde' : 'Bn'} HQ of the old posn`)
          : task === 'attack' ? 'Click the Obj'
            : task === 'ambush' ? 'Click the KZ on the Rd'
              : task === 'patrol' ? 'Click the SP'
                : task === 'recce' ? (this._isScreen ? 'Click the Wdr RV in the main posn' : 'Click the SP')
                  : isCanalLayout(r?.layout) ? 'Click the point on the canal' : r?.layout === 'ditch' ? 'Click the point on the ditch' : r?.layout === 'anti-hb' ? 'Click the VP to guard' : 'Click where the HQ goes';
      return { step: 'Step 1 of 2', text: first };
    }
    const second = task === 'crossing' ? 'Aim across to the far bank, then click'
      : task === 'advance' ? 'Aim along the axis of advance, then click'
        : task === 'withdrawal' ? (r?.layout === 'delay' ? 'Move the way the Bn delays back, to the last delaying posn (DP 3), then click' : r && isFmnWithdrawal(r) ? 'Move the way of withdrawal, to the new defensive posn, then click' : 'Move the way the Bn withdraws, to the new main posn, then click')
        : task === 'attack' ? 'Aim toward your own side (where the attack comes from), then click'
          : task === 'ambush' ? 'Aim up the Rd toward where the En comes from, then click'
            : task === 'patrol' ? 'Move to the Obj and click'
              : task === 'recce' ? (this._isScreen ? 'Move out to the ground the En would watch you from, then click' : 'Move to the area to watch (NAI) and click')
                : 'Aim toward the enemy, then click';
    return { step: 'Step 2 of 2', text: second };
  }

  /** The keys that work for the plan in hand while it is placed, and what each does now (card foot, Place step, key notice). */
  private _keysFor(): [string, string][] {
    const k: [string, string][] = [['Click', this._placing?.entry.faceAt ? 'place' : 'set, then aim and place']];
    const ter = this._terrain;
    if (this._smallTask === 'ambush') {
      if (ter) k.push(['J', 'KZ to the better site'], ['Shift J', 'back']);
      k.push(['M', `target ${MOVER_LABEL[MOVERS[(MOVERS.indexOf(this._mover) + 1) % MOVERS.length]].toLowerCase()}`]);
    } else if (ter && !this._isSmall && !this._isCrossing && !this._isAdvance) k.push(['J', 'worst posn to better Gr'], ['Shift J', 'back']);
    const r = this._result?.recipe;
    if (ter && r?.arty && ['defence', 'attack', 'crossing'].includes(r.task)) k.push(['G', 'site the gun area'], ['Shift G', 'back']);
    if (this._isAttack) {
      if (!r?.forCoys && r?.echelon === '16') k.push(['P', this._phases === 1 ? '2 phases' : this._phases === 2 ? '3 phases' : '1 phase']);
      if (r?.echelon === '21' && /^main-/.test(r.layout)) k.push(['P', this._phases === 1 ? '2 phases' : '1 phase']);
      if (this._isPh2) k.push(['R', `Ph 2 by ${this._coys === 2 ? 'C Coy only' : 'C, D Coys'}`]);
      if (this._isPh2) k.push(['B', `Ph 2 ${this._ph2How === 'through' ? 'round the flank' : 'through Obj 1'}`]);
      k.push(['T', this._tanks === 'none' ? 'tanks fire sp' : this._tanks === 'fire' ? 'tanks close sp' : 'no tanks']);
    }
    // E / N: the ground and the layout while armed (the dock's chips do the same)
    if (this._hasGround) { const g = this._nextGround(false); k.push(['E', `ground ${g === 'auto' ? 'Auto' : terrainLabel(this._doc, g).toLowerCase()}`]); }
    if (this._hasLayouts) { const l = this._nextLayout(false); if (l) k.push(['N', `layout ${l === 'auto' ? 'Auto' : this._layoutWord(l).toLowerCase()}`]); }
    // the map groups (Shift + 1 2 3 6 7 8), whose approaches, the tags, everything for now
    if (this._groupsFor(r?.task)) k.push(['Shift 1-8', 'map groups'], ['X', this._whose === 'en' ? 'Own apchs' : 'En apchs'], ['`', this._allNow ? 'your groups' : 'all for now']);
    k.push(['Q', this._labels ? 'labels off' : 'labels on']);
    if (!this._placing?.entry.faceAt) k.push(['Right-click', 'reset the first click']);
    k.push(['Esc', 'cancel']);
    return k;
  }

  /** A key that does nothing for this plan says why (the key notice). */
  private _keyWhy(key: string, why: string): void {
    this._showNote({ mode: `${key}: ${why}`, keys: this._keysFor(), warn: true });
  }

  /** The keys while placing. */
  private _placingKey(e: KeyboardEvent): void {
    if (this._groupKey(e)) return;
    const low = e.key.length === 1 ? e.key.toLowerCase() : '';
    if (!['j', 'r', 'p', 't', 'm', 'g', 'e', 'n', 'b', 'l'].includes(low)) return;
    const tgt = e.target as HTMLElement | null;
    if (tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA' || tgt.tagName === 'SELECT' || tgt.isContentEditable)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const take = () => { e.preventDefault(); e.stopPropagation(); };
    const K = e.shiftKey ? `Shift+${low.toUpperCase()}` : low.toUpperCase();
    const r = this._result?.recipe;
    switch (low) {
      // L: the dock's ledger a page on, Shift+L back (as a Ground Guide Detail tab's letter turns its pages); taken while
      // placing, so it never starts a lasso under the plan
      case 'l':
        take();
        if (!this._card || this._dockFolded) { this._keyWhy(K, this._dockFolded ? 'the ledger is folded away (▴ opens it)' : 'no ledger yet: rest the plan first'); return; }
        if (!this._turnDock(e.shiftKey ? -1 : 1)) this._keyWhy(K, 'the ledger fits one page');
        return;
      // E: the kind of ground (Auto, Plains, Obstacle, Desert, Mountains), Shift+E back; fitted again where it rests
      case 'e':
        take();
        if (!this._hasGround) { this._keyWhy(K, `a ${this._isCrossing ? 'crossing' : this._smallTask} is laid on the ground it reads: no kind of ground to set`); return; }
        this._setGround(this._nextGround(e.shiftKey), true);
        return;
      // N: the layout (Auto, then the family's), Shift+N back; fitted again where it rests
      case 'n': {
        take();
        const next = this._nextLayout(e.shiftKey);
        if (!next) { this._keyWhy(K, 'this plan has one layout'); return; }
        this._setLayout(next, true);
        return;
      }
      // M: an ambush's target (wheeled, tanks, on foot): what NO-GO holds it on the road
      case 'm':
        take();
        if (this._smallTask !== 'ambush') { this._keyWhy('M', 'the target is for an ambush'); return; }
        this._setMover(MOVERS[(MOVERS.indexOf(this._mover) + 1) % MOVERS.length]);
        this._showNote({ mode: `Target: ${MOVER_LABEL[this._mover].toLowerCase()}`, keys: this._keysFor() });
        this._render();
        return;
      // G: the gun areas sited by the Gun Deployment finder; Shift+G back to the plan's (defence, attack, crossing)
      case 'g':
        take();
        if (!this._terrain) { this._keyWhy(K, 'needs the terrain data'); return; }
        if (this._isSmall || this._isAdvance || !r?.arty) { this._keyWhy(K, this._isSmall || this._isAdvance ? 'no gun area on this plan' : 'choose the artillery in the Arty row first'); return; }
        void this._siteGuns(e.shiftKey);
        return;
      case 'r':
        take();
        if (!this._isAttack) { this._keyWhy('R', 'Ph 2 by is for an attack'); return; }
        if (!this._isPh2) { this._keyWhy('R', 'for an attack in two phases (P first)'); return; }
        this._setCoys(this._coys === 2 ? 1 : 2);
        this._showNote({ mode: `Ph 2 by ${this._coysWord()}`, keys: this._keysFor() });
        this._render();
        return;
      // B: phase 2 through Obj 1 over PH-I (the user's traces) or round its flank (IBB p 186 h (1))
      case 'b':
        take();
        if (!this._isAttack) { this._keyWhy('B', 'Ph 2 from is for an attack'); return; }
        if (!this._isPh2) { this._keyWhy('B', 'for an attack in two phases (P first)'); return; }
        this._setPh2How(this._ph2How === 'through' ? 'flank' : 'through');
        this._showNote({ mode: `Ph 2 ${this._howWord()}`, keys: this._keysFor() });
        this._render();
        return;
      case 't':
        take();
        if (!this._isAttack) { this._keyWhy('T', 'tanks are for an attack (a defence: the Tanks row)'); return; }
        this._setTanks(this._tanks === 'none' ? 'fire' : this._tanks === 'fire' ? 'close' : 'none');
        this._showNote({ mode: `Tanks: ${this._tanksWord()}`, keys: this._keysFor() });
        this._render();
        return;
      case 'p':
        take();
        if (!this._isAttack) { this._keyWhy('P', 'phases are for an attack'); return; }
        if (r?.forCoys) { this._keyWhy('P', 'a 3-Coy Bn attacks in one phase'); return; }
        // a Div attack two up: Ph 2 by the Div reserve (PlanDivAttack.withDivOptions); one up is phased already
        if (r && r.echelon === '21' && /^main-/.test(r.layout)) {
          this._setPhases(this._phases === 1 ? 2 : 1);
          this._showNote({ mode: this._phases === 2 ? 'Two phases, Ph 2 by the Div reserve onto his depth' : 'One phase, the Div reserve kept', keys: this._keysFor() });
          this._render();
          return;
        }
        if (r && r.echelon !== '16') { this._keyWhy('P', r.echelon === '21' ? 'one Bde up is phased already: the follow-up Bde round the leading one' : 'phases are laid for a Bn attack'); return; }
        this._setPhases(this._phases === 1 ? 2 : this._phases === 2 ? 3 : 1);
        this._showNote({ mode: this._phases === 2 ? `Two phases, Ph 2 by ${this._coysWord()}` : this._phases === 3 ? `Three phases, Ph 2 by ${this._coysWord()}, Ph 3 by ${this._coys === 1 ? 'D Coy' : 'A, B Coys from Obj 1'}` : 'One phase, a Res kept', keys: this._keysFor() });
        this._render();
        return;
      case 'j':
        take();
        // J on an ambush: the KZ to the best of the better sites along the Rd (the blue ring); Shift+J back where it was
        if (this._smallTask === 'ambush') {
          if (!this._terrain) { this._keyWhy(K, 'needs the terrain data'); return; }
          this._jumpAmbush(e.shiftKey);
          return;
        }
        // a patrol, recce, crossing or advance moves with the mouse (its better sites are shown on the map)
        if (this._isSmall || this._isCrossing || this._isAdvance) { this._keyWhy(K, `a ${this._isCrossing ? 'crossing' : this._isAdvance ? 'advance' : this._smallTask} moves with the mouse: no posn to move`); return; }
        if (!this._terrain) { this._keyWhy(K, 'needs the terrain data'); return; }
        this._jump(e.shiftKey);
        return;
    }
  }

  // ── fit at rest ──────────────────────────────────────────────────────────────────────────────────────────────
  /** The mouse moved only a few px (or the aim a few mrad) from where the plan rests: a hand's jitter, not a new spot. */
  private _sameRest(anchor: XY, bearing: number | null, screen: { x: number; y: number } | null, cursor: XY | null): boolean {
    const r = this._rest;
    if (!r) return false;
    // the anchor itself must not have moved (an ambush's J moves it while the mouse stays put)
    const tol = Math.max(1, (Number((this._host.view() as any)?.resolution) || 1) * 4);
    if (Math.hypot(r.anchor.x - anchor.x, r.anchor.y - anchor.y) > tol) return false;
    if (screen && r.screen) return Math.hypot(screen.x - r.screen.x, screen.y - r.screen.y) <= 4;
    return this._nearSpot(r, anchor, bearing ?? r.bearing, cursor);
  }

  /** Two spots the same within a few screen px (the view's resolution) and a few mrad. */
  private _nearSpot(r: { anchor: XY; bearing: number; cursor?: XY | null }, anchor: XY, bearing: number, cursor: XY | null): boolean {
    const tol = Math.max(1, (Number((this._host.view() as any)?.resolution) || 1) * 4);
    if (Math.hypot(r.anchor.x - anchor.x, r.anchor.y - anchor.y) > tol) return false;
    if (r.cursor && cursor) return Math.hypot(r.cursor.x - cursor.x, r.cursor.y - cursor.y) <= tol;
    const d = Math.abs(((r.bearing - bearing + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
    return d <= 0.005;
  }

  private _onGhost(anchor: XY, bearing: number | null, _phase: 'anchor' | 'bearing', screen: { x: number; y: number } | null, cursor: XY | null = null): void {
    if (!this._placing) return;
    // a jitter of a few px where the plan rests keeps the fit, J's and G's moves and the products
    if (this._rest && !this._restTimer && this._sameRest(anchor, bearing, screen, cursor)) return;
    this._cursor = cursor;
    this._ghostPhase = _phase;
    // moving: back to the quick layout, J's moves dropped, products off, the card says so
    const aimM = this._isSmall || this._isWithdrawal ? this._aimM(anchor, cursor) : null;
    if (aimM !== null && this._result) {
      // a patrol's Obj, a recce's NAI or a withdrawal's new main posn follows the cursor: the quick layout stretched to it
      const res = this._isWithdrawal
        ? solveRecipe(this._result.recipe, this._ctx(this._result.recipe), { ...this._opts(), geom: withdrawalGeom(this._result.recipe, this._doc, aimM) })
        : solveSmall(this._result.recipe, this._ctx(this._result.recipe), this._opts(), aimM);
      this._host.replace(this._docFor(res).doc, false);
      this._placing.swapped = true;
    } else if (this._placing.swapped) { this._host.replace(this._placing.baseDoc, false); this._placing.swapped = false; }
    this._manual = {};
    this._jMoved.clear();
    // a J on an ambush moved the anchor: its note stays for the rest that follows; choosing freely again forgets the moves
    this._jNote = this._noteNext;
    this._noteNext = '';
    if (_phase === 'anchor') this._ambushFrom = [];
    // the plan's products off; the map groups' ground stays, dimmed (planBuilder.map.groups.moving), its ties and tags off
    this._clearProducts(true);
    this._dimGroups();
    if (this._restTimer) clearTimeout(this._restTimer);
    this._restTimer = null;
    this._rest = null;
    this._ranked = [];
    const aimWord = this._prompt(_phase).text;
    if (!this._terrain || bearing === null) {
      // geometry only with an En front drawn: the posns still follow its curve (PlanFit.frontNudges)
      let frontNote = '';
      const gf = !this._terrain && bearing !== null && aimM === null ? this._geomFront(anchor, bearing) : null;
      if (gf) {
        this._host.replace(this._docFor(gf.res).doc, false);
        this._placing.swapped = true;
        const so = gf.rows.find((x) => x.name === 'Stand-off');
        frontNote = so ? ` · ${so.st === 'fail' ? 'on or inside the En front: move back' : `follows ${this._frontWord().replace(/ marked$/, '')}`}` : '';
      }
      this._showCard(screen, this._terrain ? `<div class="pb-card-dim">${esc(_phase === 'anchor' ? aimWord : this._prompt('bearing').text)} to fit it to the ground</div>` : `<div class="pb-card-dim">${esc(aimWord)} · geometry only: Gr not checked${esc(frontNote)}${aimM !== null ? ` · ${this._smallTask === 'patrol' ? 'Obj' : 'NAI'} ${fmtM(aimM)}` : ''}</div>`);
      return;
    }
    this._showCard(screen, `<div class="pb-card-dim">Moving: quick ghost at ${this._isSmall ? 'the rule\'s' : 'doctrinal'} spacing${aimM !== null ? ` · ${this._smallTask === 'patrol' ? 'Obj' : 'NAI'} ${fmtM(aimM)}` : ''}</div>`);
    if (this._settings.fit?.atRest === false) return;
    const ms = Math.max(150, Number(this._settings.fit?.restMs) || 350);
    this._rest = { anchor, bearing, screen, cursor };
    this._restTimer = setTimeout(() => { this._restTimer = null; this._fitAtRest(); }, ms);
  }

  /** How many layouts a fit here runs: Auto's (capped by planBuilder.auto.maxLayouts) or the one chosen. */
  private _fitIds(all = false): string[] {
    const fam = this._families.find((f) => f.id === this._familyId);
    if (!fam) return [this._recipeId];
    const ids = this._famIds(fam);
    if (all) return ids;
    const cap = Math.max(1, Math.floor(Number(this._settings.auto?.maxLayouts) || ids.length));
    // Auto ranks them; a layout chosen by hand is fitted with the others beside it too, so the dock shows every layout's
    // score where the plan rests (the user, 24 Nov 2026); the chosen one always among them, then the family's order
    return [this._recipeId, ...ids.filter((id) => id !== this._recipeId)].filter((id) => ids.includes(id)).slice(0, cap);
  }

  private _fitAtRest(): void {
    const p = this._placing, r = this._rest;
    if (!p || !r) return;
    // the fit is synchronous: say what runs and give the browser a frame to paint it first
    const n = this._fitIds().length;
    this._showCard(r.screen, `<div class="pb-card-dim">${n > 1 ? `Fitting ${n} layouts…` : 'Fitting the plan to the Gr…'}</div>`);
    afterPaint(() => {
      if (this._placing !== p || this._rest !== r || this._destroyed) return;
      let ranked: Fitted[];
      try { ranked = this._fitAll(r.anchor, r.bearing); }
      catch (err) {
        const why = err instanceof Error ? err.message : String(err);
        this._host.log(`Intelligent Deployment: the fit failed here (${why})`, false);
        this._showCard(r.screen, `<div class="pb-card-dim">The fit failed here: ${esc(why)}. The quick ghost stands; move to try again.</div>`);
        return;
      }
      if (!ranked.length) return;
      this._show(ranked);
    });
  }

  /** Take a fitted layout (or ranking) as the ghost: swap the plan, draw the products, update the card. */
  private _show(rankedIn: Fitted[]): void {
    const p = this._placing, r = this._rest;
    if (!p || !r) return;
    // a J / G move refits the one layout placed: the others keep their scores at this spot (the dock's Layouts)
    const ranked = rankedIn.length === 1 && this._ranked.length > 1 && this._held?.rest === r
      ? [rankedIn[0], ...this._ranked.filter((x) => baseId(x.recipe.id) !== baseId(rankedIn[0].recipe.id))]
      : rankedIn;
    this._ranked = ranked;
    // where the plan rests with this reading: the dock puts it back here when the pointer goes onto it
    this._held = { placing: p, rest: r, ranked, spot: this._host.ghostSpot?.() ?? null };
    const best = ranked[0];
    this._lastFit = best;
    this._lastSpot = { anchor: r.anchor, bearing: r.bearing, cursor: r.cursor ?? null };
    this._syncEntry(best);
    this._host.replace(best.doc.doc, true);
    p.swapped = true;
    this._drawProducts(best);
    this._showCard(r.screen, this._cardHtml(ranked));
    if (this._step === 4) this._render();
  }

  private _prepareCommit(anchor: XY, bearing: number, cursor: XY | null = null): any | null {
    if (this._restTimer) clearTimeout(this._restTimer);
    this._restTimer = null;
    if (cursor) this._cursor = cursor;
    const small = this._isSmall;
    if (!this._terrain) {
      // geometry only with an En front drawn: a defence placed following its curve, its rows in the Check step
      const gf = !small && !this._isWithdrawal ? this._geomFront(anchor, bearing) : null;
      if (gf) { this._result = gf.res; return this._docFor(gf.res).doc; }
      // geometry only: a patrol's Obj or a recce's NAI where the second click is
      const aimM = small ? this._aimM(anchor, this._cursor) : null;
      if (aimM === null || !this._result) return null;
      const res = solveSmall(this._result.recipe, this._ctx(this._result.recipe), this._opts(), aimM);
      this._result = res;
      return this._docFor(res).doc;
    }
    // the click where it rests (within a few px: a hand's jitter) with J's / G's moves (or an ambush, patrol, recce
    // fitted there): keep what is shown; elsewhere fit afresh
    const same = !!this._rest && !!this._lastFit && this._nearSpot(this._rest, anchor, bearing, this._cursor);
    const ranked = same && (small || Object.keys(this._manual).length) ? [this._lastFit!] : this._fitAll(anchor, bearing);
    if (!ranked.length) return null;
    this._lastFit = ranked[0];
    this._lastSpot = { anchor, bearing, cursor: this._cursor };
    this._syncEntry(ranked[0]);
    return ranked[0].doc.doc;
  }

  /**
   * Geometry mode (no terrain) with an En front drawn: the chosen defence solved at this spot with its forward posns
   * moved to follow the front (PlanFit.frontNudges: the moves the fit makes, the layout held), the En front and
   * Stand-off rows added. Null: no front, not a defence.
   */
  private _geomFront(anchor: XY, bearing: number): { res: SolveResult; rows: Check[] } | null {
    const fr = this._front, r = this._result;
    if (!fr || !r || r.recipe.task !== 'defence') return null;
    const recipe = r.recipe, ctx = this._ctx(recipe);
    const base = solveRecipe(recipe, ctx, this._opts());
    const piv = base.items.find((i) => i.id === base.pivotId);
    if (!piv) return null;
    const frame = { anchor, bearing, k: 1 / Math.cos(2 * Math.atan(Math.exp(anchor.y / 6378137)) - Math.PI / 2), pivot: piv.pts[0] };
    const fn = frontNudges(base, recipe, ctx.doc, frame, fr);
    // its posns moved, turned to face their part of it, front edges and Pl posts on its curve, the FDL along it
    const res = fn.shape?.refM != null ? solveRecipe(recipe, ctx, { ...this._opts(), nudges: fn.nudges, turns: fn.turns, plShift: fn.plShift, outlines: fn.outlines, paths: fn.paths }) : base;
    const names = new Set(fn.rows.map((x) => x.name));
    res.rows = [...res.rows.filter((x) => !names.has(x.name)), ...fn.rows];
    return { res, rows: fn.rows };
  }

  /** The recipes to fit: the chosen layout, or with Auto the family's layouts (at most auto.maxLayouts); best first (PlanFit.rankFits). */
  private _fitAll(anchor: XY, bearing: number, all = false): Fitted[] {
    const ids = this._fitIds(all);
    const out: Fitted[] = [];
    for (const id of ids) {
      const recipe = this._rcp(id);
      if (!recipe) continue;
      const f = this._fitOne(recipe, anchor, bearing, id === this._recipeId ? this._manual : {});
      if (f) out.push(f);
    }
    // the layout this ground suggests goes first (it only breaks ties: the score card ranks them)
    const first = out[0]?.terrain ? firstLayout(this._doc, out[0].terrain.kind) : null;
    if (first && out.length > 1) out.sort((a, b) => Number(b.recipe.layout === first) - Number(a.recipe.layout === first));
    const ranked = rankFits(out);
    // what Auto would place here (the dock marks it beside a layout chosen by hand)
    if (!all) this._autoPick = ranked[0] ? baseId(ranked[0].recipe.id) : '';
    // a layout chosen by hand is the one placed: first, the others after it in their rank (their scores for the dock)
    if (!(this._auto && this._autoOn) && !all) {
      const i = ranked.findIndex((f) => baseId(f.recipe.id) === this._recipeId);
      if (i > 0) ranked.unshift(...ranked.splice(i, 1));
    }
    return ranked;
  }

  /** What a route card's bearings are: grid (in the grid named) and mils, magnetic too when planBuilder.gmaDeg is set. */
  private _brgNote(grid?: string): string {
    const g = gmaOf(this._settings.gmaDeg);
    const gw = grid ? `grid (${esc(grid)})` : 'grid';
    return g === null ? `${gw} bearings and mils; set the GMA in Settings for magnetic` : `${gw}, mils and magnetic (GMA ${g > 0 ? '+' : ''}${g}°)`;
  }

  /** A bearing cell: grid degrees, mils under it, magnetic beside them when the GMA is set. */
  private _brgCell(gridDeg: number): string {
    const g = gmaOf(this._settings.gmaDeg);
    const mils = String(Math.round((((gridDeg % 360) + 360) % 360) * 6400 / 360) % 6400).padStart(4, '0');
    const mag = g === null ? '' : ` · ${Math.round(((((gridDeg - g) % 360) + 360) % 360))}° M`;
    return `${Math.round(gridDeg)}°<span class="pb-dim"> · ${mils} mils${mag}</span>`;
  }

  private _fitInput(recipe: Recipe, anchor: XY, bearing: number, manual: Record<string, XY>): FitLayoutInput | null {
    const probe = this._probe;
    if (!probe) return null;
    const kind = this._ground === 'auto' ? null : this._ground;
    return {
      recipe, ctx: this._ctx(recipe), opts: this._opts(), ground: probe, anchor, bearing,
      threat: this._startPoint(), front: this._front, manual, begin: () => probe.begin(), enStartM: this._enStartM(),
      enemy: this._enemyFor(recipe, kind), terrain: this._ground,
      unit: this._unit(recipe), force: this._force(recipe, kind),
      night: (recipe.task === 'attack' || recipe.task === 'patrol' || recipe.task === 'ambush') && this._night, nmRules: this._nmRules,
      enemyAt: (recipe.phases ?? 1) >= 2 ? this._enemyPosns() : null,
      // a defence's posns take in the ITG the user designated on the map (Vital / Imp Gr)
      itgAt: recipe.task === 'defence' ? this._itgPosns() : null,
      // an SZ runs to the IB the Ground Guide reads (PlanSz, SZB p 3 para 7)
      borders: recipe.slots.some((s) => s.sym === '00000161') ? this._host.borders?.() ?? null : null,
      // ambush, patrol, recce (PlanSmallOps): the aim point, the Movement / Platoon Guide rules, the foot speeds, the target
      cursor: this._cursor, movRules: this._movRules, plRules: this._plRules, speeds: this._speeds, mover: this._mover,
      // a crossing (PlanCrossing): the Water engine's rules, the light (Annex Q column), this month (the season)
      waterRules: this._waterRules, light: this._light, month: new Date().getMonth() + 1,
      gmaDeg: gmaOf(this._settings.gmaDeg),
      // a two-phase attack: Obj 2 where the user marked it; tanks: the longest En ATGM from the En unit's weapons (ORBAT)
      obj2At: this._obj2At,
      ...(() => {
        const longest = (u: UnitBrief | null) => u?.atgm.filter((w) => w.rangeM).sort((a, b) => (b.rangeM ?? 0) - (a.rangeM ?? 0))[0] ?? null;
        const eu = this._enUnit(recipe, kind);
        let atg = longest(eu), holder = eu, via = '';
        // an En Coy holds no ATGMs of its own: its Bn's support weapons cover its locality, so the Bn's reach counts
        if (!atg && this._orbat) {
          const e = this._enemyFor(recipe, kind);
          if (e.echelon === '14' || e.echelon === '15') {
            const bn = brief(this._orbat, enUnitFor('16', e.type, kind));
            const a2 = longest(bn);
            if (a2 && bn) { atg = a2; holder = bn; via = `, held by the En ${eu?.name ?? 'Coy'}'s parent Bn`; }
          }
        }
        return { enAtgmM: atg?.rangeM ?? null, enAtgmSrc: atg && holder ? `the ${holder.name}'s ${atg.name}, ${fmtM(atg.rangeM!)} (ORBAT${via})` : null };
      })(),
    };
  }

  private _fitOne(recipe: Recipe, anchor: XY, bearing: number, manual: Record<string, XY> = {}): Fitted | null {
    const inp = this._fitInput(recipe, anchor, bearing, manual);
    const fl = inp ? fitLayout(inp) : null;
    if (!fl || !inp) return null;
    // an ambush, patrol or recce has no posns to move or trigger table: its own reading is the fit
    // G's site (the Gun Deployment finder) while its moves stand
    const gs = Object.keys(manual).some((k) => /^gunArea\d*$/.test(k)) && this._gunSite?.key === recipe.id ? [this._gunSite.row] : [];
    if (recipe.task === 'crossing' && gs.length) { const x = this._gunSections({ ...fl, res: { ...fl.res, rows: [...fl.res.rows, ...gs] } }, recipe, gs[0] ?? null); return { ...x, doc: this._docFor(x.raw) }; }
    if (SMALL_TASKS.includes(recipe.task) || recipe.task === 'advance') return { ...fl, doc: this._docFor(fl.raw) };
    if (recipe.task === 'crossing') { const x = this._gunSections(fl, recipe, null); return { ...x, doc: this._docFor(x.raw) }; }
    // the what-if: Sup and C Pen posns, routes and times against the enemy (PlanWhatIf)
    const f0 = withMoves(fl, inp);
    f0.res = { ...f0.res, rows: ctpsOverride([...f0.res.rows, ...this._orbatRows(f0.res), ...this._secondLineRows(f0.res), ...this._liftRows(f0.res), ...gs], recipe) };
    const f = this._gunSections(f0, recipe, gs[0] ?? null);
    return { ...f, doc: this._docFor(f.raw) };
  }

  /**
   * Towed guns on mountain ground (MW s22 pp 240, 244): the Gun area rows set aside the conventional area (not checked
   * until G sites the Bty by sections, then the sections' verdict), and once G has sited them the plan carries one
   * gun-area outline per section site (PlanArty.withGunSections), in the plan and in Create on Map.
   */
  private _gunSections<T extends { res: SolveResult; raw: SolveResult; frame: FitFrame; terrain: { kind: TerrainKind } | null }>(f: T, recipe: Recipe, sited: Check | null): T {
    const kind = f.terrain?.kind ?? null;
    if (kind !== 'mountain' || !recipe.arty) return f;
    const secs = sited && this._gunSite?.key === recipe.id ? this._gunSite.secs ?? [] : [];
    const local: GunSections[] = secs.map((s) => ({ role: s.role, name: s.name, labels: s.labels, rings: s.rings.map((ring) => ring.map(([x, y]) => toLocal(f.frame, { x, y }))) }));
    const rows = mountainGunRows(f.res.rows, recipe.arty, kind, this._gunR.mountains.lightIds, local.length ? sited : null);
    return { ...f, res: withGunSections({ ...f.res, rows }, local), raw: withGunSections(f.raw, local) };
  }

  /**
   * The Gun Deployment tool's own bundle reader (SiteBundle: climate, what stands on the ground): the open reader,
   * 'pending' while it opens (a second G waits for the same), or null without a bundle url. A reader that failed to
   * open is dropped, so the next G tries again.
   */
  private _gunProbe(): SiteBundle | 'pending' | null {
    const url = this._probeUrl;
    if (!url) return null;
    if (this._gunBundle && this._gunBundleUrl === url && !this._gunPending) return this._gunBundle.ready ? this._gunBundle : null;
    if (this._gunPending && this._gunBundleUrl === url) return 'pending';
    this._gunBundle?.destroy();
    const b = new SiteBundle(() => { if (this._gunWanted) void this._siteGuns(false); });
    this._gunBundle = b;
    this._gunBundleUrl = url;
    const pend = b.configure(url, { cacheTiles: Math.max(Number(this._settings.cacheTiles) || 0, 256), useWorker: this._settings.useWorker !== false })
      .catch(() => false)
      .then((ok) => {
        if (this._gunBundle !== b) return null;
        this._gunPending = null;
        if (ok) return b;
        b.destroy();
        this._gunBundle = null;
        this._gunBundleUrl = '';
        this._host.log(`Intelligent Deployment: the gun finder's terrain reader did not open at ${url}`, false);
        return null;
      });
    this._gunPending = pend;
    return 'pending';
  }

  /**
   * G: each gun area on the plan to the best site the Gun Deployment finder reads round it (GunDeploymentFind.findGunAreas:
   * room, level, firm soil, concealment, access, range to the target, behind the front, crest clearance), within its
   * band's spread of where the plan put it: a Bn plan's one, a crossing's each Regt's (a Div bridgehead's four) in turn,
   * each with its own gun. The plan refitted there, so Arty reach and Gun area judge them at their new sites. The target:
   * the Obj in an attack, his FUP on the axis in defence, the bridgehead line (else PL 1) on a crossing; the front: the
   * FDL, the SL in an attack, the water line (the SL) on a crossing. Shift+G takes them all back.
   */
  private async _siteGuns(back: boolean): Promise<void> {
    const r = this._rest, cur = this._lastFit;
    const say = (note: string) => { this._jNote = note; this._showCard(r?.screen ?? null, this._cardHtml(this._ranked)); };
    if (!this._placing || !r || !cur) { say('G works while the plan rests: stop the mouse first.'); return; }
    const a = cur.recipe.arty, op = cur.recipe.task;
    if (!a || !['defence', 'attack', 'crossing'].includes(op)) { say('G: no gun area on this plan (choose the artillery in the Arty row).'); return; }
    const isGun = (k: string) => /^gunArea\d*$/.test(k);
    if (back) {
      if (!Object.keys(this._manual).some(isGun)) { say('Shift+G: the gun areas are where the plan put them.'); return; }
      this._manual = Object.fromEntries(Object.entries(this._manual).filter(([k]) => !isGun(k)));
      this._gunSite = null;
      const f = this._fitOne(cur.recipe, r.anchor, r.bearing, this._manual);
      if (f) { this._jNote = 'G taken back: the gun areas where the plan put them.'; this._show([f]); }
      return;
    }
    const got = this._gunProbe();
    if (got === 'pending') {
      // opening: this G runs once it is open (a second G meanwhile only says so)
      const first = !this._gunWanted;
      this._gunWanted = true;
      say('G: opening the Gr data for the gun finder…');
      if (first) void this._gunPending?.then((x) => {
        if (this._destroyed || this._rest !== r) return;
        if (x) { if (this._gunWanted) void this._siteGuns(false); }
        else { this._gunWanted = false; say('G: the Gr data did not open for the gun finder; G tries again.'); }
      });
      return;
    }
    const b = got;
    if (this._rest !== r || this._lastFit !== cur) return;
    if (!b) { say('G: the gun finder needs the terrain data.'); return; }
    if (!this._orbat) return;
    this._gunWeapons ??= gunWeapons({ weapons: this._orbat.weapons }, this._gunR.planFrac.value);
    const mid = (pts: XY[]): XY => ({ x: pts.reduce((s, q) => s + q.x, 0) / pts.length, y: pts.reduce((s, q) => s + q.y, 0) / pts.length });
    const w = (q: XY): [number, number] => { const z = toWorld(cur.frame, q); return [z.x, z.y]; };
    const item = (role: string) => cur.raw.items.find((i) => i.role === role && i.pts.length);
    const kind = this._ground === 'auto' ? null : this._ground;
    let target: [number, number] | null = null, front: Front | null = null, tWord = '';
    if (op === 'attack') {
      const obj = item('obj'), sl = item('sl');
      if (obj) target = w(mid(obj.pts));
      if (sl) front = { kind: 'line', runs: [sl.pts.map(w)], label: 'the SL' };
      tWord = 'the Obj of the plan';
    } else if (op === 'crossing') {
      const deep = item('bh') ?? item('ph2') ?? item('ph1') ?? item('ph1a') ?? item('obj1'), sl = item('sl');
      if (deep) target = w(mid(deep.pts));
      if (sl) front = { kind: 'line', runs: [sl.pts.map(w)], label: 'the water line (the SL)' };
      tWord = 'the bridgehead';
    } else {
      const fdl = item('fdl');
      if (fdl) {
        const fy = Math.max(...fdl.pts.map((q) => q.y)), fx = mid(fdl.pts).x;
        target = w({ x: fx, y: fy + enemyFupM(this._doc, this._enemyFor(cur.recipe, kind).type)[0] });
        front = { kind: 'line', runs: [fdl.pts.map(w)], label: 'the FDL' };
      }
      tWord = 'the En FUP on the plan\'s axis';
    }
    const month = new Date().getMonth() + 1;
    const regts = a.regts?.length ? a.regts : [a];
    const TONE: Record<Tone, CheckState> = { ok: 'pass', warn: 'warn', bad: 'fail', unknown: 'unchecked' };
    const ORDER: CheckState[] = ['pass', 'unchecked', 'warn', 'fail'];
    const worse = (x: CheckState, y: CheckState) => (ORDER.indexOf(y) > ORDER.indexOf(x) ? y : x);
    const manual = { ...this._manual };
    const parts: string[] = [];
    const secs: { role: string; name: string; rings: [number, number][][]; labels: string[] }[] = [];
    let st: CheckState = 'pass', sited = 0;
    for (let i = 0; i < regts.length; i++) {
      const g = regts[i], role = gunRole(i), ga = item(role);
      if (!ga) continue;
      const W = this._gunWeapons.find((x) => x.id === g.weapon.id);
      if (!W) { parts.push(`${g.name}: the ${g.weapon.name} is not one the gun finder knows`); st = worse(st, 'unchecked'); continue; }
      const C = mid(ga.pts), Cw = w(C);
      // as the Gun Deployment tool reads the season: 100 mm a month is wet; Jul-Sep wet without the climate grid
      const season = seasonFor(month, b.precAt(Cw[0], Cw[1]), 100, [7, 8, 9]);
      const radiusM = Math.max(1500, Math.round((g.band[1] - g.band[0]) / 2 + g.areaM[1]));
      const task: GunTask = {
        centre: Cw, radiusM, target, front, weapon: W, unit: g.unit === 'bty' ? 'bty' : 'regt', op: op === 'defence' ? 'def' : 'attk',
        season: season.season, month, data: dataCatalog(b.manifest),
        inputs: { target: tWord, front: front?.label, centre: `the plan's gun area (${g.name})` },
        seasonWhy: season.why, wetFromMm: 100,
      };
      // towed guns on mountain ground go by section (MW s22 pp 240, 244): the ground as the plan was fitted for it
      const t2 = gunTaskFor(b, task, this._gunR, cur.terrain?.kind === 'mountain');
      b.begin();
      let res;
      try { res = findGunSites(b, b.rules, t2, this._gunR, (x, y) => b.standing(x, y, month)); }
      catch (err) { say(`G: the gun finder failed: ${err instanceof Error ? err.message : String(err)}`); return; }
      if (b.pending()) { this._gunWanted = true; say('G: the ground for the gun areas is loading: it runs again when it arrives.'); return; }
      const s = res.sites[0];
      if (!s) { parts.push(`${g.name}: no ${res.btys ? 'section site' : 'gun area'} within ${fmtM(radiusM)} of the plan's (${res.notes.join(' ') || 'none passes'})`); st = worse(st, 'warn'); continue; }
      const to = toLocal(cur.frame, { x: s.at[0], y: s.at[1] });
      const prev = manual[role] ?? { x: 0, y: 0 };
      const dx = to.x - C.x, dy = to.y - C.y, distM = Math.hypot(dx, dy);
      manual[role] = { x: prev.x + dx, y: prev.y + dy };
      sited++;
      st = worse(st, TONE[s.tone] ?? 'unchecked');
      // the finder scores 0-1
      const sc = s.score <= 1 ? `${Math.round(s.score * 100)} %` : String(Math.round(s.score));
      const where = distM < 50 ? 'where the plan put it' : `${fmtM(distM)} ${Math.abs(dy) >= Math.abs(dx) ? (dy > 0 ? 'forward' : 'back') : dx > 0 ? 'right' : 'left'} of where the plan put it`;
      if (res.btys) {
        // by sections: every Bty's section sites, the plan's gun area on the first (Sec 1), the others added to the plan
        const multi = res.btys.length > 1;
        secs.push({ role, name: g.name, rings: res.btys.flatMap((bt) => bt.sites.map((x) => x.ring)), labels: res.btys.flatMap((bt, bi) => bt.sites.map((_, si) => `${g.name}${multi ? ` B${bi + 1}` : ''} Sec ${si + 1}`)) });
        for (const bt of res.btys) st = worse(st, TONE[bt.tone] ?? 'unchecked');
        parts.push(`${g.name}: by sections (towed ${g.weapon.name} on mountain ground): ${res.btys.map((bt) => `${bt.row.value}${bt.row.fix ? ` (${bt.row.fix})` : ''}: ${bt.sites.map((x, i) => `Sec ${i + 1} ${x.verdict} (${x.rows.filter((q) => q.tone !== 'ok').map((q) => `${q.label} ${q.value}`).join('; ') || 'all checks pass'})`).join(', ')}`).join('; ')}; Sec 1 ${where}. ${res.btys[0].row.why}`);
        continue;
      }
      parts.push(`${g.name}: the best of ${res.sites.length} within ${fmtM(radiusM)} (${res.tried} places tried), score ${sc}, ${where}: ${s.verdict}. ${s.rows.map((x) => `${x.label} ${x.value}`).join('; ')}${s.fixes.length ? `. Fix: ${s.fixes.slice(0, 2).join('; ')}` : ''}`);
    }
    this._gunWanted = false;
    if (!sited && !parts.length) { say('G: no gun area on the plan to site.'); return; }
    this._manual = manual;
    this._gunSite = { key: cur.recipe.id, row: { name: 'Gun site', st, reason: `Sited by Gun Deployment (G; Shift+G takes it back): ${parts.join(' | ')}` }, ...(secs.length ? { secs } : {}) };
    const f = this._fitOne(cur.recipe, r.anchor, r.bearing, this._manual);
    if (f) { this._jNote = `G: ${sited} gun area${sited === 1 ? '' : 's'} sited by the Gun Deployment finder; Shift+G takes ${sited === 1 ? 'it' : 'them'} back`; this._show([f]); }
  }

  /**
   * J on an ambush: the KZ to the best better site along the Rd (the blue ring), the aim kept toward the mouse; the fit
   * runs there at rest. Shift+J takes it back to where it was.
   */
  private _jumpAmbush(back: boolean): void {
    const r = this._rest, s = this._lastFit?.fit.small;
    const say = (note: string) => { this._jNote = note; this._showCard(r?.screen ?? null, this._cardHtml(this._ranked)); };
    if (!this._placing || !this._host.moveAnchor) return;
    if (back) {
      const prev = this._ambushFrom.pop();
      if (!prev) { say('Shift+J: the KZ is where you clicked it.'); return; }
      this._noteNext = 'J move taken back: the KZ where it was.';
      if (!this._host.moveAnchor(prev)) { this._ambushFrom.push(prev); this._noteNext = ''; }
      return;
    }
    if (!r || !s) { say('J works while the plan rests: click the KZ, aim, stop the mouse.'); return; }
    const b = s.better?.[0];
    if (!b) { say('J: no better site on the Rd read.'); return; }
    this._noteNext = `J: the KZ moved ${fmtM(Math.abs(b.alongM))} ${b.alongM < 0 ? 'up the Rd toward the En' : 'down the Rd'} to the site that scores ${b.score} (here ${s.site?.score ?? '?'}); Shift+J takes it back`;
    this._ambushFrom.push({ x: r.anchor.x, y: r.anchor.y });
    if (!this._host.moveAnchor({ x: b.x, y: b.y })) { this._ambushFrom.pop(); this._noteNext = ''; say('J: this plan faces the threat marker; rest the mouse on the blue ring instead.'); }
  }

  /** J: the worst posn to the best spot round it (the layout shown is kept; Auto stops). Shift+J takes the last back. */
  private _jump(back: boolean): void {
    const r = this._rest, cur = this._lastFit;
    if (!this._placing || !r || !cur) { this._jNote = 'J works while the plan rests: stop the mouse first.'; this._showCard(this._rest?.screen ?? null, this._cardHtml(this._ranked)); return; }
    this._auto = false;
    this._recipeId = baseId(cur.recipe.id);
    if (back) {
      const last = [...this._jMoved].pop();
      if (!last) return;
      this._jMoved.delete(last);
      const m = { ...this._manual };
      delete m[last];
      this._manual = m;
      this._jNote = 'J move taken back.';
    } else {
      const inp = this._fitInput(cur.recipe, r.anchor, r.bearing, this._manual);
      if (!inp) return;
      // each spot fitted with its what-if, so J can also move the reserve when its moves are too slow
      const j = nextBestSpot(inp, cur, this._jMoved, (i) => { const fl = fitLayout(i); return fl ? withMoves(fl, i) : null; });
      if (!j) { this._jNote = 'J: no posn does better nearby.'; this._showCard(r.screen, this._cardHtml(this._ranked)); return; }
      this._manual = j.to.manual;
      this._jMoved.add(j.role);
      this._jNote = `J: ${j.label} moved ${fmtM(j.distM)} (Shift+J takes it back)`;
    }
    const f = this._fitOne(cur.recipe, r.anchor, r.bearing, this._manual);
    if (f) this._show([f]);
  }

  /** Every layout of the family fitted where the plan last rested or was placed (Compare). */
  private _runCompare(): void {
    const at = this._lastSpot ?? (this._lastFit ? { anchor: this._lastFit.anchor, bearing: this._lastFit.bearing, cursor: null } : null);
    if (!at || !this._terrain) { this._compare = null; return; }
    const prev = this._cursor;
    this._cursor = at.cursor;
    try { this._compare = this._fitAll(at.anchor, at.bearing, true); }
    catch (err) { this._compare = null; this._msg = `Compare failed: ${err instanceof Error ? err.message : String(err)}`; }
    finally { this._cursor = prev; }
  }

  /** Compare with a frame first to paint "Fitting n layouts…" (the fits are synchronous). */
  private _startCompare(): void {
    if (!this._terrain || !(this._lastSpot || this._lastFit)) { this._runCompare(); this._render(); return; }
    this._compareBusy = true;
    this._render();
    afterPaint(() => {
      if (this._destroyed) return;
      this._runCompare();
      this._compareBusy = false;
      this._render();
    });
  }

  /**
   * Fit the plan as now chosen where it last rested or was placed (after a chip changed it): the Check step and Copy as
   * Text then have its trigger table, route card, H-hour sum or timeline again. False: no spot or no terrain.
   */
  private _refitAtSpot(): boolean {
    const at = this._lastSpot;
    const recipe = this._rcp(this._recipeId);
    if (!at || !recipe || !this._terrain || this._placing) return false;
    const prev = this._cursor;
    this._cursor = at.cursor;
    try {
      const f = this._fitOne(recipe, at.anchor, at.bearing, {});
      if (!f) return false;
      this._lastFit = f;
      this._result = f.res;
      return true;
    } catch (err) {
      this._msg = `The fit failed: ${err instanceof Error ? err.message : String(err)}`;
      return false;
    } finally { this._cursor = prev; }
  }

  /** The entry the Mgr places carries the fitted layout's roles and hidden ids (Auto may change the layout). */
  private _syncEntry(f: Fitted): void {
    const e = this._placing?.entry;
    if (!e) return;
    e.roles = f.doc.roles;
    e.hidden = f.doc.hidden;
    // the layout's own pivot (a canal or ditch layout's is the point on the obstacle, not the HQ): without it the Mgr
    // keeps the first layout's pivot and lays the plan away from where it was fitted
    e.pivot = f.doc.pivotId ?? undefined;
    e.recipe = f.recipe.id;
    e.name = `${f.recipe.name} (built)`;
    e.meta = this._meta(f.recipe, f.terrain?.kind ?? null, f.terrain?.why ?? null, f.enemy, f.unit?.id ?? null);
  }

  /** What a plan was built for, carried on its graphics (`pbMeta`) so Check my plan reads it against the same. */
  private _meta(recipe: Recipe, ground: TerrainKind | null, groundWhy: string | null, enemy: EnemySpec | null, unit: string | null): Record<string, unknown> {
    return {
      ground, groundWhy,
      enemy: enemy ? { echelon: enemy.echelon, type: enemy.type } : null,
      unit, threat: this._startPoint() && recipe.task !== 'attack' ? { ...this._startPoint()! } : null,
      // the En front / area it was laid against (simplified): Check my plan reads it back
      enFront: this._front ? simplifyFront(this._front, 15, 120) : null,
      // the AT Coys grouped to it (read back by Check my plan for the ATGM pairs and AT cover)
      atGroup: this._atGrouped(recipe) ? { id: this._atId, coys: this._atCoys, byPl: recipe.echelon === '15' } : null,
      defTanks: recipe.defTanks ?? 0,
      defTanksUnit: recipe.defTanksUnit ?? null,
      arty: recipe.arty ?? null,
      ad: recipe.ad ?? null,
      inund: recipe.inund ?? null,
      engr: this._engr && (recipe.task === 'defence' || recipe.task === 'crossing' || recipe.enMfAtk) ? this._engrId : null,
      engrCoys: this._engrCoys || null,
      // an attack by day or by night (Check my plan judges its assault frontage the same: DW p 47 in the desert)
      night: recipe.task === 'attack' ? this._night : null,
    };
  }

  /**
   * The placement ended (the Mgr's onEnd). Placed with Keep placing copies on (`again`): this copy's fit is kept for the
   * Check step and the next copy is fitted at its own spot (the hooks stay). Placed: the Check step shows its fit.
   * Cancelled: nothing landed in this run, so the fit and result before Place come back ("nothing placed").
   */
  private _endPlacing(info: PlacementEnd = { placed: false }): void {
    if (this._restTimer) clearTimeout(this._restTimer);
    this._restTimer = null;
    this._rest = null;
    this._held = null;
    if (info.placed && this._lastFit) this._placedFit = this._lastFit;
    if (info.again && this._placing && !this._destroyed) {
      // the next copy starts from the quick layout; its own rest fits it
      this._placing.swapped = true;
      this._ranked = [];
      this._manual = {};
      this._jMoved.clear();
      this._jNote = '';
      this._ambushFrom = [];
      this._noteNext = '';
      this._clearProducts();
      this._removeCard();
      if (this._placedFit) { this._recipeId = baseId(this._placedFit.recipe.id); this._result = this._placedFit.res; this._lastFit = this._placedFit; }
      this._showNote({ mode: 'Placed: click to place another copy', text: 'Each copy is fitted where it rests', keys: this._keysFor() });
      this._render();
      return;
    }
    const placedAny = !!this._placedFit;
    if (!placedAny && this._preFit) {
      this._lastFit = this._preFit.fit;
      this._result = this._preFit.result ?? this._result;
    } else if (this._placedFit) this._lastFit = this._placedFit;
    this._preFit = null;
    this._placedFit = null;
    this._lastBuiltCache = null;
    this._hideNote();
    if (!placedAny && !this._destroyed && this._placing) this._msg = 'Placement cancelled: nothing placed.';
    this._placing = null;
    this._enemyAt = null;
    this._itgAt = null;
    this._mapSyms = null;
    this._mapRead = null;
    this._mapReadFit = null;
    this._allNow = false;
    this._lit = null;
    if (this._mapTimer) clearTimeout(this._mapTimer);
    this._mapTimer = null;
    this._manual = {};
    this._jMoved.clear();
    this._jNote = '';
    this._ambushFrom = [];
    this._noteNext = '';
    if (this._jKey) document.removeEventListener('keydown', this._jKey, true);
    this._jKey = null;
    this._host.hooks(null);
    this._clearProducts();
    this._removeCard();
    this._compare = null;
    this._routesShown = false;
    if (this._destroyed) return;
    if (placedAny && this._lastFit) {
      // what was placed: the Check step shows its fit
      this._recipeId = baseId(this._lastFit.recipe.id);
      this._result = this._lastFit.res;
    }
    this._render();
  }

  // ── the map groups while placing (PlanMapGroups; the user's picks of plan-builder-map-options.html, 5 Dec 2026) ──
  /**
   * planBuilder.map.groups: on or off; which groups show at first (by task, none, all); while the mouse moves the ground
   * lines dim (or hide, or stay) and what is drawn relative to the plan goes; how far round the plan the ground is read;
   * the group verdicts in the dock as rows too, or on the map only.
   */
  private get _mgSet() {
    const m = (this._settings.map?.groups ?? {}) as Record<string, any>;
    const n = (v: unknown, fb: number, lo: number, hi: number) => { const x = Number(v); return v !== null && v !== '' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : fb; };
    return {
      enabled: m.enabled !== false,
      start: (['task', 'none', 'all'].includes(m.start) ? m.start : 'task') as 'task' | 'none' | 'all',
      moving: (['dim', 'hide', 'keep'].includes(m.moving) ? m.moving : 'dim') as 'dim' | 'hide' | 'keep',
      movingOpacity: n(m.movingOpacity, 0.35, 0.1, 1),
      reachM: n(m.reachKm, 2.5, 0.5, 10) * 1000,
      nearApchM: n(m.nearApchM, 300, 50, 2000),
      keyGrN: Math.round(n(m.keyGrN, 3, 0, 10)),
      keyGrM: n(m.keyGrKm, 4, 1, 15) * 1000,
      rows: (m.rows === 'map' ? 'map' : 'dock') as 'dock' | 'map',
    };
  }

  /** The map groups apply: a defence or an attack being placed, with the terrain data, and the setting on. */
  private _groupsFor(task?: string): boolean {
    return !!this._placing && (task === 'defence' || task === 'attack') && this._mgSet.enabled && this._terrain;
  }

  /** The groups shown now: the user's, or every one while ` holds them all. */
  private _shownGroups(): Set<MapGroupId> {
    return this._allNow ? new Set(MAP_GROUPS.map((g) => g.id)) : this._groups;
  }

  /** The map groups' own layer, under the plan's (the ghost and its verdicts stay on top); dimmed as a whole while moving. */
  private _mapLayerOn(): GraphicsLayer | null {
    const view = this._host.view();
    if (!view?.map) return null;
    if (!this._mapLayer || !view.map.layers.includes(this._mapLayer)) {
      this._mapLayer?.destroy();
      this._mapLayer = new GraphicsLayer({ id: 'ms-plan-builder-map', listMode: 'hide', title: 'Plan Builder map groups', visible: this._visible });
      const main = this._layerOn();
      const i = main ? view.map.layers.indexOf(main) : -1;
      if (i >= 0) view.map.add(this._mapLayer, i);
      else view.map.add(this._mapLayer);
    }
    return this._mapLayer;
  }

  /** The symbols on the map the groups read (once per placement): VG / IG, Bdys, obstacles, Own units. Web Mercator. */
  private _mapSymbols(): MapSyms {
    if (this._mapSyms) return this._mapSyms;
    const out: MapSyms = { itg: [], units: [], bdys: [], obstacles: [] };
    try {
      const rd = this._host.readDrawn?.('all');
      const syms = rd ? readSymbols(rd.records) : [];
      const stops = ((ipbDoctrine as any).coding?.manMade?.symbols?.stops ?? {}) as Record<string, { name: string; stops?: string[]; decoy?: boolean }>;
      for (const x of syms) {
        if (!x.pts.length) continue;
        if (x.key === '25242301' || x.key === '00000160') { out.itg.push({ at: centreOf(x.pts), name: x.label || (x.key === '25242301' ? 'Vital Gr' : 'Imp Gr'), mark: x.key === '25242301' ? 'VG' : 'IG' }); continue; }
        if (x.key === '25110100') { if (x.pts.length >= 2) out.bdys.push({ pts: x.pts, name: x.label || null }); continue; }
        const o = stops[x.key];
        if (o) { if (!o.decoy) out.obstacles.push({ pts: x.pts, name: x.label ? `${o.name} ${x.label}` : o.name, stops: o.stops ?? [], side: x.side }); continue; }
        if (x.side === 'own' && (x.key.startsWith('10') || /^251512/.test(x.key))) out.units.push({ at: centreOf(x.pts), label: x.label || x.name });
      }
    } catch { /* nothing read: the groups go without the symbols */ }
    return (this._mapSyms = out);
  }

  /** A doctrine figure (the middle of a range), as PlanFit reads it. */
  private _figure(path: string, fb: number): number {
    const r = resolveRange(this._doc, doctrineAt(this._doc, path));
    return r ? (r[0] + r[1]) / 2 : fb;
  }

  /**
   * The ground round the plan where it rests, read for the map groups and handed to PlanMapGroups in plan metres: the
   * posns and places, the approaches of the side X shows, water, crossings, heights, roads, the symbols on the map, the
   * dead Gr in the forward posns' arcs. Kept for this fit and side; null without the terrain.
   */
  private _readGroups(f: Fitted): MapGroupsRead | null {
    if (this._mapRead && this._mapReadFit === f && this._mapReadWhose === this._whose) return this._mapRead;
    const g = this._probe;
    if (!g || !this._terrain) return null;
    const task: MapInput['task'] = f.recipe.task === 'attack' ? 'attack' : f.recipe.task === 'defence' ? 'defence' : 'other';
    const S = this._mgSet;
    const W = (p: XY) => toWorld(f.frame, p), L = (w: XY) => toLocal(f.frame, w);
    const k = f.frame.k;
    // a Bn plan or bigger: the Bn weapons' reach, as Approaches covered (PlanFit); a Coy or Pl plan the MG's
    const bn = (levelOf(f.recipe.echelon) ?? 2) >= 2;
    const figs: MgFigs = {
      reachM: S.reachM, nearApchM: S.nearApchM,
      fireM: bn ? this._figure('attack.bofRangeMaxM', 1189) : this._figure('fit.mgReachM', 457),
      arcDeg: 30, keyGrN: S.keyGrN, keyGrM: S.keyGrM,
      heldM: this._figure(bn ? 'fit.itg.reachM.bn' : 'fit.itg.reachM.coy', bn ? 400 : 200),
      higherM: this._figure('fit.overlookedM', 10), domM: 1500,
    };
    g.begin();
    const elev = (p: XY) => { const w = W(p); const e = g.elev(w.x, w.y); return Number.isFinite(e) ? e : null; };
    // the plan's posns (their outlines) and places (HQ, Obj, FUP, BOF, Assy)
    const posns: MgPosn[] = [];
    for (const s of f.res.slots) {
      if (!POSN_KINDS.has(s.kind)) continue;
      const it = f.raw.items.find((i) => i.role === s.role && i.geo === 'Area' && i.pts.length >= 3);
      posns.push({ role: s.role, label: s.label, kind: s.kind, ring: it?.pts ?? [], centre: s.centre, faceDeg: (s.turnDeg ?? 0) + (s.faceDeg ?? 0), elevM: elev(s.centre) });
    }
    for (const it of f.raw.items) {
      const kind = placeKind(it.role);
      if (!kind || !it.pts.length || posns.some((p) => p.role === it.role)) continue;
      const c = centreOf(it.pts);
      posns.push({ role: it.role, label: it.label || it.name, kind, ring: it.geo === 'Area' && it.pts.length >= 3 ? it.pts : [], centre: c, elevM: elev(c) });
    }
    if (!posns.length) return null;
    const all = posns.flatMap((p) => (p.ring.length ? p.ring : [p.centre]));
    const x0 = Math.min(...all.map((p) => p.x)), x1 = Math.max(...all.map((p) => p.x)), y0 = Math.min(...all.map((p) => p.y)), y1 = Math.max(...all.map((p) => p.y));
    const mid = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 }, midW = W(mid);
    const R = S.reachM + Math.hypot(x1 - x0, y1 - y0) / 2;
    const mov = g.mov();
    const flat = (xy: ArrayLike<number>) => { const o: XY[] = []; for (let i = 0; i + 1 < xy.length; i += 2) o.push(L({ x: xy[i], y: xy[i + 1] })); return o; };
    const water = (mov?.lines(midW.x, midW.y, R, WATER_KINDS) ?? []).map((l) => ({ pts: flat(l.xy), name: String(l.attrs?.n ?? l.attrs?.name ?? '') || (l.kind === 'canal' ? 'Canal' : 'River') })).filter((l) => l.pts.length >= 2);
    const bridges = (mov?.features(midW.x, midW.y, R, CROSS_KINDS) ?? []).map((x) => ({ at: L({ x: x.x, y: x.y }), name: x.name || null }));
    const sheet = (mov?.features(midW.x, midW.y, S.keyGrM, HIGH_KINDS) ?? []).map((x) => { const e = g.elev(x.x, x.y); return { at: L({ x: x.x, y: x.y }), name: x.name || (PT_KINDS.has(x.kind) ? 'Pt' : x.label), elevM: Number.isFinite(e) ? e : null }; });
    const syms = this._mapSymbols();
    const high: MgHigh[] = [...syms.itg.map((h) => { const e = g.elev(h.at.x, h.at.y); return { at: L(h.at), name: h.name, elevM: Number.isFinite(e) ? e : null, mark: h.mark }; }), ...sheet];
    // the roads that matter to a plan: the MSRs and the trunk / primary / secondary roads across the reach, tertiary roads
    // within half of it (as the tracks), never the streets (unclassified, residential, service: a town's hundreds of
    // them would bury the map) unless the network flags them MSR
    const half = { x0: x0 - S.reachM / 2, y0: y0 - S.reachM / 2, x1: x1 + S.reachM / 2, y1: y1 + S.reachM / 2 };
    const roads = g.roadEdges([midW.x - R * k, midW.y - R * k, midW.x + R * k, midW.y + R * k]).flatMap((e) => {
      const pts = e.pts.map(([x, y]) => L({ x, y }));
      const base = { msr: e.msr, metalled: e.metalled, tankable: e.tankable, cls: e.t, name: e.name || e.rno || '' };
      if (e.msr || MAIN_RD.test(e.t)) return [{ ...base, pts }];
      if (!e.metalled) return [{ ...base, pts }];
      return MINOR_RD.test(e.t) ? clipLine(pts, half).map((p) => ({ ...base, pts: p })) : [];
    });
    // the approaches: the En's where his corridors come in (the fit's) or his C Attk ways onto the Obj; Own only when X shows them
    const enProf = enemyProfile(this._doc, f.enemy?.type ?? 'inf');
    const label = (role: string) => f.res.slots.find((s) => s.role === role)?.label ?? role;
    const apchs: MgApch[] = [];
    if (task === 'defence') {
      for (const a of f.fit.approaches) {
        if (a.path.length < 2) continue;
        const covered = a.coveredBy.length > 0;
        const st: GroupSt = covered ? 'pass' : a.main || a.full ? 'fail' : 'warn';
        const what = `${fmtM(a.lengthM)}, ${Math.round(a.goPct)} % GO${Number.isFinite(a.minWidthM) ? `, narrowest ${fmtM(a.minWidthM)}` : ''}`;
        apchs.push({ id: a.id, name: a.main ? `${a.id} main` : a.id, whose: 'en', main: a.main, path: a.path.map(L), chokes: a.chokes.map((c) => ({ at: L(c.at), widthM: c.widthM, label: c.label })), st,
          text: covered ? `under Own fire from ${a.coveredBy.map(label).join(', ')}; ${what}` : `not under Own fire${a.main || a.full ? ': the En main effort can come this way' : ''}; ${what}`,
          crossings: this._whose === 'en' ? this._crossingsOn(a.path, f.frame, enProf) : [] });
      }
    } else if (task === 'attack') {
      (f.fit.attack?.counter?.apchs ?? []).forEach((c, i) => {
        if (c.path.length < 2) return;
        apchs.push({ id: `ca${i + 1}`, name: `C Attk from ${c.from}`, whose: 'en', main: i === 0, path: c.path, chokes: [], st: 'info',
          text: `onto the Obj in the reorganisation${c.deadAtM !== null ? `; dead Gr ${fmtM(c.deadAtM)} out (DF tgt on it)` : ''}`,
          crossings: this._whose === 'en' ? this._crossingsOn(c.path.map(W), f.frame, f.fit.attack?.counter?.mover ?? 'tracked') : [] });
      });
    }
    if (this._whose === 'own') apchs.push(...this._ownApchs(f, posns));
    // the forward posns' arcs: the dead Gr in them (sight below 0.5 = not seen, eye and target 1.7 m, as PlanFit's Fd of fire)
    const dead: XY[] = [];
    const seen: Record<string, { seen: number; n: number }> = {};
    if (task === 'defence' && g.sight) {
      const dists = [300, 700, figs.fireM].filter((d) => d <= figs.fireM);
      for (const p of posns) {
        if (p.kind !== 'fwd' || p.ring.length < 3) continue;
        const fa = ((p.faceDeg ?? 0) * Math.PI) / 180, ux = Math.sin(fa), uy = Math.cos(fa);
        const out = Math.max(...p.ring.map((q) => (q.x - p.centre.x) * ux + (q.y - p.centre.y) * uy));
        const apex = { x: p.centre.x + ux * out, y: p.centre.y + uy * out }, aw = W(apex);
        const s = { seen: 0, n: 0 };
        for (const da of [-figs.arcDeg, 0, figs.arcDeg]) for (const d of dists) {
          const a = fa + (da * Math.PI) / 180, q = { x: apex.x + d * Math.sin(a), y: apex.y + d * Math.cos(a) }, qw = W(q);
          const v = g.sight(aw.x, aw.y, 1.7, qw.x, qw.y, 1.7);
          if (v === null) continue;
          s.n++;
          if (v >= 0.5) s.seen++;
          else dead.push(q);
        }
        seen[p.role] = s;
      }
    }
    const inp: MapInput = {
      task, whose: this._whose, posns, apchs, high, water, bridges,
      obstacles: syms.obstacles.map((o) => ({ ...o, pts: o.pts.map(L) })),
      roads, units: syms.units.map((u) => ({ at: L(u.at), label: u.label })), bdys: syms.bdys.map((b) => ({ pts: b.pts.map(L), name: b.name })),
      dead, seen, killingGr: f.fit.killingGr ?? null, figs,
    };
    const read = readMapGroups(inp);
    this._mapPending = g.pending();
    this._mapRead = read;
    this._mapReadFit = f;
    this._mapReadWhose = this._whose;
    return read;
  }

  /**
   * Own approaches (X): an attack's ways on foot from the Assy Area (else the FUP) onto the Obj, named by the side they
   * run; a defence's Own moves the what-if times (C Pen, alternates, Sup posns; their verdicts) and the ways from Own FDL
   * onto the En. Corridors a Coy wide (PlanDoctrine enemy.corridorM.15, IPB p 7).
   */
  private _ownApchs(f: Fitted, posns: MgPosn[]): MgApch[] {
    const g = this._probe;
    if (!g) return [];
    const W = (p: XY) => toWorld(f.frame, p), L = (w: XY) => toLocal(f.frame, w);
    const corridor = this._figure('enemy.corridorM.15', 500);
    const what = (a: GroundAvenue) => `${fmtM(a.lengthM)}, ${Math.round(a.goPct)} % GO${Number.isFinite(a.minWidthM) ? `, narrowest ${fmtM(a.minWidthM)}` : ''}`;
    const out: MgApch[] = [];
    if (f.recipe.task === 'attack') {
      const from = posns.find((p) => p.kind === 'assy') ?? posns.find((p) => p.kind === 'fup');
      const obj = posns.find((p) => p.kind === 'obj');
      if (!from || !obj) return out;
      (g.avenues(W(from.centre), W(obj.centre), corridor, 'dismounted') ?? []).forEach((a, i) => {
        const path = a.path.map(L);
        out.push({ id: `own${i + 1}`, name: `${apchSide(path, from.centre, obj.centre)} ${i + 1}`, whose: 'own', main: i === 0, path, chokes: a.chokes.map((c) => ({ at: L(c.at), widthM: c.widthM, label: c.label })), st: 'info',
          text: `on foot from ${from.label} onto ${obj.label}: ${what(a)}`, crossings: this._crossingsOn(a.path, f.frame, 'dismounted') });
      });
      return out;
    }
    (f.whatIf?.triggers ?? []).forEach((t, i) => {
      if (!t.route || t.route.pts.length < 2) return;
      const mover = /^tk-/.test(t.id) ? 'tracked' : 'dismounted';
      out.push({ id: `mv${i + 1}`, name: `${t.who} → ${t.to}`, whose: 'own', main: false, path: t.route.pts, chokes: [], st: t.st, text: moveSpare(t), crossings: this._crossingsOn(t.route.pts.map(W), f.frame, mover) });
    });
    const front = posns.filter((p) => p.kind === 'fwd' && p.ring.length >= 3);
    if (f.fit.from && front.length) {
      const fdl = { x: front.reduce((s, p) => s + p.centre.x, 0) / front.length, y: Math.max(...front.flatMap((p) => p.ring.map((q) => q.y))) };
      (g.avenues(W(fdl), f.fit.from, corridor, 'dismounted') ?? []).slice(0, 2).forEach((a, i) => {
        out.push({ id: `fwd${i + 1}`, name: `onto the En ${i + 1}`, whose: 'own', main: false, path: a.path.map(L), chokes: a.chokes.map((c) => ({ at: L(c.at), widthM: c.widthM, label: c.label })), st: 'info',
          text: `on foot from Own FDL: ${what(a)}`, crossings: this._crossingsOn(a.path, f.frame, 'dismounted') });
      });
    }
    return out;
  }

  /**
   * The crossings a way takes (world points): the class grid read every 30 m along it, a run of one class one crossing,
   * at most six. For tanks the class's verdict (rules.json crossing classes, as the Advance reads them); on foot any serves.
   */
  private _crossingsOn(path: XY[], frame: FitFrame, mover: 'dismounted' | 'tracked'): MgCrossing[] {
    const g = this._probe;
    if (!g || path.length < 2) return [];
    const step = 30 * frame.k;
    const out: MgCrossing[] = [];
    let lastC = -1, lastW: XY | null = null;
    for (let i = 0; i + 1 < path.length && out.length < 6; i++) {
      const a = path[i], b = path[i + 1];
      const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / step));
      for (let j = 0; j < n && out.length < 6; j++) {
        const w = { x: a.x + ((b.x - a.x) * j) / n, y: a.y + ((b.y - a.y) * j) / n };
        const c = g.cls(w.x, w.y);
        if (c === null || !CROSSING[c]) continue;
        if (c === lastC && lastW && Math.hypot(w.x - lastW.x, w.y - lastW.y) <= 3 * step) { lastW = w; continue; }
        lastC = c;
        lastW = w;
        const x = CROSSING[c];
        out.push({ at: toLocal(frame, w), label: CROSS_SHORT[c] ?? 'Crossing', st: mover === 'tracked' ? x.st : 'info', word: mover === 'tracked' ? `${x.word}; for tanks (rules.json crossing classes)` : `${x.word}; on foot it serves` });
      }
    }
    return out;
  }

  /** Draw the groups shown where the plan rests (full strength), their tags decluttered, the lit row's item. */
  private _drawGroups(f: Fitted): void {
    const layer = this._mapLayerOn();
    if (!layer) return;
    layer.graphics.removeAll();
    layer.opacity = 1;
    const read = this._readGroups(f);
    if (!read) return;
    const shown = this._shownGroups();
    const W = (p: XY) => toWorld(f.frame, p);
    const its = read.items.filter((it) => shown.has(it.group));
    const gs: Graphic[] = [];
    for (const it of its) gs.push(...mgGraphics(it, W, this._whose));
    if (this._labels) for (const it of this._mgTags(its, f)) gs.push(tagGraphic(it, W, this._whose));
    layer.addMany(gs);
    if (this._lit) this._lightItem(this._lit);
  }

  /** The mouse moved: the ground lines dim (planBuilder.map.groups.moving), what is drawn relative to the plan and the tags go. */
  private _dimGroups(): void {
    const layer = this._mapLayer;
    this._lit = null;
    if (!layer || !layer.graphics.length) return;
    const m = this._mgSet.moving;
    if (m === 'hide') { layer.graphics.removeAll(); return; }
    layer.graphics.removeMany(layer.graphics.filter((g) => !!g.attributes?.rel || g.attributes?.kind === 'mg-tag' || g.attributes?.kind === 'mg-light').toArray());
    if (m === 'dim') layer.opacity = this._mgSet.movingOpacity;
  }

  /**
   * The tags kept (PlanMapGroups.declutterTags): verdicts first, then by the group's rank; a tag that would sit on another,
   * on the dock or on a posn's own label is dropped (the dock's rows and the chips' tips still say it). Without screen
   * positions (the view not ready) the first 24 by rank.
   */
  private _mgTags(its: MgItem[], f: Fitted): MgItem[] {
    const tagged = its.filter((it) => it.tag).map((it) => ({ it, rank: it.rank - (it.st === 'fail' ? 2 : it.st === 'warn' ? 1 : 0) }));
    const view = this._host.view() as any;
    if (!view?.toScreen) return tagged.sort((a, b) => a.rank - b.rank).slice(0, 24).map((t) => t.it);
    const W = (p: XY) => toWorld(f.frame, p);
    const scr = (p: XY) => { const w = W(p); try { return view.toScreen(new Point({ x: w.x, y: w.y, spatialReference: MERC })) as { x: number; y: number } | null; } catch { return null; } };
    const blocked: { x0: number; y0: number; x1: number; y1: number }[] = [];
    const vr = (view.container as HTMLElement | undefined)?.getBoundingClientRect?.();
    const dr = this._card?.getBoundingClientRect();
    if (vr && dr && dr.width) blocked.push({ x0: dr.left - vr.left, y0: dr.top - vr.top, x1: dr.right - vr.left, y1: dr.bottom - vr.top });
    // the plan's own labels sit at its posns' middles
    for (const s of f.res.slots) { const c = scr(s.centre); if (c) blocked.push({ x0: c.x - 32, y0: c.y - 9, x1: c.x + 32, y1: c.y + 9 }); }
    // the plan's own verdicts as the placer laid them (discs, chips, tags) and the unit symbols it kept clear of
    blocked.push(...this._labelBoxes);
    const w = vr?.width ?? Infinity, h = vr?.height ?? Infinity;
    return declutterTags(tagged, (t) => {
      const s = scr(tagAnchor(t.it));
      if (!s || s.x < 0 || s.y < 0 || s.x > w || s.y > h) return null;
      return tagBox(s, t.it.tag!);
    }, blocked, (t) => t.it.tag!.trim().toLowerCase()).map((t) => t.it);
  }

  /** Light one item on the map (a dock row under the pointer); null takes the light off. */
  private _lightItem(id: string | null): void {
    const layer = this._mapLayer;
    if (!layer) return;
    layer.graphics.removeMany(layer.graphics.filter((g) => g.attributes?.kind === 'mg-light').toArray());
    // a row lights its item, or each of its items (ids separated by spaces)
    const f = this._mapReadFit, ids = id ? id.split(' ') : [];
    const its = this._mapRead?.items.filter((x) => ids.includes(x.id)) ?? [];
    if (!its.length || !f || !this._rest || this._restTimer) return;
    for (const it of its) layer.addMany(lightGraphics(it, (p) => toWorld(f.frame, p)));
  }

  /** The pointer over the dock: a map group's row lights its item. */
  private _dockHover = (e: Event): void => {
    const r = (e.target as HTMLElement | null)?.closest?.('[data-mg]') as HTMLElement | null;
    const id = r?.dataset.mg ?? null;
    if (id === this._lit) return;
    this._lit = id;
    this._lightItem(id);
  };

  /**
   * The dock's On the map: a chip a group (Shift + its number; lit = shown, dashed = shown by ` for now), its worst verdict,
   * its rows in the tip; X whose apchs, Q the tags, ` all for now.
   */
  private _dockMap(): string {
    const read = this._mapRead, shown = this._shownGroups();
    const chips = MAP_GROUPS.map((g) => {
      const on = shown.has(g.id), tmp = this._allNow && !this._groups.has(g.id);
      const rows = read?.rows.filter((r) => r.group === g.id) ?? [];
      const st = read ? groupState(read.rows, g.id) : 'info';
      const n = read?.count[g.id] ?? 0;
      const tip = `${g.what}${rows.length ? `\n${rows.slice(0, 5).map((r) => `${r.st === 'info' ? '·' : r.st === 'pass' ? '✓' : r.st === 'unchecked' ? '…' : '!'} ${r.name}: ${r.text}`).join('\n')}${rows.length > 5 ? `\n${rows.length - 5} more` : ''}` : ''}\nShift+${g.digit}`;
      return `<button type="button" class="pb-c-gc${on ? ' is-on' : ''}${tmp ? ' is-tmp' : ''}${!n && !rows.length ? ' is-empty' : ''}" data-dock="grp:${g.id}" title="${esc(tip)}"><b>⇧${g.digit}</b>${esc(g.short)}${st === 'fail' || st === 'warn' ? cardIcon(st) : ''}</button>`;
    }).join('');
    const whoseTip = this._whose === 'en' ? 'The En apchs are shown (X: Own apchs instead)' : 'The Own apchs are shown (X: the En apchs instead)';
    const ctl = `<button type="button" class="pb-c-gc" data-dock="whose" title="${esc(whoseTip)}">${this._whose === 'en' ? 'En apchs' : 'Own apchs'}${kbd('X')}</button>`
      + `<button type="button" class="pb-c-gc${this._labels ? ' is-on' : ''}" data-dock="labels" aria-pressed="${this._labels}" title="The words on the map on / off: the plan's tags and the groups' (the marks stay; the rows and the chips' tips keep the words)">Labels${kbd('Q')}</button>`
      + `<button type="button" class="pb-c-gc${this._allNow ? ' is-on' : ''}" data-dock="all" title="Every group for now (not kept; again goes back to yours)">All${kbd('`')}</button>`;
    const nOn = MAP_GROUPS.filter((g) => shown.has(g.id)).length;
    const det = !read ? (this._mapPending ? 'Reading the Gr round the plan…' : 'Not read here') : `${nOn} of ${MAP_GROUPS.length} shown${this._mapPending ? ' · Gr still loading' : ''} · within ${fmtM(this._mgSet.reachM)} of the plan`;
    return `<div class="pb-c-col pb-c-sec is-map"><div class="pb-c-sl">On the map<span>${kbd('Shift')}1-8</span></div><div class="pb-c-chips is-mg">${chips}</div><div class="pb-c-chips is-mgc">${ctl}</div><div class="pb-c-det">${esc(det)}</div></div>`;
  }

  /** The shown groups' fails, warns and checks not done as ledger rows after the plan's own (planBuilder.map.groups.rows). */
  private _mgDockRows(): string {
    const read = this._mapRead;
    if (!read || this._mgSet.rows === 'map') return '';
    const shown = this._shownGroups();
    const order: GroupSt[] = ['fail', 'warn', 'unchecked'];
    const rows = read.rows.filter((r) => shown.has(r.group) && order.includes(r.st)).sort((a, b) => order.indexOf(a.st) - order.indexOf(b.st));
    return rows.slice(0, 6).map((r) => `<div class="pb-c-lr pb-c-mg"${r.item ? ` data-mg="${esc(r.item)}"` : ''}><div class="pb-c-lh"><span class="pb-c-vb pb-${r.st}">${cardIcon(r.st as CheckState)}${esc(GROUP_SHORT[r.group])}</span><span class="pb-c-n">${esc(r.name)} <span>· map</span></span><span class="pb-c-x">${esc(r.text)}</span></div></div>`).join('');
  }

  /** The groups shown, in words (the key notice). */
  private _groupsLine(): string {
    const shown = this._shownGroups();
    const on = MAP_GROUPS.filter((g) => shown.has(g.id)).map((g) => g.short);
    return `${on.length ? `Shown: ${on.join(', ')}` : 'No group shown'}${this._allNow ? ' (all for now)' : ''}${shown.has('apch') ? ` · ${this._whose === 'en' ? 'En' : 'Own'} apchs` : ''}`;
  }

  private _toggleGroup(id: MapGroupId, say: boolean): void {
    this._allNow = false;
    const on = !this._groups.has(id);
    if (on) this._groups.add(id);
    else this._groups.delete(id);
    this._afterGroups(say ? `${GROUP_SHORT[id]} ${on ? 'on' : 'off'}` : null);
  }

  /** X: the other side's approaches (one side at a time); the Apchs group comes on with it. */
  private _swapWhose(say: boolean): void {
    this._whose = this._whose === 'en' ? 'own' : 'en';
    if (!this._allNow) this._groups.add('apch');
    const atk = this._lastFit?.recipe.task === 'attack';
    const word = this._whose === 'en' ? (atk ? 'En apchs: his C Attk ways onto the Obj' : 'En apchs onto Own') : (atk ? 'Own apchs onto the Obj' : 'Own moves and apchs onto the En');
    this._afterGroups(say ? word : null);
  }

  /**
   * Q or Labels (the dock's head, the On the map chips, Check my plan): the words on the map on / off, the plan's tags,
   * the chips' minutes and the map groups' tags; the marks stay and the dock still lists every verdict.
   */
  private _toggleLabels(say: boolean): void {
    this._labels = !this._labels;
    if (say) this._showNote({ mode: `Labels ${this._labels ? 'on' : 'off'}`, text: this._labels ? 'The words beside the marks' : 'Marks only: the dock lists every verdict', keys: this._keysFor() });
    const atRest = this._placing && this._rest && !this._restTimer;
    if (this._labelSpec && (!this._placing || atRest)) this._drawLabels(this._labelSpec);
    const f = this._lastFit;
    if (atRest && f && this._held?.rest === this._rest) {
      if (this._groupsFor(f.recipe.task)) this._drawGroups(f);
      this._showCard(null, this._cardHtml(this._ranked));
    }
  }

  /** `: every group for now; again back to the user's own. */
  private _toggleAll(say: boolean): void {
    this._allNow = !this._allNow;
    this._afterGroups(say ? (this._allNow ? 'All groups for now' : 'Your groups') : null);
  }

  /** After a group key or chip: drawn again where the plan rests (and the dock), or the groups turned off taken off while moving. */
  private _afterGroups(note: string | null): void {
    if (note) this._showNote({ mode: note, text: this._groupsLine(), keys: this._keysFor() });
    const f = this._lastFit;
    if (this._placing && this._rest && !this._restTimer && f && this._held?.rest === this._rest) {
      this._drawGroups(f);
      this._showCard(null, this._cardHtml(this._ranked));
      return;
    }
    const layer = this._mapLayer;
    if (!layer) return;
    const shown = this._shownGroups();
    layer.graphics.removeMany(layer.graphics.filter((g) => !!g.attributes?.group && !shown.has(g.attributes.group)).toArray());
  }

  /**
   * The map groups' keys while placing (the Ground Guide's Extended View pattern): Shift + 1 2 3 6 7 8 a group, X whose
   * approaches, Q the tags, ` all for now. True when the key was ours.
   */
  private _groupKey(e: KeyboardEvent): boolean {
    if (!this._placing || e.ctrlKey || e.metaKey || e.altKey) return false;
    const tgt = e.target as HTMLElement | null;
    if (tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA' || tgt.tagName === 'SELECT' || tgt.isContentEditable)) return false;
    const dm = /^Digit([0-9])$/.exec(e.code);
    const digit = dm && e.shiftKey ? Number(dm[1]) : null;
    const low = e.key.length === 1 ? e.key.toLowerCase() : '';
    const act = digit !== null ? 'grp' : e.shiftKey ? null : e.code === 'Backquote' || e.key === '`' ? 'all' : low === 'x' ? 'whose' : low === 'q' ? 'tags' : null;
    if (!act) return false;
    // Q: the labels, for every plan while placing (not only where the map groups are)
    if (act === 'tags') { e.preventDefault(); e.stopPropagation(); this._toggleLabels(true); return true; }
    const gid = digit !== null ? GROUP_OF_DIGIT[digit] : null;
    if (act === 'grp' && !gid) return false;
    e.preventDefault();
    e.stopPropagation();
    const K = digit !== null ? `Shift+${digit}` : act === 'all' ? '`' : low.toUpperCase();
    const task = this._result?.recipe.task;
    if (!this._mgSet.enabled) { this._keyWhy(K, 'the map groups are off (Settings: planBuilder.map.groups.enabled)'); return true; }
    if (task !== 'defence' && task !== 'attack') { this._keyWhy(K, 'the map groups are for a defence or an attack'); return true; }
    if (!this._terrain) { this._keyWhy(K, 'the map groups need the terrain data'); return true; }
    if (act === 'grp') this._toggleGroup(gid!, true);
    else if (act === 'whose') this._swapWhose(true);
    else this._toggleAll(true);
    return true;
  }


  // ── what the fit draws ───────────────────────────────────────────────────────────────────────────────────────
  private _clearProducts(keepGroups = false): void {
    if (!keepGroups) this._mapLayer?.graphics.removeAll();
    const l = this._layer;
    if (!l) return;
    l.graphics.removeMany(l.graphics.filter((g) => g.attributes?.kind !== 'threat').toArray());
    // the labels went with the products: nothing to place again until they are drawn
    this._labelSpec = null;
    this._labelBoxes = [];
    this._labelSeq++;
  }

  /** planBuilder.map.approachBands: his approaches (bands with their chokes) on the map. */
  private get _bandsOn(): boolean { return this._settings.map?.approachBands !== false; }

  /**
   * planBuilder.map.ruleLines: the rule lines (each posn's verdict ring, an attack's fire-lift rings) drawn for every
   * posn ('all'), only those that fail or warn ('selected': the ones the card and the Check step point to; the
   * default) or none.
   */
  private _ruleOn(st: CheckState): boolean {
    const m = this._settings.map?.ruleLines;
    if (m === 'none') return false;
    if (m === 'all') return true;
    return st === 'fail' || st === 'warn';
  }

  /**
   * Draw again what the tab shows on the map after a setting changed: Check my plan's rings, or the fit while the
   * plan rests (the threat marker always).
   */
  private _redrawMap(): void {
    if (this._destroyed) return;
    this._drawThreat();
    if (this._mode === 'check' && this._check) this._drawCheck(this._check);
    else if (this._placing && this._rest && this._lastFit) this._drawProducts(this._lastFit);
  }

  private _drawProducts(f: Fitted): void {
    const layer = this._layerOn();
    if (!layer) return;
    this._clearProducts();
    const gs: Graphic[] = [];
    // with the map groups on, the approaches are the Apchs group's (Shift+3, X whose): not drawn twice
    const groups = this._groupsFor(f.recipe.task);
    for (const a of this._bandsOn && !groups ? f.fit.approaches : []) {
      const path = a.path.map((p) => [p.x, p.y]);
      if (path.length < 2) continue;
      gs.push(new Graphic({ geometry: new Polyline({ paths: [path], spatialReference: MERC }), symbol: new SimpleLineSymbol({ color: [255, 107, 111, a.main ? 0.9 : 0.6], width: a.main ? 3 : 2, style: a.main ? 'solid' : 'dash' }), attributes: { kind: 'apch' } }));
      const mid = a.path[Math.floor(a.path.length * 0.35)];
      gs.push(new Graphic({ geometry: new Point({ x: mid.x, y: mid.y, spatialReference: MERC }), symbol: new TextSymbol({ text: `${a.id}${a.main ? ' main' : ''}`, color: [255, 179, 181], haloColor: [20, 24, 29], haloSize: 1.5, font: { size: 10, weight: 'bold' } }), attributes: { kind: 'apch' } }));
      for (const c of a.chokes.slice(0, 3)) gs.push(new Graphic({ geometry: new Point({ x: c.at.x, y: c.at.y, spatialReference: MERC }), symbol: new SimpleMarkerSymbol({ style: 'circle', size: 10, color: [0, 0, 0, 0], outline: { color: [255, 107, 111], width: 2 } }), attributes: { kind: 'apch' } }));
    }
    // the En front drawn: each forward posn's stand-off straight ahead to it, dotted, with its distance
    for (const l of f.fit.standLinks ?? []) {
      const a = toWorld(f.frame, l.from), b = toWorld(f.frame, l.to);
      gs.push(new Graphic({ geometry: new Polyline({ paths: [[[a.x, a.y], [b.x, b.y]]], spatialReference: MERC }), symbol: new SimpleLineSymbol({ color: [255, 179, 181, 0.85], width: 1.5, style: 'short-dot' }), attributes: { kind: 'standoff' } }));
      gs.push(new Graphic({ geometry: new Point({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, spatialReference: MERC }), symbol: new TextSymbol({ text: fmtM(l.dM), color: [255, 208, 209], haloColor: [20, 24, 29], haloSize: 1.5, font: { size: 9, weight: 'bold' } }), attributes: { kind: 'standoff' } }));
    }
    // the routes dashed; their minutes only with the Check step's Show the routes (a late move's chip carries its own)
    gs.push(...this._routeGraphics(f, !this._placing && this._routesShown));
    gs.push(...this._attackGraphics(f));
    gs.push(...this._smallGraphics(f));
    gs.push(...this._crossGraphics(f));
    gs.push(...this._wdrGraphics(f));
    layer.addMany(gs);
    // the verdicts (discs, chips, tags) laid out by one placer once the dock and the ghost are in place, then the map
    // groups' tags clear of them
    const spec = this._planLabels(f), tok = ++this._labelSeq;
    afterPaint(() => {
      if (tok !== this._labelSeq || this._destroyed) return;
      this._drawLabels(spec);
      if (groups) this._drawGroups(f);
    });
  }

  /**
   * The plan's verdicts for the placer (the user's pick A of plan-builder-label-options.html, 5 Dec 2026): each posn that
   * fails or warns a disc on its outline's outer corner and one tag (PlanMapGroups.posnTag: its worst issue, its late
   * moves merged, " +N"); each late move a chip at its route's end with its minutes; a move in time its dashed line alone
   * (planBuilder.map.labels.passMin 'small': small minutes too). The rule lines setting says which verdicts.
   */
  private _planLabels(f: Fitted): LabelSpec {
    const W = (p: XY) => toWorld(f.frame, p);
    const set = this._lblSet, merge = set.merge === 'posn';
    const slots = f.res.slots;
    const midL = slots.length ? { x: slots.reduce((a, s) => a + s.centre.x, 0) / slots.length, y: slots.reduce((a, s) => a + s.centre.y, 0) / slots.length } : { x: 0, y: 0 };
    const trig = (f.whatIf?.triggers ?? []).filter((t) => t.route && t.route.pts.length >= 2);
    const late = trig.filter((t) => (t.st === 'fail' || t.st === 'warn') && this._ruleOn(t.st));
    const rk = (st: CheckState) => (st === 'fail' ? 0 : st === 'warn' ? 1 : 2);
    const marks: LabelMark[] = [];
    const named = new Set<string>();
    slots.forEach((s, i) => {
      const own = late.filter((t) => t.from === s.label).map((t) => ({ id: t.id, to: t.to, st: t.st, spare: moveSpare(t) }));
      const tag = posnTag(s.label, s.checks, own, merge);
      const st: CheckState = tag ? (tag.st === 'fail' || s.st === 'fail' ? 'fail' : 'warn') : s.st;
      if (!this._ruleOn(st)) return;
      for (const id of tag?.moves ?? []) named.add(id);
      const outline = f.raw.items.find((it) => it.role === s.role && it.pts.length >= 3)?.pts ?? [];
      marks.push({ key: `p:${s.role}`, kind: 'disc', st, at: W(outerCorner(outline, s.centre, midL)), tag: tag?.text ?? null, chip: '', rank: rk(st) * 1000 + i });
    });
    late.forEach((t, i) => {
      const r = t.route!;
      const chip = r.blocked ? 'no route' : t.min === null ? '' : merge ? `${t.min} min` : `${t.min} min · ${moveSpare(t)}`;
      // a move no posn's tag names (its posn not on the plan) keeps a tag of its own at its chip
      const tag = merge && !named.has(t.id) ? `${t.who} → ${t.to} · ${moveSpare(t)}` : null;
      marks.push({ key: `m:${t.id}`, kind: 'chip', st: t.st, at: W(r.pts[r.pts.length - 1]), tag, chip, rank: rk(t.st) * 1000 + 500 + i });
    });
    const small = set.passMin === 'small' ? trig.filter((t) => t.st === 'pass' && t.min !== null).map((t) => ({ at: W(t.route!.pts[Math.floor(t.route!.pts.length / 2)]), text: `${t.min} min` })) : [];
    const icons = f.raw.items.filter((it) => (it.geo === 'Point' || it.geo === 'FPoint') && !it.hidden && !it.noDraw && it.pts.length).map((it) => W(it.pts[0]));
    return { kind: 'status', marks, mid: W(midL), posns: slots.map((s) => W(s.centre)), icons, small };
  }

  /**
   * planBuilder.map.labels: one tag a posn with its late moves merged ('posn') or each check and move with its own words
   * ('each'); moves in time no number ('none') or small minutes ('small'); zoomed out (the posns' middles closer on the
   * screen than wordsMinGapPx) the marks only ('marks') or the words still ('same').
   */
  private get _lblSet(): { merge: 'posn' | 'each'; passMin: 'none' | 'small'; zoomOut: 'marks' | 'same'; wordsMinGapPx: number } {
    const l = (this._settings.map?.labels ?? {}) as Record<string, any>;
    const gap = Number(l.wordsMinGapPx);
    return {
      merge: l.merge === 'each' ? 'each' : 'posn',
      passMin: l.passMin === 'small' ? 'small' : 'none',
      zoomOut: l.zoomOut === 'same' ? 'same' : 'marks',
      wordsMinGapPx: l.wordsMinGapPx !== null && l.wordsMinGapPx !== '' && l.wordsMinGapPx !== undefined && Number.isFinite(gap) ? Math.max(0, gap) : 44,
    };
  }

  /**
   * Lay the verdicts out on the screen (PlanMapGroups.placeLabel), clear of the dock, the unit symbols, the posns' own
   * labels and the threat marker: the discs first (on their corner, else just beside it), the chips at their routes'
   * ends (never lost: the icon alone when the minutes find no room), then the tags worst first, each tried on the plan's
   * outer side first and joined to its mark by a leader when moved away; a tag with no room is left out (the dock lists
   * it). Labels off (Q) or zoomed out (planBuilder.map.labels.zoomOut): the marks only. Placed again when the view comes
   * to rest (_relabel).
   */
  private _drawLabels(spec: LabelSpec | null): void {
    const layer = this._layer;
    this._labelBoxes = [];
    this._labelSpec = spec;
    if (!layer) return;
    layer.graphics.removeMany(layer.graphics.filter((g) => !!g.attributes?.lbl).toArray());
    if (!spec || (!spec.marks.length && !spec.small.length)) return;
    const view = this._host.view() as any;
    this._armRelabel(view);
    const attrs = { kind: spec.kind, lbl: true };
    const gs: Graphic[] = [];
    const pt = (w: XY) => new Point({ x: w.x, y: w.y, spatialReference: MERC });
    const leader = (a: XY, b: XY, st: CheckState) => {
      const line = new Polyline({ paths: [[[a.x, a.y], [b.x, b.y]]], spatialReference: MERC });
      gs.push(new Graphic({ geometry: line, symbol: new SimpleLineSymbol({ color: [11, 13, 16, 0.85], width: 3 }), attributes: attrs }));
      gs.push(new Graphic({ geometry: line, symbol: new SimpleLineSymbol({ color: [...RGB[st], 0.95] as any, width: 1.2 }), attributes: attrs }));
    };
    const disc = (w: XY, st: CheckState) => gs.push(new Graphic({ geometry: pt(w), symbol: new PictureMarkerSymbol({ url: discUrl(st), width: 18, height: 18 }), attributes: attrs }));
    // a picture w x h px (symbol sizes are points: 3 / 4 of a px)
    const pic = (w: XY, url: string, wPx: number, hPx: number) => gs.push(new Graphic({ geometry: pt(w), symbol: new PictureMarkerSymbol({ url, width: wPx * 0.75, height: hPx * 0.75 }), attributes: attrs }));
    const scr = (w: XY): XY | null => { try { const s = view?.toScreen?.(pt(w)); return s && Number.isFinite(s.x) && Number.isFinite(s.y) ? { x: s.x, y: s.y } : null; } catch { return null; } };
    const toW = (x: number, y: number): XY | null => {
      try {
        const m = view?.toMap?.({ x, y });
        if (!m || !Number.isFinite(m.x) || !Number.isFinite(m.y)) return null;
        if (m.spatialReference?.isWGS84) { const [mx, my] = webMercatorUtils.lngLatToXY(m.x, m.y); return { x: mx, y: my }; }
        return { x: m.x, y: m.y };
      } catch { return null; }
    };
    const midS = scr(spec.mid);
    const set = this._lblSet;
    const words = this._labels && (set.zoomOut === 'same' || wordsFit(spec.posns.map(scr).filter((p): p is XY => !!p), set.wordsMinGapPx));
    if (!midS || !view?.toMap) {
      // the view not ready: the marks where they belong, no words
      for (const m of spec.marks) { if (m.kind === 'disc') disc(m.at, m.st); else pic(m.at, chipUrl('', m.st, 22, CHIP_H), 22, CHIP_H); }
      layer.addMany(gs);
      return;
    }
    const screen = { w: Number(view.width) || 1e6, h: Number(view.height) || 1e6 };
    const blocked: Box[] = [];
    const vr = (view.container as HTMLElement | undefined)?.getBoundingClientRect?.();
    const dr = this._card?.getBoundingClientRect();
    if (vr && dr && dr.width) blocked.push({ x0: dr.left - vr.left, y0: dr.top - vr.top, x1: dr.right - vr.left, y1: dr.bottom - vr.top });
    // the unit symbols (the ghost's icons, 28 px with the echelon mark above), the posns' own labels, the threat marker
    for (const w of spec.icons) { const s = scr(w); if (s) blocked.push({ x0: s.x - 22, y0: s.y - 24, x1: s.x + 22, y1: s.y + 17 }); }
    for (const w of spec.posns) { const s = scr(w); if (s) blocked.push({ x0: s.x - 32, y0: s.y - 9, x1: s.x + 32, y1: s.y + 9 }); }
    for (const g of layer.graphics.toArray()) {
      if (g.attributes?.kind !== 'threat' || g.geometry?.type !== 'point' || (g.symbol as any)?.type !== 'simple-marker') continue;
      const s = scr(g.geometry as unknown as XY);
      if (s) blocked.push({ x0: s.x - 24, y0: s.y - 38, x1: s.x + 24, y1: s.y + 14 });
    }
    const order = spec.marks.slice().sort((a, b) => a.rank - b.rank);
    const anchor = new Map<string, XY>();
    const centre = (b: Box): XY => ({ x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 });
    // 1. the discs on their corners (just beside, when a symbol sits there)
    for (const m of order) {
      if (m.kind !== 'disc') continue;
      const s = scr(m.at);
      if (!s) continue;
      const b = placeLabel(s.x, s.y, DISC_PX, DISC_PX, blocked, [0, 14, 24], outward(midS, s), null, 1) ?? { x0: s.x - DISC_PX / 2, y0: s.y - DISC_PX / 2, x1: s.x + DISC_PX / 2, y1: s.y + DISC_PX / 2, r: 0 };
      blocked.push(b);
      const w = b.r ? toW(centre(b).x, centre(b).y) ?? m.at : m.at;
      if (w !== m.at) leader(m.at, w, m.st);
      disc(w, m.st);
      anchor.set(m.key, centre(b));
    }
    // 2. each late move's chip at its route's end: the minutes when the words show, else the icon alone; never lost
    for (const m of order) {
      if (m.kind !== 'chip') continue;
      const s = scr(m.at);
      if (!s) continue;
      const out = outward(midS, s), radii = [0, 14, 28, 44, 66];
      const wpx = (t: string) => (t ? 27 + textPx(t) : 22);
      let t = words ? m.chip : '';
      let b = placeLabel(s.x, s.y, wpx(t), CHIP_H, blocked, radii, out, screen);
      if (!b && t) { t = ''; b = placeLabel(s.x, s.y, 22, CHIP_H, blocked, radii, out, screen); }
      b ??= { x0: s.x - 11, y0: s.y - CHIP_H / 2, x1: s.x + 11, y1: s.y + CHIP_H / 2, r: 0 };
      blocked.push(b);
      const w = b.r ? toW(centre(b).x, centre(b).y) ?? m.at : m.at;
      if (b.r > 14) { const e = edgePoint(s.x, s.y, b), q = toW(e.x, e.y); if (q) leader(m.at, q, m.st); }
      pic(w, chipUrl(t, m.st, wpx(t), CHIP_H), wpx(t), CHIP_H);
      anchor.set(m.key, centre(b));
    }
    // 3. the tags, worst first, on the plan's outer side first; no room: left out (the dock lists it)
    if (words) for (const m of order) {
      const a = anchor.get(m.key);
      if (!m.tag || !a) continue;
      const w = textPx(m.tag) + 14;
      const b = placeLabel(a.x, a.y, w, TAG_H, blocked, [14, 30, 52, 78, 104], outward(midS, a), screen);
      if (!b) continue;
      const at = toW(b.x0 + w / 2, b.y0 + TAG_H / 2);
      if (!at) continue;
      blocked.push(b);
      if (b.r > 14) { const p = toW(a.x, a.y), e = edgePoint(a.x, a.y, b), q = toW(e.x, e.y); if (p && q) leader(p, q, m.st); }
      pic(at, tagUrl(m.tag, m.st, w, TAG_H), w, TAG_H);
    }
    // 4. small minutes on the moves in time (planBuilder.map.labels.passMin 'small')
    if (words) for (const sm of spec.small) {
      const s = scr(sm.at);
      if (!s) continue;
      const b = placeLabel(s.x, s.y, Math.round(textPx(sm.text) * 0.75) + 6, 13, blocked, [0, 8, 16], null, screen);
      const at = b ? toW(centre(b).x, centre(b).y) : null;
      if (!b || !at) continue;
      blocked.push(b);
      gs.push(new Graphic({ geometry: pt(at), symbol: new TextSymbol({ text: sm.text, color: [207, 227, 245], haloColor: [20, 24, 29], haloSize: 1.5, font: { size: 7, weight: 'bold' } }), attributes: attrs }));
    }
    this._labelBoxes = blocked;
    layer.addMany(gs);
  }

  /** Place the labels again when the view comes to rest (a zoom or pan changes what fits where on the screen). */
  private _armRelabel(view: any): void {
    if (!view || this._statWatch?.view === view) return;
    this._statWatch?.h.remove();
    this._statWatch = null;
    try { this._statWatch = { view, h: reactiveUtils.watch(() => view.stationary, (st: boolean) => { if (st) this._relabel(); }) }; }
    catch { /* no watch: placed once */ }
  }

  private _relabel(): void {
    if (this._destroyed || !this._labelSpec) return;
    // while placing only where the plan rests (moving takes the products off)
    if (this._placing && (!this._rest || this._restTimer)) return;
    this._drawLabels(this._labelSpec);
    const f = this._lastFit;
    if (this._placing && f && this._held?.rest === this._rest && this._groupsFor(f.recipe.task)) this._drawGroups(f);
  }

  /**
   * An attack on the map: the fire-lift rings round the objective with the minute each lifts (IC s66 para 7 e (1) pp 304-305), the route
   * on foot from the Assy Area to the FUP, and his MSR choke behind the objective.
   */
  private _attackGraphics(f: Fitted): Graphic[] {
    const a = f.fit.attack;
    const obj = f.raw.items.find((i) => i.role === 'obj');
    if (!a || !obj) return [];
    const gs: Graphic[] = [];
    const W = (p: XY) => toWorld(f.frame, p);
    const text = (p: XY, t: string, color: number[], size = 9, yoffset = 0) => new Graphic({ geometry: new Point({ x: p.x, y: p.y, spatialReference: MERC }), symbol: new TextSymbol({ text: t, color: color as any, haloColor: [20, 24, 29], haloSize: 1.5, yoffset, font: { size, weight: 'bold' } }), attributes: { kind: 'lift' } });
    // labels round the objective's far right corner, or (Obj 1 of two) its near left corner, clear of Obj 2's
    const liftRings = (pts: XY[], lifts: { label: string; rM: number; at: number }[], tag: string, near = false) => {
      const x0 = Math.min(...pts.map((p) => p.x)), x1 = Math.max(...pts.map((p) => p.x)), y0 = Math.min(...pts.map((p) => p.y)), y1 = Math.max(...pts.map((p) => p.y));
      lifts.forEach((l, li) => {
        // the objective's outline grown by the ring's distance, its corners rounded
        const r = l.rM, ring: number[][] = [];
        const corners: [number, number, number][] = [[x1, y1, 0], [x1, y0, 90], [x0, y0, 180], [x0, y1, 270]];
        for (const [cx, cy, a0] of corners) for (let d = 0; d <= 90; d += 15) { const t = ((a0 + d) * Math.PI) / 180; const w = W({ x: cx + r * Math.sin(t), y: cy + r * Math.cos(t) }); ring.push([w.x, w.y]); }
        ring.push(ring[0]);
        gs.push(new Graphic({ geometry: new Polyline({ paths: [ring], spatialReference: MERC }), symbol: new SimpleLineSymbol({ color: [238, 138, 31, 0.75], width: 1.5, style: 'short-dash' }), attributes: { kind: 'lift' } }));
        const la = ((near ? 195 + li * 25 : 15 + li * 25) * Math.PI) / 180;
        gs.push(text(W({ x: (near ? x0 : x1) + r * Math.sin(la), y: (near ? y0 : y1) + r * Math.cos(la) }), `${tag}${l.label} ${hRelText(l.at)}`, [255, 196, 120], 8));
      });
    };
    // two phases: the lifts on Obj 2 from H2, the follow-up Coys' way round Obj 1, H2 at SL 2
    const obj2 = f.raw.items.find((i) => i.role === 'obj2'), p2 = a.hSum?.phase2;
    // the fire-lift rings are rule lines: off with planBuilder.map.ruleLines 'none'
    const lifts = this._settings.map?.ruleLines !== 'none';
    if (lifts) liftRings(obj.pts, a.hSum?.lifts ?? [], '', !!(obj2 && p2));
    if (lifts && obj2 && p2) liftRings(obj2.pts, p2.lifts, 'Ph 2 ');
    const r2 = a.phase2?.route;
    if (r2 && r2.length >= 2 && p2) {
      gs.push(new Graphic({ geometry: new Polyline({ paths: [r2.map((p) => { const w = W(p); return [w.x, w.y]; })], spatialReference: MERC }), symbol: new SimpleLineSymbol({ color: [142, 193, 234, 0.9], width: 2, style: 'short-dot' }), attributes: { kind: 'route' } }));
      const who = f.raw.items.filter((i) => i.role === 'fu1' || i.role === 'fu2').map((i) => i.label.replace(/ Coy$/, '')).join(', ');
      gs.push(text(W(r2[Math.floor(r2.length / 2)]), `${who} Coy${who.includes(',') ? 's' : ''} to FUP 2 ${hRelText(p2.h2At - p2.gapMin)}`, [142, 193, 234]));
      const sl2 = f.raw.items.find((i) => i.role === 'sl2');
      if (sl2) gs.push(text(W({ x: sl2.pts.reduce((s, p) => s + p.x, 0) / sl2.pts.length, y: sl2.pts.reduce((s, p) => s + p.y, 0) / sl2.pts.length }), `H2 = ${hRelText(p2.h2At)}`, [255, 196, 120], 9, -12));
    }
    if (a.route && a.route.length >= 2) {
      gs.push(new Graphic({ geometry: new Polyline({ paths: [a.route.map((p) => { const w = W(p); return [w.x, w.y]; })], spatialReference: MERC }), symbol: new SimpleLineSymbol({ color: [142, 193, 234, 0.9], width: 2, style: 'short-dash' }), attributes: { kind: 'route' } }));
      const m = W(a.route[Math.floor(a.route.length / 2)]);
      if (a.hSum) gs.push(new Graphic({ geometry: new Point({ x: m.x, y: m.y, spatialReference: MERC }), symbol: new TextSymbol({ text: `leave Assy ${hRelText(-a.hSum.leaveBeforeH)}`, color: [142, 193, 234], haloColor: [20, 24, 29], haloSize: 1.5, font: { size: 9, weight: 'bold' } }), attributes: { kind: 'route' } }));
    }
    // the tanks (PlanTanks): when they leave FUP (Tks), their way to the fire posns (fire sp) or when they rush (close sp)
    const ht = a.hSum?.tanks, tkFup = f.raw.items.find((i) => i.role === 'tkFup');
    if (ht && tkFup) {
      const tkText = (p: XY, t: string, yoff = 0) => gs.push(new Graphic({ geometry: new Point({ x: p.x, y: p.y, spatialReference: MERC }), symbol: new TextSymbol({ text: t, color: [150, 214, 150], haloColor: [20, 24, 29], haloSize: 1.5, yoffset: yoff, font: { size: 9, weight: 'bold' } }), attributes: { kind: 'tanks' } }));
      const fc = tkFup.pts.reduce((s, p) => ({ x: s.x + p.x / tkFup.pts.length, y: s.y + p.y / tkFup.pts.length }), { x: 0, y: 0 });
      tkText(W(fc), `Tks leave ${hRelText(ht.leaveAt)}`, -14);
      const route = a.tanks?.route;
      if (route && route.length >= 2) {
        gs.push(new Graphic({ geometry: new Polyline({ paths: [route.map((p) => { const w = W(p); return [w.x, w.y]; })], spatialReference: MERC }), symbol: new SimpleLineSymbol({ color: [150, 214, 150, 0.9], width: 2, style: 'short-dash' }), attributes: { kind: 'tanks' } }));
        tkText(W(route[route.length - 1]), `Tks firing ${hRelText(ht.atAt)}`, 14);
      }
      const tkAx = f.raw.items.find((i) => i.role === 'tkAxis');
      if (tkAx && ht.onObjAt !== null) tkText(W(tkAx.pts[tkAx.pts.length - 1]), `Tks at aslt line ${hRelText(ht.atAt)}, on Obj ${hRelText(ht.onObjAt)}`, 14);
    }
    // his counter-attack ways in onto the last objective (reorganisation): red dashes, a DF target on each
    // (with the map groups on, the En C Attk ways are the Apchs group's under X)
    for (const c of this._groupsFor(f.recipe.task) ? [] : a.counter?.apchs ?? []) {
      const path = c.path.filter((_, i) => i % 4 === 0 || i === c.path.length - 1).map((p) => { const w = W(p); return [w.x, w.y]; });
      gs.push(new Graphic({ geometry: new Polyline({ paths: [path], spatialReference: MERC }), symbol: new SimpleLineSymbol({ color: [229, 72, 77, c.deadAtM !== null ? 0.95 : 0.6], width: 2, style: 'dash' }), attributes: { kind: 'counter' } }));
      const lab = W(c.path[Math.floor(c.path.length * 0.3)]);
      gs.push(new Graphic({ geometry: new Point({ x: lab.x, y: lab.y, spatialReference: MERC }), symbol: new TextSymbol({ text: `En CA from ${c.from}${c.deadAtM !== null ? ` · dead Gr ${fmtM(c.deadAtM)}` : ''}`, color: [255, 179, 181], haloColor: [20, 24, 29], haloSize: 1.5, font: { size: 8, weight: 'bold' } }), attributes: { kind: 'counter' } }));
      if (c.df) {
        const d = W(c.df);
        gs.push(new Graphic({ geometry: new Point({ x: d.x, y: d.y, spatialReference: MERC }), symbol: new SimpleMarkerSymbol({ style: 'x', size: 10, color: [255, 196, 120], outline: { color: [255, 196, 120], width: 2 } }), attributes: { kind: 'counter' } }));
        gs.push(new Graphic({ geometry: new Point({ x: d.x, y: d.y, spatialReference: MERC }), symbol: new TextSymbol({ text: 'DF', color: [255, 196, 120], haloColor: [20, 24, 29], haloSize: 1.5, xoffset: 10, font: { size: 8, weight: 'bold' } }), attributes: { kind: 'counter' } }));
      }
    }
    if (a.choke) {
      const w = W(a.choke.at);
      gs.push(new Graphic({ geometry: new Point({ x: w.x, y: w.y, spatialReference: MERC }), symbol: new SimpleMarkerSymbol({ style: 'diamond', size: 13, color: [229, 72, 77, 0.3], outline: { color: [229, 72, 77], width: 2 } }), attributes: { kind: 'choke' } }));
      gs.push(new Graphic({ geometry: new Point({ x: w.x, y: w.y, spatialReference: MERC }), symbol: new TextSymbol({ text: `En MSR: ${a.choke.kind}`, color: [255, 179, 181], haloColor: [20, 24, 29], haloSize: 1.5, yoffset: 12, font: { size: 9, weight: 'bold' } }), attributes: { kind: 'choke' } }));
    }
    return gs;
  }

  /**
   * An ambush, patrol or recce on the map (PlanSmallOps): the road read and the KZ points the fire group sees (green)
   * or not (red), better sites along the road as rings with their score; the patrol's stretches the threat may see
   * (red) and those hidden from it (green), dangers on the way; each OP's view of the NAI (green dots seen, red not).
   */
  private _smallGraphics(f: Fitted): Graphic[] {
    const s = f.fit.small;
    if (!s) return [];
    const gs: Graphic[] = [];
    const line = (pts: number[][], color: number[], width: number, style: string, kind = 'small') => {
      if (pts.length >= 2) gs.push(new Graphic({ geometry: new Polyline({ paths: [pts], spatialReference: MERC }), symbol: new SimpleLineSymbol({ color: color as any, width, style: style as any }), attributes: { kind } }));
    };
    const dot = (x: number, y: number, color: number[], size = 6, style = 'circle') => gs.push(new Graphic({ geometry: new Point({ x, y, spatialReference: MERC }), symbol: new SimpleMarkerSymbol({ style: style as any, size, color: color as any, outline: { color: [20, 24, 29, 0.8], width: 0.8 } }), attributes: { kind: 'small' } }));
    const label = (x: number, y: number, text: string, color: number[], yoffset = 12, size = 9) => gs.push(new Graphic({ geometry: new Point({ x, y, spatialReference: MERC }), symbol: new TextSymbol({ text, color: color as any, haloColor: [20, 24, 29], haloSize: 1.5, yoffset, font: { size, weight: 'bold' } }), attributes: { kind: 'small' } }));
    if (s.task === 'ambush') {
      if (s.road) line(s.road, [255, 214, 102, 0.55], 4, 'solid');
      for (const p of s.kzPts ?? []) dot(p.x, p.y, p.seen ? [47, 168, 98, 0.95] : [229, 72, 77, 0.95], 6);
      for (const b of s.better ?? []) {
        gs.push(new Graphic({ geometry: new Point({ x: b.x, y: b.y, spatialReference: MERC }), symbol: new SimpleMarkerSymbol({ style: 'circle', size: 22, color: [0, 0, 0, 0], outline: { color: [142, 193, 234], width: 2.5 } }), attributes: { kind: 'small' } }));
        label(b.x, b.y, `Better site ${b.score} (${LAYOUT_LABEL[b.shape.toLowerCase()] ?? b.shape})`, [142, 193, 234], 18);
      }
    } else if (s.task === 'patrol') {
      for (const seg of s.exposed ?? []) line(seg, [229, 72, 77, 0.85], 5, 'solid');
      for (const seg of s.dead ?? []) line(seg, [47, 168, 98, 0.7], 5, 'solid');
      for (const m of (s.marks ?? []).slice(0, 8)) { dot(m.x, m.y, [238, 138, 31, 0.9], 9, 'diamond'); label(m.x, m.y, m.label, [255, 196, 120], 12, 8); }
    } else if (s.task === 'recce') {
      for (const p of s.naiPts ?? []) dot(p.x, p.y, p.by.length ? [47, 168, 98, 0.95] : [229, 72, 77, 0.95], 6);
      for (const o of s.ops ?? []) label(o.x, o.y, `${o.label}: ${o.seenPct} %${o.riseM > 0 ? ` · +${o.riseM} m` : ''}`, [142, 193, 234], -18, 8);
    }
    return gs;
  }

  /** A withdrawal on the map: the routes back as laid on the ground, each with its night march time. */
  private _wdrGraphics(f: Fitted): Graphic[] {
    const w = f.fit.withdrawal;
    if (!w) return [];
    const gs: Graphic[] = [];
    for (const r of w.routes) {
      const pts = w.paths[r.role];
      if (!pts || pts.length < 2) continue;
      // paths are plan metres when the frame is here (the build), world metres when read as drawn (no frame)
      const world = f.frame ? pts.map((p) => toWorld(f.frame, p)) : pts;
      gs.push(new Graphic({ geometry: new Polyline({ paths: [world.map((p) => [p.x, p.y])], spatialReference: MERC }), symbol: new SimpleLineSymbol({ color: [142, 193, 234, 0.9], width: 2, style: 'short-dash' }), attributes: { kind: 'small' } }));
      const m = world[Math.floor(world.length / 2)];
      gs.push(new Graphic({ geometry: new Point({ x: m.x, y: m.y, spatialReference: MERC }), symbol: new TextSymbol({ text: `${r.label} ${r.min} min`, color: [200, 225, 250], haloColor: [20, 24, 29], haloSize: 1.5, yoffset: 10, font: { size: 9, weight: 'bold' } }), attributes: { kind: 'small' } }));
    }
    return gs;
  }

  private _wdrCardLine(f: Fitted): string {
    const w = f.fit.withdrawal!;
    const denial = w.times.find((t) => t.label.startsWith('Time of denial'))?.atMin ?? 180, clear = w.times.find((t) => t.label.startsWith('Forward Coys clear'))?.atMin ?? null;
    return `<div class="pb-card-dim">Denial L+${denial} min${clear !== null ? ` · forward Coys clear of their EPs L+${clear}` : ''} · routes ${w.routes.map((r) => `${r.label.replace('Route ', '')} ${r.min} min`).join(', ')} · blue: the routes back</div>`;
  }

  /** The patrol's Night March chart in the Check step (NightMarchRead on the route out). */
  private _nightChartHtml(n: NonNullable<FittedLayout['fit']['small']>['night']): string {
    if (!n) return '';
    return `<div class="pb-sum">Night March chart, SP to the Obj <span class="pb-dim">(${esc(this._brgNote(n.grid))}; ${n.lengthM} m, ${n.paces} paces, ${n.moveMin} min on the move, ${n.marchMin} min with the Night March halts${n.thermalAtM !== null ? `; inside the En thermal sights ${n.thermalAtM ? `from ${n.thermalAtM} m` : 'the whole way'}` : ''})</span></div><table class="pb-t">${n.legs.map((l) => `<tr><td>Leg ${l.i}</td><td>${this._brgCell(l.gridDeg)}</td><td>${fmtM(l.distM)}</td><td>${l.paces} paces</td><td>${l.min} min</td><td class="pb-dim">${esc(l.sight === 'none' ? '' : l.sight + ' sights')}</td></tr>`).join('')}</table>${n.checks.length ? `<div class="pb-dim">${n.checks.map(esc).join(' · ')}</div>` : ''}`;
  }

  /**
   * The plan's card, docked full width at the foot of the map (the user, 24 Nov 2026: at the cursor it hid the map and
   * the plan), as the Platoon Guide's bar is. A fitted plan fills it (the ledger, the ground and the layouts with their
   * scores, clickable); a passing state (moving, fitting) keeps the last reading dimmed and says what is happening, so
   * the dock does not jump. Its key row leads with the step to do now (the Mgr's placing bar is hidden while it is up).
   * `screen` is kept for the callers; the dock does not follow the cursor.
   */
  private _showCard(_screen: { x: number; y: number } | null, html: string): void {
    if (this._settings.card === false) return;
    const box = this._host.container();
    if (!box) return;
    if (!this._card) {
      const el = document.createElement('div');
      el.className = 'pb-card';
      el.setAttribute('role', 'region');
      el.setAttribute('aria-label', 'Intelligent Deployment: the plan where it rests');
      // the dock takes the mouse: its chips switch the ground and the layout while the plan is armed; nothing reaches the map
      el.addEventListener('click', this._dockClick);
      el.addEventListener('pointerenter', this._holdAtRest);
      // a map group's row lights its item on the map
      el.addEventListener('pointerover', this._dockHover);
      el.addEventListener('pointerleave', () => { this._lit = null; this._lightItem(null); });
      for (const t of ['pointerdown', 'pointerup', 'dblclick', 'wheel', 'contextmenu'] as const) el.addEventListener(t, (e) => e.stopPropagation());
      // the wheel over the dock turns the ledger's pages (it never scrolls, and never zooms the map under it)
      el.addEventListener('wheel', (e) => {
        e.preventDefault();
        if (this._dockPages < 2) return;
        const now = Date.now();
        if (now - this._dockWheelAt < 280 || Math.abs(e.deltaY) < 4) return;
        this._dockWheelAt = now;
        this._turnDock(e.deltaY > 0 ? 1 : -1);
      }, { passive: false });
      box.appendChild(el);
      this._card = el;
      // the map resized (the window, a host panel): the dock's height and its pages again
      if (typeof ResizeObserver !== 'undefined') {
        this._dockRo?.disconnect();
        this._dockRo = new ResizeObserver(() => {
          const c = this._card, b = this._host.container();
          if (c && b && (b.clientWidth !== this._dockBox.w || b.clientHeight !== this._dockBox.h)) this._dockCard(c, b);
        });
        this._dockRo.observe(box);
      }
    }
    const el = this._card;
    const full = html.includes('pb-c-h');
    if (!full && el.classList.contains('is-full') && el.querySelector('.pb-c-status')) {
      // a passing state over a reading (each mouse move): the reading stays, dimmed, the state in its head; the dock
      // keeps its place (no scan of the map's foot per move)
      el.classList.add('is-stale');
      el.querySelector('.pb-c-status')!.innerHTML = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      this._dockStep(el);
      return;
    }
    // the step to do now (the Mgr's placing bar is hidden while the dock is up), then every key that works for the plan
    // in hand and what it does now, as key caps
    // and at its right end the ledger's pages (shown when there is more than one)
    el.innerHTML = `${html}<div class="pb-c-keys"><span class="pb-c-step"></span>${this._keysFor().map(([k, what]) => `<span>${kbd(k)}${esc(what)}</span>`).join('')}<span class="pb-c-pgw" hidden><span class="pb-c-pg"></span><button type="button" class="pb-c-pgb" data-dock="page:-1" aria-label="Previous page of the ledger">‹</button><button type="button" class="pb-c-pgb" data-dock="page:1" aria-label="Next page of the ledger">›</button></span></div>`;
    el.prepend(this._dockGrip());
    this._dockStep(el);
    el.classList.toggle('is-full', full);
    el.classList.toggle('is-folded', full && this._dockFolded);
    // a reading where the plan rests anew opens on the first page (the answer, its worst row, leads); the same reading
    // drawn again (a group switched, J's note, tiles come in, the plan put back where it rested) stays on the page shown
    if (full && this._rest !== this._dockRestOf) { this._dockRestOf = this._rest; this._dockPage = 0; }
    el.classList.remove('is-stale');
    this._dockCard(el, box);
  }

  /** The step to do now, as the Mgr's placing bar says it (Step 1 of 2: Click where the HQ goes ...), at the head of the key row. */
  private _dockStep(el: HTMLElement): void {
    const s = el.querySelector<HTMLElement>('.pb-c-step');
    if (!s) return;
    const p = this._placing ? this._prompt(this._ghostPhase) : null;
    s.innerHTML = p ? `<b>${esc(p.step)}</b>${esc(p.text)}` : '';
  }

  /** The placing phase the Mgr reported last (before the first click, or aiming after it): the dock's step line. */
  private _ghostPhase: 'anchor' | 'bearing' = 'anchor';

  /** The dock taken off the map (and the Mgr's own placing bar given back). */
  private _removeCard(): void {
    this._card?.remove();
    this._card = null;
    this._dockRo?.disconnect();
    this._dockRo = null;
    this._dockBox = { w: 0, h: 0 };
    // the next plan opens on its first page
    this._dockPage = 0;
    this._dockPages = 1;
    if (typeof document !== 'undefined') document.body.classList.remove('pb-docked');
  }

  /** Whether the dock is folded to its head (the ▾ button); kept while the tab lives. */
  private _dockFolded = false;
  /** The layout Auto ranks first where the plan rests (the last fit), marked in the dock beside one chosen by hand. */
  private _autoPick = '';
  /** The last reading shown and where the plan rested for it (the Mgr's ghost spot): the dock holds the plan there. */
  private _held: { placing: unknown; rest: { anchor: XY; bearing: number; screen: { x: number; y: number } | null; cursor?: XY | null }; ranked: Fitted[]; spot: unknown } | null = null;

  /**
   * The pointer went from the map onto the dock: on its way it dragged the ghost to the map's edge (and may have started a
   * fit there). The plan goes back where it rested with its reading, so the dock's chips act on that spot; the next
   * move over the map takes the plan on again, with the ground and layout chosen.
   */
  private _holdAtRest = (): void => {
    const h = this._held, p = this._placing;
    if (!p || !h || h.placing !== p) return;
    if (this._rest === h.rest && !this._restTimer) return;
    if (!h.spot || !this._host.restoreGhost?.(h.spot)) return;
    if (this._restTimer) clearTimeout(this._restTimer);
    this._restTimer = null;
    this._rest = h.rest;
    this._show(h.ranked);
  };

  /**
   * The dock spans the map's full width at its foot (the user, 24 Nov 2026: "full width, docked at bottom"), as the
   * Platoon Guide's bar does, above the host's panels there; the CSS places it. Its height is fixed (the user, 6 Dec
   * 2026: it jumped as its content grew and shrank): the Ground Guide Detail's stops and formula (`_dockPx`), the same
   * whatever it holds; folded (▾) it is its head, the chips and the keys.
   */
  private _dockCard(el: HTMLElement, box: HTMLElement): void {
    el.style.maxHeight = '';
    this._dockBox = { w: box.clientWidth, h: box.clientHeight };
    el.style.height = this._dockFolded ? '' : `${this._dockPx(box)}px`;
    this._dockGrip().setAttribute('aria-valuenow', String(Math.round(this._dockStop * 100)));
    this._dockGrip().setAttribute('aria-valuetext', `${Math.round(this._dockStop * 100)}% of the map`);
    // the Mgr's floating "Click where ..." bar would sit on the dock: hidden while the dock is up, its words are in the dock
    document.body.classList.add('pb-docked');
    this._fitDock(el);
  }

  /** The stop the dock stands at (planBuilder.dock.height, snapped to the nearest of DOCK_STOPS). */
  private get _dockStop(): number {
    const want = Number(this._settings.dock?.height);
    if (!Number.isFinite(want)) return DOCK_STOPS[0];
    return DOCK_STOPS.reduce<number>((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a), DOCK_STOPS[0]);
  }

  /** The dock's height in px at a stop: GroundGuideDetail._px on the map's height (the dock sits in the map). */
  private _dockPx(box: HTMLElement, stop = this._dockStop): number {
    const H = box.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 800);
    return Math.round(Math.min(H - 20, Math.max(DOCK_MIN_PX, H * stop + DOCK_EXTRA_PX)));
  }

  /** The ledger's page shown, the pages it has, when the wheel last turned one, the map's size the dock was laid for. */
  private _dockPage = 0;
  private _dockPages = 1;
  /** The rest spot the page shown belongs to (a new one opens the ledger on page 1). */
  private _dockRestOf: unknown = null;
  private _dockWheelAt = 0;
  private _dockBox = { w: 0, h: 0 };
  private _dockRo: ResizeObserver | null = null;
  private _grip: HTMLButtonElement | null = null;

  /**
   * The grip on the dock's top edge (as the Ground Guide Detail's): drag it and the dock snaps to 40, 50 or 60 % of the
   * map, the one nearest the pointer; Up / Down on the focused grip step through them. Kept in planBuilder.dock.height.
   * One element for the dock's life: put back at its top each time the dock's content is written.
   */
  private _dockGrip(): HTMLButtonElement {
    if (this._grip) return this._grip;
    const g = document.createElement('button');
    g.type = 'button';
    g.className = 'pb-c-grip';
    g.title = 'Drag to size the dock (40, 50 or 60% of the map)';
    g.setAttribute('role', 'slider');
    g.setAttribute('aria-label', 'Dock height');
    g.setAttribute('aria-valuemin', '40');
    g.setAttribute('aria-valuemax', '60');
    const tip = document.createElement('span');
    tip.className = 'pb-c-stop';
    tip.hidden = true;
    g.append(tip);
    let stop = this._dockStop;
    const apply = (s: number) => {
      stop = s;
      const el = this._card, box = this._host.container();
      if (!el || !box || this._dockFolded) return;
      el.style.height = `${this._dockPx(box, s)}px`;
      tip.textContent = `${Math.round(s * 100)}%`;
      this._fitDock(el);
    };
    const nearest = (clientY: number): number => {
      const box = this._host.container();
      if (!box) return stop;
      const r = box.getBoundingClientRect();
      const want = (r.bottom - 10 - clientY - DOCK_EXTRA_PX) / Math.max(1, r.height);
      return DOCK_STOPS.reduce<number>((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a), DOCK_STOPS[0]);
    };
    const keep = (s: number) => {
      if (s === this._dockStop) return;
      try { setSetting(['planBuilder', 'dock', 'height'], s); }
      catch { /* no settings bus (a host without window.symbolEngine): kept for this page */ }
      this._settings = { ...this._settings, dock: { ...(this._settings.dock ?? {}), height: s } };
      this._relabel();
    };
    g.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this._dockFolded) return;
      stop = this._dockStop;
      g.setPointerCapture(e.pointerId);
      g.classList.add('is-drag');
      tip.textContent = `${Math.round(stop * 100)}%`;
      tip.hidden = false;
    });
    g.addEventListener('pointermove', (e) => {
      if (!g.hasPointerCapture(e.pointerId)) return;
      const s = nearest(e.clientY);
      if (s !== stop) apply(s);
    });
    const end = () => {
      if (!g.classList.contains('is-drag')) return;
      g.classList.remove('is-drag');
      tip.hidden = true;
      keep(stop);
    };
    g.addEventListener('pointerup', (e) => { if (g.hasPointerCapture(e.pointerId)) g.releasePointerCapture(e.pointerId); end(); });
    g.addEventListener('pointercancel', end);
    g.addEventListener('lostpointercapture', end);
    g.addEventListener('keydown', (e) => {
      const i = DOCK_STOPS.indexOf(this._dockStop as (typeof DOCK_STOPS)[number]);
      const j = e.key === 'ArrowUp' ? i + 1 : e.key === 'ArrowDown' ? i - 1 : i;
      if (j === i || this._dockFolded) return;
      e.preventDefault();
      e.stopPropagation();
      const s = DOCK_STOPS[Math.min(DOCK_STOPS.length - 1, Math.max(0, j))];
      apply(s);
      keep(s);
    });
    this._grip = g;
    return g;
  }

  /**
   * The dock never scrolls (the user, 28 Nov 2026: the mouse is busy placing the plan, so there is no hand free to scroll
   * and a scrollbar only hides what is below it) and keeps its height (6 Dec 2026). The chips at its right (Ground,
   * Layouts, map groups) stay on every page: a section taller than the band tightens in steps (its notes to two lines,
   * then one, the layouts' legend left out). The ledger runs down the band's columns and pages what does not fit
   * (`_pageDock`). A line cut short carries its whole text as a tooltip; the Check step has every row in full.
   */
  private _fitDock(el: HTMLElement, keep = true): void {
    const body = el.querySelector<HTMLElement>('.pb-c-body');
    if (!body) { this._dockPages = 1; this._dockPage = 0; this._showDockPage(el, false); return; }
    const secs = Array.from(body.querySelectorAll<HTMLElement>(':scope > .pb-c-pick > .pb-c-sec'));
    for (const s of secs) s.classList.remove('is-tight', 'is-tighter');
    if (!el.classList.contains('is-folded')) {
      const over = (s: HTMLElement) => s.scrollHeight > s.clientHeight + 1;
      for (const s of secs) if (over(s)) s.classList.add('is-tight');
      for (const s of secs) if (over(s)) s.classList.add('is-tighter');
    }
    this._pageDock(el, keep);
    // the whole text on the lines cut short (the browser clamps them; nothing else says they were cut)
    for (const t of body.querySelectorAll<HTMLElement>('.pb-c-x, .pb-c-det, .pb-c-items li, .pb-c-wf .v, .pb-c-wf ol li > span, .pb-c-sum > span > span, .pb-c-sum > .pb-c-mv, .pb-c-line .pb-card-dim')) {
      if (t.scrollHeight > t.clientHeight + 1 || t.scrollWidth > t.clientWidth + 1) t.title = t.textContent?.replace(/\s+/g, ' ').trim() ?? '';
      else t.removeAttribute('title');
    }
  }

  /**
   * The ledger laid out as the Ground Guide Detail lays its band (GroundGuideDetail._paginate): when the rows fit one
   * page kept in order they are shared out side by side over the band's width (`_spreadDock`); otherwise every row is
   * set to the narrowest column and goes into the first column (on any page) with room for it, and the columns past the
   * band's width make the next page; a last page with columns to spare is shared out over its whole width again. A row
   * taller than the band tightens (two lines, then one), and is cut past that (its lines' whole text on hover). `keep`:
   * stay on the page shown (a new reading as the plan moves), else the first.
   */
  private _pageDock(el: HTMLElement, keep: boolean): void {
    const band = el.querySelector<HTMLElement>('.pb-c-band');
    const flow = band?.querySelector<HTMLElement>(':scope > .pb-c-flow');
    if (!band || !flow || el.classList.contains('is-folded')) { this._dockPages = 1; this._dockPage = 0; this._showDockPage(el, false); return; }
    flow.style.transition = 'none';
    flow.style.transform = '';
    for (const r of Array.from(flow.querySelectorAll(':scope > .pb-c-rule'))) r.remove();
    const tiles = Array.from(flow.children) as HTMLElement[];
    for (const t of tiles) { t.classList.remove('is-tight', 'is-tighter', 'is-clip', 'is-top'); t.style.maxHeight = ''; }
    const W = band.clientWidth, H = band.clientHeight, G = DOCK_COL_GAP;
    if (!tiles.length || W <= 0 || H <= 0) { this._dockPages = 1; this._dockPage = 0; this._showDockPage(el, false); return; }
    const per = Math.max(1, Math.floor((W + G) / (DOCK_COL_MIN + G)));
    let cols = this._spreadDock(tiles, W, H, per);
    let pages = 1;
    if (!cols) {
      const colW = (W - (per - 1) * G) / per;
      for (const t of tiles) { t.style.width = `${colW}px`; t.style.left = t.style.top = '0px'; }
      this._shrinkDock(tiles, H);
      const fit = this._firstFitDock(tiles, per, colW, W, H);
      cols = fit.cols;
      pages = Math.max(1, Math.ceil(cols.length / per));
      const first = (pages - 1) * per; // the last page's first column
      if (cols.length - first < per) {
        // the last (or only) page has columns to spare: its rows shared out over the whole width; else as they were
        const last = tiles.filter((t) => (fit.colOf.get(t) ?? 0) >= first);
        const placed = this._spreadDock(last, W, H, per, (pages - 1) * (W + G));
        if (placed) cols = [...cols.slice(0, first), ...placed];
        else {
          for (const t of tiles) t.style.width = `${colW}px`;
          cols = this._firstFitDock(tiles, per, colW, W, H).cols;
        }
      }
    }
    // a hairline between two columns of a page (not before a page's first)
    for (const c of cols) {
      if (c.used === 0 || c.x % (W + G) < 1) continue;
      const r = document.createElement('div');
      r.className = 'pb-c-rule';
      r.style.left = `${Math.round(c.x - G)}px`;
      flow.append(r);
    }
    for (const t of tiles) if (parseFloat(t.style.top) < 1) t.classList.add('is-top');
    this._dockPages = pages;
    this._dockPage = keep ? Math.min(this._dockPage, pages - 1) : 0;
    this._showDockPage(el, false);
    void flow.offsetWidth; // the jump to the kept page is not animated; a page turn is
    flow.style.transition = '';
  }

  /** A row taller than the band: its lines to two, then one; past that cut at the band's height. */
  private _shrinkDock(tiles: HTMLElement[], H: number): void {
    for (const t of tiles) {
      if (t.offsetHeight <= H) continue;
      t.classList.add('is-tight');
      if (t.offsetHeight > H) t.classList.add('is-tighter');
      if (t.offsetHeight > H) { t.classList.add('is-clip'); t.style.maxHeight = `${H}px`; }
    }
  }

  /**
   * The rows side by side over the band (GroundGuideDetail._spread): as many columns as there is room for (or one a
   * row), at most DOCK_COL_MAX wide, kept in order and shared out so the tallest column is as short as it can be. Null
   * when a row or a column would be taller than the band: the caller pages.
   */
  private _spreadDock(tiles: HTMLElement[], W: number, H: number, per: number, x0 = 0): Array<{ x: number; used: number }> | null {
    const n = Math.min(per, tiles.length);
    if (n < 1) return null;
    const G = DOCK_COL_GAP;
    const colW = Math.min(DOCK_COL_MAX, (W - (n - 1) * G) / n);
    for (const t of tiles) { t.style.width = `${colW}px`; t.style.left = t.style.top = '0px'; }
    const h = tiles.map((t) => t.offsetHeight);
    if (h.some((x) => x > H)) return null;
    const { starts, max } = balanceDock(h, n, 0);
    if (max > H) return null;
    const cols: Array<{ x: number; used: number }> = [];
    starts.forEach((s, j) => {
      const end = j + 1 < starts.length ? starts[j + 1] : tiles.length;
      const x = x0 + j * (colW + G);
      let y = 0;
      for (let i = s; i < end; i++) { tiles[i].style.left = `${Math.round(x)}px`; tiles[i].style.top = `${Math.round(y)}px`; y += h[i]; }
      cols.push({ x, used: y });
    });
    return cols;
  }

  /** First fit down the columns, `per` to a page of width `W` (GroundGuideDetail._firstFit): each row into the first column with room. */
  private _firstFitDock(tiles: HTMLElement[], per: number, colW: number, W: number, H: number): { cols: Array<{ x: number; used: number }>; colOf: Map<HTMLElement, number> } {
    const G = DOCK_COL_GAP;
    const cols: Array<{ x: number; used: number }> = [];
    const colOf = new Map<HTMLElement, number>();
    const open = (): number => { const i = cols.length; cols.push({ x: Math.floor(i / per) * (W + G) + (i % per) * (colW + G), used: 0 }); return i; };
    for (const t of tiles) {
      const h = t.offsetHeight;
      let ci = cols.findIndex((c) => c.used === 0 || c.used + h <= H);
      if (ci < 0) ci = open();
      const c = cols[ci];
      t.style.left = `${Math.round(c.x)}px`;
      t.style.top = `${Math.round(c.used)}px`;
      c.used += h;
      colOf.set(t, ci);
    }
    return { cols, colOf };
  }

  /** The page shown: the ledger slid to it, the dots and ‹ › at the key row's end, a fade at the band's edge when more follow. */
  private _showDockPage(el: HTMLElement, animate = true): void {
    const band = el.querySelector<HTMLElement>('.pb-c-band');
    const flow = band?.querySelector<HTMLElement>(':scope > .pb-c-flow');
    if (flow && band) {
      if (!animate) flow.style.transition = 'none';
      flow.style.transform = this._dockPage ? `translateX(${-this._dockPage * (band.clientWidth + DOCK_COL_GAP)}px)` : '';
      band.classList.toggle('is-more', this._dockPage + 1 < this._dockPages);
    }
    const w = el.querySelector<HTMLElement>('.pb-c-pgw');
    if (!w) return;
    w.hidden = this._dockPages < 2;
    if (this._dockPages < 2) return;
    const more = this._dockPage + 1 < this._dockPages;
    const pg = w.querySelector<HTMLElement>('.pb-c-pg');
    if (pg) {
      pg.innerHTML = `<span class="pb-c-dots">${Array.from({ length: this._dockPages }, (_, i) => `<i${i === this._dockPage ? ' class="is-on"' : ''}></i>`).join('')}</span><b>Page ${this._dockPage + 1} of ${this._dockPages}</b>${kbd('L')}${more ? 'next' : 'page 1'}`;
      pg.title = `L or the wheel: ${more ? 'next page' : 'back to page 1'} · Shift+L: back`;
    }
  }

  /** Turn the ledger a page (+1 on, -1 back), wrapping as the Ground Guide Detail's pages do. False when it has one. */
  private _turnDock(d: 1 | -1): boolean {
    const el = this._card;
    if (!el || this._dockPages < 2) return false;
    this._dockPage = (this._dockPage + d + this._dockPages) % this._dockPages;
    this._showDockPage(el);
    return true;
  }


  /** A chip of the dock: the ground (data-dock="ground:<kind|auto>"), the layout ("layout:<id|auto>"), or fold. */
  private _dockClick = (e: Event): void => {
    const b = (e.target as HTMLElement | null)?.closest('[data-dock]') as HTMLElement | null;
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    const [act, val] = String(b.dataset.dock).split(':');
    if (act === 'fold') {
      this._dockFolded = !this._dockFolded;
      b.textContent = this._dockFolded ? '▴' : '▾';
      const el = this._card, box = this._host.container();
      el?.classList.toggle('is-folded', this._dockFolded);
      if (el && box) this._dockCard(el, box);
      // the dock's top moved: the labels and the groups' tags placed again round it
      this._relabel();
      return;
    }
    if (act === 'page') { this._turnDock(val === '-1' ? -1 : 1); return; }
    if (act === 'ground') this._setGround((val as 'auto' | TerrainKind) || 'auto');
    else if (act === 'layout') this._setLayout(val || 'auto');
    else if (act === 'grp') { if (MAP_GROUPS.some((g) => g.id === val)) this._toggleGroup(val as MapGroupId, false); }
    else if (act === 'whose') this._swapWhose(false);
    else if (act === 'labels') this._toggleLabels(false);
    else if (act === 'all') this._toggleAll(false);
  };

  /** The ground's word for the dock and the key notice: Auto, or the kind set. */
  private _groundWord(kind: 'auto' | TerrainKind): string {
    return kind === 'auto' ? 'Auto (read off the terrain where the plan rests)' : terrainLabel(this._doc, kind);
  }

  /** A layout's short name (Two up, Three up...) for the dock and the key notice. */
  private _layoutWord(id: string): string {
    if (id === 'auto') return 'Auto (the best where it rests)';
    const r = this._rcp(id);
    return LAYOUT_LABEL[r?.layout ?? ''] ?? r?.name ?? id;
  }

  /**
   * The ground set (the dock's chips, E, the tab's Ground row while placing): the plan solved again and, while it rests,
   * fitted again on the spot. `say` puts the change in the key notice (a key; a chip shows it in the dock itself).
   */
  private _setGround(kind: 'auto' | TerrainKind, say = false): void {
    if (kind !== 'auto' && !TERRAIN_KINDS.includes(kind)) return;
    this._ground = kind;
    if (this._placing) this._swapPlan(`Ground: ${this._groundWord(kind)}`);
    else this._solve();
    this._render();
    if (say) this._showNote({ mode: `Ground: ${this._groundWord(kind)}`, keys: this._keysFor() });
  }

  /** The layout set (the dock's chips, N, the tab's Layout row while placing): Auto ranks them, else the one chosen. */
  private _setLayout(id: string, say = false): void {
    if (id === 'auto') {
      if (!this._autoOn || !this._terrain) { this._keyWhy('Auto', !this._terrain ? 'Auto ranks the layouts on the ground: it needs terrain data' : 'Auto is switched off in the Options'); return; }
      this._auto = true;
    } else {
      const fam = this._families.find((f) => f.id === this._familyId);
      if (!fam || !this._famIds(fam).includes(id)) return;
      this._recipeId = id;
      this._auto = false;
      this._manual = {};
    }
    if (this._placing) this._swapPlan(`Layout: ${this._layoutWord(id)}`);
    else this._solve();
    this._render();
    if (say) this._showNote({ mode: `Layout: ${this._layoutWord(id)}`, keys: this._keysFor() });
  }

  /** The ground's order for E (Shift+E back): Auto, then the kinds. */
  private _nextGround(back: boolean): 'auto' | TerrainKind {
    const all: ('auto' | TerrainKind)[] = ['auto', ...TERRAIN_KINDS];
    const i = all.indexOf(this._ground);
    return all[(i + (back ? all.length - 1 : 1)) % all.length];
  }

  /** The layouts' order for N (Shift+N back): Auto (with the terrain and Auto on), then the family's layouts. */
  private _nextLayout(back: boolean): string | null {
    const fam = this._families.find((f) => f.id === this._familyId);
    const ids = fam ? this._famIds(fam) : [];
    const all = [...(this._autoOn && this._terrain ? ['auto'] : []), ...ids];
    if (all.length < 2) return null;
    const now = this._auto && this._autoOn && this._terrain ? 'auto' : this._recipeId;
    const i = Math.max(0, all.indexOf(now));
    return all[(i + (back ? all.length - 1 : 1)) % all.length];
  }

  /** The family has a choice of layout (the dock's Layouts and N). */
  private get _hasLayouts(): boolean {
    const fam = this._families.find((f) => f.id === this._familyId);
    return !!fam && this._famIds(fam).length > 1;
  }

  /** The plan has a kind of ground to set (an ambush, patrol, recce or crossing has none). */
  private get _hasGround(): boolean {
    return !this._isSmall && !this._isCrossing;
  }

  /**
   * The cursor card for a fitted plan, laid out as a ledger (the user's pick C of plan-builder-card-options.html,
   * 24 Nov 2026): the plan, its ground, En and fit score; every fail and warn as a row, worst first, the first open with
   * its race or lines, why and fixes; the passes and the checks not done counted; the Gr moves the fit made; the layouts
   * at this spot with why Auto put the first one first; the task's own line. Sizes and colours are GroundGuideTokens'.
   */
  private _cardHtml(ranked: Fitted[]): string {
    const best = ranked[0];
    // no fit yet (a key pressed before the plan rested): the note alone
    if (!best) return this._jNote ? `<div class="pb-card-dim">${esc(this._jNote)}</div>` : '';
    const all: (Check & { name: string })[] = [...best.res.rows, ...best.res.slots.flatMap((s) => s.checks.map((c) => ({ ...c, name: `${s.label}: ${c.name}` })))];
    // fails first, then warns; a posn's check that repeats a plan row of the same name (the reserve's own Moves in time)
    // is that row again: shown once
    const planNames = new Set(best.res.rows.map((c) => c.name));
    const bad = [...all.filter((c) => c.st === 'fail'), ...all.filter((c) => c.st === 'warn')]
      .filter((c) => !c.name.includes(': ') || !planNames.has(c.name.slice(c.name.indexOf(': ') + 2)));
    // a straight-line screen is green with its word, but no verdict on the route: counted apart from the passes
    const nScreen = all.filter(isScreen).length;
    const nPass = all.filter((c) => c.st === 'pass').length - nScreen, grey = all.filter((c) => c.st === 'unchecked');
    // the head: the plan, what it was fitted against, its score
    const ctx: string[] = [];
    if (best.terrain) ctx.push(`${terrainLabel(this._doc, best.terrain.kind)}${best.terrain.source === 'assumed' ? ' assumed' : ''}`);
    if (best.enemy) ctx.push(`En ${echelonLabel(this._doc, best.enemy.echelon)} ${String((planDoctrine as any).enemy?.types?.[best.enemy.type]?.label ?? best.enemy.type)}`);
    if (best.fit.from && !best.fit.fromAssumed) ctx.push('faces the En marked');
    else if (best.fit.fromAssumed && best.fit.fromAssumedM) ctx.push(`En start ${+(best.fit.fromAssumedM / 1000).toFixed(1)} km (your figure)`);
    if (best.fit.pending) ctx.push('Gr loading…');
    const score = Math.max(0, Math.min(100, Math.round(best.fit.score)));
    const autoNow = this._auto && this._autoOn && this._terrain;
    // Auto's pick ranked with checks not done (or the ground only assumed) is provisional: it may change once they are read
    if (autoNow && (grey.length || best.terrain?.source === 'assumed')) ctx.push(`Auto's pick may change: ${[grey.length ? `${grey.length} check${grey.length > 1 ? 's' : ''} not done` : '', best.terrain?.source === 'assumed' ? 'Gr assumed' : ''].filter(Boolean).join(', ')}`);
    // the head's tally, the answer in one line (folded too: the ledger is hidden, the ground and the layouts stay): the
    // fails and warns, then the passes and the checks not done, each as icon, count and word
    const nf = best.fit.fails, nw = best.fit.warns;
    const tally = (st: CheckState, n: number, word: string) => `<span class="pb-c-tl pb-${st}">${cardIcon(st)}<b>${n}</b><span>${word}</span></span>`;
    const verdict = `<span class="pb-c-fv">${nf ? tally('fail', nf, nf > 1 ? 'fails' : 'fail') : ''}${nw ? tally('warn', nw, nw > 1 ? 'warns' : 'warn') : ''}${tally('pass', nPass, 'pass')}${nScreen ? tally('unchecked', nScreen, 'straight line only') : ''}${grey.length ? tally('unchecked', grey.length, 'not checked') : ''}</span>`;
    const head = `<div class="pb-c-h"><div class="pb-c-tt"><div class="pb-c-t">${esc(best.recipe.name)}${autoNow ? '<span class="pb-c-chip">Auto</span>' : ''}</div>${ctx.length ? `<div class="pb-c-ctx">${esc(ctx.join(' · '))}</div>` : ''}</div><span class="pb-c-status" role="status"></span>${verdict}<div class="pb-c-fit" title="${esc(fitIndexTip(best.recipe.task))}"><div><span>Fit index</span><b>${score}</b><small>/100</small></div><i class="pb-c-bar"><b style="width:${score}%"></b></i></div><button type="button" class="pb-c-gc pb-c-lbl${this._labels ? ' is-on' : ''}" data-dock="labels" aria-pressed="${this._labels}" title="The words on the map on / off (Q): each posn's tag, the late moves' minutes, the map groups' tags. The marks stay; this dock lists every verdict.">Labels${kbd('Q')}</button><button type="button" class="pb-c-fold" data-dock="fold" title="Fold the ledger away (the ground and the layouts stay) / open it again" aria-label="Fold or open the ledger">${this._dockFolded ? '▴' : '▾'}</button></div>`;
    // the ledger: every fail and warn, worst first (the dock pages what does not fit: the user, 6 Dec 2026, "make use of
    // next page content technique used in GroundGuide"; it showed three and counted the rest before)
    const shown = bad;
    // the row that opens: the worst with something to lay out (its detail), else none
    const openAt = shown.findIndex((c) => !!c.detail);
    // the rows down to the one that opens lead (the answer: their names a size up)
    const lead = Math.max(0, openAt) + 1;
    const rows = shown.map((c, i) => { const r = ledgerRow(c, i === openAt); return i < lead ? r.replace('<div class="pb-c-lr">', '<div class="pb-c-lr is-lead">') : r; });
    // the dock is one band at a fixed height that never scrolls (the user, 28 Nov 2026: the mouse is busy placing the
    // plan, so a scrollbar hides what is below it): the rows run down its columns in their order, the answer first, then
    // the map groups' rows, what was not checked and the task's line; what does not fit goes to the next page (L, the
    // wheel, ‹ ›). The Ground, the Layouts and the map groups' chips stay put at its right on every page.
    const leadCol = shown.length
      ? rows.join('')
      : `<div class="pb-c-lr is-lead"><div class="pb-c-lh"><span class="pb-c-vb pb-pass">${cardIcon('pass')}Pass</span><span class="pb-c-n">Nothing to fix here</span><span class="pb-c-x">${nPass} checks pass on this Gr${nScreen ? `; ${nScreen} on the straight line only (screen)` : ''}${grey.length ? `; ${grey.length} not checked: confirm on the Gr` : ''}</span></div></div>`;
    // the rest counted, the Gr moves the fit made
    const greyNames = [...new Set(grey.map((c) => c.name.replace(/^.*: /, '')))].slice(0, 3);
    // (the counts are in the head's tally; here what was not checked and what the fit moved)
    const sumIn = `${greyNames.length ? `<span>${cardIcon('unchecked')}<span>Not checked: ${esc(greyNames.join(', '))}${grey.length > greyNames.length ? '…' : ''}</span></span>` : ''}${best.fit.slides.length ? `<span class="pb-c-mv">${best.fit.slides.map((s) => slideWord(s)).join(', ')}</span>` : ''}`;
    const sum = sumIn ? `<div class="pb-c-sum">${sumIn}</div>` : '';
    const line = this._jNote ? `<div class="pb-card-dim">${esc(this._jNote)}</div>` : best.fit.small ? this._smallCardLine(best) : best.fit.withdrawal ? this._wdrCardLine(best) : best.fit.crossing ? this._crossCardLine(best) : '';
    // (J's own hint, "worst posn to better Gr", is in the key row)
    const mg = this._groupsFor(best.recipe.task);
    const pick = `${this._hasGround ? this._dockGround(best) : ''}${this._hasLayouts ? this._dockLayouts(ranked) : ''}${mg ? this._dockMap() : ''}`;
    // the map groups' verdicts as ledger rows after the plan's own (the user's pick: on the map and in the dock)
    const flow = `${leadCol}${mg ? this._mgDockRows() : ''}${sum}${line ? `<div class="pb-c-line">${line}</div>` : ''}`;
    return `${head}<div class="pb-c-body"><div class="pb-c-band"><div class="pb-c-flow">${flow}</div></div>${pick ? `<div class="pb-c-pick">${pick}</div>` : ''}</div>`;
  }

  /**
   * The dock's Ground: Auto (with what the terrain reads where the plan rests) or a kind the user sets, as chips that
   * work while the plan is armed (E walks them). Under them what was read, and why: when the user set the kind, what the
   * terrain reads beside it, so a choice against the ground is seen.
   */
  private _dockGround(best: Fitted): string {
    const used = best.terrain, read = (best.detected?.source === 'auto' ? best.detected : null) ?? (used?.source === 'auto' ? used : null);
    const label = (k: TerrainKind) => terrainLabel(this._doc, k);
    const auto = this._ground === 'auto';
    const autoLabel = auto && used ? `Auto · ${label(used.kind)}` : 'Auto';
    const chips = [
      `<button type="button" class="pb-c-gc${auto ? ' is-on' : ''}" data-dock="ground:auto" title="Read off the terrain where the plan rests: 400 m of rise within 5 km = mountains, a canal or bund in front = obstacle, dunes or sand = desert">${esc(autoLabel)}</button>`,
      ...TERRAIN_KINDS.map((k) => `<button type="button" class="pb-c-gc${!auto && this._ground === k ? ' is-on' : ''}${read?.kind === k ? ' is-read' : ''}" data-dock="ground:${k}" title="${esc(`Lay and judge the plan as ${label(k)}${read?.kind === k ? ' (what the terrain reads here)' : ''}`)}">${esc(label(k))}</button>`),
    ].join('');
    let det: string;
    if (!this._terrain) det = 'No terrain data: plains assumed';
    else if (auto) {
      det = used?.source === 'auto' ? `Read here: <b>${esc(label(used.kind))}</b>${used.why ? ` · ${esc(used.why)}` : ''}`
        : `Not read: ${esc(used?.why ?? 'the ground round it is not loaded yet')}; ${esc(label(used?.kind ?? 'plains'))} assumed`;
    } else {
      det = read ? `Set by you; the terrain reads <b>${esc(label(read.kind))}</b> here${read.kind === this._ground ? '' : ` · ${esc(read.why ?? '')}`}`
        : 'Set by you; the terrain here is not read yet';
      if (read && read.kind !== this._ground) det = `<span class="pb-c-off">${det}</span>`;
    }
    return `<div class="pb-c-col pb-c-sec is-ground"><div class="pb-c-sl">Ground<span>${kbd('E')}</span></div><div class="pb-c-chips">${chips}</div><div class="pb-c-det">${det}</div></div>`;
  }

  /**
   * The dock's Layouts: every layout of the family with its fit score where the plan rests and its worst verdict, Auto
   * first (the default: the best here); a chip lays that layout (N walks them). The one placed is lit; with a layout
   * chosen by hand, Auto's pick is marked beside it. A layout past planBuilder.auto.maxLayouts is not fitted: a dash.
   */
  private _dockLayouts(ranked: Fitted[]): string {
    const fam = this._families.find((f) => f.id === this._familyId);
    if (!fam) return '';
    const ids = this._famIds(fam);
    const autoNow = this._auto && this._autoOn && this._terrain;
    const placed = ranked[0] ? baseId(ranked[0].recipe.id) : '';
    const autoOk = this._autoOn && this._terrain;
    const task = ranked[0]?.recipe.task;
    const autoChip = `<button type="button" class="pb-c-gc${autoNow ? ' is-on' : ''}${autoOk ? '' : ' is-off'}" data-dock="layout:auto" title="${esc(autoOk ? `Auto: the best layout where the plan rests (${autoRule(task)})` : !this._terrain ? 'Auto ranks the layouts on the ground: it needs terrain data' : 'Auto is switched off in the Options')}">Auto</button>`;
    const pl = (n: number, w: string, ws = `${w}s`) => `${n} ${n > 1 ? ws : w}`;
    const chips = ids.map((id) => {
      const f = ranked.find((r) => baseId(r.recipe.id) === id);
      // green only when every check was done and passed: a layout with checks not done (or straight-line screens) and
      // no fail or warn is grey, never a confirmed pass (review of 4 Dec 2026, item 1)
      const open = f ? openOf(f.fit) : 0;
      const st: CheckState = !f ? 'unchecked' : f.fit.fails ? 'fail' : f.fit.warns ? 'warn' : open ? 'unchecked' : 'pass';
      const on = id === placed;
      const star = !autoNow && f && id === this._autoPick && id !== placed;
      const unc = f?.fit.unchecked ?? 0, scr = f?.fit.screens ?? 0;
      const tip = f
        ? `${this._layoutWord(id)}: fit index ${Math.round(f.fit.score)}/100${f.fit.fails ? `, ${pl(f.fit.fails, 'fail')}` : ''}${f.fit.warns ? `, ${pl(f.fit.warns, 'warn')}` : ''}${unc ? `, ${unc} not checked` : ''}${scr ? `, ${scr} timed on the straight line only` : ''}${!f.fit.fails && !f.fit.warns && !open ? ', every check passed' : ''}${on ? ' (placed)' : ''}${star ? '; Auto ranks it first here' : ''}`
        : `${this._layoutWord(id)}: not fitted here (Auto fits at most planBuilder.auto.maxLayouts); click to lay it`;
      // the icon carries the count of its verdict (2 fails, or 3 warns when none fails, or the checks not done when
      // neither): Auto ranks on those before the score
      const n = f ? f.fit.fails || f.fit.warns || open : 0;
      return `<button type="button" class="pb-c-lay pb-${st}${on ? ' is-on' : ''}${star ? ' is-best' : ''}" data-dock="layout:${esc(id)}" title="${esc(tip)}">${f ? `<span class="pb-c-vn">${cardIcon(st)}${n ? `<em>${n}</em>` : ''}</span>` : ''}<span class="pb-c-ln">${esc(this._layoutWord(id))}</span>${star ? '<i>Auto\'s pick</i>' : ''}<b>${f ? Math.round(f.fit.score) : '–'}</b></button>`;
    }).join('');
    return `<div class="pb-c-col pb-c-sec is-layouts"><div class="pb-c-sl">Layouts here<span>${kbd('N')}</span></div><div class="pb-c-chips is-grid">${autoChip}${chips}</div><div class="pb-c-det">${autoNow ? esc(this._autoWhy(ranked, ids.length)) : `Chosen by hand; ${ranked.length - 1} other${ranked.length === 2 ? '' : 's'} fitted beside it${ids.length > ranked.length ? `, ${ids.length - ranked.length} not fitted (dash)` : ''}`} · ${cardIcon('fail')} 2 = two fails</div></div>`;
  }

  /**
   * The dock's line under the layouts while Auto places: the pick among how many were fitted (Auto fits at most
   * planBuilder.auto.maxLayouts, the layout chosen first, so the family may not all be in it), why it leads the next
   * (PlanEvidence.aheadWhy, the keys of PlanFit.rankFits for the task) and the rule.
   */
  private _autoWhy(ranked: Fitted[], famN: number): string {
    const best = ranked[0];
    if (!best) return '';
    const notFitted = famN - ranked.length;
    const nf = notFitted > 0 ? ` (${notFitted} not fitted: dash)` : '';
    const among = ranked.length > 1 ? `Auto's pick: best of ${ranked.length} fitted${nf}` : `Auto's pick: the only layout fitted${nf}`;
    const why = ranked[1] ? `; ${aheadWhy(best, ranked[1], ranked)}` : '';
    return `${among}${why}. Ranked by ${autoRule(best.recipe.task)}`;
  }

  /** The card's last line for a crossing: the obstacle, the bridge, the tanks across, his observers. */
  private _crossCardLine(f: Fitted): string {
    const c = f.fit.crossing!;
    const t = (re: RegExp) => c.times.find((x) => re.test(x.label));
    const br = t(/Br .* open|bridge/i), tk = t(/Sqn across|Tanks across/);
    const out = c.observers.filter((o) => !o.inside).length;
    return `<div class="pb-card-dim">${esc(c.obstacle.name ?? c.obstacle.typeLabel)}${c.obstacle.widthM ? ` ${Math.round(c.obstacle.widthM)} m` : ''}${br ? ` · bridge ${esc(hClock(br.atMin))}` : ''}${tk ? ` · tanks ${esc(hClock(tk.atMin))}` : ''} · ${out ? `${out} observers outside (red)` : 'no observer outside'}</div>`;
  }

  /**
   * A crossing on the map (PlanCrossing): the obstacle as read, the far-side ground that sees the crossing places (red
   * outside the bridgehead, amber taken inside it), where each wave enters for the drift, the bridges and fords on it.
   */
  private _crossGraphics(f: Fitted): Graphic[] {
    const c = f.fit.crossing;
    if (!c) return [];
    const gs: Graphic[] = [];
    const dot = (x: number, y: number, color: number[], size = 7, style = 'circle') => gs.push(new Graphic({ geometry: new Point({ x, y, spatialReference: MERC }), symbol: new SimpleMarkerSymbol({ style: style as any, size, color: color as any, outline: { color: [20, 24, 29, 0.8], width: 0.8 } }), attributes: { kind: 'cross' } }));
    const label = (x: number, y: number, text: string, color: number[], yoffset = 12) => gs.push(new Graphic({ geometry: new Point({ x, y, spatialReference: MERC }), symbol: new TextSymbol({ text, color: color as any, haloColor: [20, 24, 29], haloSize: 1.5, yoffset, font: { size: 8, weight: 'bold' } }), attributes: { kind: 'cross' } }));
    if (c.obstacle.line.length >= 2) gs.push(new Graphic({ geometry: new Polyline({ paths: [c.obstacle.line.map((p) => [p[0], p[1]])], spatialReference: MERC }), symbol: new SimpleLineSymbol({ color: [64, 156, 255, 0.55], width: 5 }), attributes: { kind: 'cross' } }));
    for (const o of c.observers) dot(o.x, o.y, o.inside ? [238, 138, 31, 0.9] : [229, 72, 77, 0.95], o.inside ? 6 : 8);
    const out = c.observers.filter((o) => !o.inside);
    if (out.length) { const o = out.reduce((a, b) => (b.sees > a.sees ? b : a)); label(o.x, o.y, 'sees the crossings', [255, 179, 181]); }
    for (const e of c.entries) { dot(e.x, e.y, [142, 193, 234, 0.95], 8, 'triangle'); label(e.x, e.y, 'Entry (drift)', [142, 193, 234], -12); }
    for (const q of c.crossings) { dot(q.x, q.y, [47, 168, 98, 0.95], 10, 'square'); label(q.x, q.y, q.label, [150, 214, 150]); }
    return gs;
  }

  /** The card's last line for an ambush, patrol or recce: what was read, in one line. */
  private _smallCardLine(f: Fitted): string {
    const s = f.fit.small!;
    if (s.task === 'ambush') {
      const b = s.better?.[0];
      return `<div class="pb-card-dim">Target ${esc(MOVER_LABEL[this._mover].toLowerCase())} · site ${s.site?.score ?? '?'}${s.site && s.site.groundShape !== s.site.shape ? ` · the ground suits an ${esc(LAYOUT_LABEL[s.site.groundShape.toLowerCase()] ?? s.site.groundShape)}` : ''}${b ? ` · better site ${fmtM(Math.abs(b.alongM))} ${b.alongM < 0 ? 'toward the En' : 'on'} (blue ring, J goes there)` : ''}${s.outlying?.length ? ` · outlying ${s.outlying.map((o) => `${fmtM(Math.abs(o.alongM))} ${o.alongM < 0 ? 'up' : 'down'} (${o.score})`).join(', ')}` : ''}</div>`;
    }
    if (s.task === 'patrol') {
      const out = (s.legs ?? []).filter((l) => l.way === 'Out'), back = (s.legs ?? []).filter((l) => l.way === 'In');
      const sum = (ls: typeof out) => ls.reduce((a, l) => a + l.minNight, 0);
      return `<div class="pb-card-dim">${out.length} legs out, ${back.length} in · by night ${sum(out)} + ${sum(back)} min · red: seen, green: hidden</div>`;
    }
    const seen = (s.naiPts ?? []).filter((p) => p.by.length).length, all = (s.naiPts ?? []).length || 1;
    if (s.screen) return `<div class="pb-card-dim">${(s.ops ?? []).length} posts see ${Math.round((100 * seen) / all)} % of the ground the En would watch you from · green: seen, red: not</div>`;
    return `<div class="pb-card-dim">${(s.ops ?? []).length} OPs see ${Math.round((100 * seen) / all)} % of the NAI · green: seen, red: not</div>`;
  }

  // ── Check my plan (Phase 5) ──────────────────────────────────────────────────────────────────────────────────
  /** Read the plan off the map (selected / last placement / all) and check it. */
  private _readAndCheck(): void {
    const rd = this._host.readDrawn?.(this._checkScope);
    if (!rd) { this._msg = 'Check my plan needs the Deployment Mgr\'s plan reader.'; this._render(); return; }
    this._checkRecs = rd.records;
    this._checkNote = rd.note;
    this._checkKinds = {};
    if (!rd.records.length) { this._check = null; this._clearProducts(); this._msg = `Nothing to check: ${rd.note}.`; this._render(); return; }
    // an ambush, patrol, recce or crossing built here: read as drawn with the build's own rows (PlanSmallOps /
    // PlanCrossing check mode), not the defence / attack rules
    const smallId = readSymbols(rd.records).find((s) => s.pbRecipe && [...SMALL_TASKS, 'crossing', 'advance', 'withdrawal'].includes(this._recipes.get(baseId(s.pbRecipe))?.task ?? ''))?.pbRecipe;
    if (smallId) { this._checkBuiltSmall(rd.records, smallId); return; }
    this._runCheck();
    if (this._check) this._host.log(`Intelligent Deployment: checked ${rd.note}: ${this._check.title}`, true);
  }

  /** Check my plan's options as the tab holds them: the En, the ground, the threat and front, the posn kinds given. */
  private _checkOpts(kinds: Record<string, PosnKind>): Parameters<typeof checkPlan>[2] {
    const override = this._enEch !== 'auto' || this._enType !== 'auto'
      ? { echelon: this._enEch !== 'auto' ? this._enEch : undefined, type: this._enType !== 'auto' ? this._enType : undefined }
      : null;
    return {
      threat: this._startPoint(false), front: this._front, kinds, enemyOverride: override, terrain: this._ground,
      ground: this._terrain ? this._probe : null, orbat: this._orbat, enStartM: this._enStartM(), recipes: Object.fromEntries([...this._recipes, ...[...this._ph2.values()].map((t) => [t.id, t] as const)]) as any,
    };
  }

  /**
   * Check my plan on records a caller gives (the Wargame's gates for each course, Wargame_Plan.md change B), with the
   * tab's En, ground, threat and front as set and the posn kinds corrected in it. Nothing in the tab changes: its last
   * check, message and map products stay as they were. Null with the reason when the doctrine has not loaded or there
   * is nothing to read.
   */
  public checkRecords(records: DrawnRead['records']): { report: CheckReport | null; note: string } {
    if (this._destroyed) return { report: null, note: 'the Intelligent Deployment tab is closed' };
    if (this._loadState !== 'ready') return { report: null, note: this._loadState === 'failed' ? 'the Intelligent Deployment doctrine failed to load' : 'the Intelligent Deployment doctrine has not loaded yet' };
    if (!records.length) return { report: null, note: 'none of its symbols are on the map' };
    const smallId = readSymbols(records).find((s) => s.pbRecipe && [...SMALL_TASKS, 'crossing', 'advance', 'withdrawal'].includes(this._recipes.get(baseId(s.pbRecipe))?.task ?? ''))?.pbRecipe;
    if (smallId) {
      const r = this._smallReport(records, smallId);
      return { report: r.report, note: r.report ? `read as drawn (${r.name})` : r.msg };
    }
    this._probe?.begin();
    try {
      const report = checkPlan(records as any, this._doc, this._checkOpts({ ...this._checkKinds }));
      return { report, note: report.title };
    } catch (e) {
      return { report: null, note: `the check failed: ${e instanceof Error ? e.message : String(e)}` };
    }
  }

  private _runCheck(): void {
    const recs = this._checkRecs;
    if (!recs || !recs.length) return;
    this._probe?.begin();
    try {
      this._check = checkPlan(recs as any, this._doc, this._checkOpts(this._checkKinds));
    } catch (e) {
      this._check = null;
      this._msg = `Check my plan failed: ${e instanceof Error ? e.message : String(e)}`;
      this._host.log(this._msg, false);
    }
    if (this._check && this._mode === 'check') this._drawCheck(this._check);
    this._render();
  }

  /** The check on the map: a ring per posn (or per axis head) by its verdict, the approaches, the en FUP. */
  /**
   * Check my plan for an ambush, patrol, recce or crossing built here: its symbols by role (as drawn, nothing moved), read
   * with the same rows the build uses; the report shown as Check my plan shows a defence's.
   */
  private _checkBuiltSmall(records: DrawnRead['records'], recipeId: string): void {
    const r = this._smallReport(records, recipeId);
    if (!r.report) {
      // as before the split: a plan with nothing to read keeps the last check, a missing reader drops it
      if (!r.keep) this._check = null;
      if (r.msg) this._msg = r.msg;
      if (r.msg || !r.keep) this._render();
      return;
    }
    this._check = r.report;
    if (this._mode === 'check') this._drawCheck(this._check);
    this._host.log(`Intelligent Deployment: checked ${r.name} as drawn`, true);
    this._render();
  }

  /** The report of an ambush, patrol, recce, crossing, advance or withdrawal read as drawn; the tab is not changed. */
  private _smallReport(records: DrawnRead['records'], recipeId: string): { report: CheckReport | null; msg: string; name: string; keep: boolean } {
    const syms = readSymbols(records).filter((s) => s.pbRole && s.pbRecipe === recipeId);
    const base0 = this._recipes.get(baseId(recipeId));
    // an advance read with the report lines' spacing and the march's H as set (as the build lays it)
    // a Bde / Div withdrawal read as it was built: its int posns and who prepares the new posn from the id (-w0, -w1r ...)
    const wv = base0?.task === 'withdrawal' ? /-w([012])(r?)(m?)$/.exec(recipeId) : null;
    let base = base0?.task === 'advance' ? this._rcpBase(base0.id) ?? base0
      : wv && base0 ? withWdrOptions(base0, this._doc, { intPosns: Number(wv[1]) as 0 | 1 | 2, newPosnBy: wv[2] ? 'res' : 'fresh', means: !!wv[3] })
        // a Bn delay built on alternate posns (-alt)
        : base0?.layout === 'delay' && /-alt$/.test(recipeId) ? withDelayTechnique(base0, 'alternate') : base0;
    // the delay as now set in the tab (it is not carried on the plan's id)
    if (base?.task === 'withdrawal' && this._wdrDelayH !== null) base = { ...base, wdrDelayH: this._wdrDelayH };
    if (!base || !syms.length) return { report: null, msg: 'Nothing of that plan to read.', name: recipeId, keep: true };
    const mfd = /-mf(-en)?(-gun)?(-ad)?$/.test(recipeId) ? withMinefield(base, this._doc) : base;
    // the artillery and AD it was built with (pbMeta.arty, .ad): their gun areas and FUs back on the plan so their
    // symbols are read
    const meta = syms.find((s) => s.pbMeta)?.pbMeta;
    const gun = meta?.arty && mfd.task === 'crossing' ? withArty(mfd, this._doc, meta.arty) : mfd;
    const recipe = meta?.ad && gun.task === 'crossing' ? withAd(gun, this._doc, meta.ad) : gun;
    if (!this._terrain || !this._probe) return { report: null, msg: `${recipe.name}: reading it as drawn needs terrain data.`, name: recipe.name, keep: false };
    const drawn: Record<string, { pts: [number, number][]; base?: { start: [number, number]; mid: [number, number]; end: [number, number] } }> = {};
    for (const s of syms) {
      if (drawn[s.pbRole!]) continue;
      drawn[s.pbRole!] = { pts: s.pts.map((q) => [q.x, q.y] as [number, number]), ...(s.base ? { base: { start: [s.base.start.x, s.base.start.y], mid: [s.base.mid.x, s.base.mid.y], end: [s.base.end.x, s.base.end.y] } } : {}) };
    }
    // the plan's click (its pivot: the KZ target, the SP, H) as drawn, else its first symbol
    const anchorPt: [number, number] = drawn[recipe.pivot ?? '']?.pts[0] ?? [syms[0].pts[0].x, syms[0].pts[0].y];
    const inp = this._fitInput(recipe, { x: anchorPt[0], y: anchorPt[1] }, 0, {});
    if (!inp) return { report: null, msg: '', name: recipe.name, keep: true };
    this._probe.begin();
    const out = recipe.task === 'crossing' ? checkCrossing(inp, drawn) : recipe.task === 'advance' ? checkAdvance(inp, drawn) : recipe.task === 'withdrawal' ? checkWithdrawal(inp, drawn) : checkSmallOp(inp, drawn);
    if (!out) return { report: null, msg: `${recipe.name}: not read (no terrain reader).`, name: recipe.name, keep: false };
    const st = (n: string) => out.rows.filter((r) => r.st === n).length;
    const report = {
      task: recipe.task as any, title: `${recipe.name}: read as drawn, ${st('fail')} fail, ${st('warn')} warn`,
      read: [`${out.read.length} of its symbols read by their roles: ${out.read.slice(0, 12).join(', ')}${out.read.length > 12 ? '…' : ''}`, 'Read as drawn: nothing moved, no site searched; the build\'s rows'],
      unclear: out.missing.length ? [`not on the map: ${out.missing.join(', ')}`] : [],
      posns: [], slots: [], rows: out.rows, groups: [], enemy: null, terrain: null, threat: null, frame: null, fit: null, whatIf: null,
      confirm: out.confirm, assumptions: [], mapped: null,
      small: (out as any).small, crossing: (out as any).crossing, withdrawal: (out as any).reading, pending: out.pending,
    } as any as CheckReport;
    return { report, msg: '', name: recipe.name, keep: false };
  }

  private _drawCheck(r: CheckReport): void {
    const layer = this._layerOn();
    if (!layer) return;
    this._clearProducts();
    // an ambush, patrol, recce or crossing read as drawn: the build's own map products
    const xr = r as any;
    if (xr.small || xr.crossing || xr.withdrawal) {
      layer.addMany([...this._smallGraphics({ fit: { small: xr.small } } as any), ...this._crossGraphics({ fit: { crossing: xr.crossing } } as any), ...this._wdrGraphics({ fit: { withdrawal: xr.withdrawal }, frame: null } as any)]);
      return;
    }
    const gs: Graphic[] = [];
    // the same verdicts as a built plan's, laid out by the same placer (_drawLabels): a disc on each posn's outer corner,
    // one tag a posn (its worst check, " +N")
    const mid = (pts: XY[]) => ({ x: pts.reduce((a, p) => a + p.x, 0) / pts.length, y: pts.reduce((a, p) => a + p.y, 0) / pts.length });
    const rk = (st: CheckState) => (st === 'fail' ? 0 : st === 'warn' ? 1 : 2);
    const marks: LabelMark[] = [];
    let centres: XY[] = [];
    if (r.task === 'defence') {
      const ps = r.slots.flatMap((s) => { const p = r.posns.find((x) => x.id === s.role); return p && p.poly.length ? [{ s, poly: p.poly, c: mid(p.poly) }] : []; });
      centres = ps.map((x) => x.c);
      const planMid = centres.length ? mid(centres) : { x: 0, y: 0 };
      ps.forEach(({ s, poly, c }, i) => {
        if (!this._ruleOn(s.st)) return;
        const tag = posnTag(s.label, s.checks, [], this._lblSet.merge === 'posn');
        marks.push({ key: `p:${s.role}`, kind: 'disc', st: s.st, at: outerCorner(poly, c, planMid), tag: tag?.text ?? null, chip: '', rank: rk(s.st) * 1000 + i });
      });
      for (const a of this._bandsOn ? r.fit?.approaches ?? [] : []) {
        const path = a.path.map((p) => [p.x, p.y]);
        if (path.length < 2) continue;
        gs.push(new Graphic({ geometry: new Polyline({ paths: [path], spatialReference: MERC }), symbol: new SimpleLineSymbol({ color: [255, 107, 111, a.main ? 0.9 : 0.6], width: a.main ? 3 : 2, style: a.main ? 'solid' : 'dash' }), attributes: { kind: 'apch' } }));
      }
      const fup = r.fit?.enFup ? reportWorld(r, r.fit.enFup) : null;
      if (fup) {
        const at = new Point({ x: fup.x, y: fup.y, spatialReference: MERC });
        gs.push(new Graphic({ geometry: at, symbol: new SimpleMarkerSymbol({ style: 'x', size: 14, color: [255, 107, 111], outline: { color: [255, 107, 111], width: 3 } }), attributes: { kind: 'check' } }));
        gs.push(new Graphic({ geometry: at, symbol: new TextSymbol({ text: 'En FUP', color: [255, 179, 181], haloColor: [20, 24, 29], haloSize: 1.5, yoffset: 12, font: { size: 9, weight: 'bold' } }), attributes: { kind: 'check' } }));
      }
    } else {
      const gc = r.groups.map((g) => (g.obj ? mid(g.obj.pts) : g.axis.pts[g.axis.pts.length - 1]));
      centres = gc;
      const planMid = gc.length ? mid(gc) : { x: 0, y: 0 };
      r.groups.forEach((g, i) => {
        if (!this._ruleOn(g.st)) return;
        marks.push({ key: `g:${i}`, kind: 'disc', st: g.st, at: g.obj ? outerCorner(g.obj.pts, gc[i], planMid) : gc[i], tag: g.label, chip: '', rank: rk(g.st) * 1000 + i });
      });
    }
    layer.addMany(gs);
    this._drawLabels({ kind: 'check', marks, mid: centres.length ? mid(centres) : { x: 0, y: 0 }, posns: centres, icons: centres, small: [] });
  }

  private async _copyCheck(): Promise<void> {
    if (!this._check) return;
    const xr = this._check as any;
    // an ambush, patrol, recce or crossing read as drawn: its rows, their why and fix, what to confirm
    const text = xr.small || xr.crossing
      ? [xr.title.toUpperCase(), ...xr.read, ...xr.unclear, '', 'CHECKS', ...xr.rows.flatMap((c: Check) => [`  ${c.name.padEnd(20)} ${(c.word ?? WORD[c.st]).padEnd(11)} ${c.reason}`, ...detailLines(c)]), '', 'CONFIRM ON THE GROUND', ...xr.confirm.map((x: string) => `  - ${x}`)].join('\n')
      : checkText(this._check);
    try { await navigator.clipboard.writeText(text); this._msg = 'Copied to the clipboard.'; this._fallbackText = null; }
    catch { this._msg = 'The clipboard is not available here: select the text below and copy it.'; this._fallbackText = text; }
    this._render();
  }

  /** En force (echelon) and type: Auto (the doctrinal default, or in Check my plan his symbols first) leads; what it picked is ringed. */
  private _enemyRows(task: string, ownEch: string | null): string {
    const d = ownEch ? defaultEnemy(this._doc, ownEch, this._ground === 'auto' ? null : this._ground, task) : null;
    const typeLabel = (t: string) => String((planDoctrine as any).enemy?.types?.[t]?.label ?? t);
    const why = task === 'attack' ? 'One level down: your 3 : 1 on the En (IBB p 248; more than 3 : 1 in mountains, MW p 80)' : ownEch ? 'One level up: the 3 : 1 an attacker plans for (IBB p 248)' : 'From the En symbols on the map, else one level up';
    const autoE = this._enEch === 'auto', autoT = this._enType === 'auto';
    const ech = seg(EN_ECHELONS.map((e) => ({ on: this._enEch === e, label: echelonLabel(this._doc, e), data: `enEch:${e}`, picked: autoE && d?.echelon === e })),
      { auto: { on: autoE, label: 'Auto', data: 'enEch:auto', title: d ? `${why}: ${echelonLabel(this._doc, d.echelon)}` : why }, label: 'En force' });
    const tips: Record<EnemyType, string> = { inf: 'On foot: approaches on foot, foot rates, FUP 1000-1200 m (IBB p201)', mech: 'Tracked approaches, IPB vehicle rates, tank FUP 2500-3000 m (IBB p214)', armd: 'Tracked approaches, IPB vehicle rates, tank FUP 2500-3000 m (IBB p214)' };
    const type = seg(ENEMY_TYPES.map((t) => ({ on: this._enType === t, label: typeLabel(t), data: `enType:${t}`, title: tips[t], picked: autoT && d?.type === t })),
      { auto: { on: autoT, label: 'Auto', data: 'enType:auto', title: d ? `The default for the En echelon: ${typeLabel(d.type)}` : 'From the En symbols on the map' }, label: 'En type' });
    return row(task === 'attack' ? 'Defender' : 'En force', ech) + row('En type', type);
  }

  /**
   * The unit type (ORBAT). A Bn plan: each infantry Bn type and the FC and Rangers Wings; a Coy or Pl plan: the same
   * types, taken as that type's rifle Coy or Pl; a Bde plan: the Bde types. A type the layouts cannot use (a Bn of
   * other than four Coys, an AT Bn with no rifle Coy) is not offered and folds behind "+N not offered". Under the
   * chips, what the unit holds.
   */
  private _unitTypeRow(recipe: Recipe): string {
    const u = this._unit(recipe);
    if (!this._orbat) return '<div class="pb-hint">ORBAT not loaded: doctrine figures only (ranges, the reserve on foot).</div>';
    const facts = u ? unitFacts(u) : '';
    const ech = recipe.echelon;
    if (ech === '18') {
      const chips = ownBdeTypes(this._orbat).map((t) => this._chip(u?.id === t.id, `${t.name}${t.mounted ? ' (mounted)' : ''}`, `bdeType:${t.id}`,
        `${t.bns} Bn-sized manoeuvre units, ${t.coys} manoeuvre Coys`)).join('');
      return `${chips ? row('Type', chips) : ''}${this._artyRow(recipe)}${this._adRow(recipe)}${recipe.task === 'advance' ? this._advRow() : ''}${facts}`;
    }
    if (ech === '21') {
      const chips = ownDivTypes(this._orbat).map((t) => this._chip(u?.id === t.id, t.name, `divType:${t.id}`, `${t.coys} manoeuvre Coys / Sqns`)).join('');
      return `${chips ? row('Type', chips) : ''}${this._artyRow(recipe)}${this._adRow(recipe)}${recipe.task === 'advance' ? this._advRow() : ''}${facts}`;
    }
    if (ech !== '16' && ech !== '15' && ech !== '14') return facts;
    const need = this._needOf(recipe), sub = ech === '15' ? 'Coy' : 'Pl';
    // a Bn family with layouts for three Coys as well as four: a type fits when any layout is for its Coys
    const needs = ech === '16' ? this._famNeeds(this._families.find((f) => f.id === this._familyId)) : new Set([need]);
    needs.add(need);
    const types = this._types;
    const mine = (t: OwnType) => u?.id === (ech === '16' ? t.id : ech === '15' ? t.coy : t.pl);
    // two types can share a sub-unit (the Mjd and Mtn Mjd Bns' Pl): the one chosen is the one lit
    const on = types.find((t) => t.id === this._unitId && mine(t)) ?? types.find(mine);
    const why = (t: OwnType): string => {
      if (ech === '16') return needs.has(t.coys) ? `${t.coys} Coys` : t.coys === 0 ? 'An AT Bn: its ATGM Coys are grouped out to the Bns (the AT row)' : `${t.coys} manoeuvre Coys: these layouts are for ${[...needs].sort().join(' or ')}`;
      if (ech === '15') return !t.coy ? 'No rifle Coy: its Coys are ATGM Coys' : t.plsPerCoy === need || t.plsPerCoy === null ? `Its rifle Coy${t.plsPerCoy ? `: ${t.plsPerCoy} Pls` : ''}` : `Its rifle Coy has ${t.plsPerCoy} Pls: these layouts are for ${need}`;
      return t.pl ? 'Its rifle Pl' : 'No rifle Pl: its Coys are ATGM Coys';
    };
    const fits = (t: OwnType) => [...needs].some((n) => typeFits(t, ech, n));
    const off = types.filter((t) => !fits(t) && t !== on);
    const chips = types.filter((t) => this._allTypes || !off.includes(t)).map((t) => this._chip(t === on, `${t.name}${t.mounted ? ' (mounted)' : ''}`, `unitType:${t.id}`, why(t), !fits(t))).join('');
    const more = off.length ? `<button type="button" class="pb-more" data-pb="moreTypes" aria-expanded="${this._allTypes}">${this._allTypes ? 'Hide the types not offered' : `+${off.length} not offered`}</button>` : '';
    const rsq = recipe.layout === 'screen' && this._orbat ? recceSqnOf(this._orbat) : null;
    const rcs = rsq ? row('Screen by', seg([{ on: !this._recceScreen, label: 'Rifle Coy', data: 'recceScreen:off', title: 'The rifle Coy of the type below: its Pls the posts' }, { on: this._recceScreen, label: 'Recce Sqn', data: 'recceScreen:on', title: `${rsq.name}: ${rsq.tanks} tanks, ${rsq.afvTps} AFV Tps the posts (they see from the cupola), ${rsq.rifleTps} Rifle Tps in ${rsq.apcs} APCs (${rsq.src})` }])) : '';
    if (recipe.screenBy) return `${rcs}${facts}<div class="pb-hint">${esc(recipe.screenBy.text)}</div>`;
    return `${rcs}${row(ech === '16' ? 'Type' : `${sub} of`, chips + more)}${this._atRow(recipe)}${this._tankRow(recipe)}${this._artyRow(recipe)}${this._adRow(recipe)}${recipe.task === 'crossing' ? '' : this._engrRow(recipe)}${ech === '16' && recipe.task === 'advance' ? this._advRow() : ''}${facts}`;
  }

  /**
   * AD over the plan's vulnerable points (ORBAT, Sec 3): None, or an AD Bty (a Bn or Bde plan) or Regt (a Div plan),
   * its fire units sited round the bridges, gun areas, HQ, Assy areas and reserve; AD cover judges it.
   */
  private _adRow(recipe: Recipe): string {
    const types = this._adList(recipe);
    if (!types.length) return '';
    const chips = [this._chip(!types.some((t) => t.id === this._adId), 'None', 'ad:', 'No AD drawn')]
      .concat(types.map((t) => this._chip(this._adId === t.id, t.name, `ad:${t.id}`, `${t.fus.length} fire units: ${t.fus.map((f) => `${f.name} ${(f.effM / 1000).toFixed(1)} km`).join(', ')} (${t.src})`))).join('');
    return row('AD', chips);
  }

  /**
   * AT grouping (a Bn defence): the ATGM Coys of an AT Bn (LAT, HAT) grouped to the Bn. An AT Bn holds no ground of its
   * own: its Coys are given out to the Bns and Bdes. Their launchers add pairs sited on the tank approaches, counted in
   * the AT cover row. None, or the AT Bn and how many of its Coys.
   */
  private _atRow(recipe: Recipe): string {
    if (!this._orbat || (recipe.echelon !== '16' && recipe.echelon !== '15') || (recipe.task !== 'defence' && !(recipe.task === 'attack' && recipe.echelon === '16')) || !this._atTypes.length) return '';
    const byPl = recipe.echelon === '15';
    const none = this._chip(!this._atId, 'None', 'atType:', `No AT ${byPl ? 'Pls' : 'Coys'} grouped: the unit's own launchers only`);
    const types = this._atTypes.map((t) => this._chip(this._atId === t.id, t.name.replace(/ Bn\b/, ''), `atType:${t.id}`,
      `${t.coys} ATGM Coys, ${t.launchersPerCoy} launchers each (${t.launchersPerCoy / 2} pairs): the ${t.name}'s printed launchers shared over its Coys`));
    const at = this._atTypes.find((t) => t.id === this._atId);
    const per = at ? (byPl ? at.launchersPerPl : at.launchersPerCoy) : 0, max = at ? (byPl ? at.plsPerCoy : at.coys) : 0;
    const coys = at ? seg(Array.from({ length: max }, (_, i) => ({ on: Math.min(this._atCoys, max) === i + 1, label: String(i + 1), data: `atCoys:${i + 1}`, title: `${i + 1} ATGM ${byPl ? 'Pl' : 'Coy'}${i ? 's' : ''}: ${(i + 1) * per} launchers, ${(i + 1) * per / 2} pairs` })), { sm: true, label: byPl ? 'ATGM Pls' : 'AT Coys' }) : '';
    return row('AT group', none + types.join('') + coys);
  }

  /**
   * Tanks in a Bn defence: 1 to 3 Sqns of the Armr Regt grouped to it (ORBAT: 14 tanks each). Their leaguers (MIB p 68) stand beside the
   * reserve; they are the Bn's counter-penetration force at the tank rate, counted in the force. Their guns are not counted
   * as AT weapons: main gun ranges are not printed for the tank types.
   */
  private _tankRow(recipe: Recipe): string {
    const sq = this._tankSqn;
    if (!sq || (recipe.echelon !== '16' && recipe.echelon !== '15') || recipe.task !== 'defence') return '';
    const tp = recipe.echelon === '15', each = tp ? sq.tpTanks : sq.tanks;
    const chips = [0, 1, 2, 3].map((n) => this._chip(this._defTanks === n, n ? `${n} ${tp ? 'Tp' : 'Sqn'}${n > 1 ? 's' : ''}` : 'None', `defTanks:${n}`,
      n ? `${n * each} tanks: leaguers beside the reserve (MIB p 68), the C Pen force at the tank rate; their guns count as AT at 2.5 km (E: the range is printed only for the Al-Zarrar). Armour in defence: the reserve and counter-attack nucleus, supplementing the AT layout (OoW I s6 para 1 p 22); it holds no frontage of its own` : `No tanks grouped to the ${tp ? 'Coy' : 'Bn'}`)).join('');
    return row('Tanks', chips);
  }

  /**
   * Artillery with a Bn plan (ORBAT, Sec 2): None, or a Regt / Bty with its gun. Its gun area is laid behind the plan in
   * the band the Gun Deployment tool holds it to; Arty reach and, on the ground, Gun area judge it.
   */
  private _artyRow(recipe: Recipe): string {
    const types = this._artyList(recipe);
    if (!types.length) return '';
    const chips = [this._chip(!types.some((t) => t.id === this._artyId), 'None', 'arty:', 'No artillery drawn')]
      .concat(types.map((t) => this._chip(this._artyId === t.id, t.name, `arty:${t.id}`, `${t.guns} x ${t.weapon.name}, planning range ${(t.weapon.planM / 1000).toFixed(1)} km${t.weapon.sp ? ', SP' : ''} (${t.src})`))).join('');
    // G while the plan rests: the gun area to the Gun Deployment finder's best site round it
    const g = types.some((t) => t.id === this._artyId) ? `<span title="The Gun Deployment finder sites the gun area round the plan's (room, level, firm soil, access, range, crest); Shift+G takes it back">${keyHint('G')}</span>` : '';
    return row('Arty', chips + g);
  }

  /**
   * Engineers (ORBAT, Sec 4): on a defence they lay the protective minefield (Mines in time), on a crossing they bridge
   * and breach (Engr bridging, Mech breach). Doctrine: one Fd Coy for the minefield, Annex Q for the crossing.
   */
  private _engrRow(recipe: Recipe): string {
    const forDef = recipe.task === 'defence' && (recipe.echelon === '16' || recipe.echelon === '15');
    const forAtk = recipe.task === 'attack' && !!recipe.enMfAtk;
    if (!this._orbat || !(forDef || forAtk || recipe.task === 'crossing') || !this._engrTypes.length) return '';
    const chips = [this._chip(!this._engrId, 'Doctrine', 'engr:', forDef ? 'One Engr Fd Coy lays the minefield (the figure before the ORBAT)' : forAtk ? 'No engineers grouped: the Breach row says how many Pls the lanes need' : 'The Div\'s M2 bridge and hand breaching (IBB Annex Q)')]
      .concat(this._engrTypes.map((e) => this._chip(this._engrId === e.id, e.name.replace(/ \((IFCE|IMCE)\)$/, ' ($1)'), `engr:${e.id}`, `${engrText(e)} (${e.src})`))).join('');
    // an engineer Bn: all of it, or some of its Coys (the rest with the other Bns)
    const whole = this._engrId ? this._engrTypes.find((x) => x.id === this._engrId) : null;
    const share = whole && whole.coys > 1 ? seg([{ on: !this._engrCoys, label: 'All', data: 'engrCoys:0', title: `the whole ${whole.name}` }, ...Array.from({ length: whole.coys - 1 }, (_, i) => ({ on: this._engrCoys === i + 1, label: `${i + 1} Coy${i ? 's' : ''}`, data: `engrCoys:${i + 1}`, title: `${i + 1} of its ${whole.coys} Coys, the rest with the other Bns: ${engrText(engrShare(whole, i + 1))}` }))], { sm: true, label: 'Engr Coys' }) : '';
    return row('Engrs', chips + share) + (recipe.task === 'defence' && recipe.echelon === '16' ? this._inundRow() : '');
  }

  /** An advance: how far apart its report lines are set, and the march's H (PlanAdvance). */
  private _advRow(): string {
    const rl = seg(([1, 2, 3] as const).map((k) => ({ on: this._rlApartKm === k, label: `${k} km`, data: `rlApart:${k}`, title: `Bounds on the water, report lines on lateral roads and railways, at least ${k} km apart${k === 1 ? ' (the default)' : ''} (IC s58 paras 4, 6 pp 242-243)` })), { sm: true, label: 'Bd / RL apart' });
    const h = seg([
      { on: this._hAt === 'first', label: 'First light', data: 'hAt:first', title: "The Adv Gd's head at the SP at first light today (an advance by day; the default)" },
      { on: this._hAt === 'last', label: 'Last light', data: 'hAt:last', title: 'At last light today: a night advance, night speeds and density' },
      { on: this._hAt === 'now', label: 'Now', data: 'hAt:now', title: 'From now' },
    ], { sm: true, label: 'H' });
    return row('RL apart', rl) + row('H', h);
  }

  /**
   * An inundation belt in front of a Bn defence (SO's Hbk pp 452-453): its depth (the table's belts), and when on, the
   * water fed in and the soil. Inundation times it.
   */
  private _inundRow(): string {
    const belt = seg([0, 300, 500, 1000].map((y) => ({ on: this._inundYds === y, label: y ? `${y} yd` : 'Off', data: `inund:${y}`, title: y ? `A ${y} yd belt beyond the minefield: compartments of 1000 yd, built, filled and the soil saturated (pp 452-453)` : 'No inundation' })), { sm: true, label: 'Inundation' });
    if (!this._inundYds) return row('Inundate', belt);
    const water = seg(([150, 100, 50] as const).map((c) => ({ on: this._cusecs === c, label: `${c} cusecs`, data: `cusecs:${c}`, title: `The water fed in: ${c} cusecs (the table's columns)` })), { sm: true, label: 'Water' });
    const SHORT: Record<InundSoil, string> = { sand: 'sand', sandyLoam: 'sandy loam', loam: 'loam', clayLoam: 'clay loam', siltyClayLoam: 'silty clay loam', clay: 'clay' };
    const soil = seg(INUND_SOILS.map((s) => ({ on: this._soil === s, label: SHORT[s], data: `soil:${s}`, title: `${soilWord(s)} (p 453 Saturation of Soils)` })), { sm: true, label: 'Soil' });
    return row('Inundate', belt) + row('Water', water) + row('Soil', soil);
  }

  /** The kind of ground: Auto (read where the plan rests; what it read is ringed) or set. */
  private _groundRow(): string {
    const det = this._mode === 'check' ? this._check?.terrain : this._lastFit?.terrain;
    const picked = this._ground === 'auto' && det && (det.source === 'auto' || det.source === 'symbols') ? det.kind : null;
    const tip = this._terrain ? 'Read off the terrain where the plan rests: 400 m of rise within 5 km = mountains, a canal or bund in front = obstacle, dunes or sand = desert' : 'Needs terrain data: plains assumed';
    return row('Ground', seg(TERRAIN_KINDS.map((k) => ({ on: this._ground === k, label: terrainLabel(this._doc, k), data: `ground:${k}`, picked: picked === k })),
      { auto: { on: this._ground === 'auto', label: 'Auto', data: 'ground:auto', title: det?.why ? `${tip}. Here: ${det.why}` : tip }, label: 'Ground' }));
  }

  /** Mark, move or clear the threat marker; while armed, the button says to click the map. */
  private _threatButtons(o: { sm?: boolean; mark?: string; clear?: string; title?: string; check?: boolean; front?: boolean; pointOff?: boolean } = {}): string {
    if (this._arming) return `${btn('Click the map where the En comes from', 'threat', { armed: true, sm: o.sm })}<span class="pb-keyhint"><kbd>Esc</kbd> stops</span>`;
    if (this._frontTool === 'line' || this._frontTool === 'area') return `${btn(this._frontTool === 'area' ? 'Drawing the En area: double-click ends' : 'Drawing the En front: double-click ends', this._frontTool === 'area' ? 'frontArea' : 'frontLine', { armed: true, sm: o.sm })}<span class="pb-keyhint">drag for curves · <kbd>Esc</kbd> stops</span>`;
    if (this._frontTool === 'edit') return `${btn('Reshaping the En front: click off it to end', 'editFront', { armed: true, sm: o.sm })}`;
    const own = this._ownThreat;
    const th = this._threatInfo(!o.check);
    const pointFrom = th && th.from !== 'front' ? th : null;
    const used = pointFrom ? `<span class="pb-keyhint" title="${esc(`The threat used: ${pointFrom.word}`)}">${esc(pointFrom.from === 'tab' ? 'marked here' : pointFrom.from === 'guide' ? 'Ground Guide marker' : `en symbols (${this._enemySide().n})`)}</span>` : '';
    const point = o.pointOff ? '' : btn(own ? 'Move the threat' : pointFrom ? 'Mark here instead' : o.mark ?? 'Mark the threat on the map', 'threat', { icon: 'aim', sm: o.sm, title: pointFrom && !own ? `Now from ${pointFrom.word}; a marker here is used instead` : o.title ?? 'A point: where the En comes from (the En approaches start there)' })
      + (own ? btn(o.clear ?? 'Clear', 'clearThreat', { kind: 'ghost', sm: o.sm }) : '') + used;
    if (!o.front) return point;
    const fr = this._front;
    const front = fr
      ? btn(fr.kind === 'area' ? 'Reshape the En area' : 'Reshape the En front', 'editFront', { sm: o.sm, title: 'Drag its points; click off it to end' })
        + btn('Clear', 'clearFront', { kind: 'ghost', sm: o.sm, title: `Clear ${this._frontWord()}` })
        + btn(fr.kind === 'area' ? 'Draw a line instead' : 'Draw an area instead', fr.kind === 'area' ? 'frontLine' : 'frontArea', { kind: 'ghost', sm: o.sm })
      : btn('Draw the En front line', 'frontLine', { sm: o.sm, title: 'A line along the En FDLs, with its curves: clicks, or drag for curves; double-click ends' })
        + btn('Draw the En area', 'frontArea', { sm: o.sm, title: 'An area round the En posns, with its ins and outs (salients, knolls): clicks, or drag for curves; double-click ends' });
    return `${point}<span class="pb-break" aria-hidden="true"></span>${front}`;
  }

  /** Which threat the plan is laid against, and from where, in one line (none: what it falls back to). */
  private _threatLine(check = false): string {
    const th = this._threatInfo(!check);
    if (th) return `<p class="pb-p pb-dim">Threat: ${esc(th.word)}${th.from !== 'tab' ? '. Mark one here to use it instead.' : '.'}</p>`;
    return `<p class="pb-p pb-dim">No threat marked here or in the Ground Guide${this._settings.threat?.fromEnemySymbols === true ? ', and no enemy symbols on the map' : ''}${check ? ': the front is read from the enemy symbols, then a DCB or minefield in front.' : '.'}</p>`;
  }

  /** The verdicts at a glance: the heading (with the score when there is one), a bar and the counts. */
  private _tally(rows: { st: CheckState; word?: string }[], title: string, score: number | null): string {
    // a straight-line screen is counted with the checks not done: no verdict on the route
    const scr = (r: { st: CheckState; word?: string }) => r.st === 'pass' && r.word === STRAIGHT_WORD;
    const n = (s: CheckState) => rows.filter((r) => (s === 'pass' ? r.st === 'pass' && !scr(r) : s === 'unchecked' ? r.st === 'unchecked' || scr(r) : r.st === s)).length;
    const order: CheckState[] = ['pass', 'warn', 'fail', 'unchecked'];
    const words: Record<CheckState, string> = { pass: 'pass', warn: 'warn', fail: 'fail', unchecked: rows.some(scr) ? 'not checked or straight line only' : 'not checked' };
    return `<div class="pb-tallyhead"><div class="pb-sum">${title}</div>${score !== null ? `<div class="pb-score" title="${esc(fitIndexTip(this._result?.recipe.task))}">Fit index<b>${score}</b></div>` : ''}</div>
      <div class="pb-tally" role="img" aria-label="${order.map((s) => `${n(s)} ${words[s]}`).join(', ')}">${order.map((s) => (n(s) ? `<span class="s-${s}" style="flex:${n(s)}"></span>` : '')).join('')}</div>
      <div class="pb-tl">${order.filter((s) => n(s)).map((s) => `<span class="c-${s}">${icon(VERDICT_ICON[s], 'pb-ic-sm')}<b>${n(s)}</b>${words[s]}</span>`).join('')}</div>`;
  }

  private _checkMyPlanView(): string {
    const scope = seg((['selected', 'last', 'all'] as const).map((s) => ({ on: this._checkScope === s, label: s === 'selected' ? 'Selected symbols' : s === 'last' ? 'Last placement' : 'All on the map', data: `checkScope:${s}` })), { label: 'Read' });
    const head = `
      <p class="pb-p pb-dim">Check a plan on the map: read as drawn, nothing moved; the same rules the build uses.</p>
      ${row('Read', scope)}
      ${this._check && [...SMALL_TASKS, 'crossing', 'advance'].includes(this._check.task as string) ? '' : `${this._enemyRows(this._check?.task ?? 'defence', null)}${this._groundRow()}`}
      ${row('Threat', this._threatButtons({ sm: true, mark: 'Mark the threat', title: 'Sets the front; without it the front is read from the enemy symbols, then a DCB or minefield in front', check: true, front: true }))}
      ${this._threatLine(true)}${!this._startPoint(false) && !this._front ? this._startKmRow(true) : ''}`;
    const r = this._check;
    if (!r) return `${head}<div class="pb-empty">${icon('scan', 'pb-ic-lg')}<p>Select the plan's symbols (or place one from Templates), then <b>Read and check</b>.</p><p>Own and enemy symbols are both read: the enemy symbols give the En force, axes and FUP.</p></div>`;
    const pill = pillHtml;
    const top = `${this._tally(r.rows, `${esc(r.title)} <span class="pb-dim">${esc(this._checkNote)}</span>`, null)}
      <div class="pb-actions">${btn('Copy as Text', 'checkCopy', { sm: true, icon: 'copy' })}${btn(this._labels ? 'Hide the labels' : 'Show the labels', 'labels', { sm: true })}${btn('Clear', 'checkClear', { sm: true, kind: 'ghost' })}</div>`;
    const rows = ckList(r.rows);
    const posns = r.task === 'defence' && r.posns.length ? `<div class="pb-sum">Posns <span class="pb-dim">(click a role to change it)</span></div><table class="pb-t">${r.posns.map((p) => {
      const s = r.slots.find((x) => x.role === p.id);
      const role = ROLE_CYCLE.includes(p.kind) || this._checkKinds[p.id]
        ? `<button type="button" class="pb-chip pb-role" data-pb="role:${esc(p.id)}" title="${esc(p.kindWhy)}">${esc(ROLE_LABEL[p.kind])}</button>`
        : `<span class="pb-dim" title="${esc(p.kindWhy)}">${esc(ROLE_LABEL[p.kind])}</span>`;
      return `<tr><td>${esc(p.label)}<div class="pb-dim">${esc(echelonLabel(this._doc, p.ech))}${p.planned ? ', planned' : ''}</div></td><td>${role}</td><td>${s ? pill(s.st) : ''}</td><td class="pb-why">${s ? esc(s.checks.map((c) => `${c.name}: ${c.st === 'unchecked' ? 'not checked' : c.reason}`).join(' · ')) : esc(p.kindWhy)}</td></tr>`;
    }).join('')}</table>` : '';
    const groups = r.groups.length ? `<div class="pb-sum">Axes</div><ul class="pb-checks">${r.groups.map((g) => ckRow(g.st, `${g.label} → ${g.obj?.label ?? '?'}`,
      whyHtml(g.rows.filter((c) => c.st !== 'pass').map((c) => `${c.name}: ${c.st === 'unchecked' ? 'not checked' : c.reason}`).join(' · ') || 'all pass'))).join('')}</ul>` : '';
    return `${head}${top}
      <ul class="pb-read">${r.read.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      ${r.unclear.length ? `<div class="pb-hint">To confirm: ${r.unclear.map(esc).join('; ')}</div>` : ''}
      ${rows}${posns}${groups}${r.whatIf?.triggers.length ? `<div class="pb-sum">Trigger table <span class="pb-dim">(each Own move against the time the En attack gives it, min: move / time it has)</span></div><table class="pb-t">${r.whatIf.triggers.map((t) => `<tr><td>${esc(t.trigger)}</td><td>${esc(t.who)} → ${esc(t.to)}</td><td>${t.min ?? '—'} / ${moveHas(t) ?? '—'} min</td><td>${pill(t.st)}</td></tr>`).join('')}</table>` : ''}`;
  }

  // ── copy ─────────────────────────────────────────────────────────────────────────────────────────────────────
  /** What Copy as Text leaves out of a plan not fitted to the ground (said in the text itself), or '' when it is fitted. */
  private _unfittedNote(): string {
    const res = this._result;
    if (!res || (res as any).mode === 'terrain') return '';
    const t = res.recipe.task;
    const parts = t === 'attack' ? 'the H-hour sum, fire lifts and weighed factors' : t === 'crossing' ? 'the crossing timeline and bridge sites'
      : t === 'patrol' ? 'the route card' : t === 'ambush' ? 'the site and better sites' : t === 'recce' ? 'the OPs' : t === 'advance' ? 'the route on the Gr' : 'the trigger table';
    return `NOT IN THIS TEXT: ${parts} and the Gr checks need the plan fitted to the Gr (${this._terrain ? 'place it, or rest it on the map while placing' : 'the terrain data is not loaded'}).`;
  }

  private async _copy(): Promise<void> {
    if (!this._result) return;
    // a chip changed the plan after it was fitted: fit it again where it was, so the text has its fitted parts
    if ((this._result as any).mode !== 'terrain' && this._lastSpot && this._terrain && !this._placing) this._refitAtSpot();
    const note = this._unfittedNote();
    const text = planText(this._result, this._unitLine(), this._triggerText()) + (note ? `\n\n${note}` : '');
    try {
      await navigator.clipboard.writeText(text);
      this._msg = note ? 'Copied to the clipboard (geometry only: the fitted parts are not in it).' : 'Copied to the clipboard.';
      this._fallbackText = null;
    } catch {
      this._msg = 'The clipboard is not available here: select the text below and copy it.';
      this._fallbackText = text;
    }
    this._render();
  }

  private _unitLine(): string {
    const r = this._result?.recipe;
    const u = this._unit(r);
    if (u && r) {
      const kind = this._lastFit?.terrain?.kind ?? (this._ground === 'auto' ? null : this._ground);
      const en = this._enUnit(r, kind);
      const ar = r.arty ? `\nArty: ${r.arty.name}, ${r.arty.guns} x ${r.arty.weapon.name} (planning range ${(r.arty.weapon.planM / 1000).toFixed(1)} km; ${r.arty.src}).` : '';
      const sq = r.tanks ? this._tankSqn : null;
      return `Unit: ${unitLine(u)}.${sq ? `\nTanks: A Sqn, ${tankSqnText(sq)} (${sq.src}); ${r.tanks === 'close' ? `Close sp sends ${sq.tanks - sq.tpTanks}, a Tp of ${sq.tpTanks} on the BOF's flank` : 'Fire sp'}.` : ''}${ar}${en ? `\nEnemy: ${unitLine(en)}.` : ''}`;
    }
    const fam = this._families.find((f) => f.id === this._familyId);
    return fam?.unit ? `Unit: ${fam.name} (ORBAT ${fam.unit}, not loaded).` : '';
  }

  // ── view ─────────────────────────────────────────────────────────────────────────────────────────────────────
  /** The terrain status in the footer: a dot and a word, the bundle's dates under it, the whole line on hover. */
  private _statusHtml(): string {
    switch (this._probeState) {
      case 'ready': {
        const d = this._probe?.dataLine() ?? '';
        return `<div class="pb-status" title="${esc(`Terrain: fitted at rest · ${d}`)}"><i></i><span class="t">Terrain ready</span><span class="d">Fitted at rest${d ? ` · ${esc(d)}` : ''}</span></div>`;
      }
      case 'loading': return '<div class="pb-status is-loading"><i></i><span class="t">Terrain loading…</span><span class="d">Geometry until it is in</span></div>';
      case 'missing': return this._settings.useTerrain === false
        ? '<div class="pb-status is-off"><i></i><span class="t">Geometry only</span><span class="d">Terrain off in Settings: Gr not checked</span></div>'
        : `<div class="pb-status is-off" title="No terrain bundle at ${esc(this._probeMissingUrl)}: geometry only, Gr not checked"><i></i><span class="t">Geometry only</span><span class="d">No terrain bundle: Gr not checked</span></div>${btn('Retry', 'probeRetry', { kind: 'ghost', sm: true, title: 'Look for the terrain bundle again' })}`;
      default: return `<div class="pb-status is-off"><i></i><span class="t">Geometry only</span><span class="d">${this._settings.useTerrain === false ? 'Terrain off in Settings: Gr not checked' : 'Gr not checked'}</span></div>`;
    }
  }

  /** What each step holds, under its name in the stepper: the unit and layout, the enemy, the symbols, the verdicts. */
  private _stepSubs(): string[] {
    const res = this._result;
    if (!res) return ['', '', '', '', ''];
    const rec = res.recipe;
    const fam = this._families.find((f) => f.id === this._familyId);
    const task = `${fam?.name ?? rec.name} · ${this._auto ? 'Auto' : LAYOUT_LABEL[rec.layout] ?? rec.layout}`;
    let enemy: string;
    if (rec.task === 'ambush') enemy = `Target: ${MOVER_LABEL[this._mover]} · by ${this._night ? 'night' : 'day'}`;
    else if (rec.task === 'crossing') enemy = `${this._light === 'moon' ? 'Moonlight' : this._light === 'dark' ? 'Dark night' : 'Day'}${this._mfCross ? ' · the En mines' : ''}`;
    else if (SMALL_TASKS.includes(rec.task)) enemy = this._threat ? 'Threat set' : 'Aim on the map';
    else {
      const e = this._enemyFor(rec, this._ground === 'auto' ? null : this._ground);
      enemy = `${echelonLabel(this._doc, e.echelon)} · ${String((planDoctrine as any).enemy?.types?.[e.type]?.label ?? e.type)}`;
    }
    const n = (s: CheckState) => res.rows.filter((c) => c.st === s).length;
    const verdicts = [n('fail') ? `<span class="t-fail">${n('fail')} fail</span>` : '', n('warn') ? `<span class="t-warn">${n('warn')} warn</span>` : ''].filter(Boolean);
    if (!verdicts.length) verdicts.push(`${n('pass')} pass`);
    if (n('unchecked')) verdicts.push(`${n('unchecked')} not checked`);
    return [esc(task), esc(enemy), `${res.items.length} symbols`, verdicts.join(' · '), 'Copy as Text'];
  }

  /** The five steps: a dot, the name, what is chosen there; a track that fills up to the step open. Free to jump. */
  private _stepper(): string {
    const subs = this._stepSubs();
    return `<nav class="pb-stepper" aria-label="Steps">${STEPS.map((s, i) => {
      const n = i + 1, at = n === this._step ? ' is-cur' : n < this._step ? ' is-past' : '';
      return `<button type="button" class="pb-st${at}" data-pb="step:${n}"${at === ' is-cur' ? ' aria-current="step"' : ''}><span class="pb-st-dot">${n}</span><span class="pb-st-name">${s}</span><span class="pb-st-sub">${subs[i]}</span></button>`;
    }).join('')}</nav>`;
  }

  /** The host's last built plan still on the map, read at most once a second (it reads the map). */
  private _lastBuiltCache: { v: { name: string; count: number } | null; t: number } | null = null;
  private _lastBuilt(): { name: string; count: number } | null {
    const now = Date.now();
    if (this._lastBuiltCache && now - this._lastBuiltCache.t < 1000) return this._lastBuiltCache.v;
    let v: { name: string; count: number } | null = null;
    try { v = this._host.lastBuilt?.() ?? null; } catch { v = null; }
    this._lastBuiltCache = { v, t: now };
    return v;
  }

  private _render(): void {
    if (this._destroyed) return;
    const modes = seg([
      { on: this._mode === 'build', label: 'Build a plan', data: 'mode:build' },
      { on: this._mode === 'check', label: 'Check my plan', data: 'mode:check', title: 'Read a plan drawn on the map and check it against the same rules' },
    ], { sm: true, label: 'Mode' });
    if (this._aside) this._aside.innerHTML = modes;
    const head = `${this._aside ? '' : `<div class="pb-modes">${modes}</div>`}${this._mode === 'check' ? '' : this._stepper()}`;
    let body = '';
    if (this._mode === 'check') body = this._checkMyPlanView();
    else if (this._loadState === 'loading' || this._loadState === 'idle') body = `<div class="pb-note">Loading recipes${this._loadCount.total ? ` ${this._loadCount.done} / ${this._loadCount.total}` : '…'}</div>`;
    else if (this._loadState === 'failed') body = `<div class="pb-note pb-bad">Recipes not loaded: ${esc(this._loadError)}</div>${btn('Retry', 'retry', { sm: true })}`;
    else if (!this._result) body = '<div class="pb-note">No recipe for this choice.</div>';
    else body = [this._stepTask, this._stepEnemy, this._stepPlace, this._stepCheck, this._stepCreate][this._step - 1].call(this);
    const msg = (this._msg ? `<div class="pb-msg" role="status">${esc(this._msg)}</div>` : '')
      + (this._fallbackText ? `<div class="pb-code"><div class="pb-code-h"><span>Select and copy</span></div><pre class="pb-text" tabindex="0">${esc(this._fallbackText)}</pre></div>` : '');
    const next = this._step < STEPS.length ? btn(`Next: ${STEPS[this._step]}`, `step:${this._step + 1}`, { icon: 'next', after: true }) : '';
    const last = this._mode === 'build' && this._result ? this._lastBuilt() : null;
    const placeLbl = last && this._replaceLast ? 'Replace on Map' : 'Place on Map';
    const foot = this._mode === 'check'
      ? `<div class="pb-foot">${this._statusHtml()}${btn('Read and check', 'checkRun', { kind: 'primary', icon: 'scan' })}</div>`
      : this._result
        ? `<div class="pb-foot">${this._statusHtml()}${next}${btn(placeLbl, 'place', { kind: 'primary', icon: 'pin', title: last ? (this._replaceLast ? `Replaces ${last.name} (one undo step); the Create step can add another instead` : `Adds another beside ${last.name}`) : undefined })}</div>`
        : '';
    // The body is rebuilt on every click: keep its scroll (and the focused button) while the page stays the same,
    // start at the top when the step or mode changes.
    const page = `${this._mode}:${this._step}`;
    const oldBody = this._box.querySelector<HTMLElement>('.pb-body');
    const keep = !!oldBody && this._renderedPage === page;
    const scrollTop = keep ? oldBody!.scrollTop : 0;
    const active = document.activeElement as HTMLElement | null;
    const focusKey = keep && active && this._box.contains(active) ? active.getAttribute('data-pb') : null;
    this._box.innerHTML = `${head}<div class="pb-body">${msg}${body}</div>${foot}`;
    this._renderedPage = page;
    const newBody = this._box.querySelector<HTMLElement>('.pb-body');
    if (newBody && scrollTop) newBody.scrollTop = scrollTop;
    if (focusKey) {
      const el = Array.from(this._box.querySelectorAll<HTMLElement>('[data-pb]')).find((e) => e.getAttribute('data-pb') === focusKey);
      el?.focus({ preventScroll: true });
    }
  }
  private _renderedPage = '';

  private _chip(on: boolean, label: string, data: string, title = '', disabled = false): string {
    return `<button type="button" class="pb-chip${disabled ? ' pb-later' : ''}" data-pb="${esc(data)}" aria-pressed="${on}"${disabled ? ' aria-disabled="true"' : ''}${title ? ` title="${esc(title)}"` : ''}>${esc(label)}</button>`;
  }

  private _stepTask(): string {
    const res = this._result!;
    const fams = this._families.filter((f) => f.task === this._task);
    const fam = this._families.find((f) => f.id === this._familyId);
    const layouts = this._famIds(fam).map((id) => this._recipes.get(id)!).filter(Boolean);
    const tasks = seg(TASKS.map((t) => ({ on: t.id === this._task, label: t.label, data: `task:${t.id}`, disabled: !this._families.some((f) => f.task === t.id), title: this._families.some((f) => f.task === t.id) ? undefined : `${t.label}: no recipe loaded for it` })), { label: 'Operation' });
    const units = seg(fams.map((f) => ({ on: f.id === this._familyId, label: f.name, data: `family:${f.id}` })), { label: 'Unit' });
    const isBn = res.recipe.echelon === '16' && res.recipe.task === 'defence';
    // Auto leads the layouts; the layout it took where the plan last rested is ringed
    // Auto shows on only where it can run (it needs the terrain data); without it the chosen layout stands
    const autoNow = this._auto && this._terrain;
    const picked = autoNow && this._lastFit ? baseId(this._lastFit.recipe.id) : null;
    // Auto (planBuilder.auto.enabled): ranks the layouts on the ground; without the terrain it says so on a click
    const cap = Math.max(1, Math.floor(Number(this._settings.auto?.maxLayouts) || layouts.length));
    const auto = layouts.length > 1 && this._autoOn
      ? { on: autoNow, label: 'Auto', data: 'auto', title: this._terrain ? `Fit ${cap < layouts.length ? `up to ${cap} of the` : 'every'} layout${cap === 1 ? '' : 's'} where the plan rests and take the best` : 'Auto ranks the layouts on the ground: it needs terrain data', disabled: !this._terrain }
      : undefined;
    const layout = seg(layouts.map((r) => ({ on: !autoNow && r.id === this._recipeId, label: LAYOUT_LABEL[r.layout] ?? r.layout, data: `layout:${r.id}`, title: r.name, picked: r.id === picked })), { auto, label: 'Layout' });
    const attack = res.recipe.task === 'attack'
      ? row('Time', seg([
        { on: !this._night, label: 'Day', data: 'night:off', title: 'SL crossed after first light and before last light (OOW2 s6 para 18 a p 24)' },
        { on: this._night, label: 'Night', data: 'night:on', title: 'Night rates (IBB p 18), the Night March chart from the Assy Area to the FUP, the En night and thermal sights; in the desert half the frontage and depth of a day attack (DW p 47)' }]))
        + (res.recipe.echelon === '21'
          // a Div attack: Ph 2 by the Div reserve (two up only) and the preliminary operation (PlanDivAttack.withDivOptions)
          ? row('Phases', seg([
            { on: this._phases === 1 || !/^main-/.test(res.recipe.layout), label: '1', data: 'phases:1', title: 'One phase: the two Bdes onto OBJ A and OBJ B, the Div reserve kept' },
            { on: this._phases >= 2 && /^main-/.test(res.recipe.layout), label: '2', data: 'phases:2', disabled: !/^main-/.test(res.recipe.layout), title: /^main-/.test(res.recipe.layout) ? 'Ph 2: the Div reserve Bde through the gap between OBJ A and OBJ B onto OBJ C, his depth; a fresh reserve to be made (GSP 1947 s19 para 13 b (5)-(6) p 88)' : 'One Bde up is phased already: the follow-up Bde round the leading one' }]) + keyHint('P'))
            + row('Prelim op', seg([
              { on: !this._divPrelim, label: 'None', data: 'prelim:off', title: 'No outposts of his out of contact with his main posn' },
              { on: this._divPrelim, label: 'Clear outposts', data: 'prelim:on', title: 'His outposts on the ground of the FUPs and SLs cleared first by each leading Bde\'s Res Bn: his main posn observed, the guns forward, a good SL (GSP 1947 s19 para 13 d p 89)' }]))
          : '')
        + (res.recipe.echelon === '21' ? '' : row('Phases', seg([
          { on: this._phases === 1 || !!res.recipe.forCoys || res.recipe.echelon !== '16', label: '1', data: 'phases:1', title: 'One phase: the assault Coys onto the Obj, a reserve kept' },
          { on: this._phases === 2 && !res.recipe.forCoys && res.recipe.echelon === '16', label: '2', data: 'phases:2', disabled: !!res.recipe.forCoys || res.recipe.echelon !== '16', title: res.recipe.echelon !== '16' ? 'Phases are laid for a Bn attack (its follow-up Coys onto Obj 2)' : res.recipe.forCoys ? 'A 3-Coy Bn has no Coy left for a second phase' : 'Obj 1, then the follow-up Coys onto Obj 2 behind it, over PH-I (Ph 2 from: through Obj 1 or round its flank); Obj 2 on a hostile posn drawn behind Obj 1, else the En high ground; PH-I and PH-II drawn across the attack with their times' },
          { on: this._phases === 3 && !res.recipe.forCoys && res.recipe.echelon === '16', label: '3', data: 'phases:3', disabled: !!res.recipe.forCoys || res.recipe.echelon !== '16', title: res.recipe.echelon !== '16' ? 'Phases are laid for a Bn attack (its follow-up Coys round Obj 1)' : res.recipe.forCoys ? 'A 3-Coy Bn has no Coy left for more phases' : 'Obj 1, Obj 2, then Obj 3 beyond it: by D Coy when C Coy alone took Obj 2 (no reserve left: tell Bde), else by A and B Coys from Obj 1 (IBB p 189 para 23: each Obj a firm base for the next)' }]) + keyHint('P')))
        + (res.recipe.task === 'attack' && res.recipe.echelon === '16' ? row('Coy arrows', seg([
          { on: this._coyArrows, label: 'An arrow a Coy', data: 'coyArrows:on', title: 'Each assault Coy its own Main Attack arrow, side by side in the Bn\'s assault frontage (IBB S47 para 17 a p 248: two Coys up, 450-650 m), each onto its own part of the Obj, as the traces draw a two-up attack; the arrows turn with the axis laid on the ground. The default (planBuilder.coyArrows).' },
          { on: !this._coyArrows, label: 'One Bn axis', data: 'coyArrows:off', title: 'One Main Attack arrow a phase, the Bn\'s assault frontage wide' }])) : '')
        + (this._phases >= 2 && !res.recipe.forCoys && res.recipe.echelon === '16' ? row('Ph 2 by', seg([
          { on: this._coys === 2, label: 'C, D Coys', data: 'ph2Coys:2', title: 'Both follow-up Coys onto Obj 2; the BOF is the Spt Coy weapons; no Bn reserve is left: tell Bde (IBB p186 i). R flips it while placing.' },
          { on: this._coys === 1, label: 'C Coy, D res', data: 'ph2Coys:1', title: 'C Coy onto Obj 2, D Coy kept as the Bn reserve (IBB p186 h(3): commit only what the task needs); the BOF is the Spt Coy weapons. R flips it while placing.' }]) + keyHint('R')) : '')
        + (this._phases >= 2 && !res.recipe.forCoys && res.recipe.echelon === '16' ? row('Ph 2 from', seg([
          { on: this._ph2How === 'through', label: 'Through Obj 1', data: 'ph2How:through', title: 'The attack goes on in its direction: the follow-up Coys form up on Obj 1\'s far side and cross PH-I, their start line, onto Obj 2 (the user\'s traces and the IE solution; IBB p 176 c: at once when Obj 1 falls). B flips it while placing.' },
          { on: this._ph2How === 'flank', label: 'Round the flank', data: 'ph2How:flank', title: 'Round Obj 1\'s flank to FUP 2 and onto Obj 2 from a new direction (IBB p 186 h (1)). B flips it while placing.' }]) + keyHint('B')) : '')
        + (this._phases >= 2 && !res.recipe.forCoys && res.recipe.echelon === '16' ? row('Obj 2', `${this._chip(!!this._armingObj2, this._obj2At ? 'Move Obj 2' : 'Mark Obj 2 on the map', 'obj2', 'Click where Obj 2 is: it stands over any En posn drawn behind Obj 1 and the high ground the finder would take')}${this._obj2At ? this._chip(false, 'Clear', 'clearObj2') : ''}`) : '')
        // tanks and his minefield are laid on a Bn attack (PlanTanks, PlanAttack.withAttackMinefield): a Div attack's Bdes build their own
        + (res.recipe.echelon === '21' ? '' : row('Tanks', seg([
          { on: this._tanks === 'none', label: 'None', data: 'tanks:none', title: 'No tanks with the Bn' },
          { on: this._tanks === 'fire', label: 'Fire sp', data: 'tanks:fire', title: 'Infantry heavy: A Sqn from FUP (Tks) 2.5-3 km out to fire posns by the BOF, there as the infantry come as close to the Obj (IBB p214)' },
          { on: this._tanks === 'close', label: 'Close sp', data: 'tanks:close', title: 'Armour heavy: A Sqn less a troop from FUP (Tks) on its own axis converging on the Obj, rushing it from the assault line of the infantry; a troop covering from a flank (IBB pp 186-188)' }]) + keyHint('T'))
        + row('En Mf', seg([
          { on: !this._mfAttk, label: 'None', data: 'mf:off', title: 'No minefield known in front of the Obj' },
          { on: this._mfAttk, label: 'In front', data: 'mf:on', title: 'The En protective minefield about 200 m in front of the Obj, 250-300 m deep (IC s111.5, s107): a lane for each assault Coy, breached before H (Breach row; the engineers in the Engrs row)' }])))
      : '';
    const ctpsDelay = isCtpsLayout(res.recipe.layout)
      ? row('Delay', seg([
        { on: this._wdrDelayH === null, label: 'Not set', data: 'wdrDelay:prep', title: 'No delay ordered: the Delay row gives the hours the DLs buy (SZ Battle p 19) and stays grey' },
        ...[12, 24, 48, 72].map((h) => ({ on: this._wdrDelayH === h, label: `${h} h`, data: `wdrDelay:${h}`, title: `The higher Comd orders the En delayed ${h} h in the SZ (SZ Battle p 4 para 8, p 26 para 41 f: "delay the en for 48 hrs inflicting 30% cas")` }))]))
      : '';
    const delayRow = res.recipe.task === 'withdrawal' && res.recipe.layout !== 'delay' && res.recipe.layout !== 'by-day'
      ? row('Delay', seg([
        { on: this._wdrDelayH === null, label: 'Prep', data: 'wdrDelay:prep', title: 'No delay ordered: time and space against the new posn\'s preparation, a Bn 36 working hours (OOW1 s8 para 7 p 39); a Bn withdrawal then shows no Time and space row' },
        ...[24, 48, 72, 96].map((h) => ({ on: this._wdrDelayH === h, label: `${h} h`, data: `wdrDelay:${h}`, title: `The higher Comd orders the En held forward of the new posn for ${h} h (OOW3 s2 para 6 c p 10; s6 para 6 a p 29)` }))]))
      : '';
    const techRow = res.recipe.layout === 'delay'
      ? row('Technique', seg([
        { on: this._delayTech === 'successive', label: 'Successive', data: 'delayTech:successive', title: 'Successive posns: the major portion disengages to the next posn, elements left in contact; the Bn\'s normal method on the wide frontages of a delay (MIB s28 para 5 a pp 232-233)' },
        { on: this._delayTech === 'alternate', label: 'Alternate', data: 'delayTech:alternate', title: 'Alternate posns: Gp 1 holds DP 1 while Gp 2 occupies and improves DP 2, then they leap-frog; needs forces enough for two posns at once, for a narrow sector or a reinforced Bn (MIB s28 para 5 b p 233; SZ Battle pp 15-16, Fig 3)' }]))
      : '';
    const wdr = ctpsDelay + techRow + delayRow + (res.recipe.task === 'withdrawal' && isFmnWithdrawal(res.recipe)
      ? row('Int posns', seg([
        { on: this._wdrIntPosns === 2, label: '2', data: 'wdrIp:2', title: 'Two intermediate posns as OoW Vol III Annex P draws them (p 75)' },
        { on: this._wdrIntPosns === 1, label: '1', data: 'wdrIp:1', title: 'One intermediate posn: their number by the Comd\'s appreciation (GSP 1947 s30 para 13 p 144; OOW3 p 33 para 17)' },
        { on: this._wdrIntPosns === 0, label: 'None', data: 'wdrIp:0', title: 'No intermediate posn: to save infantry, avoided if the covering troops can do the job (GSP 1947 s30 para 15 p 145)' }]))
        + (res.recipe.echelon === '21' ? row('New posn by', seg([
          { on: this._wdrNewPosnBy === 'fresh', label: 'Fresh tps', data: 'wdrNew:fresh', title: 'Fresh troops prepare the new main posn, the reserve Bde kept for counter-attacks (OOW3 s7 paras 2-5 pp 39-40)' },
          { on: this._wdrNewPosnBy === 'res', label: 'Res Bde', data: 'wdrNew:res', title: 'The reserve Bde prepares and holds the new main posn, as GSP 1947 s30 para 17 p 145 has it normally: no reserve left forward' }])) : '')
        + row('Delay means', seg([
          { on: !this._wdrMeans, label: 'Off', data: 'wdrMeans:off', title: 'Stay-behind parties, subsidiary belts and road denial bands left to the confirm list' },
          { on: this._wdrMeans, label: 'On', data: 'wdrMeans:on', title: 'Lay them: two stay-behind parties (OOW3 s6 para 27 p 36: the most effective means to impose delay), a subsidiary demolition belt in front of each intermediate posn and a road denial band across the whole front (s12 para 5 b-c pp 56-57)' }]))
      : '');
    const sq = this._tankSqn;
    const tankFacts = res.recipe.task === 'attack' && this._tanks !== 'none' && sq
      ? `<div class="pb-hint"><b>A Sqn</b> ${esc(tankSqnText(sq))}${this._tanks === 'close' && sq.tpTanks ? `; Close sp sends ${sq.tanks - sq.tpTanks} and leaves a Tp of ${sq.tpTanks} on the BOF's flank` : ''} · ${esc(sq.src)} · main gun ranges are not printed for the tank types (only the Al-Zarrar's), so the doctrine's night 800 / 1600 m stands</div>`
      : '';
    const draw = isBn ? row('Draw', seg([{ on: this._detail === 'coy', label: 'Coy posns', data: 'detail:coy' }, { on: this._detail === 'pl', label: '+ Pl posns', data: 'detail:pl' }])) : '';
    const alts = res.recipe.alternates?.length ? row('Alternates', seg([
      { on: this._alternates === 'hidden', label: 'Created, hidden', data: 'alt:hidden' }, { on: this._alternates === 'visible', label: 'Shown', data: 'alt:visible' }, { on: this._alternates === 'none', label: 'None', data: 'alt:none' }])) : '';
    return `
      <div class="pb-group">${row('Operation', tasks)}${row('Unit', units)}${this._unitTypeRow(res.recipe)}</div>
      <div class="pb-group">${row('Layout', layout)}${this._isSmall || this._isCrossing ? this._smallRows(res.recipe.task) : this._groundRow()}${this._isCrossing ? this._engrRow(res.recipe) : ''}${attack}${wdr}${tankFacts}${draw}${alts}</div>
      <div class="pb-plan">
        <div class="pb-sum">${esc(this._auto ? `${fam?.name ?? ''}: Auto (best layout where it rests)` : res.recipe.name)} <span class="pb-dim">${fmtM(res.frontageM)} × ${fmtM(res.depthM)} · ${res.items.length} symbols${fam?.unit ? ` · ${esc(fam.name)} (ORBAT)` : ''}</span></div>
        ${this._preview(res)}
        ${res.recipe.note ? `<p class="pb-p pb-dim">${esc(res.recipe.note)}</p>` : ''}
      </div>
      ${this._optionsRow()}`;
  }

  /** The Task step's own rows for a crossing (light, his mines), an ambush (its target) and a patrol (by day or night). */
  private _smallRows(task: string): string {
    if (task === 'crossing') return row('Light', seg([
      { on: this._light === 'day', label: 'Day', data: 'light:day', title: 'Annex Q day column; a crossing by day: the far bank sees every boat' },
      { on: this._light === 'moon', label: 'Moonlight', data: 'light:moon' },
      { on: this._light === 'dark', label: 'Dark night', data: 'light:dark', title: 'Night assault preferable (IBB S46 para 18 p237)' }]))
      + row('En mines', seg([
        { on: !this._mfCross, label: 'None known', data: 'mf:off' },
        { on: this._mfCross, label: 'Assumed (S47)', data: 'mf:on', title: 'IBB S47 para 6: 900-1000 m of mixed mines and wire in front of a defended obstacle: the FUPs drawn back behind it, a Breach lane to each crossing place, timed from Annex Q para 4' }]));
    if (task === 'ambush') return row('Target', seg(MOVERS.map((m) => ({ on: this._mover === m, label: MOVER_LABEL[m], data: `mover:${m}`,
      title: m === 'wheeled' ? 'Soft-skinned vehicles: a canal, embankment, cutting or close country beside the Rd holds them on it' : m === 'tracked' ? 'Tanks: only the ground NO-GO for tracks holds them on the Rd; the KZ long enough for the whole column, with covering, killing and cut-off groups (IC s46 para 9 p 172)' : 'Men on foot: they leave a Rd almost anywhere' }))) + keyHint('M'))
      + row('Time', seg([
        { on: !this._night, label: 'Day', data: 'night:off', title: 'By day: men well dispersed, fire opened at longer ranges (IC s44 para 16 p 157); the site occupied by day only in small parties by a covered approach (para 10 a p 150)' },
        { on: this._night, label: 'Night', data: 'night:on', title: 'By night: men closer together, fire at point blank range (IC s44 para 17 p 157); better to occupy the site at night (para 10 a p 150)' }]));
    if (task === 'patrol') return row('Time', seg([
      { on: !this._night, label: 'Day', data: 'night:off' },
      { on: this._night, label: 'Night', data: 'night:on', title: 'Night routes also keep off wood edges (and villages, tracks, skylines: day and night); times at night rates' }]));
    return '';
  }

  private _stepEnemy(): string {
    const rec = this._result!.recipe;
    const attack = rec.task === 'attack';
    // the two clicks of a placement, as numbered steps
    const howTo = (first: string, second: string) => `<ol class="pb-howto"><li>Press <b>Place on Map</b> and ${first}</li><li>${second}</li></ol>`;
    if (rec.task === 'crossing') {
      return `<div class="pb-sum">Where you cross</div>
        ${howTo('click <b>H</b> on the water where the first wave is to enter it (IBB S46 para 25 p240)', 'Move the cursor <b>across to the far bank</b> and click')}
        <p class="pb-p">The whole plan is laid along the obstacle: the start line on the home bank, the objectives and phase lines on the far bank, square to the water where it bends.</p>
        <p class="pb-p pb-dim">${this._terrain ? 'When the mouse rests the obstacle is read (its type, width, depth, banks, the crossings on it), the bridge site moved to the narrowest, firmest place near it, the ground on the far side that sees the crossing places found (the BH line reaches out to take it), and the boats, rafts, bridge and tanks timed from IBB Annex Q for the light chosen.' : 'Without terrain data the obstacle is assumed straight and square to the aim; every ground check stays grey.'}</p>`;
    }
    if (rec.task === 'withdrawal' && rec.layout === 'delay') {
      return `<div class="pb-sum">Where the Bn delays</div>
        ${howTo('click the <b>Bn HQ on the first delaying posn</b> (DP 1: all Coys forward on a wide front, a small reserve)', 'Move the cursor <b>the way the Bn falls back</b> to the <b>last delaying posn</b> and click: DP 3 (planned) goes there, DP 2 half way, the echelons behind DP 2')}
        <p class="pb-p">The Bn delays on successive posns, its normal method on the wide frontages of a delay (MIB p 233): on each all Coys forward, the gaps covered by OPs and patrols, a small reserve to check penetrations and cover the move back (MIB pp 238-239); each posn far enough back that the En must regroup and redeploy his close support weapons (MIB pp 237-238). How long each holds is the higher Comd's to say (OOW3 p 29).</p>
        <p class="pb-p pb-dim">${this._terrain ? 'When the mouse rests each delaying posn is read for its view to the front and water in front of it (MIB p 237), and the routes back for the En view.' : 'Without terrain data the posns stand by the figures; the ground rows stay grey.'}</p>`;
    }
    if (rec.task === 'withdrawal' && rec.layout === 'by-day') {
      return `<div class="pb-sum">Where the Bn goes, by day</div>
        ${howTo('click the <b>Bn HQ of the old posn</b>', 'Move the cursor <b>the way the Bn withdraws</b> to the <b>new main posn</b> and click')}
        <p class="pb-p">Normally avoided unless the weather or the roads demand it (OOW3 p 40). The sequence is the night's reversed: the forward Coys go back through the depth Coys, which cover them, by passage points to fresh posns behind them, leap-frogging until contact is broken (MIB pp 223-224); no assembly areas (OOW3 p 41); passage lanes, contact points and a phase line where the responsibility passes (OOW3 p 43).</p>`;
    }
    if (rec.task === 'withdrawal' && isFmnWithdrawal(rec)) {
      const fm = rec.echelon === '21' ? 'Div' : 'Bde', sub = rec.echelon === '21' ? 'Bde' : 'Bn';
      return `<div class="pb-sum">Where the ${fm} goes</div>
        ${howTo(`click the <b>${fm} HQ of the old posn</b>`, 'Move the cursor <b>the way of withdrawal</b> to the <b>new defensive posn</b> and click: the intermediate posns and covering troops go between (OOW3 Annex P p 75)')}
        <p class="pb-p">Each ${sub} back on its own axis to the clear line (OOW3 p 8); covering troops delaying in front of each intermediate posn; two intermediate posns, each held by a complete ${rec.echelon === '21' ? 'formation' : 'unit'} with less depth, far enough apart that the En must re-deploy his guns (OOW3 pp 33-34); a flank guard if a flank is threatened; the primary demolition belt across the new posn's front (OOW3 p 56).</p>`;
    }
    if (rec.task === 'withdrawal') {
      return `<div class="pb-sum">Where the Bn goes</div>
        ${howTo('click the <b>Bn HQ of the old posn</b> (the Coys are laid round it, facing the En)', 'Move the cursor <b>the way the Bn withdraws</b> to the <b>new main posn</b> and click: the new main posn (planned) goes there, the intermediate posn between')}
        <p class="pb-p">Rear parties (a Pl of each forward Coy) hold to the time of abandonment; Coy RVs, the Bn checkpoint and RV and the embussing points lie on the routes back (IC s92 pp 486-487); Coy embussing points 1500-2000 m behind the old posn on the Coy routes (IBB p 383); the intermediate posn, a Coy group, far enough back that the En must move the field artillery first (IBB p 373); part of the artillery repositioned 5-6 km back (IBB p 385).</p>
        <p class="pb-p pb-dim">${this._terrain ? 'When the mouse rests the routes back are laid round NO-GO on foot and read for the En view (from the threat marker, else 1.5 km in front), the embussing points slide onto a track, the intermediate posn is judged against the En guns and the obstacles between, and the programme from last light (IBB pp 379-380) is timed with the march to the embussing points.' : 'Without terrain data the control points stand by the figures; the ground rows stay grey.'}</p>`;
    }
    if (SMALL_TASKS.includes(rec.task)) {
      const t = this._threat;
      const how = rec.task === 'ambush'
        ? `${howTo('click the <b>KZ on the road</b> the En will use', 'Move the cursor <b>up the road toward where the En comes from</b> and click')}
          <p class="pb-p">The stops go at each end of the KZ, Stop 1 on the En side; the reserve on the RV side (IC s44 para 8 c p 149) and the covering group back toward the RV (para 15 b p 156).${rec.layout === 'area' ? ' An area ambush adds an outlying ambush on the En route in (up the Rd) and on its route out (down it), each at the best stretch 400-1200 m from the central KZ (IC s44 para 11 b p 152 prints no distance: the band is a decision, E).' : ''}</p>`
        : rec.task === 'patrol'
          ? howTo('click the <b>SP</b> (where the patrol leaves the own posns)', 'Move the cursor to the <b>Obj</b> and click: the Obj, the FRV and the routes follow the cursor')
          : rec.layout === 'screen'
            ? howTo('click the <b>Wdr RV</b> in the main posn (where the screen withdraws to)', 'Move the cursor out to the <b>ground in front</b> the En would watch the main posn from and click: the posts go between, laterally with intervals (IC s73 para 10 p 377)')
            : howTo('click the <b>SP</b> (where the recce party leaves)', 'Move the cursor to the <b>area to watch</b> and click: the NAI goes there, the OPs between');
      const threat = rec.task === 'patrol'
        ? `<div class="pb-actions">${this._threatButtons({ mark: 'Mark where the En watches from' })}</div><p class="pb-p pb-dim">${t ? `The routes keep out of the view from ${esc(this._threatInfo()?.word ?? 'the threat')}.` : 'No threat marked: the routes keep out of the view from the Obj.'}</p>`
        : '';
      return `<div class="pb-sum">${rec.task === 'ambush' ? 'Where the En comes from' : rec.task === 'patrol' ? 'Where the patrol goes' : 'What to watch'}</div>${how}${threat}
        <p class="pb-p pb-dim">${this._terrain
          ? (rec.task === 'ambush' ? 'When the mouse rests the road is read toward the En: whether En vehicles can leave it, the bend or crest that hides the KZ, cover beside it, the KZ in view, the stops\' view, the withdrawal to the RV, posts and villages near; better sites along the road show as blue rings.'
            : rec.task === 'patrol' ? 'When the mouse rests the routes out and in are found on foot (round NO-GO, away from roads, villages and skylines), and the patrol card is read: legs, bounds, the FRV, times, the stretches seen and hidden.'
              : rec.layout === 'screen'
                ? 'When the mouse rests the ground in front is kept to the points that see the main posn (where the En would watch it from); the posts go where they see most of that between them, no further forward than needed, on high ground or in cover, and the ways back keep in dead ground.'
                : 'When the mouse rests the OPs go where they see most of the NAI between them (high ground, cover), and the routes to them keep in dead ground.')
          : 'Without terrain data the layout is the rule\'s spacing; every ground check stays grey.'}</p>`;
    }
    const force = `
      <div class="pb-sum">${attack ? 'Who holds the objective' : 'Who attacks'}</div>
      ${this._enemyRows(rec.task, rec.echelon)}
      ${(() => { const en = this._enUnit(rec, this._ground === 'auto' ? null : this._ground); return en ? unitFacts(en) : ''; })()}
      <p class="pb-p pb-dim">${attack
        ? 'The En echelon sets the force ratio: the usual 3 : 1 (IBB p 248); in mountains more than 3 : 1 (MW p 80).'
        : 'The En echelon sizes the approaches (the En attacks on the corridors of the level below its own: an en Bde on 1.5 km, IPB p 7) and the force ratio; the En type sets its going (Inf on foot, Mech / Armd tracked), how fast it comes and where it forms up (1-1.2 km for infantry, 2.5-3 km for tanks, IBB pp 201, 214).'}</p>`;
    if (attack) return `${force}
      <div class="pb-sum">Where you attack from</div>
      ${howTo('click the <b>objective</b>', 'Move the cursor toward <b>your own side</b> (where the attack comes from) and click: the FUP, start line and axis are laid back along that line, the BOF on the right flank')}
      <div class="pb-sum">The En</div>
      <div class="pb-actions">${this._threatButtons({ front: true, pointOff: true })}</div>
      <p class="pb-p pb-dim">${this._front ? `${esc(this._frontWord().replace(/^the /, 'The '))}: the assembly area, FUP, SL and BOF are checked to lie outside it, and the Obj on it.` : 'Optional: draw the En front line or area; the assembly area, FUP, SL and BOF are then checked to lie outside it.'}</p>
      ${this._terrain ? '<p class="pb-p pb-dim">While you aim, rest the mouse: the FUP, the going, the start line and the BOF\'s view are read from the ground.</p>' : ''}`;
    const t = this._threat;
    const fr = this._front;
    return `${force}
      <div class="pb-sum">Where the enemy is</div>
      <div class="pb-actions">${this._threatButtons({ clear: 'Clear: aim by bearing', front: true })}</div>
      ${fr
        ? `<p class="pb-p">${esc(this._frontWord().replace(/^the /, 'The '))}${this._startPoint() ? ` and ${esc(this._threatInfo()?.word.split(' and ')[0] ?? 'the threat')} (the En approaches start there)` : ''}. The plan turns square to the part of the En front nearest it as it follows the cursor, and <b>one click</b> places it. Each forward posn moves whole, straight forward or back (up to ${fmtM(Number(doctrineAt(this._doc, 'fit.enFront.moveM.bn')) || 600)} in a Bn plan), so it stands as far from the En front as the plan's axis does where you put it; the posns behind it go with it, the layout as the annex draws it.</p>`
        : t
          ? `<p class="pb-p">Threat: ${esc(this._threatInfo()?.word ?? 'marked')}. The plan turns to face it as it follows the cursor, and <b>one click</b> places it.</p>`
          : `${this._startKmRow()}${howTo('click where the <b>HQ</b> goes', 'Click toward the <b>enemy</b>')}`}
      <p class="pb-p pb-dim">Mark the En as a point (where he comes from), a front line along the En FDLs, or an area round the En posns with its ins and outs, or a point with a line or area.</p>
      <p class="pb-p pb-dim">${this._terrain
        ? `When the mouse rests, the En approaches are found (for its going, as wide as its corridors) from ${t ? 'the threat' : 'out along the front (assumed)'} to the plan and drawn in red; each is checked for direct fire from the forward posns, and the killing ground goes on the main one.`
        : 'Without terrain data the threat is a bearing: the approaches need the terrain bundle.'}</p>`;
  }

  private _stepPlace(): string {
    const res = this._result!;
    const count = (pred: (i: SolveResult['items'][number]) => boolean) => res.items.filter(pred).length;
    const posns = count((i) => i.key === '25151200' && !i.planned);
    const alt = count((i) => !!i.planned);
    // the mouse and the keys while placing, one to a line
    const key = (k: string, what: string, mouse = false) => `<span>${k.split('+').map((x) => `<kbd${mouse ? ' class="m"' : ''}>${esc(x)}</kbd>`).join(' ')}</span><span>${what}</span>`;
    const how = this._isSmall || this._isCrossing
      ? (this._terrain
        ? key('Click', 'Sets the first point.', true) + key('Move', 'Aims it.', true) + key('Rest', 'It is fitted to the ground there; the card at the cursor shows the result.', true) + key('Click', 'Places the fitted plan.', true)
        : key('Click', 'Sets the first point.', true) + key('Click', 'Where it is aimed.', true))
      : this._terrain
        ? key('Move', 'The ghost is the quick layout.', true) + key('Rest', 'The plan is fitted to the ground there: posns slide out of NO-GO; the ghost and the card at the cursor show the result.', true) + key('Click', 'Places the fitted plan.', true)
        : key('Click', 'Sets it down.', true) + key('Click', 'Aims it.', true);
    return `
      <div class="pb-sum">${esc(res.recipe.name)} <span class="pb-dim">${res.items.length} symbols as one placement</span></div>
      <dl class="pb-dl">
        ${posns ? `<dt>Battle Posns</dt><dd>${posns}</dd>` : ''}
        ${alt ? `<dt>Alternates (planned, dashed)</dt><dd>${alt}${this._alternates === 'hidden' ? '<span>hidden</span>' : ''}</dd>` : ''}
        <dt>Units, HQ, weapons</dt><dd>${count((i) => i.geo === 'FPoint')}</dd>
        <dt>Lines (FEBA, wire, SL, LOE …)</dt><dd>${count((i) => i.geo === 'Line' || ['fdl', 'wire', 'sl', 'loe'].includes(i.role))}</dd>
        <dt>Points (LP, DF Tgt, OP)</dt><dd>${count((i) => i.geo === 'Point')}</dd>
      </dl>
      ${res.dropped.length ? `<div class="pb-callout pb-callout--warn">${icon('warn')}<span>Not placed without the ground: <b>${res.dropped.map((d) => esc(d.label)).join(', ')}</b>.</span></div>` : ''}
      <div class="pb-sum">Press Place on Map, then</div>
      <div class="pb-keys">${how}${this._keysFor().filter(([k]) => k !== 'Click').map(([k, what]) => key(k.replace(' ', '+'), `${what.charAt(0).toUpperCase()}${what.slice(1)}.`)).join('')}${key('Ctrl+Z', 'Takes the whole plan back.')}</div>
      ${this._replaceRow()}
      <p class="pb-p pb-dim">The Templates tab's <b>Last placement</b> moves or removes it.</p>`;
  }

  private _stepCheck(): string {
    const fam = this._families.find((f) => f.id === this._familyId);
    const many = this._famIds(fam).length > 1;
    this._evAt.clear();
    // Evidence (review of 4 Dec 2026, item 3; the user's pick: its own tab, the ledger and these rows stay as they are)
    const toggle = `<div class="pb-subtabs">${seg([
      { on: this._checkView === 'plan', label: 'This plan', data: 'checkView:plan' },
      ...(many ? [{ on: this._checkView === 'compare', label: 'Compare layouts', data: 'checkView:compare' }] : []),
      { on: this._checkView === 'evidence', label: 'Evidence', data: 'checkView:evidence', title: 'Each check taken apart: what the map shows, the rule that gave its status, what is assumed, what to check on the ground' },
    ], { sm: true })}</div>`;
    if (this._checkView === 'evidence') return toggle + this._evidenceView();
    return toggle + (this._checkView === 'compare' && many ? this._compareView() : this._planChecks());
  }

  /** The fit the shown result came from (its frame turns plan metres into the map), else null (geometry only). */
  private _resultFit(): Fitted | null {
    return this._lastFit && this._result === this._lastFit.res ? this._lastFit : null;
  }

  /** What a fit was laid against, in words (Compare's Assumed row, the Evidence view's head). */
  private _against(f: Fitted): string[] {
    const doc = this._doc;
    return fittedAgainst(f, {
      terrain: (k) => terrainLabel(doc, k as TerrainKind),
      echelon: (e) => echelonLabel(doc, e),
      enemyType: (t) => String((planDoctrine as any).enemy?.types?.[t]?.label ?? t),
    });
  }

  /** One check taken apart (style B, two columns): Data beside Rule, then Assumed, Check on Gr and Fix. */
  private _evRow(c: Check, frame: FitFrame | null, name = c.name): string {
    const e = evidenceOf(c);
    const key = this._mapKey(e.at, frame);
    const word = c.word ?? WORD[c.st];
    const cov = e.cover ? `<span class="pb-ev-cov" title="${esc(`${e.cover.read} of ${e.cover.of} samples had data`)}"><i><b style="width:${Math.round((100 * e.cover.read) / Math.max(1, e.cover.of))}%"></b></i>${esc(coverText(e.cover))}</span>` : '';
    const li = (a: string[]) => `<ul>${a.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
    const rules = e.rule.length
      ? `<ul>${e.rule.map((r) => `<li>${esc(r.t)}${r.ref ? ` <span class="pb-ev-src">· ${esc(r.ref)}</span>` : ''}${r.b ? `<span class="pb-ev-b pb-ev-b-${esc(r.b)}" title="${esc(BASIS_WORD[r.b] ?? r.b)}">${esc(r.b)}</span>` : ''}</li>`).join('')}</ul>`
      : '<p class="pb-ev-none">No rule recorded for this row.</p>';
    const strip = (k: string, cls: string, a: string[], chip: (x: string) => string) => (a.length ? `<div class="pb-ev-strip"><span class="pb-ev-k ${cls}">${k}</span>${a.map(chip).join('')}</div>` : '');
    return `<div class="pb-ev">
      <div class="pb-ev-h">${pillHtml(c.st, c.word)}<span class="pb-ev-n">${esc(name)}</span>${key ? `<button type="button" class="pb-ev-map" data-pb="evMap:${key}" data-pbmap="${key}" title="Show on the map${e.at?.label ? `: ${esc(e.at.label)}` : ''}">On map</button>` : ''}</div>
      <div class="pb-ev-x">${esc(c.reason)}</div>
      ${e.split ? `<div class="pb-ev-cols">
        <div><div class="pb-ev-k">Data ${cov}</div>${li(e.data)}${e.src ? `<div class="pb-ev-src">${esc(e.src)}</div>` : ''}</div>
        <div><div class="pb-ev-k">Rule <span class="pb-ev-src">that gave ${esc(word)}</span></div>${rules}</div>
      </div>` : '<p class="pb-ev-none">One line: not taken apart yet. The line holds the data and the rule together.</p>'}
      ${strip('Assumed', '', e.assumed, (x) => `<span class="pb-ev-chip">${esc(x)}</span>`)}
      ${strip('Check on Gr', 'pb-ev-k-v', e.verify, (x) => `<span class="pb-ev-chip pb-ev-chip-v">☐ ${esc(x)}</span>`)}
      ${strip('Fix', 'pb-ev-k-f', e.fix, (x) => `<span class="pb-ev-fix">${esc(x)}</span>`)}
    </div>`;
  }

  /** The Evidence view: every check of the plan shown, taken apart, worst first; the posns' own checks after. */
  private _evidenceView(): string {
    const res = this._result;
    if (!res) return '<p class="pb-p pb-dim">No plan yet.</p>';
    const f = this._resultFit();
    const frame = f?.frame ?? null;
    const against = f ? this._against(f) : ['Geometry only: the ground is not read (place the plan, or rest it on the map, with terrain data)'];
    const split = res.rows.filter((r) => r.ev).length;
    const posns = res.slots.flatMap((sl) => sl.checks.filter((c) => c.ev || c.st !== 'pass').map((c) => ({ c, name: `${sl.label}: ${c.name}` })));
    return `
      <div class="pb-sum">Evidence <span class="pb-dim">(${split} of ${res.rows.length} checks taken apart so far; the rest show their one line)</span></div>
      <div class="pb-ev-against"><span class="pb-ev-k">Fitted against</span>${against.map((x) => `<span class="pb-ev-chip">${esc(x)}</span>`).join('')}</div>
      <div class="pb-actions">${btn('Copy as Text', 'copyEvidence', { sm: true, icon: 'copy' })}</div>
      ${worstFirst(res.rows).map((c) => this._evRow(c, frame)).join('')}
      ${posns.length ? `<div class="pb-sum">Posns</div>${worstFirst(posns.map((x) => ({ ...x, st: x.c.st }))).map((x) => this._evRow(x.c, frame, x.name)).join('')}` : ''}
      <p class="pb-p pb-dim">Basis: ${Object.entries(BASIS_WORD).map(([k, v]) => `<b>${k}</b> ${esc(v)}`).join(' · ')}.</p>`;
  }

  /** The Evidence view as text (its own Copy as Text; the plan's Copy as Text stays as it is). */
  private async _copyEvidence(): Promise<void> {
    const res = this._result;
    if (!res) return;
    const f = this._resultFit();
    const L: string[] = [`EVIDENCE: ${res.recipe.name}`, ...(f ? this._against(f).map((x) => `  ${x}`) : ['  Geometry only: the ground not read']), ''];
    for (const c of worstFirst(res.rows)) L.push(`  ${c.name.padEnd(22)} ${(c.word ?? WORD[c.st]).padEnd(12)} ${c.reason}`, ...evidenceLines(c), '');
    for (const sl of res.slots) for (const c of sl.checks.filter((x) => x.ev)) L.push(`  ${`${sl.label}: ${c.name}`.padEnd(22)} ${(c.word ?? WORD[c.st]).padEnd(12)} ${c.reason}`, ...evidenceLines(c), '');
    const list = this._compare;
    if (list && list.length > 1) {
      L.push('COMPARE (the same spot)');
      rankWhy(list).forEach((r, i) => L.push(`  ${r.place.padEnd(5)} ${String(LAYOUT_LABEL[list[i].recipe.layout] ?? list[i].recipe.layout).padEnd(16)} ${r.counts}: ${r.why}`));
    }
    L.push('', `Basis: ${Object.entries(BASIS_WORD).map(([k, v]) => `${k} ${v}`).join('; ')}`);
    const text = L.join('\n');
    try {
      await navigator.clipboard.writeText(text);
      this._msg = 'Evidence copied to the clipboard.';
      this._fallbackText = null;
    } catch {
      this._msg = 'The clipboard is not available here: select the text below and copy it.';
      this._fallbackText = text;
    }
    this._render();
  }

  /** Every layout of the family side by side at the same spot: the score card's rows, the score, a preview each. */
  private _compareView(): string {
    const pill = (st: CheckState | null) => (st ? pillHtml(st) : '<span class="pb-dim">—</span>');
    if (!this._terrain) return '<p class="pb-p pb-dim">Compare fits every layout to the same ground: it needs terrain data.</p>';
    const fam = this._families.find((f) => f.id === this._familyId);
    if (this._compareBusy) return `<div class="pb-empty">${icon('layers', 'pb-ic-lg')}<p>Fitting ${this._famIds(fam).length} layouts…</p></div>`;
    const list = this._compare;
    const spot = this._lastSpot || this._lastFit;
    if (!list || !list.length) return spot
      ? `<div class="pb-empty">${icon('layers', 'pb-ic-lg')}<p>Compare fits every layout where the plan last rested.</p>${btn('Compare here', 'compareRun', { sm: true })}</div>`
      : `<div class="pb-empty">${icon('layers', 'pb-ic-lg')}<p>Compare fits every layout where the plan was.</p><p>Place the plan once, or rest it on the map while placing.</p></div>`;
    const W = ((planDoctrine as any).scoreWeights ?? {}) as Record<string, number>;
    const attack = list[0].recipe.task === 'attack';
    const fpill = (v: number) => `<span class="pb-pill pb-${v >= 0.75 ? 'pass' : v >= 0.4 ? 'warn' : 'fail'}">${Math.round(v * 100)}</span>`;
    const head = list.map((f, i) => `<th>${i === 0 ? '★ ' : ''}${esc(LAYOUT_LABEL[f.recipe.layout] ?? f.recipe.layout)}</th>`).join('');
    // a cell lights the ground of its worst row that knows where it is
    const cellMap = (f: Fitted, rows: Check[]): string => {
      const r = worstFirst(rows.filter((x) => x.st !== 'pass' && x.ev?.at))[0];
      const k = r ? this._mapKey(r.ev!.at, f.frame) : null;
      return k ? ` class="pb-cmp-map" data-pb="evMap:${k}" data-pbmap="${k}"` : '';
    };
    const ranks = rankWhy(list);
    const rank = `<tr class="pb-cmp-rk"><td>Rank</td>${ranks.map((r) => `<td class="pb-cmp-why"><b>${esc(r.place)}</b> <span class="pb-dim">${esc(r.counts)}</span><small>${esc(r.why)}</small></td>`).join('')}</tr>`;
    // what every layout was fitted against once, across the table; what only some were, under each
    const ags = list.map((f) => this._against(f));
    const common = ags[0].filter((x) => ags.every((a) => a.includes(x)));
    const own = ags.map((a) => a.filter((x) => !common.includes(x)));
    const assumed = `<tr class="pb-cmp-as"><td>Assumed</td><td class="pb-cmp-why" colspan="${list.length}"><small>${common.length ? `All: ${esc(common.join(' · '))}` : 'Each its own, below'}</small></td></tr>${own.some((o) => o.length) ? `<tr class="pb-cmp-as"><td>This layout only</td>${own.map((o) => `<td class="pb-cmp-why"><small>${o.length ? esc(o.join(' · ')) : '—'}</small></td>`).join('')}</tr>` : ''}`;
    if (this._cmpDiff && list.length > 1) return this._compareDiff(list);
    const small = SMALL_TASKS.includes(list[0].recipe.task) || list[0].recipe.task === 'crossing' || list[0].recipe.task === 'advance';
    // an ambush, patrol or recce: its own rows side by side (hover a cell for its reason)
    const smallRows = () => [...new Set(list.flatMap((f) => f.res.rows.map((r) => r.name)))].map((name) => `<tr><td>${esc(name)}</td>${list.map((f) => { const r = f.res.rows.find((x) => x.name === name); return r ? `<td title="${esc(r.reason)}"${cellMap(f, [r])}>${pillHtml(r.st, r.word)}</td>` : '<td>—</td>'; }).join('')}</tr>`).join('');
    const rows = small ? smallRows() : attack
      ? (list[0].fit.attack?.factors ?? []).map((fa) => `<tr><td>${esc(fa.label)} <span class="pb-dim">×${fa.w}</span></td>${list.map((f) => { const x = f.fit.attack?.factors.find((y) => y.key === fa.key); return x ? `<td title="${esc(x.reason)}">${fpill(x.v)}</td>` : '<td>—</td>'; }).join('')}</tr>`).join('')
      : SCORE_ROWS.map((s) => `<tr><td>${esc(s.label)} <span class="pb-dim">${W[s.key] != null ? `×${W[s.key]}` : ''}</span></td>${list.map((f) => { const hit = f.res.rows.filter((r) => s.rows.includes(r.name)); return `<td title="${esc(hit.map((r) => `${r.name}: ${r.reason}`).join('\n'))}"${cellMap(f, hit)}>${pill(scoreRowState(f.res.rows, s.rows))}</td>`; }).join('')}</tr>`).join('');
    const score = `<tr><td title="${esc(fitIndexTip(list[0].recipe.task))}"><b>Fit index</b></td>${list.map((f) => `<td><b>${f.fit.score}</b></td>`).join('')}</tr>`;
    const fw = `<tr><td>Fail · warn · not checked</td>${list.map((f) => `<td>${f.fit.fails} · ${f.fit.warns} · ${openOf(f.fit)}</td>`).join('')}</tr>`;
    const pv = `<tr><td></td>${list.map((f) => `<td class="pb-cmp-pv">${this._preview(f.res, 110)}</td>`).join('')}</tr>`;
    const use = `<tr><td></td>${list.map((f) => `<td>${this._chip(baseId(f.recipe.id) === this._recipeId && !this._auto, 'Use', `useLayout:${baseId(f.recipe.id)}`)}</td>`).join('')}</tr>`;
    return `
      <div class="pb-sum">${attack ? 'Left against right, frontal for reference' : 'Every layout fitted at the same spot'} <span class="pb-dim">(ranked: ${esc(autoRule(list[0].recipe.task))}; the fit index is not a probability; ${small ? 'hover a cell for its reason' : `weights E, PlanDoctrine.${attack ? 'attack.compareWeights; hover a cell for its reason' : 'scoreWeights'}`})</span></div>
      <div class="pb-actions">${btn('What differs', 'cmpDiff', { sm: true, title: 'Two layouts side by side: only the checks they disagree on, why one ranks above the other, and what each assumed' })}</div>
      <div class="pb-cmp"><table class="pb-t"><tr><th></th>${head}</tr>${pv}${rank}${rows}${score}${fw}${assumed}${use}</table></div>
      <div class="pb-dim pb-p">Rank: the rule that placed each layout (${esc(autoRule(list[0].recipe.task))}, and the books' ordering rules). A coloured cell lights its ground on the map; a click zooms to it.</div>
      <div class="pb-actions">${btn('Compare again', 'compareRun', { sm: true })}</div>`;
  }

  /** Compare's What differs (D2): two layouts, only the checks they disagree on, why the order, what each assumed. */
  private _compareDiff(list: Fitted[]): string {
    const n = list.length;
    let [ia, ib] = this._cmpPick;
    if (ia >= n) ia = 0;
    if (ib >= n || ib === ia) ib = ia === 0 ? 1 : 0;
    const name = (i: number) => String(LAYOUT_LABEL[list[i].recipe.layout] ?? list[i].recipe.layout);
    const ord = rankWhy(list);
    const pick = (act: string, on: number, off: number) => seg(list.map((_, i) => ({ on: i === on, label: `${ord[i].place} ${name(i)}`, data: `${act}:${i}`, ...(i === off && { title: 'Set on the other side' }) })), { sm: true });
    const A = list[ia], B = list[ib];
    const d = differs(A.res.rows, B.res.rows);
    const same = new Set([...A.res.rows, ...B.res.rows].map((r) => r.name)).size - d.length;
    const cell = (r: Check | null) => (r ? `<td title="${esc(r.reason)}">${pillHtml(r.st, r.word)}<div class="pb-cmp-r">${esc(r.reason)}</div></td>` : '<td class="pb-dim">—</td>');
    const rowsHtml = d.map((x) => {
      const at = worstFirst([x.a, x.b].filter((r): r is Check => !!r && r.st !== 'pass' && !!r.ev?.at))[0];
      const f = at === x.a ? A : B;
      const k = at ? this._mapKey(at.ev!.at, f.frame) : null;
      return `<tr${k ? ` class="pb-cmp-map" data-pb="evMap:${k}" data-pbmap="${k}"` : ''}><td>${esc(x.name)}</td>${cell(x.a)}${cell(x.b)}</tr>`;
    }).join('');
    const [iu, il] = ia < ib ? [ia, ib] : [ib, ia];
    const why = `${name(iu)} ranks above ${name(il)}. ${name(il)}: ${belowWhy(list[iu], list[il], list)}.`;
    const aa = this._against(A), ab = this._against(B);
    const sameAss = aa.join('|') === ab.join('|');
    return `
      <div class="pb-actions">${btn('Back to the table', 'cmpDiff', { sm: true })}</div>
      <div class="pb-sum">What differs</div>
      ${row('This', pick('cmpA', ia, ib))}
      ${row('With', pick('cmpB', ib, ia))}
      <div class="pb-dim pb-p">${d.length} of ${d.length + same} checks differ; the ${same} the same are hidden.</div>
      <div class="pb-cmp"><table class="pb-t pb-cmp-diff"><tr><th>Check</th><th>${esc(name(ia))}</th><th>${esc(name(ib))}</th></tr>${rowsHtml || '<tr><td colspan="3" class="pb-dim">No check differs.</td></tr>'}</table></div>
      <div class="pb-ev-against"><span class="pb-ev-k">Why the order</span><span>${esc(why)}</span></div>
      <div class="pb-ev-against"><span class="pb-ev-k">Assumed</span><span>${sameAss ? `The same for both (${esc(aa.join(' · '))}): nothing assumed decides between them.` : `${esc(name(ia))}: ${esc(aa.join(' · '))}. ${esc(name(ib))}: ${esc(ab.join(' · '))}.`}</span></div>`;
  }

  private _planChecks(): string {
    const res = this._result!;
    const fitted = (res as any).mode === 'terrain';
    const fit = this._lastFit;
    const title = `Checks ${fitted
      ? `<span class="pb-dim">fitted where it was placed${fit?.fit.pending ? ' (some ground was still loading)' : ''}</span>`
      : `<span class="pb-dim">(grey: needs ${this._terrain ? (this._lastSpot ? 'the plan fitted again where it was (a choice changed it)' : 'a placement: the Gr is read where the plan lands') : 'terrain data'}, never counted as a pass)</span>`}`;
    const refit = !fitted && this._lastSpot && this._terrain && !this._placing
      ? btn('Fit again where it was', 'refit', { sm: true, icon: 'scan', title: 'A choice changed the plan after it was fitted: fit it again at the same spot' }) : '';
    return `
      ${this._tally(res.rows, title, fitted && fit ? fit.fit.score : null)}
      <div class="pb-actions">${btn('Copy as Text', 'copy', { sm: true, icon: 'copy' })}${refit}</div>
      ${fitted && fit && fit.fit.slides.length ? `<p class="pb-p pb-dim">${fit.fit.slides.map((s) => slideWord(s)).join(', ')}.</p>` : ''}
      ${ckList(res.rows)}
      ${res.slots.length ? `<div class="pb-sum">Posns</div><ul class="pb-checks">${res.slots.map((s: SlotResult) => ckRow(s.st, s.label, whyHtml(s.checks.map((c) => `${c.name}: ${c.st === 'unchecked' ? 'not checked' : c.reason}`).join(' · ')))).join('')}</ul>` : ''}
      ${this._triggerTable()}
      ${this._attackSection()}
      ${!this._lastFit?.whatIf?.triggers.length && res.alternates.length ? `<div class="pb-sum">Triggers</div><table class="pb-t">${res.alternates.map((a) => `<tr><td>Heavy shelling on ${esc(a.ofLabel)}</td><td>${esc(a.ofLabel)} → ${esc(a.label)}</td><td>${a.min} min</td></tr>`).join('')}</table>` : ''}`;
  }

  /** A built plan from this session still on the map: the next Place replaces it (default) or adds another. */
  private _replaceRow(): string {
    const last = this._lastBuilt();
    if (!last) return '';
    return row('Last plan', seg([
      { on: this._replaceLast, label: 'Replace the last plan', data: 'replaceLast:replace', title: `${last.name} (${last.count} symbols) goes when the new one lands: one undo step` },
      { on: !this._replaceLast, label: 'Add another', data: 'replaceLast:add', title: `${last.name} stays on the map` },
    ], { sm: true, label: 'Last plan' }));
  }

  private _stepCreate(): string {
    const res = this._result!;
    const note = this._unfittedNote();
    return `
      <p class="pb-p pb-dim">Create on Map is <b>Place on Map</b>: ordinary symbols, one undo step, each tagged with its role.</p>
      ${this._replaceRow()}
      ${note && this._lastSpot && this._terrain ? `<div class="pb-actions">${btn('Fit again where it was', 'refit', { sm: true, icon: 'scan', title: 'A choice changed the plan after it was fitted: fit it again at the same spot' })}</div>` : ''}
      <div class="pb-code"><div class="pb-code-h"><span>Plan as text</span>${btn('Copy as Text', 'copy', { kind: 'ghost', sm: true, icon: 'copy' })}</div>
        <pre class="pb-text">${esc(planText(res, this._unitLine(), this._triggerText()) + (note ? `\n\n${note}` : ''))}</pre></div>`;
  }

  // ── what-if: the trigger table and the routes ────────────────────────────────────────────────────────────────
  private _triggerText(): string[] | null {
    const w = this._lastFit?.whatIf;
    const a = this._lastFit?.fit.attack;
    const sm = this._lastFit?.fit.small;
    if (sm && this._result === this._lastFit?.res) return smallLines(sm, gmaOf(this._settings.gmaDeg));
    const cx = this._lastFit?.fit.crossing;
    if (cx && this._result === this._lastFit?.res) return crossLines(cx);
    const wd = this._lastFit?.fit.withdrawal;
    if (wd && this._result === this._lastFit?.res) return wdrLines(wd);
    if (a && this._result === this._lastFit?.res) {
      const L: string[] = [];
      if (a.hSum) {
        for (const st of a.hSum.steps) L.push(`  ${hRelText(st.at).padEnd(10)} ${st.label}${st.distM ? `, ${st.distM} m` : ''}, ${st.min} min`);
        L.push(`  Fire lifts (IC s66 para 7 e (1) pp 304-305): ${a.hSum.lifts.map((l) => `${l.label} ${l.rM} m ${hRelText(l.at)}`).join(', ')}`);
        const p2 = a.hSum.phase2;
        if (p2) L.push(`  Phase 2: Obj 1 taken ${hRelText(p2.obj1At)}, H2 ${hRelText(p2.h2At)} (${p2.gapMin} min after), fire lifts on Obj 2 ${p2.lifts.map((l) => `${l.label} ${l.rM} m ${hRelText(l.at)}`).join(', ')}, on Obj 2 ${hRelText(p2.obj2At)}`);
        const p3 = a.hSum.phase3;
        if (p3) L.push(`  Phase 3: Obj 2 taken ${hRelText(p3.obj1At)}, H3 ${hRelText(p3.h2At)} (${p3.gapMin} min after), fire lifts on Obj 3 ${p3.lifts.map((l) => `${l.label} ${l.rM} m ${hRelText(l.at)}`).join(', ')}, on Obj 3 ${hRelText(p3.obj2At)}`);
      }
      if (a.night) L.push(`  Night legs: bearings grid (${a.night.grid})`);
      if (a.night) for (const l of a.night.legs) L.push(`  Night leg ${l.i}: ${brgText(l.gridDeg, gmaOf(this._settings.gmaDeg))}, ${l.distM} m, ${l.paces} paces, ${l.min} min`);
      if (a.choke) L.push(`  En MSR choke: ${a.choke.kind} (${a.choke.label}) behind the Obj`);
      for (const f of a.factors) L.push(`  ${f.label}: ${Math.round(f.v * 100)} (x${f.w}) ${f.reason}`);
      return L;
    }
    return w && w.triggers.length && this._result === this._lastFit?.res ? triggerLines(w) : null;
  }

  /** The attack's own reading in the Check step: the H-hour sum, the fire lifts, the night march, the factors. */
  private _attackSection(): string {
    const f = this._lastFit, a = f?.fit.attack;
    const sm = f?.fit.small;
    const cr = f?.fit.crossing;
    const wd = f?.fit.withdrawal;
    if (f && wd && this._result === f.res) {
      return `<div class="pb-sum">Programme from last light <span class="pb-dim">(IBB s75 para 11 pp 379-380, a guide; Bde lays down the denial, no-move-before and clear-line times)</span></div><table class="pb-t">${wd.times.map((t) => `<tr><td>${t.atMin < 0 ? `L-${Math.abs(t.atMin)}` : `L+${t.atMin}`} min</td><td>${esc(t.label)}</td></tr>`).join('')}</table>${wd.routes.length ? `<div class="pb-sum">Routes back</div><table class="pb-t">${wd.routes.map((r) => `<tr><td>${esc(r.label)}</td><td>${fmtM(r.lengthM)}</td><td>${r.min} min by night</td><td class="pb-dim">${r.seenPct !== null ? `${r.seenPct} % in the En view` : ''}</td></tr>`).join('')}</table>` : ''}`;
    }
    if (f && cr && this._result === f.res) {
      return `<div class="pb-sum">Timeline <span class="pb-dim">(IBB Annex Q ${esc(this._light === 'day' ? 'day' : this._light === 'moon' ? 'moonlight' : 'dark night')} column; engineers start at H)</span></div><table class="pb-t">${cr.times.map((t) => `<tr><td>${esc(hClock(t.atMin))}</td><td>${esc(t.label)}</td></tr>`).join('')}</table>${cr.bridges.length ? `<div class="pb-sum">Bridge site</div><table class="pb-t">${cr.bridges.map((b) => `<tr><td class="pb-why">${esc(b.why)}${b.movedM >= 100 ? ` <span class="pb-dim">(moved ${fmtM(b.movedM)})</span>` : ''}</td></tr>`).join('')}</table>` : ''}`;
    }
    if (f && sm && this._result === f.res) {
      // a patrol's route card, an ambush's site, the recce's OPs
      if (sm.task === 'patrol' && sm.legs?.length) return `<div class="pb-sum">Route card <span class="pb-dim">(${this._brgNote(sm.grid)}; 120 paces a 100 m; legs end on a feature where one is near)</span></div><table class="pb-t">${sm.legs.map((l) => `<tr><td>${l.way} ${l.i}</td><td>${this._brgCell(l.gridDeg)}</td><td>${fmtM(l.distM)}</td><td>${l.paces} paces</td><td>${l.minDay} / ${l.minNight} min</td><td class="pb-dim">${esc(l.feature ?? '')}</td></tr>`).join('')}</table><div class="pb-dim">min by day / by night</div>${this._nightChartHtml(sm.night)}`;
      if (sm.task === 'recce' && sm.ops?.length) return `<div class="pb-sum">${sm.screen ? 'Posts' : 'OPs'}</div><table class="pb-t">${sm.ops.map((o) => `<tr><td>${esc(o.label)}</td><td>sees ${o.seenPct} %</td><td>${o.riseM === 0 ? 'level with' : o.riseM > 0 ? `${o.riseM} m above` : `${-o.riseM} m below`} ${sm.screen ? 'the ground in front' : 'the NAI'}</td><td>${o.cover ? 'in cover' : 'in the open'}</td></tr>`).join('')}</table>`;
      return '';
    }
    if (!f || !a || this._result !== f.res) return '';
    const h = a.hSum;
    const steps = h ? `<div class="pb-sum">H-hour sum <span class="pb-dim">(H = crossing the SL${h.night ? '; night rates' : ''})</span></div><table class="pb-t">${h.steps.map((s) => `<tr><td>${esc(hRelText(s.at))}</td><td>${esc(s.label)}</td><td>${s.distM ? fmtM(s.distM) : ''}</td><td>${s.min} min</td></tr>`).join('')}${[...h.lifts.map((l) => ({ ...l, tag: '' })), ...(h.phase2?.lifts ?? []).map((l) => ({ ...l, tag: 'Obj 2: ' }))].sort((x, y) => x.at - y.at).map((l) => `<tr><td>${esc(hRelText(l.at))}</td><td>Fire lifts: ${esc(l.tag + l.label)}</td><td>${l.rM} m</td><td class="pb-dim">IC s66</td></tr>`).join('')}</table>${h.phase2 ? `<div class="pb-dim">Phase 2: H2 ${esc(hRelText(h.phase2.h2At))}, ${h.phase2.gapMin} min after Obj 1 falls (IBB p176 c: at once)</div>` : ''}${h.phase3 ? `<div class="pb-dim">Phase 3: H3 ${esc(hRelText(h.phase3.h2At))}, ${h.phase3.gapMin} min after Obj 2 falls; on Obj 3 ${esc(hRelText(h.phase3.obj2At))}</div>` : ''}` : '';
    const night = a.night ? `<div class="pb-sum">Night march, Assy Area to the FUP <span class="pb-dim">(Night March chart; ${this._brgNote(a.night.grid)}, 120 paces a 100 m)</span></div><table class="pb-t">${a.night.legs.map((l) => `<tr><td>Leg ${l.i}</td><td>${this._brgCell(l.gridDeg)}</td><td>${fmtM(l.distM)}</td><td>${l.paces} paces</td><td>${l.min} min</td><td class="pb-dim">${esc(l.sight === 'none' ? '' : l.sight + ' sights')}</td></tr>`).join('')}</table>` : '';
    const fac = `<div class="pb-sum">Weighed factors <span class="pb-dim">(score ${f.fit.score}; Compare sets left against right)</span></div><table class="pb-t">${a.factors.map((x) => `<tr><td>${esc(x.label)} <span class="pb-dim">×${x.w}</span></td><td><span class="pb-pill pb-${x.v >= 0.75 ? 'pass' : x.v >= 0.4 ? 'warn' : 'fail'}">${Math.round(x.v * 100)}</span></td><td class="pb-why">${esc(x.reason)}</td></tr>`).join('')}</table>`;
    return steps + night + fac;
  }

  private _triggerTable(): string {
    const f = this._lastFit, w = f?.whatIf;
    if (!f || !w || !w.triggers.length || this._result !== f.res) return '';
    const route = (t: (typeof w.triggers)[number]) => {
      const r = t.route;
      if (!r) return '—';
      if (r.blocked) return 'no route on foot';
      return `${fmtM(r.lengthM)}${r.detour ? ' round NO-GO' : ''}${r.coveredPct !== null ? ` · ${r.coveredPct} % hidden` : ''}${r.slowPct ? ` · ${r.slowPct} % SLOW-GO` : ''}`;
    };
    return `
      <div class="pb-sum">Trigger table <span class="pb-dim">(${w.timeline?.length ? 'each Own move is ordered at one event of the En attack and done by another' : `Own move on foot against the En ${w.mover}${w.enemyToFdlMin !== null ? `: ${w.enemyToFdlMin} min to Own FDL on the main approach` : ''}`}, from ${esc(enemyStartWords(w))}${w.enemyStartAssumed ? ': mark where the En is in step 2 for real times' : ''})</span></div>
      ${(w.timeline ?? []).map((tl) => `<div class="pb-dim pb-enline">The En attack on ${esc(tl.apch)}${tl.main ? ' (main)' : ''}: ${esc(timelineWords(w, tl))}</div>`).join('')}
      <ul class="pb-checks">${w.triggers.map((t) => ckRow(t.st, t.trigger,
        `<div class="pb-det-head">${esc(t.who)} → ${esc(t.to)} · ${t.orderedAt && t.dueBy ? `move ${t.min ?? '—'} min; it has ${moveHas(t) ?? '—'} min, ${t.orderedAt.ev} → ${t.dueBy.ev}` : `own ${t.min ?? '—'} min, the En's ${t.enemyMin ?? '—'} min`}</div>`
        + whyHtml(`${route(t)}. ${t.reason}${t.coveredBy ? `. Covered by ${t.coveredBy}` : ''}`))).join('')}</ul>
      <div class="pb-actions">${btn(this._routesShown ? 'Hide the routes' : 'Show the routes on the map', 'routes', { sm: true })}${btn(this._labels ? 'Hide the labels' : 'Show the labels', 'labels', { sm: true })}</div>`;
  }

  /**
   * Each trigger's route as a dashed line (red when no route on foot), with its time when `minutes` (the Check step's
   * Show the routes); while placing a late move's chip at its route's end carries its minutes, a move in time none.
   */
  private _routeGraphics(f: Fitted, minutes = true): Graphic[] {
    const gs: Graphic[] = [];
    for (const t of f.whatIf?.triggers ?? []) {
      const r = t.route;
      if (!r || r.pts.length < 2) continue;
      const path = r.pts.map((p) => { const w = toWorld(f.frame, p); return [w.x, w.y]; });
      gs.push(new Graphic({ geometry: new Polyline({ paths: [path], spatialReference: MERC }), symbol: new SimpleLineSymbol({ color: r.blocked ? [229, 72, 77, 0.9] : [142, 193, 234, 0.95], width: 2, style: 'short-dash' }), attributes: { kind: 'route' } }));
      if (!minutes) continue;
      const m = path[Math.floor(path.length / 2)] ?? path[0];
      const mid = path.length === 2 ? [(path[0][0] + path[1][0]) / 2, (path[0][1] + path[1][1]) / 2] : m;
      gs.push(new Graphic({ geometry: new Point({ x: mid[0], y: mid[1], spatialReference: MERC }), symbol: new TextSymbol({ text: r.blocked ? 'no route' : `${t.min} min`, color: RGB[t.st], haloColor: [20, 24, 29], haloSize: 1.5, font: { size: 9, weight: 'bold' } }), attributes: { kind: 'route' } }));
    }
    return gs;
  }

  private _toggleRoutes(): void {
    this._routesShown = !this._routesShown;
    const layer = this._layerOn();
    if (!layer) return;
    layer.graphics.removeMany(layer.graphics.filter((g) => g.attributes?.kind === 'route').toArray());
    if (this._routesShown && this._lastFit) layer.addMany(this._routeGraphics(this._lastFit));
  }

  /** The plan from above, front up (as the recipe draws it, before it is aimed), centred on a 500 m grid. */
  private _preview(res: SolveResult, W = 300): string {
    const pts = res.items.flatMap((i) => i.pts);
    if (!pts.length) return '';
    const pad = 150;
    const x0 = Math.min(...pts.map((p) => p.x)) - pad, x1 = Math.max(...pts.map((p) => p.x)) + pad;
    const y0 = Math.min(...pts.map((p) => p.y)) - pad, y1 = Math.max(...pts.map((p) => p.y)) + pad;
    const H = Math.max(W * 0.4, Math.min(W * 0.87, (W * (y1 - y0)) / (x1 - x0)));
    const k = Math.min(W / (x1 - x0), H / (y1 - y0));
    // centred in the frame: k fits the longer side, the other gets the space left over split on both sides
    const ox = (W - (x1 - x0) * k) / 2, oy = (H - (y1 - y0) * k) / 2;
    const X = (x: number) => ((x - x0) * k + ox).toFixed(1), Y = (y: number) => (H - (y - y0) * k - oy).toFixed(1);
    const g = 500 * k, gid = `pbGrid${++previewSeq}`;
    const grid = g >= 6 ? `<defs><pattern id="${gid}" width="${g.toFixed(2)}" height="${g.toFixed(2)}" patternUnits="userSpaceOnUse"><path class="pb-pv-grid" d="M${g.toFixed(2)} 0H0V${g.toFixed(2)}"/></pattern></defs><rect width="${W}" height="${H.toFixed(1)}" fill="url(#${gid})"/>` : '';
    const shapes = res.items.map((i) => {
      // points are dots; every line and area is an outline (an Obj or minefield is never drawn filled)
      const cls = i.planned ? 'pb-pv-alt' : i.key === '25151200' ? 'pb-pv-posn' : i.geo === 'Point' || i.geo === 'FPoint' ? 'pb-pv-pt' : 'pb-pv-line';
      if (i.geo === 'Point' || i.geo === 'FPoint') return `<circle class="${cls}" cx="${X(i.pts[0].x)}" cy="${Y(i.pts[0].y)}" r="${i.geo === 'FPoint' ? 3.2 : 2.2}"/>`;
      const d = i.pts.map((p, n) => `${n ? 'L' : 'M'}${X(p.x)} ${Y(p.y)}`).join(' ') + (i.geo === 'Area' && i.key !== '25151200' && !i.planned ? ' Z' : '');
      return `<path class="${cls}" d="${d}"/>`;
    }).join('');
    const sc = 1000 * k;
    return `<svg class="pb-preview" viewBox="0 0 ${W} ${H}" role="img" aria-label="The plan from above, front up">${grid}${shapes}
      <line class="pb-pv-scale" x1="8" y1="${H - 8}" x2="${(8 + sc).toFixed(1)}" y2="${H - 8}"/><text x="${(10 + sc).toFixed(1)}" y="${H - 5}" class="pb-pv-txt">1 km</text>
      <text x="${W - 6}" y="12" text-anchor="end" class="pb-pv-txt">${({ attack: 'Obj ↑', ambush: 'En comes ↑', patrol: 'Obj ↑', recce: 'NAI ↑', crossing: 'Far bank ↑' } as Record<string, string>)[res.recipe.task] ?? 'Front ↑'}</text></svg>`;
  }
}

export default PlanBuildTab;
