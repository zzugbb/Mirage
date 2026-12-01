import type { PduMountInspection } from "./pdu-mounts.ts";
import definition from "../assets/public/scenes/room-01.json" with { type: "json" };
import {
  devices,
  deviceById,
  rackById,
  rackForDevice,
  rackPoint,
  deviceHeight,
  installedFrontZ,
} from "./installation.ts";
import { modelForDevice, partsForDevice } from "./catalog.ts";
import { entityById } from "./domain.ts";
import type { AppState } from "./domain.ts";
import {
  pdus,
  pduById,
  pduName,
  pduOutletOffsetY,
  powerLinks,
  powerSettings,
  inletPart,
  type PowerLink,
} from "./power-config.ts";
import type { PowerFeed } from "./power-config.ts";
import { powerLinksForContext, powerLinkById } from "./power-trace.ts";
export type PowerPoint = [number, number, number];
export type PowerPath = { feed: PowerFeed; points: PowerPoint[] };
export type PowerLabel = {
  id: string;
  point?: PowerPoint;
  partId?: string;
  kind?: "outlet";
  title: string;
};
export type PowerScene = {
  closeUp?: boolean;
  mount?: PduMountInspection;
  unconnectedOutlet?: true;
  rackId: string;
  deviceId: string | null;
  caption: string;
  paths: PowerPath[];
  labels: PowerLabel[];
  traceId: string | null;
};
const add = (a: number[], b: number[]): PowerPoint => [
  a[0] + b[0],
  a[1] + b[1],
  a[2] + b[2],
];
export const pduPosition = (id: string) => {
  const pdu = pduById(id)!;
  return rackPoint(
    rackById(pdu.rackId)!,
    powerSettings.layout.positions[pdu.feed],
  );
};
export function pduInletPosition(id: string): PowerPoint {
  const { rackId, feed } = pduById(id)!;
  return rackPoint(
    rackById(rackId)!,
    add(powerSettings.layout.positions[feed], powerSettings.layout.inletOffset),
  );
}
export function pduOutletPosition(id: string, outlet: number): PowerPoint {
  const { rackId, feed } = pduById(id)!;
  return rackPoint(
    rackById(rackId)!,
    add(powerSettings.layout.positions[feed], [
      0,
      pduOutletOffsetY(outlet),
      powerSettings.layout.outletOffsetZ,
    ]),
  );
}

/** 机箱归位时，按电源部件配置投影至机箱背面的接入标记。 */
export function installedPowerEndpoint(link: PowerLink): PowerPoint {
  const rack = rackForDevice(link.deviceId);
  const model = modelForDevice(link.deviceId);
  const partId = inletPart(model.id, link.inlet);
  const psu = partsForDevice(link.deviceId).find((part) => part.id === partId)!;
  return rackPoint(rack, [
    psu.position[0],
    deviceHeight(link.deviceId) + psu.position[1],
    installedFrontZ - model.depth,
  ]);
}

/** 只画已配置的代表支路；A/B 实虚区分接入身份，不表示电流、分流比例或冗余。 */
export function powerScene(
  state: AppState,
  selectedId: string,
  traceId: string | null = null,
): PowerScene | null {
  if (!entityById(selectedId)) return null;
  const context = powerLinksForContext(selectedId, state.deviceId);
  if (!context.length) return null;
  const traced = context.some((link) => link.id === traceId)
    ? powerLinkById(traceId)
    : undefined;
  const pdu = pduById(selectedId),
    selectedDevice = deviceById(selectedId),
    entity = entityById(selectedId);
  const feeder = state.level === "room" && !traced ? pdu : undefined;
  const rack = traced
    ? rackForDevice(traced.deviceId)
    : pdu
      ? rackById(pdu.rackId)!
      : selectedDevice
        ? rackForDevice(selectedDevice.id)
        : (rackById(selectedId) ?? rackForDevice(state.deviceId));
  if (
    state.level === "device" &&
    selectedId !== state.deviceId &&
    entity?.kind !== "part"
  )
    return null;
  if (state.level === "rack" && rack.id !== rackForDevice(state.deviceId).id)
    return null;
  const device =
    (traced ? deviceById(traced.deviceId) : selectedDevice) ??
    (rackForDevice(state.deviceId).id === rack.id
      ? deviceById(state.deviceId)!
      : devices.find((device) => device.rackId === rack.id)!);
  const model = modelForDevice(device.id);
  const selectedFeed = (["A", "B"] as const).find(
    (feed) => inletPart(model.id, feed) === selectedId,
  );
  const feeds = traced
    ? [traced.inlet]
    : pdu
      ? [pdu.feed]
      : selectedFeed
        ? [selectedFeed]
        : (["A", "B"] as PowerFeed[]);
  const paths: PowerPath[] = [],
    labels: PowerLabel[] = [];
  const source = definition.facilities.find(
    (facility) => facility.id === powerSettings.sourceId,
  )!;
  const sourcePoint = add(source.position, powerSettings.routing.sourceOffset);
  const sourcePort = traced
    ? pduById(traced.pduId)!.sourcePort
    : feeder?.sourcePort;
  if (state.level === "room")
    labels.push({
      id: "power-source",
      point: sourcePoint,
      title: sourcePort ? `逻辑出线 ${sourcePort}` : "配电柜 · 逻辑出线",
    });
  for (const feed of feeds) {
    const targetPdu = traced
      ? pduById(traced.pduId)!
      : pdus.find((pdu) => pdu.rackId === rack.id && pdu.feed === feed)!;
    const partId = inletPart(model.id, feed);
    if (state.level === "device") {
      labels.push({
        id: `power-part-${feed}`,
        partId,
        title: `输入 ${feed} · ${model.id.startsWith("server") ? `电源 ${feed === "A" ? "01" : "02"}` : `电源 ${feed}`}`,
      });
      continue;
    }
    const inlet = pduInletPosition(targetPdu.id);
    const rearZ =
      rack.position[2] -
      (definition.rack.size[2] / 2 + powerSettings.routing.rearClearance) *
        rack.facing;
    const height = powerSettings.routing.height + (feed === "B" ? 0.06 : 0);
    if (state.level === "room")
      paths.push({
        feed,
        points: [
          sourcePoint,
          [sourcePoint[0], height, sourcePoint[2]],
          [powerSettings.routing.serviceAisleX, height, sourcePoint[2]],
          [powerSettings.routing.serviceAisleX, height, rearZ],
          [inlet[0], height, rearZ],
          [inlet[0], inlet[1], rearZ],
          inlet,
        ],
      });
    if (feeder) {
      labels.push({
        id: `power-pdu-${feed}`,
        point: inlet,
        title: pduName(feeder.id),
      });
      continue;
    }
    const link =
      traced ??
      powerLinks.find(
        (link) => link.pduId === targetPdu.id && link.deviceId === device.id,
      )!;
    const outlet = pduOutletPosition(targetPdu.id, link.outlet);
    const endpoint = installedPowerEndpoint(link);
    if (
      state.level === "rack" &&
      state.trayExtended &&
      device.id === state.deviceId
    )
      endpoint[2] += definition.rack.motion.trayTravel * rack.facing;
    paths.push({
      feed,
      points: [
        outlet,
        [outlet[0], outlet[1], rearZ],
        [endpoint[0], endpoint[1], rearZ],
        endpoint,
      ],
    });
    labels.push({
      id: `power-pdu-${feed}`,
      point: traced ? outlet : inlet,
      ...(traced ? { kind: "outlet" as const } : {}),
      title: traced
        ? `${pduName(targetPdu.id)} · 插座 ${String(link.outlet).padStart(2, "0")}`
        : pduName(targetPdu.id),
    });
    if (state.level === "rack" || traced)
      labels.push({
        id: `power-inlet-${feed}`,
        point: endpoint,
        title: `${device.name} / 输入 ${feed}`,
      });
  }
  return {
    rackId: rack.id,
    deviceId: feeder ? null : device.id,
    caption: feeder
      ? `${feeder.sourcePort} → ${pduName(feeder.id)}`
      : `${rack.name.split(" ")[0]} / ${device.name} · ${feeds.join("+")} ${traced ? `插座 ${String(traced.outlet).padStart(2, "0")}` : "接入示意"}`,
    traceId: traced?.id ?? null,
    paths,
    labels,
  };
}
