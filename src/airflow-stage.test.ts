import { test } from "node:test";
import { PerspectiveCamera, Vector3 } from "three";
import assert from "node:assert/strict";
import {
  airflowStage,
  airflowStageEmphasis,
  showAirflowEndpoint,
} from "./airflow-stage.ts";
import { AirflowGeometry } from "./scene/airflow.ts";
import {
  airflowSnapshot,
  airflowSettings,
  roomAirArrows,
  plenumArrows,
  supplySection,
} from "./airflow.ts";
import { racks } from "./installation.ts";
import { floorGrilles } from "./floor-grilles.ts";
import { spatialSnapshot } from "./spatial.ts";

test("分段观察沿现有送风、穿柜、回风分界，只强调当前段", () => {
  for (const [view, kind] of [
    ["intake", "through"],
    ["return", "return"],
  ] as const) {
    assert.deepEqual(airflowStage(view)!.kinds, [kind]);
    for (const segment of ["supply", "through", "return"] as const)
      assert.equal(
        airflowStageEmphasis(view, segment),
        segment === kind ? 1 : 0.18,
      );
  }
  for (const view of [null, "all"] as const) {
    assert.equal(airflowStage(view), null);
    for (const kind of ["supply", "through", "return"] as const)
      assert.equal(airflowStageEmphasis(view, kind), 1);
  }
});

test("分段上下文只引用既有端点，回风不提供进排风温差", () => {
  const route = airflowSnapshot(60, spatialSnapshot(60).readings).routes[0];
  for (const view of ["intake", "return"] as const)
    for (const endpoint of airflowStage(view)!.endpoints)
      assert.ok(route.endpoints.some((point) => point.kind === endpoint));
  assert.match(airflowStage("return")!.boundary, /待实测/);
  assert.match(airflowStage("intake")!.boundary, /不表示内部/);
});

test("整房箭头独立于代表设备，局部送风剖切与柜前核查各只显示相关内容", () => {
  const geometry = new AirflowGeometry();
  for (const id of ["srv-01", "srv-25", "srv-54", "srv-63"]) {
    const snapshot = airflowSnapshot(60, spatialSnapshot(60).readings, id);
    geometry.update(snapshot);
    const open = () =>
      geometry.roomArrows.children.filter((arrow) => arrow.visible);
    assert.ok(open().some((arrow) => arrow.userData.kind === "supply"));
    assert.ok(open().some((arrow) => arrow.userData.kind === "return"));
    assert.ok(open().some((arrow) => arrow.userData.plenum));
    assert.equal(geometry.deviceFrames.visible, false);
    assert.deepEqual(
      snapshot.routes[0].endpoints
        .filter(({ kind }) => showAirflowEndpoint(null, kind))
        .map(({ kind }) => kind),
      ["supply", "receiver"],
    );
    geometry.update(snapshot, "return");
    assert.ok(open().every((arrow) => arrow.userData.kind === "return"));
    geometry.update(snapshot, "intake");
    assert.equal(geometry.roomArrows.visible, false);
    assert.equal(geometry.deviceFrames.visible, true);
    assert.ok(
      geometry.batches.every(
        (batch) => !batch.band.visible && !batch.sparks.visible,
      ),
    );
    geometry.update(snapshot, "all");
    assert.equal(geometry.endpoints.count, 0);
    assert.ok(open().some((arrow) => arrow.userData.plenum));
    assert.equal(showAirflowEndpoint("all", "receiver"), true);
  }
  geometry.update(null);
  assert.equal(geometry.root.visible, false);
  geometry.dispose();
});

test("近景缩小方向箭头，取景变化保留实体落点", () => {
  const geometry = new AirflowGeometry();
  geometry.update(airflowSnapshot(40, new Map(), "srv-13"));
  const arrow = geometry.roomArrows.children[0];
  const origin = arrow.position.clone();
  const camera = new PerspectiveCamera();
  const position = (distance: number) => {
    camera.position.copy(origin).add(new Vector3(0, 0, distance));
    camera.lookAt(origin);
    geometry.frameRoomArrows(camera);
  };
  position(2);
  assert.ok(arrow.scale.x < 0.4);
  assert.deepEqual(arrow.position, origin);
  position(10);
  assert.equal(arrow.scale.x, 1);
  geometry.dispose();
});

test("桥架量尺只在局部核查时展示，返回后恢复整房送回风", () => {
  const geometry = new AirflowGeometry();
  const snapshot = airflowSnapshot(40, spatialSnapshot(40).readings, "srv-13");
  const tray = geometry.root.getObjectByName("airflow-return-tray-measures")!;
  geometry.update(snapshot, "all");
  assert.equal(tray.visible, false);
  geometry.update(snapshot, "return-tray");
  assert.equal(tray.visible, true);
  assert.equal(geometry.roomArrows.visible, false);
  for (const { kind, band, arrows, sparks } of geometry.batches) {
    assert.equal(band.visible, kind === "return");
    assert.equal(arrows.visible, kind === "return");
    assert.equal(sparks.visible, kind === "return");
  }
  geometry.update(snapshot, "all");
  assert.equal(tray.visible, false);
  assert.equal(geometry.roomArrows.visible, true);
  geometry.dispose();
});

test("两排共用静压箱，送风随柜前格栅，回风在各排柜后抬升", () => {
  const supply = roomAirArrows.filter(({ kind }) => kind === "supply");
  for (const { from, to } of supply) {
    assert.ok(
      floorGrilles.some(
        ({ position: [x, , z] }) => from[0] === x && from[2] === z,
      ),
    );
    assert.ok(to[1] > from[1] && to[2] < from[2]);
  }
  for (const arrow of plenumArrows) {
    assert.ok(arrow.to[2] > arrow.from[2]);
    for (const [x, y, z] of [arrow.from, arrow.to]) {
      assert.ok(Math.abs(x - supplySection.x) < supplySection.width / 2);
      assert.ok(Math.abs(z - supplySection.z) < supplySection.depth / 2);
      assert.ok(y < 0 && y > airflowSettings.plenumBottom);
    }
  }
  const rising = roomAirArrows.filter(
    ({ kind, from, to }) => kind === "return" && to[1] > from[1],
  );
  assert.equal(rising.length, 4);
  for (const { z } of airflowSettings.floorOutlets) {
    assert.ok(supply.some(({ from }) => from[2] === z));
    const row = racks.filter((rack) => Math.abs(rack.position[2] - z) < 1.5);
    assert.equal(row.length, 4);
    assert.ok(row.every((rack) => rack.facing === 1));
    const cabinetZ = row[0].position[2];
    assert.equal(
      rising.filter(
        ({ from, to }) => from[2] < cabinetZ && cabinetZ - to[2] < 1.1,
      ).length,
      2,
    );
  }
});
