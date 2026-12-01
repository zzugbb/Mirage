import * as THREE from "three";
import definition from "../../assets/public/scenes/room-01.json" with { type: "json" };

type Point = [number, number, number];
type CabinetBox = (
  parent: THREE.Group,
  size: Point,
  position: Point,
  color: string,
  metalness?: number,
) => THREE.Mesh;

const facility = definition.facilities.find(
  ({ id }) => id === definition.installation.powerDistribution.sourceId,
)!;

/** 精模与楼层外壳共用正面显示窗、指示灯、把手及下部通风条。 */
export function addPowerCabinetFace(
  cabinet: THREE.Group,
  width: number,
  depth: number,
  box: CabinetBox,
) {
  const front = depth / 2;
  box(
    cabinet,
    [width * 0.32, 0.17, 0.02],
    [width * 0.08, 0.36, front + 0.012],
    "#202328",
  ).name = "power-display-frame";
  box(
    cabinet,
    [width * 0.25, 0.1, 0.006],
    [width * 0.08, 0.37, front + 0.026],
    "#5e6a71",
  ).name = "power-display";
  box(
    cabinet,
    [0.018, 0.27, 0.035],
    [width * 0.35, -0.05, front + 0.018],
    "#4d5157",
    0.7,
  ).name = "power-service-pull";
  for (const [i, color] of ["#85a38a", "#baa570", "#4d525a"].entries())
    box(
      cabinet,
      [0.025, 0.025, 0.012],
      [-0.06 + i * 0.065, 0.17, front + 0.017],
      color,
    ).name = "power-indicator";
  for (let i = 0; i < 12; i++)
    box(
      cabinet,
      [width * 0.64, 0.008, 0.007],
      [0, -0.64 + i * 0.025, front + 0.01],
      "#555a60",
    ).name = "power-vent-slot";
}

export function createRoomPowerCabinetPreview(box: CabinetBox) {
  const cabinet = new THREE.Group();
  cabinet.name = "room-power-cabinet";
  cabinet.userData.entityId = facility.id;
  cabinet.position.fromArray(facility.position);
  cabinet.rotation.y = THREE.MathUtils.degToRad(facility.modelRotationYDegrees);
  // 机房按配置高度等比装入贡献柜体，楼层简化外壳沿用该资产的宽高、深高比。
  const height = facility.size[1];
  const width = height * 0.67351;
  const depth = height * 0.55318;
  const door = 0.018;
  box(
    cabinet,
    [width, height, depth - door],
    [0, 0, -door / 2],
    "#d3d4d5",
  ).name = "power-enclosure";
  box(
    cabinet,
    [width - 0.018, height - 0.03, door],
    [0, 0, (depth - door) / 2],
    "#d6d7d8",
  ).name = "power-service-door";
  addPowerCabinetFace(cabinet, width, depth, box);
  return cabinet;
}
