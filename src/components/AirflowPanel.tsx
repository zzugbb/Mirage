import { type ReactNode, type RefObject } from "react";
import type { AirflowSnapshot } from "../airflow";
import { airflowViews, type AirflowView } from "../airflow-view";
import { deviceById } from "../installation";

export function AirflowPanel({
  snapshot,
  selectedId,
  view,
  ready,
  panelRef,
  sliceEnabled,
  onSlice,
  onObserve,
  onReturn,
  onExplain,
  onRoom,
  targetName,
  onOpenInstallation,
  analysisControl,
}: {
  snapshot: AirflowSnapshot | null;
  selectedId: string;
  view: AirflowView | null;
  ready: boolean;
  panelRef: RefObject<HTMLElement | null>;
  sliceEnabled: boolean;
  onSlice: (value: boolean) => void;
  onObserve: (view: AirflowView) => void;
  onReturn: () => void;
  onExplain: () => void;
  onRoom: () => void;
  targetName: string | null;
  onOpenInstallation?: () => void;
  analysisControl: ReactNode;
}) {
  const route = snapshot?.routes[0];
  const overview = !view || view === "all";
  const device =
    route && (view === "intake" || route.deviceId === selectedId)
      ? deviceById(route.deviceId)
      : undefined;
  const mainViews = airflowViews.filter(({ id }) => id !== "return-tray");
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
            ) : device ? (
              <strong>{device.name}</strong>
            ) : null}
            <select
              aria-label="气流观察范围"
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
          {view === "intake" && !route.animated ? (
            <small>{route.status}</small>
          ) : (
            <div className="airflow-path-key" aria-label="气流图例">
              {overview && <span>柜前送风</span>}
              {view === "intake" && (
                <span className="airflow-key-intake">设备进风</span>
              )}
              {(overview || view === "return" || view === "return-tray") && (
                <span className="airflow-key-return">上部回风</span>
              )}
            </div>
          )}
          <div className="airflow-panel-actions">
            <button className="airflow-explain-shortcut" onClick={onExplain}>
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
