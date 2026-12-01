import * as THREE from "three";
import {
  campusBuildingEntrance,
  heatService,
  campusParking,
  campusById,
  supportClimate,
  type SupportClimate,
  campusEquipmentAccess,
  loadingVehiclePose,
  campusChildren,
  campusFloorPlan,
  campusFreightLift,
  campusSitePlan,
  type CampusNode,
  type SpacePoint,
} from "../campus-layout.ts";
import { createCampusTrees } from "./campus-trees.ts";
import { createRoomPowerCabinetPreview } from "./room-power-cabinet.ts";
import { createCoolingCabinet } from "./cooling-cabinet.ts";
import { coolingAirUnit } from "../cooling-air-unit.ts";
import {
  campusRefrigerantRun,
  refrigerantLines,
} from "../cooling-rejection.ts";
import { refrigerantPipe } from "./refrigerant-pipe.ts";
import {
  supportPipePair,
  supportRefrigerantRun,
} from "../support-refrigerant.ts";
import { buildParkedCar } from "./campus-car.ts";
import { buildCampusVan } from "./campus-van.ts";
import { floorGrilleRows, floorGrilleSettings } from "../floor-grilles.ts";
import { entranceFixture, entranceOpening } from "../entrance.ts";
import { buildEntrance } from "./entrance.ts";
import { buildEntranceLighting } from "./entrance-lighting.ts";
import { buildCableTray } from "./cable-trays.ts";
import {
  addRoomWallBase,
  createRoomFloorMap,
  roomFloorSurfaceY,
  roomWallThickness,
} from "./room-surfaces.ts";
import roomDefinition from "../../assets/public/scenes/room-01.json" with { type: "json" };

type EquipmentAccess = NonNullable<ReturnType<typeof campusEquipmentAccess>>;
type EquipmentGate = EquipmentAccess["gate"];
type FreightLift = NonNullable<ReturnType<typeof campusFreightLift>>;
type SiteEquipmentAccess = NonNullable<
  NonNullable<ReturnType<typeof campusSitePlan>>["equipmentAccess"]
>;
type LoadingPlan = NonNullable<ReturnType<typeof campusSitePlan>>["loading"];
const equipmentThresholdY = 0.033;
const receivingCeilingMargin = 0.18;

function box(
  parent: THREE.Group,
  size: SpacePoint,
  position: SpacePoint,
  color: string,
  finish?: Pick<
    THREE.MeshStandardMaterialParameters,
    "roughness" | "metalness" | "map"
  >,
) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(...size),
    new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...finish }),
  );
  mesh.position.set(...position);
  parent.add(mesh);
  return mesh;
}

function contactMaterial(rounded = false) {
  const size = 64;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = Math.abs((2 * x + 1) / size - 1);
      const v = Math.abs((2 * y + 1) / size - 1);
      const edge = rounded ? Math.hypot(u, v) : Math.max(u, v);
      pixels[(y * size + x) * 4 + 3] = Math.round(
        (1 - THREE.MathUtils.smoothstep(edge, rounded ? 0.21 : 0.71, 1)) * 255,
      );
    }
  }
  const map = new THREE.DataTexture(pixels, size, size);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    opacity: rounded ? 0.4 : 0.54,
    depthWrite: false,
  });
}

function contactShadow(
  parent: THREE.Group,
  material: THREE.MeshBasicMaterial,
  width: number,
  depth: number,
  position: SpacePoint,
) {
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth),
    material,
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(...position);
  parent.add(shadow);
}

function outline(mesh: THREE.Mesh<THREE.BoxGeometry>, color: string) {
  const lines = new THREE.LineSegments(
    new THREE.EdgesGeometry(mesh.geometry),
    new THREE.LineBasicMaterial({ color }),
  );
  mesh.add(lines);
  return lines;
}

function surfaceTexture(
  shade: (
    u: number,
    v: number,
    grain: number,
  ) => [number, number, number, number],
  width = 128,
  height = 128,
) {
  const pixels = new Uint8Array(width * height * 4);
  let seed = 193;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      pixels.set(
        shade((x + 0.5) / width, (y + 0.5) / height, seed / 2 ** 32),
        (y * width + x) * 4,
      );
    }
  const map = new THREE.DataTexture(pixels, width, height);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

function concreteSurface(u: number, v: number, grain: number) {
  return (
    226 +
    Math.sin(u * 29 + Math.sin(v * 17) * 2) *
      Math.sin(v * 31 + Math.sin(u * 18)) *
      9 +
    (grain - 0.5) * 22
  );
}

function exteriorGlass() {
  return {
    roughness: 0.29,
    metalness: 0.08,
    map: surfaceTexture((u, v) => {
      const sky = THREE.MathUtils.smoothstep(v + 0.105 * u, 0.08, 0.94);
      const horizon =
        1 - THREE.MathUtils.smoothstep(Math.abs(v + 0.09 * u - 0.4), 0, 0.21);
      const light = 134 + sky * 92 + horizon * 13;
      return [light - 13, light - 4, light + 10, 255];
    }),
  };
}

function facadeElevations(
  target: THREE.Group,
  width: number,
  height: number,
  depth: number,
  bands: number,
  sectionEntrance?: ReturnType<typeof campusBuildingEntrance>,
  equipmentGate?: EquipmentGate,
) {
  const metal = { roughness: 0.48, metalness: 0.16 };
  const coatedMetal = {
    roughness: 0.68,
    metalness: 0.06,
    map: surfaceTexture((u, v, grain) => {
      const rain = 2.4 * Math.sin(u * 48 + Math.cos(v * 5)) * v ** 1.6;
      const light = 246 - 12 * (1 - v) ** 7 + rain + (grain - 0.5) * 7;
      return [light, light, light, 255];
    }),
  };
  const glass = exteriorGlass();
  const elevations = [
    { x: 0, z: depth / 2, yaw: 0, span: width, glazing: true },
    { x: width / 2, z: 0, yaw: Math.PI / 2, span: depth, glazing: false },
    { x: 0, z: -depth / 2, yaw: Math.PI, span: width, glazing: false },
    { x: -width / 2, z: 0, yaw: -Math.PI / 2, span: depth, glazing: true },
  ];
  const cladding = ["#b0b0a6", "#aaa99f", "#b0aea1", "#acafa6"];
  const floorHeight = height / bands;
  const sillThickness = 0.043;
  for (const { x, z, yaw, span, glazing } of elevations) {
    if (sectionEntrance !== undefined && x >= 0 && z >= 0) continue;
    const face = new THREE.Group();
    face.position.set(x, 0, z);
    face.rotation.y = yaw;
    target.add(face);

    // 转角的短边收进长边内缘，压顶面连续拼接。
    box(
      face,
      [x === 0 ? span + 0.05 : span - 0.21, 0.365, 0.13],
      [0, height + 0.0275, -0.04],
      "#7b8584",
    );
    box(
      face,
      [x === 0 ? span + 0.17 : span - 0.27, 0.072, 0.22],
      [0, height + 0.246, -0.025],
      "#9daba9",
      metal,
    );
    const bays = Math.ceil(span / 4.2);
    const bayWidth = (span - 0.14) / bays;
    for (let story = 0; story < bands; story++) {
      const bottom = story ? story * floorHeight + 0.07 : 0.635;
      const top = (story + 1) * floorHeight - 0.09;
      const sill = story * floorHeight + floorHeight * 0.65;
      const head = sill + floorHeight * 0.15;
      const courses = glazing
        ? [
            [bottom, sill - sillThickness],
            [head, top],
          ]
        : [[bottom, top]];
      for (let bay = 0; bay < bays; bay++) {
        const center = (bay + 0.5) * bayWidth - (span - 0.14) / 2;
        for (const [base, cap] of courses) {
          const half = (bayWidth - 0.037) / 2;
          const start = center - half;
          const end = center + half;
          const skin = (left: number, right: number, bottom: number) => {
            if (right <= left || cap <= bottom) return;
            box(
              face,
              [right - left, cap - bottom, 0.233],
              [(left + right) / 2, (bottom + cap) / 2, -0.111],
              cladding[(bay + story) % cladding.length],
              coatedMetal,
            );
          };
          if (sectionEntrance && x < 0 && base < 2.62) {
            const [left, right] = [-1, 1].map(
              (side) =>
                sectionEntrance.point[2] + (side * sectionEntrance.width) / 2,
            );
            skin(start, Math.min(end, left), base);
            skin(Math.max(start, right), end, base);
            skin(Math.max(start, left), Math.min(end, right), 2.62);
          } else if (
            equipmentGate &&
            z > 0 &&
            base < equipmentGate.height + equipmentThresholdY
          ) {
            const left = equipmentGate.point[0] - equipmentGate.width / 2 - 0.1;
            const right =
              equipmentGate.point[0] + equipmentGate.width / 2 + 0.1;
            skin(start, Math.min(end, left), base);
            skin(Math.max(start, right), end, base);
            skin(
              Math.max(start, left),
              Math.min(end, right),
              equipmentGate.height + equipmentThresholdY,
            );
          } else skin(start, end, base);
        }
        if (glazing) {
          const windowY = (sill + head) / 2;
          const opening = bayWidth - 0.07;
          box(
            face,
            [opening, head - sill, 0.035],
            [center, windowY, -0.175],
            "#3d484b",
          );
          box(
            face,
            [opening - 0.03, 0.061, 0.128],
            [center, head - 0.0305, -0.081],
            "#788584",
            metal,
          );
          const paneWidth = (opening - 0.14) / 3;
          for (const pane of [-1, 0, 1]) {
            box(
              face,
              [paneWidth - 0.041, head - sill - 0.086, 0.014],
              [center + pane * paneWidth, windowY - 0.014, -0.143],
              (bay + pane) % 3 ? "#5b6d71" : "#62767b",
              glass,
            );
          }
          for (const mullion of [-1.5, -0.5, 0.5, 1.5])
            box(
              face,
              [0.043, head - sill - 0.052, 0.089],
              [center + mullion * paneWidth, windowY - 0.026, -0.113],
              "#647575",
              metal,
            );
        }
      }
      if (glazing)
        box(
          face,
          [span - 0.15, sillThickness, 0.186],
          [0, sill - sillThickness / 2, -0.054],
          "#87918d",
          metal,
        );
      if (story)
        box(
          face,
          [span - 0.17, 0.067, 0.113],
          [0, bottom - 0.062, -0.073],
          "#838b85",
          metal,
        );
    }
  }
}

/** 房间内外的风口沿同一轴线，西墙两处百叶分别接房间送、排风。 */
function serviceGrille(
  parent: THREE.Group,
  x: number,
  y: number,
  z: number,
  side: number,
  width: number,
) {
  const face = new THREE.Group();
  face.position.set(x, y, z);
  if (side < 0) face.rotation.y = Math.PI;
  parent.add(face);
  const frame = box(face, [width, 0.26, 0.08], [0, 0, 0.038], "#747f7f");
  frame.name = "support-vent-terminal";
  box(face, [width - 0.055, 0.211, 0.02], [0, 0, 0.086], "#3f4c50");
  for (let i = -2; i <= 2; i++) {
    const blade = box(
      face,
      [width - 0.07, 0.018, 0.045],
      [0, i * 0.041, 0.101],
      "#a4afab",
    );
    blade.rotation.x = -0.35;
  }
  return face;
}

// 屋面室外机的侧面接口与穿屋面管对共用坐标。
function supportRoofUnits(group: THREE.Group, roof: number, back: number) {
  for (const climate of supportClimate) {
    const room = campusById(climate.roomId)!;
    const x = room.origin[0] + climate.indoorX;
    const z = back + 1.19;
    const width = climate.width + 0.08,
      depth = 0.65,
      height = climate.height + 0.56;
    for (const dx of [-width * 0.32, width * 0.32])
      box(
        group,
        [0.13, 0.145, depth + 0.24],
        [x + dx, roof + 0.0725, z],
        "#747c78",
      );
    const frame = box(
      group,
      [width, height, depth],
      [x, roof + 0.145 + height / 2, z],
      "#a9b3ad",
    );
    frame.name = climate.roomId + "-outdoor-ac";
    const fanZ = z + depth / 2 + 0.014;
    const radius = Math.min(height * 0.39, width * 0.32);
    const grille = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, 0.033, 32),
      new THREE.MeshStandardMaterial({ color: "#404f53", roughness: 0.89 }),
    );
    grille.rotation.x = Math.PI / 2;
    grille.position.set(x - width * 0.14, frame.position.y, fanZ);
    group.add(grille);
    const wire = new THREE.MeshStandardMaterial({
      color: "#909c9a",
      metalness: 0.24,
      roughness: 0.63,
    });
    for (const scale of [0.28, 0.54, 0.78, 1]) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(radius * scale, 0.01, 5, 32),
        wire,
      );
      ring.position.copy(grille.position);
      ring.position.z += 0.024;
      group.add(ring);
    }
    for (const angle of [0, Math.PI / 3, -Math.PI / 3]) {
      const bar = box(
        group,
        [radius * 1.99, 0.014, 0.016],
        [grille.position.x, frame.position.y, fanZ + 0.045],
        "#949e9a",
      );
      bar.rotation.z = angle;
    }
    const riserX = x - climate.width / 2 - 0.35;
    const sleeveZ = z + 0.3;
    box(group, [0.38, 0.085, 0.26], [riserX, roof + 0.042, sleeveZ], "#687574");
    for (const pipe of supportPipePair) {
      const run = supportRefrigerantRun(climate, pipe);
      group.add(
        refrigerantPipe(
          climate.roomId + "-roof-" + pipe.name,
          run.roof,
          pipe.radius,
          pipe.color,
        ),
      );
      const [portX, portY, portZ] = run.roof.at(-1)!;
      box(
        group,
        [0.086, 0.115, 0.11],
        [portX - 0.022, portY, portZ],
        "#8f9182",
      );
    }
  }
}

function supportFacadeVents(group: THREE.Group, back: number) {
  for (const climate of supportClimate) {
    const room = campusById(climate.roomId)!;
    const level = campusById(room.parent!)!.origin[1];
    for (const { x, kind } of climate.vents)
      serviceGrille(
        group,
        room.origin[0] + x,
        level + 2.51,
        back - 0.025,
        -1,
        0.65,
      ).name = climate.roomId + "-outside-" + kind;
  }
}

function supportFloorPipework(
  parent: THREE.Group,
  area: CampusNode,
  scope: CampusNode,
  partOfBuilding: boolean,
) {
  const plan = new THREE.Group();
  plan.position.fromArray(area.origin).negate();
  parent.add(plan);
  const upstairs = scope.origin[1] > 0;
  for (const climate of supportClimate) {
    const room = campusById(climate.roomId)!;
    const first = campusById(room.parent!)!;
    if (scope.origin[1] < first.origin[1]) continue;
    for (const pipe of supportPipePair) {
      const run = supportRefrigerantRun(climate, pipe);
      const route = (upstairs ? run.upper : run.lower).map(
        ([x, y, z]): SpacePoint => [x, y - scope.origin[1], z],
      );
      // 独立楼层在横管上方截断立管；半剖保持层间接续，分层时各段随楼板移开。
      if (!partOfBuilding) {
        const end = route.findIndex(([, y]) => y > 3.55);
        if (end > 0)
          route.splice(end, route.length, [route[end][0], 3.55, route[end][2]]);
      }
      plan.add(
        refrigerantPipe(
          climate.roomId + "-floor-" + pipe.name,
          route,
          pipe.radius,
          pipe.color,
        ),
      );
    }
    const { riser } = supportRefrigerantRun(climate, supportPipePair[0]);
    const centerX = riser.x - supportPipePair[0].offset;
    // 二层在立管背后保留壁托。首层短臂装在室内机旁完整的后墙上。
    const wallRoom = area;
    const wall = wallRoom.origin[2] - wallRoom.size[2] / 2 + 0.095;
    const edgeZ = upstairs ? riser.z + 0.06 : wall + 0.36;
    const mounts =
      upstairs && scope.id !== first.id
        ? [0.85, 2.62]
        : [upstairs ? 2.62 : 2.17];
    for (const mountY of mounts) {
      box(plan, [0.36, 0.045, 0.056], [centerX, mountY, edgeZ], "#7d8986");
      for (const dx of [-0.165, 0.165]) {
        box(
          plan,
          [0.036, 0.05, edgeZ - wall],
          [centerX + dx, mountY, (wall + edgeZ) / 2],
          "#7d8986",
        );
        box(
          plan,
          [0.07, 0.1, 0.022],
          [centerX + dx, mountY, wall + 0.009],
          "#88938d",
        );
      }
    }
  }
}

function supportIndoorServices(
  group: THREE.Group,
  room: CampusNode,
  climate: SupportClimate,
  buildingBack: number,
) {
  const z = -room.size[2] / 2;
  const wallFace = z + 0.095;
  const y = 2.27;
  const { indoorX: x, width, height } = climate;
  const depth = height * 0.5 + 0.12;
  const shell = box(
    group,
    [width, height, depth],
    [x, y, wallFace + depth / 2],
    "#c1c7bc",
  );
  shell.name = climate.roomId + "-indoor-ac";
  const face = wallFace + depth;
  box(
    group,
    [width - 0.12, 0.062, 0.025],
    [x, y - height / 2 + 0.062, face + 0.003],
    "#415459",
  );
  box(
    group,
    [width - 0.15, 0.018, 0.043],
    [x, y - height / 2 + 0.05, face + 0.021],
    "#a4b1ab",
  );
  box(
    group,
    [0.09, 0.035, 0.015],
    [x + width * 0.32, y + 0.035, face + 0.008],
    "#53676b",
  );
  // 冷凝水从房间边墙引下。
  const drainX = x + width / 2 + 0.115;
  box(
    group,
    [0.19, 0.057, 0.06],
    [drainX - 0.07, y - height / 2 + 0.03, wallFace + 0.088],
    "#a9b2ab",
  );
  box(
    group,
    [0.052, y - height / 2 + 0.03, 0.06],
    [drainX, (y - height / 2 + 0.03) / 2, wallFace + 0.088],
    "#a9b2ab",
  );
  for (const { x: ventX, kind } of climate.vents) {
    const outsideZ = buildingBack - room.origin[2];
    box(
      group,
      [0.47, 0.19, z - outsideZ],
      [ventX, 2.51, (z + outsideZ) / 2],
      "#8c999b",
    ).name = "support-vent-duct";
    const fan = box(
      group,
      [0.54, 0.3, 0.64],
      [ventX, 2.51, z - 0.57],
      "#77898a",
    );
    fan.name = climate.roomId + "-inline-" + kind;
    for (const end of [-1, 1])
      box(
        group,
        [0.56, 0.31, 0.032],
        [ventX, 2.51, z - 0.57 + end * 0.3],
        "#939d9b",
      );
    serviceGrille(group, ventX, 2.51, wallFace, 1, 0.65).name =
      climate.roomId + "-inside-" + kind;
  }
  return shell;
}

function facade(
  target: THREE.Group,
  width: number,
  height: number,
  depth: number,
  bands: number,
  access?: EquipmentAccess,
) {
  const equipmentGate = access?.gate;
  const metal = { roughness: 0.48, metalness: 0.16 };
  const foundation = {
    roughness: 0.94,
    map: surfaceTexture((u, v, grain) => {
      const light = concreteSurface(u, v, grain) - 35 * (1 - v) ** 4;
      return [light, light, light, 255];
    }),
  };
  const roofing = {
    roughness: 0.94,
    map: surfaceTexture(
      (u, v, grain) => {
        const sheet = u * 12 + 0.3;
        const lap = sheet % 1;
        const crossLap = (v * 4.7 + (Math.floor(sheet) % 2) * 0.46) % 1;
        const seam = 1 - THREE.MathUtils.smoothstep(lap, 0.015, 0.049);
        const endSeam = 1 - THREE.MathUtils.smoothstep(crossLap, 0.008, 0.024);
        const edge = Math.min(u, 1 - u, v, 1 - v);
        const perimeter = 1 - THREE.MathUtils.smoothstep(edge, 0.012, 0.038);
        const weathering =
          8 * Math.sin(u * 19 + v * 14) * Math.cos(v * 12 - u * 7);
        const light =
          235 -
          seam * 20 -
          endSeam * 14 -
          perimeter * 17 +
          weathering +
          (grain - 0.5) * 14;
        return [light, light, light, 255];
      },
      512,
      384,
    ),
  };
  // 设备门后的开口扩成共用收货区，楼内通道延伸到两房之间。
  const lowerShell = (
    span: number,
    depth: number,
    base: number,
    top: number,
    color: string,
    finish?: typeof foundation,
  ) => {
    const openingTop = equipmentGate
      ? Math.min(
          top,
          equipmentGate.height + equipmentThresholdY + receivingCeilingMargin,
        )
      : base;
    if (top > openingTop)
      box(
        target,
        [span, top - openingTop, depth],
        [0, (top + openingTop) / 2, 0],
        color,
        finish,
      );
    if (!access || openingTop <= base) return;
    const h = openingTop - base;
    const y = (openingTop + base) / 2;
    const reveal = top < 1 ? 0.18 : 0.12;
    const [x] = access.gate.point;
    const half = access.gate.width / 2 + reveal;
    const back = access.staging.center[1] - access.staging.depth / 2 - reveal;
    const near = access.staging.center[1] + access.staging.depth / 2 + reveal;
    const right =
      access.distribution.x + access.distribution.width / 2 + reveal;
    const block = (left: number, right: number, from: number, to: number) =>
      box(
        target,
        [right - left, h, to - from],
        [(left + right) / 2, y, (from + to) / 2],
        color,
        finish,
      );
    block(-span / 2, span / 2, -depth / 2, back);
    block(-span / 2, x - half, back, depth / 2);
    block(x + half, span / 2, near, depth / 2);
    block(right, span / 2, back, near);
  };
  lowerShell(width - 0.42, depth - 0.42, 0, height - 0.32, "#4d5d66");
  box(
    target,
    [width - 0.22, 0.18, depth - 0.22],
    [0, height - 0.325, 0],
    "#61737d",
  );
  const roofLevel = height - 0.145;
  supportRoofUnits(target, roofLevel, -depth / 2);
  supportFacadeVents(target, -depth / 2);
  box(
    target,
    [width - 0.18, 0.1, depth - 0.18],
    [0, roofLevel - 0.05, 0],
    "#5b6060",
    roofing,
  );
  for (const [index, x] of [-9, 3, 9].entries()) {
    const z = -4;
    const top = roofLevel + 0.66 + (index === 1 ? 0.13 : 0);
    box(target, [4.64, 0.037, 2.48], [x, roofLevel + 0.012, z], "#424a48");
    box(target, [4.37, 0.142, 2.26], [x, roofLevel + 0.083, z], "#747972");
    const bodyBottom = roofLevel + 0.154;
    box(
      target,
      [4.19, top - bodyBottom, 2.08],
      [x, (bodyBottom + top) / 2, z],
      "#798581",
    );
    box(target, [4.29, 0.06, 2.18], [x, top + 0.03, z], "#929c96", metal);
    for (const side of [-1, 1]) {
      box(
        target,
        [1.54, 0.29, 0.035],
        [x - 0.79, (top + bodyBottom) / 2, z + side * 1.051],
        "#394748",
      );
      box(
        target,
        [1.42, 0.31, 0.027],
        [x + 0.88, (top + bodyBottom) / 2, z + side * 1.052],
        "#646f6c",
        metal,
      );
      for (let louver = -2; louver <= 2; louver++)
        box(
          target,
          [1.42, 0.02, 0.027],
          [x - 0.79, (top + bodyBottom) / 2 + louver * 0.045, z + side * 1.073],
          "#89948b",
        );
    }
  }
  lowerShell(width + 0.106, depth + 0.106, 0, 0.57, "#a39c8d", foundation);
  lowerShell(width + 0.11, depth + 0.11, 0.5705, 0.6135, "#616764");
  const wallMargin = {
    roughness: 0.98,
    map: surfaceTexture((u, v, grain) => {
      const light = 221 + (grain - 0.5) * 39 + 4 * Math.sin(u * 22 - v * 18);
      return [light, light, light, 255];
    }),
  };
  wallMargin.map.wrapS = wallMargin.map.wrapT = THREE.RepeatWrapping;
  for (const side of [-1, 1])
    siteSurface(
      target,
      { center: [0, side * (depth / 2 + 0.22)], width, depth: 0.52 },
      "#777568",
      -0.022,
      wallMargin,
    );
  siteSurface(
    target,
    { center: [width / 2 + 0.24, 0], width: 0.48, depth: depth + 0.96 },
    "#777568",
    -0.022,
    wallMargin,
  );
  facadeElevations(
    target,
    width,
    height,
    depth,
    bands,
    undefined,
    equipmentGate,
  );
  for (const x of [-width / 2 + 0.055, width / 2 - 0.055])
    for (const z of [-depth / 2 + 0.055, depth / 2 - 0.055])
      box(
        target,
        [0.14, height - 0.72, 0.14],
        [x, (height + 0.54) / 2, z],
        "#939f9f",
        metal,
      );
}

type CampusLabelObstacle =
  THREE.Mesh | { frame: THREE.Group; bounds: THREE.Box3 };

function buildingEntrance(
  building: THREE.Group,
  { point, width }: { point: SpacePoint; width: number },
  facadeSpan: number,
  roadDistance: number,
  labelObstacles: CampusLabelObstacle[],
) {
  const portal = new THREE.Group();
  portal.position.set(...point);
  portal.rotation.y = -Math.PI / 2;
  building.add(portal);
  const metal = { roughness: 0.47, metalness: 0.21 };
  const doorHeight = 2.62;
  const frameWidth = width + 0.42;
  const canopyWidth = frameWidth + 0.55;
  const canopyDepth = roadDistance * 0.82;
  const canopyDeck = canopyDepth - 0.043;
  const glass = exteriorGlass();
  labelObstacles.push(
    box(
      portal,
      [width + 0.16, doorHeight + 0.16, 0.11],
      [0, (doorHeight + 0.16) / 2, 0.045],
      "#273a43",
    ),
    box(
      portal,
      [canopyWidth, 0.16, canopyDeck],
      [0, doorHeight + 0.23, canopyDeck / 2],
      "#586a72",
      metal,
    ),
  );
  labelObstacles.push(
    box(
      portal,
      [canopyWidth + 0.04, 0.062, 0.075],
      [0, doorHeight + 0.303, canopyDepth - 0.0375],
      "#a8b7bb",
      metal,
    ),
  );
  box(
    portal,
    [frameWidth - 0.18, 0.03, canopyDepth * 0.74],
    [0, doorHeight + 0.136, canopyDepth * 0.46],
    "#758b91",
  );
  for (const side of [-1, 1]) {
    const leafX = side * width * 0.25;
    const leafWidth = width / 2 - 0.053;
    const head = doorHeight - 0.105;
    const kick = 0.6;
    box(
      portal,
      [0.16, doorHeight, 0.15],
      [side * (width / 2 + 0.082), doorHeight / 2, 0.114],
      "#98a9ac",
      metal,
    );
    box(
      portal,
      [leafWidth, doorHeight - 0.105, 0.055],
      [leafX, doorHeight / 2 + 0.0275, 0.131],
      "#475a60",
      metal,
    );
    box(
      portal,
      [leafWidth - 0.119, head - kick, 0.014],
      [leafX, (head + kick) / 2, 0.164],
      "#667d82",
      glass,
    );
    box(
      portal,
      [leafWidth - 0.072, 0.46, 0.018],
      [leafX, 0.342, 0.164],
      "#627272",
      metal,
    );
    for (const offset of [-0.178, 0.178])
      box(
        portal,
        [0.041, 0.042, 0.056],
        [side * 0.125, 1.16 + offset, 0.18],
        "#889795",
        metal,
      );
    box(
      portal,
      [0.028, 0.42, 0.032],
      [side * 0.125, 1.16, 0.215],
      "#a8b6b0",
      metal,
    );
    box(
      portal,
      [0.052, 0.073, canopyDeck - 0.08],
      [
        side * (canopyWidth / 2 - 0.028),
        doorHeight + 0.148,
        0.037 + (canopyDeck - 0.08) / 2,
      ],
      "#687773",
      metal,
    );
  }
  box(
    portal,
    [0.052, doorHeight, 0.055],
    [0, doorHeight / 2, 0.133],
    "#6e8080",
  );
  labelObstacles.push(
    box(
      portal,
      [frameWidth, 0.085, 0.15],
      [0, doorHeight + 0.085 / 2, 0.114],
      "#98a9ac",
      metal,
    ),
  );

  const concrete = {
    roughness: 0.92,
    map: surfaceTexture((u, v, grain) => {
      const light = concreteSurface(u, v, grain);
      return [light, light, light, 255];
    }),
  };
  const roadJoint = 0.022;
  const slope = 0.046 / roadDistance;
  const pavingHeight = (z: number) => 0.002 + (roadDistance - z) * slope;
  const slab = (
    x: number,
    span: number,
    start: number,
    end: number,
    color: string,
    lift = 0,
  ) => {
    const center = (start + end) / 2;
    const thickness = 0.089;
    const paving = box(
      portal,
      [span, thickness, end - start],
      [x, pavingHeight(center) + lift - thickness / 2, center],
      color,
      concrete,
    );
    const vertices = paving.geometry.getAttribute("position");
    for (let i = 0; i < vertices.count; i++)
      vertices.setY(i, vertices.getY(i) - vertices.getZ(i) * slope);
    paving.geometry.computeVertexNormals();
    return paving;
  };

  // 门槛和两侧铺地采用同一坡面，在道路边留出接缝。
  const edging = 0.38;
  const pavingEdge = width / 2 + edging;
  const edgeDepth = 0.12;
  const pavingEnd = roadDistance - roadJoint;
  const curbBack = pavingEnd - edgeDepth;
  // 慢坡在入口处平接，旁侧路缘的外角向车道收斜。
  const curbSection = new THREE.Shape()
    .moveTo(curbBack, -0.064)
    .lineTo(pavingEnd, -0.064)
    .lineTo(pavingEnd, pavingHeight(pavingEnd) + 0.01)
    .lineTo(pavingEnd - 0.026, pavingHeight(curbBack) + 0.035)
    .lineTo(curbBack, pavingHeight(curbBack) + 0.035)
    .closePath();
  const curbMaterial = new THREE.MeshStandardMaterial({
    color: "#929286",
    roughness: 0.91,
  });
  for (const [start, end] of [
    [-facadeSpan / 2 - point[2], -pavingEdge],
    [pavingEdge, facadeSpan / 2 - point[2]],
  ]) {
    const span = end - start;
    if (span <= 0) continue;
    const slabs = Math.ceil(span / 2.8);
    const pitch = span / slabs;
    for (let i = 0; i < slabs; i++) {
      const sectionEnd = start + (i + 1) * pitch;
      slab(
        start + (i + 0.5) * pitch,
        pitch - Math.min(0.024, pitch * 0.06),
        0,
        curbBack,
        i % 3 ? "#898779" : "#8c897b",
      );
      const curb = new THREE.Mesh(
        new THREE.ExtrudeGeometry(curbSection, {
          depth: pitch - 0.014,
          bevelEnabled: false,
        }),
        curbMaterial,
      );
      curb.position.x = sectionEnd - 0.007;
      curb.rotation.y = -Math.PI / 2;
      portal.add(curb);
    }
  }
  slab(-point[2], facadeSpan, pavingEnd, roadDistance, "#4b504e");
  const access = slab(0, width, 0, pavingEnd, "#aaa797");
  // 控制缝留在同一铺面材质上，远景不靠叠放薄面表达。
  access.material.map = surfaceTexture((u, v, grain) => {
    const across = Math.min(Math.abs(u - 1 / 3), Math.abs(u - 2 / 3));
    const along = Math.abs(v - 0.43);
    const joint =
      1 - THREE.MathUtils.smoothstep(Math.min(across, along), 0.003, 0.009);
    const light = concreteSurface(u, v, grain) - joint * 44;
    return [light, light, light, 255];
  });
  labelObstacles.push(access);
  const postGeometry = new THREE.CylinderGeometry(0.059, 0.063, 0.9, 16);
  const postFinish = new THREE.MeshStandardMaterial({
    color: "#687876",
    roughness: 0.54,
    metalness: 0.3,
  });
  const postCollar = new THREE.CylinderGeometry(0.061, 0.061, 0.09, 16);
  const collarFinish = new THREE.MeshStandardMaterial({
    color: "#b0a27b",
    roughness: 0.77,
  });
  for (const side of [-1, 1]) {
    const x = (side * (width + edging)) / 2;
    const curb = slab(x, edging, 0, pavingEnd, "#aba798", 0.007);
    const z = roadDistance * 0.64;
    const base = pavingHeight(z) + 0.006;
    const post = new THREE.Mesh(postGeometry, postFinish);
    post.name = "campus-entrance-bollard";
    post.position.set(x, base + 0.45, z);
    const collar = new THREE.Mesh(postCollar, collarFinish);
    collar.position.set(x, base + 0.74, z);
    portal.add(post, collar);
    labelObstacles.push(curb, post);
  }
  slab(0, width, 0, 0.175, "#96988b", 0.009);

  const angle = Math.atan(slope);
  const shadeDepth = Math.min(roadDistance, 0.73);
  const wallShade = new THREE.Mesh(
    new THREE.PlaneGeometry(facadeSpan - 0.04, shadeDepth / Math.cos(angle)),
    new THREE.MeshBasicMaterial({
      map: surfaceTexture((_u, v) => [43, 38, 34, v ** 2.45 * 255]),
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    }),
  );
  wallShade.rotation.x = -Math.PI / 2 + angle;
  wallShade.position.set(
    -point[2],
    pavingHeight(shadeDepth / 2) + 0.015,
    shadeDepth / 2,
  );
  portal.add(wallShade);
  return access;
}

function siteSurface(
  plan: THREE.Group,
  {
    center,
    width,
    depth,
  }: {
    center: readonly [number, number];
    width: number;
    depth: number;
  },
  color: string,
  y = -0.013,
  finish?: Pick<THREE.MeshStandardMaterialParameters, "roughness" | "map">,
  thickness = 0.026,
) {
  const surface = box(
    plan,
    [width, thickness, depth],
    [center[0], y, center[1]],
    color,
    finish,
  );
  if (finish?.map) surfaceUV(surface, width, depth);
  return surface;
}

function surfaceUV(mesh: THREE.Mesh, width: number, depth: number) {
  const uv = mesh.geometry.getAttribute("uv");
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, (uv.getX(i) * width) / 8, (uv.getY(i) * depth) / 8);
}

function pavementPaint(
  parent: THREE.Group,
  center: SpacePoint,
  width: number,
  depth: number,
  material: THREE.MeshStandardMaterial,
) {
  const mark = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), material);
  mark.rotation.x = -Math.PI / 2;
  mark.position.set(...center);
  parent.add(mark);
  return mark;
}

function equipmentDoor(
  parent: THREE.Group,
  gate: EquipmentGate,
  section = false,
) {
  const portal = new THREE.Group();
  portal.name = "equipment-entrance";
  portal.position.set(...gate.point);
  portal.position.y = equipmentThresholdY;
  parent.add(portal);
  const metal = { roughness: 0.53, metalness: 0.23 };
  for (const side of [-1, 1]) {
    const x = side * (gate.width / 2 + 0.065);
    box(
      portal,
      [0.13, gate.height, 0.26],
      [x, gate.height / 2, 0],
      "#4a5559",
      metal,
    ).name = "equipment-entrance-jamb";
    for (const y of [0.27, 0.47, 0.67])
      box(portal, [0.13, 0.1, 0.01], [x, y, 0.133], "#ad8a4e");
  }
  box(
    portal,
    [gate.width + 0.26, 0.32, 0.3],
    [0, gate.height + 0.16, 0],
    "#4f626b",
    metal,
  ).name = "equipment-entrance-head";
  floorPlaque(
    portal,
    "equipment-entrance-sign",
    "设备入口",
    [0, gate.height + 0.59, 0.08],
    [2.05, 0.32],
    "wall",
  );
  if (section) return portal;
  const shutter = new THREE.Group();
  shutter.name = "equipment-entrance-shutter";
  portal.add(shutter);
  const curtain = gate.height - gate.displayClearance;
  const shutterFinish = surfaceTexture(
    (_u, v, grain) => {
      const seam = (v * (curtain / 0.13)) % 1;
      const ridge = 1 - THREE.MathUtils.smoothstep(0.04, 0.18, seam);
      const tone = 237 - 62 * ridge + 2 * grain;
      return [tone, tone, tone, 255];
    },
    64,
    640,
  );
  box(
    shutter,
    [gate.width - 0.014, curtain - 0.027, 0.066],
    [0, gate.displayClearance + (curtain + 0.027) / 2, 0.026],
    "#637178",
    { ...metal, map: shutterFinish },
  ).name = "equipment-shutter-panel";
  box(
    shutter,
    [gate.width - 0.016, 0.055, 0.076],
    [0, gate.displayClearance + 0.0275, 0.027],
    "#3f5058",
    metal,
  );
  for (const y of [0.07, 0.16, 0.25])
    box(
      portal,
      [gate.width, 0.018, 0.021],
      [0, gate.height + y, 0.155],
      "#66777b",
    );
  box(
    portal,
    [gate.width + 0.84, 0.12, 1.14],
    [0, gate.height + 0.42, 0.47],
    "#647577",
    metal,
  ).name = "equipment-entrance-canopy";
  return portal;
}

function receivingInterior(parent: THREE.Group, access: EquipmentAccess) {
  const [x, , entry] = access.gate.point;
  const { staging, distribution } = access;
  const half = access.gate.width / 2;
  const h = access.gate.height + receivingCeilingMargin;
  const front = entry - 0.13;
  const near = staging.center[1] + staging.depth / 2;
  const back = staging.center[1] - staging.depth / 2;
  const left = x - half;
  const right = distribution.x + distribution.width / 2;
  const y = equipmentThresholdY + h / 2;
  const lining = "#899491";
  const longWall = (edge: number, from: number, to: number) =>
    box(parent, [0.15, h, to - from], [edge, y, (from + to) / 2], lining);
  longWall(left - 0.075, back, front).name = "equipment-entrance-reveal";
  longWall(x + half + 0.075, near, front).name = "equipment-entrance-reveal";
  longWall(right + 0.075, back, near);
  box(
    parent,
    [right - x - half, h, 0.15],
    [(right + x + half) / 2, y, near + 0.075],
    lining,
  );
  // 从外面只能看见公共通道的起步，转去楼层可看完整平面。
  const exitLeft = distribution.x - distribution.width / 2;
  box(
    parent,
    [exitLeft - left, h, 0.15],
    [(left + exitLeft) / 2, y, back - 0.075],
    lining,
  );
  box(
    parent,
    [right - exitLeft, h, 0.12],
    [distribution.x, y, back - 0.13],
    "#637071",
  );
  for (const [lightX, lightZ] of [
    [x, entry - 1.35],
    [x + 0.4, staging.center[1]],
    [staging.center[0], staging.center[1]],
    [distribution.x, staging.center[1]],
  ]) {
    const lamp = box(
      parent,
      [1.18, 0.045, 0.16],
      [lightX, equipmentThresholdY + h - 0.05, lightZ],
      "#e2e5d9",
    );
    lamp.material.emissive.set("#afa788");
    lamp.material.emissiveIntensity = 0.55;
    const light = new THREE.PointLight("#f1e6d0", 14, 5.7);
    light.position.set(lightX, equipmentThresholdY + h - 0.14, lightZ);
    parent.add(light);
  }
}

function equipmentApron(
  building: THREE.Group,
  { gate, apron }: SiteEquipmentAccess,
  paving: NonNullable<Parameters<typeof siteSurface>[4]>,
) {
  const [x, , edge] = gate.point;
  const surface = siteSurface(
    building,
    {
      center: [x, edge + apron.width / 2],
      width: apron.depth,
      depth: apron.width,
    },
    "#85857a",
    equipmentThresholdY - 0.065,
    paving,
    0.13,
  );
  surface.name = "equipment-entrance-apron";
  const rise = (distance: number) =>
    THREE.MathUtils.lerp(
      equipmentThresholdY,
      yardLevel,
      distance / apron.width,
    );
  const vertices = surface.geometry.getAttribute("position");
  for (let i = 0; i < vertices.count; i++) {
    const distance = vertices.getZ(i) + surface.position.z - edge;
    vertices.setY(i, vertices.getY(i) + rise(distance) - equipmentThresholdY);
  }
  surface.geometry.computeVertexNormals();
  return surface;
}

function siteLandscape(plan: THREE.Group) {
  const bark = surfaceTexture(
    (u, v, grain) => {
      const ridges =
        Math.sin(u * 22 * Math.PI + 0.8 * Math.sin(v * 7 + u * 4 * Math.PI)) *
          12 +
        Math.sin(u * 42 * Math.PI - v * 1.9) * 6;
      const light = 224 + ridges + (grain - 0.5) * 12;
      return [light, light, light, 255];
    },
    64,
    128,
  );
  const trees = createCampusTrees(bark);
  plan.add(trees);
  const roots = trees.children.map(({ position }) => [position.x, position.z]);
  const covers = [
    { x: -25.8, z: -3.4, width: 9.3, depth: 31, aroundTrees: true },
    { x: 25.9, z: -13.2, width: 10.8, depth: 14.9, aroundTrees: false },
    { x: 0, z: 21.44, width: 63.4, depth: 2.82, aroundTrees: false },
  ];
  const samples = (meters: number) => 2 ** Math.ceil(Math.log2(meters * 8));
  for (const { x, z, width, depth, aroundTrees } of covers) {
    const map = surfaceTexture(
      (u, v, grain) => {
        const px = x + (u - 0.5) * width;
        const pz = z + (0.5 - v) * depth;
        const patches =
          Math.sin(px * 0.76 + 1.7 * Math.sin(pz * 0.45)) *
          Math.sin(pz * 0.91 + Math.cos(px * 0.53));
        const grainPattern =
          Math.sin(px * 8.8 + pz * 6.4) * Math.sin(pz * 7.2 - px * 5.1);
        const groundVariation =
          patches * 6 + grainPattern * 3 + (grain - 0.5) * 20;
        const border = Math.min(
          u * width,
          (1 - u) * width,
          v * depth,
          (1 - v) * depth,
        );
        const edge = THREE.MathUtils.smoothstep(
          border + patches * 0.13,
          0.04,
          aroundTrees ? 0.73 : 0.48,
        );
        let mulch = 0;
        if (aroundTrees) {
          const rootDistance = Math.min(
            ...roots.map(([rx, rz]) => Math.hypot(px - rx, pz - rz)),
          );
          mulch =
            1 -
            THREE.MathUtils.smoothstep(
              rootDistance + patches * 0.13,
              0.34,
              0.85,
            );
        }
        return [
          79 + mulch * 19 + groundVariation,
          92 - mulch * 10 + groundVariation,
          63 + mulch * 2 + groundVariation,
          edge * 255,
        ];
      },
      samples(width),
      samples(depth),
    );
    const verge = new THREE.Mesh(
      new THREE.PlaneGeometry(width, depth),
      new THREE.MeshStandardMaterial({
        map,
        roughness: 1,
        transparent: true,
        depthWrite: false,
      }),
    );
    verge.rotation.x = -Math.PI / 2;
    verge.position.set(x, -0.031, z);
    verge.receiveShadow = true;
    plan.add(verge);
  }

  const rootsShadow = contactMaterial(true);
  for (const tree of trees.children) {
    contactShadow(plan, rootsShadow, 1.55, 1.25, [
      tree.position.x + 0.17,
      -0.025,
      tree.position.z + 0.14,
    ]);
  }
}

function serviceCurb(
  plan: THREE.Group,
  roadEdge: number,
  side: number,
  start: number,
  end: number,
  material: THREE.MeshStandardMaterial,
) {
  const section = new THREE.Shape()
    .moveTo(0, -0.065)
    .lineTo(0.154, -0.065)
    .lineTo(0.154, 0.091)
    .lineTo(0.035, 0.091)
    .lineTo(0, 0.061)
    .closePath();
  const taper = Math.min(0.84, (end - start) / 3);
  const fullStart = start + taper;
  const fullEnd = end - taper;
  const blocks = Math.ceil((fullEnd - fullStart) / 2.4);
  const edges = [
    start,
    ...Array.from({ length: blocks + 1 }, (_, i) =>
      THREE.MathUtils.lerp(fullStart, fullEnd, i / blocks),
    ),
    end,
  ];
  const height = (z: number) =>
    THREE.MathUtils.lerp(0.42, 1, Math.min(z - start, end - z, taper) / taper);
  for (let i = 1; i < edges.length; i++) {
    const gap = Math.min(0.012, (edges[i] - edges[i - 1]) * 0.1);
    const from = edges[i - 1] + gap / 2;
    const to = edges[i] - gap / 2;
    const geometry = new THREE.ExtrudeGeometry(section, {
      depth: to - from,
      bevelEnabled: false,
    });
    const vertices = geometry.getAttribute("position");
    for (let j = 0; j < vertices.count; j++)
      vertices.setY(
        j,
        -0.065 + (vertices.getY(j) + 0.065) * height(from + vertices.getZ(j)),
      );
    geometry.computeVertexNormals();
    const curb = new THREE.Mesh(geometry, material);
    curb.name = "campus-service-curb";
    curb.scale.x = side;
    curb.position.set(roadEdge + side * 0.007, 0, from);
    plan.add(curb);
  }
}

function siteRoads(
  plan: THREE.Group,
  {
    mainRoad,
    serviceRoad,
    zones,
  }: NonNullable<ReturnType<typeof campusSitePlan>>,
) {
  // 两段道路共享连续的沥青面，交界处没有重叠的边面或独立纹理。
  const mainWest = mainRoad.center[0] - mainRoad.width / 2;
  const mainEast = mainRoad.center[0] + mainRoad.width / 2;
  const mainNorth = mainRoad.center[1] - mainRoad.depth / 2;
  const mainSouth = mainRoad.center[1] + mainRoad.depth / 2;
  const serviceWest = serviceRoad.center[0] - serviceRoad.width / 2;
  const serviceEast = serviceRoad.center[0] + serviceRoad.width / 2;
  const serviceNorth = serviceRoad.center[1] - serviceRoad.depth / 2;
  const asphalt = surfaceTexture(
    (u, v, grain) => {
      const x = THREE.MathUtils.lerp(mainWest, mainEast, u);
      const z = THREE.MathUtils.lerp(mainSouth, serviceNorth, v);
      const serviceX = x - serviceRoad.center[0];
      const alongMain = z - mainRoad.center[1];
      const mainLane = Math.abs(Math.abs(alongMain) - 1.44);
      const serviceLane = Math.abs(Math.abs(serviceX) - 1.24);
      const mainWear =
        (1 -
          THREE.MathUtils.smoothstep(Math.abs(mainLane - 0.67), 0.12, 0.36)) *
        THREE.MathUtils.smoothstep(Math.abs(serviceX), 2.5, 5.4) *
        THREE.MathUtils.smoothstep(z, mainNorth, mainNorth + 0.55);
      const serviceWear =
        (1 -
          THREE.MathUtils.smoothstep(
            Math.abs(serviceLane - 0.61),
            0.12,
            0.34,
          )) *
        THREE.MathUtils.smoothstep(mainNorth - z, 0, 2.7);
      const aggregate =
        Math.sin(x * 5.2 + Math.cos(z * 3.5) * 1.6) *
        Math.sin(z * 6.1 - x * 2.3);
      const variation =
        4 * Math.sin(x * 0.48 + z * 0.58) * Math.cos(z * 0.71 - x * 0.14);
      const light =
        213 +
        (grain - 0.5) * 23 +
        aggregate * 3 +
        variation -
        mainWear * 7 -
        serviceWear * 6;
      return [light + 1, light, light - 1, 255];
    },
    1024,
    768,
  );
  const asphaltOutline = new THREE.Shape()
    .moveTo(mainWest, -mainSouth)
    .lineTo(mainEast, -mainSouth)
    .lineTo(mainEast, -mainNorth)
    .lineTo(serviceEast, -mainNorth)
    .lineTo(serviceEast, -serviceNorth)
    .lineTo(serviceWest, -serviceNorth)
    .lineTo(serviceWest, -mainNorth)
    .lineTo(mainWest, -mainNorth)
    .closePath();
  const roadbed = new THREE.ExtrudeGeometry(asphaltOutline, {
    depth: 0.06,
    bevelEnabled: false,
  });
  const position = roadbed.getAttribute("position");
  const uv = roadbed.getAttribute("uv");
  for (let i = 0; i < uv.count; i++)
    uv.setXY(
      i,
      (position.getX(i) - mainWest) / mainRoad.width,
      (position.getY(i) + mainSouth) / (mainSouth - serviceNorth),
    );
  const road = new THREE.Mesh(
    roadbed,
    new THREE.MeshStandardMaterial({
      color: "#555658",
      map: asphalt,
      roughness: 0.98,
    }),
  );
  road.rotation.x = -Math.PI / 2;
  road.position.y = -0.06;
  plan.add(road);
  siteSurface(
    plan,
    {
      center: [mainRoad.center[0], mainSouth + 0.109],
      width: mainRoad.width - 0.05,
      depth: 0.21,
    },
    "#777b70",
    -0.037,
    undefined,
    0.064,
  );
  const junctionHalf = serviceRoad.width / 2 + 0.62;
  const marking = new THREE.MeshStandardMaterial({
    color: "#aba994",
    roughness: 0.98,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
  for (let x = -29.5; x <= 30; x += 4) {
    if (Math.abs(x - serviceRoad.center[0]) <= junctionHalf) continue;
    pavementPaint(plan, [x, 0.0008, mainRoad.center[1]], 1.7, 0.075, marking);
  }
  const roadEnd = serviceRoad.center[1] + serviceRoad.depth / 2;
  for (let z = -15; z < roadEnd - 2.4; z += 4)
    pavementPaint(
      plan,
      [serviceRoad.center[0], 0.0008, z],
      0.075,
      1.7,
      marking,
    );
  // 停车区南端沿路外侧走到横道，再沿 A 栋南立面的既有铺装到人员入口。
  const crossZ = roadEnd - 0.96;
  const walkWidth = 1.46;
  const crossNorth = crossZ - walkWidth / 2;
  const parking = campusById("outdoor-parking")!;
  const parkingEnd = parking.origin[2] + parking.size[2] / 2;
  const walkX = parking.origin[0] - parking.size[0] / 2 + walkWidth / 2;
  const building = campusById("building-a")!;
  const facadeEnd = building.origin[0] + building.size[2] / 2;
  const walk = (x: number, z: number, width: number, depth: number) =>
    siteSurface(
      plan,
      { center: [x, z], width, depth },
      "#949185",
      -0.025,
      undefined,
      0.075,
    );
  walk(
    walkX,
    (parkingEnd + crossNorth) / 2,
    walkWidth,
    crossNorth - parkingEnd,
  );
  walk(
    (serviceEast + walkX + walkWidth / 2) / 2,
    crossZ,
    walkX + walkWidth / 2 - serviceEast,
    walkWidth,
  );
  walk(
    (facadeEnd + serviceWest) / 2,
    crossZ + 0.28,
    serviceWest - facadeEnd,
    walkWidth - 0.56,
  );
  for (let x = serviceWest + 0.42; x < serviceEast - 0.2; x += 0.7)
    pavementPaint(plan, [x, 0.002, crossZ], 0.27, walkWidth, marking);
  pavementPaint(
    plan,
    [
      serviceRoad.center[0] - serviceRoad.width * 0.25,
      0.0008,
      crossNorth - 0.46,
    ],
    serviceRoad.width * 0.42,
    0.13,
    marking,
  );

  // 保留登记道口范围，带倒角的路缘在开口两侧逐段降低。
  const curb = new THREE.MeshStandardMaterial({
    color: "#909083",
    roughness: 0.95,
  });
  for (const side of [-1, 1]) {
    const x = serviceRoad.center[0] + (side * serviceRoad.width) / 2;
    const openings = zones
      .filter(({ kind }) => kind !== "heat")
      .map(({ access }) => access)
      .filter(
        ({ center }) => Math.sign(center[0] - serviceRoad.center[0]) === side,
      )
      .sort((a, b) => a.center[1] - b.center[1]);
    let start = roadEnd - serviceRoad.depth;
    for (const { center, depth } of [
      ...openings,
      { center: [x, crossZ] as const, depth: walkWidth },
      { center: [x, roadEnd - 0.32] as const, depth: 0 },
    ]) {
      const end = center[1] - depth / 2 - 0.02;
      if (end - start > 0.07) serviceCurb(plan, x, side, start, end, curb);
      start = center[1] + depth / 2 + 0.02;
    }
  }
}

function outdoorPlinth(
  parent: THREE.Group,
  size: SpacePoint,
  center: SpacePoint,
) {
  const plinth = box(parent, size, center, "#8c8b80", { roughness: 0.96 });
  const vertices = plinth.geometry.getAttribute("position");
  // 设备座的上沿留倒角，底面仍贴在混凝土场坪上。
  for (let i = 0; i < vertices.count; i++) {
    if (vertices.getY(i) <= 0) continue;
    const x = vertices.getX(i);
    const z = vertices.getZ(i);
    vertices.setX(i, x - Math.sign(x) * 0.038);
    vertices.setZ(i, z - Math.sign(z) * 0.038);
  }
  plinth.geometry.computeVertexNormals();
  return plinth;
}

function equipmentLouvers(
  group: THREE.Group,
  x: number,
  y: number,
  width: number,
  height: number,
  count: number,
) {
  box(
    group,
    [0.041, height - 0.064, width - 0.07],
    [x - 0.029, y, 0],
    "#344540",
  );
  const border = "#596963";
  for (const edge of [-1, 1]) {
    box(
      group,
      [0.073, 0.047, width],
      [x, y + (edge * (height - 0.047)) / 2, 0],
      border,
    );
    box(
      group,
      [0.073, height - 0.094, 0.05],
      [x, y, (edge * (width - 0.05)) / 2],
      border,
    );
  }
  const pitch = (height - 0.116) / count;
  for (let i = 0; i < count; i++) {
    const blade = box(
      group,
      [0.08, 0.023, width - 0.126],
      [x - 0.011, y + (i - (count - 1) / 2) * pitch, 0],
      "#85938a",
      { roughness: 0.71, metalness: 0.1 },
    );
    blade.rotation.z = -0.37;
  }
}

function coolingHousing(
  group: THREE.Group,
  labelObstacles: CampusLabelObstacle[],
) {
  const casework = new THREE.Group();
  group.add(casework);
  const coating = { roughness: 0.72, metalness: 0.12 };
  const panel = "#a2aea9";
  labelObstacles.push(
    box(casework, [3.41, 1.49, 2.36], [0, 0.914, 0], "#7f8c8b", coating),
  );
  for (const side of [-1, 1]) {
    box(casework, [3.45, 0.055, 0.11], [0, 0.164, side * 1.045], "#56635f");
    for (const module of [-0.84, 0.84])
      box(
        casework,
        [1.637, 1.454, 0.041],
        [module, 0.98, side * 1.189],
        panel,
        coating,
      );
    box(casework, [0.048, 1.4, 0.048], [1.683, 0.945, side * 1.19], "#86948e");
  }
  box(casework, [0.048, 1.454, 2.36], [-1.719, 0.98, 0], panel, coating);
  box(casework, [0.045, 0.146, 2.352], [1.723, 1.634, 0], panel, coating);
  box(casework, [0.045, 0.174, 2.352], [1.723, 0.266, 0], "#798a82", coating);
  equipmentLouvers(casework, 1.742, 0.96, 2.22, 1.21, 10);

  const fanCenters = [-0.88, 0.85];
  const deck = new THREE.Shape()
    .moveTo(-1.758, -1.229)
    .lineTo(1.758, -1.229)
    .lineTo(1.758, 1.229)
    .lineTo(-1.758, 1.229)
    .closePath();
  for (const center of fanCenters) {
    const opening = new THREE.Path();
    opening.absarc(center, 0, 0.61, 0, Math.PI * 2, true);
    deck.holes.push(opening);
  }
  const lid = new THREE.Mesh(
    new THREE.ExtrudeGeometry(deck, {
      depth: 0.056,
      bevelEnabled: false,
      curveSegments: 20,
    }),
    new THREE.MeshStandardMaterial({ color: "#a6b0a8", ...coating }),
  );
  lid.rotation.x = -Math.PI / 2;
  lid.position.y = 1.707;
  casework.add(lid);
  labelObstacles.push(lid);

  const well = new THREE.MeshStandardMaterial({
    color: "#354743",
    roughness: 0.91,
  });
  const rotor = new THREE.MeshStandardMaterial({
    color: "#627674",
    roughness: 0.78,
  });
  const guard = new THREE.MeshStandardMaterial({
    color: "#536967",
    roughness: 0.62,
    metalness: 0.17,
  });
  const ringShape = new THREE.TorusGeometry(0.622, 0.021, 5, 36);
  const grille = [0.21, 0.38, 0.54].map(
    (radius) => new THREE.TorusGeometry(radius, 0.013, 5, 32),
  );
  const bladeShape = new THREE.Shape()
    .moveTo(0.105, -0.049)
    .quadraticCurveTo(0.31, -0.155, 0.526, -0.095)
    .lineTo(0.54, 0.064)
    .quadraticCurveTo(0.38, 0.139, 0.111, 0.067)
    .closePath();
  const bladeGeometry = new THREE.ExtrudeGeometry(bladeShape, {
    depth: 0.018,
    bevelEnabled: false,
    curveSegments: 6,
  });
  bladeGeometry.rotateX(-Math.PI / 2);
  for (const x of fanCenters) {
    const fan = new THREE.Group();
    fan.position.x = x;
    casework.add(fan);
    const backing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.605, 0.605, 0.016, 32),
      well,
    );
    backing.position.y = 1.675;
    fan.add(backing);
    for (let i = 0; i < 5; i++) {
      const blade = new THREE.Mesh(bladeGeometry, rotor);
      blade.rotation.y = (i * Math.PI * 2) / 5 + (x > 0 ? 0.21 : 0);
      blade.position.y = 1.704;
      fan.add(blade);
    }
    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.125, 0.125, 0.045, 16),
      rotor,
    );
    hub.position.y = 1.725;
    fan.add(hub);
    for (const geometry of [ringShape, ...grille]) {
      const ring = new THREE.Mesh(geometry, guard);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = geometry === ringShape ? 1.784 : 1.791;
      fan.add(ring);
      if (geometry === ringShape) labelObstacles.push(ring);
    }
    box(fan, [1.226, 0.025, 0.029], [0, 1.787, 0], "#647773");
    box(fan, [0.029, 0.025, 1.226], [0, 1.787, 0], "#647773");
  }
}

function backupHousing(
  group: THREE.Group,
  labelObstacles: CampusLabelObstacle[],
) {
  const casework = new THREE.Group();
  group.add(casework);
  const enamel = { roughness: 0.72, metalness: 0.08 };
  labelObstacles.push(
    box(casework, [5.24, 2.14, 2.68], [0, 1.313, 0], "#74796c", enamel),
  );
  box(casework, [5.38, 0.102, 2.78], [0, 0.252, 0], "#535c53", enamel);
  box(casework, [5.42, 0.096, 2.81], [0, 2.398, 0], "#969a8b", enamel);
  equipmentLouvers(casework, 2.66, 1.35, 2.06, 1.43, 8);
  box(casework, [0.049, 1.91, 2.52], [-2.636, 1.297, 0], "#83887a", enamel);
  for (const side of [-1, 1]) {
    for (const edge of [-1, 1])
      box(
        casework,
        [0.088, 2.02, 0.06],
        [edge * 2.589, 1.317, side * 1.368],
        "#737b6e",
        enamel,
      );
    for (const [index, x] of [-1.814, -0.555, 0.704, 1.962].entries()) {
      box(
        casework,
        [1.202, 1.86, 0.051],
        [x, 1.326, side * 1.36],
        index % 2 ? "#8c9181" : "#929687",
        enamel,
      );
      box(
        casework,
        [0.993, 0.055, 0.062],
        [x, 0.474, side * 1.384],
        "#777f71",
        enamel,
      );
      for (const y of [0.66, 1.985])
        box(
          casework,
          [0.09, 0.104, 0.08],
          [x - 0.54, y, side * 1.396],
          "#697469",
        );
      box(
        casework,
        [0.065, 0.214, 0.07],
        [x + 0.435, 1.31, side * 1.404],
        "#535e55",
      );
      box(
        casework,
        [0.04, 0.124, 0.043],
        [x + 0.435, 1.317, side * 1.442],
        "#a2ada0",
        enamel,
      );
    }
  }
}

const yardLevel = 0.021;

function yardOutline(
  pad: THREE.Mesh<THREE.BoxGeometry>,
  apron: THREE.Mesh<THREE.BoxGeometry>,
) {
  const { width, height, depth } = pad.geometry.parameters;
  const opening = pad.worldToLocal(apron.getWorldPosition(new THREE.Vector3()));
  const side = Math.sign(opening.x);
  const near = (side * width) / 2;
  const [start, end] = [-1, 1].map(
    (sign) => opening.z + (sign * apron.geometry.parameters.depth) / 2,
  );
  const edge = opening.x + (side * apron.geometry.parameters.width) / 2;
  const y = height / 2 + 0.001;
  const outerY = y - yardLevel;
  const points: SpacePoint[] = [
    [near, y, -depth / 2],
    [near, y, start],
    [edge, outerY, start],
    [edge, outerY, end],
    [near, y, end],
    [near, y, depth / 2],
    [-near, y, depth / 2],
    [-near, y, -depth / 2],
  ];
  const border = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(
      points.map((point) => new THREE.Vector3(...point)),
    ),
    new THREE.LineBasicMaterial({ color: "#9ae1e7" }),
  );
  border.position.copy(pad.position);
  pad.parent!.add(border);
  return border;
}

function backupPowerConnection(
  plan: THREE.Group,
  backup: NonNullable<ReturnType<typeof campusSitePlan>>["backup"],
) {
  const frame = new THREE.MeshStandardMaterial({
    color: "#747b73",
    roughness: 0.92,
  });
  const iron = new THREE.MeshStandardMaterial({
    color: "#424d49",
    roughness: 0.93,
  });
  const cover = new THREE.Group();
  cover.name = "backup-power-cable-well";
  cover.position.set(...backup.cableWell);
  plan.add(cover);
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.34, 0.34, 0.034, 24),
    frame,
  );
  const lid = new THREE.Mesh(
    new THREE.CylinderGeometry(0.265, 0.265, 0.023, 24),
    iron,
  );
  lid.position.y = 0.013;
  cover.add(base, lid);
  const [x, y, z] = backup.inlet;
  const cabinet = box(plan, [0.198, 0.43, 0.47], [x - 0.049, y, z], "#737e7c");
  cabinet.name = "backup-power-inlet-box";
  box(plan, [0.034, 0.378, 0.417], [x + 0.063, y + 0.002, z], "#87918b");
  box(
    plan,
    [0.028, 0.072, 0.032],
    [x + 0.084, y - 0.005, z - 0.134],
    "#505956",
  );
  const bottom = y - 0.215;
  const riser = new THREE.Mesh(
    new THREE.CylinderGeometry(0.034, 0.034, bottom + 0.042, 12),
    iron,
  );
  riser.position.set(x - 0.055, (bottom - 0.042) / 2, z);
  plan.add(riser);
  const route = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(
      backup.conduit.map((point) => new THREE.Vector3(...point)),
    ),
    new THREE.LineDashedMaterial({
      color: "#9ee7de",
      dashSize: 0.37,
      gapSize: 0.19,
      depthTest: false,
    }),
  );
  route.name = "backup-power-underground-route";
  route.renderOrder = 4;
  route.computeLineDistances();
  route.visible = false;
  plan.add(route);
  return route;
}

function addCampusCoolingConnection(plan: THREE.Group) {
  const arrows = new THREE.Group();
  arrows.name = "room-01-heat-rejection";
  const arrowHead = new THREE.ConeGeometry(0.08, 0.23, 12);
  for (const { id, offset, radius, color } of refrigerantLines) {
    const { outside } = campusRefrigerantRun(offset);
    const pipe = refrigerantPipe(
      `campus-refrigerant-${id}`,
      outside,
      radius,
      color,
    );
    pipe.material.emissive.set(color);
    pipe.material.emissiveIntensity = 0.26;
    plan.add(pipe);
    const material = new THREE.MeshBasicMaterial({
      color,
      toneMapped: false,
      transparent: true,
    });
    const markDirection = (
      from: SpacePoint,
      to: SpacePoint,
      fraction: number,
    ) => {
      const start = new THREE.Vector3(...from),
        end = new THREE.Vector3(...to);
      const direction = end.clone().sub(start).normalize();
      if (id === "liquid") direction.negate();
      const marker = new THREE.Mesh(arrowHead, material);
      marker.name = `refrigerant-direction-${id}`;
      marker.raycast = () => {};
      marker.position.copy(start).lerp(end, fraction);
      marker.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        direction,
      );
      arrows.add(marker);
    };
    markDirection(outside[1], outside[2], id === "discharge" ? 0.36 : 0.6);
    markDirection(outside[3], outside[4], id === "discharge" ? 0.63 : 0.37);

    const [wallX, wallY, wallZ] = outside[0];
    box(plan, [0.16, 0.15, 0.13], [wallX + 0.07, wallY, wallZ], "#7e8988");
    const [dropX] = outside[1];
    for (const y of [1.22, 2.34]) {
      const length = wallX + 0.05 - dropX;
      box(
        plan,
        [length, 0.038, 0.1],
        [dropX + length / 2, y, wallZ],
        "#68726f",
      );
    }
  }
  plan.add(arrows);
}

function yardTransitCrate(
  group: THREE.Group,
  x: number,
  z: number,
  width: number,
  depth: number,
  height: number,
) {
  const body = box(
    group,
    [width - 0.105, height - 0.13, depth - 0.105],
    [x, yardLevel + (height + 0.13) / 2, z],
    "#858275",
  );
  body.name = "campus-yard-transit-crate";
  for (const side of [-1, 1]) {
    const edgeX = x + (side * (width - 0.078)) / 2;
    box(group, [0.078, 0.13, depth], [edgeX, yardLevel + 0.065, z], "#616a61");
    for (const end of [-1, 1]) {
      const edgeZ = z + (end * (depth - 0.078)) / 2;
      box(
        group,
        [0.078, height, 0.078],
        [edgeX, yardLevel + height / 2, edgeZ],
        "#68716b",
      );
    }
    box(
      group,
      [width - 0.157, 0.12, 0.045],
      [x, yardLevel + height * 0.43, z + (side * (depth - 0.062)) / 2],
      "#6f756c",
    );
  }
  const lid = box(
    group,
    [width, 0.084, depth],
    [x, yardLevel + height + 0.042, z],
    "#949287",
  );
  return [body, lid];
}

function outdoorEquipment(
  group: THREE.Group,
  zone: NonNullable<ReturnType<typeof campusSitePlan>>["zones"][number],
  backup: NonNullable<ReturnType<typeof campusSitePlan>>["backup"],
  shadow: THREE.MeshBasicMaterial,
  labelObstacles: CampusLabelObstacle[],
) {
  if (zone.kind === "heat") {
    const equipment = new THREE.Group();
    equipment.name = "room-01-outdoor-condenser";
    const local = ([x, z]: readonly [number, number]) =>
      [x - group.position.x, z - group.position.z] as const;
    const { condenser, reserved, vehicleBay } = heatService;
    const [x, z] = local(condenser.center);
    equipment.position.set(x, 0, z);
    for (const [bay, title] of [
      [reserved, "预留机位"],
      [vehicleBay, "检修装卸"],
    ] as const) {
      const [bx, bz] = local(bay.center);
      const paint = new THREE.MeshStandardMaterial({
        color: bay === reserved ? "#a7ab9a" : "#c1b48e",
        roughness: 0.97,
      });
      for (const side of [-1, 1]) {
        const edgeX = bx + (side * bay.width) / 2;
        for (const end of [-1, 1]) {
          const edgeZ = bz + (end * bay.depth) / 2;
          pavementPaint(
            group,
            [edgeX, yardLevel + 0.002, edgeZ - end * 0.56],
            0.085,
            1.18,
            paint,
          );
          pavementPaint(
            group,
            [edgeX - side * 0.5, yardLevel + 0.002, edgeZ],
            0.98,
            0.085,
            paint,
          );
        }
        if (bay === vehicleBay)
          pavementPaint(
            group,
            [edgeX, yardLevel + 0.002, bz],
            0.085,
            1.45,
            paint,
          );
      }
      floorPlaque(
        group,
        "heat-service-mark",
        title,
        [bx, yardLevel + 0.006, bz + bay.depth / 2 - 0.44],
        [1.48, 0.4],
        "ground",
      );
    }
    equipment.rotation.y = Math.PI;
    group.add(equipment);
    contactShadow(equipment, shadow, 4.55, 3.65, [0.09, 0.024, 0.12]);
    labelObstacles.push(
      outdoorPlinth(
        equipment,
        [condenser.width, 0.12, condenser.depth],
        [0, 0.08, 0],
      ),
    );
    coolingHousing(equipment, labelObstacles);
  } else if (zone.kind === "backup") {
    const equipment = new THREE.Group();
    equipment.name = "backup-power-equipment";
    equipment.position.set(
      backup.boxCenter[0] - group.position.x,
      0,
      backup.boxCenter[1] - group.position.z,
    );
    equipment.rotation.y = Math.PI / 2;
    group.add(equipment);
    contactShadow(equipment, shadow, 6.55, 4.2, [0.1, 0.024, 0.13]);
    const plinth = outdoorPlinth(
      equipment,
      [backup.plinth[1], 0.19, backup.plinth[0]],
      [0, 0.115, 0],
    );
    plinth.name = "backup-power-plinth";
    labelObstacles.push(plinth);
    backupHousing(equipment, labelObstacles);
  } else if (zone.kind === "parking") {
    const { bayX, firstZ, pitch, depth, vehicles } = campusParking;
    const x = bayX - group.position.x;
    const paint = new THREE.MeshStandardMaterial({
      color: "#c5c5af",
      roughness: 0.94,
    });
    for (const [index, color] of vehicles.entries()) {
      const z = firstZ + pitch * index - group.position.z;
      pavementPaint(
        group,
        [x, yardLevel + 0.002, z - pitch / 2],
        depth,
        0.085,
        paint,
      );
      if (index === vehicles.length - 1)
        pavementPaint(
          group,
          [x, yardLevel + 0.002, z + pitch / 2],
          depth,
          0.085,
          paint,
        );
      box(
        group,
        [0.17, 0.105, 1.52],
        [x + depth / 2 - 0.48, yardLevel + 0.053, z],
        "#8c8f86",
      );
      if (!color) continue;
      const car = buildParkedCar(color);
      car.position.set(x - 0.12, yardLevel, z);
      const bounds = new THREE.Box3()
        .setFromObject(car)
        .translate(car.position.clone().negate());
      group.add(car);
      contactShadow(group, shadow, 4.67, 2.23, [car.position.x, 0.024, z]);
      labelObstacles.push({ frame: car, bounds });
    }
  }
}

function loadingYard(
  group: THREE.Group,
  loading: LoadingPlan,
  access: SiteEquipmentAccess,
  driveway: NonNullable<
    ReturnType<typeof campusSitePlan>
  >["zones"][number]["access"],
  shadow: THREE.MeshBasicMaterial,
  labelObstacles: CampusLabelObstacle[],
) {
  const { bay, unloading, maintenance, van } = loading;
  const dx = group.position.x;
  const dz = group.position.z;
  const paint = (color: string) =>
    new THREE.MeshStandardMaterial({
      color,
      roughness: 0.98,
      transparent: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    });
  const white = paint("#b2b4ac");
  const yellow = paint("#bda56c");
  const stripeY = yardLevel + 0.001;
  for (const side of [-1, 1]) {
    pavementPaint(
      group,
      [
        bay.center[0] - dx,
        stripeY,
        bay.center[1] - dz + (side * bay.depth) / 2,
      ],
      bay.width,
      0.09,
      white,
    ).name = "campus-yard-bay-line";
  }
  pavementPaint(
    group,
    [bay.center[0] - bay.width / 2 - dx, stripeY, bay.center[1] - dz],
    0.09,
    bay.depth,
    white,
  ).name = "campus-yard-bay-stop";
  const transferX = unloading.center[0];
  const doorZ = access.point[2];
  const yardEdge = driveway.center[0] - driveway.width / 2;
  const roadEdge = driveway.center[0] + driveway.width / 2;
  const doorX = access.point[0];
  const frontOfYard = access.apron.center[0] + access.apron.width / 2;
  const surfaceY = (x: number) => {
    if (x < frontOfYard)
      return THREE.MathUtils.lerp(
        equipmentThresholdY,
        yardLevel,
        (x - doorX) / access.apron.width,
      );
    return (
      yardLevel *
      (1 - THREE.MathUtils.clamp((x - yardEdge) / driveway.width, 0, 1))
    );
  };
  for (let x = doorX + 0.42; x < roadEdge - 0.22; x += 0.67) {
    const length = x < frontOfYard || x > yardEdge ? 0.24 : 0.4;
    const marker = pavementPaint(
      group,
      [x - dx, surfaceY(x) + 0.003, doorZ - dz],
      length,
      0.085,
      yellow,
    );
    marker.name = "campus-door-approach-mark";
  }
  floorPlaque(
    group,
    "campus-yard-unloading-sign",
    "卸货区",
    [transferX - dx, stripeY + 0.006, unloading.center[1] - dz - 0.58],
    [1.32, 0.42],
    "ground",
  );

  pavementPaint(
    group,
    [maintenance.center[0] - dx, stripeY, maintenance.center[1] - dz],
    maintenance.width,
    maintenance.depth,
    paint("#768782"),
  ).name = "campus-yard-maintenance";
  floorPlaque(
    group,
    "campus-yard-maintenance-sign",
    "维护周转",
    [
      maintenance.center[0] - dx - 1.9,
      stripeY + 0.006,
      maintenance.center[1] - dz + 0.76,
    ],
    [1.8, 0.38],
    "ground",
  );
  for (const [x, width, depth, height] of [
    [10.2, 1.6, 1.27, 0.86],
    [12.28, 1.42, 1.2, 0.73],
  ]) {
    const z = maintenance.center[1] - dz - 0.28;
    contactShadow(group, shadow, width + 0.24, depth + 0.23, [
      x - dx,
      yardLevel + 0.003,
      z,
    ]);
    labelObstacles.push(
      ...yardTransitCrate(group, x - dx, z, width, depth, height),
    );
  }
  const cartBase = new THREE.Group();
  cartBase.position.y = yardLevel - floorFinishHeight;
  group.add(cartBase);
  labelObstacles.push(
    ...floorServiceCart(cartBase, {
      name: "维护推车",
      kind: "cart",
      center: [7.65 - dx, maintenance.center[1] - dz - 0.32],
      width: 1.12,
      depth: 0.85,
      height: 0.87,
    }),
  );

  const pose = loadingVehiclePose(loading, 1);
  const vehicle = new THREE.Group();
  vehicle.name = "campus-sample-delivery-van";
  vehicle.position.set(pose.x - dx, yardLevel, pose.z - dz);
  group.add(vehicle);
  contactShadow(vehicle, shadow, van.length + 0.4, van.width + 0.35, [
    van.length / 2 - van.rearOverhang,
    0.003,
    0,
  ]);
  buildCampusVan(vehicle, van);
  labelObstacles.push(
    ...vehicle.children.filter(
      (part): part is THREE.Mesh =>
        part instanceof THREE.Mesh && part.material !== shadow,
    ),
  );
}

function exposedFloorStructure(
  level: THREE.Group,
  width: number,
  depth: number,
  openings: FloorOpening[],
  front?: FloorFront,
) {
  // 分层图显示楼板截面和外围框架的断面。
  const thickness = front ? 0.28 : 0.54;
  const borderY = -thickness + 0.09;
  const finish = floorConcreteFinish();
  floorDeck(
    level,
    width - 0.56,
    depth - 0.56,
    -0.015 - thickness / 2,
    thickness,
    "#858b8b",
    openings,
    front,
    finish,
  );
  const start = -depth / 2 + 0.47;
  const end = depth / 2 - 0.47;
  const edge = front?.edge ?? end;
  for (const side of [-1, 1]) {
    box(
      level,
      [0.32, 0.2, edge - start],
      [side * (width / 2 - 0.31), borderY, (start + edge) / 2],
      "#9a9f9e",
    );
    if (front)
      box(
        front.group,
        [0.32, 0.2, end - edge],
        [side * (width / 2 - 0.31), borderY, (edge + end) / 2],
        "#9a9f9e",
      );
    box(
      side > 0 && front ? front.group : level,
      [width - 0.3, 0.2, 0.32],
      [0, borderY, side * (depth / 2 - 0.31)],
      "#9a9f9e",
    );
  }
  if (front)
    box(
      level,
      [width - 0.56, 0.064, 0.07],
      [0, -0.249, edge - 0.027],
      "#677274",
    ).name = "floor-section-edge";
  for (const x of [-width / 2 + 0.46, width / 2 - 0.46])
    box(level, [0.42, 1.34, 0.42], [x, 0.62, -depth / 2 + 0.47], "#ada99a");
}

// 按机房当前取景校准楼层灯光下的可见墙面与地砖。
const floorFinishColor = "#848e92";
const floorRouteColor = "#929c9f";
const interiorWallColor = "#a0a8ac";
const floorFinishHeight = 0.05;
const corridorFinishHeight = 0.033;
const floorRearWallInset = 0.1;
const floorRearWallThickness = 0.17;

function floorFinishes() {
  const { roughness, metalness } = roomDefinition.rendering.floor;
  return { map: createRoomFloorMap(8, 8), roughness, metalness };
}

function floorConcreteFinish() {
  const map = surfaceTexture(
    (u, v, grain) => {
      const shade = 232 + (concreteSurface(u, v, grain) - 232) * 0.43;
      return [shade, shade, shade, 255];
    },
    128,
    128,
  );
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return { map, roughness: 0.96 };
}

/** 楼层坐标决定砖缝相位，分段铺面与装配剖面共用贴图尺度。 */
function floorSurfaceUV(mesh: THREE.Mesh) {
  const { position, normal, uv } = mesh.geometry.attributes;
  const point = new THREE.Vector3();
  mesh.updateWorldMatrix(true, false);
  for (let i = 0; i < uv.count; i++) {
    point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
    const horizontal = Math.abs(normal.getY(i)) > 0.5;
    const u = Math.abs(normal.getX(i)) > 0.5 ? point.z : point.x;
    uv.setXY(i, u / 8, (horizontal ? -point.z : point.y) / 8);
  }
}

function floorContactFinish() {
  const map = surfaceTexture(
    (u, v) => {
      const end = Math.min(u, 1 - u);
      const fade = THREE.MathUtils.smoothstep(v, 0.04, 1);
      return [
        0,
        0,
        0,
        Math.round(54 * fade ** 2 * THREE.MathUtils.smoothstep(end, 0, 0.045)),
      ];
    },
    64,
    64,
  );
  return new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
  });
}

function floorWallContact(
  parent: THREE.Group,
  material: THREE.MeshBasicMaterial,
  x: number,
  z: number,
  height: number,
  length: number,
  yaw: number,
) {
  const spread = 0.32;
  const shade = new THREE.Mesh(
    new THREE.PlaneGeometry(length, spread).rotateX(-Math.PI / 2),
    material,
  );
  shade.name = "floor-wall-contact";
  shade.rotation.y = yaw;
  shade.position.set(
    x + (Math.sin(yaw) * spread) / 2,
    height + 0.002,
    z + (Math.cos(yaw) * spread) / 2,
  );
  parent.add(shade);
}

type FloorStair = NonNullable<ReturnType<typeof campusFloorPlan>>["stair"];
type FloorArea = NonNullable<
  ReturnType<typeof campusFloorPlan>
>["areas"][number];
type FloorEquipment = FloorArea["equipment"][number];
type FloorFront = { edge: number; group: THREE.Group };
type FloorOpening = { left: number; right: number; near: number; far: number };

function stairOpening({ center: [x, z], width, depth }: FloorStair) {
  return {
    left: x - width / 2,
    right: x + width / 2,
    near: z - depth / 2 + 0.8,
    far: z + depth / 2,
  };
}

function freightOpening(lift: FreightLift): FloorOpening {
  const {
    center: [x, z],
    width,
    depth,
  } = lift.shaft;
  return {
    left: x - width / 2 + lift.wall,
    right: x + width / 2 - lift.wall,
    near: z - depth / 2 + lift.wall,
    far: z + depth / 2 - 0.06,
  };
}

function floorDeck(
  parent: THREE.Group,
  width: number,
  depth: number,
  y: number,
  thickness: number,
  color: string,
  openings: FloorOpening[],
  front?: FloorFront,
  finish?: Parameters<typeof box>[4],
  topFinish?: THREE.MeshStandardMaterialParameters,
) {
  const finishParams = { color, roughness: 0.85, ...finish };
  const body = new THREE.MeshStandardMaterial(finishParams);
  const materials = topFinish
    ? [body, new THREE.MeshStandardMaterial(topFinish)]
    : body;
  const place = (
    x1: number,
    x2: number,
    z1: number,
    z2: number,
    frame = parent,
  ) => {
    const geometry = new THREE.BoxGeometry(x2 - x1, thickness, z2 - z1);
    if (topFinish) {
      // BoxGeometry 的第三组为 +Y 顶面，其他面沿用断面材质。
      const { start, count } = geometry.groups[2];
      const end = start + count;
      geometry.clearGroups();
      geometry.addGroup(0, start, 0);
      geometry.addGroup(start, count, 1);
      geometry.addGroup(end, geometry.index!.count - end, 0);
    }
    const deck = new THREE.Mesh(geometry, materials);
    deck.position.set((x1 + x2) / 2, y, (z1 + z2) / 2);
    frame.add(deck);
    deck.name = "floor-deck";
    if (finish) floorSurfaceUV(deck);
  };
  const edge = front?.edge ?? depth / 2;
  if (front) place(-width / 2, width / 2, edge, depth / 2, front.group);
  const cuts = [
    ...new Set([
      -depth / 2,
      edge,
      ...openings.flatMap(({ near, far }) => [near, far]),
    ]),
  ].sort((a, b) => a - b);
  for (let i = 1; i < cuts.length; i++) {
    const from = cuts[i - 1];
    const to = cuts[i];
    const gaps = openings
      .filter(({ near, far }) => from >= near && to <= far)
      .sort((a, b) => a.left - b.left);
    let left = -width / 2;
    for (const gap of gaps) {
      if (gap.left > left) place(left, gap.left, from, to);
      left = Math.max(left, gap.right);
    }
    if (left < width / 2) place(left, width / 2, from, to);
  }
}

const stairRailColor = "#5c6c6d";
const stairConcreteColor = "#a6ada9";
const stairRailTop = 0.95;
const stairFootThickness = 0.014;
type StairRailPoint = readonly [x: number, z: number];

function stairPost(
  group: THREE.Group,
  x: number,
  z: number,
  base: number,
  top: number,
  guard: boolean,
) {
  const width = guard ? 0.044 : 0.036;
  const pad = guard ? 0.095 : 0.077;
  box(
    group,
    [pad, stairFootThickness, pad],
    [x, base + stairFootThickness / 2, z],
    "#778183",
  ).name = guard ? "stair-guard-base" : "stair-handrail-base";
  const bottom = base + stairFootThickness;
  box(
    group,
    [width, top - bottom, width],
    [x, (bottom + top) / 2, z],
    stairRailColor,
  );
}

function stairGuard(
  group: THREE.Group,
  path: readonly StairRailPoint[],
  surface: number,
) {
  const installedCorners = new Set<StairRailPoint>();
  for (let i = 1; i < path.length; i++) {
    const start = path[i - 1];
    const end = path[i];
    const [x1, z1] = start;
    const [x2, z2] = end;
    const length = Math.hypot(x2 - x1, z2 - z1);
    const spaces = Math.ceil(length / 1.05);
    const angle = Math.atan2(x2 - x1, z2 - z1);
    for (const height of [0.48, stairRailTop])
      box(
        group,
        [0.043, 0.043, length - 0.043],
        [(x1 + x2) / 2, surface + height, (z1 + z2) / 2],
        stairRailColor,
      ).rotation.y = angle;
    for (let step = 0; step <= spaces; step++) {
      const corner = step === 0 ? start : step === spaces ? end : undefined;
      if (corner) {
        if (installedCorners.has(corner)) continue;
        installedCorners.add(corner);
      }
      stairPost(
        group,
        THREE.MathUtils.lerp(x1, x2, step / spaces),
        THREE.MathUtils.lerp(z1, z2, step / spaces),
        surface,
        surface + stairRailTop + 0.02,
        true,
      );
    }
  }
}

function floorStair(
  plan: THREE.Group,
  stair: FloorStair,
  corridorEdge: number,
  upper: boolean,
  partOfBuilding: boolean,
  finish: ReturnType<typeof floorFinishes>,
  labelObstacles: CampusLabelObstacle[],
) {
  const { left, right, near, far } = stairOpening(stair);
  const [x] = stair.center;
  const surface = corridorFinishHeight;
  const turn = far - 1.08;
  const run = turn - near;
  const rise = stair.rise / 2;
  const flightWidth = stair.width / 2 - 0.11;
  const center = x + ((upper ? 1 : -1) * stair.width) / 4;
  const startY = surface - (upper ? rise : 0);
  const startZ = upper ? turn : near;
  const direction = upper ? -1 : 1;
  const steps = Math.ceil(rise / 0.175);
  const riser = rise / steps;
  const tread = run / steps;
  const bevel = Math.min(tread * 0.18, 0.042);
  const shape = new THREE.Shape().moveTo(0, 0);
  for (let step = 0; step < steps; step++) {
    const top = (step + 1) * riser;
    shape.lineTo(step * tread, top - 0.022);
    shape.lineTo(step * tread + bevel, top);
    shape.lineTo((step + 1) * tread, top);
  }
  shape.lineTo(run, rise - 0.19);
  shape.lineTo(0, -0.19);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: flightWidth,
    bevelEnabled: false,
  });
  // 以同一几何上的亮踏面和深立面读出梯段，避免在踏面上叠贴薄片。
  const normals = geometry.getAttribute("normal");
  const tones = new Float32Array(normals.count * 3);
  for (let i = 0; i < normals.count; i++) {
    const riser = normals.getX(i) < -0.12 && normals.getY(i) < 0.2;
    tones.fill(riser ? 0.52 : 1, i * 3, i * 3 + 3);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(tones, 3));
  const flight = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({
      color: stairConcreteColor,
      roughness: 0.94,
      vertexColors: true,
    }),
  );
  flight.name = upper ? "stair-upper-flight" : "stair-lower-flight";
  flight.position.set(center + (direction * flightWidth) / 2, startY, startZ);
  flight.rotation.y = (-direction * Math.PI) / 2;
  plan.add(flight);

  const approach = box(
    plan,
    [stair.width, 0.055, near - corridorEdge],
    [x, surface - 0.0275, (near + corridorEdge) / 2],
    floorRouteColor,
    finish,
  );
  approach.name = "floor-stair-approach";
  floorSurfaceUV(approach);
  labelObstacles.push(flight, approach);
  const platform = new THREE.Group();
  plan.add(platform);
  platform.visible = !upper || !partOfBuilding;
  const landingY = startY + (upper ? 0 : rise);
  box(
    platform,
    [stair.width, 0.21, far - turn],
    [x, landingY - 0.105, (far + turn) / 2],
    stairConcreteColor,
  ).name = upper ? "stair-upper-turn-landing" : "stair-turn-landing";
  stairGuard(
    platform,
    [
      [left + 0.052, turn + 0.056],
      [left + 0.052, far - 0.054],
      [right - 0.052, far - 0.054],
      [right - 0.052, turn + 0.056],
    ],
    landingY,
  );

  for (const side of [-1, 1]) {
    const railX = center + side * (flightWidth / 2 - 0.045);
    for (const fraction of [0.08, 0.36, 0.66, 0.94]) {
      const step = Math.round(fraction * (steps - 1));
      const distance = (step + 0.56) * tread;
      stairPost(
        plan,
        railX,
        startZ + direction * distance,
        startY + (step + 1) * riser,
        startY + stairRailTop + (distance / run) * rise,
        false,
      );
    }
    box(
      plan,
      [0.047, 0.043, Math.hypot(run, rise)],
      [railX, startY + rise / 2 + stairRailTop, startZ + (direction * run) / 2],
      "#879394",
      { roughness: 0.39, metalness: 0.28 },
    ).rotation.x = -direction * Math.atan2(rise, run);
  }

  if (!upper) return;
  const rim = 0.12;
  const edgeTop = surface + 0.003;
  labelObstacles.push({
    frame: plan,
    bounds: new THREE.Box3(
      new THREE.Vector3(left - rim, surface, near - rim),
      new THREE.Vector3(right + rim, surface + stairRailTop, far + rim),
    ),
  });
  for (const [width, depth, cx, cz] of [
    [rim, far - near, left - rim / 2, (near + far) / 2],
    [rim, far - near, right + rim / 2, (near + far) / 2],
    [stair.width + 2 * rim, rim, x, near - rim / 2],
    [stair.width + 2 * rim, rim, x, far + rim / 2],
  ]) {
    box(
      plan,
      [width, 0.026, depth],
      [cx, edgeTop - 0.013, cz],
      "#788589",
    ).name = "stair-shaft-edge";
  }
  stairGuard(
    plan,
    [
      [x, near - rim / 2],
      [left - rim / 2, near - rim / 2],
      [left - rim / 2, far + rim / 2],
      [right + rim / 2, far + rim / 2],
      [right + rim / 2, near - rim / 2],
    ],
    edgeTop,
  );
  return platform;
}

function buildingSection(
  plan: THREE.Group,
  building: CampusNode,
  floors: CampusNode[],
) {
  const section = new THREE.Group();
  section.name = "building-section";
  plan.add(section);
  const [width, height, depth] = building.size;
  const entrance = campusBuildingEntrance(building.id);
  facadeElevations(section, width, height, depth, floors.length, entrance);
  // 勒脚保留外边沿，内面退入楼层墙体，避免两者共享可见表面。
  const plinthThickness = 0.2;
  const plinthInset = 0.045;
  box(
    section,
    [width - 0.14, 0.638, plinthThickness],
    [0, 0.319, -depth / 2 + plinthInset],
    "#878779",
  ).name = "building-rear-section-plinth";
  const leftSide = entrance
    ? [
        [-depth / 2 + 0.185, entrance.point[2] - entrance.width / 2],
        [entrance.point[2] + entrance.width / 2, depth / 2],
      ]
    : [[-depth / 2 + 0.185, depth / 2]];
  for (const [start, end] of leftSide)
    box(
      section,
      [plinthThickness, 0.638, end - start],
      [-width / 2 + plinthInset, 0.319, (start + end) / 2],
      "#878779",
    );
  const roof = height - 0.145;
  const roofStrip = 2.2;
  supportRoofUnits(section, roof, -depth / 2);
  supportFacadeVents(section, -depth / 2);
  box(
    section,
    [width - 0.16, 0.24, roofStrip],
    [0, roof - 0.12, -depth / 2 + roofStrip / 2 + 0.08],
    "#5b6260",
  );
  box(
    section,
    [1.56, 0.24, depth - roofStrip - 0.16],
    [-width / 2 + 0.86, roof - 0.12, roofStrip / 2],
    "#5b6260",
  );
  box(section, [width + 0.1, 0.24, depth + 0.1], [0, -0.65, 0], "#686d66");
  for (const side of [-1, 1]) {
    const columnX = side * (width / 2 - 0.68);
    const columns =
      side < 0 ? [-depth / 2 + 0.62, depth / 2 - 0.62] : [-depth / 2 + 0.62];
    for (const columnZ of columns)
      box(
        section,
        [0.49, roof + 0.53, 0.49],
        [columnX, (roof - 0.53) / 2, columnZ],
        "#a19d8f",
      );
  }
  // 保留后跨的梁柱连接，剖开近侧后仍能读出两层的结构关系。
  for (const level of floors) {
    const elevation = level.origin[1];
    if (elevation <= 0) continue;
    box(
      section,
      [width - 0.86, 0.34, 0.42],
      [0, elevation - 0.46, -depth / 2 + 0.62],
      "#969588",
    ).name = "building-rear-section-beam";
  }
  box(
    section,
    [width - 0.85, 0.38, 0.44],
    [0, roof - 0.35, -depth / 2 + roofStrip],
    "#85877b",
  );
  if (entrance) {
    const [x, , z] = entrance.point;
    for (const side of [-1, 1])
      box(
        section,
        [0.24, 2.61, 0.085],
        [x + 0.07, 1.305, z + side * (entrance.width / 2 + 0.038)],
        "#596c70",
        { metalness: 0.24 },
      );
    box(
      section,
      [0.24, 0.09, entrance.width + 0.16],
      [x + 0.07, 2.61, z],
      "#596c70",
    );
  }
  return section;
}

function floorEnvelope(
  plan: THREE.Group,
  width: number,
  depth: number,
  entry: ReturnType<typeof campusBuildingEntrance>,
  front?: FloorFront,
) {
  const section = "#92978d";
  const back = -depth / 2 + floorRearWallInset;
  const end = depth / 2 - 0.1;
  const cut = front?.edge ?? end;
  box(
    plan,
    [width - 0.38, 1.27, floorRearWallThickness],
    [0, 0.6475, back],
    interiorWallColor,
  ).name = "floor-corridor-rear-wall";
  box(plan, [width - 0.42, 0.14, 0.035], [0, 0.1, back + 0.087], "#7f8a8e");
  box(plan, [width - 0.38, 0.046, 0.194], [0, 1.293, back], section);
  box(
    plan,
    [width - 0.72, 0.132, 0.069],
    [0, 0.54, back + floorRearWallThickness / 2 - 0.004],
    "#78858a",
  ).name = "floor-corridor-wall-guard";
  for (const side of [-1, 1]) {
    const x = side * (width / 2 - 0.1);
    if (front)
      box(
        front.group,
        [0.17, 0.46, end - cut],
        [x, 0.255, (cut + end) / 2],
        section,
      );
    const spans =
      entry && side < 0
        ? [
            [back, entry.point[2] - entry.width / 2],
            [entry.point[2] + entry.width / 2, cut],
          ]
        : [[back, cut]];
    for (const [start, end] of spans)
      box(
        plan,
        [0.17, 0.46, end - start],
        [x, 0.255, (start + end) / 2],
        section,
      );
  }
}

function floorDoorLight(
  group: THREE.Group,
  x: number,
  y: number,
  wallFace: number,
  width: number,
) {
  const body = box(
    group,
    [width, 0.13, 0.126],
    [x, y, wallFace - 0.057],
    "#596c72",
  );
  body.name = "floor-corridor-door-light";
  box(
    group,
    [width - 0.115, 0.052, 0.019],
    [x, y - 0.022, wallFace - 0.121],
    "#c8c8b5",
  );
  return body;
}

function floorPassageTile(
  parent: THREE.Group,
  left: number,
  right: number,
  from: number,
  to: number,
  finish: ReturnType<typeof floorFinishes>,
  color = floorRouteColor,
) {
  const floor = box(
    parent,
    [right - left, 0.018, from - to],
    [(left + right) / 2, corridorFinishHeight - 0.009, (from + to) / 2],
    color,
    finish,
  );
  floorSurfaceUV(floor);
  return floor;
}

function receivingPallet(
  plan: THREE.Group,
  x: number,
  z: number,
  shadow: THREE.MeshBasicMaterial,
) {
  const pallet = new THREE.Group();
  pallet.name = "floor-receiving-pallet";
  pallet.position.set(x, corridorFinishHeight, z);
  plan.add(pallet);
  contactShadow(pallet, shadow, 1.31, 0.87, [0, 0.002, 0]);
  const width = 1.2;
  const depth = 0.76;
  const deckHeight = 0.145;
  for (const runnerX of [-0.52, 0, 0.52]) {
    box(pallet, [0.115, 0.091, depth], [runnerX, 0.0455, 0], "#8e775a");
  }
  for (const slatZ of [-0.306, -0.153, 0, 0.153, 0.306]) {
    box(
      pallet,
      [width, 0.054, 0.148],
      [0, deckHeight - 0.027, slatZ],
      "#a88e68",
    );
  }

  const cartons: THREE.Mesh[] = [];
  for (const [center, size, shade] of [
    [-0.264, [0.57, 0.52, 0.63], "#a18b6c"],
    [0.277, [0.457, 0.38, 0.545], "#b39b79"],
  ] as const) {
    const [w, h, d] = size;
    const top = deckHeight + h;
    const carton = box(
      pallet,
      [w, h, d],
      [center, deckHeight + h / 2, -0.012],
      shade,
    );
    carton.name = "floor-receiving-carton";
    cartons.push(carton);
    box(pallet, [0.075, 0.003, d], [center, top + 0.0015, -0.012], "#c5ad87");
    box(
      pallet,
      [0.075, 0.084, 0.003],
      [center, top - 0.042, d / 2 - 0.0105],
      "#bda481",
    );
    box(
      pallet,
      [0.15, 0.079, 0.003],
      [center - w / 4, top - 0.16, d / 2 - 0.0105],
      "#d4cfc2",
    );
  }
  return cartons;
}

function floorEquipmentRoute(
  plan: THREE.Group,
  access: EquipmentAccess,
  finish: ReturnType<typeof floorFinishes>,
  shadow: THREE.MeshBasicMaterial,
  exterior = false,
) {
  const [x, , entry] = access.gate.point;
  const half = access.gate.width / 2;
  const { distribution, staging } = access;
  const [stagingX, stagingZ] = staging.center;
  const near = stagingZ + staging.depth / 2;
  const back = stagingZ - staging.depth / 2;
  const stagingRight = stagingX + staging.width / 2;
  const corridorLeft = distribution.x - distribution.width / 2;
  const corridorRight = distribution.x + distribution.width / 2;
  const crossingNear = stagingZ + distribution.crossingWidth / 2;
  const crossingBack = stagingZ - distribution.crossingWidth / 2;
  const passage = new THREE.Group();
  passage.name = "floor-equipment-passage";
  plan.add(passage);
  const piece = (
    left: number,
    right: number,
    from: number,
    to: number,
    color = floorRouteColor,
  ) => floorPassageTile(passage, left, right, from, to, finish, color);
  // 收货区的暂放面与通行带齐平拼接，通行色贯穿两个转角。
  piece(x - half, x + half, entry, crossingNear).name = "floor-equipment-entry";
  piece(x + half, corridorRight, near, crossingNear, floorFinishColor).name =
    "floor-receiving-staging";
  piece(x - half, stagingRight, crossingNear, crossingBack).name =
    "floor-shared-receiving";
  piece(stagingRight, corridorRight, crossingNear, crossingBack).name =
    "floor-distribution-crossing";
  piece(x - half, corridorLeft, crossingBack, back, floorFinishColor).name =
    "floor-receiving-staging";
  piece(
    corridorLeft,
    corridorRight,
    crossingBack,
    exterior ? back : distribution.endZ,
  ).name = "floor-connecting-corridor";
  if (!exterior) {
    floorPlaque(
      plan,
      "floor-connecting-corridor-sign",
      "公共通道",
      [distribution.x, corridorFinishHeight + 0.006, 1.7],
      [1.48, 0.36],
      "ground",
    );
  }

  const paint = new THREE.MeshStandardMaterial({
    color: "#b6a16b",
    roughness: 0.92,
  });
  for (let z = entry - 0.42; z > near - 0.58; z -= 0.84)
    pavementPaint(
      plan,
      [x, corridorFinishHeight + 0.0035, z],
      0.085,
      0.48,
      paint,
    ).name = "floor-equipment-route-mark";
  floorPlaque(
    plan,
    "equipment-receiving-floor-sign",
    "共用收货区",
    [stagingX - 0.45, corridorFinishHeight + 0.006, (back + crossingBack) / 2],
    [1.85, 0.41],
    "ground",
  );
  return receivingPallet(
    plan,
    stagingX - 1.3,
    (crossingNear + near) / 2,
    shadow,
  );
}

function floorFreightLift(
  plan: THREE.Group,
  lift: FreightLift,
  cargo: EquipmentAccess,
  upper: boolean,
  partOfBuilding: boolean,
  finish: ReturnType<typeof floorFinishes>,
) {
  const { shaft, wall, door, car } = lift;
  const {
    center: [x, z],
    width,
    depth,
  } = shaft;
  const rear = z - depth / 2;
  const front = z + depth / 2;
  const base = corridorFinishHeight;
  const capped = upper || !partOfBuilding;
  const shaftHeight = capped ? car.height + 0.44 : lift.rise - 0.06;
  const trackDepth = 0.17;
  const carFront = -0.19;
  const station = new THREE.Group();
  station.name = "floor-freight-lift";
  station.position.set(x, base, front);
  plan.add(station);

  const solids: THREE.Mesh[] = [];
  const shell = "#899397";
  for (const side of [-1, 1])
    solids.push(
      box(
        station,
        [wall, shaftHeight, depth - trackDepth],
        [
          (side * (width - wall)) / 2,
          shaftHeight / 2,
          (rear - front - trackDepth) / 2,
        ],
        shell,
      ),
    );
  solids.push(
    box(
      station,
      [width - 2 * wall, shaftHeight, wall],
      [0, shaftHeight / 2, rear - front + wall / 2],
      shell,
    ),
  );
  if (capped) {
    const cap = box(
      station,
      [width, 0.14, depth],
      [0, shaftHeight + 0.07, -depth / 2],
      "#828e91",
    );
    cap.name = "freight-lift-shaft-cap";
    solids.push(cap);
  }
  const fasciaHeight = shaftHeight - door.height;
  solids.push(
    box(
      station,
      [width, fasciaHeight, trackDepth],
      [0, door.height + fasciaHeight / 2, -trackDepth / 2],
      shell,
    ),
  );
  const shoulder = (width - door.width) / 2;
  for (const side of [-1, 1]) {
    solids.push(
      box(
        station,
        [shoulder, door.height, 0.052],
        [(side * (door.width + shoulder)) / 2, door.height / 2, -0.026],
        shell,
      ),
    );
    solids.push(
      box(
        station,
        [0.058, door.height, 0.07],
        [side * (door.width / 2 + 0.029), door.height / 2, 0.017],
        "#52676e",
      ),
    );
  }
  const lintel = box(
    station,
    [door.width + 0.116, 0.32, 0.07],
    [0, door.height + 0.16, 0.017],
    "#52676e",
  );
  lintel.name = "freight-lift-head";
  solids.push(lintel);
  const sill = box(
    station,
    [door.width, 0.022, 0.035 - carFront],
    [0, -0.011, (0.035 + carFront) / 2],
    floorRouteColor,
    finish,
  );
  sill.name = "freight-lift-sill";
  floorSurfaceUV(sill);
  solids.push(sill);
  const trackCenters = [-0.138, -0.104, -0.07];
  for (const z of trackCenters) {
    box(station, [door.width, 0.002, 0.009], [0, 0, z], "#657477");
  }
  solids.push(
    floorPlaque(
      station,
      "freight-lift-sign",
      upper ? "货梯 · 02" : "货梯 · 01",
      [0, door.height + 0.17, 0.056],
      [1.42, 0.22],
      "wall",
    ),
  );
  box(
    station,
    [0.126, 0.31, 0.027],
    [door.width / 2 + 0.19, 1.19, 0.015],
    "#48575b",
  );
  const indicator = box(
    station,
    [0.078, 0.049, 0.008],
    [door.width / 2 + 0.19, 1.272, 0.031],
    upper ? "#46575d" : "#b0c7af",
  );
  if (!upper) indicator.material.emissive.set("#526650");
  box(
    station,
    [0.031, 0.039, 0.012],
    [door.width / 2 + 0.19, 1.14, 0.043],
    "#96acac",
  );

  const doors = new THREE.Group();
  doors.name = "freight-lift-landing-doors";
  station.add(doors);
  const leafWidth = door.width / (2 * trackCenters.length);
  const openTravel = upper ? 0 : 0.63;
  const openLeafFinishes = ["#66808a", "#7d9299", "#92a0a4"];
  for (const side of [-1, 1]) {
    // 停靠时保留各扇露出的门面，从门外能辨认套叠层门。
    for (const [index, z] of trackCenters.entries()) {
      const closed = (index + 0.5) * leafWidth;
      const pocket = (door.width + leafWidth) / 2;
      const x = side * THREE.MathUtils.lerp(closed, pocket, openTravel);
      const leaf = box(
        doors,
        [leafWidth - 0.004, door.height - 0.02, 0.028],
        [x, door.height / 2, z],
        upper ? "#acb4b5" : openLeafFinishes[index],
        { roughness: 0.46, metalness: 0.19 },
      );
      leaf.name = "freight-lift-landing-leaf";
      solids.push(leaf);
    }
  }
  if (!upper) {
    const cabin = new THREE.Group();
    cabin.name = "freight-lift-car";
    cabin.position.z = carFront - car.depth;
    station.add(cabin);
    const carFinish = "#a9b4b1";
    const deck = box(
      cabin,
      [car.width, 0.064, car.depth],
      [0, -0.032, car.depth / 2],
      floorRouteColor,
      finish,
    );
    deck.name = "freight-lift-car-deck";
    floorSurfaceUV(deck);
    solids.push(deck);
    const backPanel = box(
      cabin,
      [car.width + 0.09, car.height, 0.052],
      [0, car.height / 2, -0.026],
      carFinish,
    );
    backPanel.name = "freight-lift-car-back";
    solids.push(backPanel);
    for (const side of [-1, 1]) {
      solids.push(
        box(
          cabin,
          [0.046, car.height, car.depth],
          [(side * (car.width + 0.046)) / 2, car.height / 2, car.depth / 2],
          carFinish,
        ),
      );
      box(
        cabin,
        [0.031, 0.12, car.depth - 0.22],
        [side * (car.width / 2 - 0.015), 0.49, car.depth / 2],
        "#687679",
      );
      box(
        cabin,
        [0.014, 0.22, car.depth - 0.03],
        [side * (car.width / 2 - 0.005), 0.11, car.depth / 2],
        "#727e80",
      );
    }
    box(cabin, [car.width, 0.22, 0.018], [0, 0.11, 0.009], "#727e80");
    box(cabin, [car.width - 0.15, 0.12, 0.035], [0, 0.49, 0.018], "#687679");
    box(cabin, [0.32, 0.105, 0.016], [0, 1.86, 0.012], "#738388");
    solids.push(
      box(
        cabin,
        [car.width + 0.09, 0.09, car.depth],
        [0, car.height + 0.045, car.depth / 2],
        "#8d999b",
      ),
    );
    for (const side of [-1, 1]) {
      const light = box(
        cabin,
        [0.08, 0.018, car.depth - 0.55],
        [side * 0.66, car.height - 0.009, car.depth / 2],
        "#d7e1d5",
      );
      light.name = "freight-lift-car-light";
      light.material.emissive.set("#8b9685");
    }
  }
  if (!upper) {
    const turnZ = cargo.staging.center[1];
    const half = lift.routeWidth / 2;
    const gateEdge = cargo.gate.point[0] - cargo.gate.width / 2;
    floorPassageTile(
      plan,
      x - half,
      x + half,
      turnZ + half,
      front + 0.035,
      finish,
    ).name = "freight-lift-lower-approach";
    floorPassageTile(
      plan,
      x + half,
      gateEdge,
      turnZ + half,
      turnZ - half,
      finish,
    ).name = "freight-lift-lower-connection";
  } else {
    const { routeWidth, upperTurnZ, upperSpineX, upperCorridorEdge } = lift;
    const half = routeWidth / 2;
    floorPassageTile(
      plan,
      x - half,
      x + half,
      upperTurnZ + half,
      front + 0.035,
      finish,
    ).name = "freight-lift-upper-approach";
    floorPassageTile(
      plan,
      x + half,
      upperSpineX - half,
      upperTurnZ + half,
      upperTurnZ - half,
      finish,
    ).name = "freight-lift-upper-connection";
    floorPassageTile(
      plan,
      upperSpineX - half,
      upperSpineX + half,
      upperTurnZ + half,
      upperCorridorEdge,
      finish,
    ).name = "freight-lift-upper-corridor";
  }
  return solids;
}

function floorPlaque(
  parent: THREE.Group,
  name: string,
  title: string,
  position: SpacePoint,
  [width, height]: readonly [number, number],
  placement: "wall" | "reverse" | "ground",
  destinations?: string,
) {
  const pale = name === "floor-door-plaque";
  const background = pale
    ? "#d6d5c4"
    : name === "floor-egress-sign"
      ? "#376b56"
      : "#36494d";
  const ink = pale ? "#24363d" : "#eceadb";
  const rim = new THREE.MeshStandardMaterial({
    color: background,
    roughness: 0.82,
  });
  const face = rim.clone();
  const canvas =
    typeof document === "undefined" ? null : document.createElement("canvas");
  if (canvas) {
    canvas.width = 768;
    canvas.height = Math.round((canvas.width * height) / width);
    const ctx = canvas.getContext("2d");
    if (ctx) {
      const w = canvas.width;
      const h = canvas.height;
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = pale ? "#999f91" : "#849990";
      ctx.lineWidth = 3;
      ctx.strokeRect(7, 7, w - 14, h - 14);
      ctx.fillStyle = ink;
      ctx.textBaseline = "middle";
      ctx.textAlign = "center";
      const titleScale = destinations || placement === "ground" ? 0.64 : 0.55;
      ctx.font = `600 ${Math.round(h * titleScale)}px sans-serif`;
      ctx.fillText(title, w * (destinations ? 0.155 : 0.5), h * 0.53, w * 0.85);
      if (destinations) {
        ctx.beginPath();
        ctx.moveTo(w * 0.3, h * 0.18);
        ctx.lineTo(w * 0.3, h * 0.82);
        ctx.stroke();
        ctx.textAlign = "left";
        ctx.font = `600 ${Math.round(h * 0.28)}px sans-serif`;
        ctx.fillText("楼梯", w * 0.35, h * 0.32);
        ctx.fillText(`${destinations} →`, w * 0.35, h * 0.72, w * 0.6);
      }
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      face.color.set("#ffffff");
      face.map = map;
    }
  }
  // 把印字放在实体铭牌的正面材质上，避免贴片与铭牌在远处争抢深度。
  const plaque = new THREE.Mesh(
    new THREE.BoxGeometry(
      width,
      height,
      placement === "ground" ? 0.008 : 0.026,
    ),
    [rim, rim, rim, rim, face, rim],
  );
  plaque.name = name;
  plaque.position.set(...position);
  if (placement === "ground") plaque.rotation.x = -Math.PI / 2;
  if (placement === "reverse") plaque.rotation.y = Math.PI;
  parent.add(plaque);
  return plaque;
}

function floorToolCabinet(group: THREE.Group, item: FloorEquipment) {
  const {
    center: [x, z],
    width,
    height,
    depth,
  } = item;
  const casework = box(
    group,
    [width, height - 0.09, depth],
    [x, 0.14 + (height - 0.09) / 2, z],
    "#92998a",
  );
  casework.name = "floor-tool-cabinet";
  box(group, [width - 0.1, 0.09, depth - 0.075], [x, 0.095, z], "#535f59");
  const pitch = width / 3;
  const front = z + depth / 2;
  floorBayCorners(
    group,
    x,
    front + 0.64,
    width + 0.18,
    1.12,
    "#9aa4a6",
    "floor-tool-access",
  );
  for (const bay of [-1, 0, 1]) {
    const column = x + bay * pitch;
    const sections = bay < 1 ? 1 : 3;
    const panelHeight = (height - 0.21) / sections;
    for (let i = 0; i < sections; i++) {
      const y = 0.2 + (i + 0.5) * panelHeight;
      box(
        group,
        [pitch - 0.042, panelHeight - 0.027, 0.027],
        [column, y, front + 0.008],
        "#acaa93",
      );
      box(
        group,
        [0.13, 0.033, 0.035],
        [column + pitch * 0.28, y + (bay < 1 ? 0.08 : 0), front + 0.034],
        "#61675a",
      );
    }
  }
  return casework;
}

function floorBayCorners(
  group: THREE.Group,
  x: number,
  z: number,
  width: number,
  depth: number,
  color: string,
  name: string,
) {
  const marks = new THREE.Group();
  marks.name = name;
  marks.position.set(x, floorFinishHeight + 0.003, z);
  group.add(marks);
  for (const side of [-1, 1])
    for (const end of [-1, 1]) {
      const edgeX = side * (width / 2 - 0.025);
      const edgeZ = end * (depth / 2 - 0.035);
      box(marks, [0.26, 0.004, 0.036], [edgeX - side * 0.12, 0, edgeZ], color);
      box(
        marks,
        [0.036, 0.004, 0.16],
        [edgeX - side * 0.009, 0, edgeZ - end * 0.1],
        color,
      );
    }
}

function floorServiceCart(group: THREE.Group, item: FloorEquipment) {
  const {
    center: [x, z],
    width,
    height,
    depth,
  } = item;
  const cart = new THREE.Group();
  cart.position.set(x, 0.05, z);
  group.add(cart);
  const bedWidth = width - 0.44;
  const bedDepth = depth - 0.42;
  const frame = "#636d62";
  const paint = "#7a8578";
  const lower = 0.23;
  const upper = height - 0.22;
  const shelf = box(cart, [bedWidth, 0.05, bedDepth], [0, upper, 0], paint);
  shelf.name = "floor-service-cart";
  box(cart, [bedWidth, 0.06, bedDepth], [0, lower, 0], frame);
  for (const side of [-1, 1]) {
    const sideX = side * (bedWidth / 2 - 0.075);
    box(
      cart,
      [0.027, 0.034, bedDepth],
      [side * (bedWidth / 2 - 0.015), upper + 0.033, 0],
      paint,
    );
    for (const end of [-1, 1]) {
      const endZ = end * (bedDepth / 2 - 0.072);
      box(
        cart,
        [0.036, upper - lower, 0.036],
        [sideX, (upper + lower) / 2, endZ],
        frame,
      );
      box(cart, [0.047, 0.12, 0.05], [sideX, lower - 0.073, endZ], frame);
      const wheel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.061, 0.061, 0.041, 12),
        new THREE.MeshStandardMaterial({ color: "#383f3c", roughness: 0.91 }),
      );
      wheel.position.set(sideX, 0.061, endZ);
      wheel.rotation.z = Math.PI / 2;
      cart.add(wheel);
    }
    box(
      cart,
      [0.038, height - upper, 0.038],
      [
        bedWidth / 2 - 0.045,
        (height + upper) / 2,
        side * (bedDepth / 2 - 0.072),
      ],
      frame,
    );
  }
  box(
    cart,
    [0.045, 0.043, bedDepth - 0.114],
    [bedWidth / 2 - 0.045, height - 0.016, 0],
    "#4f5a52",
  );

  floorBayCorners(group, x, z, width, depth, "#b9a779", "floor-cart-parking");
  const sign = floorPlaque(
    group,
    "floor-cart-bay",
    "推车位",
    [x, 0.053, z + depth / 2 + 0.22],
    [0.84, 0.25],
    "ground",
  );
  return [shelf, sign];
}

function floorCableTray(
  group: THREE.Group,
  tray: NonNullable<FloorArea["tray"]>,
  wallFace: number,
) {
  const {
    center: [x, z],
    width,
    height,
    depth,
  } = tray;
  const rails = [-1, 1].map((side) => {
    const lineZ = z + side * (depth / 2 - 0.021);
    const rail = box(
      group,
      [width, 0.088, 0.042],
      [x, height, lineZ],
      "#788581",
      { metalness: 0.26, roughness: 0.68 },
    );
    rail.name = "floor-tray-rail";
    for (const end of [-1, 1]) {
      box(
        group,
        [0.045, 0.103, 0.054],
        [x + end * (width / 2 - 0.012), height, lineZ],
        "#657477",
        {
          metalness: 0.27,
          roughness: 0.7,
        },
      ).name = "floor-tray-end";
    }
    return rail;
  });
  const spacing = 0.29;
  const count = Math.floor(width / spacing);
  const rungs = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.042, 0.03, depth - 0.078),
    new THREE.MeshStandardMaterial({
      color: "#98a19a",
      roughness: 0.7,
      metalness: 0.22,
    }),
    count,
  );
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < count; i++)
    rungs.setMatrixAt(
      i,
      matrix.makeTranslation(
        x + (i - (count - 1) / 2) * spacing,
        height - 0.025,
        z,
      ),
    );
  rungs.instanceMatrix.needsUpdate = true;
  rungs.name = "floor-tray-rungs";
  group.add(rungs);
  const armDepth = z + depth / 2 - wallFace;
  for (const fraction of [-0.46, -0.23, 0, 0.23, 0.46]) {
    const supportX = x + fraction * width;
    const plate = box(
      group,
      [0.15, 0.34, 0.045],
      [supportX, height - 0.17, wallFace + 0.02],
      "#6f7c7f",
    );
    plate.name = "floor-tray-mount";
    for (const level of [-0.282, -0.056])
      box(
        group,
        [0.032, 0.032, 0.017],
        [supportX + 0.05, height + level, wallFace + 0.047],
        "#9aa6a9",
      );
    box(
      group,
      [0.082, 0.061, armDepth],
      [supportX, height - 0.072, wallFace + armDepth / 2],
      "#818d85",
    );
    const brace = box(
      group,
      [0.054, 0.045, Math.hypot(armDepth * 0.7, 0.21)],
      [supportX, height - 0.191, wallFace + armDepth * 0.35],
      "#707e77",
    );
    brace.rotation.x = -Math.atan2(0.21, armDepth * 0.7);
  }
  return rails;
}

function floorPowerInspectionShelf(
  group: THREE.Group,
  x: number,
  wall: number,
) {
  const width = 2.3;
  const depth = 0.59;
  const top = box(
    group,
    [width, 0.065, depth],
    [x, 0.975, wall + depth / 2 - 0.01],
    "#667577",
  );
  top.name = "floor-power-inspection-shelf";
  box(group, [1.05, 0.075, 0.15], [x, 2.05, wall + 0.075], "#69787a").name =
    "floor-inspection-task-light";
  box(group, [0.97, 0.014, 0.1], [x, 2.008, wall + 0.09], "#d6d5bf");
  for (const side of [-1, 1]) {
    const bracketX = x + side * (width / 2 - 0.23);
    box(group, [0.12, 0.37, 0.045], [bracketX, 0.746, wall + 0.019], "#647173");
    const brace = box(
      group,
      [0.055, 0.051, 0.52],
      [bracketX, 0.792, wall + 0.23],
      "#657173",
    );
    brace.rotation.x = -0.68;
  }
  return top;
}

function floorBench(
  group: THREE.Group,
  x: number,
  z: number,
  width: number,
  depth: number,
  height: number,
  staging: boolean,
) {
  const worktop = box(
    group,
    [width, 0.087, depth],
    [x, height + 0.0065, z],
    staging ? "#939084" : "#655f52",
  );
  worktop.name = staging ? "floor-staging-worktop" : "floor-repair-worktop";
  const surface = height + 0.05;
  const details = [worktop];
  if (staging) {
    for (const [offset, span, tall] of [
      [-0.91, 0.94, 0.43],
      [0.28, 0.73, 0.32],
    ]) {
      const body = box(
        group,
        [span, tall, depth * 0.7],
        [x + offset, surface + tall / 2, z],
        "#77796b",
      );
      body.name = "floor-staging-case";
      const lid = box(
        group,
        [span + 0.024, 0.045, depth * 0.7 + 0.024],
        [x + offset, surface + tall + 0.0225, z],
        "#686e66",
      );
      for (const end of [-1, 1])
        box(
          group,
          [0.055, 0.11, 0.035],
          [
            x + offset + (end * span) / 3,
            surface + tall - 0.035,
            z + depth * 0.355,
          ],
          "#a3a39a",
        );
      details.push(body, lid);
    }
  } else {
    box(
      group,
      [width * 0.76, 0.025, depth * 0.38],
      [x, surface + 0.0125, z + depth * 0.16],
      "#647872",
    ).name = "floor-repair-mat";
    const organizer = box(
      group,
      [width * 0.66, 0.23, depth * 0.16],
      [x + width * 0.08, surface + 0.115, z - depth * 0.24],
      "#626f71",
    );
    organizer.name = "floor-repair-organizer";
    for (const offset of [-0.23, 0, 0.23])
      box(
        group,
        [0.024, 0.066, depth * 0.15],
        [x + width * (0.08 + offset), surface + 0.247, z - depth * 0.24],
        "#778584",
      );
    const postX = x + width / 2 - 0.09;
    const lampZ = z + depth * 0.22;
    box(group, [0.11, 0.034, 0.16], [postX, surface + 0.017, lampZ], "#515f61");
    box(
      group,
      [0.041, 0.49, 0.045],
      [postX, surface + 0.255, lampZ],
      "#707e7e",
    );
    const lamp = box(
      group,
      [0.56, 0.05, 0.09],
      [postX - 0.245, surface + 0.505, lampZ],
      "#69777a",
    );
    lamp.name = "floor-repair-task-light";
    box(
      group,
      [0.48, 0.012, 0.075],
      [postX - 0.245, surface + 0.477, lampZ],
      "#d6d5bf",
    );
    details.push(organizer, lamp);
  }
  const legs = height - 0.087;
  for (const side of [-1, 1])
    for (const end of [-1, 1])
      box(
        group,
        [0.085, legs, 0.085],
        [
          x + side * (width / 2 - 0.12),
          0.05 + legs / 2,
          z + end * (depth / 2 - 0.12),
        ],
        "#64726f",
      );
  box(
    group,
    [width - 0.24, 0.045, depth - 0.24],
    [x, 0.05 + height * 0.38, z],
    "#666e68",
  );
  if (!staging) {
    const edge = width > depth ? depth / 2 - 0.065 : width / 2 - 0.065;
    box(
      group,
      [width - 0.17, 0.27, depth - 0.17],
      [x, height - 0.18, z],
      "#7b827b",
    );
    if (width > depth)
      box(
        group,
        [width * 0.44, 0.029, 0.046],
        [x, height - 0.17, z + edge],
        "#a4a69b",
      );
    else
      box(
        group,
        [0.046, 0.029, depth * 0.44],
        [x - edge, height - 0.17, z],
        "#a4a69b",
      );
  }
  return details;
}

const floorCabinets = {
  rack: { body: "#2c3035", door: "#24292f", accent: "#586269" },
  ups: { body: "#64727a", door: "#485960", accent: "#7b8a8e" },
  battery: { body: "#626b63", door: "#525f56", accent: "#8e988b" },
  switchgear: { body: "#969b91", door: "#a7aa9d", accent: "#717e78" },
} as const;

type PowerCabinetKind = Exclude<keyof typeof floorCabinets, "rack">;

function powerCabinetPull(
  group: THREE.Group,
  x: number,
  y: number,
  front: number,
  length: number,
  vertical = false,
) {
  const mount = "#3e4848";
  for (const side of [-1, 1]) {
    const offset = (side * (length - 0.02)) / 2;
    box(
      group,
      [0.024, 0.024, 0.021],
      [x + (vertical ? 0 : offset), y + (vertical ? offset : 0), front - 0.022],
      mount,
    );
  }
  box(
    group,
    vertical ? [0.021, length, 0.014] : [length, 0.021, 0.014],
    [x, y, front - 0.008],
    "#8e9a99",
    { roughness: 0.53, metalness: 0.28 },
  ).name = "floor-cabinet-pull";
}

function powerCabinetVent(
  group: THREE.Group,
  front: number,
  y: number,
  width: number,
  height: number,
  count: number,
) {
  box(group, [width, height, 0.012], [0, y, front - 0.029], "#303c3c").name =
    "floor-cabinet-vent";
  const louvers = new THREE.InstancedMesh(
    new THREE.BoxGeometry(width - 0.038, (height / count) * 0.42, 0.016),
    new THREE.MeshStandardMaterial({ color: "#6c8182", roughness: 0.71 }),
    count,
  );
  const offset = new THREE.Vector3(0, 0, front - 0.016);
  const tilt = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(1, 0, 0),
    -0.39,
  );
  const scale = new THREE.Vector3(1, 1, 1);
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < count; i++) {
    offset.y = y + ((i - (count - 1) / 2) * (height - 0.012)) / count;
    louvers.setMatrixAt(i, matrix.compose(offset, tilt, scale));
  }
  louvers.instanceMatrix.needsUpdate = true;
  louvers.name = "floor-cabinet-louvers";
  group.add(louvers);
}

function floorPowerCabinet(
  group: THREE.Group,
  kind: PowerCabinetKind,
  x: number,
  z: number,
  width: number,
  depth: number,
  height: number,
): CampusLabelObstacle {
  const cabinet = new THREE.Group();
  cabinet.name = "floor-power-enclosure";
  cabinet.position.set(x, floorFinishHeight, z);
  group.add(cabinet);
  const palette = floorCabinets[kind];
  const front = depth / 2;
  const foot = 0.059;
  const crown = 0.035;
  const caseHeight = height - foot - crown;
  const mid = foot + caseHeight / 2;
  const caseSetback = 0.074;
  box(
    cabinet,
    [width, caseHeight, depth - caseSetback],
    [0, mid, -caseSetback / 2],
    palette.body,
  ).name = `floor-${kind}`;
  box(
    cabinet,
    [width, crown, depth - 0.006],
    [0, height - crown / 2, 0],
    palette.accent,
  ).name = "floor-cabinet-crown";
  box(
    cabinet,
    [width - 0.095, 0.042, depth - 0.11],
    [0, 0.021, -0.014],
    "#3d4744",
  );
  box(
    cabinet,
    [width - 0.11, 0.058, 0.055],
    [0, 0.035, front - 0.065],
    "#485350",
  ).name = "floor-cabinet-toe";
  for (const side of [-1, 1]) {
    const edgeX = side * (width / 2 - 0.026);
    box(
      cabinet,
      [0.052, caseHeight, 0.062],
      [edgeX, mid, front - 0.043],
      palette.body,
    ).name = "floor-cabinet-frame";
    for (const end of [-1, 1]) {
      const footX = side * (width / 2 - 0.088);
      const footZ = end * (depth / 2 - 0.082);
      box(cabinet, [0.105, foot, 0.106], [footX, foot / 2, footZ], "#6e797a", {
        metalness: 0.23,
      }).name = "floor-cabinet-foot";
    }
  }
  const doorWidth = width - 0.13;
  box(
    cabinet,
    [width - 0.105, caseHeight - 0.054, 0.023],
    [0, mid, front - 0.068],
    "#33403e",
  );
  const door = (bottom: number, top: number, color: string = palette.door) =>
    box(
      cabinet,
      [doorWidth, (top - bottom) * height, 0.04],
      [0, ((top + bottom) / 2) * height, front - 0.052],
      color,
    );
  const panel = (
    w: number,
    h: number,
    xp: number,
    yp: number,
    color: string,
    relief = 0,
  ) =>
    box(
      cabinet,
      [w, h, 0.012],
      [xp, yp * height, front - 0.027 + relief],
      color,
    );

  if (kind === "ups") {
    door(0.075, 0.947);
    panel(doorWidth * 0.83, height * 0.182, -0.013, 0.786, "#323f46");
    panel(
      doorWidth * 0.63,
      height * 0.102,
      -0.013,
      0.797,
      "#596e74",
      0.006,
    ).name = "floor-ups-display";
    for (const offset of [-0.07, 0, 0.07])
      panel(0.035, 0.017, offset - 0.013, 0.719, "#819092", 0.004);
    powerCabinetVent(
      cabinet,
      front,
      height * 0.23,
      doorWidth * 0.84,
      height * 0.222,
      8,
    );
    powerCabinetPull(
      cabinet,
      doorWidth * 0.365,
      height * 0.502,
      front,
      0.17,
      true,
    );
  } else if (kind === "battery") {
    door(0.888, 0.947, "#798579");
    for (let tier = 0; tier < 4; tier++) {
      const bottom = 0.139 + tier * 0.178;
      const color = tier % 2 ? "#556258" : palette.door;
      door(bottom, bottom + 0.164, color).name = "floor-battery-module";
      powerCabinetPull(
        cabinet,
        0,
        (bottom + 0.093) * height,
        front,
        doorWidth * 0.45,
      );
      panel(
        doorWidth * 0.17,
        0.022,
        -doorWidth * 0.329,
        bottom + 0.13,
        "#a1a699",
      );
    }
    door(0.061, 0.102, "#65716b");
  } else {
    door(0.718, 0.951, "#aeb0a3").name = "floor-switchgear-door";
    door(0.462, 0.703).name = "floor-switchgear-door";
    door(0.076, 0.447).name = "floor-switchgear-door";
    panel(doorWidth * 0.66, height * 0.087, -0.035, 0.827, "#5a6867").name =
      "floor-switchgear-meter";
    panel(doorWidth * 0.4, height * 0.052, -0.035, 0.827, "#7d8c8c", 0.006);
    panel(doorWidth * 0.39, height * 0.089, -0.044, 0.598, "#626d67");
    panel(doorWidth * 0.24, 0.027, -0.044, 0.212, "#8e9788");
    for (const level of [0.225, 0.588, 0.831])
      powerCabinetPull(
        cabinet,
        doorWidth * 0.385,
        level * height,
        front,
        0.092,
        true,
      );
  }
  return {
    frame: cabinet,
    bounds: new THREE.Box3(
      new THREE.Vector3(-width / 2, 0, -depth / 2),
      new THREE.Vector3(width / 2, height, depth / 2),
    ),
  };
}

function floorCabinet(
  group: THREE.Group,
  kind: keyof typeof floorCabinets,
  x: number,
  z: number,
  width: number,
  depth: number,
  height: number,
) {
  if (kind !== "rack")
    return floorPowerCabinet(group, kind, x, z, width, depth, height);
  const palette = floorCabinets.rack;
  const { roof, frontDoor } = roomDefinition.rack.enclosure;
  const base = roomFloorSurfaceY;
  const feet = 0.055;
  const bottom = base + feet;
  const top = height - roof.thickness / 2;
  const front = z + frontDoor.hingeZ;
  const body = box(
    group,
    [width, top - bottom, depth],
    [x, (top + bottom) / 2, z],
    palette.body,
  );
  body.name = `floor-${kind}`;
  box(
    group,
    [width - 0.075, feet - 0.005, depth - 0.09],
    [x, base + feet / 2, z],
    "#353b40",
  );
  box(group, [width, roof.thickness, depth], [x, height, z], roof.color).name =
    "floor-rack-roof";
  for (const entryX of roof.entryXs)
    box(
      group,
      [roof.entryWidth, 0.006, roof.entryDepth],
      [x + entryX, height + roof.thickness / 2 + 0.003, z + roof.entryZ],
      roof.brushColor,
    );
  box(
    group,
    [frontDoor.width, height - 0.11, 0.025],
    [x, base + height * 0.5, front],
    palette.door,
  );
  const face = (w: number, h: number, y: number, color: string, offset = 0) =>
    box(
      group,
      [w, h, 0.014],
      [x + offset, base + height * y, front + 0.014],
      color,
    );
  for (const y of [0.2, 0.41, 0.62, 0.79])
    face(width * 0.62, 0.025, y, palette.accent);
  face(0.03, height * 0.11, 0.56, palette.accent, width * 0.38);
  return body;
}

function floorDoor(
  group: THREE.Group,
  { x, z, width, height }: FloorArea["doorway"],
  room: boolean,
  finish: ReturnType<typeof floorFinishes>,
) {
  if (room) {
    const fixture = new THREE.Group();
    fixture.position.fromArray(entranceFixture.position);
    group.add(fixture);
    buildEntrance(fixture);
    return;
  }
  const sill = box(
    group,
    [width - 0.012, 0.02, 0.258],
    [x, floorFinishHeight - 0.007, z],
    floorRouteColor,
    finish,
  );
  sill.name = "floor-door-sill";
  floorSurfaceUV(sill);
  const frame = "#607779";
  for (const side of [-1, 1])
    box(
      group,
      [0.074, height, 0.238],
      [x + side * (width / 2 + 0.035), 0.05 + height / 2, z],
      frame,
    );
  box(group, [width + 0.146, 0.084, 0.238], [x, height + 0.054, z], frame);
  const leaf = new THREE.Group();
  leaf.position.set(x - width / 2 + 0.025, 0.052, z + 0.084);
  leaf.rotation.y = -Math.PI / 2;
  group.add(leaf);
  const leafWidth = Math.min(1, width - 0.06);
  box(
    leaf,
    [leafWidth, height - 0.08, 0.049],
    [leafWidth / 2, (height - 0.08) / 2, 0],
    "#596e72",
  );
  box(
    leaf,
    [leafWidth - 0.09, 0.25, 0.013],
    [leafWidth / 2, 0.16, -0.029],
    "#7d8c8b",
    { metalness: 0.21 },
  );
  box(leaf, [0.14, 0.027, 0.048], [leafWidth - 0.15, 1.01, -0.048], "#a6aaa1", {
    metalness: 0.27,
  });
}

function floorApproach(
  plan: THREE.Group,
  x: number,
  width: number,
  start: number,
  end: number,
  finish: ReturnType<typeof floorFinishes>,
  thresholdY: number,
) {
  const thickness = 0.034;
  const length = end - start;
  const access = box(
    plan,
    [width, thickness, length],
    [x, (corridorFinishHeight + thresholdY - thickness) / 2, (start + end) / 2],
    floorRouteColor,
    finish,
  );
  const positions = access.geometry.getAttribute("position");
  for (let i = 0; i < positions.count; i++)
    positions.setY(
      i,
      positions.getY(i) +
        (positions.getZ(i) / length) * (thresholdY - corridorFinishHeight),
    );
  access.geometry.computeVertexNormals();
  access.name = "floor-door-approach";
  floorSurfaceUV(access);
  return access;
}

function floorServiceAisle(
  group: THREE.Group,
  floor: THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>,
  area: FloorArea,
  shelf?: ReturnType<typeof floorPowerInspectionShelf>,
) {
  const { equipment, doorway, serviceAisle } = area;
  if (!serviceAisle) return;
  const ups = equipment.find(({ kind }) => kind === "ups");
  const battery = equipment.find(({ kind }) => kind === "battery");
  if (!ups || !battery) return;
  const half = serviceAisle.accessWidth / 2;
  const gap =
    (ups.center[0] + ups.width / 2 + battery.center[0] - battery.width / 2) / 2;
  const rear = Math.min(
    ...equipment.map(({ center, depth }) => center[1] - depth / 2),
  );
  const front =
    Math.max(...equipment.map(({ center, depth }) => center[1] + depth / 2)) +
    0.12;
  const left =
    Math.min(...equipment.map(({ center, width }) => center[0] - width / 2)) -
    0.12;
  const right =
    Math.max(...equipment.map(({ center, width }) => center[0] + width / 2)) +
    0.12;
  const turnStart = doorway.z + (rear - doorway.z) * 0.19;
  const turnEnd = doorway.z + (rear - doorway.z) * 0.47;
  const stop = front + serviceAisle.frontDepth;
  const { width, depth } = floor.geometry.parameters;
  const outside = right + 0.18;
  const aisleEdge = outside + serviceAisle.accessWidth;
  let rightSide = [
    [right, front],
    [right, stop],
  ];
  if (shelf && aisleEdge < width / 2 - 0.17) {
    const shelfSize = shelf.geometry.parameters;
    const end = shelf.position.z + shelfSize.depth / 2 + 0.18;
    const aisleCenter = (outside + aisleEdge) / 2;
    if (
      end < front &&
      Math.abs(aisleCenter - shelf.position.x) < shelfSize.width / 2
    )
      rightSide = [
        [outside, front],
        [outside, end],
        [aisleEdge, end],
        [aisleEdge, stop],
      ];
  }
  const mouth = doorway.width / 2;
  const sillEnd = doorway.z + 0.13;
  const points = [
    [doorway.x - mouth, doorway.z],
    [doorway.x + mouth, doorway.z],
    [doorway.x + mouth, sillEnd],
    [doorway.x + half, turnStart],
    [gap + half, turnEnd],
    [gap + half, front],
    ...rightSide,
    [left, stop],
    [left, front],
    [gap - half, front],
    [gap - half, turnEnd],
    [doorway.x - half, turnStart],
    [doorway.x - mouth, sillEnd],
  ];
  const addSurface = (
    polygon: number[][],
    name: string,
    material: THREE.MeshStandardMaterial,
  ) => {
    const shape = new THREE.Shape(
      polygon.map(([x, z]) => new THREE.Vector2(x, -z)),
    );
    const mesh = new THREE.Mesh(
      new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2),
      material,
    );
    mesh.name = name;
    mesh.position.y = floorFinishHeight;
    group.add(mesh);
    floorSurfaceUV(mesh);
  };

  // 两种明度共用地砖，以两块齐平的顶面拼接，保持通道的位置与净空。
  const index = floor.geometry.getIndex()!.array;
  const normals = floor.geometry.getAttribute("normal");
  const sides: number[] = [];
  for (let i = 0; i < index.length; i += 3) {
    if (normals.getY(index[i]) < 0.5)
      sides.push(index[i], index[i + 1], index[i + 2]);
  }
  floor.geometry.setIndex(sides);
  floor.geometry.clearGroups();
  const [start, ...boundary] = points;
  addSurface(
    [
      [-width / 2, -depth / 2],
      start,
      ...boundary.toReversed(),
      [width / 2, -depth / 2],
      [width / 2, depth / 2],
      [-width / 2, depth / 2],
    ],
    "floor-room-finish-surround",
    floor.material,
  );
  const route = floor.material.clone();
  route.color.set(floorRouteColor);
  addSurface(points, "floor-service-aisle", route);
}

function floorGrilleBands(group: THREE.Group) {
  for (const {
    position: [x, , z],
    span,
    count,
  } of floorGrilleRows) {
    const depth = floorGrilleSettings.depth;
    box(group, [span, 0.006, depth], [x, 0.053, z], "#435456");
    const step = span / count;
    for (let joint = 1; joint < count; joint++)
      box(
        group,
        [0.017, 0.006, depth],
        [x - span / 2 + joint * step, 0.059, z],
        "#738382",
      );
    for (const offset of [-0.31, -0.12, 0.12, 0.31])
      box(
        group,
        [span - 0.03, 0.005, 0.019],
        [x, 0.061, z + depth * offset],
        "#5e716f",
      );
  }
}

function floorRoomFixtures(
  group: THREE.Group,
  withSuspension: boolean,
  labelObstacles: CampusLabelObstacle[],
) {
  for (const fixture of roomDefinition.room.fixtures) {
    if (
      fixture.kind !== "cable-tray" &&
      fixture.kind !== "exit-sign" &&
      fixture.kind !== "emergency-light"
    )
      continue;
    const model = new THREE.Group();
    model.name = `floor-${fixture.id}`;
    model.position.fromArray(fixture.position);
    group.add(model);
    if (fixture.kind === "cable-tray") buildCableTray(model, withSuspension);
    else buildEntranceLighting(model, fixture.kind === "exit-sign");
    model.traverse((part) => {
      if (part instanceof THREE.Mesh) labelObstacles.push(part);
    });
  }
}

export function createCampusGeometry(
  scope: CampusNode,
  children: CampusNode[],
  shadow = contactMaterial(),
  partOfBuilding = false,
) {
  const plan = new THREE.Group();
  const [width, , depth] = scope.size;
  const site = scope.kind === "campus";
  const building = scope.kind === "building";
  const floorPlan = campusFloorPlan(scope.id);
  let stairLanding: THREE.Group | undefined;
  const floorFinish = floorPlan && floorFinishes();
  const wallContact = floorPlan && floorContactFinish();
  const upstairs = scope.kind === "floor" && scope.origin[1] > 0;
  const lift = scope.parent ? campusFreightLift(scope.parent) : null;
  const openings = upstairs && floorPlan ? [stairOpening(floorPlan.stair)] : [];
  if (upstairs && lift) openings.push(freightOpening(lift));
  const front =
    partOfBuilding && upstairs
      ? {
          edge:
            Math.max(
              ...children.map((child) => child.origin[2] + child.size[2] / 2),
            ) + 0.22,
          group: new THREE.Group(),
        }
      : undefined;
  if (front) {
    front.group.name = "upper-floor-section-front";
    plan.add(front.group);
  }
  const section = building ? buildingSection(plan, scope, children) : null;
  const sitePlan = campusSitePlan(scope.id);
  const labelObstacles: CampusLabelObstacle[] = [];
  const siteAccess = new Map<string, ReturnType<typeof siteSurface>>();
  const pavingThickness = 0.09;
  const outdoorPaving = site
    ? {
        map: surfaceTexture(
          (u, v, grain) => {
            const nearJoint = Math.min(
              Math.abs(u * 3 - Math.round(u * 3)),
              Math.abs(v * 3 - Math.round(v * 3)),
            );
            const seal =
              1 - THREE.MathUtils.smoothstep(nearJoint, 0.002, 0.014);
            const aggregate =
              5 *
              Math.sin(u * 16 * Math.PI + Math.cos(v * 14 * Math.PI)) *
              Math.sin(v * 19 * 2 * Math.PI - u * 4 * Math.PI);
            const marks =
              3.6 * Math.cos(u * 6 * Math.PI) * Math.cos(v * 8 * Math.PI);
            const light =
              226 + (grain - 0.5) * 21 + aggregate + marks - seal * 28;
            return [light + 2, light, light - 3, 255];
          },
          384,
          384,
        ),
        roughness: 0.94,
      }
    : undefined;
  if (outdoorPaving)
    outdoorPaving.map.wrapS = outdoorPaving.map.wrapT = THREE.RepeatWrapping;
  const siteGround = site
    ? {
        map: surfaceTexture((u, v, grain) => {
          const light = 217 + (concreteSurface(u, v, grain) - 226) * 0.64;
          return [light, light, light, 255];
        }),
        roughness: 0.98,
      }
    : undefined;
  if (siteGround)
    siteGround.map.wrapS = siteGround.map.wrapT = THREE.RepeatWrapping;
  if (!partOfBuilding) {
    if (floorPlan) {
      floorDeck(plan, width, depth, -0.2, 0.3, "#81878a", openings);
    } else {
      const slab = box(
        plan,
        [
          width + (building ? 1.5 : 0),
          site ? 0.12 : 0.3,
          depth + (building ? 1.5 : 0),
        ],
        [0, site ? -0.11 : building ? -0.7 : -0.2, 0],
        site ? "#666754" : building ? "#62675f" : "#85877d",
        siteGround,
      );
      if (site) surfaceUV(slab, width, depth);
      else outline(slab, building ? "#78847f" : "#777f78");
    }
  }
  let powerRoute: THREE.Line | undefined;
  if (sitePlan) {
    siteRoads(plan, sitePlan);
    powerRoute = backupPowerConnection(plan, sitePlan.backup);
    addCampusCoolingConnection(plan);
    siteLandscape(plan);
    for (const zone of sitePlan.zones) {
      const apron = siteSurface(
        plan,
        zone.access,
        "#797d74",
        (yardLevel - pavingThickness) / 2,
        outdoorPaving,
        pavingThickness,
      );
      const alongZ = zone.kind === "heat";
      const downhill = alongZ
        ? 1
        : Math.sign(sitePlan.serviceRoad.center[0] - zone.access.center[0]);
      const vertices = apron.geometry.getAttribute("position");
      for (let i = 0; i < vertices.count; i++)
        vertices.setY(
          i,
          vertices.getY(i) -
            (downhill *
              yardLevel *
              (alongZ ? vertices.getZ(i) : vertices.getX(i))) /
              (alongZ ? zone.access.depth : zone.access.width),
        );
      apron.geometry.computeVertexNormals();
      siteAccess.set(zone.id, apron);
    }
    labelObstacles.push(...siteAccess.values());
  } else if (floorPlan) {
    floorDeck(
      plan,
      scope.size[0] - 0.06,
      scope.size[2] - 0.06,
      -0.0255,
      0.075,
      "#838a8c",
      openings,
      front,
      floorConcreteFinish(),
      { ...floorFinish!, color: floorFinishColor },
    );
    const { center, width, depth } = floorPlan.corridor;
    const corridor = box(
      plan,
      [width, 0.025, depth],
      [center[0], corridorFinishHeight - 0.0125, center[1]],
      floorRouteColor,
      floorFinish ?? undefined,
    );
    corridor.name = "floor-corridor";
    floorSurfaceUV(corridor);
    const corridorBack = center[1] - depth / 2;
    const wallFace =
      -scope.size[2] / 2 + floorRearWallInset + floorRearWallThickness / 2;
    const edgeFill = box(
      plan,
      [width, 0.025, corridorBack - wallFace],
      [center[0], corridorFinishHeight - 0.0125, (corridorBack + wallFace) / 2],
      floorRouteColor,
      floorFinish!,
    );
    edgeFill.name = "floor-corridor-wall-edge";
    floorSurfaceUV(edgeFill);
    floorWallContact(
      plan,
      wallContact!,
      center[0],
      wallFace + 0.025,
      corridorFinishHeight,
      width,
      0,
    );
    stairLanding = floorStair(
      plan,
      floorPlan.stair,
      center[1] + depth / 2,
      upstairs,
      partOfBuilding,
      floorFinish!,
      labelObstacles,
    );
    const entrance =
      scope.origin[1] === 0 && scope.parent
        ? campusBuildingEntrance(scope.parent)
        : null;
    floorEnvelope(plan, scope.size[0], scope.size[2], entrance, front);
    const equipmentAccess = scope.parent && campusEquipmentAccess(scope.parent);
    if (equipmentAccess && scope.id === equipmentAccess.floorId) {
      labelObstacles.push(
        ...floorEquipmentRoute(plan, equipmentAccess, floorFinish!, shadow),
        ...equipmentDoor(
          plan,
          equipmentAccess.gate,
          partOfBuilding,
        ).children.filter(
          (part): part is THREE.Mesh => part instanceof THREE.Mesh,
        ),
      );
    }
    if (lift && equipmentAccess)
      labelObstacles.push(
        ...floorFreightLift(
          plan,
          lift,
          equipmentAccess,
          upstairs,
          partOfBuilding,
          floorFinish!,
        ),
      );
    labelObstacles.push(
      floorPlaque(
        plan,
        "floor-stair-direction",
        scope.name.replace(/\s*层$/u, ""),
        [floorPlan.stair.center[0], 0.948, -scope.size[2] / 2 + 0.198],
        [2.68, 0.63],
        "wall",
        children.map(({ name }) => name).join(" · "),
      ),
    );
    labelObstacles.push(
      floorPlaque(
        plan,
        "floor-egress-sign",
        upstairs ? "← 疏散楼梯" : "← 安全出口",
        [-10.75, 1.01, wallFace + 0.015],
        [1.38, 0.3],
        "wall",
      ),
    );
    if (entrance) {
      const [edge, , z] = entrance.point;
      const corridorEdge = center[0] - width / 2;
      const threshold = box(
        plan,
        [corridorEdge - edge, 0.04, entrance.width],
        [(edge + corridorEdge) / 2, corridorFinishHeight - 0.02, z],
        floorRouteColor,
        floorFinish!,
      );
      threshold.name = "floor-building-threshold";
      floorSurfaceUV(threshold);
      labelObstacles.push(threshold);
    }
  }
  const marks = children.map((child) => {
    const group = new THREE.Group();
    group.position.set(...child.origin);
    group.rotation.y = child.yaw;
    plan.add(group);
    const [w, h, d] = child.size;
    let pick: THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>;
    let floorFront: FloorFront | undefined;
    let floorStairLanding: THREE.Group | undefined;
    let access = siteAccess.get(child.id);
    const zone = sitePlan?.zones.find(({ id }) => id === child.id);
    const area = floorPlan?.areas.find(({ id }) => id === child.id);
    if (zone) {
      pick = siteSurface(
        group,
        { center: [0, 0], width: w, depth: d },
        zone.kind === "yard" ? "#777b74" : "#82837a",
        yardLevel - pavingThickness / 2,
        outdoorPaving,
        pavingThickness,
      );
      if (zone.kind === "yard" && access) {
        // 道口与场坪共用铺面和选中状态，跨接合线保持分格相位。
        floorSurfaceUV(pick);
        floorSurfaceUV(access);
        access.material.dispose();
        access.material = pick.material;
      }
      if (zone.kind === "yard" && sitePlan?.equipmentAccess)
        loadingYard(
          group,
          sitePlan.loading,
          sitePlan.equipmentAccess,
          zone.access,
          shadow,
          labelObstacles,
        );
      else if (sitePlan)
        outdoorEquipment(group, zone, sitePlan.backup, shadow, labelObstacles);
    } else if (site || building) {
      if (building) {
        const floor = createCampusGeometry(
          child,
          campusChildren(child.id),
          shadow,
          true,
        );
        floorFront = floor.front;
        floorStairLanding = floor.stairLanding;
        group.add(floor.plan);
        labelObstacles.push(...floor.labelObstacles);
        exposedFloorStructure(group, w, d, floor.openings, floorFront);
        pick = box(group, [w, 0.58, d], [0, -0.24, 0], "#6ec9d1");
      } else {
        contactShadow(group, shadow, w + 2.2, d + 2.3, [0.32, 0.006, -0.28]);
        const equipmentAccess = sitePlan?.equipmentAccess;
        const gate =
          equipmentAccess?.buildingId === child.id
            ? equipmentAccess.gate
            : undefined;
        facade(
          group,
          w,
          h,
          d,
          campusChildren(child.id).length,
          gate ? equipmentAccess! : undefined,
        );
        if (equipmentAccess && gate) {
          labelObstacles.push(
            equipmentApron(group, equipmentAccess, outdoorPaving!),
          );
          labelObstacles.push(
            ...floorEquipmentRoute(
              group,
              equipmentAccess,
              floorFinishes(),
              shadow,
              true,
            ),
          );
          receivingInterior(group, equipmentAccess);
          labelObstacles.push(
            ...equipmentDoor(group, gate).children.filter(
              (part): part is THREE.Mesh => part instanceof THREE.Mesh,
            ),
          );
        }
        const entrance = campusBuildingEntrance(child.id);
        if (entrance && sitePlan?.entrance) {
          const { mainRoad } = sitePlan;
          const roadEdge = mainRoad.center[1] - mainRoad.depth / 2;
          access = buildingEntrance(
            group,
            entrance,
            d,
            roadEdge - sitePlan.entrance.point[2],
            labelObstacles,
          );
        }
        pick = box(group, [w, h, d], [0, h / 2, 0], "#6ec9d1");
      }
      pick.material.transparent = true;
      pick.material.opacity = 0;
      pick.material.depthWrite = false;
    } else {
      const room = child.kind === "room";
      pick = box(
        group,
        [w, 0.1, d],
        [0, room ? roomFloorSurfaceY - 0.05 : 0, 0],
        floorFinishColor,
        floorFinish ?? undefined,
      );
      pick.name = "floor-room-finish";
      floorSurfaceUV(pick);
      if (room) {
        const power = createRoomPowerCabinetPreview(
          (parent, size, position, color, metalness) =>
            box(parent, size, position, color, { metalness: metalness ?? 0.2 }),
        );
        labelObstacles.push({
          frame: group,
          bounds: new THREE.Box3().setFromObject(power),
        });
        group.add(power);
        const cabinet = createCoolingCabinet(false);
        cabinet.position.fromArray(coolingAirUnit.position);
        group.add(cabinet);
        const offset = new THREE.Vector3(...coolingAirUnit.position);
        const half = new THREE.Vector3(...coolingAirUnit.size).multiplyScalar(
          0.5,
        );
        labelObstacles.push({
          frame: group,
          bounds: new THREE.Box3(offset.clone().sub(half), offset.add(half)),
        });
      }
      const cutWall = (
        width: number,
        depth: number,
        x: number,
        z: number,
        height = 0.72,
      ) => {
        const longX = width > depth;
        const floorY = room ? roomFloorSurfaceY : floorFinishHeight;
        const wall = box(
          group,
          [width, height, depth],
          [x, floorY + height / 2, z],
          interiorWallColor,
        );
        wall.name = "floor-interior-wall";
        box(
          group,
          [width + (longX ? 0 : 0.04), 0.035, depth + (longX ? 0.04 : 0)],
          [x, floorY + 0.0175 + height, z],
          "#949c9e",
        );
        for (const side of [-1, 1]) {
          if (room && side > 0 && (longX ? z < 0 : x < 0)) continue;
          box(
            group,
            longX ? [width - 0.037, 0.12, 0.022] : [0.022, 0.12, depth - 0.037],
            longX
              ? [x, 0.11, z + side * (depth / 2 + 0.009)]
              : [x + side * (width / 2 + 0.009), 0.11, z],
            "#828e93",
          );
        }
        if (wallContact) {
          const side = (longX ? z : x) > 0 ? -1 : 1;
          floorWallContact(
            group,
            wallContact,
            longX ? x : x + side * (width / 2 + 0.02),
            longX ? z + side * (depth / 2 + 0.02) : z,
            floorY,
            (longX ? width : depth) - 0.04,
            longX ? (side > 0 ? 0 : Math.PI) : (side * Math.PI) / 2,
          );
        }
        if (longX && height > 1) {
          if (room) {
            for (let joint = -w / 2 + 0.3; joint < w / 2; joint += 1.4) {
              if (Math.abs(joint - x) >= width / 2 - 0.035) continue;
              box(
                group,
                [0.009, height - 0.19, 0.008],
                [joint, height / 2 + 0.096, z + depth / 2 + 0.0035],
                "#8b969a",
              );
            }
          } else {
            const seams = Math.ceil(width / 2.9);
            for (let i = 1; i < seams; i++)
              box(
                group,
                [0.021, height - 0.19, 0.014],
                [
                  x - width / 2 + (i * width) / seams,
                  height / 2 + 0.096,
                  z + depth / 2 + 0.004,
                ],
                "#9ca4a6",
              );
          }
        }
      };
      cutWall(w, 0.17, 0, d / 2, 0.46);
      cutWall(
        room ? roomWallThickness : 0.17,
        d - 0.18,
        -w / 2,
        0,
        room ? 0.9 : 0.72,
      );
      cutWall(0.17, d - 0.18, w / 2, 0);
      if (area) {
        const { doorway, equipment, tray } = area;
        const wallZ = -d / 2;
        const wallDepth = room ? roomWallThickness : 0.19;
        const openingTop = room
          ? entranceOpening.top
          : floorFinishHeight + doorway.height;
        const wallTop = room ? 3.12 : Math.max(2.69, openingTop + 0.13);
        if (room) {
          floorGrilleBands(group);
          // 预览的灯位与机房有别，分别按墙面朝向校准收边的呈色。
          addRoomWallBase(group, group, "#828e93", "#79858a");
          floorRoomFixtures(group, !partOfBuilding, labelObstacles);
        }
        const sides = [
          -w / 2,
          doorway.x - doorway.width / 2,
          doorway.x + doorway.width / 2,
          w / 2,
        ];
        for (const i of [0, 2]) {
          const span = sides[i + 1] - sides[i];
          cutWall(
            span,
            wallDepth,
            sides[i] + span / 2,
            wallZ,
            wallTop - (room ? roomFloorSurfaceY : floorFinishHeight),
          );
        }
        box(
          group,
          [doorway.width, wallTop - openingTop, wallDepth - 0.001],
          [doorway.x, (openingTop + wallTop) / 2, wallZ],
          interiorWallColor,
        );
        if (area.climate) {
          supportFloorPipework(group, child, scope, partOfBuilding);
          labelObstacles.push(
            supportIndoorServices(
              group,
              child,
              area.climate,
              -scope.size[2] / 2,
            ),
          );
        }
        floorDoor(group, doorway, room, floorFinish!);
        labelObstacles.push(
          floorDoorLight(
            group,
            doorway.x,
            (openingTop + wallTop) / 2 + 0.03,
            wallZ - wallDepth / 2,
            doorway.width * 0.57,
          ),
        );
        const plaqueWidth = 1.48;
        const jamb = doorway.width / 2 + 0.18 + plaqueWidth / 2;
        const preferredSide = tray && tray.center[0] > doorway.x ? -1 : 1;
        const preferredX = doorway.x + preferredSide * jamb;
        const plaqueX =
          Math.abs(preferredX) + plaqueWidth / 2 < w / 2
            ? preferredX
            : doorway.x - preferredSide * jamb;
        for (const side of [-1, 1])
          labelObstacles.push(
            floorPlaque(
              group,
              "floor-door-plaque",
              child.name,
              [plaqueX, 1.68, wallZ + side * (wallDepth / 2 + 0.013)],
              [plaqueWidth, 0.37],
              side === 1 ? "wall" : "reverse",
            ),
          );
        let inspectionShelf:
          ReturnType<typeof floorPowerInspectionShelf> | undefined;
        if (tray) {
          // 台面沿后墙靠右布置，离开大多数半剖方位的柜列投影。
          const inspectionX = w / 2 - 1.55;
          inspectionShelf = floorPowerInspectionShelf(
            group,
            inspectionX,
            wallZ + wallDepth / 2,
          );
          labelObstacles.push(
            ...floorCableTray(group, tray, doorway.z + 0.095),
            inspectionShelf,
            floorPlaque(
              group,
              "floor-power-layout-holder",
              "巡检台",
              [inspectionX, 1.53, wallZ + wallDepth / 2 + 0.011],
              [1.6, 0.8],
              "wall",
            ),
          );
        }
        const { fromZ, x } = area.access;
        access = floorApproach(
          plan,
          x,
          doorway.width,
          fromZ + floorPlan!.corridor.depth / 2,
          child.origin[2] + wallZ,
          floorFinish!,
          room ? roomFloorSurfaceY : floorFinishHeight,
        );
        labelObstacles.push(access, {
          frame: group,
          bounds: new THREE.Box3(
            new THREE.Vector3(sides[1], 0, doorway.z - 0.13),
            new THREE.Vector3(sides[2], openingTop, doorway.z + 0.13),
          ),
        });
        floorServiceAisle(group, pick, area, inspectionShelf);
        for (const item of equipment) {
          const { kind, width, height, depth, center, name, facing } = item;
          if (kind === "tools" || kind === "cart") {
            contactShadow(group, shadow, width + 0.19, depth + 0.24, [
              center[0] + 0.03,
              0.054,
              center[1] + 0.028,
            ]);
            if (kind === "tools")
              labelObstacles.push(floorToolCabinet(group, item));
            else labelObstacles.push(...floorServiceCart(group, item));
            continue;
          }
          const furniture = kind === "bench" || kind === "staging";
          const count =
            furniture || kind === "rack" ? 1 : Math.ceil(width / 0.88);
          if (count > 1) {
            contactShadow(group, shadow, width + 0.34, depth + 0.4, [
              center[0] + 0.06,
              floorFinishHeight + 0.004,
              center[1] + 0.053,
            ]);
            floorBayCorners(
              group,
              center[0],
              center[1] + depth / 2 + 0.86,
              width + 0.14,
              1.44,
              "#a0a9ab",
              "floor-service-area",
            );
            labelObstacles.push(
              floorPlaque(
                group,
                "floor-cabinet-group-mark",
                name.replace(/\s*柜列$/u, ""),
                [center[0], 0.053, center[1] + depth / 2 + 0.7],
                [2, 0.78],
                "ground",
              ),
            );
          }
          const pitch = width / count;
          for (let unit = 0; unit < count; unit++) {
            const x = center[0] + (unit - (count - 1) / 2) * pitch;
            const z = center[1];
            if (count === 1)
              contactShadow(group, shadow, pitch + 0.27, depth + 0.36, [
                x + 0.058,
                0.054,
                z + 0.054,
              ]);
            if (furniture)
              labelObstacles.push(
                ...floorBench(
                  group,
                  x,
                  z,
                  pitch - 0.07,
                  depth,
                  height,
                  kind === "staging",
                ),
              );
            else if (kind === "rack") {
              const cabinet = new THREE.Group();
              cabinet.position.set(x, 0, z);
              if (facing === -1) cabinet.rotation.y = Math.PI;
              group.add(cabinet);
              labelObstacles.push(
                floorCabinet(cabinet, kind, 0, 0, pitch, depth, height),
              );
            } else
              labelObstacles.push(
                floorCabinet(group, kind, x, z, pitch - 0.07, depth, height),
              );
          }
        }
      } else {
        box(group, [w, 0.6, 0.16], [0, 0.3, -d / 2], interiorWallColor);
      }
    }
    const border =
      zone?.kind === "yard" && access
        ? yardOutline(pick, access)
        : outline(pick, "#9ae1e7");
    border.visible = false;
    // 楼层名称沿柜列或工作台的外缘取空段，保留设备与通道的轮廓。
    const labelHeight = area ? 0.66 : 1.05;
    let labelDepth = 0;
    if (area) {
      let front = 0;
      let rear = 0;
      for (const { center, depth } of area.equipment) {
        front = Math.max(front, center[1] + depth / 2);
        rear = Math.min(rear, center[1] - depth / 2);
      }
      labelDepth =
        front <= -rear
          ? d / 2 - Math.min(1, (d / 2 - front) / 2)
          : (rear - d / 2) / 2;
    }
    // 靠通道一侧的名称贴在门洞到边墙的空段。
    let labelX = 0;
    if (area && labelDepth < 0) {
      const { x, width } = area.doorway;
      const side = x <= 0 ? 1 : -1;
      const openingEdge = x + (side * width) / 2;
      const wallEdge = (side * w) / 2;
      labelX = (openingEdge + wallEdge) / 2;
    }
    if (area?.serviceAisle) {
      // 把辅助区标签移到侧墙外，给走廊、通道和墙边巡检台留出画面。
      labelX = w / 2 + 0.6;
      labelDepth = 0;
    }
    const labelPoint = building
      ? new THREE.Vector3(w * 0.43, 0.04, d / 2 - 0.5)
      : zone?.kind === "heat"
        ? new THREE.Vector3(
            heatService.condenser.center[0] - group.position.x,
            1.79,
            heatService.condenser.center[1] - group.position.z,
          )
        : zone?.kind === "backup"
          ? new THREE.Vector3(
              sitePlan!.backup.boxCenter[0] - group.position.x,
              2.42,
              sitePlan!.backup.boxCenter[1] - group.position.z,
            )
          : new THREE.Vector3(
              labelX,
              zone ? 0.04 : site ? h + 0.8 : labelHeight,
              labelDepth,
            );
    return {
      child,
      pick,
      border,
      access,
      floorFront,
      floorStairLanding,
      labelPoint,
      labelOutward: area
        ? group.localToWorld(
            area.serviceAisle
              ? new THREE.Vector3(labelX + 1, labelHeight, labelDepth)
              : new THREE.Vector3(
                  labelX,
                  labelHeight,
                  labelDepth + Math.sign(labelDepth),
                ),
          )
        : undefined,
      point: group.localToWorld(labelPoint.clone()),
    };
  });
  const arrangeFloors = section
    ? (separated: boolean) => {
        section.visible = !separated;
        for (const [index, mark] of marks.entries()) {
          const group = mark.pick.parent!;
          group.position.y =
            mark.child.origin[1] + (separated ? index * 4.8 : 0);
          const depth = mark.child.size[2];
          const limit = separated
            ? depth / 2
            : (mark.floorFront?.edge ?? depth / 2);
          if (mark.floorFront) mark.floorFront.group.visible = separated;
          if (mark.floorStairLanding)
            mark.floorStairLanding.visible = separated;
          mark.pick.scale.z = (limit + depth / 2) / depth;
          mark.pick.position.z = (limit - depth / 2) / 2;
          mark.labelPoint.z = limit - 0.5;
          group.localToWorld(mark.point.copy(mark.labelPoint));
        }
      }
    : undefined;
  arrangeFloors?.(false);
  return {
    plan,
    marks,
    labelObstacles,
    arrangeFloors,
    front,
    stairLanding,
    openings,
    powerRoute,
  };
}
