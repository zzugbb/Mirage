import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createReview,
  reviewTransition,
  reviewHistory,
  reviewPresentation,
} from "./review-model.ts";
import { spatialSnapshot } from "./spatial.ts";
import { presentationKey } from "./domain.ts";
import { powerLinks } from "./power-config.ts";

test("返回机房名单时即选中原设备，机构归位后才切到机房", () => {
  const initial = createReview();
  const device = reviewTransition(
    reviewTransition(initial, { type: "open-resource", id: "srv-07" }),
    { type: "open-resource", id: "srv-07" },
  );
  const expanded = reviewTransition(device, {
    type: "scene",
    action: { type: "explode", amount: 1 },
  });
  assert.equal(expanded.scene.level, "device");
  const returning = reviewTransition(expanded, {
    type: "return-room-list",
    id: "srv-07",
    level: "room",
  });
  assert.equal(returning.selectedId, "srv-07");
  assert.equal(returning.scene.level, "rack");
  assert.equal(returning.pendingId, "room-01");
  assert.equal(returning.scene.explosion, 0);
  assert.equal(returning.scene.trayExtended, false);
  assert.equal(returning.scene.doorOpen, false);
  assert.equal(
    reviewTransition(returning, {
      type: "navigation-ready",
      key: presentationKey(expanded.scene),
    }),
    returning,
  );
  const room = reviewTransition(returning, {
    type: "navigation-ready",
    key: presentationKey(returning.scene),
  });
  assert.equal(room.pendingId, null);
  assert.equal(room.scene.level, "room");
  assert.equal(room.selectedId, "srv-07");
  assert.equal(room.scene.selected, "srv-07");
  assert.equal(room.scene.time, expanded.scene.time);
});

test("三维中断仅交还已请求的机房，按当前对象和时刻重建收起的结构", () => {
  const open = { type: "open-resource", id: "srv-07" } as const;
  const device = reviewTransition(reviewTransition(createReview(), open), open);
  const expanded = reviewTransition(device, {
    type: "scene",
    action: { type: "explode", amount: 1 },
  });
  const interrupt = { type: "return-room-without-renderer" } as const;
  assert.equal(reviewTransition(expanded, interrupt), expanded);
  const returning = reviewTransition(expanded, {
    type: "return-room-list",
    level: "room",
    id: "srv-07",
  });
  const atTime = reviewTransition(returning, {
    type: "scene",
    action: { type: "seek", time: 43 },
  });
  const room = reviewTransition(atTime, interrupt);
  assert.equal(room.scene.level, "room");
  assert.equal(room.selectedId, "srv-07");
  assert.equal(room.scene.selected, room.selectedId);
  assert.equal(room.scene.time, 43);
  assert.equal(room.pendingId, null);
  assert.equal(room.scene.explosion, 0);
  assert.ok(
    !room.scene.coverOpen &&
      !room.scene.trayExtended &&
      !room.scene.doorOpen &&
      !room.scene.rearDoorOpen,
  );
  assert.equal(reviewTransition(room, interrupt), room);
  const tour = reviewTransition(expanded, { type: "tour-restart" });
  assert.equal(reviewTransition(tour, interrupt), tour);
});

test("专题返回接管跨柜安装位，迟到的归位反馈保留新选择", () => {
  const open = { type: "open-resource", id: "srv-54" } as const;
  const device = reviewTransition(reviewTransition(createReview(), open), open);
  const expanded = reviewTransition(device, {
    type: "scene",
    action: { type: "explode", amount: 1 },
  });
  const atTime = reviewTransition(expanded, {
    type: "scene",
    action: { type: "seek", time: 40 },
  });
  const crossing = reviewTransition(atTime, {
    type: "locate-installation",
    id: "srv-07",
  });
  assert.equal(crossing.pendingId, "srv-07");
  const returning = reviewTransition(crossing, {
    type: "return-room-list",
    level: "room",
    id: "srv-54",
    replacePending: true,
  });
  assert.equal(returning.pendingId, "room-01");
  assert.equal(returning.scene, crossing.scene);
  const settled = {
    type: "navigation-ready",
    key: presentationKey(crossing.scene),
  } as const;
  for (const room of [
    reviewTransition(returning, settled),
    reviewTransition(returning, { type: "return-room-without-renderer" }),
  ]) {
    assert.equal(room.scene.level, "room");
    assert.equal(room.scene.deviceId, "srv-54");
    assert.equal(room.scene.selected, "srv-54");
    assert.equal(room.scene.time, 40);
    const edited = reviewTransition(room, { type: "pick", id: "srv-08" });
    assert.equal(reviewTransition(edited, settled), edited);
  }
});

test("部件尚未打开时返回原专题，重建反馈不能重新进入旧部件", () => {
  const link = powerLinks.find((link) => link.deviceId === "srv-07")!;
  const opening = reviewTransition(createReview(), {
    type: "inspect-power-input",
    linkId: link.id,
  });
  assert.ok(opening.pendingEndpoint);
  const returning = reviewTransition(opening, {
    type: "return-room-list",
    level: "room",
    id: link.deviceId,
    replacePending: true,
  });
  const room = reviewTransition(returning, {
    type: "return-room-without-renderer",
  });
  assert.equal(room.pendingEndpoint, null);
  assert.equal(room.scene.level, "room");
  assert.equal(room.selectedId, link.deviceId);
  const edited = reviewTransition(room, { type: "pick", id: "srv-08" });
  assert.equal(
    reviewTransition(edited, {
      type: "navigation-ready",
      key: presentationKey(opening.scene),
    }),
    edited,
  );
});

test("没有三维反馈时回到原机柜记录，保留时刻并采用正常归位的柜位和门姿态", () => {
  const open = { type: "open-resource", id: "srv-07" } as const;
  const device = reviewTransition(reviewTransition(createReview(), open), open);
  const atTime = reviewTransition(device, {
    type: "scene",
    action: { type: "seek", time: 40 },
  });
  const offline = { type: "return-rack-without-renderer" } as const;
  assert.equal(reviewTransition(atTime, offline), atTime);
  for (const id of ["sw-01", "rack-a08", "pdu-b04-a"]) {
    const returning = reviewTransition(atTime, {
      type: id === "sw-01" ? "locate-installation" : "open-resource",
      id,
    });
    assert.equal(returning.pendingId, id);
    const rack = reviewTransition(returning, offline);
    assert.equal(rack.scene.level, "rack");
    assert.equal(rack.scene.time, 40);
    assert.equal(rack.selectedId, id);
    assert.equal(rack.scene.selected, id);
    assert.equal(rack.pendingId, null);
    assert.equal(rack.scene.trayExtended, false);
    assert.deepEqual(
      rack,
      reviewTransition(returning, {
        type: "navigation-ready",
        key: presentationKey(returning.scene),
      }),
    );
    assert.equal(
      reviewTransition(rack, {
        type: "navigation-ready",
        key: presentationKey(returning.scene),
      }),
      rack,
    );
  }
  const tour = reviewTransition(atTime, { type: "tour-restart" });
  assert.equal(reviewTransition(tour, offline), tour);
});

test("返回机房机柜行时，归位完成前不切换正在检视的实例", () => {
  const openDevice = { type: "open-resource", id: "srv-07" } as const;
  const device = reviewTransition(
    reviewTransition(createReview(), openDevice),
    openDevice,
  );
  const review = reviewTransition(device, {
    type: "scene",
    action: { type: "seek", time: 40 },
  });
  for (const id of ["rack-a07", "room-01"]) {
    const returning = reviewTransition(review, {
      type: "return-room-list",
      id,
      level: "room",
    });
    assert.equal(returning.selectedId, id);
    assert.equal(returning.scene.deviceId, "srv-07");
    assert.equal(returning.pendingId, "room-01");
    const restored = reviewTransition(returning, {
      type: "navigation-ready",
      key: presentationKey(returning.scene),
    });
    assert.equal(restored.scene.level, "room");
    assert.equal(restored.scene.selected, id);
    assert.equal(restored.scene.time, 40);
  }
});

test("切换指标视图和回看保留选择、聚焦版本与结构姿态", () => {
  let state = reviewTransition(createReview(), {
    type: "shot",
    shot: "assembly",
  });
  state = reviewTransition(state, {
    type: "scene",
    action: { type: "select", id: "memory-01" },
  });
  const before = state.scene;
  for (const layer of ["environment", "power", "overview"] as const) {
    state = reviewTransition(state, { type: "layer", layer });
    assert.equal(state.scene, before);
  }
  state = reviewTransition(state, { type: "analysis", value: true });
  state = reviewTransition(state, {
    type: "scene",
    action: { type: "seek", time: 20 },
  });
  assert.deepEqual(state.scene, { ...before, time: 20, playing: false });
  assert.equal(state.analysis, true);
});

test("对象趋势使用所选层级同口径，过期中断、离线留空、停机零值有效", () => {
  assert.ok(
    reviewHistory("cooling-01", "srv-01", "temperature").every(
      (p) => p.value === null,
    ),
  );
  const history = reviewHistory("room-01", "srv-01", "power");
  for (const t of [0, 44, 45, 60, 120]) {
    const current = spatialSnapshot(t).readings.get("room-01")!;
    assert.equal(history[t].value, current.power);
    assert.equal(history[t].coverage, current.coveragePower);
  }
  assert.equal(reviewHistory("srv-59", "srv-59", "power")[45].value, null);
  assert.equal(
    reviewHistory("srv-25", "srv-25", "temperature")[60].value,
    null,
  );
  const stopped = [...spatialSnapshot(60).readings.values()].find(
    (r) => r.count === 1 && r.lifecycle === "stopped" && !r.id.includes("/"),
  )!;
  assert.equal(reviewHistory(stopped.id, stopped.id, "power")[60].value, 0);
  const part = reviewHistory("memory-01", "srv-01", "temperature")[60];
  assert.equal(
    part.value,
    spatialSnapshot(60).readings.get("memory-01")!.temperature,
  );
});

test("各视图直接确定展示内容和单位，不依赖数据或告警开关", () => {
  for (const level of ["room", "rack", "device"] as const) {
    assert.equal(reviewPresentation("overview", level).mode, "status");
    const environment = reviewPresentation("environment", level);
    assert.equal(environment.mode, "temperature");
    assert.match(environment.title, /°C/);
    assert.match(
      environment.description,
      level === "device" ? /模型表面温度/ : /最高进风值/,
    );
    const power = reviewPresentation("power", level);
    assert.equal(power.mode, "power");
    assert.match(power.title, /预算占比.*%/);
  }
});

test("定位已可见的部件保留展开比例，装配状态先展开再聚焦", () => {
  const assembly = reviewTransition(createReview(), {
    type: "shot",
    shot: "assembly",
  });
  for (const type of ["focus-resource", "open-resource"] as const) {
    for (const [amount, expected] of [
      [0, 1],
      [0.01, 1],
      [0.4, 0.4],
      [1, 1],
    ]) {
      const before = reviewTransition(assembly, {
        type: "scene",
        action: { type: "explode", amount },
      });
      const after = reviewTransition(before, { type, id: "memory-01" });
      assert.equal(after.scene.explosion, expected);
      assert.equal(after.scene.selected, "memory-01");
      assert.ok(after.scene.focusRevision > before.scene.focusRevision);
      assert.equal(after.scene.time, before.scene.time);
      assert.equal(after.scene.coverOpen, before.scene.coverOpen);
    }
  }
});
