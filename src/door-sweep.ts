import definition from "../assets/public/scenes/room-01.json" with { type: "json" };
import { rackById } from "./installation.ts";
import type { MaintenanceAisle, MaintenanceArea } from "./maintenance.ts";

export type DoorReference = "peak" | "open";
export type DoorLeaf = {
  hingeX: number;
  hingeZ: number;
  reach: number;
  closedDirection: number;
  outward: number;
};
/** 站在该柜面外侧朝向柜体，按铰轴位置辨认左右。 */
export function doorLeafSide(area: MaintenanceArea, leaf: DoorLeaf) {
  return (leaf.hingeX - area.position[0]) * area.direction < 0
    ? "left"
    : "right";
}

export function doorTip(leaf: DoorLeaf, degrees: number) {
  const a = (degrees * Math.PI) / 180;
  return {
    x: leaf.hingeX + leaf.closedDirection * leaf.reach * Math.cos(a),
    z: leaf.hingeZ + leaf.outward * leaf.reach * Math.sin(a),
  };
}

export function doorSector(leaf: DoorLeaf, angle: number, stepDegrees: number) {
  const steps = Math.max(1, Math.ceil(angle / stepDegrees));
  return [
    { x: leaf.hingeX, z: leaf.hingeZ },
    ...Array.from({ length: steps + 1 }, (_, i) =>
      doorTip(leaf, (angle * i) / steps),
    ),
  ];
}

/** 柜面到门扇基准线自由端的纵向投影。忽略厚度、五金及人员空间。 */
export function maintenanceDoorSweep(area: MaintenanceArea) {
  const { frontDoor, rearDoor } = definition.rack.enclosure;
  const motion = definition.rack.motion;
  const front = area.kind === "front";
  const facing = rackById(area.rackId)?.facing ?? 1;
  const outward = ((front ? 1 : -1) * facing) as 1 | -1;
  const faceZ = outward > 0 ? area.bounds.minZ : area.bounds.maxZ;
  const x = area.position[0];
  const hingeZ =
    faceZ +
    facing *
      (front
        ? frontDoor.hingeZ - definition.rack.size[2] / 2
        : rearDoor.offsetZ);
  const leaves: DoorLeaf[] = front
    ? [
        {
          hingeX: x + frontDoor.hingeX * facing,
          hingeZ,
          reach: frontDoor.width,
          closedDirection: facing as 1 | -1,
          outward,
        },
      ]
    : [-1, 1].map((side) => ({
        hingeX: x + (side * rearDoor.width * facing) / 2,
        hingeZ,
        reach: (rearDoor.width - rearDoor.seam) / 2,
        closedDirection: -side * facing,
        outward,
      }));
  const open = front ? motion.doorAngleDegrees : motion.rearDoorAngleDegrees;
  const reference = (angle: number) => {
    const depth = outward * (doorTip(leaves[0], angle).z - faceZ);
    return { angle, depth, remaining: area.depth - depth };
  };
  return {
    area,
    leaves,
    closed: reference(0),
    peak: reference(Math.min(open, 90)),
    open: reference(open),
  };
}
export function aisleDoorSweeps(aisle: MaintenanceAisle) {
  return [aisle.front, aisle.rear].map(maintenanceDoorSweep);
}
export type DoorSweep = ReturnType<typeof maintenanceDoorSweep>;
