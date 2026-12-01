import * as THREE from "three";
import { floorGrilles, floorGrilleSettings as s } from "../floor-grilles.ts";

/** 保留敞开的格栅。间隙中的不可见定位面只用于长名单和画布拾取。 */
export function createFloorGrilles() {
  const root = new THREE.Group();
  root.name = "floor-grilles";
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const batch = (
    name: string,
    color: string,
    count: number,
    metalness: number,
  ) => {
    const mesh = new THREE.InstancedMesh(
      geometry,
      new THREE.MeshStandardMaterial({ color, metalness, roughness: 0.72 }),
      count,
    );
    mesh.name = name;
    mesh.userData.instanceEntityIds = new Array<string>(count);
    mesh.userData.instanceVisible = Array<boolean>(count).fill(true);
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  };
  const frames = batch(
    "grille-frames",
    s.frameColor,
    floorGrilles.length * 4,
    0.45,
  );
  const seats = batch(
    "grille-seats",
    s.seatColor,
    floorGrilles.length * 4,
    0.45,
  );
  const slats = batch(
    "grille-slats",
    s.slatColor,
    floorGrilles.length * s.slatCount,
    0.55,
  );
  const backs = batch(
    "grille-backs",
    s.backingColor,
    floorGrilles.length,
    0.05,
  );
  backs.material.colorWrite = false;
  backs.material.depthWrite = false;
  backs.castShadow = backs.receiveShadow = false;
  const transform = new THREE.Object3D();
  const place = (
    mesh: THREE.InstancedMesh,
    index: number,
    size: number[],
    position: number[],
  ) => {
    transform.position.fromArray(position);
    transform.scale.fromArray(size);
    transform.updateMatrix();
    mesh.setMatrixAt(index, transform.matrix);
  };
  floorGrilles.forEach(({ rowId, position: [x, y, z] }, index) => {
    for (const [mesh, count] of [
      [frames, 4],
      [seats, 4],
      [slats, s.slatCount],
      [backs, 1],
    ] as const)
      for (let i = 0; i < count; i++)
        mesh.userData.instanceEntityIds[index * count + i] = `grilles-${rowId}`;
    for (const [i, side] of [-1, 1].entries()) {
      const seatY = y - s.frameHeight - s.seatThickness / 2;
      place(
        seats,
        index * 4 + i,
        [s.seatWidth, s.seatThickness, s.depth],
        [x + (side * (s.width - s.seatWidth)) / 2, seatY, z],
      );
      place(
        seats,
        index * 4 + i + 2,
        [s.width - 2 * s.seatWidth, s.seatThickness, s.seatWidth],
        [x, seatY, z + (side * (s.depth - s.seatWidth)) / 2],
      );
      place(
        frames,
        index * 4 + i,
        [s.frameWidth, s.frameHeight, s.depth],
        [x + (side * (s.width - s.frameWidth)) / 2, y - s.frameHeight / 2, z],
      );
      place(
        frames,
        index * 4 + i + 2,
        [s.width - 2 * s.frameWidth, s.frameHeight, s.frameWidth],
        [x, y - s.frameHeight / 2, z + (side * (s.depth - s.frameWidth)) / 2],
      );
    }
    for (let i = 0; i < s.slatCount; i++)
      place(
        slats,
        index * s.slatCount + i,
        [s.width - 2 * s.frameWidth, s.slatHeight, s.slatWidth],
        [
          x,
          y - s.slatHeight / 2,
          z + (i - (s.slatCount - 1) / 2) * s.slatPitch,
        ],
      );
    place(
      backs,
      index,
      [s.width, s.backingThickness, s.depth],
      [x, y - s.recessDepth + s.backingThickness / 2, z],
    );
  });
  for (const mesh of [frames, slats, backs, seats]) {
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }
  const saved: {
    mesh: THREE.InstancedMesh;
    instance: number;
    matrix: THREE.Matrix4;
  }[] = [];
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  function setRemovedFace(index: number) {
    for (const { mesh, instance, matrix } of saved) {
      mesh.setMatrixAt(instance, matrix);
      mesh.userData.instanceVisible[instance] = true;
      mesh.instanceMatrix.needsUpdate = true;
    }
    saved.length = 0;
    if (!floorGrilles[index]) return;
    for (const [mesh, count] of [
      [frames, 4],
      [slats, s.slatCount],
    ] as const) {
      for (let i = 0; i < count; i++) {
        const instance = index * count + i;
        const matrix = new THREE.Matrix4();
        mesh.getMatrixAt(instance, matrix);
        saved.push({ mesh, instance, matrix });
        mesh.setMatrixAt(instance, hidden);
        mesh.userData.instanceVisible[instance] = false;
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
  return Object.assign(root, { setRemovedFace });
}
