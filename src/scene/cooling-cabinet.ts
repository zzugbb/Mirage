import * as THREE from "three";
import definition from "../../assets/public/scenes/room-01.json" with { type: "json" };
import { coolingAirUnit } from "../cooling-air-unit.ts";

/** 底框和顶栏各自围出真实开口，正面为检修门。 */
export function createCoolingCabinet(detail = true) {
  const cabinet = new THREE.Group();
  cabinet.name = "downflow-cooling-unit";
  const [width, height, depth] = coolingAirUnit.size;
  const [portWidth, portDepth] = definition.airflow.unitPortSize;
  const side = (width - portWidth) / 2;
  const end = (depth - portDepth) / 2;
  const cap = 0.054;
  const shell = new THREE.MeshStandardMaterial({
    color: "#a1aeb0",
    roughness: 0.52,
    metalness: 0.22,
  });
  const panel = new THREE.MeshStandardMaterial({
    color: "#c2caca",
    roughness: 0.56,
    metalness: 0.13,
  });
  const dark = new THREE.MeshStandardMaterial({
    color: "#394a4e",
    roughness: 0.66,
    metalness: 0.37,
  });
  const add = (
    name: string,
    size: [number, number, number],
    point: [number, number, number],
    material = shell,
  ) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
    mesh.name = name;
    mesh.position.set(...point);
    mesh.castShadow = mesh.receiveShadow = true;
    cabinet.add(mesh);
  };
  for (const sign of [-1, 1]) {
    add(
      "cabinet-side",
      [0.026, height - 2 * cap, depth],
      [(sign * (width - 0.026)) / 2, 0, 0],
    );
    for (const [name, face] of [
      ["downflow-outlet", -1],
      ["top-return-inlet", 1],
    ] as const) {
      const level = (face * (height - cap)) / 2;
      add(name, [side, cap, depth], [(sign * (width - side)) / 2, level, 0]);
      add(name, [portWidth, cap, end], [0, level, (sign * (depth - end)) / 2]);
    }
  }
  add(
    "cabinet-rear",
    [width - 0.052, height - 2 * cap, 0.024],
    [0, 0, -(depth - 0.024) / 2],
  );
  for (const sign of [-1, 1]) {
    add(
      "service-door",
      [width / 2 - 0.044, height - 2 * cap - 0.045, 0.024],
      [sign * (width / 4 - 0.008), 0, depth / 2 - 0.022],
      panel,
    );
    add(
      "service-door-pull",
      [0.025, 0.19, 0.02],
      [sign * 0.06, -0.06, depth / 2 - 0.01],
      dark,
    );
  }
  for (let index = 0; index < (detail ? 12 : 6); index++) {
    const count = detail ? 12 : 6;
    const offset = ((index + 0.5) / count - 0.5) * portDepth;
    add(
      "return-guard",
      [portWidth, 0.016, 0.013],
      [0, height / 2 - 0.021, offset],
      dark,
    );
  }
  add(
    "controller",
    [0.12, 0.11, 0.011],
    [-0.23, 0.46, depth / 2 - 0.012],
    dark,
  );
  if (detail) {
    const display = new THREE.MeshStandardMaterial({
      color: "#719896",
      roughness: 0.39,
      metalness: 0.14,
    });
    add(
      "controller-window",
      [0.084, 0.04, 0.004],
      [-0.23, 0.471, depth / 2 - 0.006],
      display,
    );
    for (const x of [-0.255, -0.23, -0.205])
      add(
        "controller-key",
        [0.011, 0.008, 0.004],
        [x, 0.427, depth / 2 - 0.006],
        panel,
      );
  }
  return cabinet;
}
