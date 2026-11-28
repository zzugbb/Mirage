import type { ReviewPoint } from "./review-model.ts";
import { comparePowerInputs } from "./reading-sources.ts";
/** 比较两个已选时刻的有效值，不用旧值补缺，也不计算百分比变化。 */
export function compareTimes(
  points: ReviewPoint[],
  reference: number,
  current: number,
) {
  const valid = (point: ReviewPoint | undefined) =>
    point?.quality === "valid" &&
    point.value !== null &&
    Number.isFinite(point.value)
      ? point.value
      : null;
  const first = points.find((point) => point.time === reference),
    second = points.find((point) => point.time === current);
  const a = valid(first),
    b = valid(second);
  const baselineSources = first?.peakSources;
  const comparisonSources = second?.peakSources;
  return {
    first,
    second,
    reference: a,
    current: b,
    difference: a !== null && b !== null ? b - a : null,
    peakSourcesChanged:
      !!baselineSources &&
      !!comparisonSources &&
      (baselineSources.length !== comparisonSources.length ||
        baselineSources.some((id) => !comparisonSources.includes(id))),
    powerInputs:
      first?.powerInputs && second?.powerInputs
        ? comparePowerInputs(
            { byDevice: first.powerInputs, total: a },
            { byDevice: second.powerInputs, total: b },
          )
        : null,
    coverageChanged:
      !!first &&
      !!second &&
      (first.coverage !== second.coverage || first.count !== second.count),
  };
}

export const simulationClock = (time: number) =>
  `${String(Math.floor(time / 60)).padStart(2, "0")}:${String(time % 60).padStart(2, "0")}`;
