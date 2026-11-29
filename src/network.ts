import definition from "../assets/public/scenes/room-01.json" with { type: "json" };
import { foldSearchText, includesSearchTerm } from "./search-text.ts";
import {
  devices,
  deviceById,
  rackForDevice,
  deviceHeight,
} from "./installation.ts";
import {
  modelForDevice,
  networkLinks,
  partsForDevice,
  subpartsForDevice,
  unitLabel,
} from "./catalog.ts";
import type { AppState } from "./domain.ts";
export const networkSettings = definition.installation.networkAccess;
export type NetworkLink = (typeof networkLinks)[number];
// 走线使用已登记的柜体布置和源机型，分支及端口仍以接入配置为准。
const patchLayout = networkSettings.patchIllustration;
export const patchSourceIds = new Set(
  devices
    .filter(
      (device) =>
        patchLayout.rackIds.includes(device.rackId) &&
        patchLayout.sourceModelIds.includes(device.modelId),
    )
    .map((device) => device.id),
);
export function supportsNetworkPatch(link: NetworkLink) {
  return (
    patchSourceIds.has(link.source) &&
    !!switchRole(link.target) &&
    deviceById(link.source)!.rackId === deviceById(link.target)?.rackId
  );
}
export const networkLinkById = (id: string | null) =>
  networkLinks.find((link) => link.id === id);
export const switchRole = (id: string) =>
  networkSettings.switchRoles.find((role) => role.deviceId === id)?.role;
export const sourcePorts = (id: string) =>
  networkSettings.sourcePorts[
    modelForDevice(id).id as keyof typeof networkSettings.sourcePorts
  ] ?? [];
export const switchPorts = networkSettings.switchPortGroups.flatMap((group) =>
  Array.from({ length: group.last - group.first + 1 }, (_, i) => ({
    port: group.first + i,
    speedGbps: group.speedGbps,
    label: group.label,
  })),
);

// 将界面里的“端口 09”和“控制器 B”等完整字段保留为一个查找词。
export function networkSearchTerms(query: string) {
  return foldSearchText(query)
    .replace(/(^|[\s/])(交换机口|逻辑口|端口|口)\s+(?=\d)/g, "$1$2")
    .replace(/(控制器|接入)\s+([ab])(?=$|[\s/])/g, "$1$2")
    .trim()
    .split(/[\s/]+/)
    .filter(Boolean);
}

export function switchPortNumber(term: string) {
  const port = /^(?:端口|交换机口)?(\d+)$/.exec(term);
  return port ? Number(port[1]) : null;
}

export function devicePortRows(
  deviceId: string,
  links: NetworkLink[],
  query: string,
  includeUnconfigured: boolean,
) {
  const terms = networkSearchTerms(query);
  return sourcePorts(deviceId).flatMap((port) => {
    const link = links.find(
      (link) => link.source === deviceId && link.sourcePort === port.port,
    );
    if (!link && !includeUnconfigured) return [];
    const peer = link ? deviceById(link.target)! : null;
    const text = networkSearchTerms(
      `${String(port.port).padStart(2, "0")} ${port.name} ${peer?.name ?? ""}`,
    ).join(" ");
    const matches = terms.every((term) =>
      /^(?:端口|交换机口)\d+$/.test(term)
        ? switchPortNumber(term) === link?.targetPort
        : includesSearchTerm(text, term),
    );
    return matches ? [{ port, link, peer }] : [];
  });
}

export function networkDeviceId(id: string, activeDeviceId: string) {
  if (deviceById(id)) return id;
  return [
    ...partsForDevice(activeDeviceId),
    ...subpartsForDevice(activeDeviceId),
  ].some((part) => part.id === id)
    ? activeDeviceId
    : null;
}
export function networkLinksFor(id: string, activeDeviceId: string) {
  const device = networkDeviceId(id, activeDeviceId);
  return networkLinks.filter((link) =>
    device
      ? link.source === device || link.target === device
      : rackForDevice(link.source).id === id,
  );
}
export function networkContextIncludes(
  id: string,
  activeDeviceId: string,
  linkId: string | null,
) {
  return (
    !!linkId &&
    networkLinksFor(id, activeDeviceId).some((link) => link.id === linkId)
  );
}
/** 两端编号固定跟随连接配置，不随当前选择翻转，也不表示数据方向。 */
export function networkEndpoints(linkId: string | null) {
  const link = networkLinkById(linkId);
  if (!link) return [];
  return (["source", "target"] as const).map((side) => {
    const device = deviceById(link[side])!;
    const port = side === "source" ? link.sourcePort : link.targetPort;
    const source =
      side === "source"
        ? sourcePorts(device.id).find((item) => item.port === port)!
        : null;
    return {
      side,
      deviceId: device.id,
      name: device.name,
      ordinal: side === "source" ? "①" : "②",
      port,
      portLabel:
        source?.name ??
        `接入 ${switchRole(device.id)} / 端口 ${String(port).padStart(2, "0")}`,
      partId: source?.partId ?? networkSettings.switchPartId,
      partName: partsForDevice(device.id).find(
        (part) => part.id === (source?.partId ?? networkSettings.switchPartId),
      )!.name,
      location: `${rackForDevice(device.id).name} / ${unitLabel(device.id)}`,
    };
  });
}
export type NetworkMarker = {
  id: string;
  title: string;
  deviceId: string;
  point?: [number, number, number];
  partId?: string;
};
export function networkMarkers(
  state: AppState,
  selectedId: string,
  linkId: string | null,
): NetworkMarker[] {
  const link = networkLinkById(linkId);
  if (!link || !networkContextIncludes(selectedId, state.deviceId, linkId))
    return [];
  if (
    state.level === "rack" &&
    rackForDevice(link.source).id !== rackForDevice(state.deviceId).id
  )
    return [];
  if (
    state.level === "device" &&
    ![link.source, link.target].includes(state.deviceId)
  )
    return [];
  return networkEndpoints(linkId).flatMap((endpoint) => {
    const { side, deviceId: id, partId } = endpoint;
    if (state.level === "device" && id !== state.deviceId) return [];
    const rack = rackForDevice(id);
    const point: [number, number, number] = [
      rack.position[0] + networkSettings.objectMarkerOffset[0],
      deviceHeight(id) + networkSettings.objectMarkerOffset[1],
      rack.position[2] +
        networkSettings.objectMarkerOffset[2] +
        (state.level === "rack" && state.trayExtended && id === state.deviceId
          ? definition.rack.motion.trayTravel
          : 0),
    ];
    return [
      {
        id: `network-${side}`,
        deviceId: id,
        title: `${endpoint.ordinal} ${endpoint.name}`,
        ...(state.level === "device" ? { partId } : { point }),
      },
    ];
  });
}
export const switchesForRack = (rackId: string) =>
  devices.filter(
    (d) => d.rackId === rackId && modelForDevice(d.id).category === "switch",
  );
