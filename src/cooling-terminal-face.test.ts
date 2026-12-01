import assert from "node:assert/strict";
import { test } from "node:test";
import { Raycaster, Vector3 } from "three";
import { airflowSnapshot, supplySection } from "./airflow.ts";
import { coolingAirPorts, coolingAirUnit } from "./cooling-air-unit.ts";
import { coolingTerminalAnchors } from "./cooling-terminal-face.ts";
import { createCoolingCabinet } from "./scene/cooling-cabinet.ts";
import { createRoomFloor } from "./scene/room-surfaces.ts";
import definition from "../assets/public/scenes/room-01.json" with { type: "json" };

function close(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} / ${expected}`);
}

test("地坪和简模底框共用真实开口，顶部开口两侧有结构", () => {
  const cabinet = createCoolingCabinet(false);
  cabinet.position.fromArray(coolingAirUnit.position);
  cabinet.updateMatrixWorld(true);
  const floor = createRoomFloor(
    definition.room.size[0],
    definition.room.size[2],
  );
  floor.updateMatrixWorld(true);
  const center = new Vector3(...coolingAirPorts.supply);
  const up = new Vector3(0, 1, 0);
  const through = new Raycaster(center.clone().addScaledVector(up, -0.2), up);
  assert.deepEqual(through.intersectObjects([floor, cabinet]), []);
  const beside = new Raycaster(
    center.clone().add(new Vector3(0.46, -0.2, 0)),
    up,
  );
  assert.ok(beside.intersectObject(floor).length > 0);
  const down = new Raycaster(
    new Vector3(...coolingAirPorts.receiver).add(new Vector3(0.46, 0.2, 0)),
    up.clone().negate(),
  );
  assert.equal(
    down.intersectObject(cabinet)[0].object.name,
    "top-return-inlet",
  );
});

test("两排支路共用实际机组开口，底部送风与架空地板齐平", () => {
  for (const id of ["srv-13", "srv-55"]) {
    const [route] = airflowSnapshot(40, new Map(), id).routes;
    assert.equal(route.sourceId, coolingAirUnit.id);
    for (const kind of ["supply", "receiver"] as const)
      assert.deepEqual(
        route.endpoints.find((endpoint) => endpoint.kind === kind)?.point,
        coolingAirPorts[kind],
      );
  }
  close(coolingAirPorts.supply[1], definition.rendering.floor.surfaceY);
  close(coolingAirPorts.receiver[1] - coolingAirPorts.supply[1], 1.9);
});

test("整房标注指向机组顶部和局部地板剖口", () => {
  assert.deepEqual(coolingTerminalAnchors.receiver, coolingAirPorts.receiver);
  const [x, y, z] = coolingTerminalAnchors.supply;
  assert.ok(Math.abs(x - supplySection.x) < supplySection.width / 2);
  assert.ok(Math.abs(z - supplySection.z) < supplySection.depth / 2);
  close(y, definition.rendering.floor.surfaceY);
});
