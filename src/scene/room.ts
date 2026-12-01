import { supplySection } from "../airflow.ts";
import { createFloorGrilles } from "./floor-grilles.ts";
import {
  entranceSettings,
  entranceFixture,
  entranceOpening,
} from "../entrance.ts";
import { buildRoomFixtures } from "./fixtures.ts";
import * as THREE from "three";
import definition from "../../assets/public/scenes/room-01.json" with { type: "json" };
import {
  addRoomWallBase,
  createRoomFloor,
  roomFloorGeometry,
  roomWallThickness,
} from "./room-surfaces.ts";
import {
  leftWallId,
  leftWallColumnCenters,
  leftWallColumnSize,
} from "../room-structure.ts";
type Box = (
  parent: THREE.Object3D,
  size: number[],
  position: number[],
  color: string,
  metalness?: number,
  roughness?: number,
) => THREE.Mesh;
type Text = (
  parent: THREE.Object3D,
  label: string,
  position: number[],
  scale?: number,
) => THREE.Sprite;
/** 原创剖切机房：有真实开口、通道和吊装设施；地面分格以低对比表面纹理表达。 */
export function buildRoomShell(
  room: THREE.Group,
  box: Box,
  glow: Box,
  text: Text,
) {
  const surroundings = new THREE.Group();
  room.add(surroundings);
  const occluders: THREE.Group[] = [];
  const structure = (name: string) => {
    const group = new THREE.Group();
    group.name = name;
    surroundings.add(group);
    occluders.push(group);
    return group;
  };
  const [width, height, depth] = definition.room.size;
  const left = -width / 2,
    back = -depth / 2;
  const floorGroup = new THREE.Group();
  room.add(floorGroup);
  const bottom = definition.airflow.plenumBottom;
  const deckBottom =
    definition.rendering.floor.surfaceY - definition.rendering.floor.thickness;
  const plenumHeight = deckBottom - bottom;
  box(
    floorGroup,
    [width + 0.1, 0.16, depth + 0.1],
    [0, bottom - 0.08, 0],
    "#323a45",
    0.35,
  ).name = "air-plenum-slab";
  for (const side of [-1, 1]) {
    box(
      floorGroup,
      [0.1, plenumHeight, depth],
      [(side * (width - 0.1)) / 2, bottom + plenumHeight / 2, 0],
      "#48545b",
    ).name = "air-plenum-edge";
    box(
      floorGroup,
      [width - 0.2, plenumHeight, 0.1],
      [0, bottom + plenumHeight / 2, (side * (depth - 0.1)) / 2],
      "#48545b",
    ).name = "air-plenum-edge";
  }
  for (const z of [-4, -2.25, 0, 2, 4.25])
    for (const x of [-4.25, -2.25, -0.25, 1.75, 3.75, 5.25]) {
      box(
        floorGroup,
        [0.035, plenumHeight - 0.02, 0.035],
        [x, bottom + plenumHeight / 2, z],
        "#758082",
      ).name = "raised-floor-support";
      for (const y of [bottom + 0.005, deckBottom - 0.005])
        box(floorGroup, [0.105, 0.01, 0.105], [x, y, z], "#687378").name =
          "raised-floor-support-plate";
    }
  const floor = createRoomFloor(width, depth);
  const supplyFloor = new THREE.Mesh(
    roomFloorGeometry(width, depth, definition.rendering.floor.thickness, true),
    // 两套地板按视图切换，独立材质使静态批处理保留各自可见性。
    floor.material.clone(),
  );
  supplyFloor.name = "room-floor-supply-section";
  supplyFloor.position.copy(floor.position);
  supplyFloor.receiveShadow = true;
  supplyFloor.visible = false;
  const sectionBase = box(
    supplyFloor,
    [supplySection.width, 0.024, supplySection.depth],
    [supplySection.x, bottom + 0.014 - floor.position.y, supplySection.z],
    "#293d49",
  );
  sectionBase.name = "air-plenum-section-base";
  for (const side of [-1, 1]) {
    box(
      supplyFloor,
      [0.027, 0.017, supplySection.depth],
      [
        supplySection.x + (side * supplySection.width) / 2,
        0.047,
        supplySection.z,
      ],
      "#5c838e",
    ).name = "air-plenum-section-edge";
    box(
      supplyFloor,
      [supplySection.width, 0.017, 0.027],
      [
        supplySection.x,
        0.047,
        supplySection.z + (side * supplySection.depth) / 2,
      ],
      "#5c838e",
    ).name = "air-plenum-section-edge";
  }
  floorGroup.add(supplyFloor);
  floorGroup.add(floor);
  const surface = (
    parent: THREE.Object3D,
    size: number[],
    position: number[],
    kind: keyof typeof definition.rendering.shell,
  ) => {
    const { color, metalness, roughness } = definition.rendering.shell[kind];
    return box(parent, size, position, color, metalness, roughness);
  };
  const leftWall = structure(leftWallId);
  // 左墙窗洞：上下梁与四个立柱围出三扇玻璃窗。
  surface(leftWall, [roomWallThickness, 0.95, depth], [left, 0.475, 0], "wall");
  surface(
    leftWall,
    [roomWallThickness, 1.25, depth],
    [left, height - 0.625, 0],
    "wall",
  );
  // 保留立柱各自的安装参照面，避免墙面合批丢失具名几何与中心。
  const columns = new THREE.Group();
  columns.name = "room-left-columns";
  leftWall.add(columns);
  for (const center of leftWallColumnCenters)
    surface(columns, leftWallColumnSize, center, "frame").name =
      "room-left-column";
  const glassMaterial = new THREE.MeshPhysicalMaterial({
    color: "#8ba0b5",
    transparent: true,
    opacity: 0.16,
    roughness: 0.2,
    metalness: 0.3,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  for (const z of [-4, 0, 4]) {
    const glass = box(leftWall, [0.04, 1.9, 3.76], [left, 1.95, z], "#8ba0b5");
    glass.material = glassMaterial;
    for (const y of [1, 2.9])
      surface(leftWall, [0.19, 0.04, 3.9], [left, y, z], "trim");
  }
  const backWall = structure("shell-back-wall");
  // 后墙的 1.3 米门洞，墙体分段而非贴图。
  const doorX = entranceFixture.position[0],
    doorW = entranceSettings.openingWidth,
    doorH = entranceOpening.top;
  const leftSpan = entranceOpening.left - left,
    rightSpan = width / 2 - entranceOpening.right;
  surface(
    backWall,
    [leftSpan, height, roomWallThickness],
    [left + leftSpan / 2, height / 2, back],
    "wall",
  );
  surface(
    backWall,
    [rightSpan, height, roomWallThickness],
    [width / 2 - rightSpan / 2, height / 2, back],
    "wall",
  );
  surface(
    backWall,
    [doorW, height - doorH, roomWallThickness],
    [doorX, doorH + (height - doorH) / 2, back],
    "wall",
  );
  addRoomWallBase(backWall, leftWall);
  // 门洞内只保留过梁上的墙缝，不能让竖向装饰条悬在通行开口中。
  for (let x = left + 0.3; x < width / 2; x += 1.4) {
    const aboveDoor = x > entranceOpening.left && x < entranceOpening.right;
    const bottom = aboveDoor ? doorH : 0.15;
    const top = height - 0.15;
    surface(
      backWall,
      [0.008, top - bottom, 0.008],
      [x, (top + bottom) / 2, back + 0.09],
      "joint",
    );
  }
  text(backWall, "MIRAGE  /  01", [-2.6, 3.38, back + 0.15], 0.25);
  // 两排机柜前方保留通行与送风格栅，地面线只作空间导向。
  const grilles = createFloorGrilles();
  floorGroup.add(grilles);
  for (const { z } of definition.airflow.floorOutlets) {
    for (const x of [-4.6, 4.6])
      box(floorGroup, [0.018, 0.007, 1.15], [x, 0.058, z], "#6c9da9", 0.1);
  }
  const overheadMounts = [
    ...definition.room.fixtures,
    ...definition.room.lights,
  ]
    .filter(
      (fixture) =>
        fixture.kind === "cable-tray" || fixture.kind === "ceiling-light",
    )
    .map((fixture) => [fixture.mountId, structure(fixture.mountId)] as const);
  const fixtures = buildRoomFixtures(
    new Map([
      ["room-01", surroundings],
      [leftWall.name, leftWall],
      [backWall.name, backWall],
      ...overheadMounts,
    ]),
    box,
    glow,
  );
  return {
    occluders,
    fixtures,
    surroundings,
    floorGroup,
    floor,
    supplyFloor,
    grilles,
  };
}
