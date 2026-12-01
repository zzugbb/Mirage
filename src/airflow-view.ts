import definition from "../assets/public/scenes/room-01.json" with { type: "json" };
import { Vector3 } from "three";
import { observationFrame, type FrameRect } from "./observation-frame.ts";
export type { FrameRect } from "./observation-frame.ts";
import {
  roomAirArrows,
  plenumArrows,
  type AirflowRoute,
  type FlowPoint,
} from "./airflow.ts";
import { airflowReturnTray } from "./airflow-return-tray.ts";
import { coolingTerminalFace } from "./cooling-terminal-face.ts";
import { rackById } from "./installation.ts";

export const airflowViews = [
  { id: "all", name: "整房气流", direction: [8.8, 8.9, 12] },
  { id: "supply", name: "地板下送风", direction: [0.4, 1.55, 0.72] },
  { id: "intake", name: "设备进风", direction: [0.35, 0.75, 1] },
  { id: "return", name: "柜后回风", direction: [0.9, 0.95, -0.67] },
  { id: "return-tray", name: "回风与桥架", direction: [-1, 0.55, 1] },
  { id: "terminals", name: "制冷柜送回风", direction: [0.32, 0.22, 1] },
  { id: "terminal-face", name: "上下风口", direction: [0.58, 0.6, 1] },
] as const;
export type AirflowView = (typeof airflowViews)[number]["id"];
export type AirflowViewRequest = {
  view: AirflowView;
  deviceId: string;
  restoreRecord?: boolean;
};

/** 沿既有代表路径取景，进风近景同时包含格栅及前后柜面，保持位置上下文。 */
export function airflowViewPoints(
  route: AirflowRoute,
  view: AirflowView,
): FlowPoint[] {
  if (view === "return-tray") {
    const { points } = airflowReturnTray(route);
    return points.length
      ? points.map((point) => point.toArray())
      : airflowViewPoints(route, "return");
  }
  if (view === "terminal-face") {
    const face = coolingTerminalFace(route);
    return [
      ...airflowViewPoints(route, "terminals"),
      ...(face?.points.map((point) => point.toArray()) ?? []),
    ];
  }
  if (view === "terminals") {
    const source = definition.facilities.find(
      (item) => item.id === route.sourceId,
    )!;
    const [x, y, z] = source.position,
      [width, height, depth] = source.size;
    const corners: FlowPoint[] = [];
    for (const dx of [-width / 2, width / 2])
      for (const dy of [-height / 2, height / 2])
        for (const dz of [-depth / 2, depth / 2])
          corners.push([x + dx, y + dy, z + dz]);
    return [
      ...corners,
      ...route.endpoints
        .filter((e) => e.kind === "supply" || e.kind === "receiver")
        .map((e) => e.point),
    ];
  }
  if (view === "intake")
    return [
      route.floorGrille.position,
      ...route.segments.find((s) => s.kind === "through")!.points,
    ];
  const arrows =
    view === "supply" ? [...roomAirArrows, ...plenumArrows] : roomAirArrows;
  return arrows
    .filter(({ kind }) => view === "all" || kind === view)
    .flatMap(({ from, to }) => [from, to]);
}

/** 补齐长直段中点，避免只检查转折点而漏过横穿路径的灯具与桥架。 */
export function airflowViewSightPoints(route: AirflowRoute, view: AirflowView) {
  const points = airflowViewPoints(route, view).map((p) => new Vector3(...p));
  if (view === "supply" || view === "return" || view === "all") {
    return points.flatMap((point, index) =>
      index % 2 ? [point] : [point, point.clone().lerp(points[index + 1], 0.5)],
    );
  }
  const samples: Vector3[] = [];
  for (let i = 1; i < points.length; i++) {
    const steps = Math.max(
      1,
      Math.ceil(points[i - 1].distanceTo(points[i]) / 0.15),
    );
    for (let step = 0; step < steps; step++)
      samples.push(points[i - 1].clone().lerp(points[i], step / steps));
  }
  if (points.length) samples.push(points.at(-1)!);
  return samples;
}

/** 将路径投影到控件之外的矩形。偏移观察中心，保留原透视与深度遮挡。 */
export function airflowViewFrame(
  route: AirflowRoute,
  view: AirflowView,
  width: number,
  height: number,
  rect: FrameRect,
  legend?: Pick<FrameRect, "top" | "right">,
) {
  const tray = view === "return-tray" ? airflowReturnTray(route) : null;
  if (tray && !tray.crossings.length)
    return airflowViewFrame(route, "return", width, height, rect, legend);
  const points =
    tray?.points ??
    airflowViewPoints(route, view).map((p) => new Vector3(...p));
  const direction = new Vector3(
    ...airflowViews.find((v) => v.id === view)!.direction,
  );
  const rack = view === "intake" ? rackById(route.rackId) : undefined;
  const fit = (bounds: FrameRect) => {
    const frame = (from: Vector3) =>
      observationFrame(
        points,
        from,
        width,
        height,
        bounds,
        tray ? 1.7 : view === "intake" ? 2.35 : 3,
        tray ? 0.17 : 0.16,
      );
    if (!rack) return frame(direction);
    const intake = route.endpoints.find(({ kind }) => kind === "intake")!.point;
    const face = rack.position[2] + (rack.facing * definition.rack.size[2]) / 2;
    let best = frame(direction),
      score = Infinity;
    for (const x of [0, 0.35, -0.35, 0.7, -0.7, 1.2, -1.2])
      for (const z of [0.38, 0.58, 0.82, 1.1])
        for (const y of [0.46, 0.8, 1.3]) {
          const candidate = frame(new Vector3(x, y, z * rack.facing));
          const deltaZ = candidate.position.z - intake[2];
          if (deltaZ * rack.facing <= 0.14) continue;
          const xOnFace =
            intake[0] +
            ((face - intake[2]) * (candidate.position.x - intake[0])) / deltaZ;
          const offFace = Math.max(0, Math.abs(xOnFace - intake[0]) - 0.22);
          const overAisle = Math.max(0, deltaZ * rack.facing - 2.1);
          const cost =
            offFace * 30 + overAisle * 5 + candidate.distance + y * 0.15;
          if (cost < score) {
            best = candidate;
            score = cost;
          }
        }
    return best;
  };
  if (!legend) return fit(rect);
  const beside = { ...rect, left: legend.right + 20 };
  const above = {
    ...rect,
    left: 20,
    bottom: Math.min(rect.bottom, legend.top - 20),
  };
  if (above.bottom <= above.top)
    return fit(beside.left < beside.right ? beside : rect);
  const upperFrame = fit(above);
  if (beside.left >= beside.right) return upperFrame;
  const sideFrame = fit(beside);
  return upperFrame.distance < sideFrame.distance ? upperFrame : sideFrame;
}
