import assert from "node:assert/strict";
import { test } from "node:test";
import {
  Box3,
  Group,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  Raycaster,
  Vector3,
  type BoxGeometry,
  type BufferGeometry,
} from "three";
import {
  campusById,
  campusChildren,
  campusEquipmentAccess,
  campusFloorPlan,
  campusFreightLift,
  campusPosition,
  campusSitePlan,
  heatService,
  campusParking,
  supportClimate,
} from "./campus-layout.ts";
import { createCampusGeometry } from "./scene/campus-geometry.ts";
import { buildParkedCar } from "./scene/campus-car.ts";
import definition from "../assets/public/scenes/room-01.json" with { type: "json" };
import { entranceOpening } from "./entrance.ts";
import { refrigerantLines } from "./cooling-rejection.ts";

test("园区初始场景直接显示双色制冷剂管与流向箭头", () => {
  const campus = campusById("campus-01")!;
  const { plan } = createCampusGeometry(campus, campusChildren(campus.id));
  const visible: string[] = [];
  plan.traverseVisible((object) => visible.push(object.name));
  for (const { id, color } of refrigerantLines) {
    const name = `campus-refrigerant-${id}`;
    const pipe = plan.getObjectByName(name);
    assert.ok(
      pipe instanceof Mesh && pipe.material instanceof MeshStandardMaterial,
    );
    assert.equal(`#${pipe.material.color.getHexString()}`, color);
    assert.ok(visible.includes(name));
    assert.equal(
      visible.filter((name) => name === `refrigerant-direction-${id}`).length,
      2,
    );
  }
});

test("车头盖板从中线向两侧灯眉连续降低", () => {
  const car = buildParkedCar("#9eaebb");
  const body = car.children.find(
    (part) => part instanceof Mesh && part.material.color.getHex() === 0x9eaebb,
  );
  assert.ok(body instanceof Mesh);
  const ray = new Raycaster();
  ray.ray.direction.set(0, -1, 0);
  for (const x of [1.72, 1.85, 1.98]) {
    for (const side of [-1, 1]) {
      let previous: number = Infinity;
      for (let i = 0; i <= 30; i++) {
        ray.ray.origin.set(x, 2, side * i * 0.025);
        const height: number | undefined = ray.intersectObject(body, false)[0]
          ?.point.y;
        assert.ok(height !== undefined && height <= previous + 0.0002);
        previous = height;
      }
    }
  }
});

test("两个散热机位与树冠分开，停车区和楼内空调使用各自的布置", () => {
  const campus = campusById("campus-01")!;
  const { plan, marks } = createCampusGeometry(
    campus,
    campusChildren(campus.id),
  );
  plan.updateMatrixWorld(true);
  const pad = new Box3().setFromObject(
    marks.find((m) => m.child.id === "outdoor-heat")!.pick,
  );
  const trees = plan.getObjectByName("campus-grove")!.children;
  assert.equal(trees.length, 5);
  for (const tree of trees)
    assert.ok(new Box3().setFromObject(tree).max.z < pad.min.z);
  const [condenser] = plan.getObjectsByProperty(
    "name",
    "room-01-outdoor-condenser",
  );
  assert.deepEqual(condenser.getWorldPosition(new Vector3()).toArray(), [
    heatService.condenser.center[0],
    0,
    heatService.condenser.center[1],
  ]);
  assert.equal(
    plan.getObjectsByProperty("name", "room-01-outdoor-condenser").length,
    1,
  );
  const cars = plan.getObjectsByProperty("name", "campus-parked-car");
  assert.equal(cars.length, 2);
  const occupied = campusParking.vehicles.flatMap((color, i) =>
    color ? [i] : [],
  );
  for (const [i, car] of cars.entries()) {
    const { min, max } = new Box3().setFromObject(car);
    const z = campusParking.firstZ + occupied[i] * campusParking.pitch;
    assert.ok(
      min.z > z - campusParking.pitch / 2 &&
        max.z < z + campusParking.pitch / 2,
    );
    assert.ok(
      min.x > campusParking.bayX - campusParking.depth / 2 &&
        max.x < campusParking.bayX + campusParking.depth / 2,
    );
  }
  for (const climate of supportClimate) {
    const room = campusById(climate.roomId)!,
      floor = campusById(room.parent!)!;
    const floorScene = createCampusGeometry(
      floor,
      campusChildren(floor.id),
    ).plan;
    const indoor = floorScene.getObjectByName(room.id + "-indoor-ac")!,
      outdoor = plan.getObjectByName(room.id + "-outdoor-ac")!;
    const x = indoor.getWorldPosition(new Vector3()).x;
    assert.equal(x, outdoor.position.x);
    for (const duct of floorScene.getObjectsByProperty(
      "name",
      "support-vent-duct",
    )) {
      const box = new Box3().setFromObject(duct);
      assert.ok(box.min.y > campusEquipmentAccess("building-a")!.load.height);
      assert.ok(box.max.z <= room.origin[2] - room.size[2] / 2 + 0.001);
    }
    assert.equal(
      floorScene.getObjectsByProperty("name", "support-vent-duct").length,
      2,
    );
    assert.ok(floorScene.getObjectByName("floor-egress-sign"));
  }
});

test("A 栋半剖保留实际标高，分层复原完整二层楼板与标签位置", () => {
  const building = campusById("building-a")!;
  const { plan, marks, arrangeFloors } = createCampusGeometry(
    building,
    campusChildren(building.id),
  );
  const upper = marks.find(({ child }) => child.id === "floor-a-02")!;
  const lower = marks.find(({ child }) => child.id === "floor-a-01")!;
  assert.equal(upper.labelPoint.x, lower.labelPoint.x);
  const front = upper.floorFront!;
  const section = plan.getObjectByName("building-section")!;
  const sectionY = upper.point.y;
  const sectionZ = upper.point.z;
  assert.equal(upper.pick.parent!.position.y, upper.child.origin[1]);
  assert.ok(section.visible && !front.group.visible);
  assert.ok(sectionZ < upper.child.size[2] / 2 && upper.pick.scale.z < 1);
  const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0), 0, 1);
  const roofAtCut = () => {
    plan.updateMatrixWorld(true);
    ray.ray.origin.set(0, upper.pick.parent!.position.y + 0.6, front.edge + 1);
    const opaque: Mesh[] = [];
    upper.pick.parent!.traverseVisible((object) => {
      if (object instanceof Mesh && !object.material.transparent)
        opaque.push(object);
    });
    return ray.intersectObjects(opaque).length;
  };
  assert.equal(roofAtCut(), 0);

  arrangeFloors!(true);
  assert.ok(!section.visible && front.group.visible);
  assert.equal(upper.pick.scale.z, 1);
  assert.ok(upper.point.y > sectionY && upper.point.z > sectionZ);
  assert.ok(roofAtCut() > 0);

  arrangeFloors!(false);
  assert.ok(section.visible && !front.group.visible);
  assert.equal(upper.point.y, sectionY);
  assert.equal(upper.point.z, sectionZ);
});

test("A 栋半剖的后墙和外侧勒脚分开成面", () => {
  const building = campusById("building-a")!;
  const { plan, arrangeFloors } = createCampusGeometry(
    building,
    campusChildren(building.id),
  );
  plan.updateMatrixWorld(true);
  const wall = plan.getObjectByName("floor-corridor-rear-wall")!;
  const plinth = plan.getObjectByName("building-rear-section-plinth")!;
  const front = new Box3().setFromObject(wall).max.z;
  assert.ok(front - new Box3().setFromObject(plinth).max.z > 0.035);
  const surfaces: Mesh[] = [];
  plan.traverseVisible((object) => {
    if (object instanceof Mesh && !object.material.transparent)
      surfaces.push(object);
  });
  for (const x of [-2.3, 2.25, 7.3]) {
    for (const y of [0.21, 0.35, 0.45]) {
      const ray = new Raycaster(
        new Vector3(x, y, front + 0.45),
        new Vector3(0, 0, -1),
        0,
        0.7,
      );
      const hits = ray.intersectObjects(surfaces, false);
      assert.equal(hits[0].object, wall);
      assert.equal(hits[1].object, plinth);
      assert.ok(hits[1].distance - hits[0].distance > 0.035);
    }
  }
  arrangeFloors!(true);
  assert.equal(plinth.parent!.visible, false);
});

test("楼梯两段共用转折平台，二层登记楼梯井在实绘楼板留空", () => {
  const building = campusById("building-a")!;
  const { plan, marks, arrangeFloors } = createCampusGeometry(
    building,
    campusChildren(building.id),
  );
  plan.updateMatrixWorld(true);
  const lower = new Box3().setFromObject(
    plan.getObjectByName("stair-lower-flight")!,
  );
  const landing = plan.getObjectByName("stair-turn-landing")!;
  const landingTop = new Box3().setFromObject(landing).max.y;
  const upper = plan.getObjectByName("stair-upper-flight")!;
  const upperStart = upper.getWorldPosition(new Vector3()).y;
  const upperTop = new Box3().setFromObject(upper).max.y;
  const upstairs = marks.find(({ child }) => child.id === "floor-a-02")!;
  assert.ok(Math.abs(lower.max.y - landingTop) < 1e-6);
  assert.ok(Math.abs(upperStart - landingTop) < 1e-6);
  assert.ok(Math.abs(upperTop - upstairs.child.origin[1] - 0.033) < 1e-6);

  const {
    center: [x, z],
  } = campusFloorPlan(upstairs.child.id)!.stair;
  const solids: Mesh[] = [];
  upstairs.pick.parent!.traverseVisible((object) => {
    if (object instanceof Mesh && !object.material.transparent)
      solids.push(object);
  });
  const down = new Vector3(0, -1, 0);
  const hitDeck = (x: number) =>
    new Raycaster(
      new Vector3(x, upperTop + 0.02, z),
      down,
      0,
      0.39,
    ).intersectObjects(solids);
  assert.equal(hitDeck(x).length, 0);
  assert.ok(hitDeck(x + 1.5).length);

  const detached = plan.getObjectByName("stair-upper-turn-landing")!;
  assert.equal(detached.parent!.visible, false);
  arrangeFloors!(true);
  plan.updateMatrixWorld(true);
  assert.equal(detached.parent!.visible, true);
  assert.ok(
    Math.abs(
      new Box3().setFromObject(detached).max.y -
        upper.getWorldPosition(new Vector3()).y,
    ) < 1e-6,
  );
  arrangeFloors!(false);
  assert.equal(detached.parent!.visible, false);
});

test("踏步倒角与扶手共用踏步高度，井口护栏及平台护栏落在承托面上", () => {
  for (const id of ["floor-a-01", "floor-a-02"]) {
    const upper = id === "floor-a-02";
    const { plan } = createCampusGeometry(campusById(id)!, campusChildren(id));
    plan.updateMatrixWorld(true);
    const flight = plan.getObjectByName(
      upper ? "stair-upper-flight" : "stair-lower-flight",
    ) as Mesh;
    assert.ok(
      flight.geometry
        .getAttribute("color")
        .array.some((value: number) => value < 1),
    );
    const platform = plan.getObjectByName(
      upper ? "stair-upper-turn-landing" : "stair-turn-landing",
    ) as Mesh;
    assert.ok(platform.parent!.visible);
    const guards: Mesh[] = [platform];
    const supports: Mesh[] = [];
    const handrails: Mesh[] = [];
    plan.traverseVisible((object) => {
      if (!(object instanceof Mesh)) return;
      if (object.name === "stair-shaft-edge") guards.push(object);
      if (object.name === "stair-handrail-base") handrails.push(object);
      if (object.name === "stair-guard-base") supports.push(object);
    });
    const expectBearing = (base: Mesh, surfaces: Mesh[]) => {
      const bounds = new Box3().setFromObject(base);
      const point = bounds.getCenter(new Vector3());
      const ray = new Raycaster(
        new Vector3(point.x, bounds.min.y + 0.03, point.z),
        new Vector3(0, -1, 0),
      );
      assert.ok(
        Math.abs(ray.intersectObjects(surfaces)[0].point.y - bounds.min.y) <
          1e-6,
      );
    };
    assert.equal(handrails.length, 8);
    for (const base of handrails) expectBearing(base, [flight]);
    assert.equal(guards.length, upper ? 5 : 1);
    assert.ok(supports.length >= 5);
    for (const base of supports) expectBearing(base, guards);
  }
});

test("基础地坪与通行带使用两档明度，共用连续地砖和门洞接入面", () => {
  for (const id of ["floor-a-01", "floor-a-02"]) {
    const { corridor, areas } = campusFloorPlan(id)!;
    const { plan, marks } = createCampusGeometry(
      campusById(id)!,
      campusChildren(id),
    );
    plan.updateMatrixWorld(true);
    const passage = plan.getObjectByName("floor-corridor")!;
    const passageTop = new Box3().setFromObject(passage).max.y;
    const passageBounds = new Box3().setFromObject(passage);
    const edge = plan.getObjectByName("floor-corridor-wall-edge")!;
    const edgeBounds = new Box3().setFromObject(edge);
    assert.ok(Math.abs(edgeBounds.max.z - passageBounds.min.z) < 1e-6);
    assert.ok(Math.abs(edgeBounds.max.y - passageTop) < 1e-6);
    const threshold = plan.getObjectByName("floor-building-threshold");
    if (threshold) {
      const thresholdBounds = new Box3().setFromObject(threshold);
      assert.ok(Math.abs(thresholdBounds.max.x - passageBounds.min.x) < 1e-6);
    }
    const stair = new Box3().setFromObject(
      plan.getObjectByName("floor-stair-approach")!,
    );
    assert.ok(
      Math.abs(stair.min.z - (corridor.center[1] + corridor.depth / 2)) < 1e-6,
    );
    assert.ok(Math.abs(stair.max.y - passageTop) < 1e-6);
    const finish = marks[0].pick.material;
    const routeFinish = (passage as Mesh<BufferGeometry, MeshStandardMaterial>)
      .material;
    assert.ok(finish.map);
    assert.ok(
      routeFinish.color.r > finish.color.r &&
        routeFinish.color.g > finish.color.g &&
        routeFinish.color.b > finish.color.b,
    );
    const assertFinish = (
      material: MeshStandardMaterial,
      color: MeshStandardMaterial["color"],
    ) => {
      assert.ok(material.color.equals(color));
      assert.equal(material.map, finish.map);
      assert.equal(material.roughness, finish.roughness);
      assert.equal(material.metalness, finish.metalness);
    };
    for (const name of [
      "floor-corridor",
      "floor-corridor-wall-edge",
      "floor-stair-approach",
      "floor-door-approach",
      "floor-door-sill",
      ...(id === "floor-a-01"
        ? [
            "floor-building-threshold",
            "floor-equipment-entry",
            "floor-shared-receiving",
            "floor-distribution-crossing",
            "floor-connecting-corridor",
          ]
        : ["floor-service-aisle"]),
    ]) {
      const surfaces = plan.getObjectsByProperty("name", name) as Mesh<
        BufferGeometry,
        MeshStandardMaterial
      >[];
      assert.ok(surfaces.length > 0, name);
      for (const { material } of surfaces)
        assertFinish(material, routeFinish.color);
    }
    for (const name of id === "floor-a-01"
      ? ["floor-receiving-staging"]
      : ["floor-room-finish-surround"]) {
      const surfaces = plan.getObjectsByProperty("name", name) as Mesh<
        BufferGeometry,
        MeshStandardMaterial
      >[];
      assert.ok(surfaces.length > 0, name);
      for (const { material } of surfaces) assertFinish(material, finish.color);
    }
    const decks = plan.getObjectsByProperty("name", "floor-deck") as Mesh<
      BoxGeometry,
      MeshStandardMaterial | MeshStandardMaterial[]
    >[];
    const finishedDecks = decks.filter(({ material }) =>
      Array.isArray(material),
    );
    assert.ok(finishedDecks.length > 0);
    for (const { material } of finishedDecks) {
      assert.ok(Array.isArray(material));
      assertFinish(material[1], finish.color);
    }
    for (const { child, pick, access } of marks) {
      const area = areas.find(({ id }) => id === child.id)!;
      assert.equal(pick.material.color.getHex(), finish.color.getHex());
      assert.equal(pick.material.map, finish.map);
      const ramp = new Box3().setFromObject(access!);
      const floor = new Box3().setFromObject(pick);
      assert.ok(Math.abs(ramp.min.z - stair.min.z) < 1e-6);
      assert.ok(Math.abs(ramp.max.z - floor.min.z) < 1e-6);
      assert.ok(Math.abs(ramp.max.x - ramp.min.x - area.doorway.width) < 1e-6);
      const probe = (z: number) =>
        new Raycaster(
          new Vector3(area.access.x, 1, z),
          new Vector3(0, -1, 0),
        ).intersectObject(access!)[0].point.y;
      assert.ok(Math.abs(probe(ramp.min.z + 0.001) - passageTop) < 1e-4);
      assert.ok(Math.abs(probe(ramp.max.z - 0.001) - floor.max.y) < 1e-4);
      for (const surface of [pick, access!, passage as Mesh, edge as Mesh]) {
        const { position, normal, uv } = surface.geometry.attributes;
        for (let i = 0; i < position.count; i++) {
          if (normal.getY(i) < 0.5) continue;
          const point = surface.localToWorld(
            new Vector3().fromBufferAttribute(position, i),
          );
          assert.ok(Math.abs(uv.getX(i) * 8 - point.x) < 1e-5);
          assert.ok(Math.abs(uv.getY(i) * 8 + point.z) < 1e-5);
        }
      }
      if (child.kind === "room") {
        assert.ok(pick.parent!.getObjectByName("entrance-leaf"));
        assert.ok(pick.parent!.getObjectByName("entrance-head"));
      }
    }
  }
});

test("首层机房预览沿用机房地坪、门洞两侧收边、柜位和桥架坐标", () => {
  const floor = campusById("floor-a-01")!;
  const { plan, marks } = createCampusGeometry(floor, campusChildren(floor.id));
  const room = marks.find(({ child }) => child.kind === "room")!;
  const group = room.pick.parent!;
  plan.updateMatrixWorld(true);
  const floorY = definition.rendering.floor.surfaceY;
  assert.ok(
    Math.abs(new Box3().setFromObject(room.pick).max.y - floorY) < 1e-6,
  );
  const skirting = group.getObjectsByProperty("name", "room-wall-base-back");
  assert.equal(skirting.length, 2);
  const [left, right] = skirting.map((part) => new Box3().setFromObject(part));
  assert.ok(
    Math.abs(left.max.x - room.child.origin[0] - entranceOpening.left) < 1e-6,
  );
  assert.ok(
    Math.abs(right.min.x - room.child.origin[0] - entranceOpening.right) < 1e-6,
  );
  assert.ok([left, right].every(({ min }) => Math.abs(min.y - floorY) < 1e-6));

  const cabinets = group.getObjectsByProperty("name", "floor-rack");
  assert.equal(cabinets.length, definition.installation.racks.length);
  for (const [
    i,
    {
      position: [x, , z],
      facing,
    },
  ] of definition.installation.racks.entries()) {
    const cabinet = cabinets[i] as Mesh;
    const size = new Box3().setFromObject(cabinet).getSize(new Vector3());
    assert.deepEqual(
      [cabinet.parent!.position.x, cabinet.parent!.position.z],
      [x, z],
    );
    assert.equal(cabinet.parent!.rotation.y, facing < 0 ? Math.PI : 0);
    assert.ok(Math.abs(size.x - definition.rack.size[0]) < 1e-6);
    assert.ok(Math.abs(size.z - definition.rack.size[2]) < 1e-6);
  }
  for (const { id, kind, position } of definition.room.fixtures) {
    if (
      kind !== "cable-tray" &&
      kind !== "exit-sign" &&
      kind !== "emergency-light"
    )
      continue;
    const fixture = group.getObjectByName(`floor-${id}`)!;
    assert.deepEqual(fixture.position.toArray(), position);
    if (kind === "cable-tray") {
      assert.ok(
        fixture.getObjectByName("tray-ladder") instanceof InstancedMesh,
      );
      assert.ok(
        fixture.getObjectByName("tray-supports") instanceof InstancedMesh,
      );
    }
  }
});

test("楼板顶面共用室内地砖坐标，断面保留独立材质", () => {
  const building = campusById("building-a")!;
  const { plan, arrangeFloors } = createCampusGeometry(
    building,
    campusChildren(building.id),
  );
  const decks = plan
    .getObjectsByProperty("name", "floor-deck")
    .filter(
      (deck): deck is Mesh<BufferGeometry, MeshStandardMaterial[]> =>
        deck instanceof Mesh && Array.isArray(deck.material),
    );
  assert.ok(
    decks.some((deck) => deck.parent?.name === "upper-floor-section-front"),
  );
  arrangeFloors!(true);
  plan.updateMatrixWorld(true);
  for (const deck of decks) {
    const { position, normal, uv } = deck.geometry.attributes;
    const bounds = new Box3().setFromObject(deck);
    const center = bounds.getCenter(new Vector3());
    const top = new Raycaster(
      new Vector3(center.x, bounds.max.y + 0.4, center.z),
      new Vector3(0, -1, 0),
    ).intersectObject(deck)[0];
    const side = new Raycaster(
      new Vector3(center.x, center.y, bounds.max.z + 0.4),
      new Vector3(0, 0, -1),
    ).intersectObject(deck)[0];
    assert.equal(top.face?.materialIndex, 1);
    assert.equal(side.face?.materialIndex, 0);
    assert.notEqual(deck.material[0].map, deck.material[1].map);
    for (let i = 0; i < position.count; i++) {
      if (normal.getY(i) < 0.5) continue;
      const point = deck.localToWorld(
        new Vector3().fromBufferAttribute(position, i),
      );
      assert.ok(Math.abs(uv.getX(i) * 8 - point.x) < 1e-5);
      assert.ok(Math.abs(uv.getY(i) * 8 + point.z) < 1e-5);
    }
  }
});

test("两层导向贴靠实体，运维陈设与供配电桥架避开登记入口", () => {
  for (const id of ["floor-a-01", "floor-a-02"]) {
    const floor = campusById(id)!;
    const { areas, stair } = campusFloorPlan(id)!;
    const { plan, marks, labelObstacles } = createCampusGeometry(
      floor,
      campusChildren(id),
    );
    const sign = plan.getObjectByName("floor-stair-direction")!;
    assert.equal(sign.position.x, stair.center[0]);
    assert.ok(sign.position.z < stair.center[1] - stair.depth / 2);
    assert.ok(labelObstacles.includes(sign as Mesh));
    for (const { child, pick } of marks) {
      const group = pick.parent!;
      const area = areas.find(({ id }) => id === child.id)!;
      const { x, width, z } = area.doorway;
      const plaques = group.children.filter(
        ({ name }) => name === "floor-door-plaque",
      );
      assert.equal(plaques.length, 2);
      assert.ok(plaques[0].position.z < z && plaques[1].position.z > z);
      for (const plaque of plaques) {
        assert.ok(Math.abs(plaque.position.x - x) > width / 2 + 0.74);
        assert.ok(labelObstacles.includes(plaque as Mesh));
      }
      if (child.id === "support-a-01") {
        assert.ok(group.getObjectByName("floor-tool-cabinet"));
        assert.ok(group.getObjectByName("floor-service-cart"));
        const bay = group.getObjectByName("floor-cart-bay")!;
        const cart = area.equipment.find(({ kind }) => kind === "cart")!;
        assert.equal(bay.position.x, cart.center[0]);
        assert.ok(cart.center[0] + cart.width / 2 < x - width / 2);
      }
      if (area.tray) {
        const { center, width: span, height } = area.tray;
        assert.ok(center[0] - span / 2 > x + width / 2);
        assert.ok(plaques.every(({ position }) => position.x < x - width / 2));
        assert.ok(
          group.getObjectByName("floor-tray-rungs") instanceof InstancedMesh,
        );
        const rails = group.children.filter(
          ({ name }) => name === "floor-tray-rail",
        );
        assert.equal(rails.length, 2);
        assert.ok(
          rails.every(
            (rail) =>
              rail.position.y === height &&
              labelObstacles.includes(rail as Mesh),
          ),
        );
        const paint = group.children.filter(
          ({ name }) => name === "floor-cabinet-group-mark",
        );
        assert.deepEqual(
          paint.map(({ position }) => position.x),
          area.equipment.map(({ center }) => center[0]),
        );
      }
    }
  }
});

test("二层柜体在登记外廓内保留各自的门板、百叶和落地安装脚", () => {
  const floor = campusById("floor-a-02")!;
  const { plan, marks } = createCampusGeometry(floor, campusChildren(floor.id));
  plan.updateMatrixWorld(true);
  const { pick } = marks[0];
  const area = campusFloorPlan(floor.id)!.areas[0];
  const cabinets = pick.parent!.children.filter(
    ({ name }) => name === "floor-power-enclosure",
  );
  const countFeature = (cabinet: (typeof cabinets)[number], name: string) =>
    cabinet.children.filter((part) => part.name === name).length;
  const findCabinets = (kind: string) =>
    cabinets.filter((cabinet) => cabinet.getObjectByName(`floor-${kind}`));
  const floorY = new Box3().setFromObject(pick).max.y;
  for (const row of area.equipment) {
    const count = Math.ceil(row.width / 0.88);
    const pitch = row.width / count;
    const units = findCabinets(row.kind);
    assert.equal(units.length, count);
    for (const [i, cabinet] of units.entries()) {
      const center = cabinet.getWorldPosition(new Vector3());
      const bounds = new Box3().setFromObject(cabinet);
      const x =
        pick.parent!.position.x + row.center[0] + (i - (count - 1) / 2) * pitch;
      assert.ok(Math.abs(center.x - x) < 1e-6);
      assert.ok(Math.abs(bounds.max.x - bounds.min.x - (pitch - 0.07)) < 1e-6);
      assert.ok(Math.abs(bounds.max.y - floorY - row.height) < 1e-6);
      assert.ok(Math.abs(bounds.min.z - (center.z - row.depth / 2)) < 1e-6);
      assert.ok(bounds.max.z <= center.z + row.depth / 2 + 1e-6);
      const feet = cabinet.children.filter(
        ({ name }) => name === "floor-cabinet-foot",
      );
      assert.equal(feet.length, 4);
      for (const foot of feet)
        assert.ok(
          Math.abs(new Box3().setFromObject(foot).min.y - floorY) < 1e-6,
        );

      if (row.kind === "ups") {
        assert.equal(countFeature(cabinet, "floor-ups-display"), 1);
        const vent = cabinet.getObjectByName("floor-cabinet-louvers");
        assert.ok(vent instanceof InstancedMesh && vent.count === 8);
      } else if (row.kind === "battery") {
        assert.equal(countFeature(cabinet, "floor-battery-module"), 4);
        assert.equal(countFeature(cabinet, "floor-cabinet-pull"), 4);
      } else {
        assert.equal(countFeature(cabinet, "floor-switchgear-door"), 3);
        assert.equal(countFeature(cabinet, "floor-switchgear-meter"), 1);
      }
    }
  }
});

test("二层室内铺面由门口经柜前和低压柜外侧连续铺到巡检台", () => {
  const floor = campusById("floor-a-02")!;
  const { plan, marks } = createCampusGeometry(floor, campusChildren(floor.id));
  plan.updateMatrixWorld(true);
  const area = campusFloorPlan(floor.id)!.areas[0];
  const { pick } = marks[0];
  const group = pick.parent!;
  const aisle = group.getObjectByName("floor-service-aisle") as Mesh<
    BufferGeometry,
    MeshStandardMaterial
  >;
  const surround = group.getObjectByName("floor-room-finish-surround") as Mesh;
  assert.equal(aisle.material.map, pick.material.map);
  assert.ok(!aisle.material.color.equals(pick.material.color));
  assert.equal(surround.material, pick.material);
  for (const name of [
    "floor-stair-approach",
    "floor-corridor",
    "floor-door-approach",
  ]) {
    const { material } = plan.getObjectByName(name) as Mesh<
      BufferGeometry,
      MeshStandardMaterial
    >;
    assert.ok(material.color.equals(aisle.material.color));
    assert.equal(material.map, aisle.material.map);
  }
  const ups = area.equipment.find(({ kind }) => kind === "ups")!;
  const battery = area.equipment.find(({ kind }) => kind === "battery")!;
  const gap =
    (ups.center[0] + ups.width / 2 + battery.center[0] - battery.width / 2) / 2;
  const front = Math.max(
    ...area.equipment.map(({ depth, center }) => center[1] + depth / 2),
  );
  const floorY = new Box3().setFromObject(pick).max.y;
  const positionRay = (x: number, z: number) => {
    const origin = group.localToWorld(new Vector3(x, 0.8, z));
    return new Raycaster(origin, new Vector3(0, -1, 0));
  };
  const probe = (x: number, z: number) =>
    positionRay(x, z).intersectObject(aisle)[0];
  assert.ok(Math.abs(new Box3().setFromObject(aisle).max.y - floorY) < 1e-6);
  assert.ok(Math.abs(new Box3().setFromObject(surround).max.y - floorY) < 1e-6);
  const sill = group.getObjectByName("floor-door-sill") as Mesh<
    BufferGeometry,
    MeshStandardMaterial
  >;
  assert.ok(sill.material.color.equals(aisle.material.color));
  for (const x of [
    area.doorway.x,
    area.doorway.x - area.doorway.width / 2 + 0.022,
    area.doorway.x + area.doorway.width / 2 - 0.022,
  ])
    assert.ok(probe(x, area.doorway.z + 0.12));
  for (let z = -2; z <= front; z += 0.25) assert.ok(probe(gap, z));
  for (const bank of area.equipment) {
    const [x, z] = bank.center;
    assert.equal(probe(x, z), undefined);
    assert.ok(probe(x, front + 0.65));
  }
  const [width, , depth] = marks[0].child.size;
  const lowVoltage = area.equipment.find(({ kind }) => kind === "switchgear")!;
  const shelf = group.getObjectByName(
    "floor-power-inspection-shelf",
  ) as Mesh<BoxGeometry>;
  const shelfFront = shelf.position.z + shelf.geometry.parameters.depth / 2;
  const cabinetEdge = lowVoltage.center[0] + lowVoltage.width / 2;
  const sideRoute = (cabinetEdge + width / 2) / 2;
  for (let x = lowVoltage.center[0]; x < sideRoute; x += 0.2)
    assert.ok(probe(x, front + 0.65));
  for (let z = shelfFront + 0.24; z <= front + 0.65; z += 0.2)
    assert.ok(probe(sideRoute, z));
  assert.equal(probe(cabinetEdge, lowVoltage.center[1]), undefined);
  assert.equal(probe(sideRoute, shelfFront), undefined);
  assert.equal(probe(width / 2 - 0.15, lowVoltage.center[1]), undefined);
  for (let x = -width / 2 + 0.19; x < width / 2; x += 0.37) {
    for (let z = -depth / 2 + 0.23; z < depth / 2; z += 0.39) {
      const hits = positionRay(x, z).intersectObjects(
        [pick, aisle, surround],
        false,
      );
      const top = new Set(
        hits
          .filter(({ point }) => Math.abs(point.y - floorY) < 1e-6)
          .map(({ object }) => object),
      );
      assert.equal(
        top.size,
        1,
        `x=${x}, z=${z}, ${[...top].map(({ name }) => name)}`,
      );
      assert.equal(top.has(pick), false);
    }
  }
  assert.ok(area.serviceAisle!.accessWidth < area.doorway.width);
  assert.ok(
    campusFloorPlan("floor-a-01")!.areas.every(
      ({ serviceAisle }) => !serviceAisle,
    ),
  );
});

test("园区护柱避开步行入口，单车装卸位与北侧维护周转各有空间", () => {
  const site = campusById("campus-01")!;
  const { plan, marks, labelObstacles } = createCampusGeometry(
    site,
    campusChildren(site.id),
  );
  plan.updateMatrixWorld(true);
  const building = marks.find(({ child }) => child.id === "building-a")!;
  const access = new Box3().setFromObject(building.access!);
  const posts = labelObstacles.filter(
    (item): item is Mesh =>
      item instanceof Mesh && item.name === "campus-entrance-bollard",
  );
  assert.equal(posts.length, 2);
  const xSpans = posts.map((post) => new Box3().setFromObject(post));
  assert.ok(xSpans.some((post) => post.max.x < access.min.x));
  assert.ok(xSpans.some((post) => post.min.x > access.max.x));
  assert.ok(
    xSpans.every(
      (post) => post.min.z > access.min.z && post.max.z < access.max.z,
    ),
  );
  const yard = marks.find(({ child }) => child.id === "outdoor-yard")!;
  const footprint = new Box3().setFromObject(yard.pick);
  const apron = yard.access!;
  assert.equal(apron.material, yard.pick.material);
  for (const surface of [apron, yard.pick]) {
    const { position, normal, uv } = surface.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      if (normal.getY(i) < 0.5) continue;
      const point = surface.localToWorld(
        new Vector3().fromBufferAttribute(position, i),
      );
      assert.ok(Math.abs(uv.getX(i) * 8 - point.x) < 1e-5);
      assert.ok(Math.abs(uv.getY(i) * 8 + point.z) < 1e-5);
    }
  }
  const { access: driveway } = campusSitePlan(site.id)!.zones.find(
    ({ id }) => id === yard.child.id,
  )!;
  const curbX = driveway.center[0] + driveway.width / 2;
  const rim = yard.border.geometry.getAttribute("position");
  const border = Array.from({ length: rim.count }, (_, i) =>
    yard.border.localToWorld(new Vector3().fromBufferAttribute(rim, i)),
  );
  assert.ok(Math.abs(Math.max(...border.map(({ x }) => x)) - curbX) < 1e-6);
  assert.ok(
    border.every((point, i) => {
      const next = border[(i + 1) % border.length];
      return (
        Math.abs(point.x - footprint.max.x) >= 1e-6 ||
        Math.abs(next.x - footprint.max.x) >= 1e-6 ||
        (point.z - driveway.center[1]) * (next.z - driveway.center[1]) > 0
      );
    }),
  );
  const { loading, equipmentAccess } = campusSitePlan(site.id)!;
  const yellow: Mesh[] = [];
  yard.pick.parent!.traverse((object) => {
    if (
      object instanceof Mesh &&
      object.material instanceof MeshStandardMaterial &&
      object.material.color.getHexString() === "bda56c"
    )
      yellow.push(object);
  });
  assert.ok(yellow.length > 2);
  for (const mark of yellow) {
    assert.equal(mark.name, "campus-door-approach-mark");
    assert.ok(
      Math.abs(
        mark.getWorldPosition(new Vector3()).z - equipmentAccess!.point[2],
      ) < 1e-6,
    );
  }
  const lines = plan.getObjectsByProperty("name", "campus-yard-bay-line");
  assert.equal(lines.length, 2);
  assert.ok(driveway.center[0] > footprint.max.x);
  for (const line of lines) {
    const bounds = new Box3().setFromObject(line);
    assert.ok(bounds.max.x < footprint.max.x);
    assert.ok(
      Math.abs(bounds.min.x - (loading.bay.center[0] - loading.bay.width / 2)) <
        1e-6,
    );
  }
  const van = plan.getObjectByName("campus-sample-delivery-van")!;
  assert.equal(van.parent, yard.pick.parent);
  const vanBody = new Box3().setFromObject(
    van.getObjectByName("campus-delivery-van-body")!,
  );
  assert.ok(
    vanBody.min.x >= loading.unloading.center[0] + loading.unloading.width / 2,
  );
  assert.ok(vanBody.max.x <= loading.bay.center[0] + loading.bay.width / 2);
  const { van: vanSize } = loading;
  const ground = van.getWorldPosition(new Vector3());
  const envelope = new Box3();
  const tires = van.getObjectsByProperty("name", "campus-van-tire");
  for (const child of van.children) {
    if (!(child instanceof Mesh) || child.material.transparent) continue;
    envelope.union(new Box3().setFromObject(child));
  }
  assert.ok(envelope.min.x >= ground.x - vanSize.rearOverhang - 1e-6);
  assert.ok(
    envelope.max.x <= ground.x + vanSize.length - vanSize.rearOverhang + 1e-6,
  );
  assert.ok(envelope.max.y <= ground.y + vanSize.height + 1e-6);
  assert.ok(envelope.min.z >= ground.z - vanSize.width / 2 - 1e-6);
  assert.ok(envelope.max.z <= ground.z + vanSize.width / 2 + 1e-6);
  assert.equal(tires.length, 4);
  assert.equal(
    van.getObjectsByProperty("name", "campus-van-wheel-rim").length,
    4,
  );
  assert.ok(
    tires.every(
      (tire) =>
        Math.abs(new Box3().setFromObject(tire).min.y - ground.y) < 1e-6,
    ),
  );
  const glass = van.getObjectByName("campus-van-windshield")!;
  const glassCenter = new Box3().setFromObject(glass).getCenter(new Vector3());
  const glassNormal = new Vector3(1, 0.72, 0).normalize();
  const glassProbe = new Raycaster(
    glassCenter.clone().addScaledVector(glassNormal, 0.4),
    glassNormal.negate(),
  );
  assert.equal(
    glassProbe.intersectObjects(
      [van.getObjectByName("campus-delivery-van-body")!, glass],
      false,
    )[0].object,
    glass,
  );
  const windows = van.getObjectsByProperty("name", "campus-van-side-glass");
  assert.equal(windows.length, 2);
  for (const side of [-1, 1]) {
    for (const x of [1.56, 1.83, 2.1]) {
      const ray = new Raycaster(
        new Vector3(ground.x + x, ground.y + 1.55, ground.z + 2 * side),
        new Vector3(0, 0, -side),
      );
      const hit = ray.intersectObjects(
        [van.getObjectByName("campus-delivery-van-body")!, ...windows],
        false,
      )[0];
      assert.equal(hit.object.name, "campus-van-side-glass");
    }
  }
  const lamps = van.getObjectsByProperty("name", "campus-van-headlamp");
  assert.equal(lamps.length, 2);
  for (const lamp of lamps) {
    const center = new Box3().setFromObject(lamp).getCenter(new Vector3());
    const ray = new Raycaster(
      center.add(new Vector3(0.5, 0, 0)),
      new Vector3(-1, 0, 0),
    );
    assert.equal(
      ray.intersectObjects(
        [van.getObjectByName("campus-delivery-van-body")!, lamp],
        false,
      )[0].object,
      lamp,
    );
  }
  assert.equal(
    van.getObjectsByProperty("name", "campus-van-cargo-door").length,
    2,
  );
  const crates = plan.getObjectsByProperty("name", "campus-yard-transit-crate");
  assert.equal(crates.length, 2);
  for (const crate of crates) {
    assert.equal(crate.parent, yard.pick.parent);
    const bounds = new Box3().setFromObject(crate);
    assert.ok(
      bounds.min.x >= footprint.min.x && bounds.max.x <= footprint.max.x,
    );
    assert.ok(bounds.min.z >= footprint.min.z);
    assert.ok(
      bounds.max.z <
        loading.maintenance.center[1] + loading.maintenance.depth / 2,
    );
  }
});

test("园区、A 栋半剖和首层共用收货区，引导标线在区内结束", () => {
  const access = campusEquipmentAccess("building-a")!;
  const { gate, distribution, staging } = access;
  const [gateX, , entryZ] = gate.point;
  const [stageX, stageZ] = staging.center;
  const near = stageZ + staging.depth / 2;
  const far = stageZ - staging.depth / 2;
  const stageRight = stageX + staging.width / 2;
  assert.ok(stageRight < distribution.x);
  assert.ok(
    distribution.width > Math.hypot(access.load.width, access.load.depth),
  );
  for (const id of ["campus-01", "building-a", "floor-a-01"]) {
    const { plan } = createCampusGeometry(campusById(id)!, campusChildren(id));
    plan.updateMatrixWorld(true);
    const expected = (point: typeof gate.point) =>
      id === "campus-01" ? campusPosition(access.floorId, point)! : point;
    const portal = plan.getObjectByName("equipment-entrance")!;
    const [x, , z] = expected(gate.point);
    const actual = portal.getWorldPosition(new Vector3());
    assert.ok(Math.abs(actual.x - x) < 1e-8 && Math.abs(actual.z - z) < 1e-8);
    assert.ok(portal.getObjectByName("equipment-entrance-sign"));
    assert.equal(plan.getObjectByName("room-freight-frame"), undefined);
    const route = plan.getObjectByName("floor-equipment-passage")!;
    const paintedEntry = route.getObjectByName("floor-equipment-entry") as Mesh<
      BufferGeometry,
      MeshStandardMaterial
    >;
    const crossingNear = stageZ + distribution.crossingWidth / 2;
    const crossingBack = stageZ - distribution.crossingWidth / 2;
    const pallets = plan.getObjectsByProperty("name", "floor-receiving-pallet");
    assert.equal(pallets.length, 1);
    const [pallet] = pallets;
    assert.equal(
      pallet.getObjectsByProperty("name", "floor-receiving-carton").length,
      2,
    );
    const storage = new Box3().setFromPoints([
      new Vector3(...expected([gateX + gate.width / 2, 0, crossingNear])),
      new Vector3(...expected([stageRight, 1, near])),
    ]);
    const palletBounds = new Box3().setFromObject(pallet);
    assert.ok(storage.containsBox(palletBounds), "托盘落在收货暂放面内");
    const checkDeck = pallet.getWorldPosition(new Vector3());
    checkDeck.y += 1;
    const stagedSurface = new Raycaster(
      checkDeck,
      new Vector3(0, -1, 0),
    ).intersectObject(route)[0];
    assert.equal(stagedSurface.object.name, "floor-receiving-staging");
    assert.ok(Math.abs(palletBounds.min.y - stagedSurface.point.y) < 1e-6);
    const samples = [
      [gateX + 0.3, entryZ - 0.2],
      [gateX, crossingNear + 0.01],
      [gateX, crossingNear - 0.01],
      [distribution.x, crossingBack + 0.01],
      [distribution.x, crossingBack - 0.01],
      [stageX, stageZ],
      [distribution.x, stageZ],
    ];
    if (id !== "campus-01")
      samples.push(
        [distribution.x, 0.32],
        [distribution.x, distribution.endZ + 0.07],
      );
    for (const [px, pz] of samples) {
      const ray = new Raycaster(
        new Vector3(...expected([px, 1, pz])),
        new Vector3(0, -1, 0),
      );
      const hit = ray.intersectObject(route)[0];
      assert.ok(hit);
      const surface = hit.object as typeof paintedEntry;
      assert.ok(
        surface.material.color.equals(paintedEntry.material.color),
        surface.name,
      );
    }
    for (const side of [-1, 1]) {
      const z =
        stageZ + (side * (distribution.crossingWidth + staging.depth)) / 4;
      const ray = new Raycaster(
        new Vector3(...expected([stageX, 1, z])),
        new Vector3(0, -1, 0),
      );
      const hit = ray.intersectObject(route)[0];
      assert.ok(hit && hit.object.name === "floor-receiving-staging");
    }
    const centerMarks = plan.getObjectsByProperty(
      "name",
      "floor-equipment-route-mark",
    );
    assert.ok(centerMarks.length > 0);
    assert.ok(centerMarks.some((mark) => mark.position.z < near));
    assert.ok(
      centerMarks.every(
        (mark) => mark.position.z > far && mark.position.x === gateX,
      ),
    );
  }
});

test("备用电源箱顺服务路布置，南端道口接检修面，地下线默认隐藏", () => {
  const campus = campusById("campus-01")!;
  const { backup, zones, serviceRoad } = campusSitePlan(campus.id)!;
  const { plan, marks, powerRoute } = createCampusGeometry(
    campus,
    campusChildren(campus.id),
  );
  plan.updateMatrixWorld(true);
  const mark = marks.find(({ child }) => child.id === "outdoor-backup")!;
  const apron = zones.find(({ id }) => id === mark.child.id)!.access;
  const pad = new Box3().setFromObject(mark.pick);
  const plinth = new Box3().setFromObject(
    plan.getObjectByName("backup-power-plinth")!,
  );
  const [boxX, boxZ] = backup.boxCenter;
  assert.ok(Math.abs((plinth.min.x + plinth.max.x) / 2 - boxX) < 1e-6);
  assert.ok(Math.abs((plinth.min.z + plinth.max.z) / 2 - boxZ) < 1e-6);
  assert.ok(plinth.max.z - plinth.min.z > plinth.max.x - plinth.min.x);
  assert.ok(plinth.max.x < pad.max.x && plinth.min.z > pad.min.z);
  assert.ok(plinth.max.z < apron.center[1] - apron.depth / 2);
  assert.ok(apron.center[1] + apron.depth / 2 < pad.max.z);
  assert.ok(Math.abs(pad.max.x - plinth.max.x - backup.serviceWidth) < 1e-6);
  assert.ok(backup.serviceWidth > 4);
  const [west, east] = [
    serviceRoad.center[0] - serviceRoad.width / 2,
    serviceRoad.center[0] + serviceRoad.width / 2,
  ];
  assert.ok(backup.cableWell[0] < west && backup.cableWell[2] > plinth.max.z);
  assert.ok(backup.conduit.every(([x]) => x < west));
  assert.equal(
    plan.getObjectsByProperty("name", "backup-power-cable-well").length,
    1,
  );
  assert.equal(plan.getObjectByName("backup-power-building-inlet"), undefined);
  const inlet = new Box3().setFromObject(
    plan.getObjectByName("backup-power-inlet-box")!,
  );
  assert.ok(inlet.containsPoint(new Vector3(...backup.inlet)));
  assert.deepEqual(backup.conduit.at(-1), backup.inlet);
  assert.equal(powerRoute?.visible, false);
  assert.ok(
    powerRoute?.geometry.getAttribute("position").count ===
      backup.conduit.length,
  );
  assert.ok(backup.conduit.every(([x, y]) => x < west || x > east || y < 0));
});

test("半开设备卷帘露出直行通道，完全开启的净空可容纳运输包络", () => {
  const campus = campusById("campus-01")!;
  const { point, gate, staging, floorId, load } = campusSitePlan(
    campus.id,
  )!.equipmentAccess!;
  const { plan } = createCampusGeometry(campus, campusChildren(campus.id));
  plan.updateMatrixWorld(true);
  const visible = () => {
    const surfaces: Mesh[] = [];
    plan.traverseVisible((object) => {
      if (object instanceof Mesh && !object.material.transparent)
        surfaces.push(object);
    });
    return surfaces;
  };
  const [x, , z] = point;
  const [receivingX] = campusPosition(floorId, [
    gate.point[0],
    0,
    staging.center[1],
  ])!;
  const portal = plan.getObjectByName("equipment-entrance")!;
  const threshold = portal.getWorldPosition(new Vector3()).y;
  const shutter = portal.getObjectByName("equipment-entrance-shutter")!;
  const approach = (height: number, offset: number) =>
    new Raycaster(
      new Vector3(x + 1, threshold + height, z + offset),
      new Vector3(-1, 0, 0),
      0,
      x + 1 - receivingX,
    );
  assert.ok(
    Math.abs(
      new Box3().setFromObject(shutter).min.y -
        threshold -
        gate.displayClearance,
    ) < 1e-6,
  );
  assert.equal(
    approach(2.32, 0.12).intersectObjects(visible(), false)[0].object.parent,
    shutter,
  );
  assert.deepEqual(approach(1.0, 0.12).intersectObjects(visible(), false), []);

  shutter.visible = false;
  const surfaces = visible();
  for (const offset of [-load.width / 2, 0.12, load.width / 2]) {
    for (const height of [0.11, load.height / 2, load.height]) {
      assert.deepEqual(
        approach(height, offset).intersectObjects(surfaces, false),
        [],
      );
    }
  }
  for (const side of [-1, 1]) {
    const ray = new Raycaster(
      new Vector3(x - 1.35, threshold + 0.31, z),
      new Vector3(0, 0, side),
    );
    const hits = ray.intersectObjects(surfaces, false);
    assert.equal(hits[0].object.name, "equipment-entrance-reveal");
    assert.equal(
      hits.filter(({ distance }) => Math.abs(distance - gate.width / 2) < 0.001)
        .length,
      1,
    );
  }
});

test("设备门正对的搬运带由服务路经场坪齐平接至门槛", () => {
  const campus = campusById("campus-01")!;
  const layout = campusSitePlan(campus.id)!;
  const {
    point: [x, , z],
    apron,
  } = layout.equipmentAccess!;
  const { plan } = createCampusGeometry(campus, campusChildren(campus.id));
  plan.updateMatrixWorld(true);
  const surfaces: Mesh[] = [];
  plan.traverseVisible((object) => {
    if (object instanceof Mesh && !object.material.transparent)
      surfaces.push(object);
  });
  const roadEdge = layout.serviceRoad.center[0] - layout.serviceRoad.width / 2;
  const floorAt = (px: number, pz: number) =>
    new Raycaster(
      new Vector3(px, 0.3, pz),
      new Vector3(0, -1, 0),
    ).intersectObjects(surfaces, false)[0].point.y;
  const seam = apron.center[0] + apron.width / 2;
  const threshold = plan
    .getObjectByName("equipment-entrance")!
    .getWorldPosition(new Vector3()).y;
  const curbs = plan
    .getObjectsByProperty("name", "campus-service-curb")
    .map((curb) => new Box3().setFromObject(curb))
    .filter((curb) => curb.max.x <= roadEdge);
  const clearFrom = z - apron.depth / 2;
  const clearTo = z + apron.depth / 2 + 1.2;
  assert.ok(
    curbs.length > 0 &&
      curbs.every((curb) => curb.max.z < clearFrom || curb.min.z > clearTo),
  );
  const pavedShoulder = z + apron.depth / 2 + 1;
  assert.ok(Math.abs(floorAt(roadEdge - 0.003, pavedShoulder)) < 0.0002);
  assert.ok(Math.abs(floorAt(roadEdge + 0.003, pavedShoulder)) < 0.0002);
  for (const offset of [-1, 0.12, 1]) {
    const pz = z + offset;
    assert.ok(Math.abs(floorAt(roadEdge - 0.003, pz)) < 0.0002);
    assert.ok(Math.abs(floorAt(roadEdge + 0.003, pz)) < 0.0002);
    assert.ok(
      Math.abs(floorAt(seam - 0.003, pz) - floorAt(seam + 0.003, pz)) < 0.0002,
    );
    for (const px of [x - 0.01, x + 0.01]) {
      assert.ok(Math.abs(floorAt(px, pz) - threshold) < 0.0002);
    }
    for (let px = x + 0.03; px < roadEdge; px += 0.2) {
      assert.ok(
        floorAt(px, pz) >= -0.001 && floorAt(px, pz) <= threshold + 0.004,
      );
    }
  }
});

function assertCargoPath(
  plan: Group,
  surface: number,
  load: NonNullable<ReturnType<typeof campusEquipmentAccess>>["load"],
  points: readonly (readonly [number, number, number])[],
) {
  const { width, depth, height } = load;
  const bounds: { name: string; box: Box3 }[] = [];
  plan.traverseVisible((object) => {
    if (!(object instanceof Mesh) || object.material.transparent) return;
    const box = new Box3().setFromObject(object);
    if (box.max.y > surface + 0.009 && box.min.y < surface + height)
      bounds.push({ name: object.name, box });
  });
  // 逐段核对搬运包络，转角使用同一矩形原地试转。
  const free = (x: number, z: number, angle: number) => {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const u = width / 2;
    const v = depth / 2;
    for (const { name, box } of bounds) {
      const bx = (box.max.x + box.min.x) / 2 - x;
      const bz = (box.max.z + box.min.z) / 2 - z;
      const bw = (box.max.x - box.min.x) / 2;
      const bd = (box.max.z - box.min.z) / 2;
      const ac = Math.abs(c);
      const as = Math.abs(s);
      if (
        Math.abs(bx) <= bw + u * ac + v * as &&
        Math.abs(bz) <= bd + u * as + v * ac &&
        Math.abs(bx * c + bz * s) <= u + bw * ac + bd * as &&
        Math.abs(-bx * s + bz * c) <= v + bw * as + bd * ac
      )
        assert.fail(
          `搬运包络在 ${x.toFixed(2)}, ${z.toFixed(2)} 与 ${name || "墙体"} 相交`,
        );
    }
  };
  for (let i = 1; i < points.length; i++) {
    const [x, z, angle] = points[i - 1];
    const [endX, endZ, endAngle] = points[i];
    for (let step = 0; step <= 100; step++) {
      const ratio = step / 100;
      free(
        x + (endX - x) * ratio,
        z + (endZ - z) * ratio,
        angle + (endAngle - angle) * ratio,
      );
    }
  }
}

test("样板机柜从共用收货区转进公共通道，通过现有机房后门", () => {
  const access = campusEquipmentAccess("building-a")!;
  const floor = campusById(access.floorId)!;
  const { areas, corridor } = campusFloorPlan(floor.id)!;
  const { plan, marks } = createCampusGeometry(floor, campusChildren(floor.id));
  const room = marks.find(({ child }) => child.id === access.roomId)!;
  const group = room.pick.parent!;
  const roomArea = areas.find(({ id }) => id === access.roomId)!;
  const pivot = group.getObjectByName("entrance-leaf-pivot")!;
  pivot.rotation.y = -Math.PI / 2;
  plan.getObjectByName("equipment-entrance-shutter")!.visible = false;
  plan.updateMatrixWorld(true);
  const doorLeaf = new Box3().setFromObject(pivot);
  const rightJamb = new Box3().setFromObject(
    group.getObjectByName("entrance-jamb-1")!,
  );
  const head = new Box3().setFromObject(
    group.getObjectByName("entrance-head")!,
  );
  const deck = new Box3().setFromObject(room.pick).max.y;
  const { width, depth, height } = access.load;
  assert.ok(
    Math.abs(pivot.getWorldPosition(new Vector3()).z - roomArea.access.toZ) <
      0.2,
  );
  assert.ok(rightJamb.min.x - doorLeaf.max.x > width);
  assert.ok(head.min.y - deck > height);

  const [gateX, , entryZ] = access.gate.point;
  const [, stagingZ] = access.staging.center;
  const doorX = (rightJamb.min.x + doorLeaf.max.x) / 2;
  const rearZ = corridor.center[1];
  const turn = Math.PI / 2;
  const points = [
    [gateX, entryZ + 0.55, 0],
    [gateX, stagingZ, 0],
    [gateX, stagingZ, turn],
    [access.distribution.x, stagingZ, turn],
    [access.distribution.x, stagingZ, 0],
    [access.distribution.x, rearZ, 0],
    [access.distribution.x, rearZ, turn],
    [doorX, rearZ, turn],
    [doorX, rearZ, 0],
    [doorX, roomArea.access.toZ + depth / 2 + 0.14, 0],
  ] as const;
  assertCargoPath(plan, deck, access.load, points);
});

test("货梯两层门位共用井道且楼板留洞，半剖与分层均能辨认", () => {
  const building = campusById("building-a")!;
  const lift = campusFreightLift(building.id)!;
  const { plan, marks, arrangeFloors } = createCampusGeometry(
    building,
    campusChildren(building.id),
  );
  const [, upper] = marks;
  const [x, z] = lift.shaft.center;
  const lowerStation =
    marks[0].pick.parent!.getObjectByName("floor-freight-lift")!;
  const upperStation =
    upper.pick.parent!.getObjectByName("floor-freight-lift")!;
  assert.equal(lowerStation.position.x, upperStation.position.x);
  assert.equal(lowerStation.position.z, upperStation.position.z);
  assert.ok(lowerStation.getObjectByName("freight-lift-car-deck"));
  assert.equal(
    lowerStation.getObjectsByProperty("name", "freight-lift-car-light").length,
    2,
  );
  assert.equal(upperStation.getObjectByName("freight-lift-car"), undefined);
  const leaves = (station: typeof lowerStation) =>
    station.getObjectsByProperty("name", "freight-lift-landing-leaf");
  assert.equal(leaves(lowerStation).length, 6);
  assert.equal(leaves(upperStation).length, 6);
  assert.ok(upperStation.getObjectByName("freight-lift-shaft-cap"));
  for (const separated of [false, true]) {
    arrangeFloors!(separated);
    plan.updateMatrixWorld(true);
    const deck = upper.pick.parent!.getObjectsByProperty("name", "floor-deck");
    const probe = new Raycaster(
      new Vector3(x, upperStation.getWorldPosition(new Vector3()).y + 0.1, z),
      new Vector3(0, -1, 0),
    );
    assert.equal(probe.intersectObjects(deck, false).length, 0);
    const side = x + lift.shaft.width / 2 + 0.1;
    probe.ray.origin.x = side;
    assert.ok(probe.intersectObjects(deck, false).length > 0);
    for (const station of [lowerStation, upperStation]) {
      const origin = station
        .getWorldPosition(new Vector3())
        .add(new Vector3(0.12, 1.15, 0.5));
      const view = new Raycaster(origin, new Vector3(0, 0, -1));
      const hit = view.intersectObject(station, true)[0];
      assert.equal(
        hit.object.name,
        station === lowerStation
          ? "freight-lift-car-back"
          : "freight-lift-landing-leaf",
      );
    }
    for (const side of [-1, 1]) {
      const lowerLeaves = new Set();
      for (const x of [0.62, 0.74, 0.85]) {
        const origin = lowerStation
          .getWorldPosition(new Vector3())
          .add(new Vector3(side * x, 1.15, 0.5));
        const view = new Raycaster(origin, new Vector3(0, 0, -1));
        const first = view.intersectObject(lowerStation, true)[0].object;
        assert.equal(first.name, "freight-lift-landing-leaf");
        lowerLeaves.add(first.id);
      }
      assert.equal(lowerLeaves.size, 3);
    }
    const separation =
      upperStation.getWorldPosition(new Vector3()).y -
      lowerStation.getWorldPosition(new Vector3()).y;
    assert.ok(Math.abs(separation - lift.rise - (separated ? 4.8 : 0)) < 1e-6);
  }
});

test("样板机柜可经共用收货区进货梯，出梯后通过二层供配电区门口", () => {
  const lift = campusFreightLift("building-a")!;
  const cargo = campusEquipmentAccess(lift.buildingId)!;
  const ground = campusById(lift.lowerFloorId)!;
  const upstairs = campusById(lift.upperFloorId)!;
  const low = createCampusGeometry(ground, campusChildren(ground.id));
  const high = createCampusGeometry(upstairs, campusChildren(upstairs.id));
  const car = low.plan.getObjectByName("freight-lift-car-deck")!;
  low.plan.getObjectByName("equipment-entrance-shutter")!.visible = false;
  high.plan.getObjectByName("freight-lift-landing-doors")!.visible = false;
  low.plan.updateMatrixWorld(true);
  high.plan.updateMatrixWorld(true);
  const carBounds = new Box3().setFromObject(car);
  const surface = carBounds.max.y;
  const head = new Box3().setFromObject(
    low.plan.getObjectByName("freight-lift-head")!,
  );
  assert.ok(head.min.y - surface > lift.load.height);
  assert.ok(
    lift.car.width > lift.load.width && lift.car.depth > lift.load.depth,
  );
  assert.ok(lift.car.height > lift.load.height);
  const [shaftX] = lift.shaft.center;
  const carZ = carBounds.getCenter(new Vector3()).z;
  const [gateX, , entryZ] = cargo.gate.point;
  const [stageX, stageZ] = cargo.staging.center;
  const turn = Math.PI / 2;
  assertCargoPath(low.plan, surface, lift.load, [
    [gateX, entryZ + 0.55, 0],
    [gateX, stageZ, 0],
    [gateX, stageZ, turn],
    [stageX, stageZ, turn],
    [shaftX, stageZ, turn],
    [shaftX, stageZ, 0],
    [shaftX, carZ, 0],
  ]);

  const { corridor, areas } = campusFloorPlan(upstairs.id)!;
  const { access, equipment } = areas[0];
  const [ups, battery] = equipment;
  const target = high.marks[0].child;
  const bankGap =
    target.origin[0] +
    (ups.center[0] + ups.width / 2 + battery.center[0] - battery.width / 2) / 2;
  const { upperTurnZ, upperSpineX } = lift;
  const rearZ = corridor.center[1];
  assertCargoPath(
    high.plan,
    new Box3().setFromObject(high.marks[0].pick).max.y,
    lift.load,
    [
      [shaftX, carZ, 0],
      [shaftX, upperTurnZ, 0],
      [shaftX, upperTurnZ, turn],
      [upperSpineX, upperTurnZ, turn],
      [upperSpineX, upperTurnZ, 0],
      [upperSpineX, rearZ, 0],
      [upperSpineX, rearZ, turn],
      [access.x, rearZ, turn],
      [access.x, rearZ, 0],
      [access.x, -5.4, 0],
      [access.x, -5.4, turn],
      [bankGap, -5.4, turn],
      [bankGap, -5.4, 0],
      [bankGap, 3.75, 0],
    ],
  );
});

test("巡检陈设在现有墙面和台面内，沿用原楼层与区域身份", () => {
  const building = campusById("building-a")!;
  const { plan, marks, arrangeFloors } = createCampusGeometry(
    building,
    campusChildren(building.id),
  );
  const low = marks.find(({ child }) => child.id === "floor-a-01")!.pick
    .parent!;
  const upper = marks.find(({ child }) => child.id === "floor-a-02")!;
  const high = upper.pick.parent!;
  const beam = plan.getObjectByName("building-rear-section-beam")!;
  const shelf = high.getObjectByName("floor-power-inspection-shelf")!;
  const aisle = high.getObjectByName("floor-service-aisle")!;
  const top = low.getObjectByName("floor-staging-worktop")!;
  const crates = low.getObjectsByProperty("name", "floor-staging-case");
  assert.equal(crates.length, 2);
  const topBounds = new Box3().setFromObject(top);
  for (const crate of crates) {
    assert.equal(crate.parent, top.parent);
    const bounds = new Box3().setFromObject(crate);
    assert.ok(Math.abs(bounds.min.y - topBounds.max.y) < 1e-6);
    assert.ok(bounds.min.x > topBounds.min.x && bounds.max.x < topBounds.max.x);
    assert.ok(bounds.min.z > topBounds.min.z && bounds.max.z < topBounds.max.z);
  }
  for (const level of [low, high]) {
    const rail = new Box3().setFromObject(
      level.getObjectByName("floor-corridor-wall-guard")!,
    );
    const corridor = new Box3().setFromObject(
      level.getObjectByName("floor-corridor")!,
    );
    assert.ok(rail.max.z < corridor.min.z);
  }
  const shelfBounds = new Box3().setFromObject(shelf);
  const passage = campusFloorPlan(upper.child.id)!.areas[0];
  assert.ok(shelfBounds.min.x > passage.access.x + passage.doorway.width / 2);
  for (const x of [shelfBounds.min.x, shelfBounds.max.x]) {
    for (const z of [shelfBounds.min.z, shelfBounds.max.z]) {
      const ray = new Raycaster(
        new Vector3(x, shelfBounds.max.y, z),
        new Vector3(0, -1, 0),
      );
      assert.equal(ray.intersectObject(aisle).length, 0);
    }
  }
  assert.ok(new Box3().setFromObject(beam).max.y < upper.child.origin[1]);
  arrangeFloors!(true);
  plan.updateMatrixWorld(true);
  assert.equal(beam.parent!.visible, false);
  assert.ok(new Box3().setFromObject(shelf).min.y > shelfBounds.min.y);
  arrangeFloors!(false);
  assert.equal(beam.parent!.visible, true);
});
