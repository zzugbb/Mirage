import assert from "node:assert/strict";
import { test } from "node:test";
import { Box3, Mesh, TubeGeometry, type Object3D } from "three";
import { campusById, campusChildren, supportClimate } from "./campus-layout.ts";
import { createCampusGeometry } from "./scene/campus-geometry.ts";
import { supportPipePair } from "./support-refrigerant.ts";

function pipeMesh(group: Object3D, name: string) {
  const mesh = group.getObjectByName(name);
  assert.ok(
    mesh instanceof Mesh && mesh.geometry instanceof TubeGeometry,
    name,
  );
  return mesh as Mesh<TubeGeometry>;
}
function endpoint(pipe: Mesh<TubeGeometry>, t: number) {
  return pipe.localToWorld(pipe.geometry.parameters.path.getPoint(t));
}

test("半剖中两组冷媒管各自接入室内机和屋面机，首层管在二层楼板上下同轴", () => {
  const building = campusById("building-a")!;
  const { plan, marks, arrangeFloors } = createCampusGeometry(
    building,
    campusChildren(building.id),
  );
  const lower = marks.find((m) => m.child.id === "floor-a-01")!.pick.parent!;
  const upper = marks.find((m) => m.child.id === "floor-a-02")!.pick.parent!;
  const section = plan.getObjectByName("building-section")!;
  plan.updateMatrixWorld(true);
  for (const climate of supportClimate) {
    const id = climate.roomId;
    const indoor = new Box3().setFromObject(
      plan.getObjectByName(id + "-indoor-ac")!,
    );
    const outdoor = new Box3().setFromObject(
      section.getObjectByName(id + "-outdoor-ac")!,
    );
    for (const line of supportPipePair) {
      const floorName = id + "-floor-" + line.name;
      const first = lower.getObjectByName(floorName);
      const up = pipeMesh(upper, floorName),
        roof = pipeMesh(section, id + "-roof-" + line.name);
      const start = first ? pipeMesh(lower, floorName) : up;
      assert.ok(indoor.distanceToPoint(endpoint(start, 0)) < 1e-5);
      assert.ok(outdoor.distanceToPoint(endpoint(roof, 1)) < 1e-5);
      assert.ok(endpoint(up, 1).distanceTo(endpoint(roof, 0)) < 1e-7);
      if (climate.roomId === "support-a-01") {
        assert.ok(first);
        assert.ok(endpoint(start, 1).distanceTo(endpoint(up, 0)) < 1e-7);
        assert.equal(endpoint(up, 0).y, upper.position.y);
      } else assert.equal(first, undefined);
      // 双管从桥架背后的墙边上行。横过走廊的长段位于送排风管及桥架以上。
      const obstacles = [
        "floor-tray-rail",
        "floor-tray-mount",
        "support-vent-duct",
        "floor-power-inspection-shelf",
      ];
      const bounds = obstacles.flatMap((name) =>
        upper
          .getObjectsByProperty("name", name)
          .map((m) => new Box3().setFromObject(m)),
      );
      for (let i = 0; i <= 200; i++) {
        const pt = endpoint(up, i / 200);
        for (const block of bounds)
          assert.ok(block.distanceToPoint(pt) > line.radius);
      }
    }
  }
  arrangeFloors!(true);
  plan.updateMatrixWorld(true);
  assert.equal(section.visible, false);
  for (const line of supportPipePair) {
    const name = "support-a-01-floor-" + line.name;
    const low = endpoint(pipeMesh(lower, name), 1),
      top = endpoint(pipeMesh(upper, name), 0);
    assert.equal(low.x, top.x);
    assert.equal(low.z, top.z);
    assert.ok(Math.abs(top.y - low.y - 4.8) < 1e-8);
  }
  arrangeFloors!(false);
  plan.updateMatrixWorld(true);
  assert.equal(section.visible, true);
  assert.ok(
    endpoint(pipeMesh(lower, "support-a-01-floor-gas"), 1).distanceTo(
      endpoint(pipeMesh(upper, "support-a-01-floor-gas"), 0),
    ) < 1e-7,
  );
});

test("独立楼层保留本层管段和选中归属，楼上的短管起点独立于穿层管", () => {
  for (const [n, id] of [
    ["01", "floor-a-01"],
    ["02", "floor-a-02"],
  ]) {
    const floor = campusById(id)!,
      { plan, marks } = createCampusGeometry(floor, campusChildren(id));
    plan.updateMatrixWorld(true);
    const space = marks.find(({ child }) => child.id === "support-a-" + n)!.pick
      .parent!;
    for (const climate of supportClimate) {
      for (const line of supportPipePair) {
        const name = climate.roomId + "-floor-" + line.name;
        if (climate.roomId === "support-a-02" && n === "01") {
          assert.equal(plan.getObjectByName(name), undefined);
          continue;
        }
        const pipe = pipeMesh(space, name);
        assert.ok(Math.abs(endpoint(pipe, 1).y - 3.55) < 1e-6);
        const y = endpoint(pipe, 0).y;
        assert.ok(
          climate.roomId === "support-a-01" && n === "02"
            ? y === 0
            : y > 2.1 && y < 2.4,
        );
      }
    }
  }
});
