import roomDefinition from "../assets/public/scenes/room-01.json" with { type: "json" };

import type { SpatialReading } from "./spatial.ts";

export type SpacePoint = [number, number, number];
export type CampusKind =
  "campus" | "building" | "floor" | "room" | "support" | "outdoor";
export type CampusNode = {
  id: string;
  parent: string | null;
  name: string;
  kind: CampusKind;
  origin: SpacePoint;
  size: SpacePoint;
  yaw: number;
  deviceCount?: number;
  description: string;
};

export const campusNodes: readonly CampusNode[] = [
  {
    id: "campus-01",
    parent: null,
    name: "样板园区",
    kind: "campus",
    origin: [0, 0, 0],
    size: [64, 0, 46],
    yaw: 0,
    description:
      "一栋数据中心建筑、服务道路、室外设备和维护场坪组成的原创样板。",
  },
  {
    id: "building-a",
    parent: "campus-01",
    name: "A 栋",
    kind: "building",
    origin: [-7, 0, -4],
    size: [34, 10, 24],
    yaw: Math.PI / 2,
    description: "样板数据中心，包含一层样板机房和二层辅助区域。",
  },
  {
    id: "floor-a-01",
    parent: "building-a",
    name: "01 层",
    kind: "floor",
    origin: [0, 0, 0],
    size: [34, 5, 24],
    yaw: 0,
    description: "机房及邻接运维区域。机房尺寸与柜内工作台共用登记。",
  },
  {
    id: "floor-a-02",
    parent: "building-a",
    name: "02 层",
    kind: "floor",
    origin: [0, 5, 0],
    size: [34, 5, 24],
    yaw: 0,
    description: "样板设备夹层，登记供配电辅助区域。",
  },
  {
    id: "room-01",
    parent: "floor-a-01",
    name: "01号机房",
    kind: "room",
    origin: [-6.5, 0, -2.5],
    size: [
      roomDefinition.room.size[0],
      roomDefinition.room.size[1],
      roomDefinition.room.size[2],
    ],
    yaw: 0,
    deviceCount: roomDefinition.installation.devices.length,
    description: "已有样板机房。进入后可继续查机柜、设备、容量和环境测点。",
  },
  {
    id: "support-a-01",
    parent: "floor-a-01",
    name: "运维支持区",
    kind: "support",
    origin: [9, 0, -2.5],
    size: [10, 4.2, 12],
    yaw: 0,
    description: "样板辅助用房，当前登记平面位置及尺寸。",
  },
  {
    id: "support-a-02",
    parent: "floor-a-02",
    name: "供配电辅助区",
    kind: "support",
    origin: [2, 0, -1],
    size: [22, 4.2, 13],
    yaw: 0,
    description: "样板辅助区，当前登记平面位置及尺寸。",
  },
  {
    id: "outdoor-heat",
    parent: "campus-01",
    name: "室外散热区",
    kind: "outdoor",
    origin: [-24.85, 0, 5.65],
    size: [10.5, 0, 14.1],
    yaw: 0,
    description:
      "西侧为检修车辆和设备搬运留空，靠墙设一台冷凝器，北端预留第二机位。",
  },
  {
    id: "outdoor-backup",
    parent: "campus-01",
    name: "备用电源区",
    kind: "outdoor",
    origin: [10.2, 0, -8.95],
    size: [8.4, 0, 13.1],
    yaw: 0,
    description: "维护场坪以北，箱门朝向检修场地，南端道口接东侧服务路。",
  },
  {
    id: "outdoor-parking",
    parent: "campus-01",
    name: "停车区",
    kind: "outdoor",
    origin: [25.95, 0, -8.7],
    size: [10.8, 0, 13.1],
    yaw: 0,
    description: "东侧服务路外侧设三个小车位，车辆从南端道口进出。",
  },
  {
    id: "outdoor-yard",
    parent: "campus-01",
    name: "维护场坪",
    kind: "outdoor",
    origin: [10.1, 0, 5],
    size: [8.6, 0, 13],
    yaw: 0,
    description: "场坪中部装卸，北侧维护周转，南侧搬运带接设备门。",
  },
];

export const campusById = (id: string) =>
  campusNodes.find((node) => node.id === id);
export const campusChildren = (id: string) =>
  campusNodes.filter((node) => node.parent === id);
export const campusRoomId = "room-01";

type PlanFootprint = {
  center: readonly [number, number];
  width: number;
  depth: number;
};

type FloorEquipment = PlanFootprint & {
  name: string;
  facing?: number;
  height: number;
  kind:
    | "rack"
    | "bench"
    | "staging"
    | "tools"
    | "cart"
    | "ups"
    | "battery"
    | "switchgear";
};

type FloorTray = PlanFootprint & { height: number };
type FloorServiceAisle = { accessWidth: number; frontDepth: number };

// 两间辅助房各自配对一组室内、外机。X 为房间坐标，风管通往走廊外侧的西墙。
export const supportClimate = [
  {
    roomId: "support-a-01",
    name: "检修区分体空调",
    indoorX: -3.75,
    width: 1.16,
    height: 0.33,
    vents: [
      { kind: "supply", x: 0.35 },
      { kind: "exhaust", x: 3.95 },
    ],
  },
  {
    roomId: "support-a-02",
    name: "配电区独立空调",
    indoorX: -9.25,
    width: 1.75,
    height: 0.58,
    vents: [
      { kind: "supply", x: -2.6 },
      { kind: "exhaust", x: 4.8 },
    ],
  },
] as const;
export type SupportClimate = (typeof supportClimate)[number];

const supportLayout: Partial<
  Record<
    string,
    {
      door: { x: number; width: number; height: number };
      equipment: readonly FloorEquipment[];
      tray?: FloorTray;
      serviceAisle?: FloorServiceAisle;
    }
  >
> = {
  "support-a-01": {
    door: { x: -1.7, width: 1.5, height: 2.3 },
    equipment: [
      {
        name: "检修台",
        center: [2.9, -1.5],
        width: 1.1,
        depth: 4.5,
        height: 0.92,
        kind: "bench",
      },
      {
        name: "周转台",
        center: [-1.5, 3.9],
        width: 3.8,
        depth: 1.1,
        height: 0.78,
        kind: "staging",
      },
      {
        name: "工具柜",
        center: [2.65, -5.43],
        width: 2.55,
        depth: 0.64,
        height: 1.83,
        kind: "tools",
      },
      {
        name: "推车停放位",
        center: [-3.72, -3.73],
        width: 1.72,
        depth: 1.22,
        height: 0.87,
        kind: "cart",
      },
    ],
  },
  "support-a-02": {
    door: { x: -5.5, width: 1.8, height: 2.56 },
    tray: { center: [3, -6.04], width: 13.4, depth: 0.46, height: 2.4 },
    serviceAisle: { accessWidth: 1.24, frontDepth: 1.48 },
    equipment: [
      {
        name: "UPS 柜列",
        center: [-6.6, 2.8],
        width: 4,
        depth: 1.15,
        height: 2.1,
        kind: "ups",
      },
      {
        name: "电池柜列",
        center: [0, 2.8],
        width: 4.8,
        depth: 1.1,
        height: 2.05,
        kind: "battery",
      },
      {
        name: "低压配电柜列",
        center: [6.8, 2.8],
        width: 4.1,
        depth: 1,
        height: 2.2,
        kind: "switchgear",
      },
    ],
  },
};

const roomEntrance = roomDefinition.room.fixtures.find(
  ({ id }) => id === roomDefinition.room.entrance.fixtureId,
)!;

const roomEquipment: FloorEquipment[] = roomDefinition.installation.racks.map(
  ({ name, position, facing }) => ({
    name,
    facing,
    center: [position[0], position[2]],
    width: roomDefinition.rack.size[0],
    depth: roomDefinition.rack.size[2],
    height: roomDefinition.rack.size[1],
    kind: "rack",
  }),
);

export function campusFloorPlan(id: string) {
  const floor = campusById(id);
  if (floor?.kind !== "floor") return null;
  const corridor: PlanFootprint = {
    center: [0, -floor.size[2] / 2 + 1.6],
    width: floor.size[0] - 1.2,
    depth: 2.4,
  };
  const floors = campusChildren(floor.parent ?? "").filter(
    ({ kind }) => kind === "floor",
  );
  const levels = floors.map(({ origin }) => origin[1]);
  const stair = {
    center: [-15, -5.5],
    width: 2.2,
    depth: 6.0,
    rise: Math.max(...levels) - Math.min(...levels),
  } as const;
  const areas = campusChildren(id).flatMap((area) => {
    const support = supportLayout[area.id];
    const room = area.id === campusRoomId;
    if (!room && !support) return [];
    const doorway = support
      ? { ...support.door, z: -area.size[2] / 2 }
      : {
          x: roomEntrance.position[0],
          z: roomEntrance.position[2],
          width: roomDefinition.room.entrance.openingWidth,
          height: roomDefinition.room.entrance.openingHeight,
        };
    const accessX = area.origin[0] + doorway.x;
    const thresholdZ = area.origin[2] + doorway.z;
    return [
      {
        id: area.id,
        doorway,
        access: {
          x: accessX,
          fromZ: corridor.center[1],
          toZ: thresholdZ,
          length: thresholdZ - corridor.center[1] - corridor.depth / 2,
        },
        equipment: support?.equipment ?? roomEquipment,
        tray: support?.tray,
        serviceAisle: support?.serviceAisle,
        climate: supportClimate.find(({ roomId }) => roomId === area.id),
      },
    ];
  });
  return { corridor, stair, areas };
}

export function campusBuildingEntrance(
  id: string,
): { point: SpacePoint; width: number } | null {
  const building = campusById(id);
  const ground = campusChildren(id).find(
    ({ kind, origin }) => kind === "floor" && origin[1] === 0,
  );
  const plan = ground && campusFloorPlan(ground.id);
  return building?.kind === "building" && plan
    ? { point: [-building.size[0] / 2, 0, plan.corridor.center[1]], width: 1.7 }
    : null;
}

export function campusEquipmentAccess(buildingId: string) {
  const building = campusById(buildingId);
  const room = campusById(campusRoomId)!;
  const floor = campusById(room.parent!)!;
  if (building?.id !== floor.parent) return null;
  const support = campusById("support-a-01")!;
  const { corridor } = campusFloorPlan(floor.id)!;
  const gate = {
    point: [-11.95, 0, building.size[2] / 2] as SpacePoint,
    width: 2.8,
    height: 2.8,
    displayClearance: 1.58,
  };
  const staging = {
    center: [gate.point[0] + 4.6, 7.65] as const,
    width: 6.4,
    depth: 5.2,
  };
  const roomEdge = room.origin[0] + room.size[0] / 2;
  const supportEdge = support.origin[0] - support.size[0] / 2;
  const distribution = {
    x: (roomEdge + supportEdge) / 2,
    width: supportEdge - roomEdge - 0.2,
    crossingWidth: corridor.depth,
    endZ: corridor.center[1] + corridor.depth / 2,
  };
  const [rackWidth, rackHeight, rackDepth] = roomDefinition.rack.size;
  const load = {
    width: rackWidth + 0.25,
    depth: rackDepth + 0.2,
    height: rackHeight + 0.16,
  };
  return {
    buildingId,
    floorId: floor.id,
    roomId: room.id,
    gate,
    staging,
    distribution,
    load,
  };
}

export function campusFreightLift(buildingId: string) {
  const cargo = campusEquipmentAccess(buildingId);
  const upper = campusChildren(buildingId).find(
    ({ kind, origin }) => kind === "floor" && origin[1] > 0,
  );
  const upperPlan = upper && campusFloorPlan(upper.id);
  if (!cargo || !upper || !upperPlan) return null;

  const shaft: PlanFootprint = { center: [-15.2, 1.35], width: 2.6, depth: 3 };
  return {
    buildingId,
    lowerFloorId: cargo.floorId,
    upperFloorId: upper.id,
    shaft,
    wall: 0.16,
    rise: upper.origin[1],
    door: { width: 1.8, height: 2.6 },
    car: { width: 2.16, depth: 2.48, height: 2.75 },
    upperSpineX: -11.35,
    upperTurnZ: 4.2,
    upperCorridorEdge:
      upperPlan.corridor.center[1] + upperPlan.corridor.depth / 2,
    routeWidth: upperPlan.corridor.depth,
    load: cargo.load,
  };
}

export const heatService = {
  condenser: { center: [-22.65, 8.9], width: 3.9, depth: 2.9 },
  reserved: { center: [-22.65, 1.75], width: 3.9, depth: 2.9 },
  vehicleBay: { center: [-27.4, 6], width: 3.2, depth: 5.8 },
  entrance: { x: -26.65, width: 6.8 },
} as const;

export const campusParking = {
  bayX: 28.25,
  firstZ: -12.95,
  pitch: 2.8,
  depth: 5.1,
  entrance: { z: -4.8, width: 4.8 },
  vehicles: ["#a1b4ba", null, "#996e59"],
} as const;

const siteZone = {
  "outdoor-heat": {
    kind: "heat",
    status: "01 号风冷冷凝器服务 01 号机房，可从主路进入检修场坪。",
  },
  "outdoor-backup": {
    kind: "backup",
    status: "供电拓扑、切换和计量待核实。",
  },
  "outdoor-parking": {
    kind: "parking",
    status: "三个小车位与装卸区分开布置。",
  },
  "outdoor-yard": {
    kind: "yard",
    status: "道路通行与场坪承载待现场核实。",
  },
} as const;

export function campusSitePlan(id: string) {
  const scope = campusById(id);
  if (scope?.kind !== "campus") return null;
  const mainRoad: PlanFootprint = {
    center: [0, 17],
    width: scope.size[0],
    depth: 5.8,
  };
  const serviceRoad: PlanFootprint = {
    center: [17.5, -2.15],
    width: 5,
    depth: 32.5,
  };
  const building = campusChildren(id).find(({ kind }) => kind === "building");
  const entry = building && campusBuildingEntrance(building.id);
  const entrance =
    building && entry
      ? { ...entry, point: toParentPosition(entry.point, building) }
      : null;
  const cargo = building && campusEquipmentAccess(building.id);
  const cargoPoint =
    cargo && building && toParentPosition(cargo.gate.point, building);
  const backupArea = campusById("outdoor-backup")!;
  const boxCenter = [8.55, -10.95] as const;
  const plinth = [3.4, 5.8] as const;
  const wallEntryZ = -6.45;
  const cableWell = [boxCenter[0], 0.021, wallEntryZ] as SpacePoint;
  const inlet = [5.15, 0.67, wallEntryZ] as SpacePoint;
  const trenchDepth = -0.65;
  const backup = {
    boxCenter,
    plinth,
    entranceZ: -5.25,
    serviceWidth:
      backupArea.origin[0] +
      backupArea.size[0] / 2 -
      (boxCenter[0] + plinth[0] / 2),
    cableWell,
    inlet,
    conduit: [
      [boxCenter[0], trenchDepth, boxCenter[1]],
      [cableWell[0], trenchDepth, cableWell[2]],
      [inlet[0], trenchDepth, inlet[2]],
      inlet,
    ] satisfies SpacePoint[],
  };
  const yard = campusById("outdoor-yard")!;
  const yardEdge = yard.origin[0] - yard.size[0] / 2;
  const loading = {
    driveway: { centerZ: 4.4, width: 5.3 },
    bay: { center: [10.75, 4.5], width: 5.1, depth: 2.75 } as const,
    unloading: { center: [7.02, 4.5], width: 2.35, depth: 2.75 } as const,
    maintenance: { center: [10.15, 0.25], width: 7.4, depth: 2.65 } as const,
    van: { length: 4.65, width: 2, height: 2.06, rearOverhang: 0.86 },
    reverse: { radius: 4.2, startX: 16.55, bayZ: 4.5, stopX: 9.1 },
    exitTurnX: 12.6,
  };
  const equipmentAccess =
    cargo && cargoPoint
      ? {
          ...cargo,
          point: cargoPoint,
          apron: {
            center: [(yardEdge + cargoPoint[0]) / 2, cargoPoint[2]] as const,
            width: yardEdge - cargoPoint[0],
            depth: 3,
          },
        }
      : null;
  const walkWidth = 2.4;
  const accessNear = loading.driveway.centerZ - loading.driveway.width / 2;
  const curbReturnMargin = 1.25;
  const accessFar = equipmentAccess
    ? equipmentAccess.point[2] +
      equipmentAccess.apron.depth / 2 +
      curbReturnMargin
    : loading.driveway.centerZ + loading.driveway.width / 2;
  const zones = campusChildren(id).flatMap<{
    id: string;
    kind: (typeof siteZone)[keyof typeof siteZone]["kind"];
    status: string;
    access: PlanFootprint;
  }>((area) => {
    const item = siteZone[area.id as keyof typeof siteZone];
    if (!item) return [];
    if (item.kind === "heat") {
      const padEdge = area.origin[2] + area.size[2] / 2;
      const roadEdge = mainRoad.center[1] - mainRoad.depth / 2;
      return [
        {
          id: area.id,
          ...item,
          access: {
            center: [heatService.entrance.x, (padEdge + roadEdge) / 2] as const,
            width: heatService.entrance.width,
            depth: roadEdge - padEdge,
          },
        },
      ];
    }
    const west = area.origin[0] < serviceRoad.center[0];
    const roadEdge =
      serviceRoad.center[0] + (serviceRoad.width / 2) * (west ? -1 : 1);
    const zoneEdge = area.origin[0] + (area.size[0] / 2) * (west ? 1 : -1);
    return [
      {
        id: area.id,
        ...item,
        access: {
          center: [
            (roadEdge + zoneEdge) / 2,
            item.kind === "yard"
              ? (accessNear + accessFar) / 2
              : item.kind === "backup"
                ? backup.entranceZ
                : campusParking.entrance.z,
          ] as const,
          width: Math.abs(roadEdge - zoneEdge),
          depth:
            item.kind === "yard"
              ? accessFar - accessNear
              : item.kind === "parking"
                ? campusParking.entrance.width
                : 4.2,
        },
      },
    ];
  });
  return {
    mainRoad,
    serviceRoad,
    entrance,
    equipmentAccess,
    loading,
    backup,
    walkWidth,
    zones,
  };
}

/** 后轴沿四分之一圆和装卸位轴线行驶，出场朝向园区主路。 */
export function loadingVehiclePose(
  loading: NonNullable<ReturnType<typeof campusSitePlan>>["loading"],
  progress: number,
  direction: "reverse" | "exit" = "reverse",
) {
  const { radius, startX, bayZ, stopX } = loading.reverse;
  const turnEndX = startX - radius;
  const arc = (radius * Math.PI) / 2;
  if (direction === "exit") {
    const straight = loading.exitTurnX - stopX;
    const distance = progress * (straight + arc);
    const angle = Math.max(0, distance - straight) / radius;
    return {
      x: stopX + Math.min(straight, distance) + radius * Math.sin(angle),
      z: bayZ + radius * (1 - Math.cos(angle)),
      angle: Math.PI / 2 + angle,
    };
  }
  const distance = progress * (arc + turnEndX - stopX);
  const angle = Math.min(distance / radius, Math.PI / 2);
  return {
    x: turnEndX + radius * Math.cos(angle) - Math.max(0, distance - arc),
    z: bayZ - radius + radius * Math.sin(angle),
    angle,
  };
}

export function campusPath(id: string): CampusNode[] {
  const path: CampusNode[] = [];
  let node = campusById(id);
  while (node) {
    path.unshift(node);
    node = node.parent ? campusById(node.parent) : undefined;
  }
  return path;
}

/** 局部点按 Y 轴朝向逐级变换，米制高度以园区地面为零点。 */
export function campusPosition(id: string, local: SpacePoint = [0, 0, 0]) {
  const path = campusPath(id);
  if (!path.length) return null;
  return path.reduceRight<SpacePoint>(toParentPosition, local);
}

function toParentPosition(
  [x, y, z]: SpacePoint,
  { origin, yaw }: CampusNode,
): SpacePoint {
  return [
    origin[0] + x * Math.cos(yaw) + z * Math.sin(yaw),
    origin[1] + y,
    origin[2] - x * Math.sin(yaw) + z * Math.cos(yaw),
  ];
}

/** 按登记机房聚合一次，每项读数沿用机房的有效设备口径。 */
export function campusCoverage(
  id: string,
  readings: ReadonlyMap<string, SpatialReading>,
) {
  const rooms = campusNodes.filter(
    (node) =>
      node.kind === "room" &&
      campusPath(node.id).some((entry) => entry.id === id),
  );
  let devices = 0;
  let inletDevices = 0;
  let powerDevices = 0;
  let power: number | null = null;
  let temperature: number | null = null;
  for (const room of rooms) {
    devices += room.deviceCount ?? 0;
    const reading = readings.get(room.id);
    if (!reading) continue;
    inletDevices += reading.coverageTemperature;
    powerDevices += reading.coveragePower;
    if (reading.power !== null) power = (power ?? 0) + reading.power;
    if (reading.temperature !== null)
      temperature =
        temperature === null
          ? reading.temperature
          : Math.max(temperature, reading.temperature);
  }
  return {
    rooms: rooms.length,
    devices,
    inletDevices,
    powerDevices,
    power,
    temperature,
  };
}
