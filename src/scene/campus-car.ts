import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

/** 小客车的长轴为 X，车头朝 +X。轮拱和侧窗共用车身截面。 */
export function buildParkedCar(color: string) {
  const car = new THREE.Group();
  car.name = "campus-parked-car";
  const paint = new THREE.MeshStandardMaterial({
    color,
    metalness: 0.27,
    roughness: 0.37,
  });
  const glass = new THREE.MeshStandardMaterial({
    color: "#3c525d",
    metalness: 0.22,
    roughness: 0.26,
    side: THREE.DoubleSide,
  });
  const rubber = new THREE.MeshStandardMaterial({
    color: "#303536",
    roughness: 0.95,
  });
  const alloy = new THREE.MeshStandardMaterial({
    color: "#9da5a4",
    metalness: 0.53,
  });
  const headlamp = new THREE.MeshStandardMaterial({ color: "#dbe2de" });
  const tailLamp = new THREE.MeshStandardMaterial({ color: "#99524a" });
  const shape = new THREE.Shape()
    .moveTo(-2.14, 0.48)
    .lineTo(-2.14, 0.79)
    .quadraticCurveTo(-2.12, 0.96, -1.93, 1.0)
    .lineTo(-1.49, 1.05)
    .lineTo(0.98, 1.03)
    .lineTo(1.9, 0.89)
    .quadraticCurveTo(2.13, 0.87, 2.16, 0.72)
    .lineTo(2.14, 0.44);
  for (const axle of [1.33, -1.32]) {
    shape.lineTo(axle + 0.385, 0.42);
    shape.absarc(axle, 0.34, 0.39, 0.19, Math.PI - 0.19, false);
  }
  shape.lineTo(-2.08, 0.42).closePath();
  const body = new THREE.ExtrudeGeometry(shape, {
    depth: 1.64,
    bevelEnabled: true,
    bevelThickness: 0.045,
    bevelSize: 0.035,
    bevelSegments: 2,
    curveSegments: 12,
  });
  body.translate(0, 0, -0.82);
  car.add(new THREE.Mesh(body, paint));

  // 从两侧腰线向车顶收窄，前后风挡朝不同方向倾斜。
  const lowerRear = -1.5,
    upperRear = -0.91,
    upperFront = 0.38,
    lowerFront = 1.07;
  const waist = 1.025,
    roof = 1.47;
  const point = (side: number, x: number, t: number) =>
    new THREE.Vector3(x, waist + (roof - waist) * t, side * (0.815 - 0.17 * t));
  const quad = (p: THREE.Vector3[], material: THREE.Material) => {
    const g = new THREE.BufferGeometry().setFromPoints(p);
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.computeVertexNormals();
    car.add(new THREE.Mesh(g, material));
  };
  const cabin = paint.clone();
  cabin.side = THREE.DoubleSide;
  for (const side of [-1, 1]) {
    quad(
      [
        point(side, lowerRear, 0),
        point(side, lowerFront, 0),
        point(side, upperFront, 1),
        point(side, upperRear, 1),
      ],
      cabin,
    );
    for (const [a, b, c, d] of [
      [-1.35, -0.27, -0.27, -0.91],
      [-0.19, 0.92, 0.36, -0.19],
    ]) {
      const panel = [
        point(side, a, 0.09),
        point(side, b, 0.09),
        point(side, c, 0.9),
        point(side, d, 0.9),
      ];
      for (const v of panel) v.z += side * 0.008;
      quad(panel, glass);
    }
    for (const x of [-1.32, 1.33]) {
      for (const [r, z, thickness, mat] of [
        [0.32, 0.813, 0.178, rubber],
        [0.205, 0.907, 0.022, alloy],
      ] as const) {
        const wheel = new THREE.Mesh(
          new THREE.CylinderGeometry(r, r, thickness, 20),
          mat,
        );
        wheel.rotation.x = Math.PI / 2;
        wheel.position.set(x, 0.32, side * z);
        car.add(wheel);
      }
    }
    for (const [x, y, mat] of [
      [2.126, 0.755, headlamp],
      [-2.139, 0.824, tailLamp],
    ] as const) {
      const lamp = new THREE.Mesh(
        new RoundedBoxGeometry(0.06, 0.11, 0.38, 2, 0.026),
        mat,
      );
      lamp.position.set(x, y, side * 0.57);
      car.add(lamp);
    }
    const mirror = new THREE.Mesh(
      new RoundedBoxGeometry(0.21, 0.116, 0.17, 2, 0.034),
      paint,
    );
    mirror.position.set(0.74, 1.09, side * 0.869);
    car.add(mirror);
  }
  for (const [top, bottom] of [
    [upperFront, lowerFront],
    [upperRear, lowerRear],
  ]) {
    quad(
      [
        point(-1, bottom, 0),
        point(1, bottom, 0),
        point(1, top, 1),
        point(-1, top, 1),
      ],
      glass,
    );
  }
  const cap = new THREE.Mesh(
    new RoundedBoxGeometry(upperFront - upperRear + 0.07, 0.085, 1.34, 3, 0.04),
    paint,
  );
  cap.position.set((upperRear + upperFront) / 2, roof, 0);
  car.add(cap);
  return car;
}
