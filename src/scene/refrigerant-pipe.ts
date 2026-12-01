import * as THREE from "three";
import type { SpacePoint } from "../campus-layout.ts";
import { roundedFlowPath } from "../airflow.ts";

export function refrigerantPipe(
  name: string,
  points: SpacePoint[],
  radius: number,
  color: string,
) {
  const samples = roundedFlowPath(points).map(
    (point) => new THREE.Vector3(...point),
  );
  const path = new THREE.CurvePath<THREE.Vector3>();
  for (let i = 1; i < samples.length; i++)
    path.add(new THREE.LineCurve3(samples[i - 1], samples[i]));
  const pipe = new THREE.Mesh(
    new THREE.TubeGeometry(path, 42, radius, 12, false),
    new THREE.MeshStandardMaterial({ color, roughness: 0.57, metalness: 0.28 }),
  );
  pipe.name = name;
  pipe.castShadow = true;
  return pipe;
}
