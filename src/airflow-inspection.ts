import type { AirflowRoute, FlowEndpoint } from "./airflow.ts";
import type { AppState } from "./domain.ts";
import { grilleRowForRack } from "./floor-grilles.ts";

export function airflowEndpointObject(
  route: AirflowRoute,
  kind: FlowEndpoint["kind"],
) {
  if (kind === "floor")
    return {
      id: grilleRowForRack(route.rackId)!.id,
      name: "格栅排",
      locate: "定位格栅排",
    };
  if (kind === "intake")
    return { id: route.deviceId, name: "进风设备", locate: "定位安装位" };
  return {
    id: route.sourceId,
    name: kind === "return" ? "回风关联" : "制冷单元",
    locate: "定位制冷单元",
  };
}

/** 回看与播放不改变核对范围；定位、图层和演示预设会结束往返。 */
export function airflowInspectionContext(
  state: Pick<AppState, "level" | "focusRevision">,
  layer: string,
  revision: number,
) {
  return JSON.stringify([state.level, state.focusRevision, layer, revision]);
}
