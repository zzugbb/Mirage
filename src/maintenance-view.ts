import { Vector3 } from "three";
import definition from "../assets/public/scenes/room-01.json" with { type: "json" };
import {
  maintenanceAreas,
  maintenanceAisle,
  maintenanceGrilles,
  type MaintenanceArea,
  type MaintenanceGrille,
} from "./maintenance.ts";
import { aisleDoorSweeps } from "./door-sweep.ts";
import { floorGrilleSettings } from "./floor-grilles.ts";
import { observationFrame, type FrameRect } from "./observation-frame.ts";

export const maintenanceViews = [
  { id: "front", name: "近看柜前" },
  { id: "rear", name: "近看柜后" },
  { id: "aisle", name: "俯看排间" },
  { id: "doors", name: "两柜门扇投影" },
] as const;
export type MaintenanceView = (typeof maintenanceViews)[number]["id"];

function grilleFramePoints(front: MaintenanceArea, overlap: MaintenanceGrille) {
  const [x, y, z] = overlap.grille.position;
  const { width, depth } = floorGrilleSettings;
  const { minX, maxX, minZ, maxZ } = front.bounds;
  // 四角包住整块面框与柜前预留，中心在界外时仍能看清两条边。
  return [Math.min(minX, x - width / 2), Math.max(maxX, x + width / 2)].flatMap(
    (px) =>
      [Math.min(minZ, z - depth / 2), Math.max(maxZ, z + depth / 2)].map(
        (pz) => new Vector3(px, y, pz),
      ),
  );
}

/** 只观察现有配置预留；不从镜头或地面空白推导工程净距。 */
export function maintenanceInspection(
  rackId: string,
  view: MaintenanceView,
  grilleId?: string,
) {
  const configured = maintenanceAreas(rackId);
  if (!configured.length) return null;
  const paired = view === "aisle" || view === "doors";
  const aisle = paired ? maintenanceAisle(rackId) : undefined;
  if (paired && !aisle) return null;
  const areas = aisle
    ? [aisle.front, aisle.rear]
    : configured.filter((area) => area.kind === view);
  const sweeps = aisle && view === "doors" ? aisleDoorSweeps(aisle) : undefined;
  const grilleArea =
    aisle && view === "aisle"
      ? grilleId
        ? areas.find((area) =>
            maintenanceGrilles(area).some(
              ({ grille }) => grille.id === grilleId,
            ),
          )
        : areas.find((area) => area.kind === "front")
      : undefined;
  const grilles = grilleArea ? maintenanceGrilles(grilleArea) : [];
  const overlap = grilles.find(({ grille }) => grille.id === grilleId);
  if (grilleId && !overlap) return null;
  const points =
    overlap && grilleArea
      ? grilleFramePoints(grilleArea, overlap)
      : areas.flatMap((area) => {
          const { minX, maxX, minZ, maxZ } = area.bounds;
          const y = area.position[1];
          const face = area.direction > 0 ? minZ : maxZ;
          return [
            new Vector3(minX, y, minZ),
            new Vector3(maxX, y, minZ),
            new Vector3(minX, y, maxZ),
            new Vector3(maxX, y, maxZ),
            new Vector3(area.position[0], y, (minZ + maxZ) / 2),
            new Vector3(minX, definition.rack.size[1], face),
            new Vector3(maxX, definition.rack.size[1], face),
          ];
        });
  return {
    rackId,
    view,
    areas,
    aisle,
    points,
    grilleArea,
    grilles,
    overlap,
    sweeps,
  };
}
export type MaintenanceInspection = NonNullable<
  ReturnType<typeof maintenanceInspection>
>;
export function maintenanceViewIncludes(
  inspection: MaintenanceInspection,
  selected: string,
) {
  return inspection.areas.some((area) => area.rackId === selected);
}
export function maintenanceViewFrame(
  inspection: MaintenanceInspection,
  width: number,
  height: number,
  rect: FrameRect,
) {
  return observationFrame(
    inspection.points,
    inspection.aisle
      ? new Vector3(0, 1, 0.025)
      : new Vector3(0.12, 1, 0.32 * inspection.areas[0].direction),
    width,
    height,
    rect,
    inspection.overlap ? 2.1 : 3,
    0.15,
  );
}
