import { test } from "node:test";
import assert from "node:assert/strict";
import definition from "../assets/public/scenes/room-01.json" with { type: "json" };
import {
  campusById,
  campusBuildingEntrance,
  campusChildren,
  campusCoverage,
  campusFloorPlan,
  campusNodes,
  campusPath,
  campusPosition,
  campusRoomId,
  campusSitePlan,
  loadingVehiclePose,
  heatService,
} from "./campus-layout.ts";
import { spatialSnapshot } from "./spatial.ts";

test("空间身份及所属层稳定，楼层入口复用现有机房尺寸", () => {
  assert.equal(
    new Set(campusNodes.map(({ id }) => id)).size,
    campusNodes.length,
  );
  assert.deepEqual(
    campusPath(campusRoomId).map(({ id }) => id),
    ["campus-01", "building-a", "floor-a-01", "room-01"],
  );
  assert.deepEqual(campusById(campusRoomId)?.size, definition.room.size);
  assert.deepEqual(
    campusChildren("floor-a-02").map(({ kind }) => kind),
    ["support"],
  );
  for (const node of campusNodes)
    if (node.parent) assert.ok(campusById(node.parent), node.id);
  assert.deepEqual(campusPath("missing"), []);
});

test("楼层门洞、通道和区域内布置共用同一配置", () => {
  const first = campusFloorPlan("floor-a-01")!;
  const room = first.areas.find(({ id }) => id === campusRoomId)!;
  const entrance = definition.room.fixtures.find(
    ({ id }) => id === definition.room.entrance.fixtureId,
  )!;
  assert.deepEqual(room.doorway, {
    x: entrance.position[0],
    z: entrance.position[2],
    width: definition.room.entrance.openingWidth,
    height: definition.room.entrance.openingHeight,
  });
  assert.equal(
    room.access.x,
    campusById(campusRoomId)!.origin[0] + room.doorway.x,
  );
  assert.equal(room.equipment.length, definition.installation.racks.length);

  for (const id of ["floor-a-01", "floor-a-02"]) {
    const floor = campusById(id)!;
    const { corridor, areas } = campusFloorPlan(id)!;
    assert.ok(corridor.center[1] - corridor.depth / 2 >= -floor.size[2] / 2);
    for (const area of areas) {
      const node = campusById(area.id)!;
      assert.ok(area.access.length > 0 && area.access.fromZ < area.access.toZ);
      assert.ok(
        Math.abs(area.access.x) + area.doorway.width / 2 <= corridor.width / 2,
      );
      for (const equipment of area.equipment) {
        assert.ok(
          Math.abs(equipment.center[0]) + equipment.width / 2 <
            node.size[0] / 2,
        );
        assert.ok(
          Math.abs(equipment.center[1]) + equipment.depth / 2 <
            node.size[2] / 2,
        );
      }
    }
  }
  assert.equal(campusFloorPlan("campus-01"), null);
});

test("房间局部坐标经建筑朝向变换，楼层标高保留园区基准", () => {
  assert.deepEqual(campusPosition("floor-a-02"), [-7, 5, -4]);
  const first = campusFloorPlan("floor-a-01")!;
  const second = campusFloorPlan("floor-a-02")!;
  assert.deepEqual(first.stair, second.stair);
  const entry = campusBuildingEntrance("building-a")!.point;
  assert.deepEqual(entry, [-17, 0, first.corridor.center[1]]);
  assert.ok(
    campusPosition("building-a", entry)!.every(
      (value, index) => Math.abs(value - [-17.4, 0, 13][index]) < 1e-10,
    ),
  );
  assert.equal(campusBuildingEntrance("campus-01"), null);
  const relative = campusPosition(campusRoomId, [0, 1, 1])!;
  assert.ok(
    relative.every(
      (value, index) => Math.abs(value - [-8.5, 1, 2.5][index]) < 1e-10,
    ),
  );
  assert.equal(campusPosition("missing"), null);
});

test("园区建筑入口、道路和室外设施使用连贯的配置边界", () => {
  const site = campusSitePlan("campus-01")!;
  const entrance = campusBuildingEntrance("building-a")!;
  assert.deepEqual(site.entrance, {
    ...entrance,
    point: campusPosition("building-a", entrance.point),
  });
  assert.ok(
    site.entrance!.point[2] < site.mainRoad.center[1] - site.mainRoad.depth / 2,
  );
  assert.ok(
    Math.abs(
      site.serviceRoad.center[1] +
        site.serviceRoad.depth / 2 -
        (site.mainRoad.center[1] - site.mainRoad.depth / 2),
    ) < 1e-10,
  );
  const campus = campusById("campus-01")!;
  const building = campusById("building-a")!;
  for (const zone of site.zones) {
    const { origin, size } = campusById(zone.id)!;
    const wallOffset = building.size[2] / 2;
    if (zone.kind === "heat") {
      assert.ok(origin[0] + size[0] / 2 < building.origin[0] - wallOffset);
      assert.ok(
        Math.abs(
          zone.access.center[1] +
            zone.access.depth / 2 -
            (site.mainRoad.center[1] - site.mainRoad.depth / 2),
        ) < 1e-8,
      );
    } else {
      assert.ok(origin[0] - size[0] / 2 > building.origin[0] + wallOffset);
    }
    assert.ok(Math.abs(origin[0]) + size[0] / 2 < campus.size[0] / 2);
    assert.ok(Math.abs(origin[2]) + size[2] / 2 < campus.size[2] / 2);
    assert.ok(zone.access.width > 0 && zone.access.depth < size[2]);
    assert.equal(campusCoverage(zone.id, new Map()).rooms, 0);
  }
  const { point, apron } = site.equipmentAccess!;
  const yard = campusById("outdoor-yard")!;
  const heat = campusById("outdoor-heat")!;
  const driveway = site.zones.find(({ id }) => id === yard.id)!.access;
  assert.ok(
    yard.origin[0] - yard.size[0] / 2 > heat.origin[0] + heat.size[0] / 2,
  );
  assert.ok(apron.center[0] - apron.width / 2 === point[0]);
  assert.ok(
    apron.center[0] + apron.width / 2 === yard.origin[0] - yard.size[0] / 2,
  );
  const yardGateEnd = driveway.center[1] + driveway.depth / 2;
  assert.ok(yardGateEnd - (point[2] + apron.depth / 2) >= 1.2);
  assert.ok(yardGateEnd < yard.origin[2] + yard.size[2] / 2);
  assert.ok(driveway.depth > 8.9);
  assert.equal(campusSitePlan("floor-a-01"), null);
});

test("样板厢式车倒入和转向主路驶出时，车体扫掠通过道口并避开维护区", () => {
  const { loading, serviceRoad, zones, equipmentAccess, walkWidth } =
    campusSitePlan("campus-01")!;
  const freightLaneEdge = equipmentAccess!.point[2] - walkWidth / 2;
  const driveway = zones.find(({ id }) => id === "outdoor-yard")!.access;
  const roadEdge = serviceRoad.center[0] - serviceRoad.width / 2;
  const roadFar = serviceRoad.center[0] + serviceRoad.width / 2;
  const yardEdge = driveway.center[0] - driveway.width / 2;
  const { van, bay, unloading, maintenance } = loading;
  const rear = -van.rearOverhang;
  const front = rear + van.length;
  const half = van.width / 2;
  for (const direction of ["reverse", "exit"] as const) {
    let crossings = 0;
    for (let step = 0; step <= 400; step++) {
      const { x, z, angle } = loadingVehiclePose(
        loading,
        step / 400,
        direction,
      );
      const sin = Math.sin(angle);
      const cos = Math.cos(angle);
      const corners = [
        [rear, -half],
        [rear, half],
        [front, half],
        [front, -half],
      ].map(([along, side]) => [
        x + along * sin + side * cos,
        z - along * cos + side * sin,
      ]);
      const inApron = corners.filter(([x]) => x >= yardEdge && x <= roadEdge);
      for (const [index, a] of corners.entries()) {
        const b = corners[(index + 1) % corners.length];
        assert.ok(a[0] < roadFar);
        if (a[0] < yardEdge)
          assert.ok(a[1] > maintenance.center[1] + maintenance.depth / 2);
        for (const edge of [yardEdge, roadEdge]) {
          if ((a[0] - edge) * (b[0] - edge) < 0)
            inApron.push([
              edge,
              a[1] + ((b[1] - a[1]) * (edge - a[0])) / (b[0] - a[0]),
            ]);
        }
      }
      for (const [, z] of inApron) {
        crossings++;
        assert.ok(
          Math.abs(z - loading.driveway.centerZ) <
            loading.driveway.width / 2 - 0.24,
        );
        assert.ok(z < freightLaneEdge);
      }
    }
    assert.ok(crossings > 0);
  }
  const parked = loadingVehiclePose(loading, 1);
  assert.ok(parked.x + rear > unloading.center[0] + unloading.width / 2);
  assert.ok(parked.x + front < bay.center[0] + bay.width / 2);
  assert.ok(Math.abs(parked.z - bay.center[1]) + half < bay.depth / 2);
});

test("检修车从主路倒进西侧装卸位，两处机位可整机平移至道口", () => {
  const { zones, mainRoad, loading } = campusSitePlan("campus-01")!;
  const apron = zones.find((z) => z.kind === "heat")!.access;
  const pad = campusById("outdoor-heat")!;
  const north = mainRoad.center[1] - mainRoad.depth / 2;
  const south = mainRoad.center[1] + mainRoad.depth / 2;
  const padSouth = pad.origin[2] + pad.size[2] / 2;
  function paved(x: number, z: number) {
    if (z >= north - 1e-8)
      return (
        z <= south && Math.abs(x - mainRoad.center[0]) <= mainRoad.width / 2
      );
    if (z > padSouth) return Math.abs(x - apron.center[0]) <= apron.width / 2;
    return (
      Math.abs(x - pad.origin[0]) <= pad.size[0] / 2 &&
      z >= pad.origin[2] - pad.size[2] / 2
    );
  }
  const { condenser, reserved, vehicleBay } = heatService;
  const { van, reverse } = loading;
  const radius = reverse.radius;
  const [lane, stop] = vehicleBay.center;
  const roadZ = mainRoad.center[1] - 0.3;
  const stopAxle = stop - (van.length / 2 - van.rearOverhang);
  const perimeter: [number, number][] = [];
  for (let i = 0; i <= 24; i++) {
    const along = (van.length * i) / 24 - van.rearOverhang;
    const across = van.width * (i / 24 - 0.5);
    perimeter.push(
      [along, -van.width / 2],
      [along, van.width / 2],
      [-van.rearOverhang, across],
      [van.length - van.rearOverhang, across],
    );
  }
  function checkVan(x: number, z: number, angle: number) {
    const cos = Math.cos(angle),
      sin = Math.sin(angle);
    for (const [along, across] of perimeter) {
      const px = x + cos * along - sin * across,
        pz = z + sin * along + cos * across;
      assert.ok(paved(px, pz), "车体应落在道路、道口或场坪内");
      for (const bay of [condenser, reserved])
        assert.ok(
          Math.abs(px - bay.center[0]) > bay.width / 2 ||
            Math.abs(pz - bay.center[1]) > bay.depth / 2,
        );
    }
  }
  for (let i = 0; i <= 160; i++) {
    const t = i / 160;
    const a = (t * Math.PI) / 2;
    checkVan(
      lane + radius - radius * Math.sin(a),
      roadZ - radius + radius * Math.cos(a),
      a,
    );
    checkVan(
      lane,
      roadZ - radius + (stopAxle - roadZ + radius) * t,
      Math.PI / 2,
    );
  }
  // 以整个设备座的外廓作为搬运包络。从机位侧移入共用通道，再沿直线运至主路。
  for (const [bay, other] of [
    [condenser, reserved],
    [reserved, condenser],
  ] as const) {
    for (let i = 0; i <= 80; i++) {
      const t = i / 80;
      for (const [x, z] of [
        [bay.center[0] + (lane - bay.center[0]) * t, bay.center[1]],
        [lane, bay.center[1] + (roadZ - bay.center[1]) * t],
      ]) {
        assert.ok(
          Math.abs(x - other.center[0]) > (bay.width + other.width) / 2 ||
            Math.abs(z - other.center[1]) > (bay.depth + other.depth) / 2,
        );
        for (const dx of [-bay.width / 2, bay.width / 2])
          for (const dz of [-bay.depth / 2, bay.depth / 2])
            assert.ok(paved(x + dx, z + dz));
      }
    }
  }
});

test("上层按唯一码汇总同一机房，保留逐指标有效数与未知读数", () => {
  for (const time of [40, 60]) {
    const { readings } = spatialSnapshot(time);
    const room = readings.get(campusRoomId)!;
    for (const id of ["campus-01", "building-a", "floor-a-01", campusRoomId])
      assert.deepEqual(campusCoverage(id, readings), {
        rooms: 1,
        devices: room.count,
        inletDevices: room.coverageTemperature,
        powerDevices: room.coveragePower,
        power: room.power,
        temperature: room.temperature,
      });
    assert.equal(campusCoverage("floor-a-02", readings).rooms, 0);
    assert.equal(campusCoverage("support-a-02", readings).power, null);
    const unavailable = campusCoverage("campus-01", new Map());
    assert.equal(unavailable.power, null);
    assert.equal(unavailable.devices, definition.installation.devices.length);
    assert.equal(
      campusCoverage("campus-01", new Map([[room.id, { ...room, power: 0 }]]))
        .power,
      0,
    );
  }
});
