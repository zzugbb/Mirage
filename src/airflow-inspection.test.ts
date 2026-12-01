import { test } from "node:test";
import assert from "node:assert/strict";
import {
  airflowEndpointObject,
  airflowInspectionContext,
} from "./airflow-inspection.ts";
import { airflowSnapshot } from "./airflow.ts";
import { devices } from "./installation.ts";
import { spatialSnapshot } from "./spatial.ts";
import { createWorkspace, reviewTransition } from "./review-model.ts";
import { entityById } from "./domain.ts";

test("全部设备气流端点只关联既有制冷单元、格栅排和本机，不生成回风测点", () => {
  const readings = spatialSnapshot(60).readings;
  for (const device of devices) {
    const route = airflowSnapshot(60, readings, device.id).routes[0];
    const ids = route.endpoints.map(
      (endpoint) => airflowEndpointObject(route, endpoint.kind).id,
    );
    assert.equal(ids[0], route.sourceId);
    assert.equal(ids[2], device.id);
    assert.equal(ids[3], route.sourceId);
    assert.equal(ids[4], route.sourceId);
    assert.ok(ids[1].startsWith("grilles-row-"));
    for (const id of ids) assert.ok(entityById(id));
  }
});

test("同一设备支路随回看更新，过期保留静态方向", () => {
  for (const id of ["srv-27", "srv-59"]) {
    const before = airflowSnapshot(40, spatialSnapshot(40).readings, id)
      .routes[0];
    const later = airflowSnapshot(45, spatialSnapshot(45).readings, id)
      .routes[0];
    assert.equal(later.id, before.id);
    assert.deepEqual(later.segments, before.segments);
    if (id === "srv-59") {
      assert.equal(later.animated, false);
      assert.match(later.endpoints[2].detail, /过期/);
    }
  }
});

test("独立气流按显式设备固定支路，回看保留端点核对；定位、图层和预设结束核对", () => {
  const workspace = createWorkspace();
  const context = airflowInspectionContext(workspace.scene, "airflow", 0);
  const route = airflowSnapshot(60, spatialSnapshot(60).readings, "srv-01")
    .routes[0];
  assert.equal(route.deviceId, "srv-01");
  let review = reviewTransition(workspace, {
    type: "scene",
    action: { type: "seek", time: 120 },
  });
  review = reviewTransition(review, { type: "analysis", value: true });
  assert.equal(airflowInspectionContext(review.scene, "airflow", 0), context);
  for (const changed of [
    airflowInspectionContext(
      { ...workspace.scene, focusRevision: 1 },
      "airflow",
      0,
    ),
    airflowInspectionContext(
      { ...workspace.scene, level: "rack" },
      "airflow",
      0,
    ),
    airflowInspectionContext(workspace.scene, "environment", 0),
    airflowInspectionContext(workspace.scene, "airflow", 1),
  ])
    assert.notEqual(changed, context);
});
