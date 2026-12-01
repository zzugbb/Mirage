import definition from "../assets/public/scenes/room-01.json" with { type: "json" };
import { doorBaselineGap, type RearLeafSide } from "./aisle-door-gap.ts";
import {
  doorLeafSide,
  doorTip,
  maintenanceDoorSweep,
  type DoorReference,
} from "./door-sweep.ts";
import { maintenanceAisle } from "./maintenance.ts";
import type { FrontServiceInspection } from "./front-service.ts";
import { pdus } from "./power-config.ts";
import { pduDoorLeaf } from "./rear-service.ts";

export type RearDoorPosition = DoorReference | "closed";

/** 从柜后方向辨认左右门扇，机箱取安装外廓的前边线，距离在水平面量取。 */
export function chassisDoorGap(
  service: FrontServiceInspection,
  position: RearDoorPosition,
  side: RearLeafSide,
) {
  const aisle = maintenanceAisle(service.area.rackId);
  if (!aisle) return null;
  const aisleSide =
    aisle.front.rackId === service.area.rackId ? aisle.front : aisle.rear;
  if (aisleSide.kind !== "front") return null;
  const peer =
    aisle.front.rackId === service.area.rackId ? aisle.rear : aisle.front;
  const rear = maintenanceDoorSweep(peer);
  const angle = rear[position].angle;
  const leaves = rear.leaves.map((leaf) => ({
    leaf,
    hinge: { x: leaf.hingeX, z: leaf.hingeZ },
    tip: doorTip(leaf, angle),
    side: doorLeafSide(peer, leaf),
  }));
  const selected = leaves.find((l) => l.side === side) ?? leaves[0];
  const peerPdus = pdus.filter(
    (pdu) =>
      pdu.rackId === peer.rackId &&
      (peer.kind !== "rear" ||
        pduDoorLeaf(rear, pdu.id).leaf === selected.leaf),
  );
  const [cx] = service.area.position;
  const half = definition.server.size[0] / 2;
  const left = { x: cx - half, z: service.frontZ },
    right = { x: cx + half, z: service.frontZ };
  const gap = doorBaselineGap([left, right], [selected.hinge, selected.tip]);
  return { aisle, peer, left, right, leaves, selected, angle, gap, peerPdus };
}
