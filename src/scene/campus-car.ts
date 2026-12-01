import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import {
  mergeGeometries,
  mergeVertices,
} from "three/addons/utils/BufferGeometryUtils.js";

type Surface = (u: number, v: number) => THREE.Vector3;
const { lerp, smoothstep } = THREE.MathUtils;

function patch(
  sample: Surface,
  columns: number,
  rows: number,
  reverse = false,
) {
  const points: THREE.Vector3[] = [];
  const faces: number[] = [];
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= columns; i++) {
      points.push(sample(i / columns, j / rows));
      if (i === 0 || j === 0) continue;
      const c = points.length - 1,
        d = c - 1;
      const a = d - columns - 1,
        b = a + 1;
      if (reverse) faces.push(a, c, b, a, d, c);
      else faces.push(a, b, c, a, c, d);
    }
  }
  const shape = new THREE.BufferGeometry().setFromPoints(points);
  shape.setIndex(faces);
  shape.computeVertexNormals();
  return shape;
}

function finish(color: string, roughness: number, metalness = 0) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

/** 车头朝 +X。车灯、门缝和玻璃边沿直接取车身曲面上的点。 */
export function buildParkedCar(color: string) {
  const car = new THREE.Group();
  car.name = "campus-parked-car";
  const paint = finish(color, 0.29, 0.23);
  const trim = finish("#293237", 0.61);
  const seam = finish(
    new THREE.Color(color).multiplyScalar(0.38).getStyle(),
    0.55,
  );
  const liner = finish("#32393b", 0.93);
  const tyre = finish("#292e31", 0.84);
  const alloy = finish("#c1c8c9", 0.34, 0.47);
  const reflector = finish("#ecf2f3", 0.22, 0.21);
  reflector.emissive.set("#778b99").multiplyScalar(0.25);
  const brakeDisc = finish("#747d7f", 0.57, 0.28);
  const tail = finish("#a32e31", 0.25, 0.17);
  const marker = finish("#dc7862", 0.32);
  const seats = finish("#363e41", 0.88);
  const plate = finish("#85959a", 0.45);
  const glass = finish("#536e7b", 0.16, 0.11);
  glass.transparent = true;
  glass.opacity = 0.8;
  glass.vertexColors = true;
  glass.depthWrite = false;

  // 把同种材质的静态零件合成一次绘制，玻璃单独绘制以便按镜头排序。
  const batches = new Map<THREE.Material, THREE.BufferGeometry[]>();
  function add(shape: THREE.BufferGeometry, mat: THREE.Material) {
    if (mat.transparent) {
      const tint = [];
      const vertices = shape.getAttribute("position");
      for (let i = 0; i < vertices.count; i++) {
        const t = smoothstep(vertices.getY(i), 1.07, 1.43);
        tint.push(0.66 + 0.24 * t, 0.74 + 0.22 * t, 0.81 + 0.19 * t);
      }
      shape.setAttribute("color", new THREE.Float32BufferAttribute(tint, 3));
      car.add(new THREE.Mesh(shape, mat));
      return;
    }
    const triangles = shape.index ? shape.toNonIndexed() : shape;
    triangles.deleteAttribute("uv");
    if (triangles !== shape) shape.dispose();
    const batch = batches.get(mat);
    if (batch) batch.push(triangles);
    else batches.set(mat, [triangles]);
  }
  function block(
    size: [number, number, number],
    pos: [number, number, number],
    mat: THREE.Material,
    radius = 0.018,
    tilt = 0,
  ) {
    const shape = new RoundedBoxGeometry(...size, 3, radius);
    shape.rotateZ(tilt);
    shape.translate(...pos);
    add(shape, mat);
  }
  function stroke(
    points: THREE.Vector3[],
    radius: number,
    mat: THREE.Material,
  ) {
    const path = new THREE.CatmullRomCurve3(points);
    add(
      new THREE.TubeGeometry(
        path,
        Math.max(8, points.length * 2),
        radius,
        5,
        false,
      ),
      mat,
    );
  }

  const rear = -2.145,
    nose = 2.15;
  const axles = [-1.31, 1.31];
  const halfWidth = (x: number) =>
    0.889 -
    0.044 * (x / nose) ** 2 -
    0.08 * smoothstep(Math.abs(x), 1.73, nose);
  const shoulder = (x: number) =>
    0.975 -
    0.065 * smoothstep(x, 0.63, 1.7) -
    0.12 * smoothstep(x, 1.54, nose) -
    0.074 * smoothstep(-x, 1.57, -rear) +
    0.026 * smoothstep(-x, 0.3, 1.13);
  const archRadius = 0.357;
  function sill(x: number) {
    const dx = Math.min(...axles.map((axle) => Math.abs(x - axle)));
    return dx < archRadius
      ? 0.32 + Math.sqrt(archRadius ** 2 - dx ** 2)
      : 0.312;
  }
  // 车头两角向后收，迎风面和翼子板沿同一截面闭合。
  const edgeX = (x: number, across: number, height: number) =>
    x +
    smoothstep(-x, 1.72, -rear) *
      (0.15 * across ** 2 +
        0.056 * (1 - height) ** 2 -
        0.022 * Math.sin(Math.PI * height)) -
    smoothstep(x, 1.72, nose) *
      (0.18 * across ** 2 +
        0.06 * (1 - height) ** 2 -
        0.035 * Math.sin(Math.PI * height));
  const flankWidth = (x: number, t: number) =>
    halfWidth(x) -
    (0.06 -
      0.055 *
        (1 - smoothstep(Math.abs(Math.abs(x) - 1.31), archRadius, 0.51))) *
      (1 - t) ** 3 -
    0.037 * t ** 6 +
    0.008 * Math.sin(Math.PI * t);
  function flank(x: number, t: number, side: number, lift = 0) {
    return new THREE.Vector3(
      edgeX(x, 1, t),
      lerp(sill(x), shoulder(x), t),
      side * (flankWidth(x, t) + lift),
    );
  }
  function deck(x: number, v: number) {
    const crown = 0.048 * (1 - v ** 4);
    const crease =
      0.01 *
      Math.exp(-((Math.abs(v) - 0.7) ** 2) / 0.009) *
      smoothstep(x, 0.9, 1.2);
    return new THREE.Vector3(
      edgeX(x, v, 1),
      shoulder(x) + crown + crease,
      flankWidth(x, 1) * v,
    );
  }
  function endFace(end: number, across: number, t: number, lift = 0) {
    const x = end > 0 ? nose : rear;
    return new THREE.Vector3(
      edgeX(x, across, t) + end * lift,
      lerp(sill(x), deck(x, across).y, t),
      across * flankWidth(x, t),
    );
  }
  const shell = [];
  for (const side of [-1, 1]) {
    shell.push(
      patch((u, v) => flank(lerp(rear, nose, u), v, side), 144, 12, side < 0),
    );
    for (const axle of axles) {
      add(
        patch(
          (u, v) => {
            const angle = lerp(Math.PI, 0, u),
              x = axle + archRadius * Math.cos(angle);
            return new THREE.Vector3(
              x,
              0.32 + archRadius * Math.sin(angle),
              side * lerp(flankWidth(x, 0), 0.64, v),
            );
          },
          32,
          1,
          side > 0,
        ),
        liner,
      );
    }
  }
  shell.push(
    patch((u, v) => deck(lerp(rear, nose, u), 2 * v - 1), 144, 24, true),
  );
  for (const end of [-1, 1])
    shell.push(patch((u, v) => endFace(end, 2 * u - 1, v), 24, 12, end > 0));
  // 侧围、机盖、保险杠在共边处统一法线，转角顺着钣金圆肩过渡。
  const assembled = mergeGeometries(shell)!;
  for (const part of shell) part.dispose();
  assembled.deleteAttribute("normal");
  const panels = mergeVertices(assembled);
  assembled.dispose();
  panels.computeVertexNormals();
  add(panels, paint);
  block([3.59, 0.13, 1.25], [0, 0.314, 0], liner, 0.063);

  // 前后柱随车顶收拢，风挡横向带弧度，腰线沿车身向车尾抬起。
  function cabin(u: number, t: number, v: number) {
    const curved = 0.57 * t + 0.43 * t * t;
    const back = lerp(-1.62, -0.82, curved);
    const front = lerp(1.09, 0.28, curved);
    const x =
      lerp(back, front, u) +
      lerp(-0.115, 0.095, u) * (1 - v * v) * (1 - 0.58 * t);
    const waist = shoulder(x) - 0.025;
    const roof = 1.445 + 0.047 * Math.sin(Math.PI * u) + 0.042 * (1 - v * v);
    const z = (0.821 - 0.126 * t - 0.06 * t * t - 0.022 * (2 * u - 1) ** 2) * v;
    return new THREE.Vector3(x, lerp(waist, roof, t), z);
  }
  // 相邻面沿共同边界拼接。窄压条、B 柱和 C 柱在两侧保留各自宽度。
  for (const side of [-1, 1]) {
    const panel = (
      lo: number,
      hi: number,
      bottom: number,
      top: number,
      mat: THREE.Material,
    ) =>
      add(
        patch(
          (u, t) => cabin(lerp(lo, hi, u), lerp(bottom, top, t), side),
          8,
          5,
          side < 0,
        ),
        mat,
      );
    panel(0, 1, 0, 0.047, paint);
    panel(0, 1, 0.047, 0.077, alloy);
    panel(0, 1, 0.077, 0.11, trim);
    panel(0, 1, 0.895, 0.938, trim);
    panel(0, 1, 0.938, 1, paint);
    for (const [lo, hi, mat] of [
      [0, 0.11, paint],
      [0.11, 0.128, trim],
      [0.128, 0.44, glass],
      [0.44, 0.475, trim],
      [0.475, 0.945, glass],
      [0.945, 0.96, trim],
      [0.96, 1, paint],
    ] as const)
      panel(lo, hi, 0.11, 0.895, mat);
  }
  for (const u of [0, 1]) {
    const screen = (
      a: number,
      b: number,
      lo: number,
      hi: number,
      mat: THREE.Material,
    ) =>
      add(
        patch(
          (v, t) => cabin(u, lerp(lo, hi, t), lerp(a, b, v)),
          16,
          10,
          u === 1,
        ),
        mat,
      );
    screen(-1, 1, 0, 0.09, trim);
    screen(-1, 1, 0.94, 1, paint);
    screen(-1, 1, 0.9, 0.94, trim);
    screen(-1, -0.976, 0.09, 0.9, trim);
    screen(-0.976, 0.976, 0.09, 0.9, glass);
    screen(0.976, 1, 0.09, 0.9, trim);
  }
  add(
    patch((u, v) => cabin(u, 1, 2 * v - 1), 14, 18, true),
    paint,
  );

  add(
    patch((u, v) => cabin(u, 0.054, 2 * v - 1), 18, 14, true),
    trim,
  );
  block([0.44, 0.13, 1.4], [0.65, 1.013, 0], trim, 0.055);
  const steering = new THREE.TorusGeometry(0.148, 0.016, 6, 24);
  steering
    .rotateY(Math.PI / 2)
    .rotateZ(0.44)
    .translate(0.486, 1.105, -0.368);
  add(steering, trim);
  block([0.065, 0.095, 0.13], [0.491, 1.084, -0.368], trim, 0.028, 0.44);
  for (const centre of [-0.4, 0.44]) {
    const points = [0, 0.25, 0.5, 0.75, 1].map((t) =>
      cabin(
        1,
        0.13 + 0.032 * Math.sin(t * Math.PI),
        centre - 0.34 + t * 0.69,
      ).add(new THREE.Vector3(0.01, 0.008, 0)),
    );
    stroke(points, 0.0085, trim);
    stroke([cabin(1, 0.04, centre - 0.28), points[2]], 0.0095, trim);
  }
  for (const x of [-0.78, 0.21]) {
    for (const side of [-1, 1]) {
      block([0.17, 0.19, 0.39], [x, 1.078, side * 0.37], seats, 0.058, -0.17);
      block(
        [0.143, 0.16, 0.25],
        [x - 0.05, 1.215, side * 0.37],
        seats,
        0.045,
        -0.12,
      );
    }
  }

  for (const side of [-1, 1]) {
    // 轮拱之间的钣金缝与门把手落在曲面上。
    for (const [topX, bottomX] of [
      [0.98, 0.81],
      [-0.24, -0.23],
      [-1.2, -0.89],
    ]) {
      const top = flank(topX, 1, side, 0.001);
      const along = [
        top,
        flank(topX, 0.83, side, 0.003),
        flank(lerp(topX, bottomX, 0.65), 0.38, side, 0.003),
        flank(bottomX, 0.12, side, 0.003),
      ];
      stroke(along, 0.006, seam);
    }
    stroke(
      [-0.88, -0.5, 0.12, 0.81].map((x) => flank(x, 0.12, side, 0.003)),
      0.006,
      seam,
    );
    for (const x of [-0.95, -0.08]) {
      const p = flank(x, 0.86, side);
      block(
        [0.143, 0.033, 0.036],
        [p.x, p.y, p.z + side * 0.011],
        paint,
        0.015,
      );
    }
    // 机盖和行李厢缝沿盖面走到灯组，底槽给保险杠下缘留阴影。
    stroke(
      Array.from({ length: 17 }, (_, i) => {
        const t = i / 16,
          x = lerp(1.04, 2.145, t),
          v = side * lerp(0.83, 0.47, t);
        return deck(x, v).add(new THREE.Vector3(0, 0.005, 0));
      }),
      0.006,
      seam,
    );
    stroke(
      Array.from({ length: 13 }, (_, i) => {
        const t = i / 12;
        return deck(lerp(-1.55, -2.14, t), side * lerp(0.85, 0.58, t)).add(
          new THREE.Vector3(0, 0.005, 0),
        );
      }),
      0.006,
      seam,
    );
    const stem = cabin(0.944, 0.23, side);
    stroke(
      [stem, stem.clone().add(new THREE.Vector3(-0.028, 0.012, side * 0.071))],
      0.024,
      trim,
    );
    block(
      [0.194, 0.105, 0.115],
      [stem.x - 0.058, stem.y + 0.041, side * 0.9],
      paint,
      0.049,
      -0.09,
    );
    for (const axle of axles) {
      const profile = [
        [0.199, -0.088],
        [0.263, -0.098],
        [0.296, -0.087],
        [0.318, -0.062],
        [0.32, -0.043],
        [0.32, 0.055],
        [0.311, 0.079],
        [0.29, 0.092],
        [0.247, 0.1],
        [0.207, 0.096],
        [0.196, 0.082],
        [0.197, -0.089],
      ];
      const z = side * 0.798,
        y = 0.32;
      const tyreShape = new THREE.LatheGeometry(
        profile.map(([r, d]) => new THREE.Vector2(r, d)),
        40,
      );
      tyreShape.rotateX((side * Math.PI) / 2).translate(axle, y, z);
      add(tyreShape, tyre);
      const disc = (
        r: number,
        d: number,
        zOffset: number,
        mat: THREE.Material,
      ) => {
        const shape = new THREE.CylinderGeometry(r, r, d, 32);
        shape.rotateX(Math.PI / 2).translate(axle, y, z + side * zOffset);
        add(shape, mat);
      };
      const wellBack = new THREE.CircleGeometry(archRadius, 32, 0, Math.PI);
      if (side < 0) wellBack.rotateY(Math.PI);
      wellBack.translate(axle, y, side * 0.64);
      add(wellBack, liner);
      disc(0.216, 0.025, 0.053, liner);
      disc(0.168, 0.016, 0.072, brakeDisc);
      const lip = new THREE.TorusGeometry(0.204, 0.01, 6, 40).translate(
        axle,
        y,
        z + side * 0.091,
      );
      add(lip, alloy);
      for (let i = 0; i < 5; i++) {
        const ang = (2 * Math.PI * i) / 5;
        for (const branch of [-1, 1]) {
          const spoke = (r: number, a: number, depth: number) =>
            new THREE.Vector3(
              axle + r * Math.cos(a),
              y + r * Math.sin(a),
              z + side * depth,
            );
          const a = spoke(0.052, ang, 0.098),
            b = spoke(0.199, ang + branch * 0.21, 0.086);
          const beam = new THREE.BoxGeometry(0.024, a.distanceTo(b), 0.024);
          beam.applyQuaternion(
            new THREE.Quaternion().setFromUnitVectors(
              new THREE.Vector3(0, 1, 0),
              b.clone().sub(a).normalize(),
            ),
          );
          beam.translate(...a.lerp(b, 0.5).toArray());
          add(beam, alloy);
        }
      }
      disc(0.066, 0.027, 0.093, alloy);
    }
  }

  // 车灯和进气口包到圆弧形保险杠上，所有装饰从底面逐层向外偏置。
  function fascia(
    end: number,
    left: number,
    right: number,
    bottom: number,
    top: number,
    mat: THREE.Material,
    lift: number,
    upsweep = 0,
  ) {
    add(
      patch(
        (u, v) => {
          const s = lerp(left, right, u);
          return endFace(
            end,
            s,
            lerp(bottom, top, v) + Math.abs(s) * upsweep,
            lift,
          );
        },
        16,
        3,
        end > 0,
      ),
      mat,
    );
  }
  for (const side of [-1, 1]) {
    const a = side > 0 ? 0.43 : -1,
      b = side > 0 ? 1 : -0.43;
    for (const end of [-1, 1]) {
      const xEnd = end > 0 ? nose : rear;
      const lens = (
        lo: number,
        hi: number,
        lift: number,
        mat: THREE.Material,
      ) => {
        add(
          patch(
            (u, v) => {
              const x = xEnd - end * u * 0.32;
              const thin = 1 - 0.82 * u;
              return flank(
                x,
                lerp(lo, lo + (hi - lo) * thin, v) + 0.064 * u,
                side,
                lift,
              );
            },
            14,
            3,
            side * end > 0,
          ),
          mat,
        );
      };
      if (end > 0) {
        lens(0.68, 0.89, 0.004, trim);
        lens(0.789, 0.85, 0.01, reflector);
      } else {
        lens(0.68, 0.905, 0.004, tail);
        lens(0.84, 0.875, 0.01, marker);
      }
    }
    fascia(1, a, b, 0.58, 0.79, trim, 0.009, 0.1);
    fascia(1, a + 0.023, b - 0.023, 0.63, 0.755, alloy, 0.013, 0.1);
    fascia(1, a + 0.018, b - 0.018, 0.753, 0.785, reflector, 0.017, 0.1);
    for (const col of [0.55, 0.73, 0.86]) {
      const v = side * col;
      fascia(1, v - 0.04, v + 0.04, 0.65, 0.738, reflector, 0.019, 0.1);
    }
    fascia(-1, a, b, 0.63, 0.855, tail, 0.009, 0.05);
    fascia(-1, a + 0.02, b - 0.02, 0.8, 0.843, marker, 0.014, 0.05);
  }
  for (const end of [-1, 1]) {
    add(
      patch(
        (u, v) => {
          const s = lerp(-0.95, 0.95, u);
          return endFace(
            end,
            s,
            0.045 + v * (0.068 + 0.072 * Math.abs(s) ** 3),
            0.007,
          );
        },
        24,
        3,
        end > 0,
      ),
      trim,
    );
  }
  const trunk = [
    [-0.64, 0.88],
    [-0.62, 0.68],
    [-0.55, 0.48],
    [-0.49, 0.37],
    [-0.32, 0.335],
    [0, 0.33],
    [0.32, 0.335],
    [0.49, 0.37],
    [0.55, 0.48],
    [0.62, 0.68],
    [0.64, 0.88],
  ];
  stroke(
    trunk.map(([v, t]) => endFace(-1, v, t, 0.01)),
    0.006,
    seam,
  );
  fascia(1, -0.47, 0.47, 0.57, 0.727, trim, 0.008);
  fascia(1, -0.56, 0.56, 0.14, 0.37, trim, 0.008);
  for (const h of [0.2, 0.28, 0.614, 0.669])
    fascia(1, -0.43, 0.43, h, h + 0.012, liner, 0.013);
  for (const end of [-1, 1]) {
    fascia(end, -0.235, 0.235, 0.36, 0.54, trim, 0.014);
    fascia(end, -0.211, 0.211, 0.38, 0.52, plate, 0.021);
    fascia(end, -0.15, 0.15, 0.435, 0.455, trim, 0.026);
  }
  for (const [mat, shapes] of batches) {
    const geometry = mergeGeometries(shapes)!;
    car.add(new THREE.Mesh(geometry, mat));
    for (const shape of shapes) shape.dispose();
  }
  return car;
}
