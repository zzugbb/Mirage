import { supplySection, type FlowPoint } from "./airflow.ts";
import { coolingAirPorts } from "./cooling-air-unit.ts";

/** 底口藏在机组下方，标签连到剖口的首段送风。顶部直接指向回风口。 */
export const coolingTerminalAnchors: Record<"supply" | "receiver", FlowPoint> =
  {
    supply: [
      supplySection.x,
      coolingAirPorts.supply[1],
      supplySection.z - supplySection.depth / 3,
    ],
    receiver: coolingAirPorts.receiver,
  };
