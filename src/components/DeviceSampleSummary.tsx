import { sourceValue } from "../reading-sources";
import type { SpatialReading } from "../spatial";
import { simulationClock } from "../time-comparison";

export function DeviceSampleSummary({
  reading,
  onReplay,
}: {
  reading: SpatialReading;
  onReplay?: (time: number) => void;
}) {
  const { quality, observedAt, temperature, power, lifecycle } = reading;
  if (quality !== "valid" && quality !== "stale") return null;
  if (quality === "valid" && observedAt === null) return null;
  const sampledAt = observedAt !== null ? simulationClock(observedAt) : null;

  return (
    <section
      className="device-sample-summary"
      aria-label="设备采样"
      data-quality={quality}
    >
      {quality === "valid" ? (
        <>
          <p>当前读数 · 模拟采样 {sampledAt}</p>
          {lifecycle === "stopped" && temperature === null && power === 0 && (
            <p>停机 · 零功耗有效 · 无进风读数</p>
          )}
        </>
      ) : (
        <>
          <p className="device-sample-current">
            <strong>当前无有效读数</strong>
            <span>已过期</span>
          </p>
          {observedAt !== null && (
            <div className="device-sample-last">
              <p>最后有效采样 · {sampledAt}</p>
              <ul>
                {temperature !== null && (
                  <li>进风 {sourceValue(temperature, "temperature")}</li>
                )}
                {power !== null && <li>功耗 {sourceValue(power, "power")}</li>}
              </ul>
              {onReplay && (
                <button onClick={() => onReplay(observedAt)}>
                  回看 {sampledAt} ↗
                </button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
