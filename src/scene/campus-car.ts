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
  const paint = finish(color, 0.38, 0.22);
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
  glass.opacity = 0.87;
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

  // x 在侧围上量取。车头、车尾各留一段圆角，将两侧自然接到端面。
  const rear = -1.92,
    nose = 1.9;
  const axles = [-1.31, 1.31];
  const halfWidth = (x: number) =>
    0.888 -
    0.022 * (x / nose) ** 2 -
    0.017 * smoothstep(Math.abs(x), 1.57, nose);
  const shoulder = (x: number) =>
    0.982 +
    0.032 * smoothstep(-x, 0.2, 1) -
    0.148 * smoothstep(x, 0.58, nose) -
    0.064 * smoothstep(-x, 1.36, -rear);
  const archRadius = 0.357;
  function sill(x: number) {
    const dx = Math.min(...axles.map((axle) => Math.abs(x - axle)));
    return dx < archRadius ? 0.31 + Math.sqrt(archRadius ** 2 - dx ** 2) : 0.31;
  }
  // 截面上部沿四分之一椭圆翻到盖板，灯上方的高光随钣金连续转向。
  const rollAngle = (height: number) =>
    (Math.max(0, (height - 0.78) / 0.22) * Math.PI) / 2;
  const inset = (height: number) => 1 - Math.cos(rollAngle(height));
  function panelHeight(low: number, high: number, height: number) {
    const lip = 0.073;
    return height < 0.78
      ? lerp(low, high - lip, height / 0.78)
      : high - lip + lip * Math.sin(rollAngle(height));
  }
  const endBlend = (x: number) =>
    smoothstep(Math.abs(x), 1.14, x > 0 ? nose : -rear);
  const cornerAngle = (across: number) =>
    (Math.max(0, (Math.abs(across) - 0.58) / 0.42) * Math.PI) / 2;
  function edgeX(x: number, across: number, height: number) {
    const reach =
      (x > 0 ? 0.273 : 0.239) -
      0.085 * inset(height) -
      0.049 * (1 - height) ** 3;
    return (
      x + Math.sign(x) * endBlend(x) * reach * Math.cos(cornerAngle(across))
    );
  }
  function acrossWidth(x: number, across: number) {
    if (Math.abs(across) <= 0.58) return across;
    const rounded =
      Math.sign(across) * (0.58 + 0.42 * Math.sin(cornerAngle(across)));
    return lerp(across, rounded, endBlend(x));
  }
  const flankWidth = (x: number, height: number) =>
    halfWidth(x) - 0.055 * inset(height) - 0.047 * (1 - height) ** 3;
  function flank(x: number, t: number, side: number, lift = 0) {
    return new THREE.Vector3(
      edgeX(x, 1, t),
      panelHeight(sill(x), shoulder(x), t),
      side * (flankWidth(x, t) + lift),
    );
  }
  function deck(x: number, v: number) {
    const width = acrossWidth(x, v);
    return new THREE.Vector3(
      edgeX(x, v, 1),
      shoulder(x) + 0.034 * (1 - width * width),
      flankWidth(x, 1) * width,
    );
  }
  function endFace(end: number, across: number, t: number, lift = 0) {
    const x = end > 0 ? nose : rear;
    const angle = cornerAngle(across);
    return new THREE.Vector3(
      edgeX(x, across, t) + end * lift * Math.cos(angle),
      panelHeight(sill(x), deck(x, across).y, t),
      acrossWidth(x, across) * flankWidth(x, t) +
        Math.sign(across) * lift * Math.sin(angle),
    );
  }
  const shell = [];
  for (const side of [-1, 1]) {
    shell.push(
      patch((u, v) => flank(lerp(rear, nose, u), v, side), 144, 24, side < 0),
    );
    for (const axle of axles) {
      add(
        patch(
          (u, v) => {
            const angle = lerp(Math.PI, 0, u),
              x = axle + archRadius * Math.cos(angle);
            return new THREE.Vector3(
              x,
              0.31 + archRadius * Math.sin(angle),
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
    patch((u, v) => deck(lerp(rear, nose, u), 2 * v - 1), 144, 48, true),
  );
  for (const end of [-1, 1])
    shell.push(patch((u, v) => endFace(end, 2 * u - 1, v), 48, 24, end > 0));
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
    const curved = 0.74 * t + 0.26 * t * t;
    const back = lerp(-1.63, -0.76, curved);
    const front = lerp(1.08, 0.22, curved);
    const x =
      lerp(back, front, u) +
      lerp(-0.115, 0.095, u) * (1 - v * v) * (1 - 0.58 * t);
    const waist = shoulder(x) - 0.025;
    const roof = 1.435 + 0.035 * Math.sin(Math.PI * u) + 0.036 * (1 - v * v);
    const z = (0.821 - 0.126 * t - 0.06 * t * t - 0.022 * (2 * u - 1) ** 2) * v;
    return new THREE.Vector3(x, lerp(waist, roof, t * (1.39 - 0.39 * t)), z);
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
          x = lerp(1.04, nose, t),
          v = side * lerp(0.83, 0.47, t);
        return deck(x, v).add(new THREE.Vector3(0, 0.0025, 0));
      }),
      0.0035,
      seam,
    );
    stroke(
      Array.from({ length: 13 }, (_, i) => {
        const t = i / 12;
        return deck(lerp(-1.55, rear, t), side * lerp(0.85, 0.58, t)).add(
          new THREE.Vector3(0, 0.0025, 0),
        );
      }),
      0.0035,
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
      wellBack.translate(axle, 0.31, side * 0.64);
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
  ) {
    add(
      patch(
        (u, v) => {
          const s = lerp(left, right, u);
          return endFace(end, s, lerp(bottom, top, v), lift);
        },
        16,
        3,
        end > 0,
      ),
      mat,
    );
  }
  for (const side of [-1, 1]) {
    // 灯罩绕过前后端圆角，侧边收尖。两段共用转角的高度与厚度。
    for (const end of [-1, 1]) {
      const lampBand = (
        lo: number,
        hi: number,
        offset: number,
        mat: THREE.Material,
      ) => {
        const inner = end > 0 ? 0.52 : 0.48;
        const band = (v: number, t: number) => lerp(lo, hi, v) + 0.08 * t;
        add(
          patch(
            (u, v) =>
              endFace(end, side * lerp(inner, 1, u), band(v, u), offset),
            26,
            5,
            end * side > 0,
          ),
          mat,
        );
        add(
          patch(
            (u, v) => {
              const x = (end > 0 ? nose : rear) - end * 0.22 * u;
              const height = lerp(band(v, 1), (lo + hi) / 2 + 0.13, u);
              return flank(x, height, side, offset);
            },
            12,
            5,
            side * end > 0,
          ),
          mat,
        );
      };
      if (end > 0) {
        lampBand(0.515, 0.695, 0.004, trim);
        lampBand(0.546, 0.644, 0.008, brakeDisc);
        for (const centre of [0.61, 0.78]) {
          // 透镜嵌在灯眉下，椭圆边沿顺着灯罩曲面。
          add(
            patch(
              (u, v) => {
                const a = u * Math.PI * 2;
                const across = side * (centre + Math.cos(a) * 0.043 * v);
                const height =
                  0.585 +
                  ((centre - 0.52) / 0.48) * 0.08 +
                  Math.sin(a) * 0.044 * v;
                return endFace(
                  end,
                  across,
                  height,
                  0.011 + 0.005 * (1 - v * v),
                );
              },
              16,
              3,
              side < 0,
            ),
            reflector,
          );
        }
        lampBand(0.651, 0.678, 0.011, reflector);
      } else {
        lampBand(0.53, 0.73, 0.004, tail);
        lampBand(0.673, 0.702, 0.009, marker);
      }
    }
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
  // 中网和下进气口在保险杠上压出圆角，格条与外框采用相同的收口。
  function grille(
    bottom: number,
    top: number,
    lowerWidth: number,
    upperWidth: number,
    rows: number,
  ) {
    const surface = (u: number, v: number, offset: number) => {
      const along = 2 * u - 1;
      const round = smoothstep(Math.abs(along), 0.84, 1) * 0.18;
      return endFace(
        1,
        along * lerp(lowerWidth, upperWidth, v),
        lerp(bottom, top, lerp(round, 1 - round, v)),
        offset,
      );
    };
    add(
      patch((u, v) => surface(u, v, 0.007), 32, 6, true),
      trim,
    );
    for (let i = 1; i <= rows; i++) {
      const v = i / (rows + 1);
      add(
        patch(
          (u, t) => surface(lerp(0.035, 0.965, u), v + t * 0.056, 0.011),
          24,
          1,
          true,
        ),
        brakeDisc,
      );
    }
  }
  grille(0.488, 0.648, 0.39, 0.5, 2);
  grille(0.121, 0.339, 0.61, 0.54, 3);
  for (const end of [-1, 1]) {
    fascia(end, -0.235, 0.235, 0.335, 0.501, trim, 0.014);
    fascia(end, -0.224, 0.224, 0.35, 0.487, plate, 0.018);
    fascia(end, -0.134, 0.134, 0.411, 0.425, trim, 0.021);
  }
  for (const [mat, shapes] of batches) {
    const geometry = mergeGeometries(shapes)!;
    car.add(new THREE.Mesh(geometry, mat));
    for (const shape of shapes) shape.dispose();
  }
  return car;
}
