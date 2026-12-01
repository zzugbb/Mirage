import definition from "../assets/public/scenes/room-01.json" with { type: "json" };

export const coolingAirUnit = definition.facilities.find(
  ({ id }) => id === "cooling-01",
)!;

const [x, y, z] = coolingAirUnit.position;
const [, height] = coolingAirUnit.size;
export const coolingAirPorts = {
  supply: [x, y - height / 2, z] as [number, number, number],
  receiver: [x, y + height / 2, z] as [number, number, number],
};
