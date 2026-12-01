import {
  floorGrilles,
  nearestFloorGrille,
  grilleRowById,
} from "./floor-grilles.ts";
import type { FloorGrille } from "./floor-grilles.ts";
import definition from "../assets/public/scenes/room-01.json" with { type: "json" };
import {
  devices,
  racks,
  deviceById,
  deviceHeight,
  rackForDevice,
  rackPoint,
} from "./installation.ts";
import { modelForDevice, unitLabel } from "./catalog.ts";
import { entityById } from "./domain.ts";
import type { AppState } from "./domain.ts";
import type { SpatialReading } from "./spatial.ts";
import { coolingCapacityAt, normalizeTime, scenario } from "./simulation.ts";
import { qualityNames, lifecycleNames } from "./status.ts";
import { sliceRackRows } from "./temperature-slice.ts";
import { coolingAirPorts } from "./cooling-air-unit.ts";

export const supplySection = { x: -5.02, z: -0.5, width: 1.17, depth: 7.6 };

type RoomAirArrow = {
  kind: "supply" | "return";
  from: FlowPoint;
  to: FlowPoint;
};

export const airflowSettings = definition.airflow;
const returnRows = sliceRackRows.map(({ rackIds }) => {
  const rack = racks.find(({ id }) => id === rackIds[0])!;
  const rear = rack.position[2] - (rack.facing * definition.rack.size[2]) / 2;
  return {
    racks: racks.filter(({ id }) => rackIds.includes(id)),
    direction: -rack.facing,
    z: rear - rack.facing * airflowSettings.rearApproach,
  };
});

// 格栅上的低位送风和紧靠柜后的上升回风分别取点。上部箭头汇向机组。
export const roomAirArrows: RoomAirArrow[] = [
  ...floorGrilles
    .filter((_, i) => (i % airflowSettings.floorGrid.count) % 3 === 1)
    .map(({ rowId, position: [x, y, z] }): RoomAirArrow => {
      const row = sliceRackRows.find(({ id }) => id === rowId)!;
      const rack = racks.find(({ id }) => id === row.rackIds[0])!;
      return {
        kind: "supply",
        from: [x, y + 0.09, z],
        to: [x, y + 0.49, z - 0.22 * rack.facing],
      };
    }),
  ...returnRows.flatMap(({ racks: rowRacks, direction, z }): RoomAirArrow[] => [
    ...rowRacks
      .filter((_, i) => i % 2 === 0)
      .map((rack): RoomAirArrow => ({
        kind: "return",
        from: rackPoint(rack, [0, 1.28, -0.72]),
        to: [rack.position[0], 2.18, z],
      })),
    ...[-2.95, -0.55, 1.85, 3.75].map((x): RoomAirArrow => ({
      kind: "return",
      from: [x, 2.72, z],
      to: [x - 0.63, 2.7, z + 0.035 * direction],
    })),
  ]),
  ...[
    [-4.42, 0.72, -4.86, 0.19],
    [-4.78, -0.67, -4.82, -1.36],
    [-4.81, -2.8, -4.83, -3.42],
    [-4.85, -3.84, -5.37, -4.54],
  ].map(([x1, z1, x2, z2]): RoomAirArrow => ({
    kind: "return",
    from: [x1, 2.67, z1],
    to: [x2, 2.67, z2],
  })),
  {
    kind: "return",
    from: [coolingAirPorts.receiver[0], 2.55, coolingAirPorts.receiver[2]],
    to: [
      coolingAirPorts.receiver[0],
      coolingAirPorts.receiver[1] + 0.08,
      coolingAirPorts.receiver[2],
    ],
  },
];

export const plenumArrows: RoomAirArrow[] = [
  ...[-3.9, -2.8, -1.7, -0.6, 0.65, 1.8].map((z): RoomAirArrow => ({
    kind: "supply",
    from: [supplySection.x - 0.23, -0.11, z],
    to: [supplySection.x - 0.23, -0.11, z + 0.52],
  })),
  ...airflowSettings.floorOutlets.map(({ z }): RoomAirArrow => ({
    kind: "supply",
    from: [supplySection.x - 0.23, -0.11, z],
    to: [supplySection.x + 0.4, -0.11, z],
  })),
];

export type FlowPoint = [number, number, number];
export type FlowKind = "supply" | "through" | "return";
export type FlowEndpoint = {
  kind: "supply" | "floor" | "intake" | "return" | "receiver";
  point: FlowPoint;
  title: string;
  label: string;
  detail: string;
};
export type AirflowRoute = {
  id: string;
  sourceId: string;
  deviceId: string;
  rackId: string;
  floorGrille: FloorGrille;
  faceSize: [number, number];
  animated: boolean;
  status: string;
  endpoints: FlowEndpoint[];
  segments: { kind: FlowKind; points: FlowPoint[] }[];
};
export type AirflowSnapshot = ReturnType<typeof airflowSnapshot>;
const lerp = (a: number[], b: number[], t: number): FlowPoint =>
  [0, 1, 2].map((axis) => a[axis] + (b[axis] - a[axis]) * t) as FlowPoint;
const distance = (a: number[], b: number[]) =>
  Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** 圆角限制在相邻线段的三分之一内，避免样条在地面或柜体边界外过冲。 */
export function roundedFlowPath(points: FlowPoint[]): FlowPoint[] {
  const corners = points.filter(
    (point, i) => i === 0 || distance(points[i - 1], point) >= 1e-8,
  );
  if (corners.length < 3) return corners;
  const result: FlowPoint[] = [corners[0]];
  for (let i = 1; i < corners.length - 1; i++) {
    const p = corners[i],
      before = corners[i - 1],
      after = corners[i + 1];
    const aLength = distance(p, before),
      bLength = distance(p, after);
    const radius = Math.min(
      airflowSettings.cornerRadius,
      aLength / 3,
      bLength / 3,
    );
    const a = lerp(p, before, radius / aLength),
      b = lerp(p, after, radius / bLength);
    result.push(a);
    for (let step = 1; step <= 5; step++) {
      const t = step / 5;
      result.push(lerp(lerp(a, p, t), lerp(p, b, t), t));
    }
  }
  result.push(corners.at(-1)!);
  return result;
}

export function flowPoint(points: FlowPoint[], progress: number): FlowPoint {
  const lengths = points
    .slice(1)
    .map((point, index) => distance(points[index], point));
  let remaining =
    Math.max(0, Math.min(1, progress)) *
    lengths.reduce((sum, length) => sum + length, 0);
  for (let i = 0; i < lengths.length; i++) {
    if (remaining <= lengths[i])
      return lerp(
        points[i],
        points[i + 1],
        lengths[i] ? remaining / lengths[i] : 0,
      );
    remaining -= lengths[i];
  }
  return [...points.at(-1)!];
}

export function representativeAirflowDevice(rackId: string) {
  return devices
    .filter(
      (device) =>
        device.rackId === rackId &&
        modelForDevice(device.id).category === "server" &&
        device.lifecycle === "running",
    )
    .sort(
      (a, b) =>
        Math.abs(deviceHeight(a.id) - airflowSettings.representativeHeight) -
          Math.abs(deviceHeight(b.id) - airflowSettings.representativeHeight) ||
        a.id.localeCompare(b.id),
    )[0];
}
/** 仅作已登记冷却关系的布置示意；风向是当前配置的假设，不读取或虚构风速。 */
export function airflowSnapshot(
  time: number,
  readings: Map<string, SpatialReading>,
  selectedId = "room-01",
  deviceId = "srv-01",
  rowId: string | null = null,
) {
  const row = sliceRackRows.find(
    (row) => row.id === (rowId ?? grilleRowById(selectedId)?.rowId),
  );
  const selected = entityById(selectedId);
  const device =
    deviceById(selectedId) ??
    (selected?.kind === "part" ? deviceById(deviceId) : undefined);
  const selectedRack = device
    ? rackForDevice(device.id)
    : racks.find((rack) => rack.id === selectedId);
  const targets =
    device && (!row || row.rackIds.includes(device.rackId))
      ? [device]
      : selectedRack && (!row || row.rackIds.includes(selectedRack.id))
        ? [representativeAirflowDevice(selectedRack.id)]
        : row
          ? [representativeAirflowDevice(row.rackIds[0])]
          : [representativeAirflowDevice(sliceRackRows[0].rackIds[0])];
  const routes: AirflowRoute[] = [];
  for (const target of targets) {
    if (
      !target ||
      airflowSettings.modelDirections[
        target.modelId as keyof typeof airflowSettings.modelDirections
      ] !== "front-to-rear-assumed"
    )
      continue;
    const relation = definition.installation.relations.find(
      (relation) =>
        relation.target === target.id && relation.kind === "cooling",
    );
    const source = definition.facilities.find(
      (facility) => facility.id === relation?.source,
    );
    if (!source || !relation) continue;
    const rack = rackForDevice(target.id),
      h = deviceHeight(target.id),
      [x, , z] = rack.position;
    const rackRow = sliceRackRows.find((row) => row.rackIds.includes(rack.id));
    const floorGrille = nearestFloorGrille(rackRow?.id ?? "", x);
    if (!floorGrille) continue;
    const { facing } = rack;
    const front = z + (definition.rack.size[2] / 2) * facing,
      rear = z - (definition.rack.size[2] / 2) * facing;
    const { supply: outlet, receiver: inlet } = coolingAirPorts;
    const intake: FlowPoint = [
        x,
        h,
        front + airflowSettings.faceClearance * facing,
      ],
      exhaust: FlowPoint = [
        x,
        h,
        rear - airflowSettings.faceClearance * facing,
      ];
    const floor = floorGrille.position;
    const returnTurn: FlowPoint = [
      x,
      airflowSettings.returnHeight,
      rear - airflowSettings.rearApproach * facing,
    ];
    const reading = readings.get(target.id);
    const animated =
      reading?.quality === "valid" &&
      reading.lifecycle === "running" &&
      Number.isFinite(reading.temperature);
    const status =
      reading?.lifecycle === "stopped"
        ? "停机，仅静态示意"
        : reading?.quality !== "valid"
          ? `${reading ? qualityNames[reading.quality] : "未配置"}，仅静态示意`
          : !Number.isFinite(reading.temperature)
            ? "无有效温度，仅静态示意"
            : reading.lifecycle !== "running"
              ? `${lifecycleNames[reading.lifecycle]}，仅静态示意`
              : "代表路径";
    routes.push({
      id: relation.id,
      sourceId: source.id,
      deviceId: target.id,
      rackId: rack.id,
      floorGrille,
      // 柜面代表范围，按安装 U 位标出，不冒充设备真实风口。
      faceSize: [
        0.5,
        modelForDevice(target.id).units * definition.rack.unitPitch - 0.003,
      ],
      animated,
      status,
      endpoints: [
        {
          kind: "supply",
          point: outlet,
          title: "机组底部送风口",
          label: "底部送风",
          detail: `${source.name} · 向下接入架空地板送风层 · 模拟冷却输入 ${Math.round(coolingCapacityAt(time))}%`,
        },
        {
          kind: "floor",
          point: floor,
          title: "地板送风",
          label: "送风格栅",
          detail: `${rack.name.split(" ")[0]} 柜前格栅 · 送风由地板下向上进入设备前侧`,
        },
        {
          kind: "intake",
          point: intake,
          title: "设备进风",
          label: `进风 · ${animated ? `${reading.temperature!.toFixed(1)} °C` : status.split("，")[0]}`,
          detail: `${rack.name.split(" ")[0]} / ${target.name} · ${unitLabel(target.id)} · ${animated ? `${reading.temperature!.toFixed(1)} °C · 模拟` : status}`,
        },
        {
          kind: "return",
          point: returnTurn,
          title: "回风假设",
          label: "回风假设",
          detail: `柜后 → ${source.name} · 无排风测点`,
        },
        {
          kind: "receiver",
          point: inlet,
          title: "机组顶部回风口",
          label: "顶部回风",
          detail: `${source.name} · 顶部吸入室内回风 · 回风温度未配置`,
        },
      ],
      segments: [
        {
          kind: "supply",
          points: roundedFlowPath([
            outlet,
            [outlet[0], airflowSettings.supplyHeight, outlet[2]],
            [
              airflowSettings.serviceAisleX,
              airflowSettings.supplyHeight,
              outlet[2],
            ],
            [
              airflowSettings.serviceAisleX,
              airflowSettings.supplyHeight,
              floor[2],
            ],
            [floor[0], airflowSettings.supplyHeight, floor[2]],
            [floor[0], h, floor[2]],
            intake,
          ]),
        },
        { kind: "through", points: [intake, exhaust] },
        {
          kind: "return",
          points: roundedFlowPath([
            exhaust,
            [x, h, returnTurn[2]],
            returnTurn,
            [
              airflowSettings.serviceAisleX,
              airflowSettings.returnHeight,
              returnTurn[2],
            ],
            [
              airflowSettings.serviceAisleX,
              airflowSettings.returnHeight,
              inlet[2],
            ],
            [inlet[0], airflowSettings.returnHeight, inlet[2]],
            inlet,
          ]),
        },
      ],
    });
  }
  return {
    time: normalizeTime(time),
    coolingCapacity: Math.round(coolingCapacityAt(time)),
    routes,
    label:
      routes.length === 1
        ? `${racks.find((rack) => rack.id === routes[0].rackId)!.name.split(" ")[0]} / ${deviceById(routes[0].deviceId)!.name} · ${routes[0].status}`
        : routes.length
          ? `${routes.map((route) => `${racks.find((rack) => rack.id === route.rackId)!.name.split(" ")[0]}/${deviceById(route.deviceId)!.name}`).join(" · ")} · ${routes.every((route) => route.animated) ? "代表路径" : "含仅静态示意对象"}`
          : "当前范围未定义冷却路径",
  };
}

/** 只平滑演示粒子；业务输入仍取整数快照。暂停/回看不累计上次位置。 */
export function airflowVisualTime(
  state: Pick<AppState, "time" | "playing" | "playbackRate">,
  elapsedMilliseconds: number,
  staticFrame = false,
) {
  const time = normalizeTime(state.time);
  if (!state.playing || staticFrame) return time;
  const elapsed = Number.isFinite(elapsedMilliseconds)
    ? Math.max(0, Math.min(0.999, elapsedMilliseconds / 1000))
    : 0;
  return Math.min(scenario.duration, time + elapsed * state.playbackRate);
}
