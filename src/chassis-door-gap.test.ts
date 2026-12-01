import assert from "node:assert/strict";
import { test } from "node:test";
import { chassisDoorGap } from "./chassis-door-gap.ts";
import { findMaintenanceAisles } from "./maintenance.ts";
import {
  frontServiceInspection,
  frontServiceDevices,
} from "./front-service.ts";
import { createReview, reviewTransition } from "./review-model.ts";
import { presentationKey } from "./domain.ts";
import { rackForDevice } from "./installation.ts";

test("四组通道核对抽拉前沿和对侧两扇后门", () => {
  for (const aisle of findMaintenanceAisles("")) {
    const { front: area, rear: peer } = aisle;
    for (const device of frontServiceDevices(area)) {
      for (const position of ["closed", "peak", "open"] as const) {
        const mounted = chassisDoorGap(
          frontServiceInspection(area, device.id, false)!,
          position,
          "right",
        )!;
        const drawn = chassisDoorGap(
          frontServiceInspection(area, device.id, true)!,
          position,
          "left",
        )!;
        assert.equal(mounted.peer, peer);
        assert.equal(drawn.peer, peer);
        assert.equal(drawn.leaves.length, 2);
        assert.notDeepEqual(drawn.selected.leaf, mounted.selected.leaf);
        for (const [comparison, feed] of [
          [mounted, "A"],
          [drawn, "B"],
        ] as const) {
          assert.equal(comparison.peerPdus.length, 1);
          assert.equal(comparison.peerPdus[0].rackId, peer.rackId);
          assert.equal(comparison.peerPdus[0].feed, feed);
        }
        assert.ok(
          drawn.gap.distance <=
            chassisDoorGap(
              frontServiceInspection(area, device.id, false)!,
              position,
              "left",
            )!.gap.distance,
        );
        for (const check of [mounted, drawn]) {
          assert.equal(check.gap.from.z, check.left.z);
          assert.ok(
            check.gap.from.x >= check.left.x &&
              check.gap.from.x <= check.right.x,
          );
          assert.ok(Math.abs(check.gap.to.z - check.left.z) > 1);
        }
      }
    }
  }
});

test("从柜前定位对柜 PDU 时在原柜收轨关门后才更换机柜", () => {
  for (const extended of [false, true]) {
    let state = reviewTransition(createReview(), {
      type: "locate-installation",
      id: "sto-01",
    });
    state = reviewTransition(state, {
      type: "scene",
      action: { type: "door", open: true },
    });
    if (extended)
      state = reviewTransition(state, {
        type: "scene",
        action: { type: "tray", extended: true },
      });
    state = reviewTransition(state, {
      type: "focus-resource",
      id: "pdu-a03-b",
    });
    assert.equal(state.pendingId, "pdu-a03-b");
    assert.equal(state.scene.deviceId, "sto-01");
    assert.equal(state.scene.trayExtended, false);
    assert.equal(state.scene.doorOpen, false);
    assert.equal(
      reviewTransition(state, { type: "navigation-ready", key: "stale" }),
      state,
    );
    state = reviewTransition(state, {
      type: "navigation-ready",
      key: presentationKey(state.scene),
    });
    assert.equal(state.pendingId, null);
    assert.equal(state.scene.selected, "pdu-a03-b");
    assert.equal(rackForDevice(state.scene.deviceId).name, "A03 机柜");
    assert.equal(state.scene.rearDoorOpen, false);
  }
});
