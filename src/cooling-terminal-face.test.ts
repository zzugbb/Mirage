import assert from "node:assert/strict";
import { test } from "node:test";
import { PerspectiveCamera, Raycaster, Vector3 } from "three";
import { airflowSnapshot } from "./airflow.ts";
import { airflowViewFrame } from "./airflow-view.ts";
import { coolingTerminalFace } from "./cooling-terminal-face.ts";
import { coolingAirPorts, coolingAirUnit } from "./cooling-air-unit.ts";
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

test("两排支路共用机组底部送风和顶部回风的开口与高度", () => {
  for (const deviceId of ["srv-13", "srv-55"]) {
    const [route] = airflowSnapshot(40, new Map(), deviceId).routes;
    const face = coolingTerminalFace(route);
    assert.ok(face);
    assert.equal(face.source.id, "cooling-01");
    close(face.floorY, 0.0445);
    close(face.separation, 1.9);
    assert.deepEqual(face.portSize, [0.8, 0.44]);
    assert.deepEqual(
      face.terminals.map(({ kind }) => kind),
      ["supply", "receiver"],
    );
    for (const [index, terminal] of face.terminals.entries()) {
      const endpoint = route.endpoints.find(
        (item) => item.kind === terminal.kind,
      )!;
      assert.deepEqual(terminal.point.toArray(), endpoint.point);
      close(terminal.projection.y, terminal.point.y);
      close(terminal.heightAboveFloor, [0, 1.9][index]);
      assert.deepEqual(face.rulers[1 + index * 2], [
        terminal.projection,
        terminal.point,
      ]);
    }
    const heights = Array.from(
      new Set(face.outline.flat().map((point) => point.y)),
    );
    assert.equal(heights.length, 2);
    close(heights[0], face.floorY - 0.002);
    close(heights[1], face.floorY + 1.9 + 0.002);
  }
});

test("未登记制冷源或缺少端点时没有量尺", () => {
  const [route] = airflowSnapshot(40, new Map(), "srv-55").routes;
  for (const sourceId of ["unknown", "power-01"]) {
    assert.equal(coolingTerminalFace({ ...route, sourceId }), null);
  }
  for (const kind of ["supply", "receiver"]) {
    assert.equal(
      coolingTerminalFace({
        ...route,
        endpoints: route.endpoints.filter((endpoint) => endpoint.kind !== kind),
      }),
      null,
    );
  }
});

test("制冷柜送回风取景容纳两种桌面画幅的上下风口与量尺", () => {
  const [route] = airflowSnapshot(40, new Map(), "srv-13").routes;
  const face = coolingTerminalFace(route)!;
  for (const [width, height] of [
    [852, 836],
    [744, 704],
  ]) {
    const rect = { left: 290, top: 90, right: width - 30, bottom: height - 24 };
    const fit = airflowViewFrame(route, "terminal-face", width, height, rect);
    const camera = new PerspectiveCamera(40, width / height, 0.01, 150);
    camera.position.copy(fit.position);
    camera.lookAt(fit.target);
    camera.updateMatrixWorld();
    for (const point of face.points) {
      const projected = point.clone().project(camera);
      const x = ((projected.x + 1) * width) / 2;
      const y = ((1 - projected.y) * height) / 2;
      assert.ok(
        x > rect.left && x < rect.right && y > rect.top && y < rect.bottom,
      );
    }
  }
});
