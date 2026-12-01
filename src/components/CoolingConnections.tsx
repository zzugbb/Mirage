import type { ReactNode } from "react";
import { ConnectionSection } from "./ConnectionSection";
import { coolingSource, coolingDeviceIds, isCoolingSource } from "../cooling";
import { deviceById, racks, rackForDevice } from "../installation";
import { modelForDevice } from "../catalog";
import type { AppState } from "../domain";
import type { SpatialReading } from "../spatial";
import { lifecycleNames, qualityNames } from "../status";

export function CoolingConnections({
  state,
  selectedId,
  readings,
  ready,
  airflowVisible,
  onInteract,
  onSelect,
  onLocateSource,
  onViewAirflow,
  range,
  rangeOpen,
  onRangeOpen,
  active = false,
}: {
  state: AppState;
  selectedId: string;
  readings: Map<string, SpatialReading>;
  ready: boolean;
  airflowVisible: boolean;
  onInteract: () => void;
  onSelect: (id: string) => void;
  onLocateSource: () => void;
  onViewAirflow: () => void;
  range: ReactNode;
  rangeOpen: boolean;
  onRangeOpen: (open: boolean) => void;
  active?: boolean;
}) {
  const ids = coolingDeviceIds(selectedId, state.deviceId);
  if (!ids.length) return null;
  const source = isCoolingSource(selectedId);
  const rack = racks.find((rack) => rack.id === selectedId);
  const device =
    !source && !rack && ids.length === 1 ? deviceById(ids[0]) : null;
  return (
    <ConnectionSection
      onInteract={onInteract}
      open={source ? rangeOpen : undefined}
      onOpenChange={source ? onRangeOpen : undefined}
      title={source ? "配置服务范围" : "冷却关联"}
      className="cooling-connections"
      summary={
        source
          ? `${racks.length} 柜 · ${ids.length} 台设备`
          : `${ids.length} 台设备 · 前进后出假设`
      }
    >
      {!airflowVisible && !(source && state.level === "room") && (
        <div className="cooling-heading">
          <button
            data-cooling-airflow-entry
            disabled={!ready}
            onClick={onViewAirflow}
          >
            {state.level === "room" ? "查看气流" : "机房气流"} ↗
          </button>
        </div>
      )}
      {!source && !active && (
        <button
          className="cooling-source-link"
          onClick={() => onSelect(coolingSource.id)}
        >
          ← {coolingSource.name} · 模拟输入
        </button>
      )}
      {source ? (
        range
      ) : rack ? (
        <div className="cooling-range-list">
          {ids.map((id) => {
            const reading = readings.get(id),
              d = deviceById(id)!,
              units = modelForDevice(id).units;
            const valid =
              reading?.quality === "valid" && reading.temperature !== null;
            return (
              <div key={id} className="cooling-range-row">
                <button
                  onClick={() => onSelect(id)}
                  aria-label={`预览 ${d.name}进风`}
                >
                  <strong>{d.name}</strong>
                  <small>
                    U{d.startUnit}
                    {units > 1 ? `–${d.startUnit + units - 1}` : ""} ·{" "}
                    {reading ? lifecycleNames[reading.lifecycle] : "未定义"}
                  </small>
                </button>
                <span>
                  {valid
                    ? `${reading.temperature!.toFixed(1)} °C`
                    : reading?.quality === "valid"
                      ? reading.lifecycle === "stopped"
                        ? "停机 · 无进风值"
                        : "无有效进风"
                      : qualityNames[reading?.quality ?? "missing"]}
                  {reading?.alarm ? " · 告警" : ""}
                </span>
              </div>
            );
          })}
        </div>
      ) : device ? (
        <p>
          {rackForDevice(device.id).name} / {device.name}
        </p>
      ) : null}
      <details className="cooling-path-boundary">
        <summary>路径与数据边界</summary>
        <ol>
          <li>机组底部 → 架空地板 → 各排柜前格栅</li>
          <li>设备前进后出 → 上部开放回风 → 机组顶部</li>
        </ol>
        <p>
          两排共用送风层，箭头表示配置方向。进风取设备模拟读数。机组风量、送回风温度、功率和制冷量未实测，机组告警未接入。
        </p>
      </details>
      {!source && !active && (
        <button
          disabled={!ready}
          className="cooling-source-link"
          onClick={onLocateSource}
        >
          定位制冷单元 ↗
        </button>
      )}
    </ConnectionSection>
  );
}
