import type { ModelStatus } from "../model-loading";
import { useRef, type ReactNode, type RefObject } from "react";
import type { AirflowSnapshot } from "../airflow";
import { airflowViews, type AirflowView } from "../airflow-view";
import type { AirflowInspection } from "../airflow-inspection";
import { entityById } from "../domain";
import { deviceById } from "../installation";

export function AirflowPanel({
  snapshot,
  selectedId,
  coolingModel,
  view,
  visit,
  ready,
  panelRef,
  sliceEnabled,
  onSlice,
  onObserve,
  onReturn,
  onReturnEndpoint,
  onExplain,
  onRoom,
  targetName,
  onOpenInstallation,
  analysisControl,
}: {
  coolingModel: ModelStatus;
  snapshot: AirflowSnapshot | null;
  selectedId: string;
  view: AirflowView | null;
  visit: AirflowInspection | null;
  ready: boolean;
  panelRef: RefObject<HTMLElement | null>;
  sliceEnabled: boolean;
  onSlice: (value: boolean) => void;
  onObserve: (view: AirflowView) => void;
  onReturn: () => void;
  onReturnEndpoint: () => void;
  onExplain: () => void;
  onRoom: () => void;
  targetName: string | null;
  onOpenInstallation?: () => void;
  analysisControl: ReactNode;
}) {
  const explain = useRef<HTMLButtonElement>(null);
  const range = useRef<HTMLSelectElement>(null);
  const route = snapshot?.routes[0];
  const origin = visit ? entityById(visit.originId) : null;
  const overview = !view || view === "all";
  const device =
    route && (view === "intake" || route.deviceId === selectedId)
      ? deviceById(route.deviceId)
      : undefined;
  const mainViews = airflowViews.slice(0, 4);
  const detailView = airflowViews.find(
    (item) => item.id === view && !mainViews.some(({ id }) => id === view),
  );
  return (
    <section
      ref={panelRef}
      className="airflow-panel"
      aria-label="气流观察操作"
      onKeyDown={(event) => {
        if (event.key === "Escape" && view && ready) {
          event.preventDefault();
          event.stopPropagation();
          onReturn();
        }
      }}
    >
      {route ? (
        <>
          <div className="airflow-view-actions">
            {onOpenInstallation ? (
              <button disabled={!ready} onClick={onOpenInstallation}>
                {deviceById(route.deviceId)?.name} · 安装位 ↗
              </button>
            ) : (
              <strong>{device?.name ?? "机房气流"}</strong>
            )}
            <select
              aria-label="气流观察范围"
              ref={range}
              value={view ?? "all"}
              disabled={!ready}
              onChange={(event) => {
                const next = mainViews.find(
                  (item) => item.id === event.target.value,
                );
                if (!next) return;
                if (next.id === "all") onReturn();
                else onObserve(next.id);
              }}
            >
              {mainViews.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
              {detailView && (
                <option value={detailView.id} disabled>
                  {detailView.name}
                </option>
              )}
            </select>
          </div>
          {(view === "terminals" || view === "terminal-face") && (
            <small className="airflow-cabinet-evidence">
              {entityById(route.sourceId)?.name} ·{" "}
              {coolingModel === "ready"
                ? "下送风精密空调"
                : coolingModel === "failed"
                  ? "加载失败 · 简化柜体"
                  : "简化柜体"}
              {view === "terminals" && (
                <>
                  <br />
                  {route.endpoints
                    .filter((e) => e.kind === "supply" || e.kind === "receiver")
                    .map(
                      (e) =>
                        `${e.kind === "supply" ? "送风" : "回风"} ${e.point[1].toFixed(2)} m`,
                    )
                    .join(" / ")}{" "}
                  · 配置高度
                </>
              )}
            </small>
          )}
          {view === "supply" && <small>地板下共用静压箱 · 局部剖口</small>}
          {view !== "terminal-face" &&
            view !== "terminals" &&
            (view === "intake" && !route.animated ? (
              <small>{route.status}</small>
            ) : (
              <div className="airflow-path-key" aria-label="气流图例">
                {(overview || view === "supply") && <span>柜前送风</span>}
                {view === "intake" && (
                  <span className="airflow-key-intake">设备进风</span>
                )}
                {(overview || view === "return" || view === "return-tray") && (
                  <span className="airflow-key-return">上部回风</span>
                )}
              </div>
            ))}
          <div className="airflow-panel-actions">
            {origin && (
              <button
                className="airflow-inspection-return"
                title={`返回${origin.name}`}
                onClick={() => {
                  const target = explain.current?.getClientRects().length
                    ? explain.current
                    : range.current;
                  target?.focus({ preventScroll: true });
                  onReturnEndpoint();
                }}
              >
                ← 回到{deviceById(origin.id)?.name ?? origin.name}
              </button>
            )}
            <button
              className="airflow-explain-shortcut"
              ref={explain}
              onClick={onExplain}
            >
              气流依据 ↗
            </button>
          </div>
          <details className="airflow-temperature-tools">
            <summary>温度对照</summary>
            <label>
              <input
                type="checkbox"
                checked={sliceEnabled}
                onChange={(event) => onSlice(event.target.checked)}
              />
              叠加进风切片
            </label>
            {analysisControl}
          </details>
        </>
      ) : targetName ? (
        <button
          className="airflow-room-entry"
          title={targetName}
          disabled={!ready}
          onClick={onRoom}
        >
          查看机房气流路径 ↗
        </button>
      ) : (
        <p>当前对象没有已配置的代表气流路径。</p>
      )}
    </section>
  );
}
