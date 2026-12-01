import { Raycaster, Vector3 } from "three";
import { refrigerantPipe } from "./scene/refrigerant-pipe.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { campusById, campusPosition } from "./campus-layout.ts";
import {
  campusRefrigerantRun,
  coolingRejection,
  refrigerantLines,
  roomRefrigerantStub,
} from "./cooling-rejection.ts";
import { coolingAirUnit } from "./cooling-air-unit.ts";

test("两根制冷剂管从机组侧面经走廊、外墙接至同一台冷凝器", () => {
  const zone = campusById(coolingRejection.zoneId)!;
  const building = campusById("building-a")!;
  const westWall = campusPosition(building.id, [
    0,
    0,
    -building.size[2] / 2,
  ])![0];
  const room = campusById(coolingRejection.roomId)!;
  assert.equal(room.kind, "room");
  assert.equal(coolingRejection.sourceId, coolingAirUnit.id);
  for (const { offset } of refrigerantLines) {
    const stub = roomRefrigerantStub(offset);
    const { covered, outside } = campusRefrigerantRun(offset);
    assert.equal(
      stub[0][0],
      coolingAirUnit.position[0] - coolingAirUnit.size[0] / 2,
    );
    assert.deepEqual(
      covered.slice(0, stub.length),
      stub.map((point) => campusPosition(room.id, point)),
    );
    assert.deepEqual(covered.at(-1), outside[0]);
    assert.ok(covered.every(([, y]) => y > 0));
    assert.ok(covered.at(-2)![0] > westWall && outside[0][0] < westWall);
    assert.equal(covered.at(-2)![1], outside[0][1]);
    assert.ok(outside.every(([x]) => x < westWall));
    const [x, y, z] = outside.at(-1)!;
    assert.equal(x, zone.origin[0] + coolingRejection.portX);
    assert.equal(z, zone.origin[2] + offset);
    assert.equal(y, coolingRejection.portHeight);
  }
  assert.notDeepEqual(
    campusRefrigerantRun(refrigerantLines[0].offset).outside,
    campusRefrigerantRun(refrigerantLines[1].offset).outside,
  );
});

test("重合的转折点仍保留两根外墙立管和低位横管", () => {
  for (const { id, offset, radius, color } of refrigerantLines) {
    const { outside } = campusRefrigerantRun(offset);
    const pipe = refrigerantPipe(id, outside, radius, color);
    pipe.updateMatrixWorld(true);
    const [x, , z] = outside[1];
    const y = 1.75;
    const sideRay = new Raycaster(
      new Vector3(x, y, z + 0.16),
      new Vector3(0, 0, -1),
    );
    const [vertical] = sideRay.intersectObject(pipe);
    assert.ok(vertical, id + " · 立管在支架轴线上");
    assert.ok(Math.abs(vertical.point.z - z - radius) < 0.006);

    const midpoint = new Vector3(...outside[3]).lerp(
      new Vector3(...outside[4]),
      0.5,
    );
    const topRay = new Raycaster(
      midpoint.clone().add(new Vector3(0, 0.4, 0)),
      new Vector3(0, -1, 0),
    );
    const [horizontal] = topRay.intersectObject(pipe);
    assert.ok(horizontal, id + " · 低位横管接入机组");
    assert.ok(Math.abs(horizontal.point.y - midpoint.y - radius) < 0.006);
    pipe.geometry.dispose();
    pipe.material.dispose();
  }
});
