import Graphic from '@arcgis/core/Graphic';
import SimpleMarkerSymbol from '@arcgis/core/symbols/SimpleMarkerSymbol';
import SimpleLineSymbol from '@arcgis/core/symbols/SimpleLineSymbol';
import SimpleFillSymbol from '@arcgis/core/symbols/SimpleFillSymbol';
import PictureMarkerSymbol from '@arcgis/core/symbols/PictureMarkerSymbol';
import PointSymbol3D from '@arcgis/core/symbols/PointSymbol3D';
import IconSymbol3DLayer from '@arcgis/core/symbols/IconSymbol3DLayer';
import Color from '@arcgis/core/Color';
import View from '@arcgis/core/views/View';
import MapView from '@arcgis/core/views/MapView';
import SceneView from '@arcgis/core/views/SceneView';
import SketchViewModel from '@arcgis/core/widgets/Sketch/SketchViewModel';
import * as reactiveUtils from '@arcgis/core/core/reactiveUtils';
import GraphicsLayer from '@arcgis/core/layers/GraphicsLayer';
import Point from '@arcgis/core/geometry/Point';
import Polyline from '@arcgis/core/geometry/Polyline';
import Polygon from '@arcgis/core/geometry/Polygon';
import SpatialReference from '@arcgis/core/geometry/SpatialReference';
import * as webMercatorUtils from '@arcgis/core/geometry/support/webMercatorUtils';
import * as projectOperator from '@arcgis/core/geometry/operators/projectOperator';
import { loadGeometryOps } from '../Support/GeometryOps';

//import  from "esri/core/reactiveUtils";

import GraphicsLayerManager, {
  LAYER_NAMES,
  LEGACY_MIL_SYMBOLS_LAYER_ID,
  SYMBOL_LAYER_IDS,
} from '../Managers/GraphicsLayerManager';
/*
import ms from '../ThirdParty/MilSymbols/UEITypes.js';
import type { SymbolOptions } from '../ThirdParty/MilSymbols/UEITypes.ts';
*/

// Import milsymbol types for the global MS object
import '../ThirdParty/MilSymbols/milsymbol.d.ts';
import { ParsedSIDC } from '../SIDC/SIDC';
import ContextMenuManager, {
  ContextMenuItem,
  MenuItemEvent,
} from '../Managers/ContextMenuManager';
import { menuIcon } from '../Managers/MenuIcons';

import symbolData from '../Data/Symbols.json';
import settingsData from '../Data/Settings.json';
import Amplifier from '../Support/Amplifier.ts';
import SIDC from '../Support/SIDC.ts';
import DrawEssentials from '../Support/DrawEssentials.ts';
import {
  getMinefieldTextureMetadata,
  syncMinefieldTextureGraphic,
  syncMinefieldTextureGraphicsForLayer,
  removeMinefieldTextureForGraphic,
} from '../Support/MinefieldTextureFill3D.ts';
import Mapper from '../Engines/Mapper.ts';
import AnnotationEngine from './AnnotationEngine.ts';
import EditEngine from './EditEngine.ts';
import SelectionEngine from './SelectionEngine.ts';
import SelectionActionPanel from './SelectionActionPanel.ts';
// MeasurementEngine is loaded dynamically based on Settings.json features.measurementEngine
import type MeasurementEngine from './MeasurementEngine.ts';
// DeploymentBuilderEngine is loaded dynamically based on Settings.json features.deploymentBuilder
import type DeploymentBuilderEngine from './DeploymentBuilder/DeploymentBuilderEngine.ts';
// BriefingEngine is loaded dynamically based on Settings.json features.briefing
import type BriefingEngine from './Briefing/BriefingEngine.ts';
// ScreenAnchorEngine is loaded dynamically based on Settings.json features.screenAnchor
import type ScreenAnchorEngine from './ScreenAnchorEngine.ts';
import type CollabEngine from './Collab/CollabEngine.ts';
import ProximityEngine from './ProximityEngine.ts';
import DrawingCueEngine from './DrawingCueEngine.ts';
import MGRSEngine from './MGRSEngine.ts';
import VisualizationEngine from './Visualization/VisualizationEngine.ts';
import SectorDrawTool from './Visualization/SectorDrawTool.ts';
import SectorPanel from './Visualization/SectorPanel.ts';
import RouteProfileEngine from './RouteProfileEngine.ts';
import IntervisibilityEngine from './Analysis/Intervisibility/IntervisibilityEngine.ts';
import EngineLogger from '../Support/EngineLogger';
import { setSetting } from '../Support/SettingsBus';
import Utils from '../Support/utils.ts';
import { symbolTitle, type SymbolTitle } from '../Support/SymbolTitle.ts';
import type { DrawingCueOptions } from './DrawingCueEngine.ts';
import type { MGRSEngineOptions } from './MGRSEngine.ts';
import type { VisualizationOptions } from './Visualization/VisualizationEngine.ts';
import WeaponEffectEngine from './Analysis/WeaponEffectEngine';
import LOSEngine from './Analysis/LOSEngine';
import TrajectoryEngine from './Analysis/TrajectoryEngine';
import KeyTerrainIdentificationEngine from './Analysis/KeyTerrain/KeyTerrainIdentificationEngine';
import PosDefScorerEngine from './Analysis/PositionDefesibilityScorer/PosDefScorerEngine';
import OpRankerEngine from './Analysis/OpRanker/OpRankerEngine';
import LocalPeaksEngine from './Analysis/Peaks/LocalPeaksEngine';
import OcokaEngine from './OCOKA/Ocoka';
import MissionPlannerEngine from './MissionPlanner/MissionPlannerEngine';
import LandingZoneEngine from './Analysis/LandingZone/LandingZoneEngine';
import AirspaceEngine from './Analysis/Airspace/AirspaceEngine';
import DeadGroundMapper from './Analysis/DeadGroundMapper';
import BufferEngine from './Analysis/BufferEngine';
import CorridorEngine from './Analysis/CorridorEngine';
import FlightEngine from './Analysis/FlightEngine';
import { EffectEngine } from './Analysis/EffectEngine';
import Plan from './ImportExport/Plan.ts';
import SerializationEngine from './ImportExport/SerializationEngine';
import ThemeManager from '../Managers/ThemeManager';
import DeclutterEngine from './Declutter/DeclutterEngine';
import ClusterEngine from './Declutter/ClusterEngine';
import LabelPlacer from './Declutter/LabelPlacer';
import MarkerDisperser from './Declutter/MarkerDisperser';
import LadderEngine from './Declutter/LadderEngine';
import MorphixEngine, {
  MorphixEditedState,
  MorphixSymbolPatch,
  MorphixSymbolSnapshot,
} from './Morphix/MorphixEngine';
import ClipboardEngine from './ClipboardEngine';
import UndoRedoManager from './UndoRedoManager';
import AnalysisEngineRegistry from './AnalysisEngineRegistry';
import RoadNetworkEngine from './Analysis/RoadNetworkEngine';
import TrafficabilityEngine from './Analysis/TrafficabilityEngine';
import SymbolMetadataService from './SymbolMetadataService';
import KeyboardShortcutManager from './KeyboardShortcutManager';
import StylusDrawController from './Stylus/StylusDrawController';
// The engines behind the off-by-default features are imported for their types only: their code is fetched when the
// feature is turned on (LAZY_ENGINES below). Their settings widgets stay static: they are small and self-register.
import type GroundGuide from './GroundGuide/GroundGuide';
import { GroundGuideKeyNotice, type KeyNoticeContent, type KeyNoticeKey } from './GroundGuide/GroundGuideKeyNotice';
import type { GroundGuideItgCandidate } from './GroundGuide/GroundGuideTypes';
import type MovementGuide from './MovementGuide/MovementGuide';
import './MovementGuideSettingsWidget';
import type PlatoonGuide from './PlatoonGuide/PlatoonGuide';
import './PlatoonGuideSettingsWidget';
import type NightMarch from './NightMarch/NightMarch';
import './NightMarchSettingsWidget';
import type MovePlanner from './MovePlanner/MovePlanner';
import './MovePlannerSettingsWidget';
import type GunDeployment from './GunDeployment/GunDeployment';
import './GunDeploymentSettingsWidget';
import type AdminArea from './AdminArea/AdminArea';
import './AdminAreaSettingsWidget';
import type AoiCheck from './AoiCheck/AoiCheck';
import './AoiCheckSettingsWidget';
import type CrossSection from './CrossSection/CrossSection';
import './CrossSectionSettingsWidget';
import type Compare from './Compare/Compare';
import './CompareSettingsWidget';
import type GroundAppreciation from './GroundAppreciation/GroundAppreciation';
import './GroundAppreciationSettingsWidget';
import type Wargame from './Wargame/Wargame';
import './WargameSettingsWidget';
import './PlanBuilderSettingsWidget';
import CommandPalette from '../Support/CommandPalette';
// Each widget self-registers with the Ctrl+K palette + ⚙ Settings menu when
// imported. One side-effect import per engine keeps the wiring discoverable.
import './MeasurementSettingsWidget';
import './AppearanceSettingsWidget';
import './DrawStyleSettingsWidget';
import './TextStyleSettingsWidget';
import './CoreFeaturesSettingsWidget';
import './ProximitySettingsWidget';
import './DrawingCuesSettingsWidget';
import './DeclutterSettingsWidget';
import './MGRSSettingsWidget';
import './VisualizationSettingsWidget';
import './AnalysisSettingsWidget';
import './StylusSettingsWidget';
import './LandingZoneCommands';
import './AirspaceCommands';
import './Planning/CombatPowerCommand';
import './BriefingSettingsWidget';
import './ScreenAnchorSettingsWidget';
import './PptxExportCommands';
import './ExportToolsSettingsWidget';
import './Briefing/ChartCommands';
import './Collab/CollabSettingsWidget';
import './GroundGuideSettingsWidget';

/**
 * The engines behind the off-by-default features, fetched only when the feature is turned on (at boot from
 * Settings.json, or later from its toggle or setting). A host that leaves them off neither downloads nor parses them:
 * 138 of the 483 modules and 4.6 of the 12.4 MB of source loaded at startup (measured 22 Nov 2026). The keys are the
 * `features.*` names and the SymbolEngine getters; `whenReady(name)` waits for one after it is turned on.
 */
const LAZY_ENGINES = {
  groundGuide: () => import('./GroundGuide/GroundGuide'),
  movementGuide: () => import('./MovementGuide/MovementGuide'),
  platoonGuide: () => import('./PlatoonGuide/PlatoonGuide'),
  nightMarch: () => import('./NightMarch/NightMarch'),
  movePlanner: () => import('./MovePlanner/MovePlanner'),
  gunDeployment: () => import('./GunDeployment/GunDeployment'),
  adminArea: () => import('./AdminArea/AdminArea'),
  aoiCheck: () => import('./AoiCheck/AoiCheck'),
  crossSection: () => import('./CrossSection/CrossSection'),
  compare: () => import('./Compare/Compare'),
  groundAppreciation: () => import('./GroundAppreciation/GroundAppreciation'),
  wargame: () => import('./Wargame/Wargame'),
};
export type LazyEngineName = keyof typeof LAZY_ENGINES;
type LazyEngineClass<K extends LazyEngineName> = Awaited<ReturnType<(typeof LAZY_ENGINES)[K]>>['default'];
export type LazyEngine<K extends LazyEngineName> = InstanceType<LazyEngineClass<K>>;
/** The engine classes fetched so far; a module is fetched once, whatever the number of SymbolEngines. */
const lazyClasses: { [K in LazyEngineName]?: LazyEngineClass<K> } = {};
const isLazyEngineName = (name: string): name is LazyEngineName => Object.prototype.hasOwnProperty.call(LAZY_ENGINES, name);

interface Evented {
  on(type: string, listener: Function): { remove(): void };
  emit(type: string, event: any): boolean;
}

interface SymbolOptions {
  sidc?: string;
  size?: number;
  quantity?: string;
  staffComments?: string;
  additionalInformation?: string;
  type?: string;
  dtg?: string;
  location?: string;
  outlineColor?: string;
  outlineWidth?: number;
  [key: string]: any;
}

// Interfaces for data loaded from JSON
interface SymbolDefinition {
  Class: string;
  Name: string;
  Offset: { x: number; y: number };
  Fill: boolean;
  SymGeoType: 'Point' | 'FPoint' | 'Polyline' | 'Polygon';
}

interface SymbolData {
  [key: string]: SymbolDefinition;
}

interface UndoEntry {
  label: string;
  undo: () => void;
  redo: () => void;
}

class SymbolEngine implements Evented {
  private _layerManager: GraphicsLayerManager;
  private _contextMenuManager: ContextMenuManager;
  private _getView: () => MapView | SceneView;
  private _editEngine: EditEngine;
  private _measurementEngine?: MeasurementEngine;
  private _proximityEngine: ProximityEngine | null = null;
  private _groundGuide: GroundGuide | null = null;
  /** Safety of the move (routes, lanes, cordons); null until `features.movementGuide` is on. */
  private _movementGuide: MovementGuide | null = null;
  /** The Ground card at a point for Team to Coy (and the patrol route card); null until `features.platoonGuide` is on. */
  private _platoonGuide: PlatoonGuide | null = null;
  /** The night march chart (route SP to FUP, FUP layout, timings); null until `features.nightMarch` is on. */
  private _nightMarch: NightMarch | null = null;
  /** The Move Planner (Rd Mov, Mov & Assy, DI Mov, Rly Mov, En Mov); null until `features.movePlanner` is on. */
  private _movePlanner: MovePlanner | null = null;
  /** Gun Deployment (gun areas with crest clearance); null until `features.gunDeployment` is on. */
  private _gunDeployment: GunDeployment | null = null;
  /** Admin Area (B Ech, BAA, DAA, RP, AP, ADS sites); null until `features.adminArea` is on. */
  private _adminArea: AdminArea | null = null;
  /** AOI Check (terrain data cover over an area); null until `features.aoiCheck` is on. */
  private _aoiCheck: AoiCheck | null = null;
  /** X-Section (terrain cross-section of a line); null until `features.crossSection` is on. */
  private _crossSection: CrossSection | null = null;
  /** Compare (corridors / positions side by side); null until `features.compare` is on. */
  private _compare: Compare | null = null;
  /** Aprc (the appreciation drafted from the map, with Word / PDF / slides); null until `features.groundAppreciation` is on. */
  private _groundAppreciation: GroundAppreciation | null = null;
  /** An appreciation that came with a plan file while Aprc was off: handed over when it is turned on, kept on a save. */
  private _aprcPending: unknown = null;
  /** Lazy engines turned on whose code is still being fetched (init runs once it is here, if still wanted). */
  private _lazyWanted = new Set<LazyEngineName>();
  private _lazyLoading = new Set<LazyEngineName>();
  /** `whenReady()` callers waiting for an engine to be created. */
  private _lazyWaiters: { [K in LazyEngineName]?: Array<(engine: LazyEngine<K>) => void> } = {};
  private _destroyed = false;
  private _aprcPlanExtra: (() => void) | null = null;
  /** The Wargame board (forecasts from GeoCore's wargame service); null until `features.wargame` is on. */
  private _wargame: Wargame | null = null;
  /** Wargame run ids that came with a plan file while the board was off: handed over when it is turned on. */
  private _wargamePending: unknown = null;
  private _wargamePlanExtra: (() => void) | null = null;
  private _drawingCueEngine: DrawingCueEngine | null = null;
  private _mgrsEngine: MGRSEngine | null = null;
  private _visualizationEngine: VisualizationEngine | null = null;
  private _sectorDrawTool: SectorDrawTool | null = null;
  private _sectorPanel: SectorPanel | null = null;
  private _routeProfileEngine: RouteProfileEngine = new RouteProfileEngine(() => this.view);
  private _intervisibilityEngine: IntervisibilityEngine = new IntervisibilityEngine(() => this.view);
  /** Optional adapter for the external pgRouting road-network service (intermittent). */
  private _roadNetworkEngine: RoadNetworkEngine | null = null;
  /** Trafficability / trafficability / route-planning widget over the road network. */
  private _trafficabilityEngine: TrafficabilityEngine | null = null;
  /** Owns construction/destruction/view-attach for the 14 analysis engines. */
  private _analysisRegistry!: AnalysisEngineRegistry;
  private _deploymentBuilderEngine: DeploymentBuilderEngine | null = null;
  private _briefingEngine: BriefingEngine | null = null;
  private _screenAnchorEngine: ScreenAnchorEngine | null = null;
  private _collabEngine?: CollabEngine;
  private _declutterEngine: DeclutterEngine | null = null;
  private _clusterEngine: ClusterEngine | null = null;
  private _labelPlacer: LabelPlacer | null = null;
  private _markerDisperser: MarkerDisperser | null = null;
  private _ladderEngine: LadderEngine | null = null;
  private _morphixEngine: MorphixEngine;
  public readonly serializationEngine = SerializationEngine.getInstance();
  private currentSymbol: any | undefined;
  private sidc: any | undefined;
  private amplifier: Amplifier | undefined;
  private _registeredSymbols: Set<any> = new Set();
  private eventListeners: Map<string, Function[]> = new Map();
  // Document-level draw listeners owned by setupGlobalEventListener(); kept so
  // the setup is idempotent and removeGlobalEventListener() can detach them.
  private _globalDocHandlers: Array<[string, EventListener]> = [];
  private labelOptions: any = {};
  private mapper: any;
  private isDrawing = false;
  private _creationMode: 'single' | 'continuous' = 'single';
  private _lastDrawEssentials: DrawEssentials | null = null;
  private _lastAmplifier: Amplifier | null = null;
  private _continuousTimeoutId: ReturnType<typeof setTimeout> | null = null;
  // True while a freehand interactive draw is armed but hasn't placed its first
  // point yet. In that window a live drawStyle change (fill / colour / width)
  // re-arms the draw so the new style is baked in — the freehand style is
  // otherwise snapshotted at pick time and a later colour change is discarded.
  // Cleared once the user starts drawing (first onDrawProgress), on completion
  // (drawSymEnd), and on abandon (_cancelActiveDraw).
  private _freehandDrawArmed = false;
  // Debounces the drawStyle-driven re-arm so a colour-picker / opacity-slider
  // drag (which fires many `input` events) coalesces into a single re-arm.
  private _drawStyleRearmTimeoutId: ReturnType<typeof setTimeout> | null = null;
  private _suppressDrawLifecycleCount = 0;
  private _suppressNextAddUndoCount = 0;
  /** While > 0, applyMorphixEdit() re-renders without pushing an undo entry — used by settings-driven bulk re-renders (e.g. global force-symbol resize). */
  private _suppressEditUndoCount = 0;
  private _lastCreatedGraphic: Graphic | null = null;

  // Symbol instance for the in-flight INTERACTIVE draw (set in initialize() when
  // !isPassive). Every symbol class registers click/double-click/pointer-move in
  // its init() and only self-removes them on a COMPLETED draw, so an abandoned
  // draw (re-pick / Escape / view switch) would leak those listeners + the
  // instance. We deactivate() this on each of those paths.
  private _activeDrawSymbol: any | null = null;

  // Snapshot of the SIDC/amplifier that belongs to the in-progress draw session.
  // Set when initialize() starts a new draw; read by drawSymEnd() so a rapid
  // second initialize() (continuous mode / user re-pick) cannot clobber the
  // finishing graphic's identity.
  private _activeSIDC: any | null = null;
  private _activeAmplifier: Amplifier | null = null;

  // Undo/Redo state owned by UndoRedoManager (delegated to via public facade)
  private _undoRedoManager!: UndoRedoManager;

  // Copy/Paste state owned by ClipboardEngine (delegated to via public facade)
  private _clipboardEngine!: ClipboardEngine;

  // ID to assign to the next graphic created via initialize() (used when loading)
  private _pendingAttrs: { symbolId?: string } | null = null;

  // Multi-select
  private _selectionEngine!: SelectionEngine;

  // Contextual on-map toolbar for the current selection
  private _selectionActionPanel?: SelectionActionPanel;

  // Central stylus/pen drawing controller (freehand stroke + tap-to-place).
  // Engaged for line/area symbols when pen/touch is detected (mode 'auto') or
  // forced via settings ('on'); bypasses each symbol's mouse-centric handlers.
  private _stylusController!: StylusDrawController;

  constructor(viewProvider: () => MapView | SceneView) {
    this._getView = viewProvider;
    // Pre-load the general projection operator (fire-and-forget) so reProject can
    // synchronously project arbitrary (non-WebMercator) spatial references when a
    // scenario is later loaded. Surfaced lazily in reProject if not yet ready.
    projectOperator.load().catch(() => {
      /* readiness is checked via projectOperator.isLoaded() in reProject */
    });
    // Same for the geodetic operators behind GeometryOps (buffers, lengths,
    // areas); until they are ready GeometryOps answers from its fallback.
    loadGeometryOps().catch(() => { /* GeometryOps retries on next use */ });
    this._layerManager = GraphicsLayerManager.getInstance(this.view);
    this._layerManager.initializeLayers();
    this._editEngine = new EditEngine(viewProvider, this._layerManager);
    this._wireGroundGuideRecheck();
    this._stylusController = new StylusDrawController({
      getView: () => this.view,
      getLayerManager: () => this._layerManager,
      getSettings: () => settingsData,
      finishNativeDraw: (screen) => this._finishActiveDraw(screen),
      cancelNativeDraw: () => this._cancelActiveDraw(),
    });
    this._undoRedoManager = new UndoRedoManager({
      layerManager: this._layerManager,
      editEngine: this._editEngine,
      getLabelOptions: () => this.labelOptions,
    });
    this._clipboardEngine = new ClipboardEngine({
      getView: () => this.view,
      layerManager: this._layerManager,
      getSelectionEngine: () => this._selectionEngine,
      pushUndo: (entry) => this._undoRedoManager.push(entry),
      closeActiveWorkflow: () => this._closeActiveWorkflow(),
      emitEvent: (name, data) => this.emitEvent(name, data),
      getLabelOptions: () => this.labelOptions,
    });
    this._selectionEngine = new SelectionEngine(
      viewProvider,
      this._layerManager,
    );
    this._selectionEngine.activate([...SYMBOL_LAYER_IDS]);
    this._selectionEngine.setCloneDragCallbacks({
      buildClones: (sources) => this._clipboardEngine.buildClones(sources),
      pushUndo: (entry) => this._pushUndo(entry),
      closeActiveWorkflow: () => this._closeActiveWorkflow(),
    });
    this._selectionEngine.setAnnotationRefreshCallback((graphic: Graphic) => {
      const de = graphic.attributes?.drawEssentials;
      const id = graphic.attributes?.id;
      if (!de?.AMPLIFIER || !id) return;
      const annotationLayer = this._layerManager.getOrCreateLayer(
        LAYER_NAMES.ANNOTATION_LAYER,
      );
      AnnotationEngine.deAnnotate(annotationLayer, id);
      AnnotationEngine.annotate(
        annotationLayer,
        graphic.geometry,
        de.AMPLIFIER,
        de,
        id,
        settingsData.textSize,
        de.ISFHAND || 0,
        this.labelOptions || {},
        {},
      );
    });
    this.ensureMsAvailable();

    // Selection quick-action toolbar (bottom-centre, adapts to selection shape)
    this._selectionActionPanel = new SelectionActionPanel(
      this._selectionEngine,
      this._editEngine,
      {
        copySymbol: (g: Graphic) => this.copySymbol(g),
        pushUndo: (entry) => this._pushUndo(entry),
        getView: () => this.view,
        modifySymbol: (g: Graphic) => this.modifySymbol(g),
        describeSymbol: (g: Graphic) => this.describeSymbol(g),
      },
    );
    if ((settingsData as any).features?.selectionQuickToolbar !== false) {
      this._selectionActionPanel.enable();
    }

    // Initialize EngineLogger from settings
    EngineLogger.setEnabled((settingsData as any).logging?.enabled !== false);

    // Initialize creation mode from settings
    this._creationMode = ((settingsData as any).creationMode as 'single' | 'continuous') || 'single';

    // Start serialization engine â€” provides save/load plan functionality
    this.serializationEngine.start(
      this._layerManager,
      (data) => this.loadSymbolFromJSON(data as any),
      (data) => this._applyTemplateData(data),
    );

    // Initialize symbol engine
    console.log('Symbol Engine initialized');

    //reactiveUtils.watch(() => this._getView()?.zoom, (newType: "2d" | "3d" | undefined) => {

    reactiveUtils.watch(
      () => this._getView()?.type,
      (_newType: string | undefined, _oldType: string | undefined) => {
        // Reserved hook: view-type change reactor. Real re-attach work is in onViewChanged().
      },
      { initial: true },
    );

    // Zoom-based declutter is handled by DeclutterEngine (see _initDeclutterEngine)

    // Initialize the ContextMenuManager
    this._contextMenuManager = ContextMenuManager.getInstance();
    this._contextMenuManager.initialize(this.view, {
      targetGraphicTypes: [], // any type on these layers gets the menu
      targetLayerIds: [...SYMBOL_LAYER_IDS],
    });
    if ((settingsData as any).features?.contextMenu === false) {
      this._contextMenuManager.disable();
    }
    this._contextMenuManager.linkSymbolEngine(this);
    this._morphixEngine = new MorphixEngine();
    this._morphixEngine.initialize(this.view, this._layerManager, {
      applyEdit: (graphic, editedState) =>
        this.applyMorphixEdit(graphic, editedState),
    });

    // Register context menu items for different graphic types
    this.registerContextMenuItems();
    this.serializationEngine.registerContextMenuItems(this._contextMenuManager);

    // Listen for context menu events
    this._contextMenuManager.on(
      'menu-item-click',
      this.handleContextMenuAction.bind(this),
    );

    // Initialize ThemeManager with the configured theme
    ThemeManager.getInstance().init((settingsData as any).ui?.theme ?? 'ops-dark');

    // Conditionally load MeasurementEngine based on Settings.json feature flag.
    // Runtime toggles (M key, ∟ button, Settings checkbox) lazy-load on demand
    // via toggleMeasurement() / onSettingChanged, so the gate only controls boot.
    {
      const features = (settingsData as any).features ?? {};
      if (features.measurementEngine !== false) {
        void this._initMeasurementEngine();
      } else {
        console.info('[SymbolEngine] MeasurementEngine disabled via Settings.json (lazy-load available)');
      }
    }

    // Conditionally load ProximityEngine based on Settings.json feature flag
    this._initProximityEngine();

    // Conditionally load GroundGuide (terrain advice while drawing; needs a terrain bundle)
    this._initGroundGuide();

    // Conditionally load the Movement Guide (safety of the move; needs the terrain bundle; off by default)
    this._initMovementGuide();

    // Conditionally load the Platoon Guide (Ground card at a point, patrol route card; needs the terrain bundle; off by default)
    this._initPlatoonGuide();
    this._initNightMarch();
    this._initMovePlanner();
    this._initGunDeployment();
    this._initAdminArea();
    this._initAoiCheck();
    this._initCrossSection();
    this._initCompare();
    this._initGroundAppreciation();
    // the appreciation rides in the plan file (Save Plan / Load Plan), whether Aprc is on or off
    this._aprcPlanExtra ??= this.serializationEngine.registerPlanExtra('aprc', {
      save: () => (this._groundAppreciation?.isEnabled ? this._groundAppreciation.planExtra() : this._aprcPending),
      load: (data) => {
        if (this._groundAppreciation?.isEnabled) this._groundAppreciation.loadPlanExtra(data);
        else this._aprcPending = data;
      },
    });
    this._initWargame();
    // the Wargame's run ids and last scenario ride in the plan file too; findings are fetched again from the service
    this._wargamePlanExtra ??= this.serializationEngine.registerPlanExtra('wargame', {
      save: () => (this._wargame?.isEnabled ? this._wargame.planExtra() : this._wargamePending),
      load: (data) => {
        if (this._wargame?.isEnabled) this._wargame.loadPlanExtra(data);
        else this._wargamePending = data;
      },
    });

    // Conditionally load DrawingCueEngine based on Settings.json feature flag
    this._initDrawingCueEngine();

    // Conditionally load MGRSEngine based on Settings.json feature flag
    this._initMGRSEngine();

    // Conditionally load VisualizationEngine based on Settings.json feature flag
    this._initVisualizationEngine();

    // Conditionally load RoadNetworkEngine (external pgRouting service — optional/intermittent).
    // It probes the backend before attaching anything road-dependent (TrafficabilityEngine,
    // roads reference layer); when the server is gone these never spin up.
    this._initRoadNetworkEngine();

    // Conditionally load DeploymentBuilderEngine based on Settings.json feature flag
    this._initDeploymentBuilderEngine();

    // Conditionally load BriefingEngine based on Settings.json feature flag
    this._initBriefingEngine();

    // Conditionally load ScreenAnchorEngine based on Settings.json feature flag
    this._initScreenAnchorEngine();

    // Conditionally load CollabEngine based on Settings.json feature flag.
    // Runtime toggles lazy-load it via onSettingChanged, so the gate only
    // controls boot — same arrangement as MeasurementEngine.
    this._initCollabEngine();

    // Initialise the 14 analysis engines (each respects its own analysis.* flag)
    this._analysisRegistry = new AnalysisEngineRegistry({
      getView: () => this.view,
      contextMenuManager: this._contextMenuManager,
      emitEvent: (name, data) => this.emitEvent(name, data),
    });
    this._analysisRegistry.initAll();

    // Initialise DeclutterEngine â€” manages annotation and symbol zoom/echelon visibility
    this._initDeclutterEngine();


    // Wire global keyboard shortcuts (if enabled in Settings.json)
    if ((settingsData as any).features?.shortcuts !== false) {
      this._setupKeyboardShortcuts();
    }

    // Populate the Ctrl+K command palette with settings manifests + actions.
    this._registerCommandPalette();

    // Set up global event listeners for drawing events
    this.setupGlobalEventListener();

    // Initialize symbol engine
    console.log('Symbol Engine initialized');

    // --- Context Menu Setup using the Evented Class ---

    //when(this._getView, "ready", () => {
    //   console.log("RWADY")
    //});
  }

  /**
   * Implement Evented interface methods
   */

  /*
    public on(type: string, listener: Function): { remove(): void } {
        if (!this.eventListeners.has(type)) {
            this.eventListeners.set(type, []);
        }
        this.eventListeners.get(type)!.push(listener);
        
        return {
            remove: () => {
                const listeners = this.eventListeners.get(type);
                if (listeners) {
                    const index = listeners.indexOf(listener);
                    if (index > -1) {
                        listeners.splice(index, 1);
                    }
                }
            }
        };
    }
    */

  public emit(type: string, event: any): boolean {
    const listeners = this.eventListeners.get(type);
    if (listeners) {
      listeners.forEach((listener) => listener(event));
      return true;
    }
    return false;
  }

  /**
   * Register any symbol instance to listen to its events
   */
  public registerSymbol(
    symbolInstance: any,
    symbolType: string = 'Symbol',
  ): void {
    if (this._registeredSymbols.has(symbolInstance)) {
      console.warn(`${symbolType} instance is already registered`);
      return;
    }

    this._registeredSymbols.add(symbolInstance);

    // Listen to the onDrawProgress event
    if (symbolInstance.on && typeof symbolInstance.on === 'function') {
      symbolInstance.on('onDrawProgress', (data: any) => {
        this.emitEvent('onDrawProgress', {
          symbolType: symbolType,
          currentGeometry: data.currentGeometry,
          currentDrawEssentials: data.currentDrawEssentials,
          currentMarker: data.currentMarker,
          originalData: data,
        });
      });

      symbolInstance.on('onDrawEnd', (data: any) => {
        this.emitEvent('onDrawEnd', {
          symbolType: symbolType,
          originalData: data,
        });
      });
    } else {
      console.warn(
        `${symbolType} instance does not support event listening (missing 'on' method)`,
      );
    }
  }

  /**
   * Unregister any symbol instance
   */
  public unregisterSymbol(
    symbolInstance: any,
    symbolType: string = 'Symbol',
  ): void {
    this._registeredSymbols.delete(symbolInstance);
    console.log(`${symbolType} unregistered from SymbolEngine`);
  }

  /**
   * Setup global event listener for onDrawProgress events
   * This allows catching events from any symbol class without manual registration
   *
   * Idempotent: calling it again is a no-op while the listeners are attached,
   * so a consuming application can never stack duplicate document handlers
   * (which would run drawSymEnd twice and add every finished symbol twice).
   * Detach with {@link removeGlobalEventListener}.
   */
  public setupGlobalEventListener(): void {
    if (this._globalDocHandlers.length > 0) return; // already attached
    const on = (type: string, handler: EventListener): void => {
      document.addEventListener(type, handler);
      this._globalDocHandlers.push([type, handler]);
    };

    // Listen to custom events on the document
    on('onDrawProgress', ((event: any) => {
      if (!this._isOwnViewEvent(event)) return;
      // Drawing has started — stop re-arming the freehand draw on drawStyle
      // changes so a colour change mid-shape can't discard the placed points.
      this._freehandDrawArmed = false;

      // Arm proximity indicator on first progress event (idempotent â€” no-ops if already active)
      this._proximityEngine?.activate();

      // Arm drawing cue overlays (idempotent)
      this._drawingCueEngine?.activate([...SYMBOL_LAYER_IDS]);

      // Terrain advice — synchronous tile reads, no I/O on this path
      this._groundGuide?.onDrawProgress(event.detail);
      // Platoon Guide: the Ground card at a Team / Sec / Pl / Coy being placed (quick reads per move, full at rest)
      this._platoonGuide?.onDrawProgress(event.detail);

      // Feed drawing progress into the measurement engine
      const detail = event.detail;
      if (detail?.currentGeometry && detail?.currentDrawEssentials?.CTRL_PTS) {
        this._measurementEngine?.updateSegments(
          detail.currentGeometry,
          detail.currentDrawEssentials.CTRL_PTS,
        );
        this._drawingCueEngine?.updateFromProgress(
          detail.currentGeometry,
          detail.currentDrawEssentials.CTRL_PTS,
        );
      }

    }) as EventListener);

    // New control point clicked â€” arm the next segment measurement graphic
    on('onDrawClick', ((event: any) => {
      if (!this._isOwnViewEvent(event)) return;
      const detail = event.detail;
      if (detail?.currentPts) {
        this._measurementEngine?.addSegment(detail.currentPts);
      }
    }) as EventListener);

    on('onDrawEnd', ((event: any) => {
      if (!this._isOwnViewEvent(event)) return;
      // Handle the draw end event by creating and adding a graphic
      this.drawSymEnd(event.detail);

      if (this._suppressDrawLifecycleCount > 0) {
        this._suppressDrawLifecycleCount--;
        return;
      }

      // Clear measurement overlays when the symbol is finalised
      this._measurementEngine?.wrapUp();

      // Deactivate proximity indicator when drawing ends
      this._proximityEngine?.deactivate();
      // Deactivate drawing cue overlays when drawing ends
      this._drawingCueEngine?.deactivate();
      this._groundGuide?.deactivate();
      this._platoonGuide?.deactivate();
    }) as EventListener);

    console.log('SymbolEngine global event listeners set up');
  }

  /**
   * Detach the document-level draw listeners added by
   * {@link setupGlobalEventListener}. Host applications that embed more than
   * one SymbolEngine, or tear one down (SPA route change, widget unmount),
   * call this so the discarded engine stops reacting to draw events.
   */
  public removeGlobalEventListener(): void {
    this._globalDocHandlers.forEach(([type, handler]) =>
      document.removeEventListener(type, handler),
    );
    this._globalDocHandlers = [];
  }

  /**
   * Draw events bubble up from the dispatching view's container (see
   * SymbolEvents.emit), so `event.target` identifies which view a draw belongs
   * to. A host application embedding several SymbolEngines / views must not
   * have every engine react to every draw — accept only events born in OUR
   * view. Events dispatched directly on `document` (headless symbol use, unit
   * tests) have no container to attribute and are accepted.
   */
  private _isOwnViewEvent(event: Event): boolean {
    const target = event.target as Node | null;
    if (!target || target === (document as unknown as Node)) return true;
    const container = this._getView?.()?.container as unknown as Node | null;
    if (!container) return true;
    return target === container || container.contains(target);
  }

  /**
   * Full teardown for host applications that unmount the map or swap engines
   * (SPA route change, multi-map dashboards). Cancels any in-flight draw,
   * detaches the document-level draw listeners, and tears down every
   * sub-engine that exposes a teardown API. The engine is not usable
   * afterwards — construct a new one.
   */
  public destroy(): void {
    // A lazy engine whose code arrives after this is not created.
    this._destroyed = true;
    this._lazyWanted.clear();
    // In-flight interactive draw holds view listeners — cancel it first.
    this._cancelActiveDraw();
    if (this._continuousTimeoutId !== null) {
      clearTimeout(this._continuousTimeoutId);
      this._continuousTimeoutId = null;
    }
    this.removeGlobalEventListener();

    this._keyboardShortcutManager?.detach();
    this._measurementEngine?.destroy();
    this._proximityEngine?.disable();
    this._groundGuide?.destroy();
    this._movementGuide?.destroy();
    this._platoonGuide?.destroy();
    this._nightMarch?.destroy();
    this._movePlanner?.destroy();
    this._gunDeployment?.destroy();
    this._adminArea?.destroy();
    this._aoiCheck?.destroy();
    this._crossSection?.destroy();
    this._compare?.destroy();
    this._groundAppreciation?.destroy();
    this._wargame?.destroy();
    this._toggleNotice?.destroy();
    this._toggleNotice = null;
    this._aprcPlanExtra?.();
    this._aprcPlanExtra = null;
    this._wargamePlanExtra?.();
    this._wargamePlanExtra = null;
    this._drawingCueEngine?.disable();
    this._mgrsEngine?.destroy();
    this._editEngine?.deactivate();
    this._selectionActionPanel?.disable();
    this._morphixEngine?.destroy();
    this._contextMenuManager?.destroy();
    this._stylusController?.destroy();
    this._visualizationEngine?.disable();
    this._undoRedoManager?.clear();
    this._registeredSymbols.clear();
    this.eventListeners.clear();
    EngineLogger.success('Symbol Engine', 'SymbolEngine destroyed');
  }

  /**
   * Generate a UUID for graphics
   */
  private generateUUID(): string {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(
      /[xy]/g,
      function (c) {
        const r = (Math.random() * 16) | 0;
        const v = c === 'x' ? r : (r & 0x3) | 0x8;
        return v.toString(16);
      },
    );
  }

  onViewChanged(newView: MapView | SceneView) {
    console.log('SymbolEngine: Detected view change:', newView?.type);
    // An in-flight interactive draw is bound to the OLD view — cancel it so its
    // listeners (and the discarded-view reference) don't leak across the switch.
    this._cancelActiveDraw();
    this._editEngine.deactivate();
    // Cancel any armed paste mode bound to the old view so its click/keydown
    // listeners don't leak across the switch.
    this._clipboardEngine.cancelPasteMode();
    this._layerManager = GraphicsLayerManager.getInstance(newView);
    this._layerManager.initializeLayers();
    this._clipboardEngine.rewireLayerManager(this._layerManager);
    this._editEngine = new EditEngine(this._getView, this._layerManager);
    this._wireGroundGuideRecheck();
    this._undoRedoManager.rewireEditEngine(this._editEngine);
    // SelectionActionPanel and KeyboardShortcutManager both capture the original
    // EditEngine reference at construction.  Without swapping them here the old
    // engine remains pinned (memory leak) and their callbacks invoke the
    // discarded engine bound to the previous view.
    this._selectionActionPanel?.rewireEditEngine(this._editEngine);
    this._keyboardShortcutManager?.rewireEditEngine(this._editEngine);
    // Drop any in-flight stylus capture bound to the old view/container.
    this._stylusController?.onViewChanged(newView);
    this._selectionEngine.onViewChanged(newView);
    this._selectionActionPanel?.refresh();
    this._morphixEngine.initialize(newView, this._layerManager, {
      applyEdit: (graphic, editedState) =>
        this.applyMorphixEdit(graphic, editedState),
    });
    // Re-attach measurement engine to the new view
    this._measurementEngine?.onViewChanged(newView);
    // Re-attach proximity engine to the new view
    this._proximityEngine?.onViewChanged(newView);
    // Re-bind Ground Guide (viewport prefetch + cursor tracking) to the new view
    this._groundGuide?.onViewChanged();
    this._movementGuide?.onViewChanged();
    this._platoonGuide?.onViewChanged();
    this._nightMarch?.onViewChanged();
    this._movePlanner?.onViewChanged();
    this._gunDeployment?.onViewChanged();
    this._adminArea?.onViewChanged();
    this._aoiCheck?.onViewChanged();
    this._crossSection?.onViewChanged();
    this._compare?.onViewChanged();
    this._groundAppreciation?.onViewChanged();
    this._wargame?.onViewChanged();
    // Re-attach drawing cue engine to the new view
    this._drawingCueEngine?.onViewChanged(newView);
    // Re-attach MGRS engine to the new view
    this._mgrsEngine?.onViewChanged(newView);
    // Re-attach visualization engine to the new view
    this._visualizationEngine?.onViewChanged(newView);
    this._sectorDrawTool?.onViewChanged(newView);
    this._sectorPanel?.onViewChanged(newView);
    this._intervisibilityEngine.onViewChanged(newView);
    // Re-attach road network engine (moves the optional roads layer to the new map)
    this._roadNetworkEngine?.onViewChanged(newView);
    // Re-attach trafficability widget (moves its analysis/marker/committed layers)
    this._trafficabilityEngine?.onViewChanged(newView);

    // Re-attach DeploymentBuilderEngine to the new view
    this._deploymentBuilderEngine?.onViewChanged(newView);
    // Re-attach BriefingEngine (also force-exits present mode on view switch)
    this._briefingEngine?.onViewChanged(newView);
    // Re-attach ScreenAnchorEngine (re-binds its extent watch to the new view)
    this._screenAnchorEngine?.onViewChanged(newView);
    // Re-attach CollabEngine (moves the presence overlay + observers to the new view)
    this._collabEngine?.onViewChanged(newView);
    // Re-attach declutter engines to the new view. Each must also adopt the
    // new GraphicsLayerManager — 2D and 3D resolve to different manager
    // instances, so without this they keep querying the old view's layers.
    this._declutterEngine?.onViewChanged(newView, this._layerManager);
    this._clusterEngine?.onViewChanged(newView, this._layerManager);
    this._labelPlacer?.onViewChanged(newView, this._layerManager);
    this._markerDisperser?.onViewChanged(newView, this._layerManager);
    this._ladderEngine?.onViewChanged(newView, this._layerManager);

    // Re-attach all loaded analysis engines to the new view
    this._analysisRegistry.onViewChanged(newView);

    // Re-initialize the ContextMenuManager for the new view so its
    // pointer-down / contextmenu listeners are bound to the active view.
    this._contextMenuManager.initialize(newView, {
      targetGraphicTypes: [],
      targetLayerIds: [...SYMBOL_LAYER_IDS],
    });

    // Swap minefield polygon symbols (PictureFillSymbol ↔ invisible fill) and
    // create/remove their textured Mesh children for the new view type.
    syncMinefieldTextureGraphicsForLayer(
      this._layerManager.getOrCreateLayer(LAYER_NAMES.TACT),
      newView,
    );
  }

  /**
   * Dynamically import and initialise MeasurementEngine. Idempotent — returns
   * the existing instance if already loaded. The Settings.json feature flag
   * is checked by the boot caller and by toggleMeasurement(); this method
   * itself is gate-free so runtime opt-in works regardless of the boot state.
   */
  private async _initMeasurementEngine(): Promise<MeasurementEngine | null> {
    if (this._measurementEngine) return this._measurementEngine;
    try {
      const { default: ME } = await import('./MeasurementEngine.ts');
      this._measurementEngine = ME.getInstance();
      
      const measureCfg = (settingsData as any).measurement ?? {};
      this._measurementEngine.setOptions({
          dist_unit: measureCfg.distUnit,
          area_unit: measureCfg.areaUnit,
          font_size: measureCfg.fontSize,
          font_color: measureCfg.fontColor,
          font_opacity: measureCfg.fontOpacity,
          line_color: measureCfg.lineColor,
          line_width: measureCfg.lineWidth,
          line_opacity: measureCfg.lineOpacity,
          show_bng: measureCfg.showBng,
          show_height: measureCfg.showHeight,
          show_width: measureCfg.showWidth,
          show_area: measureCfg.showArea,
          show_total: measureCfg.showTotal,
          show_segment: measureCfg.showSegment,
          show_extent: measureCfg.showExtent,
          show_line: measureCfg.showLine,
          show_last_seg_only: measureCfg.showLastSegOnly,
          slant_range: measureCfg.slantRange,
          magnetic_declination: measureCfg.magneticDeclination,
          speed_kmh: measureCfg.speedKmh,
          bearing_format: measureCfg.bearingFormat,
          auto_unit: measureCfg.autoUnit,
          preserve_labels_on_complete: measureCfg.preserveOnComplete,
          road_eta: measureCfg.roadEta
      });

      this._measurementEngine.start(this.view);
      this._contextMenuManager.linkMeasurementEngine(this._measurementEngine);
      // Emit so the host app can initialise its panel
      this.emitEvent('measurementEngineReady', {
        engine: this._measurementEngine,
      });
      console.info('[SymbolEngine] MeasurementEngine loaded');
      return this._measurementEngine;
    } catch (e) {
      console.error('[SymbolEngine] Failed to load MeasurementEngine:', e);
      return null;
    }
  }

  private _initProximityEngine(): void {
    const features = (settingsData as any).features ?? {};
    if (features.proximityEngine === false) {
      console.info('[SymbolEngine] ProximityEngine disabled via Settings.json');
      return;
    }
    const proxCfg = (settingsData as any).proximity ?? {};

    this._proximityEngine = ProximityEngine.getInstance();
    this._proximityEngine.start(
      this.view,
      [...SYMBOL_LAYER_IDS],
      {
        nearestVertex: proxCfg.nearestVertex ?? true,
        nearestCoordinate: proxCfg.nearestCoordinate ?? true,
        showDistance: proxCfg.showDistance ?? true,
        distanceUnit: proxCfg.distanceUnit ?? 'meters',
        snapRadiusPx: proxCfg.snapRadiusPx ?? 80,
        lineColor: proxCfg.lineColor ?? [0, 120, 255],
        lineOpacity: proxCfg.lineOpacity ?? 0.7,
        lineWidth: proxCfg.lineWidth ?? 1.5,
        markerColor: proxCfg.markerColor ?? [0, 120, 255],
        markerSize: proxCfg.markerSize ?? 10,
        fontSize: proxCfg.fontSize ?? 11,
        fontColor: proxCfg.fontColor ?? [0, 80, 200],
      },
    );

    this._proximityEngine.enable();
    this.emitEvent('proximityEngineReady', { engine: this._proximityEngine });
    console.info('[SymbolEngine] ProximityEngine loaded');
  }

  /**
   * The class of an off-by-default engine, or null while its code is being fetched: `init` then runs again once the
   * code is here, unless the feature was turned off (or this SymbolEngine destroyed) meanwhile.
   */
  private _lazyClass<K extends LazyEngineName>(name: K, init: () => void): LazyEngineClass<K> | null {
    const cls = lazyClasses[name];
    if (cls) return cls as LazyEngineClass<K>;
    this._lazyWanted.add(name);
    if (!this._lazyLoading.has(name)) {
      this._lazyLoading.add(name);
      LAZY_ENGINES[name]().then(
        (mod) => {
          (lazyClasses as any)[name] = mod.default;
          this._lazyLoading.delete(name);
          if (this._lazyWanted.delete(name) && !this._destroyed) init();
        },
        (err: unknown) => {
          this._lazyLoading.delete(name);
          this._lazyWanted.delete(name);
          console.error(`[SymbolEngine] Failed to load ${name}:`, err);
          EngineLogger.error('Symbol Engine', `${name} could not be loaded: ${err instanceof Error ? err.message : String(err)}`);
        },
      );
    }
    return null;
  }

  /**
   * Resolves with the engine behind an off-by-default feature (`groundGuide`, `nightMarch`, ...) once it exists: at
   * once when it is already created, else when it is. Its code is fetched the first time the feature is turned on, so
   * a caller that turns one on and uses it straight away waits here:
   * `se.toggleNightMarch(true); (await se.whenReady('nightMarch')).startDraw();`. It only waits: it turns nothing on.
   */
  public whenReady<K extends LazyEngineName>(name: K): Promise<LazyEngine<K>> {
    const now = (this as any)[name] as LazyEngine<K> | null;
    if (now) return Promise.resolve(now);
    return new Promise((resolve) => {
      ((this._lazyWaiters as any)[name] ??= []).push(resolve);
    });
  }

  /** Hand a just-created lazy engine to the `whenReady()` callers waiting for it (from emitEvent's `<name>Ready`). */
  private _resolveWaiters(name: LazyEngineName): void {
    const engine = (this as any)[name];
    const waiting = this._lazyWaiters[name];
    if (!engine || !waiting?.length) return;
    delete this._lazyWaiters[name];
    for (const resolve of waiting) (resolve as (e: unknown) => void)(engine);
  }

  /**
   * Create the GroundGuide and enable it. Gated by
   * `features.groundGuide` at boot; `force` is used by the runtime
   * Settings toggle. The guide stays dormant until a terrain bundle loads.
   */
  private _initGroundGuide(force = false): void {
    const features = (settingsData as any).features ?? {};
    if (!force && features.groundGuide !== true) {
      console.info('[SymbolEngine] GroundGuide disabled via Settings.json');
      return;
    }
    if (!this._groundGuide) {
      const GroundGuide = this._lazyClass('groundGuide', () => this._initGroundGuide(true));
      if (!GroundGuide) return;
      this._groundGuide = new GroundGuide(() => this._getView());
      this._groundGuide.setOptions((settingsData as any).groundGuide ?? {});
      // The Gr Scope rail (V) reads the one selected symbol while nothing is being placed.
      const sel = this._selectionEngine;
      if (sel) {
        sel.on('selectionChange', ({ selected }: { selected: Graphic[] }) => this._groundGuide?.setScopeTarget(selected.length === 1 ? selected[0] : null));
        if (sel.count === 1) this._groundGuide.setScopeTarget(sel.selectedGraphics[0]);
      }
      // IPB Create on Map (Extended View tab 3): the set made before goes and the new one comes, as one undo step.
      this._groundGuide.setCreator((items, label, removeIds) =>
        this.runUndoGroup(label, () => {
          if (removeIds.length) this.removeGraphicsById(removeIds, label);
          return items.map((it) => this.loadSymbolFromJSON({ type: 'pams8-symbol', id: this.generateUUID(), ...it }));
        }),
      );
      this.emitEvent('groundGuideReady', { engine: this._groundGuide });
    }
    this._groundGuide.enable();
    this._registerGroundGuideMenu();
    this._wireGroundGuideRouter();
    console.info('[SymbolEngine] GroundGuide loaded');
  }

  /**
   * Create the Movement Guide and enable it. Gated by `features.movementGuide` (off by default): while it is off
   * nothing is created and the terrain bundle is never looked for; drawing works the same either way.
   */
  private _initMovementGuide(force = false): void {
    const features = (settingsData as any).features ?? {};
    if (!force && features.movementGuide !== true) {
      console.info('[SymbolEngine] MovementGuide disabled via Settings.json');
      return;
    }
    if (!this._movementGuide) {
      const MovementGuide = this._lazyClass('movementGuide', () => this._initMovementGuide(true));
      if (!MovementGuide) return;
      const mg = new MovementGuide(() => this._getView());
      this._movementGuide = mg;
      mg.setOptions((settingsData as any).movementGuide ?? {});
      // The threat place is the Ground Guide's threat marker (Extended View, F) when one is set; never read from symbols.
      mg.setThreatSource(() => {
        const o: any = this._groundGuide?.options?.extended ?? (settingsData as any).groundGuide?.extended;
        return o?.threat === 'point' && Array.isArray(o.at) ? [o.at[0], o.at[1]] : null;
      });
      mg.setCatalogNames((key) => SymbolMetadataService.getByKey(key)?.Name ?? null);
      // "Create on map": a card's plan becomes ordinary symbols (saved, edited, undone like any other).
      mg.setCreator((items) => items.map((it) => this.loadSymbolFromJSON({ type: 'pams8-symbol', id: this.generateUUID(), ...it })).filter((g): g is Graphic => !!g));
      const selMg = this._selectionEngine;
      if (selMg) mg.setSelectionSource(() => (selMg.count === 1 ? selMg.selectedGraphics[0] : null));
      this._registerMovementGuideMenu();
      this.emitEvent('movementGuideReady', { engine: mg });
    }
    this._movementGuide.enable();
    console.info('[SymbolEngine] MovementGuide loaded');
  }

  /**
   * Create the Platoon Guide and enable it. Gated by `features.platoonGuide` (off by default): while it is off nothing
   * is created and the terrain bundle is never looked for; drawing works the same either way.
   */
  private _initPlatoonGuide(force = false): void {
    const features = (settingsData as any).features ?? {};
    if (!force && features.platoonGuide !== true) {
      console.info('[SymbolEngine] PlatoonGuide disabled via Settings.json');
      return;
    }
    if (!this._platoonGuide) {
      const PlatoonGuide = this._lazyClass('platoonGuide', () => this._initPlatoonGuide(true));
      if (!PlatoonGuide) return;
      const pg = new PlatoonGuide(() => this._getView());
      this._platoonGuide = pg;
      pg.setOptions((settingsData as any).platoonGuide ?? {});
      // The threat place is the Ground Guide's threat marker (Extended View, F) when one is set; never read from symbols.
      pg.setThreatSource(() => {
        const o: any = this._groundGuide?.options?.extended ?? (settingsData as any).groundGuide?.extended;
        return o?.threat === 'point' && Array.isArray(o.at) ? [o.at[0], o.at[1]] : null;
      });
      // While a symbol is placed the Ground Guide's card owns the cursor: the Pl cursor card stays hidden then.
      pg.setCursorOwner(() => this._groundGuide?.isActive === true);
      // The one selected symbol: a Team to Coy land unit gets the Ground card, a line the patrol route card.
      const sel = this._selectionEngine;
      if (sel) sel.on('selectionChange', ({ selected }: { selected: Graphic[] }) => this._platoonGuide?.setTarget(selected.length === 1 ? selected[0] : null));
      this._registerPlatoonGuideMenu();
      this.emitEvent('platoonGuideReady', { engine: pg });
    }
    this._platoonGuide.enable();
    console.info('[SymbolEngine] PlatoonGuide loaded');
  }

  /**
   * Create the Night March and enable it. Gated by `features.nightMarch` (off by default): while it is off nothing is
   * created. Its terrain read is optional (`nightMarch.useTerrain`); without the bundle it works from the geometry.
   */
  private _initNightMarch(force = false): void {
    const features = (settingsData as any).features ?? {};
    if (!force && features.nightMarch !== true) return;
    if (!this._nightMarch) {
      const NightMarch = this._lazyClass('nightMarch', () => this._initNightMarch(true));
      if (!NightMarch) return;
      const nm = new NightMarch(() => this._getView());
      this._nightMarch = nm;
      nm.setOptions((settingsData as any).nightMarch ?? {});
      // Right-click "Night March: Chart…" on a placed line: the line is the route, its last point the FUP.
      this._contextMenuManager.addDynamicItemProvider((graphic: Graphic): ContextMenuItem[] => {
        const n = this._nightMarch;
        if (!n?.canUse(graphic) || !graphic?.attributes?.id) return [];
        return [{ id: 'night-march-chart', label: 'Night March: Chart…', icon: '🌙', action: (g: Graphic) => void n.useGraphic(g) }];
      });
      this.emitEvent('nightMarchReady', { engine: nm });
    }
    this._nightMarch.enable();
    console.info('[SymbolEngine] NightMarch loaded');
  }

  /**
   * Create the Move Planner and enable it. Gated by `features.movePlanner` (off by default): while it is off nothing is
   * created. It reads no terrain data; "+ Route on Rds" uses the road network engine only when that is on and up.
   */
  private _initMovePlanner(force = false): void {
    const features = (settingsData as any).features ?? {};
    if (!force && features.movePlanner !== true) return;
    if (!this._movePlanner) {
      const MovePlanner = this._lazyClass('movePlanner', () => this._initMovePlanner(true));
      if (!MovePlanner) return;
      const mp = new MovePlanner(() => this._getView(), {
        roadNetwork: () => this._roadNetworkEngine,
        selected: () => this._selectionEngine?.selectedGraphics ?? [],
        describe: (g: Graphic) => {
          try {
            const st = this.getSymbolState(g);
            const name = st.amplifier?.UNIQUE_DESIG || st.options?.uniqueDesignation || st.symbolName || '';
            return { name: String(name), sidc: String(st.sidc ?? '') };
          } catch {
            return null;
          }
        },
      });
      this._movePlanner = mp;
      mp.setOptions((settingsData as any).movePlanner ?? {});
      // Right-click "Mov Plan: Use as Route…" on a placed line.
      this._contextMenuManager.addDynamicItemProvider((graphic: Graphic): ContextMenuItem[] => {
        const m = this._movePlanner;
        if (!m?.canUse(graphic) || !graphic?.attributes?.id) return [];
        return [{ id: 'move-planner-route', label: 'Mov Plan: Use as Route…', icon: '🚚', action: (g: Graphic) => void (m.useGraphic(g) && m.openPanel(true, 'setup')) }];
      });
      this.emitEvent('movePlannerReady', { engine: mp });
    }
    this._movePlanner.enable();
    console.info('[SymbolEngine] MovePlanner loaded');
  }

  /** The Ground Guide's threat marker (Extended View) as lng / lat, when one is set as a place; never read from symbols. */
  private _threatLngLat(): [number, number] | null {
    const o: any = this._groundGuide?.options?.extended ?? (settingsData as any).groundGuide?.extended;
    return o?.threat === 'point' && Array.isArray(o.at) ? [Number(o.at[0]), Number(o.at[1])] : null;
  }

  /** The own front drawn on the map: FEBA (FDL, 2525D 25 140400) and FLOT (25 140100) lines, their control points in Web Mercator. */
  private _frontLinesMerc(): Array<Array<[number, number]>> {
    const out: Array<Array<[number, number]>> = [];
    const layer: any = this._layerManager?.getLayer?.(LAYER_NAMES.TACT);
    for (const g of (layer?.graphics?.toArray?.() ?? []) as Graphic[]) {
      const de: any = g.attributes?.drawEssentials;
      const sidc = String(de?.AMPLIFIER?.SIDC ?? de?.SIDC ?? '');
      if (sidc.length < 16 || sidc.slice(4, 6) !== '25' || !['140400', '140100'].includes(sidc.slice(10, 16))) continue;
      const run: Array<[number, number]> = [];
      for (const p of (de?.CTRL_PTS ?? []) as any[]) {
        if (!p) continue;
        const sr = p.spatialReference;
        if (sr?.isWebMercator || [102100, 3857, 102113].includes(sr?.wkid)) run.push([p.x, p.y]);
        else if (Number.isFinite(p.longitude ?? p.x) && Number.isFinite(p.latitude ?? p.y)) run.push(webMercatorUtils.lngLatToXY(p.longitude ?? p.x, p.latitude ?? p.y) as [number, number]);
      }
      if (run.length >= 2) out.push(run);
    }
    return out;
  }

  /** "Create on map" for the site finders: their items become ordinary symbols (saved, edited, undone like any other). */
  private _siteCreator(): (items: any[]) => any[] {
    return (items) => items.map((it) => this.loadSymbolFromJSON({ type: 'pams8-symbol', id: this.generateUUID(), ...it })).filter((g): g is Graphic => !!g);
  }

  /**
   * Create Gun Deployment and enable it. Gated by `features.gunDeployment` (off by default): while it is off nothing is
   * created and the terrain bundle is never looked for.
   */
  private _initGunDeployment(force = false): void {
    const features = (settingsData as any).features ?? {};
    if (!force && features.gunDeployment !== true) return;
    if (!this._gunDeployment) {
      const GunDeployment = this._lazyClass('gunDeployment', () => this._initGunDeployment(true));
      if (!GunDeployment) return;
      const gd = new GunDeployment(() => this._getView(), {
        threat: () => this._threatLngLat(),
        frontLines: () => this._frontLinesMerc(),
        selected: () => this._selectionEngine?.selectedGraphics ?? [],
      });
      this._gunDeployment = gd;
      gd.setOptions((settingsData as any).gunDeployment ?? {});
      gd.setCreator(this._siteCreator());
      this.emitEvent('gunDeploymentReady', { engine: gd });
    }
    this._gunDeployment.enable();
    console.info('[SymbolEngine] GunDeployment loaded');
  }

  /**
   * Create Admin Area and enable it. Gated by `features.adminArea` (off by default): while it is off nothing is created
   * and the terrain bundle is never looked for.
   */
  private _initAdminArea(force = false): void {
    const features = (settingsData as any).features ?? {};
    if (!force && features.adminArea !== true) return;
    if (!this._adminArea) {
      const AdminArea = this._lazyClass('adminArea', () => this._initAdminArea(true));
      if (!AdminArea) return;
      const aa = new AdminArea(() => this._getView(), {
        threat: () => this._threatLngLat(),
        frontLines: () => this._frontLinesMerc(),
      });
      this._adminArea = aa;
      aa.setOptions((settingsData as any).adminArea ?? {});
      aa.setCreator(this._siteCreator());
      this.emitEvent('adminAreaReady', { engine: aa });
    }
    this._adminArea.enable();
    console.info('[SymbolEngine] AdminArea loaded');
  }

  /** Create AOI Check and enable it. Gated by `features.aoiCheck` (off by default): nothing is fetched until a check is asked for. */
  private _initAoiCheck(force = false): void {
    const features = (settingsData as any).features ?? {};
    if (!force && features.aoiCheck !== true) return;
    if (!this._aoiCheck) {
      const AoiCheck = this._lazyClass('aoiCheck', () => this._initAoiCheck(true));
      if (!AoiCheck) return;
      const ac = new AoiCheck(() => this._getView());
      this._aoiCheck = ac;
      ac.setOptions((settingsData as any).aoiCheck ?? {});
      this.emitEvent('aoiCheckReady', { engine: ac });
    }
    this._aoiCheck.enable();
    console.info('[SymbolEngine] AoiCheck loaded');
  }

  private _crossSectionMenuRegistered = false;

  /**
   * Create X-Section and enable it. Gated by `features.crossSection` (off by default): while it is off nothing is created
   * and the terrain bundle is never looked for. Right-click a placed line or area: "X-Section…".
   */
  private _initCrossSection(force = false): void {
    const features = (settingsData as any).features ?? {};
    if (!force && features.crossSection !== true) return;
    if (!this._crossSection) {
      const CrossSection = this._lazyClass('crossSection', () => this._initCrossSection(true));
      if (!CrossSection) return;
      const xs = new CrossSection(() => this._getView(), {
        threat: () => this._threatLngLat(),
        selected: () => this._selectionEngine?.selectedGraphics ?? [],
        save: (key, value) => setSetting(['crossSection', key], value),
      });
      this._crossSection = xs;
      xs.setOptions((settingsData as any).crossSection ?? {});
      this.emitEvent('crossSectionReady', { engine: xs });
    }
    if (!this._crossSectionMenuRegistered) {
      this._crossSectionMenuRegistered = true;
      this._contextMenuManager.addDynamicItemProvider((graphic: Graphic): ContextMenuItem[] => {
        const x = this._crossSection;
        if (!x?.isEnabled || !x.canUse(graphic) || !graphic?.attributes?.id) return [];
        return [{ id: 'cross-section', label: 'X-Section…', icon: '📈', action: (g: Graphic) => void x.useGraphic(g) }];
      });
    }
    this._crossSection.enable();
    console.info('[SymbolEngine] CrossSection loaded');
  }

  /** Create Compare and enable it. Gated by `features.compare` (off by default): nothing is read while it is off. */
  private _initCompare(force = false): void {
    const features = (settingsData as any).features ?? {};
    if (!force && features.compare !== true) return;
    if (!this._compare) {
      const Compare = this._lazyClass('compare', () => this._initCompare(true));
      if (!Compare) return;
      const cp = new Compare(() => this._getView(), {
        threat: () => this._threatLngLat(),
        selected: () => this._selectionEngine?.selectedGraphics ?? [],
      });
      this._compare = cp;
      cp.setOptions((settingsData as any).compare ?? {});
      this.emitEvent('compareReady', { engine: cp });
    }
    this._compare.enable();
    console.info('[SymbolEngine] Compare loaded');
  }

  /**
   * Create the Aprc engine and enable it. Gated by `features.groundAppreciation` (off by default). It reads the terrain
   * bundle only through the Ground Guide, and only when its Read is pressed.
   */
  private _initGroundAppreciation(force = false): void {
    const features = (settingsData as any).features ?? {};
    if (!force && features.groundAppreciation !== true) return;
    if (!this._groundAppreciation) {
      const GroundAppreciation = this._lazyClass('groundAppreciation', () => this._initGroundAppreciation(true));
      if (!GroundAppreciation) return;
      const ga = new GroundAppreciation(() => this._getView(), {
        guide: () => this._groundGuide,
        turnOnGuide: () => void this.toggleGroundGuide(true),
        selected: () => this._selectionEngine?.selectedGraphics ?? [],
        records: () => this.serializationEngine?.planRecordsOf?.() ?? [],
        threat: () => this._threatLngLat(),
        planCheck: () => (this._deploymentBuilderEngine as any)?.planCheck ?? null,
        briefing: () => this._briefingEngine,
        // the Admin Area finder's last result drafts Adm and Log (null while it is off)
        adminArea: () => this._adminArea,
      });
      this._groundAppreciation = ga;
      ga.setOptions((settingsData as any).groundAppreciation ?? {});
      this.emitEvent('groundAppreciationReady', { engine: ga });
    }
    this._groundAppreciation.enable();
    if (this._aprcPending) {
      this._groundAppreciation.loadPlanExtra(this._aprcPending);
      this._aprcPending = null;
    }
    console.info('[SymbolEngine] GroundAppreciation loaded');
  }

  /**
   * Create the Wargame board and enable it. Gated by `features.wargame` (off by default). It reads the plan on the map,
   * the last plan check, the Ground Guide's approaches (only when the guide is on) and the Aprc, and talks to GeoCore's
   * wargame service; it never turns another engine on by itself.
   */
  private _initWargame(force = false): void {
    const features = (settingsData as any).features ?? {};
    if (!force && features.wargame !== true) return;
    if (!this._wargame) {
      const Wargame = this._lazyClass('wargame', () => this._initWargame(true));
      if (!Wargame) return;
      const wg = new Wargame(() => this._getView(), {
        records: () => this.serializationEngine?.planRecordsOf?.() ?? [],
        planCheck: () => (this._deploymentBuilderEngine as any)?.planCheck ?? null,
        // change B: Check my plan on one course (null while the Intelligent Deployment tab has not been opened)
        checkCourse: (planId) => (this._deploymentBuilderEngine as any)?.checkCourse?.(planId) ?? null,
        guide: () => this._groundGuide,
        turnOnGuide: () => void this.toggleGroundGuide(true),
        limits: () => this._groundAppreciation?.limits?.() ?? null,
        // change A: the forecast into the Aprc as drafted paragraphs (null while the Aprc is off)
        takeAprc: (items, o) => (this._groundAppreciation?.isEnabled ? this._groundAppreciation.takeDrafts('wargame', items, o) : null),
        aprcClock: () => {
          const o: any = this._groundAppreciation?.isEnabled ? this._groundAppreciation.options : null;
          return o ? { hHour: o.hHour, dDay: o.dDay, utcOffsetH: o.utcOffsetH } : null;
        },
        threat: () => this._threatLngLat(),
        placePlan: (doc, label) => this._placeWargamePlan(doc, label),
        removeSymbols: (ids, label) => void this.removeGraphicsById(ids, label),
        setVisible: (graphics, on) => this._setSymbolsVisible(graphics, on),
      });
      this._wargame = wg;
      wg.setOptions((settingsData as any).wargame ?? {});
      this.emitEvent('wargameReady', { engine: wg });
    }
    this._wargame.enable();
    if (this._wargamePending) {
      this._wargame.loadPlanExtra(this._wargamePending);
      this._wargamePending = null;
    }
    console.info('[SymbolEngine] Wargame loaded');
  }

  /**
   * A Plan document's symbols placed as ordinary symbols, one undo step (the Wargame's examples). A built plan's roles
   * ride in each symbol's drawEss PB (role, recipe, plan id, meta, name), as Save Plan writes them: put back on the
   * graphic as the plan loader does, so Check my plan and Gather read the courses again.
   */
  private _placeWargamePlan(planDoc: any, label: string): Graphic[] {
    const ser: any = this.serializationEngine;
    if (!ser?.loadPlanSymbolsFromData) return [];
    const doc = JSON.parse(JSON.stringify(planDoc));
    const pbOf = new Map<string, any>();
    for (const o of doc?.poObj?.plnOrdrOverlay ?? []) for (const sym of o?.plnOrdrSymbolSet ?? []) {
      try {
        const de = JSON.parse(sym.drawEss);
        if (de?.PB && typeof de.PB === 'object') {
          pbOf.set(String(sym.plnOrdrSymbolPK?.plnOrdrSymbolId), de.PB);
          delete de.PB;
          sym.drawEss = JSON.stringify(de);
        }
      } catch { /* a malformed symbol is skipped by the loader */ }
    }
    const out: Graphic[] = [];
    const placementId = `wg-${Date.now().toString(36)}`;
    this.runUndoGroup(label, () => ser.loadPlanSymbolsFromData(doc, undefined, {
      onLoaded: (g: Graphic | null, id: string) => {
        if (!g) return;
        out.push(g);
        // the loader's id is `<source id>-<placement id>`: the longest source id it starts with
        let src = '';
        for (const k of pbOf.keys()) if (id.startsWith(`${k}-`) && k.length > src.length) src = k;
        const pb = src ? pbOf.get(src) : null;
        if (!g.attributes) return;
        g.attributes.deploymentId = placementId;
        if (pb?.name) g.attributes.deploymentName = pb.name;
        if (pb?.role) g.attributes.pbRole = pb.role;
        if (pb?.recipe) g.attributes.pbRecipe = pb.recipe;
        if (pb?.planId) g.attributes.pbPlanId = pb.planId;
        if (pb?.meta) g.attributes.pbMeta = pb.meta;
      },
    }));
    return out;
  }

  /** Show or hide symbols and the labels drawn for them (annotations carry their symbol's id as parentId). */
  private _setSymbolsVisible(graphics: Graphic[], on: boolean): void {
    const ids = new Set<string>();
    for (const g of graphics) {
      if (!g) continue;
      g.visible = on;
      if (g.attributes?.id != null) ids.add(String(g.attributes.id));
    }
    const map: any = this._getView()?.map;
    if (!map || !ids.size) return;
    for (const layer of map.allLayers.toArray()) {
      if ((layer as any).type !== 'graphics') continue;
      for (const g of (layer as any).graphics.toArray()) {
        const pid = g.attributes?.parentId;
        if (pid != null && ids.has(String(pid))) g.visible = on;
      }
    }
  }

  private _platoonGuideMenuRegistered = false;

  /** Right-click "Pl Guide: Gr Card…" on a placed point, "Pl Guide: Patrol Card…" on a placed line. */
  private _registerPlatoonGuideMenu(): void {
    if (this._platoonGuideMenuRegistered) return;
    this._platoonGuideMenuRegistered = true;
    this._contextMenuManager.addDynamicItemProvider((graphic: Graphic): ContextMenuItem[] => {
      const pg = this._platoonGuide;
      if (!pg?.canAnalyse(graphic) || !graphic?.attributes?.id) return [];
      const line = graphic.geometry?.type === 'polyline';
      return [{ id: line ? 'platoon-guide-patrol' : 'platoon-guide-card', label: line ? 'Pl Guide: Patrol Card…' : 'Pl Guide: Gr Card…', icon: '🪖', action: (g: Graphic) => void pg.analyse(g) }];
    });
  }

  private _movementGuideMenuRegistered = false;

  /** Right-click "Mov Safety…" on a placed line, area or point while the Movement Guide is active. */
  private _registerMovementGuideMenu(): void {
    if (this._movementGuideMenuRegistered) return;
    this._movementGuideMenuRegistered = true;
    this._contextMenuManager.addDynamicItemProvider((graphic: Graphic): ContextMenuItem[] => {
      const mg = this._movementGuide;
      if (!mg?.canAnalyse(graphic) || !graphic?.attributes?.id) return [];
      const t = graphic.geometry?.type;
      const items: ContextMenuItem[] = [];
      // A placed line or area can be handed to the Mov Guide cards as their route / area (nothing is read on its own).
      if (t === 'polyline') items.push({ id: 'movement-guide-route', label: 'Mov Guide: Use as Route…', icon: '🛣', action: (g: Graphic) => void mg.useGraphic(g, 'picket') });
      if (t === 'polygon' || t === 'point') items.push({ id: 'movement-guide-cordon', label: 'Mov Guide: Cordon…', icon: '⭕', action: (g: Graphic) => void mg.useGraphic(g, 'cordon') });
      // The Water card: a point is the bank it stands on; an AT Ditch / DCB / Obstacle Line is the obstacle; any other line an axis.
      if (t === 'point' || t === 'polyline') items.push({ id: 'movement-guide-water', label: 'Mov Guide: Water Obs…', icon: '🌊', action: (g: Graphic) => void mg.useGraphic(g, 'water') });
      return items;
    });
  }

  /**
   * Give the Ground Guide the road server (RoadNetworkEngine → GeoCore) for the way out by road after a placement.
   * Called when either engine comes up; a no-op until both exist and the road server has answered.
   */
  private _wireGroundGuideRouter(): void {
    const gg = this._groundGuide;
    const rn = this._roadNetworkEngine;
    if (!gg || !rn) return;
    gg.setRouter({
      travelModes: () => rn.travelModes.map((m) => m.name),
      route: async (from, to, travelMode) => {
        const r = await rn.route(from, to, { travelMode });
        if (!r.ok) return { ok: false, error: r.error };
        const d = r.data;
        const g = d.geometry;
        const paths = (g?.type === 'LineString' ? [g.coordinates] : (g?.coordinates ?? [])) as number[][][];
        return {
          ok: true,
          km: d.distanceKm,
          min: d.travelTimeMin,
          paths,
          minLoadClass: d.military?.minLoadClass,
          minLoadClassAt: d.military?.minLoadClassAt,
          limitingCrossing: d.military?.limitingCrossing,
        };
      },
    });
  }

  /** A moved or edited symbol is judged again, so its stamp stays true and the user hears when it ended up on bad ground. */
  private _wireGroundGuideRecheck(): void {
    this._editEngine.on('changeInSymbol', ({ graphic, additionalGraphics }: { graphic: Graphic; additionalGraphics?: Graphic[] }) => {
      this._groundGuide?.recheck([graphic, ...(additionalGraphics ?? [])]);
    });
  }

  private _groundGuideMenuRegistered = false;

  /** Right-click, "Ground check…" on terrain-bound symbols while the guide is active. */
  private _registerGroundGuideMenu(): void {
    if (this._groundGuideMenuRegistered) return;
    this._groundGuideMenuRegistered = true;
    this._contextMenuManager.addDynamicItemProvider((graphic: Graphic): ContextMenuItem[] => {
      const guide = this._groundGuide;
      if (!guide?.isActive || !graphic?.attributes?.id) return [];
      return [
        {
          id: 'ground-guide-check',
          label: 'Gr Check…',
          icon: '🧭',
          action: (g: Graphic) => void guide.explain(g),
        },
      ];
    });
  }

  private _initDrawingCueEngine(): void {
    const features = (settingsData as any).features ?? {};
    if (features.drawingCues === false) {
      console.info('[SymbolEngine] DrawingCueEngine disabled via Settings.json');
      return;
    }
    const cuesCfg = (settingsData as any).drawingCues ?? {};
    this._drawingCueEngine = DrawingCueEngine.getInstance();
    this._drawingCueEngine.start(this.view);
    this._drawingCueEngine.setOptions(cuesCfg as DrawingCueOptions);
    this._drawingCueEngine.enable();
    this.emitEvent('drawingCueEngineReady', { engine: this._drawingCueEngine });
    console.info('[SymbolEngine] DrawingCueEngine loaded');
  }

  private _initMGRSEngine(): void {
    const features = (settingsData as any).features ?? {};
    if (features.mgrsEngine === false) {
      console.info('[SymbolEngine] MGRSEngine disabled via Settings.json');
      return;
    }
    const mgrsCfg = (settingsData as any).mgrs ?? {};
    this._mgrsEngine = MGRSEngine.getInstance();
    this._mgrsEngine.start(this.view);
    this._mgrsEngine.setOptions(mgrsCfg as MGRSEngineOptions);
    this._mgrsEngine.enable();
    this.emitEvent('mgrsEngineReady', { engine: this._mgrsEngine });
    console.info('[SymbolEngine] MGRSEngine loaded');
  }

  private _initVisualizationEngine(): void {
    const features = (settingsData as any).features ?? {};
    if (features.visualizationEngine !== true) {
      console.info('[SymbolEngine] VisualizationEngine disabled via Settings.json');
      return;
    }
    const vizCfg = (settingsData as any).visualization ?? {};
    this._visualizationEngine = VisualizationEngine.getInstance();
    this._visualizationEngine.start(this.view);
    this._visualizationEngine.setOptions(vizCfg as VisualizationOptions);
    this._visualizationEngine.enable();
    this._sectorDrawTool = new SectorDrawTool(() => this.view, this._visualizationEngine);
    this._sectorPanel = new SectorPanel(() => this.view, this._visualizationEngine, () => this.beginSectorDraw());
    this._contextMenuManager?.linkSectorPanel(this._sectorPanel);
    this.emitEvent('visualizationEngineReady', { engine: this._visualizationEngine });
    console.info('[SymbolEngine] VisualizationEngine loaded');
  }

  private _initRoadNetworkEngine(): void {
    const features = (settingsData as any).features ?? {};
    if (features.roadNetwork !== true) {
      console.info('[SymbolEngine] RoadNetworkEngine disabled via Settings.json');
      return;
    }
    const cfg = (settingsData as any).roadNetwork ?? {};
    this._roadNetworkEngine = new RoadNetworkEngine({
      naServerUrl: cfg.naServerUrl,
      routeLayer: cfg.routeLayer,
      serviceAreaLayer: cfg.serviceAreaLayer,
      roadsLayerUrl: cfg.roadsLayerUrl,
      roadsSublayerId: cfg.roadsSublayerId,
      impedanceAttribute: cfg.impedanceAttribute,
      impedanceUnits: cfg.impedanceUnits,
      distanceAttribute: cfg.distanceAttribute,
      classFieldName: cfg.classFieldName,
      classifyRoutes: cfg.classifyRoutes,
      classifySamples: cfg.classifySamples,
      classifyToleranceM: cfg.classifyToleranceM,
      timeoutMs: cfg.timeoutMs,
      availabilityTtlMs: cfg.availabilityTtlMs,
      travelMode: cfg.travelMode,
      bundleUrl: cfg.bundleUrl,
      roadsSource: cfg.roadsSource,
      enabled: true,
    });
    this._roadNetworkEngine.initialize(this.view);
    (window as any).roadNetworkEngine = this._roadNetworkEngine;
    // Probe FIRST. Only attach roads layer + Trafficability if the backend
    // actually answers — otherwise the rest of PAMS8 stays clean: no failed
    // GeoJSONLayer load, no orphan menu item. The engine instance is kept so
    // a later re-probe (e.g. user toggles the feature) can bring everything up.
    void this._roadNetworkEngine.ensureAvailable().then((up) => {
      if (!up) {
        console.info('[SymbolEngine] Road network backend unreachable — features gated off');
        return;
      }
      if (cfg.showRoadsLayer !== false) {
        void this._roadNetworkEngine!.showRoadsLayer();
      }
      this._initTrafficabilityEngine();
      this._wireGroundGuideRouter();
      this.emitEvent('roadNetworkEngineReady', { engine: this._roadNetworkEngine });
      console.info('[SymbolEngine] RoadNetworkEngine loaded');
    });
  }

  private _initTrafficabilityEngine(): void {
    const features = (settingsData as any).features ?? {};
    // Trafficability is a road-network tool; load it alongside RoadNetworkEngine.
    // (It still works offline — degrading to range-ring / straight-line estimates.)
    if (features.roadNetwork !== true) return;
    if (this._trafficabilityEngine) return;
    this._trafficabilityEngine = new TrafficabilityEngine();
    this._trafficabilityEngine.initialize(this.view);
    // Surface it in the right-click "More Actions…" palette.
    this._contextMenuManager?.linkTrafficabilityEngine(this._trafficabilityEngine);
    (window as any).trafficabilityEngine = this._trafficabilityEngine;
    this.emitEvent('trafficabilityEngineReady', { engine: this._trafficabilityEngine });
    console.info('[SymbolEngine] TrafficabilityEngine loaded');
  }

  private async _initDeploymentBuilderEngine(): Promise<void> {
    const features = (settingsData as any).features ?? {};
    if (features.deploymentBuilder !== true) {
      console.info('[SymbolEngine] DeploymentBuilderEngine disabled via Settings.json');
      return;
    }
    try {
      const { default: DBE } = await import('./DeploymentBuilder/DeploymentBuilderEngine.ts');
      this._deploymentBuilderEngine = DBE.getInstance();
      this._deploymentBuilderEngine!.start(this.view, this.serializationEngine, {
        host: {
          groupUndo: (label, fn) => this.runUndoGroup(label, fn),
          removeByIds: (ids, label) => this.removeGraphicsById(ids, label),
          selected: () => this._selectionEngine?.selectedGraphics ?? [],
          // the Ground Guide's threat marker (lon, lat), the one Gun Deployment and Admin Area default to
          threat: () => this._threatLngLat(),
          // the bundle's IB / WB / LoC lines (Web Mercator) while the guide is on: a Div defence's SZ runs to the IB
          borders: () => (this._groundGuide as any)?.borderLinesMerc?.() ?? null,
        },
      });
      this._deploymentBuilderEngine!.enable();
      // Build tab: only while features.planBuilder is on; its module loads when the widget first shows the tab
      this._deploymentBuilderEngine!.setBuild(features.planBuilder === true, (settingsData as any).planBuilder ?? {});
      (window as any).deploymentBuilderEngine = this._deploymentBuilderEngine;
      this.emitEvent('deploymentBuilderEngineReady', { engine: this._deploymentBuilderEngine });
      console.info('[SymbolEngine] DeploymentBuilderEngine loaded');
    } catch (err) {
      console.error('[SymbolEngine] Failed to load DeploymentBuilderEngine:', err);
    }
  }


  private async _initBriefingEngine(): Promise<void> {
    const features = (settingsData as any).features ?? {};
    if (features.briefing !== true) {
      console.info('[SymbolEngine] BriefingEngine disabled via Settings.json');
      return;
    }
    try {
      const { default: BE } = await import('./Briefing/BriefingEngine.ts');
      this._briefingEngine = BE.getInstance();
      this._briefingEngine!.start(this.view, this.serializationEngine);
      this._briefingEngine!.enable();
      (window as any).briefingEngine = this._briefingEngine;
      this.emitEvent('briefingEngineReady', { engine: this._briefingEngine });
      console.info('[SymbolEngine] BriefingEngine loaded');
    } catch (err) {
      console.error('[SymbolEngine] Failed to load BriefingEngine:', err);
    }
  }

  private async _initScreenAnchorEngine(): Promise<void> {
    const features = (settingsData as any).features ?? {};
    if (features.screenAnchor !== true) {
      console.info('[SymbolEngine] ScreenAnchorEngine disabled via Settings.json');
      return;
    }
    try {
      const { default: SAE } = await import('./ScreenAnchorEngine.ts');
      this._screenAnchorEngine = SAE.getInstance();
      this._screenAnchorEngine!.start(this.view, this._contextMenuManager);
      this._screenAnchorEngine!.enable();
      (window as any).screenAnchorEngine = this._screenAnchorEngine;
      this.emitEvent('screenAnchorEngineReady', { engine: this._screenAnchorEngine });
      console.info('[SymbolEngine] ScreenAnchorEngine loaded');
    } catch (err) {
      console.error('[SymbolEngine] Failed to load ScreenAnchorEngine:', err);
    }
  }

  /**
   * Multi-user collaboration. Fully self-contained in MS/Engines/Collab — this
   * dynamic import is the only reference to it anywhere outside that folder, so
   * deleting the folder and the flag removes the feature without a trace.
   *
   * `force` is set by the runtime toggle: the engine may need loading even
   * though Settings.json booted with the flag off.
   */
  private async _initCollabEngine(force = false): Promise<CollabEngine | undefined> {
    const features = (settingsData as any).features ?? {};
    if (!force && features.collab !== true) {
      console.info('[SymbolEngine] CollabEngine disabled via Settings.json (lazy-load available)');
      return undefined;
    }
    if (this._collabEngine) {
      // Already loaded — a runtime re-toggle must still rejoin the room.
      if (force || features.collab === true) this._collabEngine.enable();
      return this._collabEngine;
    }
    try {
      const { default: CE } = await import('./Collab/CollabEngine');
      this._collabEngine = CE.getInstance();
      this._collabEngine.start(this);
      if (features.collab === true || force) this._collabEngine.enable();
      (window as any).collabEngine = this._collabEngine;
      this.emitEvent('collabEngineReady', { engine: this._collabEngine });
      console.info('[SymbolEngine] CollabEngine loaded');
      return this._collabEngine;
    } catch (err) {
      console.error('[SymbolEngine] Failed to load CollabEngine:', err);
      return undefined;
    }
  }

  public get collabEngine(): CollabEngine | undefined {
    return this._collabEngine;
  }

  /**
   * Re-apply Pin-to-Screen state saved by SerializationEngine (attribute-level
   * — drawEssentials is rebuilt by the symbol classes on load, so the pin
   * cannot ride there). The ScreenAnchorEngine re-anchors the graphic against
   * the NEW view size once its debounced watch fires.
   */
  private _applyLoadedPin(data: any, graphic: Graphic | null): void {
    if (!graphic || data?.pinned !== true) return;
    if (typeof data.xPct !== 'number' || typeof data.yPct !== 'number') return;
    graphic.attributes.pinned = true;
    graphic.attributes.xPct = data.xPct;
    graphic.attributes.yPct = data.yPct;
    this._screenAnchorEngine?.registerSavedPin(graphic);
  }

  public get briefingEngine(): BriefingEngine | null {
    return this._briefingEngine;
  }

  public get screenAnchorEngine(): ScreenAnchorEngine | null {
    return this._screenAnchorEngine;
  }

  get view() {
    return this._getView();
  }

  get layerManager(): GraphicsLayerManager {
    return GraphicsLayerManager.getInstance(this.view);
  }

  set layerManager(value: GraphicsLayerManager) {
    this._layerManager = value;
  }

  createPointSymbol(
    color: string = '#FF0000',
    size: number = 10,
  ): SimpleMarkerSymbol {
    return new SimpleMarkerSymbol({
      color: new Color(color),
      size,
      outline: { color: '#000000', width: 1 },
    });
  }

  /**
   * Register context menu items for different graphic types
   */
  private registerContextMenuItems(): void {
    console.log('Registered');

    // Copy / paste / undo / redo live inside the Edit submenu (there is no
    // separate Clipboard menu).
    const clipboardChildren: ContextMenuItem[] = [
      {
        id: 'copy-symbol',
        label: 'Copy Symbol',
        shortcut: 'Ctrl+C',
        icon: menuIcon('copy'),
        visible: () =>
          (settingsData as any).features?.clipboard !== false &&
          (settingsData as any).features?.copyPaste !== false,
        action: (graphic) => this.copySymbol(graphic),
      },
      {
        id: 'paste-symbol',
        label: 'Paste Symbol',
        shortcut: 'Ctrl+V',
        icon: menuIcon('clipboard'),
        visible: () =>
          (settingsData as any).features?.clipboard !== false &&
          (settingsData as any).features?.copyPaste !== false &&
          this._clipboardEngine.hasClipboard,
        action: (_graphic) => this._activatePasteMode(),
      },
      {
        id: 'paste-symbol-offset',
        label: 'Paste with Offset...',
        shortcut: 'Ctrl+Shift+V',
        icon: menuIcon('move'),
        visible: () =>
          (settingsData as any).features?.clipboard !== false &&
          (settingsData as any).features?.copyPaste !== false &&
          this._clipboardEngine.hasClipboard,
        action: (_graphic) => this._showPasteOffsetDialog(),
      },
      {
        id: 'undo',
        label: () => {
          const lbl = this._undoRedoManager.nextUndoLabel;
          return lbl ? `Undo ${lbl}` : 'Undo';
        },
        shortcut: 'Ctrl+Z',
        icon: menuIcon('rotate-ccw'),
        enabled: (_graphic) => this._undoRedoManager.undoCount > 0,
        visible: () => (settingsData as any).features?.shortcuts !== false,
        action: (_graphic) => this.undo(),
      },
      {
        id: 'redo',
        label: () => {
          const lbl = this._undoRedoManager.nextRedoLabel;
          return lbl ? `Redo ${lbl}` : 'Redo';
        },
        shortcut: 'Ctrl+Y',
        icon: menuIcon('rotate-cw'),
        enabled: (_graphic) => this._undoRedoManager.redoCount > 0,
        visible: () => (settingsData as any).features?.shortcuts !== false,
        action: (_graphic) => this.redo(),
      },
    ];
    const isShown = (item: ContextMenuItem, g: Graphic): boolean =>
      typeof item.visible === 'function' ? item.visible(g) : item.visible !== false;

    const editMenuItems = this._editEngine.buildContextMenuItems(
      (graphic) => this.modifySymbol(graphic),
      (graphic) => this.activateEditControlPoints(graphic),
      () => this.deactivateEdit(),
      () => this._selectionEngine?.count ?? 0,
    );
    const editRoot = editMenuItems.find((i) => i.id === 'edit-submenu');
    if (editRoot) {
      editRoot.children = [...(editRoot.children ?? []), ...clipboardChildren];
      // Edit must stay reachable when only the clipboard/undo entries are enabled.
      const editVisible = editRoot.visible;
      editRoot.visible = (g: Graphic) =>
        (typeof editVisible === 'function' ? editVisible(g) : editVisible !== false) ||
        clipboardChildren.some((c) => isShown(c, g));
    }

    const milSymbolMenuItems: ContextMenuItem[] = [
      {
        id: 'show-details',
        label: 'Show Details',
        shortcut: 'I',
        icon: menuIcon('info'),
        action: (graphic) => this.showSymbolDetails(graphic),
      },
      {
        id: 'center-on',
        label: 'Center On',
        shortcut: 'C',
        icon: menuIcon('navigation'),
        action: (graphic) => this.centerOnGraphic(graphic),
      },
      {
        id: 'remove-graphic',
        label: 'Remove',
        shortcut: 'Del',
        icon: menuIcon('trash'),
        action: (graphic) => this.removeGraphic(graphic),
      },
      // ── Edit submenu (owned by EditEngine) ─────────────────────────
      ...editMenuItems,
      // ── Selection + Align submenus (owned by SelectionEngine) ──────────
      ...this._selectionEngine.buildContextMenuItems(
        (e) => this._pushUndo(e),
        () => this._closeActiveWorkflow(),
      ),
    ];


    // Register menu items for force symbols
    const forceMenuItems: ContextMenuItem[] = [
      {
        id: 'show-details',
        label: 'Show Details',
        shortcut: 'I',
        icon: menuIcon('info'),
        action: (graphic) => this.showSymbolDetails(graphic),
      },
      {
        id: 'center-on',
        label: 'Center On',
        shortcut: 'C',
        icon: menuIcon('navigation'),
        action: (graphic) => this.centerOnGraphic(graphic),
      },
      {
        id: 'remove-graphic',
        label: 'Remove',
        shortcut: 'Del',
        icon: menuIcon('trash'),
        action: (graphic) => this.removeGraphic(graphic),
      },
    ];

    // Register the menu items
    // "milSymbol" / "force" = legacy explicit types
    // "symbol" = default type set by drawSymEnd for all tactical symbols
    this._contextMenuManager.registerMenuItems('milSymbol', milSymbolMenuItems);
    this._contextMenuManager.registerMenuItems('symbol', milSymbolMenuItems);
    this._contextMenuManager.registerMenuItems('force', forceMenuItems);

    // You can also register menu items for other graphic types as needed
  }

  /**
   * Handle context menu actions
   */
  private handleContextMenuAction(event: MenuItemEvent): void {
    console.log(
      `Context menu action: ${event.actionId} on ${event.graphicType} in layer ${event.layerId}`,
    );

    // Emit a custom event for the main application to handle
    // This allows the main app to perform any additional housekeeping
    this.emitEvent('symbolAction', {
      type: event.actionId,
      graphic: event.graphic,
      layerId: event.layerId,
      graphicType: event.graphicType,
      point: event.point,
    });
  }

  /**
   * Emit events for the main application to handle
   */
  private emitEvent(eventName: string, data: any): void {
    // `<name>Ready` from a lazy engine's init: hand the engine to whenReady() callers first.
    if (eventName.endsWith('Ready')) {
      const name = eventName.slice(0, -'Ready'.length);
      if (isLazyEngineName(name)) this._resolveWaiters(name);
    }
    // Create a custom event that bubbles up to the document level
    const customEvent = new CustomEvent(eventName, {
      detail: data,
      bubbles: true,
      cancelable: true,
    });

    // Dispatch the event from the view container with null check
    if (this.view && this.view.container) {
      this.view.container.dispatchEvent(customEvent);
    } else {
      // Fallback to dispatching from document if container is null
      document.dispatchEvent(customEvent);
    }
  }

  /**
   * Show details for a symbol.
   *
   * Dispatches a cancelable `symbolDetailsRequested` CustomEvent first so a host
   * application can present its own details editor (e.g. the harness's Symbol
   * Params dock) — call `event.preventDefault()` to claim it. When unclaimed,
   * falls back to the built-in Morphix editor modal.
   */
  private showSymbolDetails(graphic: Graphic): void {
    const event = new CustomEvent('symbolDetailsRequested', {
      detail: { graphic, state: this.getSymbolState(graphic) },
      bubbles: true,
      cancelable: true,
    });
    const target = this.view?.container ?? document;
    const unclaimed = target.dispatchEvent(event);
    if (unclaimed) this._morphixEngine.open(graphic);
  }

  /**
   * Center the map view on a graphic
   */
  private centerOnGraphic(graphic: Graphic): void {
    console.log('Centering on graphic:', graphic.attributes?.name || 'Unnamed');

    if (graphic.geometry) {
      this.view
        .goTo({
          target: graphic,
          zoom: this.view.zoom,
        })
        .catch((error) => {
          console.error('Error centering on graphic:', error);
        });
    }
  }

  /**
   * Remove a graphic from its layer
   */
  private removeGraphic(graphic: Graphic): void {
    console.log('Removing graphic:', graphic.attributes?.name || 'Unnamed');

    // Resolve the live graphic + its layer robustly. graphic.origin.layer is
    // unset for plain graphics added to a GraphicsLayer (ArcGIS 5.0), and the
    // passed instance can be STALE — collaboration (MapSync.applySymbol) and
    // edit re-renders replace the Graphic with a fresh one sharing the same
    // attributes.id, so the context menu / keyboard manager hand us a dangling
    // reference. resolveLive matches the current instance by id; both traps made
    // Remove/Del silently no-op (the latter only with collab on).
    const resolved = this._selectionEngine?.resolveLive(graphic) ?? null;
    const layer = (resolved?.layer ??
      (graphic.origin?.layer ?? null)) as GraphicsLayer | null;
    if (!layer) return;
    const target = resolved?.graphic ?? graphic;

    const annotationLayer = this._layerManager.getOrCreateLayer(
      LAYER_NAMES.ANNOTATION_LAYER,
    );
    const graphicId = target.attributes?.id;
    const de = target.attributes?.drawEssentials;

    this._pushUndo({
      label: 'Remove Symbol',
      undo: () => {
        layer.add(target);
        syncMinefieldTextureGraphic(layer, target, this._getView());
        if (de?.AMPLIFIER && graphicId) {
          AnnotationEngine.annotate(
            annotationLayer,
            target.geometry,
            de.AMPLIFIER,
            de,
            graphicId,
            settingsData.textSize,
            de.ISFHAND || 0,
            this.labelOptions || {},
            {},
          );
        }
      },
      redo: () => {
        removeMinefieldTextureForGraphic(layer, target);
        layer.remove(target);
        if (graphicId) AnnotationEngine.deAnnotate(annotationLayer, graphicId);
      },
    });

    removeMinefieldTextureForGraphic(layer, target);
    layer.remove(target);
    if (graphicId) AnnotationEngine.deAnnotate(annotationLayer, graphicId);
  }

  /**
   * Close whichever workflow is currently active (EditEngine edit session or
   * SelectionEngine move) before starting a new one.  Must be called at the
   * top of every operation that begins an interactive workflow.
   */
  /**
   * Tear down any in-flight interactive draw so its view listeners (registered
   * in the symbol's init()) don't leak when the draw is abandoned via re-pick,
   * Escape, or a 2D/3D view switch. Null-guarded — safe to call when idle.
   */
  private _cancelActiveDraw(): void {
    // Draw abandoned — drop any armed freehand re-style state.
    this._freehandDrawArmed = false;
    if (this._drawStyleRearmTimeoutId !== null) {
      clearTimeout(this._drawStyleRearmTimeoutId);
      this._drawStyleRearmTimeoutId = null;
    }
    // A deferred stylus draw keeps its capture listeners + preview on the
    // controller (not on the un-init'd symbol instance) — tear it down too.
    this._stylusController?.deactivate();
    if (this._activeDrawSymbol) {
      this._activeDrawSymbol.deactivate?.();
      this._activeDrawSymbol = null;
    }
  }

  /**
   * Finish a NATIVE-paradigm stylus draw without per-symbol APIs: re-emit the
   * symbol's own terminator (the `double-click` it listens for) at the last
   * tapped screen point. No-op when no draw is active — so a click-count symbol
   * that already finished can't be double-fired — and when the point can't be
   * resolved (3D off-globe). Driven by the stylus controller's Finish button /
   * the Enter key.
   */
  private _finishActiveDraw(screen?: { x: number; y: number } | null): void {
    if (!this._activeDrawSymbol) return;
    const view: any = this.view;
    if (!view) return;
    const pt = screen ?? { x: view.width / 2, y: view.height / 2 };
    let mapPoint: any = null;
    try {
      mapPoint = view.toMap(pt);
    } catch {
      mapPoint = null;
    }
    if (!mapPoint) return; // unresolved (off-globe) — don't finish on a bad point
    try {
      view.emit('double-click', {
        x: pt.x,
        y: pt.y,
        mapPoint,
        button: 0,
        buttons: 0,
        native: { pointerType: 'pen' },
        stopPropagation() {},
        preventDefault() {},
      });
    } catch (err) {
      console.warn('[SymbolEngine] native stylus finish failed', err);
    }
  }

  private _closeActiveWorkflow(): void {
    this._cancelActiveDraw();
    this._editEngine.deactivate();
    this._selectionEngine.cancelMove();
  }

  /**
   * Activate interactive editing for a graphic.
   * Point symbols â†’ move.  Poly/polygon symbols â†’ move + rotate + scale.
   * Called automatically from the right-click context menu or M shortcut.
   */
  public modifySymbol(graphic: Graphic): void {
    console.log(
      'SymbolEngine: activating edit for',
      graphic.attributes?.id ?? 'graphic',
    );
    this._closeActiveWorkflow();

    // Match the SelectionActionPanel popup exactly: when a multi-selection is
    // active, edit the WHOLE live selection regardless of which graphic was
    // right-clicked. ANY group of 2+ symbols (same-type OR mixed point/line/area)
    // is routed through the proxy-based group transform, which supports move +
    // rotate + scale. ArcGIS SketchViewModel only allows translation when several
    // graphics are updated together, so a single graphic alone keeps the native
    // edit (point = move, line/area = move + scale + rotate + reshape).
    const selected = this._selectionEngine.selectedGraphics;
    const isInSelection = selected.some((g) => g === graphic);
    const allForEdit: Graphic[] =
      selected.length > 1
        ? isInSelection
          ? [graphic, ...selected.filter((g) => g !== graphic)]
          : [...selected]
        : [graphic];
    const primary = allForEdit[0];
    const additional = allForEdit.slice(1);

    this._capturePreEditSnapshot(primary, additional, 'Move, Scale, Rotate');
    // Always route through the proxy-based mixed-edit path so single-symbol
    // selections get the same proxy-driven UX as 2+ selections.
    // activateMixedEdit() accepts an empty `additional` array.
    //
    // For a SINGLE POINT symbol scaling is suppressed (move + rotate only) —
    // a lone point has no meaningful extent to scale. Lines, areas, and any
    // multi-graphic selection keep full move + rotate + scale.
    const isSinglePoint =
      additional.length === 0 && primary.geometry?.type === 'point';
    this._editEngine.activateMixedEdit(primary, additional, {
      enableScaling: !isSinglePoint,
    });
    this._selectionActionPanel?.refresh();
  }

  /**
   * Activate control-point editing (CTRL_PTS drag handles) for a poly/polygon graphic.
   */
  public activateEditControlPoints(graphic: Graphic): void {
    this._closeActiveWorkflow();
    this._capturePreEditSnapshot(graphic, [], 'Edit Control Points');
    this._editEngine.activateEditControlPoints(graphic);
    this._selectionActionPanel?.refresh();
  }

  /**
   * Programmatically scale a point symbol by a factor (e.g. 1.2 = +20 %).
   * Emits "scalePointSymbol" on the EditEngine; listen there to regenerate
   * the PictureMarkerSymbol with the new SIZE.
   */
  public scalePointSymbol(graphic: Graphic, factor: number): void {
    this._editEngine.scalePointSymbol(graphic, factor);
  }

  /**
   * Deactivate any active edit / reshape session.
   */
  public deactivateEdit(): void {
    this._editEngine.deactivate();
    this._selectionActionPanel?.refresh();
  }

  /** Access the underlying EditEngine to register event listeners. */
  public get editEngine(): EditEngine {
    return this._editEngine;
  }

  /** Access the SelectionEngine for multi-select state and batch operations. */
  public get selectionEngine(): SelectionEngine {
    return this._selectionEngine;
  }

  /** Access the ContextMenuManager instance. */
  public get contextMenuManager(): ContextMenuManager {
    return this._contextMenuManager;
  }

  /** Remove all graphics from every managed layer. */
  public clearAllGraphics(): void {
    const lm = this.layerManager;
    lm.listLayers().forEach((id) => {
      const layer = lm.getLayer(id);
      if (layer) layer.removeAll();
    });
    this._undoRedoManager.clear();
    console.info('[SymbolEngine] All graphics cleared');
  }

  /**
   * Wire global keyboard shortcuts for context-menu actions.
   * Shortcuts only fire when the map container (or document) is focused and
   * no input/textarea element has keyboard focus.
   *
   * Shortcut table:
   *   M        â†’ Move, Scale, Rotate (last right-clicked graphic)
   *   E        â†’ Edit Control Points (last right-clicked graphic)
   *   Escape   â†’ Deactivate any active edit session
   *   Delete   â†’ Remove last right-clicked graphic
   *   I        â†’ Show Details
   *   C        â†’ Center On
   */
  private _keyboardShortcutManager?: KeyboardShortcutManager;

  private _setupKeyboardShortcuts(): void {
    this._keyboardShortcutManager = new KeyboardShortcutManager({
      contextMenuManager: this._contextMenuManager,
      editEngine: this._editEngine,
      selectionEngine: this._selectionEngine,
      modifySymbol: (g) => this.modifySymbol(g),
      activateEditControlPoints: (g) => this.activateEditControlPoints(g),
      deactivateEdit: () => this.deactivateEdit(),
      undo: () => this.undo(),
      redo: () => this.redo(),
      copySymbol: (g) => this.copySymbol(g),
      activatePasteMode: () => this._activatePasteMode(),
      showPasteOffsetDialog: () => this._showPasteOffsetDialog(),
      duplicateSelection: () => this.duplicateSelection(),
      removeGraphic: (g) => this.removeGraphic(g),
      showSymbolDetails: (g) => this.showSymbolDetails(g),
      centerOnGraphic: (g) => this.centerOnGraphic(g),
      closeActiveWorkflow: () => this._closeActiveWorkflow(),
      pushUndo: (entry) => this._pushUndo(entry),
      stopContinuousMode: () => this.stopContinuousMode(),
      getCreationMode: () => this._creationMode,
      stylusIsEngaged: () => this._stylusController.isEngaged,
      stylusFinish: () => this._stylusController.finish(),
      stylusCancel: () => this._stylusController.cancel(),
      toggleGroundGuide: () => this.toggleGroundGuide(),
      togglePlatoonGuide: () => this._keyTogglePlatoonGuide(),
      toggleAprcSheet: () => this._keyToggleAprcSheet(),
    });
    this._keyboardShortcutManager.attach();
  }

  /** The notice at the foot of the screen the Alt+P / Alt+A toggles show (the Ground Guide's key notice, 5 s), above
   *  the panels it may land on (the Aprc sheet stacks at 2147482806). */
  private _toggleNotice: GroundGuideKeyNotice | null = null;
  private _showToggleNotice(c: KeyNoticeContent): void {
    try {
      (this._toggleNotice ??= new GroundGuideKeyNotice({ zIndex: 2147483000 })).show(c);
    } catch {
      // no document (a headless host): the toggle still happened
    }
  }

  /** Alt+P: the Platoon Guide on or off, as its Pl Guide button, with a notice of the new state and the keys now. */
  private _keyTogglePlatoonGuide(): void {
    const on = this.togglePlatoonGuide();
    if (!on) {
      this._showToggleNotice({ mode: 'Pl Guide off', text: 'Its halo, answer bar and map marks are cleared.', keys: [['Alt P', 'Pl Guide on']] });
      return;
    }
    // The first time on, its code is still being fetched: the notice reads its options once it is created.
    if (!this._platoonGuide) void this.whenReady('platoonGuide').then((pg) => this._platoonGuideOnNotice(pg));
    else this._platoonGuideOnNotice(this._platoonGuide);
  }

  private _platoonGuideOnNotice(pg: PlatoonGuide): void {
    const hover = !!pg?.options?.hover;
    const keys: KeyNoticeKey[] = [['Alt P', 'Pl Guide off']];
    if (pg?.options?.keys !== false) keys.push(['A', 'pin the reading, open the Pl Detail'], ['⇧A', 'back a tab'], ['Esc', 'fold the Detail']);
    this._showToggleNotice({
      mode: 'Pl Guide on',
      text: hover
        ? 'Hover is on: it reads the Gr under the cursor.'
        : 'Place or select a Team / Sec / Pl / Coy, or turn on Hover (⌖) to read under the cursor; a selected line gives the patrol route card.',
      keys,
    });
  }

  /** Alt+A: the Aprc sheet open or closed, as its Aprc button (Aprc is switched on first), with a notice. */
  private _keyToggleAprcSheet(): void {
    if (!this._groundAppreciation?.isEnabled) this.toggleGroundAppreciation(true);
    const ga = this._groundAppreciation;
    // The first time on, its code is still being fetched: the sheet opens once it is created.
    if (!ga) {
      void this.whenReady('groundAppreciation').then(() => this._aprcSheetToggled());
      return;
    }
    this._aprcSheetToggled();
  }

  private _aprcSheetToggled(): void {
    const ga = this._groundAppreciation;
    if (!ga) return;
    const open = ga.togglePanel();
    this._showToggleNotice(
      open
        ? {
            mode: 'Aprc sheet open',
            text: 'Read drafts it from the Gr, the symbols on the map and Check my plan; what you write stays yours.',
            keys: [['Alt A', 'close the sheet'], ['↓ ↑', 'next / previous para'], ['N', 'next to do'], ['A', 'accept the proposal'], ['Enter', 'write in the para'], ['Esc', 'close']],
          }
        : { mode: 'Aprc sheet closed', text: 'Aprc stays on: what you wrote is kept.', keys: [['Alt A', 'open the sheet']] },
    );
  }

  /**
   * Populate the Ctrl+K command palette. The palette is a *launcher* only — it
   * opens settings widgets, Analysis Hub tools, the Deployment Manager, and a
   * handful of plan-level utilities. Individual settings rows do NOT appear in
   * the palette (they live in the widgets, where the row + tooltip have proper
   * context).
   *
   * Per-engine settings widgets self-register through `CommandPalette.registerWidget`
   * in their own module — those imports are at the top of this file.
   */
  private _registerCommandPalette(): void {
    // Helper: synthesize a click on an existing topbar / hub button so the
    // palette re-uses whatever wiring main.ts already established.
    const clickEl = (selector: string) => () => {
      const el = document.querySelector(selector) as HTMLElement | null;
      el?.click();
    };

    // Each Analysis Hub tool — these are wired in src/main.ts as
    // `.ah-tool[data-tool="..."]` and dispatch to the relevant engine.
    const hubTool = (
      tool: string,
      label: string,
      hint: string,
      keywords: string[],
    ) => ({
      id: `analysis.${tool}`,
      label,
      hint,
      keywords: ['analysis', 'hub', ...keywords],
      run: clickEl(`.ah-tool[data-tool="${tool}"]`),
    });

    CommandPalette.registerActions([
      // ── Tools / panels ──────────────────────────────────────────────────
      {
        id: 'deployment.manager',
        label: 'Deployment Manager',
        hint: 'Place pre-built formation templates',
        keywords: ['mgr', 'formation', 'template', 'deploy'],
        run: clickEl('#deployment-manager-btn'),
      },
      {
        id: 'analysisHub.open',
        label: 'Analysis Hub',
        hint: 'Browse every terrain / force / weapon / mission tool',
        keywords: ['hub', 'panel'],
        run: clickEl('#analysis-hub-btn'),
      },

      // ── Selection ───────────────────────────────────────────────────────
      {
        id: 'selection.all',
        label: 'Select All',
        hint: 'Select every symbol on the map',
        keywords: ['select', 'all', 'everything'],
        run: () => this._selectionEngine.selectAll(),
      },
      {
        id: 'selection.lasso',
        label: 'Lasso Select',
        hint: 'Draw a polygon to select enclosed symbols — hotkey: L',
        keywords: ['lasso', 'select', 'polygon', 'marquee', 'area', 'draw'],
        run: () => this._selectionEngine.lassoSelect(),
      },
      {
        id: 'selection.lassoSubtract',
        label: 'Subtract Lasso',
        hint: 'Draw a polygon to deselect enclosed symbols — hotkey: Alt+L',
        keywords: ['lasso', 'subtract', 'deselect', 'remove', 'polygon'],
        run: () => this._selectionEngine.lassoSelect({ subtract: true }),
      },
      {
        id: 'selection.invert',
        label: 'Invert Selection',
        hint: 'Select what is not selected, deselect what is',
        keywords: ['invert', 'selection', 'flip'],
        run: () => this._selectionEngine.invertSelection(),
      },
      {
        id: 'selection.clear',
        label: 'Clear Selection',
        hint: 'Deselect all symbols',
        keywords: ['clear', 'deselect', 'none'],
        run: () => this._selectionEngine.clearSelection(),
      },
      {
        id: 'selection.friend',
        label: 'Select Friendly',
        hint: 'Select all friendly / assumed-friend symbols',
        keywords: ['friend', 'own', 'blue', 'affiliation'],
        run: () => this._selectionEngine.selectOwnOnly(),
      },
      {
        id: 'selection.hostile',
        label: 'Select Hostile',
        hint: 'Select all hostile / suspect symbols',
        keywords: ['enemy', 'hostile', 'red', 'affiliation'],
        run: () => this._selectionEngine.selectEnemy(),
      },
      {
        id: 'selection.neutral',
        label: 'Select Neutral',
        hint: 'Select all neutral-affiliation symbols',
        keywords: ['neutral', 'green', 'affiliation'],
        run: () => this._selectionEngine.selectByIdentity('04'),
      },
      {
        id: 'selection.unknown',
        label: 'Select Unknown',
        hint: 'Select all unknown-affiliation symbols',
        keywords: ['unknown', 'affiliation'],
        run: () => this._selectionEngine.selectByIdentity('01'),
      },
      {
        id: 'selection.points',
        label: 'Select Points',
        hint: 'Select all point symbols',
        keywords: ['points', 'geometry', 'select'],
        run: () => this._selectionEngine.selectPointSymbols(),
      },
      {
        id: 'selection.lines',
        label: 'Select Lines',
        hint: 'Select all line graphics',
        keywords: ['lines', 'geometry', 'select'],
        run: () => this._selectionEngine.selectLineSymbols(),
      },
      {
        id: 'selection.areas',
        label: 'Select Areas',
        hint: 'Select all area / polygon graphics',
        keywords: ['areas', 'polygons', 'geometry', 'select'],
        run: () => this._selectionEngine.selectAreaSymbols(),
      },

      // ── Analysis Hub · Terrain ─────────────────────────────────────────
      hubTool('keyTerrain', 'Key Terrain',
        'Hills, saddles, spurs, reentrants — tactically significant features',
        ['terrain', 'feature', 'hill', 'saddle']),
      hubTool('localPeaks', 'Peak Analysis',
        'Detect terrain peaks and valleys in the AO',
        ['peak', 'valley', 'terrain', 'elevation']),
      hubTool('deadGround', 'Dead Ground',
        'Map terrain hidden from the observer position',
        ['dead', 'hidden', 'mask', 'cover']),
      hubTool('ocoka', 'OCOKA — Avenues of Approach',
        'Multi-factor terrain analysis for AAs',
        ['ocoka', 'avenue', 'approach', 'mcoo']),

      // ── Analysis Hub · Force & Position ────────────────────────────────
      hubTool('los', 'Line of Sight',
        'Viewshed from an observer position',
        ['los', 'viewshed', 'visibility']),
      hubTool('posDefScorer', 'Position Defensibility',
        'Rate defensive value across 6 military factors',
        ['defensibility', 'position', 'score', 'defence']),
      hubTool('opRanker', 'OP Ranker',
        'Rank and compare candidate observation posts',
        ['op', 'observation', 'post', 'rank']),

      // ── Analysis Hub · Weapons & Threats ───────────────────────────────
      hubTool('wez', 'Weapon Engagement Zone',
        'Visualize weapon-system engagement coverage',
        ['wez', 'weapon', 'engagement', 'range']),
      hubTool('trajectory', 'Projectile Trajectory',
        'Model projectile flight path and impact',
        ['trajectory', 'ballistic', 'projectile']),
      hubTool('effects', 'Weapon Effects',
        'Munitions effects radius — blast, frag, shock',
        ['blast', 'effect', 'munition']),
      hubTool('buffer', 'Buffer & Threat Rings',
        'Buffer zones and concentric threat rings',
        ['buffer', 'ring', 'threat']),

      // ── Analysis Hub · Route & Mission ─────────────────────────────────
      hubTool('corridor', 'Corridor Analysis',
        'Route corridor width, threats, chokepoints',
        ['corridor', 'route', 'msr', 'chokepoint']),
      hubTool('flight', 'UAV Flight',
        'Plan UAV routes and analyse coverage',
        ['uav', 'flight', 'drone']),
      hubTool('missionPlanner', 'Mission Planner',
        'Integrated multi-factor terrain analysis dashboard',
        ['mission', 'planner', 'dashboard']),
      hubTool('trafficability', 'Trafficability',
        'Drive-time service areas, MSRs, GO/SLOW/NO-GO',
        ['traffic', 'msr', 'route', 'drive']),

      // ── Plan-level utilities ───────────────────────────────────────────
      {
        id: 'plan.save',
        label: 'Save plan…',
        hint: 'Persist current symbols + annotations to a file',
        keywords: ['export', 'download'],
        run: () => this.savePlanToFile(),
      },
      {
        id: 'plan.load',
        label: 'Load plan…',
        hint: 'Restore a previously saved plan',
        keywords: ['import', 'open'],
        run: () => this.loadPlanFromFile(),
      },
      {
        id: 'view.clear',
        label: 'Clear all graphics',
        hint: 'Remove every drawn symbol from the map',
        keywords: ['reset', 'wipe'],
        run: () => this.clearAllGraphics(),
      },
    ]);
  }

  /** Access the MeasurementEngine â€” configure units or toggle programmatically.
   *  May be undefined if the feature is disabled in Settings.json or not yet loaded. */
  public get measurementEngine(): MeasurementEngine | undefined {
    return this._measurementEngine;
  }

  /** Toggle the MeasurementEngine, lazy-loading it on first use when the
   *  Settings.json gate left it off at boot. Every UI hook (M key, ∟ button,
   *  Settings checkbox) should funnel through this so the feature can be
   *  switched on without restarting the app. */
  public async toggleMeasurement(): Promise<void> {
    const engine = this._measurementEngine ?? (await this._initMeasurementEngine());
    engine?.toggle();
  }

  /** Access the ProximityEngine â€” toggle or adjust snap options programmatically.
   *  May be undefined if the feature is disabled in Settings.json or not yet loaded. */
  public get proximityEngine(): ProximityEngine | null {
    return this._proximityEngine;
  }

  /** Access the GroundGuide — terrain advice while drawing. Null until
   *  `features.groundGuide` is turned on; call `configure({ bundleUrl })`
   *  to point it at a terrain bundle. */
  public get groundGuide(): GroundGuide | null {
    return this._groundGuide;
  }

  /** Access the Movement Guide — safety of the move for routes, lanes and cordons. Null until
   *  `features.movementGuide` is turned on. */
  public get movementGuide(): MovementGuide | null {
    return this._movementGuide;
  }

  /** Access the Platoon Guide — the Ground card at a point and the patrol route card. Null until
   *  `features.platoonGuide` is turned on. */
  public get platoonGuide(): PlatoonGuide | null {
    return this._platoonGuide;
  }

  /** Access the Night March chart — bearings and paced legs SP to FUP, FUP marking layout, timings back from H. Null
   *  until `features.nightMarch` is turned on. */
  public get nightMarch(): NightMarch | null {
    return this._nightMarch;
  }

  /** Access the Move Planner — Rd Mov, Mov & Assy, DI Mov, Rly Mov, En Mov. Null until `features.movePlanner` is on. */
  public get movePlanner(): MovePlanner | null {
    return this._movePlanner;
  }

  /** Switch the Move Planner on or off (the `features.movePlanner` setting). Returns the state it is in now. */
  public toggleMovePlanner(on?: boolean): boolean {
    const next = on ?? !(this._movePlanner?.isEnabled ?? false);
    this.onSettingChanged(['features', 'movePlanner'], next);
    setSetting(['features', 'movePlanner'], next);
    EngineLogger.success('Symbol Engine', `Move Planner ${next ? 'on' : 'off'}.`);
    return next;
  }

  /** Gun Deployment: gun areas for a Bty / Regt with crest clearance. Null until `features.gunDeployment` is on. */
  public get gunDeployment(): GunDeployment | null {
    return this._gunDeployment;
  }

  /** Switch Gun Deployment on or off (the `features.gunDeployment` setting). Returns the state it is in now. */
  public toggleGunDeployment(on?: boolean): boolean {
    const next = on ?? !(this._gunDeployment?.isEnabled ?? false);
    this.onSettingChanged(['features', 'gunDeployment'], next);
    setSetting(['features', 'gunDeployment'], next);
    EngineLogger.success('Symbol Engine', `Gun Deployment ${next ? 'on' : 'off'}.`);
    return next;
  }

  /** Admin Area: sites for B Ech, BAA, DAA, RP, AP, ADS. Null until `features.adminArea` is on. */
  public get adminArea(): AdminArea | null {
    return this._adminArea;
  }

  /** Switch Admin Area on or off (the `features.adminArea` setting). Returns the state it is in now. */
  public toggleAdminArea(on?: boolean): boolean {
    const next = on ?? !(this._adminArea?.isEnabled ?? false);
    this.onSettingChanged(['features', 'adminArea'], next);
    setSetting(['features', 'adminArea'], next);
    EngineLogger.success('Symbol Engine', `Admin Area ${next ? 'on' : 'off'}.`);
    return next;
  }

  /** AOI Check: terrain data cover, gaps and sources over an area. Null until `features.aoiCheck` is on. */
  public get aoiCheck(): AoiCheck | null {
    return this._aoiCheck;
  }

  /** Switch AOI Check on or off (the `features.aoiCheck` setting). Returns the state it is in now. */
  public toggleAoiCheck(on?: boolean): boolean {
    const next = on ?? !(this._aoiCheck?.isEnabled ?? false);
    this.onSettingChanged(['features', 'aoiCheck'], next);
    setSetting(['features', 'aoiCheck'], next);
    EngineLogger.success('Symbol Engine', `AOI Check ${next ? 'on' : 'off'}.`);
    return next;
  }

  /** X-Section: the terrain cross-section of a line. Null until `features.crossSection` is on. */
  public get crossSection(): CrossSection | null {
    return this._crossSection;
  }

  /** Switch X-Section on or off (the `features.crossSection` setting). Returns the state it is in now. */
  public toggleCrossSection(on?: boolean): boolean {
    const next = on ?? !(this._crossSection?.isEnabled ?? false);
    this.onSettingChanged(['features', 'crossSection'], next);
    setSetting(['features', 'crossSection'], next);
    EngineLogger.success('Symbol Engine', `X-Section ${next ? 'on' : 'off'}.`);
    return next;
  }

  /** Compare: corridors and positions read side by side. Null until `features.compare` is on. */
  public get compare(): Compare | null {
    return this._compare;
  }

  /** Aprc: the appreciation drafted from the map. Null until `features.groundAppreciation` is on. */
  public get groundAppreciation(): GroundAppreciation | null {
    return this._groundAppreciation;
  }

  /** Switch Aprc on or off (the `features.groundAppreciation` setting). Returns the state it is in now. */
  public toggleGroundAppreciation(on?: boolean): boolean {
    const next = on ?? !(this._groundAppreciation?.isEnabled ?? false);
    this.onSettingChanged(['features', 'groundAppreciation'], next);
    setSetting(['features', 'groundAppreciation'], next);
    EngineLogger.success('Symbol Engine', `Aprc ${next ? 'on' : 'off'}.`);
    return next;
  }

  /** The Wargame board, or null while `features.wargame` is off (or its code is still loading). */
  public get wargame(): Wargame | null {
    return this._wargame;
  }

  /** Switch the Wargame board on or off (the `features.wargame` setting). Returns the state it is in now. */
  public toggleWargame(on?: boolean): boolean {
    const next = on ?? !(this._wargame?.isEnabled ?? false);
    this.onSettingChanged(['features', 'wargame'], next);
    setSetting(['features', 'wargame'], next);
    EngineLogger.success('Symbol Engine', `Wargame ${next ? 'on' : 'off'}.`);
    return next;
  }

  /** Switch Compare on or off (the `features.compare` setting). Returns the state it is in now. */
  public toggleCompare(on?: boolean): boolean {
    const next = on ?? !(this._compare?.isEnabled ?? false);
    this.onSettingChanged(['features', 'compare'], next);
    setSetting(['features', 'compare'], next);
    EngineLogger.success('Symbol Engine', `Compare ${next ? 'on' : 'off'}.`);
    return next;
  }

  /** Switch the Night March on or off (the `features.nightMarch` setting). Returns the state it is in now. */
  public toggleNightMarch(on?: boolean): boolean {
    const next = on ?? !(this._nightMarch?.isEnabled ?? false);
    this.onSettingChanged(['features', 'nightMarch'], next);
    setSetting(['features', 'nightMarch'], next);
    EngineLogger.success('Symbol Engine', `Night March ${next ? 'on' : 'off'}.`);
    return next;
  }

  /** Switch the Platoon Guide on or off (the `features.platoonGuide` setting). Returns the state it is in now. */
  public togglePlatoonGuide(on?: boolean): boolean {
    const next = on ?? !(this._platoonGuide?.isEnabled ?? false);
    this.onSettingChanged(['features', 'platoonGuide'], next);
    setSetting(['features', 'platoonGuide'], next);
    EngineLogger.success('Symbol Engine', `Platoon Guide ${next ? 'on' : 'off'}.`);
    return next;
  }

  /** Switch the Movement Guide on or off (the `features.movementGuide` setting). Returns the state it is in now. */
  public toggleMovementGuide(on?: boolean): boolean {
    // On with its cards closed: a click opens the cards rather than switching it off.
    if (on === undefined && this._movementGuide?.isEnabled && !this._movementGuide.isOpen) {
      this._movementGuide.showCards(true);
      return true;
    }
    const next = on ?? !(this._movementGuide?.isEnabled ?? false);
    this.onSettingChanged(['features', 'movementGuide'], next);
    setSetting(['features', 'movementGuide'], next);
    EngineLogger.success('Symbol Engine', `Movement Guide ${next ? 'on' : 'off'}.`);
    return next;
  }

  /**
   * Switch the Ground Guide on or off (Ctrl+G): the same as the `features.groundGuide` setting, applied here and
   * published on the settings bus so the Settings panel, the ⚙ widget and a host's own button stay in step. A toast
   * at the foot of the screen says the new state and whether the terrain data is ready. Returns the state it is in now.
   */
  public toggleGroundGuide(on?: boolean): boolean {
    const next = on ?? !(this._groundGuide?.isEnabled ?? false);
    this.onSettingChanged(['features', 'groundGuide'], next);
    setSetting(['features', 'groundGuide'], next);
    // The first time on, the guide's code is still being fetched: announce once it is created.
    if (next && !this._groundGuide) {
      void this.whenReady('groundGuide').then(() => this._announceGroundGuide(true));
      return next;
    }
    this._announceGroundGuide(next);
    return next;
  }

  /** The Ground Guide toggle's toast: the new state and whether the terrain data is ready. */
  private _announceGroundGuide(next: boolean): void {
    const g = this._groundGuide;
    if (g) {
      let text = 'Ground Guide off.';
      if (next) {
        const st = g.status.state;
        const data =
          st === 'ready' ? 'terrain data ready: pick a symbol and advice follows your cursor'
          : st === 'loading' ? 'loading the terrain data'
          : st === 'failed' ? `terrain data unavailable${g.status.error ? ` (${g.status.error})` : ''}`
          : st === 'no-bundle-url' ? 'no terrain bundle URL set'
          : '';
        text = `Ground Guide on${data ? ` · ${data}` : ''}.`;
      }
      g.announce(text);
      EngineLogger.success('Symbol Engine', text);
    }
  }

  /**
   * Designate ground for the task: `ITG` (Important Tactical Ground) draws an Imp Gr area ("IG", a PAMS8 local
   * symbol: 2525D has none), `MITG` (Most Important = Vital Ground) a Vital Gr area ("VG", 2525D 25-242301).
   * Either is an ordinary symbol, so it is saved, loaded, edited and exported with the plan like any other.
   * `target` is an ITG candidate from `groundGuide.groundCandidates()` or any map point
   * (`Point`, or `{ longitude, latitude }`). The radius defaults by feature: a plateau's own size, 250 m
   * for a junction or crossing, 400 m otherwise. Returns the new graphic, or null when it could not be drawn.
   */
  public designateGround(
    target: GroundGuideItgCandidate | Point | { longitude: number; latitude: number },
    level: 'ITG' | 'MITG',
    opts: { radiusM?: number; name?: string; standardIdentity?: string } = {},
  ): Graphic | null {
    const view: any = this._getView?.();
    const cand = (target as GroundGuideItgCandidate).lngLat ? (target as GroundGuideItgCandidate) : null;
    let lon: number;
    let lat: number;
    if (cand) {
      [lon, lat] = cand.lngLat;
    } else if (target instanceof Point) {
      const geo = target.spatialReference?.isWebMercator ? (webMercatorUtils.webMercatorToGeographic(target) as Point) : target;
      lon = geo.longitude ?? geo.x;
      lat = geo.latitude ?? geo.y;
    } else {
      ({ longitude: lon, latitude: lat } = target as { longitude: number; latitude: number });
    }
    if (!view || !Number.isFinite(lon) || !Number.isFinite(lat)) {
      EngineLogger.error('SymbolEngine', 'designateGround: needs a view and a point (or an ITG candidate)');
      return null;
    }
    const areaKm2 = Number(cand?.attributes?.a);
    const radiusM =
      opts.radiusM ??
      (cand?.kind === 'plateau' && areaKm2 > 0
        ? Math.min(1500, Math.max(300, Math.sqrt(areaKm2 / Math.PI) * 1000))
        : cand && /junction|bridge|ford|ferry|tunnel|barrage|headworks|dam|viaduct/.test(cand.kind)
          ? 250
          : 400);
    // Eight control points on a circle; the smooth-polygon draw type closes them into a curve.
    const merc = view.spatialReference?.isWebMercator !== false;
    const [cx, cy] = webMercatorUtils.lngLatToXY(lon, lat);
    const r = radiusM / Math.cos((lat * Math.PI) / 180); // ground metres → Web Mercator metres
    const ctrl = Array.from({ length: 8 }, (_, i) => {
      const a = (i * Math.PI) / 4;
      const x = cx + r * Math.sin(a);
      const y = cy + r * Math.cos(a);
      if (merc) return { x, y, spatialReference: { wkid: 102100 } };
      const [plon, plat] = webMercatorUtils.xyToLngLat(x, y);
      return { x: plon, y: plat, spatialReference: { wkid: 4326 } };
    });
    const identity = /^\d$/.test(opts.standardIdentity ?? '') ? opts.standardIdentity : '3';
    // Vital Gr: symbol set 25, entity 242301. Imp Gr: catalog key 00000160 (symbol set 00, entity 000160).
    const sym = level === 'MITG'
      ? { set: '25', entity: '242301', name: 'Vital Gr' }
      : { set: '00', entity: '000160', name: 'Imp Gr' };
    const sidc = `100${identity}${sym.set}0000${sym.entity}0000`;
    const name = opts.name ?? cand?.name ?? '';
    return this.loadSymbolFromJSON({
      type: 'pams8-symbol',
      // loadSymbolFromJSON() finds the graphic it drew by this id; without one it would also build a fallback marker
      id: this.generateUUID(),
      sidc,
      amplifier: { SIDC: sidc, UNIQUE_DESIG: name },
      drawEssentials: { SYM_GEO_TYPE: 'Area', SID: sym.entity, SYM_NAME: sym.name, DRAW_TYPE: 1, CTRL_PTS: ctrl },
    });
  }

  /** Access the DrawingCueEngine â€” control visual overlays during drawing. */
  public get drawingCueEngine(): DrawingCueEngine | null {
    return this._drawingCueEngine;
  }

  /** Access the MGRSEngine â€” grid overlay controls and runtime configuration. */
  public get mgrsEngine(): MGRSEngine | null {
    return this._mgrsEngine;
  }

  /** Access the VisualizationEngine â€” force overlays (rings, hull, grid, effects). */
  public get visualizationEngine(): VisualizationEngine | null {
    return this._visualizationEngine;
  }

  /** Start the interactive threat-sector draw, optionally seeded on a point graphic. */
  public beginSectorDraw(center?: Point | Graphic): void {
    this._sectorDrawTool?.begin(center);
  }

  /** Open the interactive threat-sector management panel. */
  public openSectorPanel(): void { this._sectorPanel?.openPanel(); }

  /** Close the threat-sector management panel. */
  public closeSectorPanel(): void { this._sectorPanel?.closePanel(); }

  /** Clear all drawn threat sectors. */
  public clearSectors(): void {
    this._visualizationEngine?.clearSectors();
  }

  /**
   * Shade MGRS grid cells by symbol density / force ratio.
   * precision: 0 = 100 km, 1 = 10 km (default), 2 = 1 km. mode: "ratio" | "count".
   */
  public showMgrsDensity(opts?: { precision?: 0 | 1 | 2; mode?: "ratio" | "count" }): void {
    this._visualizationEngine?.showMgrsDensity(opts);
  }

  /** Clear the MGRS density heatmap. */
  public clearMgrsDensity(): void {
    this._visualizationEngine?.clearMgrsDensity();
  }

  /**
   * Show the terrain elevation profile (distance vs elevation cross-section)
   * for a route, or along a polygon's outer boundary. Pass a polyline/polygon
   * graphic or geometry.
   */
  public showRouteProfile(input: Graphic | Polyline | Polygon): Promise<void> {
    return this._routeProfileEngine.showProfile(input);
  }

  /** Remove the route elevation-profile panel. */
  public clearRouteProfile(): void {
    this._routeProfileEngine.clearProfile();
  }

  /**
   * Compute the intervisibility (mutual-LOS) matrix for a set of OPs and draw
   * the visibility network. Uses the selected point symbols; if fewer than two
   * are selected, falls back to all point symbols on the force + tactical-point
   * layers.
   */
  public showIntervisibility(opts?: { observerHeightM?: number }): Promise<unknown> {
    let pts: Graphic[] = (this._selectionEngine?.selectedGraphics ?? [])
      .filter(g => g.geometry?.type === 'point');
    if (pts.length < 2) {
      const all: Graphic[] = [];
      [LAYER_NAMES.FORCE, LAYER_NAMES.TACT_PT].forEach(name => {
        this._layerManager.getOrCreateLayer(name).graphics.forEach((g: Graphic) => {
          if (g.geometry?.type === 'point') all.push(g);
        });
      });
      pts = all;
    }
    return this._intervisibilityEngine.analyze(pts, opts);
  }

  /** Remove the intervisibility network overlay + matrix panel. */
  public clearIntervisibility(): void {
    this._intervisibilityEngine.clear();
  }

  /** Access the RoadNetworkEngine â€” optional external routing/service-area adapter. */
  public get roadNetworkEngine(): RoadNetworkEngine | null {
    return this._roadNetworkEngine;
  }

  /** Access the TrafficabilityEngine â€” open the trafficability / route-planning widget. */
  public get trafficabilityEngine(): TrafficabilityEngine | null {
    return this._trafficabilityEngine;
  }

  /** Access the WeaponEffectEngine â€” open WEZ analysis panels programmatically. */
  public get weaponEffectEngine(): WeaponEffectEngine | null {
    return this._analysisRegistry.weaponEffectEngine;
  }

  /** Access the LOSEngine â€” open LOS/viewshed panels programmatically. */
  public get losEngine(): LOSEngine | null {
    return this._analysisRegistry.losEngine;
  }

  /** Access the TrajectoryEngine â€” open projectile trajectory analysis panels programmatically. */
  public get trajectoryEngine(): TrajectoryEngine | null {
    return this._analysisRegistry.trajectoryEngine;
  }

  public get keyTerrainIdentificationEngine(): KeyTerrainIdentificationEngine | null {
    return this._analysisRegistry.keyTerrainIdentificationEngine;
  }

  public get posDefScorerEngine(): PosDefScorerEngine | null {
    return this._analysisRegistry.posDefScorerEngine;
  }

  public get opRankerEngine(): OpRankerEngine | null {
    return this._analysisRegistry.opRankerEngine;
  }

  public get localPeaksEngine(): LocalPeaksEngine | null {
    return this._analysisRegistry.localPeaksEngine;
  }

  public get ocokaEngine(): OcokaEngine | null {
    return this._analysisRegistry.ocokaEngine;
  }

  public get missionPlannerEngine(): MissionPlannerEngine | null {
    return this._analysisRegistry.missionPlannerEngine;
  }

  public get landingZoneEngine(): LandingZoneEngine | null {
    return this._analysisRegistry.landingZoneEngine;
  }

  public get airspaceEngine(): AirspaceEngine | null {
    return this._analysisRegistry.airspaceEngine;
  }

  public get deadGroundMapper(): DeadGroundMapper | null {
    return this._analysisRegistry.deadGroundMapper;
  }

  public get bufferEngine(): BufferEngine | null {
    return this._analysisRegistry.bufferEngine;
  }

  public get corridorEngine(): CorridorEngine | null {
    return this._analysisRegistry.corridorEngine;
  }

  public get effectEngine(): EffectEngine | null {
    return this._analysisRegistry.effectEngine;
  }

  public get flightEngine(): FlightEngine | null {
    return this._analysisRegistry.flightEngine;
  }

  /** Get current settings data for the control panel */
  public get settings(): typeof settingsData {
    return settingsData;
  }


  /**
   * Handle runtime setting changes from the control panel.
   * Updates settingsData in memory and applies changes to active engines.
   */
  public onSettingChanged(path: string[], value: any): void {
    // Build the nested path in settingsData
    let current: any = settingsData;
    for (let i = 0; i < path.length - 1; i++) {
      if (!current[path[i]]) current[path[i]] = {};
      current = current[path[i]];
    }
    current[path[path.length - 1]] = value;

    console.log(`[SymbolEngine] Setting updated: ${path.join('.')} =`, value);

    // Apply specific setting changes to active engines
    const fullPath = path.join('.');

    // Freehand draw-style palette changed while a freehand draw is armed but not
    // yet started: re-arm so the new fill / colour / width is baked into the
    // in-flight symbol. The style is snapshotted at pick time, so without this a
    // colour picked AFTER selecting the symbol is silently discarded. Debounced
    // so a colour-picker or slider drag coalesces into a single re-arm.
    if (
      (fullPath.startsWith('drawStyle.') || fullPath.startsWith('textStyle.')) &&
      this._freehandDrawArmed &&
      this._lastDrawEssentials &&
      this._lastAmplifier
    ) {
      if (this._drawStyleRearmTimeoutId !== null) {
        clearTimeout(this._drawStyleRearmTimeoutId);
      }
      this._drawStyleRearmTimeoutId = setTimeout(() => {
        this._drawStyleRearmTimeoutId = null;
        if (
          this._freehandDrawArmed &&
          this._lastDrawEssentials &&
          this._lastAmplifier
        ) {
          this.initialize(this._lastDrawEssentials!, this._lastAmplifier!);
        }
      }, 80);
    }

    if (fullPath.startsWith('features.')) {
      const feature = path[1];
      // Turned off while its code is still being fetched: it is not created when the code arrives.
      if (!value && isLazyEngineName(feature)) this._lazyWanted.delete(feature);
      if (feature === 'measurementEngine') {
        if (value) {
          // Lazy-load the engine on first opt-in so flipping the Settings
          // checkbox works even when the boot gate left it unloaded.
          void (async () => {
            const engine = this._measurementEngine ?? (await this._initMeasurementEngine());
            engine?.enable();
          })();
        } else {
          this._measurementEngine?.disable();
        }
      } else if (feature === 'collab') {
        // CollabEngine owns its own `collab.*` settings via SettingsBus; only
        // the master switch needs routing, and only to lazy-load on first use.
        if (value) {
          void this._initCollabEngine(true);
        } else {
          this._collabEngine?.disable();
        }
      } else if (feature === 'proximityEngine' && this._proximityEngine) {
        value
          ? this._proximityEngine.enable()
          : this._proximityEngine.disable();
      } else if (feature === 'groundGuide') {
        if (value) {
          this._initGroundGuide(true);
        } else {
          this._groundGuide?.disable();
        }
      } else if (feature === 'movementGuide') {
        if (value) {
          this._initMovementGuide(true);
        } else {
          this._movementGuide?.disable();
        }
      } else if (feature === 'nightMarch') {
        if (value) {
          this._initNightMarch(true);
        } else {
          this._nightMarch?.disable();
        }
      } else if (feature === 'movePlanner') {
        if (value) {
          this._initMovePlanner(true);
        } else {
          this._movePlanner?.disable();
        }
      } else if (feature === 'gunDeployment') {
        if (value) {
          this._initGunDeployment(true);
        } else {
          this._gunDeployment?.disable();
        }
      } else if (feature === 'adminArea') {
        if (value) {
          this._initAdminArea(true);
        } else {
          this._adminArea?.disable();
        }
      } else if (feature === 'aoiCheck') {
        if (value) {
          this._initAoiCheck(true);
        } else {
          this._aoiCheck?.disable();
        }
      } else if (feature === 'crossSection') {
        if (value) {
          this._initCrossSection(true);
        } else {
          this._crossSection?.disable();
        }
      } else if (feature === 'compare') {
        if (value) {
          this._initCompare(true);
        } else {
          this._compare?.disable();
        }
      } else if (feature === 'groundAppreciation') {
        if (value) {
          this._initGroundAppreciation(true);
        } else {
          this._groundAppreciation?.disable();
        }
      } else if (feature === 'wargame') {
        if (value) {
          this._initWargame(true);
        } else {
          this._wargame?.disable();
        }
      } else if (feature === 'platoonGuide') {
        if (value) {
          this._initPlatoonGuide(true);
        } else {
          this._platoonGuide?.disable();
        }
      } else if (feature === 'contextMenu') {
        value
          ? this._contextMenuManager.enable()
          : this._contextMenuManager.disable();
      } else if (feature === 'clipboard' && !value) {
        this._clipboardEngine.clear();
      } else if (feature === 'selectionQuickToolbar' && this._selectionActionPanel) {
        value
          ? this._selectionActionPanel.enable()
          : this._selectionActionPanel.disable();
      } else {
        console.log(`[SymbolEngine] Feature '${feature}' changed to ${value}`);
      }
    }

    if (fullPath.startsWith('measurement.') && this._measurementEngine) {
      const measureCfg = (settingsData as any).measurement ?? {};
      this._measurementEngine.setOptions({
          dist_unit: measureCfg.distUnit,
          area_unit: measureCfg.areaUnit,
          font_size: measureCfg.fontSize,
          font_color: measureCfg.fontColor,
          font_opacity: measureCfg.fontOpacity,
          line_color: measureCfg.lineColor,
          line_width: measureCfg.lineWidth,
          line_opacity: measureCfg.lineOpacity,
          show_bng: measureCfg.showBng,
          show_height: measureCfg.showHeight,
          show_width: measureCfg.showWidth,
          show_area: measureCfg.showArea,
          show_total: measureCfg.showTotal,
          show_segment: measureCfg.showSegment,
          show_extent: measureCfg.showExtent,
          show_line: measureCfg.showLine,
          show_last_seg_only: measureCfg.showLastSegOnly,
          slant_range: measureCfg.slantRange,
          magnetic_declination: measureCfg.magneticDeclination,
          speed_kmh: measureCfg.speedKmh,
          bearing_format: measureCfg.bearingFormat,
          auto_unit: measureCfg.autoUnit,
          preserve_labels_on_complete: measureCfg.preserveOnComplete,
          road_eta: measureCfg.roadEta
      });
      console.log(`[SymbolEngine] MeasurementEngine config updated from Settings.json`);
    }

    if (fullPath.startsWith('proximity.')) {
      // Update proximity engine config if it's running
      if (this._proximityEngine) {
        const key = path[path.length - 1];
        const config: any = {};

        // Map setting keys to ProximityEngine config
        const keyMap: Record<string, string> = {
          nearestVertex: 'nearestVertex',
          nearestCoordinate: 'nearestCoordinate',
          showDistance: 'showDistance',
          distanceUnit: 'distanceUnit',
          snapRadiusPx: 'snapRadiusPx',
          lineColor: 'lineColor',
          lineOpacity: 'lineOpacity',
          lineWidth: 'lineWidth',
          markerColor: 'markerColor',
          markerSize: 'markerSize',
          fontSize: 'fontSize',
          fontColor: 'fontColor',
        };

        const configKey = keyMap[key];
        if (configKey) {
          config[configKey] = value;
          this._proximityEngine.updateConfig(config);
          console.log(
            `[SymbolEngine] ProximityEngine config updated: ${configKey} =`,
            value,
          );
        }
      }
    }

    if (fullPath.startsWith('groundGuide.') && this._groundGuide) {
      this._groundGuide.setOptions((settingsData as any).groundGuide ?? {});
    }

    if (fullPath.startsWith('movementGuide.') && this._movementGuide) {
      this._movementGuide.setOptions((settingsData as any).movementGuide ?? {});
    }

    if (fullPath.startsWith('nightMarch.') && this._nightMarch) {
      this._nightMarch.setOptions((settingsData as any).nightMarch ?? {});
    }

    if (fullPath.startsWith('movePlanner.') && this._movePlanner) {
      this._movePlanner.setOptions((settingsData as any).movePlanner ?? {});
    }

    if (fullPath.startsWith('gunDeployment.') && this._gunDeployment) {
      this._gunDeployment.setOptions((settingsData as any).gunDeployment ?? {});
    }

    if (fullPath.startsWith('adminArea.') && this._adminArea) {
      this._adminArea.setOptions((settingsData as any).adminArea ?? {});
    }

    if (fullPath.startsWith('aoiCheck.') && this._aoiCheck) {
      this._aoiCheck.setOptions((settingsData as any).aoiCheck ?? {});
    }

    if (fullPath.startsWith('crossSection.') && this._crossSection) {
      this._crossSection.setOptions((settingsData as any).crossSection ?? {});
    }

    if (fullPath.startsWith('compare.') && this._compare) {
      this._compare.setOptions((settingsData as any).compare ?? {});
    }

    if (fullPath.startsWith('groundAppreciation.') && this._groundAppreciation) {
      this._groundAppreciation.setOptions((settingsData as any).groundAppreciation ?? {});
    }
    if (fullPath.startsWith('wargame.') && this._wargame) {
      this._wargame.setOptions((settingsData as any).wargame ?? {});
    }

    if (fullPath.startsWith('platoonGuide.') && this._platoonGuide) {
      this._platoonGuide.setOptions((settingsData as any).platoonGuide ?? {});
    }

    if (fullPath === 'features.analysisEngines') {
      if (!value) {
        this._analysisRegistry.destroyAll();
      } else {
        // User-initiated re-enable — build immediately so the next right-click
        // shows the Analysis submenu without an idle-callback delay.
        this._analysisRegistry.initAll(true);
      }
    }

    // Individual analysis engine toggles
    if (fullPath.startsWith('analysis.') && (settingsData as any).features?.analysisEngines !== false) {
      this._analysisRegistry.setEnabled(path[1] as any, !!value);
    }

    if (fullPath === 'features.mgrsEngine') {
      if (this._mgrsEngine) {
        value ? this._mgrsEngine.enable() : this._mgrsEngine.disable();
      } else if (value) {
        // Engine was disabled at startup — initialise it now
        this._initMGRSEngine();
      }
    }

    if (fullPath.startsWith('mgrs.') && this._mgrsEngine) {
      const mgrsCfg = (settingsData as any).mgrs ?? {};
      this._mgrsEngine.setOptions(mgrsCfg as MGRSEngineOptions);
    }

    if (fullPath === 'features.visualizationEngine') {
      if (this._visualizationEngine) {
        value ? this._visualizationEngine.enable() : this._visualizationEngine.disable();
      } else if (value) {
        this._initVisualizationEngine();
      }
    }

    if (fullPath === 'features.roadNetwork') {
      if (value) {
        // Turning ON: (re-)probe the backend, and only spin up the dependent
        // pieces (roads layer, Trafficability widget) once it actually answers.
        if (this._roadNetworkEngine) {
          this._roadNetworkEngine.updateConfig({ enabled: true });
          void this._roadNetworkEngine.ensureAvailable(true).then((up) => {
            if (!up) {
              console.info('[SymbolEngine] Road network still unreachable on re-toggle');
              return;
            }
            if ((settingsData as any).roadNetwork?.showRoadsLayer !== false) {
              void this._roadNetworkEngine!.showRoadsLayer();
            }
            this._initTrafficabilityEngine();
          });
        } else {
          // First-time init: probe is built in.
          this._initRoadNetworkEngine();
        }
      } else {
        // Turning OFF: tear down anything attached, but keep the engine instance
        // around so the next ON-toggle can just re-probe.
        if (this._roadNetworkEngine) {
          this._roadNetworkEngine.updateConfig({ enabled: false });
          this._roadNetworkEngine.hideRoadsLayer();
        }
        this._trafficabilityEngine?.close();
        this._contextMenuManager?.linkTrafficabilityEngine(null);
      }
    }

    if (fullPath.startsWith('roadNetwork.') && this._roadNetworkEngine) {
      const key = path[path.length - 1];
      if (key === 'showRoadsLayer') {
        value
          ? void this._roadNetworkEngine.showRoadsLayer()
          : this._roadNetworkEngine.hideRoadsLayer();
      } else {
        const rn = (settingsData as any).roadNetwork ?? {};
        this._roadNetworkEngine.updateConfig({
          naServerUrl: rn.naServerUrl,
          routeLayer: rn.routeLayer,
          serviceAreaLayer: rn.serviceAreaLayer,
          roadsLayerUrl: rn.roadsLayerUrl,
          roadsSublayerId: rn.roadsSublayerId,
          impedanceAttribute: rn.impedanceAttribute,
          impedanceUnits: rn.impedanceUnits,
          distanceAttribute: rn.distanceAttribute,
          classFieldName: rn.classFieldName,
          classifyRoutes: rn.classifyRoutes,
          classifySamples: rn.classifySamples,
          classifyToleranceM: rn.classifyToleranceM,
          timeoutMs: rn.timeoutMs,
          availabilityTtlMs: rn.availabilityTtlMs,
        });
      }
    }

    if (fullPath.startsWith('visualization.') && this._visualizationEngine) {
      const vizCfg = (settingsData as any).visualization ?? {};
      this._visualizationEngine.setOptions(vizCfg as VisualizationOptions);
    }

    if (fullPath === 'features.drawingCues' && this._drawingCueEngine) {
      value ? this._drawingCueEngine.enable() : this._drawingCueEngine.disable();
    }

    if (fullPath.startsWith('drawingCues.') && this._drawingCueEngine) {
      // Re-apply the entire drawingCues block from the (already-mutated) settingsData
      const cuesCfg = (settingsData as any).drawingCues ?? {};
      this._drawingCueEngine.setOptions(cuesCfg as DrawingCueOptions);
    }

    if (fullPath === 'logging.enabled') {
      EngineLogger.setEnabled(!!value);
    }

    // The Deployment Mgr's Build tab (PlanBuilder_Plan.md): on / off and its settings. onSettingChanged can run before
    // the settings tree is written, so the changed value is laid over the tree here.
    if (fullPath === 'features.planBuilder' || fullPath.startsWith('planBuilder.')) {
      const pb = JSON.parse(JSON.stringify((settingsData as any).planBuilder ?? {}));
      let on = (settingsData as any).features?.planBuilder === true;
      if (fullPath === 'features.planBuilder') on = value === true;
      else {
        let node = pb;
        for (const k of path.slice(1, -1)) node = node[k] = (node[k] && typeof node[k] === 'object') ? node[k] : {};
        node[path[path.length - 1]] = value;
      }
      this._deploymentBuilderEngine?.setBuild(on, pb);
    }

    if (fullPath === 'features.deploymentBuilder') {
      if (value && !this._deploymentBuilderEngine) {
        this._initDeploymentBuilderEngine();
      } else if (!value && this._deploymentBuilderEngine) {
        this._deploymentBuilderEngine.disable();
      } else if (value && this._deploymentBuilderEngine) {
        this._deploymentBuilderEngine.enable();
      }
    }

    if (fullPath === 'features.briefing') {
      if (value && !this._briefingEngine) {
        this._initBriefingEngine();
      } else if (!value && this._briefingEngine) {
        this._briefingEngine.disable();
      } else if (value && this._briefingEngine) {
        this._briefingEngine.enable();
      }
    }

    if (fullPath === 'features.screenAnchor') {
      if (value && !this._screenAnchorEngine) {
        this._initScreenAnchorEngine();
      } else if (!value && this._screenAnchorEngine) {
        this._screenAnchorEngine.disable();
      } else if (value && this._screenAnchorEngine) {
        this._screenAnchorEngine.enable();
      }
    }

    if (fullPath === 'size') {
      // Force-symbol marker size — resize every FPoint already on the map so the
      // setting drives existing symbols, not just newly drawn ones.
      this._applyForceSymbolSize(value);
    }

    if (fullPath === 'creationMode') {
      if (this._continuousTimeoutId !== null) {
        clearTimeout(this._continuousTimeoutId);
        this._continuousTimeoutId = null;
      }
      this._creationMode = value as 'single' | 'continuous';
      // Switching back to single from the settings UI must also tear down the
      // draw continuous mode already re-armed, not just stop future re-arms.
      if (this._creationMode === 'single') this._disarmActiveDraw();
    }

    if (fullPath === 'ui.theme') {
      ThemeManager.getInstance().setTheme(value);
    }

    if (fullPath === 'declutter.enabled') {
      if (value) this._declutterEngine?.enable();
      else this._declutterEngine?.disable();
    }

    if (fullPath === 'declutter.cluster.enabled') {
      if (value) this._clusterEngine?.enable();
      else this._clusterEngine?.disable();
    }

    if (fullPath === 'declutter.labels.enabled') {
      if (value) this._labelPlacer?.enable();
      else this._labelPlacer?.disable();
    }

    if (fullPath === 'declutter.disperse.enabled') {
      if (value) this._markerDisperser?.enable();
      else this._markerDisperser?.disable();
    }

    if (fullPath === 'declutter.ladder.enabled') {
      if (value) this._ladderEngine?.enable();
      else this._ladderEngine?.disable();
    }

    if (fullPath.startsWith('declutter.') && fullPath !== 'declutter.enabled') {
      this._declutterEngine?.refresh();
      if (fullPath.startsWith('declutter.cluster.')) this._clusterEngine?.refresh();
      if (fullPath.startsWith('declutter.labels.')) this._labelPlacer?.refresh();
      if (fullPath.startsWith('declutter.disperse.')) this._markerDisperser?.refresh();
      if (fullPath.startsWith('declutter.ladder.')) this._ladderEngine?.refresh();
    }

    // Emit event so other parts of the app can react
    this.emitEvent('settingChanged', { path: path.join('.'), value });
  }

  /**
   * Re-render every force (FPoint) symbol on the FORCE layer at the given marker
   * size. Called when the Settings-panel "Size" value changes so the setting
   * also drives symbols already on the map. Routed through {@link updateSymbol}
   * so geometry, amplifiers, angle and opacity are preserved; undo is suppressed
   * because — like every other settings change — a global resize is not an
   * undoable edit.
   */
  private _applyForceSymbolSize(size: number): void {
    const n = Number(size);
    if (!Number.isFinite(n) || n <= 0) return;

    const forceLayer = this._layerManager.getLayer(LAYER_NAMES.FORCE);
    if (!forceLayer) return;

    // Snapshot first — updateSymbol() removes and re-adds each graphic, which
    // would otherwise mutate the collection while we iterate it. (toArray()
    // already returns a fresh array.)
    const graphics = forceLayer.graphics.toArray();

    this._suppressEditUndoCount++;
    try {
      for (const graphic of graphics) {
        const de = (graphic.attributes as any)?.drawEssentials;
        const isFPoint =
          String(de?.SYM_GEO_TYPE ?? '').toLowerCase() === 'fpoint' ||
          de?.UEI === '1' ||
          de?.UEI === 1;
        if (!isFPoint) continue;
        if (Number(de?.extraSettings?.size) === n) continue; // already this size
        this.updateSymbol(graphic, { extraSettings: { size: n } });
      }
    } finally {
      this._suppressEditUndoCount = Math.max(0, this._suppressEditUndoCount - 1);
    }
  }

  // -----------------------------------------------------------------------
  // DeclutterEngine
  // -----------------------------------------------------------------------

  private _initDeclutterEngine(): void {
    this._declutterEngine = new DeclutterEngine(this._getView, this._layerManager);
    const d = (settingsData as any).declutter;
    if (d?.enabled === true) this._declutterEngine.enable();

    // ClusterEngine sits on top of DeclutterEngine — registers itself as a
    // solve step when enabled, dormant otherwise.
    this._clusterEngine = new ClusterEngine(
      this._getView,
      this._layerManager,
      this._declutterEngine,
    );
    if (d?.cluster?.enabled === true) this._clusterEngine.enable();

    // LabelPlacer — Maplex-style label placement with leader lines. Also
    // a solve step; dormant until enabled in settings.
    this._labelPlacer = new LabelPlacer(
      this._getView,
      this._layerManager,
      this._declutterEngine,
    );
    if (d?.labels?.enabled === true) this._labelPlacer.enable();

    // LadderEngine — vertical-stack ("flag halyard") alternative to the
    // radial disperser at high zoom. Same activation range as Disperse;
    // when both are enabled, ladder must claim qualifying stacks FIRST (via the
    // __ladderRung guard), so it must register its solve step before the
    // disperser. Solve steps run in registration order, so LadderEngine is
    // constructed + enabled ahead of MarkerDisperser below.
    this._ladderEngine = new LadderEngine(
      this._getView,
      this._layerManager,
      this._declutterEngine,
    );
    if (d?.ladder?.enabled === true) this._ladderEngine.enable();

    // MarkerDisperser — radial fan-out for symbols stacked at the same
    // point at high zoom. Complements clustering (which handles dense
    // scenes at low/mid zoom). Registered after Ladder so ladder wins shared stacks.
    this._markerDisperser = new MarkerDisperser(
      this._getView,
      this._layerManager,
      this._declutterEngine,
    );
    if (d?.disperse?.enabled === true) this._markerDisperser.enable();
  }

  // -----------------------------------------------------------------------
  // Undo / Redo — delegated to UndoRedoManager
  // -----------------------------------------------------------------------

  /** Push an undo entry and clear the redo stack. */
  public _pushUndo(entry: UndoEntry): void {
    this._undoRedoManager.push(entry);
  }

  /** Run `fn`; every undo entry it pushes becomes one entry labelled `label`. */
  public runUndoGroup<T>(label: string, fn: () => T): T {
    return this._undoRedoManager.group(label, fn);
  }

  /**
   * Remove symbols by `attributes.id` (so it survives collab/edit re-renders that
   * swap the Graphic instance), with their labels, as a single undoable step.
   * Returns how many were removed.
   */
  public removeGraphicsById(ids: string[], label = 'Remove Symbols'): number {
    const live = ids
      .map((id) => this._selectionEngine?.resolveLive(new Graphic({ attributes: { id } })) ?? null)
      .filter((r): r is { graphic: Graphic; layer: GraphicsLayer } => r !== null);
    if (live.length === 0) return 0;
    this.runUndoGroup(label, () => live.forEach(({ graphic }) => this.removeGraphic(graphic)));
    return live.length;
  }

  /** Snapshot the graphic's current geometry and CTRL_PTS before an edit begins. */
  private _capturePreEditSnapshot(
    graphic: Graphic,
    additionalGraphics: Graphic[],
    operationLabel: string,
  ): void {
    this._undoRedoManager.capturePreEditSnapshot(
      graphic,
      additionalGraphics,
      operationLabel,
    );
  }

  /** Undo the last operation. */
  public undo(): void {
    this._undoRedoManager.undo();
  }

  /** Redo the last undone operation. */
  public redo(): void {
    this._undoRedoManager.redo();
  }

  /** Number of operations available to undo. */
  public get undoCount(): number {
    return this._undoRedoManager.undoCount;
  }

  /** Current creation mode ('single' or 'continuous'). */
  public get creationMode(): 'single' | 'continuous' {
    return this._creationMode;
  }

  public set creationMode(mode: 'single' | 'continuous') {
    if (this._continuousTimeoutId !== null) {
      clearTimeout(this._continuousTimeoutId);
      this._continuousTimeoutId = null;
    }
    this._creationMode = mode;
    (settingsData as any).creationMode = mode;
    // Reverting to single must also kill the draw that continuous mode already
    // re-armed after the last symbol — otherwise the cursor keeps drawing.
    if (mode === 'single') this._disarmActiveDraw();
  }

  /**
   * Tear down the interactive draw session currently armed on the map and the
   * overlays initialize() turned on for it (proximity / drawing cues / drawing
   * flag). Continuous mode re-arms a fresh draw immediately after every symbol,
   * so every path that leaves continuous mode must call this or the cursor
   * stays live and the next click drops another unwanted symbol. Idempotent —
   * safe to call when nothing is armed.
   */
  private _disarmActiveDraw(): void {
    this._cancelActiveDraw();
    this._selectionEngine?.setDrawing(false);
    this._proximityEngine?.deactivate();
    this._drawingCueEngine?.deactivate();
    this._groundGuide?.deactivate();
    this._platoonGuide?.deactivate();
  }

  /** Stop continuous creation mode and revert to single. No-op if already single. */
  public stopContinuousMode(): void {
    if (this._creationMode !== 'continuous') return;
    if (this._continuousTimeoutId !== null) {
      clearTimeout(this._continuousTimeoutId);
      this._continuousTimeoutId = null;
    }
    this._creationMode = 'single';
    (settingsData as any).creationMode = 'single';
    this._lastDrawEssentials = null;
    this._lastAmplifier = null;
    this._disarmActiveDraw();
    this.emitEvent('creationModeChanged', { mode: 'single' });
    EngineLogger.success('Symbol Engine', 'Continuous mode stopped â€” reverted to single');
  }

  /** Number of operations available to redo. */
  public get redoCount(): number {
    return this._undoRedoManager.redoCount;
  }

  /** Label of the next undo operation, or null if the stack is empty. */
  public get nextUndoLabel(): string | null {
    return this._undoRedoManager.nextUndoLabel;
  }

  /** Label of the next redo operation, or null if the stack is empty. */
  public get nextRedoLabel(): string | null {
    return this._undoRedoManager.nextRedoLabel;
  }

  // -----------------------------------------------------------------------
  // Copy / Paste — delegated to ClipboardEngine
  // -----------------------------------------------------------------------

  /**
   * Copy a graphic to the internal clipboard.
   * Stores a deep clone of the graphic's geometry, symbol, and drawEssentials.
   */
  public copySymbol(graphic: Graphic): void {
    this._clipboardEngine.copy(graphic);
  }

  /**
   * Duplicate the current selection in place at a small offset (Ctrl+D). Reuses
   * the ClipboardEngine clone builder (so CTRL_PTS, labels and undo behave exactly
   * like copy/paste) but does NOT touch the clipboard. The new copies become the
   * selection, so repeated Ctrl+D stamps a row of duplicates.
   */
  public duplicateSelection(): void {
    if ((settingsData as any).features?.clipboard === false) return;
    const selected = this._selectionEngine.selectedGraphics;
    if (!selected || selected.length === 0) return;

    const sources = selected.map((g) => ({
      graphic: g,
      layerId:
        this._resolveGraphicLayer(g)?.id ?? (g as any).layer?.id ?? '',
    }));

    const pasted = this._clipboardEngine.duplicate(sources);
    if (!pasted || pasted.length === 0) return;

    // Select only the new copies so a follow-up Ctrl+D duplicates from here.
    this._selectionEngine.clearSelection();
    pasted.forEach((g) => this._selectionEngine.selectGraphic(g));
  }

  /**
   * True when the clipboard holds a graphic ready to paste.
   */
  public get hasClipboard(): boolean {
    return this._clipboardEngine.hasClipboard;
  }

  /**
   * Paste clipboard graphic(s) at targetPoint.
   * Single item: places its centroid at targetPoint.
   * Multiple items: preserves relative layout, collective centroid lands at targetPoint.
   * Returns the first pasted Graphic, or null if clipboard is empty.
   */
  public pasteSymbol(
    targetPoint: Point,
    expandDistance: number = 0,
    expandUnit: string = 'meters',
  ): Graphic | null {
    return this._clipboardEngine.paste(targetPoint, expandDistance, expandUnit);
  }

  /**
   * Show Paste Offset Dialog (Triggered by CTRL+SHIFT+V)
   */
  public _showPasteOffsetDialog(): void {
    this._clipboardEngine.showPasteOffsetDialog();
  }

  /**
   * Enter "paste mode" with expansion/contraction distance: the next map click pastes the clipboard graphic there.
   */
  public _activatePasteModeWithOffset(
    expandDistance: number,
    expandUnit: string,
  ): void {
    this._clipboardEngine.activatePasteModeWithOffset(
      expandDistance,
      expandUnit,
    );
  }

  /**
   * Enter "paste mode": the next map click pastes the clipboard graphic there.
   * Escape cancels paste mode.
   */
  public _activatePasteMode(): void {
    this._clipboardEngine.activatePasteMode();
  }


  public enrichSymbolOptions(options: SymbolOptions): SymbolOptions & {
    parsedSIDC?: ParsedSIDC;
    label?: string;
    text?: string;
  } {
    return SymbolMetadataService.enrich(options);
  }

  createLineSymbol(
    color: string = '#0000FF',
    width: number = 2,
  ): SimpleLineSymbol {
    return new SimpleLineSymbol({ color: new Color(color), width });
  }

  createFillSymbol(
    color = '#00FF00',
    outlineColor = '#000000',
    outlineWidth = 1,
  ): SimpleFillSymbol {
    return new SimpleFillSymbol({
      color: new Color(color),
      outline: new SimpleLineSymbol({
        color: new Color(outlineColor),
        width: outlineWidth,
      }),
    });
  }

  createPictureMarkerSymbol(
    url: string,
    width: number,
    height: number,
  ): PictureMarkerSymbol {
    return new PictureMarkerSymbol({ url, width, height });
  }

  addPointToLayer(geometry: Point): void {
    const layer = this._layerManager.getOrCreateLayer(LAYER_NAMES.FORCE);
    const symbol = this.createPointSymbol();
    const graphic = new Graphic({ geometry, symbol });
    layer.add(graphic);
  }

  addPictureMarkerAtCenter(
    url: string,
    width = 20,
    height = 20,
    view: MapView | SceneView,
  ): void {
    if (!view.center) return console.error('View center is not defined.');
    const geometry = view.center.clone();

    if (SymbolEngine.isView2D(view)) {
      this.addPictureMarkerFor2D(geometry, url, width, height);
    } else {
      this.addPictureMarkerFor3D(geometry, url, width, height);
    }
  }

  drawMilSymbolInteractively(
    drawEssentials: DrawEssentials,
    amplifier: Amplifier,
    attr: object,
  ): void {
    const sketchLayer = this._layerManager.getOrCreateLayer(LAYER_NAMES.SKETCH);
    const view = this.view;
    const sketchVM = new SketchViewModel({
      view,
      layer: sketchLayer,
      pointSymbol: this.generateForceSymbol(drawEssentials, amplifier, attr),
    });

    sketchVM.create('point');

    sketchVM.on('create', (event) => {
      if (event.state === 'active' && event.graphic?.geometry) {
        // Feed cursor position into the proximity/echelon-buffer pipeline
        document.dispatchEvent(
          new CustomEvent('onDrawProgress', {
            detail: {
              symbolType: 'milSymbol',
              currentGeometry: event.graphic.geometry,
              currentDrawEssentials: { AMPLIFIER: amplifier },
            },
            bubbles: true,
          }),
        );
      }
      if (event.state === 'complete') {
        const point = event.graphic.geometry as Point;
        this.addMilSymbolAtPoint(point, drawEssentials, amplifier, attr);
        sketchLayer.remove(event.graphic);
        sketchVM.destroy();
        this._proximityEngine?.deactivate();
        this._groundGuide?.deactivate();
        this._platoonGuide?.deactivate();
      }
      if (event.state === 'cancel') {
        this._proximityEngine?.deactivate();
        this._groundGuide?.deactivate();
        this._platoonGuide?.deactivate();
      }
    });
  }
  private addMilSymbolFor2D(
    geometry: Point,
    drawEssentials: DrawEssentials,
    amplifier: Amplifier,
    attr: object,
  ): void {
    const layer = this._layerManager.getSymbolLayer();
    const symbol = this.generateForceSymbol(drawEssentials, amplifier, attr);

    const graphic = new Graphic({ geometry, symbol, attributes: attr });
    layer.add(graphic);
  }

  addMilSymbolAtPoint(
    point: Point,
    drawEssentials: DrawEssentials,
    amplifier: Amplifier,
    attr: object,
  ): void {
    try {
      this.addMilSymbolFor2D(point, drawEssentials, amplifier, attr);
      /*
            if (SymbolEngine.isView2D(view)) {
                this.addMilSymbolFor2D(point, options, dataUrl, width, height);
            } else {
                this.addMilSymbolFor3D(point, options, dataUrl, width, height);
            }
            */
    } catch (err) {
      console.error('Error drawing milsymbol:', err);
    }
  }

  addMilSymbolAtCenter(options: SymbolOptions): void {
    if (!this.view.center) return console.error('View center is not defined.');
    const geometry = this.view.center.clone();

    try {
      this.addMilSymbolFor2D(geometry, options);

      /*
            if (SymbolEngine.isView2D(view)) {
                this.addMilSymbolFor2D(geometry, options, dataUrl, width, height);
            } else {
                this.addMilSymbolFor3D(geometry, options, dataUrl, width, height);
            }
             */
    } catch (error) {
      console.error('Error creating milsymbol:', error);
    }
  }

  protected svgToDataURL(svg: string): string {
    const encodedSVG = encodeURIComponent(svg);
    return `data:image/svg+xml;charset=utf-8,${encodedSVG}`;
  }

  protected addMilSymbolFor3D(
    geometry: Point,
    options: SymbolOptions,
  ): void {
    const layer = this._layerManager.getOrCreateLayer(LEGACY_MIL_SYMBOLS_LAYER_ID);
    const symbol = this.generateForceSymbol(options, 3);

    const graphic = new Graphic({
      geometry,
      symbol,
      attributes: {
        type: 'force',
      },
    });
    layer.add(graphic);
  }

  private addPictureMarkerFor2D(
    geometry: Point,
    url: string,
    width: number,
    height: number,
  ): void {
    const layer = this._layerManager.getOrCreateLayer(LAYER_NAMES.FORCE);
    const symbol = new PictureMarkerSymbol({ url, width, height });

    const graphic = new Graphic({
      geometry,
      symbol,
      attributes: {
        type: 'force',
      },
    });
    layer.add(graphic);
  }

  private addPictureMarkerFor3D(
    geometry: Point,
    url: string,
    width: number,
    height: number,
  ): void {
    const layer = this._layerManager.getOrCreateLayer(LAYER_NAMES.FORCE);

    const symbol = new PointSymbol3D({
      symbolLayers: [
        new IconSymbol3DLayer({
          resource: { href: url },
          size: width,
          anchor: 'bottom',
        }),
      ],
      verticalOffset: {
        screenLength: height,
        maxWorldLength: 500,
        minWorldLength: 50,
      },
    });

    const graphic = new Graphic({ geometry, symbol });
    layer.add(graphic);
  }

  applySymbol(
    graphic: Graphic,
    symbol: SimpleMarkerSymbol | SimpleLineSymbol | SimpleFillSymbol,
  ): void {
    graphic.symbol = symbol;
  }

  static isView2D(view: View): boolean {
    return view.type === '2d';
  }

  static isView3D(view: View): boolean {
    return view instanceof SceneView;
  }

  ensureMsAvailable(): void {
    // Check for both UEITypes.js and milsymbol.js
    if (typeof (window as any).MS === 'undefined') {
      throw new Error(
        'MS (UEITypes) library is not properly loaded or invalid.',
      );
    }

    console.log('MS (milsymbol.js) version:', (window as any).MS.version);
    console.log(
      'MS (milsymbol.js) standard:',
      (window as any).MS._STD2525 ? '2525' : 'APP6',
    );
    console.log(
      'MS (milsymbol.js) marker parts count:',
      (window as any).MS.getMarkerParts().length,
    );
  }

  /**
   * Cache for the expensive milsymbol → canvas → dataURL rasterisation.
   * Keyed on SIDC + size; re-used across draws of the same symbol class.
   * PictureMarkerSymbol instances are still constructed per call (cheap) so
   * ArcGIS isn't handed the same mutable symbol object twice.
   */
  private static _forceRasterCache: Map<
    string,
    { url: string; width: number; height: number; xoffset: number; yoffset: number }
  > = new Map();
  private static readonly _FORCE_RASTER_CACHE_MAX = 256;

  generateForceSymbol(
    drawEssentials: DrawEssentials,
    amplifier: Amplifier,
    attr: object,
  ): PictureMarkerSymbol | undefined {
    try {
      // Use milsymbol.js instead of UEITypes
      const sidc = amplifier.SIDC;
      if (!sidc) {
        console.error('SIDC is required for symbol generation');
        return undefined;
      }

      const size = drawEssentials.SIZE || 35;
      const cacheKey = `${sidc}|${size}`;
      const cached = SymbolEngine._forceRasterCache.get(cacheKey);
      if (cached) {
        return new PictureMarkerSymbol({
          url: cached.url,
          width: cached.width + 'px',
          height: cached.height + 'px',
          xoffset: cached.xoffset + 'px',
          yoffset: cached.yoffset + 'px',
        });
      }

      // Create milsymbol.js options
      const msOptions = {
        size,
      };

      // Generate the symbol using milsymbol.js
      const symbol = new window.MS.symbol(sidc, msOptions);

      symbol.getMarker();
      // Generate SVG
      const canvas = symbol.asCanvas();

      // Convert SVG to data URL
      const dataUrl = canvas.toDataURL();

      // Get symbol dimensions
      const width = symbol.width || 35;
      const height = symbol.height || 35;

      // Calculate offsets based on anchor point
      const anchor = symbol.markerAnchor || { x: width / 2, y: height / 2 };
      // px-space offsets so the milsymbol reference point (markerAnchor) lands on
      // the geometry. +x is right; ArcGIS yoffset is +up while the canvas anchor.y
      // is measured downward, so the y term is (anchor.y - height/2). Units are
      // appended as 'px' at construction to match width/height (bare numbers would
      // be interpreted as points and overshoot by ~33%).
      const xoffset = width / 2 - anchor.x;
      const yoffset = anchor.y - height / 2;

      const pictureMarkerSymbol = new PictureMarkerSymbol({
        url: dataUrl,
        width: width + 'px',
        height: height + 'px',
        xoffset: xoffset + 'px',
        yoffset: yoffset + 'px',
      });

      if (SymbolEngine._forceRasterCache.size >= SymbolEngine._FORCE_RASTER_CACHE_MAX) {
        const firstKey = SymbolEngine._forceRasterCache.keys().next().value;
        if (firstKey !== undefined) SymbolEngine._forceRasterCache.delete(firstKey);
      }
      SymbolEngine._forceRasterCache.set(cacheKey, {
        url: dataUrl,
        width,
        height,
        xoffset,
        yoffset,
      });

      return pictureMarkerSymbol;
    } catch (e) {
      console.error('Error generating force symbol with milsymbol.js:', e);
      return undefined;
    }
  }

  public initialize(
    drawEssentials: DrawEssentials,
    amplifier: Amplifier,
    isPassive?: boolean,
  ): void {
    try {
      if (isPassive === undefined) {
        isPassive = false;
      }

      // Cancel any pending continuous re-init from the previous draw
      if (this._continuousTimeoutId !== null) {
        clearTimeout(this._continuousTimeoutId);
        this._continuousTimeoutId = null;
      }

      // Store for continuous creation mode re-use
      if (!isPassive) {
        this._lastDrawEssentials = drawEssentials;
        this._lastAmplifier = amplifier;
        // Re-armed below only when this turns out to be an interactive freehand
        // draw; reset here so switching to a non-freehand tool clears the flag.
        this._freehandDrawArmed = false;
      }

      // A re-arm (param/size change, draw-type switch, …) tears down the
      // in-flight interactive-draw instance and builds a fresh one below,
      // whose Point/FPoint preview graphic starts life at view.center — not
      // under the cursor. Capture the outgoing instance's last cursor
      // position now (before it's destroyed) so it can be carried over onto
      // the new preview instead of visibly jumping to the map's center.
      const rearmPreviewPoint = !isPassive
        ? ((this._activeDrawSymbol as any)?.tempGraphic?.geometry ?? null)
        : null;

      // Close any active edit/move workflow before starting a new draw
      if (!isPassive) {
        this._closeActiveWorkflow();
        this._selectionEngine.setDrawing(true);
        // Arm proximity indicator for the upcoming draw session
        this._proximityEngine?.activate();
        // Arm drawing cue overlays for the upcoming draw session
        this._drawingCueEngine?.activate([...SYMBOL_LAYER_IDS]);
      }

      // Moved initialization of symbolData to constructor to avoid re-parsing
      // this.symbolData = JSON.parse(symData); // symData is already imported as JSON object

      // Ensure SIDC and currentSymbol are properly set before proceeding
      // This part assumes that SIDC and amplifier are already set up in a way that getSID/getSIDC return meaningful values
      // Or, they need to be passed into initialize if they vary per call.
      // For now, I'll use the dummy SIDC initialized in the constructor.
      // If you have a concrete SIDC instance, use that here.
      this.sidc = new SIDC(amplifier.SIDC); // Assuming Amplifier has a SIDC property and SIDC class can be instantiated this way.
      this.amplifier = amplifier; // Set the amplifier for later use

      // Snapshot the current draw session's identity so drawSymEnd() reads
      // from these stable copies even if initialize() is called again before
      // this draw completes (e.g. rapid re-pick or continuous mode).
      this._activeSIDC = this.sidc;
      this._activeAmplifier = this.amplifier;
      // Resolve the symbol's mobility profile and warm the terrain tiles so the
      // very first cursor move already has data (no-op when the guide is off).
      if (!isPassive) this._groundGuide?.prepareFor(amplifier.SIDC);
      if (!isPassive) this._platoonGuide?.prepareFor(amplifier.SIDC);

      const reqSID = this.sidc.getSID();
      const coSIDC = this.sidc.getSIDC();
      const symSet = coSIDC.substring(4, 6); // Changed substr to substring for correctness in modern JS

      // Find the current symbol definition
      this.currentSymbol = symbolData[symSet + reqSID];

      if (this.currentSymbol) {
        // Wrap the rest of the logic in this check
        const symbol = this.getSymbol(drawEssentials.IS_LINE);
        symbol.amplifier = amplifier;

        // Track the in-flight interactive draw so an abandoned draw (re-pick /
        // Escape / view switch) can deactivate() it and release its listeners.
        // Passive (plan-load / programmatic) placements complete synchronously
        // inside init(), so they don't need tracking here.
        if (!isPassive) {
          this._activeDrawSymbol = symbol;
        }

        /*
                // Set up event handlers
                this.endEvent = symbol.on("onDrawEnd", (data: any) => this.drawSymEnd(data));
                this.drawProgressEvent = symbol.on("onDrawProgress", (data: any) => this.symDrawProgress(data));
                this.drawClickEvent = symbol.on("onDrawClick", (data: any) => this.symDrawClick(data));
                this.drawBaseLineEndEvent = symbol.on("onBaseLineDrawEnd", (data: any) => this.baseLineDrawEnd(data));
                */

        let marker: any = null;

        if (drawEssentials.extraSettings !== undefined) {
          if (drawEssentials.extraSettings.textSize !== undefined) {
            settingsData.textSize = drawEssentials.extraSettings.textSize;
          }
        }

        // Make sure labelOptions is defined; assuming it might be part of SymbolEngine's state or a parameter
        // If labelOptions is not passed as a parameter to initialize, you need to decide how it's initialized.
        // For now, I'll keep it as `this.labelOptions = labelOptions || {};` and assume `labelOptions` is an existing variable in this scope.
        // If it's not, you'll need to pass it or define a default.
        // For the purpose of this snippet, let's assume it comes from `drawEssentials` or is a class property.
        this.labelOptions = drawEssentials.labelOptions || {};

        if (
          this.currentSymbol.SymGeoType === 'Point' ||
          this.currentSymbol.SymGeoType === 'FPoint'
        ) {
          marker = this.sidc.getMarker(
            symbol.symGeometricType,
            symbol.isObstacle,
            this.currentSymbol.Fill,
          );

          /*
                    extraSettings parameters is added to pass line width and force symbol size from interface, remove it and relevant conditions
                    to let SIDC class read settings from settings.json
                    */

          if (drawEssentials.extraSettings !== undefined) {
            // Changed 'extraSettings' to 'drawEssentials.extraSettings'
            if (this.currentSymbol.SymGeoType === 'Point') {
              if (drawEssentials.extraSettings.hasOwnProperty('lineWidth')) {
                marker.outline.width = drawEssentials.extraSettings.lineWidth;
              }

              if (drawEssentials.extraSettings.hasOwnProperty('size')) {
                drawEssentials.SIZE = drawEssentials.extraSettings.size;
              }

              if (drawEssentials.extraSettings.hasOwnProperty('opacity')) {
                marker.outline.color.a = drawEssentials.extraSettings.opacity;
                if (drawEssentials.SID !== '000110')
                  marker.color.a = drawEssentials.extraSettings.opacity;
                drawEssentials.opacity = drawEssentials.extraSettings.opacity;
              }
            }
            if (this.currentSymbol.SymGeoType === 'FPoint') {
              // The Settings-panel "Size" (settingsData.size) is the default
              // force-symbol marker size — but only for symbols that don't
              // declare their own per-symbol Size parameter. When the symbol
              // has one (every UEISymbol entry does), the ⛭/dock Parameters
              // box already seeded drawEssentials.extraSettings.size and that
              // explicit value must win over the global setting. Passive
              // re-renders (Morphix edits, plan loads, global resize) always
              // keep the size already baked into extraSettings.
              const hasOwnSizeParam = Array.isArray(this.currentSymbol.Parameters) &&
                this.currentSymbol.Parameters.some(
                  (p: any) => String(p?.value).toLowerCase() === 'size',
                );
              if (!isPassive && !hasOwnSizeParam) {
                const panelSize = Number((settingsData as any).size);
                if (Number.isFinite(panelSize) && panelSize > 0) {
                  drawEssentials.extraSettings.size = panelSize;
                }
              }

              if (drawEssentials.extraSettings.hasOwnProperty('size')) {
                drawEssentials.SIZE = drawEssentials.extraSettings.size; // Changed drawEssentials.size to drawEssentials.SIZE
              }

              if (drawEssentials.extraSettings.hasOwnProperty('opacity')) {
                drawEssentials.opacity = drawEssentials.extraSettings.opacity;
              }
            }
          }

          if (isPassive === true) {
            const deAny = drawEssentials as any;
            if (deAny.GEOM) {
              deAny.GEOM = this.reProject(
                deAny.GEOM,
                this.view.spatialReference,
              );
            }
            if (
              deAny.OPTIONS &&
              Object.prototype.hasOwnProperty.call(deAny.OPTIONS, 'GEOM') &&
              deAny.OPTIONS.GEOM
            ) {
              deAny.OPTIONS.GEOM = this.reProject(
                deAny.OPTIONS.GEOM,
                this.view.spatialReference,
              );
            }
          }

          symbol.init(
            drawEssentials,
            marker,
            this.sidc.getSID(),
            this.currentSymbol.Name,
            this.currentSymbol.Offset,
            this.sidc._sidc,
          );

          // Carry the previous instance's cursor position onto this rearmed
          // one (see rearmPreviewPoint above) — init() just started this
          // symbol's preview at view.center via startInteractiveDrawing().
          if (rearmPreviewPoint && (symbol as any).tempGraphic) {
            (symbol as any).tempGraphic.geometry = rearmPreviewPoint;
          }
        } else {
          marker = this.sidc.getMarker(
            symbol.symGeometricType,
            symbol.isObstacle,
          );

          /*
                    extraSettings parameters is added to pass line width and force symbol size from interface, remove it and relevant conditions
                    to let SIDC class read settings from settings.json
                    */
          if (drawEssentials.extraSettings !== undefined) {
            // Changed 'extraSettings' to 'drawEssentials.extraSettings'

            if (drawEssentials.extraSettings.hasOwnProperty('lineWidth')) {
              marker.width = drawEssentials.extraSettings.lineWidth;
            }

            if (drawEssentials.extraSettings.hasOwnProperty('opacity')) {
              marker.color.a = drawEssentials.extraSettings.opacity;
              drawEssentials.opacity = drawEssentials.extraSettings.opacity;
            }
          }

          // Freehand draw-style palette: override stroke colour/width and pass
          // fill intent to the symbol class. Only for interactive freehand draws
          // — passive placements (plan load / paste / programmatic) keep the
          // appearance baked into their loaded state.
          if (!isPassive && this.currentSymbol?.isFreeHand === '1') {
            // Armed for interactive freehand drawing — a drawStyle change now
            // (before the first point) re-arms this draw with the new style.
            this._freehandDrawArmed = true;
            const ds = (settingsData as any).drawStyle;
            if (ds) {
              if (ds.lineWidth != null) {
                marker.width = ds.lineWidth;
              }
              // Stroke dash pattern (solid/dash/dot/…). Only applied when set, so an
              // unset value keeps the SIDC-derived style. AutoShapeArrow's decorated
              // lines (border/pathway/road) override this in their own init().
              if (typeof ds.lineStyle === 'string' && ds.lineStyle) {
                marker.style = ds.lineStyle;
              }
              if (ds.useAffiliationColor === false && Array.isArray(ds.lineColor)) {
                marker.color = new Color([...ds.lineColor, marker.color?.a ?? 1]);
              }
              drawEssentials.FILL = ds.fill;
              drawEssentials.FILL_COLOR = Array.isArray(ds.fillColor)
                ? [...ds.fillColor]
                : undefined;
              drawEssentials.FILL_OPACITY = ds.fillOpacity;
            }
          }

          if (isPassive === true) {
            if (
              drawEssentials.hasOwnProperty('CTRL_PTS') &&
              drawEssentials.CTRL_PTS
            ) {
              for (var j = 0; j < drawEssentials.CTRL_PTS.length; j++) {
                drawEssentials.CTRL_PTS[j] = this.reProject(
                  drawEssentials.CTRL_PTS[j],
                  this.view.spatialReference,
                ); // Changed this.map to this.view
              }
            }

            if (
              drawEssentials.hasOwnProperty('BASE_LN_PTS') &&
              drawEssentials.BASE_LN_PTS
            ) {
              if (
                drawEssentials.BASE_LN_PTS.hasOwnProperty('startPt') &&
                drawEssentials.BASE_LN_PTS.startPt
              )
                drawEssentials.BASE_LN_PTS.startPt = this.reProject(
                  drawEssentials.BASE_LN_PTS.startPt,
                  this.view.spatialReference,
                ); // Changed this.map to this.view
              if (
                drawEssentials.BASE_LN_PTS.hasOwnProperty('midPt') &&
                drawEssentials.BASE_LN_PTS.midPt
              )
                drawEssentials.BASE_LN_PTS.midPt = this.reProject(
                  drawEssentials.BASE_LN_PTS.midPt,
                  this.view.spatialReference,
                ); // Changed this.map to this.view
              if (
                drawEssentials.BASE_LN_PTS.hasOwnProperty('endPt') &&
                drawEssentials.BASE_LN_PTS.endPt
              )
                drawEssentials.BASE_LN_PTS.endPt = this.reProject(
                  drawEssentials.BASE_LN_PTS.endPt,
                  this.view.spatialReference,
                ); // Changed this.map to this.view
            }
          }
          if (
            !isPassive &&
            this._stylusController.shouldEngage(this.currentSymbol)
          ) {
            if (this._stylusController.usesNativeDraw(this.currentSymbol)) {
              // Native/scrub paradigms: run the symbol's OWN interactive draw so
              // the real createSymbol preview + native baseline phase drive it,
              // then attach only a thin Finish/Cancel + touch-preview layer
              // (scrub adds a drag capture on top). Leave proximity/cue armed —
              // the native draw uses them like a mouse draw.
              symbol.init(drawEssentials, marker);
              this._stylusController.attachNative(symbol, this.currentSymbol);
            } else {
              // Legacy freehand/tap paradigms: bypass the symbol's mouse-centric
              // click/double-click handlers. The classic proximity + cue overlays
              // depend on hover / onDrawProgress, which begin() doesn't drive —
              // turn them off for this draw.
              this._proximityEngine?.deactivate();
              this._drawingCueEngine?.deactivate();
              this._stylusController.begin(
                symbol,
                marker,
                drawEssentials,
                this.currentSymbol,
              );
            }
          } else {
            symbol.init(drawEssentials, marker);
          }
        }

        // Passive placement (plan load / paste / programmatic) completes
        // synchronously inside init() above. Some line/area symbol classes
        // register their view listeners at the top of init() but their
        // immediate-placement path clears only the preview graphic, not the
        // listeners — release them here. deactivate() is null-guarded, only
        // clears the preview + handlers (never the placed graphic), and is a
        // no-op for classes that already cleaned up (UEI / tactical point).
        if (isPassive) {
          symbol.deactivate?.();
        }
      } else {
        console.warn(`Symbol data not found for SIDC part: ${symSet + reqSID}`);
      }
    } catch (e) {
      console.error('Error parsing labels for symbol generation', e);
    }
  }

  public getSymbol(isLine?: boolean): any {
    if (this.currentSymbol !== undefined) {
      this.mapper = new Mapper(this.currentSymbol.Class);
      const SymbolClass = this.mapper.getInstance();
      return new SymbolClass(this.view, isLine);
    } else {
      throw new Error('SIDC not found');
    }
  }

  /**
   * Project a Point to the specified spatial reference.
   * @param point The Point to project
   * @param spatialReference The target spatial reference
   * @returns The projected Point
   */
  public reProject(point: Point, spatialReference: SpatialReference): Point {
    if (!point || !spatialReference) return point;

    const srcWkid = point.spatialReference?.wkid ?? point.spatialReference?.latestWkid;
    const dstWkid = spatialReference.wkid ?? spatialReference.latestWkid;

    // Same SR (or unknown on both) -> keep as-is.
    if (
      (srcWkid !== undefined && dstWkid !== undefined && srcWkid === dstWkid) ||
      (srcWkid === undefined && dstWkid === undefined)
    ) {
      return point;
    }

    // Plan import path is usually WGS84 -> WebMercator.
    if (srcWkid === 4326 && (dstWkid === 3857 || dstWkid === 102100)) {
      const projected = webMercatorUtils.geographicToWebMercator(point) as Point;
      if (projected) return projected;
    }

    // Handle reverse conversion when needed.
    if (
      (srcWkid === 3857 || srcWkid === 102100) &&
      dstWkid === 4326
    ) {
      const projected = webMercatorUtils.webMercatorToGeographic(point) as Point;
      if (projected) return projected;
    }

    // Arbitrary SR pair (UTM, State Plane, non-default geographic, ...): use the
    // general projection operator (pre-loaded in the constructor). execute() is
    // synchronous once loaded, so initialize() stays synchronous.
    if (projectOperator.isLoaded()) {
      try {
        const projected = projectOperator.execute(point, spatialReference) as Point | null;
        if (projected) return projected;
        EngineLogger.error(
          'Symbol Engine',
          `reProject ${srcWkid} -> ${dstWkid} returned no geometry; left in source SR (symbol may misplace).`,
        );
      } catch (e) {
        EngineLogger.error(
          'Symbol Engine',
          `reProject ${srcWkid} -> ${dstWkid} failed: ${(e as Error)?.message ?? String(e)}; left in source SR.`,
        );
      }
    } else {
      EngineLogger.error(
        'Symbol Engine',
        `Cannot reproject ${srcWkid} -> ${dstWkid}: projection engine not ready; geometry left in source SR (symbol may misplace).`,
      );
    }

    // No silent retag: never stamp the target SR onto unconverted coordinates —
    // that silently misplaces symbols. Preserve the original point + SR instead.
    return point;
  }

  createSymbolCacheKey(options: SymbolOptions, scaleFactor: number): string {
    const relevantOptions = {
      sidc: options.sidc,
      scaleFactor,
      quantity: options.quantity,
      staffComments: options.staffComments,
      additionalInformation: options.additionalInformation,
      type: options.type,
      dtg: options.dtg,
      location: options.location,
      outlineColor: options.outlineColor,
      outlineWidth: options.outlineWidth,
    };

    return JSON.stringify(relevantOptions);
  }

  private drawSymEnd(event: any): void {
    try {
      const suppressLifecycle = this._suppressDrawLifecycleCount > 0;
      // Handle both event types - extract common properties
      const { geometry, marker, drawEssentials, symbolType } = event;

      // Validation from handleDrawEnd
      if (!geometry || !marker) {
        console.warn('Missing geometry or marker in draw end event');
        this._selectionEngine.setDrawing(false);
        return;
      }

      // Handle different geometry types
      let symbol;
      if (
        geometry.type === 'point' ||
        geometry.type === 'polyline' ||
        geometry.type === 'polygon'
      ) {
        symbol = marker;
      } else {
        console.error('Unhandled geometry type:', geometry.type);
        return;
      }

      // Ground Guide: stamp the terrain verdict on the graphic and, in
      // enforce mode, refuse a placement the rules forbid. Plan load / paste /
      // programmatic placements (lifecycle suppressed or carrying a pending id)
      // are replays of existing data and are never checked or blocked.
      let groundGuideStamp: any = null;
      if (this._groundGuide?.isActive && !suppressLifecycle && !this._pendingAttrs) {
        const check = this._groundGuide.checkCommit(geometry, drawEssentials);
        if (!check.allow) {
          this.isDrawing = false;
          this._selectionEngine.setDrawing(false);
          this._freehandDrawArmed = false;
          EngineLogger.error('Symbol Engine', `Placement refused — ${check.verdict.message}`);
          return;
        }
        groundGuideStamp = check.stamp;
      }

      // Create the graphic
      const graphic = new Graphic({
        geometry: geometry,
        symbol: symbol,
      });
      this.isDrawing = false;
      this._selectionEngine.setDrawing(false);
      // Draw completed — no armed freehand draw to re-style anymore.
      this._freehandDrawArmed = false;

      // Generate a temporary ID
      const tempId = this.generateUUID();

      // Set up drawEssentials and attributes
      if (drawEssentials) {
        // Set SIDC if we have it — read from the per-draw snapshot so a
        // subsequent initialize() (rapid re-pick / continuous mode) cannot
        // replace the in-flight draw's identity before drawSymEnd fires.
        if (this._activeSIDC && this._activeSIDC.getSIDC) {
          drawEssentials.SIDC = this._activeSIDC.getSIDC();
        }

        // Set AMPLIFIER if we have it (same snapshot rationale as above)
        if (this._activeAmplifier) {
          drawEssentials.AMPLIFIER = this._activeAmplifier;
        }

        graphic.set('drawEssentials', drawEssentials);
      }

      // Set up graphic attributes - handle both old style (this.attrs) and new style
      const attrs: any = {
        drawEssentials: drawEssentials,
        type: symbolType || 'symbol',
      };

      // Handle ID assignment â€” use pending ID from load/paste, else generate new
      if (this._pendingAttrs?.symbolId) {
        attrs.id = this._pendingAttrs.symbolId;
        this._pendingAttrs = null;
      } else if ((this as any).attrs?.symbolId != null) {
        attrs.id = (this as any).attrs.symbolId;
      } else {
        attrs.id = tempId;
      }

      // Merge additional attributes if they exist
      if ((this as any).attrs) {
        Object.assign(attrs, (this as any).attrs);
      }

      if (groundGuideStamp) attrs.groundGuide = groundGuideStamp;

      graphic.attributes = attrs;
      graphic.set('id', attrs.id);

      // Route completed graphics to the same logical layer used while drawing.
      // Without this, all final graphics land in ForceSymbolsLayer and inherit
      // force-point render settings such as 3D lift.
      const graphicsLayer = this.getDrawEndLayer(drawEssentials, geometry);
      graphicsLayer.add(graphic);
      this._lastCreatedGraphic = graphic;
      console.info('Symbol Added');
      // Ground Guide: the way out by road for the placed symbol (one background request; traffic.access).
      if (groundGuideStamp) this._groundGuide?.afterPlace(graphic);

      // Minefield-style polygons render through PictureFillSymbol in 2D, but
      // SceneView refuses it. The symbol class has already stamped texture
      // metadata onto drawEssentials; emit the textured Mesh child here so
      // the same PNG pattern shows in 3D.
      if (
        geometry?.type === 'polygon' &&
        getMinefieldTextureMetadata(drawEssentials)
      ) {
        syncMinefieldTextureGraphic(graphicsLayer, graphic, this._getView());
      }

      // Push undo entry for the Add operation
      const symLabel = drawEssentials?.SYM_NAME
        ? drawEssentials.SYM_NAME
        : 'Symbol';
      const annotationLayer = this._layerManager.getOrCreateLayer(
        LAYER_NAMES.ANNOTATION_LAYER,
      );
      if (this._suppressNextAddUndoCount > 0) {
        this._suppressNextAddUndoCount--;
      } else {
        this._pushUndo({
          label: `Add ${symLabel}`,
          undo: () => {
            removeMinefieldTextureForGraphic(graphicsLayer, graphic);
            graphicsLayer.remove(graphic);
            AnnotationEngine.deAnnotate(annotationLayer, attrs.id);
          },
          redo: () => {
            graphicsLayer.add(graphic);
            syncMinefieldTextureGraphic(graphicsLayer, graphic, this._getView());
            if (drawEssentials?.AMPLIFIER) {
              AnnotationEngine.annotate(
                annotationLayer,
                geometry,
                drawEssentials.AMPLIFIER,
                drawEssentials,
                attrs.id,
                settingsData.textSize,
                drawEssentials.ISFHAND || 0,
                this.labelOptions || {},
                {},
              );
            }
          },
        });
      }

      // Handle annotation if drawEssentials and amplifier are available
      if (drawEssentials && drawEssentials.AMPLIFIER) {
        const isFreeHand = drawEssentials.ISFHAND || 0;
        drawEssentials.labelOptions = this.labelOptions;

        const options = this.getOpacityValue(graphic);

        // Get the annotation layer from LayerManager
        const annotationLayer = this._layerManager.getOrCreateLayer(
          LAYER_NAMES.ANNOTATION_LAYER,
        );

        AnnotationEngine.annotate(
          annotationLayer,
          geometry,
          drawEssentials.AMPLIFIER,
          drawEssentials,
          attrs.id,
          settingsData.textSize,
          isFreeHand,
          this.labelOptions || {},
          options,
        );
      }

      // Clean up opacity if it exists
      if (drawEssentials && drawEssentials.hasOwnProperty('opacity')) {
        delete drawEssentials.opacity;
      }

      if (!suppressLifecycle) {
        EngineLogger.success(
          'Symbol Engine',
          `Symbol placed â€” ${symbolType || geometry.type} added to map`,
        );
      }
      console.log('Graphic added to layer:', {
        id: attrs.id,
        geometryType: geometry.type,
        symbolType: symbolType || 'unknown',
      });

      // Emit custom events for further processing
      if (!suppressLifecycle) {
        this.emit('symDrawEnd', {
          isDone: 'done',
          drawEssentials: drawEssentials,
          id: attrs.id,
          graphic: graphic,
        });

        this.emitEvent('symbolCreated', {
          graphic: graphic,
          id: attrs.id,
          drawEssentials: drawEssentials,
          isDone: 'done',
        });
      }

      // Continuous creation mode â€” re-initialize with same symbol immediately
      if (
        !suppressLifecycle &&
        this._creationMode === 'continuous' &&
        this._lastDrawEssentials &&
        this._lastAmplifier
      ) {
        this._continuousTimeoutId = setTimeout(() => {
          this._continuousTimeoutId = null;
          this.initialize(this._lastDrawEssentials!, this._lastAmplifier!);
        }, 0);
      }
    } catch (error) {
      console.error('Error in drawSymEnd:', error);
    }
  }

  private getDrawEndLayer(drawEssentials: any, geometry: any): GraphicsLayer {
    const symGeoType = String(drawEssentials?.SYM_GEO_TYPE ?? '').toLowerCase();
    const isUei = drawEssentials?.UEI === '1' || drawEssentials?.UEI === 1;

    if (isUei || symGeoType === 'fpoint') {
      return this._layerManager.getOrCreateLayer(LAYER_NAMES.FORCE);
    }

    if (symGeoType === 'point' || geometry?.type === 'point') {
      return this._layerManager.getOrCreateLayer(LAYER_NAMES.TACT_PT);
    }

    return this._layerManager.getOrCreateLayer(LAYER_NAMES.TACT);
  }

  /**
   * Programmatically update an existing symbol from a host program's own UI.
   *
   * Applies a partial {@link MorphixSymbolPatch} to the symbol's current state and
   * re-renders it through the same pipeline the interactive editor uses. Geometry
   * (GEOM / CTRL_PTS) is preserved untouched. Returns the new Graphic, or null if
   * the patch could not be applied (e.g. invalid SIDC).
   *
   * @example
   * // Point/Line/Area amplifier edit
   * symbolEngine.updateSymbol(graphic, { amplifier: { UNIQUE_DESIG: 'TF-9' }, drawEssentials: { opacity: 0.6 } });
   * // Force (FPoint) symbol — edits flow through the milsymbol OPTIONS object
   * symbolEngine.updateSymbol(graphic, { options: { uniqueDesignation: 'A Coy' }, extraSettings: { size: 40 } });
   */
  public updateSymbol(
    graphic: Graphic,
    patch: MorphixSymbolPatch,
  ): Graphic | null {
    return this._morphixEngine.update(this._liveGraphic(graphic), patch);
  }

  /** Read a symbol's current editable state (kind, sidc, amplifier, options, …) without opening the editor. */
  public getSymbolState(graphic: Graphic): MorphixSymbolSnapshot {
    return this._morphixEngine.getSymbolState(this._liveGraphic(graphic));
  }

  /**
   * The name a planner would call a symbol: unique designation + catalog name +
   * echelon from the SIDC ("16 Inf Div", "22 Armr Regt", "Battle Posn A (Coy)"),
   * with its side / higher formation in `sub` ("En · of 1 Corps"). Shown in the
   * selection pop-up; null for a graphic that is not a catalog symbol.
   */
  public describeSymbol(graphic: Graphic): SymbolTitle | null {
    if (!graphic) return null;
    try {
      const st = this.getSymbolState(graphic);
      const desig = st.amplifier?.UNIQUE_DESIG || st.options?.uniqueDesignation || '';
      if (!st.symbolName && !desig) return null;
      return symbolTitle({
        sidc: st.sidc,
        name: st.symbolName,
        desig,
        higher: st.amplifier?.HIGHER_FORM || st.options?.higherFormation || '',
        echelon: st.drawEssentials?.ECHELON,
      });
    } catch {
      return null;
    }
  }

  /** Open the built-in Morphix symbol editor modal for a graphic. */
  public openSymbolEditor(graphic: Graphic): void {
    this._morphixEngine.open(this._liveGraphic(graphic));
  }

  /**
   * Map a possibly-stale Graphic onto the instance currently on the map.
   *
   * Every re-render removes the old Graphic and builds a NEW one that reuses
   * `attributes.id` — applyMorphixEdit below does it, and so does
   * MapSync.applySymbol whenever collaboration rebuilds a symbol. A host UI that
   * holds a symbol across such a rebuild (the harness Symbol Details dock, the
   * Morphix modal) would otherwise keep patching a dangling object:
   * applyMorphixEdit finds no layer for it and throws, so with collab on every
   * edit after the first sync silently did nothing. Falls back to the given
   * instance when nothing matches, leaving the collab-off path unchanged.
   */
  private _liveGraphic(graphic: Graphic): Graphic {
    return this._selectionEngine?.resolveLive(graphic)?.graphic ?? graphic;
  }

  /**
   * Resolve the GraphicsLayer a graphic currently lives in. The ArcGIS SDK sets
   * `graphic.layer` when a graphic is added to a GraphicsLayer; `graphic.origin`
   * is only populated for features originating from a FeatureLayer query and has
   * no `.layer`, so relying on it leaves drawn/selected symbols "unattached".
   * Falls back to `origin.layer` (legacy) and finally a scan of the symbol layers.
   */
  private _resolveGraphicLayer(graphic: Graphic): GraphicsLayer | null {
    if (!graphic) return null;

    const direct = (graphic as any).layer as GraphicsLayer | null;
    if (direct) return direct;

    const fromOrigin = ((graphic as any).origin?.layer ?? null) as GraphicsLayer | null;
    if (fromOrigin) return fromOrigin;

    for (const id of SYMBOL_LAYER_IDS) {
      const layer = this._layerManager.getLayer(id);
      if (layer && layer.graphics?.includes(graphic)) return layer;
    }
    return null;
  }

  public applyMorphixEdit(
    graphic: Graphic,
    editedState: MorphixEditedState,
  ): Graphic | null {
    // The caller's reference may be stale (see _liveGraphic). resolveLive also
    // reports the layer it actually found the graphic in, which is sounder than
    // _resolveGraphicLayer's unverified origin.layer fast path.
    const resolved = this._selectionEngine?.resolveLive(graphic) ?? null;
    const oldGraphic = resolved?.graphic ?? graphic;
    const oldLayer = resolved?.layer ?? this._resolveGraphicLayer(oldGraphic);
    if (!oldLayer) {
      throw new Error('Selected symbol is not attached to a graphics layer.');
    }

    const oldId = oldGraphic.attributes?.id || this.generateUUID();
    const oldAttrs = { ...(oldGraphic.attributes || {}) };
    const oldDe = oldAttrs.drawEssentials;
    const targetLayer = oldLayer;
    const annotationLayer = this._layerManager.getOrCreateLayer(
      LAYER_NAMES.ANNOTATION_LAYER,
    );

    const nextAttrs = {
      ...oldAttrs,
      ...editedState.attributes,
      id: oldId,
      symbolId: oldAttrs.symbolId,
      sidc: editedState.sidc,
      type: oldAttrs.type || 'symbol',
      drawEssentials: editedState.drawEssentials,
    };
    Object.keys(nextAttrs).forEach((key) => {
      if ((nextAttrs as any)[key] === undefined) delete (nextAttrs as any)[key];
    });

    const previousAttrs = (this as any).attrs;
    const previousPendingAttrs = this._pendingAttrs;
    const suppressBefore = this._suppressDrawLifecycleCount;

    try {
      AnnotationEngine.deAnnotate(annotationLayer, oldId);
      oldLayer.remove(oldGraphic);

      this._lastCreatedGraphic = null;
      this._pendingAttrs = { symbolId: oldId };
      (this as any).attrs = nextAttrs;
      this._suppressDrawLifecycleCount++;
      this._suppressNextAddUndoCount++;

      this.initialize(
        editedState.drawEssentials,
        editedState.amplifier,
        true,
      );

      const newGraphic =
        this._lastCreatedGraphic ||
        Array.from(this._layerManager.getSymbolLayer().graphics).find(
          (g: any) => g.attributes?.id === oldId,
        ) ||
        null;

      this._suppressDrawLifecycleCount = suppressBefore;
      this._pendingAttrs = previousPendingAttrs;
      (this as any).attrs = previousAttrs;

      if (!newGraphic) {
        oldLayer.add(oldGraphic);
        if (oldDe?.AMPLIFIER) {
          AnnotationEngine.annotate(
            annotationLayer,
            oldGraphic.geometry as any,
            oldDe.AMPLIFIER,
            oldDe,
            oldId,
            settingsData.textSize,
            oldDe.ISFHAND || 0,
            oldDe.labelOptions || this.labelOptions || {},
            {},
          );
        }
        throw new Error('Edited symbol could not be rendered.');
      }

      const createdLayer = this._resolveGraphicLayer(newGraphic);
      if (createdLayer && createdLayer !== targetLayer) {
        createdLayer.remove(newGraphic);
        targetLayer.add(newGraphic);
      }

      newGraphic.attributes = nextAttrs;
      newGraphic.set('id', oldId);
      // The symbol the user is editing was just replaced by a new Graphic. If it
      // was selected, hand the selection (and its highlight, which is bound to
      // the removed instance) over to the replacement — otherwise editing a
      // selected symbol visibly deselects it on every keystroke.
      this._selectionEngine?.rebaseSelection(oldId, newGraphic);
      if ((editedState.drawEssentials as any)?.AMPLIFIER) {
        AnnotationEngine.deAnnotate(annotationLayer, oldId);
        AnnotationEngine.annotate(
          annotationLayer,
          newGraphic.geometry as any,
          (editedState.drawEssentials as any).AMPLIFIER,
          editedState.drawEssentials,
          oldId,
          settingsData.textSize,
          editedState.drawEssentials.ISFHAND || 0,
          editedState.drawEssentials.labelOptions || this.labelOptions || {},
          {},
        );
      }

      if (this._suppressEditUndoCount === 0) {
      this._pushUndo({
        label: 'Edit Symbol Details',
        undo: () => {
          targetLayer.remove(newGraphic);
          AnnotationEngine.deAnnotate(annotationLayer, oldId);
          oldGraphic.attributes = oldAttrs;
          targetLayer.add(oldGraphic);
          if (oldDe?.AMPLIFIER) {
            AnnotationEngine.annotate(
              annotationLayer,
              oldGraphic.geometry as any,
              oldDe.AMPLIFIER,
              oldDe,
              oldId,
              settingsData.textSize,
              oldDe.ISFHAND || 0,
              oldDe.labelOptions || this.labelOptions || {},
              {},
            );
          }
        },
        redo: () => {
          targetLayer.remove(oldGraphic);
          AnnotationEngine.deAnnotate(annotationLayer, oldId);
          targetLayer.add(newGraphic);
          if ((editedState.drawEssentials as any)?.AMPLIFIER) {
            AnnotationEngine.annotate(
              annotationLayer,
              newGraphic.geometry as any,
              (editedState.drawEssentials as any).AMPLIFIER,
              editedState.drawEssentials,
              oldId,
              settingsData.textSize,
              editedState.drawEssentials.ISFHAND || 0,
              editedState.drawEssentials.labelOptions || this.labelOptions || {},
              {},
            );
          }
        },
      });
      }

      this._groundGuide?.recheck([newGraphic]);
      this.emitEvent('symbolDetailsEdited', {
        graphic: newGraphic,
        id: oldId,
        drawEssentials: editedState.drawEssentials,
      });

      return newGraphic;
    } catch (error) {
      this._suppressDrawLifecycleCount = suppressBefore;
      this._pendingAttrs = previousPendingAttrs;
      (this as any).attrs = previousAttrs;
      if (this._suppressNextAddUndoCount > 0) this._suppressNextAddUndoCount--;
      throw error;
    }
  }

  private getOpacityValue(graphic: Graphic): { opacity?: number } {
    const options: { opacity?: number } = {};
    if (
      graphic.geometry.type === 'polyline' ||
      graphic.geometry.type === 'polygon'
    ) {
      const symbol = graphic.symbol as SimpleLineSymbol; // Or SimpleFillSymbol
      if (symbol && symbol.color) {
        options.opacity = symbol.color.a;
      }
    } else if (graphic.attributes?.drawEssentials?.SYM_GEO_TYPE === 'Point') {
      const symbol = graphic.symbol as SimpleMarkerSymbol;
      if (symbol && symbol.outline?.color) {
        options.opacity = symbol.outline.color.a;
      }
    }
    return options;
  }

  private symDrawProgress(event: {
    currentDrawEssentials: DrawEssentials;
    currentGeometry: any;
    currentMarker: any;
  }): void {
    this.emit('symDrawProgress', {
      currentDrawEssentials: event.currentDrawEssentials,
      currentGeometry: event.currentGeometry,
      currentMarker: event.currentMarker,
    });
  }

  private symDrawClick(event: { currentPts: Point[] }): void {
    this.emit('symDrawClick', {
      currentPts: event.currentPts,
    });
  }

  private baseLineDrawEnd(event: { currentPts: Point[] }): void {
    this.emit('baseLineDrawEnd', {
      currentPts: event.currentPts,
    });
  }

  /**
   * Test method to demonstrate milsymbol.js integration
   * This replicates the functionality from main.ts
   */
  public testMilSymbol(): void {
    console.log('Testing milsymbol.js integration in SymbolEngine...');

    // Check if MS object is available
    if (typeof window.MS === 'undefined') {
      console.error('MS object not found. Make sure milsymbol.js is loaded.');
      return;
    }

    console.log('MS version:', window.MS.version);
    console.log('MS standard:', window.MS._STD2525 ? '2525' : 'APP6');
    console.log('MS marker parts count:', window.MS.getMarkerParts().length);
    console.log(
      'MS color modes available:',
      Object.keys(window.MS._colorModes || {}),
    );

    // Test creating a simple military symbol
    //const sidc = "130310001412050000000000000000"; // User-provided SIDC
    const sidc = '10121000001205000000'; // User-provided SIDC
    //
    const options = {
      size: 60,
    };

    try {
      // Generate the symbol using the correct API
      const symbol = new window.MS.symbol(sidc, options);
      console.log('Generated symbol:', symbol);

      // Check if symbol was created properly
      if (!symbol) {
        console.error('Failed to create symbol object');
        return;
      }

      // Get symbol properties
      const properties = symbol.getProperties();
      console.log('Symbol properties:', properties);

      // Initialize the marker to generate drawInstructions
      symbol.getMarker();
      console.log(
        'Marker initialized, drawInstructions length:',
        symbol.drawInstructions?.length || 0,
      );
      console.log('DrawInstructions:', symbol.drawInstructions);
      console.log('Symbol properties after getMarker:', symbol.properties);
      console.log('Symbol colors after getMarker:', symbol.colors);

      // Test color modes
      const lightColors = window.MS.getColorMode('Light');
      console.log('Light color mode:', lightColors);

      // Test dash arrays
      const dashArrays = window.MS.getDashArrays();
      console.log('Dash arrays:', dashArrays);

      // Test setting a new standard
      const standardSet = window.MS.setStandard('2525');
      console.log('Standard set to 2525:', standardSet);

      // Create a test graphic on the map
      const view = this.view;
      if (view && symbol) {
        // Create a graphics layer for test symbols
        let testLayer = view.map.findLayerById(
          'testSymbolLayer',
        ) as GraphicsLayer;
        if (!testLayer) {
          testLayer = new GraphicsLayer({ id: 'testSymbolLayer' });
          view.map.add(testLayer);
        }

        // Get SVG string from the symbol
        const svgString = symbol.asSVG();
        console.log('Generated SVG:', svgString);

        // Convert SVG to data URL for PictureMarkerSymbol.
        // Unicode-safe — btoa() throws on non-Latin-1 (e.g. Urdu) label text.
        const dataUrl = Utils.svgToDataUrl(svgString);

        // Create a point at the center of the view
        const center = view.center;
        const point = new Point({
          longitude: center.longitude,
          latitude: center.latitude,
          spatialReference: view.spatialReference,
        });

        // Create the symbol
        const pictureSymbol = new PictureMarkerSymbol({
          url: dataUrl,
          width: '35px',
          height: '35px',
        });

        // Create and add the graphic
        const graphic = new Graphic({
          geometry: point,
          symbol: pictureSymbol,
          attributes: {
            type: 'testSymbol',
            sidc: sidc,
            description:
              'Test military symbol created with milsymbol.js in SymbolEngine',
          },
        });

        testLayer.add(graphic);
        console.log(
          'Test symbol added to map at center point from SymbolEngine',
        );
      }
    } catch (error) {
      console.error('Error testing milsymbol.js in SymbolEngine:', error);
    }
  }

  /** Complete symbol catalogue. Delegated to SymbolMetadataService. */
  public getSymbolData(): any {
    return SymbolMetadataService.getData();
  }

  /** Lookup a symbol definition by key. Delegated to SymbolMetadataService. */
  public getSymbolByKey(key: string): any {
    return SymbolMetadataService.getByKey(key);
  }

  /**
   * Autocomplete list of { key, name } entries. Delegated to SymbolMetadataService.
   * Auto Shapes are gated behind Settings.json `features.autoShapes` (default on).
   */
  public getSymbolNamesForAutocomplete(): Array<{ key: string; name: string }> {
    const includeAutoShapes =
      (settingsData as any).features?.autoShapes !== false;
    return SymbolMetadataService.getNamesForAutocomplete(includeAutoShapes);
  }

  // -----------------------------------------------------------------------
  // Feature 5 â€” Save / Load Symbol Configurations
  // -----------------------------------------------------------------------

  private _serializePoint(pt: any): object | null {
    if (!pt) return null;
    return {
      x: pt.x,
      y: pt.y,
      spatialReference: pt.spatialReference?.toJSON?.() ?? pt.spatialReference,
    };
  }

  /**
   * Serialize a single graphic to a plain JSON-safe object.
   * Saves CTRL_PTS / BASE_LN_PTS for line/area symbols and GEOM for point symbols.
   * On load these are fed back into initialize(isPassive=true) so the symbol is
   * reconstructed through the same rendering pipeline used when it was first drawn.
   */
  /*
  public saveSymbolToJSON(graphic: Graphic): object {
    const de: any = graphic.attributes?.drawEssentials;
    const amplifier: any = de?.AMPLIFIER;
    const sp = (pt: any) => this._serializePoint(pt);

    const ctrlPts = de?.CTRL_PTS ? de.CTRL_PTS.map(sp) : undefined;
    const baseLnPts = de?.BASE_LN_PTS
      ? {
          startPt: sp(de.BASE_LN_PTS.startPt),
          midPt: sp(de.BASE_LN_PTS.midPt),
          endPt: sp(de.BASE_LN_PTS.endPt),
        }
      : undefined;

    // For point symbols with no explicit GEOM, derive it from the actual geometry
    let geom: object | undefined;
    if (de?.GEOM) {
      geom = sp(de.GEOM) ?? undefined;
    } else if (!ctrlPts && !baseLnPts && graphic.geometry?.type === 'point') {
      geom = sp(graphic.geometry) ?? undefined;
    }

    const deJson: any = { ...de };
    delete deJson.SCOPE;
    delete deJson.AMPLIFIER;
    delete deJson.CTRL_PTS;
    delete deJson.BASE_LN_PTS;
    delete deJson.GEOM;
    if (ctrlPts) deJson.CTRL_PTS = ctrlPts;
    if (baseLnPts) deJson.BASE_LN_PTS = baseLnPts;
    if (geom) deJson.GEOM = geom;

    return {
      pams8Version: '2.0',
      type: 'pams8-symbol',
      layerId: graphic.origin?.layer?.id ?? this._layerManager.getSymbolLayer().id,
      id: graphic.attributes?.id,
      sidc: amplifier?.SIDC || de?.SIDC,
      amplifier: amplifier ? { ...amplifier } : {},
      drawEssentials: deJson,
    };
  }
   */

  /**
   * Reconstruct a graphic from a serialised pams8 object.
   * When CTRL_PTS / BASE_LN_PTS / GEOM are present the symbol is re-rendered
   * through initialize(isPassive=true) â€” the same pipeline as interactive drawing.
   * Falls back to direct Graphic construction for milsymbol / legacy format.
   */

  public loadSymbolFromJSON(data: any): Graphic | null {
    try {
      const deData = data.drawEssentials || {};

      // Support both old (_CTRL_PTS/_BASE_LN_PTS) and new (CTRL_PTS/BASE_LN_PTS) formats
      const ctrlPtsRaw = deData.CTRL_PTS ?? deData._CTRL_PTS;
      const baseLnPtsRaw = deData.BASE_LN_PTS ?? deData._BASE_LN_PTS;
      const geomRaw = deData.GEOM;

      const hasDrawData = ctrlPtsRaw?.length > 0 || !!baseLnPtsRaw || !!geomRaw;

      if (hasDrawData) {
        // Re-render through initialize() so rendering pipeline is identical to interactive draw
        const de = new DrawEssentials();
        const {
          CTRL_PTS: _c1,
          _CTRL_PTS: _c2,
          BASE_LN_PTS: _b1,
          _BASE_LN_PTS: _b2,
          GEOM: _g,
          ...rest
        } = deData;
        Object.assign(de, rest);

        if (ctrlPtsRaw) {
          (de as any).CTRL_PTS = (ctrlPtsRaw as any[])
            .map((p: any) =>
              p
                ? new Point({
                    x: p.x,
                    y: p.y,
                    spatialReference: p.spatialReference,
                  })
                : null,
            )
            .filter(Boolean);
        }
        if (baseLnPtsRaw) {
          (de as any).BASE_LN_PTS = {
            startPt: baseLnPtsRaw.startPt
              ? new Point(baseLnPtsRaw.startPt)
              : undefined,
            midPt: baseLnPtsRaw.midPt
              ? new Point(baseLnPtsRaw.midPt)
              : undefined,
            endPt: baseLnPtsRaw.endPt
              ? new Point(baseLnPtsRaw.endPt)
              : undefined,
          };
        }
        if (geomRaw) {
          (de as any).GEOM = new Point({
            x: geomRaw.x,
            y: geomRaw.y,
            spatialReference: geomRaw.spatialReference,
          });
        }

        const amplifier = new Amplifier();
        if (data.amplifier) Object.assign(amplifier, data.amplifier);
        if (data.sidc && !amplifier.SIDC) amplifier.SIDC = data.sidc;

        const symbolId = data.id;
        this._pendingAttrs = { symbolId };
        // Reset the watcher so we can detect whether initialize() produced a graphic synchronously.
        this._lastCreatedGraphic = null;

        const suppressBefore = this._suppressDrawLifecycleCount;
        if (data.suppressDrawingLifecycle === true) {
          this._suppressDrawLifecycleCount++;
        }
        this.initialize(de, amplifier, true);
        if (
          data.suppressDrawingLifecycle === true &&
          this._suppressDrawLifecycleCount === suppressBefore + 1
        ) {
          this._suppressDrawLifecycleCount = suppressBefore;
        }

        // Happy path — the symbol class's passive init synchronously emitted
        // onDrawEnd, drawSymEnd() placed the graphic, _lastCreatedGraphic is set.
        // Local cast: TS control-flow narrows the field to `null` after the
        // reset above and can't see that initialize() may mutate it.
        const created = this._lastCreatedGraphic as Graphic | null;
        if (created?.attributes?.id === symbolId) {
          this._applyLoadedPin(data, created);
          return created;
        }

        // Fallback path — the symbol class didn't emit synchronously. Build the
        // graphic directly. Runs at most once per load (no timer, no polling),
        // so bulk imports stay O(N) instead of O(N²) on layer scans.
        const geom = (de as any).GEOM || (de as any).CTRL_PTS?.[0];
        if (!geom) return null;

        const amp = new Amplifier();
        if (data.amplifier) Object.assign(amp, data.amplifier);
        if (data.sidc && !amp.SIDC) amp.SIDC = data.sidc;

        const sidcInstance = new SIDC(amp.SIDC);
        const symSet = sidcInstance.getSIDC().substring(4, 6);
        const symDef = (symbolData as any)[symSet + sidcInstance.getSID()];

        let marker: any;
        if (symDef) {
          marker = sidcInstance.getMarker(symDef.symGeometricType, symDef.isObstacle, symDef.Fill);
        }

        (de as any).AMPLIFIER = amp;
        (de as any).SIDC = amp.SIDC;

        const fallbackGraphic = new Graphic({
          geometry: geom,
          symbol: marker,
          attributes: {
            id: symbolId,
            type: 'symbol',
            drawEssentials: de,
          },
        });

        const targetLayer = this.getDrawEndLayer(de, geom);
        targetLayer.add(fallbackGraphic);

        const annotationLayer = this._layerManager.getOrCreateLayer(
          LAYER_NAMES.ANNOTATION_LAYER,
        );
        if (amp.SIDC) {
          AnnotationEngine.annotate(
            annotationLayer,
            geom,
            amp,
            de,
            symbolId,
            settingsData.textSize,
            (de as any).ISFHAND || 0,
            this.labelOptions || {},
            {},
          );
        }
        console.info('[SaveLoad] Symbol added via fallback path:', symbolId);
        this._applyLoadedPin(data, fallbackGraphic);
        return fallbackGraphic;
      }

      // Fallback: milsymbol or v1.0 legacy format â€” direct Graphic construction
      let geometry: any;
      if (data.geometry && data.geometryType) {
        if (data.geometryType === 'point') geometry = new Point(data.geometry);
        else if (data.geometryType === 'polyline')
          geometry = new Polyline(data.geometry);
        else if (data.geometryType === 'polygon')
          geometry = new Polygon(data.geometry);
      }

      let symbol: any;
      if (data.symbol && data.symbolType) {
        if (data.symbolType === 'picture-marker')
          symbol = new PictureMarkerSymbol(data.symbol);
        else if (data.symbolType === 'simple-line')
          symbol = new SimpleLineSymbol(data.symbol);
        else if (data.symbolType === 'simple-fill')
          symbol = new SimpleFillSymbol(data.symbol);
        else if (data.symbolType === 'simple-marker')
          symbol = new SimpleMarkerSymbol(data.symbol);
      }

      const amplifier = new Amplifier();
      if (data.amplifier) Object.assign(amplifier, data.amplifier);
      if (data.sidc && !amplifier.SIDC) amplifier.SIDC = data.sidc;

      const de = new DrawEssentials();
      if (data.drawEssentials) {
        const {
          _CTRL_PTS,
          _BASE_LN_PTS,
          CTRL_PTS,
          BASE_LN_PTS,
          GEOM,
          ...rest
        } = data.drawEssentials;
        Object.assign(de, rest);
      }
      (de as any).AMPLIFIER = amplifier;

      const id = data.id || this.generateUUID();
      const graphic = new Graphic({
        geometry,
        symbol,
        attributes: {
          id,
          type: data.graphicType || 'symbol',
          drawEssentials: de,
        },
      });
      const layer =
        this._layerManager.getOrCreateLayer(data.layerId) ??
        this._layerManager.getSymbolLayer();
      layer.add(graphic);

      const annotationLayer = this._layerManager.getOrCreateLayer(
        LAYER_NAMES.ANNOTATION_LAYER,
      );
      if (geometry && amplifier.SIDC) {
        AnnotationEngine.annotate(
          annotationLayer,
          geometry,
          amplifier,
          de,
          id,
          settingsData.textSize,
          (de as any).ISFHAND || 0,
          this.labelOptions || {},
          {},
        );
      }
      return graphic;
    } catch (e) {
      console.error('[SaveLoad] loadSymbolFromJSON failed:', e);
      return null;
    }
  }



  /** Serialise every graphic across all symbol layers into an array. */
  public exportLayerToJSON(): object[] {
    return this.serializationEngine.exportLayerToJSON();
  }

  /** Reconstruct all graphics from a serialised array. */
  public importLayerFromJSON(data: object[]): void {
    this.serializationEngine.importLayerFromJSON(data);
  }

  /** Download all symbols as a PAMS8 JSON file. */
  public saveToFile(filename?: string): void {
    this.serializationEngine.saveToFile(filename);
  }


  /** Download all graphics as a Plan JSON file. Delegates to SerializationEngine. */
  public savePlanToFile(filename?: string): void {
    this.serializationEngine.savePlanToFile(filename);
  }

  /** Open a Plan JSON file and restore all symbols from it. Delegates to SerializationEngine. */
  public loadPlanFromFile(): void {
    this.serializationEngine.loadPlanFromFile();
  }

  /** Open a file picker; loads from PAMS8 JSON, template, or GeoJSON file. */
  public loadFromFile(): void {
    this.serializationEngine.loadFromFile();
  }

  /** Reconstruct DrawEssentials from template data and start interactive placement. */
  private _applyTemplateData(data: any): void {
    const de = new DrawEssentials();
    if (data.drawEssentials) {
      // Templates intentionally omit GEOM/CTRL_PTS so placement is interactive
      const { CTRL_PTS, BASE_LN_PTS, GEOM, ...rest } = data.drawEssentials;
      Object.assign(de, rest);
    }
    const amplifier = new Amplifier();
    if (data.amplifier) Object.assign(amplifier, data.amplifier);
    if (data.sidc && !amplifier.SIDC) amplifier.SIDC = data.sidc;

    this.initialize(de, amplifier); // interactive â€” no geometry pre-set
    console.info(`[Templates] Loaded template "${data.name || '(unnamed)'}"`);
  }

  // -----------------------------------------------------------------------
  // GeoJSON Export / Import
  // -----------------------------------------------------------------------

  /** Export all symbol layers as a standard GeoJSON FeatureCollection (WGS84 coordinates). */
  public exportToGeoJSON(): object {
    return this.serializationEngine.exportToGeoJSON();
  }

  /** Reconstruct symbols from a pams8 GeoJSON FeatureCollection. */
  public importFromGeoJSON(geojson: any): void {
    this.serializationEngine.importFromGeoJSON(geojson);
  }

  /** Download all symbols as a standard GeoJSON file. */
  public saveToGeoJSONFile(filename?: string): void {
    this.serializationEngine.saveToGeoJSONFile(filename);
  }

  /** Open a file picker and load symbols from a GeoJSON or PAMS8 JSON file. */
  public loadFromGeoJSONFile(): void {
    this.serializationEngine.loadFromGeoJSONFile();
  }

}

export type {
  MorphixSymbolPatch,
  MorphixSymbolSnapshot,
  MorphixEditedState,
  GeoKind,
} from './Morphix/MorphixEngine';

export default SymbolEngine;
