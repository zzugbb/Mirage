import type { FlowEndpoint, FlowKind } from "./airflow.ts";
import type { AirflowView } from "./airflow-view.ts";

type Stage = {
  kinds: FlowKind[];
  boundary: string;
  endpoints: FlowEndpoint["kind"][];
};
const stages: Record<Exclude<AirflowView, "all">, Stage> = {
  intake: {
    kinds: ["through"],
    boundary:
      "前后轮廓对应同一安装范围，不表示内部风道或真实风口。整机进风来自模拟。",
    endpoints: ["intake"],
  },
  return: {
    kinds: ["return"],
    boundary: "箭头示意柜后就近上升回风。排间混流、柜后及回风口温度待实测。",
    endpoints: ["receiver"],
  },
  "return-tray": {
    kinds: ["return"],
    boundary: "只核对样板几何和标高，实际敷设、净距与回风状态待核实。",
    endpoints: ["return", "receiver"],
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

export function isAirflowOverview(view: AirflowView | null) {
  return !view || view === "all";
}

export function isRoomAirflowView(view: AirflowView | null) {
  return isAirflowOverview(view) || view === "return";
}

/** 整房标注机组送回风，局部观察只显示相关端点。 */
export function showAirflowEndpoint(
  view: AirflowView | null,
  kind: FlowEndpoint["kind"],
) {
  if (isAirflowOverview(view)) return kind === "supply" || kind === "receiver";
  return !!airflowStage(view)?.endpoints.includes(kind);
}
