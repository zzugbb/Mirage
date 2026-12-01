import { test } from "node:test";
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
} from "./airflow.ts";
import { racks } from "./installation.ts";
import { floorGrilles } from "./floor-grilles.ts";
import { spatialSnapshot } from "./spatial.ts";

test("分段观察沿现有送风、穿柜、回风分界，只强调当前段", () => {
  for (const [view, kind] of [
    ["supply", "supply"],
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
  for (const view of ["supply", "intake", "return"] as const)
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
    assert.ok(open().every((arrow) => !arrow.userData.plenum));
    assert.equal(geometry.deviceFrames.visible, false);
    geometry.update(snapshot, "supply");
    assert.ok(open().some((arrow) => arrow.userData.plenum));
    assert.ok(open().every((arrow) => arrow.userData.kind === "supply"));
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
    geometry.update(snapshot, "terminals");
    assert.equal(geometry.endpoints.count, 2);
    assert.deepEqual(
      snapshot.routes[0].endpoints
        .filter((e) => showAirflowEndpoint("terminals", e.kind))
        .map((e) => e.kind),
      ["supply", "receiver"],
    );
    geometry.update(snapshot, "all");
    assert.equal(geometry.endpoints.count, 0);
    assert.equal(geometry.roomArrows.visible, true);
    assert.equal(showAirflowEndpoint("all", "receiver"), false);
  }
  geometry.update(null);
  assert.equal(geometry.root.visible, false);
  geometry.dispose();
});

test("送回风柜面量尺与回风侧梁量尺各自切换，保留原支路端点", () => {
  const geometry = new AirflowGeometry();
  const snapshot = airflowSnapshot(40, spatialSnapshot(40).readings, "srv-13");
  const face = geometry.root.getObjectByName("airflow-terminal-face-measures")!;
  const outline = geometry.root.getObjectByName(
    "airflow-terminal-face-outline",
  )!;
  const tray = geometry.root.getObjectByName("airflow-return-tray-measures")!;
  assert.deepEqual(
    snapshot.routes[0].endpoints
      .filter(({ kind }) => showAirflowEndpoint("terminal-face", kind))
      .map(({ kind }) => kind),
    ["supply", "receiver"],
  );
  geometry.update(snapshot, "terminal-face");
  geometry.animate(40);
  assert.equal(face.visible, true);
  assert.equal(outline.visible, true);
  assert.equal(tray.visible, false);
  assert.equal(geometry.endpoints.count, 2);
  for (const { band, arrows, sparks } of geometry.batches) {
    assert.equal(band.visible, false);
    assert.equal(arrows.visible, false);
    assert.equal(sparks.visible, false);
  }
  geometry.update(snapshot, "return-tray");
  assert.equal(face.visible, false);
  assert.equal(outline.visible, false);
  assert.equal(tray.visible, true);
  for (const { kind, band, arrows, sparks } of geometry.batches) {
    assert.equal(band.visible, kind === "return");
    assert.equal(arrows.visible, kind === "return");
    assert.equal(sparks.visible, kind === "return");
  }
  geometry.update(snapshot, "terminal-face");
  assert.equal(face.visible, true);
  assert.equal(tray.visible, false);
  geometry.update(null);
  assert.equal(face.visible, false);
  assert.equal(tray.visible, false);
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
  const rising = roomAirArrows.filter(
    ({ kind, from, to }) => kind === "return" && to[1] > from[1],
  );
  assert.equal(rising.length, 4);
  for (const { z } of airflowSettings.floorOutlets) {
    assert.ok(supply.some(({ from }) => from[2] === z));
    assert.ok(
      plenumArrows.some(
        ({ from, to }) => from[2] === z && to[2] === z && to[0] > from[0],
      ),
    );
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
