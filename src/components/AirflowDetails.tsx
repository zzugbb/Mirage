import { airflowStage } from "../airflow-stage";
import type { AirflowView } from "../airflow-view";
import { useEffect, useRef } from "react";
import type { AirflowSnapshot } from "../airflow";
import { airflowEndpointObject } from "../airflow-inspection";
import { airflowReturnTray } from "../airflow-return-tray";

export function AirflowDetails({
  snapshot,
  view,
  selected,
  ready,
  onInspect,
  onDrain,
  onExplained,
  revealRequested,
  onLocate,
  installationInScene,
}: {
  snapshot: AirflowSnapshot;
  view: AirflowView | null;
  selected: string;
  ready: boolean;
  onExplained: () => void;
  revealRequested: "summary" | "endpoint" | "drain" | null;
  onInspect: () => void;
  onDrain?: () => void;
  onLocate: (id: string) => void;
  installationInScene: boolean;
}) {
  const section = useRef<HTMLElement>(null);
  const drainButton = useRef<HTMLButtonElement>(null);
  const actionButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!revealRequested) return;
    const target =
      revealRequested === "drain"
        ? drainButton.current
        : revealRequested === "endpoint"
          ? (actionButton.current ?? section.current)
          : section.current;
    if (!target) return;
    const disclosure = target.closest("details");
    if (disclosure) disclosure.open = true;
    target.scrollIntoView({ block: "nearest" });
    target.focus({ preventScroll: true });
    onExplained();
  }, [revealRequested, ready, view, onExplained]);
  const route = snapshot.routes[0];
  if (!route) return null;
  const stage = airflowStage(view);
  const tray = view === "return-tray" ? airflowReturnTray(route) : null;
  const intake = route.endpoints.find(({ kind }) => kind === "intake");
  const showsDevice = view === "intake" || selected === route.deviceId;
  const title =
    view === "intake"
      ? "设备进风"
      : view === "return"
        ? "柜后回风"
        : "机房气流";
  const description =
    view === "intake"
      ? "标出所查设备的柜前格栅与安装 U 位。"
      : view === "return"
        ? "各排热风在柜后上升，汇入机组顶部。"
        : "机组底部经地板下送风，两列格栅向柜前送风。热风从柜后上升，回到机组顶部。";
  const inspectTray =
    view === "return" && airflowReturnTray(route).crossings.length > 0;
  const action =
    view === "intake" && !installationInScene
      ? {
          name: "定位安装位",
          run: () => onLocate(airflowEndpointObject(route, "intake").id),
        }
      : inspectTray
        ? { name: "核对回风与桥架 ↗", run: onInspect }
        : null;
  const drainAction = onDrain && (
    <button
      ref={drainButton}
      aria-disabled={!ready}
      onClick={() => ready && onDrain()}
    >
      核对同柜排水接合 ↗
    </button>
  );
  return (
    <section
      className="airflow-details slice-evidence-details"
      aria-label="气流路径说明"
      ref={section}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !(event.target instanceof HTMLElement))
          return;
        const disclosure =
          event.target.closest<HTMLDetailsElement>("details[open]");
        if (!disclosure || !event.currentTarget.contains(disclosure)) return;
        disclosure.open = false;
        disclosure.querySelector("summary")?.focus();
        event.stopPropagation();
      }}
    >
      {tray && (
        <div className="airflow-tray-details">
          <strong>回风与桥架 · 配置</strong>
          {tray.crossings.length ? (
            <dl>
              {tray.crossings.map((hit) => (
                <div key={hit.id}>
                  <dt>
                    {hit.fixtureName} · {hit.title}
                  </dt>
                  <dd>
                    {hit.path.y.toFixed(3)} → {hit.bottom.y.toFixed(3)} m
                    <br />
                    高差 {hit.clearance >= 0 ? "+" : "−"}
                    {Math.abs(hit.clearance).toFixed(3)} m
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <p>本支路的回风中心线与登记桥架侧梁没有平面交会。</p>
          )}
          <small>
            在平面交点的位置，用侧梁底面标高减去代表回风中心线标高。实际敷设、净距与回风状态待核实。
          </small>
        </div>
      )}
      {!tray && (
        <>
          <strong>{title}</strong>
          <p>{description}</p>
          {showsDevice && intake && <p>{intake.detail}</p>}
        </>
      )}
      {action && (
        <div className="airflow-endpoint-actions">
          <button ref={actionButton} disabled={!ready} onClick={action.run}>
            {action.name}
          </button>
        </div>
      )}
      <details className="airflow-boundary">
        <summary>示意与数据范围</summary>
        <p>
          {stage?.boundary ??
            "箭头示意开放回风，排间混流待实测。冷却输入和设备进风来自模拟。"}
        </p>
        {drainAction}
      </details>
    </section>
  );
}
