import assert from "node:assert/strict";
import { test } from "node:test";
import {
  roomLayoutMatches,
  roomLayoutScopeItems,
  type RoomLayoutScope,
} from "./room-layout.ts";
import { coolingRangeRows } from "./cooling-range.ts";
import { spatialSnapshot } from "./spatial.ts";
import { networkConnectionRows } from "./network-overview.ts";
import { devicePortRows, networkLinksFor } from "./network.ts";
import { switchPortRows } from "./switch-ports.ts";
import { pduOutlets } from "./pdu-outlets.ts";

test("布置图五种范围与制冷范围按同一对象匹配全角、半角及省略连字符的编号", () => {
  const cases: [RoomLayoutScope, string[], string][] = [
    ["equipment", ["SRV-07", "ＳＲＶ－０７", "srv07"], "rack-a01"],
    [
      "fixtures",
      ["environment-01", "ＥＮＶＩＲＯＮＭＥＮＴ０１"],
      "environment-01",
    ],
    [
      "ceiling",
      ["LIGHT-02 tray-B", "ＬＩＧＨＴ０２　ＴＲＡＹＢ"],
      "ceiling-light-02:cable-tray-b",
    ],
    ["wall", ["PP-02", "ＰＰ０２"], "patch-panel-02"],
    ["grilles", ["B03", "Ｂ０３", "SRV54", "ＳＲＶ－５４"], "rack-a07"],
  ];
  for (const [scope, queries, expected] of cases)
    for (const query of queries)
      assert.deepEqual(
        roomLayoutScopeItems(scope)
          .filter((item) => roomLayoutMatches(item, query))
          .map((item) => item.id),
        [expected],
        query,
      );
  const { readings } = spatialSnapshot(40);
  for (const query of [
    "SRV-07",
    "ＳＲＶ－０７",
    "SRV07",
    "Ａ０１　Ｕ４　ＳＲＶ０７",
  ])
    assert.deepEqual(
      coolingRangeRows(readings, query).flatMap((row) =>
        row.matching.map((device) => device.id),
      ),
      ["srv-07"],
      query,
    );
});

test("省略设备编号连字符仍按同一接入、端口或插座匹配", () => {
  for (const query of ["SRV07", "ＳＲＶ０７"]) {
    assert.deepEqual(
      networkConnectionRows(query).map(({ link }) => [
        link.source,
        link.target,
        link.targetPort,
      ]),
      [
        ["srv-07", "sw-01", 3],
        ["srv-07", "sw-02", 3],
      ],
    );
    for (const id of ["pdu-a01-a", "pdu-a01-b"])
      assert.deepEqual(
        pduOutlets(id, query)
          .filter((row) => row.matches)
          .map((row) => row.outlet),
        [3],
      );
  }
  const ports = (query: string) =>
    devicePortRows(
      "sto-03",
      networkLinksFor("sto-03", "sto-03"),
      query,
      false,
    ).map((row) => row.port.port);
  assert.deepEqual(ports("ＳＷ１６ ／ 端口 ０９"), [2]);
  assert.deepEqual(ports("SW16 / 端口 10"), []);
  assert.deepEqual(
    switchPortRows("sw-16", "端口 ０９ ＳＴＯ０３")
      .filter((row) => row.matches)
      .map((row) => row.port),
    [9],
  );
});
