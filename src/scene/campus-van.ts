import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { TessellateModifier } from "three/addons/modifiers/TessellateModifier.js";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import type { campusSitePlan, SpacePoint } from "../campus-layout.ts";

type Van = NonNullable<ReturnType<typeof campusSitePlan>>["loading"]["van"];

/** 原创厢式货车，轮拱与车头轮廓由装卸位的样板车型外廓生成。 */
export function buildCampusVan(
  vehicle: THREE.Group,
  { length, width, height, rearOverhang }: Van,
) {
  const rear = -rearOverhang;
  const front = rear + length;
  const half = width / 2;
  const skin = half - 0.12;
  const radius = 0.32;
  const arch = 0.425;
  const sill = 0.45;
  const rise = Math.asin((sill - radius) / arch);
  const axleX = [0, front - 0.91];
  const windshieldTop = [front - 1.53, height - 0.105] as const;
  const windshieldBottom = [front - 0.69, 1.24] as const;

  const taper = (x: number, y: number) =>
    0.105 * THREE.MathUtils.smoothstep(y, 1.43, height) +
    0.066 * THREE.MathUtils.smoothstep(x, front - 0.98, front) +
    0.045 * (1 - THREE.MathUtils.smoothstep(y, sill, 0.94));
  const sideFace = (
    x: number,
    y: number,
    side: number,
    offset: number,
  ): SpacePoint => [x, y, side * (skin + offset - taper(x, y))];
  const enamel = new THREE.MeshStandardMaterial({
    color: "#b9beb9",
    roughness: 0.46,
    metalness: 0.18,
  });
  const trim = new THREE.MeshStandardMaterial({
    color: "#38474b",
    roughness: 0.63,
  });
  const seal = new THREE.MeshStandardMaterial({
    color: "#2b383e",
    roughness: 0.6,
    side: THREE.DoubleSide,
  });
  const panelGap = new THREE.MeshStandardMaterial({
    color: "#596569",
    roughness: 0.71,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const glass = new THREE.MeshStandardMaterial({
    color: "#4d6672",
    roughness: 0.2,
    metalness: 0.23,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const rubber = new THREE.MeshStandardMaterial({
    color: "#2b2e2e",
    roughness: 0.94,
  });
  const steel = new THREE.MeshStandardMaterial({
    color: "#9aa5a7",
    roughness: 0.46,
    metalness: 0.41,
  });
  const optic = new THREE.MeshStandardMaterial({
    color: "#d9e2dc",
    roughness: 0.22,
    side: THREE.DoubleSide,
  });
  const lens = optic.clone();
  lens.emissive.set("#82939c");
  lens.emissiveIntensity = 0.22;
  const amber = new THREE.MeshStandardMaterial({
    color: "#ad763c",
    roughness: 0.38,
  });
  const red = new THREE.MeshStandardMaterial({
    color: "#8e3c3b",
    roughness: 0.36,
  });
  const part = (
    name: string,
    size: SpacePoint,
    position: SpacePoint,
    material: THREE.MeshStandardMaterial,
    corner = 0,
  ) => {
    const geometry = corner
      ? new RoundedBoxGeometry(...size, 3, corner)
      : new THREE.BoxGeometry(...size);
    const object = new THREE.Mesh(geometry, material);
    object.name = name;
    object.position.set(...position);
    vehicle.add(object);
    return object;
  };
  const seam = (
    name: string,
    points: SpacePoint[],
    material: THREE.MeshStandardMaterial,
  ) => {
    const nodes = points.map((point) => new THREE.Vector3(...point));
    const line = new THREE.CurvePath<THREE.Vector3>();
    for (let i = 1; i < nodes.length; i++)
      line.add(new THREE.LineCurve3(nodes[i - 1], nodes[i]));
    const mesh = new THREE.Mesh(
      new THREE.TubeGeometry(line, (points.length - 1) * 2, 0.007, 5, false),
      material,
    );
    mesh.name = name;
    vehicle.add(mesh);
  };

  const frontPanel = (
    name: string,
    points: [SpacePoint, SpacePoint, SpacePoint, SpacePoint],
    material: THREE.MeshStandardMaterial,
  ) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(points.flat(), 3),
    );
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    vehicle.add(mesh);
  };

  const silhouette = new THREE.Shape()
    .moveTo(rear + 0.09, sill)
    .lineTo(rear + 0.063, 0.63)
    .lineTo(rear + 0.063, height - 0.18)
    .lineTo(rear + 0.11, height - 0.081)
    .lineTo(rear + 0.25, height - 0.034)
    .lineTo(front - 1.86, height - 0.034)
    .quadraticCurveTo(front - 1.71, height - 0.046, ...windshieldTop)
    .lineTo(...windshieldBottom)
    .lineTo(front - 0.2, 1.17)
    .quadraticCurveTo(front - 0.098, 1.155, front - 0.092, 1.055)
    .quadraticCurveTo(front - 0.077, 0.83, front - 0.067, 0.57)
    .lineTo(front - 0.21, sill);
  for (const x of [...axleX].reverse()) {
    silhouette.lineTo(x + arch * Math.cos(rise), sill);
    silhouette.absarc(x, radius, arch, rise, Math.PI - rise, false);
  }
  silhouette.closePath();
  const extruded = new THREE.ExtrudeGeometry(silhouette, {
    depth: skin * 2,
    curveSegments: 14,
    bevelEnabled: true,
    bevelSize: 0.033,
    bevelThickness: 0.034,
    bevelSegments: 3,
    steps: 1,
  });
  extruded.translate(0, 0, -skin);
  // 侧面先细分再收窄，车顶与翼子板的曲率不会印出大三角面。
  const surface = new TessellateModifier(0.17, 7).modify(extruded);
  extruded.dispose();
  surface.deleteAttribute("normal");
  surface.deleteAttribute("uv");
  const shell = mergeVertices(surface);
  surface.dispose();
  const shellVertices = shell.getAttribute("position");
  for (let i = 0; i < shellVertices.count; i++) {
    const z = shellVertices.getZ(i);
    const scale =
      1 - taper(shellVertices.getX(i), shellVertices.getY(i)) / (skin + 0.034);
    shellVertices.setZ(i, z * scale);
  }
  shell.computeVertexNormals();
  const body = new THREE.Mesh(shell, enamel);
  body.name = "campus-delivery-van-body";
  vehicle.add(body);

  const glassPoint = (t: number, z: number, inset: number): SpacePoint => [
    THREE.MathUtils.lerp(windshieldTop[0], windshieldBottom[0], t) + inset,
    THREE.MathUtils.lerp(windshieldTop[1], windshieldBottom[1], t) + inset,
    z,
  ];
  const windshield = (
    name: string,
    from: number,
    to: number,
    inset: number,
    width: number,
    material: THREE.MeshStandardMaterial,
  ) => {
    frontPanel(
      name,
      [
        glassPoint(from, -width * 0.88, inset),
        glassPoint(to, -width, inset),
        glassPoint(to, width, inset),
        glassPoint(from, width * 0.88, inset),
      ],
      material,
    );
  };
  windshield(
    "campus-van-windshield-seal",
    0.07,
    0.91,
    0.028,
    skin - 0.073,
    seal,
  );
  windshield("campus-van-windshield", 0.12, 0.86, 0.032, skin - 0.108, glass);
  for (const side of [-1, 1])
    seam(
      "campus-van-wiper",
      [
        glassPoint(0.835, side * 0.17, 0.045),
        glassPoint(0.72, side * 0.64, 0.045),
      ],
      trim,
    );

  part(
    "campus-van-front-bumper",
    [0.163, 0.24, 1.746],
    [front - 0.082, 0.554, 0],
    trim,
    0.062,
  );
  part(
    "campus-van-rear-step",
    [0.19, 0.16, 1.748],
    [rear + 0.096, 0.495, 0],
    trim,
    0.045,
  );
  part(
    "campus-van-grille",
    [0.058, 0.242, 1.114],
    [front - 0.035, 0.835, 0],
    seal,
    0.025,
  );
  for (const [index, y] of [0.765, 0.81, 0.855, 0.9].entries())
    part(
      "campus-van-grille-slat",
      [0.014, 0.016, 0.95 + index * 0.029],
      [front - 0.009, y, 0],
      index === 3 ? steel : trim,
      0.006,
    );
  part(
    "campus-van-lower-intake",
    [0.014, 0.078, 0.89],
    [front - 0.01, 0.565, 0],
    seal,
    0.006,
  );
  part(
    "campus-van-front-plate",
    [0.012, 0.092, 0.32],
    [front - 0.006, 0.632, 0],
    optic,
  );

  const sideGlass = new THREE.Shape()
    .moveTo(front - 2.44, 1.365)
    .lineTo(front - 2.44, height - 0.21)
    .lineTo(front - 1.72, height - 0.21)
    .lineTo(front - 1.61, height - 0.252)
    .lineTo(front - 1.13, 1.39)
    .lineTo(front - 1.32, 1.34)
    .closePath();

  const tireGeometry = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.18, -0.105),
      new THREE.Vector2(0.272, -0.105),
      new THREE.Vector2(0.306, -0.084),
      new THREE.Vector2(radius, -0.054),
      new THREE.Vector2(radius, 0.054),
      new THREE.Vector2(0.306, 0.084),
      new THREE.Vector2(0.272, 0.105),
      new THREE.Vector2(0.18, 0.105),
    ],
    28,
  );
  const rimGeometry = new THREE.CylinderGeometry(0.174, 0.174, 0.018, 22);
  const hubGeometry = new THREE.CylinderGeometry(0.072, 0.072, 0.021, 16);
  const rimLip = new THREE.TorusGeometry(0.159, 0.012, 8, 24);
  const rimVent = new THREE.CylinderGeometry(0.026, 0.026, 0.005, 12);
  for (const side of [-1, 1]) {
    const pane = new THREE.ShapeGeometry(sideGlass);
    const glassSurface = new TessellateModifier(0.12, 5).modify(pane);
    pane.dispose();
    glassSurface.deleteAttribute("normal");
    glassSurface.deleteAttribute("uv");
    const windowGeometry = mergeVertices(glassSurface);
    glassSurface.dispose();
    const windowPoints = windowGeometry.getAttribute("position");
    for (let i = 0; i < windowPoints.count; i++) {
      const [x, y, z] = sideFace(
        windowPoints.getX(i),
        windowPoints.getY(i),
        side,
        0.057,
      );
      windowPoints.setXYZ(i, x, y, z);
    }
    windowGeometry.computeVertexNormals();
    const window = new THREE.Mesh(windowGeometry, glass);
    window.name = "campus-van-side-glass";
    vehicle.add(window);
    const cabEdge = front - 2.53;
    const cargoEdge = rear + 1.4;
    const doorTop = height - 0.155;
    for (const [name, points] of [
      [
        "campus-van-cab-door-seam",
        [
          [cabEdge, doorTop],
          [cabEdge, 1.45],
          [cabEdge, 1.12],
          [cabEdge, 0.87],
          [cabEdge, 0.62],
          [cabEdge + 0.06, 0.53],
          [front - 1.49, 0.53],
          [front - 1.41, 0.61],
          [front - 1.39, 0.95],
          [front - 1.28, 1.28],
        ],
      ],
      [
        "campus-van-cargo-door-seam",
        [
          [cabEdge - 0.07, doorTop],
          [cargoEdge + 0.08, doorTop],
          [cargoEdge, doorTop - 0.08],
          [cargoEdge, 1.45],
          [cargoEdge, 1.12],
          [cargoEdge, 0.87],
          [cargoEdge, 0.64],
          [cargoEdge + 0.08, 0.56],
          [cabEdge - 0.07, 0.56],
        ],
      ],
    ] as const) {
      const contour: SpacePoint[] = [];
      for (let i = 1; i < points.length; i++) {
        const [fromX, fromY] = points[i - 1];
        const [toX, toY] = points[i];
        const subdivisions = Math.ceil(
          Math.hypot(toX - fromX, toY - fromY) / 0.075,
        );
        for (let step = 0; step < subdivisions; step++) {
          const t = step / subdivisions;
          contour.push(
            sideFace(
              THREE.MathUtils.lerp(fromX, toX, t),
              THREE.MathUtils.lerp(fromY, toY, t),
              side,
              0.05,
            ),
          );
        }
      }
      const [lastX, lastY] = points[points.length - 1];
      contour.push(sideFace(lastX, lastY, side, 0.05));
      seam(name, contour, panelGap);
    }
    seam(
      "campus-van-sliding-door-rail",
      [
        sideFace(rear + 0.39, 1.32, side, 0.043),
        sideFace(cargoEdge + 0.19, 1.32, side, 0.043),
      ],
      trim,
    );
    const handle = front - 2.36;
    part(
      "campus-van-side-handle",
      [0.16, 0.038, 0.023],
      sideFace(handle, 1.23, side, 0.039),
      trim,
    );
    part(
      "campus-van-cargo-handle",
      [0.15, 0.038, 0.028],
      sideFace(front - 2.78, 1.235, side, 0.041),
      trim,
      0.008,
    );
    const rubStrip = Array.from({ length: 14 }, (_, index) => {
      const x = THREE.MathUtils.lerp(rear + 1.55, front - 1.49, index / 13);
      return sideFace(x, 0.743, side, 0.044);
    });
    seam("campus-van-body-side-molding", rubStrip, panelGap);
    part(
      "campus-van-mirror",
      [0.13, 0.16, 0.12],
      [front - 1.29, 1.47, side * (half - 0.063)],
      trim,
    );
    part(
      "campus-van-mirror-stem",
      [0.09, 0.048, 0.105],
      [front - 1.29, 1.435, side * (half - 0.122)],
      trim,
    );
    const lamp = [
      [front - 0.009, 0.978, side * 0.53],
      [front - 0.042, 0.999, side * 0.827],
      [front - 0.056, 1.127, side * 0.828],
      [front - 0.014, 1.087, side * 0.517],
    ] satisfies [SpacePoint, SpacePoint, SpacePoint, SpacePoint];
    frontPanel("campus-van-headlamp-housing", lamp, seal);
    const center = new THREE.Vector3();
    for (const point of lamp) center.add(new THREE.Vector3(...point));
    center.multiplyScalar(0.25);
    const inner = ([x, y, z]: SpacePoint): SpacePoint => [
      THREE.MathUtils.lerp(center.x, x, 0.82) + 0.005,
      THREE.MathUtils.lerp(center.y, y, 0.79),
      THREE.MathUtils.lerp(center.z, z, 0.87),
    ];
    frontPanel(
      "campus-van-headlamp",
      [inner(lamp[0]), inner(lamp[1]), inner(lamp[2]), inner(lamp[3])],
      lens,
    );
    part(
      "campus-van-turn-lamp",
      [0.035, 0.054, 0.082],
      [front - 0.031, 0.931, side * 0.766],
      amber,
    );
    part(
      "campus-van-rear-lamp",
      [0.029, 0.37, 0.125],
      [rear + 0.018, 1.097, side * 0.775],
      red,
      0.014,
    );
    part(
      "campus-van-reversing-lamp",
      [0.009, 0.073, 0.096],
      [rear + 0.009, 1.022, side * 0.774],
      optic,
    );
    for (const x of axleX) {
      const wheel = new THREE.Mesh(tireGeometry, rubber);
      wheel.name = "campus-van-tire";
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(x, radius, side * (half - 0.132));
      vehicle.add(wheel);
      const rim = new THREE.Mesh(rimGeometry, steel);
      rim.name = "campus-van-wheel-rim";
      rim.rotation.x = wheel.rotation.x;
      rim.position.set(x, radius, side * (half - 0.025));
      vehicle.add(rim);
      const lip = new THREE.Mesh(rimLip, steel);
      lip.position.set(x, radius, side * (half - 0.019));
      vehicle.add(lip);
      for (let i = 0; i < 5; i++) {
        const angle = (i * 2 * Math.PI) / 5;
        const vent = new THREE.Mesh(rimVent, trim);
        vent.rotation.x = wheel.rotation.x;
        vent.position.set(
          x + Math.cos(angle) * 0.113,
          radius + Math.sin(angle) * 0.113,
          side * (half - 0.013),
        );
        vehicle.add(vent);
      }
      const hub = new THREE.Mesh(hubGeometry, trim);
      hub.rotation.x = wheel.rotation.x;
      hub.position.set(x, radius, side * (half - 0.014));
      vehicle.add(hub);
    }
  }

  // 两扇尾门保留闭合轮廓和把手，整车仍为静态场坪陈设。
  for (const side of [-1, 1]) {
    const z = side * 0.415;
    part(
      "campus-van-cargo-door",
      [0.024, height - 0.82, 0.793],
      [rear + 0.023, (height + 0.51) / 2, z],
      enamel,
      0.011,
    );
    part(
      "campus-van-rear-door-pressing",
      [0.024, 0.63, 0.57],
      [rear + 0.013, height - 0.55, z],
      enamel,
      0.011,
    );
    for (const y of [0.83, height - 0.37])
      part(
        "campus-van-rear-door-hinge",
        [0.045, 0.065, 0.103],
        [rear + 0.027, y, side * 0.76],
        trim,
        0.012,
      );
  }
  seam(
    "campus-van-rear-door-seam",
    [
      [rear + 0.015, 0.65, 0],
      [rear + 0.015, height - 0.15, 0],
    ],
    trim,
  );
  part(
    "campus-van-rear-handle",
    [0.027, 0.059, 0.18],
    [rear + 0.015, 1.27, 0.195],
    trim,
    0.011,
  );
  part(
    "campus-van-rear-plate-recess",
    [0.026, 0.128, 0.37],
    [rear + 0.017, 0.76, -0.38],
    trim,
    0.012,
  );
  part(
    "campus-van-rear-plate",
    [0.012, 0.094, 0.31],
    [rear + 0.008, 0.76, -0.38],
    optic,
  );
}
