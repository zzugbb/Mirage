import { markPanelPort } from "../scene/patch-panels";
import type { PanelPort } from "../patch-panels";
import type { FrontServiceInspection } from "../front-service";
import type { GrilleDoorSweep } from "../grille-door-sweep";
import type { RearServiceInspection } from "../rear-service";
import {
  aisleDoorPose,
  type AisleDoorPosition,
  type OpposedDoorGap,
} from "../aisle-door-gap";
import { doorTip } from "../door-sweep";
import type { RearRowPose } from "../scene/rear-module-seats";
import type { LayerPose } from "../scene/assembly-layer";
import { roomAirflowTarget } from "../cooling";
import { useDismissibleMenu } from "../use-dismissible-menu";
import { storageDriveGroup } from "../storage-slots";
import { AirflowPanel } from "./AirflowPanel";
import { useAirflowWorkspace } from "../use-airflow-workspace";
import type { RangeView, RangeViewCommand } from "../range-view";
import type {
  InletInspection,
  InletViewCommand,
  InletViewPair,
} from "../inlet-view";
import { inletPairSnapshot } from "../inlet-pair";
import { InletViewGeometry } from "../scene/inlet-view";
import type {
  EnvironmentInspection,
  EnvironmentViewCommand,
} from "../environment-view";
import { EnvironmentViewGeometry } from "../scene/environment-view";
import {
  entranceViews,
  entranceViewIncludes,
  type EntranceInspection,
  type EntranceView,
  type EntranceViewCommand,
} from "../entrance-view";
import { EntranceViewGeometry } from "../scene/entrance-view";
import { FixtureObservationControls } from "./FixtureObservationControls";
import {
  leakViews,
  leakViewIncludes,
  type LeakInspection,
  type LeakView,
  type LeakViewCommand,
} from "../leak-view";
import { LeakViewGeometry } from "../scene/leak-view";

import {
  maintenanceViews,
  maintenanceViewIncludes,
  type MaintenanceView,
  type MaintenanceInspection,
} from "../maintenance-view";
import { trendMetricNames } from "../trend-geometry";
import {
  environmentPairMarkers,
  type EnvironmentPair,
} from "../environment-pair";
import type { EnvironmentMetric } from "../environment-monitoring";
import {
  crossingObjectIds,
  type FixtureCrossing,
  type CrossingViewCommand,
} from "../fixture-crossing";
import { CrossingGeometry } from "../scene/fixture-crossing";
import {
  focusedPowerScene,
  pairedPowerScene,
  powerViewPoints,
  type PowerViewCommand,
} from "../power-view";
import { mountSettings, pduMountInspection } from "../pdu-mounts";
import { PowerViewActions } from "./PowerViewActions";
import type { NetworkView, NetworkViewCommand } from "../network-view";
import type { SliceViewCommand } from "../slice-view";
import { SliceEvidenceGeometry } from "../scene/slice-evidence";
import type { SliceDeviceInspection } from "../slice-device";
import {
  environmentObservation,
  environmentProbes,
  environmentValue,
  environmentQuality,
} from "../environment-monitoring";
import { EnvironmentProbeList } from "./EnvironmentDetails";
import type { RackUnitRange } from "../rack-space";
import { spaceRangeLabel } from "../space-inspection";
import { type AirflowInspection } from "../airflow-inspection";
import { pduInspectionScene, type PduInspection } from "../pdu-outlets";
import { airflowStage, showAirflowEndpoint } from "../airflow-stage";
import type { AirflowView, AirflowViewRequest } from "../airflow-view";
import { airflowReturnTray } from "../airflow-return-tray";
import { ModelLoadNotice } from "./ModelLoadNotice";
import { initialModelLoads, type ModelAssetId } from "../model-loading";
import { TemperatureDisclosure } from "./TemperatureDisclosure";
import { SliceDeviceContext } from "./SliceDeviceContext";
import { SliceInputPreview } from "./SliceInputPreview";
import { fixtureById, roomFacilityById } from "../fixtures";
import type { Dispatch, SetStateAction, ReactNode, RefObject } from "react";
import {
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  componentById,
  entityById,
  presentationKey,
  type AppState,
} from "../domain";
import type { PresentationPhase, SceneFeedback } from "../mechanics";
import { SceneEngine } from "../scene/engine";
import type { TaskViewMemory, View } from "../scene/engine";
import { deviceById, devices, racks, rackForDevice } from "../installation";
import type { SpatialReading } from "../spatial";
import type { ReviewLayer } from "../review-model";
import { reviewPresentation } from "../review-model";
import {
  partsForDevice,
  subpartsForDevice,
  modelForDevice,
  unitLabel,
} from "../catalog";
import { sceneLabels } from "../scene-labels";
import { reviewSpatialMarks } from "../review-spatial";
import { ReviewDataGeometry } from "../scene/review-data";
import {
  initialSliceControls,
  sliceSettings,
  sliceRackRows,
  temperatureSlice,
  verticalTemperatureSlice,
} from "../temperature-slice";
import type { SliceOrientation, SliceControls } from "../temperature-slice";
import { TemperatureSliceGeometry } from "../scene/temperature-slice";
import {
  type AirflowSnapshot,
  airflowVisualTime,
  type AirflowRoute,
} from "../airflow";
import { AirflowGeometry } from "../scene/airflow";
import { observeLabelLayout } from "../scene/label-layout";
import {
  maintenanceAreas,
  maintenanceAisleSequence,
  maintenanceAisle,
  reserveGapText,
  type MaintenanceAisle,
} from "../maintenance";
import { MaintenanceGeometry } from "../scene/maintenance";
import { powerScene } from "../power-paths";
import { PowerGeometry } from "../scene/power";
import {
  pduById,
  pduName,
  pduOutletOffsetY,
  powerSettings,
} from "../power-config";
import { temperatureColor, powerColor } from "../scene/metric-color";
import { budgetPercent, budgetRatio, budgetStateText } from "../power-budget";
import { alarmCurrentStatus } from "../alarm-queue";
import { metricAttentionColor, qualityNames, signalStyles } from "../status";
import { networkMarkers, networkLinkById, switchRole } from "../network";
import {
  networkPatch,
  patchSections,
  patchSectionOffsetMm,
  isPatchGuide,
  type PatchGuide,
  guidesOnPatch,
  linksThroughPatchGuide,
  sideGuides,
} from "../network-patch";
import { NetworkGeometry } from "../scene/network";

export function ReviewScene({
  state,
  captureTaskView,
  suspended,
  taskReturn,
  unitRange = null,
  rangeViewCommand,
  onRangeViewChange,
  isolatedPartId = null,
  companionPartIds,
  fanViewRevision = 0,
  fanViewSide = "front",
  storageViewRevision = 0,
  layerPose,
  layerScopeId,
  compactStoragePose,
  dimmPose,
  rearRowPose,
  storageContact = false,
  storageConnectorPose,
  storageBoardDisk,
  sliceViewCommand,
  onSlicePlaneChange,
  slicePlaneActive,
  onSliceViewChange,
  sliceInspection,
  onInspectSlice,
  onInspectBudget,
  sliceControls: temperatureSliceControls,
  setSliceControls: setTemperatureSliceControls,
  layer,
  layoutViewRevision,
  readings,
  selectedId,
  roomDevice,
  alarmOriginId,
  airflow,
  onExplainAirflow,
  airflowViewRequest,
  onAirflowViewChange,
  frameRoomAirflow,
  coolingRangeObservation,
  onShowRoomAirflow,
  onOpenAirflowInstallation,
  airflowVisit,
  airflowResponseActive,
  airflowResponseReady,
  onCompareAirflow,
  onReturnAirflowEndpoint,
  aisle,
  networkLinkId = null,
  showNetworkPatch = false,
  canStartInletPair,
  inletPair,
  inletView,
  inletViewCommand,
  onInletViewChange,
  onInletView,
  probeRosterActive,
  environmentPair,
  environmentPairMetric,
  environmentView,
  environmentViewCommand,
  onEnvironmentViewChange,
  onEnvironmentView,
  smokeInspectionActive,
  maintenanceView,
  frontService,
  rearService,
  doorReference,
  doorGap,
  grilleSweep,
  aisleCommand,
  aisleRosterVisible,
  onReturnToAisles,
  onMaintenanceViewChange,
  entranceView,
  entranceViewCommand,
  onEntranceViewChange,
  onEntranceView,
  leakView,
  panelPort,
  onInspectPanelPort,
  leakViewCommand,
  onLeakViewChange,
  onLeakView,
  crossing,
  crossingCommand,
  onCrossingChange,
  onReturnCrossing,
  initialPduMount,
  powerViewCommand,
  powerViewActive,
  powerViewPaired,
  powerCheckVisible,
  onPowerViewChange,
  onPowerView,
  networkViewCommand,
  networkView,
  onNetworkViewChange,
  onNetworkView,
  onGuideBranch,
  powerLinkId = null,
  pduInspection = null,
  onClearPower,
  onClearNetwork,
  onSelect,
  onPreviewInput,
  onFocus,
  onPhase,
  onFeedback,
  error,
  onError,
  shotRevision,
  tourShot,
  onTakeover,
  controls,
  access,
  compactTools = false,
}: {
  captureTaskView: RefObject<SceneEngine["captureTaskView"] | null>;
  suspended: boolean;
  taskReturn: { camera: TaskViewMemory | null; selected?: string } | null;
  canStartInletPair: boolean;
  inletPair: InletViewPair | null;
  inletView: InletInspection | null;
  inletViewCommand: InletViewCommand | null;
  onInletViewChange: (inspection: InletInspection | null) => void;
  onInletView: (action: InletViewCommand["action"]) => void;
  probeRosterActive: boolean;
  environmentPair: EnvironmentPair | null;
  environmentPairMetric: EnvironmentMetric;
  environmentView: EnvironmentInspection | null;
  environmentViewCommand: EnvironmentViewCommand | null;
  onEnvironmentViewChange: (inspection: EnvironmentInspection | null) => void;
  onEnvironmentView: (action: EnvironmentViewCommand["action"]) => void;
  smokeInspectionActive: boolean;
  frontService: FrontServiceInspection | null;
  rearService: RearServiceInspection | null;
  maintenanceView: MaintenanceInspection | null;
  doorReference: AisleDoorPosition;
  doorGap: OpposedDoorGap | null;
  grilleSweep: GrilleDoorSweep | null;
  aisleCommand: { rackId: string | null; grilleId?: string } | null;
  aisleRosterVisible: boolean;
  onReturnToAisles?: () => void;
  onMaintenanceViewChange: (inspection: MaintenanceInspection | null) => void;
  entranceView: EntranceInspection | null;
  entranceViewCommand: EntranceViewCommand | null;
  onEntranceViewChange: (inspection: EntranceInspection | null) => void;
  onEntranceView: (view: EntranceView | null) => void;
  leakView: LeakInspection | null;
  panelPort: PanelPort | null;
  onInspectPanelPort: (target: PanelPort) => void;
  leakViewCommand: LeakViewCommand | null;
  onLeakViewChange: (inspection: LeakInspection | null) => void;
  onLeakView: (view: LeakView | null) => void;
  crossing: FixtureCrossing | null;
  crossingCommand: CrossingViewCommand | null;
  onCrossingChange: (pair: FixtureCrossing | null) => void;
  onReturnCrossing?: () => void;
  initialPduMount: number | null;
  powerViewCommand: PowerViewCommand | null;
  powerViewActive: boolean;
  powerViewPaired: boolean;
  powerCheckVisible: boolean;
  onPowerViewChange: (active: boolean) => void;
  onPowerView: (action: PowerViewCommand["action"]) => void;
  networkViewCommand: NetworkViewCommand | null;
  networkView: NetworkView | null;
  onNetworkViewChange: (view: NetworkView | null) => void;
  onGuideBranch: (id: string, guide: PatchGuide) => void;
  onNetworkView: (action: NetworkViewCommand["action"]) => void;
  sliceViewCommand: SliceViewCommand | null;
  slicePlaneActive: boolean;
  onSlicePlaneChange: (active: boolean) => void;
  onSliceViewChange: (active: boolean) => void;
  sliceInspection: {
    context: SliceDeviceInspection | null;
    sourceId: string | null;
    deviceId: string;
  } | null;
  onInspectBudget: (() => void) | null;
  onInspectSlice: (id: string) => void;
  state: AppState;
  unitRange?: RackUnitRange | null;
  rangeViewCommand: RangeViewCommand | null;
  onRangeViewChange: (side: RangeView | null, segmentId: string | null) => void;
  isolatedPartId?: string | null;
  companionPartIds: readonly string[];
  fanViewRevision?: number;
  fanViewSide?: "front" | "rear" | "iso";
  storageViewRevision?: number;
  layerPose?: LayerPose;
  layerScopeId?: string;
  compactStoragePose?: "installed" | "mount-seated" | "mount-raised";
  dimmPose?: LayerPose;
  rearRowPose?: RearRowPose;
  storageContact?: boolean;
  storageConnectorPose?: LayerPose;
  storageBoardDisk?: string | null;
  sliceControls: SliceControls;
  setSliceControls: Dispatch<SetStateAction<SliceControls>>;
  layer: ReviewLayer;
  layoutViewRevision: number;
  readings: Map<string, SpatialReading>;
  selectedId: string;
  roomDevice?: ReturnType<typeof deviceById>;
  alarmOriginId?: string;
  airflowVisit: AirflowInspection | null;
  airflow: AirflowSnapshot | null;
  airflowViewRequest: AirflowViewRequest | null;
  onExplainAirflow: () => void;
  onAirflowViewChange: (view: AirflowView | null) => void;
  frameRoomAirflow: boolean;
  coolingRangeObservation: boolean;
  onShowRoomAirflow: () => void;
  onOpenAirflowInstallation?: () => void;
  airflowResponseActive: boolean;
  airflowResponseReady: boolean;
  onCompareAirflow: (route: AirflowRoute, preserveView: () => void) => void;
  onReturnAirflowEndpoint: () => void;
  aisle?: MaintenanceAisle;
  networkLinkId?: string | null;
  showNetworkPatch?: boolean;
  powerLinkId?: string | null;
  pduInspection?: PduInspection | null;
  onClearPower?: () => void;
  onClearNetwork?: () => void;
  onSelect: (id: string, enter?: boolean) => void;
  onPreviewInput: (id: string) => () => void;
  onFocus: () => void;
  onPhase: (phase: PresentationPhase) => void;
  onFeedback: (feedback: SceneFeedback) => void;
  error: string;
  onError: (message: string) => void;
  shotRevision: number;
  tourShot: { revision: number; view: View; focus: boolean } | null;
  onTakeover: () => void;
  controls: ReactNode;
  access: ReactNode;
  compactTools?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const footer = useRef<HTMLDivElement>(null);
  const anchors = useRef<HTMLDivElement>(null);
  const flowLines = useRef<SVGSVGElement>(null);
  const engine = useRef<SceneEngine | null>(null);
  const sceneSuspended = useRef(suspended);
  sceneSuspended.current = suspended;

  const labelLayout = useRef<ReturnType<typeof observeLabelLayout> | null>(
    null,
  );
  const initial = useRef(state);
  const recoveryPose = useRef<ReturnType<
    SceneEngine["captureRecoveryPose"]
  > | null>(null);
  // 同一设施内往返时，记录还含所观察的跨段或气流端点。
  const trayMountOrigin = useRef<typeof recoveryPose.current>(null);
  const recordRecoveryPose = useRef<typeof recoveryPose.current>(null);
  const dataGeometry = useRef<ReviewDataGeometry | null>(null);
  const sliceEvidenceGeometry = useRef<SliceEvidenceGeometry | null>(null);
  const sliceGeometry = useRef<TemperatureSliceGeometry | null>(null);
  const airflowGeometry = useRef<AirflowGeometry | null>(null);
  const aisleOrigin = useRef<string | null>(null);
  const maintenanceGeometry = useRef<MaintenanceGeometry | null>(null);
  const powerGeometry = useRef<PowerGeometry | null>(null);
  const inletGeometry = useRef<InletViewGeometry | null>(null);
  const environmentGeometry = useRef<EnvironmentViewGeometry | null>(null);
  const entranceGeometry = useRef<EntranceViewGeometry | null>(null);
  const fixtureReturnEntry = useRef<string | null>(null);
  const fixtureRangeFocus = useRef(false);
  const leakGeometry = useRef<LeakViewGeometry | null>(null);

  const crossingGeometry = useRef<CrossingGeometry | null>(null);
  const powerReturning = useRef(false);
  const networkGeometry = useRef<NetworkGeometry | null>(null);
  const clockEpoch = useRef(performance.now());
  const previousScene = useRef(state);
  const currentState = useRef(state);
  currentState.current = state;
  useEffect(() => {
    const actions = footer.current;
    const scene = actions?.closest<HTMLElement>(".review-scene");
    if (!actions || !scene) return;
    const observer = new ResizeObserver(([entry]) => {
      scene.style.setProperty(
        "--scene-footer-height",
        `${entry.borderBoxSize[0].blockSize}px`,
      );
    });
    observer.observe(actions);
    return () => observer.disconnect();
  }, []);
  const callbacks = useRef({
    onInspectPanelPort,
    onSelect,
    onPhase,
    onFeedback,
    onAirflowViewChange,
    onSlicePlaneChange,
    onSliceViewChange,
    onRangeViewChange,
    onPowerViewChange,
    onMaintenanceViewChange,
    onInletViewChange,
    onEnvironmentViewChange,
    onEntranceViewChange,
    onLeakViewChange,
    onCrossingChange,
    onNetworkViewChange,
  });
  callbacks.current = {
    onInspectPanelPort,
    onSelect,
    onPhase,
    onFeedback,
    onAirflowViewChange,
    onSlicePlaneChange,
    onSliceViewChange,
    onRangeViewChange,
    onPowerViewChange,
    onMaintenanceViewChange,
    onInletViewChange,
    onEnvironmentViewChange,
    onEntranceViewChange,
    onLeakViewChange,
    onCrossingChange,
    onNetworkViewChange,
  };
  const [retry, setRetry] = useState(0);
  const reloadButton = useRef<HTMLButtonElement>(null);
  const retryOrigin = useRef<HTMLElement | null>(null);
  const sceneOffline = !!error;
  useEffect(() => {
    if (!sceneOffline) return;
    retryOrigin.current = null;
    const workspace = host.current?.closest("main");
    // 连按 Tab 到重试会经过筛选和专题按钮。还给开始这串按键时的控件。
    const panels =
      ".study-navigation, .study-inspector, [data-airflow-response-entry]";
    let tabOrigin: HTMLElement | null = null;
    const resetTabOrigin = () => {
      tabOrigin = null;
    };
    const onKey = ({ key, target }: KeyboardEvent) => {
      if (key !== "Tab") resetTabOrigin();
      else if (
        !tabOrigin &&
        target instanceof HTMLElement &&
        target.closest(panels)
      )
        tabOrigin = target;
    };
    const remember = ({ target, relatedTarget }: FocusEvent) => {
      if (
        target instanceof HTMLElement &&
        target.closest(panels) &&
        // 详情栏处在页面 Tab 顺序末尾，经过浏览器地址栏时没有下一个 DOM 节点。
        (relatedTarget === null ||
          (relatedTarget instanceof HTMLElement &&
            !relatedTarget.closest(panels)))
      )
        retryOrigin.current = tabOrigin ?? target;
    };
    workspace?.addEventListener("keydown", onKey, true);
    workspace?.addEventListener("pointerdown", resetTabOrigin, true);
    workspace?.addEventListener("focusout", remember);
    return () => {
      workspace?.removeEventListener("keydown", onKey, true);
      workspace?.removeEventListener("pointerdown", resetTabOrigin, true);
      workspace?.removeEventListener("focusout", remember);
    };
  }, [sceneOffline, state.level, selectedId, layer]);
  const startupView = useRef<{
    key: string;
    view: View;
    focus: boolean;
  } | null>(null);
  const [assets, setAssets] = useState(initialModelLoads);
  const [sceneSettled, setSceneSettled] = useState(false);
  const [roomViewSaved, setRoomViewSaved] = useState(false);
  const planeEntry = useRef<HTMLButtonElement>(null);
  const planeReturning = useRef(false);
  useEffect(() => {
    if (!slicePlaneActive) return;
    const legend = planeEntry.current?.closest(".review-legend");
    if (!legend) return;
    const observer = new ResizeObserver(() =>
      engine.current?.refitSlicePlane(),
    );
    observer.observe(legend);
    return () => observer.disconnect();
  }, [slicePlaneActive]);
  useEffect(() => {
    if (slicePlaneActive || !planeReturning.current) return;
    let frame = 0;
    const restoreFocus = () => {
      const entry = planeEntry.current;
      if (!entry) {
        planeReturning.current = false;
        return;
      }
      // 减少动态效果可能直接落到终态，不依赖中间的 settled=false 通知。
      if (engine.current?.moving || entry.disabled) {
        frame = requestAnimationFrame(restoreFocus);
        return;
      }
      planeReturning.current = false;
      if (engine.current) setView(engine.current.currentView);
      entry.focus({ preventScroll: true });
    };
    frame = requestAnimationFrame(restoreFocus);
    return () => cancelAnimationFrame(frame);
  }, [slicePlaneActive]);
  const displayMenu = useDismissibleMenu();
  const closeDisplayMenu = () => {
    if (displayMenu.current) displayMenu.current.open = false;
  };
  useEffect(closeDisplayMenu, [state.level]);
  const restoreSliceView = () => {
    closeDisplayMenu();
    planeReturning.current = slicePlaneActive;
    engine.current?.restoreSliceView();
  };
  const temperatureTools = useRef<HTMLDetailsElement>(null);
  const sliceEvidenceEntry = useRef<HTMLButtonElement>(null);
  const previousSliceInspection = useRef(sliceInspection);
  useEffect(() => {
    const previous = previousSliceInspection.current;
    if (
      previous &&
      !sliceInspection &&
      layer === "environment" &&
      [previous.deviceId, previous.sourceId].includes(selectedId)
    )
      sliceEvidenceEntry.current?.focus({ preventScroll: true });
    previousSliceInspection.current = sliceInspection;
  }, [sliceInspection, layer, selectedId]);
  const inletSnapshot = inletView
    ? inletPairSnapshot(
        inletView.pair.firstId,
        inletView.pair.secondId,
        state.time,
      )
    : null;
  const [view, setView] = useState<View>("interior");
  const [quality, setQuality] = useState(true);
  const [supported, setSupported] = useState(false);
  const [orbit, setOrbit] = useState(true);
  useEffect(() => {
    if (smokeInspectionActive) setOrbit(false);
  }, [smokeInspectionActive]);
  const [cutaway, setCutaway] = useState(false);
  const [moreLabels, setMoreLabels] = useState(false);
  const airflowWorkspace = useAirflowWorkspace({
    engine,
    scope: `${layer}:${state.level}:${shotRevision}`,
    resetKey: `${shotRevision}`,
    onTakeover,
    onView: setView,
    onStopOrbit: () => setOrbit(false),
  });
  useEffect(() => {
    if (layoutViewRevision && currentState.current.level === "room") {
      setOrbit(false);
      engine.current?.view("top");
      setView("top");
    }
  }, [layoutViewRevision]);
  const framedRoomEntry = useRef(false);
  useEffect(() => {
    if (state.level !== "room") framedRoomEntry.current = false;
    const route = airflow?.routes[0];
    if (frameRoomAirflow && route && !framedRoomEntry.current) {
      framedRoomEntry.current = true;
      airflowWorkspace.observe(route, "all");
    }
  }, [state.level, frameRoomAirflow, airflow, airflowWorkspace]);
  const flowView = airflowWorkspace.view;
  const localCutaway =
    state.level === "room" &&
    ((maintenanceView?.view === "doors" && layer === "overview") ||
      (layer === "airflow" &&
        (flowView === "return-tray" ||
          flowView === "terminal-face" ||
          (coolingRangeObservation && !!flowView))) ||
      (layer === "overview" &&
        (crossing?.kind === "tray-bay" ||
          crossing?.kind === "smoke-mount" ||
          crossing?.kind === "grille-intake" ||
          crossing?.kind === "tray-support" ||
          crossing?.kind === "tray-mount" ||
          crossing?.kind === "roof-entry" ||
          crossing?.kind === "roof-pdu" ||
          crossing?.kind === "drain-joint" ||
          crossing?.kind === "rear-wall" ||
          crossing?.kind === "lighting-round" ||
          crossing?.kind === "light-hanger" ||
          crossing?.kind === "probe-height" ||
          crossing?.kind === "probe-mount" ||
          crossing?.kind === "raceway-corner" ||
          crossing?.kind === "raceway-axis" ||
          crossing?.kind === "light-rod" ||
          crossing?.kind === "light-tray")));
  const [stageCutaway, setStageCutaway] = useState(true);
  useEffect(() => {
    if (!localCutaway) setStageCutaway(true);
  }, [localCutaway]);
  const shellCutaway = localCutaway ? stageCutaway : cutaway;
  useEffect(() => {
    if (!flowView) return;
    const legend = airflowWorkspace.panel.current?.closest(".review-legend");
    if (!legend) return;
    const observer = new ResizeObserver(() => engine.current?.frameAirflow());
    observer.observe(legend);
    return () => observer.disconnect();
  }, [flowView, airflowWorkspace.panel]);
  const sliceControls =
    layer === "airflow"
      ? {
          ...airflowWorkspace.sliceControls,
          rowId:
            sliceRackRows.find((row) =>
              row.rackIds.includes(airflow?.routes[0]?.rackId ?? ""),
            )?.id ?? airflowWorkspace.sliceControls.rowId,
        }
      : temperatureSliceControls;
  const setSliceControls =
    layer === "airflow"
      ? airflowWorkspace.setSliceControls
      : setTemperatureSliceControls;
  const sliceVisible =
    !inletView && (layer !== "airflow" || airflowWorkspace.sliceEnabled);

  const ambient =
    layer === "environment" && state.level === "room"
      ? environmentObservation(selectedId, state.time)
      : null;
  const environmentPointView = !!ambient || probeRosterActive;
  const coveragePoints =
    probeRosterActive && !environmentPair ? environmentProbes : [];
  const environmentMarkers =
    environmentPair && state.level === "room" && layer === "environment"
      ? environmentPairMarkers(
          environmentPair,
          environmentPairMetric,
          state.time,
        )
      : [];
  const slice = useMemo(
    () =>
      (layer === "environment" ||
        (layer === "airflow" && airflowWorkspace.sliceEnabled)) &&
      state.level === "room" &&
      !environmentPointView
        ? sliceControls.orientation === "horizontal"
          ? temperatureSlice(readings, sliceControls.height)
          : verticalTemperatureSlice(
              readings,
              sliceControls.rowId,
              sliceControls.distance,
            )
        : null,
    [
      readings,
      sliceControls,
      layer,
      state.level,
      environmentPointView,
      airflowWorkspace.sliceEnabled,
    ],
  );
  const sliceRow = sliceRackRows.find((row) => row.id === slice?.rowId);
  const supplyBase = useMemo(
    () =>
      layer === "power" && !isolatedPartId
        ? (pduInspectionScene(state, selectedId, pduInspection) ??
          powerScene(state, selectedId, powerLinkId))
        : null,
    [
      layer,
      state.level,
      state.deviceId,
      state.trayExtended,
      selectedId,
      powerLinkId,
      pduInspection,
      isolatedPartId,
    ],
  );
  const mountIndex =
    powerViewActive && typeof powerViewCommand?.action === "object"
      ? powerViewCommand.action.mount
      : undefined;
  const mount = useMemo(
    () =>
      mountIndex === undefined
        ? null
        : pduMountInspection(state, selectedId, mountIndex),
    [state.level, state.deviceId, selectedId, mountIndex],
  );
  const mountOutlet =
    mount && pduInspection?.pduId === selectedId ? pduInspection.outlet : null;
  const outletRise =
    mount && mountOutlet !== null
      ? pduOutletOffsetY(mountOutlet) - mountSettings.heightOffsets[mount.index]
      : null;
  const supply = useMemo(
    () =>
      mount && supplyBase
        ? {
            ...supplyBase,
            mount,
            paths: [],
            caption: pduName(selectedId) + " · 侧壁安装",
            labels: [
              {
                id: "power-mount",
                point: mount.spacer.center,
                title: "侧壁垫块",
              },
              {
                id: "power-mount-plate",
                point: mount.plate.center,
                title: `支架 ${mount.index + 1} · 固定片`,
              },
            ],
          }
        : powerViewPaired && supplyBase
          ? pairedPowerScene(state, selectedId, powerLinkId)
          : focusedPowerScene(supplyBase, powerViewActive || !!rearService),
    [
      supplyBase,
      powerViewActive,
      powerViewPaired,
      mount,
      selectedId,
      rearService,
    ],
  );
  const [showPowerInputs, setShowPowerInputs] = useState(false);
  useEffect(
    () => setShowPowerInputs(false),
    [layer, state.level, state.deviceId, supply?.rackId],
  );
  const optionalInputs =
    supply &&
    !powerViewActive &&
    !pduInspection &&
    !pduById(selectedId) &&
    selectedId !== powerSettings.sourceId &&
    !supply.traceId &&
    !supply.labels.some((label) => label.partId === selectedId);
  const showSupply = !optionalInputs || showPowerInputs;
  const supplyLabels = showSupply ? supply?.labels : undefined;
  const networkLink = networkLinkById(networkLinkId);
  const patch = useMemo(
    () =>
      showNetworkPatch && networkLink
        ? networkPatch(state, networkLink, assets)
        : null,
    [
      showNetworkPatch,
      networkLink,
      state.level,
      state.trayExtended,
      state.deviceId,
      assets,
    ],
  );
  const network = useMemo(() => {
    const markers = isolatedPartId
      ? []
      : networkMarkers(state, selectedId, networkLinkId);
    return patch
      ? markers.map((marker, index) => ({
          ...marker,
          point: (index === 0 ? patch[0] : patch[patch.length - 1]).toArray(),
        }))
      : markers;
  }, [
    state.level,
    state.deviceId,
    state.trayExtended,
    selectedId,
    networkLinkId,
    patch,
    isolatedPartId,
  ]);
  const patchGuide =
    patch && isPatchGuide(networkView)
      ? sideGuides.positions[networkView]
      : null;
  const guideLinks = useMemo(
    () =>
      patchGuide && isPatchGuide(networkView)
        ? linksThroughPatchGuide(state, networkView, assets)
        : [],
    [
      patchGuide,
      networkView,
      state.deviceId,
      state.level,
      state.trayExtended,
      assets,
    ],
  );
  const patchSection =
    patch && networkView && networkView !== "observe"
      ? isPatchGuide(networkView)
        ? "side"
        : networkView
      : undefined;
  const visibleNetworkMarkers = useMemo(() => {
    if (!patchSection) return network;
    if (patchSection === "side") return [];
    return patchSection === "rear" ? network.slice(0, 1) : network.slice(1);
  }, [network, patchSection]);
  const availableAisle = networkLinkId ? undefined : aisle;
  const rackAreas = useMemo(
    () =>
      layer === "overview" && state.level === "room" && !networkLinkId
        ? maintenanceAreas(selectedId)
        : [],
    [layer, state.level, networkLinkId, selectedId],
  );
  const [maintenanceScope, setMaintenanceScope] = useState<{
    rackId: string;
    paired: boolean;
  } | null>(null);
  const inspecting =
    !!maintenanceScope &&
    rackAreas.length > 0 &&
    (maintenanceScope.rackId === selectedId ||
      (maintenanceScope.paired &&
        !!availableAisle &&
        maintenanceAisle(maintenanceScope.rackId)?.id === availableAisle.id) ||
      (!!maintenanceView &&
        maintenanceViewIncludes(maintenanceView, selectedId)));
  useEffect(() => {
    if (!maintenanceScope) return;
    if (!inspecting) setMaintenanceScope(null);
    else if (maintenanceScope.rackId !== selectedId)
      setMaintenanceScope({ ...maintenanceScope, rackId: selectedId });
  }, [inspecting, maintenanceScope, selectedId]);
  useEffect(() => setMaintenanceScope(null), [shotRevision]);
  const comparison = inspecting
    ? maintenanceView
      ? maintenanceView.aisle
      : maintenanceScope.paired
        ? availableAisle
        : undefined
    : undefined;
  const maintenance = useMemo(
    () =>
      !inspecting
        ? []
        : (maintenanceView?.areas ??
          (comparison ? [comparison.front, comparison.rear] : rackAreas)),
    [inspecting, maintenanceView, comparison, rackAreas],
  );
  const openRearService =
    state.rearDoorOpen && !powerViewActive ? rearService : null;
  const serviceArea = openRearService?.sweep.area;
  const hingeX = openRearService?.leaf.hingeX;
  const areaLabels = useMemo(() => {
    if (frontService) {
      const { area, device, height, frontZ, offset } = frontService;
      if (frontService.view === "chassis")
        return [
          {
            id: "service-device-tail",
            text: device.name + " · " + unitLabel(device.id) + " 尾端",
            position: [area.bounds.maxX, height + 0.04, frontService.rearZ],
          },
          {
            id: "service-rack-mouth",
            text: "柜口基准",
            position: [area.bounds.maxX, height - 0.13, frontService.mouthZ],
          },
        ];
      return [
        {
          id: "service-device-front",
          text: device.name + (offset ? " 抽出前沿" : " 安装前沿"),
          position: [area.position[0], height, frontZ],
        },
        {
          id: "service-front-boundary",
          text: "柜前预留 " + area.depth.toFixed(2) + " m",
          position: [area.bounds.maxX, area.position[1], frontService.edgeZ],
        },
      ];
    }
    if (openRearService) {
      const { sweep, tip, side } = openRearService;
      const y = sweep.area.position[1];
      return [
        {
          id: "rear-service-leaf",
          text: side + "自由边",
          position: [tip.x, y + 0.02, tip.z],
        },
        {
          id: "rear-service-reserve",
          text: "检修预留 " + sweep.area.depth.toFixed(2) + " m",
          position: [
            sweep.area.position[0],
            y,
            sweep.area.direction > 0
              ? sweep.area.bounds.maxZ
              : sweep.area.bounds.minZ,
          ],
        },
      ];
    }

    if (maintenanceView?.sweeps)
      return maintenanceView.sweeps.map((sweep) => {
        const ref = aisleDoorPose(sweep, doorReference),
          tip = doorTip(
            sweep.area.kind === "rear" && doorGap
              ? doorGap.leaf
              : sweep.leaves[sweep.leaves.length - 1],
            ref.angle,
          );
        return {
          id: sweep.area.id + "-door",
          position: [tip.x, sweep.area.position[1] + 0.012, tip.z],
          text:
            sweep.area.rackName.split(" ")[0] +
            (sweep.area.kind === "front"
              ? " 前门 "
              : doorGap?.side === "left"
                ? " 左后扇 "
                : " 右后扇 ") +
            ref.depth.toFixed(3) +
            " m",
        };
      });
    const overlap = maintenanceView?.overlap;
    if (overlap)
      return [
        {
          id: overlap.grille.id,
          position: [
            overlap.grille.position[0],
            overlap.grille.position[1],
            grilleSweep ? overlap.grille.position[2] : overlap.minZ - 0.08,
          ],
          text: overlap.name,
        },
      ];
    const labels = maintenance.map((area) => ({
      id: area.id,
      position: area.position,
      text: `${comparison ? area.rackName.split(" ")[0] + " " : ""}${area.kind === "front" ? "柜前操作" : "柜后检修"} ${area.depth.toFixed(2)} m`,
    }));
    if (comparison)
      labels.push({
        id: comparison.id,
        position: [
          comparison.x,
          comparison.front.position[1],
          (comparison.startZ + comparison.endZ) / 2,
        ],
        text: reserveGapText(comparison.gap),
      });
    return labels;
  }, [
    maintenance,
    comparison,
    maintenanceView,
    doorReference,
    doorGap,
    frontService,
    openRearService,
    grilleSweep,
  ]);
  const visibleAirflow = airflow;
  const trayRoute = visibleAirflow?.routes[0];
  const returnTrayMarkers =
    flowView === "return-tray" && trayRoute
      ? airflowReturnTray(trayRoute).markers
      : [];
  const airflowResponseControl = !airflowResponseActive &&
    visibleAirflow?.routes[0] && (
      <button
        data-airflow-response-entry
        aria-disabled={!airflowResponseReady || sceneOffline}
        onClick={() => {
          if (!airflowResponseReady || sceneOffline) return;
          const origin = engine.current?.captureRecoveryPose();
          const preserve = () => {
            if (origin && (recoveryPose.current || !engine.current))
              recordRecoveryPose.current = origin;
            else if (!flowView) engine.current?.preservePanelView();
          };
          preserve();
          onCompareAirflow(visibleAirflow.routes[0], preserve);
        }}
      >
        对照冷却输入与进风 ↗
      </button>
    );

  useEffect(() => {
    clockEpoch.current = performance.now();
  }, [state.time, state.playing, state.playbackRate]);
  const positionSettings =
    slice?.orientation === "vertical"
      ? sliceSettings.vertical.distance
      : sliceSettings.height;
  const presentation = reviewPresentation(
    environmentPointView ? "overview" : layer,
    state.level,
  );
  const model = modelForDevice(state.deviceId);
  const modelStatus = assets[model.id as ModelAssetId];
  const representation =
    modelStatus !== "ready"
      ? `${model.category === "server" ? "简化结构 · 详细模型" : "内部配置示意 · 外观模型"}${modelStatus === "idle" ? "进入设备后加载" : modelStatus === "loading" ? "加载中" : "暂不可用"}`
      : model.category === "server"
        ? state.explosion > 0
          ? "部件展开"
          : state.coverOpen
            ? "内部装配 · 上盖已移开"
            : "完整装配 · 可单独开盖"
        : state.coverOpen && state.explosion === 0
          ? "内部配置示意 · 上盖已移开"
          : state.explosion === 0
            ? "外观模型 · 展开可看配置示意"
            : "内部配置示意";
  useEffect(() => {
    let active: SceneEngine | null = null;
    setAssets(initialModelLoads());
    try {
      active = new SceneEngine(
        host.current!,
        initial.current,
        (id, enter) => callbacks.current.onSelect(id, enter),
        (message) => {
          recoveryPose.current = active?.captureRecoveryPose() ?? null;
          onError(message);
        },
        (phase) => callbacks.current.onPhase(phase),
        (feedback) => {
          setSceneSettled(feedback.settled);
          callbacks.current.onFeedback(feedback);
        },
      );
      active.retainMaterials = true;
      const overlay = new ReviewDataGeometry();
      active.models.root.add(overlay.root);
      dataGeometry.current = overlay;
      const thermal = new TemperatureSliceGeometry();
      active.models.root.add(thermal.root);
      sliceGeometry.current = thermal;
      const evidence = new SliceEvidenceGeometry();
      active.models.root.add(evidence.root);
      sliceEvidenceGeometry.current = evidence;
      const flow = new AirflowGeometry();
      active.models.root.add(flow.root);
      airflowGeometry.current = flow;
      const areas = new MaintenanceGeometry();
      active.models.root.add(areas.root);
      maintenanceGeometry.current = areas;
      const supplyGeometry = new PowerGeometry();
      active.models.root.add(supplyGeometry.root);
      powerGeometry.current = supplyGeometry;
      const inletLines = new InletViewGeometry();
      active.models.root.add(inletLines.root);
      inletGeometry.current = inletLines;
      const environmentLines = new EnvironmentViewGeometry();
      active.models.root.add(environmentLines.root);
      environmentGeometry.current = environmentLines;
      const entranceLines = new EntranceViewGeometry();
      active.models.root.add(entranceLines.root);
      entranceGeometry.current = entranceLines;
      const leakLines = new LeakViewGeometry();
      active.models.root.add(leakLines.root);
      leakGeometry.current = leakLines;
      const crossingLines = new CrossingGeometry();
      active.models.root.add(crossingLines.root);
      crossingGeometry.current = crossingLines;
      const networkDots = new NetworkGeometry();
      active.models.root.add(networkDots.root);
      networkGeometry.current = networkDots;
      active.onRenderFrame = (now, roomReady) => {
        const level = currentState.current.level;
        supplyGeometry.frame(
          level === "room"
            ? roomReady
            : level === "device"
              ? active!.presentation.pose.inspection === 1
              : active!.presentation.pose.inspection === 0 &&
                ["closed", "open", "extended"].includes(
                  active!.lastPhase ?? "",
                ),
          active!.models.parts,
        );
        networkDots.frame(
          level === "room"
            ? roomReady
            : level === "device"
              ? active!.presentation.pose.inspection === 1
              : active!.presentation.pose.inspection === 0 &&
                ["closed", "open", "extended"].includes(
                  active!.lastPhase ?? "",
                ),
          active!.models.parts,
          active!.camera,
        );
        evidence.frame(active!.camera, roomReady);
        areas.setReady(
          roomReady ||
            (level === "rack" &&
              (active!.presentation.rearDoor === 1 ||
                (areas.frontRuler.visible &&
                  ["open", "extended", "closed"].includes(
                    active!.lastPhase ?? "",
                  ))) &&
              active!.presentation.pose.inspection === 0),
        );
        flow.animate(
          airflowVisualTime(
            currentState.current,
            now - clockEpoch.current,
            active!.paused || active!.reducedMotion,
          ),
          active!.reducedMotion,
          roomReady,
        );
      };
      active.onMaintenanceView = (inspection) => {
        if (!inspection) aisleOrigin.current = null;
        else if (inspection.aisle) aisleOrigin.current ??= inspection.rackId;
        callbacks.current.onMaintenanceViewChange(inspection);
        if (inspection) setView(active!.currentView);
      };
      active.onInletView = (inspection) => {
        callbacks.current.onInletViewChange(inspection);
        inletLines.update(inspection);
        setView(active!.currentView);
      };
      active.onEnvironmentView = (inspection) => {
        callbacks.current.onEnvironmentViewChange(inspection);
        environmentLines.update(inspection);
        setView(active!.currentView);
      };
      active.onEntranceView = (inspection) => {
        callbacks.current.onEntranceViewChange(inspection);
        entranceLines.update(inspection);
        setView(active!.currentView);
      };
      active.onLeakView = (inspection) => {
        callbacks.current.onLeakViewChange(inspection);
        leakLines.update(inspection);
        setView(active!.currentView);
      };
      active.onCrossingView = (pair) => {
        callbacks.current.onCrossingChange(pair);
        crossingLines.update(pair);
        setView(active!.currentView);
      };
      active.onPowerView = (observing) => {
        callbacks.current.onPowerViewChange(observing);
        setView(active!.currentView);
      };
      active.onNetworkView = (observing) => {
        callbacks.current.onNetworkViewChange(observing);
        setView(active!.currentView);
      };
      active.onRangeView = (side, segmentId) => {
        callbacks.current.onRangeViewChange(side, segmentId);
        setView(active!.currentView);
      };
      active.onSlicePlaneView = (observing) => {
        callbacks.current.onSlicePlaneChange(observing);
        setView(active!.currentView);
      };
      active.onSliceView = (observing) => {
        callbacks.current.onSliceViewChange(observing);
        setView(active!.currentView);
      };
      active.onAirflowView = (next) => {
        airflowWorkspace.setView(next);
        callbacks.current.onAirflowViewChange(next);
        setView(active!.currentView);
      };
      // 重建几何时沿用现有观察；重新触发进入动作会打开已收起的侧栏。
      if (
        (recordRecoveryPose.current ?? recoveryPose.current)?.key ===
        presentationKey(initial.current)
      ) {
        inletLines.update(inletView);
        environmentLines.update(environmentView);
        entranceLines.update(entranceView);
        leakLines.update(leakView);
        crossingLines.update(crossing);
      } else {
        aisleOrigin.current = null;
        callbacks.current.onMaintenanceViewChange(null);
        callbacks.current.onInletViewChange(null);
        callbacks.current.onEnvironmentViewChange(null);
        callbacks.current.onEntranceViewChange(null);
        callbacks.current.onLeakViewChange(null);
        callbacks.current.onCrossingChange(null);
        callbacks.current.onPowerViewChange(false);
        callbacks.current.onNetworkViewChange(null);
        callbacks.current.onRangeViewChange(null, null);
        callbacks.current.onSlicePlaneChange(false);
        callbacks.current.onSliceViewChange(false);
        airflowWorkspace.setView(null);
        callbacks.current.onAirflowViewChange(null);
      }
      active.onRoomViewMemory = setRoomViewSaved;
      setRoomViewSaved(false);
      active.onAssets = setAssets;
      setAssets({ ...active.assetLoader.state });
      engine.current = active;
      setSupported(active.pipeline.available);
      onError("");
    } catch {
      active?.dispose();
      active = null;
      onError("三维场景启动失败，请检查 WebGL 2 与硬件加速。");
    }
    const visibility = () => {
      clockEpoch.current = performance.now();
      if (active) {
        active.paused = document.hidden || sceneSuspended.current;
        active.invalidate();
      }
    };
    visibility();
    document.addEventListener("visibilitychange", visibility);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      dataGeometry.current?.dispose();
      dataGeometry.current = null;
      sliceEvidenceGeometry.current?.dispose();
      sliceEvidenceGeometry.current = null;
      sliceGeometry.current?.dispose();
      sliceGeometry.current = null;
      airflowGeometry.current?.dispose();
      airflowGeometry.current = null;
      maintenanceGeometry.current?.dispose();
      maintenanceGeometry.current = null;
      powerGeometry.current?.dispose();
      powerGeometry.current = null;
      inletGeometry.current?.dispose();
      inletGeometry.current = null;
      environmentGeometry.current?.dispose();
      environmentGeometry.current = null;
      entranceGeometry.current?.dispose();
      entranceGeometry.current = null;
      leakGeometry.current?.dispose();
      leakGeometry.current = null;
      crossingGeometry.current?.dispose();
      crossingGeometry.current = null;
      networkGeometry.current?.dispose();
      networkGeometry.current = null;
      active?.dispose();
      engine.current = null;
    };
  }, [retry, onError]);
  useEffect(() => {
    // 连续重建失败后没有引擎可退出旧观察，改查其他范围时丢弃待恢复的姿态。
    if (!engine.current) {
      recoveryPose.current = null;
      recordRecoveryPose.current = null;
    }
  }, [
    layer,
    selectedId,
    networkLinkId,
    powerLinkId,
    unitRange?.first,
    unitRange?.last,
    sliceInspection?.deviceId,
    layoutViewRevision,
  ]);
  useEffect(() => {
    // 归位时选回起点对象属于同一次恢复，保留刚还原的柜面分段。
    if (
      state.level === "rack" &&
      taskReturn?.camera?.range &&
      taskReturn.selected === selectedId
    )
      return;
    engine.current?.clearRangeView();
  }, [
    unitRange?.rackId,
    unitRange?.first,
    unitRange?.last,
    state.level,
    state.deviceId,
    selectedId,
    layer,
    shotRevision,
    retry,
  ]);
  useEffect(() => {
    const active = engine.current;
    if (!active || !rangeViewCommand) return;
    if (rangeViewCommand.action === "return") {
      closeDisplayMenu();
      active.restoreRangeView();
    } else if (unitRange && layer === "overview") {
      setOrbit(false);
      active.observeRange(
        unitRange,
        rangeViewCommand.action,
        rangeViewCommand.segmentId ?? null,
      );
    }
    setView(active.currentView);
  }, [rangeViewCommand?.revision]);
  useEffect(() => {
    const active = engine.current;
    if (!active) return;
    active.onInspectPanelPort =
      layer === "overview"
        ? (port) => callbacks.current.onInspectPanelPort(port)
        : undefined;
    markPanelPort(active.models.fixtures, panelPort);
    if (panelPort) setOrbit(false);
    active.invalidate();
  }, [panelPort, layer, retry]);
  useEffect(() => {
    const active = engine.current;
    if (!active) return;
    active.unitRange = unitRange;
    active.invalidate();
  }, [unitRange, retry]);
  useEffect(() => {
    const active = engine.current;
    if (!active) return;
    active.isolatedPartId = isolatedPartId;
    active.companionPartIds = companionPartIds;
    if (companionPartIds.length) setOrbit(false);
    active.layerPose = layerPose;
    active.layerScopeId = layerScopeId;
    active.compactStoragePose = compactStoragePose;
    active.dimmPose = dimmPose;
    active.rearRowPose = rearRowPose;
    active.storageContact = storageContact;
    active.storageConnectorPose = storageConnectorPose;
    active.storageBoardDisk = storageBoardDisk;
    active.invalidate();
    if (
      !isolatedPartId &&
      state.level === "device" &&
      active.partInspection?.deviceId === state.deviceId
    )
      setView(active.partInspection.previous.view);
  }, [
    isolatedPartId,
    companionPartIds,
    layerPose,
    layerScopeId,
    compactStoragePose,
    dimmPose,
    rearRowPose,
    storageContact,
    storageConnectorPose,
    storageBoardDisk,
    state.level,
    state.deviceId,
    retry,
  ]);
  useEffect(() => {
    if (!fanViewRevision || currentState.current.level !== "device") return;
    setOrbit(false);
    engine.current?.view(fanViewSide, true);
    setView(fanViewSide);
  }, [fanViewRevision]);
  useEffect(() => {
    if (!storageViewRevision || currentState.current.level !== "device") return;
    setOrbit(false);
    const next = storageContact || layerPose ? "iso" : "front";
    engine.current?.view(next, true);
    setView(next);
  }, [storageViewRevision]);
  useImperativeHandle(
    captureTaskView,
    () => (level) => engine.current?.captureTaskView(level) ?? null,
    [],
  );
  useEffect(() => {
    const active = engine.current;
    if (!active) return;
    clockEpoch.current = performance.now();
    active.paused = document.hidden || suspended;
    active.invalidate();
  }, [suspended]);
  useEffect(() => {
    const active = engine.current;
    if (!active) return;
    const previous = taskReturn?.camera;
    active.taskReturnView = previous ?? null;
    if (taskReturn) closeDisplayMenu();
    if (previous) {
      setOrbit(false);
      if (active.state.level === previous.level) active.view(previous.view);
      setView(previous.view);
    }
  }, [taskReturn, retry]);
  useEffect(() => {
    const active = engine.current;
    active?.update(state);
    if (
      active &&
      state.level === "rack" &&
      state.focusRevision !== previousScene.current.focusRevision
    ) {
      // 资源定位保留机柜上下文，避免自动贴到封闭设备内部。
      const rear =
        !!pduById(state.selected) ||
        (supply?.traceId && supply.deviceId === state.selected);
      const rackView = rear ? "rear" : "iso";
      active.view(rackView, false);
      setView(rackView);
      if (
        previousScene.current.level === "rack" &&
        previousScene.current.deviceId !== state.deviceId
      ) {
        active.camera.position.copy(active.targetPosition);
        active.controls.target.copy(active.targetLook);
        active.controls.update();
        active.moving = false;
        if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
          host.current?.animate([{ opacity: 0 }, { opacity: 1 }], {
            duration: 220,
            easing: "ease-out",
          });
      }
    }
    previousScene.current = state;
  }, [state, retry]);
  useEffect(() => {
    // 演示预设使用相同的空间构图，便于直接比较图层；普通操作不触发。
    recoveryPose.current = null;
    startupView.current = null;
    if (engine.current) engine.current.studioOrigin = null;
    const next = currentState.current.level === "room" ? "interior" : "iso";
    setTemperatureSliceControls(initialSliceControls());
    engine.current?.view(next);
    setView(next);
  }, [shotRevision, setTemperatureSliceControls]);
  useEffect(() => {
    if (engine.current) {
      engine.current.analysisLayer = layer !== "overview";
      engine.current.telemetry.mode = presentation.mode;
      engine.current.invalidate();
      // 旧遥测关系线与新的布置路径分开，避免重复叠加。
      engine.current.telemetry.enabled = false;
      engine.current.telemetry.root.visible = false;
      engine.current.showLabels = true;
    }
  }, [layer, presentation.mode, retry]);
  useEffect(() => {
    const active = engine.current;
    if (!active) return;
    active.pipeline.enabled = quality;
    active.invalidate();
  }, [quality, retry]);
  useEffect(() => {
    if (engine.current) {
      if (orbit) {
        engine.current.clearAirflowView();
        engine.current.clearSliceView();
        engine.current.clearRangeView();
        engine.current.clearNetworkView();
        engine.current.clearPowerView();
        engine.current.clearInletView();
        engine.current.clearEnvironmentView();
        engine.current.clearEntranceView();
        engine.current.clearLeakView();
        engine.current.clearCrossingView();
        engine.current.clearMaintenanceView();
      }
      engine.current.autoOrbit = orbit;
      engine.current.invalidate();
    }
  }, [orbit, retry]);
  useEffect(() => {
    // 层级切换与定位共用场景已经采用的视角，机房内聚焦机柜时同样是等轴近景。
    if (engine.current) setView(engine.current.currentView);
  }, [state.level, state.focusRevision]);
  useEffect(() => {
    if (!tourShot) return;
    engine.current?.view(tourShot.view, tourShot.focus);
    setView(tourShot.view);
  }, [tourShot?.revision, retry]);
  useEffect(() => {
    dataGeometry.current?.update(
      environmentPointView || inletView
        ? []
        : reviewSpatialMarks(state, layer, readings),
    );
  }, [state, layer, readings, retry, environmentPointView, inletView]);
  const maintenanceControls = useRef<HTMLDivElement>(null);
  const maintenanceFocus = useRef<
    "entry" | "view" | "previous" | "next" | "origin" | null
  >(null);
  const restoreMaintenance = () => {
    closeDisplayMenu();
    maintenanceFocus.current = "view";
    engine.current?.restoreMaintenanceView();
    if (engine.current) setView(engine.current.currentView);
  };
  const leaveMaintenanceStep = () => {
    if (!sceneSettled) return;
    if (maintenanceView) restoreMaintenance();
    else {
      maintenanceFocus.current = "entry";
      setMaintenanceScope(null);
    }
  };
  const observeMaintenance = (next: MaintenanceView) => {
    onTakeover();
    setOrbit(false);
    maintenanceFocus.current = "view";
    engine.current?.observeMaintenance(selectedId, next);
  };
  const aisleSequence = maintenanceView?.aisle
    ? maintenanceAisleSequence(selectedId)
    : null;
  const moveAlongAisle = (
    rackId: string | undefined,
    action: "previous" | "next" | "origin",
  ) => {
    if (!rackId || !sceneSettled || !engine.current || engine.current.moving)
      return;
    onTakeover();
    maintenanceFocus.current = action;
    setMaintenanceScope((scope) => scope && { ...scope, rackId });
    onSelect(rackId);
    engine.current.observeMaintenance(
      rackId,
      maintenanceView?.view === "doors" ? "doors" : "aisle",
    );
  };
  useEffect(() => {
    engine.current?.frameMaintenance();
  }, [maintenanceView]);
  useEffect(() => {
    if (!maintenanceFocus.current) return;
    let frame = 0;
    const focus = () => {
      const target =
        maintenanceFocus.current === "entry"
          ? "[data-maintenance-entry]"
          : maintenanceFocus.current === "view"
            ? "[data-maintenance-mode]"
            : `[data-aisle-step="${maintenanceFocus.current}"]:not(:disabled)`;
      const button =
        maintenanceControls.current?.querySelector<
          HTMLButtonElement | HTMLSelectElement
        >(target) ??
        maintenanceControls.current?.querySelector<
          HTMLButtonElement | HTMLSelectElement
        >("[data-maintenance-mode]");
      if (!button) {
        maintenanceFocus.current = null;
        return;
      }
      // 镜头与 React 的就绪反馈可能在不同帧提交，等按钮重新启用再归还焦点。
      if (engine.current?.moving || button.disabled) {
        frame = requestAnimationFrame(focus);
        return;
      }
      button.focus({ preventScroll: true });
      maintenanceFocus.current = null;
    };
    frame = requestAnimationFrame(focus);
    return () => cancelAnimationFrame(frame);
  }, [maintenanceView, sceneSettled, inspecting]);
  useEffect(() => {
    if (
      maintenanceView &&
      (layer !== "overview" ||
        state.level !== "room" ||
        !!networkLinkId ||
        !maintenanceViewIncludes(maintenanceView, selectedId))
    )
      engine.current?.clearMaintenanceView();
  }, [maintenanceView, layer, state.level, networkLinkId, selectedId]);
  useEffect(() => {
    const active = engine.current;
    if (!active || !aisleCommand) return;
    maintenanceFocus.current = null;
    if (!aisleCommand.rackId) {
      active.clearMaintenanceView();
      setMaintenanceScope(null);
      return;
    }
    const { rackId, grilleId } = aisleCommand;
    if (grilleId === undefined) aisleOrigin.current = rackId;
    setMaintenanceScope({ rackId, paired: true });
    setOrbit(false);
    if (grilleId === undefined) maintenanceFocus.current = "view";
    active.observeMaintenance(rackId, "aisle", grilleId);
  }, [aisleCommand]);
  useEffect(() => {
    const active = engine.current;
    if (!active || !inletViewCommand) return;
    if (inletViewCommand.action === "return") {
      closeDisplayMenu();
      active.restoreInletView();
    } else if (inletPair && layer === "environment") {
      setOrbit(false);
      active.observeInlet(inletPair);
    }
    setView(active.currentView);
  }, [inletViewCommand?.revision]);
  useEffect(() => {
    engine.current?.frameInlet();
  }, [inletView]);
  useEffect(() => {
    if (
      inletView &&
      (!inletPair ||
        state.level !== "room" ||
        layer !== "environment" ||
        inletPair.firstId !== inletView.pair.firstId ||
        inletPair.secondId !== inletView.pair.secondId)
    )
      engine.current?.clearInletView();
  }, [inletView, inletPair, state.level, layer]);
  useEffect(() => {
    const active = engine.current;
    if (!active || !environmentViewCommand) return;
    if (environmentViewCommand.action === "return") {
      closeDisplayMenu();
      active.restoreEnvironmentView();
      // 返回起点会一并还原侧栏，画幅变化只更新投影。
      if (!environmentPair) active.preservePanelView();
    } else if (environmentPair && layer === "environment") {
      setOrbit(false);
      active.observeEnvironment(environmentPair);
    }
    setView(active.currentView);
  }, [environmentViewCommand?.revision]);
  useEffect(() => {
    engine.current?.frameEnvironment();
  }, [environmentView]);
  useEffect(() => {
    if (
      environmentView &&
      (!environmentPair || state.level !== "room" || layer !== "environment")
    )
      engine.current?.clearEnvironmentView();
  }, [environmentView, environmentPair, state.level, layer]);
  useEffect(() => {
    const active = engine.current;
    if (!active || !entranceViewCommand) return;
    if (!entranceViewCommand.view) {
      fixtureReturnEntry.current = entranceView
        ? ".entrance-view-entry button"
        : null;
      active.restoreEntranceView();
    } else if (layer === "overview") {
      fixtureReturnEntry.current = null;
      if (entranceViewCommand.sample === undefined)
        fixtureRangeFocus.current = true;
      setOrbit(false);
      active.observeEntrance(
        entranceViewCommand.view,
        entranceViewCommand.sample,
      );
    }
    setView(active.currentView);
  }, [entranceViewCommand?.revision]);
  useEffect(() => {
    engine.current?.frameEntrance();
  }, [entranceView?.view]);
  useEffect(() => {
    const active = engine.current;
    // 切换门区对象和观察范围时，以已执行命令的新范围校验对象。
    const view = active?.currentEntranceView;
    if (
      view &&
      (layer !== "overview" ||
        state.level !== "room" ||
        !entranceViewIncludes(selectedId, view))
    )
      active.clearEntranceView();
  }, [entranceView, layer, state.level, selectedId]);
  useEffect(() => {
    if (!(entranceView || leakView) || !fixtureRangeFocus.current) return;
    let frame = 0;
    const focus = () => {
      const select = host.current
        ?.closest(".study-stage")
        ?.querySelector<HTMLSelectElement>(
          ".fixture-observation-controls select",
        );
      if (!select) return;
      if (engine.current?.moving || select.disabled) {
        frame = requestAnimationFrame(focus);
        return;
      }
      select.focus({ preventScroll: true });
      fixtureRangeFocus.current = false;
    };
    frame = requestAnimationFrame(focus);
    return () => cancelAnimationFrame(frame);
  }, [entranceView, leakView, sceneSettled]);
  useEffect(() => {
    const entrySelector = fixtureReturnEntry.current;
    if (entranceView || leakView || !entrySelector) return;
    let frame = 0;
    const focus = () => {
      if (engine.current?.moving) {
        frame = requestAnimationFrame(focus);
        return;
      }
      const workspace = host.current?.closest(".workspace-ui");
      const detailsEntry =
        workspace?.querySelector<HTMLButtonElement>(entrySelector);
      const entry = detailsEntry?.getClientRects().length
        ? detailsEntry
        : workspace?.querySelector<HTMLElement>(
            ".review-camera select, .review-camera button",
          );
      if (entry instanceof HTMLButtonElement && entry.disabled) {
        frame = requestAnimationFrame(focus);
        return;
      }
      entry?.focus({ preventScroll: true });
      fixtureReturnEntry.current = null;
    };
    frame = requestAnimationFrame(focus);
    return () => cancelAnimationFrame(frame);
  }, [entranceView, leakView, sceneSettled]);
  useEffect(() => {
    const active = engine.current;
    if (!active || !leakViewCommand) return;
    if (!leakViewCommand.view) {
      fixtureReturnEntry.current = leakView?.fitting?.outlet
        ? ".leak-outlet-entry"
        : leakView
          ? ".leak-path-entry"
          : null;
      closeDisplayMenu();
      active.restoreLeakView();
    } else if (layer === "overview") {
      fixtureReturnEntry.current = null;
      fixtureRangeFocus.current = leakViewCommand.target === undefined;
      setOrbit(false);
      active.observeLeak(leakViewCommand.view, leakViewCommand.target);
    }
    setView(active.currentView);
  }, [leakViewCommand?.revision]);
  useEffect(() => {
    engine.current?.frameLeak();
  }, [leakView?.view]);
  useEffect(() => {
    if (
      leakView &&
      (layer !== "overview" ||
        state.level !== "room" ||
        !leakViewIncludes(selectedId))
    )
      engine.current?.clearLeakView();
  }, [leakView, layer, state.level, selectedId]);
  useEffect(() => {
    const active = engine.current;
    if (!crossingCommand) return;
    const pair = crossingCommand.pair;
    if (pair?.kind === "tray-mount" && crossing?.kind !== "tray-mount") {
      trayMountOrigin.current = active?.captureRecoveryPose() ?? null;
    } else if (
      pair &&
      pair === trayMountOrigin.current?.observations.crossingObservation?.pair
    ) {
      if (error) recordRecoveryPose.current = trayMountOrigin.current;
      trayMountOrigin.current = null;
      if (error) return;
    } else if (pair?.kind !== "tray-mount") trayMountOrigin.current = null;
    if (!active) return;
    if (crossingCommand.dismiss) active.clearCrossingView();
    else if (!crossingCommand.pair) active.restoreCrossingView();
    else if (layer === "overview") {
      setOrbit(false);
      active.observeCrossing(crossingCommand.pair);
    }
    setView(active.currentView);
  }, [crossingCommand?.revision]);
  useEffect(() => {
    engine.current?.frameCrossing();
  }, [crossing?.id]);
  useEffect(() => {
    if (
      crossing &&
      (layer !== "overview" ||
        state.level !== "room" ||
        !crossingObjectIds(crossing).includes(selectedId))
    )
      engine.current?.clearCrossingView();
  }, [crossing, layer, state.level, selectedId]);
  useEffect(() => {
    const active = engine.current;
    if (!active || !powerViewCommand) return;
    if (powerViewCommand.action === "return") {
      closeDisplayMenu();
      powerReturning.current = true;
      active.restorePowerView();
    } else if (layer === "power") {
      powerReturning.current = false;
      setOrbit(false);
      active.observePower(
        selectedId,
        powerLinkId,
        powerViewCommand.action === "observe-pair",
        typeof powerViewCommand.action === "object"
          ? powerViewCommand.action.mount
          : undefined,
      );
    }
    setView(active.currentView);
  }, [powerViewCommand?.revision]);
  useEffect(() => {
    if (!powerViewActive) return;
    const legend = host.current
      ?.closest(".study-stage")
      ?.querySelector(".review-legend");
    if (!legend) return;
    const observer = new ResizeObserver(() => engine.current?.refitPowerView());
    observer.observe(legend);
    return () => observer.disconnect();
  }, [powerViewActive, powerViewPaired]);
  useEffect(() => {
    if (powerViewActive || !powerReturning.current) return;
    let frame = 0;
    const restoreFocus = () => {
      if (engine.current?.moving) {
        frame = requestAnimationFrame(restoreFocus);
        return;
      }
      const entry = host.current
        ?.closest(".study-stage")
        ?.querySelector<HTMLSelectElement>(".power-view-actions select");
      if (entry?.disabled) {
        frame = requestAnimationFrame(restoreFocus);
        return;
      }
      powerReturning.current = false;
      entry?.focus({ preventScroll: true });
    };
    frame = requestAnimationFrame(restoreFocus);
    return () => cancelAnimationFrame(frame);
  }, [powerViewActive]);
  useEffect(() => {
    if (layer !== "power" || isolatedPartId) engine.current?.clearPowerView();
    else engine.current?.updatePowerView(selectedId, powerLinkId);
  }, [supply, layer, selectedId, isolatedPartId, shotRevision, retry]);
  useEffect(() => {
    networkGeometry.current?.update(
      visibleNetworkMarkers,
      network.length ? patch : null,
      selectedId,
      patchSection,
    );
    if (engine.current) engine.current.patchPoints = patch;
  }, [network, visibleNetworkMarkers, patch, selectedId, patchSection, retry]);
  useEffect(() => {
    const active = engine.current;
    if (!active || !networkViewCommand) return;
    if (networkViewCommand.action === "return") {
      closeDisplayMenu();
      active.restoreNetworkView();
    } else if (layer === "overview") {
      setOrbit(false);
      active.observeNetwork(
        selectedId,
        networkLinkId,
        networkViewCommand.action,
      );
    }
    setView(active.currentView);
  }, [networkViewCommand?.revision]);
  useEffect(() => {
    engine.current?.updateNetworkView(
      selectedId,
      layer === "overview" && !isolatedPartId ? networkLinkId : null,
    );
  }, [network, patch, layer, selectedId, isolatedPartId, shotRevision, retry]);
  useEffect(() => {
    const active = engine.current;
    if (!active || !sliceViewCommand) return;
    if (sliceViewCommand.action === "return") {
      restoreSliceView();
    } else if (sliceInspection?.context && slice && sliceVisible) {
      setOrbit(false);
      active.observeSlice(sliceInspection.context);
    }
    setView(active.currentView);
  }, [sliceViewCommand?.revision]);
  useEffect(() => {
    engine.current?.updateSliceView(
      slice && sliceVisible ? (sliceInspection?.context ?? null) : null,
    );
  }, [sliceInspection?.context, slice, sliceVisible, shotRevision, retry]);
  useEffect(() => {
    sliceEvidenceGeometry.current?.update(
      slice && sliceVisible ? (sliceInspection?.context ?? null) : null,
      sliceInspection?.sourceId ?? null,
    );
  }, [slice, sliceVisible, sliceInspection, retry]);
  useEffect(() => {
    // 换排保留原选择；只有主动换到无关对象时结束观察。
    if (!slicePlaneActive || selectedId === "room-01") return;
    const row = sliceRackRows.find((item) => item.id === sliceControls.rowId);
    const rackId =
      devices.find((item) => item.id === selectedId)?.rackId ?? selectedId;
    if (!row?.rackIds.includes(rackId)) engine.current?.clearSliceView();
  }, [selectedId]);
  useEffect(() => {
    engine.current?.updateSlicePlane(
      sliceVisible && !sliceInspection ? slice : null,
    );
  }, [slice, sliceVisible, sliceInspection, retry]);
  useEffect(() => {
    engine.current?.clearSliceView();
  }, [shotRevision]);
  useEffect(() => {
    sliceGeometry.current?.update(sliceVisible ? slice : null);
  }, [slice, sliceVisible, retry]);
  useEffect(() => {
    engine.current?.clearAirflowView();
  }, [
    airflow?.routes[0]?.id,
    airflowVisit?.originId ?? selectedId,
    layer,
    state.level,
    shotRevision,
    retry,
  ]);
  const handledAirflowView = useRef<AirflowViewRequest | null>(null);
  useEffect(() => {
    const route = airflow?.routes[0];
    if (
      !airflowViewRequest ||
      handledAirflowView.current === airflowViewRequest ||
      !sceneSettled ||
      layer !== "airflow" ||
      route?.deviceId !== airflowViewRequest.deviceId ||
      !engine.current
    )
      return;
    handledAirflowView.current = airflowViewRequest;
    airflowWorkspace.observe(
      route,
      airflowViewRequest.view,
      !airflowViewRequest.restoreRecord,
    );
  }, [
    airflowViewRequest,
    airflow?.routes[0]?.deviceId,
    layer,
    retry,
    sceneSettled,
  ]);
  useEffect(() => {
    airflowGeometry.current?.update(visibleAirflow, flowView);
    const models = engine.current?.models;
    if (models) {
      const open = !!visibleAirflow && flowView === "supply";
      models.floor.visible = !open;
      models.supplyFloor.visible = open;
      engine.current?.invalidate();
    }
  }, [visibleAirflow, flowView, retry]);
  const grilleFront =
    crossing?.kind === "grille-seat" ? crossing.front : undefined;
  useEffect(() => {
    maintenanceGeometry.current?.update(
      grilleFront
        ? [grilleFront.area]
        : frontService
          ? [frontService.area]
          : serviceArea
            ? [serviceArea]
            : maintenance,
      comparison,
      grilleFront || grilleSweep ? undefined : maintenanceView?.overlap,
    );
    maintenanceGeometry.current?.showFrontService(frontService);
    if (engine.current) engine.current.comparedAisle = comparison;
  }, [
    grilleFront,
    maintenance,
    comparison,
    maintenanceView,
    serviceArea,
    frontService,
    grilleSweep,
    retry,
  ]);
  useEffect(() => {
    maintenanceGeometry.current?.showDoorSweeps(
      openRearService
        ? [openRearService.sweep]
        : inspecting
          ? maintenanceView?.sweeps
          : undefined,
      openRearService ? "open" : doorReference,
      grilleFront?.sweep ?? (inspecting ? grilleSweep : null),
      inspecting && !openRearService ? doorGap : null,
    );
    engine.current?.invalidate();
  }, [
    grilleFront,
    inspecting,
    maintenanceView,
    doorReference,
    doorGap,
    openRearService,
    grilleSweep,
    retry,
  ]);
  const frontArea = frontService?.area,
    frontHeight = frontService?.height,
    chassisDepth =
      frontService?.view === "chassis" ? frontService.depth : undefined;
  useEffect(() => {
    if (!frontArea || frontHeight === undefined) return;
    setOrbit(false);
    setView("iso");
    const active = engine.current;
    active?.frameFrontService(frontArea, frontHeight, chassisDepth);
    return () => {
      if (active) active.frontServiceFrame = undefined;
    };
  }, [frontArea, frontHeight, chassisDepth, state.focusRevision, retry]);
  useEffect(() => {
    if (!serviceArea || hingeX === undefined) return;
    setOrbit(false);
    setView("rear");
    engine.current?.frameRearService(serviceArea, hingeX);
  }, [serviceArea, hingeX, retry]);
  useEffect(() => {
    powerGeometry.current?.update(showSupply ? supply : null);
  }, [supply, showSupply, retry]);
  useEffect(() => {
    if (engine.current) engine.current.shellCutaway.enabled = shellCutaway;
  }, [shellCutaway, retry]);
  // 外部图形、画质和显示选项在本次提交的 effect 中更新；统一使下一帧失效。
  useEffect(() => {
    engine.current?.invalidate();
  });
  const scope = readings.get(
    state.level === "room" ? "room-01" : rackForDevice(state.deviceId).id,
  )!;
  const roomLabelDevice =
    roomDevice ??
    (state.level === "room" &&
    ((layer === "power" && !(supply && showSupply)) ||
      (layer === "environment" && !sliceInspection && !slicePlaneActive))
      ? deviceById(selectedId)
      : undefined);
  const roomRacks = sliceRow
    ? racks.filter((rack) => sliceRow.rackIds.includes(rack.id))
    : racks;
  const candidates: { id: string; name: string }[] =
    state.level === "room"
      ? roomRacks.map((rack) =>
          roomLabelDevice?.rackId === rack.id ? roomLabelDevice : rack,
        )
      : state.level === "rack"
        ? devices.filter((d) => d.rackId === rackForDevice(state.deviceId).id)
        : [
            ...partsForDevice(state.deviceId).filter((p) => {
              if (isolatedPartId === p.id) {
                // 核对中选了子件后，整组名称已在操作条呈现。
                return (
                  layer !== "overview" ||
                  (p.node !== "fans" && p.id !== storageDriveGroup) ||
                  p.id === selectedId
                );
              }
              if (isolatedPartId)
                return (
                  companionPartIds.includes(p.id) ||
                  (storageContact && p.id === "sto-midplane")
                );
              return (
                p.id === selectedId ||
                !["lid", "duct", "cable"].includes(p.node)
              );
            }),
            ...subpartsForDevice(state.deviceId).filter(
              (p) => p.id === isolatedPartId || p.id === selectedId,
            ),
          ];
  const alarmDevice =
    state.level === "room" &&
    layer === "alarms" &&
    (readings.get(selectedId)?.alarm || selectedId === alarmOriginId)
      ? deviceById(selectedId)
      : undefined;
  const labels = sceneLabels(
    alarmDevice
      ? [alarmDevice]
      : frontService ||
          rearService ||
          environmentPointView ||
          !sliceVisible ||
          layerPose ||
          dimmPose ||
          storageBoardDisk !== undefined
        ? []
        : layer === "environment" && roomLabelDevice && !moreLabels && !sliceRow
          ? [roomLabelDevice]
          : candidates,
    readings,
    {
      level: state.level,
      layer,
      selectedId,
      alarmOriginId,
      more: moreLabels || !!sliceRow,
      estimates: slice?.rackEstimates,
      hasPath: !!visibleAirflow || !!supply || network.length > 0,
      annotatedIds: [
        ...network.map((marker) => marker.partId ?? marker.deviceId),
        ...(supplyLabels?.flatMap((label) =>
          label.partId ? [label.partId] : [],
        ) ?? []),
      ],
    },
  );
  const selectedFixture =
    panelPort?.panelId !== selectedId &&
    state.level === "room" &&
    selectedId === state.selected
      ? layer === "overview"
        ? roomFacilityById(selectedId)
        : fixtureById(selectedId)
      : undefined;
  const partMeasures =
    state.level === "device" && (layer === "environment" || layer === "power");
  const labelKey =
    layer +
    (inletView?.devices.map((device) => device.id).join(":") ?? "") +
    environmentMarkers.map(({ id }) => `pair-${id}`).join(":") +
    coveragePoints.map(({ fixtureId }) => `coverage-${fixtureId}`).join(":") +
    (maintenanceView?.view ?? "") +
    (entranceView?.view ?? "") +
    (entranceView?.markers.map((marker) => marker.id).join(":") ?? "") +
    (leakView?.view ?? "") +
    (leakView?.markers.map((marker) => marker.id).join(":") ?? "") +
    (crossing?.id ?? "") +
    (crossing?.markers.map((marker) => marker.id).join(":") ?? "") +
    (selectedFixture?.id ?? "") +
    labels.map((r) => r.id).join(":") +
    (visibleAirflow?.routes.map((route) => route.id).join(":") ?? "") +
    flowView +
    returnTrayMarkers.map((marker) => marker.id).join(":") +
    areaLabels.map((label) => label.id).join(":") +
    (supplyLabels?.map((label) => label.id).join(":") ?? "") +
    (supply?.deviceId ?? "") +
    networkLinkId +
    visibleNetworkMarkers.map((marker) => marker.id).join(":");
  useEffect(() => {
    const active = engine.current;
    const viewport = host.current?.parentElement;
    const workspace = host.current?.closest<HTMLElement>(
      ".review-workspace, .study-workspace",
    );
    if (!active || !viewport || !workspace || !anchors.current) return;
    active.bindAnchors(anchors.current);
    const layout = observeLabelLayout(
      workspace,
      viewport,
      anchors.current,
      flowLines.current,
    );
    labelLayout.current = layout;
    active.onAnchorsProjected = layout.projected;
    return () => {
      layout.dispose();
      if (labelLayout.current === layout) labelLayout.current = null;
      if (active.onAnchorsProjected === layout.projected)
        active.onAnchorsProjected = null;
    };
  }, [labelKey, retry]);
  useEffect(() => {
    labelLayout.current?.invalidate();
  });
  useEffect(() => {
    engine.current?.clearRoomViewMemory();
  }, [shotRevision]);
  useEffect(() => {
    const active = engine.current;
    if (!retry || !active) return;
    const saved = recordRecoveryPose.current ?? recoveryPose.current;
    if (startupView.current?.key === presentationKey(active.state)) {
      active.taskReturnView = null;
      active.view(startupView.current.view, startupView.current.focus);
    } else if (!taskReturn?.camera && saved) {
      active.restoreRecoveryPose(saved);
    }
    recordRecoveryPose.current = null;
    recoveryPose.current = null;
    startupView.current = null;
    setView(active.currentView);
    if (
      document.activeElement === document.body ||
      document.activeElement === reloadButton.current
    ) {
      const origin = retryOrigin.current;
      const target =
        origin?.isConnected &&
        origin.checkVisibility() &&
        !origin.matches(":disabled")
          ? origin
          : displayMenu.current?.querySelector("summary");
      target?.focus({ preventScroll: true });
    }
    retryOrigin.current = null;
  }, [retry]);
  const camera = (next: View) => {
    onTakeover();
    setOrbit(false);
    recordRecoveryPose.current = null;
    const framePair = next === "top" && !!comparison;
    if (
      engine.current &&
      (!error ||
        (recoveryPose.current?.key === presentationKey(state) && !taskReturn))
    ) {
      engine.current.view(next, framePair);
      setView(engine.current.currentView);
    } else {
      recoveryPose.current = null;
      startupView.current = {
        key: presentationKey(state),
        view: next,
        focus: framePair,
      };
      setView(next);
    }
    if (framePair && matchMedia("(max-width: 600px)").matches)
      host.current
        ?.closest(".study-stage")
        ?.scrollIntoView({ block: "nearest" });
  };
  const flowTarget =
    layer === "airflow" && state.level !== "room"
      ? roomAirflowTarget(selectedId, state.deviceId)
      : null;
  const foldPowerScale =
    powerCheckVisible ||
    powerViewActive ||
    !!supply?.traceId ||
    (pduInspection?.outlet != null && !!supply);
  const deviceAlarm =
    state.level === "device" && layer === "alarms"
      ? readings.get(state.deviceId)
      : undefined;
  const deviceSeverity =
    deviceAlarm?.quality === "valid" &&
    deviceAlarm.lifecycle !== "stopped" &&
    deviceAlarm.temperature !== null &&
    deviceAlarm.alarm
      ? signalStyles[deviceAlarm.alarm === 2 ? "critical" : "warning"]
      : null;
  const powerScale = layer === "power" && (
    <>
      <span>
        {state.level === "device"
          ? "部件推导功耗 / 模型预算"
          : state.level === "rack"
            ? "整机输入 / 配置预算"
            : "机柜有效输入 / 对应设备预算"}
      </span>
      <i className="review-scale power" />
      <div className="power-scale-limits">
        <span>0%</span>
        <span>50%</span>
        <span>100%</span>
      </div>
      <small>
        <span style={{ color: signalStyles.warning.color }}>▲</span> 近预算　
        <span style={{ color: signalStyles.critical.color }}>◆</span>{" "}
        持续超限　灰色未知
      </small>
      {onInspectBudget && (
        <button
          className="power-budget-entry"
          onClick={() => {
            engine.current?.preservePanelView();
            onInspectBudget();
          }}
        >
          核对功耗预算 ↗
        </button>
      )}
    </>
  );
  return (
    <div
      className="review-scene"
      aria-label="三维场景"
      data-slice-height={slice?.height}
      data-slice-orientation={slice?.orientation}
      data-slice-row={slice?.rowId}
      data-slice-position={slice ? (slice.height ?? slice.distance) : undefined}
      data-airflow-view={flowView ?? ""}
      data-airflow-stage={airflowStage(flowView)?.kinds.join(" ") ?? ""}
      data-slice-visible={sliceVisible && !!slice}
      data-airflow-inspection={airflowVisit?.deviceId ?? ""}
      data-airflow-targets={visibleAirflow?.routes
        .map((route) => route.deviceId)
        .join(",")}
      data-airflow-grilles={visibleAirflow?.routes
        .map((route) => route.floorGrille.id)
        .join(",")}
      data-model-status={modelStatus}
      data-airflow-input={visibleAirflow?.coolingCapacity}
      data-maintenance-rack={maintenance.length ? selectedId : undefined}
      data-maintenance-aisle={comparison?.id}
      data-inlet-view={!!inletView}
      data-environment-view={!!environmentView}
      data-power-rack={supply?.rackId}
      data-power-device={supply?.deviceId ?? undefined}
      data-power-trace={supply?.traceId ?? undefined}
      data-environment-probe={ambient?.id}
      data-network-patch={patch ? networkLinkId : undefined}
      data-network-link={network.length ? networkLinkId : undefined}
    >
      <div className="review-viewport">
        <div
          className="review-canvas"
          ref={host}
          onPointerDownCapture={() => {
            setOrbit(false);
            onTakeover();
          }}
          onWheelCapture={() => {
            setOrbit(false);
            onTakeover();
          }}
        />
        <div className="review-scene-caption">
          <span>
            {state.level === "room"
              ? sliceRow
                ? `${sliceRow.name} / ${sliceRow.rackIds.length} 机柜 · ${devices.filter((device) => sliceRow.rackIds.includes(device.rackId)).length} 设备`
                : "01 号机房 / 8 机柜 · 84 设备"
              : state.level === "rack"
                ? `${rackForDevice(state.deviceId).name} / 42U`
                : `${model.name} / ${representation}`}
          </span>
          <strong>
            {environmentPointView
              ? "固定环境测点 · 模拟"
              : slice
                ? slice.orientation === "horizontal"
                  ? "进风温度水平切片 · 局部插值"
                  : `进风温度垂直切片 · ${sliceRow!.name}`
                : layer === "overview" && state.level === "rack"
                  ? "机柜总览"
                  : presentation.title}
          </strong>
          {state.level !== "device" &&
            !visibleAirflow &&
            !environmentPointView &&
            layer !== "alarms" && (
              <div className="review-scene-readings" aria-label="场景运行读数">
                <span>
                  <b>{scope.lifecycleCounts.running}</b>
                  <small>运行设备</small>
                </span>
                <span>
                  <b>
                    {scope.power === null
                      ? "—"
                      : (scope.power / 1000).toFixed(2)}
                    <i>kW</i>
                  </b>
                  <small>已知输入功耗</small>
                </span>
                <span>
                  <b>
                    {scope.temperature?.toFixed(1) ?? "—"}
                    <i>°C</i>
                  </b>
                  <small>
                    最高进风 · {scope.coverageTemperature}/{scope.count}
                  </small>
                </span>
              </div>
            )}
          {visibleAirflow && (
            <div className="review-airflow-caption" aria-label="气流路径示意">
              <p>
                气流示意 · 冷却输入 <b>{visibleAirflow.coolingCapacity}%</b>
              </p>
              <small>{visibleAirflow.label}</small>
            </div>
          )}
          <details className="review-view-explanation">
            <summary>读图说明</summary>
            <p>
              {inletView
                ? "柜前实线与虚线分别标出所查和基准设备的安装跨度。标签沿用当前共享时刻的整机进风模拟，无效状态不显示旧值；两台设备之间没有新增供风关系或温度插值。"
                : environmentPointView
                  ? "温湿度与露点对应固定探头的安装位置。资源栏的进风对照可继续核对温度切片。"
                  : slice
                    ? `${slice.orientation === "horizontal" ? "水平切片估计当前高度的进风温度。" : `垂直切片显示${sliceRow!.name}正面 ${sliceSettings.height.min.toFixed(2)}–${sliceSettings.height.max.toFixed(2)} 米高度的进风差异，滑杆调整离柜距离；标签取切面纵向最高估计。俯视时切面呈侧边，可切到前视观察。`}色条仍对应逐台设备。输入为同一时间的有效模拟读数；代表位置按U位中心假设，非独立环境测点。最近位置离线、过期或超出插值范围时留空；不推断机柜排风或整间机房温度。`
                    : presentation.description}
              {visibleAirflow &&
                " 冷风经共用地板下空间，从各排柜前格栅送至设备进风侧。柜后热风向上汇入室内回风空间，再进入精密空调顶部。箭头指示样板方向。设备进风读数可按对象查阅，风速、风量及排风温度待计量。"}
            </p>
          </details>
        </div>
        <div className="review-anchors" ref={anchors}>
          {inletView?.devices.map((device, index) => {
            const reading = index
              ? inletSnapshot!.second
              : inletSnapshot!.first;
            return (
              <button
                key={device.id}
                hidden
                data-anchor={`inlet-pair-${device.id}`}
                data-hotspot="bounds"
                data-inlet-device={device.id}
                data-anchor-kind="position"
                data-anchor-position={device.point.toArray().join(",")}
                className={`review-flow-anchor review-inlet-pair-anchor ${index ? "pair-reference" : "pair-primary"}`}
                onClick={() => onSelect(device.id)}
                aria-label={`预览同框设备 ${device.name}`}
                aria-describedby={`inlet-scene-reading-${device.id}`}
                aria-pressed={selectedId === device.id}
              >
                <b>
                  {index ? "② 基准" : "① 所查"} · {device.name}
                </b>
                <small
                  id={`inlet-scene-reading-${device.id}`}
                  style={{
                    color: metricAttentionColor(
                      readings.get(device.id),
                      "temperature",
                    ),
                  }}
                >
                  {inletView.crossRack && <span>{device.location}</span>}
                  {reading.value === null
                    ? reading.reason
                    : `${reading.value.toFixed(1)} °C`}
                </small>
              </button>
            );
          })}
          {coveragePoints.map(({ fixture }) => (
            <div
              key={fixture.id}
              hidden
              aria-hidden="true"
              data-anchor={`coverage-${fixture.id}`}
              data-hotspot="bounds"
              data-anchor-kind="position"
              data-anchor-object={fixture.id}
              data-anchor-position={fixture.position.join(",")}
              className={`review-flow-anchor review-environment-coverage-anchor${selectedId === fixture.id ? " selected" : ""}`}
            >
              <b>{fixture.name}</b>
            </div>
          ))}
          {environmentMarkers.map((marker) => (
            <div
              key={marker.id}
              hidden
              data-anchor={`pair-${marker.id}`}
              data-anchor-kind="position"
              data-anchor-position={marker.position.join(",")}
              className="review-flow-anchor review-environment-pair-anchor"
              data-selected={selectedId === marker.id}
            >
              <b>{marker.title}</b>
              <small id={`scene-environment-reading-${marker.id}`}>
                {marker.value}
              </small>
              <button
                type="button"
                className="environment-pair-scene-preview"
                data-environment-preview={marker.id}
                onClick={() => onSelect(marker.id)}
                aria-label={`预览对照测点 ${marker.name}`}
                aria-describedby={`scene-environment-reading-${marker.id}`}
                aria-pressed={selectedId === marker.id}
              />
            </div>
          ))}
          {entranceView?.markers.map((marker) => (
            <div
              key={marker.id}
              hidden
              aria-hidden="true"
              data-anchor={marker.id}
              data-hotspot={
                entranceView.jamb ||
                entranceView.view === "hinges" ||
                entranceView.view === "section" ||
                entranceView.view === "handles" ||
                entranceView.view === "heads" ||
                entranceView.view === "head-boundary" ||
                entranceView.view === "cabinet" ||
                entranceView.view === "sweep"
                  ? "center"
                  : undefined
              }
              data-anchor-kind="position"
              data-anchor-position={marker.point.toArray().join(",")}
              className="review-flow-anchor review-crossing-anchor"
            >
              <b>{marker.title}</b>
            </div>
          ))}
          {leakView?.markers.map((marker) => (
            <div
              key={marker.id}
              hidden
              aria-hidden="true"
              data-anchor={marker.id}
              data-hotspot={
                leakView.floor || leakView.route || leakView.fitting
                  ? "center"
                  : undefined
              }
              data-anchor-kind="position"
              data-anchor-position={marker.point.toArray().join(",")}
              className="review-flow-anchor review-crossing-anchor"
            >
              <b>{marker.title}</b>
            </div>
          ))}
          {crossing?.markers.map((marker) => (
            <div
              key={marker.id}
              hidden
              aria-hidden="true"
              data-anchor={marker.id}
              data-hotspot={
                crossing.kind === "grille-seat" ||
                crossing.kind === "smoke-mount" ||
                (crossing.kind === "smoke-tray" && crossing.gap) ||
                crossing.kind === "grille-intake" ||
                crossing.kind === "tray-bay" ||
                crossing.kind === "tray-support" ||
                crossing.kind === "tray-mount" ||
                crossing.kind === "light-hanger" ||
                crossing.kind === "probe-height" ||
                crossing.kind === "probe-mount" ||
                crossing.kind === "raceway-corner" ||
                crossing.kind === "raceway-axis" ||
                crossing.kind === "light-rod" ||
                crossing.kind === "lighting-round" ||
                crossing.kind === "rear-wall" ||
                crossing.kind === "roof-pdu" ||
                crossing.kind === "drain-joint" ||
                crossing.kind === "roof-entry"
                  ? "center"
                  : undefined
              }
              data-anchor-kind="position"
              data-anchor-position={marker.point.toArray().join(",")}
              className="review-flow-anchor review-crossing-anchor"
            >
              <b>{marker.title}</b>
            </div>
          ))}
          {visibleNetworkMarkers.map((marker) => (
            <div
              key={marker.id}
              hidden
              aria-hidden="true"
              data-anchor={marker.id}
              data-hotspot={patch ? "bounds" : undefined}
              data-patch-device={patch ? marker.deviceId : undefined}
              data-anchor-part={marker.partId}
              data-anchor-kind={marker.partId ? "part-position" : "position"}
              data-anchor-level={state.level}
              data-anchor-position={marker.point?.join(",")}
              className="review-flow-anchor review-network-anchor"
            >
              <b>
                {marker.title}
                {patch && ` · ${unitLabel(marker.deviceId)}`}
              </b>
            </div>
          ))}
          {supplyLabels?.map((label) => (
            <div
              key={label.id}
              hidden
              aria-hidden="true"
              data-anchor={label.id}
              data-hotspot={mount ? "center" : undefined}
              data-anchor-part={label.partId}
              data-anchor-kind={label.partId ? "power-part" : "position"}
              data-anchor-level={state.level}
              data-anchor-position={label.point?.join(",")}
              className="review-flow-anchor review-power-anchor"
            >
              <b>{label.title}</b>
            </div>
          ))}
          {areaLabels.map((area) => (
            <div
              key={area.id}
              hidden
              aria-hidden="true"
              data-anchor={area.id}
              data-anchor-level={
                frontService || openRearService ? "rack" : "room"
              }
              data-hotspot={
                maintenanceView?.sweeps ||
                frontService ||
                openRearService ||
                grilleSweep
                  ? "center"
                  : undefined
              }
              data-anchor-kind="position"
              data-anchor-position={area.position.join(",")}
              className="review-flow-anchor review-maintenance-anchor"
            >
              <b>{area.text}</b>
            </div>
          ))}
          {visibleAirflow?.routes.flatMap((route) =>
            route.endpoints
              .filter((endpoint) =>
                showAirflowEndpoint(flowView, endpoint.kind),
              )
              .map((endpoint) => (
                <div
                  key={`${route.id}-${endpoint.kind}`}
                  hidden
                  aria-hidden="true"
                  data-anchor={`${route.id}-${endpoint.kind}`}
                  data-hotspot={
                    flowView === "terminal-face" ? "center" : undefined
                  }
                  data-anchor-kind="position"
                  data-anchor-position={endpoint.point.join(",")}
                  className={`review-flow-anchor review-airflow-endpoint flow-${endpoint.kind} ${route.animated ? "" : "is-static"}`}
                >
                  <b>{endpoint.label}</b>
                </div>
              )),
          )}
          {returnTrayMarkers.map(({ id, title, point, objectId }) => (
            <div
              key={id}
              hidden
              aria-hidden="true"
              data-anchor={id}
              data-anchor-object={objectId}
              data-hotspot="center"
              data-anchor-kind="position"
              data-anchor-position={point.toArray().join(",")}
              className="review-flow-anchor review-crossing-anchor"
            >
              <b>{title}</b>
            </div>
          ))}
          {selectedFixture &&
            !entranceView &&
            !leakView &&
            !crossing &&
            !coveragePoints.length &&
            !environmentMarkers.length && (
              <button
                hidden
                data-anchor={selectedFixture.id}
                data-anchor-kind="position"
                data-anchor-position={selectedFixture.position.join(",")}
                data-anchor-object={selectedFixture.id}
                className="review-anchor review-fixture-anchor selected"
                onClick={() => onSelect(selectedFixture.id)}
                onDoubleClick={() => onSelect(selectedFixture.id, true)}
              >
                <b>{selectedFixture.name}</b>
                {ambient && (
                  <small>
                    {environmentValue(ambient.temperature.value, "°C")}
                    {ambient.temperature.quality !== "valid" &&
                      `（${environmentQuality[ambient.temperature.quality]}）`}{" "}
                    · {environmentValue(ambient.humidity.value, "%RH")}
                    {ambient.humidity.quality !== "valid" &&
                      `（${environmentQuality[ambient.humidity.quality]}）`}{" "}
                    · 模拟
                  </small>
                )}
              </button>
            )}
          {labels.map((item) => {
            const reading = readings.get(item.id)!;
            const alarm =
              layer === "alarms" && reading.alarm
                ? signalStyles[reading.alarm === 2 ? "critical" : "warning"]
                : null;
            const deviceInlet =
              layer === "environment" && roomLabelDevice?.id === item.id;
            const rackSlice = !deviceInlet && slice;
            const temperature = rackSlice
              ? rackSlice.rackEstimates.get(item.id)
              : reading.temperature;
            const ratio = budgetRatio(reading.power, reading.budget);
            const ownBudget =
              layer === "power"
                ? budgetStateText(reading.budgetState, ratio)
                : undefined;
            const memberLevel =
              layer === "power" ? reading.memberBudgetLevel : undefined;
            const memberHint = memberLevel
              ? `柜内 ${reading.memberBudgetCount} 台设备需关注预算`
              : undefined;
            let accent: string | undefined = alarm?.color;
            if (
              reading.quality !== "valid" &&
              (layer === "power" || layer === "environment")
            ) {
              accent = signalStyles[reading.quality].color;
            } else if (reading.quality === "valid") {
              if (layer === "environment" && temperature != null)
                accent =
                  "#" +
                  temperatureColor(
                    temperature,
                    undefined,
                    state.level === "device" ? 80 : 45,
                  ).getHexString();
              if (layer === "power" && ratio !== null)
                accent =
                  "#" +
                  powerColor(
                    ratio,
                    undefined,
                    reading.budgetState,
                  ).getHexString();
            }
            return (
              <button
                hidden
                key={item.id}
                title={
                  slicePlaneActive
                    ? "柜旁读数为该柜切面最高估计，不是整柜输入最高值"
                    : [
                        partMeasures ? item.name : undefined,
                        ownBudget,
                        memberHint,
                      ]
                        .filter(Boolean)
                        .join(" · ") || undefined
                }
                data-anchor={item.id}
                data-hotspot={
                  partMeasures
                    ? model.category === "server"
                      ? "center"
                      : "bounds"
                    : state.level === "rack" &&
                        (alarm ||
                          ownBudget ||
                          (layer === "environment" &&
                            metricAttentionColor(reading, "temperature"))) &&
                        item.id === state.selected
                      ? "bounds"
                      : undefined
                }
                data-anchor-kind={
                  alarmDevice || item.id === roomLabelDevice?.id
                    ? "device"
                    : state.level === "room"
                      ? "rack"
                      : state.level === "rack"
                        ? "device"
                        : "part"
                }
                style={
                  accent
                    ? { borderInlineStart: `3px solid ${accent}` }
                    : undefined
                }
                className={`review-anchor ${item.id === state.selected ? "selected" : ""}`}
                onClick={() => onSelect(item.id)}
                onDoubleClick={() => onSelect(item.id, true)}
              >
                <b>
                  {state.level === "device"
                    ? partMeasures
                      ? (componentById(item.id)?.slot ?? item.name)
                      : item.name
                    : item.name.split(" ")[0]}
                  {memberLevel && (
                    <small
                      aria-label={memberHint}
                      style={{
                        color:
                          signalStyles[
                            memberLevel === "over" ? "critical" : "warning"
                          ].color,
                      }}
                    >
                      {memberLevel === "over" ? " ◆" : " ▲"}
                    </small>
                  )}
                </b>
                {alarm && (
                  <small style={{ color: alarm.color }}>
                    {alarm.icon} {alarm.label}
                    {reading.count > 1 && reading.alarmCount > 1
                      ? ` · ${reading.alarmCount} 台异常`
                      : ""}
                  </small>
                )}
                {state.level === "room" && unitRange?.rackId === item.id && (
                  <span>{spaceRangeLabel(unitRange)}</span>
                )}
                {roomDevice && item.id === roomDevice.id && (
                  <span>
                    {rackForDevice(item.id).name} · {unitLabel(item.id)}
                  </span>
                )}
                {layer !== "overview" &&
                  layer !== "alarms" &&
                  layer !== "airflow" && (
                    <span>
                      {reading.quality !== "valid"
                        ? `${signalStyles[reading.quality].icon} ${qualityNames[reading.quality]}`
                        : layer === "environment"
                          ? rackSlice
                            ? temperature == null
                              ? rackSlice.orientation === "horizontal"
                                ? "本层无估计"
                                : "切面无估计"
                              : `${slicePlaneActive ? "约" : rackSlice.orientation === "horizontal" ? "本层约" : "切面最高约"} ${temperature.toFixed(1)} °C`
                            : reading.temperature === null
                              ? "—"
                              : `${deviceInlet ? "进风 " : reading.count > 1 ? "最高 " : ""}${reading.temperature.toFixed(1)} °C`
                          : reading.power === null
                            ? "—"
                            : reading.power >= 1000
                              ? `${(reading.power / 1000).toFixed(2)} kW`
                              : `${reading.power.toFixed(0)} W`}
                    </span>
                  )}
                {layer === "power" &&
                  reading.quality === "valid" &&
                  ratio !== null && (
                    <em
                      className="power-label-load"
                      title={
                        ownBudget ??
                        (reading.count > 1 ? "占有效设备预算" : "占配置预算")
                      }
                    >
                      {reading.budgetState?.level === "over"
                        ? "◆ "
                        : reading.budgetState
                          ? "▲ "
                          : ""}
                      {budgetPercent(ratio)}
                      <i aria-hidden="true">
                        <i
                          style={{
                            width: `${Math.min(ratio, 1) * 100}%`,
                            backgroundColor: accent,
                          }}
                        />
                      </i>
                    </em>
                  )}
              </button>
            );
          })}
        </div>
        {!error && (
          <ModelLoadNotice
            key={state.level === "device" ? model.id : "facilities"}
            state={assets}
            current={
              state.level === "device" ? (model.id as ModelAssetId) : undefined
            }
            onInteract={onTakeover}
            onRetry={(ids) => engine.current?.retryModels(ids)}
          />
        )}
        {(inletView ||
          entranceView ||
          leakView ||
          crossing ||
          selectedFixture ||
          coveragePoints.length > 0 ||
          airflow ||
          frontService ||
          maintenance.length > 0 ||
          supply ||
          network.length > 0 ||
          labels.some((item) => partMeasures || item.id === selectedId)) && (
          <svg className="review-flow-lines" aria-hidden="true" ref={flowLines}>
            {inletView?.devices.map((device, index) => (
              <line
                className={index ? "pair-reference" : "pair-primary"}
                key={device.id}
                data-flow-line={`inlet-pair-${device.id}`}
              />
            ))}
            {environmentMarkers.map((marker) => (
              <line key={marker.id} data-flow-line={`pair-${marker.id}`} />
            ))}
            {coveragePoints.map(({ fixtureId }) => (
              <line key={fixtureId} data-flow-line={`coverage-${fixtureId}`} />
            ))}
            {entranceView?.markers.map((marker) => (
              <line key={marker.id} data-flow-line={marker.id} />
            ))}
            {leakView?.markers.map((marker) => (
              <line key={marker.id} data-flow-line={marker.id} />
            ))}
            {crossing?.markers.map((marker) => (
              <line key={marker.id} data-flow-line={marker.id} />
            ))}
            {selectedFixture &&
              !entranceView &&
              !leakView &&
              !crossing &&
              !coveragePoints.length &&
              !environmentMarkers.length && (
                <line data-flow-line={selectedFixture.id} />
              )}
            {labels
              .filter((item) => partMeasures || item.id === selectedId)
              .map((item) => (
                <line key={item.id} data-flow-line={item.id} />
              ))}
            {areaLabels.map((area) => (
              <line key={area.id} data-flow-line={area.id} />
            ))}
            {supplyLabels?.map((label) => (
              <line key={label.id} data-flow-line={label.id} />
            ))}
            {visibleNetworkMarkers.map((marker) => (
              <line key={marker.id} data-flow-line={marker.id} />
            ))}
            {visibleAirflow?.routes.flatMap((route) =>
              route.endpoints
                .filter((endpoint) =>
                  showAirflowEndpoint(flowView, endpoint.kind),
                )
                .map((endpoint) => (
                  <line
                    key={`${route.id}-${endpoint.kind}`}
                    data-flow-line={`${route.id}-${endpoint.kind}`}
                  />
                )),
            )}
            {returnTrayMarkers.map(({ id }) => (
              <line key={id} data-flow-line={id} />
            ))}
          </svg>
        )}
        <div
          className={`review-legend ${slice || layer === "airflow" ? "review-slice-legend" : ""}`}
          aria-label="当前图层图例"
          data-closeup-airflow={!!flowTarget || undefined}
          data-slice-orientation={slice?.orientation}
          data-flow-observation={!!flowView}
          data-slice-visible={sliceVisible}
        >
          {entranceView && (
            <FixtureObservationControls
              title="入口布置"
              subject="入口"
              views={entranceViews}
              value={entranceView.view}
              ready={sceneSettled}
              onView={onEntranceView}
            />
          )}
          {leakView && (
            <FixtureObservationControls
              title={leakView.fitting?.outlet ? "控制器出线口" : "检漏路径"}
              note={
                leakView.fitting
                  ? leakView.fitting.opened
                    ? "局部剖面 · 配置"
                    : "外壳合拢 · 配置"
                  : leakView.floor
                    ? `制冷单元 · ${assets["cooling-01"] === "ready" ? "下送风精密空调" : assets["cooling-01"] === "failed" ? "加载失败 · 简化柜体" : "简化柜体"}`
                    : undefined
              }
              subject="检漏"
              views={leakViews}
              value={leakView.view}
              ready={sceneSettled}
              onView={onLeakView}
            />
          )}
          {crossing && (
            <div
              className="crossing-scene-key"
              data-duplicate-detail={!onReturnCrossing || undefined}
              onKeyDown={(event) => {
                if (
                  event.key === "Escape" &&
                  sceneSettled &&
                  onReturnCrossing
                ) {
                  event.preventDefault();
                  event.stopPropagation();
                  onReturnCrossing();
                }
              }}
            >
              <strong>{crossing.title}</strong>
              <span>
                {crossing.kind === "grille-seat" ? (
                  crossing.row.name +
                  " · " +
                  String(crossing.index + 1).padStart(2, "0") +
                  " 号"
                ) : crossing.kind === "grille-intake" ? (
                  `进风点高差 ${crossing.offsets.y.toFixed(3)} m`
                ) : crossing.kind === "smoke-mount" ? (
                  crossing.opened ? (
                    "本体已下移"
                  ) : (
                    "本体就位"
                  )
                ) : crossing.kind === "smoke-tray" && crossing.gap ? (
                  `水平投影间距 ${(crossing.horizontal * 1000).toFixed(1)} mm`
                ) : crossing.kind === "tray-bay" ? (
                  `横托轴距 ${crossing.horizontal.toFixed(3)} m`
                ) : crossing.kind === "light-hanger" ? (
                  crossing.mount ? (
                    `安装座高 ${(crossing.mount.height * 1000).toFixed(1)} mm`
                  ) : (
                    `顶板至灯壳 ${crossing.drop.toFixed(3)} m`
                  )
                ) : crossing.kind === "probe-height" ? (
                  `探头标高 ${crossing.height.toFixed(3)} m`
                ) : crossing.kind === "probe-mount" ? (
                  crossing.opened ? (
                    "本体已移开"
                  ) : (
                    "本体就位"
                  )
                ) : crossing.kind === "raceway-corner" ? (
                  crossing.opened ? (
                    "槽盖已移开"
                  ) : (
                    "槽盖就位"
                  )
                ) : crossing.kind === "raceway-axis" ? (
                  `沿轴 ${crossing.axis.station.toFixed(3)} m`
                ) : crossing.kind === "light-rod" ? (
                  crossing.gap >= 0 ? (
                    `X 向间距 ${(crossing.gap * 1000).toFixed(1)} mm`
                  ) : (
                    "X 向投影重叠"
                  )
                ) : crossing.kind === "tray-support" ? (
                  `端部伸出 ${(crossing.horizontal * 1000).toFixed(1)} mm`
                ) : crossing.kind === "tray-mount" ? (
                  `安装座高 ${(crossing.mountHeight * 1000).toFixed(1)} mm`
                ) : crossing.kind === "roof-entry" ? (
                  `Z 向投影间距 ${(crossing.horizontal * 1000).toFixed(1)} mm`
                ) : crossing.kind === "roof-pdu" ? (
                  crossing.support ? (
                    `柜后剖切 · 输入减支架 ${(crossing.support.heightDifference * 1000).toFixed(1)} mm`
                  ) : (
                    `柜后剖切 · 水平偏移 ${(crossing.offsets.planar * 1000).toFixed(1)} mm`
                  )
                ) : crossing.kind === "rear-wall" ? (
                  `立面投影间距 ${crossing.distance.toFixed(3)} m`
                ) : crossing.kind === "drain-joint" ? (
                  crossing.stage === "cabinet" ? (
                    `柜面至转角 ${(crossing.metrics.reach * 1000).toFixed(0)} mm`
                  ) : crossing.stage === "receiver" ? (
                    `斗口离地 ${(crossing.metrics.bodyHeight * 1000).toFixed(1)} mm`
                  ) : (
                    `管口至斗口 ${(crossing.metrics.verticalGap * 1000).toFixed(0)} mm`
                  )
                ) : (
                  <>
                    {crossing.kind === "smoke-tray" ||
                    (crossing.kind === "smoke-light" &&
                      crossing.view === "housing")
                      ? `水平间距 ${crossing.horizontal.toFixed(2)}`
                      : crossing.kind === "lighting-round"
                        ? `沿桥架 X 向间距 ${Math.abs(crossing.alongX).toFixed(2)}`
                        : `表面高差 ${Math.abs(crossing.difference).toFixed(2)}`}{" "}
                    m
                  </>
                )}{" "}
                · 配置
              </span>
              {onReturnCrossing && (
                <button disabled={!sceneSettled} onClick={onReturnCrossing}>
                  ←{" "}
                  {crossing.kind === "rear-wall"
                    ? "返回后墙立面"
                    : crossing.kind === "raceway-axis"
                      ? "返回箱顶与横槽"
                      : "返回核对前视角"}
                </button>
              )}
            </div>
          )}
          {network.length > 0 && networkLink && (
            <div className="network-scene-key">
              <strong>
                网络接入 {switchRole(networkLink.target)}
                {patch && " · 柜内走线"}
              </strong>
              <small>
                {state.level === "device"
                  ? "所属部件示意"
                  : patch
                    ? "剖切示意 · 虚线表示遮挡"
                    : "设备位置示意"}
              </small>
              {patch && networkView && (
                <label className="network-patch-section">
                  观察范围
                  <select
                    aria-label="柜内走线观察范围"
                    disabled={!sceneSettled}
                    value={networkView}
                    onChange={(event) =>
                      onNetworkView(event.target.value as NetworkView)
                    }
                  >
                    <option value="observe">整条跳线</option>
                    {Object.entries(patchSections).map(([id, section]) => (
                      <option key={id} value={id}>
                        {section.label}
                      </option>
                    ))}
                    {guidesOnPatch(patch, networkLink.source).map((key) => (
                      <option key={key} value={key}>
                        {sideGuides.positions[key].label} · U
                        {sideGuides.positions[key].unit}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {isPatchGuide(networkView) && guideLinks.length > 0 && (
                <label className="network-patch-section">
                  同环分支（{guideLinks.length}）
                  <select
                    aria-label="穿过当前理线环的配置分支"
                    value={networkLink.id}
                    disabled={!sceneSettled}
                    onChange={(event) =>
                      onGuideBranch(event.target.value, networkView)
                    }
                  >
                    {guideLinks.map((link) => (
                      <option key={link.id} value={link.id}>
                        {deviceById(link.source)?.name} →{" "}
                        {deviceById(link.target)?.name} /{" "}
                        {String(link.targetPort).padStart(2, "0")}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {patchSection === "rear" &&
                modelForDevice(networkLink.source).category === "server" && (
                  <small>
                    机后网卡面板 · 逻辑口 {networkLink.sourcePort} · 区域定位
                  </small>
                )}
              {patch && patchSection && !patchGuide && (
                <small>
                  {patchSections[patchSection].measure}{" "}
                  {patchSectionOffsetMm(patch, patchSection).toFixed(1)} mm ·
                  示意投影
                </small>
              )}
              <div className="network-view-actions">
                {network.length === 2 &&
                  network.every((marker) => marker.point) && (
                    <button
                      aria-disabled={!sceneSettled}
                      onClick={() => {
                        if (sceneSettled)
                          onNetworkView(networkView ? "return" : "observe");
                      }}
                      onKeyDown={(event) => {
                        if (event.key !== "Escape" || !networkView) return;
                        event.preventDefault();
                        event.stopPropagation();
                        if (sceneSettled) onNetworkView("return");
                      }}
                    >
                      {networkView ? "返回原视角" : "同框观察两端"}
                    </button>
                  )}
                {!networkView && (
                  <button onClick={onClearNetwork}>结束标记</button>
                )}
              </div>
            </div>
          )}
          {layer === "overview" ? (
            rackAreas.length > 0 &&
            (inspecting || (!aisleRosterVisible && !unitRange)) ? (
              <div
                className="review-status-key aisle-legend"
                ref={maintenanceControls}
                onKeyDown={(event) => {
                  if (event.key !== "Escape" || !inspecting) return;
                  event.preventDefault();
                  event.stopPropagation();
                  if (onReturnToAisles) onReturnToAisles();
                  else leaveMaintenanceStep();
                }}
              >
                {inspecting ? (
                  <>
                    <strong>{rackAreas[0].rackName} · 维护预留</strong>
                    <div className="aisle-actions">
                      <select
                        aria-label="维护范围观察方式"
                        data-maintenance-mode
                        disabled={!sceneSettled}
                        value={
                          maintenanceView?.view ??
                          (comparison ? "pair" : "rack")
                        }
                        onChange={(event) => {
                          const next = event.target.value;
                          const view = maintenanceViews.find(
                            (item) => item.id === next,
                          );
                          if (view) observeMaintenance(view.id);
                          else {
                            if (maintenanceView) restoreMaintenance();
                            setMaintenanceScope({
                              rackId: selectedId,
                              paired: next === "pair",
                            });
                          }
                        }}
                      >
                        <option value="rack">本柜前后</option>
                        {availableAisle && (
                          <option value="pair">两柜对照</option>
                        )}
                        {maintenanceViews
                          .filter(
                            (item) =>
                              (item.id !== "aisle" && item.id !== "doors") ||
                              availableAisle,
                          )
                          .map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.name}
                            </option>
                          ))}
                      </select>
                      {!onReturnToAisles && (
                        <button
                          disabled={!sceneSettled}
                          onClick={leaveMaintenanceStep}
                        >
                          {maintenanceView ? "返回原视角" : "结束核对"}
                        </button>
                      )}
                    </div>
                    {aisleSequence && comparison && (
                      <div
                        className="aisle-sequence"
                        role="group"
                        aria-label="沿排核对"
                      >
                        <button
                          data-aisle-step="previous"
                          aria-label="上一组"
                          disabled={!sceneSettled || !aisleSequence.previous}
                          onClick={() =>
                            moveAlongAisle(aisleSequence.previous, "previous")
                          }
                        >
                          ←
                        </button>
                        <span aria-live="polite">
                          {aisleSequence.index + 1} / {aisleSequence.count}
                        </span>
                        <button
                          data-aisle-step="next"
                          aria-label="下一组"
                          disabled={!sceneSettled || !aisleSequence.next}
                          onClick={() =>
                            moveAlongAisle(aisleSequence.next, "next")
                          }
                        >
                          →
                        </button>
                        {!onReturnToAisles && (
                          <button
                            data-aisle-step="origin"
                            disabled={
                              !sceneSettled ||
                              !aisleOrigin.current ||
                              selectedId === aisleOrigin.current
                            }
                            onClick={() =>
                              moveAlongAisle(
                                aisleOrigin.current ?? undefined,
                                "origin",
                              )
                            }
                          >
                            回到起点
                          </button>
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  <button
                    data-maintenance-entry
                    disabled={!sceneSettled}
                    onClick={() => {
                      onTakeover();
                      maintenanceFocus.current = "view";
                      setMaintenanceScope({
                        rackId: selectedId,
                        paired: false,
                      });
                    }}
                  >
                    核对维护范围
                  </button>
                )}
              </div>
            ) : state.level === "device" && model.category !== "server" ? (
              <div className="review-status-key">
                <small>{representation}</small>
              </div>
            ) : null
          ) : layer === "alarms" ? (
            <div className="review-status-key">
              {state.level === "device" ? (
                <div
                  className="device-alarm-summary"
                  title="部件列表显示模型评估"
                >
                  <strong style={{ color: deviceSeverity?.color }}>
                    {deviceSeverity?.icon} {deviceAlarm?.name} ·{" "}
                    {alarmCurrentStatus(deviceAlarm)}
                  </strong>
                </div>
              ) : (
                <>
                  <span className="legend-warning">▲ 预警</span>
                  <span className="legend-critical">◆ 严重</span>
                </>
              )}
            </div>
          ) : inletView ||
            (probeRosterActive &&
              !environmentPair) ? null : environmentPointView ? (
            <div className="environment-scene-key">
              <strong>
                {environmentPair
                  ? `双测点${trendMetricNames[environmentPairMetric]} · 模拟`
                  : "环境测点 · 模拟"}
              </strong>
              {environmentPair ? (
                <button
                  className="environment-camera-action"
                  aria-disabled={!sceneSettled}
                  onClick={() => {
                    if (sceneSettled)
                      onEnvironmentView(environmentView ? "return" : "observe");
                  }}
                  onKeyDown={(event) => {
                    if (event.key !== "Escape" || !environmentView) return;
                    event.preventDefault();
                    event.stopPropagation();
                    if (sceneSettled) onEnvironmentView("return");
                  }}
                >
                  {environmentView ? "返回原视角" : "同框观察两测点"}
                </button>
              ) : (
                <>
                  <EnvironmentProbeList
                    time={state.time}
                    selected={selectedId}
                    onSelect={(id, enter) => {
                      if (!enter) engine.current?.preservePanelView();
                      onSelect(id, enter);
                    }}
                  />
                  <button onClick={() => onSelect("room-01", true)}>
                    ← 返回设备进风
                  </button>
                </>
              )}
            </div>
          ) : (
            <>
              {layer === "airflow" && (
                <AirflowPanel
                  snapshot={airflow}
                  selectedId={selectedId}
                  coolingModel={assets["cooling-01"]}
                  view={flowView}
                  visit={airflowVisit}
                  ready={sceneSettled}
                  panelRef={airflowWorkspace.panel}
                  sliceEnabled={airflowWorkspace.sliceEnabled}
                  onSlice={(value) => {
                    onTakeover();
                    airflowWorkspace.setSliceEnabled(value);
                  }}
                  onObserve={(view) => {
                    if (airflow?.routes[0])
                      airflowWorkspace.observe(airflow.routes[0], view);
                  }}
                  onReturn={airflowWorkspace.restore}
                  onReturnEndpoint={() => {
                    engine.current?.preservePanelView();
                    onReturnAirflowEndpoint();
                  }}
                  onExplain={() => {
                    engine.current?.preservePanelView();
                    onExplainAirflow();
                  }}
                  targetName={
                    flowTarget
                      ? (deviceById(flowTarget.id)?.name ??
                        entityById(flowTarget.id)?.name ??
                        flowTarget.id)
                      : null
                  }
                  onRoom={onShowRoomAirflow}
                  onOpenInstallation={onOpenAirflowInstallation}
                  analysisControl={airflowResponseControl}
                />
              )}
              {sliceVisible && (layer === "environment" || !!slice) && (
                <>
                  <span className={slice ? "review-slice-heading" : undefined}>
                    {slice ? (
                      <>
                        {layer !== "airflow" && <span>切片估计</span>}
                        <select
                          aria-label="温度切片方向"
                          value={sliceControls.orientation}
                          onChange={(event) => {
                            onTakeover();
                            setSliceControls((current) => ({
                              ...current,
                              orientation: event.target
                                .value as SliceOrientation,
                            }));
                          }}
                        >
                          <option value="horizontal">水平切片</option>
                          <option value="vertical">垂直切片</option>
                        </select>
                        {layer === "environment" &&
                          slice.orientation === "horizontal" && (
                            <output
                              className="slice-heading-height"
                              htmlFor="temperature-slice-position"
                            >
                              {slice.height.toFixed(2)} m
                            </output>
                          )}
                        {layer === "airflow" && (
                          <span
                            className="airflow-slice-scale"
                            role="img"
                            title="局部进风插值，空白处无估计"
                            aria-label="进风温度局部估计色标，20 至 45 摄氏度，空白无估计"
                          >
                            估计 20 <i className="review-scale environment" />{" "}
                            45 °C
                          </span>
                        )}
                        {slice.orientation === "vertical" &&
                          layer === "environment" && (
                            <select
                              aria-label="温度切片机柜排"
                              value={sliceControls.rowId}
                              onChange={(event) => {
                                onTakeover();
                                setSliceControls((current) => ({
                                  ...current,
                                  rowId: event.target.value,
                                }));
                              }}
                            >
                              {sliceRackRows.map((row) => (
                                <option key={row.id} value={row.id}>
                                  {row.name}
                                </option>
                              ))}
                            </select>
                          )}
                      </>
                    ) : state.level === "device" ? (
                      "表面温度 · °C · 模型推导"
                    ) : (
                      "U 位色条 · 设备进风温度"
                    )}
                  </span>
                  {layer === "environment" && (
                    <>
                      <i className="review-scale environment" />
                      <div>
                        <span>20 °C</span>
                        <span>
                          {state.level === "device" ? "50 °C" : "32.5 °C"}
                        </span>
                        <span>
                          {state.level === "device" ? "80 °C" : "45 °C"}
                        </span>
                      </div>
                      {slice && (
                        <small>
                          {slice.orientation === "horizontal"
                            ? "局部插值示意 · 空白无估计"
                            : `高 ${sliceSettings.height.min.toFixed(2)}–${sliceSettings.height.max.toFixed(2)} m · 插值示意 · 空白无估计`}
                        </small>
                      )}
                    </>
                  )}
                </>
              )}
              {slice && (
                <div
                  className="review-slice-controls"
                  aria-label="温度切片控制"
                >
                  {sliceVisible && (
                    <>
                      <label htmlFor="temperature-slice-position">
                        {slice.orientation === "horizontal"
                          ? "切片高度"
                          : "距机柜正面"}{" "}
                        {layer === "airflow" &&
                          slice.orientation === "vertical" &&
                          ` · ${sliceRow?.name ?? ""}`}
                        <output htmlFor="temperature-slice-position">
                          {(slice.height ?? slice.distance).toFixed(2)} m
                        </output>
                      </label>
                      <input
                        id="temperature-slice-position"
                        type="range"
                        aria-label={
                          slice.orientation === "horizontal"
                            ? "温度切片高度"
                            : "垂直切片离柜距离"
                        }
                        aria-valuetext={`${(slice.height ?? slice.distance).toFixed(2)} 米`}
                        min={positionSettings.min}
                        max={positionSettings.max}
                        step={positionSettings.step}
                        value={slice.height ?? slice.distance}
                        onChange={(event) => {
                          onTakeover();
                          const value = Number(event.target.value);
                          setSliceControls((current) =>
                            slice.orientation === "horizontal"
                              ? { ...current, height: value }
                              : { ...current, distance: value },
                          );
                        }}
                      />
                      {slice.orientation === "vertical" &&
                        layer === "environment" && (
                          <div
                            className="slice-plane-actions"
                            onKeyDown={(event) => {
                              if (
                                event.key === "Escape" &&
                                slicePlaneActive &&
                                sceneSettled
                              ) {
                                event.preventDefault();
                                event.stopPropagation();
                                restoreSliceView();
                              }
                            }}
                          >
                            <button
                              ref={planeEntry}
                              disabled={!sceneSettled || !!sliceInspection}
                              onClick={() => {
                                onTakeover();
                                if (slicePlaneActive) {
                                  restoreSliceView();
                                } else {
                                  setOrbit(false);
                                  if (temperatureTools.current)
                                    temperatureTools.current.open = false;
                                  engine.current?.observeSlicePlane(slice);
                                }
                              }}
                            >
                              {slicePlaneActive
                                ? "← 返回整排观察前视角"
                                : "观察整排切片"}
                            </button>
                            {slicePlaneActive && (
                              <small>柜旁约值为切面最高估计 · 气流暂收</small>
                            )}
                          </div>
                        )}
                      <SliceInputPreview
                        key={`${shotRevision}:${slice.orientation}:${slice.rowId}:${slice.height ?? slice.distance}`}
                        slice={slice}
                        readings={readings}
                        compact={!!sliceInspection}
                        onTakeover={onTakeover}
                        selectedId={selectedId}
                        onPreview={(id) => {
                          engine.current?.preservePanelView();
                          const restore = onPreviewInput(id);
                          return () => {
                            engine.current?.preservePanelView();
                            restore();
                          };
                        }}
                      />
                      {layer === "environment" && deviceById(selectedId) && (
                        <button
                          ref={sliceEvidenceEntry}
                          className="slice-evidence-entry"
                          aria-pressed={!!sliceInspection}
                          onClick={() => {
                            if (temperatureTools.current)
                              temperatureTools.current.open = false;
                            engine.current?.preservePanelView();
                            onInspectSlice(
                              sliceInspection?.deviceId ?? selectedId,
                            );
                          }}
                        >
                          核对估计依据 ↗
                        </button>
                      )}
                    </>
                  )}
                  {layer === "environment" && (
                    <TemperatureDisclosure
                      key={shotRevision}
                      detailsRef={temperatureTools}
                      className="temperature-tools"
                      name="temperature-tools"
                      summary="观察与核对 · 设备 / 环境"
                      onInteract={onTakeover}
                    >
                      {sliceVisible && (
                        <>
                          <SliceDeviceContext
                            key={`${shotRevision}:${sliceInspection?.deviceId ?? selectedId}`}
                            selectedId={sliceInspection?.deviceId ?? selectedId}
                            onInteract={onTakeover}
                            controls={sliceControls}
                            slice={slice}
                            readings={readings}
                            onChange={(next) => {
                              onTakeover();
                              setSliceControls(next);
                            }}
                          />
                          <TemperatureDisclosure
                            className="environment-disclosure"
                            summary="环境测点 · 2 处"
                            onInteract={onTakeover}
                          >
                            <EnvironmentProbeList
                              time={state.time}
                              selected={selectedId}
                              onSelect={(id, enter) => {
                                if (!enter) engine.current?.preservePanelView();
                                onSelect(id, enter);
                              }}
                            />
                          </TemperatureDisclosure>
                        </>
                      )}
                    </TemperatureDisclosure>
                  )}
                </div>
              )}
              {!foldPowerScale && powerScale}
              {optionalInputs && (
                <button
                  className="power-input-disclosure"
                  aria-expanded={showPowerInputs}
                  onClick={() => setShowPowerInputs(!showPowerInputs)}
                >
                  供电接入 {showPowerInputs ? "▴" : "▾"}
                </button>
              )}
              {layer === "power" && supply && showSupply && (
                <div className="power-scene-key" aria-label="供电路径示意">
                  <strong>{supply.caption}</strong>
                  {selectedId === powerSettings.sourceId &&
                    supply.traceId &&
                    !powerViewActive && (
                      <small>
                        配电柜 ·{" "}
                        {assets["power-01"] === "ready"
                          ? "贡献模型外观"
                          : assets["power-01"] === "failed"
                            ? "加载失败 · 简化柜体"
                            : "简化柜体"}
                      </small>
                    )}
                  {(initialPduMount !== null ||
                    (supply.traceId &&
                      powerViewPoints(state, selectedId, supply.traceId)
                        .length === 2)) && (
                    <PowerViewActions
                      active={powerViewActive}
                      paired={powerViewPaired}
                      ready={sceneSettled}
                      canTrace={!!supply.traceId}
                      initialMount={initialPduMount}
                      mountIndex={mount?.index}
                      onView={onPowerView}
                    />
                  )}
                  {!powerViewActive &&
                    (supply.traceId || supply.unconnectedOutlet) && (
                      <button onClick={onClearPower}>
                        {supply.traceId ? "结束追踪" : "清除插座标记"}
                      </button>
                    )}
                  {supply.paths.length > 0 && (
                    <div className="power-line-key" aria-label="已显示配置支路">
                      {[...new Set(supply.paths.map((path) => path.feed))].map(
                        (feed) => (
                          <span key={feed}>
                            <i
                              aria-hidden="true"
                              style={{
                                borderColor: powerSettings.routing.colors[feed],
                                borderTopStyle:
                                  feed === "A" ? "solid" : "dashed",
                              }}
                            />
                            {feed} 路
                          </span>
                        ),
                      )}
                    </div>
                  )}
                  {state.level === "device" && (
                    <span>
                      {model.category === "server"
                        ? "电源输入配置端点"
                        : "电源输入 · 内部配置示意"}
                    </span>
                  )}
                  {(state.level === "rack" ||
                    (powerViewActive && state.level === "room")) && (
                    <span>
                      {mount
                        ? "侧板局部剖切 · 柜后侧观察"
                        : state.level === "room"
                          ? "所查柜后侧观察剖切"
                          : state.rearDoorOpen
                            ? "后立柱剖切"
                            : "后侧观察剖切"}
                    </span>
                  )}
                  <small>
                    {mount
                      ? `距柜底原点 ${mount.localHeight.toFixed(3)} m · 垫块宽 ${(mount.width * 1000).toFixed(1)} mm`
                      : supply.unconnectedOutlet
                        ? "配置空位 · 可用容量未定义"
                        : "配置支路 · 未计量"}
                  </small>
                  {outletRise !== null && (
                    <small>
                      插座 {String(mountOutlet).padStart(2, "0")} 相对支架中心{" "}
                      {outletRise > 0 ? "+" : ""}
                      {(outletRise * 1000).toFixed(1)} mm
                    </small>
                  )}
                  {mount && <small>安装位置取自配置 · 实际走线未登记</small>}
                </div>
              )}
              {foldPowerScale && powerScale && (
                <details className="power-scale-details">
                  <summary>功耗标尺</summary>
                  {powerScale}
                </details>
              )}
            </>
          )}
          {(inletPair || canStartInletPair) &&
            state.level === "room" &&
            layer === "environment" && (
              <div className="inlet-scene-key">
                <strong>
                  {inletView ? "进风对照 · 安装跨度" : "双设备进风"}
                </strong>
                <button
                  aria-disabled={!sceneSettled}
                  onClick={() => {
                    if (sceneSettled)
                      onInletView(inletView ? "return" : "observe");
                  }}
                  onKeyDown={(event) => {
                    if (event.key !== "Escape" || !inletView) return;
                    event.preventDefault();
                    event.stopPropagation();
                    if (sceneSettled) onInletView("return");
                  }}
                >
                  {inletView ? "返回原视角" : "同框观察两台设备"}
                </button>
              </div>
            )}
        </div>
        {error && (
          <div className="review-error" role="alert">
            <h2>场景暂不可用</h2>
            <p>{error}</p>
            <button
              ref={reloadButton}
              onClick={() => {
                if (
                  engine.current &&
                  recoveryPose.current?.key === presentationKey(state)
                )
                  recoveryPose.current = engine.current.captureRecoveryPose();
                initial.current = state;
                setRetry((r) => r + 1);
              }}
            >
              重新加载场景
            </button>
          </div>
        )}
      </div>
      <div className="review-scene-toolbar">
        <div className="review-scene-footer" ref={footer}>
          {controls}
          {access}
        </div>
        <div
          className={
            compactTools
              ? "review-view-controls is-compact"
              : "review-view-controls"
          }
          style={compactTools ? undefined : { display: "contents" }}
        >
          <div className="review-camera" aria-label="标准视角">
            {compactTools ? (
              <select
                aria-label="选择视角"
                value={view}
                onChange={(event) => camera(event.target.value as View)}
              >
                {state.level === "room" && (
                  <option value="interior">全景</option>
                )}
                <option value="iso">等轴</option>
                <option value="top">俯视</option>
                <option value="front">前视</option>
                <option value="rear">后视</option>
                {view === "right" && <option value="right">右视</option>}
              </select>
            ) : (
              (
                [
                  ["interior", "全景"],
                  ["iso", "等轴"],
                  ["top", "俯视"],
                  ["front", "前视"],
                ] as const
              )
                .filter(([id]) => state.level === "room" || id !== "interior")
                .map(([id, text]) => (
                  <button
                    key={id}
                    aria-pressed={view === id}
                    onClick={() => camera(id)}
                  >
                    {text}
                  </button>
                ))
            )}
          </div>
          <div
            className="review-scene-tools"
            onPointerDownCapture={onTakeover}
            onKeyDownCapture={onTakeover}
          >
            <button
              onClick={onFocus}
              disabled={!!error}
              aria-label="聚焦选择"
              title="聚焦所选对象（F）"
            >
              {compactTools ? "聚焦" : "聚焦选择"} <kbd>F</kbd>
            </button>
            <details ref={displayMenu}>
              <summary>{compactTools ? "显示" : "画面"}</summary>
              <div>
                <label title="按视线剖切挡住机柜的墙体与顶架；取消可恢复完整建筑">
                  <input
                    type="checkbox"
                    checked={shellCutaway}
                    disabled={state.level !== "room"}
                    onChange={(e) =>
                      localCutaway
                        ? setStageCutaway(e.target.checked)
                        : setCutaway(e.target.checked)
                    }
                  />
                  {localCutaway ? "观察段建筑剖切" : "自动建筑剖切"}
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={moreLabels}
                    onChange={(e) => {
                      onTakeover();
                      setMoreLabels(e.target.checked);
                    }}
                  />
                  更多对象标签
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={orbit}
                    onChange={(e) => setOrbit(e.target.checked)}
                  />
                  镜头环绕
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={quality && supported}
                    disabled={!supported}
                    onChange={(e) => setQuality(e.target.checked)}
                  />
                  细节阴影
                </label>
                {state.level === "room" && (
                  <div className="room-view-memory" aria-label="临时机房视角">
                    <button
                      disabled={!sceneSettled}
                      onClick={() => {
                        onTakeover();
                        setOrbit(false);
                        engine.current?.rememberRoomView();
                      }}
                    >
                      {roomViewSaved ? "替换保存视角" : "保存当前视角"}
                    </button>
                    {roomViewSaved && (
                      <>
                        <button
                          disabled={!sceneSettled}
                          onClick={() => {
                            onTakeover();
                            setOrbit(false);
                            if (engine.current?.restoreRoomViewMemory())
                              setView(engine.current.currentView);
                          }}
                        >
                          返回保存视角
                        </button>
                        <button
                          disabled={!sceneSettled}
                          onClick={() => engine.current?.clearRoomViewMemory()}
                        >
                          清除保存视角
                        </button>
                      </>
                    )}
                    <small>
                      暂存镜头。离开机房、切换演示或改变视口尺寸时清除。
                    </small>
                  </div>
                )}
              </div>
            </details>
          </div>
        </div>
      </div>
    </div>
  );
}
