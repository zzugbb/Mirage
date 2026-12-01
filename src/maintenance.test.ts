import { test } from "node:test";
import assert from "node:assert/strict";
import definition from "../assets/public/scenes/room-01.json" with { type: "json" };
import {
  maintenanceAisle,
  maintenanceAisleSequence,
  findMaintenanceAisles,
  reserveGapText,
  maintenanceAreas,
  maintenanceSettings,
} from "./maintenance.ts";
import { Matrix4, Vector3 } from "three";
import { aisleDoorSweeps, doorTip } from "./door-sweep.ts";
import {
  createRackRearDoors,
  poseRackRearDoors,
} from "./scene/rack-enclosure.ts";
import { mechanismTransform } from "./mechanics.ts";
import { MaintenanceGeometry } from "./scene/maintenance.ts";

test("维护范围绑定稳定机柜身份，按正面方向布置，未知对象不生成范围", () => {
  assert.deepEqual(maintenanceAreas("unknown"), []);
  assert.deepEqual(maintenanceAreas("srv-01"), []);
  for (const rack of definition.installation.racks) {
    const [front, rear] = maintenanceAreas(rack.id);
    assert.equal(front.rackId, rack.id);
    assert.equal(rear.rackId, rack.id);
    assert.equal(front.rackName, rack.name);
    for (const area of [front, rear]) {
      const edge = area.direction > 0 ? area.bounds.minZ : area.bounds.maxZ;
      assert.ok(
        Math.abs(
          edge -
            rack.position[2] -
            (area.direction * definition.rack.size[2]) / 2,
        ) < 1e-8,
      );
    }
    assert.equal(
      front.width,
      definition.rack.size[0] + maintenanceSettings.sidePadding * 2,
    );
    assert.equal(front.depth, maintenanceSettings.frontDepth);
    assert.equal(rear.depth, maintenanceSettings.rearDepth);
  }
});

test("样板八柜的预留范围在室内，不占其他机柜或已定义设施的平面位置", () => {
  const obstacles = [
    ...definition.installation.racks.map((rack) => ({
      id: rack.id,
      position: rack.position,
      size: definition.rack.size,
    })),
    ...definition.facilities,
  ];
  const halfWall = definition.room.wallThickness / 2;
  for (const rack of definition.installation.racks)
    for (const { bounds } of maintenanceAreas(rack.id)) {
      assert.ok(bounds.minX > -definition.room.size[0] / 2 + halfWall);
      assert.ok(bounds.maxX < definition.room.size[0] / 2 - halfWall);
      assert.ok(bounds.minZ > -definition.room.size[2] / 2 + halfWall);
      assert.ok(bounds.maxZ < definition.room.size[2] / 2 - halfWall);
      for (const obstacle of obstacles.filter(
        (object) => object.id !== rack.id,
      )) {
        const [x, , z] = obstacle.position;
        assert.ok(
          bounds.maxX <= x - obstacle.size[0] / 2 ||
            bounds.minX >= x + obstacle.size[0] / 2 ||
            bounds.maxZ <= z - obstacle.size[2] / 2 ||
            bounds.minZ >= z + obstacle.size[2] / 2,
          `${rack.id} 的范围不得占用 ${obstacle.id}`,
        );
      }
    }
});

test("柜前预留覆盖当前门扇扫掠及导轨抽出投影，不把预留尺寸当作净距", () => {
  const rack = definition.installation.racks[0];
  const front = maintenanceAreas(rack.id)[0];
  const width = definition.rack.size[0];
  // 用整柜宽度保守包络门扇；实际门扇略窄，当前门铰在正面左侧。
  for (
    let angle = 0;
    angle <= definition.rack.motion.doorAngleDegrees;
    angle++
  ) {
    const radians = (angle * Math.PI) / 180;
    const x =
      rack.position[0] + rack.facing * (-width / 2 + width * Math.cos(radians));
    const z =
      rack.position[2] +
      rack.facing * (definition.rack.size[2] / 2 + width * Math.sin(radians));
    assert.ok(x >= front.bounds.minX && x <= front.bounds.maxX);
    assert.ok(z >= front.bounds.minZ - 1e-8 && z <= front.bounds.maxZ);
  }
  assert.ok(front.depth > definition.rack.motion.trayTravel);
  assert.match(maintenanceSettings.description, /非实测净距/);
});

test("维护几何不参与拾取，保留遮挡和缓冲，转场及离开总览时能完整收起", () => {
  const geometry = new MaintenanceGeometry();
  const resources = [
    geometry.geometry,
    geometry.border.material,
    geometry.fill.material,
    geometry.ruler.material,
    geometry.overlap.material,
  ];
  const buffer = geometry.border.instanceMatrix;
  geometry.update(maintenanceAreas("rack-a01"));
  assert.equal(geometry.border.count, 8);
  assert.equal(geometry.fill.count, 2);
  assert.equal(geometry.root.visible, true);
  geometry.setReady(false);
  assert.equal(geometry.root.visible, false);
  geometry.setReady(true);
  assert.equal(geometry.root.visible, true);
  geometry.update(maintenanceAreas("rack-a08"));
  assert.equal(geometry.border.instanceMatrix, buffer);
  for (const mesh of [geometry.border, geometry.fill, geometry.ruler]) {
    assert.equal(mesh.material.depthTest, true);
    const hits: never[] = [];
    mesh.raycast({} as never, hits);
    assert.deepEqual(hits, []);
  }
  geometry.update([]);
  geometry.setReady(true);
  assert.equal(geometry.root.visible, false);
  assert.equal(geometry.border.count, 0);
  assert.equal(geometry.fill.count, 0);
  let disposed = 0;
  for (const resource of resources)
    resource.addEventListener("dispose", () => disposed++);
  geometry.dispose();
  assert.equal(disposed, resources.length);
  assert.equal(geometry.root.children.length, 0);
});

test("四个排间通道从任一侧得到相同的对柜，标尺连接两侧预留的外边界", () => {
  assert.equal(maintenanceAisle("room-01"), undefined);
  const geometry = new MaintenanceGeometry();
  const seen = new Set<string>();
  const matrix = new Matrix4(),
    center = new Vector3();
  for (const rack of definition.installation.racks) {
    const aisle = maintenanceAisle(rack.id)!;
    assert.ok(aisle);
    seen.add(aisle.id);
    assert.equal(
      maintenanceAisle(aisle.front.rackId),
      maintenanceAisle(aisle.rear.rackId),
    );
    assert.equal(aisle.front.kind, "front");
    assert.equal(aisle.rear.kind, "rear");
    assert.ok(Math.abs(aisle.faceDistance - 2.5) < 1e-8);
    assert.ok(
      Math.abs(
        aisle.faceDistance - aisle.front.depth - aisle.rear.depth - aisle.gap,
      ) < 1e-8,
    );
    assert.equal(reserveGapText(aisle.gap), "预留间隔 0.40 m");
    geometry.update([aisle.front, aisle.rear], aisle);
    assert.equal(geometry.ruler.count, 3);
    for (const [i, z] of [
      aisle.front.bounds.maxZ,
      (aisle.startZ + aisle.endZ) / 2,
      aisle.rear.bounds.minZ,
    ].entries()) {
      geometry.ruler.getMatrixAt(i, matrix);
      center.setFromMatrixPosition(matrix);
      assert.ok(
        Math.abs(center.x - aisle.x) < 1e-6 && Math.abs(center.z - z) < 1e-6,
      );
      if (i === 1)
        assert.ok(
          Math.abs(new Vector3().setFromMatrixScale(matrix).z - aisle.gap) <
            1e-6,
        );
    }
  }
  assert.equal(seen.size, 4);
  assert.equal(reserveGapText(-0.15), "预留重叠 0.15 m");
  assert.equal(reserveGapText(0), "预留边界相接");
  geometry.update(maintenanceAreas("rack-a01"));
  assert.equal(geometry.ruler.count, 0);
  geometry.dispose();
});

test("沿排核对按实际横向位置移动，保留当前预览侧，边界不循环", () => {
  assert.equal(maintenanceAisleSequence("room-01"), null);
  for (const rack of definition.installation.racks) {
    const sequence = maintenanceAisleSequence(rack.id)!;
    const row = definition.installation.racks
      .filter((r) => r.position[2] === rack.position[2])
      .sort((a, b) => a.position[0] - b.position[0]);
    const index = row.indexOf(rack);
    assert.deepEqual(sequence, {
      index,
      count: 4,
      previous: row[index - 1]?.id,
      next: row[index + 1]?.id,
    });
  }
});

test("通道名单每组只列一次，可用任一侧柜号或两端组合查找", () => {
  const all = findMaintenanceAisles("");
  assert.equal(all.length, 4);
  assert.equal(new Set(all.map(({ id }) => id)).size, all.length);
  const target = maintenanceAisle("rack-a07")!;
  assert.deepEqual(findMaintenanceAisles("Ｂ０３"), [target]);
  assert.deepEqual(findMaintenanceAisles("a03 B03"), [target]);
  assert.deepEqual(findMaintenanceAisles("A02 B03"), []);
});

test("四组通道的自由边轨迹与前后门机构同向；最大进深按全行程而非末端计算", () => {
  const { rack } = definition;
  const { frontDoor, rearDoor } = rack.enclosure;
  const rear = createRackRearDoors();
  const leafWidth = (rearDoor.width - rearDoor.seam) / 2;
  for (const aisle of findMaintenanceAisles("")) {
    const [front, back] = aisleDoorSweeps(aisle);
    const frontRack = definition.installation.racks.find(
      (r) => r.id === aisle.front.rackId,
    )!;
    const rearRack = definition.installation.racks.find(
      (r) => r.id === aisle.rear.rackId,
    )!;
    for (const progress of [0, 0.25, 0.5, 0.75, 1]) {
      const { doorAngle } = mechanismTransform({
        door: progress,
        tray: 0,
        inspection: 0,
      });
      const end = new Vector3(frontDoor.width, 0, 0).applyAxisAngle(
        new Vector3(0, 1, 0),
        doorAngle,
      );
      const point = doorTip(front.leaves[0], (-doorAngle * 180) / Math.PI);
      assert.ok(
        Math.abs(point.x - frontRack.position[0] - frontDoor.hingeX - end.x) <
          1e-8,
      );
      assert.ok(
        Math.abs(point.z - frontRack.position[2] - frontDoor.hingeZ - end.z) <
          1e-8,
      );
      poseRackRearDoors(rear, progress);
      for (const [i, side] of ["left", "right"].entries()) {
        const leaf = rear.getObjectByName("rear-door-" + side)!;
        const tip = leaf.localToWorld(
          new Vector3(i === 0 ? leafWidth : -leafWidth, 0, 0),
        );
        const planar = doorTip(
          back.leaves[i],
          (Math.abs(leaf.rotation.y) * 180) / Math.PI,
        );
        assert.ok(
          Math.abs(planar.x - rearRack.position[0] - tip.x) < 1e-8 &&
            Math.abs(planar.z - rearRack.position[2] - tip.z) < 1e-8,
        );
      }
    }
    assert.deepEqual([front.peak.angle, back.peak.angle], [90, 90]);
    for (const sweep of [front, back]) {
      assert.ok(
        sweep.open.angle > sweep.peak.angle &&
          sweep.peak.depth > sweep.open.depth,
      );
      assert.ok(
        Math.abs(sweep.peak.remaining + sweep.peak.depth - sweep.area.depth) <
          1e-8,
      );
    }
    assert.ok(Math.abs(front.peak.depth - 0.59) < 1e-8);
    assert.ok(Math.abs(back.peak.depth - 0.276) < 1e-8);
  }
});
