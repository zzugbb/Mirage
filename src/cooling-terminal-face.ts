import definition from "../assets/public/scenes/room-01.json" with { type: "json" };
import { Vector3 } from "three";
import type { AirflowRoute } from "./airflow.ts";
import { coolingRelations } from "./cooling.ts";
import { floorSurfaceY } from "./floor-grilles.ts";

function dashedEdge(from: Vector3, to: Vector3) {
  const count = Math.max(1, Math.ceil(from.distanceTo(to) / 0.14));
  return Array.from({ length: count }, (_, index) => [
    from.clone().lerp(to, index / count),
    from.clone().lerp(to, (index + 0.62) / count),
  ]);
}

/** 标出机组上下开口，并从同一基准读取两处标高。 */
export function coolingTerminalFace(
  route: Pick<AirflowRoute, "sourceId" | "endpoints">,
) {
  const source = definition.facilities.find(
    (item) => item.id === route.sourceId,
  );
  const supply = route.endpoints.find((endpoint) => endpoint.kind === "supply");
  const receiver = route.endpoints.find(
    (endpoint) => endpoint.kind === "receiver",
  );
  if (
    !source ||
    !coolingRelations.some((relation) => relation.source === source.id) ||
    !supply ||
    !receiver ||
    !supply.point.every(Number.isFinite) ||
    !receiver.point.every(Number.isFinite)
  )
    return null;

  const [width, depth] = definition.airflow.unitPortSize;
  const rulerX = source.position[0] + source.size[0] / 2 + 0.12;
  const rulerZ = source.position[2] + source.size[2] / 2 + 0.04;
  const terminals = (
    [
      ["supply", supply],
      ["receiver", receiver],
    ] as const
  ).map(([kind, endpoint]) => {
    const point = new Vector3(...endpoint.point);
    return {
      kind,
      title: endpoint.title,
      point,
      projection: new Vector3(rulerX, point.y, rulerZ),
      heightAboveFloor: point.y - floorSurfaceY,
    };
  });
  const tick = new Vector3(0.036, 0, 0);
  const rulers = [
    terminals.map(({ projection }) => projection),
    ...terminals.flatMap(({ point, projection }) => [
      [projection, point],
      [projection.clone().sub(tick), projection.clone().add(tick)],
    ]),
  ];
  const outline = terminals.flatMap(({ kind, point }) => {
    const lift = kind === "supply" ? -0.002 : 0.002;
    const corners = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(
      ([sx, sz]) =>
        new Vector3(
          point.x + (sx * width) / 2,
          point.y + lift,
          point.z + (sz * depth) / 2,
        ),
    );
    return corners.flatMap((corner, index) =>
      dashedEdge(corner, corners[(index + 1) % corners.length]),
    );
  });
  return {
    source,
    floorY: floorSurfaceY,
    portSize: [width, depth],
    separation: Math.abs(receiver.point[1] - supply.point[1]),
    terminals,
    rulers,
    outline,
    points: [...rulers, ...outline].flat(),
  };
}
