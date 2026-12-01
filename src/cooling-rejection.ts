import {
  campusById,
  campusPosition,
  campusRoomId,
  heatService,
} from "./campus-layout.ts";
import type { SpacePoint } from "./campus-layout.ts";
import { coolingAirUnit } from "./cooling-air-unit.ts";

export const coolingRejection = {
  roomId: campusRoomId,
  sourceId: coolingAirUnit.id,
  zoneId: "outdoor-heat",
  condenser: "01 号风冷冷凝器",
  portX: 1.743,
  portHeight: 0.48,
};

export const refrigerantLines = [
  {
    id: "discharge",
    name: "高温气态制冷剂",
    color: "#e2ae72",
    radius: 0.027,
    offset: -0.1,
  },
  {
    id: "liquid",
    name: "液态制冷剂回流",
    color: "#75cad5",
    radius: 0.019,
    offset: 0.1,
  },
] as const;

export function roomRefrigerantStub(offset: number): SpacePoint[] {
  const [x, , z] = coolingAirUnit.position;
  const side = x - coolingAirUnit.size[0] / 2;
  const elbow = side - 0.24 - offset * 0.65;
  const runZ = z + offset;
  const height = 3.12 + offset;
  return [
    [side, 0.71, runZ],
    [elbow, 0.71, runZ],
    [elbow, height, runZ],
    [elbow, height, -6.085],
  ];
}

export function campusRefrigerantRun(offset: number) {
  const roomStub = roomRefrigerantStub(offset).map((point) =>
    campusPosition(coolingRejection.roomId, point)!,
  );
  const [, height, roomZ] = roomStub.at(-1)!;
  const building = campusById("building-a")!;
  const [wallX] = campusPosition(building.id, [0, 0, -building.size[2] / 2])!;
  const [unitX, unitZ] = heatService.condenser.center;
  const portX = unitX + coolingRejection.portX;
  const portZ = unitZ + offset;
  const exposedX = wallX - 0.13;
  const downX = wallX - 0.42 + offset * 0.65;
  const portHeight = coolingRejection.portHeight;
  // 两支管经机房后墙至相邻走廊上方，再由同一带穿出西外墙。
  const covered: SpacePoint[] = [...roomStub, [exposedX, height, roomZ]];
  const outside: SpacePoint[] = [
    covered.at(-1)!,
    [downX, height, roomZ],
    [downX, portHeight, roomZ],
    [downX, portHeight, portZ],
    [portX, portHeight, portZ],
  ];
  return { covered, outside };
}
