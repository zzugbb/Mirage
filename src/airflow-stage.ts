import type { FlowEndpoint, FlowKind } from "./airflow.ts";
import type { AirflowView } from "./airflow-view.ts";

type Stage = {
  kinds: FlowKind[];
  direction: string;
  boundary: string;
  endpoints: FlowEndpoint["kind"][];
};
const stages: Record<Exclude<AirflowView, "all">, Stage> = {
  supply: {
    kinds: ["supply"],
    direction: "机组底部 → 共用静压箱 → 两列格栅 → 各排柜前",
    boundary:
      "局部剖口展示地板下的共用送风空间。箭头示意流向，未计量格栅风量。",
    endpoints: ["supply", "floor", "intake"],
  },
  intake: {
    kinds: ["through"],
    direction: "设备前部 → 同一 U 位后部",
    boundary:
      "前后轮廓对应同一安装范围，不表示内部风道或真实风口。整机进风来自模拟。",
    endpoints: ["intake"],
  },
  return: {
    kinds: ["return"],
    direction: "各排柜后上升 → 室内上方 → 精密空调顶部",
    boundary: "箭头示意柜后就近上升回风。排间混流、柜后及回风口温度待实测。",
    endpoints: ["return", "receiver"],
  },
  "return-tray": {
    kinds: ["return"],
    direction: "代表回风中心线与侧梁轴线平面交会",
    boundary: "只核对样板几何和标高，实际敷设、净距与回风状态待核实。",
    endpoints: ["return", "receiver"],
  },
  terminals: {
    kinds: ["supply", "return"],
    direction: "底部向下送风，顶部接入室内回风",
    boundary: "上下开口与机组模型共用配置。送回风温度与风量未计量。",
    endpoints: ["supply", "receiver"],
  },
  "terminal-face": {
    kinds: ["supply", "return"],
    direction: "按机组上下开口量取送回风位置",
    boundary: "标出开口尺寸和相对机房地板的高度。",
    endpoints: ["supply", "receiver"],
  },
};

export function airflowStage(view: AirflowView | null): Stage | null {
  return view && view !== "all" ? stages[view] : null;
}

/** 只改变观察强调，不改变路径、输入或深度遮挡。 */
export function airflowStageEmphasis(view: AirflowView | null, kind: FlowKind) {
  const stage = airflowStage(view);
  return !stage || stage.kinds.includes(kind) ? 1 : 0.18;
}

export function isRoomAirflowView(view: AirflowView | null) {
  return !view || view === "all" || view === "supply" || view === "return";
}

/** 柜端标记仅用于具体对象的局部核查。 */
export function showAirflowEndpoint(
  view: AirflowView | null,
  kind: FlowEndpoint["kind"],
) {
  const stage = airflowStage(view);
  return !isRoomAirflowView(view) && !!stage?.endpoints.includes(kind);
}
