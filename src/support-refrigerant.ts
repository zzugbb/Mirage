import {
  campusById,
  type SupportClimate,
  type SpacePoint,
} from "./campus-layout.ts";

// 保温后的气管、液管沿同一组支架敷设。坐标在 A 栋内部，楼板界面共用端点。
export const supportPipePair = [
  { name: "gas", radius: 0.052, offset: 0.085, color: "#57777f" },
  { name: "liquid", radius: 0.038, offset: -0.085, color: "#997b64" },
] as const;
export type SupportPipe = (typeof supportPipePair)[number];

export function supportRefrigerantRun(
  climate: SupportClimate,
  pipe: SupportPipe,
) {
  const room = campusById(climate.roomId)!;
  const floor = campusById(room.parent!)!;
  const building = campusById(floor.parent!)!;
  const upper = campusById("support-a-02")!;
  const split = campusById(upper.parent!)!.origin[1];
  const wallZ = room.origin[2] - room.size[2] / 2;
  const faceX = room.origin[0] + climate.indoorX - climate.width / 2;
  const riserX = faceX - 0.35 + pipe.offset;
  // 一楼靠检修区侧墙上行，两组立管在二楼均沿供配电区后墙的室内侧敷设。
  const riserZ = upper.origin[2] - upper.size[2] / 2 + 0.28;
  const y = floor.origin[1] + 2.27 + pipe.offset * 0.62;
  const stubZ = wallZ + 0.28;
  const entry: SpacePoint[] = [
    [faceX, y, stubZ],
    [riserX, y, stubZ],
  ];
  if (stubZ !== riserZ) entry.push([riserX, y, riserZ]);
  const roofY = building.size[1] - 0.145;
  const roofZ = -building.size[2] / 2 + 1.19;
  const turnY = roofY - 0.83 + pipe.offset;
  const sleeveZ = roofZ + 0.3;
  const upperEnd: SpacePoint[] = [
    [riserX, turnY, riserZ],
    [riserX, turnY, sleeveZ],
    [riserX, roofY, sleeveZ],
  ];
  const valveY = roofY + 0.4 + pipe.offset;
  const roof: SpacePoint[] = [
    [riserX, roofY, sleeveZ],
    [riserX, valveY, sleeveZ],
    [riserX, valveY, roofZ + 0.09],
    [faceX - 0.04, valveY, roofZ + 0.09],
  ];
  const seam: SpacePoint = [riserX, split, riserZ];
  const crossesFloor = floor.origin[1] < split;
  return {
    lower: crossesFloor ? [...entry, seam] : [],
    upper: [...(crossesFloor ? [seam] : entry), ...upperEnd],
    roof,
    riser: { x: riserX, z: riserZ },
  };
}
