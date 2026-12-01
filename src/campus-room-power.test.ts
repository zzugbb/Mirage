import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { Box3, Raycaster, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import definition from "../assets/public/scenes/room-01.json" with { type: "json" };
import { campusById, campusChildren, campusRoomId } from "./campus-layout.ts";
import { createCampusGeometry } from "./scene/campus-geometry.ts";

test("楼层与半剖的机房配电柜按同一资产的安装位和朝向装配，柜面可拾取", async () => {
  const facility = definition.facilities.find(
    ({ id }) => id === definition.installation.powerDistribution.sourceId,
  )!;
  const room = campusById(campusRoomId)!;
  const floor = campusById(room.parent!)!;
  const building = campusById(floor.parent!)!;
  const file = await readFile(
    new URL("../assets/public/models/power-cabinet.glb", import.meta.url),
  );
  const { scene } = await new GLTFLoader().parseAsync(
    Uint8Array.from(file).buffer,
    "",
  );
  const dimensions = new Box3().setFromObject(scene).getSize(new Vector3());
  dimensions.multiplyScalar(facility.size[1] / dimensions.y);
  for (const scope of [floor, building]) {
    const { plan, arrangeFloors, labelObstacles } = createCampusGeometry(
      scope,
      campusChildren(scope.id),
    );
    for (const separated of arrangeFloors ? [false, true] : [false]) {
      arrangeFloors?.(separated);
      plan.updateMatrixWorld(true);
      const cabinets = plan.getObjectsByProperty("name", "room-power-cabinet");
      assert.equal(cabinets.length, 1);
      const [cabinet] = cabinets;
      assert.equal(cabinet.userData.entityId, facility.id);
      assert.deepEqual(cabinet.position.toArray(), facility.position);
      assert.equal(
        cabinet.rotation.y,
        (facility.modelRotationYDegrees * Math.PI) / 180,
      );
      const center = new Vector3(...room.origin).add(
        new Vector3(...facility.position),
      );
      assert.ok(
        center.distanceTo(cabinet.getWorldPosition(new Vector3())) < 1e-7,
      );
      const enclosure = new Box3()
        .setFromObject(cabinet.getObjectByName("power-enclosure")!)
        .expandByObject(cabinet.getObjectByName("power-service-door")!);
      assert.ok(
        enclosure.getSize(new Vector3()).distanceTo(dimensions) < 0.001,
      );
      const screen = cabinet.getObjectByName("power-display")!;
      const point = screen.getWorldPosition(new Vector3());
      const axis = cabinet.getWorldDirection(new Vector3());
      const probe = new Raycaster(
        point.clone().addScaledVector(axis, 0.22),
        axis.negate(),
      );
      assert.equal(probe.intersectObject(plan)[0].object, screen);
      assert.ok(
        labelObstacles.some(
          (obstacle) =>
            "bounds" in obstacle &&
            obstacle.frame === cabinet.parent &&
            obstacle.bounds.containsPoint(cabinet.position),
        ),
      );
    }
  }
  const upstairs = campusById("floor-a-02")!;
  assert.equal(
    createCampusGeometry(
      upstairs,
      campusChildren(upstairs.id),
    ).plan.getObjectByName("room-power-cabinet"),
    undefined,
  );
});
